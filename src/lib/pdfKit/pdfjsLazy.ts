// Pembungkus MALAS untuk pdf.js: alat PDF cukup mengimpor dari sini agar pdf.js (±400 KB) baru dimuat saat dipakai,
// bukan saat halaman alat dibuka (menjaga skor Lighthouse). Fungsi pengelompokan teks murni diekspor ulang tanpa pdf.js.
export { groupIntoLines, joinLineText, lineToCellsPos, lineToCells } from "./textRuns";
export type { TextRunItem, PosCell } from "./textRuns";

type R = typeof import("@/lib/pdfRender");
const mod = () => import("@/lib/pdfRender");

export const loadPdfDocument = async (...a: Parameters<R["loadPdfDocument"]>) => (await mod()).loadPdfDocument(...a);
export const renderPageToCanvas = async (...a: Parameters<R["renderPageToCanvas"]>) => (await mod()).renderPageToCanvas(...a);
export const extractPageTextItems = async (...a: Parameters<R["extractPageTextItems"]>) => (await mod()).extractPageTextItems(...a);
