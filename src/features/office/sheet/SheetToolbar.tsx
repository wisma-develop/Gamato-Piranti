import React from "react";
import {
  Bold, Italic, Underline, AlignLeft, AlignCenter, AlignRight,
  Undo2, Redo2, Rows3, Columns3, Trash2, Download, Upload,
  ChevronDown, TableCellsMerge, PaintBucket, BarChart3, ArrowDownAZ, ArrowUpZA, ArrowDownToLine, ArrowRightToLine, Search, Snowflake, Grid2x2, PanelLeft,
} from "lucide-react";
import { cn } from "@/utils/cn";
import { GamatoColorPicker } from "@/components/ui/GamatoColorPicker";
import { GamatoSelect } from "@/components/ui/GamatoSelect";
import { GamatoTooltip } from "@/components/ui/GamatoTooltip";
import type { CellFormat, NumberFormat } from "./sheetModel";
import { AnchoredPortal, useOutsideClose } from "@/components/ui/AnchoredPortal";
import { tr } from "@/i18n";

const ToolBtn: React.FC<{ active?: boolean; onClick: () => void; title: string; children: React.ReactNode; disabled?: boolean }> = ({
  active,
  onClick,
  title,
  children,
  disabled,
}) => (
  <GamatoTooltip label={title}>
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={title}
      className={cn(
        "h-8 min-w-8 px-1.5 flex items-center justify-center rounded-lg border transition-colors text-sm",
        active
          ? "bg-indigo-600 border-indigo-600 text-white"
          : "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700",
        disabled && "opacity-40 pointer-events-none"
      )}
    >
      {children}
    </button>
  </GamatoTooltip>
);

const Sep: React.FC = () => <div className="w-px h-6 bg-slate-200 dark:bg-slate-700 mx-1 shrink-0" />;

