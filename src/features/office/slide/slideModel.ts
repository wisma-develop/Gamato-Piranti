import { tr } from "@/i18n";
// ─── Slide Studio — Data Model & Canvas Renderer ───────────────────────────
// Pure data-layer module. The editor renders slides as absolutely-positioned
// DOM elements (for easy click/drag/resize interaction); this module renders
// the *same* slide data onto an actual <canvas> at high resolution — used to
// rasterize slides for PDF/PNG export so exports are pixel-faithful to what
// was designed, without re-implementing PDF text layout.

export type SlideElementKind = "text" | "shape" | "image";
export type ShapeKind = "rect" | "ellipse" | "line";
export type TextAlign = "left" | "center" | "right";

interface ElementBase {
  id: string;
  x: number; // logical units (slide is SLIDE_WIDTH x SLIDE_HEIGHT logical units)
  y: number;
  width: number;
  height: number;
}

export interface TextElement extends ElementBase {
  kind: "text";
  text: string;
  fontSize: number;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  /** nama font (Arial, Georgia, …); kosong = Arial */
  fontFamily?: string;
  align?: TextAlign;
  color: string;
}

export interface ShapeElement extends ElementBase {
  kind: "shape";
  shape: ShapeKind;
  fill: string;
  stroke?: string;
  strokeWidth?: number;
}

export interface ImageElement extends ElementBase {
  kind: "image";
  src: string; // data URL
}

export type SlideElement = TextElement | ShapeElement | ImageElement;

export interface Slide {
  id: string;
  background: string;
  elements: SlideElement[];
  /** catatan pembicara (ikut ke .pptx) */
  notes?: string;
}

export interface Deck {
  title: string;
  slides: Slide[];
}

export const SLIDE_WIDTH = 960;
export const SLIDE_HEIGHT = 540;

