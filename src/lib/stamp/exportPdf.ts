// Ekspor PDF & pembubuhan ke dokumen. Dipisah agar pdf-lib (besar) hanya diunduh saat dibutuhkan.
import { BlendMode, PDFDocument, degrees, popGraphicsState, pushGraphicsState, concatTransformationMatrix, rgb } from "pdf-lib";
import { pageGeo, visibleMatrix } from "@/lib/pdfKit/pageGeometry";
import { outputSizeMm, type Images } from "./render";
import { exportRaster, needsRaster, rgbOf, sheetLayout, vectorize, type OutputOptions, type SheetOptions } from "./export";
import type { StampDesign } from "./model";

const MM_PT = 72 / 25.4;

/** Menyiapkan fungsi gambar stempel (vektor bila bisa) untuk dipakai berulang di halaman PDF. */
async function stampDrawer(doc: PDFDocument, d: StampDesign, images: Images, o: OutputOptions) {
  const size = outputSizeMm(d);
  const w = size.w * MM_PT, h = size.h * MM_PT;
  if (needsRaster(d, images)) {
    const png = await doc.embedPng(await (await exportRaster(d, images, "png", 600, o)).arrayBuffer());
    return { w, h, draw: (page: import("pdf-lib").PDFPage, x: number, y: number) => page.drawImage(png, { x, y, width: w, height: h }) };
  }
  const v = vectorize(d, images, o);
  return {
    w, h,
    draw: (page: import("pdf-lib").PDFPage, x: number, y: number) => {
      for (const p of v.paths) {
        const [r, g, b] = rgbOf(p.color);
        page.drawSvgPath(p.d, { x, y: y + h, scale: w / v.width, color: rgb(r / 255, g / 255, b / 255), opacity: v.opacity, borderWidth: 0 });
      }
    },
  };
}

export async function buildPdf(d: StampDesign, images: Images, o: OutputOptions = {}): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(d.name);
  doc.setCreator("Gamato Piranti — Stempel Maker");
  const stamp = await stampDrawer(doc, d, images, o);
  stamp.draw(doc.addPage([stamp.w, stamp.h]), 0, 0);
  return doc.save();
}

export async function buildSheetPdf(d: StampDesign, images: Images, o: SheetOptions, out: OutputOptions = {}): Promise<Uint8Array> {
  const lay = sheetLayout(d, o);
  if (!lay.perPage) throw new Error("SHEET_TOO_SMALL");
  const doc = await PDFDocument.create();
  doc.setTitle(d.name);
  const stamp = await stampDrawer(doc, d, images, out);
  const gap = o.gapMm * MM_PT;
  const A4: [number, number] = [595.28, 841.89];
  const gridW = lay.cols * stamp.w + (lay.cols - 1) * gap;
  const left = (A4[0] - gridW) / 2, top = A4[1] - o.marginMm * MM_PT;
  let page = doc.addPage(A4);
  for (let i = 0; i < o.copies; i++) {
    const k = i % lay.perPage;
    if (i && !k) page = doc.addPage(A4);
    const x = left + (k % lay.cols) * (stamp.w + gap);
    const y = top - stamp.h - Math.floor(k / lay.cols) * (stamp.h + gap);
    stamp.draw(page, x, y);
    if (o.cutMarks) page.drawRectangle({ x, y, width: stamp.w, height: stamp.h, borderWidth: 0.25, borderColor: rgb(0.7, 0.7, 0.7), borderDashArray: [2, 3] });
  }
  return doc.save();
}

// ─── Bubuhkan ke dokumen ───────────────────────────────────────────────────
export interface Placement { id: string; page: number; cx: number; cy: number; widthMm: number; rotation: number; opacity: number; multiply: boolean }

/** Posisi (cx, cy) = pecahan halaman yang TERLIHAT, dari kiri-atas. */
export async function stampPdf(bytes: ArrayBuffer, placements: Placement[], stampPng: Uint8Array): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes);
  const png = await doc.embedPng(stampPng);
  const pages = doc.getPages();
  for (const p of placements) {
    const page = pages[p.page];
    if (!page) continue;
    const geo = pageGeo(page);
    const w = p.widthMm * MM_PT, h = (w * png.height) / png.width;
    const r = (-p.rotation * Math.PI) / 180; // searah jarum jam di layar = negatif di PDF
    const vx = p.cx * geo.vw, vy = (1 - p.cy) * geo.vh;
    page.pushOperators(pushGraphicsState(), concatTransformationMatrix(...visibleMatrix(geo)));
    page.drawImage(png, {
      x: vx - (w / 2) * Math.cos(r) + (h / 2) * Math.sin(r),
      y: vy - (w / 2) * Math.sin(r) - (h / 2) * Math.cos(r),
      width: w, height: h, rotate: degrees(-p.rotation), opacity: p.opacity,
      blendMode: p.multiply ? BlendMode.Multiply : BlendMode.Normal,
    });
    page.pushOperators(popGraphicsState());
  }
  return doc.save();
}
