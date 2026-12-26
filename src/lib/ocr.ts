import { safeMsg } from "@/lib/safety";
// OCR di perangkat (tesseract.js) — worker, core WASM, dan data bahasa DI-HOST SENDIRI di /ocr/
// (tanpa CDN pihak ketiga, bisa offline setelah dimuat pertama kali).
import { tr } from "@/i18n";

export type OcrLang = "ind+eng" | "ind" | "eng";

export interface OcrWord { text: string; x0: number; y0: number; x1: number; y1: number; conf: number }
export interface OcrPage { text: string; words: OcrWord[]; width: number; height: number }

export interface OcrSession {
  recognize: (img: HTMLCanvasElement | Blob) => Promise<{ text: string; words: OcrWord[] }>;
  terminate: () => Promise<void>;
}

const base = () => new URL(`${import.meta.env.BASE_URL}ocr/`, window.location.origin).href;

/** Satu worker dipakai ulang untuk banyak halaman (jauh lebih cepat daripada membuat worker per halaman). */
export async function createOcrSession(lang: OcrLang, onProgress?: (p: number, status: string) => void): Promise<OcrSession> {
  const { createWorker } = await import("tesseract.js");
  const root = base();
  const worker = await createWorker(lang, 1, {
    workerPath: `${root}worker.min.js`,
    corePath: root,
    langPath: `${root}lang`,
    gzip: true,
    logger: (m: { status?: string; progress?: number }) => {
      if (typeof m.progress === "number" && onProgress) onProgress(m.progress, String(m.status || ""));
    },
  } as any);
  return {
    async recognize(img) {
      const r = await worker.recognize(img, {}, { blocks: true } as any);
      const d: any = r.data;
      const words: OcrWord[] = [];
      const push = (w: any) => { if (w && typeof w.text === "string" && w.text.trim() && w.bbox) words.push({ text: w.text, x0: w.bbox.x0, y0: w.bbox.y0, x1: w.bbox.x1, y1: w.bbox.y1, conf: w.confidence ?? 0 }); };
      if (Array.isArray(d.words) && d.words.length) d.words.forEach(push);
      else (d.blocks || []).forEach((b: any) => (b.paragraphs || []).forEach((p: any) => (p.lines || []).forEach((l: any) => (l.words || []).forEach(push))));
      return { text: String(d.text || "").trim(), words };
    },
    terminate: async () => { try { await worker.terminate(); } catch { /* */ } },
  };
}

/** Kompatibel dengan pemakaian lama: OCR satu gambar/canvas → teks. */
export async function runOcr(img: HTMLCanvasElement | Blob, lang: OcrLang, onProgress?: (p: number) => void): Promise<string> {
  const s = await createOcrSession(lang, (p) => onProgress?.(p));
  try {
    return (await s.recognize(img)).text;
  } catch (e: any) {
    throw new Error(safeMsg(e) || tr("OCR gagal dijalankan."));
  } finally {
    await s.terminate();
  }
}
