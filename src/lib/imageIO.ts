// Gamato Piranti — mesin gambar bersama untuk Image Lab (kompres, ubah ukuran, konversi, putar, dst.).
// Semua berjalan di browser. Tidak ada dependensi baru (JSZip dimuat dinamis hanya saat dipakai).
import { tr } from "@/i18n";
import { makeCanvas } from "@/lib/canvas";

/** Alias kanvas baru yang sudah divalidasi ukurannya. */
export function makeCanvasSafe(w: number, h: number) {
  assertCanvasSize(Math.round(w), Math.round(h));
  return makeCanvas(w, h);
}

export type RasterFmt = "jpeg" | "png" | "webp" | "avif";
export const FMT_MIME: Record<RasterFmt, string> = { jpeg: "image/jpeg", png: "image/png", webp: "image/webp", avif: "image/avif" };
export const FMT_EXT: Record<RasterFmt, string> = { jpeg: "jpg", png: "png", webp: "webp", avif: "avif" };

/** Batas aman kanvas di Chrome/Edge/Firefox/Safari (sisi & luas). */
export const MAX_SIDE = 16384;
export const MAX_AREA = 200_000_000;

const encodeSupport = new Map<string, boolean>();
/** Apakah browser ini sanggup MENULIS format tsb. lewat kanvas (AVIF umumnya belum). */
export function canEncode(mime: string): boolean {
  if (mime === "image/png" || mime === "image/jpeg") return true;
  const hit = encodeSupport.get(mime);
  if (hit !== undefined) return hit;
  let ok = false;
  try {
    const c = document.createElement("canvas");
    c.width = c.height = 1;
    ok = c.toDataURL(mime).startsWith(`data:${mime}`);
  } catch {
    ok = false;
  }
  encodeSupport.set(mime, ok);
  return ok;
}

export interface Decoded {
  source: CanvasImageSource;
  width: number;
  height: number;
  isSvg: boolean;
  close(): void;
}

function loadImg(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(tr("Gagal memuat gambar.")));
    img.src = url;
  });
}

