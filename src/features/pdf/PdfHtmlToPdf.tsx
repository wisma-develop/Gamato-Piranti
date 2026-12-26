import React, { useEffect, useMemo, useState } from "react";
import { Code2, Loader2, Download } from "lucide-react";
import { PDFDocument } from "pdf-lib";
import { downloadBlob } from "@/lib/file";
import { stampGamatoBranding } from "@/lib/pdfBranding";
import { prepareHtml, measureHtml, renderHtmlSlice, type HtmlLayout } from "@/lib/htmlRender";
import { PAGE_SIZES } from "@/lib/pdfKit/textPdf";
import { pdfBlob } from "@/lib/pdfKit/output";
import { Btn, Input, Label, Select, Textarea } from "@/components/ui/primitives";
import { GamatoColorPicker } from "@/components/ui/GamatoColorPicker";
import { GamatoCheckbox } from "@/components/ui/GamatoCheckbox";
import { ToolInfoPanel } from "@/components/ui/ToolInfoPanel";
import { GamatoInlineAlert } from "@/components/ui/GamatoInlineAlert";
import { tr } from "@/i18n";

const DEFAULT_HTML = tr("<div style=\"font-family:'Alan Sans',sans-serif;padding:48px;color:#0f172a;\">\n  <div style=\"font-size:13px;letter-spacing:3px;color:#4f46e5;font-weight:800;\">GAMATO PIRANTI</div>\n  <div style=\"font-size:34px;font-weight:800;margin-top:10px;\">Invoice #001</div>\n  <div style=\"font-size:15px;color:#64748b;margin-top:6px;\">Dibuat langsung dari HTML — full custom.</div>\n</div>");

const PT_PX = 4 / 3; // 1pt = 1.333 css px

