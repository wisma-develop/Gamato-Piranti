import { tr } from "@/i18n";
// Rich text editor commands built directly on top of the browser's native
// contentEditable + Selection/Range APIs (document.execCommand). No external
// rich-text library is used, so this works fully offline with zero extra
// dependencies — same "browser-native" philosophy as the rest of Gamato Piranti.

function exec(command: string, value?: string) {
  document.execCommand(command, false, value);
}

export const cmdBold = () => exec("bold");
export const cmdItalic = () => exec("italic");
export const cmdUnderline = () => exec("underline");
export const cmdStrikethrough = () => exec("strikeThrough");
export const cmdSubscript = () => exec("subscript");
export const cmdSuperscript = () => exec("superscript");
export const cmdUndo = () => exec("undo");
export const cmdRedo = () => exec("redo");
export const cmdIndent = () => exec("indent");
export const cmdOutdent = () => exec("outdent");
export const cmdRemoveFormat = () => exec("removeFormat");

export const cmdAlign = (align: "left" | "center" | "right" | "justify") =>
  exec(
    align === "left" ? "justifyLeft" : align === "center" ? "justifyCenter" : align === "right" ? "justifyRight" : "justifyFull"
  );

export const cmdForeColor = (color: string) => exec("foreColor", color);

export function cmdHighlight(color: string) {
  try {
    document.execCommand("hiliteColor", false, color);
  } catch {
    exec("backColor", color);
  }
}

export const cmdFontName = (font: string) => exec("fontName", font);

/**
 * execCommand('fontSize', ...) only supports the 7 legacy HTML sizes and
 * produces <font size="N"> tags. We use size "7" purely as a marker, then
 * upgrade every marked <font> element inside the editor into a <span> with
 * an arbitrary `font-size: Npx`, giving pixel-accurate sizing.
 */
export function cmdFontSize(px: number, editorRoot: HTMLElement) {
  exec("fontSize", "7");
  editorRoot.querySelectorAll('font[size="7"]').forEach((el) => {
    const span = document.createElement("span");
    span.style.fontSize = `${px}px`;
    span.innerHTML = (el as HTMLElement).innerHTML;
    el.replaceWith(span);
  });
}

/** Uppercases only the selected text, preserving surrounding formatting. */
export function cmdUppercaseSelection() {
  cmdChangeCaseSelection("upper");
}

export type CaseMode = "upper" | "lower" | "sentence" | "title";