/** Decode gambar dengan orientasi EXIF sudah diterapkan (hasil = apa yang terlihat di layar). */
export async function decodeImage(file: Blob, name = ""): Promise<Decoded> {
  const isSvg = /svg/i.test(file.type) || /\.svg$/i.test(name);
  if (!isSvg && typeof createImageBitmap === "function") {
    try {
      const bm = await createImageBitmap(file, { imageOrientation: "from-image" });
      return { source: bm, width: bm.width, height: bm.height, isSvg: false, close: () => bm.close() };
    } catch {
      /* jatuh ke <img> */
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImg(url);
    let w = img.naturalWidth;
    let h = img.naturalHeight;
    if (!w || !h) {
      w = h = 1024; // SVG tanpa ukuran bawaan
      img.width = w;
      img.height = h;
    }
    return { source: img, width: w, height: h, isSvg, close: () => undefined };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function assertCanvasSize(w: number, h: number) {
  if (w > MAX_SIDE || h > MAX_SIDE || w * h > MAX_AREA) {
    throw new Error(tr("Ukuran {0}×{1} px melebihi batas aman browser (maks. {2} px per sisi).", w, h, MAX_SIDE));
  }
}

/** Skala ulang tajam: pengecilan besar dilakukan bertahap (÷2) agar tidak bergerigi. */
export function resample(src: CanvasImageSource, sw: number, sh: number, dw: number, dh: number): HTMLCanvasElement {
  dw = Math.max(1, Math.round(dw));
  dh = Math.max(1, Math.round(dh));
  assertCanvasSize(dw, dh);
  let cur: CanvasImageSource = src;
  let cw = sw;
  let ch = sh;
  while (cw / 2 >= dw && ch / 2 >= dh) {
    const nw = Math.max(dw, Math.ceil(cw / 2));
    const nh = Math.max(dh, Math.ceil(ch / 2));
    const t = makeCanvas(nw, nh);
    t.ctx.drawImage(cur, 0, 0, cw, ch, 0, 0, nw, nh);
    cur = t.canvas;
    cw = nw;
    ch = nh;
  }
  const out = makeCanvas(dw, dh);
  out.ctx.drawImage(cur, 0, 0, cw, ch, 0, 0, dw, dh);
  return out.canvas;
}

/** Salin kanvas ke kanvas baru yang diratakan di atas warna latar (untuk JPEG/BMP tanpa alpha). */
export function flatten(src: HTMLCanvasElement, bg: string): HTMLCanvasElement {
  const { canvas, ctx } = makeCanvas(src.width, src.height);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(src, 0, 0);
  return canvas;
}

export function hasTransparency(canvas: HTMLCanvasElement): boolean {
  try {
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return false;
    const d = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
    for (let i = 3; i < d.length; i += 4) if (d[i] < 255) return true;
  } catch {
    /* kanvas tainted — anggap tidak transparan */
  }
  return false;
}

export async function encodeCanvas(canvas: HTMLCanvasElement, fmt: RasterFmt, quality = 0.9, bg = "#ffffff"): Promise<Blob> {
  const mime = FMT_MIME[fmt];
  if (!canEncode(mime)) throw new Error(tr("Browser ini belum mendukung ekspor {0}. Pilih format lain.", fmt.toUpperCase()));
  const src = fmt === "jpeg" ? flatten(canvas, bg) : canvas;
  const q = fmt === "jpeg" || fmt === "webp" || fmt === "avif" ? Math.min(1, Math.max(0.01, quality)) : undefined;
  const blob = await new Promise<Blob | null>((res) => src.toBlob(res, mime, q));
  if (!blob) throw new Error(tr("Gagal membuat gambar."));
  if (blob.type && blob.type !== mime) throw new Error(tr("Browser ini belum mendukung ekspor {0}. Pilih format lain.", fmt.toUpperCase()));
  return blob;
}

/**
 * Kuantisasi warna (median-cut + dithering Floyd–Steinberg opsional) → PNG jauh lebih kecil.
 * Kanal alpha dipertahankan apa adanya.
 */
export function quantizeCanvas(src: HTMLCanvasElement, maxColors: number, dither: boolean): HTMLCanvasElement {
  const w = src.width;
  const h = src.height;
  const ctx = src.getContext("2d", { willReadFrequently: true })!;
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  const hist = new Uint32Array(32768);
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] === 0) continue;
    hist[((d[i] >> 3) << 10) | ((d[i + 1] >> 3) << 5) | (d[i + 2] >> 3)]++;
  }
  const allKeys: number[] = [];
  for (let k = 0; k < 32768; k++) if (hist[k]) allKeys.push(k);
  type Box = { keys: number[]; count: number };
  const sum = (ks: number[]) => ks.reduce((a, k) => a + hist[k], 0);
  const boxes: Box[] = [{ keys: allKeys, count: sum(allKeys) }];
  const chan = (k: number, c: number) => (c === 0 ? k >> 10 : c === 1 ? (k >> 5) & 31 : k & 31);
  while (boxes.length < maxColors) {
    let bi = -1;
    for (let i = 0; i < boxes.length; i++) if (boxes[i].keys.length > 1 && (bi < 0 || boxes[i].count > boxes[bi].count)) bi = i;
    if (bi < 0) break;
    const b = boxes[bi];
    let bestC = 0;
    let bestR = -1;
    for (let c = 0; c < 3; c++) {
      let mn = 31;
      let mx = 0;
      for (const k of b.keys) {
        const v = chan(k, c);
        if (v < mn) mn = v;
        if (v > mx) mx = v;
      }
      if (mx - mn > bestR) {
        bestR = mx - mn;
        bestC = c;
      }
    }
    b.keys.sort((x, y) => chan(x, bestC) - chan(y, bestC));
    let acc = 0;
    let cut = 1;
    for (let i = 0; i < b.keys.length - 1; i++) {
      acc += hist[b.keys[i]];
      cut = i + 1;
      if (acc >= b.count / 2) break;
    }
    const left = b.keys.slice(0, cut);
    const right = b.keys.slice(cut);
    boxes[bi] = { keys: left, count: sum(left) };
    boxes.push({ keys: right, count: sum(right) });
  }
  const pal: number[][] = boxes.map((b) => {
    let r = 0;
    let g = 0;
    let bl = 0;
    let n = 0;
    for (const k of b.keys) {
      const c = hist[k];
      r += (((k >> 10) << 3) | 4) * c;
      g += ((((k >> 5) & 31) << 3) | 4) * c;
      bl += (((k & 31) << 3) | 4) * c;
      n += c;
    }
    return n ? [Math.round(r / n), Math.round(g / n), Math.round(bl / n)] : [0, 0, 0];
  });
  if (!pal.length) return src;
  const cache = new Int16Array(32768).fill(-1);
  const nearest = (r: number, g: number, b: number) => {
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    let idx = cache[key];
    if (idx >= 0) return idx;
    let best = 1e9;
    idx = 0;
    for (let i = 0; i < pal.length; i++) {
      const p = pal[i];
      const dd = (p[0] - r) ** 2 + (p[1] - g) ** 2 + (p[2] - b) ** 2;
      if (dd < best) {
        best = dd;
        idx = i;
      }
    }
    cache[key] = idx;
    return idx;
  };
  const clamp = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v);
  const out = ctx.createImageData(w, h);
  const o = out.data;
  if (dither) {
    const er = new Float32Array((w + 2) * 2);
    const eg = new Float32Array((w + 2) * 2);
    const eb = new Float32Array((w + 2) * 2);
    for (let y = 0; y < h; y++) {
      const cur = (y & 1) * (w + 2);
      const nxt = ((y + 1) & 1) * (w + 2);
      er.fill(0, nxt, nxt + w + 2);
      eg.fill(0, nxt, nxt + w + 2);
      eb.fill(0, nxt, nxt + w + 2);
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        if (d[i + 3] === 0) continue;
        const r = clamp(d[i] + er[cur + x + 1]);
        const g = clamp(d[i + 1] + eg[cur + x + 1]);
        const b = clamp(d[i + 2] + eb[cur + x + 1]);
        const p = pal[nearest(r | 0, g | 0, b | 0)];
        o[i] = p[0];
        o[i + 1] = p[1];
        o[i + 2] = p[2];
        o[i + 3] = d[i + 3];
        const dr = r - p[0];
        const dg = g - p[1];
        const db = b - p[2];
        er[cur + x + 2] += (dr * 7) / 16;
        eg[cur + x + 2] += (dg * 7) / 16;
        eb[cur + x + 2] += (db * 7) / 16;
        er[nxt + x] += (dr * 3) / 16;
        eg[nxt + x] += (dg * 3) / 16;
        eb[nxt + x] += (db * 3) / 16;
        er[nxt + x + 1] += (dr * 5) / 16;
        eg[nxt + x + 1] += (dg * 5) / 16;
        eb[nxt + x + 1] += (db * 5) / 16;
        er[nxt + x + 2] += dr / 16;
        eg[nxt + x + 2] += dg / 16;
        eb[nxt + x + 2] += db / 16;
      }
    }
  } else {
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] === 0) continue;
      const p = pal[nearest(d[i], d[i + 1], d[i + 2])];
      o[i] = p[0];
      o[i + 1] = p[1];
      o[i + 2] = p[2];
      o[i + 3] = d[i + 3];
    }
  }
  const res = makeCanvas(w, h);
  res.ctx.putImageData(out, 0, 0);
  return res.canvas;
}

