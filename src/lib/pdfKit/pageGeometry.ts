// Geometri halaman "terlihat": memperhitungkan MediaBox/CropBox non-nol dan rotasi /Rotate,
// sehingga teks/stempel ditempatkan di tepi yang benar seperti yang dilihat pembaca.
import type { PDFPage } from "pdf-lib";

export interface PageGeo { x0: number; y0: number; W: number; H: number; rot: 0 | 90 | 180 | 270; vw: number; vh: number }

export function pageGeo(page: PDFPage): PageGeo {
  const box = page.getCropBox?.() ?? page.getMediaBox();
  const rot = ((((page.getRotation().angle % 360) + 360) % 360) as 0 | 90 | 180 | 270);
  const W = box.width, H = box.height;
  const sw = rot === 90 || rot === 270;
  return { x0: box.x, y0: box.y, W, H, rot, vw: sw ? H : W, vh: sw ? W : H };
}

/** Titik pada tampilan (vx dari kiri, vy dari bawah) → koordinat ruang pengguna + sudut teks agar terbaca tegak. */
export function toUser(g: PageGeo, vx: number, vy: number): { x: number; y: number; angle: number } {
  switch (g.rot) {
    case 90: return { x: g.x0 + (g.W - vy), y: g.y0 + vx, angle: 90 };
    case 180: return { x: g.x0 + g.W - vx, y: g.y0 + g.H - vy, angle: 180 };
    case 270: return { x: g.x0 + vy, y: g.y0 + g.H - vx, angle: 270 };
    default: return { x: g.x0 + vx, y: g.y0 + vy, angle: 0 };
  }
}

export function toRoman(n: number, upper = true): string {
  if (n <= 0 || n >= 4000) return String(n);
  const map: [number, string][] = [[1000, "M"], [900, "CM"], [500, "D"], [400, "CD"], [100, "C"], [90, "XC"], [50, "L"], [40, "XL"], [10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]];
  let r = "";
  for (const [v, s] of map) while (n >= v) { r += s; n -= v; }
  return upper ? r : r.toLowerCase();
}

export function toAlpha(n: number, upper = true): string {
  let s = "";
  let k = n;
  while (k > 0) { const r = (k - 1) % 26; s = String.fromCharCode(65 + r) + s; k = Math.floor((k - 1) / 26); }
  return upper ? s : s.toLowerCase();
}

/** Matriks cm yang memetakan koordinat "tampilan" (0,0 = kiri-bawah yang terlihat) ke ruang pengguna halaman. */
export function visibleMatrix(g: PageGeo): [number, number, number, number, number, number] {
  switch (g.rot) {
    case 90: return [0, 1, -1, 0, g.x0 + g.W, g.y0];
    case 180: return [-1, 0, 0, -1, g.x0 + g.W, g.y0 + g.H];
    case 270: return [0, -1, 1, 0, g.x0, g.y0 + g.H];
    default: return [1, 0, 0, 1, g.x0, g.y0];
  }
}
