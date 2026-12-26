import React from "react";
import { ArrowLeftRight } from "lucide-react";
import { Select } from "@/components/ui/primitives";
import { GamatoCheckbox } from "@/components/ui/GamatoCheckbox";
import { GamatoColorPicker } from "@/components/ui/GamatoColorPicker";
import { tr } from "@/i18n";
import { encodeCanvas, FMT_EXT, hasTransparency, makeCanvasSafe, resample, sharpen, assertCanvasSize, type RasterFmt } from "@/lib/imageIO";
import { ImageBatchTool, NumField, Seg, SliderRow, type BatchToolConfig } from "./ImageBatchTool";

type Mode = "fit" | "percent" | "exact";
type Fill = "cover" | "contain" | "stretch";
interface O {
  mode: Mode;
  w: number;
  h: number;
  percent: number;
  fill: Fill;
  bg: string;
  transparentBg: boolean;
  upscale: boolean;
  sharpen: number;
  format: "keep" | RasterFmt;
  quality: number;
}

const PRESETS: { label: string; w: number; h: number }[] = [
  { label: "Instagram 1:1", w: 1080, h: 1080 },
  { label: "Instagram 4:5", w: 1080, h: 1350 },
  { label: "Story / Reels", w: 1080, h: 1920 },
  { label: "YouTube 16:9", w: 1280, h: 720 },
  { label: "Full HD", w: 1920, h: 1080 },
  { label: "Facebook Cover", w: 820, h: 312 },
  { label: "X Header", w: 1500, h: 500 },
  { label: "Foto Profil", w: 640, h: 640 },
];

function keepFormat(file: File, transparent: boolean): RasterFmt {
  if (/jpe?g/i.test(file.type)) return "jpeg";
  if (/webp/i.test(file.type)) return "webp";
  if (/png/i.test(file.type)) return "png";
  return transparent ? "png" : "jpeg";
}

