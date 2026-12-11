import React from "react";
import { Wand2 } from "lucide-react";
import { Select } from "@/components/ui/primitives";
import { GamatoCheckbox } from "@/components/ui/GamatoCheckbox";
import { GamatoColorPicker } from "@/components/ui/GamatoColorPicker";
import { tr } from "@/i18n";
import { buildIco, canEncode, encodeBmp, encodeCanvas, flatten, hasTransparency, makeCanvasSafe, resample } from "@/lib/imageIO";
import { ImageBatchTool, Seg, SliderRow, type BatchToolConfig } from "./ImageBatchTool";

type Fmt = "jpeg" | "png" | "webp" | "avif" | "bmp" | "ico" | "gif" | "pdf";
type PdfPage = "image" | "a4" | "letter";
interface O {
  format: Fmt;
  quality: number;
  bg: string;
  svgScale: number;
  icoSizes: number[];
  icoCover: boolean;
  pdfPage: PdfPage;
  pdfMargin: number;
}

const ICO_ALL = [16, 32, 48, 64, 128, 256];
const EXT: Record<Fmt, string> = { jpeg: "jpg", png: "png", webp: "webp", avif: "avif", bmp: "bmp", ico: "ico", gif: "gif", pdf: "pdf" };
const MIME: Record<Fmt, string> = { jpeg: "image/jpeg", png: "image/png", webp: "image/webp", avif: "image/avif", bmp: "image/bmp", ico: "image/x-icon", gif: "image/gif", pdf: "application/pdf" };
const PAGE: Record<Exclude<PdfPage, "image">, [number, number]> = { a4: [595.28, 841.89], letter: [612, 792] };

