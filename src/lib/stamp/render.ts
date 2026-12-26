// Mesin render stempel. Satu fungsi (`renderStamp`) untuk pratinjau, hit-test, dan semua ekspor → WYSIWYG.
// Tekstur tinta dihitung dari koordinat milimeter + seed, jadi identik di resolusi berapa pun.
import qrcode from "qrcode-generator";
import { qrUtf8Data } from "@/lib/qrUtf8";
import { fontStack } from "@/lib/fontPresets";
import { LOCALE } from "@/i18n";
import { alphaBounds, extractInk } from "./imageInk";
import type { ArcLayer, DateFormat, FrameLayer, ImageLayer, InkParams, StampDesign, StampLayer, StampShape, SymbolKind, TextLayer } from "./model";

export const PAD_MM = 1;
type Pt = [number, number];
export type Images = Record<string, HTMLImageElement>;

function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}
const ctx2d = (c: HTMLCanvasElement) => c.getContext("2d", { willReadFrequently: true })!;

// ─── Token teks ────────────────────────────────────────────────────────────
export function formatStampDate(iso: string, fmt: DateFormat): string {
  const d = iso ? new Date(`${iso}T12:00:00`) : new Date();
  if (Number.isNaN(d.getTime())) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  if (fmt === "numeric") return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`;
  if (fmt === "dot") return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()}`;
  if (fmt === "iso") return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  return d.toLocaleDateString(LOCALE, { day: "2-digit", month: fmt === "long" ? "long" : "short", year: "numeric" });
}

export function applyTokens(text: string, d: StampDesign): string {
  const date = d.date ? new Date(`${d.date}T12:00:00`) : new Date();
  return text
    .replace(/\{tanggal\}|\{date\}/gi, formatStampDate(d.date, d.dateFormat))
    .replace(/\{hari\}|\{day\}/gi, date.toLocaleDateString(LOCALE, { weekday: "long" }))
    .replace(/\{bulan\}|\{month\}/gi, date.toLocaleDateString(LOCALE, { month: "long" }))
    .replace(/\{tahun\}|\{year\}/gi, String(date.getFullYear()))
    .replace(/\{nomor\}|\{number\}/gi, d.number);
}

// ─── Bentuk ────────────────────────────────────────────────────────────────
export function shapeOutline(shape: StampShape, w: number, h: number, inset: number): Pt[] {
  const iw = Math.max(0.1, w - inset * 2), ih = Math.max(0.1, h - inset * 2);
  const a = iw / 2, b = ih / 2;
  const arc = (cx: number, cy: number, r: number, from: number, to: number): Pt[] =>
    Array.from({ length: 13 }, (_, i) => { const t = from + ((to - from) * i) / 12; return [cx + r * Math.cos(t), cy + r * Math.sin(t)] as Pt; });
  switch (shape) {
    case "circle":
    case "oval":
      return Array.from({ length: 360 }, (_, i) => { const t = (i / 360) * Math.PI * 2 - Math.PI / 2; return [a * Math.cos(t), b * Math.sin(t)] as Pt; });
    case "rounded": {
      const r = Math.max(0, Math.min(w, h) * 0.16 - inset * 0.6);
      const H = Math.PI / 2;
      return [...arc(a - r, -b + r, r, -H, 0), ...arc(a - r, b - r, r, 0, H), ...arc(-a + r, b - r, r, H, 2 * H), ...arc(-a + r, -b + r, r, 2 * H, 3 * H)];
    }
    case "hexagon": return [[-a / 2, -b], [a / 2, -b], [a, 0], [a / 2, b], [-a / 2, b], [-a, 0]];
    case "octagon": {
      const c = Math.min(iw, ih) * 0.293;
      return [[-a + c, -b], [a - c, -b], [a, -b + c], [a, b - c], [a - c, b], [-a + c, b], [-a, b - c], [-a, -b + c]];
    }
    case "triangle": {
      // sudut mengecil terhadap titik berat agar garis bertingkat tetap sejajar
      const s = Math.max(0.05, 1 - (inset * 3) / Math.min(w, h)), cy = h / 6;
      return ([[0, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]] as Pt[]).map(([x, y]) => [x * s, cy + (y - cy) * s]);
    }
    case "diamond": return [[0, -b], [a, 0], [0, b], [-a, 0]];
    case "shield": {
      const pts: Pt[] = [[-a, -b], [a, -b], [a, -b * 0.1]];
      const q = (p0: Pt, p1: Pt, p2: Pt) => { for (let i = 1; i <= 16; i++) { const t = i / 16, u = 1 - t; pts.push([u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0], u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1]]); } };
      q([a, -b * 0.1], [a * 0.92, b * 0.62], [0, b]);
      q([0, b], [-a * 0.92, b * 0.62], [-a, -b * 0.1]);
      return pts;
    }
    default: return [[-a, -b], [a, -b], [a, b], [-a, b]];
  }
}

