import { PDFArray, PDFBool, PDFDict, PDFDocument, PDFName, PDFNumber, PDFRawStream, PDFRef, PDFStream } from "pdf-lib";
import { loadImageFromUrl } from "@/lib/canvas";
import { optimizePdf } from "@/lib/pdfKit/qpdf";

export type CompressLevel = "low" | "medium" | "high";

const LEVEL_SETTINGS: Record<CompressLevel, { quality: number; maxDim: number; convertFlate: boolean }> = {
  low: { quality: 0.85, maxDim: 2200, convertFlate: false },
  medium: { quality: 0.68, maxDim: 1600, convertFlate: true },
  high: { quality: 0.5, maxDim: 1100, convertFlate: true },
};

export interface CompressResult {
  bytes: Uint8Array;
  originalSize: number;
  compressedSize: number;
  imagesProcessed: number;
  /** true bila hasil tidak lebih kecil dari asli dan berkas asli dikembalikan. */
  keptOriginal: boolean;
}

export interface CompressOptions {
  /** Jalankan qpdf: kompres ulang aliran, object streams, buang objek tak terpakai. Default true. */
  optimize?: boolean;
  /** Hapus metadata dokumen (judul, penulis, subjek, kata kunci, XMP). */
  stripMetadata?: boolean;
  /** Linearisasi (Fast Web View). */
  linearize?: boolean;
}

// ── dekode filter PDF ──────────────────────────────────────────────────────

const nameOf = (o: unknown): string => (o instanceof PDFName ? o.decodeText() : "");

function filtersOf(dict: PDFDict): string[] {
  const f = dict.lookup(PDFName.of("Filter"));
  if (f instanceof PDFName) return [f.decodeText()];
  if (f instanceof PDFArray) return f.asArray().map((x) => nameOf(dict.context.lookup(x)));
  return [];
}

function parmsOf(dict: PDFDict, i: number): PDFDict | null {
  const p = dict.lookup(PDFName.of("DecodeParms"));
  if (p instanceof PDFDict) return i === 0 ? p : null;
  if (p instanceof PDFArray) { const x = dict.context.lookup(p.get(i)); return x instanceof PDFDict ? x : null; }
  return null;
}

const num = (d: PDFDict | null, k: string, def: number): number => {
  const v = d?.lookup(PDFName.of(k));
  return v instanceof PDFNumber ? v.asNumber() : def;
};

function ascii85(data: Uint8Array): Uint8Array {
  const out: number[] = [];
  let tuple = 0, n = 0;
  for (let i = 0; i < data.length; i++) {
    const c = data[i];
    if (c === 0x7e) break; // "~>"
    if (c <= 0x20) continue;
    if (c === 0x7a && n === 0) { out.push(0, 0, 0, 0); continue; }
    tuple = tuple * 85 + (c - 33);
    if (++n === 5) { out.push((tuple >>> 24) & 255, (tuple >>> 16) & 255, (tuple >>> 8) & 255, tuple & 255); tuple = 0; n = 0; }
  }
  if (n > 1) {
    for (let k = n; k < 5; k++) tuple = tuple * 85 + 84;
    const b = [(tuple >>> 24) & 255, (tuple >>> 16) & 255, (tuple >>> 8) & 255, tuple & 255];
    out.push(...b.slice(0, n - 1));
  }
  return Uint8Array.from(out);
}

async function inflate(data: Uint8Array): Promise<Uint8Array> {
  const ds = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate"));
  return new Uint8Array(await new Response(ds).arrayBuffer());
}

function unpredictPng(d: Uint8Array, columns: number, colors: number, bpc: number): Uint8Array {
  const rowBytes = Math.ceil((columns * colors * bpc) / 8);
  const bpp = Math.max(1, Math.ceil((colors * bpc) / 8));
  const rows = Math.floor(d.length / (rowBytes + 1));
  const out = new Uint8Array(rows * rowBytes);
  for (let r = 0; r < rows; r++) {
    const ft = d[r * (rowBytes + 1)];
    const src = r * (rowBytes + 1) + 1;
    const dst = r * rowBytes;
    for (let i = 0; i < rowBytes; i++) {
      const x = d[src + i];
      const a = i >= bpp ? out[dst + i - bpp] : 0;
      const b = r > 0 ? out[dst - rowBytes + i] : 0;
      const c = r > 0 && i >= bpp ? out[dst - rowBytes + i - bpp] : 0;
      let v = x;
      if (ft === 1) v = x + a;
      else if (ft === 2) v = x + b;
      else if (ft === 3) v = x + ((a + b) >> 1);
      else if (ft === 4) { const p = a + b - c; const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); v = x + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c); }
      out[dst + i] = v & 255;
    }
  }
  return out;
}

