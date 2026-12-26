import { useCallback, useMemo, useRef, useState } from "react";
import { Pause, Play, RotateCcw, SkipBack, SkipForward } from "lucide-react";
import { GamatoCheckbox } from "@/components/ui/GamatoCheckbox";
import { usePersistentState } from "@/hooks/usePersistentState";
import { useTick } from "@/lib/ticker";
import { fmtClock } from "@/lib/timerSystem";
import { beep, speak, unlockAudio } from "@/lib/alarmSound";
import { tr, isEn } from "@/i18n";
import { Box, Chip, NumField } from "../picker/pickerShared";
import { DisplaySlot, useRunReport, useTimer, type TimerControl, type TimerView, type Tone } from "./timerShared";

interface Cfg { warm: number; work: number; rest: number; rounds: number; sets: number; setRest: number; cool: number; beeps: boolean; speak: boolean }
const initial = (): Cfg => ({ warm: 10, work: 20, rest: 10, rounds: 8, sets: 1, setRest: 60, cool: 0, beeps: true, speak: false });

type Kind = "warm" | "work" | "rest" | "setrest" | "cool";
interface Phase { kind: Kind; sec: number; round: number; set: number }

const KIND_NAME: Record<Kind, () => string> = {
  warm: () => tr("Pemanasan"), work: () => tr("Kerja"), rest: () => tr("Istirahat"), setrest: () => tr("Istirahat antar set"), cool: () => tr("Pendinginan"),
};

function buildPhases(c: Cfg): Phase[] {
  const out: Phase[] = [];
  if (c.warm > 0) out.push({ kind: "warm", sec: c.warm, round: 0, set: 1 });
  for (let st = 1; st <= c.sets; st++) {
    for (let r = 1; r <= c.rounds; r++) {
      if (c.work > 0) out.push({ kind: "work", sec: c.work, round: r, set: st });
      if (c.rest > 0 && r < c.rounds) out.push({ kind: "rest", sec: c.rest, round: r, set: st });
    }
    if (st < c.sets && c.setRest > 0) out.push({ kind: "setrest", sec: c.setRest, round: c.rounds, set: st });
  }
  if (c.cool > 0) out.push({ kind: "cool", sec: c.cool, round: 0, set: c.sets });
  return out;
}

interface Run { idx: number; running: boolean; endAt: number; left: number; done: boolean }
const idle = (phases: Phase[]): Run => ({ idx: 0, running: false, endAt: 0, left: (phases[0]?.sec ?? 0) * 1000, done: false });

const PRESETS: { id: string; label: () => string; cfg: Partial<Cfg> }[] = [
  { id: "tabata", label: () => "Tabata 20/10", cfg: { warm: 10, work: 20, rest: 10, rounds: 8, sets: 1, cool: 0 } },
  { id: "hiit", label: () => "HIIT 40/20", cfg: { warm: 30, work: 40, rest: 20, rounds: 10, sets: 1, cool: 30 } },
  { id: "3030", label: () => "30/30", cfg: { warm: 10, work: 30, rest: 30, rounds: 10, sets: 1, cool: 0 } },
  { id: "emom", label: () => "EMOM 10", cfg: { warm: 10, work: 60, rest: 0, rounds: 10, sets: 1, cool: 0 } },
  { id: "box", label: () => tr("Tinju 3 mnt"), cfg: { warm: 30, work: 180, rest: 60, rounds: 12, sets: 1, cool: 0 } },
  { id: "circuit", label: () => tr("Sirkuit 3 set"), cfg: { warm: 30, work: 40, rest: 20, rounds: 6, sets: 3, setRest: 90, cool: 60 } },
];

