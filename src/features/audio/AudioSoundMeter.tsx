import { useCallback, useEffect, useRef, useState } from "react";
import { Mic, MicOff, Gauge, Pause, Play, RotateCcw, Download, Copy, BellRing, Activity, Music2, Timer } from "lucide-react";
import { cn } from "@/utils/cn";
import { Btn, Input, Select } from "@/components/ui/primitives";
import { GamatoSlider } from "@/components/ui/GamatoSlider";
import { GamatoCheckbox } from "@/components/ui/GamatoCheckbox";
import { GamatoInlineAlert } from "@/components/ui/GamatoInlineAlert";
import { ToolInfoPanel } from "@/components/ui/ToolInfoPanel";
import { requestMicrophone, stopStream, ensureAudioRunning, copyText, PermissionError, type PermFailure } from "@/lib/permissions";
import { GamatoPermissionNotice } from "@/components/ui/GamatoPermissionNotice";
import { MediaDevicePicker } from "@/components/ui/MediaDevicePicker";
import { useMediaDevices } from "@/hooks/useMediaDevices";
import { downloadBlob } from "@/lib/file";
import { Fft, analyzeBlock, makeAWeights, msToDb, noteName, bandFor, NOISE_BANDS, safeHours } from "@/lib/soundMeter";
import { tr } from "@/i18n";

const FFT_N = 4096;
const HIST_LEN = 600; // 60 detik @ 10 titik/detik
const BANDS = 48;
const DB_MIN = 20;
const DB_MAX = 120;
const KEY = "gamato.soundmeter.v1";

interface Settings {
  weighting: "A" | "Z";
  response: "fast" | "slow";
  offset: number;
  alarmOn: boolean;
  alarmDb: number;
  raw: boolean;
}
const DEFAULT_SETTINGS: Settings = { weighting: "A", response: "fast", offset: 95, alarmOn: true, alarmDb: 85, raw: true };

function loadSettings(): Settings {
  try {
    const r = JSON.parse(localStorage.getItem(KEY) || "null");
    if (r && typeof r === "object") return { ...DEFAULT_SETTINGS, ...r };
  } catch { /* abaikan */ }
  return DEFAULT_SETTINGS;
}

interface Stats {
  now: number;
  leq: number;
  min: number;
  max: number;
  peakDbfs: number;
  domHz: number;
  seconds: number;
  exceed: number;
  rawDb: number;
}
const ZERO: Stats = { now: -Infinity, leq: -Infinity, min: Infinity, max: -Infinity, peakDbfs: -Infinity, domHz: 0, seconds: 0, exceed: 0, rawDb: -140 };

const fmtDb = (v: number) => (Number.isFinite(v) ? v.toFixed(1) : "—");
const fmtDur = (s: number) => `${Math.floor(s / 60)}:${Math.floor(s % 60).toString().padStart(2, "0")}`;
const card = "bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 p-5 shadow-sm";
const cap = "text-xs font-bold uppercase tracking-widest text-slate-400 dark:text-slate-500";

function fitCanvas(c: HTMLCanvasElement): { ctx: CanvasRenderingContext2D; w: number; h: number } | null {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const w = c.clientWidth;
  const h = c.clientHeight;
  if (!w || !h) return null;
  if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { ctx, w, h };
}