/** Changes the case of only the selected text, preserving surrounding formatting. */
export function cmdChangeCaseSelection(mode: CaseMode) {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0 || sel.isCollapsed) return;
  const range = sel.getRangeAt(0);
  // If the selection lies entirely inside one text node (extremely common —
  // e.g. selecting a couple of words in a plain paragraph), that text node
  // itself IS range.commonAncestorContainer. A TreeWalker never returns its
  // own root via nextNode() — only descendants — so walking from the text
  // node directly finds zero nodes and silently does nothing. Rooting the
  // walker at an actual element (the text node's parent when needed) fixes
  // this for every selection shape.
  const rawRoot = range.commonAncestorContainer;
  const walkerRoot: Node = rawRoot.nodeType === Node.TEXT_NODE ? rawRoot.parentNode || rawRoot : rawRoot;
  const walker = document.createTreeWalker(walkerRoot, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  let node = walker.nextNode();
  while (node) {
    if (range.intersectsNode(node)) nodes.push(node as Text);
    node = walker.nextNode();
  }
  // "Sentence case" needs to know whether we're at the start of a new
  // sentence across node boundaries, so track it as we go.
  let atSentenceStart = true;
  nodes.forEach((textNode) => {
    const full = textNode.textContent || "";
    const start = textNode === range.startContainer ? range.startOffset : 0;
    const end = textNode === range.endContainer ? range.endOffset : full.length;
    if (start >= end) return;
    const before = full.slice(0, start);
    const middle = full.slice(start, end);
    const after = full.slice(end);

    let transformed: string;
    if (mode === "upper") {
      transformed = middle.toUpperCase();
    } else if (mode === "lower") {
      transformed = middle.toLowerCase();
    } else if (mode === "title") {
      transformed = middle.replace(/\w\S*/g, (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
    } else {
      // sentence case: lowercase everything, then capitalize the first
      // letter after start-of-text or after . ! ?
      let out = "";
      for (let i = 0; i < middle.length; i++) {
        const ch = middle[i];
        if (/[a-zA-Z]/.test(ch)) {
          out += atSentenceStart ? ch.toUpperCase() : ch.toLowerCase();
          atSentenceStart = false;
        } else {
          out += ch;
          if (/[.!?]/.test(ch)) atSentenceStart = true;
          else if (!/\s/.test(ch)) atSentenceStart = false;
        }
      }
      transformed = out;
    }
    textNode.textContent = before + transformed + after;
  });
}

// ─── Lists ──────────────────────────────────────────────────────────────────
// execCommand('insertOrderedList'/'insertUnorderedList') is notoriously
// inconsistent about the exact markup it produces (it can leave the list
// nested unexpectedly, or represent it via CSS instead of real <ul>/<ol>
// depending on browser/selection state) — that inconsistency is exactly why
// bullet/numbered lists sometimes weren't recognized on export. This
// implementation builds the <ul>/<ol><li> structure directly, so the
// output is 100% predictable and always matches what parseEditor.ts (and
// therefore the .docx/.pdf exporters) expect.

function findListContext(editorRoot: HTMLElement): { li: HTMLElement | null; topBlock: HTMLElement | null } {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return { li: null, topBlock: null };
  let node: Node | null = sel.getRangeAt(0).commonAncestorContainer;
  let li: HTMLElement | null = null;
  let topBlock: HTMLElement | null = null;
  while (node && node !== editorRoot) {
    if (node.nodeType === Node.ELEMENT_NODE) {
      const el = node as HTMLElement;
      if (el.tagName === "LI" && !li) li = el;
      if (el.parentElement === editorRoot) topBlock = el;
    }
    node = node.parentNode;
  }
  return { li, topBlock };
}

/** Removes `li` from `list`, splitting the list in two around it if it was in the middle, and inserts `replacement` in its place. */
function splitListAndReplace(list: HTMLElement, li: HTMLElement, replacement: HTMLElement) {
  const parent = list.parentElement;
  if (!parent) return;
  const items = Array.from(list.children);
  const idx = items.indexOf(li);
  if (idx === -1) return;
  const before = items.slice(0, idx);
  const after = items.slice(idx + 1);

  if (before.length) {
    const beforeList = document.createElement(list.tagName.toLowerCase());
    before.forEach((item) => beforeList.appendChild(item));
    parent.insertBefore(beforeList, list);
  }
  parent.insertBefore(replacement, list);
  if (after.length) {
    const afterList = document.createElement(list.tagName.toLowerCase());
    after.forEach((item) => afterList.appendChild(item));
    parent.insertBefore(afterList, list);
  }
  parent.removeChild(list);
}

function placeCaretAtEnd(el: HTMLElement) {
  const range = document.createRange();
  range.selectNodeContents(el);
  range.collapse(false);
  const sel = window.getSelection();
  sel?.removeAllRanges();
  sel?.addRange(range);
}

/** Toggles the current paragraph/list-item between a plain paragraph and a bullet/numbered list item. */
export function cmdToggleList(kind: "bullet" | "number", editorRoot: HTMLElement) {
  const tagWanted = kind === "bullet" ? "UL" : "OL";
  const { li, topBlock } = findListContext(editorRoot);

  if (li) {
    const list = li.parentElement as HTMLElement | null;
    if (!list) return;
    if (list.tagName === tagWanted) {
      // Already this list type → un-list just this item.
      const p = document.createElement("p");
      p.innerHTML = li.innerHTML || "<br>";
      splitListAndReplace(list, li, p);
      placeCaretAtEnd(p);
    } else {
      // A list item of the other kind → convert just this item to the new kind.
      const newLi = document.createElement("li");
      newLi.innerHTML = li.innerHTML || "<br>";
      const wrapper = document.createElement(tagWanted.toLowerCase());
      wrapper.appendChild(newLi);
      splitListAndReplace(list, li, wrapper);
      placeCaretAtEnd(newLi);
    }
    return;
  }

  if (topBlock) {
    const list = document.createElement(tagWanted.toLowerCase());
    const newLi = document.createElement("li");
    newLi.innerHTML = topBlock.innerHTML || "<br>";
    list.appendChild(newLi);
    topBlock.replaceWith(list);
    placeCaretAtEnd(newLi);
  }
}


export function cmdInsertLink(url: string) {
  if (!url.trim()) return;
  const safeUrl = /^https?:\/\//i.test(url) || url.startsWith("mailto:") ? url : `https://${url}`;
  const sel = window.getSelection();
  if (sel && !sel.isCollapsed) {
    exec("createLink", safeUrl);
  } else {
    document.execCommand("insertHTML", false, `<a href="${safeUrl}" target="_blank" rel="noopener noreferrer">${safeUrl}</a>&nbsp;`);
    return;
  }
  // Force target=_blank + rel on whatever link(s) were just created.
  const container = sel?.anchorNode?.parentElement?.closest("[contenteditable=true]");
  container?.querySelectorAll(`a[href="${safeUrl}"]`).forEach((a) => {
    a.setAttribute("target", "_blank");
    a.setAttribute("rel", "noopener noreferrer");
  });
}

export function cmdInsertImage(dataUrl: string, displaySize?: { width: number; height: number }) {
  const sizeStyle = displaySize ? `width:${Math.round(displaySize.width)}px;height:${Math.round(displaySize.height)}px;` : "";
  document.execCommand("insertHTML", false, `<img src="${dataUrl}" data-align="center" data-rotate="0" style="max-width:100%;border-radius:8px;margin:8px auto;display:block;${sizeStyle}" />`);
}

// ─── Paragraph spacing ──────────────────────────────────────────────────────
// execCommand has no native "line spacing" / "space after paragraph" command,
// so these work directly on whichever top-level editor blocks (or list
// items) the current selection touches.

function getSelectedFormatTargets(editorRoot: HTMLElement): HTMLElement[] {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return [];
  const range = sel.getRangeAt(0);
  const targets: HTMLElement[] = [];
  Array.from(editorRoot.children).forEach((child) => {
    if (!(child instanceof HTMLElement)) return;
    if (!range.intersectsNode(child)) return;
    if (child.tagName === "UL" || child.tagName === "OL") {
      Array.from(child.children).forEach((li) => {
        if (li instanceof HTMLElement && li.tagName === "LI" && range.intersectsNode(li)) targets.push(li);
      });
    } else {
      targets.push(child);
    }
  });
  return targets;
}

/** Sets line spacing (as a CSS multiplier, e.g. 1 / 1.15 / 1.5 / 2) on the selected paragraph(s). */
export function cmdSetLineHeight(multiplier: number, editorRoot: HTMLElement) {
  const targets = getSelectedFormatTargets(editorRoot);
  targets.forEach((el) => {
    el.style.lineHeight = String(multiplier);
  });
}

/** Sets the space *after* the selected paragraph(s), in pixels. */
export function cmdSetSpaceAfter(px: number, editorRoot: HTMLElement) {
  const targets = getSelectedFormatTargets(editorRoot);
  targets.forEach((el) => {
    el.style.marginBottom = `${px}px`;
  });
}

// ─── Shapes ─────────────────────────────────────────────────────────────────
// Shapes are drawn as SVG, then rasterized to a PNG and inserted through the
// exact same path as an uploaded image — this guarantees a shape looks
// 100% identical in the editor, the PDF export, and the DOCX export, since
// by the time it's exported it *is* just an image.

export type ShapeKind = "rectangle" | "circle" | "line" | "arrow";

function shapeSvgMarkup(kind: ShapeKind, w: number, h: number, stroke: string, fill: string): string {
  const strokeW = 4;
  switch (kind) {
    case "rectangle":
      return tr("<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"{0}\" height=\"{1}\" viewBox=\"0 0 {2} {3}\"><rect x=\"{4}\" y=\"{5}\" width=\"{6}\" height=\"{7}\" rx=\"10\" fill=\"{8}\" stroke=\"{9}\" stroke-width=\"{10}\"/></svg>", w, h, w, h, strokeW, strokeW, w - strokeW * 2, h - strokeW * 2, fill, stroke, strokeW);
    case "circle":
      return tr("<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"{0}\" height=\"{1}\" viewBox=\"0 0 {2} {3}\"><ellipse cx=\"{4}\" cy=\"{5}\" rx=\"{6}\" ry=\"{7}\" fill=\"{8}\" stroke=\"{9}\" stroke-width=\"{10}\"/></svg>", w, h, w, h, w / 2, h / 2, w / 2 - strokeW, h / 2 - strokeW, fill, stroke, strokeW);
    case "line":
      return tr("<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"{0}\" height=\"{1}\" viewBox=\"0 0 {2} {3}\"><line x1=\"{4}\" y1=\"{5}\" x2=\"{6}\" y2=\"{7}\" stroke=\"{8}\" stroke-width=\"{9}\" stroke-linecap=\"round\"/></svg>", w, h, w, h, strokeW, h / 2, w - strokeW, h / 2, stroke, strokeW);
    case "arrow":
      return tr("<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"{0}\" height=\"{1}\" viewBox=\"0 0 {2} {3}\"><defs><marker id=\"gp-arrowhead\" markerWidth=\"10\" markerHeight=\"10\" refX=\"7\" refY=\"5\" orient=\"auto\"><path d=\"M0,0 L10,5 L0,10 z\" fill=\"{4}\"/></marker></defs><line x1=\"{5}\" y1=\"{6}\" x2=\"{7}\" y2=\"{8}\" stroke=\"{9}\" stroke-width=\"{10}\" stroke-linecap=\"round\" marker-end=\"url(#gp-arrowhead)\"/></svg>", w, h, w, h, stroke, strokeW, h / 2, w - 16, h / 2, stroke, strokeW);
  }
}

async function rasterizeSvg(svgMarkup: string, w: number, h: number): Promise<string> {
  const svgDataUrl = `data:image/svg+xml;base64,${btoa(unescape(encodeURIComponent(svgMarkup)))}`;
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error(tr("Gagal membuat bentuk.")));
    el.src = svgDataUrl;
  });
  const dpr = 2; // render at 2x so shape edges stay crisp when resized later
  const canvas = document.createElement("canvas");
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error(tr("Canvas 2D context tidak tersedia."));
  ctx.scale(dpr, dpr);
  ctx.drawImage(img, 0, 0, w, h);
  return canvas.toDataURL("image/png");
}

