// Mesin statistik deskriptif & regresi (tanpa React). Rumus mengikuti definisi Excel/Sheets (PERCENTILE.INC,
// QUARTILE.INC, SKEW, KURT, STDEV.S/STDEV.P) sehingga hasilnya bisa dicocokkan langsung dengan spreadsheet.

export type DecimalMode = "auto" | "dot" | "comma";

export interface ParseResult { values: number[]; skipped: string[]; decimal: "dot" | "comma" }

/** Ubah teks bebas (spasi/baris/titik-koma/koma/tab) menjadi daftar angka. Token non-angka dicatat di `skipped`. */
export function parseNumbers(text: string, mode: DecimalMode = "auto"): ParseResult {
  const t = text.trim();
  if (!t) return { values: [], skipped: [], decimal: "dot" };
  const hasOther = /[\s;]/.test(t);
  const wsTokens = t.split(/[\s;]+/).filter(Boolean);
  const commaTokens = wsTokens.filter((x) => x.includes(","));
  const singleComma = (x: string) => /^[-+]?\d+,\d+(e[-+]?\d+)?$/i.test(x);
  let decimal: "dot" | "comma" = "dot";
  if (mode === "comma") decimal = "comma";
  else if (mode === "auto") {
    // "1,5 2,5 3" → koma desimal. "1,2,3,4" (hanya koma sebagai pemisah) → koma pemisah. "1.234,56" → koma desimal.
    const euro = wsTokens.some((x) => /^[-+]?\d{1,3}(\.\d{3})+,\d+$/.test(x));
    if (euro || (hasOther && commaTokens.length > 0 && commaTokens.every(singleComma))) decimal = "comma";
  }
  const toks: string[] = [];
  for (const w of wsTokens) {
    if (decimal === "comma") toks.push(w);
    else toks.push(...w.split(",").filter(Boolean));
  }
  const values: number[] = [];
  const skipped: string[] = [];
  for (let tok of toks) {
    let s = tok.replace(/^[(\[]+|[)\]]+$/g, "");
    if (decimal === "comma") s = s.replace(/\./g, "").replace(",", ".");
    else s = s.replace(/_/g, "");
    if (/^[-+−]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(s.replace("−", "-"))) {
      const n = Number(s.replace("−", "-"));
      if (Number.isFinite(n)) { values.push(n); continue; }
    }
    skipped.push(tok);
  }
  return { values, skipped, decimal };
}

// ─────────────────────────────────────────────── dasar

/** Jumlah dengan kompensasi Kahan–Neumaier (mengurangi galat pembulatan untuk data besar). */
export function ksum(a: readonly number[]): number {
  let s = 0, c = 0;
  for (const x of a) {
    const t = s + x;
    c += Math.abs(s) >= Math.abs(x) ? (s - t) + x : (x - t) + s;
    s = t;
  }
  return s + c;
}

/** Persentil linear (Excel PERCENTILE.INC); `sorted` harus terurut naik; p ∈ [0,1]. */
export function percentileInc(sorted: readonly number[], p: number): number {
  const n = sorted.length;
  if (!n) return NaN;
  if (n === 1) return sorted[0];
  const h = (n - 1) * Math.min(1, Math.max(0, p));
  const lo = Math.floor(h), hi = Math.ceil(h);
  return sorted[lo] + (h - lo) * (sorted[hi] - sorted[lo]);
}

// ─────────────────────────────────────────────── distribusi t (untuk interval kepercayaan)

