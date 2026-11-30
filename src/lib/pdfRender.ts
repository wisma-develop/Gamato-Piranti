// Thin wrapper around pdf.js (pdfjs-dist) for rendering PDF pages to canvas
// and extracting positioned text — the rendering/parsing engine pdf-lib
// intentionally doesn't provide (pdf-lib is a PDF *writer*, not a reader).
import * as pdfjsLib from "pdfjs-dist";
// Vite-native asset import: resolves to a real URL for the pdf.js worker file.
// eslint-disable-next-line import/no-unresolved
import pdfjsWorkerUrl from "pdfjs-dist/build/pdf.worker.mjs?url";
import { tr } from "@/i18n";

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfjsWorkerUrl as unknown as string;

export async function loadPdfDocument(bytes: ArrayBuffer) {
  const loadingTask = pdfjsLib.getDocument({ data: bytes });
  return loadingTask.promise;
}

export async function renderPageToCanvas(pdf: any, pageNumber: number, scale: number): Promise<HTMLCanvasElement> {
  const page = await pdf.getPage(pageNumber);
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(viewport.width));
  canvas.height = Math.max(1, Math.round(viewport.height));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error(tr("Canvas 2D tidak didukung di browser ini."));
  await page.render({ canvasContext: ctx, viewport }).promise;
  return canvas;
}

export type { TextRunItem, PosCell } from "@/lib/pdfKit/textRuns";
import type { TextRunItem } from "@/lib/pdfKit/textRuns";
export { groupIntoLines, joinLineText, lineToCellsPos, lineToCells } from "@/lib/pdfKit/textRuns";

export async function extractPageTextItems(pdf: any, pageNumber: number): Promise<TextRunItem[]> {
  const page = await pdf.getPage(pageNumber);
  const content = await page.getTextContent();
  const viewport = page.getViewport({ scale: 1 });
  return content.items
    .filter((it: any) => typeof it.str === "string")
    .map((it: any) => ({
      text: it.str as string,
      x: it.transform[4] as number,
      y: viewport.height - (it.transform[5] as number),
      height: Math.hypot(it.transform[2], it.transform[3]) || (it.height as number) || 10,
      width: (it.width as number) || 0,
      hasEOL: !!it.hasEOL,
    }));
}

/** Groups flat text items from a page into visual lines using pdf.js's own end-of-line markers. */