function tracePath(c: CanvasRenderingContext2D, pts: Pt[]) {
  c.beginPath();
  pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
  c.closePath();
}

/** Titik berjarak sama di sepanjang poligon tertutup. */
function resample(pts: Pt[], step: number): { p: Pt; angle: number }[] {
  let len = 0;
  const seg = pts.map((p, i) => { const q = pts[(i + 1) % pts.length]; const l = Math.hypot(q[0] - p[0], q[1] - p[1]); len += l; return l; });
  const n = Math.max(3, Math.round(len / Math.max(step, 0.5)));
  const real = len / n;
  const out: { p: Pt; angle: number }[] = [];
  let i = 0, acc = 0;
  for (let k = 0; k < n; k++) {
    const target = k * real;
    while (i < pts.length - 1 && acc + seg[i] < target) acc += seg[i++];
    const p = pts[i], q = pts[(i + 1) % pts.length];
    const t = seg[i] ? (target - acc) / seg[i] : 0;
    out.push({ p: [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t], angle: Math.atan2(q[1] - p[1], q[0] - p[0]) });
  }
  return out;
}

function drawFrame(c: CanvasRenderingContext2D, d: StampDesign, l: FrameLayer, s: number) {
  const shape = d.shape === "none" ? "rect" : d.shape;
  const lw = Math.max(0.05, l.width) * s;
  const outline = (inset: number) => shapeOutline(shape, d.wMm * s, d.hMm * s, inset * s);
  const inset = l.inset + l.width / 2;
  c.lineJoin = shape === "circle" || shape === "oval" ? "round" : "miter";
  c.lineWidth = lw;
  if (l.fill) { tracePath(c, outline(l.inset)); c.fill(); return; }
  if (l.style === "scallop") {
    const amp = l.width * 1.3;
    const pts = resample(outline(inset + amp), lw * 4.2);
    c.beginPath();
    pts.forEach((a, i) => {
      const b = pts[(i + 1) % pts.length];
      const mx = (a.p[0] + b.p[0]) / 2, my = (a.p[1] + b.p[1]) / 2;
      const dx = b.p[0] - a.p[0], dy = b.p[1] - a.p[1], len = Math.hypot(dx, dy) || 1;
      if (!i) c.moveTo(a.p[0], a.p[1]);
      c.quadraticCurveTo(mx + (dy / len) * amp * 2 * s, my - (dx / len) * amp * 2 * s, b.p[0], b.p[1]);
    });
    c.closePath();
    c.stroke();
    return;
  }
  if (l.style === "serrated") {
    const pts = resample(outline(inset), lw * 1.8);
    if (pts.length % 2) pts.pop();
    c.beginPath();
    pts.forEach((a, i) => {
      const depth = i % 2 ? lw * 1.7 : 0;
      const x = a.p[0] - Math.sin(a.angle) * depth, y = a.p[1] + Math.cos(a.angle) * depth;
      if (i) c.lineTo(x, y); else c.moveTo(x, y);
    });
    c.closePath();
    c.lineJoin = "miter";
    c.stroke();
    return;
  }
  if (l.style === "rope") {
    for (const a of resample(outline(inset), lw * 1.15)) {
      c.beginPath();
      c.ellipse(a.p[0], a.p[1], lw * 0.85, lw * 0.38, a.angle + Math.PI / 4, 0, Math.PI * 2);
      c.fill();
    }
    return;
  }
  if (l.style === "double") {
    c.lineWidth = lw * 0.62;
    tracePath(c, outline(l.inset + l.width * 0.31)); c.stroke();
    c.lineWidth = lw * 0.28;
    tracePath(c, outline(l.inset + l.width * 1.4)); c.stroke();
    return;
  }
  if (l.style === "dashed") c.setLineDash([lw * 3, lw * 1.8]);
  if (l.style === "dotted") { c.lineCap = "round"; c.setLineDash([0, lw * 2]); }
  tracePath(c, outline(inset));
  c.stroke();
  c.setLineDash([]);
}

