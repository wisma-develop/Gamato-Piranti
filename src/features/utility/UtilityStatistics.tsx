import { useMemo, useState } from "react";
import { BarChart3, Copy, Download, Eraser, FileUp, FlaskConical } from "lucide-react";
import { Btn, Input, Select, Textarea } from "@/components/ui/primitives";
import { PanelCard } from "@/components/ui/PanelCard";
import { SettingsTabBar, type SettingsTabDef } from "@/components/ui/SettingsTabs";
import { usePersistentState } from "@/hooks/usePersistentState";
import { binCount, describe, histogram, parseNumbers, parsePairs, percentileInc, regress, type BinRule, type DecimalMode } from "@/lib/stats";
import { copyToClipboard } from "@/lib/utilityHelpers";
import { downloadBlob } from "@/lib/file";
import { LOCALE, tr } from "@/i18n";

type Tab = "desc" | "reg";
interface SState { tab: Tab; data: string; pairs: string; dec: DecimalMode; conf: number; rule: BinRule; bins: number; pct: number; predictX: string }

const initial = (): SState => ({ tab: "desc", data: "", pairs: "", dec: "auto", conf: 0.95, rule: "sturges", bins: 10, pct: 90, predictX: "" });

const SAMPLE = "72 85 90 66 78 95 88 70 82 91 60 77 84 89 73 100 55 79 86 93";
const SAMPLE_PAIRS = "1 2.1\n2 3.9\n3 6.2\n4 7.8\n5 10.1\n6 12.2\n7 13.8\n8 16.1";

const fmt = (n: number, max = 6): string => (Number.isFinite(n) ? Number(n.toPrecision(12)).toLocaleString(LOCALE, { maximumFractionDigits: max }) : "—");

function download(name: string, text: string, mime: string) {
  downloadBlob(new Blob(["\ufeff", text], { type: `${mime};charset=utf-8` }), name);
}