/** Draws the given shape and inserts it at the cursor, same as inserting an uploaded image. */
export async function cmdInsertShape(kind: ShapeKind, options?: { stroke?: string; fill?: string }): Promise<void> {
  const stroke = options?.stroke ?? "#4f46e5";
  const fill = options?.fill ?? "transparent";
  const w = kind === "circle" ? 200 : 260;
  const h = kind === "line" || kind === "arrow" ? 50 : kind === "circle" ? 200 : 150;
  const svg = shapeSvgMarkup(kind, w, h, stroke, fill);
  const dataUrl = await rasterizeSvg(svg, w, h);
  // rasterizeSvg renders at 2x pixel density for crisp edges — pass the
  // *intended* CSS display size explicitly so the shape doesn't show up
  // (and export) twice as large as designed.
  cmdInsertImage(dataUrl, { width: w, height: h });
}

// ─── Image alignment / positioning ─────────────────────────────────────────

export type ImageAlignValue = "left" | "center" | "right" | "float-left" | "float-right";

/** Applies an alignment/position to a specific inserted <img>, matching what parseEditor.ts reads back on export. */
export function cmdSetImageAlign(img: HTMLImageElement, align: ImageAlignValue) {
  img.setAttribute("data-align", align);
  img.style.float = "";
  img.style.display = "";
  img.style.marginLeft = "";
  img.style.marginRight = "";
  img.style.margin = "";
  switch (align) {
    case "center":
      img.style.display = "block";
      img.style.marginLeft = "auto";
      img.style.marginRight = "auto";
      break;
    case "left":
      img.style.display = "block";
      img.style.marginRight = "auto";
      break;
    case "right":
      img.style.display = "block";
      img.style.marginLeft = "auto";
      break;
    case "float-left":
      img.style.float = "left";
      img.style.margin = "4px 16px 8px 0";
      break;
    case "float-right":
      img.style.float = "right";
      img.style.margin = "4px 0 8px 16px";
      break;
  }
}

