import { useCallback, useRef, useState } from "react";
import { ArrowDown, ArrowUp, Copy, Pause, Play, Plus, RotateCcw, SkipBack, SkipForward, Trash2 } from "lucide-react";
import { Btn } from "@/components/ui/primitives";
import { GamatoCheckbox } from "@/components/ui/GamatoCheckbox";
import { usePersistentState } from "@/hooks/usePersistentState";
import { useTick } from "@/lib/ticker";
import { fmtClock } from "@/lib/timerSystem";
import { unlockAudio } from "@/lib/alarmSound";
import { cn } from "@/utils/cn";
import { pick, tr } from "@/i18n";
import { Box, Chip, NumField, copyText } from "../picker/pickerShared";
import { DisplaySlot, uid, useRunReport, useTimer, type TimerControl, type TimerView, type Tone } from "./timerShared";

interface Item { id: string; name: string; min: number }
interface Cfg { items: Item[]; auto: boolean; warnSec: number; ringZero: boolean }
const mk = (name: string, min: number): Item => ({ id: uid(), name, min });
const initial = (): Cfg => ({
  items: [mk(pick("Pembukaan", "Opening"), 5), mk(pick("Pembahasan utama", "Main discussion"), 20), mk(pick("Tanya jawab", "Q&A"), 10), mk(pick("Penutup", "Wrap-up"), 5)],
  auto: false, warnSec: 60, ringZero: true,
});

interface Run { idx: number; acc: number; runStart: number | null; finished: boolean; actual: number[] }
const fresh = (): Run => ({ idx: 0, acc: 0, runStart: null, finished: false, actual: [] });

