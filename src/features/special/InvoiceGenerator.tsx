import { safeMsg } from "@/lib/safety";
import { useEffect, useMemo, useRef, useState } from "react";
import { GamatoDesktopRecommended } from "@/components/ui/GamatoDesktopRecommended";
import { FileSpreadsheet, Download, Printer, Loader2, Plus, Trash2, Building2, ClipboardList, Users, Landmark, ListOrdered, Percent, PenLine } from "lucide-react";
import { PDFDocument } from "pdf-lib";
import { cn } from "@/utils/cn";
import { stampGamatoBranding } from "@/lib/pdfBranding";
import { sanitizeFileName, sanitizeNumberString } from "@/utils/sanitize";
import { downloadBlob } from "@/lib/file";
import { canvasToBlob } from "@/lib/canvas";
import { withExportScale, applyRenderScale } from "@/lib/businessDocCanvas";
import { PreviewJumpFab } from "@/components/ui/PreviewJumpFab";
import { ExportQuality, type ExportScale } from "@/components/ui/ExportQuality";
import { formatIDR } from "@/lib/utilityHelpers";
import { todayISODate, formatDateID } from "@/lib/dateFormat";
import { drawWrappedText, drawSolidLine, drawLogoFit, drawImageContain, roundRect, ensureFontReady, wrapText } from "@/lib/businessDocCanvas";
import { printCanvasImage } from "@/lib/printCanvas";
import { DEFAULT_FONT_FAMILY } from "@/lib/fontPresets";
import { useCustomFonts } from "@/hooks/useCustomFonts";
import { FontPicker } from "@/components/ui/FontPicker";
import { Label, Input, Textarea, Select, Btn, SectionBadge } from "@/components/ui/primitives";
import { GamatoColorPicker } from "@/components/ui/GamatoColorPicker";
import { MoneyInput } from "@/components/ui/MoneyInput";
import { PanelCard } from "@/components/ui/PanelCard";
import { LogoUpload } from "@/components/ui/LogoUpload";
import { SignaturePad } from "@/components/ui/SignaturePad";
import { useImageFromFile } from "@/hooks/useImageFromFile";
import { useImageFromDataUrl } from "@/hooks/useImageFromDataUrl";
import { useHistoryState, useDebouncedCommit } from "@/hooks/useHistoryState";
import { useAutosave, useDraft, useDraftFile } from "@/hooks/useAutosave";
import { mergeDraft, type DraftImage } from "@/lib/draftStorage";
import { AutosaveBar } from "@/components/ui/AutosaveBar";
import { UndoRedoBar } from "@/components/ui/UndoRedoBar";
import { GamatoInlineAlert } from "@/components/ui/GamatoInlineAlert";
import { SettingsTabBar, NextTabHint, type SettingsTabDef } from "@/components/ui/SettingsTabs";
import { tr } from "@/i18n";

const ACCENT_PRESETS = ["#4f46e5", "#0f766e", "#be123c", "#b45309", "#334155"];

type InvoiceItem = { id: string; desc: string; qty: string; price: string };

let itemCounter = 0;
const newItemId = () => tr("inv-item-{0}-{1}", Date.now(), itemCounter++);

function defaultItems(): InvoiceItem[] {
  return [
    { id: newItemId(), desc: tr("Jasa Desain Logo"), qty: "1", price: "1500000" },
    { id: newItemId(), desc: tr("Jasa Pengembangan Website"), qty: "1", price: "5000000" },
  ];
}

const W = 1240;
const MARGIN = 70;
const HEADER_H = 230;
const GAP_AFTER_HEADER = 36;
const INFO_H = 150;
const TABLE_HEADER_H = 46;
const ROW_H = 46;
const GAP_AFTER_TABLE = 34;
const TOTALS_ROW_H = 34;
const GAP_BEFORE_TOTAL_BOX = 8;
const TOTAL_BOX_H = 60;
const GAP_AFTER_TOTAL_BOX = 50;
const NOTES_LABEL_GAP = 22;
const NOTES_LINE_H = 20;
const NOTES_AFTER_GAP = 20;
const THANKYOU_GAP = 20;
const BOTTOM_MARGIN = 44;

// ── Signature block offsets (all measured from the top of the block) ──
const SIG_LABEL_Y = 24;
const SIG_IMG_TOP_Y = 38;
const SIG_IMG_H = 56;
const SIG_LINE_Y = 108;
const SIG_NAME_Y = 134;
const SIG_TITLE_Y = 154;
const SIG_BASE_H = 150;
const SIG_TITLE_EXTRA_H = 20;

