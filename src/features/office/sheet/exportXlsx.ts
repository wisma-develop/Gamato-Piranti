// ─── Sheet Studio — Full-fidelity .xlsx writer ─────────────────────────────
// Unlike the minimal `gridToXlsxBlob` helper in `src/lib/xlsxWriter.ts` (used
// by the PDF↔Excel converters, which only needs plain text cells), Sheet
// Studio needs numbers to stay numeric, formulas to round-trip as real Excel
// formulas (with a cached value so they render before Excel recalculates),
// and basic cell styling (bold/italic/underline/background/text color/
// number format) to survive the export. This is a separate module so the
// existing PDF↔Excel converters are completely untouched.
import JSZip from "jszip";
import { isErrorValue, type EvalResult } from "./formulaEngine";
import { computeSheet, type CellFormat, type CondRule, type SheetData } from "./sheetModel";
import { normRange, rangeToLabel } from "./condFormat";
import { colIndexToLabel } from "./formulaEngine";
import { tr } from "@/i18n";

function escapeXml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}

function colIndexToLetters(index: number): string {
  let n = index + 1;
  let letters = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters;
}

function hexToArgb(hex?: string): string | null {
  if (!hex) return null;
  const m = /^#?([0-9a-fA-F]{6})$/.exec(hex);
  if (!m) return null;
  return `FF${m[1].toUpperCase()}`;
}

const NUMFMT_ID: Record<NonNullable<CellFormat["numberFormat"]>, number> = {
  general: 0,
  integer: 1, // built-in "0"
  number: 2, // built-in "0.00"
  percent: 10, // built-in "0.00%"
  currency: 164, // custom, declared below
  date: 14, // built-in tanggal
};

const ISO_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;
function isoToSerial(v: string): number | null {
  const m = ISO_DAY.exec(v.trim());
  if (!m) return null;
  const t = Date.UTC(+m[1], +m[2] - 1, +m[3]);
  return Number.isNaN(t) ? null : (t - Date.UTC(1899, 11, 30)) / 86400000;
}

/** Format efektif sel: nilai tanggal ISO otomatis diberi format tanggal agar tampil benar di Excel. */
function effectiveFormat(fmt: CellFormat | undefined, value: EvalResult): CellFormat | undefined {
  if (typeof value === "string" && ISO_DAY.test(value.trim()) && !fmt?.numberFormat) return { ...fmt, numberFormat: "date" };
  return fmt;
}

const styleKeyOf = (fmt?: CellFormat) => (fmt ? JSON.stringify([fmt.bold, fmt.italic, fmt.underline, fmt.align, fmt.numberFormat, fmt.decimals, fmt.bg, fmt.color, fmt.borders?.t, fmt.borders?.r, fmt.borders?.b, fmt.borders?.l]) : "__default__");

interface StyleEntry {
  key: string;
  format?: CellFormat;
}

/** Tabel gaya bersama untuk semua sheet dalam buku kerja. */
function collectStyles(sheets: SheetData[], values: Record<string, EvalResult>[]): { keyToIndex: Map<string, number>; entries: StyleEntry[] } {
  const keyToIndex = new Map<string, number>();
  const entries: StyleEntry[] = [{ key: "__default__" }];
  keyToIndex.set("__default__", 0);
  sheets.forEach((sheet, si) => {
    for (const [k, cell] of Object.entries(sheet.cells)) {
      const fmt = effectiveFormat(cell.format, values[si][k] ?? null);
      if (!fmt || (cell.raw === "" && !fmt.bg && !fmt.borders)) continue;
      const key = styleKeyOf(fmt);
      if (!keyToIndex.has(key)) {
        keyToIndex.set(key, entries.length);
        entries.push({ key, format: fmt });
      }
    }
  });
  return { keyToIndex, entries };
}

