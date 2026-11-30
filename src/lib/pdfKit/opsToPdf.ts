// RasterDoc (daftar operasi gambar dalam poin) → PDF VEKTOR: teks tetap teks (bisa dipilih/dicari), bentuk tetap vektor.
import {
  PDFDocument, PDFImage, rgb, pushGraphicsState, popGraphicsState, concatTransformationMatrix,
  rectangle, clip, endPath,
} from "pdf-lib";
import type { Op, RasterDoc, RasterPage } from "@/lib/docRaster/core";
import { PdfFonts, familyOfCss } from "./pdfFonts";

type RGBA = { r: number; g: number; b: number; a: number };

function parseColor(c: string | undefined, fallback: RGBA = { r: 0, g: 0, b: 0, a: 1 }): RGBA {
  if (!c) return fallback;
  const s = c.trim().toLowerCase();
  let m = s.match(/^#([0-9a-f]{3})$/);
  if (m) return { r: parseInt(m[1][0] + m[1][0], 16) / 255, g: parseInt(m[1][1] + m[1][1], 16) / 255, b: parseInt(m[1][2] + m[1][2], 16) / 255, a: 1 };
  m = s.match(/^#([0-9a-f]{6})([0-9a-f]{2})?$/);
  if (m) return { r: parseInt(m[1].slice(0, 2), 16) / 255, g: parseInt(m[1].slice(2, 4), 16) / 255, b: parseInt(m[1].slice(4, 6), 16) / 255, a: m[2] ? parseInt(m[2], 16) / 255 : 1 };
  m = s.match(/^rgba?\(\s*([\d.]+)[ ,]+([\d.]+)[ ,]+([\d.]+)(?:[ ,/]+([\d.]+%?))?\s*\)$/);
  if (m) {
    const a = m[4] === undefined ? 1 : m[4].endsWith("%") ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
    return { r: +m[1] / 255, g: +m[2] / 255, b: +m[3] / 255, a };
  }
  if (s === "white") return { r: 1, g: 1, b: 1, a: 1 };
  if (s === "black") return { r: 0, g: 0, b: 0, a: 1 };
  if (s === "transparent" || s === "none") return { r: 0, g: 0, b: 0, a: 0 };
  return fallback;
}
const col = (c: RGBA) => rgb(c.r, c.g, c.b);

async function canvasToBytes(cv: HTMLCanvasElement, jpeg: boolean): Promise<Uint8Array> {
  const blob: Blob = await new Promise((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error("toBlob"))), jpeg ? "image/jpeg" : "image/png", 0.9));
  return new Uint8Array(await blob.arrayBuffer());
}

export interface OpsPdfResult { doc: PDFDocument; fonts: PdfFonts }