export interface TargetResult {
  blob: Blob;
  quality: number;
  scale: number;
  reached: boolean;
}

/**
 * Cari kualitas (lalu skala) terbaik agar ukuran file ≤ target. JPEG/WebP/AVIF memakai pencarian biner pada kualitas;
 * bila kualitas minimum masih terlalu besar, gambar diperkecil bertahap.
 */
export async function encodeToTarget(
  canvas: HTMLCanvasElement,
  fmt: RasterFmt,
  targetBytes: number,
  opts: { bg?: string; allowDownscale?: boolean; minQuality?: number } = {}
): Promise<TargetResult> {
  const minQ = opts.minQuality ?? 0.05;
  let scale = 1;
  let cur = canvas;
  for (let round = 0; round < 12; round++) {
    let lo = minQ;
    let hi = 1;
    let best: Blob | null = null;
    let bestQ = minQ;
    const top = await encodeCanvas(cur, fmt, 1, opts.bg);
    if (top.size <= targetBytes) return { blob: top, quality: 1, scale, reached: true };
    const bottom = await encodeCanvas(cur, fmt, minQ, opts.bg);
    if (bottom.size <= targetBytes) {
      best = bottom;
      for (let i = 0; i < 8; i++) {
        const mid = (lo + hi) / 2;
        const b = await encodeCanvas(cur, fmt, mid, opts.bg);
        if (b.size <= targetBytes) {
          best = b;
          bestQ = mid;
          lo = mid;
        } else hi = mid;
      }
      return { blob: best, quality: bestQ, scale, reached: true };
    }
    if (!opts.allowDownscale || scale < 0.08) return { blob: bottom, quality: minQ, scale, reached: false };
    scale *= Math.max(0.5, Math.min(0.9, Math.sqrt(targetBytes / bottom.size) * 1.05));
    cur = resample(canvas, canvas.width, canvas.height, canvas.width * scale, canvas.height * scale);
  }
  const last = await encodeCanvas(cur, fmt, minQ, opts.bg);
  return { blob: last, quality: minQ, scale, reached: last.size <= targetBytes };
}

export function baseName(name: string): string {
  return name.replace(/\.[^./\\]+$/, "") || "gambar";
}

export function uniqueName(name: string, used: Set<string>): string {
  if (!used.has(name.toLowerCase())) {
    used.add(name.toLowerCase());
    return name;
  }
  const m = /^(.*?)(\.[^.]+)?$/.exec(name)!;
  for (let i = 2; i < 10000; i++) {
    const cand = `${m[1]}-${i}${m[2] ?? ""}`;
    if (!used.has(cand.toLowerCase())) {
      used.add(cand.toLowerCase());
      return cand;
    }
  }
  return name;
}

