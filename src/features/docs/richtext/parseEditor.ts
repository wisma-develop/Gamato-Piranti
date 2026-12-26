// Walks the contentEditable DOM tree produced by the Doc Studio rich text
// editor into a small, serializable block/run model that both the .docx
// and .pdf exporters (and, in principle, any future exporter) can consume
// without needing to touch the DOM again.

export type Align = "left" | "center" | "right" | "justify";
export type ImageAlign = "left" | "center" | "right" | "float-left" | "float-right";

export interface RunModel {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  color?: string; // hex, e.g. "#0f172a"
  highlight?: string; // hex background color
  fontSizePx?: number;
  /** nama font CSS pertama, mis. "Georgia" / "Times New Roman" */
  fontFamily?: string;
  /** penanda pemisah halaman otomatis (dari paginasi editor) — bukan teks */
  pageBreak?: boolean;
  sub?: boolean;
  sup?: boolean;
  link?: string;
}

export type HeadingLevel = 1 | 2 | 3 | 4 | 5 | 6;

export type BlockModel =
  | {
      kind: "text";
      listType?: "bullet" | "number";
      /** kedalaman daftar bersarang (0 = tingkat pertama) */
      listLevel?: number;
      align: Align;
      runs: RunModel[];
      lineHeight?: number;
      spaceAfterPx?: number;
      heading?: HeadingLevel;
      quote?: boolean;
      /** indentasi kiri (px CSS) */
      indentPx?: number;
    }
  | { kind: "image"; dataUrl: string; width: number; height: number; align?: ImageAlign };

export interface TableCellModel {
  blocks: BlockModel[];
  header?: boolean;
  bg?: string;
  colSpan?: number;
  rowSpan?: number;
}
export interface TableBlockModel {
  kind: "table";
  rows: TableCellModel[][];
  /** pecahan lebar kolom (jumlah = 1) bila diketahui */
  colWidths?: number[];
  /** indeks baris yang diawali pemisah halaman otomatis (dari paginasi editor) */
  rowBreaks?: number[];
}
/** Superset dari BlockModel — dipakai Doc Studio (tabel, garis pemisah, pemisah halaman). */
export type DocBlock = BlockModel | TableBlockModel | { kind: "hr" } | { kind: "pagebreak"; auto?: boolean };

function rgbStringToHex(input: string): string | undefined {
  const m = input.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (m) {
    const toHex = (n: string) => parseInt(n, 10).toString(16).padStart(2, "0");
    return `#${toHex(m[1])}${toHex(m[2])}${toHex(m[3])}`;
  }
  if (input.startsWith("#")) return input;
  return undefined;
}

function getAlign(el: HTMLElement): Align {
  const inline = el.style?.textAlign;
  const computed = inline || (typeof window !== "undefined" ? window.getComputedStyle(el).textAlign : "");
  if (computed === "center") return "center";
  if (computed === "right") return "right";
  if (computed === "justify") return "justify";
  return "left";
}

function getSpacing(el: HTMLElement): { lineHeight?: number; spaceAfterPx?: number } {
  const result: { lineHeight?: number; spaceAfterPx?: number } = {};
  const lh = el.style?.lineHeight;
  if (lh) {
    const n = parseFloat(lh);
    if (Number.isFinite(n) && n > 0) result.lineHeight = n;
  }
  const mb = el.style?.marginBottom;
  if (mb && mb.endsWith("px")) {
    const n = parseFloat(mb);
    if (Number.isFinite(n) && n >= 0) result.spaceAfterPx = n;
  }
  return result;
}

function getImageAlign(el: HTMLElement): ImageAlign | undefined {
  const attr = el.getAttribute("data-align");
  if (attr === "left" || attr === "center" || attr === "right" || attr === "float-left" || attr === "float-right") return attr;
  return undefined;
}

function getImageRotation(el: HTMLElement): number {
  const attr = el.getAttribute("data-rotate");
  const n = attr ? parseFloat(attr) : 0;
  return Number.isFinite(n) ? n : 0;
}