export const PdfHtmlToPdf: React.FC = () => {
  const [html, setHtml] = useState(DEFAULT_HTML);
  const [size, setSize] = useState("A4");
  const [landscape, setLandscape] = useState(false);
  const [marginMm, setMarginMm] = useState(10);
  const [bg, setBg] = useState("#ffffff");
  const [single, setSingle] = useState(false);
  const [sharp, setSharp] = useState("2");
  const [isWorking, setIsWorking] = useState(false);
  const [progress, setProgress] = useState("");
  const [res, setRes] = useState<{ text: string; tone: "success" | "error" } | null>(null);
  const [layout, setLayout] = useState<HtmlLayout | null>(null);

  const prepared = useMemo(() => prepareHtml(html), [html]);
  const [pw0, ph0] = PAGE_SIZES[size] ?? PAGE_SIZES.A4;
  const [pageW, pageH] = landscape ? [ph0, pw0] : [pw0, ph0];
  const m = (marginMm / 25.4) * 72;
  const contentWpt = pageW - m * 2;
  const contentHpt = pageH - m * 2;
  const widthPx = Math.round(contentWpt * PT_PX);
  const pageHpx = Math.round(contentHpt * PT_PX);

  // pratinjau: ukur tata letak (jumlah halaman & garis potong) saat HTML/ukuran berubah
  useEffect(() => {
    let off = false;
    const t = setTimeout(async () => {
      try { const l = await measureHtml(prepared, widthPx, pageHpx, single); if (!off) setLayout(l); } catch { if (!off) setLayout(null); }
    }, 350);
    return () => { off = true; clearTimeout(t); };
  }, [prepared, widthPx, pageHpx, single]);

  const handleExport = async () => {
    setIsWorking(true);
    setRes(null);
    try {
      const l = layout ?? (await measureHtml(prepared, widthPx, pageHpx, single));
      const pdf = await PDFDocument.create();
      const pages = l.breaks.length - 1;
      for (let i = 0; i < pages; i++) {
        setProgress(`${i + 1}/${pages}`);
        const y0 = l.breaks[i], y1 = l.breaks[i + 1];
        const canvas = await renderHtmlSlice(prepared, widthPx, y0, y1, bg, parseInt(sharp));
        const blob: Blob = await new Promise((r, j) => canvas.toBlob((b) => (b ? r(b) : j(new Error("toBlob"))), "image/png"));
        const img = await pdf.embedPng(new Uint8Array(await blob.arrayBuffer()));
        const sliceHpt = (y1 - y0) / PT_PX;
        const pgH = single ? Math.min(14400, sliceHpt + m * 2) : pageH;
        const page = pdf.addPage([pageW, pgH]);
        if (bg.toLowerCase() !== "#ffffff") {
          const h = bg.replace("#", "");
          const { rgb } = await import("pdf-lib");
          page.drawRectangle({ x: 0, y: 0, width: pageW, height: pgH, color: rgb(parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255) });
        }
        page.drawImage(img, { x: m, y: pgH - m - sliceHpt, width: contentWpt, height: sliceHpt });
        await new Promise((r) => setTimeout(r, 0));
      }
      await stampGamatoBranding(pdf);
      downloadBlob(pdfBlob(await pdf.save()), "gamato-html-to-pdf.pdf");
      setRes({ text: tr("PDF berhasil dibuat dari HTML ({0} halaman).", pages), tone: "success" });
    } catch (err) {
      console.error("html→pdf", err);
      setRes({ text: tr("Gagal mengekspor. Coba sederhanakan HTML (hindari gambar/font eksternal) lalu ulangi."), tone: "error" });
    } finally {
      setIsWorking(false);
      setProgress("");
    }
  };

  const scalePrev = Math.min(1, 640 / widthPx);

  return (
    <div className="grid lg:grid-cols-[1fr_340px] gap-6 items-start">
      <div className="space-y-5">
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 p-5 shadow-sm space-y-4">
          <Textarea label={tr("Kode HTML (boleh pakai inline style)")} rows={10} value={html} onChange={(e) => setHtml(e.target.value)} className="font-mono text-xs" data-testid="html-input" />
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden">
          <div className="px-5 py-3 bg-slate-50 dark:bg-slate-800 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
            <p className="text-xs font-bold uppercase tracking-widest text-slate-400 dark:text-slate-500">{tr("Preview Langsung")}</p>
            {layout && <p className="text-xs font-semibold text-slate-500" data-testid="html-pages">{tr("{0} halaman", layout.breaks.length - 1)}</p>}
          </div>
          <div className="p-4 overflow-auto bg-slate-100 dark:bg-slate-950" style={{ maxHeight: 520 }}>
            <div className="relative mx-auto bg-white shadow-sm ring-1 ring-slate-200" style={{ width: widthPx * scalePrev, height: (layout?.total ?? pageHpx) * scalePrev }}>
              <iframe title="preview" sandbox="allow-same-origin" srcDoc={prepared.full} className="border-0 origin-top-left absolute left-0 top-0" style={{ width: widthPx, height: layout?.total ?? pageHpx, transform: `scale(${scalePrev})`, background: bg }} />
              {layout && layout.breaks.slice(1, -1).map((b) => (
                <div key={b} className="absolute left-0 right-0 border-t-2 border-dashed border-indigo-400/70 pointer-events-none" style={{ top: b * scalePrev }}>
                  <span className="absolute right-1 -top-4 text-[10px] font-bold text-indigo-500 bg-white/80 px-1 rounded">{tr("potong halaman")}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {res && <GamatoInlineAlert message={res.text} tone={res.tone} />}

        <Btn onClick={handleExport} disabled={isWorking || !html.trim()} className="w-full py-4 text-base" data-testid="html-run">
          {isWorking ? <><Loader2 className="w-4 h-4 animate-spin" />{tr("Merender…")} {progress}</> : <><Download className="w-4 h-4" />{tr("Ekspor ke PDF")}</>}
        </Btn>
      </div>

      <div className="space-y-4">
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 p-5 shadow-sm space-y-4" data-testid="html-options">
          <p className="text-xs font-bold uppercase tracking-widest text-slate-400 dark:text-slate-500">{tr("Ukuran Halaman")}</p>
          <div className="grid grid-cols-2 gap-4">
            <Select label={tr("Kertas")} value={size} onChange={(e) => setSize(e.target.value)}>
              {Object.keys(PAGE_SIZES).map((k) => <option key={k} value={k}>{k}</option>)}
            </Select>
            <Select label={tr("Orientasi")} value={landscape ? "l" : "p"} onChange={(e) => setLandscape(e.target.value === "l")}>
              <option value="p">{tr("Potret")}</option>
              <option value="l">{tr("Lanskap")}</option>
            </Select>
            <Input label={tr("Margin (mm)")} type="number" min={0} max={40} value={marginMm} onChange={(e) => setMarginMm(Math.min(40, Math.max(0, Number(e.target.value) || 0)))} />
            <Select label={tr("Ketajaman")} value={sharp} onChange={(e) => setSharp(e.target.value)}>
              <option value="1">{tr("Standar (1×)")}</option>
              <option value="2">{tr("Tajam (2×)")}</option>
              <option value="3">{tr("Sangat tajam (3×)")}</option>
            </Select>
          </div>
          <GamatoCheckbox checked={single} onChange={setSingle} label={tr("Satu halaman panjang (tanpa dipotong)")} />
          <div>
            <Label>{tr("Warna Latar")}</Label>
            <div className="flex items-center gap-3 mt-1.5">
              <GamatoColorPicker value={bg} onChange={setBg} />
              <span className="text-sm font-mono text-slate-500 dark:text-slate-400">{bg}</span>
            </div>
          </div>
        </div>

        <ToolInfoPanel
          icon={<Code2 className="w-5 h-5" />}
          label={tr("HTML ke PDF")}
          desc={tr("Render HTML/CSS jadi PDF")}
          points={[
            tr("Cocok untuk invoice, surat, sertifikat, atau dokumen custom lain berbasis HTML/CSS."),
            tr("Konten panjang otomatis dipecah ke beberapa halaman di batas elemen; gunakan break-before:page untuk paksa halaman baru."),
            tr("Gambar harus berupa data: URL; skrip, iframe, dan stylesheet eksternal dibuang demi keamanan."),
            tr("Hasil berupa gambar tajam (bukan teks yang bisa disalin)."),
          ]}
          info={null}
        />
      </div>
    </div>
  );
};