type InvoiceData = {
  companyName: string;
  companyAddress: string;
  companyPhone: string;
  companyEmail: string;
  invoiceNo: string;
  invoiceDate: string;
  dueDate: string;
  status: "lunas" | "belum" | "";
  clientName: string;
  clientAddress: string;
  clientPhone: string;
  bankName: string;
  bankAccount: string;
  bankHolder: string;
  items: InvoiceItem[];
  discountPct: string;
  taxPct: string;
  notes: string;
  accentColor: string;
  fontFamily: string;
  signatureImage: string | null;
  signerName: string;
  signerTitle: string;
};

type TabId = "perusahaan" | "detail" | "klien" | "bank" | "item" | "diskon" | "ttd";

const TABS: SettingsTabDef<TabId>[] = [
  { id: "perusahaan", label: tr("Identitas Perusahaan"), icon: <Building2 className="w-3.5 h-3.5" /> },
  { id: "detail", label: tr("Detail Invoice"), icon: <ClipboardList className="w-3.5 h-3.5" /> },
  { id: "klien", label: tr("Ditagihkan Kepada"), icon: <Users className="w-3.5 h-3.5" /> },
  { id: "bank", label: tr("Info Pembayaran"), icon: <Landmark className="w-3.5 h-3.5" /> },
  { id: "item", label: tr("Item / Layanan"), icon: <ListOrdered className="w-3.5 h-3.5" /> },
  { id: "diskon", label: tr("Diskon & Catatan"), icon: <Percent className="w-3.5 h-3.5" /> },
  { id: "ttd", label: tr("Tanda Tangan"), icon: <PenLine className="w-3.5 h-3.5" /> },
];

function computeTotals(items: InvoiceItem[], discountPct: number, taxPct: number) {
  const subtotal = items.reduce((sum, it) => sum + (parseFloat(it.qty) || 0) * (parseFloat(sanitizeNumberString(it.price)) || 0), 0);
  const discountAmount = subtotal * (discountPct / 100);
  const afterDiscount = subtotal - discountAmount;
  const taxAmount = afterDiscount * (taxPct / 100);
  const total = afterDiscount + taxAmount;
  return { subtotal, discountAmount, taxAmount, total };
}

function estimateLineCount(text: string, charsPerLine = 100): number {
  if (!text.trim()) return 0;
  return Math.max(1, Math.ceil(text.length / charsPerLine));
}

