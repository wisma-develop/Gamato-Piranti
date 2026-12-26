import { useEffect, useMemo, useRef, useState } from "react";
import { Copy, Download, Gift, RefreshCw, RotateCcw, Trash2, UserX, Zap } from "lucide-react";
import { Btn, Textarea } from "@/components/ui/primitives";
import { GamatoSlider } from "@/components/ui/GamatoSlider";
import { GamatoCheckbox } from "@/components/ui/GamatoCheckbox";
import { usePersistentState } from "@/hooks/usePersistentState";
import { parseEntries, pickIndices } from "@/lib/pickEngine";
import { fanfare, tick, unlockAudio } from "@/lib/alarmSound";
import { cn } from "@/utils/cn";
import { pick, tr } from "@/i18n";
import { Box, PanelFrame, copyText, csvCell, saveText, usePick, prefersReducedMotion } from "./pickerShared";

interface Won { line: number; label: string }
interface PrizeResult { prize: string; winners: Won[] }
interface DrawState {
  names: string;
  prizes: string;
  unique: boolean;
  secs: number;
  results: PrizeResult[];
  absent: number[];
}

const initial = (): DrawState => ({
  names: pick("Budi\nSiti\nAndi\nDewi\nRudi\nLina\nTono\nMaya\nFajar\nNita", "Alex\nSam\nJordan\nTaylor\nRiley\nCasey\nMorgan\nAvery\nQuinn\nJamie"),
  prizes: pick("Hadiah Hiburan*3\nHadiah Utama*1", "Consolation prize*3\nGrand prize*1"),
  unique: true,
  secs: 4,
  results: [],
  absent: [],
});

