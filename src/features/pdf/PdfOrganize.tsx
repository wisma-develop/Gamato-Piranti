import { safeMsg } from "@/lib/safety";
import React, { useMemo, useState } from "react";
import { SlidersHorizontal, Loader2, Zap, Trash2, Copy, RotateCw, FilePlus2, ArrowLeftRight, Undo2 } from "lucide-react";
import { PDFDocument, degrees } from "pdf-lib";
import { downloadBlob } from "@/lib/file";
import { stampGamatoBranding } from "@/lib/pdfBranding";
import { pdfBlob } from "@/lib/pdfKit/output";
import { parsePages, invalidMessage } from "@/lib/pdfKit/pageSpec";
import { usePdfSource } from "@/hooks/usePdfSource";
import { useThumbDoc } from "@/hooks/useThumbDoc";
import { PdfSourceBox } from "@/components/pdf/PdfSourceBox";
import { PdfThumbGrid, type ThumbItem } from "@/components/pdf/PdfThumbGrid";
import { Btn, Input } from "@/components/ui/primitives";
import { ToolInfoPanel } from "@/components/ui/ToolInfoPanel";
import { tr } from "@/i18n";

let uid = 0;
const nid = () => `o${++uid}`;
const norm = (d: number) => ((d % 360) + 360) % 360;
const fresh = (n: number): ThumbItem[] => Array.from({ length: n }, (_, i) => ({ id: nid(), page: i, rot: 0 }));

