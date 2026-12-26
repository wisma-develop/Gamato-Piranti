import {
  AlignmentType,
  BorderStyle,
  Document,
  ExternalHyperlink,
  Footer,
  Header,
  HeadingLevel,
  ImageRun,
  LevelFormat,
  Packer,
  PageBreak,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  UnderlineType,
  VerticalAlign,
  WidthType,
} from "docx";
import type { BlockModel, DocBlock, RunModel, Align, ImageAlign, TableBlockModel } from "./parseEditor";
import { DEFAULT_PAGE_SETUP, PAPER_PT, type PageSetup } from "./pageSetup";
import { tr } from "@/i18n";

const IMAGE_ALIGN_MAP: Partial<Record<ImageAlign, any>> = {
  left: AlignmentType.LEFT,
  center: AlignmentType.CENTER,
  right: AlignmentType.RIGHT,
  "float-left": AlignmentType.LEFT,
  "float-right": AlignmentType.RIGHT,
};


/** Converts a data: URL into raw bytes + a type docx's ImageRun understands. */
async function prepareImageForDocx(dataUrl: string): Promise<{ bytes: Uint8Array; type: "png" | "jpg" | "gif" | "bmp" }> {
  const mimeMatch = dataUrl.match(/^data:([^;]+);base64,/);
  const mime = mimeMatch?.[1] || "";
  const directType: "png" | "jpg" | "gif" | "bmp" | null =
    mime === "image/png" ? "png" : mime === "image/jpeg" ? "jpg" : mime === "image/gif" ? "gif" : mime === "image/bmp" ? "bmp" : null;

  if (directType) {
    const base64 = dataUrl.split(",")[1] || "";
    const bin = atob(base64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return { bytes, type: directType };
  }

  // Unsupported format for docx's ImageRun (e.g. webp) — re-encode to PNG via
  // canvas so the image still shows up correctly instead of being dropped.
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error(tr("Gagal memuat gambar untuk konversi.")));
    el.src = dataUrl;
  });
  const canvas = document.createElement("canvas");
  canvas.width = img.naturalWidth || img.width;
  canvas.height = img.naturalHeight || img.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error(tr("Canvas 2D context tidak tersedia."));
  ctx.drawImage(img, 0, 0);
  const pngDataUrl = canvas.toDataURL("image/png");
  const base64 = pngDataUrl.split(",")[1] || "";
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return { bytes, type: "png" };
}

/** CSS line-height multiplier (e.g. 1.5) -> docx's "twentieths of a point" line spacing unit. */
function lineHeightToDocxLine(multiplier?: number): number | undefined {
  if (!multiplier || multiplier <= 0) return undefined;
  return Math.round(multiplier * 240);
}

/** CSS pixels -> docx's "twentieths of a point" (twips), assuming 96dpi. */
function pxToTwips(px?: number): number | undefined {
  if (px === undefined || px < 0) return undefined;
  return Math.round(px * 15);
}

const ALIGN_MAP: Record<Align, any> = {
  left: AlignmentType.LEFT,
  center: AlignmentType.CENTER,
  right: AlignmentType.RIGHT,
  justify: AlignmentType.JUSTIFIED,
};

// docx's TextRun `highlight` prop only accepts a fixed palette of named
// colors (not arbitrary hex), so we snap the picked highlight color to the
// closest one in that palette.
const HIGHLIGHT_PALETTE: [string, string][] = [
  ["yellow", "#FFFF00"],
  ["green", "#00FF00"],
  ["cyan", "#00FFFF"],
  ["magenta", "#FF00FF"],
  ["blue", "#0000FF"],
  ["red", "#FF0000"],
  ["darkBlue", "#000080"],
  ["darkRed", "#800000"],
  ["darkGreen", "#008000"],
  ["darkYellow", "#808000"],
  ["darkGray", "#808080"],
  ["lightGray", "#C0C0C0"],
  ["black", "#000000"],
  ["white", "#FFFFFF"],
];

function hexDistance(a: string, b: string): number {
  const pa = [parseInt(a.slice(1, 3), 16), parseInt(a.slice(3, 5), 16), parseInt(a.slice(5, 7), 16)];
  const pb = [parseInt(b.slice(1, 3), 16), parseInt(b.slice(3, 5), 16), parseInt(b.slice(5, 7), 16)];
  return Math.sqrt(pa.reduce((sum, v, i) => sum + (v - pb[i]) ** 2, 0));
}

