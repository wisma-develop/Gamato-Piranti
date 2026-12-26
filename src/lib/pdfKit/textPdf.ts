// Mesin Teks → PDF: pembungkus kata akurat (mengukur lebar font nyata), perataan kiri/tengah/kanan/rata-kiri-kanan,
// nomor halaman, judul, dan dukungan Unicode (font DejaVu dimuat malas bila ada karakter di luar WinAnsi).
import { PDFDocument, PDFFont, rgb } from "pdf-lib";
import { PdfFonts, type Family } from "./pdfFonts";

export const PAGE_SIZES: Record<string, [number, number]> = {
  A4: [595.28, 841.89],
  A5: [419.53, 595.28],
  A3: [841.89, 1190.55],
  Letter: [612, 792],
  Legal: [612, 1008],
  F4: [609.45, 935.43],
};

export interface TextPdfOptions {
  text: string;
  size: string; // key PAGE_SIZES
  landscape: boolean;
  marginMm: number;
  family: Family;
  fontSize: number;
  lineHeight: number; // pengali
  align: "left" | "center" | "right" | "justify";
  pageNumbers: boolean;
  title: string;
  /** judul dokumen metadata */
  docTitle?: string;
}

export interface TextPdfResult { doc: PDFDocument; pages: number; replaced: number; unicode: boolean }

interface Line { text: string; font: PDFFont; blank: boolean; last: boolean }

function wrapParagraph(text: string, font: PDFFont, size: number, maxW: number): string[] {
  if (text === "") return [""];
  const out: string[] = [];
  const lead = text.match(/^\s*/)![0];
  const body = text.slice(lead.length);
  const words = body.split(/(\s+)/).filter((w) => w !== "");
  let cur = lead;
  const w = (s: string) => font.widthOfTextAtSize(s, size);
  const flush = () => { out.push(cur.replace(/\s+$/, "")); cur = ""; };
  for (const tok of words) {
    const isSpace = /^\s+$/.test(tok);
    if (isSpace) { if (cur !== "" && cur !== lead) cur += tok; else if (cur === lead && lead === "") { /* spasi awal diabaikan */ } else cur += tok; continue; }
    if (w(cur + tok) <= maxW) { cur += tok; continue; }
    if (cur.trim() !== "") flush();
    if (w(tok) <= maxW) { cur = tok; continue; }
    // kata lebih panjang dari satu baris → potong per karakter
    let chunk = "";
    for (const ch of tok) {
      if (w(chunk + ch) > maxW && chunk) { out.push(chunk); chunk = ch; } else chunk += ch;
    }
    cur = chunk;
  }
  if (cur !== "" || out.length === 0) flush();
  return out;
}

export async function buildTextPdf(o: TextPdfOptions): Promise<TextPdfResult> {
  const doc = await PDFDocument.create();
  const fonts = new PdfFonts(doc);
  const base = PAGE_SIZES[o.size] ?? PAGE_SIZES.A4;
  const [pw, ph] = o.landscape ? [base[1], base[0]] : base;
  const m = (o.marginMm / 25.4) * 72;
  const lh = o.fontSize * o.lineHeight;
  const maxW = pw - m * 2;
  const footer = o.pageNumbers ? 14 : 0;
  const titleBlock = o.title.trim() ? o.fontSize * 1.6 + 10 : 0;

  // Satu keputusan font untuk seluruh dokumen → tampilan konsisten (Unicode bila ada karakter di luar WinAnsi).
  const probe = await fonts.pick(o.text + o.title, o.family);
  const useUni = probe.unicode;
  fonts.replacedTotal = 0; // hitung ulang hanya dari teks yang benar-benar ditulis
  fonts.usedUnicode = useUni;
  const bodyFont = (await fonts.pick("a", o.family, false, false, useUni)).font;
  const titleFont = (await fonts.pick("a", o.family, true, false, useUni)).font;

  const lines: Line[] = [];
  const paras = o.text.replace(/\r\n?/g, "\n").split("\n");
  for (const p of paras) {
    const picked = await fonts.pick(p, o.family, false, false, useUni);
    const wrapped = wrapParagraph(picked.text, bodyFont, o.fontSize, maxW);
    wrapped.forEach((t, i) => lines.push({ text: t, font: bodyFont, blank: t === "", last: i === wrapped.length - 1 }));
  }

  const usable = ph - m * 2 - footer;
  const perPage = (first: boolean) => Math.max(1, Math.floor((usable - (first ? titleBlock : 0)) / lh));
  const pages: Line[][] = [];
  let i = 0;
  while (i < lines.length || pages.length === 0) {
    const n = perPage(pages.length === 0);
    pages.push(lines.slice(i, i + n));
    i += n;
    if (lines.length === 0) break;
  }

  const titleText = o.title.trim() ? (await fonts.pick(o.title.trim(), o.family, true, false, useUni)).text : "";
  pages.forEach((pl, pi) => {
    const page = doc.addPage([pw, ph]);
    let y = ph - m;
    if (pi === 0 && titleText) {
      const ts = o.fontSize * 1.5;
      page.drawText(titleText, { x: m, y: y - ts, size: ts, font: titleFont, color: rgb(0.06, 0.09, 0.16), maxWidth: maxW });
      y -= titleBlock;
    }
    for (const ln of pl) {
      y -= lh;
      if (!ln.text) continue;
      const tw = ln.font.widthOfTextAtSize(ln.text, o.fontSize);
      if (o.align === "justify" && !ln.last && ln.text.includes(" ")) {
        const lead = ln.text.match(/^\s*/)![0];
        const words = ln.text.slice(lead.length).split(" ").filter(Boolean);
        if (words.length > 1) {
          const ww = words.map((w) => ln.font.widthOfTextAtSize(w, o.fontSize));
          const gap = (maxW - ln.font.widthOfTextAtSize(lead, o.fontSize) - ww.reduce((a, b) => a + b, 0)) / (words.length - 1);
          if (gap > 0 && gap < o.fontSize * 2.2) {
            let x = m + ln.font.widthOfTextAtSize(lead, o.fontSize);
            words.forEach((w, k) => { page.drawText(w, { x, y, size: o.fontSize, font: ln.font, color: rgb(0, 0, 0) }); x += ww[k] + gap; });
            continue;
          }
        }
      }
      const x = o.align === "center" ? m + (maxW - tw) / 2 : o.align === "right" ? m + maxW - tw : m;
      page.drawText(ln.text, { x, y, size: o.fontSize, font: ln.font, color: rgb(0, 0, 0) });
    }
    if (o.pageNumbers) {
      const label = `${pi + 1} / ${pages.length}`;
      const fs = Math.max(8, o.fontSize - 2);
      const lw = bodyFont.widthOfTextAtSize(label, fs);
      page.drawText(label, { x: (pw - lw) / 2, y: m * 0.5 > 14 ? m * 0.5 : 14, size: fs, font: bodyFont, color: rgb(0.4, 0.45, 0.55) });
    }
  });
  if (o.docTitle) doc.setTitle(o.docTitle);
  return { doc, pages: pages.length, replaced: fonts.replacedTotal, unicode: fonts.usedUnicode };
}
