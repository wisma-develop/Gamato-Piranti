import { safeMsg } from "@/lib/safety";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Download, Loader2, X, Film } from "lucide-react";
import { GamatoPlayer } from "@/components/ui/GamatoPlayer";
import { Btn } from "@/components/ui/primitives";
import { downloadBlob } from "@/lib/file";
import { sanitizeFileName } from "@/utils/sanitize";
import { formatTime } from "@/lib/videoEngine";
import type { RenderResult } from "@/lib/videoRender";
import type { VideoContainer, VideoContainerChoice } from "@/lib/videoContainer";
import { cn } from "@/utils/cn";
import { keepAwake } from "@/lib/permissions";
import { tr } from "@/i18n";

export const card = "bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 p-5 shadow-sm space-y-4";
export const cap = "text-xs font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400";

const VIDEO_EXT = /\.(mp4|m4v|mov|webm|mkv|avi|ogv|3gp|ts|mts|m2ts)$/i;
export const isVideoFile = (f: File) => f.type.startsWith("video/") || VIDEO_EXT.test(f.name);

export const fmtBytes = (n: number): string => (n >= 1048576 ? `${(n / 1048576).toFixed(2)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);

/** "asli" = pertahankan jenis container sumber (mp4/mov/webm); selain itu mp4. */
export function resolveContainer(choice: VideoContainerChoice, file?: File): VideoContainer {
  if (choice !== "asli") return choice;
  const n = file?.name.toLowerCase() ?? "";
  const t = file?.type ?? "";
  if (n.endsWith(".webm") || t === "video/webm") return "webm";
  if (n.endsWith(".mov") || t === "video/quicktime") return "mov";
  return "mp4";
}

/** Parse "1:23.45", "83.5", "00:01:23" → detik. NaN bila tidak valid. */
export function parseTime(s: string): number {
  const t = s.trim().replace(",", ".");
  if (!t) return NaN;
  const parts = t.split(":");
  if (parts.length > 3 || parts.some((p) => p === "" || isNaN(Number(p)))) return NaN;
  return parts.reduce((acc, p) => acc * 60 + Number(p), 0);
}

export function fmtClock(sec: number): string {
  if (!isFinite(sec) || sec < 0) sec = 0;
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec - h * 3600 - m * 60;
  const ss = s.toFixed(2).padStart(5, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${String(m).padStart(2, "0")}:${ss}`;
}

/** Kolom waktu mm:ss.cc — menerima ketikan bebas, dikomit saat blur/Enter. */
export function TimeField({ value, onCommit, min = 0, max, label, testId }: { value: number; onCommit: (v: number) => void; min?: number; max?: number; label: string; testId?: string }) {
  const [txt, setTxt] = useState(fmtClock(value));
  const [focus, setFocus] = useState(false);
  useEffect(() => {
    if (!focus) setTxt(fmtClock(value));
  }, [value, focus]);
  const commit = () => {
    const v = parseTime(txt);
    if (!isNaN(v)) onCommit(Math.min(max ?? Infinity, Math.max(min, v)));
    setTxt(fmtClock(isNaN(v) ? value : Math.min(max ?? Infinity, Math.max(min, v))));
  };
  return (
    <input
      data-testid={testId}
      aria-label={label}
      inputMode="decimal"
      value={txt}
      onFocus={() => setFocus(true)}
      onBlur={() => {
        setFocus(false);
        commit();
      }}
      onChange={(e) => setTxt(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
      }}
      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100 text-center focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
    />
  );
}

/** Geser frame / detik pada elemen <video> pratinjau. */
export function seekBy(v: HTMLVideoElement | null, delta: number, duration: number) {
  if (!v) return;
  v.pause();
  v.currentTime = Math.min(Math.max(0, v.currentTime + delta), duration);
}

// ─── Hook pekerjaan render ───────────────────────────────────────────────────

export interface RenderJobResult extends RenderResult {
  url: string;
  size: number;
}

export function useRenderJob() {
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<RenderJobResult | null>(null);
  const [startedAt, setStartedAt] = useState(0);
  const [now, setNow] = useState(0);
  const ctl = useRef({ cancelled: false });
  const urlRef = useRef<string | null>(null);

  const clear = useCallback(() => {
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = null;
    setResult(null);
    setError(null);
  }, []);

  useEffect(() => () => { if (urlRef.current) URL.revokeObjectURL(urlRef.current); }, []);
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setNow(Date.now()), 400);
    return () => clearInterval(t);
  }, [running]);

  const run = useCallback(
    async (fn: (c: { cancelled: boolean }, onProgress: (p: number) => void) => Promise<RenderResult>) => {
      clear();
      ctl.current = { cancelled: false };
      setRunning(true);
      setProgress(0);
      setStartedAt(Date.now());
      setNow(Date.now());
      const releaseAwake = await keepAwake().catch(() => () => {});
      try {
        const r = await fn(ctl.current, setProgress);
        const url = URL.createObjectURL(r.blob);
        urlRef.current = url;
        setResult({ ...r, url, size: r.blob.size });
        return r;
      } catch (e: any) {
        if (ctl.current.cancelled || e?.message === "Dibatalkan.") setError(tr("Proses dibatalkan."));
        else setError(safeMsg(e) || tr("Gagal memproses video."));
        return null;
      } finally {
        releaseAwake();
        setRunning(false);
      }
    },
    [clear]
  );

  const cancel = useCallback(() => {
    ctl.current.cancelled = true;
  }, []);

  const elapsed = running ? Math.max(0, (now - startedAt) / 1000) : 0;
  const eta = running && progress > 0.03 ? elapsed / progress - elapsed : null;
  return { running, progress, error, result, run, cancel, clear, elapsed, eta };
}

