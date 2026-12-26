import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BookMarked, Circle, ClipboardCopy, Download, FileDown, FolderOpen, Image as ImageIcon, Layers, Loader2, Minus, Package, PenLine,
  Plus, QrCode, Ruler, Save, Shapes, Shuffle, Sparkles, Spline, Stamp, Star, Trash2, Type, Upload, FileStack, Wand2,
} from "lucide-react";
import { Btn, Input, Label, Select, SectionBadge } from "@/components/ui/primitives";
import { PanelCard } from "@/components/ui/PanelCard";
import { Dropzone } from "@/components/ui/Dropzone";
import { SettingsTabBar, NextTabHint, type SettingsTabDef } from "@/components/ui/SettingsTabs";
import { GamatoColorPicker } from "@/components/ui/GamatoColorPicker";
import { GamatoCheckbox } from "@/components/ui/GamatoCheckbox";
import { GamatoInlineAlert } from "@/components/ui/GamatoInlineAlert";
import { SignaturePad } from "@/components/ui/SignaturePad";
import { UndoRedoBar } from "@/components/ui/UndoRedoBar";
import { AutosaveBar } from "@/components/ui/AutosaveBar";
import { PreviewJumpFab } from "@/components/ui/PreviewJumpFab";
import { useToast } from "@/components/ui/GamatoToast";
import { useDialog } from "@/hooks/useDialog";
import { useAutosave, useDraft } from "@/hooks/useAutosave";
import { useHistoryState, useDebouncedCommit } from "@/hooks/useHistoryState";
import { useCustomFonts } from "@/hooks/useCustomFonts";
import { canvasToBlob, loadImageFromUrl } from "@/lib/canvas";
import { downloadBlob, fileToArrayBuffer, fileToDataUrl } from "@/lib/file";
import { sanitizeFileName } from "@/utils/sanitize";
import {
  DEFAULT_INK, INK_PRESETS, NO_EFFECTS, TEMPLATES, imageDesign, imageInSealDesign, mk, round1, sanitizeDesign, uid,
  type StampDesign, type StampEffects, type StampLayer, type StampShape,
} from "@/lib/stamp/model";
import { ensureStampFonts, formatStampDate, outputSizeMm, processedImage, renderStamp, type Images } from "@/lib/stamp/render";
import { buildSvg, effectiveDpi, exportRaster, needsRaster, sheetLayout, type OutputOptions, type RasterFormat } from "@/lib/stamp/export";
import { deleteStamp, listStamps, saveStamp, type SavedStamp } from "@/lib/stamp/store";
import { cn } from "@/utils/cn";
import { LOCALE, tr } from "@/i18n";
import { StampCanvas } from "./stamp/StampCanvas";
import { LayerPanel, SliderRow } from "./stamp/LayerPanel";

// pdf-lib & halaman "Bubuhkan" baru diunduh saat dipakai → halaman awal tetap ringan
const StampApply = React.lazy(() => import("./stamp/StampApply").then((m) => ({ default: m.StampApply })));
const pdfTools = () => import("@/lib/stamp/exportPdf");

type TabId = "mulai" | "bentuk" | "lapisan" | "efek" | "ekspor" | "koleksi";
const TABS: SettingsTabDef<TabId>[] = [
  { id: "mulai", label: tr("Mulai"), icon: <Wand2 className="w-3.5 h-3.5" /> },
  { id: "bentuk", label: tr("Bentuk & Tinta"), icon: <Shapes className="w-3.5 h-3.5" /> },
  { id: "lapisan", label: tr("Objek"), icon: <Layers className="w-3.5 h-3.5" /> },
  { id: "efek", label: tr("Efek Cap"), icon: <Sparkles className="w-3.5 h-3.5" /> },
  { id: "ekspor", label: tr("Unduh"), icon: <Download className="w-3.5 h-3.5" /> },
  { id: "koleksi", label: tr("Koleksi"), icon: <BookMarked className="w-3.5 h-3.5" /> },
];

const SHAPES: { id: StampShape; label: string }[] = [
  { id: "circle", label: tr("Bulat") }, { id: "oval", label: tr("Oval") }, { id: "rect", label: tr("Persegi") }, { id: "rounded", label: tr("Sudut bulat") },
  { id: "hexagon", label: tr("Segi enam") }, { id: "octagon", label: tr("Segi delapan") }, { id: "triangle", label: tr("Segitiga") }, { id: "diamond", label: tr("Wajik") },
  { id: "shield", label: tr("Perisai") }, { id: "none", label: tr("Bebas") },
];

const SIZE_PRESETS: { label: string; w: number; h: number; shape: StampShape }[] = [
  { label: "Ø 30 mm", w: 30, h: 30, shape: "circle" }, { label: "Ø 40 mm", w: 40, h: 40, shape: "circle" }, { label: "Ø 50 mm", w: 50, h: 50, shape: "circle" },
  { label: "38 × 14", w: 38, h: 14, shape: "rect" }, { label: "58 × 22", w: 58, h: 22, shape: "rect" }, { label: "75 × 38", w: 75, h: 38, shape: "rect" },
  { label: "55 × 35", w: 55, h: 35, shape: "oval" },
];