function buildStylesXml(entries: StyleEntry[], dxfs: string[] = []): string {
  const fontKeyToIndex = new Map<string, number>();
  const fonts: string[] = [tr("<font><sz val=\"10\"/><name val=\"Calibri\"/></font>")];
  fontKeyToIndex.set("__default__", 0);
  const fillKeyToIndex = new Map<string, number>();
  const fills: string[] = [tr("<fill><patternFill patternType=\"none\"/></fill>"), tr("<fill><patternFill patternType=\"gray125\"/></fill>")];
  const borderKeyToIndex = new Map<string, number>();
  const borders: string[] = ["<border><left/><right/><top/><bottom/><diagonal/></border>"];
  const cellXfs: string[] = [`<xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>`];

  for (const entry of entries.slice(1)) {
    const fmt = entry.format!;
    const fontKey = JSON.stringify([fmt.bold, fmt.italic, fmt.underline, fmt.color]);
    let fontId = fontKeyToIndex.get(fontKey);
    if (fontId === undefined) {
      const argb = hexToArgb(fmt.color);
      const parts = [`<sz val="10"/>`];
      if (fmt.bold) parts.push(`<b/>`);
      if (fmt.italic) parts.push(`<i/>`);
      if (fmt.underline) parts.push(`<u/>`);
      if (argb) parts.push(`<color rgb="${argb}"/>`);
      parts.push(`<name val="Calibri"/>`);
      fontId = fonts.length;
      fonts.push(`<font>${parts.join("")}</font>`);
      fontKeyToIndex.set(fontKey, fontId);
    }
    let fillId = 0;
    const bgArgb = hexToArgb(fmt.bg);
    if (bgArgb) {
      const existing = fillKeyToIndex.get(bgArgb);
      if (existing !== undefined) fillId = existing;
      else {
        fillId = fills.length;
        fills.push(`<fill><patternFill patternType="solid"><fgColor rgb="${bgArgb}"/><bgColor indexed="64"/></patternFill></fill>`);
        fillKeyToIndex.set(bgArgb, fillId);
      }
    }
    let borderId = 0;
    const b = fmt.borders;
    if (b && (b.t || b.r || b.b || b.l)) {
      const bk = `${b.l ? 1 : 0}${b.r ? 1 : 0}${b.t ? 1 : 0}${b.b ? 1 : 0}`;
      const ex = borderKeyToIndex.get(bk);
      if (ex !== undefined) borderId = ex;
      else {
        const side = (tag: string, on?: boolean) => (on ? `<${tag} style="thin"><color rgb="FF334155"/></${tag}>` : `<${tag}/>`);
        borderId = borders.length;
        borders.push(`<border>${side("left", b.l)}${side("right", b.r)}${side("top", b.t)}${side("bottom", b.b)}<diagonal/></border>`);
        borderKeyToIndex.set(bk, borderId);
      }
    }
    const numFmtId = fmt.numberFormat ? NUMFMT_ID[fmt.numberFormat] : 0;
    const align = fmt.align && fmt.align !== "left" ? ` applyAlignment="1"` : "";
    const alignTag = fmt.align && fmt.align !== "left" ? `<alignment horizontal="${fmt.align}"/>` : "";
    cellXfs.push(`<xf numFmtId="${numFmtId}" fontId="${fontId}" fillId="${fillId}" borderId="${borderId}" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyNumberFormat="1"${align}>${alignTag}</xf>`);
  }

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<numFmts count="1"><numFmt numFmtId="164" formatCode="&quot;Rp&quot;#,##0"/></numFmts>
<fonts count="${fonts.length}">${fonts.join("")}</fonts>
<fills count="${fills.length}">${fills.join("")}</fills>
<borders count="${borders.length}">${borders.join("")}</borders>
<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
<cellXfs count="${cellXfs.length}">${cellXfs.join("")}</cellXfs>
<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>
<dxfs count="${dxfs.length}">${dxfs.join("")}</dxfs>
</styleSheet>`;
}

/** Rumus Excel memakai "," sebagai pemisah argumen — ";" (diterima editor) diubah di luar teks literal. */
function excelFormula(body: string): string {
  return body
    .split(/("(?:[^"]|"")*")/)
    .map((seg, i) => (i % 2 ? seg : seg.replace(/;/g, ",")))
    .join("");
}

function safeSheetNames(sheets: SheetData[]): string[] {
  const used = new Set<string>();
  return sheets.map((sh, i) => {
    let name = (sh.name || `Sheet${i + 1}`).replace(/[\[\]*?:/\\]/g, "").slice(0, 31) || `Sheet${i + 1}`;
    const base = name;
    let n = 2;
    while (used.has(name.toLowerCase())) name = `${base.slice(0, 28)} ${n++}`;
    used.add(name.toLowerCase());
    return name;
  });
}

const argb = (hex?: string) => (hex && /^#?[0-9a-f]{6}$/i.test(hex) ? `FF${hex.replace("#", "").toUpperCase()}` : undefined);

function dxfXml(style: NonNullable<CondRule["style"]>): string {
  const font = style.bold || style.color ? `<font>${style.bold ? "<b/>" : ""}${argb(style.color) ? `<color rgb="${argb(style.color)}"/>` : ""}</font>` : "";
  const fill = argb(style.bg) ? `<fill><patternFill patternType="solid"><fgColor rgb="${argb(style.bg)}"/><bgColor rgb="${argb(style.bg)}"/></patternFill></fill>` : "";
  return `<dxf>${font}${fill}</dxf>`;
}

const CF_OP: Record<string, string> = { gt: "greaterThan", gte: "greaterThanOrEqual", lt: "lessThan", lte: "lessThanOrEqual", eq: "equal", neq: "notEqual", between: "between" };
const cfVal = (v?: string) => (v !== undefined && v.trim() !== "" && !Number.isNaN(Number(v)) ? v.trim() : `"${(v ?? "").replace(/"/g, '""')}"`);

