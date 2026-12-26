import { safeMsg } from "@/lib/safety";
import { useEffect, useRef, useState, useMemo } from "react";
import { Receipt, Download, Printer, Loader2, Building2, ReceiptText, PenLine } from "lucide-react";
import { PDFDocument } from "pdf-lib";
import { sanitizeFileName, sanitizeNumberString } from "@/utils/sanitize";
import { stampGamatoBranding } from "@/lib/pdfBranding";
import { downloadBlob } from "@/lib/file";
import { canvasToBlob } from "@/lib/canvas";
import { withExportScale, applyRenderScale } from "@/lib/businessDocCanvas";
import { PreviewJumpFab } from "@/components/ui/PreviewJumpFab";
import { ExportQuality, type ExportScale } from "@/components/ui/ExportQuality";
import { formatIDR } from "@/lib/utilityHelpers";
import { terbilangRupiah } from "@/lib/terbilang";
import { todayISODate, formatDateID } from "@/lib/dateFormat";
import { drawWrappedText, drawDashedLine, drawSolidLine, drawLogoFit, drawImageContain, roundRect, ensureFontReady } from "@/lib/businessDocCanvas";
import { printCanvasImage } from "@/lib/printCanvas";
import { DEFAULT_FONT_FAMILY } from "@/lib/fontPresets";
import { useCustomFonts } from "@/hooks/useCustomFonts";
import { FontPicker } from "@/components/ui/FontPicker";
import { Label, Input, Textarea, Btn, SectionBadge } from "@/components/ui/primitives";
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

const W = 1400;
const H = 960;

type KwitansiData = {
  companyName: string;
  companyAddress: string;
  companyPhone: string;
  nomor: string;
  receivedFrom: string;
  amount: string;
  description: string;
  date: string;
  city: string;
  receiverName: string;
  signatureImage: string | null;
  accentColor: string;
  fontFamily: string;
};

type TabId = "usaha" | "transaksi" | "ttd";

const TABS: SettingsTabDef<TabId>[] = [
  { id: "usaha", label: tr("Identitas Usaha"), icon: <Building2 className="w-3.5 h-3.5" /> },
  { id: "transaksi", label: tr("Detail Pembayaran"), icon: <ReceiptText className="w-3.5 h-3.5" /> },
  { id: "ttd", label: tr("Tanda Tangan"), icon: <PenLine className="w-3.5 h-3.5" /> },
];

