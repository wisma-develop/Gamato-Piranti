import { safeMsg } from "@/lib/safety";
import React, { useEffect, useRef, useState } from "react";
import { PenSquare, Type, Square, Trash2, Loader2, Zap } from "lucide-react";
import { PDFDocument, rgb, pushGraphicsState, popGraphicsState, concatTransformationMatrix } from "pdf-lib";
import { pageGeo, visibleMatrix } from "@/lib/pdfKit/pageGeometry";
import { PdfFonts } from "@/lib/pdfKit/pdfFonts";
import { pdfBlob } from "@/lib/pdfKit/output";
import { usePdfSource } from "@/hooks/usePdfSource";
import { PdfSourceBox } from "@/components/pdf/PdfSourceBox";
import { cn } from "@/utils/cn";
import { downloadBlob } from "@/lib/file";
import { stampGamatoBranding } from "@/lib/pdfBranding";
import { Input, Textarea, Btn, Label } from "@/components/ui/primitives";
import { GamatoPdfPage } from "@/components/ui/GamatoPdfPage";
import { GamatoSlider } from "@/components/ui/GamatoSlider";
import { GamatoColorPicker } from "@/components/ui/GamatoColorPicker";
import { GamatoDesktopRecommended } from "@/components/ui/GamatoDesktopRecommended";
import { ToolInfoPanel } from "@/components/ui/ToolInfoPanel";
import { GamatoInlineAlert } from "@/components/ui/GamatoInlineAlert";
import { useHistoryState, useDebouncedCommit } from "@/hooks/useHistoryState";
import { UndoRedoBar } from "@/components/ui/UndoRedoBar";
import { msgStarts, tr } from "@/i18n";

const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), max);
const makeId = () => Math.random().toString(36).slice(2, 9);

interface EditElement {
  id: string;
  type: "text" | "box";
  page: number;
  x: number;
  y: number;
  w: number;
  h: number;
  text: string;
  fontSize: number;
  color: string;
  opacity: number;
}