/** Aturan format bersyarat → <conditionalFormatting>; kembalikan juga dxf yang dibutuhkan. */
function condXml(sheet: SheetData, dxfs: string[], prio: { n: number }): string {
  return (sheet.condRules ?? [])
    .map((r) => {
      const rg = normRange(r.range);
      const sq = rangeToLabel(rg, colIndexToLabel);
      const tl = `${colIndexToLabel(rg.c1)}${rg.r1 + 1}`;
      const p = prio.n++;
      let dxfId = "";
      if (r.style) { dxfs.push(dxfXml(r.style)); dxfId = ` dxfId="${dxfs.length - 1}"`; }
      let rule = "";
      if (CF_OP[r.kind]) rule = `<cfRule type="cellIs"${dxfId} priority="${p}" operator="${CF_OP[r.kind]}"><formula>${escapeXml(cfVal(r.v1))}</formula>${r.kind === "between" ? `<formula>${escapeXml(cfVal(r.v2))}</formula>` : ""}</cfRule>`;
      else if (r.kind === "textContains") rule = `<cfRule type="containsText"${dxfId} priority="${p}" operator="containsText" text="${escapeXml(r.v1 ?? "")}"><formula>NOT(ISERROR(SEARCH(${escapeXml(cfVal(r.v1))},${tl})))</formula></cfRule>`;
      else if (r.kind === "textBegins") rule = `<cfRule type="beginsWith"${dxfId} priority="${p}" operator="beginsWith" text="${escapeXml(r.v1 ?? "")}"><formula>LEFT(${tl},${(r.v1 ?? "").length})=${escapeXml(cfVal(r.v1))}</formula></cfRule>`;
      else if (r.kind === "empty") rule = `<cfRule type="containsBlanks"${dxfId} priority="${p}"><formula>LEN(TRIM(${tl}))=0</formula></cfRule>`;
      else if (r.kind === "notEmpty") rule = `<cfRule type="notContainsBlanks"${dxfId} priority="${p}"><formula>LEN(TRIM(${tl}))&gt;0</formula></cfRule>`;
      else if (r.kind === "duplicate") rule = `<cfRule type="duplicateValues"${dxfId} priority="${p}"/>`;
      else if (r.kind === "top" || r.kind === "bottom") rule = `<cfRule type="top10"${dxfId} priority="${p}" rank="${Math.max(1, Math.floor(Number(r.v1) || 10))}"${r.kind === "bottom" ? ' bottom="1"' : ""}/>`;
      else if (r.kind === "aboveAvg" || r.kind === "belowAvg") rule = `<cfRule type="aboveAverage"${dxfId} priority="${p}"${r.kind === "belowAvg" ? ' aboveAverage="0"' : ""}/>`;
      else if (r.kind === "colorScale") {
        const c = r.colors ?? { c1: "#ffffff", c3: "#34d399" };
        rule = c.c2
          ? `<cfRule type="colorScale" priority="${p}"><colorScale><cfvo type="min"/><cfvo type="percentile" val="50"/><cfvo type="max"/><color rgb="${argb(c.c1)}"/><color rgb="${argb(c.c2)}"/><color rgb="${argb(c.c3 ?? c.c2)}"/></colorScale></cfRule>`
          : `<cfRule type="colorScale" priority="${p}"><colorScale><cfvo type="min"/><cfvo type="max"/><color rgb="${argb(c.c1)}"/><color rgb="${argb(c.c3 ?? c.c1)}"/></colorScale></cfRule>`;
      } else if (r.kind === "dataBar") rule = `<cfRule type="dataBar" priority="${p}"><dataBar><cfvo type="min"/><cfvo type="max"/><color rgb="${argb(r.colors?.c1) ?? "FF60A5FA"}"/></dataBar></cfRule>`;
      return rule ? `<conditionalFormatting sqref="${sq}">${rule}</conditionalFormatting>` : "";
    })
    .join("");
}

