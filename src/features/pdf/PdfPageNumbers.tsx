import { safeMsg } from "@/lib/safety";
import React, { useEffect, useMemo, useState } from "react";
import { ListOrdered, Loader2, Zap, Eye } from "lucide-react";
import { PDFDocument, degrees, rgb } from "pdf-lib";
import { downloadBlob } from "@/lib/file";
import { stampGamatoBranding } from "@/lib/pdfBranding";
import { pageGeo, toUser, toRoman, toAlpha } from "@/lib/pdfKit/pageGeometry";
import { PdfFonts, type Family } from "@/lib/pdfKit/pdfFonts";
import { parsePages, invalidMessage } from "@/lib/pdfKit/pageSpec";
import { openThumbDoc } from "@/lib/pdfKit/thumbs";
import { pdfBlob } from "@/lib/pdfKit/output";
import { usePdfSource } from "@/hooks/usePdfSource";
import { PdfSourceBox } from "@/components/pdf/PdfSourceBox";
import { Btn, Input, Label, Select } from "@/components/ui/primitives";
import { GamatoCheckbox } from "@/components/ui/GamatoCheckbox";
import { GamatoColorPicker } from "@/components/ui/GamatoColorPicker";
import { ToolInfoPanel } from "@/components/ui/ToolInfoPanel";
import { tr } from "@/i18n";

type Position = "bottom-center" | "bottom-right" | "bottom-left" | "top-center" | "top-right" | "top-left";

interface Opts {
  format: string; startAt: number; fontSize: number; color: string; position: Position; family: Family; bold: boolean;
  marginMm: number; skipFirst: number; range: string; mirror: boolean;
}

const fmt = (format: string, n: number, total: number) =>
  format
    .replace(/\{total\}/g, String(total))
    .replace(/\{roman\}/g, toRoman(n, false))
    .replace(/\{ROMAN\}/g, toRoman(n, true))
    .replace(/\{alpha\}/g, toAlpha(n, false))
    .replace(/\{ALPHA\}/g, toAlpha(n, true))
    .replace(/\{n\}/g, String(n));

async function applyNumbers(doc: PDFDocument, o: Opts, only?: number[]): Promise<{ count: number; replaced: number }> {
  const fonts = new PdfFonts(doc);
  const h = o.color.replace("#", "");
  const col = rgb(parseInt(h.slice(0, 2), 16) / 255, parseInt(h.slice(2, 4), 16) / 255, parseInt(h.slice(4, 6), 16) / 255);
  const pages = doc.getPages();
  const total = pages.length;
  const sel = o.range.trim() ? new Set(parsePages(o.range, total).set) : null;
  const margin = (o.marginMm / 25.4) * 72;
  let count = 0;
  let numbered = 0; // urutan halaman yang benar-benar diberi nomor
  for (let idx = 0; idx < total; idx++) {
    if (idx < o.skipFirst || (sel && !sel.has(idx))) continue;
    const n = o.startAt + numbered;
    numbered++;
    if (only && !only.includes(idx)) continue;
    const label = fmt(o.format, n, total);
    const picked = await fonts.pick(label, o.family, o.bold);
    const page = pages[idx];
    const g = pageGeo(page);
    const tw = picked.font.widthOfTextAtSize(picked.text, o.fontSize);
    // posisi bergantian (gaya buku): sisi luar halaman — kanan pada ganjil, kiri pada genap
    let pos = o.position;
    if (o.mirror && !pos.endsWith("center")) {
      const odd = (idx + 1) % 2 === 1;
      pos = (pos.startsWith("top") ? (odd ? "top-right" : "top-left") : (odd ? "bottom-right" : "bottom-left")) as Position;
    }
    let vx = (g.vw - tw) / 2;
    if (pos.endsWith("left")) vx = margin;
    else if (pos.endsWith("right")) vx = g.vw - margin - tw;
    const vy = pos.startsWith("top") ? g.vh - margin - o.fontSize * 0.8 : margin - o.fontSize * 0.3;
    const u = toUser(g, vx, Math.max(2, vy));
    page.drawText(picked.text, { x: u.x, y: u.y, size: o.fontSize, font: picked.font, color: col, rotate: degrees(u.angle) });
    count++;
  }
  return { count, replaced: fonts.replacedTotal };
}

