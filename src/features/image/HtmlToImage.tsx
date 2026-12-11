import React, { useState } from "react";
import { Code2, Loader2, Download } from "lucide-react";
import { downloadBlob } from "@/lib/file";
import { encodeCanvas, FMT_EXT, type RasterFmt } from "@/lib/imageIO";
import { renderHtmlToCanvas } from "@/lib/htmlRender";
import { Btn, Input, Label, Textarea } from "@/components/ui/primitives";
import { GamatoColorPicker } from "@/components/ui/GamatoColorPicker";
import { GamatoCheckbox } from "@/components/ui/GamatoCheckbox";
import { Seg, SliderRow } from "./ImageBatchTool";
import { ToolInfoPanel } from "@/components/ui/ToolInfoPanel";
import { GamatoInlineAlert } from "@/components/ui/GamatoInlineAlert";
import { msgStarts, tr } from "@/i18n";

const TEMPLATES: Record<string, string> = {
  quote: tr("<div style=\"font-family:'Alan Sans',sans-serif;text-align:center;color:#fff;padding:32px;\">\n  <div style=\"font-size:30px;font-weight:800;line-height:1.35;margin-bottom:14px;\">\"Kerja keras hari ini, hasil manis nanti.\"</div>\n  <div style=\"font-size:16px;opacity:.85;\">— Gamato Piranti</div>\n</div>"),
  badge: tr("<div style=\"font-family:'Alan Sans',sans-serif;background:#ffffff;border-radius:20px;padding:20px 32px;box-shadow:0 10px 30px rgba(0,0,0,.25);text-align:center;\">\n  <div style=\"font-size:13px;letter-spacing:2px;color:#6366f1;font-weight:700;\">SERTIFIKAT DIGITAL</div>\n  <div style=\"font-size:26px;font-weight:800;color:#0f172a;margin-top:6px;\">Nama Peserta</div>\n  <div style=\"font-size:14px;color:#64748b;margin-top:4px;\">Telah menyelesaikan pelatihan</div>\n</div>"),
  banner: tr("<div style=\"font-family:'Alan Sans',sans-serif;width:100%;height:100%;display:flex;align-items:center;justify-content:space-between;padding:0 40px;color:#fff;box-sizing:border-box;\">\n  <div style=\"font-size:34px;font-weight:800;\">Diskon 50%!</div>\n  <div style=\"font-size:16px;background:#fff;color:#4f46e5;padding:10px 20px;border-radius:999px;font-weight:700;\">Belanja Sekarang</div>\n</div>"),
};

