import { safeMsg } from "@/lib/safety";
import React, { useState } from "react";
import { Trash2, Loader2, FileDown, FileText } from "lucide-react";
import { downloadBlob } from "@/lib/file";
import { renderDocx } from "@/lib/docRaster/docx";
import { renderPptx } from "@/lib/docRaster/pptx";
import { renderCsv, renderXlsx } from "@/lib/docRaster/xlsx";
import type { RasterDoc } from "@/lib/docRaster/core";
import { opsToPdf } from "@/lib/pdfKit/opsToPdf";
import { formatBytes, baseName } from "@/lib/pdfKit/source";
import { pdfBlob } from "@/lib/pdfKit/output";
import { Btn } from "@/components/ui/primitives";
import { Dropzone } from "@/components/ui/Dropzone";
import { ToolInfoPanel } from "@/components/ui/ToolInfoPanel";
import { GamatoInlineAlert } from "@/components/ui/GamatoInlineAlert";
import { GamatoCheckbox } from "@/components/ui/GamatoCheckbox";
import { tr } from "@/i18n";

export type OfficeKind = "word" | "excel" | "ppt";

const CFG: Record<OfficeKind, { exts: string[]; accept: string; label: string; legacy: RegExp; legacyHint: string }> = {
  word: { exts: ["docx"], accept: ".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document", label: ".docx", legacy: /\.(doc|rtf|odt)$/i, legacyHint: tr("Format .doc/.odt/.rtf lama belum didukung — simpan ulang sebagai .docx dulu.") },
  excel: { exts: ["xlsx", "xlsm", "csv", "tsv"], accept: ".xlsx,.xlsm,.csv,.tsv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv", label: ".xlsx / .csv", legacy: /\.(xls|ods)$/i, legacyHint: tr("Format .xls/.ods lama belum didukung — simpan ulang sebagai .xlsx dulu.") },
  ppt: { exts: ["pptx"], accept: ".pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation", label: ".pptx", legacy: /\.(ppt|odp)$/i, legacyHint: tr("Format .ppt/.odp lama belum didukung — simpan ulang sebagai .pptx dulu.") },
};

async function render(kind: OfficeKind, file: File, gridlines: boolean): Promise<RasterDoc> {
  if (kind === "word") return renderDocx(file);
  if (kind === "ppt") return renderPptx(file);
  return /\.(csv|tsv)$/i.test(file.name) ? renderCsv(file, { gridlines }) : renderXlsx(file, { gridlines });
}

export const OfficeToPdf: React.FC<{
  kind: OfficeKind;
  icon: React.ReactNode;
  title: string;
  desc: string;
  points: string[];
  outName: string;
}> = ({ kind, icon, title, desc, points, outName }) => {
  const cfg = CFG[kind];
  const [file, setFile] = useState<File | null>(null);
  const [isWorking, setIsWorking] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [res, setRes] = useState<{ text: string; tone: "success" | "error" } | null>(null);
  const [notes, setNotes] = useState<string[]>([]);
  const [warn, setWarn] = useState<string | null>(null);
  const [gridlines, setGridlines] = useState(true);
  const [isDragging, setIsDragging] = useState(false);

  const addFiles = (incoming: File[]) => {
    const f = incoming.find((x) => cfg.exts.includes(x.name.split(".").pop()?.toLowerCase() ?? ""));
    setRes(null); setNotes([]);
    if (f) { setFile(f); setWarn(null); }
    else {
      const legacy = incoming.find((x) => cfg.legacy.test(x.name));
      setWarn(legacy ? cfg.legacyHint : tr("Pilih file dengan format {0}.", cfg.label));
    }
  };

  const handleRun = async () => {
    if (!file) return;
    setRes(null); setNotes([]);
    setIsWorking(true);
    try {
      setProgress(tr("Membaca dokumen…"));
      const doc = await render(kind, file, gridlines);
      const { doc: pdf, fonts } = await opsToPdf(doc, {
        title: baseName(file.name),
        onProgress: (d, t) => setProgress(tr("Membuat halaman {0}/{1}…", d, t)),
      });
      pdf.setProducer("Gamato Piranti — WisDev");
      const bytes = await pdf.save();
      downloadBlob(pdfBlob(bytes), `${baseName(file.name)}-${outName}.pdf`);
      const extra: string[] = [...doc.notes];
      if (fonts.replacedTotal > 0) extra.push(tr("{0} karakter (mis. emoji/aksara non-Latin) tidak ada di font PDF dan diganti \"?\".", fonts.replacedTotal));
      setNotes(extra);
      setRes({ text: tr("Berhasil dikonversi ke PDF ({0} halaman).", doc.pages.length), tone: "success" });
    } catch (err: any) {
      setRes({ text: safeMsg(err) || tr("Gagal mengonversi dokumen."), tone: "error" });
    } finally {
      setIsWorking(false);
      setProgress(null);
    }
  };

  return (
    <div className="grid lg:grid-cols-[1fr_320px] gap-6 items-start">
      <div className="space-y-5">
        {!file ? (
          <Dropzone
            onFiles={addFiles}
            accept={cfg.accept}
            multiple={false}
            label={tr("Drop file {0} di sini", cfg.label)}
            sublabel={tr("atau klik untuk browse")}
            icon={<FileText className="w-8 h-8 text-slate-400 dark:text-slate-500" />}
            isDragging={isDragging}
            setIsDragging={setIsDragging}
          />
        ) : (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm flex items-center gap-3 px-5 py-3.5" data-testid="office-file">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-indigo-50 dark:bg-indigo-500/10 text-indigo-600 dark:text-indigo-300">{icon}</span>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-100 truncate">{file.name}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">{formatBytes(file.size)}</p>
            </div>
            <button type="button" onClick={() => { setFile(null); setRes(null); setNotes([]); }} className="p-2 text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-500/10 rounded-lg" aria-label={tr("Hapus file")}><Trash2 className="w-4 h-4" /></button>
          </div>
        )}
        {warn && <GamatoInlineAlert tone="warning" message={warn} />}
        {file && kind === "excel" && (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 p-5 shadow-sm">
            <GamatoCheckbox checked={gridlines} onChange={setGridlines} label={tr("Tampilkan garis kisi sel")} />
          </div>
        )}
        {notes.length > 0 && (
          <div className="rounded-2xl border border-amber-200 dark:border-amber-500/30 bg-amber-50/60 dark:bg-amber-500/5 p-4 space-y-1" data-testid="office-notes">
            <p className="text-xs font-bold uppercase tracking-widest text-amber-700 dark:text-amber-300">{tr("Catatan hasil konversi")}</p>
            {notes.map((n, i) => <p key={i} className="text-sm text-slate-700 dark:text-slate-300">• {n}</p>)}
          </div>
        )}
        <Btn onClick={handleRun} disabled={isWorking || !file} className="w-full py-4 text-base" data-testid="office-run">
          {isWorking ? <><Loader2 className="w-4 h-4 animate-spin" />{progress || tr("Memproses…")}</> : <><FileDown className="w-4 h-4" />{tr("Konversi ke PDF")}</>}
        </Btn>
      </div>
      <ToolInfoPanel icon={icon} label={title} desc={desc} points={points} info={res?.text ?? null} infoTone={res?.tone ?? "success"} />
    </div>
  );
};
