// Pembaca buku kerja .xlsx untuk Sheet Studio: semua sheet, posisi sel yang tepat (baris kosong tidak menggeser),
// rumus asli (termasuk rumus bersama), tanggal, persen, gaya dasar (tebal/miring/warna/isi/rata/garis), lebar kolom, panel beku.
import JSZip from "jszip";
import { shiftFormula, parseCellAddr } from "./formulaEngine";
import { cellKey, createEmptySheet, type CellFormat, type SheetData } from "./sheetModel";
import { tr } from "@/i18n";

const NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
const REL_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const parse = (x: string) => new DOMParser().parseFromString(x, "application/xml");
const els = (p: Element | Document, n: string) => Array.from(p.getElementsByTagNameNS(NS, n));
const child = (p: Element | null | undefined, n: string): Element | null => {
  if (!p) return null;
  for (const c of Array.from(p.children)) if (c.localName === n) return c;
  return null;
};
const argbToHex = (v: string | null | undefined): string | undefined => (v && /^[0-9a-f]{8}$/i.test(v) ? `#${v.slice(2).toLowerCase()}` : v && /^[0-9a-f]{6}$/i.test(v) ? `#${v.toLowerCase()}` : undefined);

const DATE_IDS = new Set([14, 15, 16, 17, 22, 45, 46, 47]);
function serialToIso(n: number): string {
  const d = new Date(Date.UTC(1899, 11, 30) + Math.round(n) * 86400000);
  return `${String(d.getUTCFullYear()).padStart(4, "0")}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

export async function readXlsxWorkbook(file: File): Promise<SheetData[]> {
  const zip = await JSZip.loadAsync(file);
  const wbXml = await zip.file("xl/workbook.xml")?.async("text");
  if (!wbXml) throw new Error(tr("Bukan file .xlsx yang valid atau sheet tidak ditemukan."));
  const wb = parse(wbXml);
  const relsXml = await zip.file("xl/_rels/workbook.xml.rels")?.async("text");
  const rels = new Map<string, string>();
  if (relsXml) Array.from(parse(relsXml).getElementsByTagName("Relationship")).forEach((r) => rels.set(r.getAttribute("Id") || "", r.getAttribute("Target") || ""));

  const sst: string[] = [];
  const sstXml = await zip.file("xl/sharedStrings.xml")?.async("text");
  if (sstXml) els(parse(sstXml), "si").forEach((si) => sst.push(Array.from(si.getElementsByTagNameNS(NS, "t")).map((t) => t.textContent || "").join("")));

  // gaya
  interface Xf { numFmtId: number; fmt: CellFormat }
  const xfs: Xf[] = [];
  const stXml = await zip.file("xl/styles.xml")?.async("text");
  const customDate = new Set<number>();
  if (stXml) {
    const st = parse(stXml);
    els(st, "numFmt").forEach((n) => { if (/[dmy]/i.test((n.getAttribute("formatCode") || "").replace(/"[^"]*"|\[[^\]]*\]/g, "")) && !/[#0]/.test(n.getAttribute("formatCode") || "")) customDate.add(parseInt(n.getAttribute("numFmtId") || "0", 10)); });
    const fonts = els(child(st.documentElement, "fonts") ?? st.documentElement, "font").filter((f) => f.parentElement?.localName === "fonts");
    const fills = els(child(st.documentElement, "fills") ?? st.documentElement, "fill").filter((f) => f.parentElement?.localName === "fills");
    const borders = els(child(st.documentElement, "borders") ?? st.documentElement, "border").filter((f) => f.parentElement?.localName === "borders");
    const xfEls = Array.from(child(st.documentElement, "cellXfs")?.children ?? []);
    xfEls.forEach((x) => {
      const fmt: CellFormat = {};
      const font = fonts[parseInt(x.getAttribute("fontId") || "0", 10)];
      if (font) {
        if (child(font, "b")) fmt.bold = true;
        if (child(font, "i")) fmt.italic = true;
        if (child(font, "u")) fmt.underline = true;
        const col = argbToHex(child(font, "color")?.getAttribute("rgb"));
        if (col && col !== "#000000") fmt.color = col;
      }
      const fill = fills[parseInt(x.getAttribute("fillId") || "0", 10)];
      const pf = child(fill, "patternFill");
      if (pf?.getAttribute("patternType") === "solid") {
        const bg = argbToHex(child(pf, "fgColor")?.getAttribute("rgb"));
        if (bg && bg !== "#ffffff") fmt.bg = bg;
      }
      const al = child(x, "alignment")?.getAttribute("horizontal");
      if (al === "center" || al === "right") fmt.align = al;
      const bd = borders[parseInt(x.getAttribute("borderId") || "0", 10)];
      if (bd) {
        const on = (t: string) => !!child(bd, t)?.getAttribute("style");
        const b = { t: on("top"), r: on("right"), b: on("bottom"), l: on("left") };
        if (b.t || b.r || b.b || b.l) fmt.borders = { ...(b.t ? { t: true } : {}), ...(b.r ? { r: true } : {}), ...(b.b ? { b: true } : {}), ...(b.l ? { l: true } : {}) };
      }
      const id = parseInt(x.getAttribute("numFmtId") || "0", 10);
      if (id === 1 || id === 3) fmt.numberFormat = "integer";
      else if (id === 2 || id === 4) fmt.numberFormat = "number";
      else if (id === 9 || id === 10) fmt.numberFormat = "percent";
      else if (DATE_IDS.has(id) || customDate.has(id)) fmt.numberFormat = "date";
      xfs.push({ numFmtId: id, fmt });
    });
  }

  const sheets: SheetData[] = [];
  const sheetEls = els(wb, "sheet");
  const usedNames = new Set<string>();
  for (let si = 0; si < sheetEls.length; si++) {
    const se = sheetEls[si];
    const rid = se.getAttributeNS(REL_NS, "id") || se.getAttribute("r:id") || "";
    const target = rels.get(rid) || `worksheets/sheet${si + 1}.xml`;
    const path = target.startsWith("/") ? target.slice(1) : `xl/${target}`.replace("xl/xl/", "xl/");
    const f = zip.file(path);
    if (!f) continue;
    let name = (se.getAttribute("name") || `Sheet${si + 1}`).slice(0, 31);
    while (usedNames.has(name.toLowerCase())) name += "_";
    usedNames.add(name.toLowerCase());
    const sh = createEmptySheet(name);
    const doc = parse(await f.async("text"));
    const shared = new Map<string, { col: number; row: number; formula: string }>();
    let maxR = 0, maxC = 0;
    for (const c of els(doc, "c")) {
      const addr = parseCellAddr(c.getAttribute("r") || "");
      if (!addr) continue;
      maxR = Math.max(maxR, addr.row + 1);
      maxC = Math.max(maxC, addr.col + 1);
      const t = c.getAttribute("t");
      const v = child(c, "v")?.textContent ?? "";
      const fEl = child(c, "f");
      const xf = xfs[parseInt(c.getAttribute("s") || "0", 10)];
      let raw = "";
      if (fEl) {
        let ftxt = fEl.textContent || "";
        const si2 = fEl.getAttribute("si");
        if (fEl.getAttribute("t") === "shared" && si2 !== null) {
          if (ftxt) shared.set(si2, { col: addr.col, row: addr.row, formula: ftxt });
          else { const m = shared.get(si2); if (m) ftxt = shiftFormula("=" + m.formula, addr.row - m.row, addr.col - m.col).slice(1); }
        }
        raw = ftxt ? "=" + ftxt : v;
      } else if (t === "s") raw = sst[parseInt(v, 10)] ?? "";
      else if (t === "inlineStr") raw = c.getElementsByTagNameNS(NS, "is")[0]?.textContent || "";
      else if (t === "b") raw = v === "1" ? "TRUE" : "FALSE";
      else if (t === "e") raw = v;
      else if (xf?.fmt.numberFormat === "date" && v !== "" && !Number.isNaN(Number(v))) raw = serialToIso(Number(v));
      else raw = v;
      const fmt = xf && Object.keys(xf.fmt).length ? xf.fmt : undefined;
      if (raw !== "" || (fmt && (fmt.bg || fmt.borders))) sh.cells[cellKey(addr)] = { raw, ...(fmt ? { format: fmt } : {}) };
    }
    const cols = els(doc, "col");
    if (cols.length) {
      sh.colWidths = {};
      cols.forEach((c) => {
        const w = parseFloat(c.getAttribute("width") || "0");
        const lo = parseInt(c.getAttribute("min") || "0", 10) - 1, hi = Math.min(parseInt(c.getAttribute("max") || "0", 10) - 1, lo + 200);
        if (w > 0) for (let k = lo; k <= hi; k++) sh.colWidths![k] = Math.round(w * 7);
        maxC = Math.max(maxC, Math.min(hi + 1, 200));
      });
    }
    const merges = els(doc, "mergeCell").map((m) => {
      const a = (m.getAttribute("ref") || "").split(":");
      const p = parseCellAddr(a[0]), q = parseCellAddr(a[1] ?? a[0]);
      return p && q ? { r1: Math.min(p.row, q.row), c1: Math.min(p.col, q.col), r2: Math.max(p.row, q.row), c2: Math.max(p.col, q.col) } : null;
    }).filter((m): m is { r1: number; c1: number; r2: number; c2: number } => !!m && (m.r2 > m.r1 || m.c2 > m.c1));
    if (merges.length) sh.merges = merges;
    const pane = els(doc, "pane")[0];
    if (pane?.getAttribute("state") === "frozen") {
      if (parseInt(pane.getAttribute("ySplit") || "0", 10) >= 1) sh.frozenRow = true;
      if (parseInt(pane.getAttribute("xSplit") || "0", 10) >= 1) sh.frozenCol = true;
    }
    sh.rowCount = Math.min(50000, Math.max(sh.rowCount, maxR + 5));
    sh.colCount = Math.min(200, Math.max(sh.colCount, maxC + 1));
    sheets.push(sh);
  }
  if (!sheets.length) throw new Error(tr("Bukan file .xlsx yang valid atau sheet tidak ditemukan."));
  return sheets;
}