function lgamma(x: number): number {
  const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
  let y = x, tmp = x + 5.5;
  tmp -= (x + 0.5) * Math.log(tmp);
  let ser = 1.000000000190015;
  for (let j = 0; j < 6; j++) ser += c[j] / ++y;
  return -tmp + Math.log((2.5066282746310005 * ser) / x);
}
function betacf(a: number, b: number, x: number): number {
  const FP = 1e-300;
  let qab = a + b, qap = a + 1, qam = a - 1, c = 1, d = 1 - (qab * x) / qap;
  if (Math.abs(d) < FP) d = FP;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= 300; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d; if (Math.abs(d) < FP) d = FP;
    c = 1 + aa / c; if (Math.abs(c) < FP) c = FP;
    d = 1 / d; h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d; if (Math.abs(d) < FP) d = FP;
    c = 1 + aa / c; if (Math.abs(c) < FP) c = FP;
    d = 1 / d;
    const del = d * c; h *= del;
    if (Math.abs(del - 1) < 3e-16) break;
  }
  return h;
}
function ibeta(a: number, b: number, x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  return x < (a + 1) / (a + b + 2) ? (bt * betacf(a, b, x)) / a : 1 - (bt * betacf(b, a, 1 - x)) / b;
}
/** CDF distribusi t Student. */
export function tCdf(t: number, df: number): number {
  const x = df / (df + t * t);
  const p = 0.5 * ibeta(df / 2, 0.5, x);
  return t > 0 ? 1 - p : p;
}
/** Kuantil t (dua sisi: tinv(1-α/2, df)) lewat bisection. */
export function tQuantile(p: number, df: number): number {
  if (p === 0.5) return 0;
  let lo = -1e3, hi = 1e3;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    if (tCdf(mid, df) < p) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

// ─────────────────────────────────────────────── ringkasan deskriptif

export interface Describe {
  n: number; sum: number; mean: number; median: number; modes: number[]; modeCount: number;
  min: number; max: number; range: number;
  varP: number; varS: number; sdP: number; sdS: number; sem: number; cv: number;
  q1: number; q3: number; iqr: number; skew: number; kurt: number;
  geo: number; harm: number; rms: number; sumSq: number; mad: number; medAbsDev: number;
  ciLow: number; ciHigh: number;
  lowFence: number; highFence: number; outliers: number[];
  sorted: number[];
}

export function describe(values: readonly number[], confidence = 0.95): Describe | null {
  const n = values.length;
  if (!n) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const sum = ksum(values);
  const mean = sum / n;
  const dev = values.map((x) => x - mean);
  const ss = ksum(dev.map((d) => d * d));
  const varP = ss / n;
  const varS = n > 1 ? ss / (n - 1) : NaN;
  const sdP = Math.sqrt(varP), sdS = Math.sqrt(varS);
  const median = percentileInc(sorted, 0.5);
  const freq = new Map<number, number>();
  for (const x of values) freq.set(x, (freq.get(x) ?? 0) + 1);
  let modeCount = 0;
  freq.forEach((c) => { if (c > modeCount) modeCount = c; });
  const modes = modeCount > 1 ? [...freq.entries()].filter(([, c]) => c === modeCount).map(([v]) => v).sort((a, b) => a - b) : [];
  const q1 = percentileInc(sorted, 0.25), q3 = percentileInc(sorted, 0.75), iqr = q3 - q1;
  let skew = NaN, kurt = NaN;
  if (n >= 3 && sdS > 0) skew = (n / ((n - 1) * (n - 2))) * ksum(dev.map((d) => Math.pow(d / sdS, 3)));
  if (n >= 4 && sdS > 0) kurt = ((n * (n + 1)) / ((n - 1) * (n - 2) * (n - 3))) * ksum(dev.map((d) => Math.pow(d / sdS, 4))) - (3 * Math.pow(n - 1, 2)) / ((n - 2) * (n - 3));
  const allPos = sorted[0] > 0;
  const geo = allPos ? Math.exp(ksum(values.map(Math.log)) / n) : NaN;
  const harm = allPos ? n / ksum(values.map((x) => 1 / x)) : NaN;
  const sumSq = ksum(values.map((x) => x * x));
  const rms = Math.sqrt(sumSq / n);
  const mad = ksum(dev.map(Math.abs)) / n;
  const medAbsDev = percentileInc([...values.map((x) => Math.abs(x - median))].sort((a, b) => a - b), 0.5);
  const sem = n > 1 ? sdS / Math.sqrt(n) : NaN;
  let ciLow = NaN, ciHigh = NaN;
  if (n > 1) { const tc = tQuantile(1 - (1 - confidence) / 2, n - 1); ciLow = mean - tc * sem; ciHigh = mean + tc * sem; }
  const lowFence = q1 - 1.5 * iqr, highFence = q3 + 1.5 * iqr;
  return {
    n, sum, mean, median, modes, modeCount, min: sorted[0], max: sorted[n - 1], range: sorted[n - 1] - sorted[0],
    varP, varS, sdP, sdS, sem, cv: mean !== 0 ? sdS / Math.abs(mean) : NaN, q1, q3, iqr, skew, kurt,
    geo, harm, rms, sumSq, mad, medAbsDev, ciLow, ciHigh, lowFence, highFence,
    outliers: sorted.filter((x) => x < lowFence || x > highFence), sorted,
  };
}

// ─────────────────────────────────────────────── histogram

export interface Bin { from: number; to: number; count: number; rel: number; cum: number }

export type BinRule = "sturges" | "fd" | "sqrt" | "manual";
export function binCount(sorted: readonly number[], rule: BinRule, manual = 10): number {
  const n = sorted.length;
  if (n < 2 || sorted[0] === sorted[n - 1]) return 1;
  let k: number;
  if (rule === "manual") k = manual;
  else if (rule === "sqrt") k = Math.ceil(Math.sqrt(n));
  else if (rule === "fd") {
    const iqr = percentileInc(sorted, 0.75) - percentileInc(sorted, 0.25);
    const h = (2 * iqr) / Math.cbrt(n);
    k = h > 0 ? Math.ceil((sorted[n - 1] - sorted[0]) / h) : Math.ceil(Math.log2(n) + 1);
  } else k = Math.ceil(Math.log2(n) + 1);
  return Math.max(1, Math.min(100, Math.floor(k)));
}

/** Interval [from, to) kecuali yang terakhir [from, to]. */
export function histogram(sorted: readonly number[], k: number): Bin[] {
  const n = sorted.length;
  if (!n) return [];
  const lo = sorted[0], hi = sorted[n - 1];
  if (lo === hi) return [{ from: lo, to: hi, count: n, rel: 1, cum: 1 }];
  const w = (hi - lo) / k;
  const bins: Bin[] = Array.from({ length: k }, (_, i) => ({ from: lo + i * w, to: i === k - 1 ? hi : lo + (i + 1) * w, count: 0, rel: 0, cum: 0 }));
  for (const x of sorted) bins[Math.min(k - 1, Math.floor((x - lo) / w))].count++;
  let c = 0;
  for (const b of bins) { c += b.count; b.rel = b.count / n; b.cum = c / n; }
  return bins;
}

// ─────────────────────────────────────────────── regresi linear & korelasi

export interface Regression {
  n: number; slope: number; intercept: number; r: number; r2: number; se: number; seSlope: number; seIntercept: number;
  tSlope: number; pSlope: number; spearman: number; meanX: number; meanY: number;
}

function ranks(a: readonly number[]): number[] {
  const idx = a.map((v, i) => [v, i] as const).sort((x, y) => x[0] - y[0]);
  const r = new Array<number>(a.length);
  for (let i = 0; i < idx.length;) {
    let j = i;
    while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++;
    const avg = (i + j) / 2 + 1;
    for (let k = i; k <= j; k++) r[idx[k][1]] = avg;
    i = j + 1;
  }
  return r;
}

export function pearson(x: readonly number[], y: readonly number[]): number {
  const n = x.length;
  const mx = ksum(x) / n, my = ksum(y) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) { const dx = x[i] - mx, dy = y[i] - my; sxy += dx * dy; sxx += dx * dx; syy += dy * dy; }
  return sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : NaN;
}

