import { safeMsg } from "@/lib/safety";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Plus, X, Pencil, Table2, ChevronUp, ChevronDown, Search as SearchIcon } from "lucide-react";
import { cn } from "@/utils/cn";
import { sanitizeFileName } from "@/utils/sanitize";
import { downloadBlob, fileToArrayBuffer } from "@/lib/file";
import { readXlsxWorkbook } from "./sheet/importXlsx";
import { useHistoryState } from "@/hooks/useHistoryState";
import { useAutosave, useDraft } from "@/hooks/useAutosave";
import { AutosaveBar } from "@/components/ui/AutosaveBar";
import { GamatoInlineAlert } from "@/components/ui/GamatoInlineAlert";
import { GamatoDesktopRecommended } from "@/components/ui/GamatoDesktopRecommended";
import { useToast } from "@/components/ui/GamatoToast";
import { adjustFormulaForOp, colIndexToLabel, isErrorValue, rewriteRefs, shiftFormula, type CellAddr, type StructuralOp } from "./sheet/formulaEngine";
import {
  cellKey,
  computeSheet,
  createEmptySheet,
  formatCellValue,
  parseCsv,
  sheetToCsv,
  type CellFormat,
  type SheetData,
  type CellRange,
  type CondRule,
  type ChartDef,
  type ChartType,
} from "./sheet/sheetModel";

const MAX_ROWS = 50000;
const VIRTUAL_THRESHOLD = 120;
const OVERSCAN = 12;
import { parseCellAddr } from "./sheet/formulaEngine";
import { CondPanel, ChartPanel } from "./sheet/SheetPanels";
import { adjustRangeForOp, computeCondStats, condOutcomeFor } from "./sheet/condFormat";
import { sheetToXlsxBlob } from "./sheet/exportXlsx";
import { sheetToPdfBlob } from "./sheet/exportPdf";
import { SheetToolbar } from "./sheet/SheetToolbar";
import { copyText, readClipboardText } from "@/lib/permissions";
import { LOCALE, msgStarts, tr } from "@/i18n";

const ROW_HEADER_WIDTH = 44;
const DEFAULT_COL_WIDTH = 96;
const ROW_HEIGHT = 28;

interface Selection {
  anchor: CellAddr;
  focus: CellAddr;
}

function normalizeRange(sel: Selection) {
  return {
    r1: Math.min(sel.anchor.row, sel.focus.row),
    r2: Math.max(sel.anchor.row, sel.focus.row),
    c1: Math.min(sel.anchor.col, sel.focus.col),
    c2: Math.max(sel.anchor.col, sel.focus.col),
  };
}

function isInSelection(sel: Selection | null, addr: CellAddr): boolean {
  if (!sel) return false;
  const { r1, r2, c1, c2 } = normalizeRange(sel);
  return addr.row >= r1 && addr.row <= r2 && addr.col >= c1 && addr.col <= c2;
}

function clampAddr(addr: CellAddr, sheet: SheetData): CellAddr {
  return {
    row: Math.max(0, Math.min(sheet.rowCount - 1, addr.row)),
    col: Math.max(0, Math.min(sheet.colCount - 1, addr.col)),
  };
}

const DRAFT_KEY = "gamato.draft.sheetstudio";
const isValidSheets = (v: unknown): v is SheetData[] =>
  Array.isArray(v) && v.length > 0 && v.every((x) => !!x && typeof x.name === "string" && Number.isFinite(x.rowCount) && Number.isFinite(x.colCount) && !!x.cells && typeof x.cells === "object");

