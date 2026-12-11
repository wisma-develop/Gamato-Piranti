import React from "react";
import { FileDown } from "lucide-react";
import { Select } from "@/components/ui/primitives";
import { GamatoCheckbox } from "@/components/ui/GamatoCheckbox";
import { tr } from "@/i18n";
import { encodeCanvas, encodeToTarget, FMT_EXT, hasTransparency, quantizeCanvas, resample, type RasterFmt } from "@/lib/imageIO";
import { ImageBatchTool, NumField, Seg, SliderRow, type BatchToolConfig } from "./ImageBatchTool";

type Mode = "quality" | "target";
interface O {
  mode: Mode;
  format: "keep" | RasterFmt;
  quality: number;
  targetKb: number;
  allowDownscale: boolean;
  maxSide: number;
  colors: number;
  dither: boolean;
}

const MAX_SIDES = [0, 4096, 3000, 2048, 1600, 1280, 1024, 800];

function keepFormat(file: File, transparent: boolean): RasterFmt {
  if (/jpe?g/i.test(file.type)) return "jpeg";
  if (/webp/i.test(file.type)) return "webp";
  if (/png/i.test(file.type)) return "png";
  return transparent ? "png" : "jpeg";
}

const cfg: BatchToolConfig<O> = {
  icon: <FileDown className="w-5 h-5" />,
  label: tr("Kompres Gambar"),
  desc: tr("Kurangi ukuran file"),
  points: [
    tr("Dua mode: atur kualitas, atau tentukan target ukuran (mis. ≤ 200 KB) dan biarkan alat mencari kualitas terbaik."),
    tr("PNG bisa dikecilkan dengan mengurangi jumlah warna (seperti TinyPNG)."),
    tr("Bila hasil justru lebih besar dari aslinya, file asli dipertahankan."),
    tr("Metadata EXIF/GPS otomatis hilang dan rotasi EXIF diterapkan."),
  ],
  suffix: "compressed",
  cta: tr("Kompres"),
  initial: { mode: "quality", format: "keep", quality: 75, targetKb: 200, allowDownscale: true, maxSide: 0, colors: 0, dither: true },
  async process({ decoded, file }, o) {
    const d = decoded!;
    let scale = 1;
    const longest = Math.max(d.width, d.height);
    if (o.maxSide > 0 && longest > o.maxSide) scale = o.maxSide / longest;
    let canvas = resample(d.source, d.width, d.height, d.width * scale, d.height * scale);
    const transparent = hasTransparency(canvas);
    const fmt: RasterFmt = o.format === "keep" ? keepFormat(file, transparent) : o.format;
    const sameFormat = fmt === keepFormat(file, transparent) && /^image\/(jpeg|png|webp)$/.test(file.type);
    let blob: Blob;
    let note = "";
    let scaleUsed = 1;
    if (fmt === "png") {
      if (o.colors > 0) canvas = quantizeCanvas(canvas, o.colors, o.dither);
      blob = await encodeCanvas(canvas, "png");
      if (o.mode === "target" && blob.size > o.targetKb * 1024) {
        for (const c of [128, 64, 32, 16]) {
          if (o.colors > 0 && c >= o.colors) continue;
          blob = await encodeCanvas(quantizeCanvas(canvas, c, o.dither), "png");
          note = tr("{0} warna", c);
          if (blob.size <= o.targetKb * 1024) break;
        }
        // Masih terlalu besar → perkecil dimensi bertahap (dengan 64 warna) bila diizinkan.
        const base = canvas;
        let k = 1;
        while (blob.size > o.targetKb * 1024 && o.allowDownscale && k > 0.1) {
          k *= Math.max(0.5, Math.min(0.9, Math.sqrt((o.targetKb * 1024) / blob.size) * 1.05));
          canvas = resample(base, base.width, base.height, base.width * k, base.height * k);
          blob = await encodeCanvas(quantizeCanvas(canvas, 64, o.dither), "png");
          note = `${tr("{0} warna", 64)} · ${Math.round(k * 100)}%`;
        }
        if (k < 1) scaleUsed = k;
      }
    } else if (o.mode === "target") {
      const r = await encodeToTarget(canvas, fmt, o.targetKb * 1024, { allowDownscale: o.allowDownscale });
      blob = r.blob;
      note = r.reached ? tr("kualitas {0}%", Math.round(r.quality * 100)) : tr("target tidak tercapai");
      if (r.scale < 1) note += ` · ${Math.round(r.scale * 100)}%`;
      if (r.scale < 1) canvas = resample(canvas, canvas.width, canvas.height, canvas.width * r.scale, canvas.height * r.scale);
    } else {
      blob = await encodeCanvas(canvas, fmt, o.quality / 100);
    }
    // Jangan pernah membuat file lebih besar bila bentuknya tidak berubah.
    if (sameFormat && scale === 1 && scaleUsed === 1 && blob.size >= file.size && (o.mode === "quality" || file.size <= o.targetKb * 1024)) {
      return { blob: file, w: d.width, h: d.height, ext: FMT_EXT[fmt], note: tr("Sudah optimal — file asli dipertahankan") };
    }
    return { blob, w: canvas.width, h: canvas.height, ext: FMT_EXT[fmt], note };
  },
  renderOptions(o, set) {
    const png = o.format === "png";
    return (
      <>
        <Seg<Mode> label={tr("Mode kompresi")} value={o.mode} onChange={(mode) => set({ mode })} cols="grid-cols-2" options={[{ id: "quality", label: tr("Atur kualitas") }, { id: "target", label: tr("Target ukuran") }]} />
        <div className="grid sm:grid-cols-2 gap-4">
          <Select label={tr("Format Output")} value={o.format} onChange={(e) => set({ format: e.target.value as O["format"] })}>
            <option value="keep">{tr("Sesuai asli")}</option>
            <option value="jpeg">{tr("JPEG")}</option>
            <option value="webp">{tr("WEBP (paling kecil)")}</option>
            <option value="png">{tr("PNG")}</option>
          </Select>
          <Select label={tr("Perkecil dimensi (sisi terpanjang)")} value={String(o.maxSide)} onChange={(e) => set({ maxSide: Number(e.target.value) })}>
            {MAX_SIDES.map((s) => (
              <option key={s} value={String(s)}>{s === 0 ? tr("Tidak diubah") : `${s} px`}</option>
            ))}
          </Select>
        </div>
        {o.mode === "quality" ? (
          <SliderRow label={tr("Kualitas")} value={o.quality} min={10} max={100} unit="%" onChange={(quality) => set({ quality })} disabled={png} />
        ) : (
          <div className="grid sm:grid-cols-2 gap-4 items-end">
            <NumField label={tr("Ukuran maksimum")} value={o.targetKb} min={5} max={50000} suffix="KB" onChange={(targetKb) => set({ targetKb })} />
            <GamatoCheckbox checked={o.allowDownscale} onChange={(allowDownscale) => set({ allowDownscale })} label={tr("Boleh memperkecil dimensi bila perlu")} />
          </div>
        )}
        {(png || o.format === "keep") && (
          <div className="grid sm:grid-cols-2 gap-4 items-end">
            <Select label={tr("PNG: kurangi jumlah warna")} value={String(o.colors)} onChange={(e) => set({ colors: Number(e.target.value) })}>
              <option value="0">{tr("Tanpa (lossless)")}</option>
              <option value="256">{tr("256 warna")}</option>
              <option value="128">{tr("128 warna")}</option>
              <option value="64">{tr("64 warna")}</option>
              <option value="32">{tr("32 warna")}</option>
            </Select>
            <GamatoCheckbox checked={o.dither} onChange={(dither) => set({ dither })} label={tr("Dithering (gradasi lebih halus)")} disabled={o.colors === 0} />
          </div>
        )}
        {png && o.mode === "quality" && <p className="text-xs text-slate-500 dark:text-slate-400">{tr("PNG tidak memakai slider kualitas — gunakan pengurangan warna untuk memperkecil.")}</p>}
      </>
    );
  },
};

export const ImageCompress: React.FC = () => <ImageBatchTool cfg={cfg} />;