const cfg: BatchToolConfig<O> = {
  icon: <ArrowLeftRight className="w-5 h-5" />,
  label: tr("Ubah Ukuran"),
  desc: tr("Resize dengan rasio tetap"),
  points: [
    tr("Tiga cara: muat dalam kotak, skala persen, atau ukuran pas (potong / padding / tarik)."),
    tr("Preset ukuran media sosial sekali klik."),
    tr("Pengecilan bertahap + pertajam opsional agar foto tetap tajam."),
    tr("Gambar kecil tidak diperbesar kecuali kamu mengizinkannya."),
  ],
  suffix: "resized",
  cta: tr("Ubah ukuran"),
  initial: { mode: "fit", w: 1600, h: 1600, percent: 50, fill: "cover", bg: "#ffffff", transparentBg: false, upscale: false, sharpen: 0, format: "keep", quality: 88 },
  async process({ decoded, file }, o) {
    const d = decoded!;
    const sw = d.width;
    const sh = d.height;
    let canvas: HTMLCanvasElement;
    if (o.mode === "percent") {
      const k = o.percent / 100;
      canvas = resample(d.source, sw, sh, sw * k, sh * k);
    } else if (o.mode === "fit") {
      const lw = o.w > 0 ? o.w : Infinity;
      const lh = o.h > 0 ? o.h : Infinity;
      let k = Math.min(lw / sw, lh / sh);
      if (!Number.isFinite(k)) k = 1;
      if (!o.upscale) k = Math.min(k, 1);
      canvas = resample(d.source, sw, sh, sw * k, sh * k);
    } else {
      const tw = Math.max(1, Math.round(o.w || sw));
      const th = Math.max(1, Math.round(o.h || sh));
      assertCanvasSize(tw, th);
      if (o.fill === "stretch") {
        canvas = resample(d.source, sw, sh, tw, th);
      } else {
        const { canvas: c, ctx } = makeCanvasSafe(tw, th);
        if (o.fill === "cover") {
          const k = Math.max(tw / sw, th / sh);
          const scaled = resample(d.source, sw, sh, sw * k, sh * k);
          ctx.drawImage(scaled, (scaled.width - tw) / 2, (scaled.height - th) / 2, tw, th, 0, 0, tw, th);
        } else {
          const k = Math.min(tw / sw, th / sh);
          const scaled = resample(d.source, sw, sh, sw * k, sh * k);
          if (!o.transparentBg) {
            ctx.fillStyle = o.bg;
            ctx.fillRect(0, 0, tw, th);
          }
          ctx.drawImage(scaled, (tw - scaled.width) / 2, (th - scaled.height) / 2);
        }
        canvas = c;
      }
    }
    if (o.sharpen > 0) canvas = sharpen(canvas, o.sharpen / 100);
    const transparent = hasTransparency(canvas);
    const fmt: RasterFmt = o.format === "keep" ? keepFormat(file, transparent) : o.format;
    const blob = await encodeCanvas(canvas, fmt, o.quality / 100, o.bg);
    const note = fmt === "jpeg" && transparent ? tr("transparansi diganti warna latar") : "";
    return { blob, w: canvas.width, h: canvas.height, ext: FMT_EXT[fmt], note };
  },
  renderOptions(o, set, sel) {
    return (
      <>
        <div>
          <p className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1.5">{tr("Preset cepat")}</p>
          <div className="flex flex-wrap gap-2">
            {PRESETS.map((p) => (
              <button key={p.label} type="button" onClick={() => set({ mode: "exact", w: p.w, h: p.h })} className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-indigo-50 dark:hover:bg-indigo-500/10 hover:text-indigo-700 transition-colors">
                {p.label} <span className="text-slate-400">{p.w}×{p.h}</span>
              </button>
            ))}
          </div>
        </div>
        <Seg<Mode> label={tr("Cara mengubah ukuran")} value={o.mode} onChange={(mode) => set({ mode })} options={[{ id: "fit", label: tr("Muat dalam kotak") }, { id: "percent", label: tr("Skala persen") }, { id: "exact", label: tr("Ukuran pas") }]} />
        {o.mode === "percent" ? (
          <SliderRow label={tr("Skala")} value={o.percent} min={5} max={400} unit="%" onChange={(percent) => set({ percent })} />
        ) : (
          <div className="grid grid-cols-2 gap-4">
            <NumField label={tr("Lebar (px)")} value={o.w} min={0} max={16384} onChange={(w) => set({ w })} />
            <NumField label={tr("Tinggi (px)")} value={o.h} min={0} max={16384} onChange={(h) => set({ h })} />
            <p className="col-span-2 text-xs text-slate-500 dark:text-slate-400">
              {o.mode === "fit" ? tr("Rasio gambar tetap terjaga. Isi 0 untuk membiarkan sisi itu mengikuti rasio.") : tr("Hasil persis selebar × setinggi angka ini.")}
              {sel && sel.w > 0 && <> {tr("Ukuran asli: {0}×{1}", sel.w, sel.h)}</>}
            </p>
          </div>
        )}
        {o.mode === "exact" && (
          <>
            <Seg<Fill> label={tr("Bila rasio berbeda")} value={o.fill} onChange={(fill) => set({ fill })} options={[{ id: "cover", label: tr("Potong tengah") }, { id: "contain", label: tr("Padding") }, { id: "stretch", label: tr("Tarik") }]} />
            {o.fill === "contain" && (
              <div className="flex flex-wrap items-center gap-4">
                <GamatoColorPicker value={o.bg} onChange={(bg) => set({ bg })} label={tr("Warna padding")} />
                <GamatoCheckbox checked={o.transparentBg} onChange={(transparentBg) => set({ transparentBg })} label={tr("Transparan (PNG/WEBP)")} />
              </div>
            )}
          </>
        )}
        {o.mode === "fit" && <GamatoCheckbox checked={o.upscale} onChange={(upscale) => set({ upscale })} label={tr("Boleh memperbesar gambar kecil")} />}
        <SliderRow label={tr("Pertajam setelah ubah ukuran")} value={o.sharpen} min={0} max={100} unit="%" onChange={(sharpen) => set({ sharpen })} />
        <div className="grid sm:grid-cols-2 gap-4">
          <Select label={tr("Format Output")} value={o.format} onChange={(e) => set({ format: e.target.value as O["format"] })}>
            <option value="keep">{tr("Sesuai asli")}</option>
            <option value="jpeg">{tr("JPEG")}</option>
            <option value="png">{tr("PNG")}</option>
            <option value="webp">{tr("WEBP")}</option>
          </Select>
          <SliderRow label={tr("Kualitas")} value={o.quality} min={10} max={100} unit="%" onChange={(quality) => set({ quality })} disabled={o.format === "png"} />
        </div>
      </>
    );
  },
};

export const ImageResize: React.FC = () => <ImageBatchTool cfg={cfg} />;