/** Removes an image node from the editor entirely. */
export function cmdDeleteImage(img: HTMLImageElement) {
  img.remove();
}

/** Sets rotation (in degrees) on an image/shape, both for live preview and for parseEditor.ts to bake into the export. */
export function cmdSetImageRotation(img: HTMLImageElement, degrees: number) {
  const normalized = ((degrees % 360) + 360) % 360;
  img.setAttribute("data-rotate", String(normalized));
  img.style.transform = normalized ? `rotate(${normalized}deg)` : "";
}

// ─── Gaya paragraf (Normal / Judul 1–4 / Kutipan) ───────────────────────────
export type BlockStyle = "p" | "h1" | "h2" | "h3" | "h4" | "quote";

const STYLE_TAG: Record<BlockStyle, string> = { p: "P", h1: "H1", h2: "H2", h3: "H3", h4: "H4", quote: "BLOCKQUOTE" };

/** Mengubah paragraf terpilih menjadi Normal / Judul / Kutipan. Perataan, spasi, dan indentasi dipertahankan. */
export function cmdSetBlockStyle(style: BlockStyle, editorRoot: HTMLElement) {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return;
  const range = sel.getRangeAt(0);
  const targets: HTMLElement[] = [];
  Array.from(editorRoot.children).forEach((child) => {
    if (!(child instanceof HTMLElement) || !range.intersectsNode(child)) return;
    if (["P", "DIV", "H1", "H2", "H3", "H4", "H5", "H6", "BLOCKQUOTE"].includes(child.tagName) && !child.hasAttribute("data-pagebreak") && !child.hasAttribute("data-autobreak")) targets.push(child);
  });
  if (!targets.length) return;
  let last: HTMLElement | null = null;
  targets.forEach((el) => {
    const want = STYLE_TAG[style];
    if (el.tagName === want) {
      last = el;
      return;
    }
    const next = document.createElement(want.toLowerCase());
    next.innerHTML = el.innerHTML || "<br>";
    if (el.style.textAlign) next.style.textAlign = el.style.textAlign;
    if (el.style.lineHeight) next.style.lineHeight = el.style.lineHeight;
    if (el.style.marginBottom) next.style.marginBottom = el.style.marginBottom;
    if (el.style.marginLeft) next.style.marginLeft = el.style.marginLeft;
    el.replaceWith(next);
    last = next;
  });
  if (last) placeCaretAtEnd(last);
}

