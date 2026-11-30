import JSZip from "jszip";
import { downloadBlob } from "@/lib/file";

export interface OutFile { name: string; blob: Blob }

/** Satu berkas → unduh langsung; banyak berkas → satu ZIP (browser memblokir banyak unduhan beruntun). */
export async function deliverFiles(files: OutFile[], zipName: string, forceZip = false): Promise<"single" | "zip"> {
  if (files.length === 1 && !forceZip) { downloadBlob(files[0].blob, files[0].name); return "single"; }
  const zip = new JSZip();
  const used = new Set<string>();
  for (const f of files) {
    let n = f.name;
    let k = 2;
    while (used.has(n)) n = f.name.replace(/(\.[^.]+)?$/, `-${k++}$1`);
    used.add(n);
    zip.file(n, f.blob);
  }
  downloadBlob(await zip.generateAsync({ type: "blob", compression: "DEFLATE", compressionOptions: { level: 6 } }), zipName);
  return "zip";
}

export const pdfBlob = (bytes: Uint8Array) => new Blob([bytes as BlobPart], { type: "application/pdf" });
