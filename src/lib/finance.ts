// Mesin keuangan (tanpa React). Konvensi tanda: semua nilai positif sebagai besaran uang; rumus setara fungsi
// keuangan Excel (FV, PMT, NPER, RATE) untuk anuitas biasa (akhir periode) maupun anuitas jatuh tempo (awal periode).

export interface YearRow { year: number; contrib: number; interest: number; balance: number }
export interface GrowthResult {
  future: number; invested: number; interest: number; simpleFuture: number; rows: YearRow[];
}

/** Pertumbuhan majemuk dengan setoran berkala; `n` = periode per tahun (majemuk = frekuensi setoran). */
export function growth(P: number, ratePct: number, years: number, n: number, pmt: number, begin: boolean, stepUpPct = 0): GrowthResult {
  const i = ratePct / 100 / n;
  const periods = Math.round(years * n);
  let bal = P, invested = P, cur = pmt;
  const rows: YearRow[] = [];
  let yInterest = 0, yContrib = 0;
  for (let k = 1; k <= periods; k++) {
    if (begin) { bal += cur; invested += cur; yContrib += cur; }
    const it = bal * i;
    bal += it; yInterest += it;
    if (!begin) { bal += cur; invested += cur; yContrib += cur; }
    if (k % n === 0 || k === periods) {
      rows.push({ year: Math.ceil(k / n), contrib: yContrib, interest: yInterest, balance: bal });
      yInterest = 0; yContrib = 0;
      if (stepUpPct && k % n === 0) cur *= 1 + stepUpPct / 100;
    }
  }
  const simpleFuture = P * (1 + (ratePct / 100) * years) + pmt * periods;
  return { future: bal, invested, interest: bal - invested, simpleFuture, rows };
}

export const effectiveFromNominal = (nominalPct: number, n: number): number => (Math.pow(1 + nominalPct / 100 / n, n) - 1) * 100;
export const nominalFromEffective = (effPct: number, n: number): number => n * (Math.pow(1 + effPct / 100, 1 / n) - 1) * 100;
export const realReturn = (ratePct: number, inflPct: number): number => ((1 + ratePct / 100) / (1 + inflPct / 100) - 1) * 100;
export const doublingYears = (ratePct: number): number => (ratePct > 0 ? Math.log(2) / Math.log(1 + ratePct / 100) : Infinity);

// ───────────────────────────────────────── pinjaman

export type LoanType = "annuity" | "flat" | "declining";
export interface LoanRow { n: number; payment: number; principal: number; interest: number; balance: number }
export interface LoanResult { rows: LoanRow[]; payment: number; totalPaid: number; totalInterest: number; months: number; firstPayment: number; lastPayment: number }

export function annuityPayment(P: number, monthlyRate: number, N: number, begin = false): number {
  if (N <= 0) return NaN;
  if (monthlyRate === 0) return P / N;
  const f = (P * monthlyRate) / (1 - Math.pow(1 + monthlyRate, -N));
  return begin ? f / (1 + monthlyRate) : f;
}

export function loanSchedule(P: number, annualPct: number, months: number, type: LoanType, extra = 0): LoanResult {
  const i = annualPct / 100 / 12;
  const rows: LoanRow[] = [];
  let bal = P, totalInterest = 0, totalPaid = 0;
  const N = Math.max(1, Math.round(months));
  if (type === "flat") {
    const interestPerMonth = (P * (annualPct / 100)) / 12;
    const prin = P / N;
    for (let k = 1; k <= N; k++) {
      bal = Math.max(0, bal - prin);
      rows.push({ n: k, payment: prin + interestPerMonth, principal: prin, interest: interestPerMonth, balance: k === N ? 0 : bal });
      totalInterest += interestPerMonth; totalPaid += prin + interestPerMonth;
    }
  } else if (type === "declining") {
    const prin = P / N;
    for (let k = 1; k <= N; k++) {
      const it = bal * i;
      bal = Math.max(0, bal - prin);
      rows.push({ n: k, payment: prin + it, principal: prin, interest: it, balance: k === N ? 0 : bal });
      totalInterest += it; totalPaid += prin + it;
    }
  } else {
    const pm = annuityPayment(P, i, N);
    for (let k = 1; k <= 1200 && bal > 0.005; k++) {
      const it = bal * i;
      let prin = Math.min(bal, pm - it + extra);
      if (k === N && extra === 0) prin = bal; // hilangkan sisa pembulatan
      if (prin < 0) prin = 0;
      bal = Math.max(0, bal - prin);
      rows.push({ n: k, payment: prin + it, principal: prin, interest: it, balance: bal < 0.005 ? 0 : bal });
      totalInterest += it; totalPaid += prin + it;
      if (prin === 0) break;
    }
  }
  return { rows, payment: rows[0]?.payment ?? 0, totalPaid, totalInterest, months: rows.length, firstPayment: rows[0]?.payment ?? 0, lastPayment: rows[rows.length - 1]?.payment ?? 0 };
}

