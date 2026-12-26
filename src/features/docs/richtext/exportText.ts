// Ekspor Doc Studio ke Markdown & HTML mandiri, plus cetak lewat dialog cetak browser.
import type { BlockModel, DocBlock, RunModel } from "./parseEditor";
import { CM_TO_PX, pageDimsPt, type PageSetup } from "./pageSetup";
import { escapeHtml } from "./importDocs";
import { sanitizeEditorHtml } from "@/lib/sanitizeHtml";
import { tr } from "@/i18n";

function mdEscape(s: string): string {
  return s.replace(/([\\`*_{}\[\]<>|])/g, "\\$1");
}

function runMd(r: RunModel): string {
  if (r.text === "\n") return "  \n";
  if (!r.text) return "";
  const lead = /^\s*/.exec(r.text)![0];
  const trail = /\s*$/.exec(r.text)![0];
  const core = r.text.trim();
  if (!core) return r.text;
  let t = mdEscape(core);
  if (r.sup) t = `<sup>${t}</sup>`;
  if (r.sub) t = `<sub>${t}</sub>`;
  if (r.strike) t = `~~${t}~~`;
  if (r.bold && r.italic) t = `***${t}***`;
  else if (r.bold) t = `**${t}**`;
  else if (r.italic) t = `*${t}*`;
  if (r.link) t = `[${t}](${r.link})`;
  return lead + t + trail;
}

function textBlockMd(b: Extract<BlockModel, { kind: "text" }>, counters: number[]): string {
  const body = b.runs.map(runMd).join("").replace(/\s+$/g, "");
  if (b.heading) return `${"#".repeat(Math.min(6, b.heading))} ${body}`;
  if (b.listType) {
    const lvl = b.listLevel ?? 0;
    const pad = "  ".repeat(lvl);
    if (b.listType === "bullet") return `${pad}- ${body}`;
    counters.length = lvl + 1;
    counters[lvl] = (counters[lvl] || 0) + 1;
    return `${pad}${counters[lvl]}. ${body}`;
  }
  if (b.quote) return body ? `> ${body}` : "";
  return body;
}

export function blocksToMarkdown(blocks: DocBlock[]): string {
  const out: string[] = [];
  let counters: number[] = [];
  let prevList = false;
  for (const b of blocks) {
    if (b.kind === "text") {
      const isList = !!b.listType;
      if (!isList) counters = [];
      const line = textBlockMd(b, counters);
      if (isList && prevList) out[out.length - 1] += "\n" + line;
      else out.push(line);
      prevList = isList;
      continue;
    }
    prevList = false;
    counters = [];
    if (b.kind === "hr") out.push("---");
    else if (b.kind === "pagebreak") out.push("<!-- pagebreak -->");
    else if (b.kind === "image") out.push(`![](${b.dataUrl})`);
    else if (b.kind === "table") {
      const rows = b.rows.map((r) => r.map((c) => c.blocks.map((x) => (x.kind === "text" ? x.runs.map(runMd).join("") : "")).join(" ").replace(/(\\*)\|/g, (m, b: string) => (b.length % 2 ? m : b + "\\|")).replace(/\n/g, " ").trim()));
      const width = Math.max(...rows.map((r) => r.length));
      const pad = (r: string[]) => Array.from({ length: width }, (_, i) => r[i] ?? "");
      const lines = [`| ${pad(rows[0]).join(" | ")} |`, `| ${Array.from({ length: width }, () => "---").join(" | ")} |`, ...rows.slice(1).map((r) => `| ${pad(r).join(" | ")} |`)];
      out.push(lines.join("\n"));
    }
  }
  return out.filter((x, i) => x !== "" || (out[i - 1] ?? "") !== "").join("\n\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}

const PRINT_CSS = (page: PageSetup) => {
  const d = pageDimsPt(page);
  const m = page.margins;
  return `
  @page { size: ${d.w}pt ${d.h}pt; margin: ${m.top}cm ${m.right}cm ${m.bottom}cm ${m.left}cm; }
  *{box-sizing:border-box}
  body{margin:0;font-family:Arial,Helvetica,sans-serif;font-size:12pt;line-height:1.4;color:#0f172a;-webkit-print-color-adjust:exact;print-color-adjust:exact}
  p{margin:0 0 6pt;min-height:1.2em} h1{font-size:22pt;margin:14pt 0 6pt} h2{font-size:18pt;margin:12pt 0 6pt} h3{font-size:15pt;margin:10pt 0 5pt} h4{font-size:13pt;margin:8pt 0 4pt}
  blockquote{margin:6pt 0 6pt 8pt;padding-left:12pt;border-left:3px solid #94a3b8;color:#475569;font-style:italic}
  ul,ol{margin:4pt 0;padding-left:24pt} a{color:#0563c1}
  table{border-collapse:collapse;width:100%;table-layout:fixed;margin:6pt 0} td,th{overflow-wrap:anywhere}
  tr{break-inside:avoid} img{max-width:100%} hr{border:0;border-top:1px solid #94a3b8;margin:10pt 0}
  .gp-pagebreak{break-after:page;height:0;border:0}
  .gp-hf{position:fixed;left:0;right:0;font-size:9pt;color:#475569} .gp-hd{top:0} .gp-ft{bottom:0}`;
};

/** Mengubah isi editor menjadi dokumen HTML mandiri (aman: disanitasi, tanpa skrip). */
export function buildHtmlDocument(editor: HTMLElement, title: string, page: PageSetup, forPrint = false): string {
  const clone = editor.cloneNode(true) as HTMLElement;
  clone.querySelectorAll("[data-autobreak], .gp-pgend").forEach((e) => e.remove());
  clone.normalize();
  clone.querySelectorAll("[data-pgtop]").forEach((e) => e.removeAttribute("data-pgtop"));
  clone.querySelectorAll("[data-pagebreak]").forEach((e) => { e.removeAttribute("contenteditable"); e.textContent = ""; });
  const body = sanitizeEditorHtml(clone.innerHTML);
  const hdr = page.header.trim() ? `<div class="gp-hf gp-hd">${escapeHtml(page.header.replace(/\{[a-z]+\}/gi, ""))}</div>` : "";
  const ftxt = [page.footer.trim() ? escapeHtml(page.footer.replace(/\{[a-z]+\}/gi, "")) : ""].filter(Boolean).join(" ");
  const ftr = ftxt ? `<div class="gp-hf gp-ft">${ftxt}</div>` : "";
  const d = pageDimsPt(page);
  const screenCss = forPrint ? "" : `@media screen{body{max-width:${Math.round(d.w * (96 / 72))}px;margin:24px auto;padding:${page.margins.top * CM_TO_PX}px ${page.margins.right * CM_TO_PX}px ${page.margins.bottom * CM_TO_PX}px ${page.margins.left * CM_TO_PX}px;background:#fff}html{background:#e2e8f0}}`;
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title><style>${PRINT_CSS(page)}${screenCss}</style></head><body>${hdr}${ftr}${body}</body></html>`;
}

/** Cetak lewat iframe tersembunyi (dialog cetak browser — termasuk "Simpan sebagai PDF"). */
export function printHtmlDocument(html: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const iframe = document.createElement("iframe");
    iframe.setAttribute("aria-hidden", "true");
    iframe.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0;opacity:0;pointer-events:none;";
    iframe.setAttribute("sandbox", "allow-same-origin allow-modals"); // cetak boleh, skrip tidak
    iframe.srcdoc = html;
    const cleanup = () => setTimeout(() => iframe.remove(), 1500);
    iframe.onload = () => {
      try {
        const w = iframe.contentWindow;
        if (!w) throw new Error(tr("Tidak dapat membuka dialog cetak."));
        // tunggu gambar selesai dimuat
        const imgs = Array.from(w.document.images).filter((i) => !i.complete);
        Promise.all(imgs.map((i) => new Promise((r) => { i.onload = i.onerror = () => r(null); }))).then(() => {
          w.focus();
          w.print();
          cleanup();
          resolve();
        });
      } catch (e) {
        cleanup();
        reject(e);
      }
    };
    document.body.appendChild(iframe);
  });
}
