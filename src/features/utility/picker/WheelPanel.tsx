import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Copy, Download, Eraser, Play, RotateCcw, Shuffle, ArrowDownAZ, Trash2, Upload, ImageOff, Ban } from "lucide-react";
import { Btn, Textarea, Input } from "@/components/ui/primitives";
import { GamatoSlider } from "@/components/ui/GamatoSlider";
import { GamatoCheckbox } from "@/components/ui/GamatoCheckbox";
import { usePersistentState } from "@/hooks/usePersistentState";
import { parseEntries, shuffle, weightedIndex } from "@/lib/pickEngine";
import { WHEEL_PALETTES, buildSegments, indexAtPointer, paintWheel, renderWheelBitmap, segmentBounds, targetRotation, readableText } from "@/lib/wheelDraw";
import { fanfare, tick, unlockAudio } from "@/lib/alarmSound";
import { fileToDataUrl } from "@/lib/file";
import { cn } from "@/utils/cn";
import { pick, tr } from "@/i18n";
import { Box, Chip, PanelFrame, copyText, saveText, usePick, prefersReducedMotion } from "./pickerShared";

const FONT = "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
const TAU = Math.PI * 2;

interface WheelState {
  text: string;
  palette: string;
  secs: number;
  eliminate: boolean;
  centerText: string;
  eliminated: string[];
}

const PRESETS = (): { id: string; label: string; text: string }[] => [
  { id: "yn", label: pick("Ya / Tidak", "Yes / No"), text: pick("Ya\nTidak", "Yes\nNo") },
  { id: "food", label: pick("Makan apa?", "What to eat?"), text: pick("Nasi goreng\nMie ayam\nBakso\nSate ayam\nSoto\nGado-gado\nPecel lele\nMartabak", "Pizza\nBurger\nSushi\nTacos\nPasta\nRamen\nSalad\nCurry") },
  { id: "tod", label: pick("Jujur / Berani", "Truth or Dare"), text: pick("Jujur\nBerani\nNyanyi\nJoget\nBuat pantun\nTebak gambar\nBebas pilih", "Truth\nDare\nSing\nDance\nTell a joke\nCharades\nFree pick") },
  { id: "prize", label: pick("Hadiah (berbobot)", "Prizes (weighted)"), text: pick("Zonk*5\nStiker*4\nVoucher 50rb*3\nVoucher 100rb*1\nCoba lagi*2", "Nothing*5\nSticker*4\n$5 voucher*3\n$10 voucher*1\nTry again*2") },
  { id: "num", label: pick("Angka 1–12", "Numbers 1–12"), text: Array.from({ length: 12 }, (_, i) => String(i + 1)).join("\n") },
  { id: "day", label: pick("Hari", "Weekdays"), text: pick("Senin\nSelasa\nRabu\nKamis\nJumat\nSabtu\nMinggu", "Monday\nTuesday\nWednesday\nThursday\nFriday\nSaturday\nSunday") },
  { id: "who", label: pick("Giliran 1–8", "Turn 1–8"), text: Array.from({ length: 8 }, (_, i) => pick(`Giliran ${i + 1}`, `Turn ${i + 1}`)).join("\n") },
];

const initial = (): WheelState => ({
  text: pick("Budi\nSiti\nAndi\nDewi\nRudi\nLina", "Alex\nSam\nJordan\nTaylor\nRiley\nCasey"),
  palette: "rainbow",
  secs: 6,
  eliminate: false,
  centerText: pick("PUTAR", "SPIN"),
  eliminated: [],
});

const easeOut = (t: number) => 1 - Math.pow(1 - t, 4);

