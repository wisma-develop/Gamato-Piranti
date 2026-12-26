import { useMemo, useState } from "react";
import { Calculator, CalendarClock, Download, Landmark, PiggyBank, Repeat } from "lucide-react";
import { Btn, Input, Select } from "@/components/ui/primitives";
import { GamatoCheckbox } from "@/components/ui/GamatoCheckbox";
import { PanelCard } from "@/components/ui/PanelCard";
import { SettingsTabBar, type SettingsTabDef } from "@/components/ui/SettingsTabs";
import { usePersistentState } from "@/hooks/usePersistentState";
import { doublingYears, effectiveFromNominal, growth, impliedAnnualRate, loanSchedule, nominalFromEffective, parseAmount, periodsToTarget, pmtForTarget, rateForTarget, realReturn, type LoanType } from "@/lib/finance";
import { downloadBlob } from "@/lib/file";
import { LOCALE, isEn, tr } from "@/i18n";

type Tab = "grow" | "loan" | "goal" | "conv";
interface S {
  tab: Tab; cur: string;
  gP: string; gPmt: string; gFreq: string; gRate: string; gYears: string; gBegin: boolean; gStep: string; gInfl: string;
  lP: string; lRate: string; lTenor: string; lUnit: "y" | "m"; lType: LoanType; lExtra: string;
  tMode: "pmt" | "time" | "rate"; tTarget: string; tP: string; tPmt: string; tRate: string; tYears: string; tFreq: string; tBegin: boolean;
  cNom: string; cN: string; cFlat: string; cFlatMonths: string; cRate: string; cInfl: string;
}
const initial = (): S => ({
  tab: "grow", cur: "IDR",
  gP: "10.000.000", gPmt: "500.000", gFreq: "12", gRate: "6", gYears: "10", gBegin: false, gStep: "0", gInfl: "0",
  lP: "500.000.000", lRate: "9", lTenor: "20", lUnit: "y", lType: "annuity", lExtra: "0",
  tMode: "pmt", tTarget: "1.000.000.000", tP: "0", tPmt: "3.000.000", tRate: "7", tYears: "15", tFreq: "12", tBegin: false,
  cNom: "12", cN: "12", cFlat: "10", cFlatMonths: "12", cRate: "7", cInfl: "3",
});

const CURRENCIES = ["IDR", "USD", "EUR", "SGD", "MYR", "JPY", "GBP", "AUD"];
const FREQS: [string, () => string][] = [["1", () => tr("Tahunan (1×)")], ["2", () => tr("Semesteran (2×)")], ["4", () => tr("Kuartalan (4×)")], ["12", () => tr("Bulanan (12×)")]];
const num = (v: string, def = NaN) => { const n = parseAmount(v, !isEn); return Number.isFinite(n) ? n : def; };

function Bars({ rows, label }: { rows: { a: number; b: number }[]; label: string }) {
  const W = 520, H = 190, PL = 8, PB = 20, PT = 8;
  const max = Math.max(1, ...rows.map((r) => r.a + r.b));
  const bw = (W - PL * 2) / Math.max(1, rows.length);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className="w-full" data-testid="fin-chart">
      {rows.map((r, i) => {
        const ha = (r.a / max) * (H - PT - PB), hb = (r.b / max) * (H - PT - PB);
        return <g key={i}><rect x={PL + i * bw + 1} y={H - PB - ha} width={Math.max(1, bw - 2)} height={ha} className="fill-slate-400 dark:fill-slate-500" /><rect x={PL + i * bw + 1} y={H - PB - ha - hb} width={Math.max(1, bw - 2)} height={hb} className="fill-indigo-500" /></g>;
      })}
      <text x={PL} y={H - 5} className="fill-slate-600 text-[10px] dark:fill-slate-300">1</text>
      <text x={W - PL} y={H - 5} textAnchor="end" className="fill-slate-600 text-[10px] dark:fill-slate-300">{rows.length}</text>
    </svg>
  );
}
function Line({ pts, label }: { pts: number[]; label: string }) {
  const W = 520, H = 170, PL = 8, PB = 8, PT = 8;
  const max = Math.max(1, ...pts);
  const step = Math.max(1, Math.ceil(pts.length / 240));
  const d = pts.filter((_, i) => i % step === 0 || i === pts.length - 1).map((v, i, a) => `${i ? "L" : "M"}${(PL + (i / Math.max(1, a.length - 1)) * (W - PL * 2)).toFixed(1)},${(H - PB - (v / max) * (H - PT - PB)).toFixed(1)}`).join(" ");
  return <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label} className="w-full" data-testid="fin-line"><path d={d} fill="none" strokeWidth={2.5} className="stroke-indigo-500" /></svg>;
}

