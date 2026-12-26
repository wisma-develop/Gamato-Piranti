import { useEffect, useMemo, useRef, useState } from "react";
import { Gem, RotateCcw, SkipForward, Sparkles, Star } from "lucide-react";
import { Btn, Textarea } from "@/components/ui/primitives";
import { GamatoCheckbox } from "@/components/ui/GamatoCheckbox";
import { usePersistentState } from "@/hooks/usePersistentState";
import { RARITIES, gachaPullOnce, parseEntries, type GachaConfig, type GachaPull, type Rarity } from "@/lib/pickEngine";
import { sparkle, unlockAudio } from "@/lib/alarmSound";
import { cn } from "@/utils/cn";
import { pick, tr } from "@/i18n";
import { Box, NumField, PanelFrame, prefersReducedMotion, usePick } from "./pickerShared";

interface GachaState {
  items: Record<Rarity, string>;
  rates: Record<Rarity, number>;
  hardPity: number;
  guaranteeTen: boolean;
  fast: boolean;
  pulls: number;
  counts: Record<Rarity, number>;
  sinceTop: number;
  collection: Record<string, { r: Rarity; n: number }>;
  log: { label: string; r: Rarity }[];
}

const initial = (): GachaState => ({
  items: {
    N: pick("Stiker\nGantungan kunci\nPin\nPembatas buku", "Sticker\nKeychain\nPin\nBookmark"),
    R: pick("Mug\nKaos\nTote bag", "Mug\nT-shirt\nTote bag"),
    SR: pick("Voucher Rp100.000\nHeadphone", "$10 voucher\nHeadphones"),
    SSR: pick("Smartphone\nLiburan akhir pekan", "Smartphone\nWeekend getaway"),
  },
  rates: { N: 60, R: 28, SR: 9, SSR: 3 },
  hardPity: 30,
  guaranteeTen: true,
  fast: false,
  pulls: 0,
  counts: { N: 0, R: 0, SR: 0, SSR: 0 },
  sinceTop: 0,
  collection: {},
  log: [],
});

const STYLE: Record<Rarity, { name: () => string; card: string; chip: string; bar: string; glow: string }> = {
  N: { name: () => tr("Biasa"), card: "border-slate-300 bg-gradient-to-b from-white to-slate-100 text-slate-800 dark:border-slate-600 dark:from-slate-800 dark:to-slate-900 dark:text-slate-100", chip: "bg-slate-200 text-slate-800 dark:bg-slate-700 dark:text-slate-100", bar: "bg-slate-400", glow: "" },
  R: { name: () => tr("Langka"), card: "border-sky-400 bg-gradient-to-b from-sky-50 to-sky-100 text-sky-900 dark:border-sky-500 dark:from-sky-950 dark:to-slate-900 dark:text-sky-100", chip: "bg-sky-100 text-sky-800 dark:bg-sky-500/20 dark:text-sky-200", bar: "bg-sky-500", glow: "shadow-sky-500/30" },
  SR: { name: () => tr("Epik"), card: "border-violet-500 bg-gradient-to-b from-violet-50 to-fuchsia-100 text-violet-900 dark:border-violet-400 dark:from-violet-950 dark:to-fuchsia-950 dark:text-violet-100", chip: "bg-violet-100 text-violet-800 dark:bg-violet-500/20 dark:text-violet-200", bar: "bg-violet-500", glow: "shadow-violet-500/40" },
  SSR: { name: () => tr("Legendaris"), card: "border-amber-400 bg-gradient-to-b from-amber-50 via-yellow-100 to-orange-100 text-amber-900 dark:border-amber-400 dark:from-amber-950 dark:via-yellow-950 dark:to-orange-950 dark:text-amber-100", chip: "bg-amber-100 text-amber-900 dark:bg-amber-500/20 dark:text-amber-200", bar: "bg-amber-500", glow: "shadow-amber-500/50" },
};
const RANK: Record<Rarity, 0 | 1 | 2 | 3> = { N: 0, R: 1, SR: 2, SSR: 3 };

interface Reveal { pulls: GachaPull[]; shown: number; phase: "shake" | "open" }

