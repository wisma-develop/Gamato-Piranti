// Catatan teknis: font DejaVu ASLI (format WOFF) disematkan dengan `subset: true` — subsetter fontkit rusak bila fontnya
// sudah di-subset lebih dulu (hanya sebagian glyph yang tampil), jadi JANGAN mengganti dengan TTF hasil pyftsubset.
// Font untuk PDF: font standar (Helvetica/Times/Courier) bila teks cukup WinAnsi, otomatis jatuh ke DejaVu
// (Unicode: Latin-Ext, Yunani, Sirilik, panah, simbol matematika, centang…) yang dimuat MALAS saat dibutuhkan.
import { PDFDocument, PDFFont, StandardFonts } from "pdf-lib";

export type Family = "sans" | "serif" | "mono";

const WIN_EXTRA = new Set([0x20ac, 0x201a, 0x0192, 0x201e, 0x2026, 0x2020, 0x2021, 0x02c6, 0x2030, 0x0160, 0x2039, 0x0152, 0x017d, 0x2018, 0x2019, 0x201c, 0x201d, 0x2022, 0x2013, 0x2014, 0x02dc, 0x2122, 0x0161, 0x203a, 0x0153, 0x017e, 0x0178]);

export function isWinAnsiCp(cp: number): boolean {
  return (cp >= 0x20 && cp <= 0x7e) || (cp >= 0xa0 && cp <= 0xff) || WIN_EXTRA.has(cp);
}

/** Blok Unicode yang dirender benar tanpa shaping (Latin, Yunani, Sirilik, tanda baca, panah, matematika, simbol). */
export function isSupportedCp(cp: number): boolean {
  return (cp >= 0x20 && cp <= 0x24f) || (cp >= 0x370 && cp <= 0x4ff) || (cp >= 0x1e00 && cp <= 0x1eff) || (cp >= 0x2000 && cp <= 0x2bff) || (cp >= 0xfb00 && cp <= 0xfb06) || cp === 0xfffd;
}

export function isWinAnsiSafe(text: string): boolean {
  for (const ch of text) if (!isWinAnsiCp(ch.codePointAt(0)!)) return false;
  return true;
}

/** Ganti karakter kontrol (tab → spasi, hapus lainnya) tanpa menyentuh teks normal. */
export function cleanControl(text: string): string {
  return text.replace(/\t/g, "    ").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\u200b\u200c\u200d\ufeff]/g, "");
}

const STD: Record<Family, [StandardFonts, StandardFonts, StandardFonts, StandardFonts]> = {
  sans: [StandardFonts.Helvetica, StandardFonts.HelveticaBold, StandardFonts.HelveticaOblique, StandardFonts.HelveticaBoldOblique],
  serif: [StandardFonts.TimesRoman, StandardFonts.TimesRomanBold, StandardFonts.TimesRomanItalic, StandardFonts.TimesRomanBoldItalic],
  mono: [StandardFonts.Courier, StandardFonts.CourierBold, StandardFonts.CourierOblique, StandardFonts.CourierBoldOblique],
};

const fontBytesCache = new Map<string, Promise<ArrayBuffer>>();
function fetchFont(name: string): Promise<ArrayBuffer> {
  let p = fontBytesCache.get(name);
  if (!p) {
    p = fetch(`${import.meta.env.BASE_URL}fonts/pdf/${name}.woff`).then((r) => {
      if (!r.ok) throw new Error("font " + name);
      return r.arrayBuffer();
    });
    p.catch(() => fontBytesCache.delete(name));
    fontBytesCache.set(name, p);
  }
  return p;
}

export interface PickedFont {
  font: PDFFont;
  unicode: boolean;
  /** teks yang sudah aman ditulis dengan font ini (karakter tak didukung → "?") */
  text: string;
  replaced: number;
}

export class PdfFonts {
  private doc: PDFDocument;
  private cache = new Map<string, Promise<{ font: PDFFont; chars: Set<number> | null }>>();
  private fontkitReady: Promise<void> | null = null;
  /** total karakter yang tidak bisa dirender (mis. emoji/CJK) dan diganti "?" */
  replacedTotal = 0;
  usedUnicode = false;

  constructor(doc: PDFDocument) { this.doc = doc; }

  private async ensureFontkit() {
    if (!this.fontkitReady) {
      this.fontkitReady = import("@pdf-lib/fontkit").then((m) => { this.doc.registerFontkit((m as any).default ?? m); });
    }
    return this.fontkitReady;
  }

  private load(family: Family, bold: boolean, italic: boolean, unicode: boolean) {
    const key = `${family}|${bold ? 1 : 0}${italic ? 1 : 0}|${unicode ? "u" : "s"}`;
    let p = this.cache.get(key);
    if (!p) {
      p = (async () => {
        if (!unicode) {
          const std = STD[family][bold && italic ? 3 : italic ? 2 : bold ? 1 : 0];
          return { font: await this.doc.embedFont(std), chars: null };
        }
        await this.ensureFontkit();
        const suffix = bold && italic ? "-bolditalic" : bold ? "-bold" : italic ? "-italic" : "";
        const bytes = await fetchFont(family + suffix);
        const font = await this.doc.embedFont(bytes, { subset: true });
        return { font, chars: new Set<number>(font.getCharacterSet()) };
      })();
      this.cache.set(key, p);
    }
    return p;
  }

  async pick(text: string, family: Family, bold = false, italic = false, forceUnicode = false): Promise<PickedFont> {
    const t = cleanControl(text);
    const uni = forceUnicode || !isWinAnsiSafe(t);
    let { font, chars } = await this.load(family, bold, italic, uni);
    if (!uni || !chars) return { font, unicode: false, text: t, replaced: 0 };
    const ok = (set: Set<number>, cp: number) => set.has(cp) && isSupportedCp(cp);
    const missing = (set: Set<number>) => { let n = 0; for (const ch of t) { const cp = ch.codePointAt(0)!; if (!ok(set, cp) && cp !== 0xa0) n++; } return n; };
    // Bila keluarga terpilih (serif/mono) kekurangan glyph, coba Sans yang cakupannya paling luas.
    if (family !== "sans" && missing(chars) > 0) {
      const alt = await this.load("sans", bold, italic, true);
      if (alt.chars && missing(alt.chars) < missing(chars)) { font = alt.font; chars = alt.chars; }
    }
    this.usedUnicode = true;
    let out = "";
    let replaced = 0;
    for (const ch of t) {
      const cp = ch.codePointAt(0)!;
      if (ok(chars!, cp)) out += ch;
      else if (cp === 0xa0) out += " ";
      else { out += "?"; replaced++; }
    }
    this.replacedTotal += replaced;
    return { font, unicode: true, text: out, replaced };
  }
}

export function familyOfCss(css: string): Family {
  const first = (css.split(",")[0] || "").replace(/['"]/g, "").trim().toLowerCase();
  if (/courier|consolas|mono|menlo|monaco|lucida console/.test(first)) return "mono";
  if (/times|georgia|cambria|caladea|garamond|palatino|book antiqua|liberation serif|tinos|serif/.test(first) && !/sans/.test(first)) return "serif";
  return "sans";
}
