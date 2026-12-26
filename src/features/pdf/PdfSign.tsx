import { safeMsg } from "@/lib/safety";
import React, { useEffect, useRef, useState } from "react";
import { PenLine, Loader2, Zap, Eraser } from "lucide-react";
import { PDFDocument, pushGraphicsState, popGraphicsState, concatTransformationMatrix } from "pdf-lib";
import { pageGeo, visibleMatrix } from "@/lib/pdfKit/pageGeometry";
import { pdfBlob } from "@/lib/pdfKit/output";
import { usePdfSource } from "@/hooks/usePdfSource";
import { PdfSourceBox } from "@/components/pdf/PdfSourceBox";
import { cn } from "@/utils/cn";
import { downloadBlob } from "@/lib/file";
import { Input, Btn, Label } from "@/components/ui/primitives";
import { GamatoPdfPage } from "@/components/ui/GamatoPdfPage";
import { GamatoSlider } from "@/components/ui/GamatoSlider";
import { GamatoDesktopRecommended } from "@/components/ui/GamatoDesktopRecommended";
import { ToolInfoPanel } from "@/components/ui/ToolInfoPanel";
import { GamatoInlineAlert } from "@/components/ui/GamatoInlineAlert";
import { msgStarts, tr } from "@/i18n";

const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), max);

