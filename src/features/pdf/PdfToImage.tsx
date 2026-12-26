import { safeMsg } from "@/lib/safety";
import React, { useState } from "react";
import { Image as ImageIcon, Loader2, Zap } from "lucide-react";
import { loadPdfDocument } from "@/lib/pdfKit/pdfjsLazy";
import { baseName } from "@/lib/pdfKit/source";
import { parsePages, invalidMessage } from "@/lib/pdfKit/pageSpec";
import { deliverFiles, type OutFile } from "@/lib/pdfKit/output";
import { usePdfSource } from "@/hooks/usePdfSource";
import { PdfSourceBox } from "@/components/pdf/PdfSourceBox";
import { Btn, Input, Select } from "@/components/ui/primitives";
import { GamatoCheckbox } from "@/components/ui/GamatoCheckbox";
import { GamatoSlider } from "@/components/ui/GamatoSlider";
import { ToolInfoPanel } from "@/components/ui/ToolInfoPanel";
import { tr } from "@/i18n";

type Fmt = "png" | "jpeg" | "webp";
const MAX_SIDE = 16000; // batas aman dimensi canvas

export const PdfToImage: React.FC = () => {
  const src = usePdfSource();
  const [fmt, setFmt] = useState<Fmt>("png");
  const [dpi, setDpi] = useState(150);
  const [quality, setQuality] = useState(90);
  const [range, setRange] = useState("");
  const [transparent, setTransparent] = useState(false);
  const [stitch, setStitch] = useState(false);
  const [isWorking, setIsWorking] = useState(false);
  const [progress, setProgress] = useState("");
  const [res, setRes] = useState<{ text: string; tone: "success" | "error" | "warning" } | null>(null);

  const parsed = range.trim() ? parsePages(range, src.pageCount) : null;
  const rangeErr = parsed ? invalidMessage(parsed.invalid) : null;
  const mime = fmt === "png" ? "image/png" : fmt === "jpeg" ? "image/jpeg" : "image/webp";
  const ext = fmt === "jpeg" ? "jpg" : fmt;

  const toBlob = (c: HTMLCanvasElement) => new Promise<Blob>((res2, rej) => c.toBlob((b) => (b ? res2(b) : rej(new Error(tr("Gagal membuat gambar.")))), mime, quality / 100));

  const handleRun = async () => {
    if (!src.bytes || !src.file) return;
    setRes(null);
    setIsWorking(true);
    try {
      const pdf = await loadPdfDocument(src.bytes.slice().buffer as ArrayBuffer);
      const pages = parsed && parsed.set.length ? parsed.set.map((i) => i + 1) : Array.from({ length: pdf.numPages }, (_, i) => i + 1);
      const base = baseName(src.file.name);
      const scale = dpi / 72;
      const canvases: HTMLCanvasElement[] = [];
      const files: OutFile[] = [];
      let clamped = false;
      for (let k = 0; k < pages.length; k++) {
        setProgress(`${k + 1}/${pages.length}`);
        const page = await pdf.getPage(pages[k]);
        let vp = page.getViewport({ scale });
        const big = Math.max(vp.width, vp.height);
        if (big > MAX_SIDE) { vp = page.getViewport({ scale: (scale * MAX_SIDE) / big }); clamped = true; }
        const c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(vp.width)); c.height = Math.max(1, Math.round(vp.height));
        const ctx = c.getContext("2d")!;
        if (!(transparent && fmt !== "jpeg")) { ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height); }
        await page.render({ canvasContext: ctx, viewport: vp }).promise;
        if (stitch) canvases.push(c);
        else files.push({ name: `${base}-hal-${pages[k]}.${ext}`, blob: await toBlob(c) });
        if (k % 2 === 1) await new Promise((r) => setTimeout(r, 0));
      }
      if (stitch) {
        const w = Math.max(...canvases.map((c) => c.width));
        const h = canvases.reduce((a, c) => a + c.height, 0);
        if (h > 32000) { setRes({ text: tr("Gambar panjang terlalu tinggi ({0}px, maks 32000). Kurangi DPI atau jumlah halaman.", h), tone: "error" }); return; }
        const out = document.createElement("canvas"); out.width = w; out.height = h;
        const ctx = out.getContext("2d")!;
        if (!(transparent && fmt !== "jpeg")) { ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, w, h); }
        let y = 0;
        for (const c of canvases) { ctx.drawImage(c, Math.round((w - c.width) / 2), y); y += c.height; }
        files.push({ name: `${base}-panjang.${ext}`, blob: await toBlob(out) });
      }
      const kind = await deliverFiles(files, `${base}-gambar.zip`);
      setRes({
        text: (kind === "zip" ? tr("{0} halaman dikonversi ke gambar (ZIP).", files.length) : tr("Halaman dikonversi ke gambar.")) + (clamped ? " " + tr("Sebagian halaman diturunkan resolusinya agar muat di batas peramban.") : ""),
        tone: clamped ? "warning" : "success",
      });
    } catch (err: any) {
      setRes({ text: safeMsg(err) || tr("Gagal mengonversi PDF ke gambar."), tone: "error" });
    } finally {
      setIsWorking(false);
      setProgress("");
    }
  };

  return (
    <div className="grid lg:grid-cols-[1fr_320px] gap-6 items-start">
      <div className="space-y-5">
        <PdfSourceBox src={src} onReset={() => setRes(null)} />
        {src.status === "ready" && (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 p-5 shadow-sm space-y-4" data-testid="img-options">
            <p className="text-xs font-bold uppercase tracking-widest text-slate-400">{tr("Opsi")}</p>
            <div className="grid sm:grid-cols-2 gap-4">
              <Select label={tr("Format gambar")} value={fmt} onChange={(e) => setFmt(e.target.value as Fmt)}>
                <option value="png">PNG ({tr("tanpa kehilangan")})</option>
                <option value="jpeg">JPG ({tr("lebih kecil")})</option>
                <option value="webp">WebP ({tr("paling kecil")})</option>
              </Select>
              <Select label={tr("Resolusi (DPI)")} value={dpi} onChange={(e) => setDpi(parseInt(e.target.value))}>
                <option value={72}>72 ({tr("layar kecil")})</option>
                <option value={96}>96</option>
                <option value={150}>150 ({tr("standar")})</option>
                <option value={200}>200</option>
                <option value={300}>300 ({tr("cetak")})</option>
                <option value={600}>600 ({tr("sangat tajam")})</option>
              </Select>
              <div>
                <Input label={tr("Halaman (kosong = semua)")} value={range} onChange={(e) => setRange(e.target.value)} placeholder={tr("contoh: 1-3,5")} data-testid="img-range" />
                {rangeErr && <p className="mt-1 text-xs text-red-500">{rangeErr}</p>}
              </div>
              {fmt !== "png" && (
                <div>
                  <p className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-2">{tr("Kualitas ({0}%)", quality)}</p>
                  <GamatoSlider min={40} max={100} value={quality} onChange={setQuality} aria-label={tr("Kualitas")} />
                </div>
              )}
            </div>
            <GamatoCheckbox checked={stitch} onChange={setStitch} label={tr("Gabungkan semua halaman jadi satu gambar panjang")} />
            {fmt !== "jpeg" && <GamatoCheckbox checked={transparent} onChange={setTransparent} label={tr("Latar transparan (tanpa putih)")} />}
          </div>
        )}
        <Btn onClick={handleRun} disabled={isWorking || src.status !== "ready" || !!rangeErr} className="w-full py-4 text-base" data-testid="toimg-run">
          {isWorking ? <><Loader2 className="w-4 h-4 animate-spin" />{tr("Memproses…")} {progress}</> : <><Zap className="w-4 h-4" />{tr("Konversi ke Gambar")}</>}
        </Btn>
      </div>
      <ToolInfoPanel
        icon={<ImageIcon className="w-5 h-5" />}
        label={tr("PDF → Gambar")}
        desc={tr("Tiap halaman jadi gambar")}
        points={[tr("PNG, JPG, atau WebP dengan DPI sampai 600."), tr("Pilih halaman tertentu atau semua; banyak halaman diunduh sebagai satu ZIP."), tr("Opsi gambar panjang & latar transparan.")]}
        info={res?.text ?? null}
        infoTone={res?.tone ?? "success"}
      />
    </div>
  );
};
