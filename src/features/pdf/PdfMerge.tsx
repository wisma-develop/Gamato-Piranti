import { safeMsg } from "@/lib/safety";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Layers, FileText, Trash2, Loader2, Zap, ArrowUp, ArrowDown, GripVertical, Lock, ArrowDownAZ, ArrowUpDown, Plus, AlertCircle } from "lucide-react";
import { PDFDocument } from "pdf-lib";
import { downloadBlob } from "@/lib/file";
import { stampGamatoBranding } from "@/lib/pdfBranding";
import { addOutline } from "@/lib/pdfKit/outline";
import { formatBytes, openPdfBytes, pickPdfs, rejectedMessage, PdfPasswordError } from "@/lib/pdfKit/source";
import { parsePages, invalidMessage } from "@/lib/pdfKit/pageSpec";
import { openThumbDoc } from "@/lib/pdfKit/thumbs";
import { pdfBlob } from "@/lib/pdfKit/output";
import { Btn, Input } from "@/components/ui/primitives";
import { Dropzone } from "@/components/ui/Dropzone";
import { GamatoCheckbox } from "@/components/ui/GamatoCheckbox";
import { GamatoInlineAlert } from "@/components/ui/GamatoInlineAlert";
import { ToolInfoPanel } from "@/components/ui/ToolInfoPanel";
import { cn } from "@/utils/cn";
import { tr } from "@/i18n";

interface Entry {
  id: string;
  file: File;
  status: "loading" | "ready" | "password" | "error";
  bytes: Uint8Array | null;
  pageCount: number;
  error?: string;
  wrongPw?: boolean;
  range: string;
  encrypted?: boolean;
  thumb?: string;
}

let seq = 0;
const newId = () => `m${++seq}`;

