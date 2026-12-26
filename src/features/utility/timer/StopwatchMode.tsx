import { useRef, useState } from "react";
import { Copy, Download, Flag, Pause, Play, RotateCcw } from "lucide-react";
import { Btn } from "@/components/ui/primitives";
import { usePersistentState } from "@/hooks/usePersistentState";
import { useTick } from "@/lib/ticker";
import { fmtClock } from "@/lib/timerSystem";
import { unlockAudio } from "@/lib/alarmSound";
import { cn } from "@/utils/cn";
import { tr } from "@/i18n";
import { Box, copyText, saveText } from "../picker/pickerShared";
import { DisplaySlot, useRunReport, type TimerControl, type TimerView } from "./timerShared";

interface Lap { n: number; lap: number; total: number }
interface SW { running: boolean; startAt: number; acc: number; laps: Lap[] }
const initial = (): SW => ({ running: false, startAt: 0, acc: 0, laps: [] });

export function StopwatchMode() {
  const [s, setS] = usePersistentState<SW>("gp-timer-stopwatch-v1", initial());
  const [now, setNow] = useState(() => Date.now());
  const ref = useRef(s);
  ref.current = s;
  useTick(s.running, 33, () => setNow(Date.now()));

  const elapsed = (n = now) => s.acc + (s.running ? Math.max(0, n - s.startAt) : 0);
  const el = elapsed();
  useRunReport("stopwatch", s.running, fmtClock(el));

  const toggle = () => { unlockAudio(); const n = Date.now(); setNow(n); setS((o) => (o.running ? { ...o, running: false, acc: o.acc + (n - o.startAt) } : { ...o, running: true, startAt: n })); };
  const lap = () => {
    const n = Date.now();
    setNow(n);
    setS((o) => {
      if (!o.running && o.acc === 0) return o;
      const total = o.acc + (o.running ? n - o.startAt : 0);
      const prev = o.laps[0]?.total ?? 0;
      return { ...o, laps: [{ n: o.laps.length + 1, lap: total - prev, total }, ...o.laps] };
    });
  };
  const reset = () => setS(initial());

  const laps = s.laps;
  const best = laps.length >= 3 ? Math.min(...laps.map((l) => l.lap)) : -1;
  const worst = laps.length >= 3 ? Math.max(...laps.map((l) => l.lap)) : -1;
  const csv = () => ["Lap,Waktu Lap,Total", ...[...laps].reverse().map((l) => `${l.n},${fmtClock(l.lap, { ms: true })},${fmtClock(l.total, { ms: true })}`)].join("\r\n");
  const txt = () => [...laps].reverse().map((l) => `#${l.n}  ${fmtClock(l.lap, { ms: true })}  (${fmtClock(l.total, { ms: true })})`).join("\n");

  const controls: TimerControl[] = [
    { id: "toggle", label: s.running ? tr("Jeda") : el > 0 ? tr("Lanjut") : tr("Mulai"), icon: s.running ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />, onClick: toggle, primary: true, key: " " },
    { id: "lap", label: tr("Lap"), icon: <Flag className="h-4 w-4" />, onClick: lap, disabled: !s.running && el === 0, key: "l" },
    { id: "reset", label: tr("Reset"), icon: <RotateCcw className="h-4 w-4" />, onClick: reset, disabled: el === 0 && laps.length === 0, key: "r" },
  ];
  const view: TimerView = {
    label: tr("Stopwatch"),
    time: fmtClock(el, { ms: true }),
    sub: laps.length ? tr("Lap terakhir: {0}", fmtClock(laps[0].lap, { ms: true })) : tr("Tekan Mulai, lalu Lap untuk mencatat putaran"),
    tone: s.running ? "run" : "idle",
    controls,
  };

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(300px,420px)] lg:gap-6">
      <div className="min-w-0"><DisplaySlot view={view} /></div>
      <Box title={tr("Lap ({0})", laps.length)}>
        <div className="flex flex-wrap gap-1.5">
          <Btn variant="secondary" className="px-3 py-1.5 text-xs" disabled={!laps.length} onClick={async () => { await copyText(txt()); }}><Copy className="h-3.5 w-3.5" />{tr("Salin")}</Btn>
          <Btn variant="secondary" className="px-3 py-1.5 text-xs" disabled={!laps.length} onClick={() => saveText("gamato-lap.csv", csv(), "text/csv")}><Download className="h-3.5 w-3.5" />CSV</Btn>
        </div>
        {laps.length === 0 ? <p className="text-xs text-slate-500 dark:text-slate-400">{tr("Belum ada lap.")}</p> : (
          <div className="max-h-96 overflow-y-auto" data-testid="sw-laps">
            <table className="w-full text-sm tabular-nums">
              <thead className="sticky top-0 bg-white text-left text-xs text-slate-500 dark:bg-slate-900 dark:text-slate-400"><tr><th className="py-1 font-semibold">#</th><th className="font-semibold">{tr("Lap")}</th><th className="text-right font-semibold">{tr("Total")}</th></tr></thead>
              <tbody>
                {laps.map((l) => (
                  <tr key={l.n} className={cn("border-t border-slate-100 dark:border-slate-800", l.lap === best && "text-emerald-600 dark:text-emerald-400", l.lap === worst && "text-red-600 dark:text-red-400")}>
                    <td className="py-1.5 font-semibold">{l.n}</td><td>{fmtClock(l.lap, { ms: true })}</td><td className="text-right">{fmtClock(l.total, { ms: true })}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {laps.length >= 3 && <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">{tr("Hijau = tercepat, merah = terlambat.")}</p>}
          </div>
        )}
      </Box>
    </div>
  );
}
