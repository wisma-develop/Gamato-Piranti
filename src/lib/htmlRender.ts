import { loadImageFromUrl, canvasToBlob, makeCanvas } from "@/lib/canvas";

/** Chrome modern menandai kanvas "tainted" bila SVG berisi <foreignObject> dimuat dari blob: URL — data: URL aman. */
const svgDataUrl = (svg: string) => "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);

/**
 * Renders an arbitrary HTML/CSS snippet to a canvas using the SVG
 * `<foreignObject>` trick (no external rendering library needed). Works
 * best for self-contained HTML using inline styles — external images/fonts
 * may be blocked by browser canvas security rules.
 */
export async function renderHtmlToCanvas(html: string, width: number, height: number, bg: string, scale = 1, transparent = false): Promise<HTMLCanvasElement> {
  const svgMarkup = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><foreignObject width="100%" height="100%"><div xmlns="http://www.w3.org/1999/xhtml" style="width:${width}px;height:${height}px;display:flex;align-items:center;justify-content:center;box-sizing:border-box;overflow:hidden;">${html}</div></foreignObject></svg>`;
  const img = await loadImageFromUrl(svgDataUrl(svgMarkup));
  const { canvas, ctx } = makeCanvas(Math.round(width * scale), Math.round(height * scale));
  if (!transparent) {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas;
}

export async function renderHtmlToPngBlob(html: string, width: number, height: number, bg: string) {
  const canvas = await renderHtmlToCanvas(html, width, height, bg);
  return canvasToBlob(canvas, "image/png");
}

// ─────────────────────────────────────────────────────────────────────────────
// Render HTML multi-halaman (HTML → PDF): ukur tinggi konten, tentukan titik potong di batas elemen,
// lalu render tiap halaman sebagai SVG <foreignObject> pada resolusi tinggi (tajam).
// Skrip/iframe/stylesheet eksternal dibuang demi keamanan; gambar harus berupa data: URL.
// ─────────────────────────────────────────────────────────────────────────────

export interface PreparedHtml { css: string; body: string; /** dokumen aman untuk iframe/ukur */ full: string }

export function prepareHtml(raw: string): PreparedHtml {
  const doc = new DOMParser().parseFromString(raw, "text/html");
  doc.querySelectorAll("script,iframe,object,embed,link,meta,base,noscript").forEach((n) => n.remove());
  doc.querySelectorAll("*").forEach((el) => {
    for (const a of Array.from(el.attributes)) if (/^on/i.test(a.name)) el.removeAttribute(a.name);
    if (el instanceof HTMLImageElement && el.src && !/^data:/i.test(el.getAttribute("src") || "")) el.removeAttribute("src");
  });
  const css = Array.from(doc.querySelectorAll("style")).map((s) => s.textContent || "").join("\n")
    .replace(/(^|[},\s])(html|body)(?=[\s,{.:#[])/g, "$1#gp-root");
  doc.querySelectorAll("style").forEach((s) => s.remove());
  const ser = new XMLSerializer();
  const body = Array.from(doc.body.childNodes).map((n) => ser.serializeToString(n)).join("");
  const full = `<!doctype html><html><head><meta charset="utf-8"><style>#gp-root{margin:0;padding:0}${css}</style></head><body style="margin:0"><div id="gp-root">${doc.body.innerHTML}</div></body></html>`;
  return { css, body, full };
}

export interface HtmlLayout { total: number; breaks: number[] }

/** Ukur tinggi total & hitung titik potong halaman (px CSS). */
export async function measureHtml(p: PreparedHtml, widthPx: number, pageHpx: number, single: boolean): Promise<HtmlLayout> {
  const fr = document.createElement("iframe");
  fr.setAttribute("sandbox", "allow-same-origin"); // tanpa allow-scripts → skrip tidak berjalan
  fr.style.cssText = `position:fixed;left:-99999px;top:0;width:${widthPx}px;height:800px;border:0;visibility:hidden`;
  fr.srcdoc = p.full;
  document.body.appendChild(fr);
  try {
    await new Promise<void>((res) => { fr.onload = () => res(); setTimeout(res, 2500); });
    const d = fr.contentDocument!;
    const root = d.getElementById("gp-root")!;
    const total = Math.max(1, Math.ceil(root.scrollHeight));
    if (single) return { total, breaks: [0, total] };
    const top0 = root.getBoundingClientRect().top;
    const bottoms: number[] = [];
    const forced: number[] = [];
    root.querySelectorAll("*").forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.height > 0) bottoms.push(Math.round(r.bottom - top0));
      const cs = (fr.contentWindow as Window).getComputedStyle(el);
      if (/^(always|page)$/.test(cs.breakBefore) || cs.pageBreakBefore === "always") forced.push(Math.round(r.top - top0));
    });
    bottoms.sort((a, b) => a - b);
    forced.sort((a, b) => a - b);
    const breaks = [0];
    let y = 0;
    while (y < total) {
      const limit = y + pageHpx;
      let end = limit >= total ? total : limit;
      if (limit < total) {
        let best = -1;
        for (const c of bottoms) if (c > y + pageHpx * 0.4 && c <= limit) best = c;
        if (best > 0) end = best;
      }
      const f = forced.find((t) => t > y + 4 && t < end);
      if (f !== undefined) end = f;
      if (end <= y) end = Math.min(total, y + pageHpx);
      breaks.push(end);
      y = end;
    }
    return { total, breaks };
  } finally {
    fr.remove();
  }
}

/** Render irisan vertikal [y0,y1) berlebar widthPx menjadi canvas ber-skala `scale`. */
export async function renderHtmlSlice(p: PreparedHtml, widthPx: number, y0: number, y1: number, bg: string, scale: number): Promise<HTMLCanvasElement> {
  const h = Math.max(1, y1 - y0);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${widthPx}" height="${h}"><foreignObject width="100%" height="100%"><div xmlns="http://www.w3.org/1999/xhtml" style="width:${widthPx}px;height:${h}px;overflow:hidden;background:${bg}"><style>#gp-root{margin:0;padding:0}${p.css}</style><div id="gp-root" style="width:${widthPx}px;transform:translateY(-${y0}px)">${p.body}</div></div></foreignObject></svg>`;
  const img = await loadImageFromUrl(svgDataUrl(svg));
  const cap = 16000;
  const k = Math.min(scale, cap / Math.max(widthPx, h));
  const { canvas, ctx } = makeCanvas(Math.round(widthPx * k), Math.round(h * k));
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas;
}
