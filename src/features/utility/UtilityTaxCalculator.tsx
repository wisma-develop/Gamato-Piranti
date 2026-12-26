import { useMemo } from "react";
import { BadgePercent, Briefcase, Calculator, Receipt, Store, Tag } from "lucide-react";
import { Input, Select } from "@/components/ui/primitives";
import { GamatoCheckbox } from "@/components/ui/GamatoCheckbox";
import { PanelCard } from "@/components/ui/PanelCard";
import { SettingsTabBar, type SettingsTabDef } from "@/components/ui/SettingsTabs";
import { usePersistentState } from "@/hooks/usePersistentState";
import { parseAmount } from "@/lib/finance";
import { BRACKETS, pph21, ppn, pricing, ptkp, umkm, withholding, type MarStatus, type PpnMode } from "@/lib/tax";
import { LOCALE, isEn, tr } from "@/i18n";

type Tab = "ppn" | "pph21" | "umkm" | "wh" | "price";
interface S {
  tab: Tab;
  nAmount: string; nIncl: boolean; nMode: PpnMode; nRate: string;
  hGross: string; hBonus: string; hContrib: string; hStatus: MarStatus; hDep: string; hNpwp: boolean;
  uTurn: string; uOp: boolean;
  wAmount: string; wRate: string; wPreset: string; wNoNpwp: boolean; wGross: boolean;
  pCost: string; pBasis: "margin" | "markup"; pPct: string; pDisc: string; pTax: string;
}
const initial = (): S => ({
  tab: "ppn", nAmount: "1.000.000", nIncl: false, nMode: "general", nRate: "12",
  hGross: "8.000.000", hBonus: "0", hContrib: "0", hStatus: "TK", hDep: "0", hNpwp: true,
  uTurn: "800.000.000", uOp: true,
  wAmount: "10.000.000", wRate: "2", wPreset: "2", wNoNpwp: false, wGross: false,
  pCost: "100.000", pBasis: "margin", pPct: "30", pDisc: "0", pTax: "11",
});
const num = (v: string, d = NaN) => { const n = parseAmount(v, !isEn); return Number.isFinite(n) ? n : d; };