// ─── Teks ──────────────────────────────────────────────────────────────────
const fontOf = (l: { bold: boolean; italic: boolean; font: string }, px: number) =>
  `${l.italic ? "italic " : ""}${l.bold ? 700 : 400} ${px}px ${fontStack(l.font)}`;

function drawArc(c: CanvasRenderingContext2D, d: StampDesign, l: ArcLayer, s: number) {
  const chars = Array.from(applyTokens(l.upper ? l.text.toUpperCase() : l.text, d).replace(/\n/g, " "));
  if (!chars.length) return;
  // wajik & segitiga: elips teks harus berada DI DALAM bentuk (segitiga: berpusat di titik berat)
  const fit = d.shape === "diamond" ? 0.72 : d.shape === "triangle" ? 0.64 : 1;
  if (d.shape === "triangle") c.translate(0, (d.hMm / 6) * s);
  const rx = Math.max(1, (d.wMm / 2) * fit - l.inset) * s, ry = Math.max(1, (d.hMm / 2) * fit - l.inset) * s;
  c.font = fontOf(l, l.size * s);
  c.textAlign = "center";
  c.textBaseline = "middle";
  // tabel panjang busur elips
  const N = 1440, table = new Float64Array(N + 1);
  const pos = (t: number): Pt => [rx * Math.cos(t), ry * Math.sin(t)];
  let prev = pos(0);
  for (let i = 1; i <= N; i++) { const p = pos((i / N) * Math.PI * 2); table[i] = table[i - 1] + Math.hypot(p[0] - prev[0], p[1] - prev[1]); prev = p; }
  const per = table[N];
  const lenAt = (t: number) => { const u = (((t / (Math.PI * 2)) % 1) + 1) % 1; const f = u * N, i = Math.floor(f); return table[i] + (table[Math.min(N, i + 1)] - table[i]) * (f - i); };
  const angleAt = (len: number) => {
    const target = ((len % per) + per) % per;
    let lo = 0, hi = N;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (table[m] <= target) lo = m; else hi = m; }
    return ((lo + (target - table[lo]) / (table[hi] - table[lo] || 1)) / N) * Math.PI * 2;
  };
  const adv = chars.map((ch) => c.measureText(ch).width);
  const gap = l.spacing * s;
  const total = adv.reduce((a, b) => a + b, 0) + gap * (chars.length - 1);
  const maxLen = (Math.min(360, Math.max(10, l.spread)) / 360) * per;
  const k = total > maxLen ? maxLen / total : 1; // otomatis dirapatkan bila terlalu panjang
  const bottom = l.side === "bottom";
  const mid = lenAt(bottom ? Math.PI / 2 : -Math.PI / 2);
  let cum = -total / 2;
  chars.forEach((ch, i) => {
    const off = (cum + adv[i] / 2) * k;
    cum += adv[i] + gap;
    const t = angleAt(mid + (bottom ? -off : off));
    const [x, y] = pos(t);
    const tx = -rx * Math.sin(t), ty = ry * Math.cos(t);
    c.save();
    c.translate(x, y);
    c.rotate(bottom ? Math.atan2(-ty, -tx) : Math.atan2(ty, tx));
    c.scale(k < 1 ? Math.max(0.35, k) : 1, 1);
    c.fillText(ch, 0, 0);
    c.restore();
  });
}

