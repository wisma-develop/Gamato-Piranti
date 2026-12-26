// Heuristik tata letak untuk PDF→Word (paragraf/judul/daftar) dan PDF→Excel (kolom tabel) dari teks berposisi pdf.js.
import { lineToCellsPos, joinLineText, type TextRunItem, type PosCell } from "@/lib/pdfKit/textRuns";
import type { BlockModel } from "@/features/docs/richtext/parseEditor";

export interface LineInfo { text: string; x: number; x2: number; y: number; h: number; items: TextRunItem[] }

export function describeLines(lines: TextRunItem[][]): LineInfo[] {
  return lines
    .map((items) => {
      const real = items.filter((i) => i.text.trim());
      if (!real.length) return null;
      const x = Math.min(...real.map((i) => i.x));
      const x2 = Math.max(...real.map((i) => i.x + i.width));
      const y = real[0].y;
      const h = Math.max(...real.map((i) => i.height));
      return { text: joinLineText(items), x, x2, y, h, items };
    })
    .filter((l): l is LineInfo => !!l);
}

const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : 10; };

const BULLET = /^\s*([•●▪■◦○\-–—*·])\s+/;
const NUMBERED = /^\s*(\d{1,3}[.)]|[a-zA-Z][.)])\s+/;

/** Baris → blok paragraf Word: gabung baris sambung, deteksi judul (ukuran font) dan daftar. */
export function linesToBlocks(lines: TextRunItem[][]): BlockModel[] {
  const info = describeLines(lines);
  if (!info.length) return [];
  const medH = median(info.map((l) => l.h));
  const left = Math.min(...info.map((l) => l.x));
  const right = Math.max(...info.map((l) => l.x2));
  const bodyW = Math.max(1, right - left);
  const blocks: BlockModel[] = [];
  let para: { text: string; h: number; list?: "bullet" | "number"; heading: boolean; align: "left" | "center" } | null = null;
  const px = (h: number) => Math.round(h / 0.75);
  const flush = () => {
    if (!para) return;
    blocks.push({
      kind: "text",
      align: para.align,
      listType: para.list,
      runs: [{ text: para.text, bold: para.heading || undefined, fontSizePx: para.heading ? px(para.h) : Math.abs(para.h - medH) > 1.5 ? px(para.h) : undefined }],
      spaceAfterPx: para.heading ? 8 : 6,
    });
    para = null;
  };
  let prev: LineInfo | null = null;
  for (const l of info) {
    const heading = l.h >= medH * 1.28 && l.text.length < 140;
    const bullet = l.text.match(BULLET);
    const numbered = !bullet ? l.text.match(NUMBERED) : null;
    const centered = Math.abs((l.x + l.x2) / 2 - (left + right) / 2) < bodyW * 0.04 && l.x - left > bodyW * 0.08;
    let startNew = !para || heading || para.heading || !!bullet || !!numbered;
    if (!startNew && prev) {
      const dy = l.y - prev.y;
      const indent = l.x - prev.x > medH * 1.2;
      const prevShort = prev.x2 < right - bodyW * 0.18 && /[.:;!?]$/.test(prev.text.trim());
      if (dy > prev.h * 1.65 || indent || prevShort || centered) startNew = true;
    }
    if (startNew) {
      flush();
      para = {
        text: bullet ? l.text.replace(BULLET, "") : l.text,
        h: l.h,
        heading,
        list: bullet ? "bullet" : numbered ? "number" : undefined,
        align: centered || (heading && centered) ? "center" : "left",
      };
      if (numbered) para.text = l.text.replace(NUMBERED, "");
    } else if (para) {
      if (/[a-zà-ÿ]-$/.test(para.text) && /^[a-zà-ÿ]/.test(l.text)) para.text = para.text.slice(0, -1) + l.text; // sambung kata terpotong
      else para.text += " " + l.text;
    }
    prev = l;
  }
  flush();
  return blocks;
}

/** Baris → grid tabel: kolom ditentukan dari interval horizontal sel yang tumpang-tindih antarbaris (rata kiri/kanan sama-sama bisa). */
export function linesToGrid(lines: TextRunItem[][]): string[][] {
  const rows: PosCell[][] = lines.map((l) => lineToCellsPos(l)).filter((r) => r.length);
  const multi = rows.filter((r) => r.length >= 2);
  if (!multi.length) return rows.map((r) => [r.map((c) => c.text).join(" ")]);
  // gabungkan interval sel → kolom
  const ivs = multi.flatMap((r) => r.map((c) => [c.x, c.x2] as [number, number])).sort((a, b) => a[0] - b[0]);
  const cols: [number, number][] = [];
  for (const [a, b] of ivs) {
    const last = cols[cols.length - 1];
    if (last && a <= last[1] + 3) last[1] = Math.max(last[1], b);
    else cols.push([a, b]);
  }
  const assign = (c: PosCell): number => {
    let best = -1, bestOv = 0;
    cols.forEach(([a, b], i) => { const ov = Math.min(b, c.x2) - Math.max(a, c.x); if (ov > bestOv) { bestOv = ov; best = i; } });
    if (best >= 0) return best;
    let k = 0, d = Infinity;
    cols.forEach(([a], i) => { const dd = Math.abs(a - c.x); if (dd < d) { d = dd; k = i; } });
    return k;
  };
  const grid: string[][] = [];
  for (const r of rows) {
    if (r.length === 1 && r[0].x2 - r[0].x > (cols[cols.length - 1][1] - cols[0][0]) * 0.6) { grid.push([r[0].text]); continue; }
    const out: string[] = Array(cols.length).fill("");
    for (const c of r) {
      const i = assign(c);
      out[i] = out[i] ? out[i] + " " + c.text : c.text;
    }
    grid.push(out);
  }
  return grid;
}

/** "1.250.000" / "1,250,000.50" / "12,5" → angka; teks yang mirip kode (007, 0812…) dibiarkan teks. */
export function toNumberMaybe(s: string): number | string {
  const t = s.trim().replace(/^Rp\.?\s*/i, "").replace(/\s/g, "");
  if (!t || t.length > 15) return s;
  if (/^-?0\d/.test(t) && !/[.,]/.test(t)) return s;
  let n: number | null = null;
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) n = parseFloat(t.replace(/\./g, "").replace(",", "."));
  else if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) n = parseFloat(t.replace(/,/g, ""));
  else if (/^-?\d+([.,]\d+)?$/.test(t)) n = parseFloat(t.replace(",", "."));
  return n !== null && Number.isFinite(n) ? n : s;
}