export function MeetingMode() {
  const T = useTimer();
  const [c, setC] = usePersistentState<Cfg>("gp-timer-meeting-v1", initial());
  const [run, setRun] = useState<Run>(fresh);
  const [now, setNow] = useState(() => Date.now());
  const runRef = useRef(run); runRef.current = run;
  const cRef = useRef(c); cRef.current = c;
  const rung = useRef(-1);

  const items = c.items;
  const cur = items[Math.min(run.idx, items.length - 1)];
  const running = run.runStart !== null;
  const elapsedOf = (r: Run, n: number) => r.acc + (r.runStart !== null ? Math.max(0, n - r.runStart) : 0);
  const el = elapsedOf(run, now);
  const rem = cur ? cur.min * 60000 - el : 0;

  const goNext = useCallback((n: number) => {
    const r = runRef.current;
    const its = cRef.current.items;
    const spent = elapsedOf(r, n);
    const actual = [...r.actual]; actual[r.idx] = spent;
    if (r.idx + 1 >= its.length) setRun({ ...r, actual, finished: true, runStart: null, acc: spent });
    else setRun({ idx: r.idx + 1, acc: 0, runStart: r.runStart !== null ? n : null, finished: false, actual });
    rung.current = -1;
  }, []);

  const tickCb = useCallback(() => {
    const n = Date.now();
    setNow(n);
    const r = runRef.current;
    const its = cRef.current.items;
    const it = its[r.idx];
    if (!it || r.runStart === null) return;
    const remaining = it.min * 60000 - elapsedOf(r, n);
    if (remaining <= 0 && rung.current !== r.idx) {
      rung.current = r.idx;
      if (cRef.current.ringZero) T.ring({ title: it.name || tr("Agenda"), body: tr("Waktu agenda habis") });
      if (cRef.current.auto) goNext(n);
    }
  }, [T, goNext]);
  useTick(running, 200, tickCb);
  useRunReport("meeting", running, cur ? `${rem < 0 ? "−" : ""}${fmtClock(Math.abs(rem), { ceil: rem >= 0 })}` : null);

  const toggle = () => {
    unlockAudio();
    const n = Date.now();
    setNow(n);
    setRun((r) => {
      if (r.finished) return { ...fresh(), runStart: n };
      return r.runStart !== null ? { ...r, acc: elapsedOf(r, n), runStart: null } : { ...r, runStart: n };
    });
  };
  const next = () => goNext(Date.now());
  const prev = () => { setNow(Date.now()); setRun((r) => ({ ...r, idx: Math.max(0, r.idx - 1), acc: 0, runStart: r.runStart !== null ? Date.now() : null, finished: false })); rung.current = -1; };
  const reset = () => { T.dismiss(); setRun(fresh()); rung.current = -1; };

  const setItem = (id: string, p: Partial<Item>) => setC((o) => ({ ...o, items: o.items.map((i) => (i.id === id ? { ...i, ...p } : i)) }));
  const move = (i: number, d: number) => setC((o) => { const a = o.items.slice(); const j = i + d; if (j < 0 || j >= a.length) return o; [a[i], a[j]] = [a[j], a[i]]; return { ...o, items: a }; });
  const planned = items.reduce((a, i) => a + i.min * 60000, 0);
  const spentSoFar = run.actual.reduce((a, v) => a + (v ?? 0), 0) + (run.finished ? 0 : el);

  const tone: Tone = !cur ? "idle" : run.finished ? "done" : rem < 0 ? "danger" : rem <= c.warnSec * 1000 && running ? "warn" : running ? "run" : "idle";
  const controls: TimerControl[] = [
    { id: "prev", label: tr("Sebelumnya"), icon: <SkipBack className="h-4 w-4" />, onClick: prev, disabled: run.idx === 0 && !run.finished },
    { id: "toggle", label: running ? tr("Jeda") : run.finished ? tr("Ulangi") : tr("Mulai"), icon: running ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />, onClick: toggle, primary: true, key: " ", disabled: !items.length },
    { id: "next", label: tr("Berikutnya"), icon: <SkipForward className="h-4 w-4" />, onClick: next, disabled: !cur || run.finished, key: "n" },
    { id: "reset", label: tr("Reset"), icon: <RotateCcw className="h-4 w-4" />, onClick: reset, key: "r" },
  ];
  const view: TimerView = {
    label: run.finished ? tr("Agenda selesai") : cur ? `${tr("Agenda")} ${run.idx + 1}/${items.length} · ${cur.name || tr("Tanpa nama")}` : tr("Rapat"),
    time: run.finished ? fmtClock(spentSoFar) : cur ? (rem >= 0 ? fmtClock(rem, { ceil: true }) : fmtClock(rem)) : "00:00",
    sub: run.finished ? tr("Terpakai {0} dari rencana {1}", fmtClock(spentSoFar), fmtClock(planned)) : rem < 0 ? tr("Lewat waktu · terpakai total {0} / {1}", fmtClock(spentSoFar), fmtClock(planned)) : tr("Terpakai total {0} dari rencana {1}", fmtClock(spentSoFar), fmtClock(planned)),
    progress: cur && !run.finished ? Math.min(1, el / Math.max(1, cur.min * 60000)) : run.finished ? 1 : 0,
    tone,
    controls,
  };

  const summary = () => items.map((i, k) => {
    const a = run.actual[k];
    return `${k + 1}. ${i.name} — ${tr("rencana")} ${i.min} ${tr("mnt")}${a !== undefined ? `, ${tr("aktual")} ${fmtClock(a)}` : ""}`;
  }).join("\n");

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(300px,420px)_minmax(0,1fr)] lg:gap-6">
      <div className="order-2 min-w-0 space-y-4 lg:order-1">
        <Box title={tr("Susunan agenda")}>
          <div className="flex flex-wrap gap-1.5">
            <Chip onClick={() => setC((o) => ({ ...o, items: [mk(pick("Pembukaan", "Opening"), 5), mk(pick("Pembahasan utama", "Main discussion"), 20), mk(pick("Tanya jawab", "Q&A"), 10), mk(pick("Penutup", "Wrap-up"), 5)] }))}>{pick("Rapat 40 mnt", "Meeting 40 min")}</Chip>
            <Chip onClick={() => setC((o) => ({ ...o, items: [mk(pick("Presentasi", "Presentation"), 10)] }))}>{pick("Presentasi 10 mnt", "Talk 10 min")}</Chip>
            <Chip onClick={() => setC((o) => ({ ...o, items: [mk(pick("Pembukaan", "Opening"), 3), mk(pick("Argumen", "Argument"), 5), mk(pick("Sanggahan", "Rebuttal"), 3), mk(pick("Penutup", "Closing"), 2)] }))}>{pick("Debat", "Debate")}</Chip>
            <Chip onClick={() => setC((o) => ({ ...o, items: [mk(pick("Standup", "Standup"), 15)] }))}>Standup 15</Chip>
          </div>
          <ul className="space-y-2" data-testid="mt-items">
            {items.map((it, i) => (
              <li key={it.id} className={cn("grid grid-cols-[minmax(0,1fr)_84px_auto] items-end gap-2 rounded-xl border p-2", i === run.idx && !run.finished ? "border-indigo-400 bg-indigo-50/60 dark:border-indigo-500 dark:bg-indigo-500/10" : "border-slate-200 dark:border-slate-700")}>
                <div>
                  <label htmlFor={`mt-n-${it.id}`} className="sr-only">{tr("Nama agenda")} {i + 1}</label>
                  <input id={`mt-n-${it.id}`} value={it.name} maxLength={50} onChange={(e) => setItem(it.id, { name: e.target.value })} placeholder={tr("Nama agenda")} className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100" />
                </div>
                <NumField id={`mt-m-${it.id}`} label={tr("Menit")} value={it.min} min={1} max={600} onChange={(v) => setItem(it.id, { min: Math.max(1, Math.floor(v)) })} />
                <div className="flex gap-0.5 pb-0.5">
                  <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label={tr("Naikkan")} className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-30 dark:text-slate-300 dark:hover:bg-slate-800"><ArrowUp className="h-4 w-4" /></button>
                  <button type="button" onClick={() => move(i, 1)} disabled={i === items.length - 1} aria-label={tr("Turunkan")} className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-30 dark:text-slate-300 dark:hover:bg-slate-800"><ArrowDown className="h-4 w-4" /></button>
                  <button type="button" onClick={() => setC((o) => ({ ...o, items: o.items.filter((x) => x.id !== it.id) }))} aria-label={tr("Hapus agenda {0}", i + 1)} className="rounded-lg p-1.5 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10"><Trash2 className="h-4 w-4" /></button>
                </div>
              </li>
            ))}
          </ul>
          <Btn variant="secondary" onClick={() => setC((o) => ({ ...o, items: [...o.items, mk("", 5)] }))} data-testid="mt-add"><Plus className="h-4 w-4" />{tr("Tambah agenda")}</Btn>
          <p className="text-xs text-slate-500 dark:text-slate-400">{tr("Total rencana: {0}", fmtClock(planned))}</p>
        </Box>
        <Box title={tr("Aturan")}>
          <NumField id="mt-warn" label={tr("Peringatan kuning pada sisa")} value={c.warnSec} min={0} max={3600} suffix={tr("dtk")} onChange={(v) => setC((o) => ({ ...o, warnSec: Math.floor(v) }))} />
          <GamatoCheckbox checked={c.auto} onChange={(v) => setC((o) => ({ ...o, auto: v }))} label={tr("Pindah otomatis ke agenda berikutnya saat waktu habis")} />
          <GamatoCheckbox checked={c.ringZero} onChange={(v) => setC((o) => ({ ...o, ringZero: v }))} label={tr("Bunyikan alarm saat waktu agenda habis")} />
          <p className="text-xs text-slate-500 dark:text-slate-400">{tr("Bila waktu terlewati dan tidak pindah otomatis, jam merah menghitung kelebihan waktu.")}</p>
        </Box>
        {(run.finished || run.actual.length > 0) && (
          <Box title={tr("Ringkasan")}>
            <pre className="whitespace-pre-wrap rounded-xl bg-slate-50 p-3 text-xs text-slate-800 dark:bg-slate-800 dark:text-slate-100" data-testid="mt-summary">{summary()}</pre>
            <Btn variant="secondary" className="px-3 py-1.5 text-xs" onClick={async () => { await copyText(summary()); }}><Copy className="h-3.5 w-3.5" />{tr("Salin")}</Btn>
          </Box>
        )}
      </div>
      <div className="order-1 min-w-0 lg:order-2 lg:sticky lg:top-24"><DisplaySlot view={view} /></div>
    </div>
  );
}