/** Gaya blok di posisi kursor (untuk menampilkan nilai dropdown). */
export function currentBlockStyle(editorRoot: HTMLElement): BlockStyle | "other" {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return "p";
  let node: Node | null = sel.anchorNode;
  while (node && node.parentNode !== editorRoot) node = node.parentNode;
  if (!node || !(node instanceof HTMLElement)) return "p";
  switch (node.tagName) {
    case "H1": return "h1";
    case "H2": return "h2";
    case "H3": return "h3";
    case "H4": return "h4";
    case "BLOCKQUOTE": return "quote";
    case "P": case "DIV": return "p";
    default: return "other";
  }
}

// ─── Indentasi ──────────────────────────────────────────────────────────────
const INDENT_STEP = 36;

/** Menambah/mengurangi indentasi: butir daftar → naik/turun tingkat; paragraf → margin kiri. */
export function cmdIndentBlocks(dir: 1 | -1, editorRoot: HTMLElement) {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) return;
  const range = sel.getRangeAt(0);
  Array.from(editorRoot.children).forEach((child) => {
    if (!(child instanceof HTMLElement) || !range.intersectsNode(child)) return;
    if (child.tagName === "UL" || child.tagName === "OL") {
      const lis = Array.from(child.querySelectorAll("li")).filter((li) => range.intersectsNode(li)) as HTMLElement[];
      // pindahkan dari belakang agar urutan tetap benar
      (dir === 1 ? lis : [...lis].reverse()).forEach((li) => {
        const list = li.parentElement as HTMLElement;
        if (dir === 1) {
          const prev = li.previousElementSibling as HTMLElement | null;
          if (!prev || prev.tagName !== "LI") return;
          let sub = Array.from(prev.children).find((c) => c.tagName === list.tagName && c.parentElement === prev) as HTMLElement | undefined;
          if (!sub) {
            sub = document.createElement(list.tagName.toLowerCase());
            prev.appendChild(sub);
          }
          sub.appendChild(li);
        } else {
          const parentLi = list.parentElement;
          if (!parentLi || parentLi.tagName !== "LI") return;
          // butir sesudahnya ikut menjadi anak butir ini
          const after: Element[] = [];
          let n = li.nextElementSibling;
          while (n) { after.push(n); n = n.nextElementSibling; }
          if (after.length) {
            const sub = document.createElement(list.tagName.toLowerCase());
            after.forEach((a) => sub.appendChild(a));
            li.appendChild(sub);
          }
          parentLi.after(li);
          if (!list.children.length) list.remove();
        }
      });
      return;
    }
    if (child.tagName === "TABLE" || child.hasAttribute("data-pagebreak") || child.hasAttribute("data-autobreak") || child.tagName === "HR") return;
    const cur = parseInt(child.style.marginLeft || "0", 10) || 0;
    const next = Math.max(0, Math.min(360, cur + dir * INDENT_STEP));
    if (next) child.style.marginLeft = `${next}px`;
    else child.style.removeProperty("margin-left");
  });
}

