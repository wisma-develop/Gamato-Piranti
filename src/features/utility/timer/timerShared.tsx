import { createContext, useContext, useEffect, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { BellOff, ExternalLink, Minimize2 } from "lucide-react";
import type { AlarmKind } from "@/lib/alarmSound";
import { setModeRunning, setTabTitle } from "@/lib/timerSystem";
import { cn } from "@/utils/cn";
import { tr } from "@/i18n";

export type StageTheme = "dark" | "light" | "neon" | "gold" | "ocean" | "black";
export type DisplayMode = "inline" | "full" | "popup";
export type Tone = "idle" | "run" | "warn" | "danger" | "done" | "rest";

export interface TimerSettings {
  sound: boolean; volume: number; alarm: AlarmKind; loops: number;
  notify: boolean; wake: boolean; vibrate: boolean; ms: boolean; theme: StageTheme;
}

export interface TimerCtx {
  settings: TimerSettings;
  display: DisplayMode;
  fullHost: HTMLElement | null;
  popupHost: HTMLElement | null;
  isLight: boolean;
  ringing: boolean;
  ring: (o: { title: string; body?: string }) => void;
  dismiss: () => void;
  closeDisplay: () => void;
}

export const TimerContext = createContext<TimerCtx | null>(null);
export const ModeActiveContext = createContext(true);

export function useTimer(): TimerCtx {
  const c = useContext(TimerContext);
  if (!c) throw new Error("TimerContext tidak tersedia");
  return c;
}

export interface TimerControl {
  id: string;
  label: string;
  icon?: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  primary?: boolean;
  /** Pintasan papan ketik di layar penuh/popup: " " (spasi), "r", "l", … */
  key?: string;
}

export interface TimerView {
  label?: string;
  time: string;
  sub?: string;
  progress?: number; // 0..1
  tone: Tone;
  controls: TimerControl[];
  /** Menggantikan jam besar (mis. bantalan jam catur, tabel lap, kotak hari/jam/menit). */
  body?: ReactNode;
}

export const STAGE_THEME: Record<StageTheme, { cls: string; swatch: string; light: boolean; name: () => string }> = {
  dark: { cls: "bg-gradient-to-br from-slate-950 via-indigo-950 to-slate-900 text-white", swatch: "#312e81", light: false, name: () => tr("Gelap") },
  light: { cls: "bg-gradient-to-br from-white via-indigo-50 to-sky-100 text-slate-900", swatch: "#e0e7ff", light: true, name: () => tr("Terang") },
  neon: { cls: "bg-black text-fuchsia-50 [background-image:radial-gradient(circle_at_20%_20%,rgba(217,70,239,.28),transparent_45%),radial-gradient(circle_at_80%_80%,rgba(34,211,238,.24),transparent_45%)]", swatch: "#d946ef", light: false, name: () => "Neon" },
  gold: { cls: "bg-gradient-to-br from-amber-950 via-stone-900 to-amber-900 text-amber-50", swatch: "#b45309", light: false, name: () => tr("Emas") },
  ocean: { cls: "bg-gradient-to-br from-sky-900 via-cyan-900 to-teal-900 text-white", swatch: "#0e7490", light: false, name: () => tr("Samudra") },
  black: { cls: "bg-black text-white", swatch: "#000000", light: false, name: () => tr("Hitam (OLED)") },
};

const TONE_DARK: Record<Tone, string> = { idle: "text-white", run: "text-white", warn: "text-amber-300", danger: "text-red-400", done: "text-red-400", rest: "text-emerald-300" };
const TONE_LIGHT: Record<Tone, string> = { idle: "text-slate-900", run: "text-slate-900", warn: "text-amber-600", danger: "text-red-600", done: "text-red-600", rest: "text-emerald-600" };
const TONE_INLINE: Record<Tone, string> = {
  idle: "text-slate-900 dark:text-white", run: "text-slate-900 dark:text-white", warn: "text-amber-600 dark:text-amber-300",
  danger: "text-red-600 dark:text-red-400", done: "text-red-600 dark:text-red-400", rest: "text-emerald-600 dark:text-emerald-300",
};
const BAR: Record<Tone, string> = { idle: "bg-slate-400", run: "bg-indigo-500", warn: "bg-amber-500", danger: "bg-red-500", done: "bg-red-500", rest: "bg-emerald-500" };

/** Satu permukaan jam; dipakai identik untuk inline, layar penuh, dan jendela popup. */
export function ClockSurface({ view, variant }: { view: TimerView; variant: DisplayMode }) {
  const t = useTimer();
  const full = variant !== "inline";
  const light = full && t.isLight;
  const toneCls = !full ? TONE_INLINE[view.tone] : light ? TONE_LIGHT[view.tone] : TONE_DARK[view.tone];
  const rootRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef(view);
  viewRef.current = view;

  // Pintasan papan ketik pada jendela pemilik (utama atau popup).
  useEffect(() => {
    if (!full) return;
    const win = rootRef.current?.ownerDocument.defaultView;
    if (!win) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable)) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key.toLowerCase();
      const c = viewRef.current.controls.find((x) => x.key === k && !x.disabled);
      if (!c) return;
      e.preventDefault();
      c.onClick();
    };
    const onKeyUp = (e: KeyboardEvent) => { if (e.key === " " && (e.target as HTMLElement | null)?.tagName === "BUTTON") e.preventDefault(); };
    win.addEventListener("keydown", onKey);
    win.addEventListener("keyup", onKeyUp);
    return () => { win.removeEventListener("keydown", onKey); win.removeEventListener("keyup", onKeyUp); };
  }, [full, variant]);

  const timeSize = variant === "full" ? "text-[clamp(4.5rem,21vw,26rem)] leading-none" : variant === "popup" ? "text-[clamp(2.75rem,21vw,9rem)] leading-none" : "text-6xl sm:text-7xl leading-none";
  const btn = full
    ? "px-[clamp(1rem,3vw,2.5rem)] py-[clamp(.6rem,1.6vw,1.2rem)] text-[clamp(.85rem,1.8vw,1.4rem)]"
    : "px-5 py-2.5 text-sm";

  return (
    <div
      ref={rootRef}
      data-testid={`clock-${variant}`}
      className={cn(
        "flex w-full flex-col items-center justify-center text-center",
        variant === "inline" && "rounded-3xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-700 dark:bg-slate-900 sm:p-8",
        variant === "full" && "min-h-[calc(100dvh-8rem)] gap-[clamp(.75rem,3vh,2rem)] px-4",
        variant === "popup" && "min-h-[100dvh] gap-[clamp(.4rem,2vh,1rem)] p-3",
      )}
    >
      {view.label && <p className={cn("max-w-full truncate font-bold uppercase tracking-[0.18em]", full ? (variant === "full" ? "text-[clamp(.9rem,2.2vw,2rem)]" : "text-[clamp(.65rem,3.6vw,1rem)]") : "text-xs", full ? "opacity-80" : "text-slate-600 dark:text-slate-300")} data-testid="clock-label">{view.label}</p>}
      {view.body ?? (
        <p role="timer" aria-live="off" data-testid="clock-time" className={cn("max-w-full font-extrabold tabular-nums tracking-tight", timeSize, toneCls, view.tone === "done" && "motion-safe:animate-pulse")}>{view.time}</p>
      )}
      {view.progress !== undefined && (
        <div className={cn("w-full max-w-3xl overflow-hidden rounded-full", full ? (light ? "bg-black/10" : "bg-white/15") : "bg-slate-200 dark:bg-slate-700", variant === "full" ? "h-[clamp(.5rem,1.4vh,1rem)]" : "h-2.5")} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(Math.max(0, Math.min(1, view.progress)) * 100)} aria-label={tr("Kemajuan")}>
          <div className={cn("h-full rounded-full transition-[width] duration-200 ease-linear", BAR[view.tone])} style={{ width: `${Math.max(0, Math.min(1, view.progress)) * 100}%` }} />
        </div>
      )}
      {view.sub && <p className={cn("max-w-full truncate", full ? (variant === "full" ? "text-[clamp(.95rem,2.4vw,2.2rem)] opacity-80" : "text-[clamp(.7rem,3.6vw,1.1rem)] opacity-80") : "text-sm text-slate-600 dark:text-slate-300")}>{view.sub}</p>}

      {t.ringing && (
        <button type="button" onClick={t.dismiss} data-testid="alarm-dismiss" className={cn("inline-flex items-center gap-2 rounded-xl bg-red-600 font-bold text-white shadow-lg hover:bg-red-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white motion-safe:animate-bounce", btn)}>
          <BellOff className="h-5 w-5" />{tr("Matikan alarm")}
        </button>
      )}

      {view.controls.length > 0 && (
        <div className="flex flex-wrap items-center justify-center gap-2">
          {view.controls.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={c.onClick}
              disabled={c.disabled}
              data-testid={`ctl-${c.id}`}
              title={c.key ? `${c.label} (${c.key === " " ? tr("Spasi") : c.key.toUpperCase()})` : c.label}
              className={cn(
                "inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/60 disabled:cursor-not-allowed disabled:opacity-40",
                btn,
                c.primary
                  ? full ? (light ? "bg-slate-900 text-white hover:bg-slate-700" : "bg-white text-slate-900 hover:bg-slate-200") : "bg-slate-900 text-white hover:bg-slate-800 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200"
                  : full ? (light ? "bg-black/10 text-slate-900 hover:bg-black/15" : "bg-white/15 text-white hover:bg-white/25") : "border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700",
              )}
            >
              {c.icon}{c.label}
            </button>
          ))}
        </div>
      )}
      {variant === "full" && <p className="text-xs opacity-60">{tr("Pintasan: Spasi = mulai/jeda · R = reset · Esc = keluar")}</p>}
    </div>
  );
}

