// Gambar roda untuk alat Roda / Picker. Roda dirender SEKALI ke bitmap (teks & warna), lalu tiap frame hanya
// diputar + ditempel — 500 segmen pun tetap 60 fps. Titik pada pointer dihitung dari sudut yang sama dengan
// yang digambar, sehingga pemenang yang tampil selalu persis yang ada di bawah panah.

export interface WheelSeg { label: string; weight: number; color: string; text: string }

export interface WheelPalette { id: string; name: string; colors: string[] }
export const WHEEL_PALETTES: WheelPalette[] = [
  { id: "rainbow", name: "Pelangi", colors: ["#ef4444", "#f97316", "#eab308", "#22c55e", "#06b6d4", "#3b82f6", "#8b5cf6", "#ec4899"] },
  { id: "pastel", name: "Pastel", colors: ["#fecaca", "#fed7aa", "#fef08a", "#bbf7d0", "#a5f3fc", "#bfdbfe", "#ddd6fe", "#fbcfe8"] },
  { id: "neon", name: "Neon", colors: ["#ff0080", "#ff8c00", "#ffee00", "#00ff6a", "#00e5ff", "#2979ff", "#aa00ff"] },
  { id: "ocean", name: "Samudra", colors: ["#0c4a6e", "#0369a1", "#0ea5e9", "#38bdf8", "#14b8a6", "#0d9488", "#155e75"] },
  { id: "sunset", name: "Senja", colors: ["#7c2d12", "#c2410c", "#ea580c", "#f59e0b", "#e11d48", "#be185d", "#9333ea"] },
  { id: "forest", name: "Hutan", colors: ["#14532d", "#15803d", "#4d7c0f", "#65a30d", "#0f766e", "#854d0e", "#78350f"] },
  { id: "mono", name: "Monokrom", colors: ["#0f172a", "#334155", "#64748b", "#94a3b8", "#cbd5e1", "#475569"] },
  { id: "duo", name: "Dua Warna", colors: ["#4f46e5", "#f8fafc"] },
];

export function readableText(hex: string): string {
  const h = hex.replace("#", "");
  const n = h.length === 3 ? h.split("").map((c) => c + c).join("") : h.padEnd(6, "0");
  const r = parseInt(n.slice(0, 2), 16), g = parseInt(n.slice(2, 4), 16), b = parseInt(n.slice(4, 6), 16);
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  return lum > 0.6 ? "#0f172a" : "#ffffff";
}

export function buildSegments(entries: { label: string; weight: number }[], colors: string[]): WheelSeg[] {
  const live = entries.filter((e) => e.weight > 0);
  const pal = colors.length ? colors : WHEEL_PALETTES[0].colors;
  return live.map((e, i) => {
    let c = pal[i % pal.length];
    // Segmen terakhir tidak boleh sewarna dengan segmen pertama (bertetangga di lingkaran).
    if (live.length > 1 && i === live.length - 1 && i % pal.length === 0 && pal.length > 1) c = pal[1];
    return { label: e.label, weight: e.weight, color: c, text: readableText(c) };
  });
}

const TAU = Math.PI * 2;
const mod = (a: number, n: number) => ((a % n) + n) % n;

export function segmentBounds(segs: WheelSeg[]): number[] {
  const total = segs.reduce((s, g) => s + g.weight, 0) || 1;
  const out: number[] = [0];
  let acc = 0;
  for (const g of segs) { acc += (g.weight / total) * TAU; out.push(acc); }
  out[out.length - 1] = TAU;
  return out;
}

/** Indeks segmen yang berada di bawah panah (atas) pada rotasi `rot` (radian, searah jarum jam). */
export function indexAtPointer(bounds: number[], rot: number): number {
  const phi = mod(-Math.PI / 2 - rot, TAU);
  let lo = 0, hi = bounds.length - 2;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (bounds[mid] <= phi) lo = mid; else hi = mid - 1;
  }
  return lo;
}

/** Rotasi akhir agar segmen `idx` (pada posisi relatif `at` ∈ (0,1) di dalam segmen) berhenti di bawah panah. */
export function targetRotation(bounds: number[], idx: number, at: number, current: number, extraSpins: number): number {
  const phi = bounds[idx] + (bounds[idx + 1] - bounds[idx]) * at;
  const rotStar = -Math.PI / 2 - phi;
  return current + extraSpins * TAU + mod(rotStar - current, TAU);
}

function fitText(ctx: CanvasRenderingContext2D, text: string, maxW: number): string {
  if (ctx.measureText(text).width <= maxW) return text;
  let lo = 0, hi = text.length;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (ctx.measureText(text.slice(0, mid) + "…").width <= maxW) lo = mid; else hi = mid - 1;
  }
  return lo > 0 ? text.slice(0, lo) + "…" : "";
}

export interface WheelStyle { rim: string; font: string }