const EFFECT_PRESETS: { label: string; fx: Partial<StampEffects> }[] = [
  { label: tr("Bersih"), fx: {} },
  { label: tr("Alami"), fx: { wear: 14, grain: 20, rough: 18, pressure: 22, opacity: 94 } },
  { label: tr("Tinta tebal"), fx: { bleed: 45, rough: 30, grain: 10, opacity: 96 } },
  { label: tr("Aus / lama"), fx: { wear: 55, grain: 45, rough: 35, pressure: 45, opacity: 90 } },
  { label: tr("Cap ganda"), fx: { double: 60, grain: 18, pressure: 25 } },
];

const DRAFT_KEY = "gamato.draft.stamp";

interface Draft { design: StampDesign; assets: Record<string, string> }

/** Berkas apa pun → data URL gambar (PDF: halaman pertama; SVG tetap vektor; foto besar diperkecil). */
async function fileToAsset(file: File): Promise<string> {
  if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) {
    const { loadPdfDocument, renderPageToCanvas } = await import("@/lib/pdfRender");
    const pdf = await loadPdfDocument(await fileToArrayBuffer(file));
    const page = await pdf.getPage(1);
    const vp = page.getViewport({ scale: 1 });
    const out = await renderPageToCanvas(pdf, 1, 1600 / Math.max(vp.width, vp.height));
    pdf.destroy?.();
    return out.toDataURL("image/png");
  }
  if (file.type === "image/svg+xml" || /\.svg$/i.test(file.name)) {
    // lewat <img> → skrip di dalam SVG tidak pernah dijalankan
    return fileToDataUrl(new File([file], file.name, { type: "image/svg+xml" }));
  }
  if (!file.type.startsWith("image/")) throw new Error("not-image");
  const url = URL.createObjectURL(file);
  try {
    const img = await loadImageFromUrl(url);
    const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.naturalWidth * k));
    c.height = Math.max(1, Math.round(img.naturalHeight * k));
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/png");
  } finally {
    URL.revokeObjectURL(url);
  }
}

function useAssetImages(assets: Record<string, string>) {
  const cache = useRef(new Map<string, HTMLImageElement>());
  const [images, setImages] = useState<Images>({});
  useEffect(() => {
    let off = false;
    Promise.all(Object.entries(assets).map(async ([id, url]) => {
      let img = cache.current.get(id);
      if (!img || img.src !== url) {
        img = await loadImageFromUrl(url).catch(() => undefined);
        if (img) cache.current.set(id, img);
      }
      return [id, img] as const;
    })).then((list) => { if (!off) setImages(Object.fromEntries(list.filter(([, img]) => img)) as Images); });
    return () => { off = true; };
  }, [assets]);
  return images;
}

const usedAssets = (d: StampDesign, assets: Record<string, string>) =>
  Object.fromEntries(d.layers.flatMap((l) => (l.type === "image" && assets[l.asset] ? [[l.asset, assets[l.asset]]] : [])));

