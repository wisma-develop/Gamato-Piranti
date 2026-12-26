import { useEffect, useRef, useState } from "react";
import { Copy, Dices, RotateCcw, Trash2 } from "lucide-react";
import { Btn, Input } from "@/components/ui/primitives";
import { GamatoCheckbox } from "@/components/ui/GamatoCheckbox";
import { usePersistentState } from "@/hooks/usePersistentState";
import { randInt, rollNotation, type DiceResult } from "@/lib/pickEngine";
import { beep, unlockAudio } from "@/lib/alarmSound";
import { cn } from "@/utils/cn";
import { pick, tr } from "@/i18n";
import { Box, Chip, NumField, PanelFrame, copyText, prefersReducedMotion, usePick } from "./pickerShared";

type Sub = "dice" | "coin" | "number";
interface DiceState { sub: Sub; notation: string; labelA: string; labelB: string; coins: number; min: number; max: number; count: number; unique: boolean; sorted: boolean; decimals: number }
const initial = (): DiceState => ({ sub: "dice", notation: "2d6", labelA: pick("Gambar", "Heads"), labelB: pick("Angka", "Tails"), coins: 1, min: 1, max: 100, count: 1, unique: false, sorted: false, decimals: 0 });

const SIDES = [4, 6, 8, 10, 12, 20, 100];