/** Dekode rantai filter SEBELUM filter gambar terakhir. Mengembalikan null bila ada filter tak didukung. */
async function decodeChain(raw: Uint8Array, dict: PDFDict, upto: number): Promise<Uint8Array | null> {
  let data = raw;
  const fs = filtersOf(dict);
  for (let i = 0; i < upto; i++) {
    const f = fs[i];
    if (f === "ASCII85Decode" || f === "A85") data = ascii85(data);
    else if (f === "FlateDecode" || f === "Fl") {
      data = await inflate(data);
      const p = parmsOf(dict, i);
      const pred = num(p, "Predictor", 1);
      if (pred >= 10) data = unpredictPng(data, num(p, "Columns", 1), num(p, "Colors", 1), num(p, "BitsPerComponent", 8));
      else if (pred !== 1) return null;
    } else return null;
  }
  return data;
}

function colorInfo(dict: PDFDict): { comps: number; supported: boolean } {
  const cs = dict.lookup(PDFName.of("ColorSpace"));
  if (cs instanceof PDFName) {
    const n = cs.decodeText();
    if (n === "DeviceRGB" || n === "RGB") return { comps: 3, supported: true };
    if (n === "DeviceGray" || n === "G") return { comps: 1, supported: true };
    if (n === "DeviceCMYK" || n === "CMYK") return { comps: 4, supported: true };
    return { comps: 0, supported: false };
  }
  if (cs instanceof PDFArray && cs.size() >= 2 && nameOf(dict.context.lookup(cs.get(0))) === "ICCBased") {
    const prof = dict.context.lookup(cs.get(1));
    const n = prof instanceof PDFStream ? num(prof.dict, "N", 0) : 0;
    if (n === 1 || n === 3 || n === 4) return { comps: n, supported: true };
  }
  return { comps: 0, supported: false };
}

async function canvasJpeg(canvas: HTMLCanvasElement, q: number): Promise<Uint8Array | null> {
  const b: Blob | null = await new Promise((res) => canvas.toBlob((x) => res(x), "image/jpeg", q));
  return b ? new Uint8Array(await b.arrayBuffer()) : null;
}

/**
 * Kompresi PDF sungguhan:
 *  1. Gambar JPEG (termasuk yang dibungkus filter ASCII85/Flate) → decode, perkecil bila terlalu besar, encode ulang;
 *     ruang warna disesuaikan (CMYK/Gray → RGB) agar warna tidak rusak.
 *  2. (Level sedang/tinggi) Gambar Flate 8-bit RGB/Gray (hasil scan/screenshot) → JPEG bila hemat ≥ 15%.
 *  3. qpdf: kompres ulang aliran Flate, object streams, buang objek tak terpakai.
 * Tidak pernah mengembalikan berkas lebih besar dari aslinya.
 */
