// Mesin "gambar → tinta stempel". Fungsi murni di atas array piksel (tanpa DOM) sehingga mudah diuji.
// Hasil: RGBA — alpha = jumlah tinta; RGB = warna asli (dipakai hanya oleh mode "original").
import type { InkMode, InkParams } from "./model";

export interface Pixels { data: Uint8ClampedArray; width: number; height: number }

const lumOf = (d: Uint8ClampedArray, i: number) => 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
const clamp = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v);
const satOf = (d: Uint8ClampedArray, i: number) => {
  const mx = Math.max(d[i], d[i + 1], d[i + 2]), mn = Math.min(d[i], d[i + 1], d[i + 2]);
  return mx === 0 ? 0 : (mx - mn) / mx;
};

/** Ambang Otsu dari histogram 256 bin. */
export function otsu(hist: ArrayLike<number>): number {
  let total = 0, sum = 0;
  for (let t = 0; t < 256; t++) { total += hist[t]; sum += t * hist[t]; }
  if (!total) return 128;
  let wB = 0, sumB = 0, best = -1, lo = 128, hi = 128;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (!wB) continue;
    const wF = total - wB;
    if (!wF) break;
    sumB += t * hist[t];
    const mB = sumB / wB, mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > best * 1.000001) { best = between; lo = hi = t; }
    else if (between >= best * 0.999999) hi = t; // dataran (gambar 2 warna) → ambil tengahnya
  }
  return (lo + hi + 1) >> 1;
}

/** Latar: median luminansi piksel tepi yang buram. */
function borderStats(p: Pixels): { lum: number; rgb: [number, number, number]; opaque: boolean } {
  const { data, width: w, height: h } = p;
  const rs: number[] = [], gs: number[] = [], bs: number[] = [];
  let total = 0;
  const step = Math.max(1, Math.floor((w + h) / 400));
  const push = (x: number, y: number) => {
    total++;
    const i = (y * w + x) * 4;
    if (data[i + 3] < 128) return;
    rs.push(data[i]); gs.push(data[i + 1]); bs.push(data[i + 2]);
  };
  for (let x = 0; x < w; x += step) { push(x, 0); push(x, h - 1); }
  for (let y = 0; y < h; y += step) { push(0, y); push(w - 1, y); }
  const med = (a: number[]) => (a.length ? a.sort((x, y) => x - y)[a.length >> 1] : 255);
  const rgb: [number, number, number] = [med(rs), med(gs), med(bs)];
  return { lum: 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2], rgb, opaque: rs.length > total * 0.5 };
}

/** Pilih mode terbaik untuk sebuah gambar (dipakai mode "Otomatis"). */
export function analyzeImage(p: Pixels): { mode: Exclude<InkMode, "auto">; invert: boolean } {
  const { data } = p;
  const bg = borderStats(p);
  let transparent = 0, ink = 0, colored = 0, mid = 0, n = 0;
  const step = 4 * Math.max(1, Math.floor(data.length / 4 / 60000));
  for (let i = 0; i < data.length; i += step) {
    n++;
    if (data[i + 3] < 128) { transparent++; continue; }
    const l = lumOf(data, i);
    if (Math.abs(l - bg.lum) > 45 || (satOf(data, i) > 0.3 && l < 235)) {
      ink++;
      if (satOf(data, i) > 0.3) colored++;
    }
    if (l > 60 && l < 195) mid++;
  }
  if (transparent > n * 0.05) return { mode: "threshold", invert: false };
  if (bg.lum < 90) return { mode: "threshold", invert: true };
  const opaque = n - transparent || 1;
  if (ink && colored / ink > 0.55 && ink / opaque < 0.6) return { mode: "color", invert: false };
  if (mid / opaque > 0.35) return { mode: "adaptive", invert: false };
  return { mode: "threshold", invert: false };
}

function grayscale(p: Pixels, o: InkParams): Uint8ClampedArray {
  const { data } = p;
  const g = new Uint8ClampedArray(p.width * p.height);
  const c = (259 * (o.contrast * 1.28 + 255)) / (255 * (259 - o.contrast * 1.28));
  for (let i = 0, j = 0; j < g.length; i += 4, j++) {
    const a = data[i + 3] / 255;
    const l = lumOf(data, i) * a + 255 * (1 - a); // transparan dianggap kertas putih
    g[j] = clamp(c * (l - 128) + 128 + o.brightness * 1.28);
  }
  return g;
}

const soft = (diff: number) => clamp(128 + diff * 24); // tepi halus ±5 level di sekitar ambang

function adaptive(g: Uint8ClampedArray, w: number, h: number, bias: number): Uint8ClampedArray {
  const s = Math.max(7, Math.round(Math.max(w, h) / 24));
  const I = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += g[y * w + x];
      I[(y + 1) * (w + 1) + x + 1] = I[y * (w + 1) + x + 1] + row;
    }
  }
  const out = new Uint8ClampedArray(w * h);
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - s), y1 = Math.min(h, y + s + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - s), x1 = Math.min(w, x + s + 1);
      const sum = I[y1 * (w + 1) + x1] - I[y0 * (w + 1) + x1] - I[y1 * (w + 1) + x0] + I[y0 * (w + 1) + x0];
      const mean = sum / ((x1 - x0) * (y1 - y0));
      const v = g[y * w + x];
      out[y * w + x] = v < 55 ? 255 : clamp(128 + (mean - bias - v) * 64); // tepi sempit: gradasi halus tidak jadi noda
    }
  }
  return out;
}

