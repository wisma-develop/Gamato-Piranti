import { stripAll } from "@/lib/stripRepeat";
// Inti Teks & Subtitle: model caption, parser/penulis SRT-VTT, dan penggambar teks (dipakai pratinjau DAN ekspor).
import { wrapText } from "@/lib/businessDocCanvas";

export type Caption = { id: string; start: number; end: number; text: string };

export type CapStyle = {
  family: "alan" | "sans" | "serif" | "mono" | "impact";
  /** % dari tinggi video */
  size: number;
  bold: boolean;
  italic: boolean;
  color: string;
  outline: boolean;
  outlineColor: string;
  /** 0–100 */
  outlineWidth: number;
  box: boolean;
  boxColor: string;
  /** 0–100 */
  boxOpacity: number;
  shadow: boolean;
  position: "top" | "middle" | "bottom";
  /** jarak dari tepi, % tinggi */
  margin: number;
  upper: boolean;
};

export const DEFAULT_CAP_STYLE: CapStyle = {
  family: "alan",
  size: 5.5,
  bold: true,
  italic: false,
  color: "#ffffff",
  outline: true,
  outlineColor: "#000000",
  outlineWidth: 40,
  box: false,
  boxColor: "#000000",
  boxOpacity: 55,
  shadow: false,
  position: "bottom",
  margin: 7,
  upper: false,
};

export const FONT_STACKS: Record<CapStyle["family"], string> = {
  alan: "'Alan Sans', 'Segoe UI', Arial, sans-serif",
  sans: "Arial, Helvetica, sans-serif",
  serif: "Georgia, 'Times New Roman', serif",
  mono: "'Courier New', ui-monospace, monospace",
  impact: "Impact, 'Arial Black', sans-serif",
};

const pad = (n: number, len: number) => String(Math.max(0, Math.floor(n))).padStart(len, "0");

export function toTimestamp(sec: number, sep: "," | "." = ","): string {
  const total = Math.max(0, Math.round(sec * 1000));
  const h = Math.floor(total / 3600000);
  const m = Math.floor((total % 3600000) / 60000);
  const s = Math.floor((total % 60000) / 1000);
  const ms = total % 1000;
  return `${pad(h, 2)}:${pad(m, 2)}:${pad(s, 2)}${sep}${pad(ms, 3)}`;
}

export const generateSrt = (caps: Caption[]) => caps.map((c, i) => `${i + 1}\n${toTimestamp(c.start)} --> ${toTimestamp(c.end)}\n${c.text}\n`).join("\n");
export const generateVtt = (caps: Caption[]) => `WEBVTT\n\n${caps.map((c) => `${toTimestamp(c.start, ".")} --> ${toTimestamp(c.end, ".")}\n${c.text}\n`).join("\n")}`;
export const generateTxt = (caps: Caption[]) => caps.map((c) => c.text).join("\n");

function parseStamp(s: string): number {
  const m = /^(?:(\d+):)?(\d{1,2}):(\d{1,2})(?:[.,](\d{1,3}))?$/.exec(s.trim());
  if (!m) return NaN;
  const ms = m[4] ? Number(m[4].padEnd(3, "0")) : 0;
  return Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]) + ms / 1000;
}

let idc = 0;
export const newCapId = () => `cap-${Date.now().toString(36)}-${idc++}`;

/** Membaca SRT atau WebVTT. Blok yang rusak dilewati (dihitung di `skipped`). */
export function parseSubtitles(text: string): { captions: Caption[]; skipped: number } {
  const norm = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const blocks = norm.split(/\n{2,}/);
  const out: Caption[] = [];
  let skipped = 0;
  for (const block of blocks) {
    const lines = block.split("\n").filter((l) => l.trim() !== "");
    if (!lines.length) continue;
    if (/^(WEBVTT|NOTE|STYLE|REGION)/.test(lines[0])) continue;
    const ti = lines.findIndex((l) => l.includes("-->"));
    if (ti < 0) {
      skipped++;
      continue;
    }
    const [a, rest] = lines[ti].split("-->");
    const b = (rest ?? "").trim().split(/\s+/)[0];
    const start = parseStamp(a);
    const end = parseStamp(b);
    if (isNaN(start) || isNaN(end) || end <= start) {
      skipped++;
      continue;
    }
    const body = stripAll(lines.slice(ti + 1).join("\n"), /<[^>]+>/g)
      .replace(/\{\\an?\d\}/g, "")
      .trim();
    out.push({ id: newCapId(), start, end, text: body });
  }
  return { captions: out.sort((a, b) => a.start - b.start), skipped };
}

