// Impor ke Doc Studio: .docx (heading, tabel, daftar, gambar, tautan, font, warna), Markdown, HTML, teks.
// Hasilnya HTML yang disanitasi sebelum dimasukkan ke editor.
import JSZip from "jszip";
import { sanitizeEditorHtml } from "@/lib/sanitizeHtml";
import { normalizePageSetup, PAPER_PT, type PageSetup } from "./pageSetup";
import { tr } from "@/i18n";

export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

export function textToHtml(text: string): string {
  return text
    .split(/\r?\n/)
    .map((line) => `<p>${line ? escapeHtml(line) : "<br>"}</p>`)
    .join("");
}

// ─── Markdown ───────────────────────────────────────────────────────────────
function mdInline(src: string): string {
  let s = escapeHtml(src);
  s = s.replace(/`([^`]+)`/g, '<span style="font-family:\'Courier New\',monospace;background-color:#f1f5f9">$1</span>');
  s = s.replace(/\*\*\*([^*]+)\*\*\*/g, "<b><i>$1</i></b>").replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>").replace(/__([^_]+)__/g, "<b>$1</b>");
  s = s.replace(/(^|[^*\w])\*([^*\n]+)\*(?!\w)/g, "$1<i>$2</i>").replace(/(^|[^_\w])_([^_\n]+)_(?!\w)/g, "$1<i>$2</i>");
  s = s.replace(/~~([^~]+)~~/g, "<s>$1</s>");
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+|mailto:[^\s)]+)\)/g, '<a href="$2">$1</a>');
  return s;
}

const CELL = "border:1px solid #94a3b8;padding:6.67px;vertical-align:top;min-width:48px;";

export function markdownToHtml(md: string): string {
  const lines = md.replace(/\r\n?/g, "\n").split("\n");
  const out: string[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    const h = /^(#{1,6})\s+(.*)$/.exec(line);
    if (h) { out.push(`<h${Math.min(4, h[1].length)}>${mdInline(h[2])}</h${Math.min(4, h[1].length)}>`); i++; continue; }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(line)) { out.push('<hr style="border:0;border-top:1px solid #94a3b8;margin:12px 0;">'); i++; continue; }
    if (/^```/.test(line)) {
      const code: string[] = [];
      i++;
      while (i < lines.length && !/^```/.test(lines[i])) code.push(lines[i++]);
      i++;
      code.forEach((c) => out.push(`<p style="font-family:'Courier New',monospace;background-color:#f1f5f9">${escapeHtml(c) || "<br>"}</p>`));
      continue;
    }
    if (/^>\s?/.test(line)) {
      const q: string[] = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) q.push(lines[i++].replace(/^>\s?/, ""));
      out.push(`<blockquote>${mdInline(q.join(" "))}</blockquote>`);
      continue;
    }
    if (/^\|.*\|\s*$/.test(line) && i + 1 < lines.length && /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/.test(lines[i + 1])) {
      const split = (l: string) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
      const head = split(line);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && /^\|.*\|\s*$/.test(lines[i])) rows.push(split(lines[i++]));
      const th = head.map((c) => `<th style="${CELL}background-color:#f1f5f9;font-weight:700;text-align:left;">${mdInline(c) || "<br>"}</th>`).join("");
      const body = rows.map((r) => `<tr>${head.map((_, k) => `<td style="${CELL}">${mdInline(r[k] ?? "") || "<br>"}</td>`).join("")}</tr>`).join("");
      out.push(`<table style="border-collapse:collapse;width:100%;table-layout:fixed;margin:8px 0;"><tbody><tr>${th}</tr>${body}</tbody></table><p><br></p>`);
      continue;
    }
    const li = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(line);
    if (li) {
      // daftar sederhana (maks. 2 tingkat berdasarkan indentasi)
      const stack: { tag: string; indent: number }[] = [];
      let html = "";
      while (i < lines.length) {
        const m = /^(\s*)([-*+]|\d+[.)])\s+(.*)$/.exec(lines[i]);
        if (!m) break;
        const indent = m[1].replace(/\t/g, "  ").length;
        const tag = /\d/.test(m[2]) ? "ol" : "ul";
        while (stack.length && indent < stack[stack.length - 1].indent) { html += `</li></${stack.pop()!.tag}>`; }
        if (!stack.length || indent > stack[stack.length - 1].indent) { html += `<${tag}><li>`; stack.push({ tag, indent }); }
        else html += "</li><li>";
        html += mdInline(m[3]);
        i++;
      }
      while (stack.length) html += `</li></${stack.pop()!.tag}>`;
      out.push(html);
      continue;
    }
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() && !/^(#{1,6}\s|>|```|\s*([-*+]|\d+[.)])\s)/.test(lines[i])) para.push(lines[i++]);
    out.push(`<p>${para.map(mdInline).join("<br>")}</p>`);
  }
  return out.join("") || "<p><br></p>";
}