const Thumb: React.FC<{ e: Entry; onThumb: (url: string) => void }> = ({ e, onThumb }) => {
  useEffect(() => {
    if (!e.bytes || e.thumb) return;
    let off = false;
    (async () => {
      try {
        const d = await openThumbDoc(e.bytes!);
        const u = await d.thumb(1, 64);
        d.destroy();
        if (!off) onThumb(u);
      } catch { /* tanpa thumbnail */ }
    })();
    return () => { off = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [e.bytes]);
  return e.thumb ? (
    <img src={e.thumb} alt="" className="h-14 w-10 rounded border border-slate-200 dark:border-slate-700 object-cover bg-white" />
  ) : (
    <span className="grid h-14 w-10 place-items-center rounded border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-400">
      {e.status === "loading" ? <Loader2 className="w-4 h-4 animate-spin" /> : e.status === "password" ? <Lock className="w-4 h-4" /> : <FileText className="w-4 h-4" />}
    </span>
  );
};

export const PdfMerge: React.FC = () => {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [isWorking, setIsWorking] = useState(false);
  const [res, setRes] = useState<{ text: string; tone: "success" | "error" } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [bookmarks, setBookmarks] = useState(true);
  const [title, setTitle] = useState("");
  const [pwDraft, setPwDraft] = useState<Record<string, string>>({});
  const dragFrom = useRef<number | null>(null);
  const [overIdx, setOverIdx] = useState<number | null>(null);

  const patch = (id: string, p: Partial<Entry>) => setEntries((es) => es.map((e) => (e.id === id ? { ...e, ...p } : e)));

  const openEntry = async (id: string, file: File, pw = "") => {
    try {
      const o = await openPdfBytes(file, pw);
      const doc = await PDFDocument.load(o.bytes, { updateMetadata: false });
      patch(id, { status: "ready", bytes: o.bytes, pageCount: doc.getPageCount(), encrypted: o.wasEncrypted, error: undefined, wrongPw: false });
    } catch (e: any) {
      if (e instanceof PdfPasswordError) patch(id, { status: "password", wrongPw: e.kind === "wrong" });
      else patch(id, { status: "error", error: safeMsg(e) || tr("Gagal membuka PDF.") });
    }
  };

  const addFiles = (incoming: File[]) => {
    const { accepted, rejected } = pickPdfs(incoming);
    setNotice(rejectedMessage(rejected));
    setRes(null);
    const fresh: Entry[] = accepted.map((file) => ({ id: newId(), file, status: "loading", bytes: null, pageCount: 0, range: "" }));
    setEntries((es) => [...es, ...fresh]);
    fresh.forEach((e) => void openEntry(e.id, e.file));
  };

  const move = (i: number, to: number) => {
    if (to < 0 || to >= entries.length || i === to) return;
    const next = entries.slice();
    const [m] = next.splice(i, 1);
    next.splice(to, 0, m);
    setEntries(next);
  };

  const remove = (id: string) => setEntries((es) => es.filter((e) => e.id !== id));

  const plan = useMemo(() => {
    return entries.map((e) => {
      if (e.status !== "ready") return { e, pages: [] as number[], bad: null as string | null };
      if (!e.range.trim()) return { e, pages: Array.from({ length: e.pageCount }, (_, i) => i), bad: null };
      const r = parsePages(e.range, e.pageCount);
      return { e, pages: r.ordered, bad: invalidMessage(r.invalid) };
    });
  }, [entries]);

  const readyCount = entries.filter((e) => e.status === "ready").length;
  const blocked = entries.some((e) => e.status === "loading" || e.status === "password");
  const anyBad = plan.some((p) => p.bad || (p.e.status === "ready" && p.pages.length === 0));
  const totalPages = plan.reduce((a, p) => a + p.pages.length, 0);
  const totalSize = entries.reduce((a, e) => a + e.file.size, 0);

  const handleRun = async () => {
    if (readyCount < 1 || blocked || anyBad) return;
    setRes(null);
    setIsWorking(true);
    try {
      const doc = await PDFDocument.create();
      const marks: { title: string; pageIndex: number }[] = [];
      for (const p of plan) {
        if (p.e.status !== "ready" || !p.e.bytes) continue;
        const src = await PDFDocument.load(p.e.bytes, { updateMetadata: false });
        marks.push({ title: p.e.file.name.replace(/\.pdf$/i, ""), pageIndex: doc.getPageCount() });
        (await doc.copyPages(src, p.pages)).forEach((pg) => doc.addPage(pg));
      }
      if (bookmarks && marks.length > 1) addOutline(doc, marks);
      if (title.trim()) doc.setTitle(title.trim());
      await stampGamatoBranding(doc);
      downloadBlob(pdfBlob(await doc.save()), "gamato-merged.pdf");
      setRes({ text: tr("{0} PDF berhasil digabung.", readyCount) + ` (${tr("{0} halaman", doc.getPageCount())})`, tone: "success" });
    } catch (err: any) {
      setRes({ text: safeMsg(err) || tr("Gagal memproses PDF."), tone: "error" });
    } finally {
      setIsWorking(false);
    }
  };

  return (
    <div className="grid lg:grid-cols-[1fr_320px] gap-6 items-start">
      <div className="space-y-5">
        <Dropzone
          onFiles={addFiles}
          accept="application/pdf,.pdf"
          multiple
          label={tr("Drop file PDF di sini")}
          sublabel={tr("Bisa pilih beberapa file — seret atau pakai tombol panah untuk mengatur urutan")}
          icon={<FileText className="w-8 h-8 text-slate-400 dark:text-slate-500" />}
          isDragging={isDragging}
          setIsDragging={setIsDragging}
        />
        {notice && <GamatoInlineAlert tone="warning" message={notice} />}

        {entries.length > 0 && (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden" data-testid="merge-list">
            <div className="flex flex-wrap items-center gap-2 px-5 py-3 border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60">
              <p className="text-sm font-bold text-slate-700 dark:text-slate-200 mr-auto">
                {tr("{0} file", entries.length)} · {tr("{0} halaman", totalPages)} · {formatBytes(totalSize)}
              </p>
              <Btn variant="ghost" className="!px-2.5 !py-1.5 text-xs" onClick={() => setEntries((es) => es.slice().sort((a, b) => a.file.name.localeCompare(b.file.name, undefined, { numeric: true })))}>
                <ArrowDownAZ className="w-3.5 h-3.5" />{tr("Urutkan nama")}
              </Btn>
              <Btn variant="ghost" className="!px-2.5 !py-1.5 text-xs" onClick={() => setEntries((es) => es.slice().reverse())}>
                <ArrowUpDown className="w-3.5 h-3.5" />{tr("Balik urutan")}
              </Btn>
              <Btn variant="ghost" className="!px-2.5 !py-1.5 text-xs text-red-500" onClick={() => { setEntries([]); setRes(null); setNotice(null); }}>
                <Trash2 className="w-3.5 h-3.5" />{tr("Kosongkan")}
              </Btn>
            </div>
            <ul className="divide-y divide-slate-100 dark:divide-slate-800">
              {plan.map(({ e, bad }, i) => (
                <li
                  key={e.id}
                  data-testid="merge-row"
                  draggable
                  onDragStart={(ev) => { dragFrom.current = i; ev.dataTransfer.effectAllowed = "move"; ev.dataTransfer.setData("text/plain", String(i)); }}
                  onDragOver={(ev) => { ev.preventDefault(); setOverIdx(i); }}
                  onDragLeave={() => setOverIdx((o) => (o === i ? null : o))}
                  onDrop={(ev) => { ev.preventDefault(); const f = dragFrom.current; dragFrom.current = null; setOverIdx(null); if (f !== null) move(f, i); }}
                  className={cn("px-4 py-3 hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors", overIdx === i && dragFrom.current !== null && dragFrom.current !== i && "bg-indigo-50 dark:bg-indigo-500/10")}
                >
                  <div className="flex items-center gap-3">
                    <GripVertical className="w-4 h-4 text-slate-300 cursor-grab shrink-0 hidden sm:block" aria-hidden />
                    <span className="w-5 text-center text-xs font-bold text-slate-400 shrink-0">{i + 1}</span>
                    <Thumb e={e} onThumb={(u) => patch(e.id, { thumb: u })} />
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-slate-800 dark:text-slate-100 truncate">{e.file.name}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {formatBytes(e.file.size)}
                        {e.status === "ready" && <> · {tr("{0} halaman", e.pageCount)}{e.encrypted ? ` · ${tr("terenkripsi (dibuka)")}` : ""}</>}
                        {e.status === "loading" && <> · {tr("Membuka PDF…")}</>}
                      </p>
                    </div>
                    <div className="flex items-center shrink-0">
                      <button type="button" aria-label={tr("Naik")} disabled={i === 0} onClick={() => move(i, i - 1)} className="p-1.5 text-slate-400 hover:text-indigo-600 disabled:opacity-30 rounded-lg"><ArrowUp className="w-4 h-4" /></button>
                      <button type="button" aria-label={tr("Turun")} disabled={i === entries.length - 1} onClick={() => move(i, i + 1)} className="p-1.5 text-slate-400 hover:text-indigo-600 disabled:opacity-30 rounded-lg"><ArrowDown className="w-4 h-4" /></button>
                      <button type="button" aria-label={tr("Hapus file")} onClick={() => remove(e.id)} className="p-1.5 text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-500/10 rounded-lg"><Trash2 className="w-4 h-4" /></button>
                    </div>
                  </div>
                  {e.status === "ready" && (
                    <div className="mt-2 pl-0 sm:pl-[4.5rem] max-w-md">
                      <Input
                        aria-label={tr("Rentang halaman file ini")}
                        value={e.range}
                        onChange={(ev) => patch(e.id, { range: ev.target.value })}
                        placeholder={tr("Semua halaman (atau mis. 1-3,5)")}
                        className="!py-1.5 !text-xs"
                        data-testid="merge-range"
                      />
                      {bad && <p className="mt-1 text-xs text-red-500">{bad}</p>}
                    </div>
                  )}
                  {e.status === "password" && (
                    <div className="mt-2 sm:pl-[4.5rem] flex flex-col sm:flex-row gap-2 sm:items-center max-w-lg">
                      <Input
                        type="password"
                        aria-label={tr("Password PDF")}
                        placeholder={tr("Password PDF")}
                        value={pwDraft[e.id] ?? ""}
                        onChange={(ev) => setPwDraft((d) => ({ ...d, [e.id]: ev.target.value }))}
                        onKeyDown={(ev) => { if (ev.key === "Enter" && pwDraft[e.id]) void openEntry(e.id, e.file, pwDraft[e.id]); }}
                        className="!py-1.5 !text-xs"
                        data-testid="merge-pw"
                      />
                      <Btn className="!py-1.5 text-xs" onClick={() => void openEntry(e.id, e.file, pwDraft[e.id] ?? "")} disabled={!pwDraft[e.id]} data-testid="merge-pw-ok">{tr("Buka PDF")}</Btn>
                      {e.wrongPw && <span className="text-xs text-red-500">{tr("Password salah. Coba lagi.")}</span>}
                    </div>
                  )}
                  {e.status === "error" && <p className="mt-1.5 sm:pl-[4.5rem] text-xs text-red-500 flex items-center gap-1.5"><AlertCircle className="w-3.5 h-3.5" />{e.error}</p>}
                </li>
              ))}
            </ul>
            <label className="flex items-center justify-center gap-2 px-5 py-3 text-xs font-semibold text-indigo-600 dark:text-indigo-300 cursor-pointer hover:bg-indigo-50/60 dark:hover:bg-indigo-500/10 border-t border-slate-100 dark:border-slate-800">
              <Plus className="w-3.5 h-3.5" />{tr("Tambah file lagi")}
              <input type="file" accept="application/pdf,.pdf" multiple className="hidden" onChange={(e) => { if (e.target.files?.length) addFiles(Array.from(e.target.files)); e.target.value = ""; }} />
            </label>
          </div>
        )}

        {entries.length > 0 && (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 p-5 shadow-sm space-y-4">
            <p className="text-xs font-bold uppercase tracking-widest text-slate-400">{tr("Opsi")}</p>
            <GamatoCheckbox checked={bookmarks} onChange={setBookmarks} label={tr("Buat bookmark per file (daftar isi di panel PDF)")} />
            <Input label={tr("Judul dokumen (opsional)")} value={title} onChange={(e) => setTitle(e.target.value)} placeholder={tr("Mis. Laporan Gabungan Q4")} />
          </div>
        )}

        <Btn onClick={handleRun} disabled={isWorking || readyCount < 1 || blocked || anyBad} className="w-full py-4 text-base" data-testid="merge-run">
          {isWorking ? <><Loader2 className="w-4 h-4 animate-spin" />{tr("Memproses…")}</> : <><Zap className="w-4 h-4" />{readyCount === 1 ? tr("Proses PDF") : tr("Gabungkan {0} PDF", readyCount || "")}</>}
        </Btn>
      </div>

      <ToolInfoPanel
        icon={<Layers className="w-5 h-5" />}
        label={tr("Gabung")}
        desc={tr("Gabungkan beberapa PDF jadi satu")}
        points={[
          tr("Gabungkan beberapa PDF jadi satu."),
          tr("Urutan mengikuti daftar file — seret atau pakai tombol panah."),
          tr("Ambil sebagian halaman tiap file lewat kolom rentang (mis. 1-3,5)."),
          tr("PDF ber-password bisa dibuka langsung di daftar."),
        ]}
        info={res?.text ?? null}
        infoTone={res?.tone ?? "success"}
      />
    </div>
  );
};