function drawText(c: CanvasRenderingContext2D, d: StampDesign, l: TextLayer, s: number) {
  const lines = applyTokens(l.upper ? l.text.toUpperCase() : l.text, d).split("\n");
  const width = (line: string, px: number) => {
    c.font = fontOf(l, px);
    const gap = l.spacing * s;
    return gap ? Array.from(line).reduce((a, ch) => a + c.measureText(ch).width + gap, -gap) : c.measureText(line).width;
  };
  let px = l.size * s;
  const widest0 = Math.max(0, ...lines.map((t) => width(t, px)));
  const limit = l.maxWidth * s;
  const k = limit > 0 && widest0 > limit ? limit / widest0 : 1; // muat otomatis
  const widths = lines.map((t) => width(t, px) * k); // width() mengubah c.font → ukur dulu
  px *= k;
  c.font = fontOf(l, px);
  const widest = Math.max(0, ...widths);
  const lh = px * l.lineHeight;
  c.textBaseline = "middle";
  c.textAlign = "left";
  lines.forEach((line, i) => {
    const y = (i - (lines.length - 1) / 2) * lh;
    let x = l.align === "left" ? -widest / 2 : l.align === "right" ? widest / 2 - widths[i] : -widths[i] / 2;
    const gap = l.spacing * s * k;
    if (!gap) { c.fillText(line, x, y); return; }
    for (const ch of Array.from(line)) { c.fillText(ch, x, y); x += c.measureText(ch).width + gap; }
  });
  if (l.box !== "none" && widest > 0) {
    const pad = l.boxPad * s, lw = l.boxWidth * s;
    const bw = widest + pad * 2, bh = lh * (lines.length - 1) + px + pad * 2;
    const rect = (w: number, h: number) => { c.beginPath(); if (l.box === "rounded" && c.roundRect) c.roundRect(-w / 2, -h / 2, w, h, Math.min(w, h) * 0.22); else c.rect(-w / 2, -h / 2, w, h); c.stroke(); };
    c.lineWidth = lw;
    rect(bw, bh);
    if (l.box === "double") { c.lineWidth = lw * 0.45; rect(bw + lw * 3.4, bh + lw * 3.4); }
  }
}

// ─── Simbol ────────────────────────────────────────────────────────────────
function polyStar(c: CanvasRenderingContext2D, points: number, inner: number, r: number) {
  c.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const t = (i / (points * 2)) * Math.PI * 2 - Math.PI / 2;
    const q = i % 2 ? r * inner : r;
    if (i) c.lineTo(q * Math.cos(t), q * Math.sin(t)); else c.moveTo(q * Math.cos(t), q * Math.sin(t));
  }
  c.closePath();
  c.fill();
}

const PATHS: Partial<Record<SymbolKind, string>> = {
  check: "M9 16.2 4.8 12l-2.1 2.1L9 20.4 21.5 7.9l-2.1-2.1z",
  cross: "M18.4 3.5 12 9.9 5.6 3.5 3.5 5.6 9.9 12l-6.4 6.4 2.1 2.1L12 14.1l6.4 6.4 2.1-2.1L14.1 12l6.4-6.4z",
  heart: "M12 21C5 15.4 2 12.2 2 8.4 2 5.4 4.4 3 7.4 3c1.8 0 3.5.9 4.6 2.3C13.1 3.9 14.8 3 16.6 3 19.6 3 22 5.4 22 8.4c0 3.8-3 7-10 12.6z",
  shield: "M12 1 3 4.5V11c0 5.8 3.8 10.4 9 12 5.2-1.6 9-6.2 9-12V4.5z",
  crown: "M3 18h18v3H3zM3 16 2 6l5.5 4L12 3l4.5 7L22 6l-1 10z",
  bolt: "M13 1 4 14h7l-1 9 10-14h-7z",
  leaf: "M21 3C9 3 3 9 3 16c0 1.4.3 2.7.8 3.8L2 22l1.4 1.4 2-2.2C6.6 21.7 7.8 22 9 22c8 0 12-8 12-19zM6.5 18C8 13 12 10 16 8c-4 3-6.5 6-8 10.5z",
  phone: "M6.6 10.8c1.4 2.8 3.8 5.1 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1C10.6 21 3 13.4 3 4c0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.3.2 2.5.6 3.6.1.3 0 .7-.2 1z",
  home: "M12 3 2 12h3v9h5v-6h4v6h5v-9h3z",
};

