import { localDate } from "@/lib/safety";
import { useCallback, useRef, useState } from "react";
import { Pause, Play, RotateCcw, SkipForward } from "lucide-react";
import { Input } from "@/components/ui/primitives";
import { GamatoCheckbox } from "@/components/ui/GamatoCheckbox";
import { usePersistentState } from "@/hooks/usePersistentState";
import { useTick } from "@/lib/ticker";
import { fmtClock } from "@/lib/timerSystem";
import { unlockAudio } from "@/lib/alarmSound";
import { tr } from "@/i18n";
import { Box, NumField } from "../picker/pickerShared";
import { DisplaySlot, useRunReport, useTimer, type TimerControl, type TimerView } from "./timerShared";

type Phase = "focus" | "short" | "long";
interface PS {
  focus: number; short: number; long: number; every: number; auto: boolean; task: string;
  phase: Phase; running: boolean; endAt: number; left: number; session: number; day: string; today: number;
}
const todayKey = () => localDate();
const initial = (): PS => ({ focus: 25, short: 5, long: 15, every: 4, auto: true, task: "", phase: "focus", running: false, endAt: 0, left: 25 * 60000, session: 0, day: todayKey(), today: 0 });
const durOf = (s: PS, p: Phase) => (p === "focus" ? s.focus : p === "short" ? s.short : s.long) * 60000;
const phaseName = (p: Phase) => (p === "focus" ? tr("Fokus") : p === "short" ? tr("Istirahat singkat") : tr("Istirahat panjang"));

export function PomodoroMode() {
  const T = useTimer();
  const [s, setS] = usePersistentState<PS>("gp-timer-pomodoro-v1", initial());
  const [now, setNow] = useState(() => Date.now());
  const ref = useRef(s);
  ref.current = s;

  const left = s.running ? Math.max(0, s.endAt - now) : s.left;
  const total = durOf(s, s.phase);

  const advance = useCallback((ringIt: boolean) => {
    const c = ref.current;
    const n = Date.now();
    const day = todayKey();
    let { session, today } = c;
    if (c.day !== day) today = 0;
    let next: Phase;
    if (c.phase === "focus") { session += 1; today += 1; next = session % Math.max(1, c.every) === 0 ? "long" : "short"; } else next = "focus";
    const dur = durOf(c, next);
    if (ringIt) T.ring({ title: c.phase === "focus" ? tr("Sesi fokus selesai!") : tr("Istirahat selesai"), body: c.phase === "focus" ? tr("Saatnya {0}.", phaseName(next).toLowerCase()) : tr("Kembali fokus.") });
    setS((o) => ({ ...o, phase: next, session, today, day, running: o.auto, endAt: o.auto ? n + dur : 0, left: dur }));
    setNow(n);
  }, [T, setS]);

  const tickCb = useCallback(() => {
    const n = Date.now();
    setNow(n);
    const c = ref.current;
    if (c.running && c.endAt <= n) advance(true);
  }, [advance]);
  useTick(s.running, 200, tickCb);
  useRunReport("pomodoro", s.running, `${s.phase === "focus" ? "🍅" : "☕"} ${fmtClock(left, { ceil: true })}`);

  const toggle = () => {
    unlockAudio();
    const n = Date.now();
    setNow(n);
    setS((o) => (o.running ? { ...o, running: false, left: Math.max(0, o.endAt - n) } : { ...o, running: true, endAt: n + (o.left > 0 ? o.left : durOf(o, o.phase)) }));
  };
  const reset = () => { T.dismiss(); setS((o) => ({ ...o, phase: "focus", running: false, endAt: 0, left: o.focus * 60000, session: 0 })); };
  const skip = () => advance(false);
  const setLen = (k: "focus" | "short" | "long", v: number) => setS((o) => {
    const nv = Math.max(1, Math.min(180, Math.floor(v)));
    const next = { ...o, [k]: nv } as PS;
    // Perbarui sisa waktu bila sedang tidak berjalan dan fase yang diubah adalah fase aktif
    if (!o.running && o.phase === k) next.left = nv * 60000;
    return next;
  });

  const controls: TimerControl[] = [
    { id: "toggle", label: s.running ? tr("Jeda") : tr("Mulai"), icon: s.running ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />, onClick: toggle, primary: true, key: " " },
    { id: "skip", label: tr("Lewati"), icon: <SkipForward className="h-4 w-4" />, onClick: skip, key: "s" },
    { id: "reset", label: tr("Reset"), icon: <RotateCcw className="h-4 w-4" />, onClick: reset, key: "r" },
  ];
  const view: TimerView = {
    label: `${phaseName(s.phase)}${s.task.trim() ? ` · ${s.task.trim()}` : ""}`,
    time: fmtClock(left, { ceil: true }),
    sub: tr("Sesi ke-{0} dari {1} · hari ini selesai: {2}", (s.session % Math.max(1, s.every)) + 1, s.every, s.day === todayKey() ? s.today : 0),
    progress: total > 0 ? 1 - left / total : 0,
    tone: s.phase === "focus" ? (s.running ? "run" : "idle") : "rest",
    controls,
  };

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(300px,380px)_minmax(0,1fr)] lg:gap-6">
      <div className="order-2 min-w-0 space-y-4 lg:order-1">
        <Box title={tr("Pengaturan Pomodoro")}>
          <Input id="pomo-task" label={tr("Tugas yang dikerjakan")} value={s.task} maxLength={50} onChange={(e) => setS((o) => ({ ...o, task: e.target.value }))} placeholder={tr("mis. Menulis laporan")} />
          <div className="grid grid-cols-3 gap-2">
            <NumField id="pomo-focus" label={tr("Fokus")} value={s.focus} min={1} max={180} suffix={tr("mnt")} onChange={(v) => setLen("focus", v)} />
            <NumField id="pomo-short" label={tr("Singkat")} value={s.short} min={1} max={180} suffix={tr("mnt")} onChange={(v) => setLen("short", v)} />
            <NumField id="pomo-long" label={tr("Panjang")} value={s.long} min={1} max={180} suffix={tr("mnt")} onChange={(v) => setLen("long", v)} />
          </div>
          <NumField id="pomo-every" label={tr("Istirahat panjang setiap … sesi fokus")} value={s.every} min={1} max={12} onChange={(v) => setS((o) => ({ ...o, every: Math.floor(v) }))} />
          <GamatoCheckbox checked={s.auto} onChange={(v) => setS((o) => ({ ...o, auto: v }))} label={tr("Mulai fase berikutnya otomatis")} />
        </Box>
        <Box title={tr("Hari ini")}>
          <p className="text-sm text-slate-700 dark:text-slate-200" data-testid="pomo-today">{tr("Sesi fokus selesai")}: <b className="tabular-nums">{s.day === todayKey() ? s.today : 0}</b> · {tr("total fokus")} <b className="tabular-nums">{(s.day === todayKey() ? s.today : 0) * s.focus} {tr("mnt")}</b></p>
        </Box>
      </div>
      <div className="order-1 min-w-0 lg:order-2 lg:sticky lg:top-24"><DisplaySlot view={view} /></div>
    </div>
  );
}
