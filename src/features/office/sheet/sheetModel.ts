// ─── Sheet Studio — Sheet Data Model & Recalculation Engine ────────────────
// Pure data-layer module (no DOM/React): cell storage, formatting, and a
// memoized, cycle-safe recalculation pass built on top of formulaEngine.ts.

import {
  addrToLabel,
  evaluateFormula,
  isErrorValue,
  parseCellAddr,
  type CellAddr,
  type EvalResult,
} from "./formulaEngine";
import { buildCsv, parseCsv as parseCsvRows } from "@/lib/csv";
import { LOCALE, tr } from "@/i18n";

export type NumberFormat = "general" | "number" | "currency" | "percent" | "integer" | "date";
export type TextAlign = "left" | "center" | "right";

export interface CellFormat {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  align?: TextAlign;
  numberFormat?: NumberFormat;
  decimals?: number;
  bg?: string; // hex color
  color?: string; // hex color
  /** garis tepi sel (t=atas, r=kanan, b=bawah, l=kiri) */
  borders?: { t?: boolean; r?: boolean; b?: boolean; l?: boolean };
}

export interface CellData {
  /** Raw user input: plain text/number, or a formula starting with "=". */
  raw: string;
  format?: CellFormat;
}

export interface SheetData {
  name: string;
  rowCount: number;
  colCount: number;
  cells: Record<string, CellData>;
  colWidths?: Record<number, number>;
  rowHeights?: Record<number, number>;
  /** bekukan baris pertama / kolom pertama saat menggulir */
  frozenRow?: boolean;
  frozenCol?: boolean;
  /** sel gabungan (anchor = kiri-atas) */
  merges?: CellRange[];
  /** aturan format bersyarat */
  condRules?: CondRule[];
  /** grafik */
  charts?: ChartDef[];
}

export interface CellRange { r1: number; c1: number; r2: number; c2: number }

export type CondKind =
  | "gt" | "gte" | "lt" | "lte" | "eq" | "neq" | "between"
  | "textContains" | "textBegins" | "empty" | "notEmpty" | "duplicate"
  | "top" | "bottom" | "aboveAvg" | "belowAvg" | "colorScale" | "dataBar";

export interface CondRule {
  id: string;
  range: CellRange;
  kind: CondKind;
  v1?: string;
  v2?: string;
  /** gaya untuk aturan berbasis kondisi */
  style?: { bg?: string; color?: string; bold?: boolean };
  /** warna untuk colorScale (min → [mid] → maks) atau dataBar (c1) */
  colors?: { c1: string; c2?: string; c3?: string };
}

export type ChartType = "column" | "bar" | "line" | "area" | "pie" | "doughnut" | "scatter";
export interface ChartDef {
  id: string;
  type: ChartType;
  title: string;
  range: CellRange;
  /** baris pertama = nama seri */
  header: boolean;
  /** kolom pertama = label kategori */
  labels: boolean;
  stacked?: boolean;
  legend?: boolean;
}

export const DEFAULT_ROWS = 60;
export const DEFAULT_COLS = 20;

export function createEmptySheet(name = tr("Sheet1")): SheetData {
  return { name, rowCount: DEFAULT_ROWS, colCount: DEFAULT_COLS, cells: {} };
}

export function cellKey(addr: CellAddr): string {
  return addrToLabel(addr);
}

/**
 * Recompute every formula cell in the sheet. Returns a map of cell-label ->
 * evaluated result. Non-formula cells resolve to their raw value coerced to
 * number when it looks numeric, otherwise the raw string.
 *
 * Circular references are detected per-cell via a "currently resolving" set
 * threaded through the whole pass; any cell caught in a cycle (including
 * transitively, through another cell that's mid-cycle) resolves to
 * {error:"#CIRCULAR!"} instead of hanging.
 */