export const PdfSign: React.FC = () => {
  const src = usePdfSource();
  const file = src.status === "ready" ? src.file : null;
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [pageCount, setPageCount] = useState(0);
  const [pageSizes, setPageSizes] = useState<{ w: number; h: number }[]>([]);
  const [targetPage, setTargetPage] = useState(1);

  const [mode, setMode] = useState<"draw" | "type">("draw");
  const [typedName, setTypedName] = useState(tr("Nama Anda"));
  const sigCanvasRef = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const [hasDrawing, setHasDrawing] = useState(false);

  const [pos, setPos] = useState({ x: 0.55, y: 0.8, w: 0.3 });
  const placeholderRef = useRef<HTMLDivElement>(null);

  const [isWorking, setIsWorking] = useState(false);
  const [info, setInfo] = useState<string | null>(null);

  // Sinkronkan pratinjau & ukuran halaman ketika PDF (yang sudah didekripsi/diperbaiki) siap.
  useEffect(() => {
    if (src.status !== "ready" || !src.bytes || !src.info) { setObjectUrl((u) => { if (u) URL.revokeObjectURL(u); return null; }); return; }
    const url = URL.createObjectURL(new Blob([src.bytes as unknown as BlobPart], { type: "application/pdf" }));
    setObjectUrl((u) => { if (u) URL.revokeObjectURL(u); return url; });
    setPageCount(src.pageCount);
    // ukuran TERLIHAT (tukar sisi pada halaman yang diputar 90/270) agar rasio pratinjau benar
    setPageSizes(src.info.pageSizes.map((p, i) => (src.info!.rotations[i] % 180 === 90 ? { w: p.h, h: p.w } : p)));
    setTargetPage(1);
    setInfo(null);
  }, [src.status, src.bytes, src.info, src.pageCount]);

  useEffect(() => {
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.strokeStyle = "#0f172a";
  }, [mode]);

  const getPos = (canvas: HTMLCanvasElement, e: React.PointerEvent) => {
    const rect = canvas.getBoundingClientRect();
    return { x: ((e.clientX - rect.left) / rect.width) * canvas.width, y: ((e.clientY - rect.top) / rect.height) * canvas.height };
  };

  const startDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    drawing.current = true;
    const ctx = canvas.getContext("2d")!;
    const p = getPos(canvas, e);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    setHasDrawing(true);
  };
  const moveDraw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return;
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d")!;
    const p = getPos(canvas, e);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
  };
  const endDraw = () => {
    drawing.current = false;
  };
  const clearSig = () => {
    const canvas = sigCanvasRef.current;
    if (!canvas) return;
    canvas.getContext("2d")!.clearRect(0, 0, canvas.width, canvas.height);
    setHasDrawing(false);
  };

  const buildSignaturePng = async (): Promise<Uint8Array> => {
    const canvas = document.createElement("canvas");
    canvas.width = 600;
    canvas.height = 220;
    const ctx = canvas.getContext("2d")!;
    if (mode === "draw" && sigCanvasRef.current) {
      ctx.drawImage(sigCanvasRef.current, 0, 0, canvas.width, canvas.height);
    } else {
      ctx.font = "italic 700 64px Georgia, 'Times New Roman', serif";
      ctx.fillStyle = "#0f172a";
      ctx.textBaseline = "middle";
      ctx.fillText(typedName || tr("Tanda Tangan"), 20, canvas.height / 2);
    }
    const dataUrl = canvas.toDataURL("image/png");
    return Uint8Array.from(atob(dataUrl.split(",")[1]), (c) => c.charCodeAt(0));
  };

  const startDragPos = (e: React.PointerEvent) => {
    e.preventDefault();
    const rect = placeholderRef.current?.getBoundingClientRect();
    if (!rect) return;
    const startX = e.clientX;
    const startY = e.clientY;
    const startPos = { ...pos };
    const onMove = (ev: PointerEvent) => {
      const dx = (ev.clientX - startX) / rect.width;
      const dy = (ev.clientY - startY) / rect.height;
      setPos({ ...startPos, x: clamp(startPos.x + dx, 0, 1 - startPos.w), y: clamp(startPos.y + dy, 0, 0.95) });
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const handleApply = async () => {
    if (!file) return;
    if (mode === "draw" && !hasDrawing) {
      setInfo(tr("Gambar tanda tangan terlebih dahulu, atau pindah ke mode Ketik."));
      return;
    }
    setInfo(null);
    setIsWorking(true);
    try {
      if (!src.bytes) return;
      const pdfDoc = await PDFDocument.load(src.bytes, { updateMetadata: false });
      const sigBytes = await buildSignaturePng();
      const sigImg = await pdfDoc.embedPng(sigBytes);
      const pages = pdfDoc.getPages();
      const idx = clamp(targetPage - 1, 0, pages.length - 1);
      const page = pages[idx];
      const geo = pageGeo(page); // koordinat tampilan (memperhitungkan /Rotate & CropBox)
      const width = geo.vw, height = geo.vh;
      const stampW = pos.w * width;
      const stampH = stampW * (sigImg.height / sigImg.width);
      const x = pos.x * width;
      const y = (1 - pos.y) * height - stampH;
      page.pushOperators(pushGraphicsState(), concatTransformationMatrix(...visibleMatrix(geo)));
      page.drawImage(sigImg, { x, y, width: stampW, height: stampH });
      page.pushOperators(popGraphicsState());

      downloadBlob(pdfBlob(await pdfDoc.save()), "gamato-signed.pdf");
      setInfo(tr("Tanda tangan berhasil dibubuhkan di halaman {0}.", targetPage));
    } catch (err: any) {
      setInfo("" + (safeMsg(err) || tr("Gagal membubuhkan tanda tangan.")));
    } finally {
      setIsWorking(false);
    }
  };

  const pageAspect = pageSizes[targetPage - 1] ? `${pageSizes[targetPage - 1].w} / ${pageSizes[targetPage - 1].h}` : "1 / 1.414";

  return (
    <div className="space-y-6">
      <GamatoDesktopRecommended toolName="Tanda Tangan PDF" />
      <div className="grid lg:grid-cols-[1fr_340px] gap-6 items-start">
      <div className="space-y-5">
        {!file ? (
          <PdfSourceBox src={src} onReset={() => setInfo(null)} />
        ) : (
          <>
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden">
              <div className="flex items-center justify-between px-5 py-3 bg-slate-50 dark:bg-slate-800 border-b border-slate-100 dark:border-slate-800">
                <p className="text-sm font-bold text-slate-700 dark:text-slate-200 truncate">{file.name}</p>
                <button
                  type="button"
                  onClick={() => {
                    src.clear();
                    setInfo(null);
                  }}
                  className="text-sm text-red-500 font-semibold hover:text-red-700 shrink-0"
                >
                  {tr("Ganti File")}
                </button>
              </div>
              <div className="grid md:grid-cols-2 gap-0">
                <GamatoPdfPage src={objectUrl} page={targetPage} height={420} />
                <div className="p-4 bg-slate-100 dark:bg-slate-950 flex items-center justify-center">
                  <div
                    ref={placeholderRef}
                    className="relative bg-white dark:bg-slate-800 border-2 border-dashed border-slate-300 dark:border-slate-600 rounded shadow max-w-full"
                    style={{ width: "min(100%, 280px)", aspectRatio: pageAspect }}
                  >
                    <div
                      onPointerDown={startDragPos}
                      className="absolute border-2 border-indigo-500 bg-indigo-50/60 dark:bg-indigo-500/20 cursor-move touch-none flex items-center justify-center text-[10px] text-indigo-600 font-semibold"
                      style={{ left: `${pos.x * 100}%`, top: `${pos.y * 100}%`, width: `${pos.w * 100}%`, aspectRatio: "600 / 220" }}
                    >
                      {tr("Tanda Tangan")}
                    </div>
                  </div>
                </div>
              </div>
              <p className="text-xs text-slate-400 dark:text-slate-500 px-5 py-2 border-t border-slate-100 dark:border-slate-800">
                {tr("Kiri: pratinjau halaman asli. Kanan: geser kotak untuk mengatur posisi tanda tangan (proporsional terhadap halaman).")}
              </p>
            </div>

            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 p-5 shadow-sm space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <Input label={tr("Halaman")} type="number" min={1} max={pageCount} value={targetPage} onChange={(e) => setTargetPage(clamp(parseInt(e.target.value) || 1, 1, pageCount))} />
                <div>
                  <div className="flex justify-between items-center mb-1.5">
                    <Label>{tr("Ukuran")}</Label>
                    <span className="text-sm font-bold text-indigo-600 dark:text-indigo-400">{Math.round(pos.w * 100)}%</span>
                  </div>
                  <GamatoSlider min={10} max={70} value={Math.round(pos.w * 100)} onChange={(v) => setPos((p) => ({ ...p, w: v / 100 }))} aria-label={tr("Ukuran tanda tangan")} />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => setMode("draw")} className={cn("py-2.5 rounded-xl text-sm font-semibold border-2", mode === "draw" ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300" : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300")}>
                  {tr("Gambar")}
                </button>
                <button type="button" onClick={() => setMode("type")} className={cn("py-2.5 rounded-xl text-sm font-semibold border-2", mode === "type" ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300" : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300")}>
                  {tr("Ketik")}
                </button>
              </div>

              {mode === "draw" ? (
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <Label>{tr("Gambar tanda tangan di sini")}</Label>
                    <button type="button" onClick={clearSig} className="text-xs text-red-500 font-semibold flex items-center gap-1">
                      <Eraser className="w-3.5 h-3.5" /> {tr("Hapus")}
                    </button>
                  </div>
                  <canvas
                    ref={sigCanvasRef}
                    width={600}
                    height={220}
                    onPointerDown={startDraw}
                    onPointerMove={moveDraw}
                    onPointerUp={endDraw}
                    onPointerLeave={endDraw}
                    className="w-full h-40 bg-white rounded-xl border border-slate-200 dark:border-slate-700 touch-none cursor-crosshair"
                  />
                </div>
              ) : (
                <Input label={tr("Ketik nama untuk dijadikan tanda tangan")} value={typedName} onChange={(e) => setTypedName(e.target.value)} placeholder={tr("Nama Anda")} />
              )}
            </div>
          </>
        )}

        {info && <GamatoInlineAlert message={info} tone={msgStarts(info, "Gagal") || msgStarts(info, "Gambar") ? "warning" : "success"} />}

        <Btn onClick={handleApply} disabled={isWorking || !file} className="w-full py-4 text-base">
          {isWorking ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              {tr("Memproses…")}
            </>
          ) : (
            <>
              <Zap className="w-4 h-4" />
              {tr("Bubuhkan Tanda Tangan")}
            </>
          )}
        </Btn>
      </div>

      <ToolInfoPanel
        icon={<PenLine className="w-5 h-5" />}
        label={tr("Tanda Tangan PDF")}
        desc={tr("Gambar atau ketik")}
        points={[tr("Gambar tanda tangan dengan mouse/jari, atau ketik nama bergaya tulisan tangan."), tr("Posisi & ukuran diatur proporsional terhadap halaman yang dipilih.")]}
      />
    </div>
    </div>
  );
};
