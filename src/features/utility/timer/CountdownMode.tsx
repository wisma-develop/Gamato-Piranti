import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pause, Play, Plus, RotateCcw, Trash2, Repeat, Minus, Pencil, Check } from "lucide-react";
import { Btn, Input } from "@/components/ui/primitives";
import { usePersistentState } from "@/hooks/usePersistentState";
import { useTick } from "@/lib/ticker";
import { fmtClock } from "@/lib/timerSystem";
import { unlockAudio } from "@/lib/alarmSound";
import { cn } from "@/utils/cn";
import { tr } from "@/i18n";
import { Box, Chip, NumField } from "../picker/pickerShared";
import { DisplaySlot, uid, useRunReport, useTimer, type TimerControl, type TimerView, type Tone } from "./timerShared";

type Status = "idle" | "running" | "paused" | "done";
interface CT { id: string; label: string; total: number; status: Status; endAt: number; left: number; repeat: boolean }
interface CState { timers: CT[]; selected: string; h: number; m: number; s: number; name: string }

const MAX_MS = 100 * 3600 * 1000 - 1000;
const initial = (): CState => ({ timers: [], selected: "", h: 0, m: 5, s: 0, name: "" });
const PRESETS = [1, 3, 5, 10, 15, 25, 30, 45, 60];

const leftOf = (t: CT, now: number): number => (t.status === "running" ? Math.max(0, t.endAt - now) : t.left);

