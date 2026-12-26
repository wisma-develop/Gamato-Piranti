import { safeMsg } from "@/lib/safety";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Award, Upload, Plus, Trash2, Download, Loader2, Move, Type,
  Bold, Italic, AlignLeft, AlignCenter, AlignRight, Users, Image as ImageIcon,
  FileSpreadsheet, FileDown, PenLine, Info, Layers, Images,
} from "lucide-react";
import JSZip from "jszip";
import { PDFDocument } from "pdf-lib";
import { cn } from "@/utils/cn";
import { stampGamatoBranding } from "@/lib/pdfBranding";
import { sanitizeFileName } from "@/utils/sanitize";
import { downloadBlob, fileToDataUrl } from "@/lib/file";
import { csvToRecipients, certificateCsvTemplate, type CsvRecipient } from "@/lib/csv";
import { DEFAULT_FONT_FAMILY } from "@/lib/fontPresets";
import { loadImageCached } from "@/lib/businessCardEngine";
import { useCustomFonts } from "@/hooks/useCustomFonts";
import { FontPicker } from "@/components/ui/FontPicker";
import { Label, Input, Textarea, Btn, SectionBadge } from "@/components/ui/primitives";
import { GamatoSlider } from "@/components/ui/GamatoSlider";
import { GamatoColorPicker } from "@/components/ui/GamatoColorPicker";
import { PanelCard } from "@/components/ui/PanelCard";
import { SignaturePad } from "@/components/ui/SignaturePad";
import { useHistoryState, useDebouncedCommit } from "@/hooks/useHistoryState";
import { useAutosave, useDraft, useDraftFile } from "@/hooks/useAutosave";
import type { DraftImage } from "@/lib/draftStorage";
import { AutosaveBar } from "@/components/ui/AutosaveBar";
import { UndoRedoBar } from "@/components/ui/UndoRedoBar";
import { GamatoInlineAlert } from "@/components/ui/GamatoInlineAlert";
import { PreviewJumpFab } from "@/components/ui/PreviewJumpFab";
import { ExportQuality } from "@/components/ui/ExportQuality";
import { GamatoDesktopRecommended } from "@/components/ui/GamatoDesktopRecommended";
import { SettingsTabBar, NextTabHint, type SettingsTabDef } from "@/components/ui/SettingsTabs";
import { msgStarts, tr } from "@/i18n";

import { LOCALE } from "@/i18n";
// ─── Types ──────────────────────────────────────────────────────────────────

type TextLayer = {
  id: string;
  kind: "text";
  name: string;
  text: string; // may contain {nama}, {nomor}, {tanggal}
  xPct: number;
  yPct: number;
  fontSize: number;
  fontFamily: string;
  color: string;
  bold: boolean;
  italic: boolean;
  align: "left" | "center" | "right";
};

/** A signature/stamp image placed and resized freely on the certificate, positioned the same drag-on-preview way as text layers. */
type ImageLayer = {
  id: string;
  kind: "image";
  name: string;
  src: string; // data URL — "" until the user draws/uploads a signature
  xPct: number;
  yPct: number;
  widthPct: number; // relative to canvas width; height follows the image's own aspect ratio
};

type Layer = TextLayer | ImageLayer;

const DEFAULT_CANVAS_W = 1600;
const DEFAULT_CANVAS_H = 1131; // ~A4 landscape ratio, used only when there's no uploaded template
const MAX_TEMPLATE_DIMENSION = 2000; // cap resolution for performance/memory when a template is uploaded

/** Canvas resolution follows the uploaded template's own aspect ratio (capped), so a
 *  square or 16:9 template is never stretched to fit a fixed A4-ish shape. */
function resolveCanvasSize(templateImg: HTMLImageElement | null): { w: number; h: number } {
  if (!templateImg || !templateImg.naturalWidth || !templateImg.naturalHeight) {
    return { w: DEFAULT_CANVAS_W, h: DEFAULT_CANVAS_H };
  }
  const { naturalWidth, naturalHeight } = templateImg;
  const scale = Math.min(1, MAX_TEMPLATE_DIMENSION / Math.max(naturalWidth, naturalHeight));
  return { w: Math.round(naturalWidth * scale), h: Math.round(naturalHeight * scale) };
}

let layerCounter = 0;
const newLayerId = () => `layer-${Date.now()}-${layerCounter++}`;

function defaultLayers(): Layer[] {
  return [
    { id: newLayerId(), kind: "text", name: tr("Judul"), text: tr("SERTIFIKAT PENGHARGAAN"), xPct: 50, yPct: 21, fontSize: 46, fontFamily: "Playfair Display", color: "#1e293b", bold: true, italic: false, align: "center" },
    { id: newLayerId(), kind: "text", name: tr("Pengantar"), text: tr("Dengan bangga diberikan kepada"), xPct: 50, yPct: 36, fontSize: 20, fontFamily: "Alan Sans", color: "#64748b", bold: false, italic: false, align: "center" },
    { id: newLayerId(), kind: "text", name: tr("Nama Penerima"), text: tr("{nama}"), xPct: 50, yPct: 52, fontSize: 68, fontFamily: "Great Vibes", color: "#4f46e5", bold: false, italic: false, align: "center" },
    { id: newLayerId(), kind: "text", name: tr("Keterangan"), text: tr("Atas partisipasi dan dedikasinya dalam kegiatan ini"), xPct: 50, yPct: 67, fontSize: 18, fontFamily: "Alan Sans", color: "#475569", bold: false, italic: false, align: "center" },
    { id: newLayerId(), kind: "text", name: tr("Footer"), text: tr("Diberikan pada {tanggal} · No. {nomor}"), xPct: 50, yPct: 87, fontSize: 14, fontFamily: "Alan Sans", color: "#94a3b8", bold: false, italic: false, align: "center" },
  ];
}

