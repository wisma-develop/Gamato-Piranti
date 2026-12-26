import { safeMsg } from "@/lib/safety";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Archive, Download, Image as ImageIcon, Loader2, Plus, Trash2, Wand2, X, AlertTriangle, CheckCircle2 } from "lucide-react";
import { cn } from "@/utils/cn";
import { sanitizeFileName } from "@/utils/sanitize";
import { downloadBlob } from "@/lib/file";
import { baseName, decodeImage, fmtBytes, zipFiles, type Decoded } from "@/lib/imageIO";
import { Btn } from "@/components/ui/primitives";
import { GamatoSlider } from "@/components/ui/GamatoSlider";
import { Dropzone } from "@/components/ui/Dropzone";
import { ToolInfoPanel } from "@/components/ui/ToolInfoPanel";
import { GamatoInlineAlert } from "@/components/ui/GamatoInlineAlert";
import { tr } from "@/i18n";

export interface BatchOut {
  blob: Blob;
  name: string;
  w: number;
  h: number;
  url: string;
  key: string;
  note?: string;
}

export interface BatchItem {
  id: string;
  file: File;
  url: string;
  w: number;
  h: number;
  status: "idle" | "working" | "done" | "error";
  out?: BatchOut;
  error?: string;
  report?: unknown;
}

export interface ProcessResult {
  blob: Blob;
  w: number;
  h: number;
  ext: string;
  note?: string;
}

export interface BatchToolConfig<O> {
  icon: React.ReactNode;
  label: string;
  desc: string;
  points: string[];
  /** Akhiran nama file bawaan, mis. "compressed" → nama-compressed.jpg */
  suffix: string;
  initial: O;
  cta: string;
  accept?: string;
  needsDecode?: boolean;
  process: (ctx: { decoded: Decoded | null; file: File; item: BatchItem }, opts: O) => Promise<ProcessResult>;
  analyze?: (file: File) => Promise<unknown>;
  renderOptions: (opts: O, set: (patch: Partial<O>) => void, selected: BatchItem | undefined) => React.ReactNode;
  renderDetail?: (item: BatchItem, opts: O) => React.ReactNode;
}

const IMG_EXT = /\.(jpe?g|png|webp|gif|bmp|svg|avif|ico|heic|heif|tiff?)$/i;
const MAX_FILES = 300;
let uid = 0;

// ───────────── Komponen UI kecil yang dipakai semua alat ─────────────

export const OptCard: React.FC<{ title: string; children: React.ReactNode; className?: string }> = ({ title, children, className }) => (
  <div className={cn("bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 p-5 shadow-sm space-y-4", className)}>
    <p className="text-xs font-bold uppercase tracking-widest text-slate-400 dark:text-slate-500">{title}</p>
    {children}
  </div>
);

