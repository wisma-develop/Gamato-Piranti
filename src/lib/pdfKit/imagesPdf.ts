// Gambar → PDF: JPEG/PNG tanpa rotasi disematkan APA ADANYA (tanpa kehilangan kualitas); lainnya lewat canvas.
// Orientasi EXIF dihormati (pdf-lib mengabaikannya sehingga foto ponsel bisa tampil miring).
import { PDFDocument, PDFImage, rgb, pushGraphicsState, popGraphicsState, rectangle, clip, endPath } from "pdf-lib";
import { PAGE_SIZES } from "./textPdf";

export const IMAGE_EXTS = /\.(jpe?g|png|webp|gif|bmp|avif|svg)$/i;
export const isImageFile = (f: File) => f.type.startsWith("image/") || IMAGE_EXTS.test(f.name);

export interface ImgItem { id: string; file: File; rot: number }

export interface ImagesPdfOptions {
  /** "auto" = ukuran halaman mengikuti gambar */
  page: "auto" | keyof typeof PAGE_SIZES;
  orientation: "auto" | "portrait" | "landscape";
  marginMm: number;
  fit: "contain" | "cover" | "stretch";
  bg: string;
}

function exifOrientation(b: Uint8Array): number {
  if (b[0] !== 0xff || b[1] !== 0xd8) return 1;
  let p = 2;
  while (p + 4 < b.length) {
    if (b[p] !== 0xff) break;
    const mk = b[p + 1];
    const len = (b[p + 2] << 8) | b[p + 3];
    if (mk === 0xe1 && b[p + 4] === 0x45 && b[p + 5] === 0x78 && b[p + 6] === 0x69 && b[p + 7] === 0x66) {
      const t = p + 10; // awal TIFF header
      const le = b[t] === 0x49;
      const u16 = (o: number) => (le ? b[t + o] | (b[t + o + 1] << 8) : (b[t + o] << 8) | b[t + o + 1]);
      const u32 = (o: number) => (le ? (b[t + o] | (b[t + o + 1] << 8) | (b[t + o + 2] << 16) | (b[t + o + 3] << 24)) >>> 0 : ((b[t + o] << 24) | (b[t + o + 1] << 16) | (b[t + o + 2] << 8) | b[t + o + 3]) >>> 0);
      const ifd = u32(4);
      const n = u16(ifd);
      for (let i = 0; i < n; i++) {
        const e = ifd + 2 + i * 12;
        if (u16(e) === 0x0112) return u16(e + 8);
      }
      return 1;
    }
    if (mk === 0xda) break;
    p += 2 + len;
  }
  return 1;
}

const hex = (c: string) => {
  const m = c.replace("#", "").match(/^([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i);
  return m ? rgb(parseInt(m[1], 16) / 255, parseInt(m[2], 16) / 255, parseInt(m[3], 16) / 255) : rgb(1, 1, 1);
};

async function embed(doc: PDFDocument, item: ImgItem): Promise<{ img: PDFImage; w: number; h: number }> {
  const bytes = new Uint8Array(await item.file.arrayBuffer());
  const isJpg = bytes[0] === 0xff && bytes[1] === 0xd8;
  const isPng = bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  const rot = ((item.rot % 360) + 360) % 360;
  if (rot === 0 && isJpg && exifOrientation(bytes) === 1) {
    try { const img = await doc.embedJpg(bytes); return { img, w: img.width, h: img.height }; } catch { /* lanjut lewat canvas */ }
  }
  if (rot === 0 && isPng) {
    try { const img = await doc.embedPng(bytes); return { img, w: img.width, h: img.height }; } catch { /* lanjut lewat canvas */ }
  }
  // Jalur canvas: dekode (EXIF otomatis diterapkan peramban), putar, encode ulang.
  const bmp = await createImageBitmap(item.file);
  const sw = rot === 90 || rot === 270;
  const cv = document.createElement("canvas");
  cv.width = sw ? bmp.height : bmp.width;
  cv.height = sw ? bmp.width : bmp.height;
  const ctx = cv.getContext("2d")!;
  const keepAlpha = /png|gif|svg/.test(item.file.type) || /\.(png|gif|svg)$/i.test(item.file.name);
  if (!keepAlpha) { ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, cv.width, cv.height); }
  ctx.translate(cv.width / 2, cv.height / 2);
  ctx.rotate((rot * Math.PI) / 180);
  ctx.drawImage(bmp, -bmp.width / 2, -bmp.height / 2);
  bmp.close();
  const blob: Blob = await new Promise((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error("toBlob"))), keepAlpha ? "image/png" : "image/jpeg", 0.92));
  const out = new Uint8Array(await blob.arrayBuffer());
  const img = keepAlpha ? await doc.embedPng(out) : await doc.embedJpg(out);
  return { img, w: img.width, h: img.height };
}

export async function buildImagesPdf(items: ImgItem[], o: ImagesPdfOptions, onProgress?: (i: number, n: number) => void): Promise<PDFDocument> {
  const doc = await PDFDocument.create();
  const m = (o.marginMm / 25.4) * 72;
  for (let i = 0; i < items.length; i++) {
    const { img, w, h } = await embed(doc, items[i]);
    let pw: number, ph: number;
    if (o.page === "auto") {
      pw = Math.min(14400, w * 0.75 + m * 2);
      ph = Math.min(14400, h * 0.75 + m * 2);
    } else {
      const [a, b] = PAGE_SIZES[o.page];
      const land = o.orientation === "landscape" || (o.orientation === "auto" && w > h);
      [pw, ph] = land ? [b, a] : [a, b];
    }
    const page = doc.addPage([pw, ph]);
    if (o.bg.toLowerCase() !== "#ffffff") page.drawRectangle({ x: 0, y: 0, width: pw, height: ph, color: hex(o.bg) });
    const cw = pw - m * 2, ch = ph - m * 2;
    if (o.fit === "stretch") page.drawImage(img, { x: m, y: m, width: cw, height: ch });
    else if (o.fit === "contain") {
      const k = Math.min(cw / w, ch / h);
      page.drawImage(img, { x: m + (cw - w * k) / 2, y: m + (ch - h * k) / 2, width: w * k, height: h * k });
    } else {
      const k = Math.max(cw / w, ch / h);
      const dw = w * k, dh = h * k;
      // "cover": gambar memenuhi kotak & kelebihannya dipotong lewat clipping
      page.pushOperators(...clipRect(m, m, cw, ch));
      page.drawImage(img, { x: m + (cw - dw) / 2, y: m + (ch - dh) / 2, width: dw, height: dh });
      page.pushOperators(popOp());
    }
    onProgress?.(i + 1, items.length);
    if (i % 2 === 1) await new Promise((r) => setTimeout(r, 0));
  }
  return doc;
}

const clipRect = (x: number, y: number, w: number, h: number) => [pushGraphicsState(), rectangle(x, y, w, h), clip(), endPath()];
const popOp = () => popGraphicsState();