function drawSymbol(c: CanvasRenderingContext2D, kind: SymbolKind, size: number) {
  const r = size / 2;
  if (kind === "star") return polyStar(c, 5, 0.42, r);
  if (kind === "star6") return polyStar(c, 6, 0.55, r);
  if (kind === "diamond") return polyStar(c, 4, 0.55, r);
  if (kind === "dot") { c.beginPath(); c.arc(0, 0, r, 0, Math.PI * 2); c.fill(); return; }
  if (kind === "flower") {
    for (let i = 0; i < 8; i++) { const t = (i / 8) * Math.PI * 2; c.beginPath(); c.ellipse(Math.cos(t) * r * 0.58, Math.sin(t) * r * 0.58, r * 0.42, r * 0.22, t, 0, Math.PI * 2); c.fill(); }
    c.beginPath(); c.arc(0, 0, r * 0.24, 0, Math.PI * 2); c.fill();
    return;
  }
  if (kind === "gear") {
    c.beginPath();
    for (let i = 0; i < 48; i++) { const t = (i / 48) * Math.PI * 2, q = i % 4 < 2 ? r : r * 0.8; if (i) c.lineTo(q * Math.cos(t), q * Math.sin(t)); else c.moveTo(q, 0); }
    c.closePath();
    c.moveTo(r * 0.4, 0); c.arc(0, 0, r * 0.4, 0, Math.PI * 2, true);
    c.fill("evenodd");
    return;
  }
  if (kind === "laurel") {
    c.lineWidth = r * 0.035;
    for (const side of [-1, 1]) {
      c.beginPath();
      c.arc(0, 0, r * 0.84, Math.PI / 2 + side * 0.22, Math.PI / 2 + side * 2.55, side < 0);
      c.stroke();
      for (let i = 0; i < 8; i++) {
        const t = Math.PI / 2 + side * (0.4 + i * 0.3);
        for (const out of [-1, 1]) {
          const rr = r * (0.84 + out * 0.09);
          c.beginPath();
          c.ellipse(rr * Math.cos(t), rr * Math.sin(t), r * 0.13, r * 0.05, t + side * (Math.PI / 2 - out * 0.55), 0, Math.PI * 2);
          c.fill();
        }
      }
    }
    return;
  }
  const path = PATHS[kind];
  if (!path) return;
  c.save();
  c.scale(size / 24, size / 24);
  c.translate(-12, -12);
  c.fill(new Path2D(path));
  c.restore();
}

// ─── Gambar ────────────────────────────────────────────────────────────────
const inkCache = new WeakMap<HTMLImageElement, Map<string, { canvas: HTMLCanvasElement; mode: string }>>();
export const SOURCE_MAX = 1400;

