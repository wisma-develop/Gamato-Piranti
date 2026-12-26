import { safeMsg } from "@/lib/safety";
import React, { useState } from "react";
import { Table2, Loader2, Zap } from "lucide-react";
import { downloadBlob } from "@/lib/file";
import { loadPdfDocument, extractPageTextItems, groupIntoLines } from "@/lib/pdfKit/pdfjsLazy";
import { linesToGrid, toNumberMaybe } from "@/lib/pdfKit/pdfLayout";
import { parsePages, invalidMessage } from "@/lib/pdfKit/pageSpec";
import { sheetsToXlsxBlob, type Cell, type SheetData } from "@/lib/xlsxWriter";
import { baseName } from "@/lib/pdfKit/source";
import { usePdfSource } from "@/hooks/usePdfSource";
import { PdfSourceBox } from "@/components/pdf/PdfSourceBox";
import { Btn, Input, Select } from "@/components/ui/primitives";
import { GamatoCheckbox } from "@/components/ui/GamatoCheckbox";
import { ToolInfoPanel } from "@/components/ui/ToolInfoPanel";
import { tr } from "@/i18n";

export const PdfToExcel: React.FC = () => {
  const src = usePdfSource();
  const [sheetMode, setSheetMode] = useState<"one" | "perPage">("one");
  const [numbers, setNumbers] = useState(true);
  const [bold, setBold] = useState(true);
  const [range, setRange] = useState("");
  const [isWorking, setIsWorking] = useState(false);
  const [res, setRes] = useState<{ text: string; tone: "success" | "error" | "warning" } | null>(null);
  const [preview, setPreview] = useState<string[][] | null>(null);

  const parsed = range.trim() ? parsePages(range, src.pageCount) : null;
  const rangeErr = parsed ? invalidMessage(parsed.invalid) : null;

  const handleRun = async () => {
    if (!src.bytes || !src.file) return;
    setRes(null); setPreview(null);
    setIsWorking(true);
    try {
      const pdf = await loadPdfDocument(src.bytes.slice().buffer as ArrayBuffer);
      const pages = parsed && parsed.set.length ? parsed.set.map((i) => i + 1) : Array.from({ length: pdf.numPages }, (_, i) => i + 1);
      const conv = (g: string[][]): Cell[][] => g.map((r) => r.map((c) => (numbers ? toNumberMaybe(c) : c)));
      const sheets: SheetData[] = [];
      let total = 0;
      let firstGrid: string[][] | null = null;
      for (const p of pages) {
        const lines = groupIntoLines(await extractPageTextItems(pdf, p));
        const grid = linesToGrid(lines);
        if (!grid.length) continue;
        total += grid.length;
        if (!firstGrid) firstGrid = grid;
        if (sheetMode === "perPage") sheets.push({ name: tr("Halaman {0}", p), rows: conv(grid), headerBold: bold });
        else if (!sheets.length) sheets.push({ name: baseName(src.file.name).slice(0, 31) || "Sheet1", rows: conv(grid), headerBold: bold });
        else sheets[0].rows.push(...conv(grid));
      }
      if (!total) {
        setRes({ text: tr("Tidak ada teks yang terdeteksi — kemungkinan PDF ini hasil scan gambar. Coba alat OCR PDF terlebih dahulu."), tone: "warning" });
        return;
      }
      downloadBlob(await sheetsToXlsxBlob(sheets), `${baseName(src.file.name)}.xlsx`);
      setPreview(firstGrid!.slice(0, 8));
      setRes({ text: tr("Berhasil dikonversi ke Excel ({0} baris terdeteksi).", total), tone: "success" });
    } catch (err: any) {
      setRes({ text: safeMsg(err) || tr("Gagal mengonversi PDF ke Excel."), tone: "error" });
    } finally {
      setIsWorking(false);
    }
  };

  return (
    <div className="grid lg:grid-cols-[1fr_320px] gap-6 items-start">
      <div className="space-y-5">
        <PdfSourceBox src={src} onReset={() => { setRes(null); setPreview(null); }} />
        {src.status === "ready" && (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 p-5 shadow-sm space-y-4" data-testid="xl-options">
            <p className="text-xs font-bold uppercase tracking-widest text-slate-400">{tr("Opsi")}</p>
            <div className="grid sm:grid-cols-2 gap-4">
              <Select label={tr("Susunan sheet")} value={sheetMode} onChange={(e) => setSheetMode(e.target.value as "one" | "perPage")}>
                <option value="one">{tr("Semua halaman dalam satu sheet")}</option>
                <option value="perPage">{tr("Satu sheet per halaman")}</option>
              </Select>
              <div>
                <Input label={tr("Halaman (kosong = semua)")} value={range} onChange={(e) => setRange(e.target.value)} placeholder={tr("contoh: 1-3,5")} />
                {rangeErr && <p className="mt-1 text-xs text-red-500">{rangeErr}</p>}
              </div>
            </div>
            <GamatoCheckbox checked={numbers} onChange={setNumbers} label={tr("Ubah teks angka menjadi angka sungguhan (mis. 1.250.000)")} />
            <GamatoCheckbox checked={bold} onChange={setBold} label={tr("Baris pertama sebagai header (tebal & dibekukan)")} />
          </div>
        )}
        {preview && (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-x-auto" data-testid="xl-preview">
            <p className="px-5 pt-4 text-xs font-bold uppercase tracking-widest text-slate-400">{tr("Pratinjau hasil")}</p>
            <table className="m-4 text-xs border-collapse">
              <tbody>
                {preview.map((r, i) => (
                  <tr key={i}>{r.map((c, j) => <td key={j} className={`border border-slate-200 dark:border-slate-700 px-2 py-1 ${i === 0 && bold ? "font-bold bg-slate-50 dark:bg-slate-800" : ""}`}>{c}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Btn onClick={handleRun} disabled={isWorking || src.status !== "ready" || !!rangeErr} className="w-full py-4 text-base" data-testid="xl-run">
          {isWorking ? <><Loader2 className="w-4 h-4 animate-spin" />{tr("Memproses…")}</> : <><Zap className="w-4 h-4" />{tr("Konversi ke Excel")}</>}
        </Btn>
      </div>
      <ToolInfoPanel
        icon={<Table2 className="w-5 h-5" />}
        label={tr("PDF → Excel")}
        desc={tr("Ekstrak tabel PDF ke .xlsx")}
        points={[tr("Kolom dideteksi dari posisi teks (rata kiri maupun kanan)."), tr("Angka dikenali (format Indonesia & internasional) jadi sel angka sungguhan."), tr("Bisa satu sheet atau satu sheet per halaman.")]}
        info={res?.text ?? null}
        infoTone={res?.tone ?? "success"}
      />
    </div>
  );
};