const cfg: BatchToolConfig<O> = {
  icon: <Wand2 className="w-5 h-5" />,
  label: tr("Konversi Format"),
  desc: tr("Antar format gambar — delapan pilihan output"),
  points: [
    tr("Konversi antar JPEG, PNG, WEBP, AVIF*, BMP, ICO, GIF, dan PDF. (*bila didukung browser)"),
    tr("Warna latar untuk gambar transparan saat keluar ke JPEG/BMP/GIF."),
    tr("ICO multi-ukuran (16–256 px) dengan opsi potong persegi — cocok untuk favicon."),
    tr("PDF: ukuran halaman mengikuti gambar, A4, atau Letter dengan margin."),
    tr("SVG dirasterisasi tajam pada skala pilihan."),
  ],
  suffix: "converted",
  cta: tr("Konversi"),
  initial: { format: "webp", quality: 90, bg: "#ffffff", svgScale: 2, icoSizes: [16, 32, 48, 256], icoCover: true, pdfPage: "image", pdfMargin: 10 },
  async process({ decoded, file }, o) {
    const d = decoded!;
    const k = d.isSvg ? o.svgScale : 1;
    let canvas = resample(d.source, d.width, d.height, d.width * k, d.height * k);
    const q = o.quality / 100;
    let blob: Blob;
    let note = "";
    if (o.format === "ico") {
      const sizes = (o.icoSizes.length ? o.icoSizes : [32]).slice().sort((a, b) => a - b);
      const frames = sizes.map((size) => {
        const { canvas: c, ctx } = makeCanvasSafe(size, size);
        const kk = (o.icoCover ? Math.max : Math.min)(size / canvas.width, size / canvas.height);
        const scaled = resample(canvas, canvas.width, canvas.height, canvas.width * kk, canvas.height * kk);
        ctx.drawImage(scaled, (size - scaled.width) / 2, (size - scaled.height) / 2);
        return { canvas: c, size };
      });
      blob = await buildIco(frames);
      note = sizes.join("/");
      canvas = frames[frames.length - 1].canvas;
    } else if (o.format === "bmp") {
      blob = encodeBmp(canvas, o.bg);
    } else if (o.format === "gif") {
      const { encodeGif } = await import("@/lib/gifEncoder");
      const flat = flatten(canvas, o.bg);
      const data = flat.getContext("2d", { willReadFrequently: true })!.getImageData(0, 0, flat.width, flat.height);
      blob = await encodeGif([{ imageData: data, delayMs: 0 }]);
      note = tr("GIF maks. 256 warna");
    } else if (o.format === "pdf") {
      const { PDFDocument } = await import("pdf-lib");
      const { stampGamatoBranding } = await import("@/lib/pdfBranding");
      const doc = await PDFDocument.create();
      const transparent = hasTransparency(canvas);
      const bytes = new Uint8Array(await (await encodeCanvas(canvas, transparent ? "png" : "jpeg", q, o.bg)).arrayBuffer());
      const img = transparent ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
      if (o.pdfPage === "image") {
        const page = doc.addPage([canvas.width, canvas.height]);
        page.drawImage(img, { x: 0, y: 0, width: canvas.width, height: canvas.height });
      } else {
        let [pw, ph] = PAGE[o.pdfPage];
        if (canvas.width > canvas.height) [pw, ph] = [ph, pw];
        const m = (o.pdfMargin / 25.4) * 72;
        const s = Math.min((pw - 2 * m) / canvas.width, (ph - 2 * m) / canvas.height);
        const w = canvas.width * s;
        const h = canvas.height * s;
        const page = doc.addPage([pw, ph]);
        page.drawImage(img, { x: (pw - w) / 2, y: (ph - h) / 2, width: w, height: h });
      }
      await stampGamatoBranding(doc);
      blob = new Blob([(await doc.save()) as BlobPart], { type: "application/pdf" });
    } else {
      blob = await encodeCanvas(canvas, o.format, q, o.bg);
    }
    if (o.format === "jpeg" && hasTransparency(canvas)) note = tr("transparansi diganti warna latar");
    void file;
    return { blob, w: canvas.width, h: canvas.height, ext: EXT[o.format], note };
  },
  renderOptions(o, set) {
    const lossy = o.format === "jpeg" || o.format === "webp" || o.format === "avif" || o.format === "pdf";
    const needsBg = o.format === "jpeg" || o.format === "bmp" || o.format === "gif" || o.format === "pdf";
    const avif = canEncode(MIME.avif);
    const fmts: { id: Fmt; label: string }[] = [
      { id: "jpeg", label: "JPEG" }, { id: "png", label: "PNG" }, { id: "webp", label: "WEBP" },
      ...(avif ? [{ id: "avif" as Fmt, label: "AVIF" }] : []),
      { id: "bmp", label: "BMP" }, { id: "ico", label: "ICO" }, { id: "gif", label: "GIF" }, { id: "pdf", label: "PDF" },
    ];
    return (
      <>
        <Seg<Fmt> label={tr("Format Output")} value={o.format} onChange={(format) => set({ format })} cols="grid-cols-4" options={fmts} />
        {lossy && <SliderRow label={tr("Kualitas")} value={o.quality} min={10} max={100} unit="%" onChange={(quality) => set({ quality })} />}
        {needsBg && (
          <div className="flex items-center gap-3">
            <GamatoColorPicker value={o.bg} onChange={(bg) => set({ bg })} label={tr("Warna latar untuk area transparan")} />
            <span className="text-sm text-slate-600 dark:text-slate-300">{tr("Warna latar untuk area transparan")}</span>
          </div>
        )}
        {o.format === "ico" && (
          <>
            <div>
              <p className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1.5">{tr("Ukuran ikon (px)")}</p>
              <div className="flex flex-wrap gap-4">
                {ICO_ALL.map((s) => (
                  <GamatoCheckbox key={s} checked={o.icoSizes.includes(s)} label={String(s)} onChange={(on) => set({ icoSizes: on ? [...o.icoSizes, s] : o.icoSizes.filter((x) => x !== s) })} />
                ))}
              </div>
            </div>
            <GamatoCheckbox checked={o.icoCover} onChange={(icoCover) => set({ icoCover })} label={tr("Potong persegi (tanpa ruang kosong)")} />
          </>
        )}
        {o.format === "pdf" && (
          <div className="grid sm:grid-cols-2 gap-4">
            <Select label={tr("Ukuran halaman")} value={o.pdfPage} onChange={(e) => set({ pdfPage: e.target.value as PdfPage })}>
              <option value="image">{tr("Mengikuti gambar")}</option>
              <option value="a4">A4</option>
              <option value="letter">Letter</option>
            </Select>
            {o.pdfPage !== "image" && <SliderRow label={tr("Margin")} value={o.pdfMargin} min={0} max={40} unit=" mm" onChange={(pdfMargin) => set({ pdfMargin })} />}
          </div>
        )}
        <Seg<number> label={tr("Skala rasterisasi SVG")} value={o.svgScale} onChange={(svgScale) => set({ svgScale })} cols="grid-cols-4" options={[1, 2, 3, 4].map((n) => ({ id: n, label: `${n}×` }))} />
      </>
    );
  },
};

export const ImageConvert: React.FC = () => <ImageBatchTool cfg={cfg} />;