export function RenderProgress({ job, label }: { job: ReturnType<typeof useRenderJob>; label?: string }) {
  if (!job.running) return null;
  return (
    <div className="space-y-1.5" role="status" aria-live="polite">
      <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
        <div className="h-full bg-indigo-500 transition-all" style={{ width: `${Math.round(job.progress * 100)}%` }} />
      </div>
      <p className="text-xs text-slate-500 dark:text-slate-400 flex justify-between gap-2">
        <span>
          {label ?? tr("Memproses…")} {Math.round(job.progress * 100)}%
        </span>
        <span>{job.eta != null ? tr("sisa ±{0} dtk", Math.max(1, Math.round(job.eta))) : ""}</span>
      </p>
      <button type="button" onClick={job.cancel} className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-red-600">
        <X className="w-3 h-3" /> {tr("Batalkan")}
      </button>
    </div>
  );
}

export function RunButton({ job, onClick, disabled, icon, children }: { job: ReturnType<typeof useRenderJob>; onClick: () => void; disabled?: boolean; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <Btn onClick={onClick} disabled={job.running || disabled} className="w-full gap-2" data-testid="run-export">
      {job.running ? <Loader2 className="w-4 h-4 animate-spin" /> : icon}
      {job.running ? tr("Memproses…") : children}
    </Btn>
  );
}

export function ResultCard({ job, baseName, suffix, extra, hideDownload }: { job: ReturnType<typeof useRenderJob>; baseName: string; suffix: string; extra?: React.ReactNode; hideDownload?: boolean }) {
  const r = job.result;
  if (!r) return null;
  return (
    <div className={card} data-testid="result-card">
      <p className="text-sm font-bold text-slate-700 dark:text-slate-200 flex items-center gap-2">
        <Film className="w-4 h-4 text-indigo-500" /> {tr("Hasil")}
      </p>
      <GamatoPlayer src={r.url} compact />
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-slate-600 dark:text-slate-300">
        <dt className="text-slate-500">{tr("Ukuran file")}</dt>
        <dd className="font-semibold text-right" data-testid="result-size">{fmtBytes(r.size)}</dd>
        <dt className="text-slate-500">{tr("Resolusi")}</dt>
        <dd className="font-semibold text-right">{r.width}×{r.height}</dd>
        <dt className="text-slate-500">{tr("Durasi")}</dt>
        <dd className="font-semibold text-right">{formatTime(r.duration)}</dd>
        <dt className="text-slate-500">{tr("Kodek")}</dt>
        <dd className="font-semibold text-right">{r.videoCodec.toUpperCase()}{r.audioCodec ? ` + ${r.audioCodec.toUpperCase()}` : ""}</dd>
      </dl>
      {r.note && <p className="text-[11px] leading-snug text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-500/10 rounded-xl px-3 py-2">{r.note}</p>}
      {extra}
      {!hideDownload && (
        <Btn onClick={() => downloadBlob(r.blob, `${sanitizeFileName(baseName) || "video"}-${suffix}.${r.ext}`)} className="w-full gap-2" data-testid="download-result">
          <Download className="w-4 h-4" />
          {tr("Unduh Video ({0})", r.label)}
        </Btn>
      )}
    </div>
  );
}

/** Pilihan resolusi/fps keluaran yang dipakai beberapa alat. */
export const RES_OPTIONS = [
  { v: 0, label: tr("Sama dengan sumber") },
  { v: 2160, label: "2160p (4K)" },
  { v: 1440, label: "1440p" },
  { v: 1080, label: "1080p (Full HD)" },
  { v: 720, label: "720p (HD)" },
  { v: 480, label: "480p" },
  { v: 360, label: "360p" },
  { v: 240, label: "240p" },
];
export const FPS_OPTIONS = [
  { v: 0, label: tr("Sama dengan sumber") },
  { v: 60, label: "60 fps" },
  { v: 50, label: "50 fps" },
  { v: 30, label: "30 fps" },
  { v: 25, label: "25 fps" },
  { v: 24, label: "24 fps" },
  { v: 15, label: "15 fps" },
];

/** Ukuran keluaran dari tinggi sasaran (rasio dijaga, genap). `targetH` 0 = ukuran sumber. */
export function scaledDims(w: number, h: number, targetH: number) {
  const th = targetH > 0 && targetH < h ? targetH : h;
  const tw = Math.round((w * th) / h);
  return { w: Math.max(2, tw - (tw % 2)), h: Math.max(2, th - (th % 2)) };
}

export function pickFps(srcFps: number, choice: number): number {
  const f = choice > 0 ? choice : Math.round(srcFps || 30);
  return Math.min(60, Math.max(1, f));
}

export const cx = cn;