export function computeSheet(sheet: SheetData, all?: SheetData[]): Record<string, EvalResult> {
  const cache = new Map<string, EvalResult>();
  const resolving = new Set<string>();
  const book = all && all.length ? all : [sheet];

  function coerceRaw(raw: string): EvalResult {
    if (raw === "") return null;
    const trimmed = raw.trim();
    if (trimmed !== "" && !Number.isNaN(Number(trimmed))) return Number(trimmed);
    return raw;
  }

  const findSheet = (name: string): SheetData | undefined => book.find((s) => s.name.trim().toLowerCase() === name.trim().toLowerCase());

  /** Menghitung satu sel pada `owner`; cache & deteksi sirkular memakai kunci "namaSheet!A1" sehingga lintas-sheet ikut terlindungi. */
  function resolveIn(owner: SheetData, addr: CellAddr): EvalResult {
    let target = owner;
    if (addr.sheet) {
      const found = findSheet(addr.sheet);
      if (!found) return { error: "#REF!" };
      target = found;
    }
    if (addr.row < 0 || addr.col < 0) return { error: "#REF!" };
    const key = cellKey(addr);
    const gkey = `${target.name}!${key}`;
    if (cache.has(gkey)) return cache.get(gkey)!;
    const cell = target.cells[key];
    if (!cell || cell.raw === "") {
      cache.set(gkey, null);
      return null;
    }
    if (!cell.raw.startsWith("=")) {
      const v = coerceRaw(cell.raw);
      cache.set(gkey, v);
      return v;
    }
    if (resolving.has(gkey)) return { error: "#CIRCULAR!" };
    resolving.add(gkey);
    const result = evaluateFormula(cell.raw.slice(1), (a) => resolveIn(target, a));
    resolving.delete(gkey);
    cache.set(gkey, result);
    return result;
  }

  for (const key of Object.keys(sheet.cells)) {
    const addr = parseCellAddr(key);
    if (addr) resolveIn(sheet, addr);
  }
  const prefix = `${sheet.name}!`;
  const out: Record<string, EvalResult> = {};
  for (const [k, v] of cache) if (k.startsWith(prefix)) out[k.slice(prefix.length)] = v;
  return out;
}

/** Format an evaluated cell value for display, applying number format + decimals. */
export function formatCellValue(value: EvalResult, format?: CellFormat): string {
  if (value === null || value === undefined) return "";
  if (isErrorValue(value)) return value.error;
  if (format?.numberFormat === "date") {
    const iso = typeof value === "string" ? /^(\d{4})-(\d{2})-(\d{2})/.exec(value.trim()) : null;
    const d = iso ? new Date(Date.UTC(+iso[1], +iso[2] - 1, +iso[3])) : typeof value === "number" ? new Date(Date.UTC(1899, 11, 30) + Math.round(value) * 86400000) : null;
    if (d && !Number.isNaN(d.getTime())) return d.toLocaleDateString(LOCALE, { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
  }
  if (typeof value === "boolean") return value ? "TRUE" : "FALSE";
  if (typeof value === "string") return value;

  const decimals = format?.decimals ?? 2;
  switch (format?.numberFormat) {
    case "currency":
      return new Intl.NumberFormat(LOCALE, { style: "currency", currency: "IDR", maximumFractionDigits: decimals }).format(value);
    case "percent":
      return `${(value * 100).toFixed(decimals)}%`;
    case "integer":
      return Math.round(value).toLocaleString(LOCALE);
    case "number":
      return value.toLocaleString(LOCALE, { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
    default:
      // "general": trim trailing float noise but don't force decimals
      return Number.isInteger(value) ? String(value) : String(Math.round(value * 1e10) / 1e10);
  }
}

/** Serialize the sheet to CSV (values only, formulas evaluated). Reuses the project's shared, battle-tested CSV writer (`@/lib/csv`). */
export function sheetToCsv(sheet: SheetData): string {
  const values = computeSheet(sheet);
  const grid: string[][] = [];
  for (let r = 0; r < sheet.rowCount; r++) {
    const row: string[] = [];
    for (let c = 0; c < sheet.colCount; c++) {
      row.push(formatCellValue(values[cellKey({ col: c, row: r })] ?? null));
    }
    grid.push(row);
  }
  // Trim fully-empty trailing rows so exports aren't padded with blank lines.
  while (grid.length && grid[grid.length - 1].every((v) => v === "")) grid.pop();
  return buildCsv(grid);
}

/** Parse CSV text into a grid of strings. Reuses the project's shared, battle-tested CSV parser (`@/lib/csv`), which already handles quoted fields, embedded commas/newlines, escaped quotes, and a leading BOM. */
export function parseCsv(text: string): string[][] {
  return parseCsvRows(text);
}