export function CountdownMode() {
  const T = useTimer();
  const [s, setS] = usePersistentState<CState>("gp-timer-countdown-v1", initial());
  const [now, setNow] = useState(() => Date.now());
  const [editing, setEditing] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const ref = useRef(s);
  ref.current = s;

  // Pemulihan setelah muat ulang: timer yang seharusnya sudah selesai ditandai selesai (tanpa membunyikan alarm basi).
  useEffect(() => {
    const t0 = Date.now();
    setS((o) => ({ ...o, timers: o.timers.map((t) => (t.status === "running" && t.endAt <= t0 ? { ...t, status: "done" as const, left: 0 } : t)) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const anyRunning = s.timers.some((t) => t.status === "running");
  const check = useCallback(() => {
    const n = Date.now();
    setNow(n);
    const cur = ref.current;
    const finished = cur.timers.filter((t) => t.status === "running" && t.endAt <= n);
    if (!finished.length) return;
    setS((o) => ({
      ...o,
      timers: o.timers.map((t) => {
        if (t.status !== "running" || t.endAt > n) return t;
        return t.repeat ? { ...t, endAt: n + t.total, left: t.total } : { ...t, status: "done" as const, left: 0 };
      }),
    }));
    for (const t of finished) T.ring({ title: t.label || tr("Timer"), body: t.repeat ? tr("Waktu habis — diulang otomatis") : tr("Waktu habis") });
  }, [T, setS]);
  useTick(anyRunning, 100, check);
  useEffect(() => { if (anyRunning) check(); }, [anyRunning, check]);

  const update = (id: string, f: (t: CT) => CT) => setS((o) => ({ ...o, timers: o.timers.map((t) => (t.id === id ? f(t) : t)) }));

  const add = (start: boolean, presetMin?: number) => {
    const total = presetMin !== undefined ? presetMin * 60000 : (s.h * 3600 + s.m * 60 + s.s) * 1000;
    if (total < 1000) return;
    unlockAudio();
    const t0 = Date.now();
    const name = presetMin !== undefined ? "" : s.name.trim();
    const t: CT = { id: uid(), label: name, total: Math.min(total, MAX_MS), status: start ? "running" : "idle", endAt: start ? t0 + Math.min(total, MAX_MS) : 0, left: Math.min(total, MAX_MS), repeat: false };
    setS((o) => ({ ...o, timers: [...o.timers, t], selected: t.id, name: presetMin !== undefined ? o.name : "" }));
  };

  const start = (id: string) => { unlockAudio(); update(id, (t) => (t.status === "running" ? t : { ...t, status: "running", endAt: Date.now() + (t.status === "done" || t.left <= 0 ? t.total : t.left), left: t.status === "done" || t.left <= 0 ? t.total : t.left })); setNow(Date.now()); };
  const pause = (id: string) => update(id, (t) => (t.status === "running" ? { ...t, status: "paused", left: Math.max(0, t.endAt - Date.now()) } : t));
  const reset = (id: string) => { T.dismiss(); update(id, (t) => ({ ...t, status: "idle", left: t.total, endAt: 0 })); };
  const addTime = (id: string, ms: number) => update(id, (t) => {
    const nt = Math.max(1000, Math.min(MAX_MS, t.total + ms));
    if (t.status === "running") return { ...t, total: nt, endAt: Math.max(Date.now() + 1000, t.endAt + ms) };
    if (t.status === "done") return { ...t, total: nt, left: Math.max(1000, ms), status: "paused" };
    return { ...t, total: nt, left: Math.max(1000, Math.min(nt, t.left + ms)) };
  });
  const remove = (id: string) => setS((o) => { const timers = o.timers.filter((t) => t.id !== id); return { ...o, timers, selected: o.selected === id ? (timers[0]?.id ?? "") : o.selected }; });
  const startAll = () => { unlockAudio(); setS((o) => ({ ...o, timers: o.timers.map((t) => (t.status === "running" ? t : { ...t, status: "running" as const, endAt: Date.now() + (t.status === "done" || t.left <= 0 ? t.total : t.left) })) })); };
  const pauseAll = () => setS((o) => ({ ...o, timers: o.timers.map((t) => (t.status === "running" ? { ...t, status: "paused" as const, left: Math.max(0, t.endAt - Date.now()) } : t)) }));

  const sel = s.timers.find((t) => t.id === s.selected) ?? s.timers[0];
  const nextToEnd = useMemo(() => {
    const run = s.timers.filter((t) => t.status === "running").sort((a, b) => a.endAt - b.endAt)[0];
    return run;
  }, [s.timers]);
  const shown = sel ?? nextToEnd;

  const left = shown ? leftOf(shown, now) : 0;
  const frac = shown ? (shown.total > 0 ? left / shown.total : 0) : 0;
  const tone: Tone = !shown ? "idle" : shown.status === "done" ? "done" : shown.status === "running" ? (left <= 10000 ? "danger" : frac <= 0.2 ? "warn" : "run") : "idle";
  useRunReport("countdown", anyRunning, nextToEnd ? `${fmtClock(Math.max(0, nextToEnd.endAt - now), { ceil: true })}` : null);

  const controls: TimerControl[] = shown ? [
    shown.status === "running"
      ? { id: "toggle", label: tr("Jeda"), icon: <Pause className="h-4 w-4" />, onClick: () => pause(shown.id), primary: true, key: " " }
      : { id: "toggle", label: shown.status === "done" ? tr("Ulangi") : shown.status === "paused" ? tr("Lanjut") : tr("Mulai"), icon: <Play className="h-4 w-4" />, onClick: () => start(shown.id), primary: true, key: " " },
    { id: "reset", label: tr("Reset"), icon: <RotateCcw className="h-4 w-4" />, onClick: () => reset(shown.id), key: "r" },
    { id: "plus", label: "+1 " + tr("mnt"), icon: <Plus className="h-4 w-4" />, onClick: () => addTime(shown.id, 60000), key: "+" },
  ] : [];

  const view: TimerView = {
    label: shown ? shown.label || tr("Timer") : tr("Timer"),
    time: shown ? fmtClock(left, { ms: T.settings.ms && shown.status === "running" && left < 60000, ceil: true }) : "00:00",
    sub: shown ? (shown.status === "done" ? tr("Waktu habis") : tr("Total {0}", fmtClock(shown.total))) : tr("Tambahkan timer di panel kiri"),
    progress: shown ? frac : undefined,
    tone,
    controls,
  };

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(300px,380px)_minmax(0,1fr)] lg:gap-6">
      <div className="order-2 min-w-0 space-y-4 lg:order-1">
        <Box title={tr("Timer baru")}>
          <Input id="cd-name" label={tr("Nama (opsional)")} value={s.name} maxLength={40} onChange={(e) => setS((o) => ({ ...o, name: e.target.value }))} placeholder={tr("mis. Rebus telur")} />
          <div className="grid grid-cols-3 gap-2">
            <NumField id="cd-h" label={tr("Jam")} value={s.h} min={0} max={99} onChange={(v) => setS((o) => ({ ...o, h: Math.floor(v) }))} />
            <NumField id="cd-m" label={tr("Menit")} value={s.m} min={0} max={999} onChange={(v) => setS((o) => ({ ...o, m: Math.floor(v) }))} />
            <NumField id="cd-s" label={tr("Detik")} value={s.s} min={0} max={999} onChange={(v) => setS((o) => ({ ...o, s: Math.floor(v) }))} />
          </div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label={tr("Timer cepat")}>
            {PRESETS.map((m) => <Chip key={m} onClick={() => add(true, m)} title={tr("Mulai {0} menit", m)}>{m} {tr("mnt")}</Chip>)}
          </div>
          <div className="flex gap-2">
            <Btn onClick={() => add(true)} data-testid="cd-add-start" className="flex-1"><Play className="h-4 w-4" />{tr("Tambah & mulai")}</Btn>
            <Btn variant="secondary" onClick={() => add(false)} data-testid="cd-add"><Plus className="h-4 w-4" />{tr("Tambah")}</Btn>
          </div>
        </Box>
        {s.timers.length > 0 && (
          <Box title={tr("Daftar timer ({0})", s.timers.length)}>
            <div className="flex gap-1.5">
              <Btn variant="secondary" className="px-3 py-1.5 text-xs" onClick={startAll}><Play className="h-3.5 w-3.5" />{tr("Mulai semua")}</Btn>
              <Btn variant="secondary" className="px-3 py-1.5 text-xs" onClick={pauseAll}><Pause className="h-3.5 w-3.5" />{tr("Jeda semua")}</Btn>
              <Btn variant="danger" className="px-3 py-1.5 text-xs" onClick={() => setS((o) => ({ ...o, timers: [], selected: "" }))}><Trash2 className="h-3.5 w-3.5" />{tr("Hapus semua")}</Btn>
            </div>
            <ul className="space-y-2" data-testid="cd-list">
              {s.timers.map((t) => {
                const l = leftOf(t, now);
                const isSel = shown?.id === t.id;
                return (
                  <li key={t.id} data-testid="cd-item" className={cn("rounded-xl border p-3 transition", isSel ? "border-indigo-400 bg-indigo-50/60 dark:border-indigo-500 dark:bg-indigo-500/10" : "border-slate-200 dark:border-slate-700")}>
                    <div className="flex items-center gap-2">
                      {editing === t.id ? (
                        <>
                          <input autoFocus aria-label={tr("Nama timer")} value={editName} maxLength={40} onChange={(e) => setEditName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { update(t.id, (x) => ({ ...x, label: editName.trim() })); setEditing(null); } if (e.key === "Escape") setEditing(null); }} className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2 py-1 text-sm dark:border-slate-600 dark:bg-slate-800 dark:text-white" />
                          <button type="button" aria-label={tr("Simpan nama")} onClick={() => { update(t.id, (x) => ({ ...x, label: editName.trim() })); setEditing(null); }} className="rounded-lg p-1.5 text-emerald-600 hover:bg-emerald-50 dark:hover:bg-slate-800"><Check className="h-4 w-4" /></button>
                        </>
                      ) : (
                        <button type="button" onClick={() => setS((o) => ({ ...o, selected: t.id }))} aria-pressed={isSel} className="min-w-0 flex-1 truncate text-left text-sm font-semibold text-slate-800 dark:text-slate-100">{t.label || tr("Timer")}</button>
                      )}
                      <span className={cn("shrink-0 text-sm font-bold tabular-nums", t.status === "done" ? "text-red-600 dark:text-red-400" : "text-slate-800 dark:text-slate-100")} data-testid="cd-item-time">{fmtClock(l, { ceil: true })}</span>
                    </div>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700"><div className={cn("h-full rounded-full", t.status === "done" ? "bg-red-500" : "bg-indigo-500")} style={{ width: `${t.total ? (l / t.total) * 100 : 0}%` }} /></div>
                    <div className="mt-2 flex flex-wrap items-center gap-1">
                      {t.status === "running"
                        ? <button type="button" onClick={() => pause(t.id)} aria-label={tr("Jeda {0}", t.label || tr("Timer"))} className="rounded-lg p-1.5 text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"><Pause className="h-4 w-4" /></button>
                        : <button type="button" onClick={() => start(t.id)} aria-label={tr("Mulai {0}", t.label || tr("Timer"))} className="rounded-lg p-1.5 text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"><Play className="h-4 w-4" /></button>}
                      <button type="button" onClick={() => reset(t.id)} aria-label={tr("Reset {0}", t.label || tr("Timer"))} className="rounded-lg p-1.5 text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"><RotateCcw className="h-4 w-4" /></button>
                      <button type="button" onClick={() => addTime(t.id, -60000)} aria-label={tr("Kurangi 1 menit")} className="rounded-lg p-1.5 text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"><Minus className="h-4 w-4" /></button>
                      <button type="button" onClick={() => addTime(t.id, 60000)} aria-label={tr("Tambah 1 menit")} className="rounded-lg p-1.5 text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"><Plus className="h-4 w-4" /></button>
                      <button type="button" onClick={() => { setEditing(t.id); setEditName(t.label); }} aria-label={tr("Ganti nama")} className="rounded-lg p-1.5 text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"><Pencil className="h-4 w-4" /></button>
                      <button type="button" onClick={() => update(t.id, (x) => ({ ...x, repeat: !x.repeat }))} aria-pressed={t.repeat} aria-label={tr("Ulangi otomatis")} title={tr("Ulangi otomatis")} className={cn("rounded-lg p-1.5 hover:bg-slate-100 dark:hover:bg-slate-800", t.repeat ? "text-indigo-600 dark:text-indigo-300" : "text-slate-500 dark:text-slate-400")}><Repeat className="h-4 w-4" /></button>
                      <button type="button" onClick={() => remove(t.id)} aria-label={tr("Hapus {0}", t.label || tr("Timer"))} className="ml-auto rounded-lg p-1.5 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10"><Trash2 className="h-4 w-4" /></button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </Box>
        )}
      </div>
      <div className="order-1 min-w-0 lg:order-2 lg:sticky lg:top-24"><DisplaySlot view={view} /></div>
    </div>
  );
}
