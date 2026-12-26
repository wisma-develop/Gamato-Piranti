// Pratinjau halaman PDF (thumbnail) lewat pdf.js — antrean sederhana agar UI tidak macet pada PDF besar.

export interface ThumbDoc {
  numPages: number;
  /** Render halaman (1-based) menjadi data URL JPEG berlebar `width` px. */
  thumb: (page: number, width: number) => Promise<string>;
  destroy: () => void;
}

export async function openThumbDoc(bytes: Uint8Array): Promise<ThumbDoc> {
  // pdf.js memindahkan buffer ke worker → beri salinan agar `bytes` asli tetap utuh.
  // pdf.js dimuat malas: hanya saat thumbnail benar-benar dibutuhkan (menjaga halaman alat tetap ringan saat dibuka)
  const { loadPdfDocument } = await import("@/lib/pdfRender");
  const pdf = await loadPdfDocument(bytes.slice().buffer as ArrayBuffer);
  let chain: Promise<unknown> = Promise.resolve();
  const cache = new Map<string, string>();
  let dead = false;
  return {
    numPages: pdf.numPages,
    thumb: (page, width) => {
      const key = `${page}@${width}`;
      const hit = cache.get(key);
      if (hit) return Promise.resolve(hit);
      const job = chain.then(async () => {
        if (dead) throw new Error("destroyed");
        const p = await pdf.getPage(page);
        const vp0 = p.getViewport({ scale: 1 });
        const scale = (width * (window.devicePixelRatio > 1 ? 1.5 : 1)) / vp0.width;
        const vp = p.getViewport({ scale });
        const c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(vp.width));
        c.height = Math.max(1, Math.round(vp.height));
        const ctx = c.getContext("2d")!;
        ctx.fillStyle = "#fff";
        ctx.fillRect(0, 0, c.width, c.height);
        await p.render({ canvasContext: ctx, viewport: vp }).promise;
        const url = c.toDataURL("image/jpeg", 0.78);
        cache.set(key, url);
        return url;
      });
      chain = job.catch(() => undefined);
      return job as Promise<string>;
    },
    destroy: () => { dead = true; try { pdf.destroy(); } catch { /* */ } },
  };
}
