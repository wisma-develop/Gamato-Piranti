import { safeMsg } from "@/lib/safety";
import React, { useState } from "react";
import { FileText, Loader2, Zap } from "lucide-react";
import { downloadBlob } from "@/lib/file";
import { loadPdfDocument, extractPageTextItems, groupIntoLines, joinLineText } from "@/lib/pdfKit/pdfjsLazy";
import { linesToBlocks } from "@/lib/pdfKit/pdfLayout";
import { parsePages, invalidMessage } from "@/lib/pdfKit/pageSpec";
import { exportDocxFromBlocks } from "@/features/docs/richtext/exportDocx";
import type { BlockModel } from "@/features/docs/richtext/parseEditor";
import { baseName } from "@/lib/pdfKit/source";
import { usePdfSource } from "@/hooks/usePdfSource";
import { PdfSourceBox } from "@/components/pdf/PdfSourceBox";
import { Btn, Input } from "@/components/ui/primitives";
import { GamatoCheckbox } from "@/components/ui/GamatoCheckbox";
import { ToolInfoPanel } from "@/components/ui/ToolInfoPanel";
import { tr } from "@/i18n";

export const PdfToWord: React.FC = () => {
  const src = usePdfSource();
  const [smart, setSmart] = useState(true);
  const [range, setRange] = useState("");
  const [isWorking, setIsWorking] = useState(false);
  const [res, setRes] = useState<{ text: string; tone: "success" | "error" | "warning" } | null>(null);

  const parsed = range.trim() ? parsePages(range, src.pageCount) : null;
  const rangeErr = parsed ? invalidMessage(parsed.invalid) : null;

  const handleRun = async () => {
    if (!src.bytes || !src.file) return;
    setRes(null);
    setIsWorking(true);
    try {
      const pdf = await loadPdfDocument(src.bytes.slice().buffer as ArrayBuffer);
      const pages = parsed && parsed.set.length ? parsed.set.map((i) => i + 1) : Array.from({ length: pdf.numPages }, (_, i) => i + 1);
      const blocks: BlockModel[] = [];
      let hasText = false;
      for (const p of pages) {
        const lines = groupIntoLines(await extractPageTextItems(pdf, p));
        if (lines.length) hasText = true;
        if (smart) blocks.push(...linesToBlocks(lines));
        else lines.forEach((line) => blocks.push({ kind: "text", align: "left", runs: [{ text: joinLineText(line) }] }));
        if (p !== pages[pages.length - 1]) blocks.push({ kind: "text", align: "left", runs: [{ text: "" }] });
      }
      if (!hasText) {
        setRes({ text: tr("Tidak ada teks yang terdeteksi — kemungkinan PDF ini hasil scan gambar. Coba alat OCR PDF untuk membaca teksnya."), tone: "warning" });
        return;
      }
      const base = baseName(src.file.name);
      downloadBlob(await exportDocxFromBlocks(blocks, base), `${base}.docx`);
      setRes({ text: tr("Berhasil dikonversi ke Word ({0} halaman).", pages.length), tone: "success" });
    } catch (err: any) {
      setRes({ text: safeMsg(err) || tr("Gagal mengonversi PDF ke Word."), tone: "error" });
    } finally {
      setIsWorking(false);
    }
  };

  return (
    <div className="grid lg:grid-cols-[1fr_320px] gap-6 items-start">
      <div className="space-y-5">
        <PdfSourceBox src={src} onReset={() => setRes(null)} />
        {src.status === "ready" && (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 p-5 shadow-sm space-y-4" data-testid="word-options">
            <p className="text-xs font-bold uppercase tracking-widest text-slate-400">{tr("Opsi")}</p>
            <GamatoCheckbox checked={smart} onChange={setSmart} label={tr("Gabungkan baris menjadi paragraf & deteksi judul/daftar")} />
            <div>
              <Input label={tr("Halaman (kosong = semua)")} value={range} onChange={(e) => setRange(e.target.value)} placeholder={tr("contoh: 1-3,5")} />
              {rangeErr && <p className="mt-1 text-xs text-red-500">{rangeErr}</p>}
            </div>
          </div>
        )}
        <Btn onClick={handleRun} disabled={isWorking || src.status !== "ready" || !!rangeErr} className="w-full py-4 text-base" data-testid="word-run">
          {isWorking ? <><Loader2 className="w-4 h-4 animate-spin" />{tr("Memproses…")}</> : <><Zap className="w-4 h-4" />{tr("Konversi ke Word")}</>}
        </Btn>
      </div>
      <ToolInfoPanel
        icon={<FileText className="w-5 h-5" />}
        label={tr("PDF → Word")}
        desc={tr("Ekstrak teks PDF ke .docx")}
        points={[tr("Baris yang bersambung digabung jadi paragraf utuh."), tr("Judul (huruf besar), butir daftar, dan nomor terdeteksi otomatis."), tr("PDF hasil scan perlu OCR terlebih dahulu.")]}
        info={res?.text ?? null}
        infoTone={res?.tone ?? "success"}
      />
    </div>
  );
};
