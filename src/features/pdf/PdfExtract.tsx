import { safeMsg } from "@/lib/safety";
import React, { useState } from "react";
import { FilePlus, Loader2, Zap } from "lucide-react";
import { PDFDocument } from "pdf-lib";
import { stampGamatoBranding } from "@/lib/pdfBranding";
import { baseName } from "@/lib/pdfKit/source";
import { deliverFiles, pdfBlob, type OutFile } from "@/lib/pdfKit/output";
import { parseRanges } from "@/lib/pdfKit/pageSpec";
import { usePdfSource } from "@/hooks/usePdfSource";
import { useThumbDoc } from "@/hooks/useThumbDoc";
import { PdfSourceBox } from "@/components/pdf/PdfSourceBox";
import { PageSelector, usePageSelection } from "@/components/pdf/PageSelector";
import { Btn, Select } from "@/components/ui/primitives";
import { ToolInfoPanel } from "@/components/ui/ToolInfoPanel";
import { tr } from "@/i18n";

type OutMode = "one" | "each" | "ranges";

export const PdfExtract: React.FC = () => {
  const src = usePdfSource();
  const doc = useThumbDoc(src.bytes);
  const selection = usePageSelection(src.pageCount);
  const [outMode, setOutMode] = useState<OutMode>("one");
  const [isWorking, setIsWorking] = useState(false);
  const [res, setRes] = useState<{ text: string; tone: "success" | "error" } | null>(null);

  const picked = Array.from(selection.sel).sort((a, b) => a - b);

  const handleRun = async () => {
    if (!src.bytes || !src.file || !picked.length) return;
    setRes(null);
    setIsWorking(true);
    try {
      const srcDoc = await PDFDocument.load(src.bytes, { updateMetadata: false });
      const base = baseName(src.file.name);
      const groups: { pages: number[]; name: string }[] =
        outMode === "one"
          ? [{ pages: picked, name: "gamato-extract.pdf" }]
          : outMode === "each"
          ? picked.map((p) => ({ pages: [p], name: `gamato-${base}-hal-${p + 1}.pdf` }))
          : parseRanges(selection.spec, src.pageCount).groups.map((g) => ({ pages: g, name: `gamato-${base}-hal-${g[0] + 1}-${g[g.length - 1] + 1}.pdf` }));
      const files: OutFile[] = [];
      for (const g of groups) {
        const out = await PDFDocument.create();
        (await out.copyPages(srcDoc, g.pages)).forEach((p) => out.addPage(p));
        await stampGamatoBranding(out);
        files.push({ name: g.name, blob: pdfBlob(await out.save()) });
      }
      const kind = await deliverFiles(files, `gamato-${base}-ekstrak.zip`);
      setRes({
        text: kind === "zip" ? tr("{0} halaman diekstrak ke {1} file (ZIP).", picked.length, files.length) : tr("{0} halaman diekstrak.", picked.length),
        tone: "success",
      });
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
          <>
            <PageSelector doc={doc} pageCount={src.pageCount} selection={selection} specLabel={tr("Rentang Halaman")} />
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 p-5 shadow-sm">
              <Select label={tr("Hasil")} value={outMode} onChange={(e) => setOutMode(e.target.value as OutMode)}>
                <option value="one">{tr("Satu PDF berisi halaman terpilih")}</option>
                <option value="each">{tr("Satu PDF per halaman terpilih (ZIP)")}</option>
                <option value="ranges">{tr("Satu PDF per rentang, pisahkan dengan titik koma (ZIP)")}</option>
              </Select>
              {outMode === "ranges" && <p className="mt-2 text-xs text-slate-400">{tr("Contoh: 1-3; 5; 8-10 → tiga file.")}</p>}
            </div>
          </>
        )}
        <Btn onClick={handleRun} disabled={isWorking || src.status !== "ready" || !picked.length || !!selection.invalid} className="w-full py-4 text-base" data-testid="extract-run">
          {isWorking ? <><Loader2 className="w-4 h-4 animate-spin" />{tr("Memproses…")}</> : <><Zap className="w-4 h-4" />{tr("Ekstrak {0} Halaman", picked.length || "")}</>}
        </Btn>
      </div>
      <ToolInfoPanel
        icon={<FilePlus className="w-5 h-5" />}
        label={tr("Ekstrak")}
        desc={tr("Ambil halaman tertentu")}
        points={[tr("Ambil halaman tertentu saja."), tr("Klik thumbnail atau ketik rentang: 1-3,5,10."), tr("Bisa jadi satu PDF atau banyak file (ZIP).")]}
        info={res?.text ?? null}
        infoTone={res?.tone ?? "success"}
      />
    </div>
  );
};
