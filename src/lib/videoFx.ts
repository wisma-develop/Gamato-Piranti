// Efek gambar per-frame untuk alat Video: filter warna, vignette, balik. Dipakai pratinjau (CSS) dan ekspor (canvas)
// dengan parameter yang SAMA, sehingga hasil ekspor = pratinjau.

export interface FxParams {
  brightness: number; // % (100 = normal)
  contrast: number; // %
  saturation: number; // %
  hue: number; // derajat -180..180
  sepia: number; // %
  grayscale: number; // %
  invert: number; // %
  blur: number; // px (pada lebar 1280; diskalakan ke resolusi keluaran)
  vignette: number; // % 0..100
  flipH: boolean;
  flipV: boolean;
}

export const FX_DEFAULT: FxParams = { brightness: 100, contrast: 100, saturation: 100, hue: 0, sepia: 0, grayscale: 0, invert: 0, blur: 0, vignette: 0, flipH: false, flipV: false };

export const isFxIdentity = (p: FxParams) => JSON.stringify({ ...p }) === JSON.stringify(FX_DEFAULT);

/** String CSS `filter` (tanpa blur bila `blurPx` 0). */
export function fxCss(p: FxParams, blurPx = p.blur): string {
  const parts: string[] = [];
  if (p.brightness !== 100) parts.push(`brightness(${p.brightness}%)`);
  if (p.contrast !== 100) parts.push(`contrast(${p.contrast}%)`);
  if (p.saturation !== 100) parts.push(`saturate(${p.saturation}%)`);
  if (p.hue !== 0) parts.push(`hue-rotate(${p.hue}deg)`);
  if (p.sepia > 0) parts.push(`sepia(${p.sepia}%)`);
  if (p.grayscale > 0) parts.push(`grayscale(${p.grayscale}%)`);
  if (p.invert > 0) parts.push(`invert(${p.invert}%)`);
  if (blurPx > 0) parts.push(`blur(${blurPx}px)`);
  return parts.join(" ");
}

export const canvasFilterSupported = (): boolean => {
  try {
    const c = document.createElement("canvas").getContext("2d");
    if (!c) return false;
    c.filter = "grayscale(1)";
    return c.filter === "grayscale(1)";
  } catch {
    return false;
  }
};

const clamp255 = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v);

/** Cadangan tanpa ctx.filter (mis. Safari lama): terapkan matriks warna per piksel. Blur tidak didukung di jalur ini. */
export function applyFxPixels(ctx: CanvasRenderingContext2D, w: number, h: number, p: FxParams) {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  const b = p.brightness / 100;
  const c = p.contrast / 100;
  const s = p.saturation / 100;
  const hr = (p.hue * Math.PI) / 180;
  const cosH = Math.cos(hr);
  const sinH = Math.sin(hr);
  const sep = p.sepia / 100;
  const gray = p.grayscale / 100;
  const inv = p.invert / 100;
  // saturate
  const sm = [0.213 + 0.787 * s, 0.715 - 0.715 * s, 0.072 - 0.072 * s, 0.213 - 0.213 * s, 0.715 + 0.285 * s, 0.072 - 0.072 * s, 0.213 - 0.213 * s, 0.715 - 0.715 * s, 0.072 + 0.928 * s];
  // hue-rotate
  const hm = [
    0.213 + cosH * 0.787 - sinH * 0.213, 0.715 - cosH * 0.715 - sinH * 0.715, 0.072 - cosH * 0.072 + sinH * 0.928,
    0.213 - cosH * 0.213 + sinH * 0.143, 0.715 + cosH * 0.285 + sinH * 0.14, 0.072 - cosH * 0.072 - sinH * 0.283,
    0.213 - cosH * 0.213 - sinH * 0.787, 0.715 - cosH * 0.715 + sinH * 0.715, 0.072 + cosH * 0.928 + sinH * 0.072,
  ];
  for (let i = 0; i < d.length; i += 4) {
    let r = d[i] * b, g = d[i + 1] * b, bl = d[i + 2] * b;
    r = (r - 127.5) * c + 127.5; g = (g - 127.5) * c + 127.5; bl = (bl - 127.5) * c + 127.5;
    let r2 = sm[0] * r + sm[1] * g + sm[2] * bl, g2 = sm[3] * r + sm[4] * g + sm[5] * bl, b2 = sm[6] * r + sm[7] * g + sm[8] * bl;
    if (p.hue !== 0) { r = hm[0] * r2 + hm[1] * g2 + hm[2] * b2; g = hm[3] * r2 + hm[4] * g2 + hm[5] * b2; bl = hm[6] * r2 + hm[7] * g2 + hm[8] * b2; } else { r = r2; g = g2; bl = b2; }
    if (sep > 0) {
      const sr = 0.393 * r + 0.769 * g + 0.189 * bl, sg = 0.349 * r + 0.686 * g + 0.168 * bl, sb = 0.272 * r + 0.534 * g + 0.131 * bl;
      r = r + (sr - r) * sep; g = g + (sg - g) * sep; bl = bl + (sb - bl) * sep;
    }
    if (gray > 0) {
      const l = 0.2126 * r + 0.7152 * g + 0.0722 * bl;
      r = r + (l - r) * gray; g = g + (l - g) * gray; bl = bl + (l - bl) * gray;
    }
    if (inv > 0) { r = r + (255 - 2 * r) * inv; g = g + (255 - 2 * g) * inv; bl = bl + (255 - 2 * bl) * inv; }
    d[i] = clamp255(r); d[i + 1] = clamp255(g); d[i + 2] = clamp255(bl);
  }
  ctx.putImageData(img, 0, 0);
}

export function drawVignette(ctx: CanvasRenderingContext2D, w: number, h: number, amount: number) {
  if (amount <= 0) return;
  const g = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.28, w / 2, h / 2, Math.hypot(w, h) / 2);
  g.addColorStop(0, "rgba(0,0,0,0)");
  g.addColorStop(1, `rgba(0,0,0,${Math.min(0.95, amount / 100)})`);
  ctx.save();
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

let forceFallback = false;
/** Hanya untuk pengujian: paksa jalur piksel manual. */
export function __forceFxFallback(v: boolean) {
  forceFallback = v;
}

/**
 * Menggambar frame ke kanvas keluaran dengan sumber ditentukan `src` (sx,sy,sw,sh) dan tujuan `dst` (dx,dy,dw,dh),
 * lalu menerapkan efek. Efek diterapkan pada seluruh kanvas keluaran setelah gambar ditaruh.
 */
export function drawWithFx(
  ctx: CanvasRenderingContext2D,
  frame: CanvasImageSource,
  src: { x: number; y: number; w: number; h: number },
  dst: { x: number; y: number; w: number; h: number },
  W: number,
  H: number,
  p: FxParams,
  useCssFilter: boolean
) {
  const blurPx = p.blur * (W / 1280);
  ctx.save();
  if (p.flipH || p.flipV) {
    ctx.translate(p.flipH ? W : 0, p.flipV ? H : 0);
    ctx.scale(p.flipH ? -1 : 1, p.flipV ? -1 : 1);
  }
  if (useCssFilter) ctx.filter = fxCss(p, blurPx) || "none";
  ctx.drawImage(frame, src.x, src.y, src.w, src.h, dst.x, dst.y, dst.w, dst.h);
  ctx.restore();
  if (!useCssFilter && (fxCss(p, 0) !== "")) applyFxPixels(ctx, W, H, p);
  drawVignette(ctx, W, H, p.vignette);
}

export const useCssFilterPath = () => !forceFallback && canvasFilterSupported();