function nearestHighlightName(hex?: string): string | undefined {
  if (!hex) return undefined;
  let best = HIGHLIGHT_PALETTE[0][0];
  let bestDist = Infinity;
  for (const [name, value] of HIGHLIGHT_PALETTE) {
    const d = hexDistance(hex, value);
    if (d < bestDist) {
      bestDist = d;
      best = name;
    }
  }
  return best;
}

const HEADING_SIZE_PT: Record<number, number> = { 1: 22, 2: 18, 3: 15, 4: 13, 5: 12, 6: 11 };
const HEADING_LEVEL: Record<number, any> = {
  1: HeadingLevel.HEADING_1,
  2: HeadingLevel.HEADING_2,
  3: HeadingLevel.HEADING_3,
  4: HeadingLevel.HEADING_4,
  5: HeadingLevel.HEADING_5,
  6: HeadingLevel.HEADING_6,
};

interface RunDefaults {
  bold?: boolean;
  italic?: boolean;
  color?: string;
  sizePt?: number;
}

function buildRun(run: RunModel, d: RunDefaults = {}, linkStyle = false): TextRun {
  const size = run.fontSizePx ? Math.round(run.fontSizePx * 1.5) : d.sizePt ? Math.round(d.sizePt * 2) : undefined;
  const color = linkStyle ? "0563C1" : run.color ? run.color.replace("#", "") : d.color;
  return new TextRun({
    text: run.text,
    bold: run.bold || d.bold || undefined,
    italics: run.italic || d.italic || undefined,
    strike: run.strike,
    subScript: run.sub,
    superScript: run.sup,
    underline: run.underline || linkStyle ? { type: UnderlineType.SINGLE } : undefined,
    color,
    highlight: nearestHighlightName(run.highlight) as any,
    size,
    font: run.fontFamily ?? "Arial",
  });
}

function buildParagraphChildren(runs: RunModel[], d: RunDefaults = {}): (TextRun | ExternalHyperlink)[] {
  const children: (TextRun | ExternalHyperlink)[] = [];
  for (const run of runs) {
    if (run.text === "\n") {
      children.push(new TextRun({ break: 1 }));
      continue;
    }
    if (!run.text) continue;
    if (run.link) {
      children.push(new ExternalHyperlink({ link: run.link, children: [buildRun(run, d, true)] }));
    } else {
      children.push(buildRun(run, d));
    }
  }
  return children.length ? children : [new TextRun({ text: "" })];
}

const BORDER_GRAY = "94A3B8";

interface BuildState {
  /** instans penomoran saat ini — berganti setiap daftar bernomor baru dimulai */
  numInstance: number;
  inNumbered: boolean;
}

async function buildImageParagraph(block: Extract<BlockModel, { kind: "image" }>, maxWidthPx: number): Promise<Paragraph> {
  try {
    const { bytes, type } = await prepareImageForDocx(block.dataUrl);
    const scale = Math.min(1, maxWidthPx / (block.width || maxWidthPx));
    const width = Math.max(1, Math.round(block.width * scale));
    const height = Math.max(1, Math.round(block.height * scale));
    return new Paragraph({
      alignment: IMAGE_ALIGN_MAP[block.align ?? "left"] ?? AlignmentType.LEFT,
      children: [new ImageRun({ data: bytes, type, transformation: { width, height } })],
    });
  } catch {
    return new Paragraph({ children: [new TextRun({ text: tr("[Gambar tidak dapat disisipkan]"), italics: true, color: "94A3B8" })] });
  }
}

function buildTextParagraph(block: Extract<BlockModel, { kind: "text" }>, st: BuildState): Paragraph {
  const isNumbered = block.listType === "number";
  if (isNumbered && !st.inNumbered) st.numInstance += 1;
  st.inNumbered = isNumbered || (st.inNumbered && !!block.listType);

  const defaults: RunDefaults = {};
  if (block.heading) {
    defaults.bold = true;
    defaults.sizePt = HEADING_SIZE_PT[block.heading];
    defaults.color = "0F172A"; // tanpa ini Word memakai biru bawaan gaya "Heading"
  }
  if (block.quote) {
    defaults.italic = true;
    defaults.color = "475569";
  }
  const children = buildParagraphChildren(block.runs, defaults);
  const spacing: Record<string, any> = {};
  if (block.lineHeight) {
    spacing.line = lineHeightToDocxLine(block.lineHeight);
    spacing.lineRule = "auto";
  }
  if (block.spaceAfterPx !== undefined) spacing.after = pxToTwips(block.spaceAfterPx);
  if (block.heading) {
    spacing.before = spacing.before ?? 240;
    spacing.after = spacing.after ?? 120;
  }
  const indentLeft = (block.indentPx ? pxToTwips(block.indentPx) : 0) ?? 0;

  const common: Record<string, any> = {
    children,
    alignment: ALIGN_MAP[block.align],
    spacing: Object.keys(spacing).length ? spacing : undefined,
  };
  if (block.heading) common.heading = HEADING_LEVEL[block.heading];

  if (block.quote) {
    common.indent = { left: 720 + indentLeft };
    common.border = { left: { style: BorderStyle.SINGLE, size: 18, color: BORDER_GRAY, space: 10 } };
  } else if (indentLeft && !block.listType) {
    common.indent = { left: indentLeft };
  }

  const level = Math.min(8, block.listLevel ?? 0);
  if (block.listType === "bullet") {
    common.bullet = { level };
  } else if (isNumbered) {
    common.numbering = { reference: "gp-num", level, instance: st.numInstance };
  }
  return new Paragraph(common);
}

