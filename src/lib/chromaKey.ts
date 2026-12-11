// Mesin hapus-latar berbasis warna (chroma-key) untuk Image Lab. Murni fungsi — tanpa DOM.
export type RGB = [number, number, number];

export interface KeyParams {
  key: RGB;
  /** 0..100 (% dari jarak warna maksimum) — sama dengan versi sebelumnya. */
  tolerance: number;
  /** 0..60 */
  feather: number;
  /** true = hanya latar yang tersambung ke tepi gambar yang dihapus. */
  contiguous: boolean;
  /** Kikis tepi objek (px, 0..6). */
  choke: number;
  /** Haluskan tepi (px, 0..6). */
  smooth: number;
  /** Bersihkan sisa warna latar di tepi semi-transparan. */
  defringe: boolean;
}

const MAXD = 441.6729559300637;

export function averageCorners(d: Uint8ClampedArray, w: number, h: number): RGB {
  const b = Math.max(1, Math.min(8, w >> 1, h >> 1));
  let r = 0, g = 0, bl = 0, n = 0;
  for (const [cx, cy] of [[0, 0], [w - b, 0], [0, h - b], [w - b, h - b]]) {
    for (let y = cy; y < cy + b; y++) {
      for (let x = cx; x < cx + b; x++) {
        const i = (y * w + x) * 4;
        r += d[i]; g += d[i + 1]; bl += d[i + 2]; n++;
      }
    }
  }
  return n ? [Math.round(r / n), Math.round(g / n), Math.round(bl / n)] : [255, 255, 255];
}

function boxFilter(a: Uint8ClampedArray, w: number, h: number, r: number, mode: "min" | "avg"): Uint8ClampedArray {
  if (r <= 0) return a;
  const tmp = new Uint8ClampedArray(a.length);
  const out = new Uint8ClampedArray(a.length);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r), x1 = Math.min(w - 1, x + r);
      let v = mode === "min" ? 255 : 0;
      for (let k = x0; k <= x1; k++) v = mode === "min" ? Math.min(v, a[row + k]) : v + a[row + k];
      tmp[row + x] = mode === "min" ? v : v / (x1 - x0 + 1);
    }
  }
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) {
      const y0 = Math.max(0, y - r), y1 = Math.min(h - 1, y + r);
      let v = mode === "min" ? 255 : 0;
      for (let k = y0; k <= y1; k++) v = mode === "min" ? Math.min(v, tmp[k * w + x]) : v + tmp[k * w + x];
      out[y * w + x] = mode === "min" ? v : v / (y1 - y0 + 1);
    }
  }
  return out;
}

/** Langkah otomatis: alpha 0..255 per piksel (tanpa kuas manual). */
export function computeAlpha(src: Uint8ClampedArray, w: number, h: number, p: KeyParams): Uint8ClampedArray {
  const n = w * h;
  const tol = (p.tolerance / 100) * MAXD;
  const feat = Math.max(1, (p.feather / 100) * MAXD);
  const [kr, kg, kb] = p.key;
  const alpha = new Uint8ClampedArray(n);
  const dist = p.contiguous ? new Float32Array(n) : null;
  for (let i = 0, j = 0; j < n; i += 4, j++) {
    const d = Math.sqrt((src[i] - kr) ** 2 + (src[i + 1] - kg) ** 2 + (src[i + 2] - kb) ** 2);
    if (dist) dist[j] = d;
    alpha[j] = d <= tol ? 0 : d <= tol + feat ? Math.round(((d - tol) / feat) * 255) : 255;
  }
  let res: Uint8ClampedArray = alpha;
  if (p.contiguous && dist) {
    // Banjir dari tepi: hanya piksel yang "mirip latar" dan tersambung ke tepi yang boleh dihapus.
    const lim = tol + feat;
    const seen = new Uint8Array(n);
    const q = new Int32Array(n);
    let qh = 0, qt = 0;
    const push = (j: number) => { if (!seen[j] && dist[j] <= lim) { seen[j] = 1; q[qt++] = j; } };
    for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
    for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
    while (qh < qt) {
      const j = q[qh++];
      const x = j % w;
      if (x > 0) push(j - 1);
      if (x < w - 1) push(j + 1);
      if (j >= w) push(j - w);
      if (j < n - w) push(j + w);
    }
    res = new Uint8ClampedArray(n);
    for (let j = 0; j < n; j++) res[j] = seen[j] ? alpha[j] : 255;
  }
  if (p.choke > 0) res = boxFilter(res, w, h, Math.round(p.choke), "min");
  if (p.smooth > 0) res = boxFilter(res, w, h, Math.round(p.smooth), "avg");
  return res;
}

/**
 * Gabungkan alpha otomatis + kuas manual (0 = hapus, 128 = netral, 255 = pulihkan) → piksel RGBA akhir.
 * `srcAlpha` = alpha asli gambar (PNG transparan) agar tidak hilang.
 */
export function compose(src: Uint8ClampedArray, alpha: Uint8ClampedArray, man: Uint8Array | Uint8ClampedArray | null, key: RGB, defringe: boolean): Uint8ClampedArray {
  const n = alpha.length;
  const out = new Uint8ClampedArray(n * 4);
  for (let j = 0, i = 0; j < n; j++, i += 4) {
    let a = alpha[j];
    if (man) {
      const t = (man[j] - 128) / 127;
      if (t < 0) a = a * (1 + Math.max(-1, t));
      else if (t > 0) a = a + (255 - a) * Math.min(1, t);
    }
    a = Math.min(a, src[i + 3]);
    let r = src[i], g = src[i + 1], b = src[i + 2];
    if (defringe && a > 0 && a < 255) {
      const f = a / 255;
      r = Math.max(0, Math.min(255, (r - (1 - f) * key[0]) / f));
      g = Math.max(0, Math.min(255, (g - (1 - f) * key[1]) / f));
      b = Math.max(0, Math.min(255, (b - (1 - f) * key[2]) / f));
    }
    out[i] = r; out[i + 1] = g; out[i + 2] = b; out[i + 3] = a;
  }
  return out;
}

/** Cap kuas lembut ke `man`. value: 0 (hapus) atau 255 (pulihkan). */
export function stamp(man: Uint8Array, w: number, h: number, cx: number, cy: number, radius: number, hardness: number, value: 0 | 255, strength = 1) {
  const r = Math.max(0.5, radius);
  const x0 = Math.max(0, Math.floor(cx - r)), x1 = Math.min(w - 1, Math.ceil(cx + r));
  const y0 = Math.max(0, Math.floor(cy - r)), y1 = Math.min(h - 1, Math.ceil(cy + r));
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) / r;
      if (d > 1) continue;
      const f = hardness >= 1 ? 1 : d <= hardness ? 1 : 1 - (d - hardness) / (1 - hardness);
      const k = Math.min(1, f * strength);
      const j = y * w + x;
      man[j] = man[j] + (value - man[j]) * k;
    }
  }
}