export function processedImage(img: HTMLImageElement, ink: InkParams): { canvas: HTMLCanvasElement; mode: string } {
  const key = JSON.stringify(ink);
  let m = inkCache.get(img);
  if (!m) inkCache.set(img, (m = new Map()));
  const hit = m.get(key);
  if (hit) return hit;
  const iw = img.naturalWidth || img.width || 512, ih = img.naturalHeight || img.height || 512;
  const [cl, ct, cr, cb] = ink.crop;
  const sx = (iw * cl) / 100, sy = (ih * ct) / 100;
  const sw = Math.max(1, iw * (1 - (cl + cr) / 100)), sh = Math.max(1, ih * (1 - (ct + cb) / 100));
  // SVG kecil diperbesar; foto besar diperkecil
  const vector = /^data:image\/svg/i.test(img.src);
  const scale = vector ? SOURCE_MAX / Math.max(sw, sh) : Math.min(1, SOURCE_MAX / Math.max(sw, sh));
  const src = canvas(sw * scale, sh * scale);
  const c = ctx2d(src);
  c.drawImage(img, sx, sy, sw, sh, 0, 0, src.width, src.height);
  const res = extractInk(c.getImageData(0, 0, src.width, src.height), ink);
  const b = ink.autoTrim ? alphaBounds(res) : null;
  const out = canvas(b ? b.w : res.width, b ? b.h : res.height);
  ctx2d(out).putImageData(new ImageData(res.data as Uint8ClampedArray<ArrayBuffer>, res.width, res.height), b ? -b.x : 0, b ? -b.y : 0);
  const value = { canvas: out, mode: res.mode };
  if (m.size > 6) m.delete(m.keys().next().value as string);
  m.set(key, value);
  return value;
}

function drawImageLayer(c: CanvasRenderingContext2D, l: ImageLayer, img: HTMLImageElement, s: number): string {
  const p = processedImage(img, l.ink);
  const w = l.size * s, h = (w * p.canvas.height) / p.canvas.width;
  if (l.clip !== "none") {
    c.beginPath();
    const side = l.clip === "circle" ? Math.min(w, h) : 0;
    if (l.clip === "circle") c.arc(0, 0, side / 2, 0, Math.PI * 2);
    else { const q = Math.min(w, h); c.rect(-q / 2, -q / 2, q, q); }
    c.clip();
  }
  c.drawImage(p.canvas, -w / 2, -h / 2, w, h);
  return p.mode;
}

// ─── Lapisan ───────────────────────────────────────────────────────────────
function drawLayer(d: StampDesign, l: StampLayer, images: Images, s: number, W: number, H: number): HTMLCanvasElement {
  const lc = canvas(W, H);
  const c = ctx2d(lc);
  c.fillStyle = "#000";
  c.strokeStyle = "#000";
  c.translate(W / 2 + l.x * s, H / 2 + l.y * s);
  c.rotate((l.rotation * Math.PI) / 180);
  let original = false;
  if (l.type === "frame") drawFrame(c, d, l, s);
  else if (l.type === "arc") drawArc(c, d, l, s);
  else if (l.type === "text") drawText(c, d, l, s);
  else if (l.type === "symbol") {
    drawSymbol(c, l.symbol, l.size * s);
    if (l.mirror && l.x) { c.translate(-2 * l.x * s, 0); drawSymbol(c, l.symbol, l.size * s); }
  } else if (l.type === "line") {
    c.lineWidth = l.width * s;
    if (l.dashed) c.setLineDash([l.width * s * 3, l.width * s * 2]);
    c.beginPath(); c.moveTo((-l.length / 2) * s, 0); c.lineTo((l.length / 2) * s, 0); c.stroke();
  } else if (l.type === "qr") {
    const content = applyTokens(l.content, d);
    if (content) {
      try {
        const qr = qrcode(0, "M");
        qr.addData(qrUtf8Data(content));
        qr.make();
        const n = qr.getModuleCount(), m = (l.size * s) / n;
        for (let r = 0; r < n; r++) for (let q = 0; q < n; q++)
          if (qr.isDark(r, q)) c.fillRect(-(l.size * s) / 2 + q * m, -(l.size * s) / 2 + r * m, m + 0.35, m + 0.35);
      } catch { /* isi terlalu panjang untuk QR */ }
    }
  } else if (l.type === "image") {
    const img = images[l.asset];
    if (img) original = drawImageLayer(c, l, img, s) === "original";
  }
  if (!original) {
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = "source-in";
    c.fillStyle = l.color || d.color;
    c.fillRect(0, 0, W, H);
  }
  return lc;
}

