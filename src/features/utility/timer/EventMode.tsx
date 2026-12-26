import { useCallback, useEffect, useRef, useState } from "react";
import { CalendarClock, Plus, Trash2 } from "lucide-react";
import { Btn, Input } from "@/components/ui/primitives";
import { usePersistentState } from "@/hooks/usePersistentState";
import { useTick } from "@/lib/ticker";
import { cn } from "@/utils/cn";
import { LOCALE, tr } from "@/i18n";
import { Box, Chip, NumField } from "../picker/pickerShared";
import { DisplaySlot, uid, useRunReport, useTimer, type TimerView } from "./timerShared";

interface Ev { id: string; label: string; at: number }
interface ES { events: Ev[]; selected: string; name: string; date: string; hh: number; mm: number }
const pad = (n: number) => String(n).padStart(2, "0");
const isoDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const initial = (): ES => ({ events: [], selected: "", name: "", date: isoDate(new Date(Date.now() + 86400000 * 7)), hh: 9, mm: 0 });

function parts(ms: number) {
  const a = Math.abs(ms);
  const sec = Math.floor(a / 1000);
  return { d: Math.floor(sec / 86400), h: Math.floor((sec % 86400) / 3600), m: Math.floor((sec % 3600) / 60), s: sec % 60 };
}

