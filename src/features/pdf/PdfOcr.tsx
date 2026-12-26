import { safeMsg } from "@/lib/safety";
import React, { useRef, useState } from "react";
import { Type, Loader2, Copy, Download, FileText, Image as ImageIcon, Trash2, FileSearch } from "lucide-react";
import { PDFDocument, degrees, pushGraphicsState, popGraphicsState, concatTransformationMatrix } from "pdf-lib";
import { downloadBlob } from "@/lib/file";
import { loadPdfDocument } from "@/lib/pdfKit/pdfjsLazy";
import { createOcrSession, type OcrLang, type OcrPage } from "@/lib/ocr";
import { copyText as gamatoCopyText } from "@/lib/permissions";
import { pageGeo, visibleMatrix } from "@/lib/pdfKit/pageGeometry";
import { PdfFonts } from "@/lib/pdfKit/pdfFonts";
import { parsePages, invalidMessage } from "@/lib/pdfKit/pageSpec";
import { pdfBlob } from "@/lib/pdfKit/output";
import { baseName, formatBytes, isPdfFile } from "@/lib/pdfKit/source";
import { usePdfSource } from "@/hooks/usePdfSource";
import { PdfSourceBox } from "@/components/pdf/PdfSourceBox";
import { Dropzone } from "@/components/ui/Dropzone";
import { Btn, Input, Select, Textarea } from "@/components/ui/primitives";
import { GamatoInlineAlert } from "@/components/ui/GamatoInlineAlert";
import { ToolInfoPanel } from "@/components/ui/ToolInfoPanel";
import { tr } from "@/i18n";

const QUALITY: Record<string, number> = { fast: 1.6, normal: 2.2, accurate: 3 };