/** Bagi naskah (satu caption per baris) ke rentang waktu, sebanding dengan panjang teks. */
export function distributeScript(script: string, from: number, to: number): Caption[] {
  const lines = script.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length || to <= from) return [];
  const weights = lines.map((l) => Math.max(8, l.length));
  const total = weights.reduce((a, b) => a + b, 0);
  let cur = from;
  return lines.map((text, i) => {
    const dur = ((to - from) * weights[i]) / total;
    const c = { id: newCapId(), start: cur, end: i === lines.length - 1 ? to : cur + dur, text };
    cur += dur;
    return c;
  });
}

export function activeCaption(caps: Caption[], t: number): Caption | undefined {
  return caps.find((c) => t >= c.start && t < c.end);
}

/** Menggambar satu caption. Ukuran huruf = persen tinggi kanvas → pratinjau dan ekspor identik di resolusi berapa pun. */
export function drawCaption(ctx: CanvasRenderingContext2D, text: string, W: number, H: number, st: CapStyle) {
  const raw = st.upper ? text.toUpperCase() : text;
  if (!raw.trim()) return;
  const fontPx = Math.max(8, (st.size / 100) * H);
  ctx.save();
  ctx.font = `${st.italic ? "italic " : ""}${st.bold ? 700 : 400} ${fontPx}px ${FONT_STACKS[st.family]}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const maxW = W * 0.9;
  const lines = raw.split("\n").flatMap((l) => (l.trim() ? wrapText(ctx, l, maxW) : [""]));
  const lh = fontPx * 1.28;
  const blockH = lines.length * lh;
  const mg = (st.margin / 100) * H;
  let top: number;
  if (st.position === "top") top = mg;
  else if (st.position === "middle") top = (H - blockH) / 2;
  else top = H - mg - blockH;
  lines.forEach((line, i) => {
    if (!line) return;
    const cy = top + i * lh + lh / 2;
    if (st.box) {
      const w = ctx.measureText(line).width + fontPx * 0.7;
      const hexA = Math.round((st.boxOpacity / 100) * 255).toString(16).padStart(2, "0");
      ctx.fillStyle = `${st.boxColor}${hexA}`;
      const bx = W / 2 - w / 2;
      const by = cy - lh / 2 + lh * 0.06;
      const bh = lh * 0.88;
      const r = fontPx * 0.2;
      ctx.beginPath();
      ctx.moveTo(bx + r, by);
      ctx.arcTo(bx + w, by, bx + w, by + bh, r);
      ctx.arcTo(bx + w, by + bh, bx, by + bh, r);
      ctx.arcTo(bx, by + bh, bx, by, r);
      ctx.arcTo(bx, by, bx + w, by, r);
      ctx.closePath();
      ctx.fill();
    }
    if (st.shadow) {
      ctx.shadowColor = "rgba(0,0,0,0.75)";
      ctx.shadowBlur = fontPx * 0.18;
      ctx.shadowOffsetY = fontPx * 0.05;
    }
    if (st.outline && st.outlineWidth > 0) {
      ctx.lineJoin = "round";
      ctx.lineWidth = fontPx * 0.2 * (st.outlineWidth / 100);
      ctx.strokeStyle = st.outlineColor;
      ctx.strokeText(line, W / 2, cy);
    }
    ctx.shadowColor = "transparent";
    ctx.fillStyle = st.color;
    ctx.fillText(line, W / 2, cy);
    ctx.shadowColor = st.shadow ? "rgba(0,0,0,0.75)" : "transparent";
  });
  ctx.restore();
}