export function Seg<T extends string | number>({ value, onChange, options, label, cols }: { value: T; onChange: (v: T) => void; options: { id: T; label: string; hint?: string }[]; label?: string; cols?: string }) {
  return (
    <div>
      {label && <p className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1.5">{label}</p>}
      <div role="group" aria-label={label} className={cn("grid gap-2", cols ?? "grid-cols-2 sm:grid-cols-3")}>
        {options.map((o) => (
          <button
            key={String(o.id)}
            type="button"
            aria-pressed={value === o.id}
            title={o.hint}
            onClick={() => onChange(o.id)}
            className={cn(
              "px-3 py-2 rounded-xl text-sm font-semibold border-2 transition-all text-center",
              value === o.id
                ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300"
                : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600"
            )}
          >
            {o.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export const SliderRow: React.FC<{ label: string; value: number; min: number; max: number; step?: number; unit?: string; onChange: (v: number) => void; disabled?: boolean }> = ({ label, value, min, max, step = 1, unit = "", onChange, disabled }) => (
  <div>
    <div className="flex justify-between items-center mb-1.5">
      <span className="block text-sm font-semibold text-slate-700 dark:text-slate-200">{label}</span>
      <span className="text-sm font-bold text-indigo-600 dark:text-indigo-400 tabular-nums">{value}{unit}</span>
    </div>
    <GamatoSlider min={min} max={max} step={step} value={value} onChange={onChange} aria-label={label} disabled={disabled} />
  </div>
);

export const NumField: React.FC<{ label: string; value: number; onChange: (v: number) => void; min?: number; max?: number; suffix?: string; id?: string }> = ({ label, value, onChange, min = 0, max = 99999, suffix, id }) => {
  const [txt, setTxt] = useState(String(value));
  useEffect(() => setTxt((t) => (Number(t) === value ? t : String(value))), [value]);
  const fid = id ?? `nf-${label.replace(/\W+/g, "-")}`;
  return (
    <div>
      <label htmlFor={fid} className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1.5">{label}</label>
      <div className="relative">
        <input
          id={fid}
          type="number"
          inputMode="decimal"
          min={min}
          max={max}
          value={txt}
          onChange={(e) => {
            setTxt(e.target.value);
            const n = parseFloat(e.target.value);
            if (Number.isFinite(n)) onChange(Math.min(max, Math.max(min, n)));
          }}
          onBlur={() => setTxt(String(value))}
          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-3 text-sm text-slate-900 dark:text-slate-100 shadow-sm focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/10"
        />
        {suffix && <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400">{suffix}</span>}
      </div>
    </div>
  );
};

const CHECKER: React.CSSProperties = {
  backgroundImage: "conic-gradient(#cbd5e1 25%, #f1f5f9 0 50%, #cbd5e1 0 75%, #f1f5f9 0)",
  backgroundSize: "18px 18px",
};

type PreviewTab = "after" | "before" | "compare";

const ResultPreview: React.FC<{ item: BatchItem; fresh: BatchOut | undefined; working: boolean }> = ({ item, fresh, working }) => {
  const [tab, setTab] = useState<PreviewTab>("after");
  const [pos, setPos] = useState(50);
  const canCompare = !!fresh && Math.abs(fresh.w / fresh.h - item.w / item.h) < 0.01;
  const eff: PreviewTab = !fresh ? "before" : tab === "compare" && !canCompare ? "after" : tab;
  const w = eff === "before" || !fresh ? item.w : fresh.w;
  const h = eff === "before" || !fresh ? item.h : fresh.h;
  const ar = w > 0 && h > 0 ? `${w} / ${h}` : "4 / 3";
  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-slate-50 dark:bg-slate-800 border-b border-slate-100 dark:border-slate-800">
        <div role="tablist" aria-label={tr("Pratinjau")} className="flex gap-1.5">
          {([["after", tr("Hasil")], ["before", tr("Asli")], ["compare", tr("Bandingkan")]] as [PreviewTab, string][]).map(([id, l]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={eff === id}
              disabled={(id !== "before" && !fresh) || (id === "compare" && !canCompare)}
              onClick={() => setTab(id)}
              className={cn("px-3 py-1.5 rounded-lg text-xs font-bold transition-colors disabled:opacity-40", eff === id ? "bg-slate-900 text-white dark:bg-indigo-500" : "text-slate-600 dark:text-slate-300 hover:bg-slate-200/70 dark:hover:bg-slate-700")}
            >
              {l}
            </button>
          ))}
        </div>
        <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums flex items-center gap-1.5">
          {working && <Loader2 className="w-3.5 h-3.5 animate-spin" aria-label={tr("Memproses…")} />}
          {w > 0 ? `${w}×${h} px` : ""}
        </p>
      </div>
      <div className="p-3 flex justify-center bg-slate-100 dark:bg-slate-950">
        <div className="relative max-w-full rounded-lg overflow-hidden" style={{ ...CHECKER, width: "min(100%, 640px)", aspectRatio: ar, maxHeight: "60vh" }}>
          {eff === "compare" && fresh ? (
            <>
              <img src={item.url} alt={tr("Asli")} className="absolute inset-0 w-full h-full object-contain" draggable={false} />
              <img src={fresh.url} alt={tr("Hasil")} className="absolute inset-0 w-full h-full object-contain" style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }} draggable={false} />
              <span aria-hidden className="absolute top-0 bottom-0 w-0.5 bg-white shadow-[0_0_0_1px_rgba(0,0,0,.35)]" style={{ left: `${pos}%` }} />
            </>
          ) : (
            <img src={eff === "before" || !fresh ? item.url : fresh.url} alt={eff === "before" ? tr("Asli") : tr("Hasil")} className="absolute inset-0 w-full h-full object-contain" draggable={false} />
          )}
        </div>
      </div>
      {eff === "compare" && (
        <div className="px-5 pb-4 bg-slate-100 dark:bg-slate-950">
          <SliderRow label={tr("Geser pembanding (kiri = hasil, kanan = asli)")} value={pos} min={0} max={100} onChange={setPos} />
        </div>
      )}
    </div>
  );
};

// ───────────── Kerangka utama ─────────────

export function ImageBatchTool<O extends object>({ cfg }: { cfg: BatchToolConfig<O> }) {
  const [items, setItems] = useState<BatchItem[]>([]);
  const [selId, setSelId] = useState<string | null>(null);
  const [opts, setOpts] = useState<O>(cfg.initial);
  const [suffix, setSuffix] = useState(cfg.suffix);
  const [isDragging, setIsDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [info, setInfo] = useState<{ msg: string; tone: "success" | "error" | "warning" } | null>(null);
  const decoded = useRef(new Map<string, Promise<Decoded>>());
  const jobs = useRef(new Map<string, number>());
  const itemsRef = useRef<BatchItem[]>([]);
  const addInput = useRef<HTMLInputElement>(null);
  const needsDecode = cfg.needsDecode !== false;
  itemsRef.current = items;

  const set = useCallback((patch: Partial<O>) => setOpts((o) => ({ ...o, ...patch })), []);
  const key = useMemo(() => JSON.stringify(opts) + "|" + suffix, [opts, suffix]);
  const selected = items.find((i) => i.id === selId) ?? items[0];

  // Bersihkan semua URL saat unmount.
  useEffect(
    () => () => {
      for (const it of itemsRef.current) {
        URL.revokeObjectURL(it.url);
        if (it.out) URL.revokeObjectURL(it.out.url);
      }
      decoded.current.forEach((p) => p.then((d) => d.close()).catch(() => undefined));
    },
    []
  );

  const patchItem = useCallback((id: string, patch: Partial<BatchItem>) => {
    setItems((list) =>
      list.map((it) => {
        if (it.id !== id) return it;
        if (patch.out && it.out && patch.out.url !== it.out.url) URL.revokeObjectURL(it.out.url);
        return { ...it, ...patch };
      })
    );
  }, []);

  const getDecoded = (it: BatchItem) => {
    let p = decoded.current.get(it.id);
    if (!p) {
      p = decodeImage(it.file, it.file.name);
      decoded.current.set(it.id, p);
    }
    return p;
  };

  const addFiles = async (incoming: File[]) => {
    const imgs = incoming.filter((f) => f.type.startsWith("image/") || IMG_EXT.test(f.name));
    const skipped = incoming.length - imgs.length;
    const room = Math.max(0, MAX_FILES - itemsRef.current.length);
    const take = imgs.slice(0, room);
    if (!take.length) {
      setInfo({ msg: skipped ? tr("Tidak ada berkas gambar yang valid.") : tr("Batas {0} gambar tercapai.", MAX_FILES), tone: "warning" });
      return;
    }
    const fresh: BatchItem[] = take.map((f) => ({ id: `im${++uid}`, file: f, url: URL.createObjectURL(f), w: 0, h: 0, status: "idle" }));
    setItems((l) => [...l, ...fresh]);
    setSelId((s) => s ?? fresh[0].id);
    const notes: string[] = [];
    if (skipped) notes.push(tr("{0} berkas bukan gambar dilewati.", skipped));
    if (imgs.length > take.length) notes.push(tr("Batas {0} gambar — sisanya dilewati.", MAX_FILES));
    setInfo(notes.length ? { msg: notes.join(" "), tone: "warning" } : null);
    for (const it of fresh) {
      try {
        if (needsDecode) {
          const d = await getDecoded(it);
          patchItem(it.id, { w: d.width, h: d.height });
        }
        if (cfg.analyze) patchItem(it.id, { report: await cfg.analyze(it.file) });
      } catch (e: any) {
        patchItem(it.id, { status: "error", error: needsDecode ? tr("Gambar tidak bisa dibaca (format tidak didukung browser atau berkas rusak).") : safeMsg(e) });
      }
    }
  };

  const removeItem = (id: string) => {
    const it = itemsRef.current.find((x) => x.id === id);
    if (it) {
      URL.revokeObjectURL(it.url);
      if (it.out) URL.revokeObjectURL(it.out.url);
    }
    decoded.current.get(id)?.then((d) => d.close()).catch(() => undefined);
    decoded.current.delete(id);
    setItems((l) => l.filter((x) => x.id !== id));
    setSelId((s) => (s === id ? null : s));
  };

  const clearAll = () => {
    for (const it of itemsRef.current) {
      URL.revokeObjectURL(it.url);
      if (it.out) URL.revokeObjectURL(it.out.url);
    }
    decoded.current.forEach((p) => p.then((d) => d.close()).catch(() => undefined));
    decoded.current.clear();
    setItems([]);
    setSelId(null);
    setInfo(null);
    setProgress(null);
  };

  const runOne = useCallback(
    async (id: string): Promise<boolean> => {
      const it = itemsRef.current.find((x) => x.id === id);
      if (!it || it.status === "error" && !it.out && it.w === 0 && needsDecode) return false;
      const token = (jobs.current.get(id) ?? 0) + 1;
      jobs.current.set(id, token);
      const myKey = key;
      patchItem(id, { status: "working", error: undefined });
      try {
        const dec = needsDecode ? await getDecoded(it) : null;
        const r = await cfg.process({ decoded: dec, file: it.file, item: it }, opts);
        if (jobs.current.get(id) !== token) return false; // ada proses lebih baru
        const name = `${sanitizeFileName(baseName(it.file.name))}${suffix ? `-${sanitizeFileName(suffix.replace(/^-+/, ""), "")}` : ""}.${r.ext}`;
        patchItem(id, { status: "done", out: { blob: r.blob, name, w: r.w, h: r.h, url: URL.createObjectURL(r.blob), key: myKey, note: r.note } });
        return true;
      } catch (e: any) {
        if (jobs.current.get(id) === token) patchItem(id, { status: "error", error: safeMsg(e) || tr("Gagal.") });
        return false;
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [key, opts, suffix, cfg, needsDecode, patchItem]
  );

  // Pratinjau live untuk gambar terpilih (opsi berubah → proses ulang setelah jeda singkat).
  const liveId = selected?.id;
  const liveReady = !!selected && (selected.w > 0 || !needsDecode) && selected.status !== "error";
  useEffect(() => {
    if (!liveId || !liveReady) return;
    const t = setTimeout(() => void runOne(liveId), 280);
    return () => clearTimeout(t);
  }, [key, liveId, liveReady, runOne]);

  const isFresh = (it: BatchItem) => !!it.out && it.out.key === key;
  const freshItems = items.filter(isFresh);
  const pending = items.filter((it) => !isFresh(it) && !(it.status === "error" && it.w === 0 && needsDecode));

  const processAll = async () => {
    if (busy) return;
    setBusy(true);
    setInfo(null);
    const todo = items.filter((it) => !isFresh(it) && !(it.status === "error" && it.w === 0 && needsDecode));
    setProgress({ done: 0, total: todo.length });
    let ok = 0;
    for (let i = 0; i < todo.length; i++) {
      if (await runOne(todo[i].id)) ok++;
      setProgress({ done: i + 1, total: todo.length });
      await new Promise((r) => setTimeout(r, 0)); // beri napas ke UI
    }
    setBusy(false);
    const failed = todo.length - ok;
    setInfo(
      failed
        ? { msg: tr("{0} gambar selesai, {1} gagal — lihat tanda ⚠ pada daftar.", ok, failed), tone: "warning" }
        : { msg: tr("{0} gambar berhasil diproses.", ok || freshItems.length), tone: "success" }
    );
  };

  const doneOuts = items.filter(isFresh).map((i) => i.out!);
  const totalBefore = items.filter(isFresh).reduce((a, i) => a + i.file.size, 0);
  const totalAfter = doneOuts.reduce((a, o) => a + o.blob.size, 0);

  const downloadZip = async () => {
    try {
      const blob = await zipFiles(doneOuts.map((o) => ({ name: o.name, blob: o.blob })));
      downloadBlob(blob, `gamato-${cfg.suffix}.zip`);
    } catch (e: any) {
      setInfo({ msg: safeMsg(e), tone: "error" });
    }
  };

  const downloadEach = async () => {
    for (const o of doneOuts) {
      downloadBlob(o.blob, o.name);
      await new Promise((r) => setTimeout(r, 250));
    }
  };

  const onPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) void addFiles(Array.from(e.target.files));
    e.target.value = "";
  };

  const selFresh = selected && isFresh(selected) ? selected.out : undefined;

  return (
    <div className="grid lg:grid-cols-[1fr_320px] gap-6 items-start">
      <div className="space-y-5 min-w-0">
        {items.length === 0 ? (
          <Dropzone
            onFiles={(f) => void addFiles(f)}
            accept={cfg.accept ?? "image/*,.svg,.avif,.heic"}
            multiple
            label={tr("Drop gambar di sini")}
            sublabel={tr("JPG, PNG, WEBP, GIF, BMP, SVG, AVIF — banyak file sekaligus")}
            icon={<ImageIcon className="w-8 h-8" />}
            isDragging={isDragging}
            setIsDragging={setIsDragging}
          />
        ) : (
          <>
            {selected && <ResultPreview item={selected} fresh={selFresh} working={selected.status === "working"} />}
            {selected && cfg.renderDetail && cfg.renderDetail(selected, opts)}

            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 bg-slate-50 dark:bg-slate-800 border-b border-slate-100 dark:border-slate-800">
                <p className="text-sm font-bold text-slate-700 dark:text-slate-200">{tr("{0} gambar · {1}", items.length, fmtBytes(items.reduce((a, i) => a + i.file.size, 0)))}</p>
                <div className="flex items-center gap-3">
                  <button type="button" onClick={() => addInput.current?.click()} className="inline-flex items-center gap-1 text-sm text-indigo-600 dark:text-indigo-400 font-semibold hover:underline">
                    <Plus className="w-4 h-4" />{tr("Tambah")}
                  </button>
                  <button type="button" onClick={clearAll} className="inline-flex items-center gap-1 text-sm text-red-500 font-semibold hover:text-red-700">
                    <Trash2 className="w-4 h-4" />{tr("Hapus semua")}
                  </button>
                  <input ref={addInput} type="file" multiple accept={cfg.accept ?? "image/*,.svg,.avif,.heic"} className="hidden" onChange={onPick} aria-label={tr("Tambah gambar")} />
                </div>
              </div>
              <ul className="divide-y divide-slate-100 dark:divide-slate-800 max-h-80 overflow-y-auto" aria-label={tr("Daftar gambar")}>
                {items.map((it) => {
                  const fresh = isFresh(it);
                  const sel = selected?.id === it.id;
                  const saved = fresh && it.out ? Math.round((1 - it.out.blob.size / it.file.size) * 100) : null;
                  return (
                    <li key={it.id} className={cn("flex items-center gap-3 px-4 py-2.5", sel ? "bg-indigo-50/70 dark:bg-indigo-500/10" : "hover:bg-slate-50 dark:hover:bg-slate-800/60")}>
                      <button type="button" onClick={() => setSelId(it.id)} className="flex items-center gap-3 flex-1 min-w-0 text-left" aria-label={tr("Pilih {0}", it.file.name)} aria-current={sel}>
                        <img src={it.url} alt="" className="w-11 h-11 rounded-lg object-cover border border-slate-200 dark:border-slate-700 shrink-0" style={CHECKER} />
                        <span className="min-w-0">
                          <span className="block text-sm font-semibold text-slate-800 dark:text-slate-100 truncate">{it.file.name}</span>
                          <span className="block text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                            {it.w > 0 ? `${it.w}×${it.h} · ` : ""}{fmtBytes(it.file.size)}
                            {fresh && it.out && <> → <b className="text-slate-700 dark:text-slate-200">{fmtBytes(it.out.blob.size)}</b>{saved !== null && <span className={saved >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-amber-600"}> ({saved >= 0 ? "−" : "+"}{Math.abs(saved)}%)</span>}</>}
                          </span>
                        </span>
                      </button>
                      {it.status === "working" && <Loader2 className="w-4 h-4 animate-spin text-indigo-500 shrink-0" aria-label={tr("Memproses…")} />}
                      {it.status === "error" && <span title={it.error} className="text-amber-500 shrink-0"><AlertTriangle className="w-4 h-4" aria-label={it.error ?? tr("Gagal.")} /></span>}
                      {fresh && it.status !== "working" && <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" aria-label={tr("Selesai")} />}
                      {fresh && it.out && (
                        <button type="button" onClick={() => downloadBlob(it.out!.blob, it.out!.name)} className="p-1.5 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-500/10 rounded-lg" aria-label={tr("Unduh {0}", it.out.name)} title={tr("Unduh")}>
                          <Download className="w-4 h-4" />
                        </button>
                      )}
                      <button type="button" onClick={() => removeItem(it.id)} className="p-1.5 text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-500/10 rounded-lg" aria-label={tr("Hapus {0}", it.file.name)} title={tr("Hapus")}>
                        <X className="w-4 h-4" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          </>
        )}

        <OptCard title={tr("Opsi")}>
          {cfg.renderOptions(opts, set, selected)}
          <div className="pt-1">
            <label htmlFor="img-suffix" className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1.5">{tr("Akhiran nama file")}</label>
            <input
              id="img-suffix"
              value={suffix}
              maxLength={40}
              onChange={(e) => setSuffix(e.target.value)}
              placeholder={cfg.suffix}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-3 text-sm text-slate-900 dark:text-slate-100 shadow-sm focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/10"
            />
          </div>
        </OptCard>

        {info && <GamatoInlineAlert message={info.msg} tone={info.tone} />}

        {progress && busy && (
          <div role="progressbar" aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.done} className="h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
            <div className="h-full bg-indigo-500 transition-all" style={{ width: `${(progress.done / Math.max(1, progress.total)) * 100}%` }} />
          </div>
        )}

        {doneOuts.length > 0 && (
          <div className="rounded-2xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-500/10 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-300 flex flex-wrap items-center justify-between gap-2" data-testid="batch-summary">
            <span>
              {tr("{0} siap diunduh", doneOuts.length)} · {fmtBytes(totalBefore)} → <b>{fmtBytes(totalAfter)}</b>
              {totalBefore > 0 && <> ({totalAfter <= totalBefore ? "−" : "+"}{Math.abs(Math.round((1 - totalAfter / totalBefore) * 100))}%)</>}
            </span>
          </div>
        )}

        <div className="grid sm:grid-cols-2 gap-3">
          <Btn onClick={() => void processAll()} disabled={busy || !items.length || (pending.length === 0 && freshItems.length > 0)} className="w-full py-4 text-base sm:col-span-2" data-testid="batch-run">
            {busy ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                {tr("Memproses…")} {progress ? `${progress.done}/${progress.total}` : ""}
              </>
            ) : (
              <>
                <Wand2 className="w-4 h-4" />
                {pending.length > 0 ? `${cfg.cta} ${pending.length > 1 ? tr("{0} gambar", pending.length) : ""}`.trim() : cfg.cta}
              </>
            )}
          </Btn>
          {doneOuts.length === 1 && (
            <Btn variant="secondary" disabled={busy} onClick={() => downloadBlob(doneOuts[0].blob, doneOuts[0].name)} className="w-full sm:col-span-2" data-testid="batch-download">
              <Download className="w-4 h-4" />{tr("Unduh hasil")}
            </Btn>
          )}
          {doneOuts.length > 1 && (
            <>
              <Btn variant="secondary" disabled={busy} onClick={() => void downloadZip()} className="w-full" data-testid="batch-zip">
                <Archive className="w-4 h-4" />{tr("Unduh semua (ZIP)")}
              </Btn>
              <Btn variant="secondary" disabled={busy} onClick={() => void downloadEach()} className="w-full" data-testid="batch-each">
                <Download className="w-4 h-4" />{tr("Unduh satu per satu")}
              </Btn>
            </>
          )}
        </div>
      </div>

      <ToolInfoPanel icon={cfg.icon} label={cfg.label} desc={cfg.desc} points={cfg.points} />
    </div>
  );
}
