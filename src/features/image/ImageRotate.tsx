import React from "react";
import { FlipHorizontal2, FlipVertical2, RotateCcw, RotateCw } from "lucide-react";
import { Select } from "@/components/ui/primitives";
import { GamatoCheckbox } from "@/components/ui/GamatoCheckbox";
import { GamatoColorPicker } from "@/components/ui/GamatoColorPicker";
import { tr } from "@/i18n";
import { encodeCanvas, FMT_EXT, hasTransparency, makeCanvasSafe, type RasterFmt } from "@/lib/imageIO";
import { ImageBatchTool, SliderRow, type BatchToolConfig } from "./ImageBatchTool";

interface O {
  quarter: number; // 0,90,180,270
  fine: number; // -45..45
  flipH: boolean;
  flipV: boolean;
  autoCrop: boolean;
  bg: string;
  transparentBg: boolean;
  format: "keep" | RasterFmt;
  quality: number;
}

function keepFormat(file: File, transparent: boolean): RasterFmt {
  if (/jpe?g/i.test(file.type)) return "jpeg";
  if (/webp/i.test(file.type)) return "webp";
  if (/png/i.test(file.type)) return "png";
  return transparent ? "png" : "jpeg";
}

const cfg: BatchToolConfig<O> = {
  icon: <RotateCw className="w-5 h-5" />,
  label: tr("Putar Gambar"),
  desc: tr("Putar, balik, dan luruskan"),
  points: [
    tr("Putar 90°/180°/270° tanpa kehilangan kualitas, plus sudut halus ±45° untuk meluruskan foto miring."),
    tr("Balik horizontal (cermin) dan vertikal."),
    tr("Sudut halus: isi sudut kosong dengan warna/transparan, atau potong otomatis agar rapi."),
    tr("Rotasi EXIF dari kamera/ponsel sudah diterapkan otomatis."),
  ],
  suffix: "rotated",
  cta: tr("Terapkan"),
  initial: { quarter: 90, fine: 0, flipH: false, flipV: false, autoCrop: false, bg: "#ffffff", transparentBg: true, format: "keep", quality: 92 },
  async process({ decoded, file }, o) {
    const d = decoded!;
    const sw = d.width;
    const sh = d.height;
    const rad = (((o.quarter + o.fine) % 360) * Math.PI) / 180;
    const c = Math.abs(Math.cos(rad));
    const s = Math.abs(Math.sin(rad));
    const exact = o.fine === 0;
    let bw = exact ? (o.quarter % 180 === 0 ? sw : sh) : sw * c + sh * s;
    let bh = exact ? (o.quarter % 180 === 0 ? sh : sw) : sw * s + sh * c;
    if (!exact && o.autoCrop) {
      const k = 1 / (c + s * Math.max(sw / sh, sh / sw));
      // Isi persegi terbesar berproporsi sama dengan gambar asal (diputar kelipatan 90° → tukar sisi).
      const swap = o.quarter % 180 !== 0;
      bw = (swap ? sh : sw) * k;
      bh = (swap ? sw : sh) * k;
    }
    bw = Math.max(1, Math.round(bw));
    bh = Math.max(1, Math.round(bh));
    const { canvas, ctx } = makeCanvasSafe(bw, bh);
    const wantsAlpha = !exact && !o.autoCrop;
    const keep = o.format === "keep" ? keepFormat(file, wantsAlpha && o.transparentBg) : o.format;
    if (wantsAlpha && !(o.transparentBg && keep !== "jpeg")) {
      ctx.fillStyle = o.bg;
      ctx.fillRect(0, 0, bw, bh);
    }
    ctx.translate(bw / 2, bh / 2);
    ctx.rotate(rad);
    ctx.scale(o.flipH ? -1 : 1, o.flipV ? -1 : 1);
    ctx.drawImage(d.source, -sw / 2, -sh / 2, sw, sh);
    const transparent = hasTransparency(canvas);
    const fmt: RasterFmt = o.format === "keep" ? keepFormat(file, transparent) : o.format;
    const blob = await encodeCanvas(canvas, fmt, o.quality / 100, o.bg);
    return { blob, w: bw, h: bh, ext: FMT_EXT[fmt] };
  },
  renderOptions(o, set) {
    const btn = "inline-flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl text-sm font-semibold border-2 transition-all";
    const on = "border-indigo-500 bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300";
    const off = "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-slate-300";
    return (
      <>
        <div>
          <p className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1.5">{tr("Putar")}</p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2" role="group" aria-label={tr("Putar")}>
            <button type="button" className={`${btn} ${o.quarter === 0 ? on : off}`} aria-pressed={o.quarter === 0} onClick={() => set({ quarter: 0 })}>0°</button>
            <button type="button" className={`${btn} ${o.quarter === 90 ? on : off}`} aria-pressed={o.quarter === 90} onClick={() => set({ quarter: 90 })}><RotateCw className="w-4 h-4" />90°</button>
            <button type="button" className={`${btn} ${o.quarter === 180 ? on : off}`} aria-pressed={o.quarter === 180} onClick={() => set({ quarter: 180 })}>180°</button>
            <button type="button" className={`${btn} ${o.quarter === 270 ? on : off}`} aria-pressed={o.quarter === 270} onClick={() => set({ quarter: 270 })}><RotateCcw className="w-4 h-4" />270°</button>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2" role="group" aria-label={tr("Balik")}>
          <button type="button" className={`${btn} ${o.flipH ? on : off}`} aria-pressed={o.flipH} onClick={() => set({ flipH: !o.flipH })}><FlipHorizontal2 className="w-4 h-4" />{tr("Balik horizontal")}</button>
          <button type="button" className={`${btn} ${o.flipV ? on : off}`} aria-pressed={o.flipV} onClick={() => set({ flipV: !o.flipV })}><FlipVertical2 className="w-4 h-4" />{tr("Balik vertikal")}</button>
        </div>
        <SliderRow label={tr("Sudut halus (luruskan foto miring)")} value={o.fine} min={-45} max={45} step={0.5} unit="°" onChange={(fine) => set({ fine })} />
        {o.fine !== 0 && (
          <>
            <GamatoCheckbox checked={o.autoCrop} onChange={(autoCrop) => set({ autoCrop })} label={tr("Potong otomatis (tanpa sudut kosong)")} />
            {!o.autoCrop && (
              <div className="flex flex-wrap items-center gap-4">
                <GamatoColorPicker value={o.bg} onChange={(bg) => set({ bg })} label={tr("Warna isi sudut kosong")} />
                <GamatoCheckbox checked={o.transparentBg} onChange={(transparentBg) => set({ transparentBg })} label={tr("Transparan (PNG/WEBP)")} />
              </div>
            )}
          </>
        )}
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

export const ImageRotate: React.FC = () => <ImageBatchTool cfg={cfg} />;