export function UtilityTaxCalculator() {
  const [s, setS] = usePersistentState<S>("gp-util-tax-v1", initial());
  const p = (x: Partial<S>) => setS((o) => ({ ...o, ...x }));
  const rp = useMemo(() => { const f = new Intl.NumberFormat(LOCALE, { style: "currency", currency: "IDR", maximumFractionDigits: 0 }); return (n: number) => (Number.isFinite(n) ? f.format(Math.round(n)) : "—"); }, []);
  const pct = (n: number, d = 2) => `${n.toLocaleString(LOCALE, { maximumFractionDigits: d })}%`;
  const fld = (id: string, label: string, key: keyof S, help?: string) => (
    <div><Input id={id} label={label} value={String(s[key])} onChange={(e) => p({ [key]: e.target.value } as Partial<S>)} inputMode="decimal" autoComplete="off" />{help && <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">{help}</p>}</div>
  );
  const kpi = (label: string, value: string, id: string, hi = false) => (
    <div className={`rounded-2xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900 ${hi ? "ring-2 ring-indigo-200 dark:ring-indigo-500/40" : ""}`}><p className="text-xs font-semibold text-slate-600 dark:text-slate-300">{label}</p><p className="mt-0.5 break-words text-lg font-extrabold tabular-nums text-slate-900 dark:text-white" data-kpi={id}>{value}</p></div>
  );
  const invalid = <p className="rounded-2xl border-2 border-dashed border-slate-300 p-6 text-center text-sm text-slate-600 dark:border-slate-700 dark:text-slate-300" data-testid="tax-invalid">{tr("Lengkapi isian dengan angka yang valid.")}</p>;

  const n = useMemo(() => { const a = num(s.nAmount), r = num(s.nRate); return Number.isFinite(a) && a >= 0 && (s.nMode !== "custom" || (Number.isFinite(r) && r >= 0)) ? ppn(a, s.nIncl, s.nMode, r) : null; }, [s.nAmount, s.nIncl, s.nMode, s.nRate]);
  const h = useMemo(() => { const g = num(s.hGross), b = num(s.hBonus, 0), c = num(s.hContrib, 0), d = num(s.hDep, 0); return Number.isFinite(g) && g >= 0 ? pph21({ monthlyGross: g, annualBonus: Math.max(0, b), employeeContribMonthly: Math.max(0, c), status: s.hStatus, dependents: d, hasNpwp: s.hNpwp }) : null; }, [s.hGross, s.hBonus, s.hContrib, s.hStatus, s.hDep, s.hNpwp]);
  const u = useMemo(() => { const t = num(s.uTurn); return Number.isFinite(t) && t >= 0 ? umkm(t, s.uOp) : null; }, [s.uTurn, s.uOp]);
  const w = useMemo(() => { const a = num(s.wAmount), r = num(s.wRate); return Number.isFinite(a) && a >= 0 && Number.isFinite(r) && r >= 0 && r < 50 ? withholding(a, r, s.wNoNpwp, s.wGross) : null; }, [s.wAmount, s.wRate, s.wNoNpwp, s.wGross]);
  const pr = useMemo(() => pricing(num(s.pCost), s.pBasis, num(s.pPct), num(s.pDisc, 0), num(s.pTax, 0)), [s.pCost, s.pBasis, s.pPct, s.pDisc, s.pTax]);

  const tabs: SettingsTabDef<Tab>[] = [
    { id: "ppn", label: "PPN", icon: <Receipt className="h-4 w-4" /> },
    { id: "pph21", label: "PPh 21", icon: <Briefcase className="h-4 w-4" /> },
    { id: "umkm", label: tr("PPh Final UMKM"), icon: <Store className="h-4 w-4" /> },
    { id: "wh", label: tr("PPh Dipotong (23/4(2))"), icon: <BadgePercent className="h-4 w-4" /> },
    { id: "price", label: tr("Harga, Margin & Diskon"), icon: <Tag className="h-4 w-4" /> },
  ];
  const presets: [string, string][] = [["2", tr("PPh 23 jasa — 2%")], ["15", tr("PPh 23 royalti/bunga/hadiah — 15%")], ["10", tr("PPh 4(2) sewa tanah/bangunan — 10%")], ["custom", tr("Tarif lain…")]];

  return (
    <PanelCard title={tr("Kalkulator Pajak")} subtitle={tr("PPN (12% × DPP nilai lain 11/12), PPh 21 pegawai, PPh final UMKM, PPh dipotong, serta kalkulator harga & margin. Estimasi — tarif per Desember 2026.")}>
      <SettingsTabBar tabs={tabs} active={s.tab} onChange={(id) => p({ tab: id })} />

      {s.tab === "ppn" && (
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(280px,380px)_minmax(0,1fr)]">
          <div className="space-y-3">
            {fld("n-amount", tr("Nilai (Rp)"), "nAmount")}
            <Select id="n-mode" label={tr("Jenis barang/jasa")} value={s.nMode} onChange={(e) => p({ nMode: e.target.value as PpnMode })}>
              <option value="general">{tr("Umum / non-mewah — 12% × DPP 11/12 (efektif 11%)")}</option><option value="luxury">{tr("Barang mewah — 12% × harga jual")}</option><option value="custom">{tr("Tarif kustom")}</option>
            </Select>
            {s.nMode === "custom" && fld("n-rate", tr("Tarif PPN (%)"), "nRate")}
            <GamatoCheckbox checked={s.nIncl} onChange={(v) => p({ nIncl: v })} label={tr("Nilai di atas sudah termasuk PPN")} />
          </div>
          <div className="min-w-0 space-y-3">
            {!n ? invalid : (
              <>
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {kpi(tr("Harga sebelum PPN (DPP)"), rp(n.dpp), "dpp")}
                  {kpi(tr("PPN"), rp(n.ppn), "ppn", true)}
                  {kpi(tr("Total"), rp(n.total), "total", true)}
                  {s.nMode === "general" && kpi(tr("DPP nilai lain (11/12)"), rp(n.taxBase), "taxbase")}
                  {kpi(tr("Tarif efektif"), pct(n.effectiveRate * 100, 3), "eff")}
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300">{tr("Sejak 2025 tarif PPN 12%; barang/jasa non-mewah memakai DPP nilai lain 11/12 sehingga beban efektif 11% (PMK 131/2024, PMK 11/2025). Pengecualian & fasilitas bebas PPN tidak dihitung di sini.")}</p>
              </>
            )}
          </div>
        </div>
      )}

      {s.tab === "pph21" && (
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(280px,380px)_minmax(0,1fr)]">
          <div className="space-y-3">
            {fld("h-gross", tr("Gaji bruto per bulan (Rp)"), "hGross", tr("Gaji pokok + tunjangan tetap."))}
            {fld("h-bonus", tr("THR / bonus setahun (Rp)"), "hBonus")}
            {fld("h-contrib", tr("Iuran pensiun/JHT/JP karyawan per bulan (Rp)"), "hContrib", tr("Pengurang bila dibayar karyawan ke dana pensiun/BPJS."))}
            <div className="grid grid-cols-2 gap-3">
              <Select id="h-status" label={tr("Status")} value={s.hStatus} onChange={(e) => p({ hStatus: e.target.value as MarStatus })}><option value="TK">{tr("Tidak kawin (TK)")}</option><option value="K">{tr("Kawin (K)")}</option><option value="KI">{tr("Kawin, istri bekerja (K/I)")}</option></Select>
              <Select id="h-dep" label={tr("Tanggungan")} value={s.hDep} onChange={(e) => p({ hDep: e.target.value })}>{["0", "1", "2", "3"].map((v) => <option key={v} value={v}>{v}</option>)}</Select>
            </div>
            <GamatoCheckbox checked={s.hNpwp} onChange={(v) => p({ hNpwp: v })} label={tr("Punya NPWP (tanpa NPWP tarif 20% lebih tinggi)")} />
          </div>
          <div className="min-w-0 space-y-3">
            {!h ? invalid : (
              <>
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {kpi(tr("PPh 21 per bulan (rata-rata)"), rp(h.monthlyTax), "monthly", true)}
                  {kpi(tr("PPh 21 setahun"), rp(h.annualTax), "annual", true)}
                  {kpi(tr("Tarif efektif"), pct(h.effectiveRate * 100), "effrate")}
                  {kpi(tr("PTKP"), rp(h.ptkp), "ptkp")}
                  {kpi(tr("Penghasilan kena pajak (PKP)"), rp(h.pkp), "pkp")}
                  {kpi(tr("Gaji bersih per bulan (estimasi)"), rp(h.takeHomeMonthly), "takehome")}
                </div>
                <section className="rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
                  <h3 className="mb-2 text-xs font-bold uppercase tracking-widest text-slate-600 dark:text-slate-300">{tr("Rincian setahun")}</h3>
                  <dl className="space-y-1 text-sm">
                    {([[tr("Penghasilan bruto"), h.gross], [tr("Biaya jabatan (5%, maks Rp6 jt)"), -h.positionCost], [tr("Iuran pensiun/JHT/JP"), -h.contrib], [tr("Penghasilan neto"), h.net], [tr("PTKP"), -h.ptkp], [tr("PKP (dibulatkan ke ribuan)"), h.pkp]] as [string, number][]).map(([k, v]) => <div key={k} className="flex justify-between gap-3"><dt className="text-slate-600 dark:text-slate-300">{k}</dt><dd className="font-semibold tabular-nums text-slate-900 dark:text-white">{rp(v)}</dd></div>)}
                  </dl>
                  {h.parts.length > 0 && <table className="mt-3 w-full text-xs tabular-nums" data-testid="tax-brackets"><caption className="sr-only">{tr("Perhitungan per lapisan tarif")}</caption><thead className="text-left text-slate-600 dark:text-slate-300"><tr><th className="py-1">{tr("Lapisan")}</th><th className="text-right">{tr("Dasar")}</th><th className="text-right">{tr("Tarif")}</th><th className="text-right">{tr("Pajak")}</th></tr></thead>
                    <tbody>{h.parts.map((b, i) => <tr key={i} className="border-t border-slate-100 dark:border-slate-800"><td className="py-1">{rp(b.from)} – {Number.isFinite(b.to) ? rp(b.to) : "∞"}</td><td className="text-right">{rp(b.base)}</td><td className="text-right">{pct(b.rate * 100, 0)}</td><td className="text-right font-semibold">{rp(b.tax)}</td></tr>)}</tbody></table>}
                  {h.surcharge > 0 && <p className="mt-2 text-xs font-semibold text-amber-700 dark:text-amber-300">{tr("Tambahan 20% karena tanpa NPWP: {0}", rp(h.surcharge))}</p>}
                </section>
                <p className="text-xs text-slate-600 dark:text-slate-300">{tr("Metode progresif setahun (UU HPP). Pemotongan bulanan dengan Tarif Efektif Rata-rata (TER) bisa berbeda tiap bulan; selisihnya disesuaikan pada Masa Pajak Desember. Lapisan tarif: {0}.", BRACKETS.map((b) => `${pct(b.rate * 100, 0)}`).join(" / "))} {tr("PTKP TK/0 = {0}.", rp(ptkp("TK", 0)))}</p>
              </>
            )}
          </div>
        </div>
      )}

      {s.tab === "umkm" && (
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(280px,380px)_minmax(0,1fr)]">
          <div className="space-y-3">
            {fld("u-turn", tr("Omzet bruto setahun (Rp)"), "uTurn")}
            <GamatoCheckbox checked={s.uOp} onChange={(v) => p({ uOp: v })} label={tr("Wajib pajak orang pribadi (omzet s.d. Rp500 jt bebas PPh)")} />
          </div>
          <div className="min-w-0 space-y-3">
            {!u ? invalid : (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  {kpi(tr("PPh final 0,5% setahun"), rp(u.tax), "umkm-tax", true)}
                  {kpi(tr("Omzet yang dikenai pajak"), rp(u.taxable), "umkm-base")}
                  {kpi(tr("Rata-rata per bulan"), rp(u.tax / 12), "umkm-month")}
                </div>
                {!u.eligible && <p role="alert" className="rounded-xl bg-amber-50 p-3 text-sm font-semibold text-amber-900 dark:bg-amber-500/15 dark:text-amber-200" data-testid="umkm-warn">{tr("Omzet di atas Rp4,8 miliar/tahun tidak berhak memakai tarif final 0,5% — berlaku tarif umum. Hasil di atas hanya ilustrasi.")}</p>}
                <p className="text-xs text-slate-600 dark:text-slate-300">{tr("PP 20/2026 (mengubah PP 55/2022): tarif final tetap 0,5% dari omzet bruto. Syarat, masa pemanfaatan, dan pengecualian lain tidak dihitung — periksa PP terbaru.")}</p>
              </>
            )}
          </div>
        </div>
      )}

      {s.tab === "wh" && (
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(280px,380px)_minmax(0,1fr)]">
          <div className="space-y-3">
            {fld("w-amount", s.wGross ? tr("Jumlah neto yang diterima (Rp)") : tr("Penghasilan bruto (Rp)"), "wAmount")}
            <Select id="w-preset" label={tr("Contoh tarif")} value={s.wPreset} onChange={(e) => p({ wPreset: e.target.value, wRate: e.target.value === "custom" ? s.wRate : e.target.value })}>{presets.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>
            {s.wPreset === "custom" && fld("w-rate", tr("Tarif (%)"), "wRate")}
            <GamatoCheckbox checked={s.wNoNpwp} onChange={(v) => p({ wNoNpwp: v })} label={tr("Penerima tanpa NPWP (tarif PPh 23 menjadi 2×)")} />
            <GamatoCheckbox checked={s.wGross} onChange={(v) => p({ wGross: v })} label={tr("Hitung mundur: dari neto ke bruto (gross-up)")} />
          </div>
          <div className="min-w-0 space-y-3">
            {!w ? invalid : (
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {kpi(tr("Penghasilan bruto"), rp(w.gross), "wh-gross")}
                {kpi(tr("PPh dipotong"), rp(w.withheld), "wh-tax", true)}
                {kpi(tr("Diterima (neto)"), rp(w.net), "wh-net", true)}
                {kpi(tr("Tarif yang dipakai"), pct(w.rateUsed, 2), "wh-rate")}
              </div>
            )}
            <p className="text-xs text-slate-600 dark:text-slate-300">{tr("Tarif hanyalah contoh umum. Jenis objek pajak, tarif khusus, dan perlakuan tanpa NPWP berbeda-beda — pastikan sesuai ketentuan dan bukti potong Anda.")}</p>
          </div>
        </div>
      )}

      {s.tab === "price" && (
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(280px,380px)_minmax(0,1fr)]">
          <div className="space-y-3">
            {fld("p-cost", tr("Harga pokok / HPP (Rp)"), "pCost")}
            <Select id="p-basis" label={tr("Tentukan harga dari")} value={s.pBasis} onChange={(e) => p({ pBasis: e.target.value as S["pBasis"] })}><option value="margin">{tr("Margin (% dari harga jual)")}</option><option value="markup">{tr("Markup (% dari HPP)")}</option></Select>
            <div className="grid grid-cols-3 gap-3">{fld("p-pct", s.pBasis === "margin" ? tr("Margin %") : tr("Markup %"), "pPct")}{fld("p-disc", tr("Diskon %"), "pDisc")}{fld("p-tax", tr("PPN %"), "pTax")}</div>
          </div>
          <div className="min-w-0 space-y-3">
            {!pr ? invalid : (
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {kpi(tr("Harga jual (sebelum diskon)"), rp(pr.price), "price")}
                {kpi(tr("Harga setelah diskon"), rp(pr.discounted), "disc", true)}
                {kpi(tr("Harga + PPN"), rp(pr.priceWithTax), "withtax", true)}
                {kpi(tr("Laba per unit"), rp(pr.profit), "profit")}
                {kpi(tr("Margin akhir"), pct(pr.marginPct), "margin")}
                {kpi(tr("Markup akhir"), Number.isFinite(pr.markupPct) ? pct(pr.markupPct) : "—", "markup")}
              </div>
            )}
            <p className="text-xs text-slate-600 dark:text-slate-300"><Calculator className="mr-1 inline h-3.5 w-3.5" />{tr("Margin = laba ÷ harga jual; markup = laba ÷ HPP. Margin 100% tidak mungkin.")}</p>
          </div>
        </div>
      )}
      <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">{tr("Estimasi untuk perencanaan — bukan nasihat pajak. Aturan dapat berubah; verifikasi di pajak.go.id atau dengan konsultan pajak.")}</p>
    </PanelCard>
  );
}
