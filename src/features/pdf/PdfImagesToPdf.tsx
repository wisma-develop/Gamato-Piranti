import { safeMsg } from "@/lib/safety";
import React, { useEffect, useRef, useState } from "react";
import { FileImage, Loader2, Zap, Trash2, ArrowUp, ArrowDown, RotateCw, GripVertical, Plus } from "lucide-react";
import { downloadBlob } from "@/lib/file";
import { stampGamatoBranding } from "@/lib/pdfBranding";
import { buildImagesPdf, isImageFile, type ImgItem, type ImagesPdfOptions } from "@/lib/pdfKit/imagesPdf";
import { PAGE_SIZES } from "@/lib/pdfKit/textPdf";
import { formatBytes } from "@/lib/pdfKit/source";
import { pdfBlob } from "@/lib/pdfKit/output";
import { Btn, Input, Select } from "@/components/ui/primitives";
import { Dropzone } from "@/components/ui/Dropzone";
import { GamatoInlineAlert } from "@/components/ui/GamatoInlineAlert";
import { ToolInfoPanel } from "@/components/ui/ToolInfoPanel";
import { cn } from "@/utils/cn";
import { tr } from "@/i18n";

let seq = 0;

export const PdfImagesToPdf: React.FC = () => {
  const [items, setItems] = useState<ImgItem[]>([]);
  const [urls, setUrls] = useState<Record<string, string>>({});
  const [opt, setOpt] = useState<ImagesPdfOptions>({ page: "auto", orientation: "auto", marginMm: 0, fit: "contain", bg: "#ffffff" });
  const [notice, setNotice] = useState<string | null>(null);
  const [isWorking, setIsWorking] = useState(false);
  const [progress, setProgress] = useState("");
  const [res, setRes] = useState<{ text: string; tone: "success" | "error" } | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const dragFrom = useRef<number | null>(null);
  const urlRef = useRef<Record<string, string>>({});

  useEffect(() => () => { Object.values(urlRef.current).forEach((u) => URL.revokeObjectURL(u)); }, []);

  const addFiles = (incoming: File[]) => {
    const ok = incoming.filter(isImageFile);
    const bad = incoming.length - ok.length;
    setNotice(bad ? tr("{0} file bukan gambar dan diabaikan.", bad) : null);
    setRes(null);
    const fresh: ImgItem[] = ok.map((file) => ({ id: `i${++seq}`, file, rot: 0 }));
    const nu: Record<string, string> = {};
    fresh.forEach((f) => { nu[f.id] = URL.createObjectURL(f.file); });
    urlRef.current = { ...urlRef.current, ...nu };
    setUrls((u) => ({ ...u, ...nu }));
    setItems((it) => [...it, ...fresh]);
  };

  const move = (i: number, to: number) => {
    if (to < 0 || to >= items.length) return;
    const n = items.slice(); const [m] = n.splice(i, 1); n.splice(to, 0, m); setItems(n);
  };
  const remove = (id: string) => { URL.revokeObjectURL(urlRef.current[id]); delete urlRef.current[id]; setItems((it) => it.filter((x) => x.id !== id)); };
  const rotate = (id: string) => setItems((it) => it.map((x) => (x.id === id ? { ...x, rot: (x.rot + 90) % 360 } : x)));
  const set = <K extends keyof ImagesPdfOptions>(k: K, v: ImagesPdfOptions[K]) => setOpt((o) => ({ ...o, [k]: v }));

  const handleRun = async () => {
    if (!items.length) return;
    setRes(null);
    setIsWorking(true);
    try {
      const doc = await buildImagesPdf(items, opt, (i, n) => setProgress(`${i}/${n}`));
      await stampGamatoBranding(doc);
      downloadBlob(pdfBlob(await doc.save()), "gamato-images.pdf");
      setRes({ text: tr("{0} gambar digabung menjadi PDF.", items.length), tone: "success" });
    } catch (err: any) {
      setRes({ text: safeMsg(err) || tr("Gagal."), tone: "error" });
    } finally {
      setIsWorking(false);
      setProgress("");
    }
  };

  const total = items.reduce((a, f) => a + f.file.size, 0);

  return (
    <div className="grid lg:grid-cols-[1fr_320px] gap-6 items-start">
      <div className="space-y-5">
        <Dropzone
          onFiles={addFiles}
          accept="image/*,.jpg,.jpeg,.png,.webp,.gif,.bmp,.avif"
          multiple
          label={tr("Drop gambar di sini")}
          sublabel={tr("JPG, PNG, WEBP, GIF, BMP, AVIF — urutan bisa diatur")}
          icon={<FileImage className="w-8 h-8 text-slate-400 dark:text-slate-500" />}
          isDragging={isDragging}
          setIsDragging={setIsDragging}
        />
        {notice && <GamatoInlineAlert tone="warning" message={notice} />}

        {items.length > 0 && (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden" data-testid="img-list">
            <div className="flex flex-wrap items-center gap-2 px-5 py-3 border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60">
              <p className="text-sm font-bold text-slate-700 dark:text-slate-200 mr-auto">{tr("{0} gambar", items.length)} · {formatBytes(total)}</p>
              <Btn variant="ghost" className="!px-2.5 !py-1.5 text-xs text-red-500" onClick={() => { items.forEach((x) => remove(x.id)); setRes(null); }}><Trash2 className="w-3.5 h-3.5" />{tr("Kosongkan")}</Btn>
            </div>
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {items.map((it, i) => (
                <li
                  key={it.id}
                  data-testid="img-row"
                  draggable
                  onDragStart={(e) => { dragFrom.current = i; e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", String(i)); }}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => { e.preventDefault(); const f = dragFrom.current; dragFrom.current = null; if (f !== null && f !== i) move(f, i); }}
                  className="flex items-center gap-3 px-4 py-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/50"
                >
                  <GripVertical className="w-4 h-4 text-slate-300 cursor-grab shrink-0 hidden sm:block" aria-hidden />
                  <span className="w-5 text-center text-xs font-bold text-slate-400 shrink-0">{i + 1}</span>
                  <span className="h-14 w-14 shrink-0 grid place-items-center overflow-hidden rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800">
                    <img src={urls[it.id]} alt="" className={cn("max-h-full max-w-full object-contain transition-transform")} style={{ transform: `rotate(${it.rot}deg)` }} />
                  </span>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold text-slate-800 dark:text-slate-100 truncate">{it.file.name}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">{formatBytes(it.file.size)}{it.rot ? ` · ${it.rot}°` : ""}</p>
                  </div>
                  <div className="flex items-center shrink-0">
                    <button type="button" aria-label={tr("Putar")} onClick={() => rotate(it.id)} className="p-1.5 text-slate-400 hover:text-indigo-600 rounded-lg"><RotateCw className="w-4 h-4" /></button>
                    <button type="button" aria-label={tr("Naik")} disabled={i === 0} onClick={() => move(i, i - 1)} className="p-1.5 text-slate-400 hover:text-indigo-600 disabled:opacity-30 rounded-lg"><ArrowUp className="w-4 h-4" /></button>
                    <button type="button" aria-label={tr("Turun")} disabled={i === items.length - 1} onClick={() => move(i, i + 1)} className="p-1.5 text-slate-400 hover:text-indigo-600 disabled:opacity-30 rounded-lg"><ArrowDown className="w-4 h-4" /></button>
                    <button type="button" aria-label={tr("Hapus file")} onClick={() => remove(it.id)} className="p-1.5 text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-500/10 rounded-lg"><Trash2 className="w-4 h-4" /></button>
                  </div>
                </li>
              ))}
            </ul>
            <label className="flex items-center justify-center gap-2 px-5 py-3 text-xs font-semibold text-indigo-600 dark:text-indigo-300 cursor-pointer hover:bg-indigo-50/60 dark:hover:bg-indigo-500/10 border-t border-slate-100 dark:border-slate-800">
              <Plus className="w-3.5 h-3.5" />{tr("Tambah gambar lagi")}
              <input type="file" accept="image/*" multiple className="hidden" onChange={(e) => { if (e.target.files?.length) addFiles(Array.from(e.target.files)); e.target.value = ""; }} />
            </label>
          </div>
        )}

        {items.length > 0 && (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 p-5 shadow-sm space-y-4" data-testid="img-options">
            <p className="text-xs font-bold uppercase tracking-widest text-slate-400">{tr("Pengaturan halaman")}</p>
            <div className="grid sm:grid-cols-2 gap-4">
              <Select label={tr("Ukuran halaman")} value={opt.page} onChange={(e) => set("page", e.target.value as ImagesPdfOptions["page"])}>
                <option value="auto">{tr("Sesuai ukuran gambar")}</option>
                {Object.keys(PAGE_SIZES).map((k) => <option key={k} value={k}>{k}</option>)}
              </Select>
              <Select label={tr("Orientasi")} value={opt.orientation} disabled={opt.page === "auto"} onChange={(e) => set("orientation", e.target.value as ImagesPdfOptions["orientation"])}>
                <option value="auto">{tr("Otomatis (ikut gambar)")}</option>
                <option value="portrait">{tr("Potret")}</option>
                <option value="landscape">{tr("Lanskap")}</option>
              </Select>
              <Select label={tr("Penyesuaian gambar")} value={opt.fit} disabled={opt.page === "auto" && opt.marginMm === 0} onChange={(e) => set("fit", e.target.value as ImagesPdfOptions["fit"])}>
                <option value="contain">{tr("Muat utuh (contain)")}</option>
                <option value="cover">{tr("Penuhi halaman (potong)")}</option>
                <option value="stretch">{tr("Regangkan")}</option>
              </Select>
              <Input label={tr("Margin (mm)")} type="number" min={0} max={50} value={opt.marginMm} onChange={(e) => set("marginMm", Math.min(50, Math.max(0, Number(e.target.value) || 0)))} />
              <div>
                <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5">{tr("Warna latar halaman")}</label>
                <div className="flex items-center gap-3">
                  <input type="color" value={opt.bg} onChange={(e) => set("bg", e.target.value)} className="h-10 w-12 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer p-0.5" aria-label={tr("Warna latar halaman")} />
                  <span className="text-xs font-mono text-slate-500">{opt.bg}</span>
                </div>
              </div>
            </div>
          </div>
        )}

        <Btn onClick={handleRun} disabled={isWorking || !items.length} className="w-full py-3.5" data-testid="img-run">
          {isWorking ? <><Loader2 className="w-4 h-4 animate-spin" />{tr("Memproses…")} {progress}</> : <><Zap className="w-4 h-4" />{tr("Jadikan PDF")}</>}
        </Btn>
      </div>
      <ToolInfoPanel
        icon={<FileImage className="w-5 h-5" />}
        label={tr("Gambar → PDF")}
        desc={tr("JPG/PNG ke PDF")}
        points={[tr("Tiap gambar = 1 halaman, urutan bisa diatur."), tr("JPG/PNG disematkan tanpa kehilangan kualitas; orientasi foto ponsel (EXIF) dihormati."), tr("Pilih kertas (A4/Letter/…), margin, dan cara gambar dimuat.")]}
        info={res?.text ?? null}
        infoTone={res?.tone ?? "success"}
      />
    </div>
  );
};