export const SheetStudio: React.FC = () => {
  const draft = useDraft<SheetData[]>(DRAFT_KEY);
  const restored = isValidSheets(draft?.data);
  const history = useHistoryState<SheetData[]>(() => (isValidSheets(draft?.data) ? draft.data : [createEmptySheet(tr("Sheet1"))]));
  const sheets = history.state;
  const autosave = useAutosave({ key: DRAFT_KEY, value: sheets, restored });
  const [activeIdx, setActiveIdx] = useState(0);
  const activeSheet = sheets[Math.min(activeIdx, sheets.length - 1)];

  const [selection, setSelection] = useState<Selection>({ anchor: { row: 0, col: 0 }, focus: { row: 0, col: 0 } });
  const [editingCell, setEditingCell] = useState<CellAddr | null>(null);
  const [editValue, setEditValue] = useState("");
  const [isSelecting, setIsSelecting] = useState(false);
  const [renamingSheet, setRenamingSheet] = useState<number | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState(false);

  const gridWrapRef = useRef<HTMLDivElement>(null);
  const editInputRef = useRef<HTMLInputElement>(null);
  const formulaBarRef = useRef<HTMLInputElement>(null);
  // Escape must cancel WITHOUT saving, and Enter/Tab must not double-commit —
  // but React fires a real `blur` whenever the edit <input> loses focus or is
  // unmounted, including right after a keydown handler already resolved the
  // edit itself. Without this guard, that trailing blur would race the
  // keydown handler: re-saving a value Escape just discarded, or re-running
  // commitEdit a second time after Enter/Tab already committed it. Every
  // handler that explicitly resolves an edit (commit or cancel) flips this to
  // true right before it moves focus; the blur handler checks it first and,
  // if set, skips its own logic and resets it — so a genuine "unhandled" blur
  // (e.g. clicking the toolbar mid-edit) still falls through to commit.
  const editResolvedRef = useRef(false);
  const { showToast } = useToast();

  const values = useMemo(() => computeSheet(activeSheet, sheets), [sheets, activeSheet]);

  const activeAddr = selection.focus;
  const activeCellData = activeSheet.cells[cellKey(activeAddr)];
  const activeFormat: CellFormat = activeCellData?.format ?? {};

  useEffect(() => {
    if (editingCell && editInputRef.current) editInputRef.current.focus();
  }, [editingCell]);

  // ─── Mutation helpers ────────────────────────────────────────────────
  const mutateActiveSheet = useCallback(
    (fn: (sheet: SheetData) => SheetData, opts?: { commit?: boolean }) => {
      history.set((prev) => prev.map((s, i) => (i === activeIdx ? fn(s) : s)), opts);
    },
    [activeIdx, history]
  );

  const beginEdit = useCallback(
    (addr: CellAddr, initialValue?: string) => {
      const key = cellKey(addr);
      const raw = initialValue ?? activeSheet.cells[key]?.raw ?? "";
      setEditingCell(addr);
      setEditValue(raw);
    },
    [activeSheet]
  );

  const commitEdit = useCallback(
    (addr: CellAddr, raw: string) => {
      // Centralized here (not in each caller) so every commit path — Enter/Tab
      // in either editing surface, or clicking straight from one cell to
      // another — consistently suppresses the input's own trailing blur.
      editResolvedRef.current = true;
      mutateActiveSheet((sheet: SheetData) => {
        const key = cellKey(addr);
        const existing = sheet.cells[key];
        const nextCells = { ...sheet.cells };
        if (raw === "") {
          if (existing?.format) nextCells[key] = { raw: "", format: existing.format };
          else delete nextCells[key];
        } else {
          nextCells[key] = { raw, format: existing?.format };
        }
        return { ...sheet, cells: nextCells };
      });
      setEditingCell(null);
    },
    [mutateActiveSheet]
  );

  const applyFormat = useCallback(
    (patch: CellFormat) => {
      const { r1, r2, c1, c2 } = normalizeRange(selection);
      mutateActiveSheet((sheet: SheetData) => {
        const nextCells = { ...sheet.cells };
        for (let r = r1; r <= r2; r++) {
          for (let c = c1; c <= c2; c++) {
            const key = cellKey({ row: r, col: c });
            const existing = nextCells[key];
            nextCells[key] = { raw: existing?.raw ?? "", format: { ...existing?.format, ...patch } };
          }
        }
        return { ...sheet, cells: nextCells };
      });
    },
    [selection, mutateActiveSheet]
  );

  const clearSelection = useCallback(() => {
    const { r1, r2, c1, c2 } = normalizeRange(selection);
    mutateActiveSheet((sheet: SheetData) => {
      const nextCells = { ...sheet.cells };
      for (let r = r1; r <= r2; r++) {
        for (let c = c1; c <= c2; c++) {
          const key = cellKey({ row: r, col: c });
          const existing = nextCells[key];
          if (existing?.format) nextCells[key] = { raw: "", format: existing.format };
          else delete nextCells[key];
        }
      }
      return { ...sheet, cells: nextCells };
    });
  }, [selection, mutateActiveSheet]);

  // ─── Row / column structural edits ──────────────────────────────────
  // Sisip/hapus menggeser sel DAN menyesuaikan rumus di semua sheet yang merujuk ke sheet ini (A3 → A4, rentang melebar/menyusut, #REF! bila dihapus).
  const applyStructural = useCallback(
    (op: StructuralOp) => {
      const targetName = activeSheet.name;
      history.set((prev) =>
        prev.map((sh, i) => {
          const isTarget = i === activeIdx;
          const next: SheetData["cells"] = {};
          for (const [key, cell] of Object.entries(sh.cells)) {
            let nk = key;
            if (isTarget) {
              const m = /^([A-Za-z]+)(\d+)$/.exec(key);
              if (!m) continue;
              let col = colIndexFromLabel(m[1]);
              let row = parseInt(m[2], 10) - 1;
              if (op.kind === "insertRow" && row >= op.at) row += op.count;
              else if (op.kind === "deleteRow") {
                if (row >= op.from && row <= op.to) continue;
                if (row > op.to) row -= op.to - op.from + 1;
              } else if (op.kind === "insertCol" && col >= op.at) col += op.count;
              else if (op.kind === "deleteCol") {
                if (col >= op.from && col <= op.to) continue;
                if (col > op.to) col -= op.to - op.from + 1;
              }
              nk = cellKey({ col, row });
            }
            const raw = cell.raw.startsWith("=") ? adjustFormulaForOp(cell.raw, op, sh.name, targetName) : cell.raw;
            next[nk] = raw === cell.raw ? cell : { ...cell, raw };
          }
          if (!isTarget) return { ...sh, cells: next };
          let { rowCount, colCount } = sh;
          let colWidths = sh.colWidths;
          if (op.kind === "insertRow") rowCount += op.count;
          else if (op.kind === "deleteRow") rowCount -= op.to - op.from + 1;
          else if (op.kind === "insertCol") colCount += op.count;
          else if (op.kind === "deleteCol") colCount -= op.to - op.from + 1;
          if (colWidths && (op.kind === "insertCol" || op.kind === "deleteCol")) {
            const moved: Record<number, number> = {};
            for (const [k, w] of Object.entries(colWidths)) {
              let c = Number(k);
              if (op.kind === "insertCol") { if (c >= op.at) c += op.count; }
              else { if (c >= op.from && c <= op.to) continue; if (c > op.to) c -= op.to - op.from + 1; }
              moved[c] = w;
            }
            colWidths = moved;
          }
          const adjAll = (rg: CellRange) => adjustRangeForOp(rg, op);
          const merges = (sh.merges ?? []).map(adjAll).filter((m): m is CellRange => !!m);
          const condRules = (sh.condRules ?? []).map((r) => { const a = adjAll(r.range); return a ? { ...r, range: a } : null; }).filter((r): r is CondRule => !!r);
          const charts = (sh.charts ?? []).map((c) => { const a = adjAll(c.range); return a ? { ...c, range: a } : null; }).filter((c): c is ChartDef => !!c);
          return { ...sh, cells: next, rowCount, colCount, colWidths, merges: merges.length ? merges : undefined, condRules: condRules.length ? condRules : undefined, charts: charts.length ? charts : undefined };
        })
      );
    },
    [activeIdx, activeSheet.name, history]
  );

  const insertRow = useCallback(() => {
    applyStructural({ kind: "insertRow", at: normalizeRange(selection).r2 + 1, count: 1 });
    setInfo(tr("Baris baru ditambahkan; rumus yang merujuk ke baris di bawahnya disesuaikan otomatis."));
  }, [selection, applyStructural]);

  const insertCol = useCallback(() => {
    applyStructural({ kind: "insertCol", at: normalizeRange(selection).c2 + 1, count: 1 });
    setInfo(tr("Kolom baru ditambahkan; rumus yang merujuk ke kolom di kanannya disesuaikan otomatis."));
  }, [selection, applyStructural]);

  const deleteRow = useCallback(() => {
    const { r1, r2 } = normalizeRange(selection);
    if (activeSheet.rowCount - (r2 - r1 + 1) < 1) return;
    applyStructural({ kind: "deleteRow", from: r1, to: r2 });
    setSelection({ anchor: { row: Math.min(r1, activeSheet.rowCount - (r2 - r1 + 2)), col: 0 }, focus: { row: Math.min(r1, activeSheet.rowCount - (r2 - r1 + 2)), col: 0 } });
  }, [selection, applyStructural, activeSheet.rowCount]);

  const deleteCol = useCallback(() => {
    const { c1, c2 } = normalizeRange(selection);
    if (activeSheet.colCount - (c2 - c1 + 1) < 1) return;
    applyStructural({ kind: "deleteCol", from: c1, to: c2 });
    setSelection({ anchor: { row: 0, col: 0 }, focus: { row: 0, col: 0 } });
  }, [selection, applyStructural, activeSheet.colCount]);

  // ─── Isi, urut, garis tepi, bekukan, cari ───────────────────────────
  const fill = useCallback(
    (dir: "down" | "right") => {
      const { r1, r2, c1, c2 } = normalizeRange(selection);
      mutateActiveSheet((sheet: SheetData) => {
        const next = { ...sheet.cells };
        if (dir === "down") {
          if (r1 === r2) return sheet;
          for (let c = c1; c <= c2; c++) {
            const src = sheet.cells[cellKey({ row: r1, col: c })];
            for (let r = r1 + 1; r <= r2; r++) {
              const key = cellKey({ row: r, col: c });
              const raw = src ? shiftFormula(src.raw, r - r1, 0) : "";
              if (!src || (raw === "" && !src.format)) delete next[key];
              else next[key] = { raw, format: src.format };
            }
          }
        } else {
          if (c1 === c2) return sheet;
          for (let r = r1; r <= r2; r++) {
            const src = sheet.cells[cellKey({ row: r, col: c1 })];
            for (let c = c1 + 1; c <= c2; c++) {
              const key = cellKey({ row: r, col: c });
              const raw = src ? shiftFormula(src.raw, 0, c - c1) : "";
              if (!src || (raw === "" && !src.format)) delete next[key];
              else next[key] = { raw, format: src.format };
            }
          }
        }
        return { ...sheet, cells: next };
      });
    },
    [selection, mutateActiveSheet]
  );

  const sortSelection = useCallback(
    (asc: boolean) => {
      let { r1, r2, c1, c2 } = normalizeRange(selection);
      const keyCol = selection.focus.col;
      const single = r1 === r2 && c1 === c2;
      if (single) {
        // satu sel → urutkan seluruh area data
        let maxR = -1, maxC = -1;
        for (const k of Object.keys(activeSheet.cells)) {
          const a = parseCellAddr(k);
          if (a && activeSheet.cells[k].raw !== "") { maxR = Math.max(maxR, a.row); maxC = Math.max(maxC, a.col); }
        }
        if (maxR < 1) { setInfo(tr("Tidak ada data untuk diurutkan.")); return; }
        r1 = 0; r2 = maxR; c1 = 0; c2 = maxC;
      }
      if ((activeSheet.merges ?? []).some((m) => m.r1 <= r2 && m.r2 >= r1 && m.c1 <= c2 && m.c2 >= c1)) { setInfo(tr("Tidak bisa mengurutkan area yang berisi sel gabungan.")); return; }
      const isNum = (v: unknown) => typeof v === "number";
      const rowVals = (r: number) => Array.from({ length: c2 - c1 + 1 }, (_, i) => values[cellKey({ row: r, col: c1 + i })] ?? null);
      const first = rowVals(r1), second = r2 > r1 ? rowVals(r1 + 1) : [];
      const firstFilled = first.filter((v) => v !== null && v !== "");
      const firstText = firstFilled.filter((v) => typeof v === "string" && Number.isNaN(Number(v)));
      // judul = baris pertama didominasi teks (mis. "Nama, Qty" + satu sel total angka di sisi), dan baris kedua memuat angka
      const keyFirst = values[cellKey({ row: r1, col: keyCol })];
      const hasHeader = r2 > r1 && firstFilled.length > 0 && firstText.length * 2 >= firstFilled.length && typeof keyFirst === "string" && Number.isNaN(Number(keyFirst)) && second.some((v) => isNum(v));
      const start = hasHeader ? r1 + 1 : r1;
      if (r2 - start < 1) return;
      const rows: number[] = [];
      for (let r = start; r <= r2; r++) rows.push(r);
      const keyOf = (r: number) => values[cellKey({ row: r, col: keyCol })] ?? null;
      const rank = (v: unknown) => (v === null || v === "" ? 3 : isErrorValue(v) ? 2 : typeof v === "number" ? 0 : 1);
      const sorted = [...rows].sort((a, b) => {
        const va = keyOf(a), vb = keyOf(b);
        const ra = rank(va), rb = rank(vb);
        if (ra === 3 || rb === 3) return ra - rb; // kosong selalu di akhir
        if (ra !== rb) return asc ? ra - rb : rb - ra;
        const cmp = isNum(va) && isNum(vb) ? (va as number) - (vb as number) : String(va).localeCompare(String(vb), undefined, { sensitivity: "base", numeric: true });
        return asc ? cmp : -cmp;
      });
      mutateActiveSheet((sheet: SheetData) => {
        const next = { ...sheet.cells };
        const snapshot = new Map<string, SheetData["cells"][string] | undefined>();
        for (const r of rows) for (let c = c1; c <= c2; c++) snapshot.set(cellKey({ row: r, col: c }), sheet.cells[cellKey({ row: r, col: c })]);
        sorted.forEach((origRow, idx) => {
          const destRow = start + idx;
          for (let c = c1; c <= c2; c++) {
            const src = snapshot.get(cellKey({ row: origRow, col: c }));
            const dKey = cellKey({ row: destRow, col: c });
            if (!src) delete next[dKey];
            else next[dKey] = { ...src, raw: shiftFormula(src.raw, destRow - origRow, 0) };
          }
        });
        return { ...sheet, cells: next };
      });
      setInfo(asc ? tr("Diurutkan A→Z berdasarkan kolom {0}.", colIndexToLabel(keyCol)) : tr("Diurutkan Z→A berdasarkan kolom {0}.", colIndexToLabel(keyCol)));
    },
    [selection, activeSheet.cells, values, mutateActiveSheet]
  );

  const applyBorders = useCallback(
    (mode: "all" | "outer" | "bottom" | "top" | "none") => {
      const { r1, r2, c1, c2 } = normalizeRange(selection);
      mutateActiveSheet((sheet: SheetData) => {
        const next = { ...sheet.cells };
        for (let r = r1; r <= r2; r++) {
          for (let c = c1; c <= c2; c++) {
            const key = cellKey({ row: r, col: c });
            const ex = next[key];
            const prev = ex?.format?.borders ?? {};
            let b: NonNullable<CellFormat["borders"]> | undefined;
            if (mode === "none") b = undefined;
            else if (mode === "all") b = { t: true, r: true, b: true, l: true };
            else if (mode === "outer") b = { ...prev, ...(r === r1 ? { t: true } : {}), ...(r === r2 ? { b: true } : {}), ...(c === c1 ? { l: true } : {}), ...(c === c2 ? { r: true } : {}) };
            else if (mode === "top") b = { ...prev, ...(r === r1 ? { t: true } : {}) };
            else b = { ...prev, ...(r === r2 ? { b: true } : {}) };
            next[key] = { raw: ex?.raw ?? "", format: { ...ex?.format, borders: b && Object.keys(b).length ? b : undefined } };
          }
        }
        return { ...sheet, cells: next };
      });
    },
    [selection, mutateActiveSheet]
  );

  // ─── Gabung sel ───
  const selRange = (): CellRange => { const n = normalizeRange(selection); return { r1: n.r1, c1: n.c1, r2: n.r2, c2: n.c2 }; };
  const intersects = (a: CellRange, b: CellRange) => a.r1 <= b.r2 && a.r2 >= b.r1 && a.c1 <= b.c2 && a.c2 >= b.c1;
  const toggleMerge = useCallback(() => {
    const rg = selRange();
    const existing = (activeSheet.merges ?? []).filter((m) => intersects(m, rg));
    const exact = existing.length === 1 && existing[0].r1 === rg.r1 && existing[0].c1 === rg.c1 && existing[0].r2 === rg.r2 && existing[0].c2 === rg.c2;
    if (exact || (rg.r1 === rg.r2 && rg.c1 === rg.c2 && existing.length)) {
      mutateActiveSheet((sh) => ({ ...sh, merges: (sh.merges ?? []).filter((m) => !intersects(m, rg)) }));
      setInfo(tr("Gabungan sel dipisah."));
      return;
    }
    if (rg.r1 === rg.r2 && rg.c1 === rg.c2) { setInfo(tr("Pilih dua sel atau lebih untuk digabung.")); return; }
    mutateActiveSheet((sh) => {
      const cells = { ...sh.cells };
      // seperti Excel: hanya nilai sel kiri-atas yang dipertahankan
      for (let r = rg.r1; r <= rg.r2; r++) for (let c = rg.c1; c <= rg.c2; c++) if (r !== rg.r1 || c !== rg.c1) { const k = cellKey({ row: r, col: c }); if (cells[k]) cells[k] = { raw: "", format: cells[k].format }; }
      return { ...sh, cells, merges: [...(sh.merges ?? []).filter((m) => !intersects(m, rg)), rg] };
    });
    setSelection({ anchor: { row: rg.r1, col: rg.c1 }, focus: { row: rg.r1, col: rg.c1 } });
    setInfo(tr("Sel digabung. Hanya nilai sel kiri-atas yang dipertahankan."));
  }, [selection, activeSheet.merges, mutateActiveSheet]);

  // ─── Format bersyarat & grafik ───
  const addCondRule = useCallback((r: Omit<CondRule, "id">) => mutateActiveSheet((sh) => ({ ...sh, condRules: [...(sh.condRules ?? []), { ...r, id: `cf${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}` }] })), [mutateActiveSheet]);
  const delCondRule = useCallback((id: string) => mutateActiveSheet((sh) => ({ ...sh, condRules: (sh.condRules ?? []).filter((r) => r.id !== id) })), [mutateActiveSheet]);
  const addChart = useCallback(
    (type: ChartType) => {
      const n = selRange();
      const rg = n.r1 === n.r2 && n.c1 === n.c2 ? { r1: 0, c1: 0, r2: Math.min(activeSheet.rowCount - 1, 9), c2: Math.min(activeSheet.colCount - 1, 3) } : n;
      const def: ChartDef = { id: `ch${Date.now().toString(36)}${Math.floor(Math.random() * 1e4)}`, type, title: "", range: rg, header: true, labels: true, legend: true };
      mutateActiveSheet((sh) => ({ ...sh, charts: [...(sh.charts ?? []), def] }));
      setChartsOpen(true);
    },
    [selection, activeSheet.rowCount, activeSheet.colCount, mutateActiveSheet]
  );
  const changeChart = useCallback((id: string, patch: Partial<ChartDef>) => mutateActiveSheet((sh) => ({ ...sh, charts: (sh.charts ?? []).map((c) => (c.id === id ? { ...c, ...patch } : c)) }), { commit: false }), [mutateActiveSheet]);
  const delChart = useCallback((id: string) => mutateActiveSheet((sh) => ({ ...sh, charts: (sh.charts ?? []).filter((c) => c.id !== id) })), [mutateActiveSheet]);

  // Cari & ganti
  const [findOpen, setFindOpen] = useState(false);
  const [findText, setFindText] = useState("");
  const [replaceText, setReplaceText] = useState("");
  const [findCase, setFindCase] = useState(false);
  const findInputRef = useRef<HTMLInputElement>(null);
  const cellMatches = useCallback(
    (key: string) => {
      if (!findText) return false;
      const raw = activeSheet.cells[key]?.raw ?? "";
      const shown = formatCellValue(values[key] ?? null, activeSheet.cells[key]?.format);
      const q = findCase ? findText : findText.toLowerCase();
      return (findCase ? raw : raw.toLowerCase()).includes(q) || (findCase ? shown : shown.toLowerCase()).includes(q);
    },
    [findText, findCase, activeSheet.cells, values]
  );
  const findStep = useCallback(
    (dir: 1 | -1) => {
      if (!findText) return;
      const total = activeSheet.rowCount * activeSheet.colCount;
      const startIdx = activeAddr.row * activeSheet.colCount + activeAddr.col;
      for (let i = 1; i <= total; i++) {
        const idx = (((startIdx + dir * i) % total) + total) % total;
        const addr = { row: Math.floor(idx / activeSheet.colCount), col: idx % activeSheet.colCount };
        if (cellMatches(cellKey(addr))) {
          setSelection({ anchor: addr, focus: addr });
          setInfo(null);
          return;
        }
      }
      setInfo(tr("Tidak ada hasil untuk \"{0}\".", findText));
    },
    [findText, activeSheet.rowCount, activeSheet.colCount, activeAddr, cellMatches]
  );
  const replaceAll = useCallback(() => {
    if (!findText) return;
    let count = 0;
    const re = new RegExp(findText.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), findCase ? "g" : "gi");
    mutateActiveSheet((sheet: SheetData) => {
      const next = { ...sheet.cells };
      for (const [k, cell] of Object.entries(sheet.cells)) {
        if (!cell.raw || !re.test(cell.raw)) { re.lastIndex = 0; continue; }
        re.lastIndex = 0;
        next[k] = { ...cell, raw: cell.raw.replace(re, () => { count++; return replaceText; }) };
      }
      return { ...sheet, cells: next };
    });
    setInfo(count ? tr("{0} kemunculan diganti.", count) : tr("Tidak ada hasil untuk \"{0}\".", findText));
  }, [findText, findCase, replaceText, mutateActiveSheet]);

  // Lebar kolom: seret tepi header
  const [liveCol, setLiveCol] = useState<{ col: number; w: number } | null>(null);
  const startResize = (e: React.MouseEvent, col: number) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startW = activeSheet.colWidths?.[col] ?? DEFAULT_COL_WIDTH;
    let w = startW;
    const move = (ev: MouseEvent) => {
      w = Math.max(40, Math.min(600, Math.round(startW + ev.clientX - startX)));
      setLiveCol({ col, w });
    };
    const up = () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
      setLiveCol(null);
      if (w !== startW) mutateActiveSheet((sh: SheetData) => ({ ...sh, colWidths: { ...sh.colWidths, [col]: w } }));
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
  };
  const colWidthOf = (c: number) => (liveCol && liveCol.col === c ? liveCol.w : activeSheet.colWidths?.[c] ?? DEFAULT_COL_WIDTH);

  // ─── Sheet tabs ──────────────────────────────────────────────────────
  const addSheet = useCallback(() => {
    history.set((prev) => [...prev, createEmptySheet(tr("Sheet{0}", prev.length + 1))]);
    setActiveIdx(sheets.length);
    setSelection({ anchor: { row: 0, col: 0 }, focus: { row: 0, col: 0 } });
  }, [history, sheets.length]);

  const removeSheet = useCallback(
    (idx: number) => {
      if (sheets.length <= 1) return;
      history.set((prev) => prev.filter((_, i) => i !== idx));
      setActiveIdx((cur) => Math.max(0, cur >= idx ? cur - 1 : cur));
    },
    [sheets.length, history]
  );

  const renameSheet = useCallback(
    (idx: number, name: string) => {
      let clean = name.trim().replace(/[\[\]*?:/\\]/g, "").slice(0, 31) || tr("Sheet{0}", idx + 1);
      history.set((prev) => {
        const taken = new Set(prev.filter((_, i) => i !== idx).map((s) => s.name.toLowerCase()));
        let n = 2;
        const base = clean;
        while (taken.has(clean.toLowerCase())) clean = `${base} (${n++})`;
        const oldName = prev[idx].name;
        if (oldName === clean) return prev;
        const quote = (n2: string) => (/^[A-Za-z_][A-Za-z0-9_]*$/.test(n2) ? n2 : `'${n2.replace(/'/g, "''")}'`);
        return prev.map((s, i) => {
          const cells: SheetData["cells"] = {};
          for (const [k, c] of Object.entries(s.cells)) {
            if (c.raw.startsWith("=") && c.raw.includes("!")) {
              // referensi lintas-sheet ke nama lama diganti ke nama baru
              const raw = "=" + rewriteRefs(c.raw.slice(1), (m) => m).replace(new RegExp(`(?:'${oldName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/'/g, "''")}'|${oldName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})!`, "gi"), `${quote(clean)}!`);
              cells[k] = { ...c, raw };
            } else cells[k] = c;
          }
          return i === idx ? { ...s, name: clean, cells } : { ...s, cells };
        });
      });
    },
    [history]
  );

  // ─── CSV / XLSX import ───────────────────────────────────────────────
  const importCsv = useCallback(
    async (file: File) => {
      try {
        if (/\.xlsx$/i.test(file.name)) {
          const book = await readXlsxWorkbook(file);
          history.set(() => book);
          setActiveIdx(0);
          setSelection({ anchor: { row: 0, col: 0 }, focus: { row: 0, col: 0 } });
          setInfo(tr("File berhasil diimpor: {0} sheet.", book.length));
          return;
        }
        const buf = await fileToArrayBuffer(file);
        const rows = parseCsv(new TextDecoder("utf-8").decode(buf).replace(/^\ufeff/, ""));
        if (!rows.length) {
          setInfo(tr("File kosong atau tidak terbaca."));
          return;
        }
        const rowCount = Math.min(MAX_ROWS, Math.max(rows.length + 5, 20));
        const colCount = Math.min(200, Math.max(...rows.map((r) => r.length), 10));
        const cells: SheetData["cells"] = {};
        rows.slice(0, rowCount).forEach((row, r) => {
          row.slice(0, colCount).forEach((val, c) => {
            if (val !== "") cells[cellKey({ col: c, row: r })] = { raw: val };
          });
        });
        history.set((prev) => prev.map((s, i) => (i === activeIdx ? { ...s, rowCount, colCount, cells } : s)));
        setInfo(tr("File berhasil diimpor: {0} baris.", rows.length));
      } catch (err: unknown) {
        setInfo(tr("Gagal membaca file: {0}.", safeMsg(err) || tr("format tidak dikenali")));
      }
    },
    [activeIdx, history]
  );

  // ─── Export ──────────────────────────────────────────────────────────
  const exportCsv = useCallback(() => {
    const csv = sheetToCsv(activeSheet);
    downloadBlob(new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }), `${sanitizeFileName(activeSheet.name || "sheet")}.csv`);
    showToast(tr("CSV berhasil diunduh."), "success");
  }, [activeSheet, showToast]);

  const exportXlsx = useCallback(async () => {
    setIsExporting(true);
    try {
      const blob = await sheetToXlsxBlob(sheets);
      downloadBlob(blob, `${sanitizeFileName(activeSheet.name || "sheet")}.xlsx`);
      showToast(tr("Excel (.xlsx) berhasil diunduh."), "success");
    } catch {
      showToast(tr("Gagal membuat file Excel."), "error");
    } finally {
      setIsExporting(false);
    }
  }, [activeSheet, showToast]);

  const exportPdf = useCallback(async () => {
    setIsExporting(true);
    try {
      const blob = await sheetToPdfBlob(activeSheet);
      downloadBlob(blob, `${sanitizeFileName(activeSheet.name || "sheet")}.pdf`);
      showToast(tr("PDF berhasil diunduh."), "success");
    } catch {
      showToast(tr("Gagal membuat PDF."), "error");
    } finally {
      setIsExporting(false);
    }
  }, [activeSheet, showToast]);

  // ─── Copy / paste (tab-separated, matches Excel/Sheets clipboard format) ──
  // Papan klip internal: salinan membawa RUMUS + format; tempel menggeser referensi relatif (seperti Excel).
  // Memotong (Ctrl+X) memindahkan rumus apa adanya (tanpa menggeser referensi).
  const clipRef = useRef<{ text: string; origin: CellAddr; cells: ({ raw: string; format?: CellFormat } | null)[][]; cut: boolean } | null>(null);

  const copySelection = useCallback(
    async (cut = false) => {
      const { r1, r2, c1, c2 } = normalizeRange(selection);
      const lines: string[] = [];
      const cells: ({ raw: string; format?: CellFormat } | null)[][] = [];
      for (let r = r1; r <= r2; r++) {
        const row: string[] = [];
        const crow: ({ raw: string; format?: CellFormat } | null)[] = [];
        for (let c = c1; c <= c2; c++) {
          const key = cellKey({ col: c, row: r });
          row.push(formatCellValue(values[key] ?? null, activeSheet.cells[key]?.format).replace(/[\t\n\r]+/g, " "));
          const src = activeSheet.cells[key];
          crow.push(src ? { raw: src.raw, format: src.format } : null);
        }
        lines.push(row.join("\t"));
        cells.push(crow);
      }
      const text = lines.join("\n");
      clipRef.current = { text, origin: { row: r1, col: c1 }, cells, cut };
      await copyText(text); // Clipboard API → fallback execCommand
      if (cut) clearSelection();
    },
    [selection, values, activeSheet.cells, clearSelection]
  );

  const pasteAtSelection = useCallback(async () => {
    const { text, failure } = await readClipboardText();
    const clip = clipRef.current;
    const norm = (t: string) => t.replace(/\r/g, "").replace(/\n+$/, "");
    const internal = clip && (text === null || norm(text) === norm(clip.text));
    if (!internal && text === null) {
      setInfo(failure ? `${failure.title}. ${failure.message}` : tr("Tidak bisa mengakses clipboard. Tempel manual dengan Ctrl+V."));
      return;
    }
    const start = selection.focus;
    if (internal && clip) {
      const dRow = start.row - clip.origin.row;
      const dCol = start.col - clip.origin.col;
      mutateActiveSheet((sheet: SheetData) => {
        const nextCells = { ...sheet.cells };
        let maxRow = sheet.rowCount;
        let maxCol = sheet.colCount;
        clip.cells.forEach((row, ri) => {
          row.forEach((src, ci) => {
            const addr = { row: start.row + ri, col: start.col + ci };
            maxRow = Math.max(maxRow, addr.row + 1);
            maxCol = Math.max(maxCol, addr.col + 1);
            const key = cellKey(addr);
            if (!src) delete nextCells[key];
            else nextCells[key] = { raw: clip.cut ? src.raw : shiftFormula(src.raw, dRow, dCol), format: src.format };
          });
        });
        return { ...sheet, cells: nextCells, rowCount: maxRow, colCount: maxCol };
      });
      if (clip.cut) clipRef.current = null;
      return;
    }
    if (!text) return;
    const rows = norm(text).split("\n").map((r) => r.split("\t"));
    mutateActiveSheet((sheet: SheetData) => {
      const nextCells = { ...sheet.cells };
      let maxRow = sheet.rowCount;
      let maxCol = sheet.colCount;
      rows.forEach((row, ri) => {
        row.forEach((val, ci) => {
          const addr = { row: start.row + ri, col: start.col + ci };
          maxRow = Math.max(maxRow, addr.row + 1);
          maxCol = Math.max(maxCol, addr.col + 1);
          const key = cellKey(addr);
          const existing = nextCells[key];
          if (val === "") {
            if (existing?.format) nextCells[key] = { raw: "", format: existing.format };
            else delete nextCells[key];
          } else {
            nextCells[key] = { raw: val, format: existing?.format };
          }
        });
      });
      return { ...sheet, cells: nextCells, rowCount: Math.min(maxRow, MAX_ROWS), colCount: Math.min(maxCol, 200) };
    });
  }, [selection, mutateActiveSheet]);

  // ─── Keyboard navigation ─────────────────────────────────────────────
  const keyNav = useRef(false);
  const onGridKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      keyNav.current = true;
      if (editingCell) {
        if (e.key === "Enter") {
          e.preventDefault();
          editResolvedRef.current = true;
          commitEdit(editingCell, editValue);
          const next = clampAddr({ row: editingCell.row + 1, col: editingCell.col }, activeSheet);
          setSelection({ anchor: next, focus: next });
        } else if (e.key === "Tab") {
          e.preventDefault();
          editResolvedRef.current = true;
          commitEdit(editingCell, editValue);
          const next = clampAddr({ row: editingCell.row, col: editingCell.col + (e.shiftKey ? -1 : 1) }, activeSheet);
          setSelection({ anchor: next, focus: next });
        } else if (e.key === "Escape") {
          e.preventDefault();
          editResolvedRef.current = true;
          setEditingCell(null);
        }
        return;
      }

      const meta = e.ctrlKey || e.metaKey;
      if (meta && e.key.toLowerCase() === "z") {
        e.preventDefault();
        history.undo();
        return;
      }
      if (meta && (e.key.toLowerCase() === "y" || (e.shiftKey && e.key.toLowerCase() === "z"))) {
        e.preventDefault();
        history.redo();
        return;
      }
      if (meta && e.key.toLowerCase() === "c") {
        e.preventDefault();
        void copySelection(false);
        return;
      }
      if (meta && e.key.toLowerCase() === "x") {
        e.preventDefault();
        void copySelection(true);
        return;
      }
      if (meta && e.key.toLowerCase() === "d") {
        e.preventDefault();
        fill("down");
        return;
      }
      if (meta && e.key.toLowerCase() === "r") {
        e.preventDefault();
        fill("right");
        return;
      }
      if (meta && e.key.toLowerCase() === "a") {
        e.preventDefault();
        setSelection({ anchor: { row: 0, col: 0 }, focus: { row: activeSheet.rowCount - 1, col: activeSheet.colCount - 1 } });
        return;
      }
      if (meta && e.key.toLowerCase() === "i") {
        e.preventDefault();
        applyFormat({ italic: !activeFormat.italic });
        return;
      }
      if (meta && e.key.toLowerCase() === "u") {
        e.preventDefault();
        applyFormat({ underline: !activeFormat.underline });
        return;
      }
      if (meta && e.key.toLowerCase() === "f") {
        e.preventDefault();
        setFindOpen(true);
        setTimeout(() => findInputRef.current?.focus(), 0);
        return;
      }
      if (meta && e.key.toLowerCase() === "v") {
        e.preventDefault();
        void pasteAtSelection();
        return;
      }
      if (meta && e.key.toLowerCase() === "b") {
        e.preventDefault();
        applyFormat({ bold: !activeFormat.bold });
        return;
      }

      const hasVal = (r: number, c: number) => (activeSheet.cells[cellKey({ row: r, col: c })]?.raw ?? "") !== "";
      const move = (dr: number, dc: number, extend: boolean) => {
        e.preventDefault();
        setSelection((prev) => {
          const curM = mergeAt(prev.focus.row, prev.focus.col);
          let baseRow = prev.focus.row, baseCol = prev.focus.col;
          if (curM) { // dari dalam sel gabungan, melangkah dari tepinya
            if (dr > 0) baseRow = curM.r2; else if (dr < 0) baseRow = curM.r1;
            if (dc > 0) baseCol = curM.c2; else if (dc < 0) baseCol = curM.c1;
          }
          let target = { row: baseRow + dr, col: baseCol + dc };
          if (meta) {
            // Ctrl+Panah: lompat ke tepi blok data (seperti Excel)
            let { row, col } = prev.focus;
            const inside = hasVal(row, col) && hasVal(clampAddr({ row: row + dr, col: col + dc }, activeSheet).row, clampAddr({ row: row + dr, col: col + dc }, activeSheet).col);
            for (let guard = 0; guard < 100000; guard++) {
              const nx = clampAddr({ row: row + dr, col: col + dc }, activeSheet);
              if (nx.row === row && nx.col === col) break;
              const nv = hasVal(nx.row, nx.col);
              if (inside) { if (!nv) break; row = nx.row; col = nx.col; }
              else { row = nx.row; col = nx.col; if (nv) break; }
            }
            target = { row, col };
          }
          let nextFocus = clampAddr(target, activeSheet);
          const tm = mergeAt(nextFocus.row, nextFocus.col);
          if (tm && !extend) nextFocus = { row: tm.r1, col: tm.c1 };
          return { anchor: extend ? prev.anchor : nextFocus, focus: nextFocus };
        });
      };

      switch (e.key) {
        case "ArrowDown":
          move(1, 0, e.shiftKey);
          return;
        case "ArrowUp":
          move(-1, 0, e.shiftKey);
          return;
        case "ArrowLeft":
          move(0, -1, e.shiftKey);
          return;
        case "ArrowRight":
          move(0, 1, e.shiftKey);
          return;
        case "Tab":
          move(0, e.shiftKey ? -1 : 1, false);
          return;
        case "Home": {
          e.preventDefault();
          const f = { row: meta ? 0 : activeAddr.row, col: 0 };
          setSelection((p) => ({ anchor: e.shiftKey ? p.anchor : f, focus: f }));
          return;
        }
        case "End": {
          e.preventDefault();
          const f = { row: meta ? activeSheet.rowCount - 1 : activeAddr.row, col: activeSheet.colCount - 1 };
          setSelection((p) => ({ anchor: e.shiftKey ? p.anchor : f, focus: f }));
          return;
        }
        case "PageDown":
          move(15, 0, e.shiftKey);
          return;
        case "PageUp":
          move(-15, 0, e.shiftKey);
          return;
        case "Enter":
          e.preventDefault();
          beginEdit(activeAddr);
          return;
        case "F2":
          e.preventDefault();
          beginEdit(activeAddr);
          return;
        case "Delete":
        case "Backspace":
          e.preventDefault();
          clearSelection();
          return;
        default:
          if (e.key.length === 1 && !meta && !e.altKey) {
            // preventDefault: fokus berpindah ke <input> sebelum karakter dimasukkan browser → tanpa ini karakter pertama tergandakan.
            e.preventDefault();
            beginEdit(activeAddr, "");
            setEditValue(e.key);
          }
      }
    },
    [editingCell, editValue, activeSheet, activeAddr, activeFormat, commitEdit, beginEdit, clearSelection, applyFormat, history, copySelection, pasteAtSelection, fill]
  );

  // ─── Render ──────────────────────────────────────────────────────────
  const colHeaders = useMemo(() => Array.from({ length: activeSheet.colCount }, (_, i) => i), [activeSheet.colCount]);

  const selStats = useMemo(() => {
    const { r1, r2, c1, c2 } = normalizeRange(selection);
    const cells = (r2 - r1 + 1) * (c2 - c1 + 1);
    if (cells < 2 || cells > 200000) return null;
    let count = 0, sum = 0, min = Infinity, max = -Infinity;
    for (const [k, v] of Object.entries(values)) {
      if (typeof v !== "number") continue;
      const a = parseCellAddr(k);
      if (!a || a.row < r1 || a.row > r2 || a.col < c1 || a.col > c2) continue;
      count++; sum += v; min = Math.min(min, v); max = Math.max(max, v);
    }
    return { cells, count, sum, avg: count ? sum / count : 0, min: count ? min : 0, max: count ? max : 0 };
  }, [selection, values]);

  // ─── Virtualisasi baris, sel gabungan, format bersyarat ───
  const [scrollTop, setScrollTop] = useState(0);
  const [viewH, setViewH] = useState(520);
  const [condOpen, setCondOpen] = useState(false);
  const [chartsOpen, setChartsOpen] = useState(false);
  const scrollRaf = useRef(0);
  useEffect(() => {
    const el = gridWrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setViewH(el.clientHeight || 520));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const virtual = activeSheet.rowCount > VIRTUAL_THRESHOLD;

  const mergeInfo = useMemo(() => {
    const anchors = new Map<string, CellRange>();
    const covered = new Set<string>();
    for (const m of activeSheet.merges ?? []) {
      anchors.set(`${m.r1},${m.c1}`, m);
      for (let r = m.r1; r <= m.r2; r++) for (let c = m.c1; c <= m.c2; c++) if (r !== m.r1 || c !== m.c1) covered.add(`${r},${c}`);
    }
    return { anchors, covered };
  }, [activeSheet.merges]);
  const mergeAt = useCallback((r: number, c: number) => (activeSheet.merges ?? []).find((m) => r >= m.r1 && r <= m.r2 && c >= m.c1 && c <= m.c2) ?? null, [activeSheet.merges]);

  const win = useMemo(() => {
    if (!virtual) return { start: 0, end: activeSheet.rowCount - 1 };
    let start = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN);
    let end = Math.min(activeSheet.rowCount - 1, Math.ceil((scrollTop + viewH) / ROW_HEIGHT) + OVERSCAN);
    for (let pass = 0; pass < 3; pass++)
      for (const m of activeSheet.merges ?? []) {
        if (m.r2 >= start && m.r1 <= end) { start = Math.min(start, m.r1); end = Math.max(end, m.r2); }
      }
    return { start, end };
  }, [virtual, scrollTop, viewH, activeSheet.rowCount, activeSheet.merges]);

  const rowIndices = useMemo(() => {
    const out: number[] = [];
    if (virtual && activeSheet.frozenRow && win.start > 0) out.push(0);
    for (let r = win.start; r <= win.end; r++) out.push(r);
    return out;
  }, [virtual, activeSheet.frozenRow, win]);
  const spacerCols = activeSheet.colCount + 1;
  // keyboard: gulirkan agar sel aktif selalu terlihat (grid tervirtualisasi → hitung dari koordinat)
  useEffect(() => {
    if (!keyNav.current) return;
    keyNav.current = false;
    const el = gridWrapRef.current;
    if (!el) return;
    const { row: r, col: c } = selection.focus;
    const fr = activeSheet.frozenRow ? ROW_HEIGHT : 0;
    const rowTop = (r + 1) * ROW_HEIGHT, rowBottom = rowTop + ROW_HEIGHT;
    if (rowTop < el.scrollTop + ROW_HEIGHT + fr) el.scrollTop = Math.max(0, rowTop - ROW_HEIGHT - fr);
    else if (rowBottom > el.scrollTop + el.clientHeight) el.scrollTop = rowBottom - el.clientHeight;
    let left = ROW_HEADER_WIDTH;
    for (let k = 0; k < c; k++) left += colWidthOf(k);
    const right = left + colWidthOf(c);
    const fc = activeSheet.frozenCol ? colWidthOf(0) : 0;
    if (c > 0 && left < el.scrollLeft + ROW_HEADER_WIDTH + fc) el.scrollLeft = Math.max(0, left - ROW_HEADER_WIDTH - fc);
    else if (right > el.scrollLeft + el.clientWidth) el.scrollLeft = right - el.clientWidth;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selection.focus.row, selection.focus.col]);

  const condRules = activeSheet.condRules ?? [];
  const condStats = useMemo(() => condRules.map((r) => computeCondStats(r, (row, col) => values[cellKey({ row, col })] ?? null)), [condRules, values]);

  const activeRawText = editingCell ? editValue : activeCellData?.raw ?? "";

  return (
    <div className="space-y-4">
      <AutosaveBar autosave={autosave} what="spreadsheet" />
      <GamatoDesktopRecommended toolName="Sheet Studio" />

      <SheetToolbar
        format={activeFormat}
        onFormat={applyFormat}
        canUndo={history.canUndo}
        canRedo={history.canRedo}
        onUndo={() => history.undo()}
        onRedo={() => history.redo()}
        onInsertRow={insertRow}
        onInsertCol={insertCol}
        onDeleteRow={deleteRow}
        onDeleteCol={deleteCol}
        onImportCsv={importCsv}
        onExportCsv={exportCsv}
        onExportXlsx={exportXlsx}
        onExportPdf={exportPdf}
        onSort={sortSelection}
        onFill={fill}
        onBorders={applyBorders}
        onToggleFreezeRow={() => mutateActiveSheet((sh: SheetData) => ({ ...sh, frozenRow: !sh.frozenRow }))}
        onToggleFreezeCol={() => mutateActiveSheet((sh: SheetData) => ({ ...sh, frozenCol: !sh.frozenCol }))}
        frozenRow={!!activeSheet.frozenRow}
        frozenCol={!!activeSheet.frozenCol}
        onFind={() => { setFindOpen(true); setTimeout(() => findInputRef.current?.focus(), 0); }}
        onMerge={toggleMerge}
        onCond={() => setCondOpen((v) => !v)}
        onChart={() => setChartsOpen((v) => !v)}
        condOpen={condOpen}
        chartsOpen={chartsOpen}
      />

      {findOpen && (
        <div className="flex flex-wrap items-center gap-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 shadow-sm" role="search" aria-label={tr("Cari & ganti")}>
          <SearchIcon className="w-4 h-4 text-slate-400 shrink-0" aria-hidden="true" />
          <input ref={findInputRef} value={findText} onChange={(e) => setFindText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); findStep(e.shiftKey ? -1 : 1); } if (e.key === "Escape") { setFindOpen(false); gridWrapRef.current?.focus(); } }} placeholder={tr("Cari…")} aria-label={tr("Cari")} className="flex-1 min-w-[8rem] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-sm" />
          <input value={replaceText} onChange={(e) => setReplaceText(e.target.value)} placeholder={tr("Ganti dengan…")} aria-label={tr("Ganti dengan")} className="flex-1 min-w-[8rem] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-sm" />
          <button type="button" aria-label={tr("Kecocokan sebelumnya")} onClick={() => findStep(-1)} className="h-8 w-8 flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"><ChevronUp className="w-4 h-4" /></button>
          <button type="button" aria-label={tr("Kecocokan berikutnya")} onClick={() => findStep(1)} className="h-8 w-8 flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"><ChevronDown className="w-4 h-4" /></button>
          <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300"><input type="checkbox" checked={findCase} onChange={(e) => setFindCase(e.target.checked)} className="accent-indigo-600" />{tr("Huruf besar/kecil")}</label>
          <button type="button" onClick={replaceAll} disabled={!findText} className="h-8 px-3 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 disabled:opacity-40">{tr("Ganti semua")}</button>
          <button type="button" aria-label={tr("Tutup")} onClick={() => setFindOpen(false)} className="h-8 w-8 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"><X className="w-4 h-4" /></button>
        </div>
      )}

      {/* Formula bar */}
      <div className="flex items-center gap-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl px-3 py-2 shadow-sm">
        <span className="text-xs font-mono font-bold text-indigo-600 dark:text-indigo-400 w-14 shrink-0 text-center">
          {colIndexToLabel(activeAddr.col)}
          {activeAddr.row + 1}
        </span>
        <div className="w-px h-5 bg-slate-200 dark:bg-slate-700 shrink-0" />
        <input
          ref={formulaBarRef}
          value={activeRawText}
          onChange={(e) => {
            if (!editingCell) setEditingCell(activeAddr);
            setEditValue(e.target.value);
          }}
          onFocus={() => {
            if (!editingCell) beginEdit(activeAddr);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              editResolvedRef.current = true;
              commitEdit(activeAddr, editValue);
              const next = clampAddr({ row: activeAddr.row + 1, col: activeAddr.col }, activeSheet);
              setSelection({ anchor: next, focus: next });
              gridWrapRef.current?.focus();
            } else if (e.key === "Tab") {
              e.preventDefault();
              editResolvedRef.current = true;
              commitEdit(activeAddr, editValue);
              const next = clampAddr({ row: activeAddr.row, col: activeAddr.col + (e.shiftKey ? -1 : 1) }, activeSheet);
              setSelection({ anchor: next, focus: next });
              gridWrapRef.current?.focus();
            } else if (e.key === "Escape") {
              e.preventDefault();
              editResolvedRef.current = true;
              setEditingCell(null);
              gridWrapRef.current?.focus();
            }
          }}
          onBlur={() => {
            if (editResolvedRef.current) {
              editResolvedRef.current = false;
              return;
            }
            if (editingCell) commitEdit(activeAddr, editValue);
          }}
          placeholder={tr("Ketik nilai atau rumus, mis. =SUM(A1:A5)")}
          className="flex-1 bg-transparent text-sm text-slate-800 dark:text-slate-100 focus:outline-none font-mono"
        />
      </div>

      {info && <GamatoInlineAlert message={info} tone={msgStarts(info, "Gagal") || msgStarts(info, "Tidak") ? "error" : "info"} />}

      {/* Grid */}
      <div
        ref={gridWrapRef}
        tabIndex={0}
        onKeyDown={onGridKeyDown}
        onScroll={(e) => {
          const t = e.currentTarget.scrollTop;
          if (scrollRaf.current) cancelAnimationFrame(scrollRaf.current);
          scrollRaf.current = requestAnimationFrame(() => setScrollTop(t));
        }}
        onMouseUp={() => setIsSelecting(false)}
        onMouseLeave={() => setIsSelecting(false)}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-sm overflow-auto max-h-[65vh] focus:outline-none focus:ring-2 focus:ring-indigo-500/30"
      >
        <table className="border-collapse select-none" style={{ width: "max-content" }}>
          <thead>
            <tr>
              <th
                scope="col"
                aria-label={tr("Pilih semua")}
                onClick={() => setSelection({ anchor: { row: 0, col: 0 }, focus: { row: activeSheet.rowCount - 1, col: activeSheet.colCount - 1 } })}
                className="sticky top-0 left-0 z-30 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 cursor-pointer"
                style={{ width: ROW_HEADER_WIDTH, height: ROW_HEIGHT, minWidth: ROW_HEADER_WIDTH }}
              />
              {colHeaders.map((c) => (
                <th
                  key={c}
                  scope="col"
                  onClick={() => setSelection({ anchor: { row: 0, col: c }, focus: { row: activeSheet.rowCount - 1, col: c } })}
                  className="sticky top-0 z-20 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-400 cursor-pointer relative"
                  style={{ width: colWidthOf(c), minWidth: 40, height: ROW_HEIGHT }}
                >
                  {colIndexToLabel(c)}
                  <span
                    role="separator"
                    aria-orientation="vertical"
                    aria-label={tr("Ubah lebar kolom {0}", colIndexToLabel(c))}
                    onMouseDown={(e) => startResize(e, c)}
                    onClick={(e) => e.stopPropagation()}
                    onDoubleClick={(e) => { e.stopPropagation(); mutateActiveSheet((sh: SheetData) => { const w = { ...sh.colWidths }; delete w[c]; return { ...sh, colWidths: w }; }); }}
                    className="absolute top-0 right-0 h-full w-1.5 cursor-col-resize hover:bg-indigo-400/60"
                  />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rowIndices.map((r) => (
              <React.Fragment key={r}>
              {virtual && r === win.start && win.start > (activeSheet.frozenRow ? 1 : 0) && (
                <tr aria-hidden="true">
                  <td colSpan={spacerCols} style={{ height: (win.start - (activeSheet.frozenRow && win.start > 0 ? 1 : 0)) * ROW_HEIGHT, padding: 0, border: 0 }} />
                </tr>
              )}
              <tr>
                <th
                  scope="row"
                  className="sticky left-0 z-10 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs font-bold text-slate-600 dark:text-slate-400 text-center cursor-pointer"
                  style={{ width: ROW_HEADER_WIDTH, height: ROW_HEIGHT, top: r === 0 && activeSheet.frozenRow ? ROW_HEIGHT : undefined, zIndex: r === 0 && activeSheet.frozenRow ? 25 : undefined, position: "sticky" }}
                  onClick={() => setSelection({ anchor: { row: r, col: 0 }, focus: { row: r, col: activeSheet.colCount - 1 } })}
                >
                  {r + 1}
                </th>
                {colHeaders.map((c) => {
                  if (mergeInfo.covered.has(`${r},${c}`)) return null;
                  const mg = mergeInfo.anchors.get(`${r},${c}`);
                  const addr = { row: r, col: c };
                  const key = cellKey(addr);
                  const cellData = activeSheet.cells[key];
                  const val = values[key] ?? null;
                  const isActive = activeAddr.row === r && activeAddr.col === c;
                  const inSel = isInSelection(selection, addr);
                  const isEditing = editingCell && editingCell.row === r && editingCell.col === c;
                  const baseFmt = cellData?.format;
                  const co = condRules.length ? condOutcomeFor(condRules, condStats, r, c, val) : null;
                  const fmt = co ? { ...baseFmt, ...(co.bg ? { bg: co.bg } : {}), ...(co.color ? { color: co.color } : {}), ...(co.bold ? { bold: true } : {}) } : baseFmt;
                  const err = isErrorValue(val);
                  const fr = !!activeSheet.frozenRow && r === 0;
                  const fc = !!activeSheet.frozenCol && c === 0;
                  const frozenHere = fr || fc;
                  return (
                    <td
                      key={c}
                      rowSpan={mg ? mg.r2 - mg.r1 + 1 : undefined}
                      colSpan={mg ? mg.c2 - mg.c1 + 1 : undefined}
                      onMouseDown={() => {
                        keyNav.current = false;
                        setIsSelecting(true);
                        setSelection({ anchor: addr, focus: addr });
                        if (editingCell && (editingCell.row !== r || editingCell.col !== c)) commitEdit(editingCell, editValue);
                      }}
                      onMouseEnter={() => {
                        if (isSelecting) setSelection((prev) => ({ anchor: prev.anchor, focus: addr }));
                      }}
                      onDoubleClick={() => beginEdit(addr)}
                      className={cn(
                        "border relative p-0",
                        inSel ? "bg-indigo-50 dark:bg-indigo-500/10 border-indigo-200 dark:border-indigo-500/30" : "border-slate-200 dark:border-slate-700",
                        isActive && "outline outline-2 outline-indigo-500 z-[1]"
                      )}
                      style={{
                        width: mg ? Array.from({ length: mg.c2 - mg.c1 + 1 }, (_, k) => colWidthOf(mg.c1 + k)).reduce((a, b) => a + b, 0) : colWidthOf(c),
                        height: ROW_HEIGHT,
                        backgroundColor: !inSel ? fmt?.bg ?? (frozenHere ? "var(--gp-sheet-bg, #fff)" : undefined) : undefined,
                        ...(frozenHere ? { position: "sticky" as const, top: fr ? ROW_HEIGHT : undefined, left: fc ? ROW_HEADER_WIDTH : undefined, zIndex: fr && fc ? 24 : fr ? 22 : 8 } : {}),
                        ...(fmt?.borders?.t ? { borderTop: "1.5px solid #334155" } : {}),
                        ...(fmt?.borders?.b ? { borderBottom: "1.5px solid #334155" } : {}),
                        ...(fmt?.borders?.l ? { borderLeft: "1.5px solid #334155" } : {}),
                        ...(fmt?.borders?.r ? { borderRight: "1.5px solid #334155" } : {}),
                      }}
                    >
                      {isEditing ? (
                        <input
                          ref={editInputRef}
                          value={editValue}
                          onChange={(e) => setEditValue(e.target.value)}
                          onBlur={() => {
                            if (editResolvedRef.current) {
                              editResolvedRef.current = false;
                              return;
                            }
                            commitEdit(addr, editValue);
                          }}
                          className="absolute inset-0 w-full h-full px-1.5 text-sm bg-white dark:bg-slate-900 outline-none ring-2 ring-indigo-500 font-mono"
                        />
                      ) : (
                        <div
                          className={cn(
                            "px-1.5 h-full flex items-center text-sm truncate",
                            fmt?.bold && "font-bold",
                            fmt?.italic && "italic",
                            fmt?.underline && "underline",
                            fmt?.align === "center" && "justify-center",
                            fmt?.align === "right" && "justify-end",
                            err && "text-red-600 dark:text-red-400 font-semibold"
                          )}
                          style={{
                            color: !err ? fmt?.color : undefined,
                            ...(co?.bar ? { background: `linear-gradient(to right, ${co.bar.color}99 ${Math.round(co.bar.pct * 100)}%, transparent ${Math.round(co.bar.pct * 100)}%)` } : {}),
                          }}
                        >
                          {formatCellValue(val, fmt)}
                        </div>
                      )}
                    </td>
                  );
                })}
              </tr>
              </React.Fragment>
            ))}
            {virtual && win.end < activeSheet.rowCount - 1 && (
              <tr aria-hidden="true">
                <td colSpan={spacerCols} style={{ height: (activeSheet.rowCount - 1 - win.end) * ROW_HEIGHT, padding: 0, border: 0 }} />
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {condOpen && <CondPanel rules={condRules} selection={{ r1: normalizeRange(selection).r1, c1: normalizeRange(selection).c1, r2: normalizeRange(selection).r2, c2: normalizeRange(selection).c2 }} onAdd={addCondRule} onDelete={delCondRule} onClose={() => setCondOpen(false)} />}
      {chartsOpen && <ChartPanel charts={activeSheet.charts ?? []} valueAt={(row, col) => values[cellKey({ row, col })] ?? null} onAdd={addChart} onChange={changeChart} onDelete={delChart} />}

      {/* Bilah status: ringkasan sel terpilih */}
      {selStats && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 px-3 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-600 dark:text-slate-300" role="status" aria-live="polite">
          <span>{tr("Sel terpilih")}: {selStats.cells}</span>
          <span>{tr("Hitung")}: {selStats.count}</span>
          {selStats.count > 0 && (
            <>
              <span>{tr("Jumlah")}: {selStats.sum.toLocaleString(LOCALE, { maximumFractionDigits: 6 })}</span>
              <span>{tr("Rata-rata")}: {selStats.avg.toLocaleString(LOCALE, { maximumFractionDigits: 6 })}</span>
              <span>{tr("Min")}: {selStats.min.toLocaleString(LOCALE, { maximumFractionDigits: 6 })}</span>
              <span>{tr("Maks")}: {selStats.max.toLocaleString(LOCALE, { maximumFractionDigits: 6 })}</span>
            </>
          )}
        </div>
      )}

      {/* Sheet tabs */}
      <div className="flex items-center gap-1.5 flex-wrap">
        {sheets.map((s, i) => (
          <div
            key={i}
            className={cn(
              "group flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer",
              i === activeIdx
                ? "bg-indigo-600 border-indigo-600 text-white"
                : "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700"
            )}
            onClick={() => {
              setActiveIdx(i);
              setSelection({ anchor: { row: 0, col: 0 }, focus: { row: 0, col: 0 } });
            }}
          >
            <Table2 className="w-3.5 h-3.5" />
            {renamingSheet === i ? (
              <input
                autoFocus
                defaultValue={s.name}
                onBlur={(e) => {
                  renameSheet(i, e.target.value);
                  setRenamingSheet(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                  if (e.key === "Escape") setRenamingSheet(null);
                }}
                onClick={(e) => e.stopPropagation()}
                className="bg-white/20 rounded px-1 w-20 text-inherit outline-none"
              />
            ) : (
              <span onDoubleClick={(e) => { e.stopPropagation(); setRenamingSheet(i); }}>{s.name}</span>
            )}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setRenamingSheet(i);
              }}
              className="opacity-0 group-hover:opacity-100 transition-opacity"
              aria-label={tr("Ganti nama {0}", s.name)}
            >
              <Pencil className="w-3 h-3" />
            </button>
            {sheets.length > 1 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  removeSheet(i);
                }}
                className="opacity-0 group-hover:opacity-100 transition-opacity"
                aria-label={`Hapus ${s.name}`}
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>
        ))}
        <button
          type="button"
          onClick={addSheet}
          className="flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold border border-dashed border-slate-300 dark:border-slate-600 text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
        >
          <Plus className="w-3.5 h-3.5" />
          {tr("Sheet")}
        </button>
      </div>

      {isExporting && <p className="text-xs text-slate-400 dark:text-slate-500">{tr("Menyiapkan file untuk diunduh…")}</p>}
    </div>
  );
};

function colIndexFromLabel(label: string): number {
  let n = 0;
  for (let i = 0; i < label.length; i++) n = n * 26 + (label.toUpperCase().charCodeAt(i) - 64);
  return n - 1;
}