export const StampMaker: React.FC = () => {
  const { showToast } = useToast();
  const dialog = useDialog();
  const fonts = useCustomFonts();
  const draft = useDraft<StampDesign, Record<string, string>>(DRAFT_KEY);
  const [initial] = useState<Draft>(() => {
    const d = draft ? sanitizeDesign(draft.data) : null;
    return { design: d ?? TEMPLATES[0].make(), assets: draft?.extra ?? {} };
  });
  const history = useHistoryState<StampDesign>(initial.design);
  const design = history.state;
  const [assets, setAssets] = useState<Record<string, string>>(initial.assets);
  const images = useAssetImages(assets);
  const kept = useMemo(() => usedAssets(design, assets), [design, assets]);
  const autosave = useAutosave({ key: DRAFT_KEY, value: design, extra: kept, restored: !!draft });

  const [view, setView] = useState<"design" | "apply">("design");
  const [tab, setTab] = useState<TabId>("mulai");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [guides, setGuides] = useState(false);
  const [paper, setPaper] = useState(false);
  const [fontTick, setFontTick] = useState(0);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { schedule, flushNow } = useDebouncedCommit(history.commit);

  /** Perubahan beruntun (ketik/geser) → satu langkah undo. */
  const edit = useCallback((fn: (d: StampDesign) => StampDesign) => { history.set(fn, { commit: false }); schedule(); }, [history.set, schedule]);
  /** Aksi tunggal (tambah/hapus/template) → langsung jadi langkah undo tersendiri. */
  const act = useCallback((fn: (d: StampDesign) => StampDesign) => { flushNow(); history.set(fn); }, [history.set, flushNow]);

  const patchLayer = useCallback(
    (id: string, patch: Partial<Record<string, unknown>>) => edit((d) => ({ ...d, layers: d.layers.map((l) => (l.id === id ? ({ ...l, ...patch } as StampLayer) : l)) })),
    [edit],
  );
  const removeLayer = (id: string) => { act((d) => ({ ...d, layers: d.layers.filter((l) => l.id !== id) })); setSelectedId(null); };
  const duplicateLayer = (id: string) => {
    const copyId = uid();
    act((d) => {
      const i = d.layers.findIndex((l) => l.id === id);
      if (i < 0) return d;
      const l = d.layers[i];
      const copy = { ...l, id: copyId, x: round1(l.x + 1.5), y: round1(l.y + 1.5) } as StampLayer;
      return { ...d, layers: [...d.layers.slice(0, i + 1), copy, ...d.layers.slice(i + 1)] };
    });
    setSelectedId(copyId);
  };
  const moveLayer = (id: string, dir: 1 | -1) => act((d) => {
    const i = d.layers.findIndex((l) => l.id === id), j = i + dir;
    if (i < 0 || j < 0 || j >= d.layers.length) return d;
    const layers = [...d.layers];
    [layers[i], layers[j]] = [layers[j], layers[i]];
    return { ...d, layers };
  });
  const addLayer = (layer: StampLayer) => { act((d) => ({ ...d, layers: [...d.layers, layer] })); setSelectedId(layer.id); setTab("lapisan"); };
  const select = (id: string | null) => { setSelectedId(id); if (id) setTab("lapisan"); };

  useEffect(() => { if (selectedId && !design.layers.some((l) => l.id === selectedId)) setSelectedId(null); }, [design, selectedId]);

  // muat font yang dipakai, lalu gambar ulang
  const fontKey = design.layers.map((l) => (l.type === "text" || l.type === "arc" ? `${l.font}${l.bold}${l.italic}` : "")).join("|");
  useEffect(() => {
    let off = false;
    const bump = () => { if (!off) setFontTick((n) => n + 1); };
    ensureStampFonts(design).then(bump);
    document.fonts?.addEventListener?.("loadingdone", bump);
    return () => { off = true; document.fonts?.removeEventListener?.("loadingdone", bump); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fontKey]);

  const ingest = async (file: File): Promise<{ id: string; aspect: number } | null> => {
    setError(null);
    if (file.size > 30 * 1024 * 1024) { setError(tr("Berkas terlalu besar (maksimal 30 MB).")); return null; }
    setBusy("ingest");
    try {
      const url = await fileToAsset(file);
      const img = await loadImageFromUrl(url);
      const id = `a${uid()}`;
      setAssets((a) => ({ ...a, [id]: url }));
      return { id, aspect: (img.naturalWidth || 1) / (img.naturalHeight || 1) };
    } catch {
      setError(tr("Gambar tidak bisa dibaca. Gunakan PNG, JPG, WEBP, SVG, GIF, BMP, atau PDF."));
      return null;
    } finally {
      setBusy(null);
    }
  };

  const [wrapInSeal, setWrapInSeal] = useState(false);
  const stampFromFile = async (file: File | undefined) => {
    if (!file) return;
    const a = await ingest(file);
    if (!a) return;
    const next = wrapInSeal ? imageInSealDesign(a.id) : imageDesign(a.id, a.aspect);
    act(() => next);
    setSelectedId(next.layers[next.layers.length - 1].id);
    setTab("lapisan");
  };
  const addImageLayer = async (file: File | undefined) => {
    if (!file) return;
    const a = await ingest(file);
    if (a) addLayer(mk.image(a.id, { size: round1(Math.min(design.wMm, design.hMm) * 0.45 * Math.max(1, Math.min(a.aspect, 2))) }));
  };

  // Tempel gambar dari papan klip
  const pasteRef = useRef(addImageLayer);
  pasteRef.current = addImageLayer;
  useEffect(() => {
    if (view !== "design") return;
    const onPaste = (e: ClipboardEvent) => {
      if ((e.target as HTMLElement | null)?.closest?.("input, textarea, [contenteditable]")) return;
      const file = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith("image/"));
      if (file) { e.preventDefault(); void pasteRef.current(file); }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [view]);

  const [signature, setSignature] = useState<string | null>(null);
  const addSignature = () => {
    if (!signature) return;
    const id = `a${uid()}`;
    setAssets((a) => ({ ...a, [id]: signature }));
    addLayer(mk.image(id, { size: round1(design.wMm * 0.6), ink: { ...DEFAULT_INK, mode: "threshold", autoThreshold: false, threshold: 235, despeckle: 0 } }));
    setSignature(null);
  };

  const sel = design.layers.find((l) => l.id === selectedId) ?? null;
  const detectedMode = sel?.type === "image" && images[sel.asset] ? processedImage(images[sel.asset], sel.ink).mode : undefined;
  const missingImages = design.layers.some((l) => l.type === "image" && !assets[l.asset]);

  const applyTemplate = (make: () => StampDesign) => { act(() => make()); setSelectedId(null); };
  const setShape = (shape: StampShape) => act((d) => ({ ...d, shape, ...(shape === "circle" ? { hMm: d.wMm } : shape === "oval" && d.hMm >= d.wMm ? { hMm: Math.round(d.wMm * 0.65) } : {}) }));
  const setSize = (w: number, h: number) => edit((d) => ({ ...d, wMm: w, hMm: d.shape === "circle" ? w : h }));

  // ── Ekspor ────────────────────────────────────────────────────────────────
  const [dpi, setDpi] = useState(600);
  const [mirror, setMirror] = useState(false);
  const [black, setBlack] = useState(false);
  const [sheet, setSheet] = useState({ copies: 12, gapMm: 6, marginMm: 12, cutMarks: true });
  const opts: OutputOptions = { mirror, black };
  const size = outputSizeMm(design);
  const realDpi = effectiveDpi(design, dpi);
  const layout = sheetLayout(design, sheet);
  const fileBase = sanitizeFileName(design.name || "stempel").replace(/\s+/g, "-").toLowerCase();
  const suffix = `${mirror ? "-cermin" : ""}${black ? "-hitam" : ""}`;

  const run = async (key: string, job: () => Promise<void>) => {
    setBusy(key);
    setError(null);
    try {
      await ensureStampFonts(design);
      await job();
    } catch (e) {
      setError((e as Error).message === "SHEET_TOO_SMALL" ? tr("Stempel terlalu besar untuk lembar A4 dengan margin ini.") : tr("Ekspor gagal. Coba turunkan resolusi atau ukuran stempel."));
    } finally {
      setBusy(null);
    }
  };
  const pdfBlob = (bytes: Uint8Array) => new Blob([bytes as BlobPart], { type: "application/pdf" });
  const dlRaster = (format: RasterFormat) => run(format, async () => downloadBlob(await exportRaster(design, images, format, dpi, opts), `${fileBase}${suffix}.${format === "jpeg" ? "jpg" : format}`));
  const dlSvg = () => run("svg", async () => downloadBlob(new Blob([buildSvg(design, images, opts)], { type: "image/svg+xml" }), `${fileBase}${suffix}.svg`));
  const dlPdf = () => run("pdf", async () => downloadBlob(pdfBlob(await (await pdfTools()).buildPdf(design, images, opts)), `${fileBase}${suffix}.pdf`));
  const dlSheet = () => run("sheet", async () => downloadBlob(pdfBlob(await (await pdfTools()).buildSheetPdf(design, images, sheet, opts)), `${fileBase}${suffix}-lembar-a4.pdf`));
  const dlZip = () => run("zip", async () => {
    const [{ default: JSZip }, { buildPdf }] = await Promise.all([import("jszip"), pdfTools()]);
    const zip = new JSZip();
    zip.file(`${fileBase}-300dpi.png`, await exportRaster(design, images, "png", 300));
    zip.file(`${fileBase}-600dpi.png`, await exportRaster(design, images, "png", 600));
    zip.file(`${fileBase}.svg`, buildSvg(design, images));
    zip.file(`${fileBase}.pdf`, await buildPdf(design, images));
    zip.file(`${fileBase}-cetak-karet-cermin-hitam.pdf`, await buildPdf(design, images, { mirror: true, black: true }));
    downloadBlob(await zip.generateAsync({ type: "blob" }), `${fileBase}-paket.zip`);
  });
  const copyPng = () => run("copy", async () => {
    if (!navigator.clipboard?.write || typeof ClipboardItem === "undefined") { setError(tr("Browser ini tidak mendukung salin gambar. Gunakan Unduh PNG.")); return; }
    // Safari mewajibkan promise di dalam ClipboardItem agar izin klik tidak hilang
    await navigator.clipboard.write([new ClipboardItem({ "image/png": exportRaster(design, images, "png", 300, opts) })]);
    showToast(tr("Stempel disalin — tempel (Ctrl+V) di Word, Docs, atau chat."));
  });

  // ── Koleksi & berkas desain ───────────────────────────────────────────────
  const [library, setLibrary] = useState<SavedStamp[] | null>(null);
  const refresh = useCallback(() => listStamps().then(setLibrary).catch(() => setLibrary([])), []);
  useEffect(() => { if (tab === "koleksi") void refresh(); }, [tab, refresh]);

  const saveToLibrary = () => run("save", async () => {
    const s = 160 / Math.max(size.w, size.h);
    const thumb = (await canvasToBlob(renderStamp(design, images, s)));
    await saveStamp({ id: uid(), name: design.name.trim() || tr("Stempel Saya"), updated: Date.now(), thumb: await fileToDataUrl(new File([thumb], "t.png", { type: "image/png" })), design, assets: kept });
    await refresh();
    showToast(tr("Disimpan ke koleksi di perangkat ini."));
  });
  const load = (raw: unknown, rawAssets: unknown) => {
    const d = sanitizeDesign(raw);
    if (!d) { setError(tr("Berkas desain tidak valid.")); return false; }
    const safe = Object.fromEntries(Object.entries((rawAssets ?? {}) as Record<string, unknown>).filter(([, v]) => typeof v === "string" && (v as string).startsWith("data:image/"))) as Record<string, string>;
    setAssets((a) => ({ ...a, ...safe }));
    act(() => d);
    setSelectedId(null);
    return true;
  };
  const exportDesign = () => downloadBlob(new Blob([JSON.stringify({ app: "gamato-stempel", design, assets: kept })], { type: "application/json" }), `${fileBase}.gstempel.json`);
  const importDesign = async (file: File | undefined) => {
    if (!file) return;
    try {
      const data = JSON.parse(await file.text());
      if (load(data.design, data.assets)) showToast(tr("Desain dimuat."));
    } catch { setError(tr("Berkas desain tidak valid.")); }
  };

  const reset = async () => {
    const ok = await dialog.confirm({ title: tr("Kosongkan desain?"), message: tr("Semua objek dihapus. Anda masih bisa mengurungkan (Ctrl+Z)."), confirmLabel: tr("Kosongkan"), danger: true });
    if (!ok) return;
    act((d) => ({ ...d, layers: [], tilt: 0 }));
    setSelectedId(null);
  };

  const spin = (key: string, icon: React.ReactNode) => (busy === key ? <Loader2 className="w-4 h-4 animate-spin" /> : icon);
  const toolBtn = "inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-300";
  const chip = (active: boolean) => cn("rounded-xl border-2 px-2 py-2 text-xs font-semibold transition-colors", active ? "border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-500/10 dark:text-indigo-300" : "border-slate-200 text-slate-700 hover:border-slate-300 dark:border-slate-700 dark:text-slate-200");

  return (
    <div className="space-y-5">
      <div className="mx-auto grid w-full max-w-md grid-cols-2 gap-1.5 rounded-2xl border border-slate-200 bg-white p-1.5 dark:border-slate-700 dark:bg-slate-900" role="tablist" aria-label={tr("Mode")}>
        {([["design", tr("Desain Stempel"), <PenLine key="d" className="w-4 h-4" />], ["apply", tr("Bubuhkan ke Dokumen"), <Stamp key="a" className="w-4 h-4" />]] as const).map(([id, label, icon]) => (
          <button key={id} type="button" role="tab" aria-selected={view === id} onClick={() => setView(id)} data-testid={`stamp-view-${id}`}
            className={cn("flex items-center justify-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold", view === id ? "bg-indigo-600 text-white shadow-sm" : "text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800")}>
            {icon}<span className="truncate">{label}</span>
          </button>
        ))}
      </div>

      {view === "apply" ? (
        <React.Suspense fallback={<Loader2 className="mx-auto w-6 h-6 animate-spin text-indigo-500" />}>
          <StampApply design={design} images={images} fontTick={fontTick} />
        </React.Suspense>
      ) : (
        <div className="grid lg:grid-cols-[380px_minmax(0,1fr)] gap-6 items-start">
          {/* Pengaturan */}
          <div className="min-w-0 space-y-4">
            <AutosaveBar autosave={autosave} what={tr("stempel")} />
            <SettingsTabBar tabs={TABS} active={tab} onChange={setTab} />

            {tab === "mulai" && (
              <>
                <PanelCard title={tr("Gambar apa pun → stempel")} subtitle={tr("Logo, foto, tanda tangan, scan cap lama, SVG, atau PDF. Diproses otomatis.")}>
                  <Dropzone onFiles={(f) => void stampFromFile(f[0])} multiple={false} accept="image/*,application/pdf" label={busy === "ingest" ? tr("Memproses…") : tr("Unggah gambar")} sublabel={tr("Atau tempel dengan Ctrl+V")} icon={<Upload className="w-8 h-8" />} />
                  <GamatoCheckbox checked={wrapInSeal} onChange={setWrapInSeal} label={tr("Taruh di tengah stempel bulat bertuliskan")} />
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">{tr("Buat stempel hanya untuk usaha atau organisasi Anda sendiri. Memalsukan cap pihak lain melanggar hukum.")}</p>
                </PanelCard>
                <PanelCard title={tr("Template siap pakai")}>
                  {([["company", tr("Usaha & organisasi")], ["info", tr("Informasi & segel")], ["status", tr("Cap status")]] as const).map(([group, title]) => (
                    <div key={group}>
                      <p className="mb-2 text-xs font-semibold text-slate-500 dark:text-slate-400">{title}</p>
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3 gap-2">
                        {TEMPLATES.filter((t) => t.group === group).map((t) => (
                          <button key={t.id} type="button" data-testid={`tpl-${t.id}`} className={chip(false)} onClick={() => applyTemplate(t.make)}>{t.label}</button>
                        ))}
                      </div>
                    </div>
                  ))}
                </PanelCard>
                <PanelCard title={tr("Gambar tanda tangan")} subtitle={tr("Coret dengan jari atau mouse, lalu masukkan ke stempel.")}>
                  <SignaturePad value={signature} onChange={setSignature} label={tr("Tanda tangan / paraf")} />
                  <Btn variant="secondary" className="w-full" disabled={!signature} onClick={addSignature}><Plus className="w-4 h-4" />{tr("Masukkan ke stempel")}</Btn>
                </PanelCard>
              </>
            )}

            {tab === "bentuk" && (
              <PanelCard title={tr("Bentuk, ukuran & warna")}>
                <Input label={tr("Nama stempel")} value={design.name} maxLength={80} onChange={(e) => edit((d) => ({ ...d, name: e.target.value }))} />
                <div>
                  <Label>{tr("Bentuk")}</Label>
                  <div className="grid grid-cols-3 gap-2">
                    {SHAPES.map((s) => <button key={s.id} type="button" aria-pressed={design.shape === s.id} className={chip(design.shape === s.id)} onClick={() => setShape(s.id)}>{s.label}</button>)}
                  </div>
                </div>
                <div>
                  <Label>{tr("Ukuran populer")}</Label>
                  <div className="flex flex-wrap gap-1.5">
                    {SIZE_PRESETS.map((p) => <button key={p.label} type="button" className={toolBtn} onClick={() => act((d) => ({ ...d, shape: p.shape, wMm: p.w, hMm: p.h }))}>{p.label}</button>)}
                  </div>
                </div>
                <SliderRow label={design.shape === "circle" ? tr("Diameter") : tr("Lebar")} unit=" mm" value={design.wMm} min={10} max={120} onChange={(v) => setSize(v, design.hMm)} />
                {design.shape !== "circle" && <SliderRow label={tr("Tinggi")} unit=" mm" value={design.hMm} min={8} max={120} onChange={(v) => setSize(design.wMm, v)} />}
                <div>
                  <Label>{tr("Warna tinta")}</Label>
                  <div className="mb-2 flex flex-wrap gap-2">
                    {INK_PRESETS.map((c) => (
                      <button key={c.value} type="button" onClick={() => act((d) => ({ ...d, color: c.value }))} aria-label={c.label} title={c.label} aria-pressed={design.color === c.value}
                        className={cn("h-8 w-8 rounded-full border-2", design.color === c.value ? "border-indigo-500 ring-2 ring-indigo-300" : "border-white dark:border-slate-700")} style={{ background: c.value }} />
                    ))}
                  </div>
                  <GamatoColorPicker label={tr("Warna lain")} value={design.color} onChange={(color) => edit((d) => ({ ...d, color }))} />
                </div>
                <SliderRow label={tr("Kemiringan cap")} unit="°" value={design.tilt} min={-45} max={45} onChange={(v) => edit((d) => ({ ...d, tilt: v }))} />
                <div className="grid grid-cols-2 gap-3">
                  <Input type="date" label={tr("Tanggal {tanggal}")} value={design.date} onChange={(e) => edit((d) => ({ ...d, date: e.target.value }))} placeholder={tr("Hari ini")} />
                  <Select label={tr("Format tanggal")} value={design.dateFormat} onChange={(e) => edit((d) => ({ ...d, dateFormat: e.target.value as StampDesign["dateFormat"] }))}>
                    {(["long", "short", "numeric", "dot", "iso"] as const).map((f) => <option key={f} value={f}>{formatStampDate(design.date, f)}</option>)}
                  </Select>
                </div>
                <Input label={tr("Nomor {nomor}")} value={design.number} maxLength={40} onChange={(e) => edit((d) => ({ ...d, number: e.target.value }))} />
              </PanelCard>
            )}

            {tab === "lapisan" && (
              <PanelCard title={tr("Objek stempel")} subtitle={tr("Urutan atas menimpa yang di bawah.")}>
                <LayerPanel design={design} selectedId={selectedId} detectedMode={detectedMode} fonts={fonts} onSelect={setSelectedId} onPatch={patchLayer} onMove={moveLayer} onDuplicate={duplicateLayer} onDelete={removeLayer} />
              </PanelCard>
            )}

            {tab === "efek" && (
              <PanelCard title={tr("Efek cap asli")} subtitle={tr("Membuat hasil seperti dicap sungguhan. Sama persis di pratinjau dan unduhan.")}>
                <div className="grid grid-cols-3 gap-2">
                  {EFFECT_PRESETS.map((p) => (
                    <button key={p.label} type="button" className={chip(false)} onClick={() => act((d) => ({ ...d, effects: { ...NO_EFFECTS, seed: d.effects.seed, ...p.fx } }))}>{p.label}</button>
                  ))}
                  <button type="button" className={cn(chip(false), "inline-flex items-center justify-center gap-1")} onClick={() => act((d) => ({ ...d, effects: { ...d.effects, seed: Math.floor(Math.random() * 100000) } }))}><Shuffle className="w-3.5 h-3.5" />{tr("Acak tekstur")}</button>
                </div>
                {([["wear", tr("Tinta aus")], ["grain", tr("Butiran")], ["rough", tr("Tepi kasar")], ["bleed", tr("Tinta melebar")], ["pressure", tr("Tekanan tak rata")], ["double", tr("Bayangan cap ganda")]] as const).map(([k, label]) => (
                  <SliderRow key={k} label={label} value={design.effects[k]} min={0} max={100} unit="%" onChange={(v) => edit((d) => ({ ...d, effects: { ...d.effects, [k]: v } }))} />
                ))}
                <SliderRow label={tr("Kepekatan tinta")} value={design.effects.opacity} min={20} max={100} unit="%" onChange={(v) => edit((d) => ({ ...d, effects: { ...d.effects, opacity: v } }))} />
              </PanelCard>
            )}

            {tab === "ekspor" && (
              <>
                <PanelCard title={tr("Unduh stempel")} subtitle={tr("Ukuran cetak {0} × {1} mm", round1(size.w), round1(size.h))}>
                  <Select label={tr("Resolusi gambar")} value={String(dpi)} onChange={(e) => setDpi(Number(e.target.value))}>
                    <option value="150">{tr("150 DPI — ringan, untuk layar")}</option>
                    <option value="300">{tr("300 DPI — cetak biasa")}</option>
                    <option value="600">{tr("600 DPI — tajam (disarankan)")}</option>
                    <option value="1200">{tr("1200 DPI — grafir / cetak karet")}</option>
                  </Select>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400" data-testid="stamp-pixels">
                    {tr("Hasil {0} × {1} px ({2} DPI)", Math.round((size.w / 25.4) * realDpi), Math.round((size.h / 25.4) * realDpi), realDpi)}
                  </p>
                  <div className="flex flex-wrap gap-x-4 gap-y-2">
                    <GamatoCheckbox checked={mirror} onChange={setMirror} label={tr("Cermin (untuk cetak karet)")} />
                    <GamatoCheckbox checked={black} onChange={setBlack} label={tr("Hitam pekat")} />
                  </div>
                  <Btn className="w-full py-3" onClick={() => dlRaster("png")} disabled={!!busy} data-testid="dl-png">{spin("png", <Download className="w-4 h-4" />)}{tr("Unduh PNG transparan")}</Btn>
                  <div className="grid grid-cols-2 gap-2">
                    <Btn variant="secondary" onClick={dlSvg} disabled={!!busy} data-testid="dl-svg">{spin("svg", <FileDown className="w-4 h-4" />)}SVG</Btn>
                    <Btn variant="secondary" onClick={dlPdf} disabled={!!busy} data-testid="dl-pdf">{spin("pdf", <FileDown className="w-4 h-4" />)}PDF</Btn>
                    <Btn variant="secondary" onClick={() => dlRaster("jpeg")} disabled={!!busy} data-testid="dl-jpg">{spin("jpeg", <ImageIcon className="w-4 h-4" />)}JPG</Btn>
                    <Btn variant="secondary" onClick={() => dlRaster("webp")} disabled={!!busy} data-testid="dl-webp">{spin("webp", <ImageIcon className="w-4 h-4" />)}WEBP</Btn>
                  </div>
                  <Btn variant="secondary" className="w-full" onClick={copyPng} disabled={!!busy}>{spin("copy", <ClipboardCopy className="w-4 h-4" />)}{tr("Salin gambar")}</Btn>
                  <Btn variant="secondary" className="w-full" onClick={dlZip} disabled={!!busy} data-testid="dl-zip">{spin("zip", <Package className="w-4 h-4" />)}{tr("Paket lengkap (ZIP)")}</Btn>
                  {needsRaster(design, images) && <p className="text-[11px] text-amber-700 dark:text-amber-400">{tr("Ada gambar warna asli: di SVG/PDF gambar itu ditanam sebagai bitmap, bukan vektor.")}</p>}
                </PanelCard>
                <PanelCard title={tr("Lembar cetak A4")} subtitle={tr("Banyak stempel dalam satu lembar, ukuran asli — untuk stiker atau pesanan karet.")}>
                  <SliderRow label={tr("Jumlah")} value={sheet.copies} min={1} max={100} onChange={(v) => setSheet((s) => ({ ...s, copies: v }))} />
                  <SliderRow label={tr("Jarak antar stempel")} unit=" mm" value={sheet.gapMm} min={0} max={20} onChange={(v) => setSheet((s) => ({ ...s, gapMm: v }))} />
                  <SliderRow label={tr("Margin kertas")} unit=" mm" value={sheet.marginMm} min={0} max={30} onChange={(v) => setSheet((s) => ({ ...s, marginMm: v }))} />
                  <GamatoCheckbox checked={sheet.cutMarks} onChange={(v) => setSheet((s) => ({ ...s, cutMarks: v }))} label={tr("Garis potong")} />
                  <p className="text-xs text-slate-500 dark:text-slate-400">{tr("{0} per halaman · {1} halaman", layout.perPage, layout.pages)}</p>
                  <Btn variant="secondary" className="w-full" onClick={dlSheet} disabled={!!busy || !layout.perPage} data-testid="dl-sheet">{spin("sheet", <FileStack className="w-4 h-4" />)}{tr("Unduh lembar PDF")}</Btn>
                </PanelCard>
              </>
            )}

            {tab === "koleksi" && (
              <PanelCard title={tr("Koleksi stempel")} subtitle={tr("Tersimpan di perangkat ini saja.")}>
                <Btn className="w-full" onClick={saveToLibrary} disabled={!!busy} data-testid="lib-save">{spin("save", <Save className="w-4 h-4" />)}{tr("Simpan stempel ini")}</Btn>
                <div className="grid grid-cols-2 gap-2">
                  <Btn variant="secondary" onClick={exportDesign}><FileDown className="w-4 h-4" />{tr("Ekspor desain")}</Btn>
                  <label className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 focus-within:ring-2 focus-within:ring-indigo-500/40">
                    <FolderOpen className="w-4 h-4" />{tr("Buka desain")}
                    <input type="file" accept=".json,application/json" className="sr-only" data-testid="lib-import" onChange={(e) => { void importDesign(e.target.files?.[0]); e.target.value = ""; }} />
                  </label>
                </div>
                {library === null ? (
                  <Loader2 className="mx-auto w-5 h-5 animate-spin text-slate-400" />
                ) : !library.length ? (
                  <p className="text-center text-sm text-slate-500">{tr("Belum ada stempel tersimpan.")}</p>
                ) : (
                  <ul className="grid grid-cols-2 gap-2" data-testid="lib-list">
                    {library.map((s) => (
                      <li key={s.id} className="rounded-xl border border-slate-200 dark:border-slate-700 p-2">
                        <button type="button" className="block w-full" onClick={() => { if (load(s.design, s.assets)) showToast(tr("Desain dimuat.")); }}>
                          <span className="grid h-24 place-items-center rounded-lg bg-white"><img src={s.thumb} alt="" className="max-h-20 max-w-full" /></span>
                          <span className="mt-1 block truncate text-xs font-semibold text-slate-700 dark:text-slate-200">{s.name}</span>
                        </button>
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] text-slate-500">{new Date(s.updated).toLocaleDateString(LOCALE)}</span>
                          <button type="button" aria-label={tr("Hapus {0}", s.name)} className="rounded p-1 text-slate-400 hover:text-red-600"
                            onClick={async () => { if (await dialog.confirm({ title: tr("Hapus dari koleksi?"), message: s.name, confirmLabel: tr("Hapus"), danger: true })) { await deleteStamp(s.id); await refresh(); } }}>
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </PanelCard>
            )}

            <NextTabHint tabs={TABS} active={tab} onChange={setTab} />
          </div>

          {/* Pratinjau & kanvas */}
          <div id="stempel-preview" className="min-w-0 space-y-3 lg:sticky lg:top-20 scroll-mt-20 lg:max-h-[calc(100dvh-6rem)] lg:overflow-y-auto lg:pr-1 [scrollbar-width:thin]">
            <div className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm dark:border-slate-700 dark:bg-slate-900">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5" role="toolbar" aria-label={tr("Sisipkan objek")}>
                  <button type="button" className={toolBtn} data-testid="add-text" onClick={() => addLayer(mk.text({ text: tr("TEKS BARU") }))}><Type className="w-3.5 h-3.5" />{tr("Teks")}</button>
                  <button type="button" className={toolBtn} data-testid="add-arc" onClick={() => addLayer(mk.arc())}><Spline className="w-3.5 h-3.5" />{tr("Lengkung")}</button>
                  <label className={cn(toolBtn, "cursor-pointer focus-within:ring-2 focus-within:ring-indigo-500/40")}>
                    <ImageIcon className="w-3.5 h-3.5" />{tr("Gambar")}
                    <input type="file" accept="image/*,application/pdf" className="sr-only" data-testid="add-image" onChange={(e) => { void addImageLayer(e.target.files?.[0]); e.target.value = ""; }} />
                  </label>
                  <button type="button" className={toolBtn} data-testid="add-frame" onClick={() => addLayer(mk.frame({ inset: 3, width: 0.5 }))}><Circle className="w-3.5 h-3.5" />{tr("Bingkai")}</button>
                  <button type="button" className={toolBtn} data-testid="add-symbol" onClick={() => addLayer(mk.symbol({ size: 5 }))}><Star className="w-3.5 h-3.5" />{tr("Simbol")}</button>
                  <button type="button" className={toolBtn} data-testid="add-line" onClick={() => addLayer(mk.line({ length: round1(design.wMm * 0.6) }))}><Minus className="w-3.5 h-3.5" />{tr("Garis")}</button>
                  <button type="button" className={toolBtn} data-testid="add-qr" onClick={() => addLayer(mk.qr())}><QrCode className="w-3.5 h-3.5" />QR</button>
                </div>
                <UndoRedoBar canUndo={history.canUndo} canRedo={history.canRedo} onUndo={history.undo} onRedo={history.redo} hideLabel />
              </div>
            </div>

            {error && <GamatoInlineAlert message={error} tone="error" />}
            {missingImages && <GamatoInlineAlert message={tr("Sebagian gambar tidak ikut tersimpan di draf. Hapus objek itu atau unggah ulang.")} tone="warning" />}

            <div className={cn("rounded-3xl border border-slate-200 p-3 sm:p-5 dark:border-slate-700", paper ? "bg-[#fdfcf7]" : "bg-[#fff] bg-[conic-gradient(#f1f5f9_25%,#fff_0_50%,#f1f5f9_0_75%,#fff_0)] [background-size:18px_18px]")}>
              <StampCanvas design={design} images={images} fontTick={fontTick} selectedId={selectedId} zoom={zoom} guides={guides}
                onSelect={select} onPatch={patchLayer} onCommit={flushNow} onDelete={removeLayer} onDuplicate={duplicateLayer} />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-300">
              <div className="flex items-center gap-1.5">
                <button type="button" className={toolBtn} onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))} aria-label={tr("Perkecil")}>−</button>
                <button type="button" className={cn(toolBtn, "tabular-nums")} onClick={() => setZoom(1)} aria-label={tr("Zoom 100%")}>{Math.round(zoom * 100)}%</button>
                <button type="button" className={toolBtn} onClick={() => setZoom((z) => Math.min(3, z + 0.25))} aria-label={tr("Perbesar")}>+</button>
              </div>
              <span className="inline-flex items-center gap-1"><Ruler className="w-3.5 h-3.5" />{round1(design.wMm)} × {round1(design.hMm)} mm</span>
              <div className="flex flex-wrap items-center gap-3">
                <GamatoCheckbox checked={guides} onChange={setGuides} label={tr("Garis bantu")} />
                <GamatoCheckbox checked={paper} onChange={setPaper} label={tr("Latar kertas")} />
                <button type="button" onClick={reset} className="font-semibold text-red-700 dark:text-red-400">{tr("Kosongkan")}</button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <Btn onClick={() => dlRaster("png")} disabled={!!busy} data-testid="quick-png">{spin("png", <Download className="w-4 h-4" />)}{tr("Unduh PNG")}</Btn>
              <Btn variant="secondary" onClick={() => setView("apply")}><Stamp className="w-4 h-4" />{tr("Bubuhkan")}</Btn>
            </div>
            <div className="flex justify-center"><SectionBadge>{tr("Diproses di perangkatmu")}</SectionBadge></div>
          </div>
          <PreviewJumpFab targetId="stempel-preview" label={tr("Pratinjau")} />
        </div>
      )}
    </div>
  );
};