function renderKwitansiToCanvas(
  canvas: HTMLCanvasElement,
  logoImg: HTMLImageElement | null,
  signatureImg: HTMLImageElement | null,
  data: KwitansiData
) {
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  applyRenderScale(canvas, ctx);

  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, W, H);

  const marginOuter = 36;
  const marginInner = 56;
  const contentX = marginInner;
  const contentRight = W - marginInner;

  ctx.strokeStyle = data.accentColor;
  ctx.lineWidth = 3;
  ctx.strokeRect(marginOuter, marginOuter, W - marginOuter * 2, H - marginOuter * 2);
  ctx.strokeStyle = "#cbd5e1";
  ctx.lineWidth = 1;
  ctx.strokeRect(marginOuter + 8, marginOuter + 8, W - (marginOuter + 8) * 2, H - (marginOuter + 8) * 2);

  let y = marginInner + 34;

  const logoBoxW = 150;
  const logoBoxH = 100;
  const textX = logoImg ? contentX + logoBoxW + 24 : contentX;
  if (logoImg) drawLogoFit(ctx, logoImg, contentX, y - 20, logoBoxW, logoBoxH);

  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#0f172a";
  ctx.font = `700 30px '${data.fontFamily}', sans-serif`;
  ctx.fillText(data.companyName || tr("Nama Perusahaan"), textX, y);

  ctx.font = `400 16px '${data.fontFamily}', sans-serif`;
  ctx.fillStyle = "#64748b";
  const textMaxWidth = contentRight - 260 - textX;
  const addrY = drawWrappedText(ctx, data.companyAddress, textX, y + 28, textMaxWidth, 22, 2);
  if (data.companyPhone) ctx.fillText(data.companyPhone, textX, addrY);

  ctx.textAlign = "right";
  ctx.font = `400 15px '${data.fontFamily}', sans-serif`;
  ctx.fillStyle = "#64748b";
  ctx.fillText(tr("No. Kwitansi"), contentRight, y - 4);
  ctx.font = `700 20px '${data.fontFamily}', sans-serif`;
  ctx.fillStyle = data.accentColor;
  ctx.fillText(data.nomor || "-", contentRight, y + 22);

  y = marginInner + 34 + 116;
  drawSolidLine(ctx, contentX, y, contentRight, "#e2e8f0", 1.5);

  y += 64;
  ctx.textAlign = "center";
  ctx.font = `700 44px '${data.fontFamily}', sans-serif`;
  ctx.fillStyle = data.accentColor;
  ctx.fillText("KWITANSI", W / 2, y);
  drawSolidLine(ctx, W / 2 - 100, y + 18, W / 2 + 100, data.accentColor, 3);

  y += 76;
  const labelColX = contentX;
  const valueColX = contentX + 260;
  const amountNum = parseFloat(sanitizeNumberString(data.amount || "0")) || 0;

  // Field: Telah terima dari
  ctx.textAlign = "left";
  ctx.font = `400 16px '${data.fontFamily}', sans-serif`;
  ctx.fillStyle = "#64748b";
  ctx.fillText(tr("Telah terima dari"), labelColX, y);
  ctx.font = `600 21px '${data.fontFamily}', sans-serif`;
  ctx.fillStyle = "#0f172a";
  ctx.fillText(data.receivedFrom || "-", valueColX, y);
  drawDashedLine(ctx, valueColX, y + 12, contentRight);

  y += 74;

  // Field: Uang sejumlah (terbilang)
  ctx.font = `400 16px '${data.fontFamily}', sans-serif`;
  ctx.fillStyle = "#64748b";
  ctx.fillText(tr("Uang sejumlah"), labelColX, y);
  ctx.font = `italic 600 19px '${data.fontFamily}', sans-serif`;
  ctx.fillStyle = "#0f172a";
  const amountWords = `"${amountNum > 0 ? terbilangRupiah(amountNum) : "-"}"`;
  drawWrappedText(ctx, amountWords, valueColX, y, contentRight - valueColX, 27, 2);
  drawDashedLine(ctx, valueColX, y + 66, contentRight);

  y += 104;

  // Field: Untuk pembayaran
  ctx.font = `400 16px '${data.fontFamily}', sans-serif`;
  ctx.fillStyle = "#64748b";
  ctx.fillText(tr("Untuk pembayaran"), labelColX, y);
  ctx.font = `600 19px '${data.fontFamily}', sans-serif`;
  ctx.fillStyle = "#0f172a";
  drawWrappedText(ctx, data.description || "-", valueColX, y, contentRight - valueColX, 27, 2);
  drawDashedLine(ctx, valueColX, y + 66, contentRight);

  y += 100;

  // Amount box
  const boxW = 360;
  const boxH = 78;
  const boxX = contentRight - boxW;
  ctx.fillStyle = "#f8fafc";
  roundRect(ctx, boxX, y, boxW, boxH, 12);
  ctx.fill();
  ctx.strokeStyle = data.accentColor;
  ctx.lineWidth = 2;
  roundRect(ctx, boxX, y, boxW, boxH, 12);
  ctx.stroke();
  ctx.textAlign = "left";
  ctx.font = `600 15px '${data.fontFamily}', sans-serif`;
  ctx.fillStyle = "#64748b";
  ctx.fillText(tr("JUMLAH"), boxX + 22, y + 28);
  ctx.font = `700 32px '${data.fontFamily}', sans-serif`;
  ctx.fillStyle = "#0f172a";
  ctx.fillText(formatIDR(amountNum), boxX + 22, y + 62);

  y += boxH + 74;

  // Footer: dates + signature — both columns flow downward from the same anchor, so
  // nothing can ever climb back up into the amount box above.
  ctx.textAlign = "left";
  ctx.font = `400 16px '${data.fontFamily}', sans-serif`;
  ctx.fillStyle = "#64748b";
  ctx.fillText(tr("Tanggal Bayar: {0}", formatDateID(data.date) || "-"), contentX, y);

  const sigX = contentRight - 190;
  ctx.textAlign = "center";
  ctx.font = `400 16px '${data.fontFamily}', sans-serif`;
  ctx.fillStyle = "#334155";
  const sigDateLine = [data.city, formatDateID(data.date)].filter(Boolean).join(", ");
  ctx.fillText(sigDateLine || "-", sigX, y);
  ctx.fillText(tr("Yang Menerima,"), sigX, y + 28);
  if (signatureImg) {
    // Signature image sits in the gap between the "Yang Menerima," label and
    // the signature line, scaled to fit without ever overlapping either.
    drawImageContain(ctx, signatureImg, sigX - 85, y + 32, 170, 46);
  }
  drawSolidLine(ctx, sigX - 95, y + 82, sigX + 95, "#334155", 1.5);
  ctx.font = `600 17px '${data.fontFamily}', sans-serif`;
  ctx.fillStyle = "#0f172a";
  ctx.fillText(data.receiverName || "(..............................)", sigX, y + 106);
}