export function DicePanel() {
  const ctx = usePick();
  const [s, setS, resetS] = usePersistentState<DiceState>("gp-picker-dice-v1", initial());
  const patch = (p: Partial<DiceState>) => setS((o) => ({ ...o, ...p }));
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);

  // ── Dadu
  const [roll, setRoll] = useState<DiceResult | null>(null);
  const [rolling, setRolling] = useState(false);
  const [fake, setFake] = useState<number[]>([]);
  const [err, setErr] = useState("");
  const [rlog, setRlog] = useState<{ expr: string; total: number }[]>([]);

  const addDie = (sides: number) => {
    const n = s.notation.trim();
    const re = new RegExp(`(^|[+-])(\\d*)d${sides}(?![\\dkKhHlL%])`, "i");
    if (re.test(n)) patch({ notation: n.replace(re, (_m, pre: string, cnt: string) => `${pre}${(Number(cnt || 1) + 1)}d${sides}`) });
    else patch({ notation: n ? `${n}+1d${sides}` : `1d${sides}` });
  };

  const doRoll = (expr = s.notation) => {
    unlockAudio();
    const r = rollNotation(expr, ctx.rng);
    if ("error" in r) {
      setErr(r.error === "empty" ? tr("Tulis notasi dadu, mis. 2d6+3.") : r.error === "limit" ? tr("Terlalu besar: maks 100 dadu per suku, 300 total, 10.000 sisi.") : tr("Notasi tidak dikenali. Contoh: 2d6+3, d20, 4d6kh3."));
      return;
    }
    setErr("");
    const finalize = () => {
      if (!alive.current) return;
      setFake([]); setRolling(false); setRoll(r);
      setRlog((l) => [{ expr: r.expr, total: r.total }, ...l].slice(0, 15));
      ctx.addHistory({ mode: tr("Dadu"), title: r.expr, results: [String(r.total)], seed: ctx.seed || undefined });
      if (ctx.sound) beep(660, 90, ctx.volume * 0.6);
    };
    if (prefersReducedMotion()) { finalize(); return; }
    setRolling(true);
    const total = r.terms.reduce((a, t) => a + t.rolls.length, 0);
    const sidesFor = r.terms.flatMap((t) => t.rolls.map(() => t.sides));
    const id = window.setInterval(() => { if (alive.current) setFake(sidesFor.slice(0, total).map((sd) => 1 + Math.floor(Math.random() * sd))); }, 60);
    window.setTimeout(() => { window.clearInterval(id); finalize(); }, 650);
  };

  // ── Koin
  const [angle, setAngle] = useState(0);
  const [coinRes, setCoinRes] = useState<boolean[] | null>(null); // true = A
  const [tally, setTally] = useState({ a: 0, b: 0 });
  const [streak, setStreak] = useState({ face: "", n: 0 });
  const flip = () => {
    unlockAudio();
    const n = Math.max(1, Math.min(100, Math.floor(s.coins)));
    const res = Array.from({ length: n }, () => ctx.rng() < 0.5);
    const a = res.filter(Boolean).length;
    const lead = res[res.length - 1];
    setAngle((prev) => {
      const target = lead ? 0 : 180;
      return prev + 1080 + ((target - (prev % 360) + 360) % 360);
    });
    setCoinRes(res);
    setTally((t) => ({ a: t.a + a, b: t.b + (n - a) }));
    setStreak((st) => {
      const face = lead ? "A" : "B";
      let run = 1;
      for (let i = res.length - 2; i >= 0 && res[i] === lead; i--) run++;
      return st.face === face && res.length >= 1 ? { face, n: st.n + run } : { face, n: run };
    });
    ctx.addHistory({ mode: tr("Koin"), title: n > 1 ? `×${n}` : "", results: n === 1 ? [lead ? s.labelA : s.labelB] : [`${s.labelA}: ${a}`, `${s.labelB}: ${n - a}`], seed: ctx.seed || undefined });
    if (ctx.sound) beep(520, 160, ctx.volume * 0.5, "triangle");
  };

  // ── Angka
  const [nums, setNums] = useState<string[]>([]);
  const [nErr, setNErr] = useState("");
  const genNumbers = () => {
    unlockAudio();
    const lo = Math.min(s.min, s.max), hi = Math.max(s.min, s.max);
    const dec = Math.max(0, Math.min(6, Math.floor(s.decimals)));
    const cnt = Math.max(1, Math.min(1000, Math.floor(s.count)));
    let out: number[] = [];
    if (dec === 0) {
      const a = Math.ceil(lo), b = Math.floor(hi);
      const span = b - a + 1;
      if (span < 1) { setNErr(tr("Rentang tidak berisi bilangan bulat.")); return; }
      if (s.unique && cnt > span) { setNErr(tr("Tidak cukup angka unik: rentang hanya {0} angka.", span)); return; }
      if (s.unique) {
        const seen = new Set<number>();
        if (span <= cnt * 4) { // rentang kecil → acak sebagian Fisher-Yates
          const arr = Array.from({ length: span }, (_, i) => a + i);
          for (let i = 0; i < cnt; i++) { const j = i + randInt(ctx.rng, span - i); [arr[i], arr[j]] = [arr[j], arr[i]]; }
          out = arr.slice(0, cnt);
        } else while (seen.size < cnt) { const v = a + randInt(ctx.rng, span); if (!seen.has(v)) { seen.add(v); out.push(v); } }
      } else out = Array.from({ length: cnt }, () => a + randInt(ctx.rng, span));
    } else {
      out = Array.from({ length: cnt }, () => Number((lo + ctx.rng() * (hi - lo)).toFixed(dec)));
      if (s.unique) out = Array.from(new Set(out));
    }
    if (s.sorted) out.sort((x, y) => x - y);
    setNErr("");
    const txt = out.map((v) => (dec ? v.toFixed(dec) : String(v)));
    setNums(txt);
    ctx.addHistory({ mode: tr("Angka acak"), title: `${lo}–${hi}`, results: txt.slice(0, 50), seed: ctx.seed || undefined });
    if (ctx.sound) beep(740, 80, ctx.volume * 0.5);
  };

  const editor = (
    <>
      <Box title={tr("Jenis")}>
        <div className="flex flex-wrap gap-1.5">
          <Chip active={s.sub === "dice"} onClick={() => patch({ sub: "dice" })}>{tr("Dadu")}</Chip>
          <Chip active={s.sub === "coin"} onClick={() => patch({ sub: "coin" })}>{tr("Koin")}</Chip>
          <Chip active={s.sub === "number"} onClick={() => patch({ sub: "number" })}>{tr("Angka acak")}</Chip>
        </div>
      </Box>
      {s.sub === "dice" && (
        <Box title={tr("Notasi dadu")}>
          <Input id="dice-notation" label={tr("Notasi")} value={s.notation} onChange={(e) => patch({ notation: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter") doRoll(); }} placeholder="2d6+3" spellCheck={false} autoComplete="off" />
          <div className="flex flex-wrap gap-1.5" role="group" aria-label={tr("Tambah dadu")}>
            {SIDES.map((d) => <Chip key={d} onClick={() => addDie(d)} title={tr("Tambah 1 dadu d{0}", d)}>d{d}</Chip>)}
            <Chip onClick={() => patch({ notation: s.notation.trim() ? `${s.notation.trim()}+1` : "1" })} title={tr("Tambah modifier +1")}>+1</Chip>
            <Chip onClick={() => patch({ notation: s.notation.trim() ? `${s.notation.trim()}-1` : "-1" })} title={tr("Kurangi modifier −1")}>−1</Chip>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Chip onClick={() => doRoll("2d20kh1")} title="2d20kh1">{tr("Advantage")}</Chip>
            <Chip onClick={() => doRoll("2d20kl1")} title="2d20kl1">{tr("Disadvantage")}</Chip>
            <Chip onClick={() => doRoll("4d6kh3")} title="4d6kh3">4d6 ({tr("buang terendah")})</Chip>
            <Chip onClick={() => patch({ notation: "" })}>{tr("Kosongkan")}</Chip>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">{tr("Format: NdS ± modifier, kh/kl = ambil tertinggi/terendah (mis. 4d6kh3), d% = d100. Bisa digabung: 2d8+1d4+2.")}</p>
        </Box>
      )}
      {s.sub === "coin" && (
        <Box title={tr("Koin")}>
          <div className="grid grid-cols-2 gap-3">
            <Input label={tr("Sisi 1")} value={s.labelA} maxLength={16} onChange={(e) => patch({ labelA: e.target.value })} />
            <Input label={tr("Sisi 2")} value={s.labelB} maxLength={16} onChange={(e) => patch({ labelB: e.target.value })} />
          </div>
          <NumField id="coin-count" label={tr("Jumlah koin")} value={s.coins} min={1} max={100} onChange={(v) => patch({ coins: Math.floor(v) })} />
          <div className="flex flex-wrap gap-1.5">
            <Chip onClick={() => patch({ labelA: pick("Ya", "Yes"), labelB: pick("Tidak", "No") })}>{pick("Ya / Tidak", "Yes / No")}</Chip>
            <Chip onClick={() => patch({ labelA: pick("Gambar", "Heads"), labelB: pick("Angka", "Tails") })}>{pick("Gambar / Angka", "Heads / Tails")}</Chip>
          </div>
        </Box>
      )}
      {s.sub === "number" && (
        <Box title={tr("Angka acak")}>
          <div className="grid grid-cols-2 gap-3">
            <NumField id="num-min" label={tr("Minimum")} value={s.min} onChange={(v) => patch({ min: v })} />
            <NumField id="num-max" label={tr("Maksimum")} value={s.max} onChange={(v) => patch({ max: v })} />
            <NumField id="num-count" label={tr("Banyak angka")} value={s.count} min={1} max={1000} onChange={(v) => patch({ count: Math.floor(v) })} />
            <NumField id="num-dec" label={tr("Desimal")} value={s.decimals} min={0} max={6} onChange={(v) => patch({ decimals: Math.floor(v) })} />
          </div>
          <GamatoCheckbox checked={s.unique} onChange={(v) => patch({ unique: v })} label={tr("Tanpa angka kembar")} />
          <GamatoCheckbox checked={s.sorted} onChange={(v) => patch({ sorted: v })} label={tr("Urutkan hasil")} />
        </Box>
      )}
      <Btn variant="ghost" className="px-3 py-1.5 text-xs" onClick={() => { resetS(); setRoll(null); setCoinRes(null); setNums([]); setRlog([]); setTally({ a: 0, b: 0 }); setStreak({ face: "", n: 0 }); }}><RotateCcw className="h-3.5 w-3.5" />{tr("Atur ulang alat")}</Btn>
    </>
  );

  const isD20 = (sides: number, v: number) => sides === 20 && (v === 20 || v === 1);
  const panelBase = "rounded-3xl border border-indigo-200 bg-gradient-to-br from-indigo-50 via-white to-sky-50 p-5 text-center text-slate-900 shadow-sm dark:border-indigo-500/30 dark:from-slate-900 dark:via-slate-900 dark:to-indigo-950 dark:text-white";

  const stageArea = (
    <div className="space-y-4">
      {s.sub === "dice" && (
        <div className={panelBase}>
          <div className="min-h-[200px] flex flex-col items-center justify-center gap-4" aria-live="polite" data-testid="dice-stage">
            {rolling ? (
              <div className="flex flex-wrap justify-center gap-2">{fake.slice(0, 40).map((v, i) => <span key={i} className="gp-die gp-die-roll">{v}</span>)}</div>
            ) : roll ? (
              <>
                <div className="flex flex-wrap items-end justify-center gap-x-6 gap-y-3">
                  {roll.terms.map((t, ti) => (
                    <div key={ti} className="text-center">
                      <div className="flex flex-wrap justify-center gap-1.5">
                        {t.rolls.map((v, i) => (
                          <span key={i} className={cn("gp-die", !t.kept[i] && "opacity-35 line-through", isD20(t.sides, v) && v === 20 && "ring-4 ring-amber-400", isD20(t.sides, v) && v === 1 && "ring-4 ring-rose-400")} title={`d${t.sides}`}>{v}</span>
                        ))}
                      </div>
                      <p className="mt-1 text-xs font-semibold text-slate-600 dark:text-slate-300">{t.label}{t.rolls.length > 1 ? ` = ${t.subtotal}` : ""}</p>
                    </div>
                  ))}
                  {roll.modifier !== 0 && <span className="pb-6 text-2xl font-bold text-slate-600 dark:text-slate-300">{roll.modifier > 0 ? "+" : "−"}{Math.abs(roll.modifier)}</span>}
                </div>
                <p className="text-xs font-bold uppercase tracking-widest text-indigo-600 dark:text-indigo-300">{tr("Total")}</p>
                <p className={cn("-mt-3 font-extrabold tabular-nums", ctx.stage ? "text-8xl" : "text-6xl")} data-testid="dice-total">{roll.total}</p>
              </>
            ) : <p className="text-sm text-slate-600 dark:text-slate-300">{tr("Tekan “Lempar” untuk melempar dadu")}</p>}
          </div>
          {err && <p role="alert" className="mt-2 text-sm font-semibold text-rose-600 dark:text-rose-400">{err}</p>}
          <div className="mt-4 flex justify-center gap-2">
            <Btn onClick={() => doRoll()} disabled={rolling} data-testid="dice-roll" className="px-8 py-3 text-base"><Dices className="h-5 w-5" />{tr("Lempar")}</Btn>
          </div>
          {rlog.length > 0 && (
            <ul className="mt-4 flex flex-wrap justify-center gap-1.5 text-xs" data-testid="dice-log">
              {rlog.map((r, i) => <li key={i} className="rounded-full bg-white px-2.5 py-1 font-semibold text-slate-700 ring-1 ring-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:ring-slate-700">{r.expr} = <b>{r.total}</b></li>)}
            </ul>
          )}
        </div>
      )}

      {s.sub === "coin" && (
        <div className={panelBase}>
          <div className="flex min-h-[220px] flex-col items-center justify-center gap-4" aria-live="polite" data-testid="coin-stage">
            <div className="gp-coin-wrap" aria-hidden="true">
              <div className="gp-coin" style={{ transform: `rotateY(${angle}deg)` }}>
                <div className="gp-coin-face gp-coin-a">{s.labelA}</div>
                <div className="gp-coin-face gp-coin-b">{s.labelB}</div>
              </div>
            </div>
            {coinRes && (
              <p className="text-2xl font-extrabold" data-testid="coin-result">
                {coinRes.length === 1 ? (coinRes[0] ? s.labelA : s.labelB) : `${s.labelA}: ${coinRes.filter(Boolean).length} · ${s.labelB}: ${coinRes.filter((x) => !x).length}`}
              </p>
            )}
          </div>
          <div className="mt-3 flex justify-center"><Btn onClick={flip} data-testid="coin-flip" className="px-8 py-3 text-base"><RotateCcw className="h-5 w-5" />{tr("Lempar koin")}</Btn></div>
          <p className="mt-3 text-xs text-slate-600 dark:text-slate-300" data-testid="coin-tally">{s.labelA}: <b>{tally.a}</b> · {s.labelB}: <b>{tally.b}</b>{streak.n > 1 ? ` · ${tr("beruntun")} ${streak.face === "A" ? s.labelA : s.labelB} ×${streak.n}` : ""}</p>
        </div>
      )}

      {s.sub === "number" && (
        <div className={panelBase}>
          <div className="flex min-h-[200px] items-center justify-center" aria-live="polite" data-testid="num-stage">
            {nums.length === 0 ? <p className="text-sm text-slate-600 dark:text-slate-300">{tr("Atur rentang lalu tekan “Acak angka”")}</p> : nums.length === 1 ? (
              <p className={cn("font-extrabold tabular-nums", ctx.stage ? "text-9xl" : "text-7xl")} data-testid="num-result">{nums[0]}</p>
            ) : (
              <ul className="flex max-h-72 flex-wrap justify-center gap-2 overflow-y-auto" data-testid="num-result">
                {nums.map((n, i) => <li key={i} className="rounded-xl bg-white px-3 py-2 text-lg font-bold tabular-nums shadow-sm ring-1 ring-slate-200 dark:bg-slate-800 dark:ring-slate-700">{n}</li>)}
              </ul>
            )}
          </div>
          {nErr && <p role="alert" className="mt-2 text-sm font-semibold text-rose-600 dark:text-rose-400">{nErr}</p>}
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            <Btn onClick={genNumbers} data-testid="num-gen" className="px-8 py-3 text-base"><Dices className="h-5 w-5" />{tr("Acak angka")}</Btn>
            <Btn variant="secondary" disabled={!nums.length} onClick={async () => { await copyText(nums.join(", ")); }} className="py-3"><Copy className="h-4 w-4" />{tr("Salin")}</Btn>
            <Btn variant="ghost" disabled={!nums.length} onClick={() => setNums([])} className="py-3"><Trash2 className="h-4 w-4" />{tr("Bersihkan")}</Btn>
          </div>
        </div>
      )}
    </div>
  );

  return <PanelFrame editor={editor} stageArea={stageArea} />;
}