export function regress(x: readonly number[], y: readonly number[]): Regression | null {
  const n = Math.min(x.length, y.length);
  if (n < 2) return null;
  const mx = ksum(x.slice(0, n)) / n, my = ksum(y.slice(0, n)) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) { const dx = x[i] - mx, dy = y[i] - my; sxy += dx * dy; sxx += dx * dx; syy += dy * dy; }
  if (sxx === 0) return null;
  const slope = sxy / sxx, intercept = my - slope * mx;
  const r = syy > 0 ? sxy / Math.sqrt(sxx * syy) : NaN;
  const sse = Math.max(0, syy - slope * sxy);
  const se = n > 2 ? Math.sqrt(sse / (n - 2)) : NaN;
  const seSlope = se / Math.sqrt(sxx);
  const seIntercept = se * Math.sqrt(1 / n + (mx * mx) / sxx);
  const tSlope = slope / seSlope;
  const pSlope = n > 2 && Number.isFinite(tSlope) ? 2 * (1 - tCdf(Math.abs(tSlope), n - 2)) : NaN;
  return { n, slope, intercept, r, r2: r * r, se, seSlope, seIntercept, tSlope, pSlope, spearman: pearson(ranks(x.slice(0, n)), ranks(y.slice(0, n))), meanX: mx, meanY: my };
}

/** Baca teks 2 kolom (X Y) per baris; pemisah spasi/tab/titik-koma/koma. */
export function parsePairs(text: string, mode: DecimalMode = "auto"): { x: number[]; y: number[]; skipped: number } {
  const x: number[] = [], y: number[] = [];
  let skipped = 0;
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const r = parseNumbers(line, mode);
    if (r.values.length >= 2 && r.skipped.length === 0) { x.push(r.values[0]); y.push(r.values[1]); } else skipped++;
  }
  return { x, y, skipped };
}