function edges(g: Uint8ClampedArray, w: number, h: number, t: number): Uint8ClampedArray {
  const b = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let s = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++)
      s += g[Math.min(h - 1, Math.max(0, y + dy)) * w + Math.min(w - 1, Math.max(0, x + dx))];
    b[y * w + x] = s / 9;
  }
  const out = new Uint8ClampedArray(w * h);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    const gx = b[i - w + 1] + 2 * b[i + 1] + b[i + w + 1] - b[i - w - 1] - 2 * b[i - 1] - b[i + w - 1];
    const gy = b[i + w - 1] + 2 * b[i + w] + b[i + w + 1] - b[i - w - 1] - 2 * b[i - w] - b[i - w + 1];
    out[i] = soft((Math.hypot(gx, gy) - t) / 4);
  }
  return out;
}

function halftone(g: Uint8ClampedArray, w: number, h: number, cell: number): Uint8ClampedArray {
  const c = Math.max(3, Math.round(cell * Math.max(1, Math.max(w, h) / 600)));
  const out = new Uint8ClampedArray(w * h);
  for (let cy = 0; cy < h; cy += c) for (let cx = 0; cx < w; cx += c) {
    let sum = 0, n = 0;
    for (let y = cy; y < Math.min(h, cy + c); y++) for (let x = cx; x < Math.min(w, cx + c); x++) { sum += g[y * w + x]; n++; }
    const r = Math.sqrt(1 - sum / n / 255) * c * 0.68;
    if (r < 0.5) continue;
    const mx = cx + c / 2, my = cy + c / 2;
    for (let y = Math.max(0, Math.floor(my - r)); y < Math.min(h, Math.ceil(my + r)); y++)
      for (let x = Math.max(0, Math.floor(mx - r)); x < Math.min(w, Math.ceil(mx + r)); x++) {
        const a = clamp((r - Math.hypot(x + 0.5 - mx, y + 0.5 - my) + 0.5) * 255);
        if (a > out[y * w + x]) out[y * w + x] = a;
      }
  }
  return out;
}

/** Angkat tinta berwarna/gelap dari kertas (scan stempel & tanda tangan). */
function colorInk(p: Pixels, sens: number): Uint8ClampedArray {
  const bg = borderStats(p);
  const { data } = p;
  const out = new Uint8ClampedArray(p.width * p.height);
  const t = 20 + ((255 - sens) / 255) * 100; // sensitivitas tinggi → ambang jarak kecil
  for (let i = 0, j = 0; j < out.length; i += 4, j++) {
    if (data[i + 3] < 40) continue;
    const dist = Math.hypot(data[i] - bg.rgb[0], data[i + 1] - bg.rgb[1], data[i + 2] - bg.rgb[2]) / 1.732;
    const chroma = Math.max(data[i], data[i + 1], data[i + 2]) - Math.min(data[i], data[i + 1], data[i + 2]);
    const score = Math.max(dist * 0.8, chroma > 40 ? chroma * 1.1 : 0);
    out[j] = clamp(128 + (score - t) * 12);
  }
  return out;
}

/** Buang komponen tinta lebih kecil dari `minArea` piksel (8-arah). */
export function despeckle(a: Uint8ClampedArray, w: number, h: number, minArea: number): void {
  if (minArea < 2) return;
  const seen = new Uint8Array(a.length);
  const stack = new Int32Array(a.length);
  const comp: number[] = [];
  for (let s = 0; s < a.length; s++) {
    if (seen[s] || a[s] < 64) continue;
    let top = 0;
    stack[top++] = s; seen[s] = 1; comp.length = 0;
    let size = 0;
    while (top) {
      const i = stack[--top];
      size++;
      if (size <= minArea) comp.push(i);
      const x = i % w, y = (i / w) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const k = ny * w + nx;
        if (!seen[k] && a[k] >= 64) { seen[k] = 1; stack[top++] = k; }
      }
    }
    if (size < minArea) for (const i of comp) a[i] = 0;
  }
}

/** Tebalkan (r>0) atau tipiskan (r<0) tinta dengan filter maks/min terpisah. */
export function morph(a: Uint8ClampedArray, w: number, h: number, r: number): Uint8ClampedArray {
  if (!r) return a;
  const k = Math.abs(r), dil = r > 0;
  const pass = (src: Uint8ClampedArray, horiz: boolean) => {
    const out = new Uint8ClampedArray(src.length);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let v = dil ? 0 : 255;
      for (let d = -k; d <= k; d++) {
        const nx = horiz ? x + d : x, ny = horiz ? y : y + d;
        const s = nx < 0 || ny < 0 || nx >= w || ny >= h ? 0 : src[ny * w + nx];
        v = dil ? (s > v ? s : v) : s < v ? s : v;
      }
      out[y * w + x] = v;
    }
    return out;
  };
  return pass(pass(a, true), false);
}

