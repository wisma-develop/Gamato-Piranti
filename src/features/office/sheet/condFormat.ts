// Format bersyarat & utilitas rentang (penyesuaian saat sisip/hapus baris-kolom).
import { isErrorValue, type EvalResult, type StructuralOp } from "./formulaEngine";
import type { CellRange, CondRule } from "./sheetModel";

export interface CondStats {
  avg: number;
  min: number;
  max: number;
  topThreshold?: number;
  bottomThreshold?: number;
  dup: Set<string>;
}

export interface CondOutcome {
  bg?: string;
  color?: string;
  bold?: boolean;
  /** 0..1 untuk data bar */
  bar?: { pct: number; color: string };
}

const inRange = (r: CellRange, row: number, col: number) => row >= r.r1 && row <= r.r2 && col >= r.c1 && col <= r.c2;
export const normRange = (r: CellRange): CellRange => ({ r1: Math.min(r.r1, r.r2), r2: Math.max(r.r1, r.r2), c1: Math.min(r.c1, r.c2), c2: Math.max(r.c1, r.c2) });
const num = (v: EvalResult): number | null => (typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" && !Number.isNaN(Number(v)) ? Number(v) : null);

export function computeCondStats(rule: CondRule, valueAt: (row: number, col: number) => EvalResult): CondStats {
  const r = normRange(rule.range);
  const nums: number[] = [];
  const seen = new Map<string, number>();
  for (let row = r.r1; row <= r.r2; row++)
    for (let col = r.c1; col <= r.c2; col++) {
      const v = valueAt(row, col);
      const n = num(v);
      if (n !== null) nums.push(n);
      if (v !== null && v !== "" && !isErrorValue(v)) {
        const k = String(v).toLowerCase();
        seen.set(k, (seen.get(k) ?? 0) + 1);
      }
    }
  const sorted = [...nums].sort((a, b) => a - b);
  const k = Math.max(1, Math.floor(Number(rule.v1) || 10));
  return {
    avg: nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : 0,
    min: sorted[0] ?? 0,
    max: sorted[sorted.length - 1] ?? 0,
    topThreshold: sorted.length ? sorted[Math.max(0, sorted.length - k)] : undefined,
    bottomThreshold: sorted.length ? sorted[Math.min(sorted.length - 1, k - 1)] : undefined,
    dup: new Set([...seen].filter(([, c]) => c > 1).map(([key]) => key)),
  };
}

function lerpColor(a: string, b: string, t: number): string {
  const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [r1, g1, b1] = p(a), [r2, g2, b2] = p(b);
  const m = (x: number, y: number) => Math.round(x + (y - x) * t).toString(16).padStart(2, "0");
  return `#${m(r1, r2)}${m(g1, g2)}${m(b1, b2)}`;
}

export function evalCond(rule: CondRule, stats: CondStats, row: number, col: number, v: EvalResult): CondOutcome | null {
  if (!inRange(normRange(rule.range), row, col)) return null;
  const n = num(v);
  const a = Number(rule.v1), b = Number(rule.v2);
  const text = v === null ? "" : String(v).toLowerCase();
  let hit = false;
  switch (rule.kind) {
    case "gt": hit = n !== null && n > a; break;
    case "gte": hit = n !== null && n >= a; break;
    case "lt": hit = n !== null && n < a; break;
    case "lte": hit = n !== null && n <= a; break;
    case "eq": hit = n !== null && rule.v1 !== "" && !Number.isNaN(a) ? n === a : text === (rule.v1 ?? "").toLowerCase(); break;
    case "neq": hit = n !== null && !Number.isNaN(a) ? n !== a : text !== (rule.v1 ?? "").toLowerCase(); break;
    case "between": hit = n !== null && n >= Math.min(a, b) && n <= Math.max(a, b); break;
    case "textContains": hit = !!rule.v1 && text.includes(rule.v1.toLowerCase()); break;
    case "textBegins": hit = !!rule.v1 && text.startsWith(rule.v1.toLowerCase()); break;
    case "empty": hit = v === null || v === ""; break;
    case "notEmpty": hit = v !== null && v !== ""; break;
    case "duplicate": hit = text !== "" && stats.dup.has(text); break;
    case "top": hit = n !== null && stats.topThreshold !== undefined && n >= stats.topThreshold; break;
    case "bottom": hit = n !== null && stats.bottomThreshold !== undefined && n <= stats.bottomThreshold; break;
    case "aboveAvg": hit = n !== null && n > stats.avg; break;
    case "belowAvg": hit = n !== null && n < stats.avg; break;
    case "colorScale": {
      if (n === null) return null;
      const c = rule.colors ?? { c1: "#f87171", c3: "#4ade80" };
      const span = stats.max - stats.min || 1;
      const t = Math.min(1, Math.max(0, (n - stats.min) / span));
      const bg = c.c2 ? (t < 0.5 ? lerpColor(c.c1, c.c2, t * 2) : lerpColor(c.c2, c.c3 ?? c.c2, (t - 0.5) * 2)) : lerpColor(c.c1, c.c3 ?? c.c1, t);
      return { bg };
    }
    case "dataBar": {
      if (n === null) return null;
      const span = stats.max - Math.min(0, stats.min) || 1;
      return { bar: { pct: Math.min(1, Math.max(0, (n - Math.min(0, stats.min)) / span)), color: rule.colors?.c1 ?? "#60a5fa" } };
    }
  }
  return hit ? { ...rule.style } : null;
}

/** Menggabungkan hasil seluruh aturan; aturan lebih awal menang untuk properti yang sama. */
export function condOutcomeFor(rules: CondRule[], stats: CondStats[], row: number, col: number, v: EvalResult): CondOutcome | null {
  let out: CondOutcome | null = null;
  for (let i = 0; i < rules.length; i++) {
    const o = evalCond(rules[i], stats[i], row, col, v);
    if (!o) continue;
    out = { ...o, ...(out ?? {}) };
  }
  return out;
}

/** Menyesuaikan rentang setelah sisip/hapus baris/kolom. Mengembalikan null bila seluruh rentang terhapus. */
export function adjustRangeForOp(rg: CellRange, op: StructuralOp): CellRange | null {
  const row = op.kind.endsWith("Row");
  const lo0 = row ? rg.r1 : rg.c1, hi0 = row ? rg.r2 : rg.c2;
  let lo = lo0, hi = hi0;
  if (op.kind === "insertRow" || op.kind === "insertCol") {
    if (lo >= op.at) lo += op.count;
    if (hi >= op.at) hi += op.count;
  } else {
    const n = op.to - op.from + 1;
    if (lo >= op.from && hi <= op.to) return null;
    lo = lo > op.to ? lo - n : lo >= op.from ? op.from : lo;
    hi = hi > op.to ? hi - n : hi >= op.from ? op.from - 1 : hi;
  }
  return row ? { ...rg, r1: lo, r2: hi } : { ...rg, c1: lo, c2: hi };
}

export function rangeToLabel(r: CellRange, label: (c: number) => string): string {
  const n = normRange(r);
  const a = `${label(n.c1)}${n.r1 + 1}`, b = `${label(n.c2)}${n.r2 + 1}`;
  return a === b ? a : `${a}:${b}`;
}

export function parseRangeLabel(s: string, colIndex: (l: string) => number): CellRange | null {
  const m = /^\s*\$?([A-Za-z]{1,3})\$?(\d+)\s*(?::\s*\$?([A-Za-z]{1,3})\$?(\d+))?\s*$/.exec(s);
  if (!m) return null;
  const c1 = colIndex(m[1].toUpperCase()), r1 = parseInt(m[2], 10) - 1;
  const c2 = m[3] ? colIndex(m[3].toUpperCase()) : c1, r2 = m[4] ? parseInt(m[4], 10) - 1 : r1;
  if (r1 < 0 || r2 < 0) return null;
  return normRange({ r1, c1, r2, c2 });
}