export const PdfEdit: React.FC = () => {
  const src = usePdfSource();
  const file = src.status === "ready" ? src.file : null;
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [pageCount, setPageCount] = useState(0);
  const [pageSizes, setPageSizes] = useState<{ w: number; h: number }[]>([]);
  const [activePage, setActivePage] = useState(1);
  // Elemen anotasi (teks/kotak) punya riwayat Undo/Redo penuh. Menyeret &
  // mengetik digabung jadi satu langkah setelah jeda; tambah/hapus elemen
  // langsung commit.
  const elementsHistory = useHistoryState<EditElement[]>([]);
  const elements = elementsHistory.state;
  const setElements = elementsHistory.set;
  const { schedule: scheduleElementsCommit, flushNow: flushElementsCommit } = useDebouncedCommit(elementsHistory.commit, 600);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [isWorking, setIsWorking] = useState(false);
  const [info, setInfo] = useState<string | null>(null);
  const placeholderRef = useRef<HTMLDivElement>(null);

  const selected = elements.find((e) => e.id === selectedId) || null;
  const updateSelected = (patch: Partial<EditElement>, opts?: { continuous?: boolean }) => {
    if (!selectedId) return;
    setElements((prev) => prev.map((e) => (e.id === selectedId ? { ...e, ...patch } : e)), { commit: !opts?.continuous });
    if (opts?.continuous) scheduleElementsCommit();
  };

  // PDF baru siap (sudah didekripsi/diperbaiki) → siapkan pratinjau & mulai riwayat baru.
  useEffect(() => {
    if (src.status !== "ready" || !src.bytes || !src.info) { setObjectUrl((u) => { if (u) URL.revokeObjectURL(u); return null; }); return; }
    const url = URL.createObjectURL(new Blob([src.bytes as unknown as BlobPart], { type: "application/pdf" }));
    setObjectUrl((u) => { if (u) URL.revokeObjectURL(u); return url; });
    setPageCount(src.pageCount);
    setPageSizes(src.info.pageSizes.map((p, i) => (src.info!.rotations[i] % 180 === 90 ? { w: p.h, h: p.w } : p)));
    setActivePage(1);
    elementsHistory.reset([]); // file baru = mulai riwayat baru
    setSelectedId(null);
    setInfo(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src.status, src.bytes]);

  const addElement = (type: "text" | "box") => {
    const el: EditElement = {
      id: makeId(),
      type,
      page: activePage,
      x: 0.3,
      y: 0.4,
      w: type === "text" ? 0.3 : 0.25,
      h: type === "text" ? 0.06 : 0.1,
      text: type === "text" ? tr("Teks baru") : "",
      fontSize: 16,
      color: type === "text" ? "#0f172a" : "#fde047",
      opacity: type === "text" ? 100 : 55,
    };
    setElements((prev) => [...prev, el]);
    setSelectedId(el.id);
  };

  const removeElement = (id: string) => {
    setElements((prev) => prev.filter((e) => e.id !== id));
    if (selectedId === id) setSelectedId(null);
  };

  const startDrag = (id: string) => (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setSelectedId(id);
    const rect = placeholderRef.current?.getBoundingClientRect();
    const el = elements.find((x) => x.id === id);
    if (!rect || !el) return;
    const startX = e.clientX;
    const startY = e.clientY;
    const start = { x: el.x, y: el.y };
    const onMove = (ev: PointerEvent) => {
      const dx = (ev.clientX - startX) / rect.width;
      const dy = (ev.clientY - startY) / rect.height;
      setElements((prev) => prev.map((it) => (it.id === id ? { ...it, x: clamp(start.x + dx, 0, 1 - it.w), y: clamp(start.y + dy, 0, 1 - it.h) } : it)), { commit: false });
      scheduleElementsCommit();
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      flushElementsCommit(); // seret selesai → satu langkah Undo
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const visibleElements = elements.filter((e) => e.page === activePage);
  const pageAspect = pageSizes[activePage - 1] ? `${pageSizes[activePage - 1].w} / ${pageSizes[activePage - 1].h}` : "1 / 1.414";

  const handleApply = async () => {
    if (!src.bytes || !elements.length) return;
    setInfo(null);
    setIsWorking(true);
    try {
      const pdfDoc = await PDFDocument.load(src.bytes, { updateMetadata: false });
      const fonts = new PdfFonts(pdfDoc);
      const pages = pdfDoc.getPages();

      for (const el of elements) {
        const page = pages[clamp(el.page - 1, 0, pages.length - 1)];
        const geo = pageGeo(page); // koordinat tampilan: memperhitungkan /Rotate & CropBox
        const width = geo.vw, height = geo.vh;
        const h = el.color.replace("#", "");
        const color = rgb(parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255);
        const x = el.x * width;
        const yTop = (1 - el.y) * height;

        page.pushOperators(pushGraphicsState(), concatTransformationMatrix(...visibleMatrix(geo)));
        if (el.type === "box") {
          const w = el.w * width;
          const boxH = el.h * height;
          page.drawRectangle({ x, y: yTop - boxH, width: w, height: boxH, color, opacity: el.opacity / 100 });
        } else {
          const picked = await fonts.pick(el.text, "sans");
          page.drawText(picked.text, { x, y: yTop - el.fontSize, size: el.fontSize, font: picked.font, color, opacity: el.opacity / 100, maxWidth: el.w * width });
        }
        page.pushOperators(popGraphicsState());
      }

      await stampGamatoBranding(pdfDoc);
      downloadBlob(pdfBlob(await pdfDoc.save()), "gamato-edited.pdf");
      setInfo(tr("{0} elemen berhasil ditambahkan ke PDF.", elements.length));
    } catch (err: any) {
      setInfo("" + (safeMsg(err) || tr("Gagal menerapkan perubahan.")));
    } finally {
      setIsWorking(false);
    }
  };

  return (
    <div className="space-y-6">
      <GamatoDesktopRecommended toolName="Edit PDF" />
      <div className="grid lg:grid-cols-[1fr_340px] gap-6 items-start">
      <div className="space-y-5">
        {!file ? (
          <PdfSourceBox src={src} onReset={() => setInfo(null)} />
        ) : (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3 bg-slate-50 dark:bg-slate-800 border-b border-slate-100 dark:border-slate-800">
              <p className="text-sm font-bold text-slate-700 dark:text-slate-200 truncate">{file.name}</p>
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => { src.clear(); elementsHistory.reset([]); setSelectedId(null); setInfo(null); }} className="text-xs text-red-500 font-semibold hover:text-red-700 shrink-0">{tr("Ganti File")}</button>
                <Input value={activePage} onChange={(e) => setActivePage(clamp(parseInt(e.target.value.replace(/\D/g, "")) || 1, 1, pageCount))} className="w-16 py-1.5 text-center" />
                <span className="text-xs text-slate-400 dark:text-slate-500">/ {pageCount}</span>
              </div>
            </div>
            <div className="grid md:grid-cols-2 gap-0">
              <GamatoPdfPage src={objectUrl} page={activePage} height={440} />
              <div className="p-4 bg-slate-100 dark:bg-slate-950 flex items-center justify-center">
                <div ref={placeholderRef} className="relative bg-white dark:bg-slate-800 border-2 border-dashed border-slate-300 dark:border-slate-600 rounded shadow max-w-full" style={{ width: "min(100%, 300px)", aspectRatio: pageAspect }}>
                  {visibleElements.map((el) => (
                    <div
                      key={el.id}
                      onPointerDown={startDrag(el.id)}
                      onClick={() => setSelectedId(el.id)}
                      className={cn(
                        "absolute cursor-move touch-none flex items-center overflow-hidden text-[9px] px-0.5",
                        el.type === "box" ? "" : "border border-dashed",
                        selectedId === el.id && "outline outline-2 outline-indigo-500"
                      )}
                      style={{
                        left: `${el.x * 100}%`,
                        top: `${el.y * 100}%`,
                        width: `${el.w * 100}%`,
                        height: `${el.h * 100}%`,
                        backgroundColor: el.type === "box" ? el.color : "transparent",
                        opacity: el.type === "box" ? el.opacity / 100 : 1,
                        borderColor: el.color,
                        color: el.color,
                      }}
                    >
                      {el.type === "text" ? el.text : ""}
                    </div>
                  ))}
                </div>
              </div>
            </div>
            <p className="text-xs text-slate-400 dark:text-slate-500 px-5 py-2 border-t border-slate-100 dark:border-slate-800">
              {tr("Kiri: pratinjau halaman asli. Kanan: geser elemen untuk mengatur posisi.")}
            </p>
          </div>
        )}

        {info && <GamatoInlineAlert message={info} tone={msgStarts(info, "Gagal") ? "error" : "success"} />}

        <Btn onClick={handleApply} disabled={isWorking || !file || !elements.length} className="w-full py-4 text-base">
          {isWorking ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              {tr("Memproses…")}
            </>
          ) : (
            <>
              <Zap className="w-4 h-4" />
              {tr("Terapkan & Unduh")}
            </>
          )}
        </Btn>
      </div>

      <div className="space-y-4">
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold uppercase tracking-widest text-slate-400 dark:text-slate-500">{tr("Elemen")}</p>
            <div className="flex items-center gap-2">
              <UndoRedoBar canUndo={elementsHistory.canUndo} canRedo={elementsHistory.canRedo} onUndo={elementsHistory.undo} onRedo={elementsHistory.redo} hideLabel />
              <div className="flex gap-1.5">
              <button type="button" onClick={() => addElement("text")} disabled={!file} className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 flex items-center gap-1 disabled:opacity-40">
                <Type className="w-3.5 h-3.5" /> {tr("Teks")}
              </button>
              <button type="button" onClick={() => addElement("box")} disabled={!file} className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 flex items-center gap-1 disabled:opacity-40">
                <Square className="w-3.5 h-3.5" /> {tr("Kotak")}
              </button>
              </div>
            </div>
          </div>
          <div className="space-y-1.5">
            {elements.map((el) => (
              <button
                key={el.id}
                type="button"
                onClick={() => {
                  setSelectedId(el.id);
                  setActivePage(el.page);
                }}
                className={cn("w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm text-left", selectedId === el.id ? "bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300" : "hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300")}
              >
                <span className="truncate flex-1">{tr("Hal.{0} —", el.page)}{" "}{el.type === "text" ? el.text || tr("(teks)") : tr("Kotak")}
                </span>
                <Trash2
                  className="w-3.5 h-3.5 text-slate-400 hover:text-red-500 shrink-0 ml-2"
                  onClick={(e) => {
                    e.stopPropagation();
                    removeElement(el.id);
                  }}
                />
              </button>
            ))}
            {!elements.length && <p className="text-xs text-slate-400 dark:text-slate-500">{tr("Belum ada elemen. Tambah Teks atau Kotak di atas.")}</p>}
          </div>
        </div>

        {selected && (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 p-5 shadow-sm space-y-4">
            <p className="text-xs font-bold uppercase tracking-widest text-slate-400 dark:text-slate-500">{tr("Edit Elemen")}</p>
            {selected.type === "text" && (
              <>
                <Textarea label={tr("Isi Teks")} rows={2} value={selected.text} onChange={(e) => updateSelected({ text: e.target.value }, { continuous: true })} />
                <Input label={tr("Ukuran Font (pt)")} type="number" min={6} max={72} value={selected.fontSize} onChange={(e) => updateSelected({ fontSize: parseInt(e.target.value) || 16 }, { continuous: true })} />
              </>
            )}
            <GamatoColorPicker label={tr("Warna")} value={selected.color} onChange={(hex) => updateSelected({ color: hex }, { continuous: true })} />
            <div>
              <div className="flex justify-between items-center mb-1.5">
                <Label>{tr("Opacity")}</Label>
                <span className="text-sm font-bold text-indigo-600 dark:text-indigo-400">{selected.opacity}%</span>
              </div>
              <GamatoSlider min={5} max={100} value={selected.opacity} onChange={(v) => updateSelected({ opacity: v }, { continuous: true })} aria-label={tr("Opacity")} />
            </div>
            {selected.type === "box" && (
              <>
                <div>
                  <div className="flex justify-between items-center mb-1.5">
                    <Label>{tr("Lebar")}</Label>
                    <span className="text-sm font-bold text-indigo-600 dark:text-indigo-400">{Math.round(selected.w * 100)}%</span>
                  </div>
                  <GamatoSlider min={5} max={90} value={Math.round(selected.w * 100)} onChange={(v) => updateSelected({ w: v / 100 }, { continuous: true })} aria-label={tr("Lebar")} />
                </div>
                <div>
                  <div className="flex justify-between items-center mb-1.5">
                    <Label>{tr("Tinggi")}</Label>
                    <span className="text-sm font-bold text-indigo-600 dark:text-indigo-400">{Math.round(selected.h * 100)}%</span>
                  </div>
                  <GamatoSlider min={2} max={90} value={Math.round(selected.h * 100)} onChange={(v) => updateSelected({ h: v / 100 }, { continuous: true })} aria-label={tr("Tinggi")} />
                </div>
              </>
            )}
          </div>
        )}

        <ToolInfoPanel
          icon={<PenSquare className="w-5 h-5" />}
          label={tr("Edit PDF")}
          desc={tr("Tambah teks & kotak")}
          points={[tr("Tambahkan teks bebas atau kotak warna (untuk menandai/menutup area) ke halaman manapun."), tr("Geser langsung di area pratinjau untuk mengatur posisi.")]}
        />
      </div>
    </div>
    </div>
  );
};