// ─── Efek tinta ────────────────────────────────────────────────────────────
function hash(x: number, y: number, seed: number) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1103515245);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function noise(x: number, y: number, seed: number) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi, seed), b = hash(xi + 1, yi, seed), c = hash(xi, yi + 1, seed), e = hash(xi + 1, yi + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + e) * u * v;
}

function applyEffects(main: HTMLCanvasElement, d: StampDesign, s: number) {
  const e = d.effects;
  const c = ctx2d(main);
  const W = main.width, H = main.height;
  if (e.bleed > 0) {
    const copy = canvas(W, H);
    ctx2d(copy).drawImage(main, 0, 0);
    const r = (e.bleed / 100) * 0.3 * s;
    c.globalCompositeOperation = "destination-over";
    for (let i = 0; i < 8; i++) c.drawImage(copy, Math.cos((i * Math.PI) / 4) * r, Math.sin((i * Math.PI) / 4) * r);
    c.globalCompositeOperation = "source-over";
  }
  if (e.double > 0) {
    const copy = canvas(W, H);
    ctx2d(copy).drawImage(main, 0, 0);
    c.globalCompositeOperation = "destination-over";
    c.globalAlpha = (e.double / 100) * 0.55;
    c.drawImage(copy, 0.65 * s, 0.4 * s);
    c.globalAlpha = 1;
    c.globalCompositeOperation = "source-over";
  }
  if (!e.wear && !e.grain && !e.rough && !e.pressure && e.opacity >= 100) return;
  const img = c.getImageData(0, 0, W, H);
  const out = img.data;
  const src = e.rough > 0 ? new Uint8ClampedArray(out) : out;
  const seed = e.seed | 0;
  const amp = (e.rough / 100) * 0.34 * s;
  const dir = hash(seed, 1, 9) * Math.PI * 2, gx = Math.cos(dir), gy = Math.sin(dir);
  const half = Math.max(d.wMm, d.hMm) / 2;
  for (let y = 0; y < H; y++) {
    const my = (y - H / 2) / s;
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      const mx = (x - W / 2) / s;
      let a = out[i + 3];
      if (amp) {
        const sx = Math.round(x + (noise(mx * 2.6, my * 2.6, seed + 11) - 0.5) * 2 * amp);
        const sy = Math.round(y + (noise(mx * 2.6, my * 2.6, seed + 23) - 0.5) * 2 * amp);
        const j = sx >= 0 && sy >= 0 && sx < W && sy < H ? (sy * W + sx) * 4 : -1;
        a = j < 0 ? 0 : src[j + 3];
        if (a && j >= 0) { out[i] = src[j]; out[i + 1] = src[j + 1]; out[i + 2] = src[j + 2]; }
      }
      if (a) {
        if (e.pressure) {
          const grad = ((mx * gx + my * gy) / half + 1) / 2;
          const low = noise(mx * 0.09, my * 0.09, seed + 41);
          a *= 1 - (e.pressure / 100) * Math.max(0, Math.min(1, grad * 0.9 + (low - 0.5) * 1.4)) * 0.8;
        }
        if (e.wear) {
          const n = noise(mx * 0.75, my * 0.75, seed) * 0.6 + noise(mx * 2.3, my * 2.3, seed + 3) * 0.3 + noise(mx * 6, my * 6, seed + 5) * 0.1;
          const t = 0.18 + (e.wear / 100) * 0.34;
          if (n < t) a *= Math.max(0, 1 - (t - n) * 14);
        }
        if (e.grain && noise(mx * 7, my * 7, seed + 77) < (e.grain / 100) * 0.45) a *= 0.35;
        a *= e.opacity / 100;
      }
      out[i + 3] = a;
    }
  }
  c.putImageData(img, 0, 0);
}

