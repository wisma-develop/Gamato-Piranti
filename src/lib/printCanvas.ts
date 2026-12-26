import { tr } from "@/i18n";
// Prints a canvas via the browser's native print dialog. This is the reliable,
// universally-compatible printing path: it works with ANY printer already
// installed on the operating system — wired USB or Bluetooth-paired — because
// it goes through the regular OS print pipeline instead of talking to the
// printer hardware directly (see webUsbPrinter.ts for the experimental
// direct-USB alternative, which only works for a subset of printers).

export function printCanvasImage(canvas: HTMLCanvasElement, opts: { widthMm?: number; title?: string } = {}): void {
  const dataUrl = canvas.toDataURL("image/png");
  const win = window.open("", "_blank", "width=420,height=640");
  if (!win) {
    throw new Error(tr("Popup diblokir browser. Izinkan popup untuk domain ini agar bisa mencetak."));
  }
  const pageSize = opts.widthMm ? `${opts.widthMm}mm auto` : "auto";
  const imgWidth = opts.widthMm ? `${opts.widthMm}mm` : "100%";
  const title = opts.title ?? tr("Cetak — Gamato Piranti");

  win.document.write(`<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="UTF-8" />
<title>${esc(title)}</title>
<style>
  @page { size: ${pageSize}; margin: 0; }
  html, body { margin: 0; padding: 0; background: #fff; }
  img { width: ${imgWidth}; display: block; }
</style>
</head>
<body>
  <img src="${dataUrl}" alt="${esc(title)}" />
  <script>
    window.onload = function () { window.focus(); window.print(); };
    window.onafterprint = function () { window.close(); };
  </script>
</body>
</html>`);
  win.document.close();
}

/**
 * Prints multiple canvases as consecutive A4 pages (one <img> per page, each
 * forced onto its own sheet via `page-break-after`). Used by multi-page
 * documents like the CV Maker, where a single print job can span several
 * pages generated independently as separate canvases.
 */
export function printCanvasPages(pages: HTMLCanvasElement[], opts: { title?: string; pageSizeMm?: { w: number; h: number } } = {}): void {
  if (!pages.length) return;
  const win = window.open("", "_blank", "width=480,height=680");
  if (!win) {
    throw new Error(tr("Popup diblokir browser. Izinkan popup untuk domain ini agar bisa mencetak."));
  }
  const title = opts.title ?? tr("Cetak — Gamato Piranti");
  const pageSize = opts.pageSizeMm ? `${opts.pageSizeMm.w}mm ${opts.pageSizeMm.h}mm` : "A4";
  const imgs = pages
    .map((p, i) => tr("<img src=\"{0}\" alt=\"{1} — Halaman {2}\" />", p.toDataURL("image/png"), title, i + 1))
    .join("\n");

  win.document.write(`<!DOCTYPE html>
<html lang="id">
<head>
<meta charset="UTF-8" />
<title>${esc(title)}</title>
<style>
  @page { size: ${pageSize}; margin: 0; }
  html, body { margin: 0; padding: 0; background: #fff; }
  img { width: 100%; display: block; page-break-after: always; }
  img:last-child { page-break-after: auto; }
</style>
</head>
<body>
  ${imgs}
  <script>
    window.onload = function () { window.focus(); window.print(); };
    window.onafterprint = function () { window.close(); };
  </script>
</body>
</html>`);
  win.document.close();
}

function esc(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
}
