import { safeMsg } from "@/lib/safety";
import React, { useState } from "react";
import { FileDown, Loader2, Zap } from "lucide-react";
import { downloadBlob } from "@/lib/file";
import { compressPdf, type CompressLevel } from "@/lib/pdfCompress";
import { baseName, formatBytes } from "@/lib/pdfKit/source";
import { pdfBlob } from "@/lib/pdfKit/output";
import { usePdfSource } from "@/hooks/usePdfSource";
import { PdfSourceBox } from "@/components/pdf/PdfSourceBox";
import { Btn } from "@/components/ui/primitives";
import { GamatoCheckbox } from "@/components/ui/GamatoCheckbox";
import { ToolInfoPanel } from "@/components/ui/ToolInfoPanel";
import { cn } from "@/utils/cn";
import { tr } from "@/i18n";

export const PdfCompress: React.FC = () => {
  const src = usePdfSource();
  const [level, setLevel] = useState<CompressLevel>("medium");
  const [strip, setStrip] = useState(false);
  const [fastWeb, setFastWeb] = useState(false);
  const [isWorking, setIsWorking] = useState(false);
  const [res, setRes] = useState<{ text: string; tone: "success" | "error" | "warning" } | null>(null);
  const [result, setResult] = useState<{ original: number; compressed: number; images: number } | null>(null);

  const handleRun = async () => {
    if (!src.bytes || !src.file) return;
    setRes(null); setResult(null);
    setIsWorking(true);
    try {
      const r = await compressPdf(src.bytes, level, undefined, { stripMetadata: strip, linearize: fastWeb });
      setResult({ original: r.originalSize, compressed: r.compressedSize, images: r.imagesProcessed });
      if (r.keptOriginal) {
        downloadBlob(pdfBlob(r.bytes), `${baseName(src.file.name)}-compressed-${level}.pdf`);
        setRes({ text: tr("File ini sudah sangat optimal — tidak ada yang bisa dihemat. Berkas asli diunduh apa adanya."), tone: "warning" });
      } else {
        downloadBlob(pdfBlob(r.bytes), `gamato-compressed-${level}.pdf`);
        const pct = Math.round((1 - r.compressedSize / r.originalSize) * 100);
        setRes({ text: tr("PDF dikompres: hemat {0}% ({1} gambar dioptimalkan).", pct, r.imagesProcessed), tone: "success" });
      }
    } catch (err: any) {
      setRes({ text: safeMsg(err) || tr("Gagal memproses PDF."), tone: "error" });
    } finally {
      setIsWorking(false);
    }
  };

  return (
    <div className="grid lg:grid-cols-[1fr_320px] gap-6 items-start">
      <div className="space-y-5">
        <PdfSourceBox src={src} onReset={() => { setRes(null); setResult(null); }} />

        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 p-5 shadow-sm space-y-3" data-testid="compress-options">
          <p className="text-sm font-bold text-slate-700 dark:text-slate-200">{tr("Tingkat Kompresi")}</p>
          <div className="grid grid-cols-3 gap-2">
            {(["low", "medium", "high"] as const).map((l) => (
              <button
                key={l}
                type="button"
                onClick={() => setLevel(l)}
                data-testid={`level-${l}`}
                className={cn("py-2.5 rounded-xl text-sm font-semibold border-2 transition-all capitalize",
                  level === l ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300" : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-slate-300")}
              >
                {l === "low" ? tr("Ringan") : l === "medium" ? tr("Sedang") : tr("Tinggi")}
              </button>
            ))}
          </div>
          <p className="text-xs text-slate-400 dark:text-slate-500">
            {level === "low" && tr("Kualitas gambar tetap tinggi, penghematan ukuran moderat.")}
            {level === "medium" && tr("Keseimbangan terbaik antara kualitas dan ukuran file.")}
            {level === "high" && tr("Penghematan ukuran maksimal, gambar dikompres & diperkecil lebih agresif.")}
          </p>
          <div className="pt-2 space-y-2.5 border-t border-slate-100 dark:border-slate-800">
            <GamatoCheckbox checked={strip} onChange={setStrip} label={tr("Hapus metadata (judul, penulis, XMP)")} />
            <GamatoCheckbox checked={fastWeb} onChange={setFastWeb} label={tr("Optimalkan untuk web (Fast Web View)")} />
          </div>
        </div>

        {result && (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 p-5 shadow-sm" data-testid="compress-result">
            <div className="flex items-center justify-between text-sm">
              <div className="text-center flex-1">
                <p className="text-slate-400 dark:text-slate-500 text-xs mb-1">{tr("Sebelum")}</p>
                <p className="font-bold text-slate-700 dark:text-slate-200">{formatBytes(result.original)}</p>
              </div>
              <div className="text-indigo-500 font-bold text-lg px-3">→</div>
              <div className="text-center flex-1">
                <p className="text-slate-400 dark:text-slate-500 text-xs mb-1">{tr("Sesudah")}</p>
                <p className="font-bold text-green-600 dark:text-green-400">{formatBytes(result.compressed)}</p>
              </div>
            </div>
          </div>
        )}

        <Btn onClick={handleRun} disabled={isWorking || src.status !== "ready"} className="w-full py-4 text-base" data-testid="compress-run">
          {isWorking ? <><Loader2 className="w-4 h-4 animate-spin" />{tr("Mengompres gambar & struktur PDF…")}</> : <><Zap className="w-4 h-4" />{tr("Kompres PDF")}</>}
        </Btn>
      </div>

      <ToolInfoPanel
        icon={<FileDown className="w-5 h-5" />}
        label={tr("Kompres PDF")}
        desc={tr("Kurangi ukuran file")}
        points={[
          tr("Gambar JPEG di dalam PDF diperkecil & dikompres ulang — penghemat ukuran terbesar."),
          tr("Gambar hasil scan/screenshot (Flate) ikut dikonversi pada level Sedang/Tinggi."),
          tr("Struktur PDF dipadatkan (qpdf) untuk file berbasis teks."),
          tr("Tidak pernah menghasilkan file lebih besar dari aslinya."),
        ]}
        info={res?.text ?? null}
        infoTone={res?.tone ?? "success"}
      />
    </div>
  );
};
