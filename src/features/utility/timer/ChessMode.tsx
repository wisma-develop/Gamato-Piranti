import { useCallback, useRef, useState } from "react";
import { Pause, Play, RotateCcw, Repeat } from "lucide-react";
import { Input } from "@/components/ui/primitives";
import { GamatoCheckbox } from "@/components/ui/GamatoCheckbox";
import { usePersistentState } from "@/hooks/usePersistentState";
import { useTick } from "@/lib/ticker";
import { fmtClock } from "@/lib/timerSystem";
import { beep, unlockAudio } from "@/lib/alarmSound";
import { cn } from "@/utils/cn";
import { pick, tr } from "@/i18n";
import { Box, Chip, NumField } from "../picker/pickerShared";
import { DisplaySlot, useRunReport, useTimer, type TimerControl, type TimerView } from "./timerShared";

type Side = "A" | "B";
interface Cfg { minutes: number; inc: number; delay: number; nameA: string; nameB: string; facing: boolean }
const initial = (): Cfg => ({ minutes: 5, inc: 0, delay: 0, nameA: pick("Putih", "White"), nameB: pick("Hitam", "Black"), facing: false });

interface Game { left: Record<Side, number>; turn: Side | null; status: "idle" | "running" | "paused" | "over"; lastAt: number; moves: Record<Side, number>; loser: Side | null }
const fresh = (c: Cfg): Game => ({ left: { A: c.minutes * 60000, B: c.minutes * 60000 }, turn: null, status: "idle", lastAt: 0, moves: { A: 0, B: 0 }, loser: null });
const other = (s: Side): Side => (s === "A" ? "B" : "A");

const PRESETS: { label: string; minutes: number; inc: number }[] = [
  { label: "1+0", minutes: 1, inc: 0 }, { label: "3+2", minutes: 3, inc: 2 }, { label: "5+0", minutes: 5, inc: 0 },
  { label: "10+0", minutes: 10, inc: 0 }, { label: "15+10", minutes: 15, inc: 10 }, { label: "30+0", minutes: 30, inc: 0 }, { label: "60+0", minutes: 60, inc: 0 },
];

