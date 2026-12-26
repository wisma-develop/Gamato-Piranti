import { useEffect, useState } from "react";
import { openThumbDoc, type ThumbDoc } from "@/lib/pdfKit/thumbs";

/** Membuka dokumen pdf.js untuk thumbnail; otomatis dibebaskan saat byte berganti/komponen lepas. */
export function useThumbDoc(bytes: Uint8Array | null): ThumbDoc | null {
  const [doc, setDoc] = useState<ThumbDoc | null>(null);
  useEffect(() => {
    if (!bytes) { setDoc(null); return; }
    let cancelled = false;
    let opened: ThumbDoc | null = null;
    openThumbDoc(bytes)
      .then((d) => { if (cancelled) d.destroy(); else { opened = d; setDoc(d); } })
      .catch(() => { if (!cancelled) setDoc(null); });
    return () => { cancelled = true; opened?.destroy(); };
  }, [bytes]);
  return doc;
}