// ─── Garis pemisah & pemisah halaman ────────────────────────────────────────
function topBlockAtCaret(editorRoot: HTMLElement): HTMLElement | null {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0 || !editorRoot.contains(sel.anchorNode)) return null;
  let node: Node | null = sel.anchorNode;
  while (node && node.parentNode !== editorRoot) node = node.parentNode;
  return node instanceof HTMLElement ? node : null;
}

function insertBlockAfterCaret(editorRoot: HTMLElement, el: HTMLElement) {
  const top = topBlockAtCaret(editorRoot);
  const isEmptyPara = !!top && (top.tagName === "P" || top.tagName === "DIV") && !(top.textContent || "").trim() && !top.querySelector("img");
  if (top && isEmptyPara) top.replaceWith(el);
  else if (top) top.after(el);
  else editorRoot.appendChild(el);
  // pastikan ada paragraf setelahnya untuk melanjutkan mengetik
  let after = el.nextElementSibling as HTMLElement | null;
  if (!after || ["TABLE", "HR"].includes(after.tagName) || after.hasAttribute("data-pagebreak")) {
    const p = document.createElement("p");
    p.innerHTML = "<br>";
    el.after(p);
    after = p;
  }
  return after;
}

export function cmdInsertHr(editorRoot: HTMLElement) {
  const hr = document.createElement("hr");
  hr.style.cssText = "border:0;border-top:1px solid #94a3b8;margin:12px 0;";
  const after = insertBlockAfterCaret(editorRoot, hr);
  if (after) placeCaretAtEnd(after);
}

