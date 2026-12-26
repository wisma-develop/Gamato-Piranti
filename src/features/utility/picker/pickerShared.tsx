import { createContext, forwardRef, useCallback, useContext, useEffect, useImperativeHandle, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Settings2, X } from "lucide-react";
import type { Rng } from "@/lib/pickEngine";
import { downloadBlob } from "@/lib/file";
import { cn } from "@/utils/cn";
import { tr } from "@/i18n";

export interface HistoryItem { id: number; t: number; mode: string; title: string; results: string[]; seed?: string }

export interface PickCtx {
  rng: Rng;
  sound: boolean;
  volume: number;
  stage: boolean;
  seed: string;
  title: string;
  addHistory: (h: Omit<HistoryItem, "id" | "t">) => void;
  confetti: () => void;
  reduced: boolean;
}

const noop = () => {};
export const PickContext = createContext<PickCtx>({
  rng: Math.random, sound: false, volume: 0.5, stage: false, seed: "", title: "", addHistory: noop, confetti: noop, reduced: false,
});
export const usePick = () => useContext(PickContext);

export const prefersReducedMotion = (): boolean => typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

export function saveText(name: string, text: string, mime = "text/plain"): void {
  downloadBlob(new Blob(["\ufeff", text], { type: `${mime};charset=utf-8` }), name);
}

export async function copyText(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    try {
      const ta = document.createElement("textarea");
      ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    } catch { return false; }
  }
}

/** Editor kiri + area panggung kanan. Pada mode panggung: area panggung penuh + laci pengaturan yang bisa dibuka. */
export function PanelFrame({ editor, stageArea, className }: { editor: ReactNode; stageArea: ReactNode; className?: string }) {
  const { stage } = usePick();
  const [drawer, setDrawer] = useState(false);
  useEffect(() => { if (!stage) setDrawer(false); }, [stage]);
  if (!stage) {
    return (
      <div className={cn("grid gap-5 lg:gap-6 lg:grid-cols-[minmax(300px,380px)_minmax(0,1fr)] items-start", className)}>
        <div className="space-y-4 min-w-0 order-2 lg:order-1">{editor}</div>
        <div className="min-w-0 order-1 lg:order-2 lg:sticky lg:top-24">{stageArea}</div>
      </div>
    );
  }
  return (
    <div className="relative flex min-h-[calc(100dvh-6.5rem)] flex-col">
      <div className="flex-1 min-w-0 flex flex-col justify-center">{stageArea}</div>
      <button
        type="button"
        onClick={() => setDrawer((v) => !v)}
        aria-expanded={drawer}
        className="fixed bottom-4 left-4 z-[125] inline-flex items-center gap-2 rounded-full bg-white/90 px-4 py-2.5 text-sm font-semibold text-slate-800 shadow-lg ring-1 ring-black/10 backdrop-blur hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
      >
        <Settings2 className="h-4 w-4" />{tr("Pengaturan")}
      </button>
      {drawer && (
        <aside
          role="dialog"
          aria-label={tr("Pengaturan")}
          className="fixed bottom-16 left-4 top-16 z-[125] w-[min(92vw,400px)] overflow-y-auto rounded-2xl bg-slate-50 p-4 text-slate-900 shadow-2xl ring-1 ring-black/10 dark:bg-slate-900 dark:text-slate-100"
        >
          <div className="mb-3 flex items-center justify-between">
            <span className="text-sm font-bold">{tr("Pengaturan")}</span>
            <button type="button" onClick={() => setDrawer(false)} aria-label={tr("Tutup")} className="rounded-lg p-1.5 hover:bg-slate-200 dark:hover:bg-slate-800"><X className="h-4 w-4" /></button>
          </div>
          <div className="space-y-4">{editor}</div>
        </aside>
      )}
    </div>
  );
}

/** Kartu kecil bergaya Gamato untuk grup pengaturan. */
export function Box({ title, children, className }: { title?: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn("rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-3 text-slate-900 dark:text-slate-100", className)}>
      {title && <p className="text-xs font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">{title}</p>}
      {children}
    </div>
  );
}

export function Chip({ active, onClick, children, title }: { active?: boolean; onClick: () => void; children: ReactNode; title?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-pressed={active}
      className={cn(
        "rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40",
        active
          ? "border-indigo-500 bg-indigo-600 text-white"
          : "border-slate-200 bg-white text-slate-700 hover:border-indigo-300 hover:bg-indigo-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700",
      )}
    >
      {children}
    </button>
  );
}

