import React, { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Copy, Download, FileText, Loader2, Plus, Shuffle, Trash2 } from "lucide-react";
import { PDFDocument } from "pdf-lib";
import { Dropzone } from "@/components/ui/Dropzone";
import { Btn, SectionBadge } from "@/components/ui/primitives";
import { PanelCard } from "@/components/ui/PanelCard";
import { GamatoCheckbox } from "@/components/ui/GamatoCheckbox";
import { GamatoInlineAlert } from "@/components/ui/GamatoInlineAlert";
import { canvasToBlob, loadImageFromUrl } from "@/lib/canvas";
import { downloadBlob, fileToArrayBuffer } from "@/lib/file";
import { sanitizeFileName } from "@/utils/sanitize";
import { effectiveDpi, renderOutput } from "@/lib/stamp/export";
import { stampPdf, type Placement } from "@/lib/stamp/exportPdf";
import { outputSizeMm, type Images } from "@/lib/stamp/render";
import { uid, type StampDesign } from "@/lib/stamp/model";
import { cn } from "@/utils/cn";
import { tr } from "@/i18n";
import { SliderRow } from "./LayerPanel";

type Source =
  | { kind: "pdf"; name: string; bytes: ArrayBuffer; pdf: any; pages: number }
  | { kind: "image"; name: string; img: HTMLImageElement; url: string; type: string };

const A4_WIDTH_MM = 210;
const PT_MM = 25.4 / 72;

