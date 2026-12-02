// Pengaturan halaman dokumen (Doc Studio): ukuran kertas, orientasi, margin, header/footer, nomor halaman.
// Dipakai bersama oleh editor (lebar kertas & margin), ekspor .docx, dan ekspor .pdf.

export type PaperSize = "A4" | "A3" | "A5" | "Letter" | "Legal";
export type PageNumberMode = "none" | "number" | "of";
export type HAlign = "left" | "center" | "right";

export interface PageSetup {
  size: PaperSize;
  orientation: "portrait" | "landscape";
  /** margin dalam sentimeter */
  margins: { top: number; right: number; bottom: number; left: number };
  header: string;
  footer: string;
  pageNumbers: PageNumberMode;
  pageNumberAlign: HAlign;
}

/** Ukuran kertas dalam poin (1 pt = 1/72 inci), potret. */
export const PAPER_PT: Record<PaperSize, [number, number]> = {
  A4: [595.28, 841.89],
  A3: [841.89, 1190.55],
  A5: [419.53, 595.28],
  Letter: [612, 792],
  Legal: [612, 1008],
};

export const DEFAULT_PAGE_SETUP: PageSetup = {
  size: "A4",
  orientation: "portrait",
  margins: { top: 2.54, right: 2.54, bottom: 2.54, left: 2.54 },
  header: "",
  footer: "",
  pageNumbers: "none",
  pageNumberAlign: "center",
};

export const CM_TO_PT = 72 / 2.54;
export const CM_TO_PX = 96 / 2.54;

export function clampMargin(v: unknown, fallback: number): number {
  const n = typeof v === "number" ? v : parseFloat(String(v));
  if (!Number.isFinite(n)) return fallback;
  return Math.min(8, Math.max(0, Math.round(n * 100) / 100));
}

/** Menormalkan objek tak tepercaya (mis. dari draf tersimpan) menjadi PageSetup yang valid. */
export function normalizePageSetup(v: unknown): PageSetup {
  const d = DEFAULT_PAGE_SETUP;
  if (!v || typeof v !== "object") return { ...d, margins: { ...d.margins } };
  const o = v as Partial<PageSetup>;
  const m = (o.margins ?? {}) as Partial<PageSetup["margins"]>;
  return {
    size: o.size && o.size in PAPER_PT ? o.size : d.size,
    orientation: o.orientation === "landscape" ? "landscape" : "portrait",
    margins: {
      top: clampMargin(m.top, d.margins.top),
      right: clampMargin(m.right, d.margins.right),
      bottom: clampMargin(m.bottom, d.margins.bottom),
      left: clampMargin(m.left, d.margins.left),
    },
    header: typeof o.header === "string" ? o.header.slice(0, 300) : "",
    footer: typeof o.footer === "string" ? o.footer.slice(0, 300) : "",
    pageNumbers: o.pageNumbers === "number" || o.pageNumbers === "of" ? o.pageNumbers : "none",
    pageNumberAlign: o.pageNumberAlign === "left" || o.pageNumberAlign === "right" ? o.pageNumberAlign : "center",
  };
}

/** Lebar × tinggi halaman (pt) sesuai orientasi. */
export function pageDimsPt(s: PageSetup): { w: number; h: number } {
  const [w, h] = PAPER_PT[s.size];
  return s.orientation === "landscape" ? { w: h, h: w } : { w, h };
}

export function marginsPt(s: PageSetup) {
  return { top: s.margins.top * CM_TO_PT, right: s.margins.right * CM_TO_PT, bottom: s.margins.bottom * CM_TO_PT, left: s.margins.left * CM_TO_PT };
}

/** Mengganti token {halaman}/{page} dan {total}/{pages} pada teks header/footer. */
export function fillPageTokens(text: string, page: number, total: number): string {
  return text.replace(/\{(halaman|page)\}/gi, String(page)).replace(/\{(total|pages)\}/gi, String(total));
}

export function pageNumberText(mode: PageNumberMode, page: number, total: number, label: { page: string; of: string }): string {
  if (mode === "number") return String(page);
  if (mode === "of") return `${label.page} ${page} ${label.of} ${total}`;
  return "";
}