function colSpanOf(c: { colSpan?: number }) {
  return Math.max(1, c.colSpan ?? 1);
}

async function buildTable(t: TableBlockModel, contentTwips: number, contentPx: number): Promise<Table> {
  // Lebar kolom: dari tata letak editor bila ada, selain itu rata.
  const maxCols = Math.max(...t.rows.map((r) => r.reduce((a, c) => a + colSpanOf(c), 0)));
  const fractions = t.colWidths && t.colWidths.length === maxCols ? t.colWidths : Array.from({ length: maxCols }, () => 1 / maxCols);
  const colTwips = fractions.map((f) => Math.max(300, Math.round(f * contentTwips)));
  const border = { style: BorderStyle.SINGLE, size: 4, color: BORDER_GRAY };
  const borders = { top: border, bottom: border, left: border, right: border };

  const rows: TableRow[] = [];
  for (let ri = 0; ri < t.rows.length; ri++) {
    const row = t.rows[ri];
    const cells: TableCell[] = [];
    let col = 0;
    for (const cell of row) {
      const span = colSpanOf(cell);
      const widthTw = colTwips.slice(col, col + span).reduce((a, b) => a + b, 0) || colTwips[0];
      col += span;
      const st: BuildState = { numInstance: 1000 * (ri + 1) + col, inNumbered: false };
      const kids: Paragraph[] = [];
      for (const b of cell.blocks) {
        if (b.kind === "image") kids.push(await buildImageParagraph(b, Math.max(40, (widthTw / 15) - 12)));
        else {
          const p = buildTextParagraph(cell.header ? { ...b, runs: b.runs.map((r) => ({ ...r, bold: true })) } : b, st);
          kids.push(p);
        }
      }
      cells.push(
        new TableCell({
          children: kids.length ? kids : [new Paragraph({ children: [new TextRun({ text: "" })] })],
          width: { size: widthTw, type: WidthType.DXA },
          columnSpan: span > 1 ? span : undefined,
          borders,
          verticalAlign: VerticalAlign.TOP,
          margins: { top: 60, bottom: 60, left: 100, right: 100 },
          shading: cell.bg ? { type: ShadingType.CLEAR, color: "auto", fill: cell.bg.replace("#", "") } : cell.header ? { type: ShadingType.CLEAR, color: "auto", fill: "F1F5F9" } : undefined,
        })
      );
    }
    rows.push(new TableRow({ children: cells, tableHeader: ri === 0 && row.every((c) => c.header) ? true : undefined, cantSplit: true }));
  }
  void contentPx;
  return new Table({ rows, width: { size: colTwips.reduce((a, b) => a + b, 0), type: WidthType.DXA }, columnWidths: colTwips });
}

/** Teks header/footer dengan token {halaman}/{total} → field nomor halaman asli Word. */
function tokenRuns(text: string): TextRun[] {
  return text
    .split(/(\{(?:halaman|page|total|pages)\})/i)
    .filter((p) => p !== "")
    .map((p) =>
      /^\{(halaman|page)\}$/i.test(p)
        ? new TextRun({ children: [PageNumber.CURRENT], size: 18, color: "475569" })
        : /^\{(total|pages)\}$/i.test(p)
          ? new TextRun({ children: [PageNumber.TOTAL_PAGES], size: 18, color: "475569" })
          : new TextRun({ text: p, size: 18, color: "475569" })
    );
}

export interface DocxExportOptions {
  page?: PageSetup;
}