export async function compressPdf(
  bytes: ArrayBuffer | Uint8Array,
  level: CompressLevel,
  /** Opsional: timpa kualitas/dimensi preset (dipakai Kompres Dokumen). */
  custom?: { quality: number; maxDim: number },
  opts: CompressOptions = {}
): Promise<CompressResult> {
  const input = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const originalSize = input.byteLength;
  const base = LEVEL_SETTINGS[level];
  const { quality, maxDim } = custom ?? base;
  const convertFlate = custom ? true : base.convertFlate;
  const pdfDoc = await PDFDocument.load(input, { updateMetadata: false });

  let imagesProcessed = 0;
  const seen = new Set<PDFRef>();
  for (const [ref, obj] of pdfDoc.context.enumerateIndirectObjects()) {
    if (!(obj instanceof PDFRawStream) || seen.has(ref)) continue;
    const dict = obj.dict;
    if (nameOf(dict.lookup(PDFName.of("Subtype"))) !== "Image") continue;
    const imageMask = dict.lookup(PDFName.of("ImageMask"));
    if (imageMask instanceof PDFBool && imageMask.asBoolean()) continue;
    if (dict.has(PDFName.of("Decode"))) continue;
    const fs = filtersOf(dict);
    if (!fs.length) continue;
    const last = fs[fs.length - 1];
    const isDct = last === "DCTDecode" || last === "DCT";
    const isFlateOnly = fs.length === 1 && (last === "FlateDecode" || last === "Fl");
    if (!isDct && !(isFlateOnly && convertFlate)) continue;
    const ci = colorInfo(dict);
    if (!ci.supported) continue;

    try {
      const raw = obj.getContents();
      if (!raw || raw.length < 2048) continue;
      let canvas: HTMLCanvasElement;
      let w = num(dict, "Width", 0);
      let h = num(dict, "Height", 0);

      if (isDct) {
        const jpeg = await decodeChain(raw, dict, fs.length - 1);
        if (!jpeg) continue;
        const url = URL.createObjectURL(new Blob([jpeg as BlobPart], { type: "image/jpeg" }));
        let img;
        try { img = await loadImageFromUrl(url); } finally { URL.revokeObjectURL(url); }
        w = img.naturalWidth; h = img.naturalHeight;
        const k = Math.min(1, maxDim / Math.max(w, h));
        canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(w * k)); canvas.height = Math.max(1, Math.round(h * k));
        const ctx = canvas.getContext("2d");
        if (!ctx) continue;
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const out = await canvasJpeg(canvas, quality);
        if (!out || out.length >= raw.length * 0.92) continue;
        write(pdfDoc, ref, dict, canvas.width, canvas.height, out);
        imagesProcessed++;
      } else {
        // Flate 8-bit Gray/RGB → JPEG
        const p = parmsOf(dict, 0);
        if (num(dict, "BitsPerComponent", 8) !== 8 || (ci.comps !== 1 && ci.comps !== 3)) continue;
        if (num(p, "BitsPerComponent", 8) !== 8) continue;
        if (w * h < 120_000) continue;
        const pix = await decodeChain(raw, dict, 1);
        if (!pix || pix.length < w * h * ci.comps) continue;
        const k = Math.min(1, maxDim / Math.max(w, h));
        const full = document.createElement("canvas");
        full.width = w; full.height = h;
        const fctx = full.getContext("2d");
        if (!fctx) continue;
        const id = fctx.createImageData(w, h);
        for (let i = 0, j = 0; i < w * h; i++) {
          if (ci.comps === 3) { id.data[j++] = pix[i * 3]; id.data[j++] = pix[i * 3 + 1]; id.data[j++] = pix[i * 3 + 2]; }
          else { const g = pix[i]; id.data[j++] = g; id.data[j++] = g; id.data[j++] = g; }
          id.data[j++] = 255;
        }
        fctx.putImageData(id, 0, 0);
        canvas = full;
        if (k < 1) {
          canvas = document.createElement("canvas");
          canvas.width = Math.max(1, Math.round(w * k)); canvas.height = Math.max(1, Math.round(h * k));
          const c2 = canvas.getContext("2d")!; c2.imageSmoothingQuality = "high"; c2.drawImage(full, 0, 0, canvas.width, canvas.height);
        }
        const out = await canvasJpeg(canvas, quality);
        if (!out || out.length >= raw.length * 0.85) continue;
        write(pdfDoc, ref, dict, canvas.width, canvas.height, out);
        imagesProcessed++;
      }
      seen.add(ref);
    } catch {
      continue; // satu gambar gagal → biarkan apa adanya
    }
  }

  if (opts.stripMetadata) {
    pdfDoc.setTitle(""); pdfDoc.setAuthor(""); pdfDoc.setSubject(""); pdfDoc.setKeywords([]); pdfDoc.setCreator(""); pdfDoc.setProducer("");
    pdfDoc.catalog.delete(PDFName.of("Metadata"));
  }
  let out: Uint8Array = await pdfDoc.save({ useObjectStreams: true });
  if (opts.optimize !== false) {
    try {
      const o = await optimizePdf(out, { linearize: opts.linearize });
      if (o && o.length < out.length) out = o;
    } catch { /* qpdf opsional */ }
  }
  const keptOriginal = out.length >= originalSize;
  const final = keptOriginal ? input : out;
  return { bytes: final, originalSize, compressedSize: final.length, imagesProcessed, keptOriginal };
}

function write(pdfDoc: PDFDocument, ref: PDFRef, dict: PDFDict, w: number, h: number, jpeg: Uint8Array) {
  dict.set(PDFName.of("Width"), PDFNumber.of(w));
  dict.set(PDFName.of("Height"), PDFNumber.of(h));
  dict.set(PDFName.of("Filter"), PDFName.of("DCTDecode"));
  dict.set(PDFName.of("ColorSpace"), PDFName.of("DeviceRGB")); // keluaran canvas selalu RGB
  dict.set(PDFName.of("BitsPerComponent"), PDFNumber.of(8));
  dict.delete(PDFName.of("DecodeParms"));
  dict.delete(PDFName.of("Decode"));
  dict.delete(PDFName.of("Length"));
  pdfDoc.context.assign(ref, PDFRawStream.of(dict, jpeg));
}