export const StampApply: React.FC<{ design: StampDesign; images: Images; fontTick: number }> = ({ design, images, fontTick }) => {
  const [source, setSource] = useState<Source | null>(null);
  const [page, setPage] = useState(0);
  const [pageMm, setPageMm] = useState({ w: A4_WIDTH_MM, h: 297 });
  const [placements, setPlacements] = useState<Placement[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [width, setWidth] = useState(360);
  const [rendering, setRendering] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ id: string; dx: number; dy: number } | null>(null);

  const size = outputSizeMm(design);
  // pratinjau stempel (bitmap) — diperbarui mengikuti desain
  const stampUrl = useMemo(
    () => renderOutput(design, images, 200).toDataURL("image/png"),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [design, images, fontTick],
  );

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(200, Math.min(760, e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, [source]);

  useEffect(() => () => { if (source?.kind === "image") URL.revokeObjectURL(source.url); else source?.pdf.destroy?.(); }, [source]);

  // render halaman yang sedang dilihat
  useEffect(() => {
    if (!source) return;
    let cancelled = false;
    let task: { cancel?: () => void; promise: Promise<unknown> } | null = null;
    (async () => {
      const view = canvasRef.current;
      if (!view) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      setRendering(true);
      try {
        if (source.kind === "image") {
          const { naturalWidth: w, naturalHeight: h } = source.img;
          view.width = Math.round(width * dpr);
          view.height = Math.round((width * dpr * h) / w);
          view.getContext("2d")!.drawImage(source.img, 0, 0, view.width, view.height);
          setPageMm({ w: A4_WIDTH_MM, h: (A4_WIDTH_MM * h) / w });
        } else {
          const p = await source.pdf.getPage(page + 1);
          if (cancelled) return;
          const base = p.getViewport({ scale: 1 });
          const viewport = p.getViewport({ scale: (width * dpr) / base.width });
          view.width = Math.round(viewport.width);
          view.height = Math.round(viewport.height);
          setPageMm({ w: base.width * PT_MM, h: base.height * PT_MM });
          task = p.render({ canvasContext: view.getContext("2d")!, viewport });
          await task!.promise;
        }
      } catch (e) {
        if (!cancelled && (e as { name?: string }).name !== "RenderingCancelledException") setError(tr("Gagal menampilkan halaman."));
      } finally {
        if (!cancelled) setRendering(false);
      }
    })();
    return () => { cancelled = true; task?.cancel?.(); };
  }, [source, page, width]);

  const open = async (files: File[]) => {
    const file = files[0];
    if (!file) return;
    setError(null);
    setPlacements([]);
    setSelected(null);
    setPage(0);
    try {
      if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) {
        const bytes = await fileToArrayBuffer(file);
        const { loadPdfDocument } = await import("@/lib/pdfRender");
        const pdf = await loadPdfDocument(bytes.slice(0));
        setSource({ kind: "pdf", name: file.name, bytes, pdf, pages: pdf.numPages });
      } else if (file.type.startsWith("image/")) {
        const url = URL.createObjectURL(file);
        const img = await loadImageFromUrl(url).catch((e) => { URL.revokeObjectURL(url); throw e; });
        setSource({ kind: "image", name: file.name, img, url, type: file.type });
      } else setError(tr("Pilih berkas PDF atau gambar."));
    } catch (e) {
      setError((e as { name?: string }).name === "PasswordException"
        ? tr("PDF terkunci kata sandi. Buka dulu dengan alat Buka Kunci PDF.")
        : tr("Berkas tidak bisa dibuka. Pastikan PDF/gambar tidak rusak."));
    }
  };

  const add = (cx: number, cy: number) => {
    const p: Placement = { id: uid(), page, cx, cy, widthMm: Math.round(size.w), rotation: 0, opacity: 0.92, multiply: true };
    setPlacements((v) => [...v, p]);
    setSelected(p.id);
  };
  const patch = (id: string, v: Partial<Placement>) => setPlacements((list) => list.map((p) => (p.id === id ? { ...p, ...v } : p)));
  const sel = placements.find((p) => p.id === selected && p.page === page) ?? null;
  const onPage = placements.filter((p) => p.page === page);
  const cssH = (width * pageMm.h) / pageMm.w;

  const rel = (e: React.PointerEvent | React.MouseEvent) => {
    const r = canvasRef.current!.getBoundingClientRect();
    return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height] as const;
  };
  const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

  const applyAll = () => {
    if (!sel || source?.kind !== "pdf") return;
    setPlacements((list) => [
      ...list.filter((p) => p.page === page),
      ...Array.from({ length: source.pages }, (_, i) => i).filter((i) => i !== page).flatMap((i) => [...list.filter((p) => p.page === i && !(Math.abs(p.cx - sel.cx) < 0.01 && Math.abs(p.cy - sel.cy) < 0.01)), { ...sel, id: uid(), page: i }]),
    ]);
  };

  const baseName = () => sanitizeFileName((source?.name ?? "dokumen").replace(/\.[^.]+$/, ""));

  const stampPng = async () => {
    const dpi = effectiveDpi(design, 600);
    const blob = await canvasToBlob(renderOutput(design, images, dpi));
    return new Uint8Array(await blob.arrayBuffer());
  };

  const composeImage = async (src: Extract<Source, { kind: "image" }>) => {
    const out = document.createElement("canvas");
    out.width = src.img.naturalWidth;
    out.height = src.img.naturalHeight;
    const c = out.getContext("2d")!;
    if (src.type === "image/jpeg") { c.fillStyle = "#fff"; c.fillRect(0, 0, out.width, out.height); }
    c.drawImage(src.img, 0, 0);
    const pxPerMm = out.width / A4_WIDTH_MM;
    const stamp = renderOutput(design, images, Math.min(1200, pxPerMm * 25.4 * 1.5));
    for (const p of placements) {
      const w = p.widthMm * pxPerMm, h = (w * stamp.height) / stamp.width;
      c.save();
      c.translate(p.cx * out.width, p.cy * out.height);
      c.rotate((p.rotation * Math.PI) / 180);
      c.globalAlpha = p.opacity;
      if (p.multiply) c.globalCompositeOperation = "multiply";
      c.drawImage(stamp, -w / 2, -h / 2, w, h);
      c.restore();
    }
    return out;
  };

  const download = async (asPdf: boolean) => {
    if (!source || !placements.length) return;
    setBusy(true);
    setError(null);
    try {
      if (source.kind === "pdf") {
        const bytes = await stampPdf(source.bytes.slice(0), placements, await stampPng());
        downloadBlob(new Blob([bytes as BlobPart], { type: "application/pdf" }), `${baseName()}-stempel.pdf`);
      } else {
        const out = await composeImage(source);
        const jpg = source.type === "image/jpeg";
        if (asPdf) {
          const doc = await PDFDocument.create();
          const blob = await canvasToBlob(out, jpg ? "image/jpeg" : "image/png", 0.93);
          const data = await blob.arrayBuffer();
          const img = jpg ? await doc.embedJpg(data) : await doc.embedPng(data);
          const w = A4_WIDTH_MM / PT_MM, h = (w * out.height) / out.width;
          doc.addPage([w, h]).drawImage(img, { x: 0, y: 0, width: w, height: h });
          downloadBlob(new Blob([(await doc.save()) as BlobPart], { type: "application/pdf" }), `${baseName()}-stempel.pdf`);
        } else {
          downloadBlob(await canvasToBlob(out, jpg ? "image/jpeg" : "image/png", 0.93), `${baseName()}-stempel.${jpg ? "jpg" : "png"}`);
        }
      }
    } catch (e) {
      setError(/encrypt/i.test(String((e as Error).message))
        ? tr("PDF ini dienkripsi (dibatasi). Buka dulu dengan alat Buka Kunci PDF, lalu bubuhkan.")
        : tr("Gagal membuat dokumen. Coba berkas lain."));
    } finally {
      setBusy(false);
    }
  };

  if (!source) {
    return (
      <PanelCard title={tr("Bubuhkan ke Dokumen")} subtitle={tr("Tempel stempel yang sedang Anda desain ke PDF atau foto dokumen.")}>
        <Dropzone onFiles={open} multiple={false} accept="application/pdf,image/*" label={tr("Pilih PDF atau gambar dokumen")} sublabel={tr("Diproses di perangkat Anda — tidak diunggah ke server")} icon={<FileText className="w-8 h-8" />} />
        {error && <GamatoInlineAlert message={error} tone="error" />}
      </PanelCard>
    );
  }

  return (
    <div className="grid lg:grid-cols-[320px_minmax(0,1fr)] gap-6 items-start">
      <div className="space-y-4">
        <PanelCard title={tr("Penempatan")} subtitle={source.name}>
          <Btn variant="secondary" className="w-full" onClick={() => add(0.72, 0.8)} data-testid="apply-add"><Plus className="w-4 h-4" />{tr("Tambah stempel di halaman ini")}</Btn>
          <p className="text-xs text-slate-500 dark:text-slate-400">{tr("Atau klik langsung pada halaman. Seret stempel untuk memindahkannya.")}</p>
          {sel ? (
            <div className="space-y-3 border-t border-slate-100 dark:border-slate-800 pt-3">
              <SliderRow label={tr("Lebar cetak")} unit=" mm" value={sel.widthMm} min={8} max={150} onChange={(v) => patch(sel.id, { widthMm: v })} />
              <SliderRow label={tr("Kemiringan")} unit="°" value={sel.rotation} min={-180} max={180} onChange={(v) => patch(sel.id, { rotation: v })} />
              <SliderRow label={tr("Kepekatan")} unit="%" value={Math.round(sel.opacity * 100)} min={20} max={100} onChange={(v) => patch(sel.id, { opacity: v / 100 })} />
              <GamatoCheckbox checked={sel.multiply} onChange={(v) => patch(sel.id, { multiply: v })} label={tr("Menyatu seperti tinta (multiply)")} />
              <div className="flex flex-wrap gap-2">
                <Btn variant="secondary" className="px-3 py-1.5 text-xs" onClick={() => patch(sel.id, { rotation: Math.round((Math.random() - 0.5) * 12) })}><Shuffle className="w-3.5 h-3.5" />{tr("Miring acak")}</Btn>
                {source.kind === "pdf" && source.pages > 1 && <Btn variant="secondary" className="px-3 py-1.5 text-xs" onClick={applyAll}><Copy className="w-3.5 h-3.5" />{tr("Ke semua halaman")}</Btn>}
                <Btn variant="danger" className="px-3 py-1.5 text-xs" onClick={() => { setPlacements((v) => v.filter((p) => p.id !== sel.id)); setSelected(null); }}><Trash2 className="w-3.5 h-3.5" />{tr("Hapus")}</Btn>
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-500 dark:text-slate-400">{tr("Pilih sebuah stempel untuk mengatur ukuran dan kemiringannya.")}</p>
          )}
        </PanelCard>
        <Btn className="w-full py-3" onClick={() => download(false)} disabled={busy || !placements.length} data-testid="apply-download">
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
          {source.kind === "pdf" ? tr("Unduh PDF berstempel") : tr("Unduh gambar berstempel")}
        </Btn>
        {source.kind === "image" && <Btn variant="secondary" className="w-full" onClick={() => download(true)} disabled={busy || !placements.length}>{tr("Unduh sebagai PDF")}</Btn>}
        <Btn variant="ghost" className="w-full" onClick={() => { setSource(null); setPlacements([]); setError(null); }}>{tr("Ganti dokumen")}</Btn>
        <p className="text-center text-xs text-slate-500 dark:text-slate-400">{tr("{0} stempel di seluruh dokumen", placements.length)}</p>
        {error && <GamatoInlineAlert message={error} tone="error" />}
        <div className="flex justify-center"><SectionBadge>{tr("Diproses di perangkatmu")}</SectionBadge></div>
      </div>

      <div className="min-w-0 space-y-3">
        {source.kind === "pdf" && (
          <div className="flex items-center justify-center gap-3 text-sm font-semibold text-slate-600 dark:text-slate-300">
            <Btn variant="secondary" className="px-2.5 py-1.5" onClick={() => { setPage((p) => p - 1); setSelected(null); }} disabled={page === 0} aria-label={tr("Halaman sebelumnya")}><ChevronLeft className="w-4 h-4" /></Btn>
            {tr("Halaman {0} dari {1}", page + 1, source.pages)}
            <Btn variant="secondary" className="px-2.5 py-1.5" onClick={() => { setPage((p) => p + 1); setSelected(null); }} disabled={page >= source.pages - 1} aria-label={tr("Halaman berikutnya")}><ChevronRight className="w-4 h-4" /></Btn>
          </div>
        )}
        <div ref={stageRef} className="w-full">
          <div className="relative mx-auto overflow-hidden rounded-lg border border-slate-200 bg-white shadow-lg dark:border-slate-700" style={{ width, height: cssH }} data-testid="apply-page">
            <canvas
              ref={canvasRef}
              className="block cursor-crosshair"
              style={{ width, height: cssH }}
              onClick={(e) => { if (selected) { setSelected(null); return; } const [x, y] = rel(e); add(clamp01(x), clamp01(y)); }}
              aria-label={tr("Halaman dokumen — klik untuk menempel stempel")}
            />
            {rendering && <Loader2 className="absolute left-3 top-3 w-5 h-5 animate-spin text-indigo-500" />}
            {onPage.map((p) => {
              const w = (p.widthMm / pageMm.w) * width;
              const h = (w * size.h) / size.w;
              return (
                <img
                  key={p.id}
                  src={stampUrl}
                  alt={tr("Stempel")}
                  draggable={false}
                  data-testid="apply-stamp"
                  className={cn("absolute touch-none select-none cursor-move", p.id === selected && "outline outline-2 outline-dashed outline-indigo-500")}
                  style={{ width: w, height: h, maxWidth: "none", left: p.cx * width - w / 2, top: p.cy * cssH - h / 2, transform: `rotate(${p.rotation}deg)`, opacity: p.opacity, mixBlendMode: p.multiply ? "multiply" : "normal" }}
                  onPointerDown={(e) => {
                    const [x, y] = rel(e);
                    drag.current = { id: p.id, dx: p.cx - x, dy: p.cy - y };
                    setSelected(p.id);
                    e.currentTarget.setPointerCapture(e.pointerId);
                  }}
                  onPointerMove={(e) => {
                    if (drag.current?.id !== p.id) return;
                    const [x, y] = rel(e);
                    patch(p.id, { cx: clamp01(x + drag.current.dx), cy: clamp01(y + drag.current.dy) });
                  }}
                  onPointerUp={() => { drag.current = null; }}
                  onPointerCancel={() => { drag.current = null; }}
                />
              );
            })}
          </div>
        </div>
        {source.kind === "image" && <p className="text-center text-xs text-slate-500 dark:text-slate-400">{tr("Ukuran milimeter dihitung dengan menganggap gambar selebar A4 (210 mm).")}</p>}
      </div>
    </div>
  );
};