export const PdfOcr: React.FC = () => {
  const src = usePdfSource();
  const [img, setImg] = useState<File | null>(null);
  const [lang, setLang] = useState<OcrLang>("ind+eng");
  const [quality, setQuality] = useState("normal");
  const [range, setRange] = useState("");
  const [isWorking, setIsWorking] = useState(false);
  const [progressLabel, setProgressLabel] = useState<string | null>(null);
  const [resultText, setResultText] = useState("");
  const [pages, setPages] = useState<(OcrPage & { index: number })[]>([]);
  const [res, setRes] = useState<{ text: string; tone: "success" | "error" | "warning" } | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const cancelRef = useRef(false);

  const hasPdf = src.status === "ready";
  const parsed = range.trim() && src.pageCount ? parsePages(range, src.pageCount) : null;
  const rangeErr = parsed ? invalidMessage(parsed.invalid) : null;

  const addFiles = (files: File[]) => {
    const f = files[0];
    if (!f) return;
    setResultText(""); setPages([]); setRes(null);
    if (isPdfFile(f)) { setImg(null); void src.load([f]); }
    else if (f.type.startsWith("image/")) { src.clear(); setImg(f); }
    else setRes({ text: tr("Pilih PDF atau gambar (JPG, PNG, WEBP)."), tone: "warning" });
  };
  const resetAll = () => { src.clear(); setImg(null); setResultText(""); setPages([]); setRes(null); };

  const handleRun = async () => {
    if (!hasPdf && !img) return;
    setRes(null); setResultText(""); setPages([]);
    cancelRef.current = false;
    setIsWorking(true);
    let session: Awaited<ReturnType<typeof createOcrSession>> | null = null;
    try {
      setProgressLabel(tr("Menyiapkan mesin OCR…"));
      session = await createOcrSession(lang);
      const out: (OcrPage & { index: number })[] = [];
      if (img) {
        const bmp = await createImageBitmap(img);
        const c = document.createElement("canvas"); c.width = bmp.width; c.height = bmp.height;
        c.getContext("2d")!.drawImage(bmp, 0, 0); bmp.close();
        setProgressLabel(tr("Membaca teks dari gambar…"));
        const r = await session.recognize(c);
        out.push({ index: 0, text: r.text, words: r.words, width: c.width, height: c.height });
      } else if (src.bytes) {
        const pdf = await loadPdfDocument(src.bytes.slice().buffer as ArrayBuffer);
        const list = parsed && parsed.set.length ? parsed.set.map((i) => i + 1) : Array.from({ length: pdf.numPages }, (_, i) => i + 1);
        for (let k = 0; k < list.length; k++) {
          if (cancelRef.current) break;
          setProgressLabel(tr("Membaca halaman {0} dari {1}…", k + 1, list.length));
          const page = await pdf.getPage(list[k]);
          const vp = page.getViewport({ scale: QUALITY[quality] });
          const c = document.createElement("canvas"); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
          const ctx = c.getContext("2d")!; ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
          await page.render({ canvasContext: ctx, viewport: vp }).promise;
          const r = await session.recognize(c);
          out.push({ index: list[k] - 1, text: r.text, words: r.words, width: c.width, height: c.height });
        }
      }
      setPages(out);
      const text = out.length > 1 ? out.map((p) => `--- ${tr("Halaman {0}", p.index + 1)} ---\n${p.text}`).join("\n\n") : out[0]?.text ?? "";
      setResultText(text);
      setRes(text.trim() ? { text: tr("OCR selesai — {0} halaman dibaca.", out.length), tone: "success" } : { text: tr("Tidak ada teks yang terdeteksi. Coba kualitas 'Akurat' atau gambar yang lebih jelas."), tone: "warning" });
    } catch (err: any) {
      setRes({ text: safeMsg(err) || tr("OCR gagal dijalankan."), tone: "error" });
    } finally {
      await session?.terminate();
      setIsWorking(false);
      setProgressLabel(null);
    }
  };

  const downloadTxt = () => resultText && downloadBlob(new Blob([resultText], { type: "text/plain;charset=utf-8" }), `${baseName(src.file?.name || img?.name || "ocr-result")}.txt`);

  const downloadSearchable = async () => {
    if (!src.bytes || !pages.length) return;
    setIsWorking(true); setProgressLabel(tr("Menyusun PDF yang bisa dicari…"));
    try {
      const srcDoc = await PDFDocument.load(src.bytes, { updateMetadata: false });
      const out = await PDFDocument.create();
      const fonts = new PdfFonts(out);
      const keep = pages.map((p) => p.index);
      const copied = await out.copyPages(srcDoc, keep);
      for (let i = 0; i < copied.length; i++) {
        const pg = copied[i]; out.addPage(pg);
        const g = pageGeo(pg);
        const o = pages[i];
        const sx = g.vw / o.width, sy = g.vh / o.height;
        pg.pushOperators(pushGraphicsState(), concatTransformationMatrix(...visibleMatrix(g)));
        for (const w of o.words) {
          const bw = (w.x1 - w.x0) * sx, bh = (w.y1 - w.y0) * sy;
          if (bw < 1 || bh < 2) continue;
          const picked = await fonts.pick(w.text, "sans");
          const size = Math.max(4, bh * 0.85);
          const nat = picked.font.widthOfTextAtSize(picked.text, size) || 1;
          const k = Math.min(3, Math.max(0.3, bw / nat));
          const x = w.x0 * sx, y = g.vh - w.y1 * sy + bh * 0.18;
          pg.pushOperators(pushGraphicsState(), concatTransformationMatrix(k, 0, 0, 1, x * (1 - k), 0));
          pg.drawText(picked.text, { x, y, size, font: picked.font, opacity: 0, rotate: degrees(0) }); // teks tak terlihat di atas gambar asli
          pg.pushOperators(popGraphicsState());
        }
        pg.pushOperators(popGraphicsState());
      }
      downloadBlob(pdfBlob(await out.save()), `${baseName(src.file!.name)}-searchable.pdf`);
      setRes({ text: tr("PDF yang bisa dicari berhasil dibuat ({0} halaman)", copied.length), tone: "success" });
    } catch (err: any) {
      setRes({ text: safeMsg(err) || tr("Gagal menyusun PDF."), tone: "error" });
    } finally { setIsWorking(false); setProgressLabel(null); }
  };

  const copyText = async () => setRes({ text: (await gamatoCopyText(resultText)) ? tr("Teks disalin ke clipboard.") : tr("Gagal menyalin teks."), tone: "success" });

  return (
    <div className="grid lg:grid-cols-[1fr_320px] gap-6 items-start">
      <div className="space-y-5">
        {!hasPdf && !img && src.status === "idle" && (
          <Dropzone onFiles={addFiles} accept="application/pdf,.pdf,image/*" multiple={false} label={tr("Drop PDF atau gambar dokumen di sini")} sublabel={tr("Baca teks dari PDF hasil scan atau foto dokumen")} icon={<Type className="w-8 h-8 text-slate-400 dark:text-slate-500" />} isDragging={isDragging} setIsDragging={setIsDragging} />
        )}
        {(src.status !== "idle" && !img) && <PdfSourceBox src={src} onReset={resetAll} />}
        {img && (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm flex items-center gap-3 px-5 py-3.5">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-indigo-50 dark:bg-indigo-500/10 text-indigo-600"><ImageIcon className="w-5 h-5" /></span>
            <div className="flex-1 min-w-0"><p className="text-sm font-semibold text-slate-800 dark:text-slate-100 truncate">{img.name}</p><p className="text-xs text-slate-500">{formatBytes(img.size)}</p></div>
            <button type="button" onClick={resetAll} className="p-2 text-slate-400 hover:text-red-500 rounded-lg" aria-label={tr("Hapus file")}><Trash2 className="w-4 h-4" /></button>
          </div>
        )}
        {src.status === "error" && src.error && null}

        {(hasPdf || img) && (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 p-5 shadow-sm space-y-4" data-testid="ocr-options">
            <div className="grid sm:grid-cols-2 gap-4">
              <Select label={tr("Bahasa")} value={lang} onChange={(e) => setLang(e.target.value as OcrLang)}>
                <option value="ind+eng">{tr("Indonesia + Inggris")}</option>
                <option value="ind">{tr("Indonesia")}</option>
                <option value="eng">{tr("Inggris")}</option>
              </Select>
              {hasPdf && (
                <>
                  <Select label={tr("Kualitas baca")} value={quality} onChange={(e) => setQuality(e.target.value)}>
                    <option value="fast">{tr("Cepat")}</option>
                    <option value="normal">{tr("Standar")}</option>
                    <option value="accurate">{tr("Akurat (lebih lambat)")}</option>
                  </Select>
                  <div className="sm:col-span-2">
                    <Input label={tr("Halaman (kosong = semua)")} value={range} onChange={(e) => setRange(e.target.value)} placeholder={tr("contoh: 1-3,5")} data-testid="ocr-range" />
                    {rangeErr && <p className="mt-1 text-xs text-red-500">{rangeErr}</p>}
                  </div>
                </>
              )}
            </div>
          </div>
        )}

        {progressLabel && <div className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400 px-1"><Loader2 className="w-4 h-4 animate-spin" />{progressLabel}{isWorking && !pages.length && <button type="button" className="ml-2 text-xs text-red-500 font-semibold" onClick={() => { cancelRef.current = true; }}>{tr("Hentikan")}</button>}</div>}
        {res && <GamatoInlineAlert message={res.text} tone={res.tone} />}

        <Btn onClick={handleRun} disabled={isWorking || (!hasPdf && !img) || !!rangeErr} className="w-full py-4 text-base" data-testid="ocr-run">
          {isWorking ? <><Loader2 className="w-4 h-4 animate-spin" />{tr("Menjalankan OCR…")}</> : <><Type className="w-4 h-4" />{tr("Jalankan OCR")}</>}
        </Btn>

        {resultText && (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 p-5 shadow-sm space-y-3" data-testid="ocr-result">
            <Textarea label={tr("Hasil teks")} rows={12} value={resultText} onChange={(e) => setResultText(e.target.value)} />
            <div className="flex flex-wrap gap-2">
              <Btn variant="secondary" onClick={copyText}><Copy className="w-4 h-4" />{tr("Salin")}</Btn>
              <Btn variant="secondary" onClick={downloadTxt}><Download className="w-4 h-4" />{tr("Unduh .txt")}</Btn>
              {hasPdf && <Btn onClick={downloadSearchable} disabled={isWorking} data-testid="ocr-searchable"><FileSearch className="w-4 h-4" />{tr("Unduh PDF yang bisa dicari")}</Btn>}
            </div>
          </div>
        )}
      </div>
      <ToolInfoPanel
        icon={<FileText className="w-5 h-5" />}
        label={tr("OCR")}
        desc={tr("Baca teks dari scan & foto")}
        points={[tr("Mesin OCR (Tesseract) berjalan di perangkatmu — dokumen tidak diunggah."), tr("Bahasa Indonesia & Inggris, bisa pilih halaman dan kualitas."), tr("Hasilkan PDF yang bisa dicari: tampilan scan asli + teks tak terlihat untuk dicari/disalin.")]}
        info={null}
      />
    </div>
  );
};