/**
 * Tempat tampilan jam sebuah mode. inline → di tempat; full → di-portal ke lapisan layar penuh milik hub;
 * popup → di-portal ke dokumen jendela popup. Hanya mode yang sedang aktif yang boleh mengambil lapisan.
 */
export function DisplaySlot({ view }: { view: TimerView }) {
  const t = useTimer();
  const active = useContext(ModeActiveContext);
  if (!active || t.display === "inline") return <ClockSurface view={view} variant="inline" />;
  const target = t.display === "full" ? t.fullHost : t.popupHost;
  return (
    <>
      <div className="flex flex-col items-center justify-center gap-3 rounded-3xl border-2 border-dashed border-slate-300 bg-slate-50 p-10 text-center dark:border-slate-700 dark:bg-slate-900/60" data-testid="display-elsewhere">
        <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">{t.display === "full" ? tr("Jam sedang tampil di layar penuh.") : tr("Jam sedang tampil di jendela popup.")}</p>
        <button type="button" onClick={t.closeDisplay} className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 dark:bg-white dark:text-slate-900">
          {t.display === "full" ? <Minimize2 className="h-4 w-4" /> : <ExternalLink className="h-4 w-4" />}{tr("Kembali ke tampilan biasa")}
        </button>
        <div className="sr-only" role="timer" aria-live="off">{view.time}</div>
      </div>
      {target && createPortal(<ClockSurface view={view} variant={t.display} />, target)}
    </>
  );
}

/** Laporkan status berjalan + teks judul tab dari sebuah mode (hanya saat `running`). */
export function useRunReport(id: string, running: boolean, titleText: string | null): void {
  useEffect(() => { setModeRunning(id, running); return () => setModeRunning(id, false); }, [id, running]);
  useEffect(() => { setTabTitle(id, running ? titleText : null); }, [id, running, titleText]);
  useEffect(() => () => setTabTitle(id, null), [id]);
}

export const uid = (): string => Math.random().toString(36).slice(2, 10);
