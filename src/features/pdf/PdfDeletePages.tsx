import { safeMsg } from "@/lib/safety";
import React, { useState } from "react";
import { FileX, Loader2, Zap } from "lucide-react";
import { PDFDocument } from "pdf-lib";
import { downloadBlob } from "@/lib/file";
import { stampGamatoBranding } from "@/lib/pdfBranding";
import { pdfBlob } from "@/lib/pdfKit/output";
import { usePdfSource } from "@/hooks/usePdfSource";
import { useThumbDoc } from "@/hooks/useThumbDoc";
import { PdfSourceBox } from "@/components/pdf/PdfSourceBox";
import { PageSelector, usePageSelection } from "@/components/pdf/PageSelector";
import { Btn } from "@/components/ui/primitives";
import { ToolInfoPanel } from "@/components/ui/ToolInfoPanel";
import { tr } from "@/i18n";

export const PdfDeletePages: React.FC = () => {
  const src = usePdfSource();
  const doc = useThumbDoc(src.bytes);
  const selection = usePageSelection(src.pageCount);
  const [isWorking, setIsWorking] = useState(false);
  const [res, setRes] = useState<{ text: string; tone: "success" | "error" } | null>(null);

  const removing = selection.sel.size;
  const allGone = src.pageCount > 0 && removing >= src.pageCount;

  const handleRun = async () => {
    if (!src.bytes || !removing || allGone) return;
    setRes(null);
    setIsWorking(true);
    try {
      const srcDoc = await PDFDocument.load(src.bytes, { updateMetadata: false });
      const keep = Array.from({ length: srcDoc.getPageCount() }, (_, i) => i).filter((i) => !selection.sel.has(i));
      const out = await PDFDocument.create();
      (await out.copyPages(srcDoc, keep)).forEach((p) => out.addPage(p));
      await stampGamatoBranding(out);
      downloadBlob(pdfBlob(await out.save()), "gamato-clean.pdf");
      setRes({ text: tr("{0} halaman dihapus. Sisa {1} halaman.", removing, keep.length), tone: "success" });
    } catch (err: any) {
      setRes({ text: safeMsg(err) || tr("Gagal memproses PDF."), tone: "error" });
    } finally {
      setIsWorking(false);
    }
  };

  return (
    <div className="grid lg:grid-cols-[1fr_320px] gap-6 items-start">
      <div className="space-y-5">
        <PdfSourceBox src={src} onReset={() => { selection.reset(); setRes(null); }} />
        {src.status === "ready" && (
          <PageSelector doc={doc} pageCount={src.pageCount} selection={selection} tone="remove" specLabel={tr("Halaman yang dihapus")} hint={tr("Klik halaman yang ingin DIBUANG (Shift+klik = rentang). Bisa juga ketik: 1-3, 5, ganjil, akhir.")} />
        )}
        {allGone && <p className="text-sm text-red-500">{tr("Tidak bisa menghapus semua halaman — sisakan minimal satu.")}</p>}
        <Btn onClick={handleRun} disabled={isWorking || src.status !== "ready" || !removing || allGone || !!selection.invalid} className="w-full py-4 text-base" data-testid="delete-run">
          {isWorking ? <><Loader2 className="w-4 h-4 animate-spin" />{tr("Memproses…")}</> : <><Zap className="w-4 h-4" />{tr("Hapus {0} Halaman", removing || "")}</>}
        </Btn>
      </div>
      <ToolInfoPanel
        icon={<FileX className="w-5 h-5" />}
        label={tr("Hapus Halaman")}
        desc={tr("Buang halaman")}
        points={[tr("Hapus halaman yang tidak dibutuhkan."), tr("Sisa halaman tetap utuh."), tr("Lihat thumbnail dulu sebelum menghapus.")]}
        info={res?.text ?? null}
        infoTone={res?.tone ?? "success"}
      />
    </div>
  );
};