function worksheetXml(sheet: SheetData, values: Record<string, EvalResult>, keyToIndex: Map<string, number>, dxfs: string[], prio: { n: number }): string {
  const rowsXml: string[] = [];
  const rowKeys = new Map<number, { col: number; key: string }[]>();
  for (const key of Object.keys(sheet.cells)) {
    const m = /^([A-Za-z]+)(\d+)$/.exec(key);
    if (!m) continue;
    let col = 0;
    for (const ch of m[1].toUpperCase()) col = col * 26 + (ch.charCodeAt(0) - 64);
    const row = parseInt(m[2], 10) - 1;
    (rowKeys.get(row) ?? rowKeys.set(row, []).get(row)!).push({ col: col - 1, key });
  }
  for (const r of [...rowKeys.keys()].sort((a, b) => a - b)) {
    const cellsXml: string[] = [];
    for (const { col: c, key } of rowKeys.get(r)!.sort((a, b) => a.col - b.col)) {
      const cellData = sheet.cells[key];
      const value = values[key] ?? null;
      const fmt = effectiveFormat(cellData.format, value);
      const isBlank = cellData.raw === "";
      if (isBlank && !(fmt && (fmt.bg || fmt.borders))) continue;
      const ref = `${colIndexToLetters(c)}${r + 1}`;
      const styleIndex = keyToIndex.get(styleKeyOf(fmt)) ?? 0;
      const sAttr = styleIndex ? ` s="${styleIndex}"` : "";
      if (isBlank) {
        cellsXml.push(`<c r="${ref}"${sAttr}/>`);
        continue;
      }
      const serial = typeof value === "string" ? isoToSerial(value) : null;
      if (cellData.raw.startsWith("=")) {
        const f = escapeXml(excelFormula(cellData.raw.slice(1)));
        if (isErrorValue(value)) cellsXml.push(`<c r="${ref}"${sAttr} t="e"><f>${f}</f><v>${value.error}</v></c>`);
        else if (typeof value === "number") cellsXml.push(`<c r="${ref}"${sAttr}><f>${f}</f><v>${value}</v></c>`);
        else if (typeof value === "boolean") cellsXml.push(`<c r="${ref}"${sAttr} t="b"><f>${f}</f><v>${value ? 1 : 0}</v></c>`);
        else if (serial !== null) cellsXml.push(`<c r="${ref}"${sAttr}><f>${f}</f><v>${serial}</v></c>`);
        else cellsXml.push(`<c r="${ref}"${sAttr} t="str"><f>${f}</f><v>${escapeXml(String(value ?? ""))}</v></c>`);
        continue;
      }
      if (typeof value === "number") cellsXml.push(`<c r="${ref}"${sAttr}><v>${value}</v></c>`);
      else if (typeof value === "boolean") cellsXml.push(`<c r="${ref}"${sAttr} t="b"><v>${value ? 1 : 0}</v></c>`);
      else if (serial !== null) cellsXml.push(`<c r="${ref}"${sAttr}><v>${serial}</v></c>`);
      else cellsXml.push(`<c r="${ref}"${sAttr} t="inlineStr"><is><t xml:space="preserve">${escapeXml(String(value ?? ""))}</t></is></c>`);
    }
    if (cellsXml.length) rowsXml.push(`<row r="${r + 1}">${cellsXml.join("")}</row>`);
  }
  const colWidthsXml = !sheet.colWidths || !Object.keys(sheet.colWidths).length
    ? ""
    : `<cols>${Object.entries(sheet.colWidths).map(([idx, px]) => `<col min="${Number(idx) + 1}" max="${Number(idx) + 1}" width="${Math.max(4, Math.round((px as number) / 7))}" customWidth="1"/>`).join("")}</cols>`;
  const merges = sheet.merges?.length ? `<mergeCells count="${sheet.merges.length}">${sheet.merges.map((m) => `<mergeCell ref="${rangeToLabel(normRange(m), colIndexToLabel)}"/>`).join("")}</mergeCells>` : "";
  const fr = !!sheet.frozenRow, fc = !!sheet.frozenCol;
  const pane = fr || fc
    ? `<pane${fc ? ' xSplit="1"' : ""}${fr ? ' ySplit="1"' : ""} topLeftCell="${fc ? "B" : "A"}${fr ? "2" : "1"}" activePane="${fr && fc ? "bottomRight" : fr ? "bottomLeft" : "topRight"}" state="frozen"/>`
    : "";
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
<dimension ref="A1:${colIndexToLetters(Math.max(0, sheet.colCount - 1))}${Math.max(1, sheet.rowCount)}"/>
<sheetViews><sheetView workbookViewId="0">${pane}</sheetView></sheetViews>
${colWidthsXml}
<sheetData>${rowsXml.join("")}</sheetData>
${merges}${condXml(sheet, dxfs, prio)}
</worksheet>`;
}

/** Menulis seluruh buku kerja (semua sheet) sebagai .xlsx; rumus tetap rumus asli dengan nilai cache. */
export async function sheetToXlsxBlob(input: SheetData | SheetData[]): Promise<Blob> {
  const sheets = Array.isArray(input) ? input : [input];
  const values = sheets.map((sh) => computeSheet(sh, sheets));
  const names = safeSheetNames(sheets);
  const { keyToIndex, entries } = collectStyles(sheets, values);

  const zip = new JSZip();
  const sheetOverrides = sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("\n");
  zip.file("[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
${sheetOverrides}
<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>
</Types>`);
  zip.file("_rels/.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`);
  zip.file("xl/workbook.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
<sheets>${names.map((n, i) => `<sheet name="${escapeXml(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets>
<calcPr fullCalcOnLoad="1"/>
</workbook>`);
  zip.file("xl/_rels/workbook.xml.rels", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("\n")}
<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`);
  const dxfs: string[] = [];
  const prio = { n: 1 };
  const sheetXmls = sheets.map((sh, i) => worksheetXml(sh, values[i], keyToIndex, dxfs, prio));
  zip.file("xl/styles.xml", buildStylesXml(entries, dxfs));
  sheetXmls.forEach((x, i) => zip.file(`xl/worksheets/sheet${i + 1}.xml`, x));
  return zip.generateAsync({ type: "blob", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}
