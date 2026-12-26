import { safeMsg } from "@/lib/safety";
import React, { useEffect, useState } from "react";
import { KeyRound, Loader2, Zap, ShieldOff, ShieldCheck, Check, X } from "lucide-react";
import { downloadBlob } from "@/lib/file";
import { pdfBlob } from "@/lib/pdfKit/output";
import { inspectEncryption, type EncryptionInfo } from "@/lib/pdfKit/qpdf";
import { baseName } from "@/lib/pdfKit/source";
import { usePdfSource } from "@/hooks/usePdfSource";
import { PdfSourceBox } from "@/components/pdf/PdfSourceBox";
import { Btn } from "@/components/ui/primitives";
import { ToolInfoPanel } from "@/components/ui/ToolInfoPanel";
import { tr } from "@/i18n";

const PERM_LABELS: Record<string, string> = {
  "extract for accessibility": "Ekstrak untuk aksesibilitas",
  "extract for any purpose": "Salin / ekstrak teks & gambar",
  "print low resolution": "Cetak resolusi rendah",
  "print high resolution": "Cetak resolusi tinggi",
  "modify document assembly": "Susun halaman",
  "modify forms": "Isi formulir",
  "modify annotations": "Ubah anotasi",
  "modify other": "Ubah lainnya",
  "modify anything": "Ubah isi dokumen",
};

export const PdfUnlock: React.FC = () => {
  const src = usePdfSource();
  const [enc, setEnc] = useState<EncryptionInfo | null>(null);
  const [isWorking, setIsWorking] = useState(false);
  const [res, setRes] = useState<{ text: string; tone: "success" | "error" } | null>(null);

  // Periksa jenis enkripsi & izin pada berkas ASLI (bukan byte yang sudah didekripsi).
  useEffect(() => {
    setEnc(null);
    if (src.status !== "ready" || !src.file) return;
    let off = false;
    (async () => {
      try {
        const orig = new Uint8Array(await src.file!.arrayBuffer());
        const info = await inspectEncryption(orig, src.password);
        if (!off) setEnc(info);
      } catch { if (!off) setEnc({ encrypted: false, method: "", revision: "", permissions: [] }); }
    })();
    return () => { off = true; };
  }, [src.status, src.file, src.password]);

  const handleRun = () => {
    if (!src.bytes || !src.file) return;
    setIsWorking(true);
    try {
      downloadBlob(pdfBlob(src.bytes), `${baseName(src.file.name)}-unlocked.pdf`);
      setRes({ text: enc?.encrypted ? tr("Proteksi/batasan pada PDF berhasil dihapus.") : tr("PDF ini tidak memakai enkripsi — diunduh apa adanya."), tone: "success" });
    } catch (e: any) {
      setRes({ text: safeMsg(e) || tr("Gagal membuka proteksi."), tone: "error" });
    } finally {
      setIsWorking(false);
    }
  };

  const restricted = enc?.permissions.filter((p) => !p.allowed) ?? [];

  return (
    <div className="grid lg:grid-cols-[1fr_320px] gap-6 items-start">
      <div className="space-y-5">
        <PdfSourceBox src={src} onReset={() => { setRes(null); setEnc(null); }} />

        {src.status === "ready" && enc && (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 p-5 shadow-sm space-y-3" data-testid="unlock-report">
            <div className="flex items-center gap-2">
              {enc.encrypted ? <ShieldOff className="w-4 h-4 text-amber-500" /> : <ShieldCheck className="w-4 h-4 text-emerald-500" />}
              <p className="text-sm font-bold text-slate-800 dark:text-slate-100">
                {enc.encrypted ? tr("File ini terenkripsi ({0}, R{1})", enc.method || (enc.revision === "2" ? "RC4 40-bit" : enc.revision === "3" ? "RC4 128-bit" : "—"), enc.revision || "—") : tr("File ini tidak terenkripsi")}
              </p>
            </div>
            {enc.encrypted && (
              <>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {restricted.length ? tr("{0} pembatasan akan dihapus dari hasil:", restricted.length) : tr("Tidak ada pembatasan izin; enkripsi akan dilepas dari hasil.")}
                </p>
                <ul className="grid sm:grid-cols-2 gap-x-4 gap-y-1">
                  {enc.permissions.map((p) => (
                    <li key={p.label} className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                      {p.allowed ? <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0" /> : <X className="w-3.5 h-3.5 text-red-500 shrink-0" />}
                      <span className={p.allowed ? "" : "font-semibold"}>{tr(PERM_LABELS[p.label] ?? p.label)}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}

        <Btn onClick={handleRun} disabled={isWorking || src.status !== "ready"} className="w-full py-4 text-base" data-testid="unlock-run">
          {isWorking ? <><Loader2 className="w-4 h-4 animate-spin" />{tr("Memproses…")}</> : <><Zap className="w-4 h-4" />{tr("Unlock PDF")}</>}
        </Btn>
      </div>

      <ToolInfoPanel
        icon={<KeyRound className="w-5 h-5" />}
        label={tr("Unlock PDF")}
        desc={tr("Hapus proteksi PDF")}
        points={[
          tr("Mendekripsi sungguhan (RC4 & AES-128/256) — bukan sekadar menyimpan ulang."),
          tr("PDF dengan batasan cetak/salin/edit langsung dibuka; PDF ber-password buka: masukkan passwordnya."),
          tr("Password tidak pernah dikirim ke mana pun — semuanya diproses di perangkatmu."),
          tr("Tidak bisa menebak password yang tidak kamu ketahui."),
        ]}
        info={res?.text ?? null}
        infoTone={res?.tone ?? "success"}
      />
    </div>
  );
};