/** Bitmap roda (tanpa panah & hub). `px` = sisi bitmap dalam piksel perangkat. */
export function renderWheelBitmap(segs: WheelSeg[], px: number, style: WheelStyle): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = c.height = px;
  const g = c.getContext("2d");
  if (!g) return c;
  const cx = px / 2, R = px / 2 - 2;
  const rimW = Math.max(4, R * 0.045);
  const inner = R - rimW;
  const bounds = segmentBounds(segs);
  g.translate(cx, cx);
  g.fillStyle = style.rim;
  g.beginPath(); g.arc(0, 0, R, 0, TAU); g.fill();
  if (segs.length === 0) {
    g.fillStyle = "#e2e8f0"; g.beginPath(); g.arc(0, 0, inner, 0, TAU); g.fill();
    return c;
  }
  if (segs.length === 1) {
    g.fillStyle = segs[0].color; g.beginPath(); g.arc(0, 0, inner, 0, TAU); g.fill();
  } else {
    segs.forEach((s, i) => {
      g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, inner, bounds[i], bounds[i + 1]); g.closePath();
      g.fillStyle = s.color; g.fill();
    });
    // garis pemisah tipis
    if (segs.length <= 120) {
      g.strokeStyle = "rgba(255,255,255,.55)"; g.lineWidth = Math.max(1, px / 700);
      segs.forEach((_s, i) => { g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(bounds[i]) * inner, Math.sin(bounds[i]) * inner); g.stroke(); });
    }
  }
  // paku di tepi
  const pegs = Math.min(segs.length, 72);
  g.fillStyle = "rgba(255,255,255,.9)";
  if (segs.length > 1) for (let i = 0; i < pegs; i++) {
    const a = segs.length <= 72 ? bounds[i] : (i / pegs) * TAU;
    g.beginPath(); g.arc(Math.cos(a) * (R - rimW / 2), Math.sin(a) * (R - rimW / 2), Math.max(1.5, rimW * 0.22), 0, TAU); g.fill();
  }
  // label
  const hub = inner * 0.16;
  segs.forEach((s, i) => {
    const frac = (bounds[i + 1] - bounds[i]) / TAU;
    const arcAt = frac * TAU * inner * 0.62;
    const fontPx = Math.min(inner * 0.1, arcAt / 1.25);
    if (fontPx < 7 * (px / 600)) return; // terlalu sempit untuk dibaca
    g.save();
    g.rotate((bounds[i] + bounds[i + 1]) / 2);
    g.font = `700 ${fontPx}px ${style.font}`;
    g.textAlign = "right"; g.textBaseline = "middle";
    g.fillStyle = s.text;
    const maxW = inner * 0.93 - hub * 1.5;
    const t = fitText(g, s.label, maxW);
    if (t) g.fillText(t, inner * 0.93, 0);
    g.restore();
  });
  return c;
}

export interface HubStyle { text?: string; img?: CanvasImageSource | null; fill: string; ink: string; pointer: string }

/** Tempel bitmap berputar + hub + panah ke kanvas tampilan (ukuran CSS `size`, DPR `dpr`). */
export function paintWheel(ctx: CanvasRenderingContext2D, size: number, dpr: number, bitmap: HTMLCanvasElement | null, rot: number, hub: HubStyle, font: string): void {
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, size, size);
  const cx = size / 2, cy = size / 2 + size * 0.025;
  const R = size / 2 * 0.9;
  if (bitmap) {
    ctx.save();
    ctx.translate(cx, cy);
    // Tanpa shadowBlur di sini: blur pada bitmap besar yang dilukis ulang tiap frame sangat mahal di perangkat lemah.
    // Bayangan roda dibuat statis lewat elemen CSS di belakang kanvas (lihat WheelPanel).
    ctx.rotate(rot);
    ctx.drawImage(bitmap, -R, -R, R * 2, R * 2);
    ctx.restore();
  }
  // hub
  const hr = R * 0.17;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.beginPath(); ctx.arc(0, 0, hr, 0, TAU);
  ctx.fillStyle = hub.fill; ctx.shadowColor = "rgba(0,0,0,.35)"; ctx.shadowBlur = hr * 0.35; ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.lineWidth = Math.max(2, hr * 0.12); ctx.strokeStyle = hub.pointer; ctx.stroke();
  if (hub.img) {
    ctx.save(); ctx.beginPath(); ctx.arc(0, 0, hr * 0.86, 0, TAU); ctx.clip();
    ctx.drawImage(hub.img, -hr * 0.86, -hr * 0.86, hr * 1.72, hr * 1.72);
    ctx.restore();
  } else if (hub.text) {
    ctx.fillStyle = hub.ink; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    let fs = hr * 0.6;
    ctx.font = `800 ${fs}px ${font}`;
    while (ctx.measureText(hub.text).width > hr * 1.55 && fs > 6) { fs -= 1; ctx.font = `800 ${fs}px ${font}`; }
    ctx.fillText(hub.text, 0, 1);
  }
  ctx.restore();
  // panah (di atas, menunjuk ke bawah)
  const pw = R * 0.13, ph = R * 0.2;
  const tipY = cy - R + R * 0.1;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cx - pw, tipY - ph); ctx.lineTo(cx + pw, tipY - ph); ctx.lineTo(cx, tipY);
  ctx.closePath();
  ctx.fillStyle = hub.pointer; ctx.shadowColor = "rgba(0,0,0,.4)"; ctx.shadowBlur = R * 0.04; ctx.shadowOffsetY = R * 0.015;
  ctx.fill();
  ctx.shadowColor = "transparent";
  ctx.lineWidth = Math.max(1.5, R * 0.012); ctx.strokeStyle = "#ffffff"; ctx.stroke();
  ctx.restore();
}