export function IntervalMode() {
  const T = useTimer();
  const [c, setC] = usePersistentState<Cfg>("gp-timer-interval-v1", initial());
  const phases = useMemo(() => buildPhases(c), [c]);
  const [run, setRun] = useState<Run>(() => idle(buildPhases(c)));
  const [now, setNow] = useState(() => Date.now());
  const runRef = useRef(run); runRef.current = run;
  const phRef = useRef(phases); phRef.current = phases;
  const cRef = useRef(c); cRef.current = c;
  const lastBeep = useRef(-1);

  const announce = useCallback((p: Phase) => {
    const cc = cRef.current;
    if (cc.beeps) beep(p.kind === "work" ? 1320 : 660, 380, T.settings.sound ? T.settings.volume : 0, "sine");
    if (cc.speak && T.settings.sound) speak(KIND_NAME[p.kind](), isEn ? "en-US" : "id-ID");
  }, [T]);

  const tickCb = useCallback(() => {
    const n = Date.now();
    setNow(n);
    const r = runRef.current;
    const ph = phRef.current;
    if (!r.running) return;
    if (n < r.endAt) {
      const sec = Math.ceil((r.endAt - n) / 1000);
      if (cRef.current.beeps && sec <= 3 && sec >= 1 && lastBeep.current !== sec * 1000 + r.idx) {
        lastBeep.current = sec * 1000 + r.idx;
        if (T.settings.sound) beep(880, 110, T.settings.volume);
      }
      return;
    }
    // fase berganti (carry-over agar tidak melenceng)
    let idx = r.idx, end = r.endAt;
    while (idx < ph.length && n >= end) { idx++; if (idx < ph.length) end += ph[idx].sec * 1000; }
    if (idx >= ph.length) {
      setRun({ idx: ph.length - 1, running: false, endAt: 0, left: 0, done: true });
      T.ring({ title: tr("Latihan selesai!"), body: tr("{0} ronde × {1} set tuntas.", cRef.current.rounds, cRef.current.sets) });
      return;
    }
    setRun({ idx, running: true, endAt: end, left: 0, done: false });
    if (T.settings.sound) announce(ph[idx]);
  }, [T, announce]);
  useTick(run.running, 100, tickCb);

  const cur = phases[Math.min(run.idx, phases.length - 1)];
  const left = run.running ? Math.max(0, run.endAt - now) : run.left;
  const remainTotal = phases.slice(run.idx + 1).reduce((a, p) => a + p.sec * 1000, 0) + left;
  const totalAll = phases.reduce((a, p) => a + p.sec * 1000, 0);
  useRunReport("interval", run.running, cur ? `${KIND_NAME[cur.kind]()} ${fmtClock(left, { ceil: true })}` : null);

  const toggle = () => {
    unlockAudio();
    if (!phases.length) return;
    const n = Date.now();
    setNow(n);
    setRun((r) => {
      if (r.done) { const f = idle(phases); return { ...f, running: true, endAt: n + f.left }; }
      if (r.running) return { ...r, running: false, left: Math.max(0, r.endAt - n) };
      return { ...r, running: true, endAt: n + (r.left > 0 ? r.left : (phases[r.idx]?.sec ?? 0) * 1000) };
    });
  };
  const jump = (to: number) => {
    const idx = Math.max(0, Math.min(phases.length - 1, to));
    const n = Date.now();
    setNow(n);
    setRun((r) => ({ idx, running: r.running, endAt: n + phases[idx].sec * 1000, left: phases[idx].sec * 1000, done: false }));
  };
  const reset = () => { T.dismiss(); setRun(idle(phases)); lastBeep.current = -1; };
  const patch = (p: Partial<Cfg>) => { setC((o) => ({ ...o, ...p })); setRun((r) => (r.running ? r : idle(buildPhases({ ...c, ...p })))); };

  const tone: Tone = !cur ? "idle" : run.done ? "done" : cur.kind === "work" ? "danger" : cur.kind === "rest" || cur.kind === "setrest" ? "rest" : "run";
  const controls: TimerControl[] = [
    { id: "prev", label: tr("Sebelumnya"), icon: <SkipBack className="h-4 w-4" />, onClick: () => jump(run.idx - 1), disabled: run.idx === 0 },
    { id: "toggle", label: run.running ? tr("Jeda") : run.done ? tr("Ulangi") : tr("Mulai"), icon: run.running ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />, onClick: toggle, primary: true, key: " ", disabled: !phases.length },
    { id: "next", label: tr("Lewati"), icon: <SkipForward className="h-4 w-4" />, onClick: () => jump(run.idx + 1), disabled: run.idx >= phases.length - 1, key: "s" },
    { id: "reset", label: tr("Reset"), icon: <RotateCcw className="h-4 w-4" />, onClick: reset, key: "r" },
  ];
  const view: TimerView = {
    label: cur ? `${KIND_NAME[cur.kind]()}${cur.kind === "work" || cur.kind === "rest" ? ` · ${tr("Ronde")} ${cur.round}/${c.rounds}` : ""}${c.sets > 1 && cur.round > 0 ? ` · ${tr("Set")} ${cur.set}/${c.sets}` : ""}` : tr("Interval"),
    time: fmtClock(left, { ceil: true }),
    sub: run.done ? tr("Selesai! Total {0}", fmtClock(totalAll)) : tr("Sisa total {0} dari {1}", fmtClock(remainTotal, { ceil: true }), fmtClock(totalAll)),
    progress: cur ? 1 - left / Math.max(1, cur.sec * 1000) : 0,
    tone,
    controls,
  };

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(300px,380px)_minmax(0,1fr)] lg:gap-6">
      <div className="order-2 min-w-0 space-y-4 lg:order-1">
        <Box title={tr("Contoh cepat")}>
          <div className="flex flex-wrap gap-1.5">
            {PRESETS.map((p) => <Chip key={p.id} onClick={() => patch(p.cfg)}>{p.label()}</Chip>)}
          </div>
        </Box>
        <Box title={tr("Susunan interval")}>
          <div className="grid grid-cols-2 gap-3">
            <NumField id="iv-warm" label={tr("Pemanasan")} value={c.warm} min={0} max={3600} suffix={tr("dtk")} onChange={(v) => patch({ warm: Math.floor(v) })} />
            <NumField id="iv-work" label={tr("Kerja")} value={c.work} min={1} max={3600} suffix={tr("dtk")} onChange={(v) => patch({ work: Math.floor(v) })} />
            <NumField id="iv-rest" label={tr("Istirahat")} value={c.rest} min={0} max={3600} suffix={tr("dtk")} onChange={(v) => patch({ rest: Math.floor(v) })} />
            <NumField id="iv-rounds" label={tr("Ronde per set")} value={c.rounds} min={1} max={200} onChange={(v) => patch({ rounds: Math.floor(v) })} />
            <NumField id="iv-sets" label={tr("Jumlah set")} value={c.sets} min={1} max={50} onChange={(v) => patch({ sets: Math.floor(v) })} />
            <NumField id="iv-setrest" label={tr("Istirahat antar set")} value={c.setRest} min={0} max={3600} suffix={tr("dtk")} onChange={(v) => patch({ setRest: Math.floor(v) })} />
            <NumField id="iv-cool" label={tr("Pendinginan")} value={c.cool} min={0} max={3600} suffix={tr("dtk")} onChange={(v) => patch({ cool: Math.floor(v) })} />
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400" data-testid="iv-total">{tr("Total durasi: {0} · {1} fase", fmtClock(totalAll), phases.length)}</p>
          <GamatoCheckbox checked={c.beeps} onChange={(v) => setC((o) => ({ ...o, beeps: v }))} label={tr("Bunyi bip 3-2-1 dan pergantian fase")} />
          <GamatoCheckbox checked={c.speak} onChange={(v) => setC((o) => ({ ...o, speak: v }))} label={tr("Ucapkan nama fase (suara browser)")} />
        </Box>
      </div>
      <div className="order-1 min-w-0 lg:order-2 lg:sticky lg:top-24"><DisplaySlot view={view} /></div>
    </div>
  );
}