export function AudioSoundMeter() {
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [active, setActive] = useState(false);
  const [frozen, setFrozen] = useState(false);
  const [stats, setStats] = useState<Stats>(ZERO);
  const [permFail, setPermFail] = useState<PermFailure | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [micId, setMicId] = useState("");
  const [refDb, setRefDb] = useState("94");
  const [note, setNote] = useState<{ msg: string; tone: "success" | "info" | "warning" | "error" } | null>(null);
  const { devices: mics, refresh: refreshMics } = useMediaDevices("audioinput");

  const setS = (p: Partial<Settings>) =>
    setSettings((s) => {
      const n = { ...s, ...p };
      try { localStorage.setItem(KEY, JSON.stringify(n)); } catch { /* abaikan */ }
      return n;
    });

  const sRef = useRef(settings);
  sRef.current = settings;
  const frozenRef = useRef(false);
  frozenRef.current = frozen;

  const streamRef = useRef<MediaStream | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const histCanvas = useRef<HTMLCanvasElement>(null);
  const specCanvas = useRef<HTMLCanvasElement>(null);
  const run = useRef({
    ema: 0, init: false, sumMs: 0, time: 0, min: Infinity, max: -Infinity, peak: -140, exceed: 0, above: false, last: 0, lastHist: 0, lastUi: 0, lastLog: 0, started: 0,
    hist: new Float32Array(HIST_LEN).fill(NaN), histN: 0, peakHold: new Float32Array(BANDS).fill(DB_MIN), rawDb: -140, domHz: 0, warm: 0,
    log: [] as [number, number, number, number, number][],
  });

  const resetStats = useCallback(() => {
    const r = run.current;
    r.init = false; r.sumMs = 0; r.time = 0; r.min = Infinity; r.max = -Infinity; r.peak = -140; r.exceed = 0; r.above = false; r.warm = 0;
    r.hist.fill(NaN); r.histN = 0; r.peakHold.fill(DB_MIN); r.log = []; r.started = performance.now(); r.lastLog = 0; r.domHz = 0;
    setStats(ZERO);
  }, []);

  const stop = useCallback(() => {
    if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    stopStream(streamRef.current);
    streamRef.current = null;
    ctxRef.current?.close().catch(() => {});
    ctxRef.current = null;
    setActive(false);
    setFrozen(false);
  }, []);

  const draw = useCallback(() => {
    const dark = document.documentElement.classList.contains("dark");
    const grid = dark ? "rgba(148,163,184,0.18)" : "rgba(100,116,139,0.18)";
    const txt = dark ? "#94a3b8" : "#64748b";
    const r = run.current;
    const yOf = (db: number, h: number) => h - ((Math.min(DB_MAX, Math.max(DB_MIN, db)) - DB_MIN) / (DB_MAX - DB_MIN)) * h;
    // — riwayat —
    const hc = histCanvas.current && fitCanvas(histCanvas.current);
    if (hc) {
      const { ctx, w, h } = hc;
      ctx.clearRect(0, 0, w, h);
      ctx.font = "10px ui-sans-serif, system-ui, sans-serif";
      ctx.textBaseline = "middle";
      for (let db = 30; db <= 110; db += 20) {
        const y = yOf(db, h);
        ctx.strokeStyle = grid; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(30, y); ctx.lineTo(w, y); ctx.stroke();
        ctx.fillStyle = txt; ctx.fillText(String(db), 2, y);
      }
      if (sRef.current.alarmOn) {
        const y = yOf(sRef.current.alarmDb, h);
        ctx.strokeStyle = "#ef4444"; ctx.setLineDash([5, 4]); ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(30, y); ctx.lineTo(w, y); ctx.stroke(); ctx.setLineDash([]);
      }
      const x0 = 30;
      const pw = w - x0;
      ctx.lineWidth = 2;
      ctx.lineJoin = "round";
      let prev: { x: number; y: number; v: number } | null = null;
      for (let i = 0; i < HIST_LEN; i++) {
        const idx = (r.histN + i) % HIST_LEN;
        const v = r.hist[idx];
        if (Number.isNaN(v)) { prev = null; continue; }
        const x = x0 + (i / (HIST_LEN - 1)) * pw;
        const y = yOf(v, h);
        if (prev) { ctx.strokeStyle = bandFor(v).color; ctx.beginPath(); ctx.moveTo(prev.x, prev.y); ctx.lineTo(x, y); ctx.stroke(); }
        prev = { x, y, v };
      }
      ctx.fillStyle = txt;
      ctx.textBaseline = "alphabetic";
      ctx.fillText(tr("60 dtk lalu"), x0 + 2, h - 3);
      ctx.fillText(tr("sekarang"), w - 48, h - 3);
    }
    // — spektrum —
    const sc = specCanvas.current && fitCanvas(specCanvas.current);
    if (sc) {
      const { ctx, w, h } = sc;
      ctx.clearRect(0, 0, w, h);
      const bw = w / BANDS;
      for (let b = 0; b < BANDS; b++) {
        const v = r.peakHold[b];
        const y = yOf(v, h);
        const g = ctx.createLinearGradient(0, h, 0, y);
        g.addColorStop(0, "#0e7490"); g.addColorStop(1, "#22d3ee");
        ctx.fillStyle = g;
        ctx.fillRect(b * bw + 1, y, Math.max(1, bw - 2), h - y);
      }
      ctx.fillStyle = txt; ctx.font = "10px ui-sans-serif, system-ui, sans-serif"; ctx.textBaseline = "alphabetic";
      const marks: [number, string][] = [[100, "100"], [1000, "1k"], [10000, "10k"]];
      for (const [f, l] of marks) {
        const pos = (Math.log10(f) - Math.log10(20)) / (Math.log10(20000) - Math.log10(20));
        ctx.fillText(l, pos * w - 8, h - 3);
      }
    }
  }, []);

  const start = useCallback(async () => {
    setError(null);
    setPermFail(null);
    setNote(null);
    let stream: MediaStream | null = null;
    try {
      const raw = sRef.current.raw;
      stream = await requestMicrophone({
        ...(micId ? { deviceId: { exact: micId } } : {}),
        echoCancellation: !raw, noiseSuppression: !raw, autoGainControl: !raw,
      });
      void refreshMics();
      streamRef.current = stream;
      const AC: typeof AudioContext = window.AudioContext || (window as any).webkitAudioContext;
      const ctx = new AC({ latencyHint: "interactive" });
      ctxRef.current = ctx;
      await ensureAudioRunning(ctx);
      const src = ctx.createMediaStreamSource(stream);
      const an = ctx.createAnalyser();
      an.fftSize = FFT_N;
      an.smoothingTimeConstant = 0;
      src.connect(an);
      const fft = new Fft(FFT_N);
      const aw = makeAWeights(FFT_N, ctx.sampleRate);
      const unity = new Float32Array(aw.length).fill(1);
      const buf = new Float32Array(FFT_N);
      const spec = new Float32Array(FFT_N / 2 + 1);
      // pemetaan pita spektrum (skala log 20 Hz – 20 kHz)
      const nyq = ctx.sampleRate / 2;
      const edges: number[] = [];
      for (let b = 0; b <= BANDS; b++) edges.push(20 * Math.pow(20000 / 20, b / BANDS));
      const binHz = ctx.sampleRate / FFT_N;
      const norm = 1 / (FFT_N * fft.winPower);

      resetStats();
      const r = run.current;
      r.last = performance.now();
      r.lastHist = r.last;
      r.lastUi = 0;
      setActive(true);

      const loop = (now: number) => {
        rafRef.current = requestAnimationFrame(loop);
        const dt = Math.min(0.25, Math.max(0.001, (now - r.last) / 1000));
        r.last = now;
        if (frozenRef.current) { return; }
        an.getFloatTimeDomainData(buf);
        const a = analyzeBlock(fft, buf, ctx.sampleRate, sRef.current.weighting === "A" ? aw : unity, spec);
        const ms = a.msA; // sudah memakai bobot terpilih (A atau datar)
        const tau = sRef.current.response === "fast" ? 0.125 : 1;
        if (!r.init) { r.ema = ms; r.init = true; } else r.ema += (ms - r.ema) * (1 - Math.exp(-dt / tau));
        r.sumMs += ms * dt;
        r.time += dt;
        r.warm += dt;
        const rawNow = msToDb(r.ema);
        r.rawDb = rawNow;
        const dbNow = rawNow + sRef.current.offset;
        if (r.warm > 0.4) {
          if (dbNow < r.min) r.min = dbNow;
          if (dbNow > r.max) r.max = dbNow;
        }
        if (a.peakDb > r.peak) r.peak = a.peakDb;
        if (a.domHz > 0 && msToDb(a.msZ) > -80) r.domHz = a.domHz;
        if (sRef.current.alarmOn) {
          if (dbNow > sRef.current.alarmDb) { if (!r.above) { r.above = true; r.exceed++; } } else if (dbNow < sRef.current.alarmDb - 2) r.above = false;
        }
        // spektrum
        for (let b = 0; b < BANDS; b++) {
          const lo = Math.max(1, Math.floor(edges[b] / binHz));
          const hi = Math.min(FFT_N / 2, Math.max(lo, Math.ceil(edges[b + 1] / binHz) - 1));
          if (edges[b] > nyq) { r.peakHold[b] = Math.max(DB_MIN, r.peakHold[b] - 60 * dt); continue; }
          let sum = 0;
          for (let k = lo; k <= hi; k++) sum += spec[k];
          const db = msToDb(sum * 2 * norm) + sRef.current.offset;
          r.peakHold[b] = db > r.peakHold[b] ? db : Math.max(DB_MIN, r.peakHold[b] - 45 * dt);
        }
        // riwayat 10 Hz + log 1 Hz
        if (now - r.lastHist >= 100) {
          r.lastHist = now;
          r.hist[r.histN % HIST_LEN] = dbNow;
          r.histN = (r.histN + 1) % HIST_LEN;
        }
        const el = (now - r.started) / 1000;
        if (el - r.lastLog >= 1) {
          r.lastLog = Math.floor(el);
          r.log.push([Math.floor(el), dbNow, msToDb(r.sumMs / r.time) + sRef.current.offset, r.peak, r.domHz]);
        }
        draw();
        if (now - r.lastUi >= 100) {
          r.lastUi = now;
          setStats({ now: dbNow, leq: msToDb(r.sumMs / Math.max(r.time, 1e-6)) + sRef.current.offset, min: r.min, max: r.max, peakDbfs: r.peak, domHz: r.domHz, seconds: r.time, exceed: r.exceed, rawDb: rawNow });
        }
      };
      rafRef.current = requestAnimationFrame(loop);
    } catch (err: any) {
      stopStream(stream);
      streamRef.current = null;
      ctxRef.current?.close().catch(() => {});
      ctxRef.current = null;
      setActive(false);
      if (err instanceof PermissionError) setPermFail(err.failure);
      else setError(tr("Gagal memulai pengukuran. Coba lagi."));
    }
  }, [micId, refreshMics, resetStats, draw]);

  useEffect(() => () => stop(), [stop]);

  // mengganti pemrosesan mikrofon (AGC/noise) atau perangkat saat aktif → mulai ulang otomatis
  const prevCfg = useRef({ raw: settings.raw, micId });
  useEffect(() => {
    const p = prevCfg.current;
    prevCfg.current = { raw: settings.raw, micId };
    if (active && (p.raw !== settings.raw || p.micId !== micId)) { stop(); void Promise.resolve().then(() => start()); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settings.raw, micId]);

  const calibrate = () => {
    const ref = parseFloat(refDb.replace(",", "."));
    if (!active) return setNote({ msg: tr("Nyalakan pengukur dulu, lalu bunyikan sumber acuan (mis. kalibrator 94 dB atau aplikasi sound-level meter) dan tekan Kalibrasi."), tone: "warning" });
    if (!Number.isFinite(ref) || ref < 20 || ref > 140) return setNote({ msg: tr("Masukkan level acuan antara 20–140 dB."), tone: "warning" });
    const off = Math.round((ref - stats.rawDb) * 10) / 10;
    if (off < 40 || off > 160) return setNote({ msg: tr("Hasil kalibrasi tidak masuk akal ({0} dB). Pastikan sumber acuan benar-benar terdengar oleh mikrofon.", off), tone: "error" });
    setS({ offset: off });
    resetStats();
    setNote({ msg: tr("Terkalibrasi: offset {0} dB. Statistik direset.", off), tone: "success" });
  };

  const band = bandFor(stats.now);
  const live = active && Number.isFinite(stats.now);
  const meterPct = live ? Math.min(100, Math.max(0, ((stats.now - DB_MIN) / (DB_MAX - DB_MIN)) * 100)) : 0;
  const over = settings.alarmOn && live && stats.now > settings.alarmDb;
  const w = settings.weighting;

  const downloadCsv = () => {
    const rows = run.current.log;
    if (!rows.length) return setNote({ msg: tr("Belum ada data untuk diunduh — jalankan pengukuran beberapa detik dulu."), tone: "warning" });
    const head = ["detik", `dB${w === "A" ? "(A)" : "(Z)"}`, "Leq", "puncak_dBFS", "frekuensi_Hz"].join(",");
    const body = rows.map((r) => [r[0], r[1].toFixed(1), r[2].toFixed(1), r[3].toFixed(1), Math.round(r[4])].join(",")).join("\n");
    const d = new Date();
    const p = (n: number) => String(n).padStart(2, "0");
    downloadBlob(new Blob([`${head}\n${body}\n`], { type: "text/csv;charset=utf-8" }), `pengukur-suara-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.csv`);
  };
  const copySummary = async () => {
    const lines = [
      tr("Pengukur Kekuatan Suara — Gamato Piranti"),
      `${tr("Durasi")}: ${fmtDur(stats.seconds)}`,
      `${tr("Sekarang")}: ${fmtDb(stats.now)} dB${w}`,
      `Leq: ${fmtDb(stats.leq)} dB${w}`,
      `${tr("Min")}/${tr("Maks")}: ${fmtDb(stats.min)} / ${fmtDb(stats.max)} dB${w}`,
      `${tr("Puncak")}: ${fmtDb(stats.peakDbfs)} dBFS`,
      tr("Estimasi — bukan alat ukur terkalibrasi."),
    ];
    setNote((await copyText(lines.join("\n"))) ? { msg: tr("Ringkasan disalin."), tone: "success" } : { msg: tr("Gagal menyalin."), tone: "error" });
  };

  const hours = safeHours(stats.leq);

  return (
    <div className="grid lg:grid-cols-[minmax(0,1fr)_340px] gap-6 items-start" data-testid="meter-root">
      <div className="space-y-5 min-w-0">
        <div className={cn(card, "space-y-5")}>
          <div className="flex flex-col items-center gap-4">
            <div className="text-center">
              <p className={cn("text-6xl font-bold tabular-nums leading-none", live ? band.tone : "text-slate-300 dark:text-slate-600")} data-testid="meter-db">
                {live ? fmtDb(stats.now) : "—"}<span className="text-xl font-semibold ml-1.5">dB{w === "A" ? "(A)" : "(Z)"}</span>
              </p>
              <p className={cn("text-sm font-bold mt-2", live ? band.tone : "text-slate-400")} data-testid="meter-band">{live ? tr(band.label) : tr("Belum aktif")}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 min-h-4">{live ? tr(band.example) : tr("Tekan mulai untuk mengaktifkan mikrofon")}</p>
            </div>
            <div className="w-full" role="meter" aria-label={tr("Level suara")} aria-valuemin={DB_MIN} aria-valuemax={DB_MAX} aria-valuenow={live ? Math.round(stats.now) : DB_MIN}>
              <div className="relative h-5 w-full">
                <div className="absolute inset-0 rounded-full overflow-hidden border border-slate-200 dark:border-slate-700 flex bg-slate-100 dark:bg-slate-800">
                  {NOISE_BANDS.slice(0, 6).map((b, i) => {
                    const lo = i === 0 ? DB_MIN : NOISE_BANDS[i - 1].max;
                    return <div key={b.label} style={{ width: `${((b.max - lo) / (DB_MAX - DB_MIN)) * 100}%`, background: b.color, opacity: 0.22 }} />;
                  })}
                  <div style={{ width: `${((DB_MAX - NOISE_BANDS[5].max) / (DB_MAX - DB_MIN)) * 100}%`, background: NOISE_BANDS[6].color, opacity: 0.22 }} />
                </div>
                <div className="absolute inset-y-0 left-0 rounded-full transition-[width] duration-75" style={{ width: `${meterPct}%`, background: live ? band.color : "transparent" }} />
                {settings.alarmOn && <div className="absolute -top-1 -bottom-1 w-0.5 bg-red-500" style={{ left: `${((settings.alarmDb - DB_MIN) / (DB_MAX - DB_MIN)) * 100}%` }} title={tr("Batas alarm")} />}
              </div>
              <div className="flex justify-between text-[10px] text-slate-500 dark:text-slate-400 mt-1.5 px-0.5"><span>{DB_MIN}</span><span>40</span><span>60</span><span>80</span><span>100</span><span>{DB_MAX}</span></div>
            </div>
            {over && (
              <div role="alert" className="w-full rounded-xl border border-red-300 dark:border-red-500/40 bg-red-50 dark:bg-red-500/10 text-red-700 dark:text-red-300 px-4 py-2.5 text-sm font-semibold flex items-center gap-2" data-testid="meter-alarm">
                <BellRing className="w-4 h-4 shrink-0" /> {tr("Melewati batas {0} dB!", settings.alarmDb)}
              </div>
            )}
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Btn onClick={active ? stop : start} variant={active ? "danger" : "primary"} className="gap-2" data-testid="meter-toggle">
                {active ? <><MicOff className="w-4 h-4" />{tr("Berhenti")}</> : <><Mic className="w-4 h-4" />{tr("Mulai Mengukur")}</>}
              </Btn>
              <Btn variant="secondary" disabled={!active} onClick={() => setFrozen((v) => !v)} className="gap-2" data-testid="meter-freeze">
                {frozen ? <><Play className="w-4 h-4" />{tr("Lanjutkan")}</> : <><Pause className="w-4 h-4" />{tr("Jeda")}</>}
              </Btn>
              <Btn variant="secondary" disabled={!active} onClick={resetStats} className="gap-2" data-testid="meter-reset"><RotateCcw className="w-4 h-4" />{tr("Reset")}</Btn>
              <Btn variant="secondary" disabled={!stats.seconds} onClick={downloadCsv} className="gap-2" data-testid="meter-csv"><Download className="w-4 h-4" />CSV</Btn>
              <Btn variant="secondary" disabled={!stats.seconds} onClick={copySummary} className="gap-2" data-testid="meter-copy"><Copy className="w-4 h-4" />{tr("Salin")}</Btn>
            </div>
            {mics.length > 1 && <div className="w-full max-w-xs"><MediaDevicePicker label={tr("Mikrofon")} devices={mics} value={micId} onChange={setMicId} testId="mic-picker" /></div>}
            <GamatoPermissionNotice failure={permFail} onRetry={start} onDismiss={() => setPermFail(null)} className="w-full max-w-md" />
            {error && <p className="text-sm text-red-600 dark:text-red-400 text-center max-w-sm">{error}</p>}
            {note && <GamatoInlineAlert message={note.msg} tone={note.tone} />}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5" data-testid="meter-stats">
            {[
              { l: tr("Leq (rata-rata)"), v: fmtDb(stats.leq), u: `dB${w}`, i: <Activity className="w-3.5 h-3.5" /> },
              { l: tr("Minimum"), v: fmtDb(stats.min), u: `dB${w}`, i: null },
              { l: tr("Maksimum"), v: fmtDb(stats.max), u: `dB${w}`, i: null },
              { l: tr("Puncak sinyal"), v: fmtDb(stats.peakDbfs), u: "dBFS", i: null },
              { l: tr("Frekuensi dominan"), v: stats.domHz > 0 ? `${Math.round(stats.domHz)}` : "—", u: "Hz", i: <Music2 className="w-3.5 h-3.5" /> },
              { l: tr("Nada"), v: stats.domHz > 0 ? noteName(stats.domHz) : "—", u: "", i: null },
              { l: tr("Durasi"), v: fmtDur(stats.seconds), u: "", i: <Timer className="w-3.5 h-3.5" /> },
              { l: tr("Lewat batas"), v: String(stats.exceed), u: tr("kali"), i: <BellRing className="w-3.5 h-3.5" /> },
            ].map((s) => (
              <div key={s.l} className="rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-700/60 px-3 py-2.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 flex items-center gap-1">{s.i}{s.l}</p>
                <p className="text-lg font-bold text-slate-900 dark:text-slate-100 tabular-nums leading-tight mt-0.5">{s.v}<span className="text-[11px] font-semibold text-slate-400 ml-1">{s.u}</span></p>
              </div>
            ))}
          </div>
          {stats.seconds > 5 && Number.isFinite(hours) && stats.leq > 70 && (
            <p className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/60 rounded-xl px-3 py-2" data-testid="meter-safe">
              {hours >= 1 ? tr("Pada level rata-rata ini, batas paparan harian aman ≈ {0} jam (acuan NIOSH).", hours.toFixed(1)) : tr("Pada level rata-rata ini, batas paparan harian aman ≈ {0} menit (acuan NIOSH).", Math.max(1, Math.round(hours * 60)))}
            </p>
          )}
        </div>

        <div className={cn(card, "space-y-2")}>
          <p className={cap}>{tr("Riwayat 60 detik")}</p>
          <canvas ref={histCanvas} className="w-full h-44 rounded-xl" style={{ display: "block", width: "100%", height: 176 }} data-testid="meter-history" aria-label={tr("Grafik riwayat level suara")} />
        </div>
        <div className={cn(card, "space-y-2")}>
          <p className={cap}>{tr("Spektrum frekuensi")}</p>
          <canvas ref={specCanvas} className="w-full h-36 rounded-xl" style={{ display: "block", width: "100%", height: 144 }} data-testid="meter-spectrum" aria-label={tr("Spektrum frekuensi")} />
        </div>

        <div className="bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/20 rounded-2xl px-5 py-4 text-sm text-amber-800 dark:text-amber-300">
          {tr("Angka dB di sini adalah")} <strong>{tr("estimasi")}</strong>{tr(" — bergantung pada mikrofon perangkatmu. Untuk mendekati nilai sebenarnya, kalibrasi dengan sumber acuan (panel Kalibrasi). Bukan pengganti sound level meter bersertifikat.")}
        </div>
      </div>

      <div className="space-y-5 lg:sticky lg:top-24">
        <div className={cn(card, "space-y-4")} data-testid="meter-settings">
          <p className={cap}>{tr("Pengaturan")}</p>
          <div className="grid grid-cols-2 gap-3">
            <Select label={tr("Pembobotan")} value={settings.weighting} onChange={(e) => { setS({ weighting: e.target.value as "A" | "Z" }); resetStats(); }} data-testid="meter-weight">
              <option value="A">{tr("A (sesuai telinga)")}</option>
              <option value="Z">{tr("Z (datar)")}</option>
            </Select>
            <Select label={tr("Respons")} value={settings.response} onChange={(e) => setS({ response: e.target.value as "fast" | "slow" })} data-testid="meter-response">
              <option value="fast">{tr("Cepat (125 ms)")}</option>
              <option value="slow">{tr("Lambat (1 dtk)")}</option>
            </Select>
          </div>
          <GamatoCheckbox checked={settings.raw} onChange={(v) => setS({ raw: v })} label={tr("Ukur mentah — matikan AGC, peredam noise, & echo-cancel mikrofon (lebih akurat)")} testId="meter-raw" />
          <div className="border-t border-slate-100 dark:border-slate-800 pt-4 space-y-3">
            <p className="text-sm font-bold text-slate-700 dark:text-slate-200">{tr("Kalibrasi")}</p>
            <div>
              <div className="flex justify-between mb-1"><span className="text-xs text-slate-500 dark:text-slate-400">{tr("Offset dBFS → dB")}</span><span className="text-sm font-bold text-indigo-600 dark:text-indigo-400">+{settings.offset.toFixed(1)}</span></div>
              <GamatoSlider min={60} max={130} step={0.5} value={settings.offset} onChange={(v) => setS({ offset: v })} aria-label={tr("Offset kalibrasi")} data-testid="meter-offset" />
            </div>
            <div className="flex items-end gap-2">
              <div className="flex-1"><Input label={tr("Level acuan (dB)")} value={refDb} inputMode="decimal" onChange={(e) => setRefDb(e.target.value)} data-testid="meter-ref" /></div>
              <Btn variant="secondary" onClick={calibrate} className="py-3" data-testid="meter-calibrate">{tr("Kalibrasi")}</Btn>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">{tr("Bunyikan sumber dengan level yang diketahui di dekat mikrofon (mis. kalibrator 94 dB), isi angkanya, lalu tekan Kalibrasi.")}</p>
          </div>
          <div className="border-t border-slate-100 dark:border-slate-800 pt-4 space-y-3">
            <GamatoCheckbox checked={settings.alarmOn} onChange={(v) => setS({ alarmOn: v })} label={tr("Alarm bila melewati batas")} testId="meter-alarm-on" />
            {settings.alarmOn && (
              <div>
                <div className="flex justify-between mb-1"><span className="text-xs text-slate-500 dark:text-slate-400">{tr("Batas")}</span><span className="text-sm font-bold text-red-600 dark:text-red-400">{settings.alarmDb} dB</span></div>
                <GamatoSlider min={40} max={110} step={1} value={settings.alarmDb} onChange={(v) => setS({ alarmDb: v })} aria-label={tr("Batas alarm")} />
              </div>
            )}
          </div>
        </div>
        <ToolInfoPanel
          icon={<Gauge className="w-5 h-5" />}
          label={tr("Pengukur Kekuatan Suara")}
          desc={tr("Sound level meter di browser")}
          points={[
            tr("Level dB berbobot-A atau datar (Z), respons cepat/lambat, Leq, min/maks, dan puncak sinyal."),
            tr("Grafik riwayat 60 detik + spektrum frekuensi + nada dominan; ekspor log ke CSV."),
            tr("Kalibrasi dengan sumber acuan agar angkanya mendekati dB SPL sebenarnya."),
            tr("Audio tidak direkam atau dikirim — hanya levelnya yang dihitung di perangkatmu."),
          ]}
          badgeText={tr("Native — audio tidak direkam/dikirim")}
        />
      </div>
    </div>
  );
}