function renderInvoiceToCanvas(canvas: HTMLCanvasElement, logoImg: HTMLImageElement | null, signatureImg: HTMLImageElement | null, data: InvoiceData) {
  const contentX = MARGIN;
  const contentRight = W - MARGIN;
  const contentWidth = contentRight - contentX;

  const discountPct = parseFloat(sanitizeNumberString(data.discountPct || "0")) || 0;
  const taxPct = parseFloat(sanitizeNumberString(data.taxPct || "0")) || 0;
  const { subtotal, discountAmount, taxAmount, total } = computeTotals(data.items, discountPct, taxPct);
  const totalsRows = 1 + (discountPct > 0 ? 1 : 0) + (taxPct > 0 ? 1 : 0);

  const items: InvoiceItem[] = data.items.length ? data.items : [{ id: "placeholder", desc: tr("Belum ada item"), qty: "0", price: "0" }];
  const hasNotes = !!data.notes.trim();
  const notesLines = Math.min(estimateLineCount(data.notes), 3);
  const hasSignature = !!(data.signatureImage || data.signerName.trim() || data.signerTitle.trim());
  const signatureBlockH = hasSignature ? SIG_BASE_H + (data.signerTitle.trim() ? SIG_TITLE_EXTRA_H : 0) : 0;

  // ── Layout pass: compute every Y coordinate once, up front ──────────────
  const yHeaderTop = 60;
  const yDivider1 = yHeaderTop + HEADER_H;
  const yInfoTop = yDivider1 + GAP_AFTER_HEADER;
  const yTableTop = yInfoTop + INFO_H;
  const yTableHeaderBottom = yTableTop + TABLE_HEADER_H;
  const yItemsBottom = yTableHeaderBottom + items.length * ROW_H;
  const yDivider2 = yItemsBottom;
  const yTotalsTop = yDivider2 + GAP_AFTER_TABLE;
  const yTotalBoxTop = yTotalsTop + totalsRows * TOTALS_ROW_H + GAP_BEFORE_TOTAL_BOX;
  const yAfterTotalBox = yTotalBoxTop + TOTAL_BOX_H + GAP_AFTER_TOTAL_BOX;
  const yNotesLabel = yAfterTotalBox;
  const yNotesBodyTop = yNotesLabel + (hasNotes ? NOTES_LABEL_GAP : 0);
  const yAfterNotes = hasNotes ? yNotesBodyTop + notesLines * NOTES_LINE_H + NOTES_AFTER_GAP : yNotesLabel;
  const ySignatureTop = yAfterNotes;
  const yThankYou = ySignatureTop + signatureBlockH + THANKYOU_GAP;
  const H = yThankYou + BOTTOM_MARGIN;

  canvas.width = W;
  canvas.height = Math.round(H);
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  applyRenderScale(canvas, ctx);

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, W, H);
  ctx.textBaseline = "alphabetic";

  // ── Header ──
  const logoBoxW = 130;
  const logoBoxH = 90;
  const textX = logoImg ? contentX + logoBoxW + 22 : contentX;
  if (logoImg) drawLogoFit(ctx, logoImg, contentX, yHeaderTop, logoBoxW, logoBoxH);

  ctx.textAlign = "left";
  ctx.fillStyle = "#0f172a";
  ctx.font = `700 24px '${data.fontFamily}', sans-serif`;
  ctx.fillText(data.companyName || tr("Nama Perusahaan"), textX, yHeaderTop + 22);
  ctx.font = `400 14px '${data.fontFamily}', sans-serif`;
  ctx.fillStyle = "#64748b";
  const compAddrMaxW = contentRight - 360 - textX;
  const compY = drawWrappedText(ctx, data.companyAddress, textX, yHeaderTop + 46, compAddrMaxW, 19, 2);
  const contactLine = [data.companyPhone, data.companyEmail].filter(Boolean).join(" · ");
  if (contactLine) ctx.fillText(contactLine, textX, compY);

  ctx.textAlign = "right";
  ctx.font = `700 38px '${data.fontFamily}', sans-serif`;
  ctx.fillStyle = data.accentColor;
  ctx.fillText("INVOICE", contentRight, yHeaderTop + 30);

  ctx.font = `400 14px '${data.fontFamily}', sans-serif`;
  ctx.fillStyle = "#64748b";
  ctx.fillText(`No. ${data.invoiceNo || "-"}`, contentRight, yHeaderTop + 58);
  ctx.fillText(tr("Tanggal: {0}", formatDateID(data.invoiceDate) || "-"), contentRight, yHeaderTop + 78);
  ctx.fillText(tr("Jatuh Tempo: {0}", formatDateID(data.dueDate) || "-"), contentRight, yHeaderTop + 98);

  if (data.status) {
    const label = data.status === "lunas" ? tr("LUNAS") : tr("BELUM LUNAS");
    const badgeColor = data.status === "lunas" ? "#16a34a" : "#dc2626";
    ctx.font = `700 14px '${data.fontFamily}', sans-serif`;
    const badgeW = ctx.measureText(label).width + 30;
    const badgeX = contentRight - badgeW;
    const badgeY = yHeaderTop + 112;
    ctx.strokeStyle = badgeColor;
    ctx.lineWidth = 1.5;
    roundRect(ctx, badgeX, badgeY, badgeW, 30, 15);
    ctx.stroke();
    ctx.fillStyle = badgeColor;
    ctx.textAlign = "center";
    ctx.fillText(label, badgeX + badgeW / 2, badgeY + 20);
  }

  drawSolidLine(ctx, contentX, yDivider1, contentRight, "#e2e8f0", 1.5);

  // ── Bill-to / payment info ──
  const colW = contentWidth / 2 - 20;
  ctx.textAlign = "left";
  ctx.font = `700 13px '${data.fontFamily}', sans-serif`;
  ctx.fillStyle = data.accentColor;
  ctx.fillText("DITAGIHKAN KEPADA", contentX, yInfoTop);
  ctx.font = `700 19px '${data.fontFamily}', sans-serif`;
  ctx.fillStyle = "#0f172a";
  ctx.fillText(data.clientName || "-", contentX, yInfoTop + 26);
  ctx.font = `400 15px '${data.fontFamily}', sans-serif`;
  ctx.fillStyle = "#64748b";
  const clientY = drawWrappedText(ctx, data.clientAddress, contentX, yInfoTop + 48, colW, 20, 2);
  if (data.clientPhone) ctx.fillText(data.clientPhone, contentX, clientY);

  const col2X = contentX + colW + 40;
  if (data.bankName || data.bankAccount) {
    ctx.font = `700 13px '${data.fontFamily}', sans-serif`;
    ctx.fillStyle = data.accentColor;
    ctx.fillText("INFO PEMBAYARAN", col2X, yInfoTop);
    ctx.font = `600 17px '${data.fontFamily}', sans-serif`;
    ctx.fillStyle = "#0f172a";
    ctx.fillText(data.bankName || "-", col2X, yInfoTop + 26);
    ctx.font = `400 15px '${data.fontFamily}', sans-serif`;
    ctx.fillStyle = "#64748b";
    ctx.fillText(data.bankAccount || "-", col2X, yInfoTop + 48);
    if (data.bankHolder) ctx.fillText(`a.n. ${data.bankHolder}`, col2X, yInfoTop + 68);
  }

  // ── Items table ──
  const colDescX = contentX + 50;
  const colQtyCenterX = contentRight - 290;
  const colPriceRightX = contentRight - 150;
  const descColWidth = colQtyCenterX - 40 - colDescX - 16;

  ctx.fillStyle = "#f1f5f9";
  ctx.fillRect(contentX, yTableTop, contentWidth, TABLE_HEADER_H);
  ctx.font = `700 13px '${data.fontFamily}', sans-serif`;
  ctx.fillStyle = "#475569";
  ctx.textAlign = "left";
  ctx.fillText("NO", contentX + 14, yTableTop + 29);
  ctx.fillText("DESKRIPSI", colDescX, yTableTop + 29);
  ctx.textAlign = "center";
  ctx.fillText("QTY", colQtyCenterX, yTableTop + 29);
  ctx.textAlign = "right";
  ctx.fillText("HARGA SATUAN", colPriceRightX, yTableTop + 29);
  ctx.fillText("SUBTOTAL", contentRight, yTableTop + 29);

  items.forEach((item, idx) => {
    const rowY = yTableHeaderBottom + idx * ROW_H;
    if (idx % 2 === 1) {
      ctx.fillStyle = "#f8fafc";
      ctx.fillRect(contentX, rowY, contentWidth, ROW_H);
    }
    const qty = parseFloat(item.qty) || 0;
    const price = parseFloat(sanitizeNumberString(item.price)) || 0;
    const rowSubtotal = qty * price;
    const baseline = rowY + 29;

    ctx.font = `400 15px '${data.fontFamily}', sans-serif`;
    ctx.fillStyle = "#0f172a";
    ctx.textAlign = "left";
    ctx.fillText(String(idx + 1), contentX + 14, baseline);

    const descLines = wrapText(ctx, item.desc || "-", descColWidth);
    ctx.fillText(descLines[0] + (descLines.length > 1 ? "…" : ""), colDescX, baseline);

    ctx.textAlign = "center";
    ctx.fillText(String(qty), colQtyCenterX, baseline);
    ctx.textAlign = "right";
    ctx.fillText(formatIDR(price), colPriceRightX, baseline);
    ctx.font = `600 15px '${data.fontFamily}', sans-serif`;
    ctx.fillText(formatIDR(rowSubtotal), contentRight, baseline);
  });

  drawSolidLine(ctx, contentX, yDivider2, contentRight, "#e2e8f0", 1.5);

  // ── Totals ──
  const totalsBoxW = 380;
  const totalsX = contentRight - totalsBoxW;
  let ty = yTotalsTop;

  const totalsLine = (label: string, value: string, bold = false) => {
    ctx.textAlign = "left";
    ctx.font = `${bold ? "700" : "400"} 15px '${data.fontFamily}', sans-serif`;
    ctx.fillStyle = bold ? "#0f172a" : "#64748b";
    ctx.fillText(label, totalsX, ty);
    ctx.textAlign = "right";
    ctx.font = `${bold ? "700" : "600"} 15px '${data.fontFamily}', sans-serif`;
    ctx.fillStyle = "#0f172a";
    ctx.fillText(value, contentRight, ty);
    ty += TOTALS_ROW_H;
  };

  totalsLine(tr("Subtotal"), formatIDR(subtotal));
  if (discountPct > 0) totalsLine(tr("Diskon ({0}%)", discountPct), `- ${formatIDR(discountAmount)}`);
  if (taxPct > 0) totalsLine(tr("Pajak / PPN ({0}%)", taxPct), formatIDR(taxAmount));

  ctx.fillStyle = data.accentColor;
  roundRect(ctx, totalsX, yTotalBoxTop, totalsBoxW, TOTAL_BOX_H, 12);
  ctx.fill();
  ctx.textAlign = "left";
  ctx.font = `700 16px '${data.fontFamily}', sans-serif`;
  ctx.fillStyle = "#ffffff";
  ctx.fillText("TOTAL", totalsX + 22, yTotalBoxTop + 37);
  ctx.textAlign = "right";
  ctx.font = `700 24px '${data.fontFamily}', sans-serif`;
  ctx.fillText(formatIDR(total), contentRight - 22, yTotalBoxTop + 39);

  // ── Notes ──
  if (hasNotes) {
    ctx.textAlign = "left";
    ctx.font = `700 13px '${data.fontFamily}', sans-serif`;
    ctx.fillStyle = "#64748b";
    ctx.fillText("CATATAN", contentX, yNotesLabel);
    ctx.font = `400 14px '${data.fontFamily}', sans-serif`;
    ctx.fillStyle = "#475569";
    drawWrappedText(ctx, data.notes, contentX, yNotesBodyTop, contentWidth, NOTES_LINE_H, 3);
  }

  // ── Signature block (right-aligned, "Hormat kami," style) ──
  if (hasSignature) {
    const sigColW = 260;
    const sigCenterX = contentRight - sigColW / 2;
    ctx.textAlign = "center";
    ctx.font = `400 14px '${data.fontFamily}', sans-serif`;
    ctx.fillStyle = "#64748b";
    ctx.fillText(tr("Hormat kami,"), sigCenterX, ySignatureTop + SIG_LABEL_Y);

    if (signatureImg) {
      drawImageContain(ctx, signatureImg, sigCenterX - sigColW / 2, ySignatureTop + SIG_IMG_TOP_Y, sigColW, SIG_IMG_H);
    }

    drawSolidLine(ctx, sigCenterX - 90, ySignatureTop + SIG_LINE_Y, sigCenterX + 90, "#94a3b8", 1.25);

    ctx.font = `700 16px '${data.fontFamily}', sans-serif`;
    ctx.fillStyle = "#0f172a";
    ctx.fillText(data.signerName || "( __________________ )", sigCenterX, ySignatureTop + SIG_NAME_Y);

    if (data.signerTitle.trim()) {
      ctx.font = `400 13px '${data.fontFamily}', sans-serif`;
      ctx.fillStyle = "#64748b";
      ctx.fillText(data.signerTitle, sigCenterX, ySignatureTop + SIG_TITLE_Y);
    }
  }

  ctx.textAlign = "center";
  ctx.font = `italic 400 14px '${data.fontFamily}', sans-serif`;
  ctx.fillStyle = "#94a3b8";
  ctx.fillText(tr("Terima kasih atas kepercayaan Anda."), W / 2, yThankYou);
}