let idCounter = 0;
export function newId(prefix: string): string {
  idCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${idCounter}`;
}

export function createEmptySlide(): Slide {
  return { id: newId("slide"), background: "#ffffff", elements: [] };
}

export function createTitleSlide(title: string, subtitle?: string): Slide {
  const slide = createEmptySlide();
  slide.elements.push({
    id: newId("el"),
    kind: "text",
    x: 80,
    y: 190,
    width: 800,
    height: 100,
    text: title,
    fontSize: 44,
    bold: true,
    align: "center",
    color: "#0f172a",
  });
  if (subtitle) {
    slide.elements.push({
      id: newId("el"),
      kind: "text",
      x: 120,
      y: 300,
      width: 720,
      height: 60,
      text: subtitle,
      fontSize: 22,
      align: "center",
      color: "#475569",
    });
  }
  return slide;
}

export function createEmptyDeck(): Deck {
  return { title: tr("Presentasi Baru"), slides: [createTitleSlide(tr("Judul Presentasi"), tr("Subjudul atau nama penulis"))] };
}

// ─── Canvas rendering (shared by live thumbnail preview + export) ────────

export const FONT_FAMILIES = ["Arial", "Georgia", "Times New Roman", "Verdana", "Trebuchet MS", "Courier New"] as const;
export function fontStack(family?: string): string {
  const f = family && (FONT_FAMILIES as readonly string[]).includes(family) ? family : "Arial";
  const generic = f === "Georgia" || f === "Times New Roman" ? "serif" : f === "Courier New" ? "monospace" : "sans-serif";
  return `"${f}", ${generic}`;
}

function wrapCanvasText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const paragraphs = text.split("\n");
  const lines: string[] = [];
  for (const para of paragraphs) {
    const words = para.split(/\s+/).filter(Boolean);
    if (!words.length) {
      lines.push("");
      continue;
    }
    let current = "";
    for (const w of words) {
      const test = current ? `${current} ${w}` : w;
      if (ctx.measureText(test).width > maxWidth && current) {
        lines.push(current);
        current = w;
      } else {
        current = test;
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

/**
 * Draw a slide onto a canvas 2D context that has already been scaled so
 * that 1 unit == 1 logical slide unit (i.e. caller sets canvas size to
 * SLIDE_WIDTH*scale x SLIDE_HEIGHT*scale and calls ctx.scale(scale, scale)
 * before invoking this).
 */
export function drawSlideOnCanvas(ctx: CanvasRenderingContext2D, slide: Slide, imageCache: Map<string, HTMLImageElement>) {
  ctx.fillStyle = slide.background || "#ffffff";
  ctx.fillRect(0, 0, SLIDE_WIDTH, SLIDE_HEIGHT);

  for (const el of slide.elements) {
    if (el.kind === "shape") {
      ctx.fillStyle = el.fill;
      ctx.strokeStyle = el.stroke || "transparent";
      ctx.lineWidth = el.strokeWidth ?? 0;
      if (el.shape === "rect") {
        ctx.fillRect(el.x, el.y, el.width, el.height);
        if (el.strokeWidth) ctx.strokeRect(el.x, el.y, el.width, el.height);
      } else if (el.shape === "ellipse") {
        ctx.beginPath();
        ctx.ellipse(el.x + el.width / 2, el.y + el.height / 2, el.width / 2, el.height / 2, 0, 0, Math.PI * 2);
        ctx.fill();
        if (el.strokeWidth) ctx.stroke();
      } else if (el.shape === "line") {
        ctx.beginPath();
        ctx.moveTo(el.x, el.y);
        ctx.lineTo(el.x + el.width, el.y + el.height);
        ctx.lineWidth = el.strokeWidth || 4;
        ctx.strokeStyle = el.fill;
        ctx.stroke();
      }
    } else if (el.kind === "image") {
      const img = imageCache.get(el.src);
      if (img && img.complete) {
        ctx.drawImage(img, el.x, el.y, el.width, el.height);
      } else {
        ctx.fillStyle = "#e2e8f0";
        ctx.fillRect(el.x, el.y, el.width, el.height);
      }
    } else if (el.kind === "text") {
      ctx.save();
      ctx.fillStyle = el.color;
      const weight = el.bold ? "bold" : "normal";
      const style = el.italic ? "italic" : "normal";
      ctx.font = `${style} ${weight} ${el.fontSize}px ${fontStack(el.fontFamily)}`;
      ctx.textBaseline = "top";
      const lineHeight = el.fontSize * 1.3;
      const lines = wrapCanvasText(ctx, el.text, el.width);
      const align = el.align ?? "left";
      ctx.textAlign = align;
      const drawX = align === "center" ? el.x + el.width / 2 : align === "right" ? el.x + el.width : el.x;
      lines.forEach((line, i) => {
        const ly = el.y + i * lineHeight;
        if (ly + lineHeight <= el.y + el.height + lineHeight) {
          ctx.fillText(line, drawX, ly);
          if (el.underline && line) {
            const w = ctx.measureText(line).width;
            const ux = align === "center" ? drawX - w / 2 : align === "right" ? drawX - w : drawX;
            ctx.fillRect(ux, ly + el.fontSize * 1.05, w, Math.max(1, el.fontSize / 16));
          }
        }
      });
      ctx.restore();
    }
  }
}

/** Preload every distinct image src used across the deck (data URLs resolve instantly but still need an Image object with known natural size). */
export async function preloadDeckImages(deck: Deck): Promise<Map<string, HTMLImageElement>> {
  const cache = new Map<string, HTMLImageElement>();
  const srcs = new Set<string>();
  for (const slide of deck.slides) {
    for (const el of slide.elements) {
      if (el.kind === "image") srcs.add(el.src);
    }
  }
  await Promise.all(
    Array.from(srcs).map(
      (src) =>
        new Promise<void>((resolve) => {
          const img = new Image();
          img.onload = () => {
            cache.set(src, img);
            resolve();
          };
          img.onerror = () => resolve();
          img.src = src;
        })
    )
  );
  return cache;
}

export async function renderSlideToCanvas(slide: Slide, imageCache: Map<string, HTMLImageElement>, scale = 2): Promise<HTMLCanvasElement> {
  const canvas = document.createElement("canvas");
  canvas.width = SLIDE_WIDTH * scale;
  canvas.height = SLIDE_HEIGHT * scale;
  const ctx = canvas.getContext("2d")!;
  ctx.scale(scale, scale);
  drawSlideOnCanvas(ctx, slide, imageCache);
  return canvas;
}

// ─── Layout & tema ──────────────────────────────────────────────────────────
export type LayoutKind = "title" | "titleContent" | "twoColumn" | "section" | "blank";

export function applyLayout(slide: Slide, kind: LayoutKind): Slide {
  const txt = (x: number, y: number, w: number, h: number, text: string, size: number, o: Partial<TextElement> = {}): TextElement => ({ id: newId("el"), kind: "text", x, y, width: w, height: h, text, fontSize: size, color: "#0f172a", ...o });
  const keep = slide.elements.filter((e) => e.kind !== "text" || e.text.trim() !== "" ? true : false);
  // elemen non-teks (gambar/bentuk) dipertahankan; teks lama diganti placeholder baru bila slide hanya berisi teks bawaan
  const base = kind === "blank" ? keep : keep.filter((e) => e.kind !== "text");
  let els: SlideElement[] = [];
  if (kind === "title") els = [txt(80, 190, 800, 100, tr("Judul Presentasi"), 44, { bold: true, align: "center" }), txt(120, 300, 720, 60, tr("Subjudul atau nama penulis"), 22, { align: "center", color: "#475569" })];
  else if (kind === "titleContent") els = [txt(60, 40, 840, 70, tr("Judul Slide"), 36, { bold: true }), txt(60, 140, 840, 340, "• " + tr("Poin pertama") + "\n• " + tr("Poin kedua") + "\n• " + tr("Poin ketiga"), 24, { color: "#334155" })];
  else if (kind === "twoColumn") els = [txt(60, 40, 840, 70, tr("Judul Slide"), 36, { bold: true }), txt(60, 140, 400, 340, "• " + tr("Kolom kiri"), 22, { color: "#334155" }), txt(500, 140, 400, 340, "• " + tr("Kolom kanan"), 22, { color: "#334155" })];
  else if (kind === "section") els = [txt(80, 210, 800, 90, tr("Judul Bagian"), 48, { bold: true }), txt(80, 310, 800, 50, tr("Keterangan singkat"), 22, { color: "#64748b" })];
  return { ...slide, elements: kind === "blank" ? base : [...base, ...els] };
}

export interface DeckTheme { id: string; label: string; bg: string; title: string; body: string }
export const DECK_THEMES: DeckTheme[] = [
  { id: "light", label: "Terang", bg: "#ffffff", title: "#0f172a", body: "#475569" },
  { id: "dark", label: "Gelap", bg: "#0f172a", title: "#f8fafc", body: "#cbd5e1" },
  { id: "ocean", label: "Biru Laut", bg: "#e0f2fe", title: "#0c4a6e", body: "#0369a1" },
  { id: "forest", label: "Hijau", bg: "#ecfdf5", title: "#064e3b", body: "#047857" },
  { id: "sand", label: "Krem", bg: "#fef7e6", title: "#78350f", body: "#92400e" },
];

/** Menerapkan tema ke seluruh slide: latar + warna teks (teks berukuran ≥32 dianggap judul). */
export function applyThemeToDeck(deck: Deck, theme: DeckTheme): Deck {
  return {
    ...deck,
    slides: deck.slides.map((s) => ({
      ...s,
      background: theme.bg,
      elements: s.elements.map((e) => (e.kind === "text" ? { ...e, color: e.fontSize >= 32 ? theme.title : theme.body } : e)),
    })),
  };
}