export function cmdInsertPageBreak(editorRoot: HTMLElement, label: string) {
  const div = document.createElement("div");
  div.setAttribute("data-pagebreak", "1");
  div.setAttribute("contenteditable", "false");
  div.className = "gp-pagebreak";
  div.setAttribute("data-label", label);
  const after = insertBlockAfterCaret(editorRoot, div);
  if (after) placeCaretAtEnd(after);
}

// ─── Tabel ──────────────────────────────────────────────────────────────────
const CELL_STYLE = "border:1px solid #94a3b8;padding:6.67px;vertical-align:top;min-width:48px;";

function makeCell(header: boolean): HTMLElement {
  const td = document.createElement(header ? "th" : "td");
  td.style.cssText = CELL_STYLE + (header ? "background-color:#f1f5f9;font-weight:700;text-align:left;" : "");
  td.innerHTML = "<br>";
  return td;
}

export function cmdInsertTable(editorRoot: HTMLElement, rows: number, cols: number, headerRow: boolean) {
  const r = Math.max(1, Math.min(50, Math.floor(rows)));
  const c = Math.max(1, Math.min(12, Math.floor(cols)));
  const table = document.createElement("table");
  table.style.cssText = "border-collapse:collapse;width:100%;table-layout:fixed;margin:8px 0;";
  const tbody = document.createElement("tbody");
  for (let i = 0; i < r; i++) {
    const tr = document.createElement("tr");
    for (let j = 0; j < c; j++) tr.appendChild(makeCell(headerRow && i === 0));
    tbody.appendChild(tr);
  }
  table.appendChild(tbody);
  insertBlockAfterCaret(editorRoot, table);
  const first = table.querySelector("td,th") as HTMLElement | null;
  if (first) placeCaretAtEnd(first);
}

export interface TableCtx {
  table: HTMLTableElement;
  row: HTMLTableRowElement;
  cell: HTMLTableCellElement;
}

export function tableContext(editorRoot: HTMLElement): TableCtx | null {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0 || !editorRoot.contains(sel.anchorNode)) return null;
  let node: Node | null = sel.anchorNode;
  let cell: HTMLTableCellElement | null = null;
  while (node && node !== editorRoot) {
    if (node instanceof HTMLElement && (node.tagName === "TD" || node.tagName === "TH") && !cell) cell = node as HTMLTableCellElement;
    if (node instanceof HTMLElement && node.tagName === "TABLE" && cell) {
      return { table: node as HTMLTableElement, row: cell.parentElement as HTMLTableRowElement, cell };
    }
    node = node.parentNode;
  }
  return null;
}

export type TableOp = "rowAbove" | "rowBelow" | "colLeft" | "colRight" | "delRow" | "delCol" | "delTable" | "toggleHeader" | "mergeRight" | "split" | "equalCols";

