// Ekspor stempel ringan: PNG/JPG/WEBP ber-DPI dan SVG vektor. Bagian PDF ada di exportPdf.ts (dimuat saat dipakai).
import { canvasToBlob } from "@/lib/canvas";
import { outputSizeMm, processedImage, renderStamp, type Images } from "./render";
import { contoursToPath, traceContours } from "./vector";
import type { StampDesign } from "./model";

export interface OutputOptions { mirror?: boolean; black?: boolean }
export type RasterFormat = "png" | "jpeg" | "webp";
export const MAX_SIDE = 5000;

/** DPI efektif setelah dibatasi agar kanvas tidak melewati batas perangkat. */
export function effectiveDpi(d: StampDesign, dpi: number) {
  const size = outputSizeMm(d);
  return Math.min(dpi, Math.floor((MAX_SIDE / Math.max(size.w, size.h)) * 25.4));
}

function transformCanvas(src: HTMLCanvasElement, o: OutputOptions, background?: string): HTMLCanvasElement {
  const out = document.createElement("canvas");
  out.width = src.width;
  out.height = src.height;
  const c = out.getContext("2d", { willReadFrequently: true })!;
  if (o.mirror) { c.translate(out.width, 0); c.scale(-1, 1); }
  c.drawImage(src, 0, 0);
  c.setTransform(1, 0, 0, 1, 0, 0);
  if (o.black) { c.globalCompositeOperation = "source-in"; c.fillStyle = "#000"; c.fillRect(0, 0, out.width, out.height); }
  if (background) { c.globalCompositeOperation = "destination-over"; c.fillStyle = background; c.fillRect(0, 0, out.width, out.height); }
  return out;
}

export function renderOutput(d: StampDesign, images: Images, dpi: number, o: OutputOptions = {}, background?: string) {
  return transformCanvas(renderStamp(d, images, effectiveDpi(d, dpi) / 25.4), o, background);
}

// ─── DPI di dalam PNG (chunk pHYs) ─────────────────────────────────────────
let crcTable: Uint32Array | null = null;
function crc32(bytes: Uint8Array) {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcTable[n] = c >>> 0; }
  }
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = crcTable[(c ^ bytes[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function pngWithDpi(png: Uint8Array, dpi: number): Uint8Array {
  const chunk = new Uint8Array(21);
  const v = new DataView(chunk.buffer);
  v.setUint32(0, 9);
  chunk.set([0x70, 0x48, 0x59, 0x73], 4); // "pHYs"
  const ppm = Math.round(dpi / 0.0254);
  v.setUint32(8, ppm);
  v.setUint32(12, ppm);
  chunk[16] = 1;
  v.setUint32(17, crc32(chunk.subarray(4, 17)));
  const out = new Uint8Array(png.length + 21);
  out.set(png.subarray(0, 33)); // tanda tangan + IHDR
  out.set(chunk, 33);
  out.set(png.subarray(33), 54);
  return out;
}

export async function exportRaster(d: StampDesign, images: Images, format: RasterFormat, dpi: number, o: OutputOptions = {}): Promise<Blob> {
  const canvas = renderOutput(d, images, dpi, o, format === "jpeg" ? "#ffffff" : undefined);
  const blob = await canvasToBlob(canvas, `image/${format}`, 0.95);
  if (format !== "png") return blob;
  return new Blob([pngWithDpi(new Uint8Array(await blob.arrayBuffer()), effectiveDpi(d, dpi)) as BlobPart], { type: "image/png" });
}

// ─── Vektor ────────────────────────────────────────────────────────────────
/** True bila ada foto berwarna asli — tidak bisa jadi vektor satu warna, ditanam sebagai bitmap. */
export function needsRaster(d: StampDesign, images: Images) {
  return d.layers.some((l) => l.visible && l.type === "image" && images[l.asset] && processedImage(images[l.asset], l.ink).mode === "original");
}

interface VectorData { width: number; height: number; paths: { color: string; d: string }[]; opacity: number }

export const rgbOf = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

export function vectorize(d: StampDesign, images: Images, o: OutputOptions = {}): VectorData {
  const size = outputSizeMm(d);
  const s = Math.min(32, 2400 / Math.max(size.w, size.h));
  const canvas = transformCanvas(renderStamp(d, images, s), o);
  const { width, height } = canvas;
  const data = canvas.getContext("2d")!.getImageData(0, 0, width, height).data;
  const colors = o.black ? ["#000000"] : [...new Set(d.layers.filter((l) => l.visible && !l.knockout).map((l) => (l.color || d.color).toLowerCase()))];
  const rgbs = colors.map(rgbOf);
  const masks = colors.map(() => new Uint8ClampedArray(width * height));
  const gain = 100 / Math.max(10, d.effects.opacity);
  for (let j = 0, i = 0; j < width * height; j++, i += 4) {
    if (!data[i + 3]) continue;
    let best = 0, bd = Infinity;
    for (let k = 0; rgbs.length > 1 && k < rgbs.length; k++) {
      const q = rgbs[k], dist = (data[i] - q[0]) ** 2 + (data[i + 1] - q[1]) ** 2 + (data[i + 2] - q[2]) ** 2;
      if (dist < bd) { bd = dist; best = k; }
    }
    if (masks[best]) masks[best][j] = data[i + 3] * gain;
  }
  const paths = colors.map((color, k) => ({ color, d: contoursToPath(traceContours(masks[k], width, height)) })).filter((p) => p.d);
  return { width, height, paths, opacity: Math.min(1, d.effects.opacity / 100) };
}

export function buildSvg(d: StampDesign, images: Images, o: OutputOptions = {}): string {
  const size = outputSizeMm(d);
  const mm = (n: number) => `${Math.round(n * 100) / 100}mm`;
  const head = (w: number, h: number) => `<svg xmlns="http://www.w3.org/2000/svg" width="${mm(size.w)}" height="${mm(size.h)}" viewBox="0 0 ${w} ${h}">`;
  if (needsRaster(d, images)) {
    const c = renderOutput(d, images, 600, o);
    return `${head(c.width, c.height)}<image href="${c.toDataURL("image/png")}" width="${c.width}" height="${c.height}"/></svg>`;
  }
  const v = vectorize(d, images, o);
  const op = v.opacity < 1 ? ` fill-opacity="${v.opacity}"` : "";
  return `${head(v.width, v.height)}${v.paths.map((p) => `<path fill="${p.color}"${op} d="${p.d}"/>`).join("")}</svg>`;
}

export interface SheetOptions { copies: number; gapMm: number; marginMm: number; cutMarks: boolean }

export function sheetLayout(d: StampDesign, o: SheetOptions) {
  const size = outputSizeMm(d);
  const fit = (page: number, item: number) => Math.max(0, Math.floor((page - o.marginMm * 2 + o.gapMm) / (item + o.gapMm)));
  const cols = fit(210, size.w), rows = fit(297, size.h);
  const perPage = cols * rows;
  return { cols, rows, perPage, pages: perPage ? Math.ceil(o.copies / perPage) : 0, size };
}
