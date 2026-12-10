import { PDFDocument, PDFString, rgb, type PDFFont, type PDFPage } from "pdf-lib";
import type { BlockModel, DocBlock, RunModel, TableBlockModel } from "./parseEditor";
import { DEFAULT_PAGE_SETUP, fillPageTokens, marginsPt, pageDimsPt, pageNumberText, type PageSetup } from "./pageSetup";
import { stampGamatoBranding } from "@/lib/pdfBranding";
import { PdfFonts, type Family } from "@/lib/pdfKit/pdfFonts";
import { tr } from "@/i18n";

// ─── Ekspor PDF Doc Studio ──────────────────────────────────────────────────
// PDF vektor (teks bisa dicari/disalin) dengan tata letak sendiri: font Unicode (DejaVu, dimuat malas bila
// perlu), keluarga font Sans/Serif/Mono sesuai pilihan di editor, heading, daftar bersarang, kutipan, tabel
// (baris header diulang di tiap halaman), gambar, garis, pemisah halaman, tautan yang bisa diklik,
// header/footer, dan nomor halaman.

const HEADING_PT: Record<number, number> = { 1: 22, 2: 18, 3: 15, 4: 13, 5: 12, 6: 11 };
const BODY_PT = 12;
const LINE_FACTOR = 1.35;
const SLATE = "#475569";

function hexToColor(hex?: string) {
  if (!hex) return rgb(0.06, 0.09, 0.16);
  const h = hex.replace("#", "");
  const r = parseInt(h.substring(0, 2), 16) / 255;
  const g = parseInt(h.substring(2, 4), 16) / 255;
  const b = parseInt(h.substring(4, 6), 16) / 255;
  return rgb(r || 0, g || 0, b || 0);
}