export function UtilityInterestCalculator() {
  const [s, setS] = usePersistentState<S>("gp-util-fin-v1", initial());
  const p = (x: Partial<S>) => setS((o) => ({ ...o, ...x }));
  const [showAll, setShowAll] = useState(false);
  const money = useMemo(() => {
    const f = new Intl.NumberFormat(LOCALE, { style: "currency", currency: s.cur, maximumFractionDigits: s.cur === "IDR" || s.cur === "JPY" ? 0 : 2 });
    return (n: number) => (Number.isFinite(n) ? f.format(n) : "—");
  }, [s.cur]);
  const pct = (n: number, d = 2) => (Number.isFinite(n) ? `${n.toLocaleString(LOCALE, { maximumFractionDigits: d })}%` : "—");
  const yrs = (m: number) => { const y = Math.floor(m / 12), r = Math.round(m % 12); return y ? tr("{0} th {1} bln", y, r) : tr("{0} bln", r); };

  const field = (id: string, label: string, key: keyof S, extra?: { suffix?: string; help?: string }) => (
    <div>
      <Input id={id} label={label} value={String(s[key])} onChange={(e) => p({ [key]: e.target.value } as Partial<S>)} inputMode="decimal" autoComplete="off" />
      {extra?.help && <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{extra.help}</p>}
    </div>
  );
  const freqSel = (id: string, key: "gFreq" | "tFreq", label: string) => (
    <Select id={id} label={label} value={s[key]} onChange={(e) => p({ [key]: e.target.value } as Partial<S>)}>{FREQS.map(([v, l]) => <option key={v} value={v}>{l()}</option>)}</Select>
  );
  const kpi = (label: string, value: string, id: string, tone = "") => (
    <div className={`rounded-2xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900 ${tone}`}><p className="text-xs font-semibold text-slate-600 dark:text-slate-300">{label}</p><p className="mt-0.5 break-words text-lg font-extrabold tabular-nums text-slate-900 dark:text-white" data-kpi={id}>{value}</p></div>
  );
  const csv = (name: string, head: string[], rows: (string | number)[][]) => downloadBlob(new Blob(["\ufeff", [head.join(","), ...rows.map((r) => r.join(","))].join("\r\n")], { type: "text/csv;charset=utf-8" }), name);

  // ── Bunga & investasi
  const g = useMemo(() => {
    const P = num(s.gP, 0), pmt = num(s.gPmt, 0), r = num(s.gRate), y = num(s.gYears), n = Number(s.gFreq);
    if (![r, y].every(Number.isFinite) || r < 0 || y <= 0 || y > 100 || P < 0 || pmt < 0) return null;
    return growth(P, r, y, n, pmt, s.gBegin, Math.max(0, num(s.gStep, 0)));
  }, [s.gP, s.gPmt, s.gRate, s.gYears, s.gFreq, s.gBegin, s.gStep]);
  const infl = num(s.gInfl, 0);
  const realFuture = g && infl > 0 ? g.future / Math.pow(1 + infl / 100, num(s.gYears)) : NaN;

  // ── Pinjaman
  const L = useMemo(() => {
    const P = num(s.lP), r = num(s.lRate), t = num(s.lTenor), ex = num(s.lExtra, 0);
    if (![P, r, t].every(Number.isFinite) || P <= 0 || r < 0 || t <= 0) return null;
    const months = Math.round(s.lUnit === "y" ? t * 12 : t);
    if (months < 1 || months > 600) return null;
    return { res: loanSchedule(P, r, months, s.lType, s.lType === "annuity" ? Math.max(0, ex) : 0), base: loanSchedule(P, r, months, s.lType), P, r, months };
  }, [s.lP, s.lRate, s.lTenor, s.lUnit, s.lType, s.lExtra]);
  const flatEff = L && s.lType === "flat" ? impliedAnnualRate(L.P, L.res.payment, L.months) : NaN;

  // ── Target
  const goal = useMemo(() => {
    const T = num(s.tTarget), P = num(s.tP, 0), pm = num(s.tPmt, 0), r = num(s.tRate), y = num(s.tYears), n = Number(s.tFreq);
    if (!Number.isFinite(T) || T <= 0) return null;
    if (s.tMode === "pmt") { if (!Number.isFinite(r) || !Number.isFinite(y) || y <= 0) return null; return { kind: "pmt" as const, v: pmtForTarget(T, P, r, y, n, s.tBegin) }; }
    if (s.tMode === "time") { if (!Number.isFinite(r)) return null; const k = periodsToTarget(T, P, pm, r, n, s.tBegin); return { kind: "time" as const, v: k, n }; }
    if (!Number.isFinite(y) || y <= 0) return null;
    return { kind: "rate" as const, v: rateForTarget(T, P, pm, y, n, s.tBegin) };
  }, [s.tMode, s.tTarget, s.tP, s.tPmt, s.tRate, s.tYears, s.tFreq, s.tBegin]);

  // ── Konversi
  const nom = num(s.cNom), cN = Number(s.cN);
  const flat = num(s.cFlat), flatM = num(s.cFlatMonths);
  const flatEq = Number.isFinite(flat) && Number.isFinite(flatM) && flatM >= 1 ? (() => { const P = 1e6, pm = (P + P * (flat / 100) * (flatM / 12)) / Math.round(flatM); return impliedAnnualRate(P, pm, Math.round(flatM)); })() : NaN;
  const cRate = num(s.cRate), cInfl = num(s.cInfl);

  const tabs: SettingsTabDef<Tab>[] = [
    { id: "grow", label: tr("Bunga & investasi"), icon: <Calculator className="h-4 w-4" /> },
    { id: "loan", label: tr("Pinjaman / KPR"), icon: <Landmark className="h-4 w-4" /> },
    { id: "goal", label: tr("Target tabungan"), icon: <PiggyBank className="h-4 w-4" /> },
    { id: "conv", label: tr("Konversi & inflasi"), icon: <Repeat className="h-4 w-4" /> },
  ];
  const invalid = <p className="rounded-2xl border-2 border-dashed border-slate-300 p-6 text-center text-sm text-slate-600 dark:border-slate-700 dark:text-slate-300" data-testid="fin-invalid">{tr("Lengkapi isian dengan angka yang valid.")}</p>;

  return (
    <PanelCard title={tr("Kalkulator Bunga & Keuangan")} subtitle={tr("Bunga majemuk + setoran berkala, simulasi pinjaman/KPR dengan tabel angsuran, target tabungan, dan konversi bunga flat → efektif. Hasil bersifat simulasi.")}>
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-0 flex-1"><SettingsTabBar tabs={tabs} active={s.tab} onChange={(id) => p({ tab: id })} /></div>
        <div className="w-28"><Select id="fin-cur" label={tr("Mata uang")} value={s.cur} onChange={(e) => p({ cur: e.target.value })}>{CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}</Select></div>
      </div>

      {s.tab === "grow" && (
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(280px,380px)_minmax(0,1fr)]">
          <div className="space-y-3">
            {field("g-p", tr("Modal awal"), "gP")}
            {field("g-pmt", tr("Setoran per periode"), "gPmt")}
            <div className="grid grid-cols-2 gap-3">{freqSel("g-freq", "gFreq", tr("Frekuensi (majemuk & setoran)"))}{field("g-rate", tr("Bunga per tahun (%)"), "gRate")}</div>
            <div className="grid grid-cols-2 gap-3">{field("g-years", tr("Durasi (tahun)"), "gYears")}{field("g-step", tr("Setoran naik per tahun (%)"), "gStep")}</div>
            {field("g-infl", tr("Inflasi per tahun (%) — opsional"), "gInfl")}
            <GamatoCheckbox checked={s.gBegin} onChange={(v) => p({ gBegin: v })} label={tr("Setoran di awal periode")} />
          </div>
          <div className="min-w-0 space-y-4">
            {!g ? invalid : (
              <>
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {kpi(tr("Nilai akhir"), money(g.future), "future", "ring-2 ring-indigo-200 dark:ring-indigo-500/40")}
                  {kpi(tr("Total modal & setoran"), money(g.invested), "invested")}
                  {kpi(tr("Total bunga"), money(g.interest), "interest")}
                  {kpi(tr("Pembanding: bunga sederhana"), money(g.simpleFuture), "simple")}
                  {infl > 0 && kpi(tr("Nilai akhir riil (daya beli hari ini)"), money(realFuture), "real")}
                </div>
                <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
                  <h3 className="mb-1 text-xs font-bold uppercase tracking-widest text-slate-600 dark:text-slate-300">{tr("Pertumbuhan per tahun")}</h3>
                  <Bars rows={g.rows.map((_r, i) => ({ a: g.rows.slice(0, i + 1).reduce((x, y) => x + y.contrib, 0) + num(s.gP, 0), b: g.rows.slice(0, i + 1).reduce((x, y) => x + y.interest, 0) }))} label={tr("Grafik modal dan bunga kumulatif per tahun")} />
                  <p className="mb-2 flex gap-4 text-xs text-slate-600 dark:text-slate-300"><span><span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-slate-400" />{tr("Modal & setoran")}</span><span><span className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-indigo-500" />{tr("Bunga")}</span></p>
                  <div className="max-h-64 overflow-auto"><table className="w-full text-xs tabular-nums" data-testid="fin-table"><caption className="sr-only">{tr("Tabel pertumbuhan per tahun")}</caption>
                    <thead className="sticky top-0 bg-white text-left text-slate-600 dark:bg-slate-900 dark:text-slate-300"><tr><th className="py-1">{tr("Tahun")}</th><th className="text-right">{tr("Setoran")}</th><th className="text-right">{tr("Bunga")}</th><th className="text-right">{tr("Saldo")}</th></tr></thead>
                    <tbody>{g.rows.map((r) => <tr key={r.year} className="border-t border-slate-100 dark:border-slate-800"><td className="py-1">{r.year}</td><td className="text-right">{money(r.contrib)}</td><td className="text-right">{money(r.interest)}</td><td className="text-right font-semibold">{money(r.balance)}</td></tr>)}</tbody></table></div>
                  <Btn variant="secondary" className="mt-3 px-3 py-1.5 text-xs" onClick={() => csv("gamato-pertumbuhan.csv", ["Tahun", "Setoran", "Bunga", "Saldo"], g.rows.map((r) => [r.year, r.contrib.toFixed(2), r.interest.toFixed(2), r.balance.toFixed(2)]))}><Download className="h-3.5 w-3.5" />CSV</Btn>
                </section>
              </>
            )}
          </div>
        </div>
      )}

      {s.tab === "loan" && (
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(280px,380px)_minmax(0,1fr)]">
          <div className="space-y-3">
            {field("l-p", tr("Jumlah pinjaman"), "lP")}
            {field("l-rate", tr("Bunga per tahun (%)"), "lRate")}
            <div className="grid grid-cols-2 gap-3">{field("l-tenor", tr("Tenor"), "lTenor")}<Select id="l-unit" label={tr("Satuan")} value={s.lUnit} onChange={(e) => p({ lUnit: e.target.value as "y" | "m" })}><option value="y">{tr("Tahun")}</option><option value="m">{tr("Bulan")}</option></Select></div>
            <Select id="l-type" label={tr("Jenis bunga")} value={s.lType} onChange={(e) => p({ lType: e.target.value as LoanType })}>
              <option value="annuity">{tr("Anuitas (cicilan tetap, bunga efektif) — KPR/Bank")}</option><option value="declining">{tr("Menurun (pokok tetap, cicilan turun)")}</option><option value="flat">{tr("Flat (bunga dari pokok awal) — multiguna/kendaraan")}</option>
            </Select>
            {s.lType === "annuity" && field("l-extra", tr("Bayar ekstra per bulan"), "lExtra", { help: tr("Mempercepat lunas & menghemat bunga.") })}
          </div>
          <div className="min-w-0 space-y-4">
            {!L ? invalid : (
              <>
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {kpi(s.lType === "declining" ? tr("Cicilan pertama") : tr("Cicilan per bulan"), money(L.res.firstPayment), "payment", "ring-2 ring-indigo-200 dark:ring-indigo-500/40")}
                  {s.lType === "declining" && kpi(tr("Cicilan terakhir"), money(L.res.lastPayment), "last")}
                  {kpi(tr("Total pembayaran"), money(L.res.totalPaid), "total")}
                  {kpi(tr("Total bunga"), money(L.res.totalInterest), "interest")}
                  {kpi(tr("Lama pelunasan"), yrs(L.res.months), "months")}
                  {s.lType === "flat" && kpi(tr("Setara bunga efektif/tahun"), pct(flatEff), "eff")}
                  {s.lType === "annuity" && num(s.lExtra, 0) > 0 && kpi(tr("Hemat bunga"), `${money(L.base.totalInterest - L.res.totalInterest)} · ${yrs(L.base.months - L.res.months)}`, "saved")}
                </div>
                <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
                  <h3 className="mb-1 text-xs font-bold uppercase tracking-widest text-slate-600 dark:text-slate-300">{tr("Sisa pinjaman")}</h3>
                  <Line pts={[L.P, ...L.res.rows.map((r) => r.balance)]} label={tr("Grafik sisa pinjaman")} />
                  <div className="mt-3 max-h-72 overflow-auto"><table className="w-full text-xs tabular-nums" data-testid="loan-table"><caption className="sr-only">{tr("Tabel angsuran")}</caption>
                    <thead className="sticky top-0 bg-white text-left text-slate-600 dark:bg-slate-900 dark:text-slate-300"><tr><th className="py-1">#</th><th className="text-right">{tr("Cicilan")}</th><th className="text-right">{tr("Pokok")}</th><th className="text-right">{tr("Bunga")}</th><th className="text-right">{tr("Sisa")}</th></tr></thead>
                    <tbody>{(showAll ? L.res.rows : L.res.rows.slice(0, 12)).map((r) => <tr key={r.n} className="border-t border-slate-100 dark:border-slate-800"><td className="py-1">{r.n}</td><td className="text-right">{money(r.payment)}</td><td className="text-right">{money(r.principal)}</td><td className="text-right">{money(r.interest)}</td><td className="text-right">{money(r.balance)}</td></tr>)}</tbody></table></div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {L.res.rows.length > 12 && <Btn variant="secondary" className="px-3 py-1.5 text-xs" onClick={() => setShowAll((v) => !v)}>{showAll ? tr("Tampilkan 12 bulan pertama") : tr("Tampilkan semua {0} bulan", L.res.rows.length)}</Btn>}
                    <Btn variant="secondary" className="px-3 py-1.5 text-xs" onClick={() => csv("gamato-angsuran.csv", ["Bulan", "Cicilan", "Pokok", "Bunga", "Sisa"], L.res.rows.map((r) => [r.n, r.payment.toFixed(2), r.principal.toFixed(2), r.interest.toFixed(2), r.balance.toFixed(2)]))}><Download className="h-3.5 w-3.5" />CSV</Btn>
                  </div>
                </section>
              </>
            )}
          </div>
        </div>
      )}

      {s.tab === "goal" && (
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(280px,380px)_minmax(0,1fr)]">
          <div className="space-y-3">
            <Select id="t-mode" label={tr("Yang ingin dihitung")} value={s.tMode} onChange={(e) => p({ tMode: e.target.value as S["tMode"] })}><option value="pmt">{tr("Setoran bulanan yang dibutuhkan")}</option><option value="time">{tr("Berapa lama target tercapai")}</option><option value="rate">{tr("Bunga yang dibutuhkan")}</option></Select>
            {field("t-target", tr("Target dana"), "tTarget")}
            {field("t-p", tr("Modal awal"), "tP")}
            {s.tMode !== "pmt" && field("t-pmt", tr("Setoran per periode"), "tPmt")}
            {s.tMode !== "rate" && field("t-rate", tr("Bunga per tahun (%)"), "tRate")}
            {s.tMode !== "time" && field("t-years", tr("Jangka waktu (tahun)"), "tYears")}
            {freqSel("t-freq", "tFreq", tr("Frekuensi setoran"))}
            <GamatoCheckbox checked={s.tBegin} onChange={(v) => p({ tBegin: v })} label={tr("Setoran di awal periode")} />
          </div>
          <div className="min-w-0">
            {!goal ? invalid : (
              <div className="space-y-3" data-testid="goal-result">
                {goal.kind === "pmt" && kpi(tr("Setoran yang dibutuhkan per periode"), money(goal.v), "goal-pmt", "ring-2 ring-indigo-200 dark:ring-indigo-500/40")}
                {goal.kind === "time" && kpi(tr("Waktu hingga tercapai"), Number.isFinite(goal.v) ? yrs((goal.v / goal.n) * 12) : tr("Tidak tercapai dengan setoran ini"), "goal-time", "ring-2 ring-indigo-200 dark:ring-indigo-500/40")}
                {goal.kind === "rate" && kpi(tr("Bunga per tahun yang dibutuhkan"), pct(goal.v), "goal-rate", "ring-2 ring-indigo-200 dark:ring-indigo-500/40")}
                <p className="text-xs text-slate-600 dark:text-slate-300">{tr("Perhitungan memakai bunga majemuk pada frekuensi yang sama dengan setoran. Hasil simulasi, bukan jaminan imbal hasil.")}</p>
              </div>
            )}
          </div>
        </div>
      )}

      {s.tab === "conv" && (
        <div className="grid gap-5 lg:grid-cols-2" data-testid="conv-grid">
          <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">{tr("Nominal ↔ efektif")}</h3>
            <div className="grid grid-cols-2 gap-3">{field("c-nom", tr("Bunga (%)"), "cNom")}<Select id="c-n" label={tr("Majemuk per tahun")} value={s.cN} onChange={(e) => p({ cN: e.target.value })}>{["1", "2", "4", "12", "52", "365"].map((v) => <option key={v} value={v}>{v}×</option>)}</Select></div>
            <p className="text-sm text-slate-700 dark:text-slate-200">{tr("Nominal → efektif (EAR)")}: <b data-kpi="ear">{pct(effectiveFromNominal(nom, cN), 4)}</b></p>
            <p className="text-sm text-slate-700 dark:text-slate-200">{tr("Efektif → nominal")}: <b data-kpi="nomfromeff">{pct(nominalFromEffective(nom, cN), 4)}</b></p>
          </section>
          <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">{tr("Bunga flat → efektif")}</h3>
            <div className="grid grid-cols-2 gap-3">{field("c-flat", tr("Bunga flat per tahun (%)"), "cFlat")}{field("c-fm", tr("Tenor (bulan)"), "cFlatMonths")}</div>
            <p className="text-sm text-slate-700 dark:text-slate-200">{tr("Setara bunga efektif")}: <b data-kpi="flat-eff">{pct(flatEq)}</b> {tr("per tahun")}</p>
            <p className="text-xs text-slate-600 dark:text-slate-300">{tr("Bunga flat terlihat kecil, tetapi dihitung dari pokok awal sehingga bunga efektifnya hampir dua kali lipat.")}</p>
          </section>
          <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900 lg:col-span-2">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">{tr("Inflasi & waktu berlipat")}</h3>
            <div className="grid gap-3 sm:grid-cols-2">{field("c-rate", tr("Imbal hasil per tahun (%)"), "cRate")}{field("c-infl", tr("Inflasi per tahun (%)"), "cInfl")}</div>
            <p className="text-sm text-slate-700 dark:text-slate-200">{tr("Imbal hasil riil")}: <b data-kpi="real-return">{pct(realReturn(cRate, cInfl), 3)}</b> · {tr("Waktu menggandakan uang")}: <b data-kpi="doubling">{Number.isFinite(doublingYears(cRate)) ? tr("{0} tahun", doublingYears(cRate).toLocaleString(LOCALE, { maximumFractionDigits: 2 })) : "—"}</b> ({tr("aturan 72")}: {cRate > 0 ? (72 / cRate).toLocaleString(LOCALE, { maximumFractionDigits: 2 }) : "—"})</p>
          </section>
        </div>
      )}
      <p className="text-xs text-slate-600 dark:text-slate-300"><CalendarClock className="mr-1 inline h-3.5 w-3.5" />{tr("Simulasi untuk perencanaan. Syarat, biaya (provisi, asuransi, administrasi), dan bunga mengambang di produk nyata dapat berbeda.")}</p>
    </PanelCard>
  );
}