export async function zipFiles(entries: { name: string; blob: Blob }[]): Promise<Blob> {
  const { default: JSZip } = await import("jszip");
  const zip = new JSZip();
  const used = new Set<string>();
  for (const e of entries) zip.file(uniqueName(e.name, used), e.blob);
  // Gambar sudah terkompresi → STORE (cepat, ukuran sama).
  return zip.generateAsync({ type: "blob", compression: "STORE" });
}

export function fmtBytes(n: number): string {
  if (!Number.isFinite(n)) return "–";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB`;
  return `${(n / 1024 / 1024).toFixed(n < 10485760 ? 2 : 1)} MB`;
}

/** Hasil-hasil (Blob) → URL pratinjau; panggil revoke saat tak dipakai lagi. */
export function previewUrl(b: Blob): string {
  return URL.createObjectURL(b);
}

/** Pertajam ringan (unsharp 3×3) — dipakai setelah memperkecil foto. amount 0..1 */
export function sharpen(src: HTMLCanvasElement, amount: number): HTMLCanvasElement {
  if (amount <= 0) return src;
  const w = src.width;
  const h = src.height;
  if (w < 3 || h < 3) return src;
  const sctx = src.getContext("2d", { willReadFrequently: true })!;
  const img = sctx.getImageData(0, 0, w, h);
  const s = img.data;
  const out = new Uint8ClampedArray(s.length);
  out.set(s);
  const a = amount * 0.6;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = (y * w + x) * 4;
      if (s[i + 3] === 0) continue;
      for (let c = 0; c < 3; c++) {
        const sum = s[i + c - 4] + s[i + c + 4] + s[i + c - w * 4] + s[i + c + w * 4] + s[i + c - w * 4 - 4] + s[i + c - w * 4 + 4] + s[i + c + w * 4 - 4] + s[i + c + w * 4 + 4];
        out[i + c] = s[i + c] * (1 + 8 * a) - sum * a;
      }
    }
  }
  const res = makeCanvas(w, h);
  res.ctx.putImageData(new ImageData(out, w, h), 0, 0);
  return res.canvas;
}

/** BMP 24-bit asli (tanpa bergantung pada encoder browser). Transparansi diratakan di atas warna latar. */
export function encodeBmp(canvas: HTMLCanvasElement, bg = "#ffffff"): Blob {
  const flat = flatten(canvas, bg);
  const w = flat.width;
  const h = flat.height;
  const px = flat.getContext("2d", { willReadFrequently: true })!.getImageData(0, 0, w, h).data;
  const rowSize = Math.ceil((w * 3) / 4) * 4;
  const dataSize = rowSize * h;
  const buf = new Uint8Array(54 + dataSize);
  const dv = new DataView(buf.buffer);
  buf[0] = 0x42;
  buf[1] = 0x4d;
  dv.setUint32(2, buf.length, true);
  dv.setUint32(10, 54, true);
  dv.setUint32(14, 40, true);
  dv.setInt32(18, w, true);
  dv.setInt32(22, h, true);
  dv.setUint16(26, 1, true);
  dv.setUint16(28, 24, true);
  dv.setUint32(34, dataSize, true);
  dv.setInt32(38, 2835, true);
  dv.setInt32(42, 2835, true);
  for (let y = 0; y < h; y++) {
    let o = 54 + (h - 1 - y) * rowSize;
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      buf[o++] = px[i + 2];
      buf[o++] = px[i + 1];
      buf[o++] = px[i];
    }
  }
  return new Blob([buf], { type: "image/bmp" });
}

/** ICO multi-resolusi (tiap frame = PNG; didukung semua OS/browser modern). */
export async function buildIco(frames: { canvas: HTMLCanvasElement; size: number }[]): Promise<Blob> {
  const pngs: Uint8Array[] = [];
  for (const f of frames) {
    const b = await encodeCanvas(f.canvas, "png");
    pngs.push(new Uint8Array(await b.arrayBuffer()));
  }
  const head = new Uint8Array(6 + 16 * frames.length);
  const dv = new DataView(head.buffer);
  dv.setUint16(2, 1, true);
  dv.setUint16(4, frames.length, true);
  let off = head.length;
  frames.forEach((f, i) => {
    const e = 6 + i * 16;
    head[e] = f.size >= 256 ? 0 : f.size;
    head[e + 1] = f.size >= 256 ? 0 : f.size;
    dv.setUint16(e + 4, 1, true);
    dv.setUint16(e + 6, 32, true);
    dv.setUint32(e + 8, pngs[i].length, true);
    dv.setUint32(e + 12, off, true);
    off += pngs[i].length;
  });
  return new Blob([head, ...pngs] as BlobPart[], { type: "image/x-icon" });
}