export async function opsToPdf(src: RasterDoc, opts: { title?: string; onProgress?: (done: number, total: number) => void } = {}): Promise<OpsPdfResult> {
  const doc = await PDFDocument.create();
  if (opts.title) doc.setTitle(opts.title);
  const fonts = new PdfFonts(doc);
  const imgCache = new Map<string, Promise<PDFImage | null>>();

  const embedImg = (op: Extract<Op, { t: "img" }>): Promise<PDFImage | null> => {
    const w0 = (op.img as any).width ?? (op.img as any).naturalWidth ?? 0;
    const h0 = (op.img as any).height ?? (op.img as any).naturalHeight ?? 0;
    const key = `${(imgIds.get(op.img) ?? setId(op.img))}|${op.sx ?? 0},${op.sy ?? 0},${op.sw ?? w0},${op.sh ?? h0}|${op.flipH ? 1 : 0}${op.flipV ? 1 : 0}`;
    let p = imgCache.get(key);
    if (!p) {
      p = (async () => {
        try {
          const sw = op.sw && op.sh ? op.sw : w0;
          const sh = op.sw && op.sh ? op.sh : h0;
          if (!sw || !sh) return null;
          const cap = 2400; // batasi piksel agar PDF tidak membengkak
          const k = Math.min(1, cap / Math.max(sw, sh));
          const cv = document.createElement("canvas");
          cv.width = Math.max(1, Math.round(sw * k));
          cv.height = Math.max(1, Math.round(sh * k));
          const ctx = cv.getContext("2d")!;
          if (op.flipH || op.flipV) { ctx.translate(op.flipH ? cv.width : 0, op.flipV ? cv.height : 0); ctx.scale(op.flipH ? -1 : 1, op.flipV ? -1 : 1); }
          if (op.sw && op.sh) ctx.drawImage(op.img as any, op.sx ?? 0, op.sy ?? 0, op.sw, op.sh, 0, 0, cv.width, cv.height);
          else ctx.drawImage(op.img as any, 0, 0, cv.width, cv.height);
          const big = cv.width * cv.height > 600_000;
          if (big) { // foto besar: ratakan di atas putih lalu JPEG
            const flat = document.createElement("canvas"); flat.width = cv.width; flat.height = cv.height;
            const fc = flat.getContext("2d")!; fc.fillStyle = "#fff"; fc.fillRect(0, 0, flat.width, flat.height); fc.drawImage(cv, 0, 0);
            return await doc.embedJpg(await canvasToBytes(flat, true));
          }
          return await doc.embedPng(await canvasToBytes(cv, false));
        } catch { return null; }
      })();
      imgCache.set(key, p);
    }
    return p;
  };
  const imgIds = new WeakMap<object, number>();
  let idSeq = 0;
  const setId = (o: object) => { const n = ++idSeq; imgIds.set(o, n); return n; };

  const total = src.pages.length;
  for (let pi = 0; pi < total; pi++) {
    const pg: RasterPage = src.pages[pi];
    const page = doc.addPage([pg.w, pg.h]);
    const H = pg.h;
    const bg = parseColor(pg.bg, { r: 1, g: 1, b: 1, a: 1 });
    if (bg.a > 0 && !(bg.r === 1 && bg.g === 1 && bg.b === 1)) page.drawRectangle({ x: 0, y: 0, width: pg.w, height: pg.h, color: col(bg) });

    const draw = async (ops: Op[]): Promise<void> => {
      for (const op of ops) {
        switch (op.t) {
          case "rect": {
            const f = op.fill ? parseColor(op.fill) : null;
            const s = op.stroke ? parseColor(op.stroke) : null;
            if (!f && !s) break;
            if (op.r && op.r > 0.5) {
              const r = Math.min(op.r, op.w / 2, op.h / 2);
              const d = `M ${r} 0 L ${op.w - r} 0 Q ${op.w} 0 ${op.w} ${r} L ${op.w} ${op.h - r} Q ${op.w} ${op.h} ${op.w - r} ${op.h} L ${r} ${op.h} Q 0 ${op.h} 0 ${op.h - r} L 0 ${r} Q 0 0 ${r} 0 Z`;
              page.drawSvgPath(d, { x: op.x, y: H - op.y, color: f ? col(f) : undefined, opacity: f?.a, borderColor: s ? col(s) : undefined, borderWidth: s ? op.lw ?? 1 : 0 });
            } else {
              page.drawRectangle({ x: op.x, y: H - op.y - op.h, width: op.w, height: op.h, color: f ? col(f) : undefined, opacity: f?.a, borderColor: s ? col(s) : undefined, borderWidth: s ? op.lw ?? 1 : 0, borderOpacity: s?.a });
            }
            break;
          }
          case "ellipse": {
            const f = op.fill ? parseColor(op.fill) : null;
            const s = op.stroke ? parseColor(op.stroke) : null;
            if (!f && !s) break;
            page.drawEllipse({ x: op.x + op.w / 2, y: H - op.y - op.h / 2, xScale: Math.max(0.1, op.w / 2), yScale: Math.max(0.1, op.h / 2), color: f ? col(f) : undefined, opacity: f?.a, borderColor: s ? col(s) : undefined, borderWidth: s ? op.lw ?? 1 : 0 });
            break;
          }
          case "poly": {
            if (!op.pts.length) break;
            const f = op.fill ? parseColor(op.fill) : null;
            const s = op.stroke ? parseColor(op.stroke) : null;
            if (!f && !s) break;
            const d = "M " + op.pts.map((p) => `${p[0]} ${p[1]}`).join(" L ") + " Z";
            page.drawSvgPath(d, { x: 0, y: H, color: f ? col(f) : undefined, opacity: f?.a, borderColor: s ? col(s) : undefined, borderWidth: s ? op.lw ?? 1 : 0 });
            break;
          }
          case "line": {
            const c = parseColor(op.color);
            page.drawLine({ start: { x: op.x1, y: H - op.y1 }, end: { x: op.x2, y: H - op.y2 }, thickness: Math.max(0.1, op.lw), color: col(c), opacity: c.a, dashArray: op.dash && op.dash.length ? op.dash : undefined });
            break;
          }
          case "text": {
            if (!op.text || !op.text.trim()) {
              if (op.style.underline && op.w > 0) page.drawLine({ start: { x: op.x, y: H - op.y - op.style.size * 0.12 }, end: { x: op.x + op.w, y: H - op.y - op.style.size * 0.12 }, thickness: Math.max(0.5, op.style.size / 16), color: col(parseColor(op.style.color)) });
              break;
            }
            const st = op.style;
            const size = st.sup || st.sub ? st.size * 0.65 : st.size;
            const picked = await fonts.pick(op.text, familyOfCss(st.font), st.bold, st.italic);
            const natural = picked.font.widthOfTextAtSize(picked.text, size);
            // Samakan lebar dengan hasil tata letak peramban agar tak bertumpuk/terpotong (skala horizontal, dibatasi).
            const sx = natural > 0 && op.w > 0 ? Math.min(1.25, Math.max(0.7, op.w / natural)) : 1;
            const c = parseColor(st.color);
            const y = H - op.y;
            page.pushOperators(pushGraphicsState(), concatTransformationMatrix(sx, 0, 0, 1, op.x * (1 - sx), 0));
            page.drawText(picked.text, { x: op.x, y, size, font: picked.font, color: col(c), opacity: c.a });
            page.pushOperators(popGraphicsState());
            const wDraw = natural * sx;
            if (st.underline) page.drawLine({ start: { x: op.x, y: y - size * 0.12 }, end: { x: op.x + wDraw, y: y - size * 0.12 }, thickness: Math.max(0.5, size / 16), color: col(c) });
            if (st.strike) page.drawLine({ start: { x: op.x, y: y + size * 0.3 }, end: { x: op.x + wDraw, y: y + size * 0.3 }, thickness: Math.max(0.5, size / 16), color: col(c) });
            break;
          }
          case "img": {
            const im = await embedImg(op);
            if (!im) break;
            page.drawImage(im, { x: op.x, y: H - op.y - op.h, width: op.w, height: op.h });
            break;
          }
          case "group": {
            // rotasi searah jarum jam (koordinat layar) di sekitar (cx,cy)
            const a = (-op.rot * Math.PI) / 180;
            const cx = op.cx, cy = H - op.cy;
            const cos = Math.cos(a), sin = Math.sin(a);
            page.pushOperators(pushGraphicsState(), concatTransformationMatrix(cos, sin, -sin, cos, cx - cx * cos + cy * sin, cy - cx * sin - cy * cos));
            await draw(op.ops);
            page.pushOperators(popGraphicsState());
            break;
          }
          case "clip": {
            page.pushOperators(pushGraphicsState(), rectangle(op.x, H - op.y - op.h, op.w, op.h), clip(), endPath());
            await draw(op.ops);
            page.pushOperators(popGraphicsState());
            break;
          }
        }
      }
    };
    await draw(pg.ops);
    opts.onProgress?.(pi + 1, total);
    if (pi % 3 === 2) await new Promise((r) => setTimeout(r, 0)); // beri napas ke UI
  }
  return { doc, fonts };
}