/**
 * Resolves what an <img> in the editor should export as: its DISPLAYED size
 * (what the user actually dragged/resized it to — NOT the raw pixel
 * resolution of the uploaded file, which is what naturalWidth/naturalHeight
 * report and was the source of "image comes out huge in the export" bugs),
 * with any rotation baked directly into a fresh bitmap so every exporter
 * can just draw it as a plain axis-aligned image.
 */
function resolveImageForExport(img: HTMLImageElement): { dataUrl: string; width: number; height: number } {
  // offsetWidth/offsetHeight reflect the element's own layout box, which
  // (unlike getBoundingClientRect) is NOT affected by a CSS `transform`
  // rotation — exactly the "size before rotation" we need here.
  const displayW = img.offsetWidth || img.naturalWidth || 300;
  const displayH = img.offsetHeight || img.naturalHeight || 200;
  const rotateDeg = getImageRotation(img);

  if (!rotateDeg) {
    return { dataUrl: img.src, width: displayW, height: displayH };
  }

  try {
    const rad = (rotateDeg * Math.PI) / 180;
    const cos = Math.abs(Math.cos(rad));
    const sin = Math.abs(Math.sin(rad));
    const boundW = Math.round(displayW * cos + displayH * sin);
    const boundH = Math.round(displayW * sin + displayH * cos);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, boundW);
    canvas.height = Math.max(1, boundH);
    const ctx = canvas.getContext("2d");
    if (!ctx) return { dataUrl: img.src, width: displayW, height: displayH };
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate(rad);
    ctx.drawImage(img, -displayW / 2, -displayH / 2, displayW, displayH);
    return { dataUrl: canvas.toDataURL("image/png"), width: canvas.width, height: canvas.height };
  } catch {
    // Cross-origin or otherwise tainted canvas — fall back to the
    // unrotated image rather than failing the whole export.
    return { dataUrl: img.src, width: displayW, height: displayH };
  }
}

interface StyleCtx {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  color?: string;
  highlight?: string;
  fontSizePx?: number;
  sub?: boolean;
  sup?: boolean;
  link?: string;
  fontFamily?: string;
}

function parseInline(
  node: Node,
  ctx: StyleCtx,
  runs: RunModel[],
  images: { dataUrl: string; width: number; height: number; align?: ImageAlign }[]
) {
  node.childNodes.forEach((child) => {
    if (child.nodeType === Node.TEXT_NODE) {
      const text = child.textContent || "";
      if (text) runs.push({ text, ...ctx });
      return;
    }
    if (child.nodeType !== Node.ELEMENT_NODE) return;
    const el = child as HTMLElement;
    const tag = el.tagName;

    if (el.hasAttribute("data-autobreak")) {
      runs.push({ text: "", pageBreak: true });
      return;
    }
    if (tag === "IMG") {
      const img = el as HTMLImageElement;
      const resolved = resolveImageForExport(img);
      images.push({ ...resolved, align: getImageAlign(img) });
      return;
    }
    if (tag === "BR") {
      runs.push({ text: "\n", ...ctx });
      return;
    }

    const next: StyleCtx = { ...ctx };
    if (tag === "B" || tag === "STRONG") next.bold = true;
    if (tag === "I" || tag === "EM") next.italic = true;
    if (tag === "U") next.underline = true;
    if (tag === "S" || tag === "STRIKE" || tag === "DEL") next.strike = true;
    if (tag === "SUB") next.sub = true;
    if (tag === "SUP") next.sup = true;
    if (tag === "A") next.link = el.getAttribute("href") || undefined;

    // execCommand doesn't always produce semantic tags (<b>/<i>/<u>/<s>) —
    // depending on the browser and the existing formatting under the
    // selection, it can just as easily wrap the text in a <span> with an
    // inline style instead. Checking tag name alone silently dropped bold/
    // italic/underline/strikethrough whenever that happened, so every style
    // property is checked too, independent of which element it lands on.
    const styleEl = el.style;
    if (styleEl) {
      const fw = styleEl.fontWeight;
      if (fw && (fw === "bold" || fw === "bolder" || parseInt(fw, 10) >= 600)) next.bold = true;
      if (styleEl.fontStyle === "italic" || styleEl.fontStyle === "oblique") next.italic = true;
      const decoLine = styleEl.textDecorationLine || styleEl.textDecoration || "";
      if (decoLine.includes("underline")) next.underline = true;
      if (decoLine.includes("line-through")) next.strike = true;
      if (styleEl.verticalAlign === "sub") next.sub = true;
      if (styleEl.verticalAlign === "super") next.sup = true;
    }

    if (el.style?.color) {
      const hex = rgbStringToHex(el.style.color);
      if (hex) next.color = hex;
    }
    if (el.style?.backgroundColor && el.style.backgroundColor !== "transparent") {
      const hex = rgbStringToHex(el.style.backgroundColor);
      if (hex) next.highlight = hex;
    }
    if (el.style?.fontSize?.endsWith("px")) {
      next.fontSizePx = parseFloat(el.style.fontSize);
    }
    if (tag === "FONT") {
      const c = el.getAttribute("color");
      if (c) next.color = c;
      const face = el.getAttribute("face");
      if (face) next.fontFamily = firstFontFamily(face);
    }
    if (el.style?.fontFamily) next.fontFamily = firstFontFamily(el.style.fontFamily);

    parseInline(el, next, runs, images);
  });
}