/** Hapus latar seragam dengan flood-fill dari tepi (warna asli dipertahankan). */
function floodRemove(p: Pixels, tol: number): Uint8ClampedArray {
  const { data, width: w, height: h } = p;
  const bg = borderStats(p);
  const out = new Uint8ClampedArray(w * h);
  for (let j = 0; j < out.length; j++) out[j] = data[j * 4 + 3];
  if (!bg.opaque || tol <= 0) return out;
  const t = tol * 2.2;
  const seen = new Uint8Array(w * h);
  const stack = new Int32Array(w * h);
  let top = 0;
  const visit = (j: number) => {
    if (seen[j]) return;
    seen[j] = 1;
    const i = j * 4;
    if (data[i + 3] >= 16 && Math.hypot(data[i] - bg.rgb[0], data[i + 1] - bg.rgb[1], data[i + 2] - bg.rgb[2]) > t) return;
    out[j] = 0; stack[top++] = j;
  };
  for (let x = 0; x < w; x++) { visit(x); visit((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { visit(y * w); visit(y * w + w - 1); }
  while (top) {
    const j = stack[--top], x = j % w;
    if (x > 0) visit(j - 1);
    if (x < w - 1) visit(j + 1);
    if (j >= w) visit(j - w);
    if (j < w * (h - 1)) visit(j + w);
  }
  return out;
}

export interface InkResult extends Pixels { mode: Exclude<InkMode, "auto">; threshold: number }

export function extractInk(p: Pixels, o: InkParams): InkResult {
  const { width: w, height: h } = p;
  const auto = o.mode === "auto" ? analyzeImage(p) : null;
  const mode = auto ? auto.mode : (o.mode as Exclude<InkMode, "auto">);
  const invert = auto?.invert ? !o.invert : o.invert;
  let alpha: Uint8ClampedArray;
  let threshold = o.threshold;

  if (mode === "original") alpha = floodRemove(p, o.removeBg);
  else if (mode === "color") alpha = colorInk(p, o.threshold);
  else {
    const g = grayscale(p, o);
    if (invert) for (let i = 0; i < g.length; i++) g[i] = p.data[i * 4 + 3] < 128 ? 255 : 255 - g[i];
    if (mode === "adaptive") alpha = adaptive(g, w, h, (o.threshold - 128) / 4 + 6);
    else if (mode === "edges") alpha = edges(g, w, h, 256 - o.threshold);
    else if (mode === "halftone") alpha = halftone(g, w, h, o.dot);
    else {
      let transparent = 0;
      const hist = new Float64Array(256);
      for (let i = 0; i < g.length; i++) {
        if (p.data[i * 4 + 3] < 128) transparent++;
        else hist[g[i]]++;
      }
      const hasAlpha = transparent > g.length * 0.05;
      if (o.autoThreshold) {
        threshold = otsu(hist);
        // logo transparan yang warnanya seragam: seluruh bentuk adalah tinta
        if (hasAlpha) {
          let n = 0, m = 0, v = 0;
          for (let t = 0; t < 256; t++) { n += hist[t]; m += t * hist[t]; }
          m /= n || 1;
          for (let t = 0; t < 256; t++) v += hist[t] * (t - m) * (t - m);
          if (Math.sqrt(v / (n || 1)) < 30) threshold = 254;
        }
      }
      alpha = new Uint8ClampedArray(g.length);
      for (let i = 0; i < g.length; i++) alpha[i] = Math.min(p.data[i * 4 + 3], soft(threshold - g[i] + 0.5));
    }
    if (mode !== "adaptive" && mode !== "edges" && mode !== "halftone") { /* sudah mengikuti alpha sumber */ }
    else for (let i = 0; i < alpha.length; i++) alpha[i] = Math.min(alpha[i], p.data[i * 4 + 3]);
  }

  if (mode === "original" || mode === "color") {
    if (invert) for (let i = 0; i < alpha.length; i++) alpha[i] = Math.min(p.data[i * 4 + 3], 255 - alpha[i]);
  }
  if (mode !== "halftone") despeckle(alpha, w, h, Math.round((o.despeckle * o.despeckle) / 40));
  alpha = morph(alpha, w, h, Math.round(o.thickness));

  const data = new Uint8ClampedArray(w * h * 4);
  for (let j = 0, i = 0; j < alpha.length; j++, i += 4) {
    data[i] = p.data[i]; data[i + 1] = p.data[i + 1]; data[i + 2] = p.data[i + 2];
    data[i + 3] = alpha[j];
  }
  return { data, width: w, height: h, mode, threshold };
}

/** Kotak pembatas piksel bertinta; null bila kosong. */
export function alphaBounds(p: Pixels, min = 32): { x: number; y: number; w: number; h: number } | null {
  let x0 = p.width, y0 = p.height, x1 = -1, y1 = -1;
  for (let y = 0; y < p.height; y++) for (let x = 0; x < p.width; x++) {
    if (p.data[(y * p.width + x) * 4 + 3] < min) continue;
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    y1 = y;
  }
  return x1 < 0 ? null : { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}