// ─── .docx ──────────────────────────────────────────────────────────────────
const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const R_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const A_NS = "http://schemas.openxmlformats.org/drawingml/2006/main";

const wEls = (el: Element | Document, name: string) => Array.from(el.getElementsByTagNameNS(W, name));
const wChild = (el: Element | null | undefined, name: string): Element | null => {
  if (!el) return null;
  for (const c of Array.from(el.children)) if (c.localName === name && c.namespaceURI === W) return c;
  return null;
};
const wAttr = (el: Element | null | undefined, name: string): string | null => (el ? el.getAttributeNS(W, name) ?? el.getAttribute(`w:${name}`) : null);

const HL: Record<string, string> = { yellow: "#ffff00", green: "#00ff00", cyan: "#00ffff", magenta: "#ff00ff", blue: "#0000ff", red: "#ff0000", darkBlue: "#000080", darkRed: "#800000", darkGreen: "#008000", darkYellow: "#808000", darkGray: "#808080", lightGray: "#c0c0c0", black: "#000000", white: "#ffffff" };

function mimeOf(path: string): string {
  const e = path.split(".").pop()?.toLowerCase();
  return e === "png" ? "image/png" : e === "gif" ? "image/gif" : e === "webp" ? "image/webp" : e === "svg" ? "image/svg+xml" : "image/jpeg";
}