export const SheetToolbar: React.FC<{
  format: CellFormat;
  onFormat: (patch: CellFormat) => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onInsertRow: () => void;
  onInsertCol: () => void;
  onDeleteRow: () => void;
  onDeleteCol: () => void;
  onImportCsv: (file: File) => void;
  onExportCsv: () => void;
  onExportXlsx: () => void;
  onExportPdf: () => void;
  onSort: (asc: boolean) => void;
  onFill: (dir: "down" | "right") => void;
  onBorders: (mode: "all" | "outer" | "bottom" | "top" | "none") => void;
  onToggleFreezeRow: () => void;
  onToggleFreezeCol: () => void;
  frozenRow: boolean;
  frozenCol: boolean;
  onFind: () => void;
  onMerge: () => void;
  onCond: () => void;
  onChart: () => void;
  condOpen: boolean;
  chartsOpen: boolean;
}> = ({ format, onFormat, canUndo, canRedo, onUndo, onRedo, onInsertRow, onInsertCol, onDeleteRow, onDeleteCol, onImportCsv, onExportCsv, onExportXlsx, onExportPdf, onSort, onFill, onBorders, onToggleFreezeRow, onToggleFreezeCol, frozenRow, frozenCol, onFind, onMerge, onCond, onChart, condOpen, chartsOpen }) => {
  const [borderOpen, setBorderOpen] = React.useState(false);
  const borderRef = React.useRef<HTMLDivElement>(null);
  const borderPopRef = React.useRef<HTMLDivElement | null>(null);
  useOutsideClose(borderOpen, [borderRef, borderPopRef], () => setBorderOpen(false));
  const importRef = React.useRef<HTMLInputElement>(null);
  const [exportOpen, setExportOpen] = React.useState(false);
  const exportRef = React.useRef<HTMLDivElement>(null);
  const exportPopRef = React.useRef<HTMLDivElement | null>(null);

  // Menu ekspor dirender di portal (document.body) agar tidak terpotong toolbar/kartu — periksa jangkar & panel.
  useOutsideClose(exportOpen, [exportRef, exportPopRef], () => setExportOpen(false));

  return (
    <div className="flex flex-wrap items-center gap-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-2 shadow-sm">
      <ToolBtn title={tr("Urungkan (Ctrl+Z)")} onClick={onUndo} disabled={!canUndo}>
        <Undo2 className="w-4 h-4" />
      </ToolBtn>
      <ToolBtn title={tr("Ulangi (Ctrl+Y)")} onClick={onRedo} disabled={!canRedo}>
        <Redo2 className="w-4 h-4" />
      </ToolBtn>
      <Sep />
      <ToolBtn title={tr("Tebal")} active={!!format.bold} onClick={() => onFormat({ bold: !format.bold })}>
        <Bold className="w-4 h-4" />
      </ToolBtn>
      <ToolBtn title={tr("Miring")} active={!!format.italic} onClick={() => onFormat({ italic: !format.italic })}>
        <Italic className="w-4 h-4" />
      </ToolBtn>
      <ToolBtn title={tr("Garis Bawah")} active={!!format.underline} onClick={() => onFormat({ underline: !format.underline })}>
        <Underline className="w-4 h-4" />
      </ToolBtn>
      <Sep />
      <ToolBtn title={tr("Rata Kiri")} active={(format.align ?? "left") === "left"} onClick={() => onFormat({ align: "left" })}>
        <AlignLeft className="w-4 h-4" />
      </ToolBtn>
      <ToolBtn title={tr("Rata Tengah")} active={format.align === "center"} onClick={() => onFormat({ align: "center" })}>
        <AlignCenter className="w-4 h-4" />
      </ToolBtn>
      <ToolBtn title={tr("Rata Kanan")} active={format.align === "right"} onClick={() => onFormat({ align: "right" })}>
        <AlignRight className="w-4 h-4" />
      </ToolBtn>
      <Sep />
      <div className="w-36">
        <GamatoSelect
          value={format.numberFormat ?? "general"}
          onChange={(e) => onFormat({ numberFormat: e.target.value as NumberFormat })}
          className="h-8 text-xs"
        >
          <option value="general">{tr("Umum")}</option>
          <option value="number">{tr("Angka (0.00)")}</option>
          <option value="integer">{tr("Bulat")}</option>
          <option value="percent">{tr("Persen (%)")}</option>
          <option value="currency">{tr("Mata Uang (Rp)")}</option>
          <option value="date">{tr("Tanggal")}</option>
        </GamatoSelect>
      </div>
      <Sep />
      <GamatoColorPicker compact label={tr("Warna isi sel")} value={format.bg ?? "#ffffff"} onChange={(hex) => onFormat({ bg: hex })} />
      <GamatoColorPicker compact label={tr("Warna teks sel")} value={format.color ?? "#0f172a"} onChange={(hex) => onFormat({ color: hex })} />
      <div className="relative" ref={borderRef}>
        <ToolBtn title={tr("Garis tepi sel")} active={borderOpen} onClick={() => setBorderOpen((v) => !v)}>
          <Grid2x2 className="w-4 h-4" />
        </ToolBtn>
        <AnchoredPortal anchorRef={borderRef} open={borderOpen} offset={6} panelRef={borderPopRef} role="menu" aria-label={tr("Garis tepi sel")} className="w-44 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg overflow-hidden">
          {([["all", tr("Semua garis")], ["outer", tr("Garis luar")], ["top", tr("Garis atas")], ["bottom", tr("Garis bawah")], ["none", tr("Tanpa garis")]] as const).map(([k, l]) => (
            <button key={k} type="button" role="menuitem" onClick={() => { onBorders(k); setBorderOpen(false); }} className="w-full text-left px-3.5 py-2 text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700">{l}</button>
          ))}
        </AnchoredPortal>
      </div>
      <ToolBtn title={tr("Gabung / pisah sel")} onClick={onMerge}>
        <TableCellsMerge className="w-4 h-4" />
      </ToolBtn>
      <ToolBtn title={tr("Format bersyarat")} active={condOpen} onClick={onCond}>
        <PaintBucket className="w-4 h-4" />
      </ToolBtn>
      <ToolBtn title={tr("Grafik")} active={chartsOpen} onClick={onChart}>
        <BarChart3 className="w-4 h-4" />
      </ToolBtn>
      <Sep />
      <ToolBtn title={tr("Urutkan A→Z (kolom aktif)")} onClick={() => onSort(true)}>
        <ArrowDownAZ className="w-4 h-4" />
      </ToolBtn>
      <ToolBtn title={tr("Urutkan Z→A (kolom aktif)")} onClick={() => onSort(false)}>
        <ArrowUpZA className="w-4 h-4" />
      </ToolBtn>
      <ToolBtn title={tr("Isi ke Bawah (Ctrl+D)")} onClick={() => onFill("down")}>
        <ArrowDownToLine className="w-4 h-4" />
      </ToolBtn>
      <ToolBtn title={tr("Isi ke Kanan (Ctrl+R)")} onClick={() => onFill("right")}>
        <ArrowRightToLine className="w-4 h-4" />
      </ToolBtn>
      <ToolBtn title={tr("Bekukan baris pertama")} active={frozenRow} onClick={onToggleFreezeRow}>
        <Snowflake className="w-4 h-4" />
      </ToolBtn>
      <ToolBtn title={tr("Bekukan kolom pertama")} active={frozenCol} onClick={onToggleFreezeCol}>
        <PanelLeft className="w-4 h-4" />
      </ToolBtn>
      <ToolBtn title={tr("Cari & ganti (Ctrl+F)")} onClick={onFind}>
        <Search className="w-4 h-4" />
      </ToolBtn>
      <Sep />
      <ToolBtn title={tr("Sisipkan Baris di Bawah")} onClick={onInsertRow}>
        <Rows3 className="w-4 h-4" />
      </ToolBtn>
      <ToolBtn title={tr("Sisipkan Kolom di Kanan")} onClick={onInsertCol}>
        <Columns3 className="w-4 h-4" />
      </ToolBtn>
      <ToolBtn title={tr("Hapus Baris Terpilih")} onClick={onDeleteRow}>
        <Trash2 className="w-4 h-4" />
      </ToolBtn>
      <ToolBtn title={tr("Hapus Kolom Terpilih")} onClick={onDeleteCol}>
        <Columns3 className="w-4 h-4 opacity-50" />
      </ToolBtn>
      <Sep />
      <ToolBtn title={tr("Impor CSV / Excel")} onClick={() => importRef.current?.click()}>
        <Upload className="w-4 h-4" />
      </ToolBtn>
      <input
        ref={importRef}
        type="file"
        accept=".csv,text/csv,.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onImportCsv(f);
          e.target.value = "";
        }}
      />
      <div className="relative ml-auto" ref={exportRef}>
        <button
          type="button"
          onClick={() => setExportOpen((v) => !v)}
          className="h-8 px-3 flex items-center gap-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold transition-colors"
        >
          <Download className="w-3.5 h-3.5" />
          {tr("Ekspor")}
          <ChevronDown className={cn("w-3 h-3 transition-transform", exportOpen && "rotate-180")} />
        </button>
        <AnchoredPortal anchorRef={exportRef} open={exportOpen} align="end" offset={6} panelRef={exportPopRef} role="menu" aria-label={tr("Ekspor")} className="w-44 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg overflow-hidden">
            {[
              { label: tr("Excel (.xlsx)"), fn: onExportXlsx },
              { label: tr("CSV (.csv)"), fn: onExportCsv },
              { label: tr("PDF (.pdf)"), fn: onExportPdf },
            ].map((opt) => (
              <button
                key={opt.label}
                type="button"
                onClick={() => {
                  opt.fn();
                  setExportOpen(false);
                }}
                className="w-full text-left px-3.5 py-2.5 text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
              >
                {opt.label}
              </button>
            ))}
        </AnchoredPortal>
      </div>
    </div>
  );
};