const DRAFT_KEY = "gamato.draft.kwitansi";

export function KwitansiGenerator() {
  // Semua field kwitansi (kop perusahaan + detail pembayaran + tanda tangan)
  // punya riwayat Undo/Redo. Mengetik digabung jadi satu langkah setelah jeda;
  // pilih warna preset/tanggal/logo/tanda tangan langsung commit sebagai satu langkah.
  const draft = useDraft<KwitansiData, { logo: DraftImage | null }>(DRAFT_KEY);
  const [logoFile, setLogoFile, logoDraft] = useDraftFile(draft?.extra?.logo);
  const history = useHistoryState<KwitansiData>(() => mergeDraft<KwitansiData>({
    companyName: tr("Nama Usaha / Perusahaan"),
    companyAddress: tr("Jl. Contoh Alamat No. 123, Kota"),
    companyPhone: "0812-3456-7890",
    nomor: (() => {
      const now = new Date();
      return `001/KWT/${now.getMonth() + 1}/${now.getFullYear()}`;
    })(),
    receivedFrom: "",
    amount: "",
    description: "",
    date: todayISODate(),
    city: "",
    receiverName: "",
    signatureImage: null,
    accentColor: ACCENT_PRESETS[0],
    fontFamily: DEFAULT_FONT_FAMILY,
  }, draft?.data));
  const data = history.state;
  const draftExtra = useMemo(() => ({ logo: logoDraft }), [logoDraft]);
  const autosave = useAutosave({ key: DRAFT_KEY, value: data, extra: draftExtra, restored: !!draft });
  const { schedule: scheduleCommit } = useDebouncedCommit(history.commit, 600);
  const updateField = <K extends keyof KwitansiData>(key: K, value: KwitansiData[K], opts?: { continuous?: boolean }) => {
    history.set((prev) => ({ ...prev, [key]: value }), { commit: !opts?.continuous });
    if (opts?.continuous) scheduleCommit();
  };

  const [isGenerating, setIsGenerating] = useState(false);
  const [exportScale, setExportScale] = useState<ExportScale>(2);
  const [info, setInfo] = useState<string | null>(null);
  const [tab, setTab] = useState<TabId>("usaha");
  const { customFonts, isFontLoading, fontError, addCustomFont, removeCustomFont } = useCustomFonts();
  const handleRemoveCustomFont = (id: string) => {
    removeCustomFont(id, (fallback) => {
      if (data.fontFamily === id) updateField("fontFamily", fallback);
    });
  };

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const logoImg = useImageFromFile(logoFile);
  const signatureImg = useImageFromDataUrl(data.signatureImage);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      await ensureFontReady(data.fontFamily);
      if (cancelled) return;
      const canvas = canvasRef.current;
      if (!canvas) return;
      renderKwitansiToCanvas(canvas, logoImg, signatureImg, data);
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
      withExportScale(exportScale, () => renderKwitansiToCanvas(canvas, logoImg, signatureImg, data));
      const blob = await canvasToBlob(canvas);
      downloadBlob(blob, `${sanitizeFileName(data.nomor) || "kwitansi"}.png`);
      setInfo(tr("Kwitansi berhasil diunduh sebagai PNG."));
    } catch (err: any) {
      setInfo(safeMsg(err) || tr("Gagal membuat kwitansi."));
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
      withExportScale(exportScale, () => renderKwitansiToCanvas(canvas, logoImg, signatureImg, data));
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
      downloadBlob(new Blob([pdfBytes as BlobPart], { type: "application/pdf" }), `${sanitizeFileName(data.nomor) || "kwitansi"}.pdf`);
      setInfo(tr("Kwitansi berhasil diunduh sebagai PDF."));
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
      printCanvasImage(canvas, { title: tr("Kwitansi {0}", data.nomor) });
    } catch (err: any) {
      setInfo(safeMsg(err) || tr("Gagal membuka dialog cetak."));
    }
  };

  return (
    <div className="grid lg:grid-cols-[380px_1fr] gap-6 items-start">
      <AutosaveBar autosave={autosave} what="kwitansi" className="lg:col-span-full" />
      <div className="space-y-5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold uppercase tracking-widest text-slate-400 dark:text-slate-500">{tr("Editor Kwitansi")}</span>
          <UndoRedoBar canUndo={history.canUndo} canRedo={history.canRedo} onUndo={history.undo} onRedo={history.redo} />
        </div>

        <SettingsTabBar tabs={TABS} active={tab} onChange={setTab} />

        {tab === "usaha" && (
          <PanelCard title={tr("Identitas Perusahaan")} subtitle={tr("Tampil di kop kwitansi")}>
            <div className="space-y-3">
              <LogoUpload file={logoFile} onChange={setLogoFile} />
              <Input label={tr("Nama Perusahaan / Usaha")} value={data.companyName} onChange={(e) => updateField("companyName", e.target.value, { continuous: true })} />
              <Textarea label={tr("Alamat")} rows={2} value={data.companyAddress} onChange={(e) => updateField("companyAddress", e.target.value, { continuous: true })} />
              <Input label={tr("Telepon")} value={data.companyPhone} onChange={(e) => updateField("companyPhone", e.target.value, { continuous: true })} />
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
                      className={`shrink-0 w-8 h-8 rounded-lg border-2 transition-transform ${data.accentColor === c ? "border-slate-900 dark:border-white scale-110" : "border-transparent"}`}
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

        {tab === "transaksi" && (
          <PanelCard title={tr("Detail Pembayaran")} subtitle={tr("Isi data transaksi yang akan tercetak")}>
            <div className="space-y-3">
              <Input label={tr("No. Kwitansi")} value={data.nomor} onChange={(e) => updateField("nomor", e.target.value, { continuous: true })} />
              <Input label={tr("Telah Terima Dari")} value={data.receivedFrom} onChange={(e) => updateField("receivedFrom", e.target.value, { continuous: true })} placeholder={tr("Nama pembayar")} />
              <MoneyInput
                label={tr("Jumlah (Rp)")}
                value={data.amount}
                onChange={(v) => updateField("amount", v, { continuous: true })}
                placeholder="1500000"
                prefix={tr("Rp")}
              />
              <Textarea label={tr("Untuk Pembayaran")} rows={2} value={data.description} onChange={(e) => updateField("description", e.target.value, { continuous: true })} placeholder={tr("Contoh: Pembayaran sewa ruko bulan Agustus 2026")} />
              <div className="grid grid-cols-2 gap-3">
                <Input label={tr("Tanggal")} type="date" value={data.date} onChange={(e) => updateField("date", e.target.value)} />
                <Input label={tr("Kota")} value={data.city} onChange={(e) => updateField("city", e.target.value, { continuous: true })} placeholder={tr("Denpasar")} />
              </div>
              <Input label={tr("Nama Penerima (opsional)")} value={data.receiverName} onChange={(e) => updateField("receiverName", e.target.value, { continuous: true })} placeholder={tr("Dikosongkan = garis tanda tangan kosong")} />
            </div>
            <NextTabHint tabs={TABS} active={tab} onChange={setTab} />
          </PanelCard>
        )}

        {tab === "ttd" && (
          <PanelCard title={tr("Tanda Tangan Penerima")} subtitle={tr("Opsional — gambar manual atau upload foto/scan tanda tangan")}>
            <SignaturePad
              value={data.signatureImage}
              onChange={(dataUrl) => updateField("signatureImage", dataUrl)}
              label={tr("Tanda Tangan")}
              hint={tr("Ditempatkan di atas garis 'Yang Menerima'. Kosongkan bila ingin dicetak dulu lalu ditandatangani manual.")}
            />
            <NextTabHint tabs={TABS} active={tab} onChange={setTab} />
          </PanelCard>
        )}
      </div>

      <PreviewJumpFab targetId="kwitansi-preview" />

      <div id="kwitansi-preview" className="space-y-4 lg:sticky lg:top-20 scroll-mt-20 lg:max-h-[calc(100dvh-6rem)] lg:overflow-y-auto lg:pr-1 [scrollbar-width:thin]">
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
            {isGenerating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Receipt className="w-4 h-4" />}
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