export function GachaPanel() {
  const ctx = usePick();
  const [s, setS, resetS] = usePersistentState<GachaState>("gp-picker-gacha-v1", initial());
  const patch = (p: Partial<GachaState>) => setS((o) => ({ ...o, ...p }));
  const [rev, setRev] = useState<Reveal | null>(null);
  const timers = useRef<number[]>([]);
  const clearTimers = () => { timers.current.forEach((t) => window.clearTimeout(t)); timers.current = []; };
  useEffect(() => clearTimers, []);

  const cfg: GachaConfig = useMemo(() => ({
    rates: s.rates,
    hardPity: s.hardPity,
    guaranteeTen: s.guaranteeTen,
    items: { N: parseEntries(s.items.N), R: parseEntries(s.items.R), SR: parseEntries(s.items.SR), SSR: parseEntries(s.items.SSR) },
  }), [s.items, s.rates, s.hardPity, s.guaranteeTen]);

  const avail = RARITIES.filter((r) => cfg.items[r].some((e) => e.weight > 0) && s.rates[r] > 0);
  const rateSum = avail.reduce((a, r) => a + s.rates[r], 0);
  const effRate = (r: Rarity) => (avail.includes(r) && rateSum > 0 ? (s.rates[r] / rateSum) * 100 : 0);
  const canPull = avail.length > 0;

  const doPull = (n: number) => {
    if (!canPull) return;
    unlockAudio();
    clearTimers();
    const out: GachaPull[] = [];
    let since = s.sinceTop;
    for (let i = 0; i < n; i++) {
      const needMin = n === 10 && cfg.guaranteeTen && i === 9 && !out.some((p) => RANK[p.rarity] >= 1);
      const p = gachaPullOnce(cfg, { sinceTop: since }, ctx.rng, needMin ? 1 : 0);
      if (!p) return;
      out.push(p);
      since = p.rarity === "SSR" ? 0 : since + 1;
    }
    // simpan statistik segera (tidak bergantung animasi)
    setS((o) => {
      const counts = { ...o.counts };
      const collection = { ...o.collection };
      for (const p of out) {
        counts[p.rarity] += 1;
        const k = `${p.rarity}|${p.label}`;
        collection[k] = { r: p.rarity, n: (collection[k]?.n ?? 0) + 1 };
      }
      return { ...o, pulls: o.pulls + out.length, counts, sinceTop: since, collection, log: [...out.map((p) => ({ label: p.label, r: p.rarity })).reverse(), ...o.log].slice(0, 60) };
    });
    ctx.addHistory({ mode: "Gacha", title: pick(`Tarik ×${n}`, `Pull ×${n}`), results: out.map((p) => `[${p.rarity}] ${p.label}`), seed: ctx.seed || undefined });

    const instant = s.fast || prefersReducedMotion();
    const finish = (shown: number) => setRev({ pulls: out, shown, phase: "open" });
    if (instant) { finish(out.length); out.forEach((p, i) => { if (i === out.length - 1) celebrate(p); }); return; }
    setRev({ pulls: out, shown: 0, phase: "shake" });
    const step = n === 1 ? 0 : 300;
    timers.current.push(window.setTimeout(() => {
      finish(0);
      out.forEach((p, i) => {
        timers.current.push(window.setTimeout(() => {
          setRev((r) => (r && r.pulls === out ? { ...r, shown: i + 1 } : r));
          if (ctx.sound) sparkle(RANK[p.rarity], ctx.volume);
          if (RANK[p.rarity] >= 2) ctx.confetti();
        }, i * step + (n === 1 ? 80 : 120)));
      });
    }, 950));
  };

  const celebrate = (p: GachaPull) => { if (ctx.sound) sparkle(RANK[p.rarity], ctx.volume); if (RANK[p.rarity] >= 2) ctx.confetti(); };
  const skip = () => { clearTimers(); setRev((r) => (r ? { ...r, phase: "open", shown: r.pulls.length } : r)); };

  const collEntries = useMemo(() => Object.entries(s.collection).map(([k, v]) => ({ label: k.slice(k.indexOf("|") + 1), ...v })).sort((a, b) => RANK[b.r] - RANK[a.r] || b.n - a.n), [s.collection]);

  const editor = (
    <>
      <Box title={tr("Peluang & pity")}>
        <div className="grid grid-cols-2 gap-3">
          {RARITIES.map((r) => (
            <NumField key={r} id={`gacha-rate-${r}`} label={`${r} · ${STYLE[r].name()}`} value={s.rates[r]} min={0} max={100} step={0.5} suffix="%" onChange={(v) => patch({ rates: { ...s.rates, [r]: v } })} />
          ))}
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {tr("Peluang efektif (dinormalkan):")} {RARITIES.map((r) => `${r} ${effRate(r).toFixed(1)}%`).join(" · ")}
        </p>
        <NumField id="gacha-pity" label={tr("Pity: SSR dijamin pada tarikan ke-")} value={s.hardPity} min={0} max={500} suffix={tr("kali")} onChange={(v) => patch({ hardPity: Math.floor(v) })} />
        <p className="-mt-1 text-xs text-slate-500 dark:text-slate-400">{tr("0 = tanpa pity.")}</p>
        <GamatoCheckbox checked={s.guaranteeTen} onChange={(v) => patch({ guaranteeTen: v })} label={tr("Paket 10× menjamin minimal 1 item Langka (R) ke atas")} />
        <GamatoCheckbox checked={s.fast} onChange={(v) => patch({ fast: v })} label={tr("Lewati animasi (langsung tampil)")} />
      </Box>
      {RARITIES.map((r) => (
        <Box key={r} title={`${r} · ${STYLE[r].name()}`}>
          <Textarea id={`gacha-items-${r}`} label={tr("Item (satu per baris, *bobot opsional)")} rows={3} value={s.items[r]} onChange={(e) => patch({ items: { ...s.items, [r]: e.target.value } })} spellCheck={false} />
        </Box>
      ))}
      <Btn variant="ghost" className="px-3 py-1.5 text-xs" onClick={() => { resetS(); setRev(null); clearTimers(); }}><RotateCcw className="h-3.5 w-3.5" />{tr("Atur ulang alat")}</Btn>
    </>
  );

  const card = (p: GachaPull, big: boolean) => (
    <div className={cn("gp-gacha-card relative flex flex-col items-center justify-center rounded-2xl border-2 text-center shadow-lg", STYLE[p.rarity].card, STYLE[p.rarity].glow, big ? "min-h-[220px] w-full max-w-sm p-6" : "min-h-[104px] p-2")} data-rarity={p.rarity}>
      <span className={cn("rounded-full px-2.5 py-0.5 text-[11px] font-extrabold tracking-wider", STYLE[p.rarity].chip)}>{p.rarity} · {STYLE[p.rarity].name()}</span>
      <div className="my-2 flex gap-0.5" aria-hidden="true">{Array.from({ length: RANK[p.rarity] + 1 }, (_, i) => <Star key={i} className={cn("fill-current", big ? "h-5 w-5" : "h-3 w-3")} />)}</div>
      <p className={cn("break-words font-extrabold leading-tight", big ? "text-3xl" : "text-sm")}>{p.label}</p>
      {p.pity && <span className="mt-1 text-[11px] font-bold uppercase tracking-wider opacity-80">{tr("Pity!")}</span>}
    </div>
  );

  const single = rev && rev.pulls.length === 1;
  const stageArea = (
    <div className="space-y-4">
      <div className="rounded-3xl border border-violet-200 bg-gradient-to-br from-violet-50 via-white to-fuchsia-50 p-5 text-center text-slate-900 shadow-sm dark:border-violet-500/30 dark:from-slate-900 dark:via-slate-900 dark:to-violet-950 dark:text-white">
        <div className="mx-auto flex min-h-[250px] items-center justify-center" data-testid="gacha-stage" aria-live="polite">
          {!rev ? (
            <div className="space-y-3">
              <div className="gp-capsule mx-auto" aria-hidden="true" />
              <p className="text-sm text-slate-600 dark:text-slate-300">{canPull ? tr("Tarik 1× atau 10× untuk mencoba keberuntunganmu") : tr("Isi item minimal satu rarity")}</p>
            </div>
          ) : rev.phase === "shake" ? (
            <div className="gp-capsule gp-capsule-shake mx-auto" aria-label={tr("Membuka kapsul…")} role="img" />
          ) : single ? (
            rev.shown >= 1 ? card(rev.pulls[0], true) : <div className="gp-capsule mx-auto" aria-hidden="true" />
          ) : (
            <div className="grid w-full max-w-3xl grid-cols-2 gap-2 sm:grid-cols-5">
              {rev.pulls.map((p, i) => i < rev.shown ? <div key={i}>{card(p, false)}</div> : (
                <div key={i} className="flex min-h-[104px] items-center justify-center rounded-2xl border-2 border-dashed border-slate-300 text-2xl font-bold text-slate-400 dark:border-slate-700 dark:text-slate-600" aria-hidden="true">?</div>
              ))}
            </div>
          )}
        </div>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <Btn onClick={() => doPull(1)} disabled={!canPull} data-testid="gacha-1" className="px-7 py-3 text-base"><Sparkles className="h-5 w-5" />{tr("Tarik 1×")}</Btn>
          <Btn onClick={() => doPull(10)} disabled={!canPull} data-testid="gacha-10" className="px-7 py-3 text-base !bg-violet-600 !text-white hover:!bg-violet-500 disabled:!bg-slate-200 disabled:!text-slate-400"><Gem className="h-5 w-5" />{tr("Tarik 10×")}</Btn>
          {rev && rev.shown < rev.pulls.length && <Btn variant="secondary" onClick={skip} className="px-5 py-3"><SkipForward className="h-4 w-4" />{tr("Lewati")}</Btn>}
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        <Box title={tr("Statistik")}>
          <p className="text-sm text-slate-700 dark:text-slate-200" data-testid="gacha-total">{tr("Total tarikan")}: <b className="tabular-nums">{s.pulls}</b></p>
          <ul className="space-y-1.5">
            {RARITIES.map((r) => {
              const obs = s.pulls ? (s.counts[r] / s.pulls) * 100 : 0;
              return (
                <li key={r} className="text-xs">
                  <div className="mb-0.5 flex justify-between text-slate-700 dark:text-slate-200"><span className="font-semibold">{r} · {STYLE[r].name()}</span><span className="tabular-nums">{s.counts[r]} · {obs.toFixed(1)}% <span className="text-slate-500 dark:text-slate-400">({tr("target")} {effRate(r).toFixed(1)}%)</span></span></div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700"><div className={cn("h-full rounded-full", STYLE[r].bar)} style={{ width: `${Math.min(100, obs)}%` }} /></div>
                </li>
              );
            })}
          </ul>
          {s.hardPity > 0 && (
            <div className="text-xs text-slate-600 dark:text-slate-300">
              <div className="mb-0.5 flex justify-between"><span>{tr("Menuju pity SSR")}</span><span className="tabular-nums" data-testid="gacha-pity">{Math.min(s.sinceTop, s.hardPity)}/{s.hardPity}</span></div>
              <div className="h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700"><div className="h-full rounded-full bg-amber-500" style={{ width: `${Math.min(100, (s.sinceTop / s.hardPity) * 100)}%` }} /></div>
            </div>
          )}
        </Box>
        <Box title={tr("Koleksi ({0} jenis)", collEntries.length)}>
          {collEntries.length === 0 ? <p className="text-xs text-slate-500 dark:text-slate-400">{tr("Belum ada item.")}</p> : (
            <ul className="max-h-52 space-y-1 overflow-y-auto pr-1 text-xs" data-testid="gacha-collection">
              {collEntries.map((c, i) => (
                <li key={i} className="flex items-center gap-2">
                  <span className={cn("shrink-0 rounded px-1.5 py-0.5 text-[10px] font-extrabold", STYLE[c.r].chip)}>{c.r}</span>
                  <span className="min-w-0 flex-1 truncate text-slate-800 dark:text-slate-100">{c.label}</span>
                  <span className="tabular-nums font-semibold text-slate-600 dark:text-slate-300">×{c.n}</span>
                </li>
              ))}
            </ul>
          )}
        </Box>
      </div>
    </div>
  );

  return <PanelFrame editor={editor} stageArea={stageArea} />;
}