/** Builds a .docx Blob from the parsed block model of the Doc Studio editor. */
export async function exportDocxFromBlocks(blocks: DocBlock[], title: string, opts: DocxExportOptions = {}): Promise<Blob> {
  const page = opts.page ?? DEFAULT_PAGE_SETUP;
  const [pw, ph] = PAPER_PT[page.size];
  const wTw = Math.round(pw * 20);
  const hTw = Math.round(ph * 20);
  const mTw = (cm: number) => Math.round((cm / 2.54) * 1440);
  const margins = { top: mTw(page.margins.top), right: mTw(page.margins.right), bottom: mTw(page.margins.bottom), left: mTw(page.margins.left) };
  const landscape = page.orientation === "landscape";
  const contentTwips = Math.max(1440, (landscape ? hTw : wTw) - margins.left - margins.right);
  const contentPx = contentTwips / 15;

  const children: (Paragraph | Table)[] = [];
  const st: BuildState = { numInstance: 1, inNumbered: false };

  for (const block of blocks) {
    if (block.kind === "pagebreak") {
      if (block.auto) continue; // Word menata halaman sendiri; hanya pemisah manual yang dipertahankan
      children.push(new Paragraph({ children: [new PageBreak()] }));
      st.inNumbered = false;
      continue;
    }
    if (block.kind === "hr") {
      children.push(new Paragraph({ border: { bottom: { style: BorderStyle.SINGLE, size: 8, color: BORDER_GRAY, space: 1 } }, spacing: { before: 120, after: 120 }, children: [new TextRun({ text: "" })] }));
      st.inNumbered = false;
      continue;
    }
    if (block.kind === "table") {
      children.push(await buildTable(block, contentTwips, contentPx));
      // Word mensyaratkan paragraf setelah tabel agar tabel berurutan tidak menyatu.
      children.push(new Paragraph({ children: [new TextRun({ text: "" })], spacing: { after: 0 } }));
      st.inNumbered = false;
      continue;
    }
    if (block.kind === "image") {
      children.push(await buildImageParagraph(block, Math.min(contentPx, 900)));
      continue;
    }
    children.push(buildTextParagraph(block, st));
  }

  const levels = Array.from({ length: 9 }, (_, l) => ({
    level: l,
    format: [LevelFormat.DECIMAL, LevelFormat.LOWER_LETTER, LevelFormat.LOWER_ROMAN][l % 3],
    text: `%${l + 1}.`,
    alignment: AlignmentType.LEFT,
    style: { paragraph: { indent: { left: 720 + 360 * l, hanging: 360 } } },
  }));

  const footerChildren: TextRun[] = [];
  const pnAlign = page.pageNumberAlign === "left" ? AlignmentType.LEFT : page.pageNumberAlign === "right" ? AlignmentType.RIGHT : AlignmentType.CENTER;
  if (page.pageNumbers === "number") footerChildren.push(new TextRun({ children: [PageNumber.CURRENT], size: 18, color: "475569" }));
  if (page.pageNumbers === "of") footerChildren.push(new TextRun({ children: [tr("Halaman") + " ", PageNumber.CURRENT, " " + tr("dari") + " ", PageNumber.TOTAL_PAGES], size: 18, color: "475569" }));

  const footers: Paragraph[] = [];
  if (page.footer.trim()) footers.push(new Paragraph({ alignment: AlignmentType.LEFT, children: tokenRuns(page.footer) }));
  if (footerChildren.length) footers.push(new Paragraph({ alignment: pnAlign, children: footerChildren }));

  const headerPar = page.header.trim() ? [new Paragraph({ alignment: AlignmentType.LEFT, children: tokenRuns(page.header) })] : null;

  const doc = new Document({
    title,
    creator: "Gamato Piranti",
    // Dasar yang sama dengan editor & PDF: Arial 12 pt, leading 1,35, jarak paragraf 6 pt
    styles: {
      default: {
        document: {
          run: { font: "Arial", size: 24 },
          paragraph: { spacing: { after: 120, line: 324, lineRule: "auto" as any } },
        },
      },
    },
    numbering: { config: [{ reference: "gp-num", levels }] },
    sections: [
      {
        properties: {
          page: {
            size: { width: wTw, height: hTw, orientation: landscape ? ("landscape" as any) : ("portrait" as any) },
            margin: margins,
          },
        },
        headers: headerPar ? { default: new Header({ children: headerPar }) } : undefined,
        footers: footers.length ? { default: new Footer({ children: footers }) } : undefined,
        children: children.length ? children : [new Paragraph({ children: [new TextRun({ text: "" })] })],
      },
    ],
  });

  return Packer.toBlob(doc);
}