export const HtmlToImage: React.FC = () => {
  const [html, setHtml] = useState(TEMPLATES.quote);
  const [width, setWidth] = useState(800);
  const [height, setHeight] = useState(500);
  const [bg, setBg] = useState("#4f46e5");
  const [scale, setScale] = useState(2);
  const [transparent, setTransparent] = useState(false);
  const [fmt, setFmt] = useState<RasterFmt>("png");
  const [quality, setQuality] = useState(92);
  const [isWorking, setIsWorking] = useState(false);
  const [info, setInfo] = useState<string | null>(null);

  const previewDoc = `<!doctype html><html><head><meta charset="utf-8" /><style>html,body{margin:0;padding:0;background:${bg};width:${width}px;height:${height}px;overflow:hidden;}</style></head><body>${html}</body></html>`;

  const handleExport = async () => {
    setIsWorking(true);
    setInfo(null);
    try {
      const canvas = await renderHtmlToCanvas(html, width, height, bg, scale, transparent && fmt !== "jpeg");
      const blob = await encodeCanvas(canvas, fmt, quality / 100, bg);
      downloadBlob(blob, `gamato-html-to-image.${FMT_EXT[fmt]}`);
      setInfo(tr("Gambar berhasil dibuat dari HTML.") + ` ${canvas.width}×${canvas.height} px`);
    } catch (err: any) {
      setInfo(tr("Gagal mengekspor. Coba sederhanakan HTML (hindari gambar/font eksternal) lalu ulangi."));
    } finally {
      setIsWorking(false);
    }
  };

  return (
    <div className="grid lg:grid-cols-[1fr_360px] gap-6 items-start">
      <div className="space-y-5">
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 p-5 shadow-sm space-y-4">
          <div className="flex flex-wrap gap-2">
            <span className="text-xs font-bold text-slate-400 dark:text-slate-500 self-center mr-1">{tr("Template:")}</span>
            {Object.keys(TEMPLATES).map((k) => (
              <button key={k} type="button" onClick={() => setHtml(TEMPLATES[k])} className="text-xs font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 px-3 py-1.5 rounded-lg capitalize">
                {k}
              </button>
            ))}
          </div>
          <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 dark:text-indigo-400 cursor-pointer hover:underline">
            {tr("Impor file .html")}
            <input type="file" accept=".html,.htm,text/html,text/plain" className="hidden" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setHtml(await f.text()); e.target.value = ""; }} />
          </label>
          <Textarea label={tr("Kode HTML (boleh pakai inline style)")} rows={10} value={html} onChange={(e) => setHtml(e.target.value)} className="font-mono text-xs" />
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden">
          <div className="px-5 py-3 bg-slate-50 dark:bg-slate-800 border-b border-slate-100 dark:border-slate-800">
            <p className="text-xs font-bold uppercase tracking-widest text-slate-400 dark:text-slate-500">{tr("Preview Langsung")}</p>
          </div>
          <div className="p-4 flex justify-center overflow-auto bg-slate-100 dark:bg-slate-950">
            <iframe title="preview" srcDoc={previewDoc} className="border border-slate-200 dark:border-slate-700 rounded-lg bg-white shrink-0" style={{ width, height, maxWidth: "100%" }} sandbox="" />
          </div>
        </div>

        {info && <GamatoInlineAlert message={info} tone={msgStarts(info, "Gagal") ? "error" : "success"} />}

        <Btn onClick={handleExport} disabled={isWorking || !html.trim()} className="w-full py-4 text-base">
          {isWorking ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              {tr("Merender…")}
            </>
          ) : (
            <>
              <Download className="w-4 h-4" />
              {tr("Ekspor gambar")}
            </>
          )}
        </Btn>
      </div>

      <div className="space-y-4">
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 p-5 shadow-sm space-y-4">
          <p className="text-xs font-bold uppercase tracking-widest text-slate-400 dark:text-slate-500">{tr("Ukuran Kanvas")}</p>
          <div className="grid grid-cols-2 gap-4">
            <Input label={tr("Lebar (px)")} type="number" min={100} max={3000} value={width} onChange={(e) => setWidth(parseInt(e.target.value) || 800)} />
            <Input label={tr("Tinggi (px)")} type="number" min={100} max={3000} value={height} onChange={(e) => setHeight(parseInt(e.target.value) || 500)} />
          </div>
          <div>
            <Label>{tr("Warna Latar")}</Label>
            <div className="flex items-center gap-3 mt-1.5">
              <GamatoColorPicker value={bg} onChange={setBg} />
              <span className="text-sm font-mono text-slate-500 dark:text-slate-400">{bg}</span>
            </div>
          </div>
          <GamatoCheckbox checked={transparent && fmt !== "jpeg"} disabled={fmt === "jpeg"} onChange={setTransparent} label={tr("Latar transparan (PNG/WEBP)")} />
          <Seg<number> label={tr("Skala (ketajaman)")} value={scale} onChange={setScale} cols="grid-cols-4" options={[1, 2, 3, 4].map((n) => ({ id: n, label: `${n}×` }))} />
          <Seg<RasterFmt> label={tr("Format Output")} value={fmt} onChange={setFmt} cols="grid-cols-3" options={[{ id: "png", label: "PNG" }, { id: "jpeg", label: "JPEG" }, { id: "webp", label: "WEBP" }]} />
          {fmt !== "png" && <SliderRow label={tr("Kualitas")} value={quality} min={10} max={100} unit="%" onChange={setQuality} />}
          <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">{tr("Hasil: {0}×{1} px", Math.round(width * scale), Math.round(height * scale))}</p>
        </div>

        <ToolInfoPanel
          icon={<Code2 className="w-5 h-5" />}
          label={tr("HTML ke Gambar")}
          desc={tr("Render HTML/CSS jadi PNG")}
          points={[
            tr("Ideal untuk kartu kutipan, badge, banner promo — semua dengan HTML/CSS sederhana."),
            tr("Gambar/font dari luar situs bisa gagal diekspor karena batasan keamanan browser; gunakan CSS/inline style untuk hasil paling stabil."),
          ]}
        />
      </div>
    </div>
  );
};