const DRAFT_KEY = "gamato.draft.invoice";

export function InvoiceGenerator() {
  // Semua field invoice (kop, klien, item, pembayaran, tanda tangan) punya
  // riwayat Undo/Redo. Tambah/hapus item, ganti status, dan pilih warna
  // langsung commit; mengetik teks digabung jadi satu langkah setelah jeda.
  const draft = useDraft<InvoiceData, { logo: DraftImage | null }>(DRAFT_KEY);
  const [logoFile, setLogoFile, logoDraft] = useDraftFile(draft?.extra?.logo);
  const history = useHistoryState<InvoiceData>(() => mergeDraft<InvoiceData>({
    companyName: tr("Nama Usaha / Perusahaan"),
    companyAddress: tr("Jl. Contoh Alamat No. 123, Kota"),
    companyPhone: "0812-3456-7890",
    companyEmail: "halo@usaha.com",
    invoiceNo: `INV-${new Date().getFullYear()}${String(new Date().getMonth() + 1).padStart(2, "0")}-001`,
    invoiceDate: todayISODate(),
    dueDate: todayISODate(),
    status: "belum",
    clientName: "",
    clientAddress: "",
    clientPhone: "",
    bankName: "",
    bankAccount: "",
    bankHolder: "",
    items: defaultItems(),
    discountPct: "0",
    taxPct: "11",
    notes: tr("Pembayaran dapat dilakukan melalui transfer bank sesuai info pembayaran di atas."),
    accentColor: ACCENT_PRESETS[0],
    fontFamily: DEFAULT_FONT_FAMILY,
    signatureImage: null,
    signerName: "",
    signerTitle: "",
  }, draft?.data));
  const data = history.state;
  const draftExtra = useMemo(() => ({ logo: logoDraft }), [logoDraft]);
  const autosave = useAutosave({ key: DRAFT_KEY, value: data, extra: draftExtra, restored: !!draft });
  const { schedule: scheduleCommit } = useDebouncedCommit(history.commit, 600);
  const updateField = <K extends keyof InvoiceData>(key: K, value: InvoiceData[K], opts?: { continuous?: boolean }) => {
    history.set((prev) => ({ ...prev, [key]: value }), { commit: !opts?.continuous });
    if (opts?.continuous) scheduleCommit();
  };
  const updateItem = (id: string, patch: Partial<InvoiceItem>, opts?: { continuous?: boolean }) => {
    history.set((prev) => ({ ...prev, items: prev.items.map((it) => (it.id === id ? { ...it, ...patch } : it)) }), { commit: !opts?.continuous });
    if (opts?.continuous) scheduleCommit();
  };
  const addItem = () => history.set((prev) => ({ ...prev, items: [...prev.items, { id: newItemId(), desc: tr("Item baru"), qty: "1", price: "0" }] }));
  const removeItem = (id: string) => history.set((prev) => ({ ...prev, items: prev.items.filter((it) => it.id !== id) }));

  const [isGenerating, setIsGenerating] = useState(false);
  const [exportScale, setExportScale] = useState<ExportScale>(2);
  const [info, setInfo] = useState<string | null>(null);
  const [tab, setTab] = useState<TabId>("perusahaan");
  const { customFonts, isFontLoading, fontError, addCustomFont, removeCustomFont } = useCustomFonts();
  const handleRemoveCustomFont = (id: string) => {
    removeCustomFont(id, (fallback) => {
      if (data.fontFamily === id) updateField("fontFamily", fallback);
    });
  };

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const logoImg = useImageFromFile(logoFile);
  const signatureImg = useImageFromDataUrl(data.signatureImage);

  const totals = useMemo(
    () => computeTotals(data.items, parseFloat(sanitizeNumberString(data.discountPct || "0")) || 0, parseFloat(sanitizeNumberString(data.taxPct || "0")) || 0),
    [data.items, data.discountPct, data.taxPct]
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      await ensureFontReady(data.fontFamily);
      if (cancelled) return;
      const canvas = canvasRef.current;
      if (!canvas) return;
      renderInvoiceToCanvas(canvas, logoImg, signatureImg, data);
    })();
    return () => {
      cancelled = true;
    };
  }, [data, logoImg, signatureImg]);

  const downloadPng = async () => {
    setInfo(null);
    setIsGenerating(true);
    try {
      const preview = canvasRef.current;
      if (!preview) return;
      const canvas = document.createElement("canvas");
      withExportScale(exportScale, () => renderInvoiceToCanvas(canvas, logoImg, signatureImg, data));
      const blob = await canvasToBlob(canvas);
      downloadBlob(blob, `${sanitizeFileName(data.invoiceNo) || "invoice"}.png`);
      setInfo(tr("Invoice berhasil diunduh sebagai PNG."));
    } catch (err: any) {
      setInfo(safeMsg(err) || tr("Gagal membuat invoice."));
    } finally {
      setIsGenerating(false);
    }
  };

  const downloadPdf = async () => {
    setInfo(null);
    setIsGenerating(true);
    try {
      const preview = canvasRef.current;
      if (!preview) return;
      const canvas = document.createElement("canvas");
      withExportScale(exportScale, () => renderInvoiceToCanvas(canvas, logoImg, signatureImg, data));
      const blob = await canvasToBlob(canvas);
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const pdfDoc = await PDFDocument.create();
      const img = await pdfDoc.embedPng(bytes);
      const pageW = img.width / exportScale;
      const pageH = img.height / exportScale;
      const page = pdfDoc.addPage([pageW, pageH]);
      page.drawImage(img, { x: 0, y: 0, width: pageW, height: pageH });
      await stampGamatoBranding(pdfDoc);
      const pdfBytes = await pdfDoc.save();
      downloadBlob(new Blob([pdfBytes as BlobPart], { type: "application/pdf" }), `${sanitizeFileName(data.invoiceNo) || "invoice"}.pdf`);
      setInfo(tr("Invoice berhasil diunduh sebagai PDF."));
    } catch (err: any) {
      setInfo(safeMsg(err) || tr("Gagal membuat PDF."));
    } finally {
      setIsGenerating(false);
    }
  };

  const printNow = () => {
    setInfo(null);
    try {
      const canvas = canvasRef.current;
      if (!canvas) return;
      printCanvasImage(canvas, { title: tr("Invoice {0}", data.invoiceNo) });
    } catch (err: any) {
      setInfo(safeMsg(err) || tr("Gagal membuka dialog cetak."));
    }
  };

  return (
    <div className="grid lg:grid-cols-[400px_1fr] gap-6 items-start">
      <AutosaveBar autosave={autosave} what="invoice" className="lg:col-span-full" />
      <GamatoDesktopRecommended toolName="Invoice" className="lg:col-span-full" />
      <div className="space-y-5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-widest text-slate-400 dark:text-slate-500">{tr("Editor Invoice")}</span>
          <UndoRedoBar canUndo={history.canUndo} canRedo={history.canRedo} onUndo={history.undo} onRedo={history.redo} />
        </div>

        <SettingsTabBar tabs={TABS} active={tab} onChange={setTab} />

        {tab === "perusahaan" && (
          <PanelCard title={tr("Identitas Perusahaan")} subtitle={tr("Tampil di kop invoice")}>
            <div className="space-y-3">
              <LogoUpload file={logoFile} onChange={setLogoFile} />
              <Input label={tr("Nama Perusahaan / Usaha")} value={data.companyName} onChange={(e) => updateField("companyName", e.target.value, { continuous: true })} />
              <Textarea label={tr("Alamat")} rows={2} value={data.companyAddress} onChange={(e) => updateField("companyAddress", e.target.value, { continuous: true })} />
              <div className="grid grid-cols-2 gap-3">
                <Input label={tr("Telepon")} value={data.companyPhone} onChange={(e) => updateField("companyPhone", e.target.value, { continuous: true })} />
                <Input label={tr("Email")} value={data.companyEmail} onChange={(e) => updateField("companyEmail", e.target.value, { continuous: true })} />
              </div>
              <FontPicker
                value={data.fontFamily}
                onChange={(family) => updateField("fontFamily", family)}
                customFonts={customFonts}
                isFontLoading={isFontLoading}
                fontError={fontError}
                onUpload={addCustomFont}
                onRemoveCustomFont={handleRemoveCustomFont}
              />
              <div>
                <Label>{tr("Warna Aksen")}</Label>
                <div className="flex flex-wrap items-center gap-2 mt-1.5">
                  {ACCENT_PRESETS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => updateField("accentColor", c)}
                      style={{ backgroundColor: c }}
                      className={cn("shrink-0 w-8 h-8 rounded-lg border-2 transition-transform", data.accentColor === c ? "border-slate-900 dark:border-white scale-110" : "border-transparent")}
                      title={c}
                    />
                  ))}
                  <GamatoColorPicker value={data.accentColor} onChange={(hex) => updateField("accentColor", hex, { continuous: true })} className="shrink-0" />
                </div>
              </div>
            </div>
            <NextTabHint tabs={TABS} active={tab} onChange={setTab} />
          </PanelCard>
        )}

        {tab === "detail" && (
          <PanelCard title={tr("Detail Invoice")} subtitle={tr("Nomor, tanggal, dan status pembayaran")}>
            <div className="space-y-3">
              <Input label={tr("No. Invoice")} value={data.invoiceNo} onChange={(e) => updateField("invoiceNo", e.target.value, { continuous: true })} />
              <div className="grid grid-cols-2 gap-3">
                <Input label={tr("Tanggal")} type="date" value={data.invoiceDate} onChange={(e) => updateField("invoiceDate", e.target.value)} />
                <Input label={tr("Jatuh Tempo")} type="date" value={data.dueDate} onChange={(e) => updateField("dueDate", e.target.value)} />
              </div>
              <Select label={tr("Status Pembayaran")} value={data.status} onChange={(e) => updateField("status", e.target.value as InvoiceData["status"])}>
                <option value="">{tr("Tanpa status")}</option>
                <option value="belum">{tr("Belum Lunas")}</option>
                <option value="lunas">{tr("Lunas")}</option>
              </Select>
            </div>
            <NextTabHint tabs={TABS} active={tab} onChange={setTab} />
          </PanelCard>
        )}

        {tab === "klien" && (
          <PanelCard title={tr("Ditagihkan Kepada")} subtitle={tr("Data klien / pelanggan")}>
            <div className="space-y-3">
              <Input label={tr("Nama Klien")} value={data.clientName} onChange={(e) => updateField("clientName", e.target.value, { continuous: true })} placeholder={tr("PT Contoh Sejahtera")} />
              <Textarea label={tr("Alamat")} rows={2} value={data.clientAddress} onChange={(e) => updateField("clientAddress", e.target.value, { continuous: true })} />
              <Input label={tr("Telepon")} value={data.clientPhone} onChange={(e) => updateField("clientPhone", e.target.value, { continuous: true })} />
            </div>
            <NextTabHint tabs={TABS} active={tab} onChange={setTab} />
          </PanelCard>
        )}

        {tab === "bank" && (
          <PanelCard title={tr("Info Pembayaran")} subtitle={tr("Opsional — kosongkan bila tidak perlu ditampilkan")}>
            <div className="space-y-3">
              <Input label={tr("Nama Bank")} value={data.bankName} onChange={(e) => updateField("bankName", e.target.value, { continuous: true })} placeholder={tr("Bank Central Asia")} />
              <Input label={tr("No. Rekening")} value={data.bankAccount} onChange={(e) => updateField("bankAccount", e.target.value, { continuous: true })} placeholder="1234567890" />
              <Input label={tr("Atas Nama")} value={data.bankHolder} onChange={(e) => updateField("bankHolder", e.target.value, { continuous: true })} />
            </div>
            <NextTabHint tabs={TABS} active={tab} onChange={setTab} />
          </PanelCard>
        )}

        {tab === "item" && (
          <PanelCard title={tr("Item / Layanan")} subtitle={tr("Tambah baris sebanyak yang dibutuhkan")}>
            <div className="space-y-3">
              {data.items.map((item) => (
                <div key={item.id} className="border border-slate-200 dark:border-slate-700 rounded-xl p-3 space-y-2">
                  <div className="flex items-center gap-2">
                    <Input value={item.desc} onChange={(e) => updateItem(item.id, { desc: e.target.value }, { continuous: true })} placeholder={tr("Deskripsi item")} className="flex-1" />
                    <button type="button" onClick={() => removeItem(item.id)} className="p-2 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-500/10 shrink-0">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <MoneyInput label={tr("Qty")} value={item.qty} onChange={(v) => updateItem(item.id, { qty: v }, { continuous: true })} placeholder="1" />
                    <MoneyInput label={tr("Harga Satuan (Rp)")} value={item.price} onChange={(v) => updateItem(item.id, { price: v }, { continuous: true })} placeholder="0" prefix={tr("Rp")} />
                  </div>
                </div>
              ))}
              <Btn onClick={addItem} variant="secondary" className="w-full gap-2 text-sm">
                <Plus className="w-4 h-4" />
                {tr("Tambah Item")}
              </Btn>
            </div>
            <NextTabHint tabs={TABS} active={tab} onChange={setTab} />
          </PanelCard>
        )}

        {tab === "diskon" && (
          <PanelCard title={tr("Diskon, Pajak & Catatan")} subtitle={tr("Opsional")}>
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <Input label={tr("Diskon (%)")} value={data.discountPct} onChange={(e) => updateField("discountPct", sanitizeNumberString(e.target.value), { continuous: true })} />
                <Input label={tr("Pajak / PPN (%)")} value={data.taxPct} onChange={(e) => updateField("taxPct", sanitizeNumberString(e.target.value), { continuous: true })} />
              </div>
              <Textarea label={tr("Catatan")} rows={2} value={data.notes} onChange={(e) => updateField("notes", e.target.value, { continuous: true })} />
              <div className="text-xs text-slate-500 dark:text-slate-400 bg-slate-50 dark:bg-slate-800 rounded-xl px-3 py-2.5">
                {tr("Total saat ini:")} <span className="font-bold text-slate-800 dark:text-slate-100">{formatIDR(totals.total)}</span>
              </div>
            </div>
            <NextTabHint tabs={TABS} active={tab} onChange={setTab} />
          </PanelCard>
        )}

        {tab === "ttd" && (
          <PanelCard title={tr("Tanda Tangan Pengesah")} subtitle={tr("Opsional — tampil sebagai blok 'Hormat kami,' di kanan bawah invoice")}>
            <div className="space-y-3">
              <Input label={tr("Nama Penandatangan")} value={data.signerName} onChange={(e) => updateField("signerName", e.target.value, { continuous: true })} placeholder={tr("Nama lengkap")} />
              <Input label={tr("Jabatan (opsional)")} value={data.signerTitle} onChange={(e) => updateField("signerTitle", e.target.value, { continuous: true })} placeholder={tr("Manajer Keuangan")} />
              <SignaturePad
                value={data.signatureImage}
                onChange={(dataUrl) => updateField("signatureImage", dataUrl)}
                label={tr("Tanda Tangan")}
                hint={tr("Gambar manual atau upload foto/scan tanda tangan. Kosongkan bila ingin dicetak dulu lalu ditandatangani manual.")}
              />
            </div>
            <NextTabHint tabs={TABS} active={tab} onChange={setTab} />
          </PanelCard>
        )}
      </div>

      <PreviewJumpFab targetId="invoice-preview" />

      <div id="invoice-preview" className="space-y-4 lg:sticky lg:top-20 scroll-mt-20 lg:max-h-[calc(100dvh-6rem)] lg:overflow-y-auto lg:pr-1 [scrollbar-width:thin]">
        <p className="text-xs font-bold uppercase tracking-widest text-slate-400 dark:text-slate-500">{tr("Pratinjau Langsung")}</p>
        <div className="rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-700 shadow-sm bg-white">
          <canvas ref={canvasRef} className="w-full h-auto block" />
        </div>

        {info && <GamatoInlineAlert message={info} tone="success" />}

        <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3">
          <ExportQuality value={exportScale} onChange={setExportScale} />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Btn onClick={downloadPng} disabled={isGenerating} variant="secondary" className="gap-2">
            {isGenerating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
            {tr("Unduh PNG")}
          </Btn>
          <Btn onClick={downloadPdf} disabled={isGenerating} className="gap-2">
            {isGenerating ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileSpreadsheet className="w-4 h-4" />}
            {tr("Unduh PDF")}
          </Btn>
          <Btn onClick={printNow} variant="secondary" className="gap-2">
            <Printer className="w-4 h-4" />
            {tr("Cetak")}
          </Btn>
        </div>

        <div className="text-center">
          <SectionBadge>{tr("Diproses langsung di perangkatmu")}</SectionBadge>
        </div>
      </div>
    </div>
  );
}