function applyPlaceholders(text: string, fields: Record<string, string>): string {
  let result = text;
  for (const [key, value] of Object.entries(fields)) {
    if (!key) continue;
    result = result.split(`{${key}}`).join(value);
  }
  // Padanan token Inggris ({name} {number} {date}) → nilai token Indonesia
  for (const [en, id] of [["name", "nama"], ["number", "nomor"], ["date", "tanggal"]] as const) {
    if (fields[id] !== undefined) result = result.split(`{${en}}`).join(fields[id]);
  }
  return result;
}

function todayLong() {
  return new Intl.DateTimeFormat(LOCALE, { day: "numeric", month: "long", year: "numeric" }).format(new Date());
}

/** Elegant procedural fallback design, used whenever no template image is uploaded. */
function drawDefaultTemplate(ctx: CanvasRenderingContext2D, w: number, h: number) {
  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, "#fdfbf5");
  grad.addColorStop(1, "#f6f1e6");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  const margin = w * 0.035;
  ctx.strokeStyle = "#c9a227";
  ctx.lineWidth = w * 0.006;
  ctx.strokeRect(margin, margin, w - margin * 2, h - margin * 2);

  const inner = margin + w * 0.016;
  ctx.strokeStyle = "#1e293b";
  ctx.lineWidth = w * 0.0022;
  ctx.strokeRect(inner, inner, w - inner * 2, h - inner * 2);

  const bracketLen = w * 0.055;
  const bOffset = margin * 0.55;
  ctx.strokeStyle = "#c9a227";
  ctx.lineWidth = w * 0.004;
  const corners: [number, number, number, number][] = [
    [bOffset, bOffset, 1, 1],
    [w - bOffset, bOffset, -1, 1],
    [bOffset, h - bOffset, 1, -1],
    [w - bOffset, h - bOffset, -1, -1],
  ];
  for (const [cx, cy, dx, dy] of corners) {
    ctx.beginPath();
    ctx.moveTo(cx + dx * bracketLen, cy);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx, cy + dy * bracketLen);
    ctx.stroke();
  }
}

async function ensureFontsReady(layers: Layer[]) {
  try {
    const families = Array.from(new Set(layers.filter((l): l is TextLayer => l.kind === "text").map(l => l.fontFamily)));
    await Promise.all(families.map(f => document.fonts.load(`700 64px "${f}"`)));
    await document.fonts.ready;
  } catch {
    // If the Font Loading API isn't available, canvas will just fall back gracefully.
  }
}

/**
 * Menggambar sertifikat ke kanvas.
 *
 * Semua hal yang bersifat async (memuat gambar tanda tangan) diselesaikan di
 * AWAL; setelah itu seluruh penggambaran berjalan SINKRON tanpa jeda. Dengan
 * begitu dua render yang tumpang-tindih (mis. saat menggeser lapisan atau
 * mencoret tanda tangan) tidak bisa lagi saling menimpa di kanvas yang sama —
 * itulah penyebab tanda tangan terlihat "double" di pratinjau.
 *
 * `scale` memperbesar resolusi bitmap (ekspor tajam 2×/3×) tanpa mengubah tata
 * letak: semua koordinat tetap logis (ctx.scale).
 */
async function renderToCanvas(
  canvas: HTMLCanvasElement,
  templateImg: HTMLImageElement | null,
  layers: Layer[],
  fields: Record<string, string>,
  imageCache: Map<string, HTMLImageElement>,
  opts: { scale?: number; isStale?: () => boolean } = {}
): Promise<boolean> {
  const scale = Math.max(1, opts.scale ?? 1);
  const loaded = new Map<string, HTMLImageElement | null>();
  await Promise.all(
    layers.map(async (l) => {
      if (l.kind === "image" && l.src) loaded.set(l.id, await loadImageCached(l.src, imageCache));
    })
  );
  if (opts.isStale?.()) return false;

  const { w, h } = resolveCanvasSize(templateImg);
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) return false;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.clearRect(0, 0, w, h);

  if (templateImg) ctx.drawImage(templateImg, 0, 0, w, h);
  else drawDefaultTemplate(ctx, w, h);

  for (const layer of layers) {
    if (layer.kind === "image") {
      const img = loaded.get(layer.id);
      if (!img) continue;
      // Kotak = persis kotak seret di pratinjau (lebar = widthPct, tinggi mengikuti rasio gambar),
      // jadi gambar di kanvas selalu sama ukuran/posisinya dengan yang terlihat.
      const boxW = (layer.widthPct / 100) * w;
      const ratio = (img.naturalHeight || 1) / (img.naturalWidth || 1);
      const boxH = boxW * ratio;
      ctx.drawImage(img, (layer.xPct / 100) * w - boxW / 2, (layer.yPct / 100) * h - boxH / 2, boxW, boxH);
      continue;
    }
    const text = applyPlaceholders(layer.text, fields);
    if (!text.trim()) continue;
    const weight = layer.bold ? "700" : "400";
    const style = layer.italic ? "italic" : "normal";
    ctx.font = `${style} ${weight} ${layer.fontSize}px "${layer.fontFamily}"`;
    ctx.fillStyle = layer.color;
    ctx.textAlign = layer.align;
    ctx.textBaseline = "middle";
    ctx.fillText(text, (layer.xPct / 100) * w, (layer.yPct / 100) * h);
  }
  return true;
}

function canvasToBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(b => (b ? resolve(b) : reject(new Error(tr("Gagal membuat gambar")))), "image/png");
  });
}

type TabId = "template" | "lapisan" | "penerima" | "file";

const TABS: SettingsTabDef<TabId>[] = [
  { id: "template", label: tr("Template Latar"), icon: <ImageIcon className="w-3.5 h-3.5" /> },
  { id: "lapisan", label: tr("Lapisan & Tanda Tangan"), icon: <Layers className="w-3.5 h-3.5" /> },
  { id: "penerima", label: tr("Daftar Penerima"), icon: <Users className="w-3.5 h-3.5" /> },
  { id: "file", label: tr("Ekspor & File"), icon: <FileDown className="w-3.5 h-3.5" /> },
];

// ─── Component ──────────────────────────────────────────────────────────────

