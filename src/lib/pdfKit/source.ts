// Lapisan "buka PDF" bersama: validasi berkas, deteksi enkripsi, dekripsi (via qpdf), perbaikan otomatis.
import { PDFDocument } from "pdf-lib";
import { decryptPdf, repairPdf, PdfPasswordError } from "./qpdf";
import { tr } from "@/i18n";

export { PdfPasswordError };

export const isPdfName = (name: string) => /\.pdf$/i.test(name);

/** PDF jika MIME `application/pdf` ATAU berekstensi .pdf (beberapa OS/drag-drop mengirim MIME kosong). */
export function isPdfFile(f: File): boolean {
  return f.type === "application/pdf" || isPdfName(f.name);
}

export interface PdfPick { accepted: File[]; rejected: File[] }
export function pickPdfs(files: File[]): PdfPick {
  const accepted: File[] = [];
  const rejected: File[] = [];
  for (const f of files) (isPdfFile(f) ? accepted : rejected).push(f);
  return { accepted, rejected };
}

export function rejectedMessage(rejected: File[]): string | null {
  if (!rejected.length) return null;
  const names = rejected.slice(0, 2).map((f) => f.name).join(", ");
  return rejected.length > 2
    ? tr("{0} berkas bukan PDF dan diabaikan (mis. {1}).", rejected.length, names)
    : tr("Bukan file PDF dan diabaikan: {0}.", names);
}

export function hasPdfHeader(b: Uint8Array): boolean {
  const n = Math.min(b.length, 1024);
  for (let i = 0; i + 4 < n; i++) if (b[i] === 0x25 && b[i + 1] === 0x50 && b[i + 2] === 0x44 && b[i + 3] === 0x46 && b[i + 4] === 0x2d) return true;
  return false;
}

/** Murah: cari kamus /Encrypt di kepala & ekor berkas (dan seluruh berkas bila < 24 MB). */
export function looksEncrypted(b: Uint8Array): boolean {
  const dec = new TextDecoder("latin1");
  const re = /\/Encrypt\s*(?:\d+\s+\d+\s+R|<<)/;
  if (b.length <= 24 * 1024 * 1024) return re.test(dec.decode(b));
  return re.test(dec.decode(b.subarray(0, 1 << 20))) || re.test(dec.decode(b.subarray(b.length - (1 << 20))));
}

export interface OpenedPdf {
  bytes: Uint8Array;
  wasEncrypted: boolean;
  repaired: boolean;
}

/**
 * Mengubah berkas menjadi byte PDF yang "bersih" (tak terenkripsi, struktur sehat) agar pdf-lib & pdf.js bisa memakainya.
 * Melempar `PdfPasswordError` bila butuh password / password salah.
 */
export async function openPdfBytes(src: File | ArrayBuffer | Uint8Array, password = ""): Promise<OpenedPdf> {
  let bytes: Uint8Array = src instanceof File ? new Uint8Array(await src.arrayBuffer()) : src instanceof Uint8Array ? src : new Uint8Array(src);
  if (!hasPdfHeader(bytes)) throw new Error(tr("Berkas ini bukan PDF yang valid."));
  let wasEncrypted = false;
  let repaired = false;
  if (looksEncrypted(bytes)) {
    bytes = await decryptPdf(bytes, password);
    wasEncrypted = true;
  }
  try {
    await PDFDocument.load(bytes, { updateMetadata: false });
  } catch (e: any) {
    // Mungkin enkripsi yang lolos dari deteksi, atau struktur rusak.
    if (/encrypt/i.test(String(e?.message)) && !wasEncrypted) {
      bytes = await decryptPdf(bytes, password);
      wasEncrypted = true;
    } else {
      try {
        bytes = await repairPdf(bytes);
        repaired = true;
      } catch {
        throw new Error(tr("PDF rusak dan tidak bisa dibuka."));
      }
    }
    try {
      await PDFDocument.load(bytes, { updateMetadata: false });
    } catch {
      throw new Error(tr("PDF rusak dan tidak bisa dibuka."));
    }
  }
  return { bytes, wasEncrypted, repaired };
}

export async function loadPdfLib(bytes: Uint8Array | ArrayBuffer): Promise<PDFDocument> {
  return PDFDocument.load(bytes, { updateMetadata: false });
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10240 ? 1 : 0)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}

export const baseName = (name: string) => name.replace(/\.[^.]+$/, "");

export function pageSizeLabel(w: number, h: number): string {
  const near = (a: number, b: number) => Math.abs(a - b) < 6;
  const [s, l] = w < h ? [w, h] : [h, w];
  const tag = w > h ? tr("lanskap") : tr("potret");
  if (near(s, 595.28) && near(l, 841.89)) return `A4 · ${tag}`;
  if (near(s, 419.53) && near(l, 595.28)) return `A5 · ${tag}`;
  if (near(s, 841.89) && near(l, 1190.55)) return `A3 · ${tag}`;
  if (near(s, 612) && near(l, 792)) return `Letter · ${tag}`;
  if (near(s, 612) && near(l, 1008)) return `Legal · ${tag}`;
  return `${Math.round((w / 72) * 25.4)}×${Math.round((h / 72) * 25.4)} mm`;
}