/** Bunga efektif tahunan (%) dari cicilan tetap `pmt` selama `N` bulan atas pinjaman P (setara RATE × 12). Bisection. */
export function impliedAnnualRate(P: number, pmt: number, N: number): number {
  if (pmt * N <= P) return 0;
  let lo = 0, hi = 5; // 0–500% / bulan
  for (let k = 0; k < 200; k++) {
    const mid = (lo + hi) / 2;
    const pm = annuityPayment(P, mid, N);
    if (pm < pmt) lo = mid; else hi = mid;
  }
  return ((lo + hi) / 2) * 12 * 100;
}

// ───────────────────────────────────────── target

/** Setoran per periode agar mencapai `target` (FV) dari modal awal P. */
export function pmtForTarget(target: number, P: number, ratePct: number, years: number, n: number, begin: boolean): number {
  const i = ratePct / 100 / n, N = Math.round(years * n);
  if (N <= 0) return NaN;
  const fvP = P * Math.pow(1 + i, N);
  const need = target - fvP;
  if (need <= 0) return 0;
  if (i === 0) return need / N;
  const f = (Math.pow(1 + i, N) - 1) / i;
  return need / (begin ? f * (1 + i) : f);
}

/** Jumlah periode untuk mencapai target (NPER); Infinity bila mustahil. */
export function periodsToTarget(target: number, P: number, pmt: number, ratePct: number, n: number, begin: boolean): number {
  const i = ratePct / 100 / n;
  if (P >= target) return 0;
  if (i === 0) return pmt > 0 ? (target - P) / pmt : Infinity;
  const k = begin ? pmt * (1 + i) : pmt;
  const num = target * i + k, den = P * i + k;
  if (den <= 0 || num <= 0 || num / den <= 1) return Infinity;
  return Math.log(num / den) / Math.log(1 + i);
}

/** Bunga tahunan nominal (%) yang dibutuhkan agar P + setoran mencapai target dalam `years` tahun. Bisection. */
export function rateForTarget(target: number, P: number, pmt: number, years: number, n: number, begin: boolean): number {
  const N = Math.round(years * n);
  const fv = (i: number) => (i === 0 ? P + pmt * N : P * Math.pow(1 + i, N) + pmt * ((Math.pow(1 + i, N) - 1) / i) * (begin ? 1 + i : 1));
  if (fv(0) >= target) return 0;
  let lo = 0, hi = 1;
  while (fv(hi) < target && hi < 1e6) hi *= 2;
  if (fv(hi) < target) return NaN;
  for (let k = 0; k < 200; k++) { const mid = (lo + hi) / 2; if (fv(mid) < target) lo = mid; else hi = mid; }
  return ((lo + hi) / 2) * n * 100;
}

// ───────────────────────────────────────── input angka

/** "5.000.000", "5,000,000.50", "1,5", "Rp 2.500,75" → angka. `commaDecimal` = true untuk lokal Indonesia. */
export function parseAmount(raw: string, commaDecimal = true): number {
  let s = raw.replace(/[^\d.,\-]/g, "");
  if (!s || s === "-") return NaN;
  const neg = s.startsWith("-");
  s = s.replace(/-/g, "");
  const lastDot = s.lastIndexOf("."), lastComma = s.lastIndexOf(",");
  if (lastDot >= 0 && lastComma >= 0) {
    const dec = lastDot > lastComma ? "." : ",";
    s = s.split(dec === "." ? "," : ".").join("").replace(dec, ".");
  } else if (lastDot >= 0 || lastComma >= 0) {
    const sep = lastDot >= 0 ? "." : ",";
    const count = s.split(sep).length - 1;
    const tail = s.slice(s.lastIndexOf(sep) + 1);
    const asThousands = count > 1 || (tail.length === 3 && !(sep === (commaDecimal ? "," : ".")));
    s = asThousands ? s.split(sep).join("") : s.replace(sep, ".");
  }
  const n = Number(s);
  return Number.isFinite(n) ? (neg ? -n : n) : NaN;
}