export async function docxToHtml(file: File): Promise<{ html: string; page?: PageSetup }> {
  const zip = await JSZip.loadAsync(file);
  const docXml = await zip.file("word/document.xml")?.async("text");
  if (!docXml) throw new Error(tr("Bukan file .docx yang valid."));
  const dom = new DOMParser().parseFromString(docXml, "application/xml");
  if (dom.getElementsByTagName("parsererror").length) throw new Error(tr("Bukan file .docx yang valid."));

  // relasi (tautan & gambar)
  const rels = new Map<string, { target: string; external: boolean }>();
  const relsXml = await zip.file("word/_rels/document.xml.rels")?.async("text");
  if (relsXml) {
    const rd = new DOMParser().parseFromString(relsXml, "application/xml");
    Array.from(rd.getElementsByTagName("Relationship")).forEach((r) => rels.set(r.getAttribute("Id") || "", { target: r.getAttribute("Target") || "", external: r.getAttribute("TargetMode") === "External" }));
  }
  // jenis daftar per numId → ilvl
  const numFmt = new Map<string, string>();
  const numXml = await zip.file("word/numbering.xml")?.async("text");
  if (numXml) {
    const nd = new DOMParser().parseFromString(numXml, "application/xml");
    const abs = new Map<string, Map<string, string>>();
    wEls(nd, "abstractNum").forEach((a) => {
      const lv = new Map<string, string>();
      wEls(a, "lvl").forEach((l) => lv.set(wAttr(l, "ilvl") || "0", wAttr(wChild(l, "numFmt"), "val") || "decimal"));
      abs.set(wAttr(a, "abstractNumId") || "", lv);
    });
    wEls(nd, "num").forEach((n) => {
      const id = wAttr(n, "numId") || "";
      const a = abs.get(wAttr(wChild(n, "abstractNumId"), "val") || "");
      a?.forEach((fmt, lvl) => numFmt.set(`${id}:${lvl}`, fmt));
    });
  }
  // gaya heading (styleId → level) dari styles.xml
  const headingStyle = new Map<string, number>();
  // penomoran yang ditetapkan lewat gaya paragraf (mis. "List Bullet", "List Number") — tanpa numPr di paragraf
  const styleNum = new Map<string, { numId: string; ilvl: string | null }>();
  const styleBase = new Map<string, string>();
  const stXml = await zip.file("word/styles.xml")?.async("text");
  if (stXml) {
    const sd = new DOMParser().parseFromString(stXml, "application/xml");
    wEls(sd, "style").forEach((s) => {
      const id = wAttr(s, "styleId") || "";
      const nm = (wAttr(wChild(s, "name"), "val") || "").toLowerCase();
      const sNum = wChild(wChild(s, "pPr"), "numPr");
      if (sNum) styleNum.set(id, { numId: wAttr(wChild(sNum, "numId"), "val") || "", ilvl: wAttr(wChild(sNum, "ilvl"), "val") });
      const based = wAttr(wChild(s, "basedOn"), "val");
      if (based) styleBase.set(id, based);
      const m = /^heading\s*(\d)$/.exec(nm);
      if (m) headingStyle.set(id, Math.min(4, parseInt(m[1], 10)));
      else if (nm === "title") headingStyle.set(id, 1);
      else if (nm === "subtitle") headingStyle.set(id, 2);
    });
  }

  const imgCache = new Map<string, string>();
  const imageFor = async (rid: string): Promise<string | null> => {
    const rel = rels.get(rid);
    if (!rel || rel.external) return null;
    if (imgCache.has(rid)) return imgCache.get(rid)!;
    const path = rel.target.startsWith("/") ? rel.target.slice(1) : `word/${rel.target}`.replace(/word\/\.\.\//, "");
    const f = zip.file(path);
    if (!f) return null;
    const b64 = await f.async("base64");
    const url = `data:${mimeOf(path)};base64,${b64}`;
    imgCache.set(rid, url);
    return url;
  };

  const runHtml = async (r: Element): Promise<string> => {
    const rPr = wChild(r, "rPr");
    let inner = "";
    for (const c of Array.from(r.children)) {
      if (c.namespaceURI !== W) continue;
      if (c.localName === "t" || c.localName === "delText") inner += escapeHtml(c.textContent || "");
      else if (c.localName === "tab") inner += "&emsp;";
      else if (c.localName === "br") inner += wAttr(c, "type") === "page" ? "\u0001PB\u0001" : "<br>";
      else if (c.localName === "drawing" || c.localName === "pict") {
        const blip = c.getElementsByTagNameNS(A_NS, "blip")[0];
        const rid = blip?.getAttributeNS(R_NS, "embed") || blip?.getAttribute("r:embed");
        if (rid) {
          const url = await imageFor(rid);
          const ext = c.getElementsByTagNameNS("http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing", "extent")[0];
          const cx = ext ? Math.round(parseInt(ext.getAttribute("cx") || "0", 10) / 9525) : 0;
          const cy = ext ? Math.round(parseInt(ext.getAttribute("cy") || "0", 10) / 9525) : 0;
          if (url) inner += `<img src="${url}" data-align="left" data-rotate="0" style="max-width:100%;display:block;${cx ? `width:${cx}px;height:${cy}px;` : ""}" />`;
        }
      }
    }
    if (!inner) return "";
    if (inner === "\u0001PB\u0001") return inner;
    const flag = (n: string) => {
      const e = wChild(rPr, n);
      if (!e) return false;
      const v = wAttr(e, "val");
      return v !== "0" && v !== "false" && v !== "none";
    };
    const style: string[] = [];
    const color = wAttr(wChild(rPr, "color"), "val");
    if (color && color !== "auto" && /^[0-9a-f]{6}$/i.test(color)) style.push(`color:#${color}`);
    const hl = wAttr(wChild(rPr, "highlight"), "val");
    if (hl && HL[hl]) style.push(`background-color:${HL[hl]}`);
    const shd = wChild(rPr, "shd");
    const shdFill = wAttr(shd, "fill");
    if (!hl && shdFill && /^[0-9a-f]{6}$/i.test(shdFill)) style.push(`background-color:#${shdFill}`);
    const sz = wAttr(wChild(rPr, "sz"), "val");
    if (sz) style.push(`font-size:${Math.round((parseInt(sz, 10) / 2) * (96 / 72))}px`);
    const fonts = wChild(rPr, "rFonts");
    const font = wAttr(fonts, "ascii") || wAttr(fonts, "hAnsi");
    if (font) style.push(`font-family:'${font.replace(/'/g, "")}'`);
    let html = style.length ? `<span style="${style.join(";")}">${inner}</span>` : inner;
    if (flag("b")) html = `<b>${html}</b>`;
    if (flag("i")) html = `<i>${html}</i>`;
    const u = wChild(rPr, "u");
    if (u && wAttr(u, "val") !== "none") html = `<u>${html}</u>`;
    if (flag("strike")) html = `<s>${html}</s>`;
    const va = wAttr(wChild(rPr, "vertAlign"), "val");
    if (va === "superscript") html = `<sup>${html}</sup>`;
    else if (va === "subscript") html = `<sub>${html}</sub>`;
    return html;
  };

  const paraInner = async (p: Element): Promise<string> => {
    let html = "";
    for (const c of Array.from(p.children)) {
      if (c.namespaceURI !== W) continue;
      if (c.localName === "r") html += await runHtml(c);
      else if (c.localName === "hyperlink") {
        let inner = "";
        for (const r of Array.from(c.children)) if (r.localName === "r") inner += await runHtml(r);
        const rid = c.getAttributeNS(R_NS, "id") || c.getAttribute("r:id");
        const href = rid ? rels.get(rid)?.target : null;
        html += href && /^(https?:|mailto:)/i.test(href) ? `<a href="${escapeHtml(href)}">${inner}</a>` : inner;
      } else if (c.localName === "ins" || c.localName === "smartTag" || c.localName === "sdt") {
        for (const r of Array.from(c.getElementsByTagNameNS(W, "r"))) html += await runHtml(r);
      }
    }
    return html;
  };

  const blockHtml = async (p: Element): Promise<{ html: string; list?: { type: "ul" | "ol"; level: number } }> => {
    const pPr = wChild(p, "pPr");
    let inner = await paraInner(p);
    const pageBreakBefore = inner.includes("\u0001PB\u0001") || !!wChild(pPr, "pageBreakBefore");
    inner = inner.replace(/\u0001PB\u0001/g, "");
    const styleId = wAttr(wChild(pPr, "pStyle"), "val") || "";
    const lvl = headingStyle.get(styleId) ?? (/^Heading(\d)$/i.exec(styleId) ? Math.min(4, parseInt(/(\d)/.exec(styleId)![1], 10)) : 0);
    const jc = wAttr(wChild(pPr, "jc"), "val");
    const css: string[] = [];
    if (jc === "center") css.push("text-align:center");
    else if (jc === "right" || jc === "end") css.push("text-align:right");
    else if (jc === "both") css.push("text-align:justify");
    const line = wAttr(wChild(pPr, "spacing"), "line");
    const rule = wAttr(wChild(pPr, "spacing"), "lineRule");
    if (line && (!rule || rule === "auto")) css.push(`line-height:${Math.round((parseInt(line, 10) / 240) * 100) / 100}`);
    const after = wAttr(wChild(pPr, "spacing"), "after");
    if (after) css.push(`margin-bottom:${Math.round((parseInt(after, 10) / 20) * (96 / 72))}px`);
    let numPr = wChild(pPr, "numPr");
    // penomoran dari gaya (ikuti rantai basedOn); "List Bullet 2/3" = tingkat 2/3
    let styleLevel: string | null = null;
    if (!numPr && styleId) {
      let sid: string | undefined = styleId;
      for (let g = 0; sid && g < 6; g++) {
        const sn = styleNum.get(sid);
        if (sn && sn.numId) {
          const lm = /(\d)$/.exec(styleId);
          styleLevel = sn.ilvl ?? (lm && /list/i.test(styleId) ? String(Math.max(0, parseInt(lm[1], 10) - 1)) : "0");
          const fake = new DOMParser().parseFromString(`<w:numPr xmlns:w="${W}"><w:ilvl w:val="${styleLevel}"/><w:numId w:val="${sn.numId}"/></w:numPr>`, "application/xml").documentElement;
          numPr = fake;
          break;
        }
        sid = styleBase.get(sid);
      }
    }
    const pb = pageBreakBefore ? '<div data-pagebreak="1" contenteditable="false" class="gp-pagebreak"></div>' : "";
    if (numPr && !lvl) {
      const id = wAttr(wChild(numPr, "numId"), "val") || "";
      const il = wAttr(wChild(numPr, "ilvl"), "val") || "0";
      if (id && id !== "0") {
        const fmt = numFmt.get(`${id}:${il}`) || "bullet";
        return { html: pb + `<li${css.length ? ` style="${css.join(";")}"` : ""}>${inner || "<br>"}</li>`, list: { type: fmt === "bullet" ? "ul" : "ol", level: parseInt(il, 10) || 0 } };
      }
    }
    const ind = wAttr(wChild(pPr, "ind"), "left");
    if (ind && parseInt(ind, 10) > 0) css.push(`margin-left:${Math.round((parseInt(ind, 10) / 20) * (96 / 72))}px`);
    const bdr = wChild(pPr, "pBdr");
    const quote = /quote/i.test(styleId) || (!!wChild(bdr, "left") && !lvl);
    if (bdr && wChild(bdr, "bottom") && !inner.trim() && !lvl) return { html: pb + '<hr style="border:0;border-top:1px solid #94a3b8;margin:12px 0;">' };
    const tag = lvl ? `h${lvl}` : quote ? "blockquote" : "p";
    return { html: pb + `<${tag}${css.length ? ` style="${css.join(";")}"` : ""}>${inner || "<br>"}</${tag}>` };
  };

  const tableHtml = async (tbl: Element): Promise<string> => {
    const grid = wChild(tbl, "tblGrid");
    const cols = grid ? wEls(grid, "gridCol").map((g) => parseInt(wAttr(g, "w") || "0", 10)) : [];
    const total = cols.reduce((a, b) => a + b, 0);
    let html = `<table style="border-collapse:collapse;width:100%;table-layout:fixed;margin:8px 0;">`;
    if (total > 0 && cols.every((c) => c > 0)) html += `<colgroup>${cols.map((c) => `<col style="width:${((c / total) * 100).toFixed(2)}%">`).join("")}</colgroup>`;
    html += "<tbody>";
    const trs = Array.from(tbl.children).filter((c) => c.localName === "tr");
    for (let ri = 0; ri < trs.length; ri++) {
      html += "<tr>";
      const isHeader = !!wChild(wChild(trs[ri], "trPr"), "tblHeader");
      for (const tc of Array.from(trs[ri].children).filter((c) => c.localName === "tc")) {
        const tcPr = wChild(tc, "tcPr");
        const span = parseInt(wAttr(wChild(tcPr, "gridSpan"), "val") || "1", 10);
        const vm = wChild(tcPr, "vMerge");
        if (vm && wAttr(vm, "val") !== "restart") { html += `<td style="${CELL}"><br></td>`; continue; }
        const fill = wAttr(wChild(tcPr, "shd"), "fill");
        let inner = "";
        let curList: { type: string; level: number } | null = null;
        for (const p of Array.from(tc.children).filter((c) => c.localName === "p")) {
          const b = await blockHtml(p);
          if (b.list) { if (!curList) inner += `<${b.list.type}>`; curList = b.list; inner += b.html; }
          else { if (curList) { inner += `</${curList.type}>`; curList = null; } inner += b.html; }
        }
        if (curList) inner += `</${curList.type}>`;
        const tag = isHeader ? "th" : "td";
        html += `<${tag}${span > 1 ? ` colspan="${span}"` : ""} style="${CELL}${fill && /^[0-9a-f]{6}$/i.test(fill) ? `background-color:#${fill};` : ""}${isHeader ? "font-weight:700;" : ""}">${inner || "<br>"}</${tag}>`;
      }
      html += "</tr>";
    }
    return html + "</tbody></table><p><br></p>";
  };

  const body = dom.getElementsByTagNameNS(W, "body")[0];
  let out = "";
  // daftar bersarang: tumpukan <ul>/<ol>
  const stack: { type: string }[] = [];
  const closeLists = (to = 0) => { while (stack.length > to) { out += `</li></${stack.pop()!.type}>`; } };
  for (const node of Array.from(body.children)) {
    if (node.namespaceURI !== W) continue;
    if (node.localName === "p") {
      const b = await blockHtml(node);
      if (b.list) {
        const want = b.list.level + 1;
        if (stack.length > want) closeLists(want);
        if (stack.length === want && stack[want - 1].type !== b.list.type) closeLists(want - 1); // bullet → bernomor = daftar baru
        if (stack.length === want) { out += "</li>"; }
        while (stack.length < want) { out += `<${b.list.type}>`; stack.push({ type: b.list.type }); if (stack.length < want) out += "<li>"; }
        out += b.html.replace(/<\/li>$/, "");
      } else { closeLists(); out += b.html; }
    } else if (node.localName === "tbl") { closeLists(); out += await tableHtml(node); }
  }
  closeLists();

  // ── tata letak halaman: ukuran, orientasi, margin, header/footer ──
  let page: PageSetup | undefined;
  try {
    const sect = Array.from(body.children).reverse().find((c) => c.localName === "sectPr") ?? wEls(dom, "sectPr").pop();
    if (sect) {
      const pgSz = wChild(sect, "pgSz");
      const pgMar = wChild(sect, "pgMar");
      let w = parseInt(wAttr(pgSz, "w") || "11906", 10), h = parseInt(wAttr(pgSz, "h") || "16838", 10);
      const landscape = wAttr(pgSz, "orient") === "landscape" || w > h;
      if (w > h) [w, h] = [h, w];
      const sizeKey = (Object.entries(PAPER_PT) as [PageSetup["size"], [number, number]][]).find(([, [pw, ph]]) => Math.abs(pw * 20 - w) < 120 && Math.abs(ph * 20 - h) < 160)?.[0] ?? "A4";
      const cm = (v: string | null, d: number) => (v && !Number.isNaN(parseInt(v, 10)) ? (parseInt(v, 10) / 1440) * 2.54 : d);
      const partText = async (type: "header" | "footer"): Promise<string> => {
        const ref = Array.from(sect.children).find((c) => c.localName === `${type}Reference` && (wAttr(c, "type") === "default" || !wAttr(c, "type")));
        const rid = ref?.getAttributeNS(R_NS, "id") || ref?.getAttribute("r:id");
        const target = rid ? rels.get(rid)?.target : null;
        if (!target) return "";
        const xml = await zip.file(`word/${target}`.replace("word//", "word/"))?.async("text");
        if (!xml) return "";
        const d = new DOMParser().parseFromString(xml, "application/xml");
        const parts: string[] = [];
        wEls(d, "p").forEach((p) => {
          let t = "";
          p.querySelectorAll("*").forEach((n) => {
            if (n.namespaceURI !== W) return;
            if (n.localName === "t") t += n.textContent || "";
            else if (n.localName === "instrText" || n.localName === "fldSimple") {
              const ins = (n.localName === "instrText" ? n.textContent : wAttr(n, "instr")) || "";
              if (/NUMPAGES/i.test(ins)) t += "{total}";
              else if (/\bPAGE\b/i.test(ins)) t += "{halaman}";
            }
          });
          if (t.trim()) parts.push(t.trim());
        });
        return parts.join(" ").slice(0, 300);
      };
      const footer = await partText("footer");
      page = normalizePageSetup({
        size: sizeKey,
        orientation: landscape ? "landscape" : "portrait",
        margins: { top: cm(wAttr(pgMar, "top"), 2.54), right: cm(wAttr(pgMar, "right"), 2.54), bottom: cm(wAttr(pgMar, "bottom"), 2.54), left: cm(wAttr(pgMar, "left"), 2.54) },
        header: await partText("header"),
        footer,
        pageNumbers: "none",
        pageNumberAlign: "center",
      });
    }
  } catch {
    page = undefined;
  }
  return { html: sanitizeEditorHtml(out) || "<p><br></p>", page };
}

export type ImportKind = "txt" | "md" | "html" | "docx";

export function importKindOf(file: File): ImportKind | null {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (ext === "docx") return "docx";
  if (ext === "md" || ext === "markdown") return "md";
  if (ext === "html" || ext === "htm") return "html";
  if (ext === "txt" || ext === "text" || file.type === "text/plain") return "txt";
  return null;
}

export async function importFileToHtml(file: File): Promise<{ html: string; kind: ImportKind; page?: PageSetup }> {
  const kind = importKindOf(file);
  if (!kind) throw new Error(tr("Format tidak didukung. Gunakan .docx, .md, .html, atau .txt."));
  if (kind === "docx") return { ...(await docxToHtml(file)), kind };
  const text = await file.text();
  if (kind === "md") return { html: sanitizeEditorHtml(markdownToHtml(text)), kind };
  if (kind === "html") {
    const doc = new DOMParser().parseFromString(text, "text/html");
    return { html: sanitizeEditorHtml(doc.body.innerHTML) || "<p><br></p>", kind };
  }
  return { html: textToHtml(text), kind };
}