function dataUrlToBytes(dataUrl: string): Uint8Array {
  const base64 = dataUrl.split(",")[1] || "";
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

/** Gambar yang bukan PNG/JPEG (WebP, GIF, SVG, …) dikonversi ke PNG lewat kanvas agar tidak hilang diam-diam. */
async function toEmbeddable(dataUrl: string): Promise<{ bytes: Uint8Array; png: boolean }> {
  if (dataUrl.startsWith("data:image/png")) return { bytes: dataUrlToBytes(dataUrl), png: true };
  if (dataUrl.startsWith("data:image/jpeg") || dataUrl.startsWith("data:image/jpg")) return { bytes: dataUrlToBytes(dataUrl), png: false };
  const img = await new Promise<HTMLImageElement>((res, rej) => {
    const el = new Image();
    el.onload = () => res(el);
    el.onerror = () => rej(new Error("img"));
    el.src = dataUrl;
  });
  const c = document.createElement("canvas");
  c.width = img.naturalWidth || img.width || 1;
  c.height = img.naturalHeight || img.height || 1;
  c.getContext("2d")!.drawImage(img, 0, 0);
  return { bytes: dataUrlToBytes(c.toDataURL("image/png")), png: true };
}

export function familyOf(css?: string): Family {
  const s = (css || "").toLowerCase();
  if (/courier|mono|consolas|menlo/.test(s)) return "mono";
  if (/times|georgia|playfair|garamond|cambria|serif/.test(s) && !/sans/.test(s)) return "serif";
  return "sans";
}

interface Piece {
  text: string;
  font: PDFFont;
  size: number;
  run: RunModel;
  width: number;
  space: boolean;
  color?: string;
}
interface LaidLine {
  pieces: Piece[];
  width: number;
  height: number;
  maxSize: number;
  last: boolean;
  /** awali baris ini di halaman baru (penanda paginasi editor) */
  breakBefore?: boolean;
}
interface LaidText {
  type: "text";
  lines: LaidLine[];
  align: "left" | "center" | "right" | "justify";
  indent: number;
  marker?: string;
  quote: boolean;
  spaceBefore: number;
  spaceAfter: number;
  heading: boolean;
}
interface LaidImage {
  type: "img";
  dataUrl: string;
  w: number;
  h: number;
  x: number;
  spaceAfter: number;
}
type Item = LaidText | LaidImage;

type TextBlock = Extract<BlockModel, { kind: "text" }>;
type ImageBlock = Extract<BlockModel, { kind: "image" }>;

export interface PdfExportReport {
  /** karakter (emoji/CJK/…) yang tak bisa dirender dan diganti "?" */
  replaced: number;
}

export interface PdfExportOptions {
  branding?: boolean;
  page?: PageSetup;
  report?: PdfExportReport;
}

class Engine {
  doc!: PDFDocument;
  fonts!: PdfFonts;
  setup: PageSetup;
  pw: number;
  ph: number;
  m: { top: number; right: number; bottom: number; left: number };
  contentW: number;
  page!: PDFPage;
  y = 0;
  atTop = true;
  // penomoran daftar: hitungan per tingkat
  counters: number[] = [];
  inList = false;
  /** dokumen membawa penanda halaman dari editor → penanda itu otoritatif, selisih kecil metrik font ditoleransi */
  hasAuto = false;
  get slack() {
    return this.hasAuto ? 14 : 0;
  }

  constructor(setup: PageSetup) {
    this.setup = setup;
    const d = pageDimsPt(setup);
    this.pw = d.w;
    this.ph = d.h;
    this.m = marginsPt(setup);
    // jaga agar area isi tidak pernah nol/negatif walau margin ekstrem
    this.contentW = Math.max(100, this.pw - this.m.left - this.m.right);
  }

  get bottom() {
    return this.m.bottom;
  }
  get topY() {
    return this.ph - this.m.top;
  }

  newPage() {
    this.page = this.doc.addPage([this.pw, this.ph]);
    this.y = this.topY;
    this.atTop = true;
  }

  // ─── Tata letak paragraf ───
  async layoutText(block: TextBlock, width: number, marker?: string): Promise<LaidText> {
    const headingPt = block.heading ? HEADING_PT[block.heading] : 0;
    const baseSize = headingPt || BODY_PT;
    const defBold = !!block.heading;
    const defItalic = !!block.quote;
    const defColor = block.quote ? SLATE : undefined;

    const listIndent = block.listType ? 18 * ((block.listLevel ?? 0) + 1) : 0;
    const indent = (block.indentPx ? block.indentPx * 0.75 : 0) + listIndent + (block.quote ? 14 : 0);
    const avail = Math.max(40, width - indent);

    const pieces: (Piece | "BR" | "PB")[] = [];
    for (const run of block.runs) {
      if (run.pageBreak) {
        pieces.push("PB");
        continue;
      }
      if (run.text === "\n") {
        pieces.push("BR");
        continue;
      }
      if (!run.text) continue;
      const text = run.text.replace(/[\r\n\t]+/g, " ");
      const fam = familyOf(run.fontFamily);
      const bold = !!run.bold || defBold;
      const italic = !!run.italic || defItalic;
      const picked = await this.fonts.pick(text, fam, bold, italic);
      const base = run.fontSizePx ? run.fontSizePx * 0.75 : baseSize;
      const size = run.sub || run.sup ? base * 0.7 : base;
      for (const tok of picked.text.split(/(\s+)/)) {
        if (!tok) continue;
        pieces.push({ text: tok, font: picked.font, size, run, width: picked.font.widthOfTextAtSize(tok, size), space: /^\s+$/.test(tok), color: run.color ?? defColor });
      }
    }

    const lines: LaidLine[] = [];
    let cur: Piece[] = [];
    let curW = 0;
    let breakNext = false;
    const lh = block.lineHeight && block.lineHeight > 0 ? block.lineHeight : 1;
    const pushLine = (last: boolean) => {
      while (cur.length && cur[cur.length - 1].space) {
        curW -= cur[cur.length - 1].width;
        cur.pop();
      }
      const maxSize = Math.max(baseSize * (cur.length ? 0 : 1), ...cur.map((p) => p.size)) || baseSize;
      lines.push({ pieces: cur, width: curW, maxSize, height: maxSize * LINE_FACTOR * lh, last, ...(breakNext ? { breakBefore: true } : {}) });
      breakNext = false;
      cur = [];
      curW = 0;
    };
    for (const p of pieces) {
      if (p === "BR") {
        pushLine(true);
        continue;
      }
      if (p === "PB") {
        // penanda halaman otomatis: akhiri baris berjalan (bila ada isi) dan mulai baris berikut di halaman baru
        if (cur.length) pushLine(false);
        breakNext = true;
        continue;
      }
      if (p.space && cur.length === 0) continue; // spasi di awal baris diabaikan
      if (curW + p.width > avail && cur.length) {
        pushLine(false);
        if (p.space) continue;
      }
      if (p.width > avail && !p.space) {
        // kata lebih lebar dari baris → potong per karakter
        let chunk = "";
        for (const ch of Array.from(p.text)) {
          const cw = p.font.widthOfTextAtSize(chunk + ch, p.size);
          if (cw > avail - curW && (chunk || cur.length)) {
            if (chunk) {
              const w = p.font.widthOfTextAtSize(chunk, p.size);
              cur.push({ ...p, text: chunk, width: w });
              curW += w;
            }
            pushLine(false);
            chunk = ch;
          } else chunk += ch;
        }
        if (chunk) {
          const w = p.font.widthOfTextAtSize(chunk, p.size);
          cur.push({ ...p, text: chunk, width: w });
          curW += w;
        }
        continue;
      }
      cur.push(p);
      curW += p.width;
    }
    pushLine(true);

    const spaceAfterPt = block.spaceAfterPx !== undefined ? block.spaceAfterPx * 0.75 : block.heading ? baseSize * 0.35 : 6;
    return {
      type: "text",
      lines,
      align: block.align,
      indent,
      marker,
      quote: !!block.quote,
      spaceBefore: block.heading ? baseSize * 0.6 : 0,
      spaceAfter: spaceAfterPt,
      heading: !!block.heading,
    };
  }

  async layoutImage(block: ImageBlock, width: number): Promise<LaidImage> {
    const wPt = block.width * 0.75;
    const hPt = block.height * 0.75;
    const scale = Math.min(1, width / (wPt || width));
    const w = Math.max(1, wPt * scale);
    const h = Math.max(1, hPt * scale);
    const align = block.align ?? "left";
    const x = align === "center" ? (width - w) / 2 : align === "right" || align === "float-right" ? width - w : 0;
    return { type: "img", dataUrl: block.dataUrl, w, h, x, spaceAfter: 10 };
  }

  itemHeight(it: Item): number {
    if (it.type === "img") return it.h + it.spaceAfter;
    return it.spaceBefore + it.lines.reduce((a, l) => a + l.height, 0) + it.spaceAfter;
  }

  // ─── Menggambar ───
  addLink(x: number, y: number, w: number, h: number, url: string) {
    try {
      const ctx = this.doc.context;
      const ref = ctx.register(ctx.obj({ Type: "Annot", Subtype: "Link", Rect: [x, y, x + w, y + h], Border: [0, 0, 0], A: { Type: "Action", S: "URI", URI: PDFString.of(url) } }));
      this.page.node.addAnnot(ref);
    } catch {
      // tautan opsional — kegagalan tidak boleh menggagalkan ekspor
    }
  }

  async drawMarker(it: LaidText, x: number, yTop: number, line: LaidLine) {
    if (!it.marker) return;
    const size = Math.min(line.maxSize, BODY_PT);
    const picked = await this.fonts.pick(it.marker, "sans", false, false);
    const w = picked.font.widthOfTextAtSize(picked.text, size);
    this.page.drawText(picked.text, { x: x + it.indent - 6 - w, y: yTop - line.maxSize * 0.98 - (line.height - line.maxSize * LINE_FACTOR) / 2, size, font: picked.font, color: rgb(0.3, 0.3, 0.3) });
  }

  drawLine(it: LaidText, line: LaidLine, x0: number, yTop: number, width: number, isFirst: boolean) {
    const page = this.page;
    const extra = (line.height - line.maxSize * LINE_FACTOR) / 2;
    const baseY = yTop - extra - line.maxSize * 0.98;
    const inner = width - it.indent;
    let x = x0 + it.indent;
    let gap = 0;
    if (it.align === "center") x += (inner - line.width) / 2;
    else if (it.align === "right") x += inner - line.width;
    else if (it.align === "justify" && !line.last) {
      const spaces = line.pieces.filter((p) => p.space).length;
      if (spaces > 0) gap = Math.max(0, (inner - line.width) / spaces);
    }
    if (it.quote && isFirst) {
      // batang kiri kutipan digambar per baris agar tersambung antar-halaman
    }
    for (const p of line.pieces) {
      const w = p.width + (p.space ? gap : 0);
      const yOff = p.run.sub ? -p.size * 0.25 : p.run.sup ? p.size * 0.35 : 0;
      if (p.run.highlight && !p.space) page.drawRectangle({ x, y: baseY - p.size * 0.22, width: w, height: p.size * 1.15, color: hexToColor(p.run.highlight), opacity: 0.45 });
      if (!p.space) {
        const color = p.run.link ? rgb(0.02, 0.36, 0.75) : hexToColor(p.color);
        page.drawText(p.text, { x, y: baseY + yOff, size: p.size, font: p.font, color });
        if (p.run.underline || p.run.link) page.drawLine({ start: { x, y: baseY - 1.2 }, end: { x: x + w, y: baseY - 1.2 }, thickness: 0.7, color });
        if (p.run.strike) page.drawLine({ start: { x, y: baseY + p.size * 0.32 }, end: { x: x + w, y: baseY + p.size * 0.32 }, thickness: 0.7, color });
        if (p.run.link) this.addLink(x, baseY - 2, w, p.size * 1.2, p.run.link);
      } else if (p.run.highlight) {
        page.drawRectangle({ x, y: baseY - p.size * 0.22, width: w, height: p.size * 1.15, color: hexToColor(p.run.highlight), opacity: 0.45 });
      }
      x += w;
    }
    if (it.quote) {
      page.drawRectangle({ x: x0 + it.indent - 10, y: yTop - line.height, width: 2, height: line.height, color: rgb(0.58, 0.64, 0.72) });
    }
  }

  async drawImage(it: LaidImage, x0: number, yTop: number) {
    try {
      const { bytes, png } = await toEmbeddable(it.dataUrl);
      const img = png ? await this.doc.embedPng(bytes) : await this.doc.embedJpg(bytes);
      this.page.drawImage(img, { x: x0 + it.x, y: yTop - it.h, width: it.w, height: it.h });
    } catch {
      // gambar rusak — dilewati
    }
  }

  /** Menggambar satu item utuh pada posisi tetap (dipakai di dalam sel tabel). */
  async drawItemAt(it: Item, x0: number, yTop: number, width: number) {
    if (it.type === "img") {
      await this.drawImage(it, x0, yTop);
      return;
    }
    let y = yTop - it.spaceBefore;
    for (let i = 0; i < it.lines.length; i++) {
      if (i === 0) await this.drawMarker(it, x0, y, it.lines[i]);
      this.drawLine(it, it.lines[i], x0, y, width, i === 0);
      y -= it.lines[i].height;
    }
  }

  // ─── Aliran utama ───
  markerFor(block: TextBlock): string | undefined {
    if (!block.listType) {
      this.counters = [];
      this.inList = false;
      return undefined;
    }
    const level = block.listLevel ?? 0;
    if (block.listType === "bullet") {
      this.counters.length = level; // daftar bernomor yang lebih dalam berakhir
      return level % 2 === 0 ? "•" : "–";
    }
    while (this.counters.length <= level) this.counters.push(0);
    this.counters.length = level + 1;
    this.counters[level] += 1;
    const n = this.counters[level];
    if (level % 3 === 1) return `${String.fromCharCode(96 + ((n - 1) % 26) + 1)}.`;
    if (level % 3 === 2) return `${toRoman(n)}.`;
    return `${n}.`;
  }

  async flowText(it: LaidText) {
    const x0 = this.m.left;
    // Judul tidak boleh sendirian di dasar halaman.
    if (!this.hasAuto && it.heading && !this.atTop && this.y - (it.spaceBefore + it.lines[0].height + 48) < this.bottom) this.newPage();
    if (!this.atTop) this.y -= it.spaceBefore;
    for (let i = 0; i < it.lines.length; i++) {
      const line = it.lines[i];
      if (line.breakBefore && !this.atTop) this.newPage();
      if (this.y - line.height < this.bottom - this.slack && !this.atTop) this.newPage();
      if (i === 0) await this.drawMarker(it, x0, this.y, line);
      this.drawLine(it, line, x0, this.y, this.contentW, i === 0);
      this.y -= line.height;
      this.atTop = false;
    }
    this.y -= it.spaceAfter;
  }

  async flowImage(it: LaidImage) {
    if (this.y - it.h < this.bottom && !this.atTop) this.newPage();
    await this.drawImage(it, this.m.left, this.y);
    this.y -= it.h + it.spaceAfter;
    this.atTop = false;
  }

  async layoutCell(blocks: BlockModel[], width: number): Promise<Item[]> {
    const items: Item[] = [];
    const saveC = this.counters;
    this.counters = [];
    for (const b of blocks) {
      if (b.kind === "image") items.push(await this.layoutImage(b, width));
      else items.push(await this.layoutText(b, width, this.markerFor(b)));
    }
    this.counters = saveC;
    // spasi terakhir di sel tidak perlu
    const last = items[items.length - 1];
    if (last) last.spaceAfter = Math.min(last.spaceAfter, 2);
    return items;
  }

  async flowTable(t: TableBlockModel) {
    const maxCols = Math.max(1, ...t.rows.map((r) => r.reduce((a, c) => a + Math.max(1, c.colSpan ?? 1), 0)));
    const fr = t.colWidths && t.colWidths.length === maxCols ? t.colWidths : Array.from({ length: maxCols }, () => 1 / maxCols);
    const colW = fr.map((f) => f * this.contentW);
    const colX: number[] = [];
    colW.reduce((acc, w, i) => ((colX[i] = acc), acc + w), 0);
    const PAD = 5;
    const border = rgb(0.58, 0.64, 0.72);
    const headerRow = t.rows[0]?.every((c) => c.header) ? 0 : -1;
    const occupied = new Array(maxCols).fill(0);

    interface Placed { col: number; span: number; w: number; items: Item[]; h: number; bg?: string; header: boolean }
    const prepared: { cells: Placed[]; h: number }[] = [];
    for (const row of t.rows) {
      const cells: Placed[] = [];
      let col = 0;
      for (const c of row) {
        while (col < maxCols && occupied[col] > 0) col++;
        if (col >= maxCols) break;
        const span = Math.min(Math.max(1, c.colSpan ?? 1), maxCols - col);
        const w = colW.slice(col, col + span).reduce((a, b) => a + b, 0);
        const blocks = c.header ? c.blocks.map((b) => (b.kind === "text" ? { ...b, runs: b.runs.map((r) => ({ ...r, bold: true })) } : b)) : c.blocks;
        const items = await this.layoutCell(blocks, Math.max(20, w - PAD * 2));
        const h = items.reduce((a, it) => a + this.itemHeight(it), 0) + PAD * 2;
        cells.push({ col, span, w, items, h, bg: c.bg, header: !!c.header });
        if ((c.rowSpan ?? 1) > 1) for (let k = 0; k < span; k++) occupied[col + k] = (c.rowSpan ?? 1);
        col += span;
      }
      for (let k = 0; k < maxCols; k++) if (occupied[k] > 0 && !cells.some((c) => k >= c.col && k < c.col + c.span)) occupied[k]--;
      // sel dengan rowSpan>1 baru dikurangi pada baris berikutnya
      for (const c of cells) if ((c.col >= 0) && false) void c;
      prepared.push({ cells, h: Math.max(18, ...cells.map((c) => c.h)) });
      for (let k = 0; k < maxCols; k++) if (occupied[k] > 0 && cells.some((c) => k >= c.col && k < c.col + c.span)) occupied[k] = Math.max(0, occupied[k] - 1) || 0;
    }

    const drawRow = async (pr: { cells: Placed[]; h: number }) => {
      for (const c of pr.cells) {
        const x = this.m.left + colX[c.col];
        const fill = c.bg ? hexToColor(c.bg) : c.header ? rgb(0.945, 0.961, 0.976) : undefined;
        this.page.drawRectangle({ x, y: this.y - pr.h, width: c.w, height: pr.h, color: fill, borderColor: border, borderWidth: 0.5 });
        let cy = this.y - PAD;
        for (const it of c.items) {
          await this.drawItemAt(it, x + PAD, cy, c.w - PAD * 2);
          cy -= this.itemHeight(it);
        }
      }
      this.y -= pr.h;
    };

    if (!this.atTop) this.y -= 2;
    for (let ri = 0; ri < prepared.length; ri++) {
      const pr = prepared[ri];
      const forced = !!t.rowBreaks?.includes(ri) && ri > 0 && !this.atTop;
      if (forced || (this.y - pr.h < this.bottom - this.slack && !this.atTop)) {
        this.newPage();
        if (headerRow === 0 && ri > 0) await drawRow(prepared[0]);
      }
      await drawRow(pr);
      this.atTop = false;
    }
    this.y -= 10;
  }

  async stampHeadersFooters(label: { page: string; of: string }) {
    const total = this.doc.getPageCount();
    const s = this.setup;
    const color = rgb(0.39, 0.45, 0.55);
    const size = 9;
    const draw = async (text: string, align: "left" | "center" | "right", baseY: number, page: PDFPage) => {
      if (!text) return;
      const picked = await this.fonts.pick(text, "sans", false, false);
      const w = picked.font.widthOfTextAtSize(picked.text, size);
      const x = align === "center" ? (this.pw - w) / 2 : align === "right" ? this.pw - this.m.right - w : this.m.left;
      page.drawText(picked.text, { x, y: baseY, size, font: picked.font, color });
    };
    for (let i = 0; i < total; i++) {
      const page = this.doc.getPage(i);
      if (s.header.trim()) await draw(fillPageTokens(s.header, i + 1, total), "left", this.ph - Math.max(14, this.m.top * 0.5) - size * 0.4, page);
      const base = Math.max(12, this.m.bottom * 0.5);
      const num = pageNumberText(s.pageNumbers, i + 1, total, label);
      const ft = s.footer.trim() ? fillPageTokens(s.footer, i + 1, total) : "";
      if (ft && num) {
        await draw(ft, "left", base + 8, page);
        await draw(num, s.pageNumberAlign, base - 4, page);
      } else if (ft) await draw(ft, "left", base, page);
      else if (num) await draw(num, s.pageNumberAlign, base, page);
    }
  }
}

function toRoman(n: number): string {
  const map: [number, string][] = [[1000, "m"], [900, "cm"], [500, "d"], [400, "cd"], [100, "c"], [90, "xc"], [50, "l"], [40, "xl"], [10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"]];
  let out = "";
  for (const [v, s] of map) while (n >= v) { out += s; n -= v; }
  return out;
}

/** Builds a .pdf Blob from the parsed block model of the Doc Studio editor. */
export async function exportPdfFromBlocks(blocks: DocBlock[], title: string, opts: PdfExportOptions = {}): Promise<Blob> {
  const eng = new Engine(opts.page ?? DEFAULT_PAGE_SETUP);
  eng.doc = await PDFDocument.create();
  eng.doc.setTitle(title);
  eng.fonts = new PdfFonts(eng.doc);
  eng.hasAuto = blocks.some((b) => (b.kind === "pagebreak" && b.auto) || (b.kind === "table" && !!b.rowBreaks?.length) || (b.kind === "text" && b.runs.some((r) => r.pageBreak)));
  eng.newPage();

  for (const block of blocks) {
    if (block.kind === "pagebreak") {
      if (!eng.atTop) eng.newPage();
      continue;
    }
    if (block.kind === "hr") {
      if (eng.y - 16 < eng.bottom && !eng.atTop) eng.newPage();
      eng.y -= 6;
      eng.page.drawLine({ start: { x: eng.m.left, y: eng.y }, end: { x: eng.m.left + eng.contentW, y: eng.y }, thickness: 0.8, color: rgb(0.58, 0.64, 0.72) });
      eng.y -= 10;
      eng.atTop = false;
      eng.counters = [];
      continue;
    }
    if (block.kind === "table") {
      await eng.flowTable(block);
      eng.counters = [];
      continue;
    }
    if (block.kind === "image") {
      await eng.flowImage(await eng.layoutImage(block, eng.contentW));
      continue;
    }
    const marker = eng.markerFor(block);
    const laid = await eng.layoutText(block, eng.contentW, marker);
    // paragraf kosong = satu baris kosong
    await eng.flowText(laid);
  }

  await eng.stampHeadersFooters({ page: tr("Halaman"), of: tr("dari") });
  if (opts.branding !== false) await stampGamatoBranding(eng.doc);
  if (opts.report) opts.report.replaced = eng.fonts.replacedTotal;
  const bytes = await eng.doc.save();
  return new Blob([new Uint8Array(bytes)], { type: "application/pdf" });
}