const BLOCK_TAGS = new Set(["P", "DIV", "UL", "OL", "LI", "TABLE", "H1", "H2", "H3", "H4", "H5", "H6", "BLOCKQUOTE", "HR", "PRE", "SECTION", "ARTICLE", "HEADER", "FOOTER", "FIGURE"]);

export function firstFontFamily(css: string): string | undefined {
  const first = css.split(",")[0]?.trim().replace(/^['"]|['"]$/g, "");
  if (!first) return undefined;
  const g = first.toLowerCase();
  if (g === "serif" || g === "sans-serif" || g === "monospace" || g === "system-ui" || g === "inherit") return undefined;
  return first;
}

function getIndentPx(el: HTMLElement): number | undefined {
  const raw = el.style?.marginLeft || el.style?.paddingLeft;
  if (!raw || !raw.endsWith("px")) return undefined;
  const n = parseFloat(raw);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : undefined;
}

type ImgInfo = { dataUrl: string; width: number; height: number; align?: ImageAlign };

function makeTextBlock(el: HTMLElement, extra: Partial<Extract<BlockModel, { kind: "text" }>> = {}, inheritCtx: StyleCtx = {}): { block: BlockModel | null; images: ImgInfo[] } {
  const runs: RunModel[] = [];
  const images: ImgInfo[] = [];
  // Elemen blok itu sendiri bisa membawa gaya (font, warna) — dibaca lewat parseInline pada pembungkus semu.
  const ctx: StyleCtx = { ...inheritCtx };
  if (el.style?.fontFamily) ctx.fontFamily = firstFontFamily(el.style.fontFamily);
  if (el.style?.color) {
    const hex = rgbStringToHex(el.style.color);
    if (hex) ctx.color = hex;
  }
  parseInline(el, ctx, runs, images);
  const hasText = runs.some((r) => r.text.replace(/\n/g, "").trim() !== "");
  const spacing = getSpacing(el);
  const indentPx = getIndentPx(el);
  const base = { kind: "text" as const, align: getAlign(el), ...spacing, ...(indentPx ? { indentPx } : {}), ...extra };
  // Paragraf kosong (<p><br></p>) tetap menjadi baris kosong — tetapi bukan bila hanya membungkus gambar.
  if (hasText) return { block: { ...base, runs }, images };
  if (!images.length) return { block: { ...base, runs: [{ text: "" }] }, images };
  return { block: null, images };
}

function pushTextBlock(blocks: BlockModel[], el: HTMLElement, extra: Partial<Extract<BlockModel, { kind: "text" }>> = {}) {
  const { block, images } = makeTextBlock(el, extra);
  if (block) blocks.push(block);
  images.forEach((img) => blocks.push({ kind: "image", ...img }));
}

function pushList(blocks: BlockModel[], list: HTMLElement, level: number) {
  const listType = list.tagName === "UL" ? "bullet" : "number";
  Array.from(list.children).forEach((li) => {
    if (li.hasAttribute("data-autobreak")) {
      (blocks as DocBlock[]).push({ kind: "pagebreak", auto: true });
      return;
    }
    if (li.tagName !== "LI") {
      if (li.tagName === "UL" || li.tagName === "OL") pushList(blocks, li as HTMLElement, level + 1);
      return;
    }
    // Isi item tanpa daftar bersarang; daftar bersarang diproses sendiri sebagai tingkat lebih dalam.
    const clone = li.cloneNode(true) as HTMLElement;
    const nested: HTMLElement[] = [];
    Array.from(li.children).forEach((c) => {
      if (c.tagName === "UL" || c.tagName === "OL") nested.push(c as HTMLElement);
    });
    Array.from(clone.children).forEach((c) => {
      if (c.tagName === "UL" || c.tagName === "OL") c.remove();
    });
    // Chrome membungkus teks item dalam <p>/<div> pada kasus tertentu: aturannya tetap satu blok per item.
    const { block, images } = makeTextBlock(clone, { listType, listLevel: level });
    if (block) blocks.push(block);
    images.forEach((img) => blocks.push({ kind: "image", ...img }));
    nested.forEach((n) => pushList(blocks, n, level + 1));
  });
}

function cellBlocks(cell: HTMLElement): BlockModel[] {
  const out: BlockModel[] = [];
  walkBlocks(cell, out as DocBlock[], true);
  const only = out.filter((b): b is BlockModel => b.kind === "text" || b.kind === "image");
  return only.length ? only : [{ kind: "text", align: "left", runs: [{ text: "" }] }];
}

function parseTable(table: HTMLElement): TableBlockModel | null {
  const allTrs = Array.from(table.querySelectorAll("tr")).filter((tr) => tr.closest("table") === table);
  const trs = allTrs.filter((tr) => !tr.hasAttribute("data-autobreak"));
  if (!trs.length) return null;
  const rowBreaks: number[] = [];
  {
    let n = 0;
    allTrs.forEach((tr) => {
      if (tr.hasAttribute("data-autobreak")) rowBreaks.push(n);
      else n++;
    });
  }
  const rows: TableCellModel[][] = [];
  let firstRowCells: HTMLElement[] = [];
  trs.forEach((tr, ri) => {
    const cells: TableCellModel[] = [];
    const cellEls = Array.from(tr.children).filter((c) => c.tagName === "TD" || c.tagName === "TH") as HTMLElement[];
    if (ri === 0) firstRowCells = cellEls;
    cellEls.forEach((c) => {
      const bgRaw = c.style?.backgroundColor;
      const bg = bgRaw && bgRaw !== "transparent" ? rgbStringToHex(bgRaw) : undefined;
      const colSpan = parseInt(c.getAttribute("colspan") || "1", 10);
      const rowSpan = parseInt(c.getAttribute("rowspan") || "1", 10);
      cells.push({
        blocks: cellBlocks(c),
        header: c.tagName === "TH" || undefined,
        bg,
        ...(colSpan > 1 ? { colSpan } : {}),
        ...(rowSpan > 1 ? { rowSpan } : {}),
      });
    });
    if (cells.length) rows.push(cells);
  });
  if (!rows.length) return null;
  // Lebar kolom dari tata letak nyata (hanya bila baris pertama tanpa colspan).
  let colWidths: number[] | undefined;
  if (firstRowCells.length && firstRowCells.every((c) => !c.getAttribute("colspan") || c.getAttribute("colspan") === "1")) {
    const ws = firstRowCells.map((c) => c.getBoundingClientRect().width);
    const total = ws.reduce((a, b) => a + b, 0);
    if (total > 0 && ws.every((w) => w > 0)) colWidths = ws.map((w) => w / total);
  }
  return { kind: "table", rows, colWidths, ...(rowBreaks.length ? { rowBreaks } : {}) };
}

function walkBlocks(parent: HTMLElement, blocks: DocBlock[], inCell = false) {
  Array.from(parent.childNodes).forEach((node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent || "";
      if (text.trim()) blocks.push({ kind: "text", align: "left", runs: [{ text }] });
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const el = node as HTMLElement;
    const tag = el.tagName;

    if (el.hasAttribute("data-autobreak")) {
      if (!el.classList.contains("gp-pgend")) blocks.push({ kind: "pagebreak", auto: true });
      return;
    }
    if (el.hasAttribute("data-pagebreak")) {
      blocks.push({ kind: "pagebreak" });
      return;
    }
    if (tag === "UL" || tag === "OL") {
      pushList(blocks as BlockModel[], el, 0);
      return;
    }
    if (tag === "TABLE") {
      if (inCell) return; // tabel bersarang tidak didukung — dilewati agar tidak merusak ekspor
      const t = parseTable(el);
      if (t) blocks.push(t);
      return;
    }
    if (tag === "HR") {
      blocks.push({ kind: "hr" });
      return;
    }
    if (tag === "IMG") {
      const img = el as HTMLImageElement;
      const resolved = resolveImageForExport(img);
      blocks.push({ kind: "image", ...resolved, align: getImageAlign(img) });
      return;
    }
    if (tag === "BR") {
      blocks.push({ kind: "text", align: "left", runs: [{ text: "" }] });
      return;
    }
    if (/^H[1-6]$/.test(tag)) {
      pushTextBlock(blocks as BlockModel[], el, { heading: parseInt(tag[1], 10) as HeadingLevel });
      return;
    }
    if (tag === "BLOCKQUOTE") {
      // Isi blockquote boleh berisi blok anak (P) atau teks langsung.
      const hasBlockChild = Array.from(el.children).some((c) => BLOCK_TAGS.has(c.tagName));
      const indentPx = getIndentPx(el);
      if (hasBlockChild) {
        const inner: DocBlock[] = [];
        walkBlocks(el, inner, inCell);
        inner.forEach((b) => {
          if (b.kind === "text") blocks.push({ ...b, quote: true, indentPx: indentPx ?? b.indentPx });
          else blocks.push(b);
        });
      } else {
        pushTextBlock(blocks as BlockModel[], el, { quote: true });
      }
      return;
    }
    // DIV/SECTION dsb. yang membungkus blok lain → telusuri isinya
    if (tag !== "P" && Array.from(el.children).some((c) => BLOCK_TAGS.has(c.tagName))) {
      walkBlocks(el, blocks, inCell);
      return;
    }
    pushTextBlock(blocks as BlockModel[], el);
  });
}

/** Parser lengkap Doc Studio: heading, daftar bersarang, tabel, kutipan, garis, pemisah halaman, gambar. */
export function parseEditorDoc(root: HTMLElement): DocBlock[] {
  const blocks: DocBlock[] = [];
  walkBlocks(root, blocks);
  return blocks.length ? blocks : [{ kind: "text", align: "left", runs: [{ text: "" }] }];
}

/**
 * Versi lama (hanya paragraf + gambar) — dipertahankan untuk konsumen lain (Universal Converter, dsb.).
 * Tabel diratakan menjadi baris teks "sel | sel" agar isinya tidak hilang.
 */
export function parseEditor(root: HTMLElement): BlockModel[] {
  const out: BlockModel[] = [];
  for (const b of parseEditorDoc(root)) {
    if (b.kind === "text" || b.kind === "image") out.push(b);
    else if (b.kind === "table") {
      b.rows.forEach((row) => {
        const text = row.map((c) => c.blocks.map((x) => (x.kind === "text" ? x.runs.map((r) => r.text).join("") : "")).join(" ")).join(" | ");
        out.push({ kind: "text", align: "left", runs: [{ text }] });
      });
    }
  }
  return out.length ? out : [{ kind: "text", align: "left", runs: [{ text: "" }] }];
}

/** Flattens a parsed block model back into plain text (used by readers/exports that don't need formatting). */
export function blocksToPlainText(blocks: BlockModel[]): string {
  return blocks
    .map((b) => (b.kind === "text" ? b.runs.map((r) => r.text).join("") : ""))
    .join("\n");
}