export function ChessMode() {
  const T = useTimer();
  const [c, setC] = usePersistentState<Cfg>("gp-timer-chess-v1", initial());
  const [g, setG] = useState<Game>(() => fresh(c));
  const [now, setNow] = useState(() => Date.now());
  const gRef = useRef(g); gRef.current = g;
  const cRef = useRef(c); cRef.current = c;

  /** Waktu yang sudah terpakai pada giliran berjalan (setelah dikurangi delay). */
  const spent = (game: Game, n: number) => (game.status === "running" && game.turn ? Math.max(0, n - game.lastAt - cRef.current.delay * 1000) : 0);
  const leftNow = (side: Side) => (g.turn === side ? Math.max(0, g.left[side] - spent(g, now)) : g.left[side]);

  const tickCb = useCallback(() => {
    const n = Date.now();
    setNow(n);
    const game = gRef.current;
    if (game.status !== "running" || !game.turn) return;
    if (game.left[game.turn] - spent(game, n) <= 0) {
      const loser = game.turn;
      setG({ ...game, left: { ...game.left, [loser]: 0 }, status: "over", loser, turn: loser });
      const name = loser === "A" ? cRef.current.nameA : cRef.current.nameB;
      T.ring({ title: tr("Waktu habis!"), body: tr("{0} kehabisan waktu.", name) });
    }
  }, [T]);
  useTick(g.status === "running", 50, tickCb);
  useRunReport("chess", g.status === "running", g.turn ? `${fmtClock(leftNow(g.turn), { ceil: true })}` : null);

  const tap = (side: Side) => {
    unlockAudio();
    const n = Date.now();
    setNow(n);
    setG((game) => {
      if (game.status === "over") return game;
      if (game.status === "idle") return { ...game, status: "running", turn: side, lastAt: n };
      if (game.status === "paused") return { ...game, status: "running", lastAt: n };
      if (game.turn !== side) return game;
      const used = Math.max(0, n - game.lastAt - cRef.current.delay * 1000);
      const left = { ...game.left, [side]: Math.max(1, game.left[side] - used) + cRef.current.inc * 1000 };
      return { ...game, left, turn: other(side), lastAt: n, moves: { ...game.moves, [side]: game.moves[side] + 1 } };
    });
    if (T.settings.sound) beep(side === "A" ? 520 : 440, 40, T.settings.volume * 0.5, "square");
  };
  const togglePause = () => {
    const n = Date.now();
    setG((game) => {
      if (game.status === "running" && game.turn) return { ...game, status: "paused", left: { ...game.left, [game.turn]: Math.max(1, game.left[game.turn] - Math.max(0, n - game.lastAt - cRef.current.delay * 1000)) } };
      if (game.status === "paused") return { ...game, status: "running", lastAt: n };
      return game;
    });
    setNow(n);
  };
  const reset = () => { T.dismiss(); setG(fresh(c)); };
  const apply = (p: Partial<Cfg>) => { const n = { ...c, ...p }; setC(n); if (g.status === "idle" || g.status === "over") setG(fresh(n)); };

  const pad = (side: Side) => {
    const ms = leftNow(side);
    const active = g.turn === side && g.status === "running";
    const lost = g.loser === side;
    const name = side === "A" ? c.nameA : c.nameB;
    const clickable = g.status === "idle" || (g.status === "running" && g.turn === side) || g.status === "paused";
    return (
      <button
        key={side}
        type="button"
        onClick={() => tap(side)}
        disabled={!clickable}
        aria-label={`${name}: ${fmtClock(ms, { ceil: true })}${active ? ` — ${tr("giliran jalan, ketuk untuk menyelesaikan")}` : ""}`}
        data-testid={`chess-pad-${side}`}
        data-active={active}
        className={cn(
          "flex h-[clamp(200px,38dvh,520px)] min-w-0 flex-1 flex-col items-center justify-center gap-2 rounded-3xl border-4 p-4 text-center transition focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-indigo-400/60 disabled:cursor-default",
          lost ? "border-red-500 bg-red-600 text-white" : active ? "border-emerald-400 bg-emerald-500 text-white shadow-xl shadow-emerald-500/30" : g.status === "idle" ? "border-slate-300 bg-slate-100 text-slate-900 hover:border-indigo-400 dark:border-slate-600 dark:bg-slate-800 dark:text-white" : "border-slate-300 bg-slate-200/70 text-slate-700 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300",
          c.facing && side === "A" && "rotate-180",
        )}
      >
        <span className="max-w-full truncate text-[clamp(.8rem,2.4vw,1.5rem)] font-bold uppercase tracking-widest opacity-90">{name}</span>
        <span className="text-[clamp(2.2rem,9vw,7rem)] font-extrabold leading-none tabular-nums" data-testid={`chess-time-${side}`}>{fmtClock(ms, { ceil: ms >= 20000, ms: ms < 20000 })}</span>
        <span className="text-[clamp(.7rem,1.8vw,1.1rem)] font-semibold opacity-80">{lost ? tr("Waktu habis") : `${tr("Langkah")}: ${g.moves[side]}`}{g.status === "idle" ? ` · ${tr("ketuk untuk mulai")}` : ""}</span>
      </button>
    );
  };

  const active = g.turn && g.status !== "idle" ? g.turn : "A";
  const controls: TimerControl[] = [
    { id: "switch", label: g.status === "idle" ? tr("Mulai (Putih)") : g.status === "paused" ? tr("Lanjut") : tr("Ganti giliran"), icon: <Repeat className="h-4 w-4" />, onClick: () => tap(g.status === "idle" ? "A" : active), disabled: g.status === "over", primary: true, key: " " },
    { id: "pause", label: g.status === "paused" ? tr("Lanjut") : tr("Jeda"), icon: g.status === "paused" ? <Play className="h-4 w-4" /> : <Pause className="h-4 w-4" />, onClick: togglePause, disabled: g.status !== "running" && g.status !== "paused", key: "p" },
    { id: "reset", label: tr("Reset"), icon: <RotateCcw className="h-4 w-4" />, onClick: reset, key: "r" },
  ];
  const view: TimerView = {
    label: tr("Jam catur"),
    time: "",
    sub: g.status === "over" ? tr("{0} kalah karena waktu", g.loser === "A" ? c.nameA : c.nameB) : g.status === "paused" ? tr("Dijeda") : g.status === "idle" ? tr("Ketuk sisi pemain yang jalan duluan, lalu ketuk sisimu sendiri setelah melangkah") : undefined,
    tone: g.status === "over" ? "done" : "run",
    controls,
    body: <div className={cn("flex w-full max-w-5xl gap-3", c.facing ? "flex-col" : "flex-row")} data-testid="chess-pads">{c.facing ? [pad("A"), pad("B")] : [pad("A"), pad("B")]}</div>,
  };

  return (
    <div className="space-y-5">
      <DisplaySlot view={view} />
      <div className="grid gap-4 md:grid-cols-2">
        <Box title={tr("Kontrol waktu")}>
          <div className="flex flex-wrap gap-1.5">
            {PRESETS.map((p) => <Chip key={p.label} active={c.minutes === p.minutes && c.inc === p.inc} onClick={() => apply({ minutes: p.minutes, inc: p.inc })}>{p.label}</Chip>)}
          </div>
          <div className="grid grid-cols-3 gap-3">
            <NumField id="ch-min" label={tr("Menit")} value={c.minutes} min={1} max={600} onChange={(v) => apply({ minutes: Math.floor(v) })} />
            <NumField id="ch-inc" label={tr("Tambahan/langkah")} value={c.inc} min={0} max={600} suffix={tr("dtk")} onChange={(v) => apply({ inc: Math.floor(v) })} />
            <NumField id="ch-delay" label={tr("Delay")} value={c.delay} min={0} max={60} suffix={tr("dtk")} onChange={(v) => apply({ delay: Math.floor(v) })} />
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">{tr("Tambahan (Fischer) ditambahkan setelah tiap langkah; delay = detik awal tiap giliran yang tidak mengurangi waktu.")}</p>
        </Box>
        <Box title={tr("Pemain & tampilan")}>
          <div className="grid grid-cols-2 gap-3">
            <Input id="ch-na" label={tr("Pemain 1")} value={c.nameA} maxLength={16} onChange={(e) => apply({ nameA: e.target.value })} />
            <Input id="ch-nb" label={tr("Pemain 2")} value={c.nameB} maxLength={16} onChange={(e) => apply({ nameB: e.target.value })} />
          </div>
          <GamatoCheckbox checked={c.facing} onChange={(v) => apply({ facing: v })} label={tr("Berhadapan (pemain atas diputar 180°, untuk ponsel/tablet di tengah meja)")} />
        </Box>
      </div>
    </div>
  );
}