export const PdfOrganize: React.FC = () => {
  const src = usePdfSource();
  const doc = useThumbDoc(src.bytes);
  const [items, setItems] = useState<ThumbItem[]>([]);
  const [spec, setSpec] = useState("");
  const [specErr, setSpecErr] = useState<string | null>(null);
  const [isWorking, setIsWorking] = useState(false);
  const [res, setRes] = useState<{ text: string; tone: "success" | "error" } | null>(null);

  // Muat ulang daftar ketika berkas baru siap.
  React.useEffect(() => {
    if (src.status === "ready") setItems(fresh(src.pageCount)); else setItems([]);
  }, [src.status, src.bytes, src.pageCount]);

  const modified = useMemo(() => {
    if (items.length !== src.pageCount) return true;
    return items.some((it, i) => it.page !== i || norm(it.rot) !== 0);
  }, [items, src.pageCount]);

  const set = (next: ThumbItem[]) => { setItems(next); setRes(null); };
  const del = (i: number) => set(items.filter((_, k) => k !== i));
  const dup = (i: number) => { const n = items.slice(); n.splice(i + 1, 0, { ...items[i], id: nid() }); set(n); };
  const rot = (i: number) => set(items.map((it, k) => (k === i ? { ...it, rot: norm(it.rot + 90) } : it)));
  const blank = (i: number) => { const n = items.slice(); n.splice(i + 1, 0, { id: nid(), page: -1, rot: 0 }); set(n); };

  const applySpec = () => {
    const r = parsePages(spec, src.pageCount);
    setSpecErr(invalidMessage(r.invalid));
    if (!r.ordered.length) return;
    set(r.ordered.map((p) => ({ id: nid(), page: p, rot: 0 })));
  };

  const handleRun = async () => {
    if (!src.bytes || !items.length) return;
    setRes(null);
    setIsWorking(true);
    try {
      const srcDoc = await PDFDocument.load(src.bytes, { updateMetadata: false });
      const out = await PDFDocument.create();
      let lastSize: [number, number] = [srcDoc.getPage(0).getWidth(), srcDoc.getPage(0).getHeight()];
      for (const it of items) {
        if (it.page < 0) { out.addPage(lastSize); continue; }
        const [p] = await out.copyPages(srcDoc, [it.page]);
        if (norm(it.rot)) p.setRotation(degrees(norm(p.getRotation().angle + it.rot)));
        out.addPage(p);
        lastSize = [p.getWidth(), p.getHeight()];
      }
      await stampGamatoBranding(out);
      downloadBlob(pdfBlob(await out.save()), "gamato-organized.pdf");
      setRes({ text: tr("Halaman diatur ulang ({0} halaman).", items.length), tone: "success" });
    } catch (err: any) {
      setRes({ text: safeMsg(err) || tr("Gagal memproses PDF."), tone: "error" });
    } finally {
      setIsWorking(false);
    }
  };

  const ob = "grid h-6 w-6 place-items-center rounded-md bg-white/90 text-slate-700 shadow hover:bg-indigo-50";

  return (
    <div className="grid lg:grid-cols-[1fr_320px] gap-6 items-start">
      <div className="space-y-5">
        <PdfSourceBox src={src} onReset={() => { setSpec(""); setSpecErr(null); setRes(null); }} />
        {src.status === "ready" && (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden" data-testid="organize-panel">
            <div className="px-5 py-3 border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 flex flex-wrap items-center gap-2">
              <p className="text-sm font-bold text-slate-700 dark:text-slate-200 mr-auto" data-testid="org-count">{tr("{0} halaman di hasil", items.length)}</p>
              <Btn variant="ghost" className="!px-2.5 !py-1.5 text-xs" onClick={() => set(items.slice().reverse())}><ArrowLeftRight className="w-3.5 h-3.5" />{tr("Balik urutan")}</Btn>
              <Btn variant="ghost" className="!px-2.5 !py-1.5 text-xs" onClick={() => set(fresh(src.pageCount))}><Undo2 className="w-3.5 h-3.5" />{tr("Reset")}</Btn>
            </div>
            <div className="p-5 space-y-4">
              <div className="flex flex-col sm:flex-row gap-2 sm:items-end">
                <div className="flex-1">
                  <Input label={tr("Urutan Halaman Baru")} value={spec} onChange={(e) => setSpec(e.target.value)} placeholder={tr("contoh: 3,1,2,5-7")} data-testid="organize-spec" />
                </div>
                <Btn variant="secondary" onClick={applySpec} disabled={!spec.trim()} data-testid="organize-apply">{tr("Terapkan urutan")}</Btn>
              </div>
              {specErr ? <p className="text-xs text-red-500">{specErr}</p> : <p className="text-xs text-slate-400">{tr("Seret thumbnail untuk menukar posisi. Tombol di pojok: putar, gandakan, sisipkan halaman kosong, hapus. Halaman boleh diulang di teks (mis. 1,1,2).")}</p>}
              <div className="max-h-[560px] overflow-y-auto pr-1">
                <PdfThumbGrid
                  doc={doc}
                  items={items}
                  reorderable
                  onReorder={set}
                  badge={(it, i) => `${i + 1}${it.page >= 0 ? ` (${tr("hal.")} ${it.page + 1})` : ""}`}
                  renderOverlay={(_, i) => (
                    <>
                      <button type="button" aria-label={tr("Putar kanan")} onClick={(e) => { e.stopPropagation(); rot(i); }} className={ob}><RotateCw className="w-3.5 h-3.5" /></button>
                      <button type="button" aria-label={tr("Gandakan")} onClick={(e) => { e.stopPropagation(); dup(i); }} className={ob}><Copy className="w-3.5 h-3.5" /></button>
                      <button type="button" aria-label={tr("Sisipkan halaman kosong")} onClick={(e) => { e.stopPropagation(); blank(i); }} className={ob}><FilePlus2 className="w-3.5 h-3.5" /></button>
                      <button type="button" aria-label={tr("Hapus halaman")} onClick={(e) => { e.stopPropagation(); del(i); }} className={`${ob} !text-red-500`}><Trash2 className="w-3.5 h-3.5" /></button>
                    </>
                  )}
                />
              </div>
            </div>
          </div>
        )}
        <Btn onClick={handleRun} disabled={isWorking || src.status !== "ready" || !items.length || !modified} className="w-full py-4 text-base" data-testid="organize-run">
          {isWorking ? <><Loader2 className="w-4 h-4 animate-spin" />{tr("Memproses…")}</> : <><Zap className="w-4 h-4" />{tr("Simpan Urutan Baru")}</>}
        </Btn>
      </div>
      <ToolInfoPanel
        icon={<SlidersHorizontal className="w-5 h-5" />}
        label={tr("Atur Ulang")}
        desc={tr("Susun urutan halaman")}
        points={[tr("Susun ulang urutan halaman dengan menyeret thumbnail."), tr("Putar, gandakan, hapus, atau sisipkan halaman kosong."), tr("Atau ketik urutan: 3,1,2 untuk urutkan ulang.")]}
        info={res?.text ?? null}
        infoTone={res?.tone ?? "success"}
      />
    </div>
  );
};