export function DrawPanel() {
  const ctx = usePick();
  const [s, setS, resetS] = usePersistentState<DrawState>("gp-picker-draw-v1", initial());
  const patch = (p: Partial<DrawState>) => setS((o) => ({ ...o, ...p }));

  const people = useMemo(() => parseEntries(s.names).filter((e) => e.weight > 0).slice(0, 5000), [s.names]);
  const prizes = useMemo(() => parseEntries(s.prizes).map((e) => ({ name: e.label, count: Math.max(1, Math.min(500, Math.floor(e.weight) || 1)) })).slice(0, 200), [s.prizes]);
  const nextIdx = s.results.length;
  const next = prizes[nextIdx];

  const [busy, setBusy] = useState(false);
  const [cycle, setCycle] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const alive = useRef(true);
  const stopAll = useRef(false);
  const timerRef = useRef(0);
  useEffect(() => { alive.current = true; return () => { alive.current = false; window.clearInterval(timerRef.current); }; }, []);

  const wonLines = (results: PrizeResult[]) => new Set(results.flatMap((r) => r.winners.map((w) => w.line)));
  const poolFor = (results: PrizeResult[], absent: number[], unique = s.unique) => {
    const won = wonLines(results);
    const gone = new Set(absent);
    return people.filter((p) => !gone.has(p.line) && (!unique || !won.has(p.line)));
  };
  const remaining = useMemo(() => poolFor(s.results, s.absent).length, [people, s.results, s.absent, s.unique]); // eslint-disable-line react-hooks/exhaustive-deps

  const animate = (labels: string[], n: number, ms: number) =>
    new Promise<void>((resolve) => {
      if (prefersReducedMotion() || labels.length === 0) { resolve(); return; }
      const shown = Math.min(n, 24);
      const t0 = performance.now();
      let k = 0;
      window.clearInterval(timerRef.current);
      timerRef.current = window.setInterval(() => {
        if (!alive.current) { window.clearInterval(timerRef.current); resolve(); return; }
        setCycle(Array.from({ length: shown }, () => labels[Math.floor(Math.random() * labels.length)]));
        if (ctx.sound && (k++ % 2 === 0)) tick(ctx.volume * 0.45);
        if (performance.now() - t0 >= ms) { window.clearInterval(timerRef.current); resolve(); }
      }, 70);
    });

  /** Undi hadiah ke-`idx` dari status `cur`; mengembalikan status baru (atau null bila tidak bisa). */
  const drawOne = async (cur: DrawState, idx: number): Promise<DrawState | null> => {
    const prize = prizes[idx];
    if (!prize) return null;
    const pool = poolFor(cur.results, cur.absent, cur.unique);
    if (pool.length === 0) { setNote(tr("Peserta habis — tidak ada yang bisa diundi.")); return null; }
    const n = Math.min(prize.count, pool.length);
    const idxs = pickIndices(pool.map((p) => p.weight), n, ctx.rng, true);
    setBusy(true);
    setNote("");
    await animate(pool.map((p) => p.label), n, cur.secs * 1000);
    if (!alive.current) return null;
    const winners = idxs.map((i) => ({ line: pool[i].line, label: pool[i].label }));
    const res: PrizeResult = { prize: prize.name, winners };
    const nextState = { ...cur, results: [...cur.results, res] };
    setS(nextState);
    setCycle(winners.map((w) => w.label).slice(0, 24));
    ctx.addHistory({ mode: tr("Undian"), title: prize.name, results: winners.map((w) => w.label), seed: ctx.seed || undefined });
    ctx.confetti();
    if (ctx.sound) fanfare(ctx.volume);
    if (n < prize.count) setNote(tr("Hanya {0} dari {1} pemenang yang tersedia (peserta kurang).", n, prize.count));
    return nextState;
  };

  const drawNext = async () => {
    if (busy || !next) return;
    unlockAudio();
    await drawOne(s, nextIdx);
    if (alive.current) setBusy(false);
  };

  const drawAll = async () => {
    if (busy || !next) return;
    unlockAudio();
    stopAll.current = false;
    let cur = s;
    for (let i = nextIdx; i < prizes.length; i++) {
      if (stopAll.current || !alive.current) break;
      const r = await drawOne(cur, i);
      if (!r) break;
      cur = r;
      await new Promise((res) => setTimeout(res, prefersReducedMotion() ? 0 : 700));
    }
    if (alive.current) setBusy(false);
  };

  const redraw = async (ri: number, wi: number) => {
    if (busy) return;
    unlockAudio();
    const target = s.results[ri].winners[wi];
    const absent = [...s.absent, target.line];
    const others = s.results.map((r, i) => (i === ri ? { ...r, winners: r.winners.filter((_, j) => j !== wi) } : r));
    const pool = poolFor(others, absent, s.unique);
    // pemenang lain di hadiah yang sama tidak boleh terpilih lagi walau mode "boleh menang berkali-kali"
    const same = new Set(others[ri].winners.map((w) => w.line));
    const cand = pool.filter((p) => !same.has(p.line));
    if (!cand.length) { setNote(tr("Tidak ada peserta pengganti.")); return; }
    const i = pickIndices(cand.map((p) => p.weight), 1, ctx.rng, true)[0];
    const w = { line: cand[i].line, label: cand[i].label };
    const results = s.results.map((r, k) => (k === ri ? { ...r, winners: r.winners.map((x, j) => (j === wi ? w : x)) } : r));
    setS((o) => ({ ...o, results, absent }));
    ctx.addHistory({ mode: tr("Undian ulang"), title: s.results[ri].prize, results: [`${target.label} → ${w.label}`], seed: ctx.seed || undefined });
    ctx.confetti();
    if (ctx.sound) fanfare(ctx.volume);
    setNote("");
  };

  const resetDraw = () => { stopAll.current = true; window.clearInterval(timerRef.current); setBusy(false); setCycle([]); setNote(""); patch({ results: [], absent: [] }); };

  const asText = () => s.results.map((r) => `${r.prize}: ${r.winners.map((w) => w.label).join(", ")}`).join("\n");
  const asCsv = () => ["Hadiah,Pemenang", ...s.results.flatMap((r) => r.winners.map((w) => `${csvCell(r.prize)},${csvCell(w.label)}`))].join("\r\n");

  const editor = (
    <>
      <Box title={tr("Peserta")}>
        <Textarea id="draw-names" label={tr("Satu nama per baris")} rows={ctx.stage ? 8 : 9} value={s.names} onChange={(e) => patch({ names: e.target.value })} spellCheck={false} />
        <p className="text-xs text-slate-500 dark:text-slate-400">{tr("{0} peserta · {1} masih berpeluang. Tambahkan *angka untuk bobot (kupon lebih banyak).", people.length, remaining)}</p>
      </Box>
      <Box title={tr("Hadiah")}>
        <Textarea id="draw-prizes" label={tr("Nama hadiah*jumlah pemenang")} rows={4} value={s.prizes} onChange={(e) => patch({ prizes: e.target.value })} spellCheck={false} />
        <GamatoCheckbox checked={s.unique} onChange={(v) => patch({ unique: v })} label={tr("Satu orang hanya boleh menang sekali")} />
        <div>
          <div className="mb-1 flex justify-between text-sm font-semibold text-slate-700 dark:text-slate-300"><span>{tr("Durasi pengacakan")}</span><span className="text-indigo-600 dark:text-indigo-300">{s.secs} {tr("dtk")}</span></div>
          <GamatoSlider min={1} max={15} value={s.secs} onChange={(v) => patch({ secs: v })} aria-label={tr("Durasi pengacakan")} />
        </div>
      </Box>
      <Box title={tr("Hasil undian")}>
        <div className="flex flex-wrap gap-1.5">
          <Btn variant="secondary" className="px-3 py-1.5 text-xs" disabled={!s.results.length} onClick={async () => { await copyText(asText()); }}><Copy className="h-3.5 w-3.5" />{tr("Salin")}</Btn>
          <Btn variant="secondary" className="px-3 py-1.5 text-xs" disabled={!s.results.length} onClick={() => saveText("gamato-undian.csv", asCsv(), "text/csv")}><Download className="h-3.5 w-3.5" />CSV</Btn>
          <Btn variant="secondary" className="px-3 py-1.5 text-xs" disabled={!s.results.length} onClick={() => saveText("gamato-undian.txt", asText())}><Download className="h-3.5 w-3.5" />TXT</Btn>
          <Btn variant="danger" className="px-3 py-1.5 text-xs" disabled={!s.results.length && !busy} onClick={resetDraw}><Trash2 className="h-3.5 w-3.5" />{tr("Reset undian")}</Btn>
          <Btn variant="ghost" className="px-3 py-1.5 text-xs" onClick={() => { resetS(); setCycle([]); }}><RotateCcw className="h-3.5 w-3.5" />{tr("Atur ulang alat")}</Btn>
        </div>
      </Box>
    </>
  );

  const bigWin = ctx.stage;
  const stageArea = (
    <div className="space-y-4">
      <div className={cn("rounded-3xl border border-indigo-200 bg-gradient-to-br from-indigo-50 via-white to-violet-50 p-5 text-center text-slate-900 shadow-sm dark:border-indigo-500/30 dark:from-slate-900 dark:via-slate-900 dark:to-indigo-950 dark:text-white", bigWin && "p-8")}>
        <p className="text-xs font-bold uppercase tracking-widest text-indigo-600 dark:text-indigo-300">{next ? tr("Hadiah berikutnya") : tr("Semua hadiah sudah diundi")}</p>
        <p className={cn("mt-1 flex items-center justify-center gap-2 font-extrabold", bigWin ? "text-4xl sm:text-5xl" : "text-2xl")} data-testid="draw-prize"><Gift className={bigWin ? "h-10 w-10" : "h-6 w-6"} />{next ? `${next.name}${next.count > 1 ? ` ×${next.count}` : ""}` : "🎉"}</p>
        <div className={cn("mx-auto mt-4 grid gap-2", bigWin ? "max-w-5xl grid-cols-[repeat(auto-fit,minmax(220px,1fr))]" : "max-w-2xl grid-cols-[repeat(auto-fit,minmax(150px,1fr))]")} data-testid="draw-slots" aria-live="polite">
          {cycle.length === 0 ? (
            <div className="col-span-full rounded-2xl border-2 border-dashed border-slate-300 px-4 py-8 text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">{tr("Tekan “Undi” untuk memulai")}</div>
          ) : cycle.map((n, i) => (
            <div key={i} className={cn("truncate rounded-2xl bg-white px-3 py-4 font-bold shadow ring-1 ring-black/5 dark:bg-slate-800", busy ? "text-slate-500 dark:text-slate-400" : "text-indigo-700 dark:text-indigo-200", bigWin ? "text-3xl py-6" : "text-lg")}>{n}</div>
          ))}
        </div>
        {note && <p role="status" className="mt-3 text-sm font-semibold text-amber-700 dark:text-amber-300">{note}</p>}
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <Btn onClick={drawNext} disabled={busy || !next || people.length === 0} data-testid="draw-next" className={cn("px-8 py-3 text-base", bigWin && "px-12 py-4 text-lg")}><Zap className="h-5 w-5" />{busy ? tr("Mengacak…") : tr("Undi")}</Btn>
          <Btn variant="secondary" onClick={drawAll} disabled={busy || !next || people.length === 0} data-testid="draw-all" className={cn("px-6 py-3", bigWin && "py-4")}><RefreshCw className="h-4 w-4" />{tr("Undi semua")}</Btn>
        </div>
      </div>

      {s.results.length > 0 && (
        <div className="space-y-3" data-testid="draw-results">
          {s.results.map((r, ri) => (
            <div key={ri} className="rounded-2xl border border-slate-200 bg-white p-4 text-slate-900 shadow-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
              <p className="mb-2 flex items-center gap-2 text-sm font-bold"><Gift className="h-4 w-4 text-indigo-500" />{r.prize}</p>
              <ul className="flex flex-wrap gap-2">
                {r.winners.map((w, wi) => (
                  <li key={wi} className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 py-1 pl-3 pr-1 text-sm font-semibold text-indigo-800 ring-1 ring-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-100 dark:ring-indigo-500/30">
                    <span>{w.label}</span>
                    <button type="button" onClick={() => void redraw(ri, wi)} disabled={busy} title={tr("Tidak hadir — undi pengganti")} aria-label={tr("Tidak hadir — undi pengganti untuk {0}", w.label)} className="rounded-full p-1 text-indigo-500 hover:bg-indigo-100 disabled:opacity-40 dark:hover:bg-indigo-500/30">
                      <UserX className="h-3.5 w-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  return <PanelFrame editor={editor} stageArea={stageArea} />;
}
