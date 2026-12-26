import { safeMsg } from "@/lib/safety";
import React, { useMemo, useState } from "react";
import { RotateCw, RotateCcw, Loader2, Zap, Undo2 } from "lucide-react";
import { PDFDocument, degrees } from "pdf-lib";
import { downloadBlob } from "@/lib/file";
import { stampGamatoBranding } from "@/lib/pdfBranding";
import { pdfBlob } from "@/lib/pdfKit/output";
import { formatPageSet } from "@/lib/pdfKit/pageSpec";
import { usePdfSource } from "@/hooks/usePdfSource";
import { useThumbDoc } from "@/hooks/useThumbDoc";
import { PdfSourceBox } from "@/components/pdf/PdfSourceBox";
import { PdfThumbGrid, makeThumbItems, type ThumbItem } from "@/components/pdf/PdfThumbGrid";
import { usePageSelection } from "@/components/pdf/PageSelector";
import { Btn, Input } from "@/components/ui/primitives";
import { ToolInfoPanel } from "@/components/ui/ToolInfoPanel";
import { tr } from "@/i18n";

const norm = (d: number) => ((d % 360) + 360) % 360;

export const PdfRotate: React.FC = () => {
  const src = usePdfSource();
  const doc = useThumbDoc(src.bytes);
  const selection = usePageSelection(src.pageCount);
  const [delta, setDelta] = useState<number[]>([]);
  const [isWorking, setIsWorking] = useState(false);
  const [res, setRes] = useState<{ text: string; tone: "success" | "error" } | null>(null);

  // Rotasi tambahan per halaman (relatif terhadap rotasi bawaan PDF).
  const d = delta.length === src.pageCount ? delta : Array.from({ length: src.pageCount }, () => 0);
  const items = useMemo<ThumbItem[]>(() => makeThumbItems(src.pageCount).map((it, i) => ({ ...it, rot: d[i] ?? 0 })), [src.pageCount, d]);
  const changed = d.filter((x) => norm(x) !== 0).length;
  const targets = selection.sel.size ? Array.from(selection.sel) : Array.from({ length: src.pageCount }, (_, i) => i);

  const apply = (by: number, only?: number[]) => {
    const next = d.slice();
    for (const i of only ?? targets) next[i] = norm((next[i] ?? 0) + by);
    setDelta(next);
    setRes(null);
  };

  const handleRun = async () => {
    if (!src.bytes || !changed) return;
    setRes(null);
    setIsWorking(true);
    try {
      const out = await PDFDocument.load(src.bytes, { updateMetadata: false });
      out.getPages().forEach((p, i) => {
        if (norm(d[i] ?? 0) !== 0) p.setRotation(degrees(norm(p.getRotation().angle + d[i])));
      });
      await stampGamatoBranding(out);
      downloadBlob(pdfBlob(await out.save()), "gamato-rotated.pdf");
      setRes({ text: tr("{0} halaman diputar.", changed), tone: "success" });
    } catch (err: any) {
      setRes({ text: safeMsg(err) || tr("Gagal memproses PDF."), tone: "error" });
    } finally {
      setIsWorking(false);
    }
  };

  const selLabel = selection.sel.size ? tr("{0} halaman terpilih", selection.sel.size) : tr("semua halaman");

  return (
    <div className="grid lg:grid-cols-[1fr_320px] gap-6 items-start">
      <div className="space-y-5">
        <PdfSourceBox src={src} onReset={() => { selection.reset(); setDelta([]); setRes(null); }} />
        {src.status === "ready" && (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden" data-testid="rotate-panel">
            <div className="px-5 py-3 border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 flex flex-wrap items-center gap-2">
              <p className="text-sm font-bold text-slate-700 dark:text-slate-200 mr-auto">{tr("Putar")}: {selLabel}</p>
              <Btn variant="secondary" className="!px-3 !py-1.5 text-xs" onClick={() => apply(270)} data-testid="rot-left"><RotateCcw className="w-3.5 h-3.5" />90° {tr("kiri")}</Btn>
              <Btn variant="secondary" className="!px-3 !py-1.5 text-xs" onClick={() => apply(90)} data-testid="rot-right"><RotateCw className="w-3.5 h-3.5" />90° {tr("kanan")}</Btn>
              <Btn variant="secondary" className="!px-3 !py-1.5 text-xs" onClick={() => apply(180)} data-testid="rot-180">180°</Btn>
              <Btn variant="ghost" className="!px-3 !py-1.5 text-xs" onClick={() => { setDelta(Array.from({ length: src.pageCount }, () => 0)); setRes(null); }}><Undo2 className="w-3.5 h-3.5" />{tr("Reset")}</Btn>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <Input label={tr("Pilih halaman (kosong = semua)")} value={selection.spec} onChange={(e) => selection.setSpec(e.target.value)} placeholder={tr("contoh: 1-3,5 atau ganjil")} data-testid="page-spec" />
                {selection.invalid && <p className="mt-1.5 text-xs text-red-500">{selection.invalid}</p>}
                <div className="mt-2 flex flex-wrap gap-2">
                  <Btn variant="ghost" className="!px-2.5 !py-1 text-xs" onClick={() => selection.setSel(Array.from({ length: src.pageCount }, (_, i) => i).filter((i) => i % 2 === 0))}>{tr("Ganjil")}</Btn>
                  <Btn variant="ghost" className="!px-2.5 !py-1 text-xs" onClick={() => selection.setSel(Array.from({ length: src.pageCount }, (_, i) => i).filter((i) => i % 2 === 1))}>{tr("Genap")}</Btn>
                  <Btn variant="ghost" className="!px-2.5 !py-1 text-xs" onClick={() => selection.setSel([])}>{tr("Semua halaman")}</Btn>
                </div>
              </div>
              <div className="max-h-[540px] overflow-y-auto pr-1">
                <PdfThumbGrid
                  doc={doc}
                  items={items}
                  selected={new Set(Array.from(selection.sel).map((i) => `p${i}`))}
                  onItemClick={(it) => {
                    const next = new Set(selection.sel);
                    if (next.has(it.page)) next.delete(it.page); else next.add(it.page);
                    selection.setSel(next);
                  }}
                  badge={(it, i) => `${i + 1}${norm(d[it.page] ?? 0) ? ` · +${norm(d[it.page])}°` : ""}`}
                  renderOverlay={(it) => (
                    <>
                      <button type="button" aria-label={tr("Putar kiri")} onClick={(e) => { e.stopPropagation(); apply(270, [it.page]); }} className="grid h-6 w-6 place-items-center rounded-md bg-white/90 text-slate-700 shadow hover:bg-indigo-50"><RotateCcw className="w-3.5 h-3.5" /></button>
                      <button type="button" aria-label={tr("Putar kanan")} onClick={(e) => { e.stopPropagation(); apply(90, [it.page]); }} className="grid h-6 w-6 place-items-center rounded-md bg-white/90 text-slate-700 shadow hover:bg-indigo-50"><RotateCw className="w-3.5 h-3.5" /></button>
                    </>
                  )}
                />
              </div>
              {changed > 0 && <p className="text-xs text-slate-500" data-testid="rot-summary">{tr("{0} halaman akan diputar", changed)}: {formatPageSet(d.map((x, i) => (norm(x) ? i : -1)).filter((i) => i >= 0))}</p>}
            </div>
          </div>
        )}
        <Btn onClick={handleRun} disabled={isWorking || src.status !== "ready" || !changed} className="w-full py-4 text-base" data-testid="rotate-run">
          {isWorking ? <><Loader2 className="w-4 h-4 animate-spin" />{tr("Memproses…")}</> : <><Zap className="w-4 h-4" />{tr("Putar Halaman")}</>}
        </Btn>
      </div>
      <ToolInfoPanel
        icon={<RotateCw className="w-5 h-5" />}
        label={tr("Putar")}
        desc={tr("Rotasi halaman")}
        points={[tr("Putar halaman yang miring."), tr("Putar semua, halaman terpilih, atau satu per satu lewat thumbnail."), tr("Putaran ditambahkan ke rotasi bawaan halaman — pratinjau sama dengan hasil.")]}
        info={res?.text ?? null}
        infoTone={res?.tone ?? "success"}
      />
    </div>
  );
};
