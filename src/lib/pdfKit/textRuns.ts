// Pembantu murni (tanpa pdf.js) untuk mengelompokkan teks berposisi menjadi baris/sel.
export interface TextRunItem {
  text: string;
  x: number;
  y: number;
  height: number;
  width: number;
  hasEOL: boolean;
}

export function groupIntoLines(items: TextRunItem[]): TextRunItem[][] {
  const lines: TextRunItem[][] = [];
  let current: TextRunItem[] = [];
  for (const it of items) {
    current.push(it);
    if (it.hasEOL) {
      lines.push(current);
      current = [];
    }
  }
  if (current.length) lines.push(current);
  return lines.filter((l) => l.some((it) => it.text.trim()));
}

const isGapSpace = (it: TextRunItem) => it.text.trim() === "" && it.width > it.height * 1.6;

/** Joins a line's text items into a single string, inserting spaces where a visual gap exists. */
export function joinLineText(line: TextRunItem[]): string {
  const sorted = [...line].sort((a, b) => a.x - b.x);
  let out = "";
  let prevEnd: number | null = null;
  for (const it of sorted) {
    if (it.text.trim() === "") { if (out && !out.endsWith(" ")) out += " "; prevEnd = it.x + it.width; continue; }
    if (prevEnd !== null && it.x - prevEnd > it.height * 0.25 && !out.endsWith(" ")) out += " ";
    out += it.text;
    prevEnd = it.x + it.width;
  }
  return out.trim();
}

export interface PosCell { text: string; x: number; x2: number }

/**
 * Memecah satu baris menjadi sel berdasarkan celah horizontal besar. pdf.js menyisipkan item spasi berlebar besar
 * di antara kolom (bukan celah antar-item) — item seperti itu diperlakukan sebagai pemisah kolom.
 */
export function lineToCellsPos(line: TextRunItem[]): PosCell[] {
  const sorted = [...line].sort((a, b) => a.x - b.x);
  const cells: PosCell[] = [];
  let cur: PosCell | null = null;
  let prevEnd: number | null = null;
  let pendingBreak = false;
  for (const it of sorted) {
    if (it.text.trim() === "") {
      if (isGapSpace(it)) pendingBreak = true;
      else if (cur && !cur.text.endsWith(" ")) cur.text += " ";
      prevEnd = it.x + it.width;
      continue;
    }
    const gap = prevEnd === null ? 0 : it.x - prevEnd;
    if (!cur || pendingBreak || gap > it.height * 1.6) {
      if (cur) cells.push({ ...cur, text: cur.text.trim() });
      cur = { text: it.text, x: it.x, x2: it.x + it.width };
    } else {
      if (gap > it.height * 0.25 && !cur.text.endsWith(" ")) cur.text += " ";
      cur.text += it.text;
      cur.x2 = it.x + it.width;
    }
    pendingBreak = false;
    prevEnd = it.x + it.width;
  }
  if (cur && cur.text.trim()) cells.push({ ...cur, text: cur.text.trim() });
  return cells;
}

/** Splits a line's text items into table-like cells based on larger horizontal gaps. */
export function lineToCells(line: TextRunItem[]): string[] {
  return lineToCellsPos(line).map((c) => c.text);
}