/** Operasi tabel pada sel di posisi kursor. Mengembalikan pesan galat (kode) bila tidak bisa dilakukan, atau null bila sukses. */
export function cmdTableOp(op: TableOp, editorRoot: HTMLElement): "no-table" | "merged" | "last" | "no-neighbor" | null {
  const ctx = tableContext(editorRoot);
  if (!ctx) return "no-table";
  const { table, row, cell } = ctx;
  const rows = Array.from(table.rows);
  const hasSpans = rows.some((r) => Array.from(r.cells).some((c) => c.colSpan > 1 || c.rowSpan > 1));
  const colIdx = Array.from(row.cells).indexOf(cell);

  if (op === "delTable") {
    const next = table.nextElementSibling as HTMLElement | null;
    const prev = table.previousElementSibling as HTMLElement | null;
    table.remove();
    if (!editorRoot.children.length) editorRoot.innerHTML = "<p><br></p>";
    else if (next) placeCaretAtEnd(next);
    else if (prev) placeCaretAtEnd(prev);
    return null;
  }
  if (op === "toggleHeader") {
    const first = table.rows[0];
    const isHeader = Array.from(first.cells).every((c) => c.tagName === "TH");
    Array.from(first.cells).forEach((c) => {
      const n = document.createElement(isHeader ? "td" : "th");
      n.setAttribute("style", c.getAttribute("style") || "");
      if (isHeader) {
        n.style.removeProperty("font-weight");
        if (n.style.backgroundColor === "rgb(241, 245, 249)") n.style.removeProperty("background-color");
      } else {
        n.style.fontWeight = "700";
        if (!n.style.backgroundColor) n.style.backgroundColor = "#f1f5f9";
      }
      n.innerHTML = c.innerHTML;
      if (c.colSpan > 1) n.colSpan = c.colSpan;
      c.replaceWith(n);
    });
    return null;
  }
  if (op === "equalCols") {
    table.querySelectorAll("col,colgroup").forEach((c) => c.remove());
    Array.from(table.rows).forEach((r) => Array.from(r.cells).forEach((c) => c.style.removeProperty("width")));
    return null;
  }
  if (op === "mergeRight") {
    const next = cell.nextElementSibling as HTMLTableCellElement | null;
    if (!next) return "no-neighbor";
    const keep = (next.textContent || "").trim() || next.querySelector("img") ? next.innerHTML : "";
    if (keep) cell.innerHTML = ((cell.textContent || "").trim() ? cell.innerHTML + " " : "") + keep;
    cell.colSpan = cell.colSpan + next.colSpan;
    next.remove();
    return null;
  }
  if (op === "split") {
    if (cell.colSpan <= 1) return null;
    const extra = cell.colSpan - 1;
    cell.colSpan = 1;
    cell.removeAttribute("colspan");
    for (let i = 0; i < extra; i++) cell.after(makeCell(false));
    return null;
  }
  if (op === "rowAbove" || op === "rowBelow") {
    const nr = document.createElement("tr");
    const count = Array.from(row.cells).reduce((a, c) => a + c.colSpan, 0);
    for (let i = 0; i < count; i++) nr.appendChild(makeCell(false));
    if (op === "rowAbove") row.before(nr);
    else row.after(nr);
    return null;
  }
  if (op === "delRow") {
    if (rows.length <= 1) {
      table.remove();
      if (!editorRoot.children.length) editorRoot.innerHTML = "<p><br></p>";
      return null;
    }
    row.remove();
    return null;
  }
  // operasi kolom: butuh tabel tanpa sel gabungan agar indeks kolom konsisten
  if (hasSpans) return "merged";
  if (op === "colLeft" || op === "colRight") {
    rows.forEach((r, ri) => {
      const ref = r.cells[colIdx];
      const nc = makeCell(r.cells[0]?.tagName === "TH" && ri === 0);
      if (ref) (op === "colLeft" ? ref.before(nc) : ref.after(nc));
      else r.appendChild(nc);
    });
    return null;
  }
  if (op === "delCol") {
    if (row.cells.length <= 1) {
      table.remove();
      if (!editorRoot.children.length) editorRoot.innerHTML = "<p><br></p>";
      return null;
    }
    rows.forEach((r) => r.cells[colIdx]?.remove());
    return null;
  }
  return null;
}

export function cmdSetCellBackground(editorRoot: HTMLElement, color: string | null) {
  const ctx = tableContext(editorRoot);
  if (!ctx) return;
  if (color) ctx.cell.style.backgroundColor = color;
  else ctx.cell.style.removeProperty("background-color");
}