export function EventMode() {
  const T = useTimer();
  const [s, setS] = usePersistentState<ES>("gp-timer-event-v1", initial());
  const [now, setNow] = useState(() => Date.now());
  const rung = useRef(new Set<string>());
  const sRef = useRef(s); sRef.current = s;
  const pastAtMount = useRef(new Set<string>());
  useEffect(() => { const n = Date.now(); s.events.forEach((e) => { if (e.at <= n) pastAtMount.current.add(e.id); }); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, []);

  const tickCb = useCallback(() => {
    const n = Date.now();
    setNow(n);
    for (const e of sRef.current.events) {
      if (e.at <= n && !rung.current.has(e.id) && !pastAtMount.current.has(e.id)) {
        rung.current.add(e.id);
        T.ring({ title: e.label || tr("Acara"), body: tr("Waktunya tiba!") });
      }
    }
  }, [T]);
  useTick(s.events.length > 0, 250, tickCb);

  const add = (label: string, at: number) => { if (!Number.isFinite(at)) return; const e = { id: uid(), label, at }; setS((o) => ({ ...o, events: [...o.events, e].sort((a, b) => a.at - b.at), selected: e.id, name: "" })); };
  const addFromForm = () => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s.date);
    if (!m) return;
    const at = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Math.min(23, s.hh), Math.min(59, s.mm), 0).getTime();
    add(s.name.trim(), at);
  };
  const newYear = () => { const y = new Date().getFullYear() + 1; add(tr("Tahun Baru {0}", y), new Date(y, 0, 1, 0, 0, 0).getTime()); };

  const sel = s.events.find((e) => e.id === s.selected) ?? s.events[0];
  const diff = sel ? sel.at - now : 0;
  const p = parts(diff);
  const past = sel ? diff <= 0 : false;
  const nextUp = s.events.find((e) => e.at > now);
  useRunReport("event", !!nextUp, nextUp ? (() => { const q = parts(nextUp.at - now); return q.d > 0 ? `${q.d}h ${pad(q.h)}:${pad(q.m)}:${pad(q.s)}` : `${pad(q.h)}:${pad(q.m)}:${pad(q.s)}`; })() : null);

  const tile = (v: number, label: string) => (
    <div className="min-w-0 flex-1 rounded-2xl bg-black/5 px-2 py-[clamp(.5rem,2vh,1.5rem)] dark:bg-white/10" key={label}>
      <p className="text-[clamp(2rem,11vw,9rem)] font-extrabold leading-none tabular-nums" data-testid={`ev-${label}`}>{label === "d" ? v : pad(v)}</p>
      <p className="mt-1 text-[clamp(.6rem,2vw,1.3rem)] font-semibold uppercase tracking-widest opacity-70">{label === "d" ? tr("Hari") : label === "h" ? tr("Jam") : label === "m" ? tr("Menit") : tr("Detik")}</p>
    </div>
  );

  const view: TimerView = {
    label: sel ? sel.label || tr("Acara") : tr("Hitung mundur acara"),
    time: sel ? `${p.d}d ${pad(p.h)}:${pad(p.m)}:${pad(p.s)}` : "—",
    sub: sel ? (past ? tr("Sudah lewat sejak {0}", new Date(sel.at).toLocaleString(LOCALE)) : tr("Tiba pada {0}", new Date(sel.at).toLocaleString(LOCALE))) : tr("Tambahkan acara di panel kiri"),
    tone: !sel ? "idle" : past ? "done" : diff < 3600000 ? "warn" : "run",
    controls: [],
    body: sel ? (
      <div className="w-full max-w-4xl">
        <div className="flex gap-[clamp(.4rem,1.5vw,1rem)]" role="timer" aria-live="off" data-testid="clock-time">{[tile(p.d, "d"), tile(p.h, "h"), tile(p.m, "m"), tile(p.s, "s")]}</div>
        {past && <p className="mt-3 text-sm font-bold text-red-600 dark:text-red-400">{tr("Acara sudah dimulai / terlewat")}</p>}
      </div>
    ) : <CalendarClock className="h-20 w-20 text-slate-300 dark:text-slate-600" aria-hidden="true" />,
  };

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(300px,380px)_minmax(0,1fr)] lg:gap-6">
      <div className="order-2 min-w-0 space-y-4 lg:order-1">
        <Box title={tr("Acara baru")}>
          <Input id="ev-name" label={tr("Nama acara")} value={s.name} maxLength={50} onChange={(e) => setS((o) => ({ ...o, name: e.target.value }))} placeholder={tr("mis. Ulang tahun, deadline, liburan")} />
          <Input id="ev-date" label={tr("Tanggal")} type="date" value={s.date} onChange={(e) => setS((o) => ({ ...o, date: e.target.value }))} />
          <div className="grid grid-cols-2 gap-3">
            <NumField id="ev-hh" label={tr("Jam (0–23)")} value={s.hh} min={0} max={23} onChange={(v) => setS((o) => ({ ...o, hh: Math.floor(v) }))} />
            <NumField id="ev-mm" label={tr("Menit (0–59)")} value={s.mm} min={0} max={59} onChange={(v) => setS((o) => ({ ...o, mm: Math.floor(v) }))} />
          </div>
          <div className="flex flex-wrap gap-2">
            <Btn onClick={addFromForm} data-testid="ev-add"><Plus className="h-4 w-4" />{tr("Tambah acara")}</Btn>
            <Chip onClick={newYear}>{tr("Tahun Baru berikutnya")}</Chip>
          </div>
        </Box>
        {s.events.length > 0 && (
          <Box title={tr("Daftar acara ({0})", s.events.length)}>
            <ul className="space-y-2" data-testid="ev-list">
              {s.events.map((e) => {
                const d = e.at - now;
                const q = parts(d);
                return (
                  <li key={e.id} className={cn("flex items-center gap-2 rounded-xl border p-2.5", sel?.id === e.id ? "border-indigo-400 bg-indigo-50/60 dark:border-indigo-500 dark:bg-indigo-500/10" : "border-slate-200 dark:border-slate-700")}>
                    <button type="button" onClick={() => setS((o) => ({ ...o, selected: e.id }))} aria-pressed={sel?.id === e.id} className="min-w-0 flex-1 text-left">
                      <span className="block truncate text-sm font-semibold text-slate-800 dark:text-slate-100">{e.label || tr("Acara")}</span>
                      <span className={cn("block text-xs tabular-nums", d <= 0 ? "text-red-600 dark:text-red-400" : "text-slate-600 dark:text-slate-300")}>{d <= 0 ? tr("Lewat {0} hari", q.d) : `${q.d}${tr("h")} ${pad(q.h)}:${pad(q.m)}:${pad(q.s)}`}</span>
                    </button>
                    <button type="button" onClick={() => setS((o) => ({ ...o, events: o.events.filter((x) => x.id !== e.id) }))} aria-label={tr("Hapus {0}", e.label || tr("Acara"))} className="rounded-lg p-1.5 text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10"><Trash2 className="h-4 w-4" /></button>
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
