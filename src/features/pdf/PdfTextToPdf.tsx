import { safeMsg } from "@/lib/safety";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { AlignLeft, Loader2, FileText, Upload, Eye } from "lucide-react";
import { downloadBlob } from "@/lib/file";
import { stampGamatoBranding } from "@/lib/pdfBranding";
import { buildTextPdf, PAGE_SIZES, type TextPdfOptions } from "@/lib/pdfKit/textPdf";
import { openThumbDoc } from "@/lib/pdfKit/thumbs";
import { pdfBlob } from "@/lib/pdfKit/output";
import { Btn, Input, Select, Textarea } from "@/components/ui/primitives";
import { GamatoCheckbox } from "@/components/ui/GamatoCheckbox";
import { GamatoInlineAlert } from "@/components/ui/GamatoInlineAlert";
import { ToolInfoPanel } from "@/components/ui/ToolInfoPanel";
import { tr } from "@/i18n";

export const PdfTextToPdf: React.FC = () => {
  const [text, setText] = useState("");
  const [opt, setOpt] = useState<Omit<TextPdfOptions, "text">>({
    size: "A4", landscape: false, marginMm: 20, family: "sans", fontSize: 12, lineHeight: 1.4, align: "left", pageNumbers: false, title: "",
  });
  const [isWorking, setIsWorking] = useState(false);
  const [res, setRes] = useState<{ text: string; tone: "success" | "error" } | null>(null);
  const [preview, setPreview] = useState<{ url: string; pages: number; replaced: number } | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const set = <K extends keyof typeof opt>(k: K, v: (typeof opt)[K]) => setOpt((o) => ({ ...o, [k]: v }));
  const full = useMemo<TextPdfOptions>(() => ({ ...opt, text }), [opt, text]);

  // Pratinjau langsung halaman 1 (debounce) — memakai mesin yang sama dengan hasil unduhan.
  useEffect(() => {
    if (!text.trim()) { setPreview(null); return; }
    let off = false;
    const t = setTimeout(async () => {
      setPreviewBusy(true);
      try {
        const r = await buildTextPdf(full);
        const bytes = await r.doc.save();
        const d = await openThumbDoc(bytes);
        const url = await d.thumb(1, 560);
        d.destroy();
        if (!off) setPreview({ url, pages: r.pages, replaced: r.replaced });
      } catch { if (!off) setPreview(null); }
      finally { if (!off) setPreviewBusy(false); }
    }, 450);
    return () => { off = true; clearTimeout(t); };
  }, [full, text]);

  const importFile = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > 8 * 1024 * 1024) { setRes({ text: tr("File teks terlalu besar (maks 8 MB)."), tone: "error" }); return; }
    setText(await f.text());
    setRes(null);
  };

  const handleRun = async () => {
    if (!text.trim()) return;
    setRes(null);
    setIsWorking(true);
    try {
      const r = await buildTextPdf({ ...full, docTitle: opt.title.trim() || undefined });
      await stampGamatoBranding(r.doc);
      downloadBlob(pdfBlob(await r.doc.save()), "gamato-text.pdf");
      setRes({
        text: tr("Teks berhasil dikonversi ke PDF ({0} halaman).", r.pages) + (r.replaced ? " " + tr("{0} karakter tak didukung font diganti \"?\".", r.replaced) : ""),
        tone: "success",
      });
    } catch (err: any) {
      setRes({ text: safeMsg(err) || tr("Gagal."), tone: "error" });
    } finally {
      setIsWorking(false);
    }
  };

  return (
    <div className="grid lg:grid-cols-[1fr_320px] gap-6 items-start">
      <div className="space-y-5">
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 p-5 shadow-sm space-y-3">
          <Textarea label={tr("Teks untuk dijadikan PDF")} rows={12} value={text} onChange={(e) => setText(e.target.value)} placeholder={tr("Tulis atau tempel teks di sini…")} data-testid="text-input" />
          <div className="flex flex-wrap items-center gap-2">
            <Btn variant="secondary" className="!py-1.5 text-xs" onClick={() => fileRef.current?.click()}><Upload className="w-3.5 h-3.5" />{tr("Impor .txt / .md")}</Btn>
            <input ref={fileRef} type="file" accept=".txt,.md,.markdown,.log,.csv,text/plain" className="hidden" onChange={(e) => { void importFile(e.target.files?.[0]); e.target.value = ""; }} />
            <span className="text-xs text-slate-400 ml-auto">{tr("{0} karakter", text.length)}</span>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 p-5 shadow-sm space-y-4" data-testid="text-options">
          <p className="text-xs font-bold uppercase tracking-widest text-slate-400">{tr("Pengaturan halaman & teks")}</p>
          <div className="grid sm:grid-cols-2 gap-4">
            <Select label={tr("Ukuran kertas")} value={opt.size} onChange={(e) => set("size", e.target.value)}>
              {Object.keys(PAGE_SIZES).map((k) => <option key={k} value={k}>{k}</option>)}
            </Select>
            <Select label={tr("Orientasi")} value={opt.landscape ? "l" : "p"} onChange={(e) => set("landscape", e.target.value === "l")}>
              <option value="p">{tr("Potret")}</option>
              <option value="l">{tr("Lanskap")}</option>
            </Select>
            <Select label={tr("Jenis font")} value={opt.family} onChange={(e) => set("family", e.target.value as TextPdfOptions["family"])}>
              <option value="sans">{tr("Sans-serif (Helvetica)")}</option>
              <option value="serif">{tr("Serif (Times)")}</option>
              <option value="mono">{tr("Monospace (Courier)")}</option>
            </Select>
            <Select label={tr("Perataan")} value={opt.align} onChange={(e) => set("align", e.target.value as TextPdfOptions["align"])}>
              <option value="left">{tr("Rata kiri")}</option>
              <option value="justify">{tr("Rata kiri-kanan")}</option>
              <option value="center">{tr("Tengah")}</option>
              <option value="right">{tr("Rata kanan")}</option>
            </Select>
            <Input label={tr("Ukuran font (pt)")} type="number" min={6} max={48} value={opt.fontSize} onChange={(e) => set("fontSize", Math.min(48, Math.max(6, Number(e.target.value) || 12)))} />
            <Input label={tr("Jarak antarbaris")} type="number" min={1} max={3} step={0.1} value={opt.lineHeight} onChange={(e) => set("lineHeight", Math.min(3, Math.max(1, Number(e.target.value) || 1.4)))} />
            <Input label={tr("Margin (mm)")} type="number" min={5} max={60} value={opt.marginMm} onChange={(e) => set("marginMm", Math.min(60, Math.max(5, Number(e.target.value) || 20)))} />
            <Input label={tr("Judul di halaman pertama (opsional)")} value={opt.title} onChange={(e) => set("title", e.target.value)} />
          </div>
          <GamatoCheckbox checked={opt.pageNumbers} onChange={(v) => set("pageNumbers", v)} label={tr("Tampilkan nomor halaman")} />
        </div>

        {preview?.replaced ? <GamatoInlineAlert tone="warning" message={tr("{0} karakter (mis. emoji/aksara non-Latin) tidak ada di font PDF dan akan diganti \"?\".", preview.replaced)} /> : null}

        <Btn onClick={handleRun} disabled={isWorking || !text.trim()} className="w-full py-3.5" data-testid="text-run">
          {isWorking ? <><Loader2 className="w-4 h-4 animate-spin" />{tr("Memproses…")}</> : <><FileText className="w-4 h-4" />{tr("Jadikan PDF")}</>}
        </Btn>
      </div>

      <div className="space-y-4 lg:sticky lg:top-24">
        {preview && (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm p-3" data-testid="text-preview">
            <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-slate-400 px-1 pb-2"><Eye className="w-3.5 h-3.5" />{tr("Pratinjau")} · {tr("{0} halaman", preview.pages)}{previewBusy && <Loader2 className="w-3 h-3 animate-spin ml-1" />}</p>
            <img src={preview.url} alt={tr("Pratinjau halaman 1")} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white" />
          </div>
        )}
        <ToolInfoPanel
          icon={<AlignLeft className="w-5 h-5" />}
          label={tr("Teks → PDF")}
          desc={tr("Teks polos ke PDF")}
          points={[tr("Teks polos jadi PDF rapi dengan pembungkus kata yang akurat."), tr("Atur kertas, margin, font, perataan, dan nomor halaman."), tr("Mendukung karakter Unicode umum (→ ≥ ✓ é ñ Я α …).")]}
          info={res?.text ?? null}
          infoTone={res?.tone ?? "success"}
        />
      </div>
    </div>
  );
};
