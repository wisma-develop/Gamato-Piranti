// Perhitungan pajak Indonesia (estimasi). Parameter diverifikasi terhadap sumber DJP per Des 2026:
// UU HPP (lapisan PPh OP, PTKP), PMK 131/2024 & PMK 11/2025 (PPN 12% dengan DPP nilai lain 11/12), PP 20/2026 (UMKM).
// Aturan dapat berubah — selalu cek ketentuan terbaru / konsultan pajak untuk keputusan yang mengikat.

export const PTKP_BASE = 54_000_000;
export const PTKP_DEP = 4_500_000;
export const PTKP_MARRIED = 4_500_000;
export const PTKP_JOINT = 54_000_000; // istri berpenghasilan digabung (K/I)
export type MarStatus = "TK" | "K" | "KI";
export const ptkp = (s: MarStatus, dependents: number): number => PTKP_BASE + Math.min(3, Math.max(0, Math.floor(dependents))) * PTKP_DEP + (s === "TK" ? 0 : PTKP_MARRIED) + (s === "KI" ? PTKP_JOINT : 0);

export const BRACKETS: readonly { upTo: number; rate: number }[] = [
  { upTo: 60_000_000, rate: 0.05 }, { upTo: 250_000_000, rate: 0.15 }, { upTo: 500_000_000, rate: 0.25 }, { upTo: 5_000_000_000, rate: 0.30 }, { upTo: Infinity, rate: 0.35 },
];

export interface BracketPart { from: number; to: number; rate: number; base: number; tax: number }
export function progressiveTax(pkp: number): { tax: number; parts: BracketPart[] } {
  let prev = 0, tax = 0;
  const parts: BracketPart[] = [];
  for (const b of BRACKETS) {
    if (pkp <= prev) break;
    const base = Math.min(pkp, b.upTo) - prev;
    const t = base * b.rate;
    parts.push({ from: prev, to: Math.min(pkp, b.upTo), rate: b.rate, base, tax: t });
    tax += t; prev = b.upTo;
  }
  return { tax, parts };
}

export interface Pph21Input { monthlyGross: number; annualBonus: number; employeeContribMonthly: number; status: MarStatus; dependents: number; hasNpwp: boolean }
export interface Pph21Result {
  gross: number; positionCost: number; contrib: number; net: number; ptkp: number; pkp: number; annualTax: number; monthlyTax: number;
  parts: BracketPart[]; surcharge: number; effectiveRate: number; takeHomeMonthly: number;
}
/** PPh 21 pegawai tetap, dihitung setahun penuh (metode progresif). Pemotongan bulanan TER berbeda per bulan namun total setahun menyesuaikan di Masa Desember. */
export function pph21(i: Pph21Input): Pph21Result {
  const gross = i.monthlyGross * 12 + i.annualBonus;
  const positionCost = Math.min(gross * 0.05, 6_000_000);
  const contrib = i.employeeContribMonthly * 12;
  const net = Math.max(0, gross - positionCost - contrib);
  const pt = ptkp(i.status, i.dependents);
  const pkp = Math.floor(Math.max(0, net - pt) / 1000) * 1000;
  const { tax, parts } = progressiveTax(pkp);
  const surcharge = i.hasNpwp ? 0 : tax * 0.2;
  const annualTax = tax + surcharge;
  return { gross, positionCost, contrib, net, ptkp: pt, pkp, annualTax, monthlyTax: annualTax / 12, parts, surcharge, effectiveRate: gross > 0 ? annualTax / gross : 0, takeHomeMonthly: i.monthlyGross - annualTax / 12 - i.employeeContribMonthly };
}

export type PpnMode = "general" | "luxury" | "custom";
export interface PpnResult { dpp: number; ppn: number; total: number; effectiveRate: number; taxBase: number }
export function ppn(amount: number, includes: boolean, mode: PpnMode, customRate: number): PpnResult {
  const rate = mode === "custom" ? customRate / 100 : 0.12;
  const factor = mode === "general" ? 11 / 12 : 1; // DPP nilai lain untuk barang/jasa non-mewah
  const eff = rate * factor;
  const dpp = includes ? amount / (1 + eff) : amount; // dpp = harga jual / penggantian
  const taxBase = dpp * factor;
  const tax = taxBase * rate;
  return { dpp, ppn: tax, total: dpp + tax, effectiveRate: eff, taxBase };
}

export interface FinalUmkm { tax: number; taxable: number; eligible: boolean }
/** PPh final 0,5%: OP — omzet ≤ Rp500 jt/tahun bebas, selebihnya 0,5%; Badan — 0,5% atas seluruh omzet. Omzet > Rp4,8 M tidak berhak. */
export function umkm(annualTurnover: number, individual: boolean): FinalUmkm {
  const eligible = annualTurnover <= 4_800_000_000;
  const taxable = individual ? Math.max(0, annualTurnover - 500_000_000) : annualTurnover;
  return { tax: taxable * 0.005, taxable, eligible };
}

export interface Withholding { withheld: number; net: number; gross: number; rateUsed: number }
/** Pemotongan atas penghasilan bruto. `netToGross` = nilai yang dimasukkan adalah neto yang diterima (gross-up). Tanpa NPWP: tarif lebih tinggi 100% (PPh 23) — 20% lebih tinggi untuk PPh 21 ditangani terpisah. */
export function withholding(amount: number, ratePct: number, noNpwpDouble: boolean, netToGross: boolean): Withholding {
  const r = (ratePct / 100) * (noNpwpDouble ? 2 : 1);
  const gross = netToGross ? amount / (1 - r) : amount;
  const withheld = gross * r;
  return { withheld, net: gross - withheld, gross, rateUsed: r * 100 };
}

export interface PriceResult { price: number; profit: number; marginPct: number; markupPct: number; discounted: number; priceWithTax: number }
export function pricing(cost: number, basis: "margin" | "markup", pct: number, discountPct: number, taxPct: number): PriceResult | null {
  if (!(cost >= 0) || !Number.isFinite(pct)) return null;
  if (basis === "margin" && pct >= 100) return null;
  const price = basis === "margin" ? cost / (1 - pct / 100) : cost * (1 + pct / 100);
  const discounted = price * (1 - discountPct / 100);
  const profit = discounted - cost;
  return { price, profit, marginPct: discounted > 0 ? (profit / discounted) * 100 : 0, markupPct: cost > 0 ? (profit / cost) * 100 : NaN, discounted, priceWithTax: discounted * (1 + taxPct / 100) };
}