const DRAFT_KEY = "gamato.draft.certificate";
/** Yang disimpan otomatis: desain lapisan + daftar penerima manual + opsi ekspor (template gambar masuk `extra`). */
interface CertDraft { layers: Layer[]; recipientsText: string; fileNameMode: "recipient" | "system"; exportScale: 1 | 2 | 3 }

export function CertificateGenerator() {
  const draft = useDraft<CertDraft, { template: DraftImage | null }>(DRAFT_KEY);
  const [templateFile, setTemplateFile, templateDraft] = useDraftFile(draft?.extra?.template);
  const [templateImg, setTemplateImg] = useState<HTMLImageElement | null>(null);
  // Layers punya riwayat Undo/Redo penuh: setiap aksi diskrit (tambah/hapus
  // lapisan, ganti font, toggle bold/italic/align) langsung tercatat sebagai
  // satu langkah; mengetik teks / menyeret slider posisi & warna digabung
  // jadi satu langkah setelah jeda singkat (lihat updateLayer di bawah).
  const layersHistory = useHistoryState<Layer[]>(() => (Array.isArray(draft?.data?.layers) && draft.data.layers.length ? draft.data.layers : defaultLayers()));
  const layers = layersHistory.state;
  const setLayers = layersHistory.set;
  const { schedule: scheduleLayersCommit, flushNow: flushLayersCommit } = useDebouncedCommit(layersHistory.commit, 600);
  const [selectedLayerId, setSelectedLayerId] = useState<string>(() => layers[2]?.id ?? layers[0].id);
  const [recipientMode, setRecipientMode] = useState<"manual" | "csv">("manual");
  const [recipientsText, setRecipientsText] = useState(draft?.data?.recipientsText ?? "");
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [csvRecipients, setCsvRecipients] = useState<CsvRecipient[]>([]);
  const [csvExtraColumns, setCsvExtraColumns] = useState<string[]>([]);
  const [csvError, setCsvError] = useState<string | null>(null);
  const [fileNameMode, setFileNameMode] = useState<"recipient" | "system">(draft?.data?.fileNameMode === "system" ? "system" : "recipient");
  const { customFonts, isFontLoading, fontError, addCustomFont, removeCustomFont } = useCustomFonts();
  const [isGenerating, setIsGenerating] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [dragLayerId, setDragLayerId] = useState<string | null>(null);
  const [tab, setTab] = useState<TabId>("template");
  // Kualitas ekspor: resolusi bitmap = ukuran dasar × skala. 2× = tajam (bawaan, cocok cetak A4), 3× = ultra.
  const [exportScale, setExportScale] = useState<1 | 2 | 3>(draft?.data?.exportScale === 1 || draft?.data?.exportScale === 3 ? draft.data.exportScale : 2);

  const draftData = useMemo<CertDraft>(() => ({ layers, recipientsText, fileNameMode, exportScale }), [layers, recipientsText, fileNameMode, exportScale]);
  const draftExtra = useMemo(() => ({ template: templateDraft }), [templateDraft]);
  const autosave = useAutosave({ key: DRAFT_KEY, value: draftData, extra: draftExtra, restored: !!draft });

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const previewWrapRef = useRef<HTMLDivElement>(null);
  const imageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const renderSeqRef = useRef(0);

  // Manual (one name per line) and CSV modes both resolve into the same
  // shape: a list of { nama, fields } records. In manual mode each line
  // only carries `{nama}`; in CSV mode every extra column becomes an
  // additional placeholder available in text layers.
  const recipients: CsvRecipient[] = useMemo(() => {
    if (recipientMode === "csv") return csvRecipients;
    return recipientsText
      .split(/\r?\n/)
      .map(l => l.trim())
      .filter(Boolean)
      .map(nama => ({ nama, fields: { nama } }));
  }, [recipientMode, recipientsText, csvRecipients]);

  // Read + parse the uploaded CSV whenever it changes.
  useEffect(() => {
    if (!csvFile) { setCsvRecipients([]); setCsvExtraColumns([]); setCsvError(null); return; }
    let cancelled = false;
    (async () => {
      try {
        const text = await csvFile.text();
        if (cancelled) return;
        const result = csvToRecipients(text);
        setCsvRecipients(result.recipients);
        setCsvExtraColumns(result.extraColumns);
        setCsvError(result.error);
      } catch {
        if (!cancelled) {
          setCsvRecipients([]);
          setCsvExtraColumns([]);
          setCsvError(tr("Gagal membaca file CSV. Pastikan file tidak rusak."));
        }
      }
    })();
    return () => { cancelled = true; };
  }, [csvFile]);

  // Any layer using a since-removed custom font falls back to a safe default
  // instead of silently rendering blank/invisible text.
  const handleRemoveCustomFont = (id: string) => {
    removeCustomFont(id, (fallback) => {
      setLayers(prev => prev.map(l => (l.kind === "text" && l.fontFamily === id ? { ...l, fontFamily: fallback } : l)));
    });
  };

  const downloadCsvTemplate = () => {
    const csv = certificateCsvTemplate();
    const blob = new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" });
    downloadBlob(blob, "template-daftar-penerima.csv");
  };

  const previewRecipient = recipients[0];
  const previewFields: Record<string, string> = useMemo(() => {
    const base: Record<string, string> = previewRecipient ? { ...previewRecipient.fields } : {};
    if (!base.nama || !base.nama.trim()) base.nama = previewRecipient?.nama || tr("Nama Contoh");
    if (!base.nomor || !base.nomor.trim()) base.nomor = "1";
    if (!base.tanggal || !base.tanggal.trim()) base.tanggal = todayLong();
    return base;
  }, [previewRecipient]);
  const previewName = previewFields.nama;
  const selectedLayer = layers.find(l => l.id === selectedLayerId) ?? layers[0];

  // Load the uploaded template as an <img> element usable by canvas.
  useEffect(() => {
    if (!templateFile) { setTemplateImg(null); return; }
    let cancelled = false;
    (async () => {
      const dataUrl = await fileToDataUrl(templateFile);
      const img = new Image();
      img.onload = () => { if (!cancelled) setTemplateImg(img); };
      img.src = dataUrl;
    })();
    return () => { cancelled = true; };
  }, [templateFile]);

  // Live preview re-render whenever anything relevant changes.
  useEffect(() => {
    const seq = ++renderSeqRef.current;
    let cancelled = false;
    (async () => {
      await ensureFontsReady(layers);
      if (cancelled || renderSeqRef.current !== seq) return;
      const canvas = canvasRef.current;
      if (!canvas) return;
      await renderToCanvas(canvas, templateImg, layers, previewFields, imageCacheRef.current, {
        isStale: () => cancelled || renderSeqRef.current !== seq,
      });
    })();
    return () => { cancelled = true; };
  }, [layers, templateImg, previewFields]);

  /**
   * Updates one layer. Discrete actions (toggle bold/italic/align, pick a
   * font, add/remove) commit to the Undo/Redo history immediately. Pass
   * `continuous: true` while the user is still typing text or dragging a
   * slider/color picker — those get batched into a single Undo step once
   * they pause, instead of one step per keystroke/pixel.
   */
  const updateLayer = <T extends Layer>(id: string, patch: Partial<T>, opts?: { continuous?: boolean }) => {
    setLayers(prev => prev.map(l => (l.id === id ? ({ ...l, ...patch } as Layer) : l)), { commit: !opts?.continuous });
    if (opts?.continuous) scheduleLayersCommit();
  };

  const addLayer = () => {
    const id = newLayerId();
    setLayers(prev => [...prev, { id, kind: "text", name: tr("Teks {0}", prev.length + 1), text: tr("Teks baru"), xPct: 50, yPct: 50, fontSize: 24, fontFamily: DEFAULT_FONT_FAMILY, color: "#1e293b", bold: false, italic: false, align: "center" }]);
    setSelectedLayerId(id);
    setTab("lapisan");
  };

  const addSignatureLayer = () => {
    const id = newLayerId();
    const count = layers.filter(l => l.kind === "image").length;
    setLayers(prev => [...prev, { id, kind: "image", name: count > 0 ? tr("Tanda Tangan {0}", count + 1) : tr("Tanda Tangan"), src: "", xPct: 78, yPct: 84, widthPct: 20 }]);
    setSelectedLayerId(id);
    setTab("lapisan");
  };

  const removeLayer = (id: string) => {
    setLayers(prev => prev.filter(l => l.id !== id));
    if (selectedLayerId === id) setSelectedLayerId(layers[0]?.id ?? "");
  };

  // ── Drag-to-position on the live preview ──
  const onPointerDownLayer = (e: React.PointerEvent, id: string) => {
    e.preventDefault();
    setSelectedLayerId(id);
    setDragLayerId(id);
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onPointerMovePreview = (e: React.PointerEvent) => {
    if (!dragLayerId || !previewWrapRef.current) return;
    const rect = previewWrapRef.current.getBoundingClientRect();
    const xPct = Math.min(100, Math.max(0, ((e.clientX - rect.left) / rect.width) * 100));
    const yPct = Math.min(100, Math.max(0, ((e.clientY - rect.top) / rect.height) * 100));
    updateLayer(dragLayerId, { xPct: Math.round(xPct * 10) / 10, yPct: Math.round(yPct * 10) / 10 }, { continuous: true });
  };
  const onPointerUpPreview = () => {
    setDragLayerId(null);
    flushLayersCommit(); // seret selesai → catat sebagai satu langkah Undo
  };

  // ── Export ──
  const buildBlobsForAllRecipients = async (): Promise<{ name: string; blob: Blob }[]> => {
    await ensureFontsReady(layers);
    const list = recipients.length ? recipients : [{ nama: previewName, fields: { nama: previewName } }];
    const offscreen = document.createElement("canvas");
    const results: { name: string; blob: Blob }[] = [];
    for (let i = 0; i < list.length; i++) {
      const rec = list[i];
      const fields: Record<string, string> = { ...rec.fields, nama: rec.nama };
      if (!fields.nomor || !fields.nomor.trim()) fields.nomor = String(i + 1);
      if (!fields.tanggal || !fields.tanggal.trim()) fields.tanggal = todayLong();
      await renderToCanvas(offscreen, templateImg, layers, fields, imageCacheRef.current, { scale: exportScale });
      const blob = await canvasToBlob(offscreen);
      const systemName = `sertifikat-${String(i + 1).padStart(3, "0")}`;
      const baseName = fileNameMode === "recipient" ? (sanitizeFileName(rec.nama) || systemName) : systemName;
      results.push({ name: baseName, blob });
      setProgress({ done: i + 1, total: list.length });
      // Yield to the browser so the UI (progress text) can actually repaint between iterations.
      await new Promise(r => setTimeout(r, 0));
    }
    return results;
  };

  const downloadSingle = async () => {
    setInfo(null);
    setIsGenerating(true);
    try {
      await ensureFontsReady(layers);
      const offscreen = document.createElement("canvas");
      await renderToCanvas(offscreen, templateImg, layers, previewFields, imageCacheRef.current, { scale: exportScale });
      const blob = await canvasToBlob(offscreen);
      downloadBlob(blob, `${sanitizeFileName(previewName) || "sertifikat"}.png`);
      setInfo(tr("Contoh sertifikat berhasil diunduh."));
    } catch (err: any) {
      setInfo(safeMsg(err) || tr("Gagal membuat sertifikat."));
    } finally {
      setIsGenerating(false);
    }
  };

  const downloadZip = async () => {
    if (!recipients.length) { setInfo(tr("Isi daftar nama penerima terlebih dahulu untuk unduhan massal.")); return; }
    setInfo(null);
    setIsGenerating(true);
    setProgress({ done: 0, total: recipients.length });
    try {
      const items = await buildBlobsForAllRecipients();
      const zip = new JSZip();
      const used = new Set<string>();
      for (const { name, blob } of items) {
        let filename = `${name}.png`;
        let n = 2;
        while (used.has(filename)) filename = `${name}-${n++}.png`;
        used.add(filename);
        zip.file(filename, blob);
      }
      const zipBlob = await zip.generateAsync({ type: "blob" });
      downloadBlob(zipBlob, "sertifikat-gamato-piranti.zip");
      setInfo(tr("{0} sertifikat berhasil dibuat dan diunduh sebagai ZIP.", items.length));
    } catch (err: any) {
      setInfo(safeMsg(err) || tr("Gagal membuat sertifikat massal."));
    } finally {
      setIsGenerating(false);
      setProgress(null);
    }
  };

  const downloadPdf = async () => {
    if (!recipients.length) { setInfo(tr("Isi daftar nama penerima terlebih dahulu untuk unduhan massal.")); return; }
    setInfo(null);
    setIsGenerating(true);
    setProgress({ done: 0, total: recipients.length });
    try {
      const items = await buildBlobsForAllRecipients();
      const pdfDoc = await PDFDocument.create();
      for (const { blob } of items) {
        const bytes = new Uint8Array(await blob.arrayBuffer());
        const img = await pdfDoc.embedPng(bytes);
        // Ukuran halaman = ukuran logis (bukan piksel bitmap) → PDF tetap proporsional dan bitmap 2×/3× membuatnya tajam saat di-zoom/cetak.
        const pw = img.width / exportScale;
        const ph = img.height / exportScale;
        const page = pdfDoc.addPage([pw, ph]);
        page.drawImage(img, { x: 0, y: 0, width: pw, height: ph });
      }
      await stampGamatoBranding(pdfDoc);
      const pdfBytes = await pdfDoc.save();
      downloadBlob(new Blob([pdfBytes as BlobPart], { type: "application/pdf" }), "sertifikat-gamato-piranti.pdf");
      setInfo(tr("{0} sertifikat berhasil digabung menjadi satu PDF.", items.length));
    } catch (err: any) {
      setInfo(safeMsg(err) || tr("Gagal membuat PDF gabungan."));
    } finally {
      setIsGenerating(false);
      setProgress(null);
    }
  };

  return (
    <div className="space-y-6">
      <AutosaveBar autosave={autosave} what="sertifikat" />
      <GamatoDesktopRecommended toolName="Sertifikat & Piagam" />
      <div className="grid lg:grid-cols-[380px_1fr] gap-6 items-start">
        {/* LEFT: controls */}
        <div className="space-y-5">
          <SettingsTabBar tabs={TABS} active={tab} onChange={setTab} />

          {tab === "template" && (
            <PanelCard title={tr("Template Latar")} subtitle={tr("Unggah desain sendiri, atau pakai template bawaan")}>
              <div className="space-y-3">
                {templateFile ? (
                  <div className="flex items-center gap-3 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2.5">
                    <ImageIcon className="w-4 h-4 text-slate-400 dark:text-slate-500 shrink-0" />
                    <span className="text-sm text-slate-600 dark:text-slate-300 truncate flex-1">{templateFile.name}</span>
                    <button type="button" onClick={() => setTemplateFile(null)} className="text-xs font-semibold text-red-500 hover:text-red-700 shrink-0">{tr("Hapus")}</button>
                  </div>
                ) : (
                  <label className="flex items-center justify-center gap-2 border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-xl py-4 cursor-pointer hover:border-indigo-400 hover:bg-indigo-50/40 dark:hover:bg-indigo-500/5 transition-all text-sm font-semibold text-slate-500 dark:text-slate-400">
                    <Upload className="w-4 h-4" />
                    {tr("Unggah Template (PNG/JPG)")}
                    <input type="file" accept="image/png,image/jpeg" className="hidden" onChange={e => setTemplateFile(e.target.files?.[0] ?? null)} />
                  </label>
                )}
                <p className="text-xs text-slate-400 dark:text-slate-500">{tr("Tanpa template, sertifikat memakai desain bawaan bergaya klasik dengan bingkai emas.")}</p>
              </div>
              <NextTabHint tabs={TABS} active={tab} onChange={setTab} />
            </PanelCard>
          )}

          {tab === "lapisan" && (
            <PanelCard title={tr("Lapisan Teks & Tanda Tangan")} subtitle={tr("Klik salah satu untuk diedit, atau seret langsung di pratinjau")}>
              <div className="flex items-center justify-between -mt-1">
                <span className="text-[11px] text-slate-400 dark:text-slate-500">{tr("Ctrl+Z untuk urungkan, Ctrl+Y untuk ulangi")}</span>
                <UndoRedoBar
                  canUndo={layersHistory.canUndo}
                  canRedo={layersHistory.canRedo}
                  onUndo={layersHistory.undo}
                  onRedo={layersHistory.redo}
                  hideLabel
                />
              </div>
              <div className="space-y-2">
                {layers.map(layer => (
                  <button
                    key={layer.id}
                    type="button"
                    onClick={() => setSelectedLayerId(layer.id)}
                    className={cn(
                      "w-full flex items-center gap-2 px-3 py-2 rounded-xl text-left text-sm font-medium border-2 transition-all",
                      selectedLayerId === layer.id ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300" : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600"
                    )}
                  >
                    {layer.kind === "image" ? <Images className="w-3.5 h-3.5 shrink-0" /> : <Type className="w-3.5 h-3.5 shrink-0" />}
                    <span className="flex-1 truncate">{layer.name}</span>
                    {layer.kind === "image" && !layer.src && (
                      <span className="text-[10px] font-bold uppercase tracking-wide text-amber-500 shrink-0">{tr("Kosong")}</span>
                    )}
                    <span
                      role="button"
                      tabIndex={0}
                      onClick={(e) => { e.stopPropagation(); removeLayer(layer.id); }}
                      className="p-1 rounded-lg text-slate-400 dark:text-slate-500 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-500/10 shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </span>
                  </button>
                ))}
                <div className="grid grid-cols-2 gap-2">
                  <Btn onClick={addLayer} variant="secondary" className="w-full gap-1.5 text-xs"><Plus className="w-3.5 h-3.5" />{tr("Lapisan Teks")}</Btn>
                  <Btn onClick={addSignatureLayer} variant="secondary" className="w-full gap-1.5 text-xs"><PenLine className="w-3.5 h-3.5" />{tr("Tanda Tangan")}</Btn>
                </div>
              </div>

              {selectedLayer && selectedLayer.kind === "text" && (
                <div className="border-t border-slate-100 dark:border-slate-800 pt-4 space-y-3">
                  <Input label={tr("Nama Lapisan")} value={selectedLayer.name} onChange={e => updateLayer(selectedLayer.id, { name: e.target.value }, { continuous: true })} />
                  <Textarea
                    label={tr("Isi Teks")}
                    rows={2}
                    value={selectedLayer.text}
                    onChange={e => updateLayer(selectedLayer.id, { text: e.target.value }, { continuous: true })}
                    placeholder={tr("Gunakan {nama}, {nomor}, atau {tanggal} sebagai placeholder otomatis")}
                  />
                  <p className="text-[11px] text-slate-400 dark:text-slate-500 -mt-2">
                    {tr("Placeholder:")} <code className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 rounded px-1">{tr("{nama}")}</code> <code className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 rounded px-1">{tr("{nomor}")}</code> <code className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 rounded px-1">{tr("{tanggal}")}</code>
                    {recipientMode === "csv" && csvExtraColumns.length > 0 && (
                      <>
                        {" "}{csvExtraColumns.map(col => <code key={col} className="bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 rounded px-1">{`{${col}}`}</code>)}
                      </>
                    )}
                  </p>

                  <div className="grid grid-cols-2 gap-3 items-start">
                    <FontPicker
                      hideUpload
                      value={selectedLayer.fontFamily}
                      onChange={(family) => updateLayer(selectedLayer.id, { fontFamily: family })}
                      customFonts={customFonts}
                      isFontLoading={isFontLoading}
                      fontError={fontError}
                      onUpload={addCustomFont}
                      onRemoveCustomFont={handleRemoveCustomFont}
                    />
                    <Input label={tr("Ukuran (px)")} type="number" min={8} max={200} value={selectedLayer.fontSize} onChange={e => updateLayer(selectedLayer.id, { fontSize: Number(e.target.value) || 24 }, { continuous: true })} />
                  </div>

                  <FontPicker
                    hideSelect
                    value={selectedLayer.fontFamily}
                    onChange={(family) => updateLayer(selectedLayer.id, { fontFamily: family })}
                    customFonts={customFonts}
                    isFontLoading={isFontLoading}
                    fontError={fontError}
                    onUpload={addCustomFont}
                    onRemoveCustomFont={handleRemoveCustomFont}
                  />

                  <div className="space-y-3">
                    <GamatoColorPicker label={tr("Warna")} value={selectedLayer.color} onChange={(hex) => updateLayer(selectedLayer.id, { color: hex }, { continuous: true })} />
                    <div>
                      <Label>{tr("Format Teks")}</Label>
                      {/* shrink-0 + flex-wrap: mencegah tombol/ikon "diperas" hilang saat ruang sidebar sempit */}
                      <div className="flex flex-wrap items-center gap-1.5 mt-1">
                        <button
                          type="button"
                          onClick={() => updateLayer(selectedLayer.id, { bold: !selectedLayer.bold })}
                          aria-pressed={selectedLayer.bold}
                          aria-label={tr("Tebal (bold)")}
                          title={tr("Tebal (bold)")}
                          className={cn("shrink-0 inline-flex items-center justify-center p-2.5 rounded-lg border-2 transition-colors", selectedLayer.bold ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-500/10 text-indigo-600 dark:text-indigo-300" : "border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:border-slate-300 dark:hover:border-slate-600")}
                        >
                          <Bold className="w-4 h-4 shrink-0" strokeWidth={2.5} />
                        </button>
                        <button
                          type="button"
                          onClick={() => updateLayer(selectedLayer.id, { italic: !selectedLayer.italic })}
                          aria-pressed={selectedLayer.italic}
                          aria-label={tr("Miring (italic)")}
                          title={tr("Miring (italic)")}
                          className={cn("shrink-0 inline-flex items-center justify-center p-2.5 rounded-lg border-2 transition-colors", selectedLayer.italic ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-500/10 text-indigo-600 dark:text-indigo-300" : "border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:border-slate-300 dark:hover:border-slate-600")}
                        >
                          <Italic className="w-4 h-4 shrink-0" strokeWidth={2.5} />
                        </button>
                        <div className="w-px h-6 bg-slate-200 dark:bg-slate-700 mx-0.5 shrink-0" />
                        {([
                          ["left", AlignLeft, tr("Rata kiri")],
                          ["center", AlignCenter, tr("Rata tengah")],
                          ["right", AlignRight, tr("Rata kanan")],
                        ] as const).map(([val, Icon, titleText]) => (
                          <button
                            key={val}
                            type="button"
                            onClick={() => updateLayer(selectedLayer.id, { align: val })}
                            aria-pressed={selectedLayer.align === val}
                            aria-label={titleText}
                            title={titleText}
                            className={cn("shrink-0 inline-flex items-center justify-center p-2.5 rounded-lg border-2 transition-colors", selectedLayer.align === val ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-500/10 text-indigo-600 dark:text-indigo-300" : "border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:border-slate-300 dark:hover:border-slate-600")}
                          >
                            <Icon className="w-4 h-4 shrink-0" strokeWidth={2.5} />
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <div className="flex justify-between mb-1"><Label>{tr("Posisi X")}</Label><span className="text-xs text-slate-400 dark:text-slate-500">{selectedLayer.xPct.toFixed(0)}%</span></div>
                      <GamatoSlider min={0} max={100} value={selectedLayer.xPct} onChange={(v) => updateLayer(selectedLayer.id, { xPct: v }, { continuous: true })} aria-label={tr("Posisi X")} />
                    </div>
                    <div>
                      <div className="flex justify-between mb-1"><Label>{tr("Posisi Y")}</Label><span className="text-xs text-slate-400 dark:text-slate-500">{selectedLayer.yPct.toFixed(0)}%</span></div>
                      <GamatoSlider min={0} max={100} value={selectedLayer.yPct} onChange={(v) => updateLayer(selectedLayer.id, { yPct: v }, { continuous: true })} aria-label={tr("Posisi Y")} />
                    </div>
                  </div>
                </div>
              )}

              {selectedLayer && selectedLayer.kind === "image" && (
                <div className="border-t border-slate-100 dark:border-slate-800 pt-4 space-y-3">
                  <Input label={tr("Nama Lapisan")} value={selectedLayer.name} onChange={e => updateLayer(selectedLayer.id, { name: e.target.value }, { continuous: true })} />
                  <SignaturePad
                    key={selectedLayer.id}
                    value={selectedLayer.src || null}
                    onChange={(dataUrl) => updateLayer(selectedLayer.id, { src: dataUrl || "" })}
                    label={tr("Tanda Tangan / Stempel")}
                    hint={tr("Gambar manual atau upload foto/scan. Seret langsung di pratinjau kanan untuk mengatur posisi.")}
                  />
                  <div>
                    <div className="flex justify-between mb-1"><Label>{tr("Ukuran")}</Label><span className="text-xs text-slate-400 dark:text-slate-500">{selectedLayer.widthPct.toFixed(0)}%</span></div>
                    <GamatoSlider min={5} max={60} value={selectedLayer.widthPct} onChange={(v) => updateLayer(selectedLayer.id, { widthPct: v }, { continuous: true })} aria-label={tr("Ukuran tanda tangan")} />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <div className="flex justify-between mb-1"><Label>{tr("Posisi X")}</Label><span className="text-xs text-slate-400 dark:text-slate-500">{selectedLayer.xPct.toFixed(0)}%</span></div>
                      <GamatoSlider min={0} max={100} value={selectedLayer.xPct} onChange={(v) => updateLayer(selectedLayer.id, { xPct: v }, { continuous: true })} aria-label={tr("Posisi X")} />
                    </div>
                    <div>
                      <div className="flex justify-between mb-1"><Label>{tr("Posisi Y")}</Label><span className="text-xs text-slate-400 dark:text-slate-500">{selectedLayer.yPct.toFixed(0)}%</span></div>
                      <GamatoSlider min={0} max={100} value={selectedLayer.yPct} onChange={(v) => updateLayer(selectedLayer.id, { yPct: v }, { continuous: true })} aria-label={tr("Posisi Y")} />
                    </div>
                  </div>
                </div>
              )}
              <NextTabHint tabs={TABS} active={tab} onChange={setTab} />
            </PanelCard>
          )}

          {tab === "penerima" && (
            <PanelCard title={tr("Daftar Penerima")} subtitle={tr("Satu sertifikat akan dibuat untuk setiap nama pada daftar")}>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setRecipientMode("manual")}
                  className={cn(
                    "flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-sm font-semibold border-2 transition-all",
                    recipientMode === "manual" ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300" : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600"
                  )}
                >
                  <PenLine className="w-3.5 h-3.5" /> {tr("Tulis Manual")}
                </button>
                <button
                  type="button"
                  onClick={() => setRecipientMode("csv")}
                  className={cn(
                    "flex items-center justify-center gap-1.5 py-2.5 rounded-xl text-sm font-semibold border-2 transition-all",
                    recipientMode === "csv" ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300" : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600"
                  )}
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" /> {tr("Upload CSV")}
                </button>
              </div>

              {recipientMode === "manual" ? (
                <Textarea
                  rows={6}
                  value={recipientsText}
                  onChange={e => setRecipientsText(e.target.value)}
                  placeholder={tr("Budi Santoso\nSiti Aminah\nAhmad Fauzi\n...")}
                />
              ) : (
                <div className="space-y-3">
                  <button
                    type="button"
                    onClick={downloadCsvTemplate}
                    className="w-full flex items-center justify-center gap-2 text-xs font-semibold text-indigo-600 dark:text-indigo-400 bg-indigo-50 dark:bg-indigo-500/10 hover:bg-indigo-100 dark:hover:bg-indigo-500/20 rounded-xl py-2.5 transition-colors"
                  >
                    <FileDown className="w-3.5 h-3.5" /> {tr("Unduh Template CSV")}
                  </button>

                  <label className="flex items-center justify-center border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-xl p-4 cursor-pointer hover:border-indigo-400 hover:bg-indigo-50/40 dark:hover:bg-indigo-500/5 transition-all">
                    {csvFile ? (
                      <div className="flex items-center gap-3 w-full">
                        <FileSpreadsheet className="w-6 h-6 text-indigo-500 shrink-0" />
                        <span className="flex-1 text-sm text-slate-600 dark:text-slate-300 font-medium truncate">{csvFile.name}</span>
                        <button type="button" onClick={e => { e.preventDefault(); setCsvFile(null); }} className="text-sm text-red-500 font-semibold hover:text-red-700 shrink-0">{tr("Hapus")}</button>
                      </div>
                    ) : (
                      <div className="text-center">
                        <div className="flex justify-center mb-1.5 text-slate-400 dark:text-slate-500"><Upload className="w-6 h-6" /></div>
                        <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">{tr("Upload File")} <span className="text-indigo-600 dark:text-indigo-400">{tr(".CSV")}</span></p>
                        <p className="text-xs text-slate-400 dark:text-slate-500 mt-0.5">{tr("Kolom wajib: nama. Kolom lain jadi placeholder tambahan.")}</p>
                      </div>
                    )}
                    <input type="file" accept=".csv,text/csv" className="hidden" onChange={e => setCsvFile(e.target.files?.[0] ?? null)} />
                  </label>

                  {csvError && (
                    <p className="flex items-start gap-1.5 text-xs text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-500/10 border border-red-200 dark:border-red-500/30 rounded-xl px-3 py-2">
                      <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" /> {csvError}
                    </p>
                  )}
                  {csvExtraColumns.length > 0 && (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {tr("Placeholder tambahan dari CSV:")} {csvExtraColumns.map(col => <code key={col} className="bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 rounded px-1 mr-1">{`{${col}}`}</code>)}
                      {tr("— bisa dipakai di lapisan teks manapun.")}
                    </p>
                  )}
                </div>
              )}

              <div className="flex items-center gap-1.5 text-xs text-slate-400 dark:text-slate-500 mt-2">
                <Users className="w-3.5 h-3.5" />
                <span>{tr("{0} nama siap dicetak", recipients.length)}</span>
              </div>
              <NextTabHint tabs={TABS} active={tab} onChange={setTab} />
            </PanelCard>
          )}

          {tab === "file" && (
            <PanelCard title={tr("Ekspor & Nama File")} subtitle={tr("Kualitas gambar dan penamaan file hasil unduhan")}>
              <ExportQuality value={exportScale} onChange={setExportScale} baseWidth={resolveCanvasSize(templateImg).w} baseHeight={resolveCanvasSize(templateImg).h} />
              <p className="text-xs font-semibold text-slate-700 dark:text-slate-200 pt-1">{tr("Nama file (unduhan ZIP/PDF semua penerima)")}</p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setFileNameMode("recipient")}
                  className={cn(
                    "py-2.5 rounded-xl text-xs font-semibold border-2 transition-all",
                    fileNameMode === "recipient" ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300" : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600"
                  )}
                >
                  {tr("Sesuai Nama Penerima")}
                </button>
                <button
                  type="button"
                  onClick={() => setFileNameMode("system")}
                  className={cn(
                    "py-2.5 rounded-xl text-xs font-semibold border-2 transition-all",
                    fileNameMode === "system" ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300" : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600"
                  )}
                >
                  {tr("Default Sistem")}
                </button>
              </div>
              <p className="text-xs text-slate-400 dark:text-slate-500 mt-2">
                {tr("Contoh nama file:")} <code className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 rounded px-1">
                  {fileNameMode === "recipient" ? (sanitizeFileName(recipients[0]?.nama || "budi-santoso") || "budi-santoso") : "sertifikat-001"}{tr(".png")}
                </code>
              </p>
              <NextTabHint tabs={TABS} active={tab} onChange={setTab} />
            </PanelCard>
          )}
        </div>

        {/* RIGHT: live preview + export */}
        <PreviewJumpFab targetId="sertifikat-preview" />
        <div id="sertifikat-preview" className="space-y-4 lg:sticky lg:top-20 scroll-mt-20 lg:max-h-[calc(100dvh-6rem)] lg:overflow-y-auto lg:pr-1 [scrollbar-width:thin]">
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold uppercase tracking-widest text-slate-400 dark:text-slate-500">{tr("Pratinjau Langsung")}</p>
            <span className="inline-flex items-center gap-1 text-[11px] text-slate-400 dark:text-slate-500"><Move className="w-3 h-3" />{tr("Seret untuk atur posisi")}</span>
          </div>

          <div
            ref={previewWrapRef}
            onPointerMove={onPointerMovePreview}
            onPointerUp={onPointerUpPreview}
            className="relative rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-700 shadow-sm select-none touch-none"
          >
            <canvas ref={canvasRef} className="w-full h-auto block" />
            {layers.map(layer => (
              <div
                key={layer.id}
                onPointerDown={(e) => onPointerDownLayer(e, layer.id)}
                style={
                  layer.kind === "image"
                    ? { position: "absolute", left: `${layer.xPct}%`, top: `${layer.yPct}%`, width: `${layer.widthPct}%`, transform: "translate(-50%, -50%)" }
                    : { position: "absolute", left: `${layer.xPct}%`, top: `${layer.yPct}%`, transform: `translate(${layer.align === "left" ? "0" : layer.align === "right" ? "-100%" : "-50%"}, -50%)` }
                }
                className={cn(
                  "cursor-move rounded",
                  layer.kind === "image" ? "px-0 py-0" : "px-1.5 py-0.5",
                  selectedLayerId === layer.id ? "ring-2 ring-indigo-500" : "ring-1 ring-transparent hover:ring-indigo-300"
                )}
                title={layer.name}
              >
                {layer.kind === "image" ? (
                  layer.src ? (
                    <img src={layer.src} alt="" className="w-full h-auto block opacity-0 pointer-events-none" draggable={false} />
                  ) : (
                    <div className="w-full aspect-[3/1] border-2 border-dashed border-indigo-300 bg-indigo-50/40 pointer-events-none rounded" />
                  )
                ) : (
                  <span className="opacity-0">{layer.name}</span>
                )}
              </div>
            ))}
          </div>

          {info && <GamatoInlineAlert message={info} tone={msgStarts(info, "Gagal") || msgStarts(info, "Isi") ? "warning" : "success"} />}

          {progress && (
            <div className="text-xs text-slate-500 dark:text-slate-400">{tr("Memproses {0}/{1}…", progress.done, progress.total)}</div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <Btn onClick={downloadSingle} disabled={isGenerating} variant="secondary" className="gap-2">
              {isGenerating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
              {tr("Unduh Contoh")}
            </Btn>
            <Btn onClick={downloadZip} disabled={isGenerating || !recipients.length} className="gap-2">
              {isGenerating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Award className="w-4 h-4" />}
              {tr("Unduh Semua (ZIP)")}
            </Btn>
            <Btn onClick={downloadPdf} disabled={isGenerating || !recipients.length} variant="secondary" className="gap-2">
              {isGenerating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
              {tr("Unduh Semua (PDF)")}
            </Btn>
          </div>

          <div className="text-center"><SectionBadge>{tr("Diproses langsung di perangkatmu — bisa ratusan sertifikat sekaligus")}</SectionBadge></div>
        </div>
      </div>
    </div>
  );
}