export function UtilityStatistics() {
  const [s, setS] = usePersistentState<SState>("gp-util-stats-v1", initial());
  const patch = (p: Partial<SState>) => setS((o) => ({ ...o, ...p }));
  const [msg, setMsg] = useState("");

  const parsed = useMemo(() => parseNumbers(s.data, s.dec), [s.data, s.dec]);
  const d = useMemo(() => describe(parsed.values, s.conf), [parsed.values, s.conf]);
  const bins = useMemo(() => (d ? histogram(d.sorted, binCount(d.sorted, s.rule, s.bins)) : []), [d, s.rule, s.bins]);
  const pairs = useMemo(() => parsePairs(s.pairs, s.dec), [s.pairs, s.dec]);
  const reg = useMemo(() => regress(pairs.x, pairs.y), [pairs]);

  const importFile = async (f: File | undefined, key: "data" | "pairs") => {
    if (!f) return;
    if (f.size > 5 * 1024 * 1024) { setMsg(tr("Berkas terlalu besar (maks 5 MB).")); return; }
    const txt = (await f.text()).replace(/^\ufeff/, "");
    patch({ [key]: txt } as Partial<SState>);
    setMsg(tr("Berkas “{0}” dimuat.", f.name));
  };

  const rows: { group: string; items: [string, string][] }[] = d ? [
    { group: tr("Ukuran pusat"), items: [
      ["n", fmt(d.n)], [tr("Jumlah (Σ)"), fmt(d.sum)], [tr("Rata-rata"), fmt(d.mean)], [tr("Median"), fmt(d.median)],
      [tr("Modus"), d.modes.length ? d.modes.map((m) => fmt(m)).join(", ") + ` (×${d.modeCount})` : tr("tidak ada")],
      [tr("Rata-rata geometrik"), fmt(d.geo)], [tr("Rata-rata harmonik"), fmt(d.harm)], ["RMS", fmt(d.rms)],
    ] },
    { group: tr("Sebaran"), items: [
      [tr("Minimum"), fmt(d.min)], [tr("Maksimum"), fmt(d.max)], [tr("Rentang"), fmt(d.range)],
      [tr("Varians (sampel)"), fmt(d.varS)], [tr("Varians (populasi)"), fmt(d.varP)],
      [tr("Simpangan baku (sampel)"), fmt(d.sdS)], [tr("Simpangan baku (populasi)"), fmt(d.sdP)],
      [tr("Galat baku rata-rata"), fmt(d.sem)], [tr("Koefisien variasi"), Number.isFinite(d.cv) ? `${fmt(d.cv * 100, 4)}%` : "—"],
      [tr("Simpangan rata-rata (MAD)"), fmt(d.mad)], [tr("Median simpangan mutlak"), fmt(d.medAbsDev)],
    ] },
    { group: tr("Posisi & bentuk"), items: [
      ["Q1", fmt(d.q1)], ["Q3", fmt(d.q3)], ["IQR", fmt(d.iqr)], [tr("Persentil ke-{0}", s.pct), fmt(percentileInc(d.sorted, s.pct / 100))],
      [tr("Kemencengan (skewness)"), fmt(d.skew)], [tr("Kurtosis (excess)"), fmt(d.kurt)],
    ] },
    { group: tr("Interval kepercayaan rata-rata ({0}%)", Math.round(s.conf * 100)), items: [
      [tr("Batas bawah"), fmt(d.ciLow)], [tr("Batas atas"), fmt(d.ciHigh)],
    ] },
    { group: tr("Pencilan (aturan 1,5×IQR)"), items: [
      [tr("Pagar bawah / atas"), `${fmt(d.lowFence)} / ${fmt(d.highFence)}`], [tr("Pencilan"), d.outliers.length ? d.outliers.map((v) => fmt(v)).join(", ") : tr("tidak ada")],
    ] },
  ] : [];

  const flat = () => rows.flatMap((g) => g.items.map(([k, v]) => `${k}\t${v}`)).join("\n");
  const csv = () => ["Statistik,Nilai", ...rows.flatMap((g) => g.items.map(([k, v]) => `"${k.replace(/"/g, '""')}","${v.replace(/"/g, '""')}"`))].join("\r\n");
  const freqCsv = () => ["Dari,Sampai,Frekuensi,Relatif,Kumulatif", ...bins.map((b) => `${b.from},${b.to},${b.count},${(b.rel * 100).toFixed(2)}%,${(b.cum * 100).toFixed(2)}%`)].join("\r\n");

  const tabs: SettingsTabDef<Tab>[] = [
    { id: "desc", label: tr("Statistik deskriptif"), icon: <BarChart3 className="h-4 w-4" /> },
    { id: "reg", label: tr("Regresi & korelasi"), icon: <FlaskConical className="h-4 w-4" /> },
  ];

  const decSelect = (
    <Select id="stat-dec" label={tr("Pemisah desimal")} value={s.dec} onChange={(e) => patch({ dec: e.target.value as DecimalMode })}>
      <option value="auto">{tr("Otomatis")}</option>
      <option value="dot">{tr("Titik (3.14)")}</option>
      <option value="comma">{tr("Koma (3,14)")}</option>
    </Select>
  );
  const fileBtn = (key: "data" | "pairs") => (
    <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 focus-within:ring-2 focus-within:ring-indigo-500/40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
      <FileUp className="h-3.5 w-3.5" />{tr("Impor .txt/.csv")}
      <input type="file" accept=".txt,.csv,.tsv,text/plain,text/csv" className="sr-only" onChange={(e) => { void importFile(e.target.files?.[0], key); e.target.value = ""; }} />
    </label>
  );

  // ── grafik
  const W = 520, H = 220, PL = 40, PB = 28, PT = 10, PR = 10;
  const maxC = Math.max(1, ...bins.map((b) => b.count));
  const histo = bins.length > 0 && (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={tr("Histogram dengan {0} interval", bins.length)} className="w-full" data-testid="stat-histogram">
      {[0, 0.5, 1].map((f) => <g key={f}><line x1={PL} x2={W - PR} y1={PT + (1 - f) * (H - PT - PB)} y2={PT + (1 - f) * (H - PT - PB)} className="stroke-slate-200 dark:stroke-slate-700" /><text x={PL - 6} y={PT + (1 - f) * (H - PT - PB) + 4} textAnchor="end" className="fill-slate-600 text-[10px] dark:fill-slate-300">{Math.round(maxC * f)}</text></g>)}
      {bins.map((b, i) => {
        const bw = (W - PL - PR) / bins.length;
        const bh = (b.count / maxC) * (H - PT - PB);
        return (
          <g key={i}>
            <rect x={PL + i * bw + 1} y={H - PB - bh} width={Math.max(1, bw - 2)} height={bh} rx={2} className="fill-indigo-500"><title>{`${fmt(b.from, 4)} – ${fmt(b.to, 4)}: ${b.count}`}</title></rect>
            {bins.length <= 14 && b.count > 0 && <text x={PL + i * bw + bw / 2} y={H - PB - bh - 3} textAnchor="middle" className="fill-slate-700 text-[10px] font-semibold dark:fill-slate-200">{b.count}</text>}
          </g>
        );
      })}
      <text x={PL} y={H - 8} className="fill-slate-600 text-[10px] dark:fill-slate-300">{fmt(bins[0].from, 3)}</text>
      <text x={W - PR} y={H - 8} textAnchor="end" className="fill-slate-600 text-[10px] dark:fill-slate-300">{fmt(bins[bins.length - 1].to, 3)}</text>
    </svg>
  );

  const box = d && d.max > d.min && (() => {
    const sx = (v: number) => PL + ((v - d.min) / (d.max - d.min)) * (W - PL - PR);
    const y = 32, h = 36;
    return (
      <svg viewBox={`0 0 ${W} 100`} role="img" aria-label={tr("Diagram kotak (box plot)")} className="w-full" data-testid="stat-box">
        <line x1={sx(d.min)} x2={sx(d.max)} y1={y + h / 2} y2={y + h / 2} className="stroke-slate-500" />
        <rect x={sx(d.q1)} y={y} width={Math.max(1, sx(d.q3) - sx(d.q1))} height={h} rx={4} className="fill-indigo-200 stroke-indigo-600 dark:fill-indigo-500/30" />
        <line x1={sx(d.median)} x2={sx(d.median)} y1={y} y2={y + h} className="stroke-indigo-700 dark:stroke-indigo-200" strokeWidth={2.5} />
        {[d.min, d.max].map((v, i) => <line key={i} x1={sx(v)} x2={sx(v)} y1={y + 8} y2={y + h - 8} className="stroke-slate-500" />)}
        {d.outliers.slice(0, 40).map((v, i) => <circle key={i} cx={sx(v)} cy={y + h / 2} r={3.5} className="fill-rose-500" />)}
        {([[d.min, "min"], [d.q1, "Q1"], [d.median, "Md"], [d.q3, "Q3"], [d.max, "max"]] as [number, string][]).map(([v, l]) => <text key={l} x={sx(v)} y={y + h + 18} textAnchor="middle" className="fill-slate-700 text-[10px] font-semibold dark:fill-slate-200">{l}</text>)}
      </svg>
    );
  })();

  // regresi chart
  const scatter = (() => {
    if (!reg || pairs.x.length < 2) return null;
    const xs = pairs.x, ys = pairs.y;
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const sx = (v: number) => PL + ((v - x0) / (x1 - x0 || 1)) * (W - PL - PR);
    const sy = (v: number) => H - PB - ((v - y0) / (y1 - y0 || 1)) * (H - PT - PB);
    const ya = reg.intercept + reg.slope * x0, yb = reg.intercept + reg.slope * x1;
    return (
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={tr("Diagram sebar dengan garis regresi")} className="w-full" data-testid="reg-chart">
        <line x1={PL} x2={W - PR} y1={H - PB} y2={H - PB} className="stroke-slate-300 dark:stroke-slate-600" />
        <line x1={PL} x2={PL} y1={PT} y2={H - PB} className="stroke-slate-300 dark:stroke-slate-600" />
        <line x1={sx(x0)} y1={sy(Math.max(y0, Math.min(y1, ya)))} x2={sx(x1)} y2={sy(Math.max(y0, Math.min(y1, yb)))} className="stroke-rose-500" strokeWidth={2} />
        {xs.slice(0, 2000).map((v, i) => <circle key={i} cx={sx(v)} cy={sy(ys[i])} r={3.5} className="fill-indigo-600"><title>{`(${fmt(v, 4)}, ${fmt(ys[i], 4)})`}</title></circle>)}
        <text x={PL} y={H - 8} className="fill-slate-600 text-[10px] dark:fill-slate-300">{fmt(x0, 3)}</text>
        <text x={W - PR} y={H - 8} textAnchor="end" className="fill-slate-600 text-[10px] dark:fill-slate-300">{fmt(x1, 3)}</text>
        <text x={PL - 6} y={H - PB} textAnchor="end" className="fill-slate-600 text-[10px] dark:fill-slate-300">{fmt(y0, 3)}</text>
        <text x={PL - 6} y={PT + 8} textAnchor="end" className="fill-slate-600 text-[10px] dark:fill-slate-300">{fmt(y1, 3)}</text>
      </svg>
    );
  })();

  const px = Number(s.predictX.replace(",", "."));
  const showPred = reg && s.predictX.trim() !== "" && Number.isFinite(px);

  return (
    <PanelCard title={tr("Statistik & Data")} subtitle={tr("Statistik deskriptif lengkap, histogram, diagram kotak, regresi linear & korelasi — rumus setara Excel/Sheets")}>
      <SettingsTabBar tabs={tabs} active={s.tab} onChange={(id) => patch({ tab: id })} />
      {msg && <p role="status" className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">{msg}</p>}

      {s.tab === "desc" ? (
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(280px,380px)_minmax(0,1fr)]">
          <div className="space-y-3">
            <Textarea id="stat-data" label={tr("Angka (pisahkan dengan spasi, koma, titik-koma, atau baris baru)")} rows={9} value={s.data} onChange={(e) => patch({ data: e.target.value })} placeholder={tr("10 20 30 40 50\natau\n1, 2, 3, 4, 5")} spellCheck={false} />
            <div className="flex flex-wrap gap-1.5">
              <Btn variant="secondary" className="px-3 py-1.5 text-xs" onClick={() => patch({ data: SAMPLE })} data-testid="stat-sample">{tr("Contoh data")}</Btn>
              {fileBtn("data")}
              <Btn variant="danger" className="px-3 py-1.5 text-xs" onClick={() => patch({ data: "" })}><Eraser className="h-3.5 w-3.5" />{tr("Kosongkan")}</Btn>
            </div>
            <div className="grid grid-cols-2 gap-3">
              {decSelect}
              <Select id="stat-conf" label={tr("Tingkat kepercayaan")} value={String(s.conf)} onChange={(e) => patch({ conf: Number(e.target.value) })}>
                <option value="0.9">90%</option><option value="0.95">95%</option><option value="0.99">99%</option>
              </Select>
              <Select id="stat-rule" label={tr("Aturan interval histogram")} value={s.rule} onChange={(e) => patch({ rule: e.target.value as BinRule })}>
                <option value="sturges">Sturges</option><option value="sqrt">{tr("Akar n")}</option><option value="fd">Freedman–Diaconis</option><option value="manual">{tr("Manual")}</option>
              </Select>
              {s.rule === "manual" ? <Input id="stat-bins" label={tr("Jumlah interval")} type="number" min={1} max={100} value={s.bins} onChange={(e) => patch({ bins: Math.max(1, Math.min(100, Math.floor(Number(e.target.value)) || 10)) })} /> : <div />}
            </div>
            <Input id="stat-pct" label={tr("Persentil yang dihitung (0–100)")} type="number" min={0} max={100} value={s.pct} onChange={(e) => patch({ pct: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })} />
            <p className="text-xs text-slate-600 dark:text-slate-300" data-testid="stat-count">
              {tr("{0} angka terbaca", parsed.values.length)}{parsed.skipped.length > 0 && <span className="text-amber-700 dark:text-amber-300"> · {tr("{0} diabaikan: {1}", parsed.skipped.length, parsed.skipped.slice(0, 5).join(", "))}{parsed.skipped.length > 5 ? "…" : ""}</span>}
            </p>
          </div>

          <div className="min-w-0 space-y-4">
            {!d ? <p className="rounded-2xl border-2 border-dashed border-slate-300 p-8 text-center text-sm text-slate-600 dark:border-slate-700 dark:text-slate-300">{tr("Masukkan angka di kiri — hasil langsung dihitung. Coba “Contoh data”.")}</p> : (
              <>
                <div className="flex flex-wrap gap-1.5">
                  <Btn variant="secondary" className="px-3 py-1.5 text-xs" onClick={async () => { setMsg((await copyToClipboard(flat())) ? tr("Disalin!") : tr("Gagal menyalin.")); }}><Copy className="h-3.5 w-3.5" />{tr("Salin hasil")}</Btn>
                  <Btn variant="secondary" className="px-3 py-1.5 text-xs" onClick={() => download("gamato-statistik.csv", csv(), "text/csv")}><Download className="h-3.5 w-3.5" />{tr("Hasil CSV")}</Btn>
                  <Btn variant="secondary" className="px-3 py-1.5 text-xs" onClick={() => download("gamato-frekuensi.csv", freqCsv(), "text/csv")}><Download className="h-3.5 w-3.5" />{tr("Frekuensi CSV")}</Btn>
                </div>
                <div className="grid gap-3 md:grid-cols-2" data-testid="stat-results">
                  {rows.map((g) => (
                    <section key={g.group} className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
                      <h3 className="mb-2 text-xs font-bold uppercase tracking-widest text-slate-600 dark:text-slate-300">{g.group}</h3>
                      <dl className="space-y-1 text-sm">
                        {g.items.map(([k, v]) => <div key={k} className="flex justify-between gap-3"><dt className="text-slate-600 dark:text-slate-300">{k}</dt><dd className="break-all text-right font-semibold tabular-nums text-slate-900 dark:text-white" data-stat={k}>{v}</dd></div>)}
                      </dl>
                    </section>
                  ))}
                </div>
                <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
                  <h3 className="mb-2 text-xs font-bold uppercase tracking-widest text-slate-600 dark:text-slate-300">{tr("Histogram")}</h3>
                  {histo}
                  <div className="mt-3 max-h-56 overflow-auto">
                    <table className="w-full text-xs tabular-nums" data-testid="stat-freq">
                      <caption className="sr-only">{tr("Tabel distribusi frekuensi")}</caption>
                      <thead className="sticky top-0 bg-white text-left text-slate-600 dark:bg-slate-900 dark:text-slate-300"><tr><th className="py-1 pr-2">{tr("Interval")}</th><th className="pr-2 text-right">{tr("Frek.")}</th><th className="pr-2 text-right">%</th><th className="text-right">{tr("Kum. %")}</th></tr></thead>
                      <tbody>{bins.map((b, i) => <tr key={i} className="border-t border-slate-100 dark:border-slate-800"><td className="py-1 pr-2">{fmt(b.from, 4)} – {fmt(b.to, 4)}</td><td className="pr-2 text-right">{b.count}</td><td className="pr-2 text-right">{(b.rel * 100).toFixed(1)}</td><td className="text-right">{(b.cum * 100).toFixed(1)}</td></tr>)}</tbody>
                    </table>
                  </div>
                </section>
                {box && <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900"><h3 className="mb-1 text-xs font-bold uppercase tracking-widest text-slate-600 dark:text-slate-300">{tr("Diagram kotak")}</h3>{box}</section>}
                <details className="rounded-2xl border border-slate-200 bg-white p-4 text-sm dark:border-slate-700 dark:bg-slate-900">
                  <summary className="cursor-pointer font-semibold text-slate-800 dark:text-slate-100">{tr("Data terurut ({0})", d.n)}</summary>
                  <p className="mt-2 max-h-40 overflow-auto break-words font-mono text-xs text-slate-700 dark:text-slate-200">{d.sorted.map((v) => fmt(v, 8)).join("  ")}</p>
                </details>
              </>
            )}
          </div>
        </div>
      ) : (
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(280px,380px)_minmax(0,1fr)]">
          <div className="space-y-3">
            <Textarea id="reg-data" label={tr("Pasangan data: satu baris “X Y”")} rows={10} value={s.pairs} onChange={(e) => patch({ pairs: e.target.value })} placeholder={"1 2.1\n2 3.9\n3 6.2"} spellCheck={false} />
            <div className="flex flex-wrap gap-1.5">
              <Btn variant="secondary" className="px-3 py-1.5 text-xs" onClick={() => patch({ pairs: SAMPLE_PAIRS })} data-testid="reg-sample">{tr("Contoh data")}</Btn>
              {fileBtn("pairs")}
              <Btn variant="danger" className="px-3 py-1.5 text-xs" onClick={() => patch({ pairs: "" })}><Eraser className="h-3.5 w-3.5" />{tr("Kosongkan")}</Btn>
            </div>
            {decSelect}
            <Input id="reg-x" label={tr("Prediksi Y untuk X =")} value={s.predictX} onChange={(e) => patch({ predictX: e.target.value })} placeholder="9" inputMode="decimal" />
            <p className="text-xs text-slate-600 dark:text-slate-300" data-testid="reg-count">{tr("{0} pasangan terbaca", pairs.x.length)}{pairs.skipped > 0 && <span className="text-amber-700 dark:text-amber-300"> · {tr("{0} baris diabaikan", pairs.skipped)}</span>}</p>
          </div>
          <div className="min-w-0 space-y-4">
            {!reg ? <p className="rounded-2xl border-2 border-dashed border-slate-300 p-8 text-center text-sm text-slate-600 dark:border-slate-700 dark:text-slate-300">{tr("Butuh minimal 2 pasangan dengan nilai X yang tidak semuanya sama.")}</p> : (
              <>
                <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
                  <p className="text-sm font-bold text-slate-900 dark:text-white" data-testid="reg-eq">Y = {fmt(reg.intercept, 6)} {reg.slope < 0 ? "−" : "+"} {fmt(Math.abs(reg.slope), 6)}·X</p>
                  <dl className="mt-3 grid gap-x-6 gap-y-1 text-sm sm:grid-cols-2" data-testid="reg-results">
                    {([
                      ["n", fmt(reg.n)], [tr("Kemiringan (slope)"), fmt(reg.slope)], [tr("Intersep"), fmt(reg.intercept)], [tr("Korelasi Pearson (r)"), fmt(reg.r)], ["R²", fmt(reg.r2)],
                      [tr("Korelasi Spearman (ρ)"), fmt(reg.spearman)], [tr("Galat baku regresi"), fmt(reg.se)], [tr("Galat baku slope"), fmt(reg.seSlope)], [tr("Galat baku intersep"), fmt(reg.seIntercept)],
                      [tr("Statistik t (slope)"), fmt(reg.tSlope)], [tr("Nilai p (slope)"), Number.isFinite(reg.pSlope) ? reg.pSlope.toExponential(3) : "—"],
                    ] as [string, string][]).map(([k, v]) => <div key={k} className="flex justify-between gap-3"><dt className="text-slate-600 dark:text-slate-300">{k}</dt><dd className="font-semibold tabular-nums text-slate-900 dark:text-white" data-stat={k}>{v}</dd></div>)}
                  </dl>
                  {showPred && <p className="mt-3 rounded-xl bg-indigo-50 px-3 py-2 text-sm font-semibold text-indigo-800 dark:bg-indigo-500/15 dark:text-indigo-100" data-testid="reg-pred">{tr("Prediksi: Y({0}) = {1}", fmt(px), fmt(reg.intercept + reg.slope * px))}</p>}
                </section>
                <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">{scatter}</section>
              </>
            )}
          </div>
        </div>
      )}
    </PanelCard>
  );
}