export const PdfPageNumbers: React.FC = () => {
  const src = usePdfSource();
  const [o, setO] = useState<Opts>({ format: tr("{n} / {total}"), startAt: 1, fontSize: 11, color: "#334155", position: "bottom-center", family: "sans", bold: false, marginMm: 10, skipFirst: 0, range: "", mirror: false });
  const [isWorking, setIsWorking] = useState(false);
  const [res, setRes] = useState<{ text: string; tone: "success" | "error" } | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const set = <K extends keyof Opts>(k: K, v: Opts[K]) => setO((p) => ({ ...p, [k]: v }));

  const rangeParsed = useMemo(() => (o.range.trim() && src.pageCount ? parsePages(o.range, src.pageCount) : null), [o.range, src.pageCount]);
  const rangeErr = rangeParsed ? invalidMessage(rangeParsed.invalid) : null;
  const firstIdx = useMemo(() => {
    for (let i = o.skipFirst; i < src.pageCount; i++) if (!rangeParsed || rangeParsed.set.includes(i)) return i;
    return -1;
  }, [o.skipFirst, rangeParsed, src.pageCount]);

  // Pratinjau halaman pertama yang bernomor — memakai mesin yang sama dengan hasil akhir.
  useEffect(() => {
    if (src.status !== "ready" || !src.bytes || firstIdx < 0) { setPreview(null); return; }
    let off = false;
    const t = setTimeout(async () => {
      try {
        const full = await PDFDocument.load(src.bytes!, { updateMetadata: false });
        const one = await PDFDocument.create();
        const [p] = await one.copyPages(full, [firstIdx]);
        one.addPage(p);
        // satu halaman saja: total & nomor dihitung seolah dokumen penuh
        const saved: Opts = { ...o, skipFirst: 0, range: "", format: o.format.replace(/\{total\}/g, String(full.getPageCount())) };
        await applyNumbers(one, saved);
        const d = await openThumbDoc(await one.save());
        const url = await d.thumb(1, 420);
        d.destroy();
        if (!off) setPreview(url);
      } catch { if (!off) setPreview(null); }
    }, 350);
    return () => { off = true; clearTimeout(t); };
  }, [o, src.status, src.bytes, firstIdx]);

  const handleRun = async () => {
    if (!src.bytes) return;
    setRes(null);
    setIsWorking(true);
    try {
      const doc = await PDFDocument.load(src.bytes, { updateMetadata: false });
      const { count, replaced } = await applyNumbers(doc, o);
      if (!count) { setRes({ text: tr("Tidak ada halaman yang diberi nomor — periksa 'lewati' dan rentang halaman."), tone: "error" }); return; }
      await stampGamatoBranding(doc);
      downloadBlob(pdfBlob(await doc.save()), "gamato-numbered.pdf");
      setRes({ text: tr("Nomor halaman ditambahkan ke {0} halaman.", count) + (replaced ? " " + tr("{0} karakter tak didukung font diganti \"?\".", replaced) : ""), tone: "success" });
    } catch (err: any) {
      setRes({ text: safeMsg(err) || tr("Gagal menambahkan nomor halaman."), tone: "error" });
    } finally {
      setIsWorking(false);
    }
  };

  return (
    <div className="grid lg:grid-cols-[1fr_320px] gap-6 items-start">
      <div className="space-y-5">
        <PdfSourceBox src={src} onReset={() => { setRes(null); setPreview(null); }} />
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 p-5 shadow-sm space-y-4" data-testid="pn-options">
          <Input label={tr("Format")} value={o.format} onChange={(e) => set("format", e.target.value)} placeholder={tr("{n} / {total}")} data-testid="pn-format" />
          <p className="text-xs text-slate-400 dark:text-slate-500 -mt-2">
            {tr("Token:")} <code className="bg-slate-100 dark:bg-slate-800 rounded px-1">{"{n}"}</code> {tr("nomor")}, <code className="bg-slate-100 dark:bg-slate-800 rounded px-1">{"{total}"}</code> {tr("total halaman")}, <code className="bg-slate-100 dark:bg-slate-800 rounded px-1">{"{roman}"}</code>/<code className="bg-slate-100 dark:bg-slate-800 rounded px-1">{"{ROMAN}"}</code> {tr("angka Romawi")}, <code className="bg-slate-100 dark:bg-slate-800 rounded px-1">{"{alpha}"}</code> {tr("huruf")}. {tr("Contoh: \"Halaman {n} dari {total}\".")}
          </p>
          <div className="grid sm:grid-cols-2 gap-4">
            <Input label={tr("Mulai dari")} type="number" value={o.startAt} onChange={(e) => set("startAt", parseInt(e.target.value) || 1)} />
            <Input label={tr("Lewati halaman pertama sebanyak")} type="number" min={0} value={o.skipFirst} onChange={(e) => set("skipFirst", Math.max(0, parseInt(e.target.value) || 0))} data-testid="pn-skip" />
            <div>
              <Input label={tr("Hanya halaman (kosong = semua)")} value={o.range} onChange={(e) => set("range", e.target.value)} placeholder={tr("contoh: 2-10")} />
              {rangeErr && <p className="mt-1 text-xs text-red-500">{rangeErr}</p>}
            </div>
            <Select label={tr("Posisi")} value={o.position} onChange={(e) => set("position", e.target.value as Position)}>
              <option value="bottom-center">{tr("Bawah Tengah")}</option>
              <option value="bottom-right">{tr("Bawah Kanan")}</option>
              <option value="bottom-left">{tr("Bawah Kiri")}</option>
              <option value="top-center">{tr("Atas Tengah")}</option>
              <option value="top-right">{tr("Atas Kanan")}</option>
              <option value="top-left">{tr("Atas Kiri")}</option>
            </Select>
            <Select label={tr("Jenis font")} value={o.family} onChange={(e) => set("family", e.target.value as Family)}>
              <option value="sans">{tr("Sans-serif (Helvetica)")}</option>
              <option value="serif">{tr("Serif (Times)")}</option>
              <option value="mono">{tr("Monospace (Courier)")}</option>
            </Select>
            <Input label={tr("Ukuran Font (pt)")} type="number" min={6} max={40} value={o.fontSize} onChange={(e) => set("fontSize", Math.min(40, Math.max(6, parseInt(e.target.value) || 11)))} />
            <Input label={tr("Jarak dari tepi (mm)")} type="number" min={3} max={40} value={o.marginMm} onChange={(e) => set("marginMm", Math.min(40, Math.max(3, Number(e.target.value) || 10)))} />
            <div>
              <Label>{tr("Warna")}</Label>
              <GamatoColorPicker value={o.color} onChange={(c) => set("color", c)} className="mt-1.5" />
            </div>
          </div>
          <div className="space-y-2.5">
            <GamatoCheckbox checked={o.bold} onChange={(v) => set("bold", v)} label={tr("Tebal")} />
            <GamatoCheckbox checked={o.mirror} onChange={(v) => set("mirror", v)} label={tr("Posisi bergantian gaya buku (sisi luar: kanan di ganjil, kiri di genap)")} />
          </div>
        </div>
        <Btn onClick={handleRun} disabled={isWorking || src.status !== "ready" || !!rangeErr} className="w-full py-4 text-base" data-testid="pn-run">
          {isWorking ? <><Loader2 className="w-4 h-4 animate-spin" />{tr("Memproses…")}</> : <><Zap className="w-4 h-4" />{tr("Tambahkan Nomor Halaman")}</>}
        </Btn>
      </div>
      <div className="space-y-4 lg:sticky lg:top-24">
        {preview && (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm p-3" data-testid="pn-preview">
            <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest text-slate-400 px-1 pb-2"><Eye className="w-3.5 h-3.5" />{tr("Pratinjau")}</p>
            <img src={preview} alt={tr("Pratinjau halaman 1")} className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white" />
          </div>
        )}
        <ToolInfoPanel
          icon={<ListOrdered className="w-5 h-5" />}
          label={tr("Nomor Halaman")}
          desc={tr("Tambahkan ke semua halaman")}
          points={[tr("Format bebas diatur, bisa mulai dari angka berapa saja."), tr("Posisi bisa dipilih di 6 titik berbeda."), tr("Lewati sampul, pilih rentang, angka Romawi, dan posisi bergantian gaya buku."), tr("Halaman yang diputar tetap diberi nomor di tepi yang benar.")]}
          info={res?.text ?? null}
          infoTone={res?.tone ?? "success"}
        />
      </div>
    </div>
  );
};