export function NumField({ label, value, onChange, min, max, step = 1, suffix, id }: { label: string; value: number; onChange: (n: number) => void; min?: number; max?: number; step?: number; suffix?: string; id?: string }) {
  const [txt, setTxt] = useState(String(value));
  useEffect(() => { setTxt((t) => (Number(t) === value ? t : String(value))); }, [value]);
  const fid = id ?? `nf-${label.replace(/\W+/g, "-")}`;
  return (
    <div>
      <label htmlFor={fid} className="mb-1.5 block text-sm font-semibold text-slate-700 dark:text-slate-300">{label}</label>
      <div className="relative">
        <input
          id={fid}
          type="number"
          inputMode="decimal"
          value={txt}
          min={min}
          max={max}
          step={step}
          onChange={(e) => {
            setTxt(e.target.value);
            const n = Number(e.target.value);
            if (e.target.value !== "" && Number.isFinite(n)) onChange(Math.min(max ?? Infinity, Math.max(min ?? -Infinity, n)));
          }}
          onBlur={() => setTxt(String(value))}
          className={cn("w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 shadow-sm focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/10 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100", suffix && "pr-12")}
        />
        {suffix && <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-500 dark:text-slate-400">{suffix}</span>}
      </div>
    </div>
  );
}

// ───────────────────────────────────────────── Konfeti

export interface ConfettiApi { fire: () => void }

interface Particle { x: number; y: number; vx: number; vy: number; w: number; h: number; rot: number; vr: number; color: string; life: number }

export const ConfettiLayer = forwardRef<ConfettiApi>(function ConfettiLayer(_p, ref) {
  const cv = useRef<HTMLCanvasElement>(null);
  const parts = useRef<Particle[]>([]);
  const raf = useRef(0);

  const loop = useCallback(() => {
    const c = cv.current;
    const g = c?.getContext("2d");
    if (!c || !g) return;
    g.clearRect(0, 0, c.width, c.height);
    const dpr = c.width / Math.max(1, c.clientWidth);
    const next: Particle[] = [];
    for (const p of parts.current) {
      p.vy += 0.16 * dpr; p.vx *= 0.995; p.x += p.vx; p.y += p.vy; p.rot += p.vr; p.life -= 1;
      if (p.life <= 0 || p.y > c.height + 30) continue;
      g.save(); g.translate(p.x, p.y); g.rotate(p.rot); g.globalAlpha = Math.min(1, p.life / 30);
      g.fillStyle = p.color; g.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); g.restore();
      next.push(p);
    }
    parts.current = next;
    if (next.length) raf.current = requestAnimationFrame(loop);
    else { g.clearRect(0, 0, c.width, c.height); raf.current = 0; }
  }, []);

  useImperativeHandle(ref, () => ({
    fire() {
      if (prefersReducedMotion()) return;
      const c = cv.current;
      if (!c) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      c.width = Math.round(c.clientWidth * dpr);
      c.height = Math.round(c.clientHeight * dpr);
      const colors = ["#ef4444", "#f59e0b", "#22c55e", "#06b6d4", "#6366f1", "#ec4899", "#facc15"];
      const add = (ox: number, dir: number) => {
        for (let i = 0; i < 70; i++) {
          const a = (-Math.PI / 2) + dir * (Math.random() * 0.9) + (Math.random() - 0.5) * 0.4;
          const v = (7 + Math.random() * 9) * dpr;
          parts.current.push({ x: ox * c.width, y: c.height * 0.92, vx: Math.cos(a) * v, vy: Math.sin(a) * v, w: (5 + Math.random() * 6) * dpr, h: (3 + Math.random() * 5) * dpr, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4, color: colors[i % colors.length], life: 90 + Math.random() * 70 });
        }
      };
      add(0.12, 1); add(0.88, -1);
      if (!raf.current) raf.current = requestAnimationFrame(loop);
    },
  }), [loop]);

  useEffect(() => () => { if (raf.current) cancelAnimationFrame(raf.current); }, []);

  return createPortal(<canvas ref={cv} aria-hidden="true" data-testid="confetti" className="pointer-events-none fixed inset-0 z-[130] h-full w-full" />, document.body);
});

// ───────────────────────────────────────────── Format

export const fmtTime = (t: number): string =>
  new Date(t).toLocaleString(undefined, { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", second: "2-digit" });

export const csvCell = (s: string): string => (/[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