export interface RenderOptions { effects?: boolean; tilt?: boolean; only?: (l: StampLayer) => boolean }

/** Kanvas stempel pada `s` piksel/mm, latar transparan, termasuk margin PAD_MM. */
export function renderStamp(d: StampDesign, images: Images, s: number, opts: RenderOptions = {}): HTMLCanvasElement {
  const W = Math.round((d.wMm + PAD_MM * 2) * s), H = Math.round((d.hMm + PAD_MM * 2) * s);
  const main = canvas(W, H);
  const c = ctx2d(main);
  for (const l of d.layers) {
    if (!l.visible || (opts.only && !opts.only(l))) continue;
    c.globalCompositeOperation = l.knockout && !opts.only ? "destination-out" : "source-over";
    c.drawImage(drawLayer(d, l, images, s, W, H), 0, 0);
  }
  c.globalCompositeOperation = "source-over";
  if (opts.effects !== false) applyEffects(main, d, s);
  if (opts.tilt === false || !d.tilt) return main;
  const size = tiltedSize(d.wMm + PAD_MM * 2, d.hMm + PAD_MM * 2, d.tilt);
  const out = canvas(size.w * s, size.h * s);
  const o = ctx2d(out);
  o.translate(out.width / 2, out.height / 2);
  o.rotate((d.tilt * Math.PI) / 180);
  o.drawImage(main, -W / 2, -H / 2);
  return out;
}

export function tiltedSize(w: number, h: number, deg: number) {
  const r = (deg * Math.PI) / 180, c = Math.abs(Math.cos(r)), s = Math.abs(Math.sin(r));
  return { w: w * c + h * s, h: w * s + h * c };
}

/** Ukuran fisik (mm) kanvas hasil ekspor. */
export const outputSizeMm = (d: StampDesign) => tiltedSize(d.wMm + PAD_MM * 2, d.hMm + PAD_MM * 2, d.tilt);

/** Kotak pembatas sebuah lapisan (mm, relatif pusat stempel, tanpa tilt). */
export function layerBounds(d: StampDesign, l: StampLayer, images: Images) {
  const s = 6;
  const c = renderStamp(d, images, s, { effects: false, tilt: false, only: (x) => x.id === l.id });
  const b = alphaBounds(ctx2d(c).getImageData(0, 0, c.width, c.height), 24);
  return b ? { x: (b.x - c.width / 2) / s, y: (b.y - c.height / 2) / s, w: b.w / s, h: b.h / s } : null;
}

/** Lapisan teratas pada titik (mm). Toleransi ±1 mm. */
export function hitTest(d: StampDesign, images: Images, mx: number, my: number): StampLayer | null {
  const s = 5;
  for (let i = d.layers.length - 1; i >= 0; i--) {
    const l = d.layers[i];
    if (!l.visible || l.locked) continue;
    const c = renderStamp(d, images, s, { effects: false, tilt: false, only: (x) => x.id === l.id });
    const cx = Math.round(c.width / 2 + mx * s), cy = Math.round(c.height / 2 + my * s), r = 5;
    const x0 = Math.max(0, cx - r), y0 = Math.max(0, cy - r);
    const w = Math.min(c.width, cx + r + 1) - x0, h = Math.min(c.height, cy + r + 1) - y0;
    if (w <= 0 || h <= 0) continue;
    const data = ctx2d(c).getImageData(x0, y0, w, h).data;
    for (let k = 3; k < data.length; k += 4) if (data[k] > 40) return l;
  }
  return null;
}

/** Tunggu semua font yang dipakai desain siap, agar teks tidak dirender dengan font cadangan. */
export async function ensureStampFonts(d: StampDesign): Promise<void> {
  if (!document.fonts?.load) return;
  const jobs = d.layers.flatMap((l) => (l.type === "text" || l.type === "arc" ? [document.fonts.load(fontOf(l, 32), l.text).catch(() => [])] : []));
  await Promise.race([Promise.all(jobs), new Promise((r) => setTimeout(r, 2500))]);
}