export function WheelPanel() {
  const ctx = usePick();
  const [s, setS, resetS] = usePersistentState<WheelState>("gp-picker-wheel-v1", initial());
  const [result, setResult] = useState<{ label: string; line: number } | null>(null);
  // Mengubah daftar membuat nomor baris pemenang lama tidak berlaku lagi → tutup hasil agar eliminasi tidak salah hapus.
  const patch = (p: Partial<WheelState>) => { if (p.text !== undefined) setResult(null); setS((o) => ({ ...o, ...p })); };

  const entries = useMemo(() => parseEntries(s.text).slice(0, 2000), [s.text]);
  const live = useMemo(() => entries.filter((e) => e.weight > 0), [entries]);
  const palette = WHEEL_PALETTES.find((p) => p.id === s.palette) ?? WHEEL_PALETTES[0];
  const segs = useMemo(() => buildSegments(live, palette.colors), [live, palette]);
  const bounds = useMemo(() => segmentBounds(segs), [segs]);
  const total = useMemo(() => segs.reduce((a, g) => a + g.weight, 0), [segs]);

  const wrapRef = useRef<HTMLDivElement>(null);
  const cvRef = useRef<HTMLCanvasElement>(null);
  const bitmapRef = useRef<HTMLCanvasElement | null>(null);
  const rotRef = useRef(0);
  const rafRef = useRef(0);
  const [size, setSize] = useState(360);
  const [spinning, setSpinning] = useState(false);
  const [liveMsg, setLiveMsg] = useState("");
  const [hubImg, setHubImg] = useState<HTMLImageElement | null>(null);
  const spinningRef = useRef(false);

  const hub = useMemo(() => ({ text: s.centerText, img: hubImg, fill: "#ffffff", ink: "#0f172a", pointer: "#1e293b" }), [s.centerText, hubImg]);
  const hubRef = useRef(hub);
  hubRef.current = hub;

  // Ukuran kanvas mengikuti wadah (dan tinggi layar pada mode panggung).
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measure = () => {
      const w = el.clientWidth || 360;
      const max = ctx.stage ? Math.min(window.innerHeight * 0.6, 780) : 560;
      setSize(Math.max(220, Math.floor(Math.min(w, max))));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener("resize", measure);
    return () => { ro.disconnect(); window.removeEventListener("resize", measure); };
  }, [ctx.stage]);

  const dpr = typeof window === "undefined" ? 1 : Math.min(2.5, window.devicePixelRatio || 1);

  const paint = useCallback(() => {
    const c = cvRef.current;
    const g = c?.getContext("2d");
    if (!c || !g || size <= 0) return;
    paintWheel(g, size, dpr, bitmapRef.current, rotRef.current, hubRef.current, FONT);
  }, [size, dpr]);

  // Bangun ulang bitmap bila isi/ukuran berubah.
  useEffect(() => {
    if (size <= 0) return;
    const R = (size / 2) * 0.9;
    bitmapRef.current = renderWheelBitmap(segs, Math.max(64, Math.round(R * 2 * dpr)), { rim: "#1e293b", font: FONT });
    const c = cvRef.current;
    if (c) { c.width = Math.round(size * dpr); c.height = Math.round(size * dpr); }
    paint();
  }, [segs, size, dpr, paint]);
  const firstHub = useRef(true);
  useEffect(() => { if (firstHub.current) { firstHub.current = false; return; } paint(); }, [hub]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => { cancelAnimationFrame(rafRef.current); }, []);

  const spin = useCallback(() => {
    if (spinningRef.current || segs.length < 1) return;
    unlockAudio();
    const idx = weightedIndex(segs.map((g) => g.weight), ctx.rng);
    if (idx < 0) return;
    spinningRef.current = true;
    setSpinning(true);
    setResult(null);
    const reduced = prefersReducedMotion();
    const dur = reduced ? 700 : Math.max(1500, s.secs * 1000);
    const extra = reduced ? 1 : Math.max(3, Math.round(s.secs * 0.9)) + Math.floor(Math.random() * 2);
    const from = rotRef.current;
    const to = targetRotation(bounds, idx, 0.15 + Math.random() * 0.7, from, extra);
    const t0 = performance.now();
    let lastIdx = indexAtPointer(bounds, from);
    let lastTick = 0;
    const frame = (now: number) => {
      const t = Math.min(1, (now - t0) / dur);
      rotRef.current = from + (to - from) * easeOut(t);
      const cur = indexAtPointer(bounds, rotRef.current);
      if (cur !== lastIdx) {
        lastIdx = cur;
        if (ctx.sound && now - lastTick > 32) { tick(ctx.volume * 0.7); lastTick = now; }
      }
      paint();
      if (t < 1) { rafRef.current = requestAnimationFrame(frame); return; }
      rotRef.current = ((to % TAU) + TAU) % TAU;
      paint();
      spinningRef.current = false;
      setSpinning(false);
      const win = live[idx];
      setResult({ label: win.label, line: win.line });
      setLiveMsg(tr("Hasil: {0}", win.label));
      ctx.addHistory({ mode: tr("Roda"), title: ctx.title, results: [win.label], seed: ctx.seed || undefined });
      ctx.confetti();
      if (ctx.sound) fanfare(ctx.volume);
    };
    rafRef.current = requestAnimationFrame(frame);
  }, [segs, bounds, live, s.secs, ctx, paint]);

  // Spasi / Enter memutar pada mode panggung (bukan saat mengetik).
  useEffect(() => {
    if (!ctx.stage) return;
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable || t.closest("[role=dialog]"))) return;
      if (e.code === "Space" || e.key === "Enter") { e.preventDefault(); spin(); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ctx.stage, spin]);

  const removeWinner = () => {
    if (!result) return;
    const lines = s.text.split(/\r?\n/);
    const labelAt = (i: number) => parseEntries(lines[i] ?? "")[0]?.label;
    let li = result.line;
    if (labelAt(li) !== result.label) li = lines.findIndex((_l, i) => labelAt(i) === result.label);
    if (li >= 0) {
      lines.splice(li, 1);
      patch({ text: lines.join("\n"), eliminated: [...s.eliminated, result.label] });
    }
    setResult(null);
  };

  const closeResult = () => {
    if (s.eliminate && result) removeWinner(); else setResult(null);
  };

  const importFile = async (f: File | undefined) => {
    if (!f) return;
    const txt = await f.text();
    // CSV: ambil kolom pertama (+ kolom kedua bila angka = bobot)
    const lines = txt.replace(/^\ufeff/, "").split(/\r?\n/).map((ln) => {
      const cells = ln.split(/[,;\t]/).map((x) => x.trim().replace(/^"|"$/g, ""));
      if (cells.length >= 2 && /^\d+(\.\d+)?$/.test(cells[1])) return `${cells[0]}*${cells[1]}`;
      return cells[0] ?? "";
    });
    patch({ text: lines.filter(Boolean).join("\n") });
  };

  const onHubImage = async (f: File | undefined) => {
    if (!f) return;
    try {
      const url = await fileToDataUrl(f);
      const img = new Image();
      img.onload = () => setHubImg(img);
      img.src = url;
    } catch { /* abaikan */ }
  };

  const exportPng = () => {
    const S = 1400;
    const c = document.createElement("canvas");
    c.width = c.height = S;
    const g = c.getContext("2d");
    if (!g) return;
    const R = (S / 2) * 0.9;
    const bmp = renderWheelBitmap(segs, Math.round(R * 2), { rim: "#1e293b", font: FONT });
    g.fillStyle = "#ffffff"; g.fillRect(0, 0, S, S);
    paintWheel(g, S, 1, bmp, rotRef.current, hubRef.current, FONT);
    c.toBlob((b) => { if (b) saveBlob(b); }, "image/png");
  };
  const saveBlob = (b: Blob) => { const u = URL.createObjectURL(b); const a = document.createElement("a"); a.href = u; a.download = "gamato-roda.png"; a.click(); setTimeout(() => URL.revokeObjectURL(u), 1000); };

  const sortAz = () => patch({ text: parseEntries(s.text).map((e) => s.text.split(/\r?\n/)[e.line].trim()).sort((a, b) => a.localeCompare(b)).join("\n") });
  const shuffleText = () => patch({ text: shuffle(s.text.split(/\r?\n/).filter((l) => l.trim()), Math.random).join("\n") });
  const dedupe = () => {
    const seen = new Set<string>();
    patch({ text: s.text.split(/\r?\n/).filter((l) => { const k = l.trim().toLowerCase(); if (!k || seen.has(k)) return false; seen.add(k); return true; }).join("\n") });
  };
  const restoreEliminated = () => patch({ text: [s.text.trim(), ...s.eliminated].filter(Boolean).join("\n"), eliminated: [] });

  const editor = (
    <>
      <Box title={tr("Daftar pilihan")}>
        <Textarea
          id="wheel-text"
          label={tr("Satu pilihan per baris")}
          rows={ctx.stage ? 8 : 9}
          value={s.text}
          onChange={(e) => patch({ text: e.target.value })}
          placeholder={tr("Nama*3 → peluang 3× lebih besar")}
          spellCheck={false}
        />
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {tr("{0} pilihan aktif · tambahkan *angka di akhir baris untuk bobot (mis. Hadiah utama*1, Zonk*5).", live.length)}
        </p>
        <div className="flex flex-wrap gap-1.5">
          <Btn variant="secondary" className="px-3 py-1.5 text-xs" onClick={shuffleText}><Shuffle className="h-3.5 w-3.5" />{tr("Acak urutan")}</Btn>
          <Btn variant="secondary" className="px-3 py-1.5 text-xs" onClick={sortAz}><ArrowDownAZ className="h-3.5 w-3.5" />A→Z</Btn>
          <Btn variant="secondary" className="px-3 py-1.5 text-xs" onClick={dedupe}><Eraser className="h-3.5 w-3.5" />{tr("Hapus duplikat")}</Btn>
          <Btn variant="secondary" className="px-3 py-1.5 text-xs" onClick={async () => { await copyText(s.text); }}><Copy className="h-3.5 w-3.5" />{tr("Salin")}</Btn>
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 focus-within:ring-2 focus-within:ring-indigo-500/40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
            <Upload className="h-3.5 w-3.5" />{tr("Impor .txt/.csv")}
            <input type="file" accept=".txt,.csv,text/plain,text/csv" className="sr-only" onChange={(e) => { void importFile(e.target.files?.[0]); e.target.value = ""; }} />
          </label>
          <Btn variant="danger" className="px-3 py-1.5 text-xs" onClick={() => patch({ text: "" })}><Trash2 className="h-3.5 w-3.5" />{tr("Kosongkan")}</Btn>
        </div>
        <div>
          <p className="mb-1.5 text-xs font-semibold text-slate-600 dark:text-slate-400">{tr("Contoh cepat")}</p>
          <div className="flex flex-wrap gap-1.5">
            {PRESETS().map((p) => <Chip key={p.id} onClick={() => patch({ text: p.text, eliminated: [] })}>{p.label}</Chip>)}
          </div>
        </div>
      </Box>

      <Box title={tr("Putaran")}>
        <div>
          <div className="mb-1 flex justify-between text-sm font-semibold text-slate-700 dark:text-slate-300"><span>{tr("Durasi putar")}</span><span className="text-indigo-600 dark:text-indigo-300">{s.secs} {tr("dtk")}</span></div>
          <GamatoSlider min={2} max={20} value={s.secs} onChange={(v) => patch({ secs: v })} aria-label={tr("Durasi putar")} />
        </div>
        <GamatoCheckbox checked={s.eliminate} onChange={(v) => patch({ eliminate: v })} label={tr("Mode eliminasi — pemenang dikeluarkan dari roda")} />
        {s.eliminated.length > 0 && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
            <p className="mb-1 font-semibold">{tr("Sudah keluar ({0}):", s.eliminated.length)}</p>
            <p className="break-words">{s.eliminated.join(", ")}</p>
            <Btn variant="secondary" className="mt-2 px-3 py-1.5 text-xs" onClick={restoreEliminated}><RotateCcw className="h-3.5 w-3.5" />{tr("Kembalikan semua ke roda")}</Btn>
          </div>
        )}
      </Box>

      <Box title={tr("Tampilan")}>
        <div className="flex flex-wrap gap-1.5">
          {WHEEL_PALETTES.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => patch({ palette: p.id })}
              aria-pressed={s.palette === p.id}
              aria-label={pick(`Palet ${p.name}`, `${p.name} palette`)}
              title={p.name}
              className={cn("flex h-9 w-14 overflow-hidden rounded-lg border-2 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500", s.palette === p.id ? "border-indigo-500 scale-105" : "border-transparent opacity-80 hover:opacity-100")}
            >
              {p.colors.slice(0, 5).map((c) => <span key={c} className="flex-1" style={{ background: c }} />)}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Input label={tr("Teks tengah")} value={s.centerText} maxLength={8} onChange={(e) => patch({ centerText: e.target.value })} />
          <div>
            <span className="mb-1.5 block text-sm font-semibold text-slate-700 dark:text-slate-300">{tr("Logo tengah")}</span>
            <div className="flex gap-1.5">
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 focus-within:ring-2 focus-within:ring-indigo-500/40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                <Upload className="h-3.5 w-3.5" />{tr("Unggah")}
                <input type="file" accept="image/*" className="sr-only" onChange={(e) => { void onHubImage(e.target.files?.[0]); e.target.value = ""; }} />
              </label>
              {hubImg && <Btn variant="secondary" className="px-3 py-2 text-xs" onClick={() => setHubImg(null)} aria-label={tr("Hapus logo")}><ImageOff className="h-3.5 w-3.5" /></Btn>}
            </div>
          </div>
        </div>
      </Box>

      <Box title={tr("Peluang tiap pilihan")}>
        {segs.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">{tr("Belum ada pilihan.")}</p>
        ) : (
          <ul className="max-h-56 space-y-1.5 overflow-y-auto pr-1" data-testid="wheel-odds">
            {segs.slice(0, 200).map((g, i) => (
              <li key={i} className="flex items-center gap-2 text-xs">
                <span className="h-3 w-3 shrink-0 rounded-sm ring-1 ring-black/10" style={{ background: g.color }} />
                <span className="min-w-0 flex-1 truncate text-slate-700 dark:text-slate-200">{g.label}</span>
                <span className="tabular-nums font-semibold text-slate-600 dark:text-slate-300">{((g.weight / total) * 100).toFixed(g.weight / total < 0.1 ? 1 : 0)}%</span>
              </li>
            ))}
          </ul>
        )}
        <div className="flex gap-1.5">
          <Btn variant="secondary" className="px-3 py-1.5 text-xs" onClick={exportPng} disabled={!segs.length}><Download className="h-3.5 w-3.5" />{tr("Unduh roda (PNG)")}</Btn>
          <Btn variant="ghost" className="px-3 py-1.5 text-xs" onClick={() => { resetS(); setResult(null); }}><RotateCcw className="h-3.5 w-3.5" />{tr("Atur ulang alat")}</Btn>
        </div>
      </Box>
    </>
  );

  const stageArea = (
    <div className="flex flex-col items-center gap-4">
      <div ref={wrapRef} className="relative w-full" style={{ maxWidth: ctx.stage ? 820 : 560 }}>
        <div className="relative mx-auto" style={{ width: size, height: size }}>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute rounded-full shadow-[0_14px_30px_rgba(15,23,42,0.30)]"
            style={{ width: size * 0.9, height: size * 0.9, left: size * 0.05, top: size * 0.075 }}
          />
          <canvas
            ref={cvRef}
            role="img"
            aria-label={tr("Roda dengan {0} pilihan", segs.length)}
            data-testid="wheel-canvas"
            onClick={spin}
            style={{ width: size, height: size, position: "relative", display: "block", cursor: spinning ? "default" : "pointer", touchAction: "manipulation" }}
          />
          {segs.length === 0 && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <p className="rounded-xl bg-white/90 px-4 py-2 text-sm font-semibold text-slate-700 shadow dark:bg-slate-900/90 dark:text-slate-200">{tr("Tambahkan pilihan di daftar")}</p>
            </div>
          )}
        </div>
      </div>
      <Btn
        onClick={spin}
        disabled={spinning || segs.length < 1}
        data-testid="wheel-spin"
        className={cn("px-10 py-3.5 text-base", ctx.stage && "px-14 py-4 text-lg !bg-indigo-600 !text-white hover:!bg-indigo-500 disabled:!bg-slate-500/40")}
      >
        <Play className="h-5 w-5" />{spinning ? tr("Berputar…") : tr("Putar roda")}
      </Btn>
      {ctx.stage && <p className="text-xs opacity-70">{tr("Tekan Spasi atau Enter untuk memutar · Esc untuk keluar")}</p>}
      <div className="sr-only" aria-live="polite" role="status">{liveMsg}</div>

      {result && (
        <div
          role="dialog"
          aria-modal="false"
          aria-label={tr("Hasil putaran")}
          data-testid="wheel-result"
          className={cn("w-full max-w-xl rounded-2xl border border-indigo-200 bg-white p-5 text-center text-slate-900 shadow-xl dark:border-indigo-500/40 dark:bg-slate-900 dark:text-white", ctx.stage && "fixed inset-x-4 bottom-4 z-[121] mx-auto max-w-3xl p-6 shadow-2xl")}
        >
          <p className="text-xs font-bold uppercase tracking-widest text-indigo-600 dark:text-indigo-300">{tr("Terpilih")}</p>
          <p
            className={cn("mt-1 break-words font-extrabold leading-tight", ctx.stage ? "text-4xl sm:text-6xl" : "text-3xl")}
            style={{ color: segs.find((g) => g.label === result.label)?.color && readableText(segs.find((g) => g.label === result.label)!.color) === "#ffffff" ? segs.find((g) => g.label === result.label)!.color : undefined }}
          >
            {result.label}
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <Btn onClick={spin} className="px-5 py-2 text-sm"><Play className="h-4 w-4" />{tr("Putar lagi")}</Btn>
            {s.eliminate && <Btn variant="danger" className="px-4 py-2 text-sm" onClick={removeWinner}><Ban className="h-4 w-4" />{tr("Keluarkan dari roda")}</Btn>}
            <Btn variant="secondary" className="px-4 py-2 text-sm" onClick={async () => { await copyText(result.label); }}><Copy className="h-4 w-4" />{tr("Salin")}</Btn>
            <Btn variant="ghost" className="px-4 py-2 text-sm" onClick={closeResult}>{tr("Tutup")}</Btn>
          </div>
          {s.eliminate && <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">{tr("Mode eliminasi aktif: menekan Tutup juga mengeluarkan pemenang dari roda.")}</p>}
        </div>
      )}
    </div>
  );

  return <PanelFrame editor={editor} stageArea={stageArea} />;
}

export { saveText };
