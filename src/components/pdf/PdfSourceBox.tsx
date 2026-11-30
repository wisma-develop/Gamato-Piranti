import React, { useState } from "react";
import { FileText, Trash2, Loader2, Lock, ShieldCheck, Wrench, AlertCircle, RefreshCw } from "lucide-react";
import { Dropzone } from "@/components/ui/Dropzone";
import { Btn, Input } from "@/components/ui/primitives";
import { GamatoInlineAlert } from "@/components/ui/GamatoInlineAlert";
import type { PdfSource } from "@/hooks/usePdfSource";
import { formatBytes, pageSizeLabel } from "@/lib/pdfKit/source";
import { tr } from "@/i18n";

/**
 * Kotak masukan PDF seragam untuk semua alat 1-berkas:
 * dropzone → (password bila perlu) → kartu berkas (nama, ukuran, jumlah halaman, ukuran kertas, status enkripsi).
 */
export const PdfSourceBox: React.FC<{
  src: PdfSource;
  label?: string;
  sublabel?: string;
  icon?: React.ReactNode;
  /** Dipanggil saat berkas baru berhasil dimuat / dihapus (reset state alat). */
  onReset?: () => void;
  className?: string;
}> = ({ src, label, sublabel, icon, onReset, className }) => {
  const [dragging, setDragging] = useState(false);
  const [pw, setPw] = useState("");

  const accept = (files: File[]) => { onReset?.(); setPw(""); void src.load(files); };

  if (src.status === "loading") {
    return (
      <div className={className} data-testid="pdf-source-loading">
        <div className="flex items-center justify-center gap-3 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-10 text-sm font-semibold text-slate-600 dark:text-slate-300">
          <Loader2 className="w-5 h-5 animate-spin text-indigo-500" />
          {tr("Membuka PDF…")}
        </div>
      </div>
    );
  }

  if (src.status === "password") {
    return (
      <div className={className} data-testid="pdf-source-password">
        <div className="rounded-2xl border-2 border-amber-300 dark:border-amber-500/40 bg-amber-50/60 dark:bg-amber-500/5 p-5 space-y-3">
          <div className="flex items-start gap-3">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-amber-100 dark:bg-amber-500/15 text-amber-600 dark:text-amber-300"><Lock className="w-5 h-5" /></span>
            <div className="min-w-0">
              <p className="font-bold text-slate-900 dark:text-slate-100 truncate">{src.file?.name}</p>
              <p className="text-sm text-slate-600 dark:text-slate-400">{tr("PDF ini dilindungi password. Masukkan password untuk membukanya.")}</p>
            </div>
          </div>
          <div className="flex flex-col sm:flex-row gap-2 sm:items-end">
            <div className="flex-1">
              <Input
                label={tr("Password PDF")}
                type="password"
                autoFocus
                autoComplete="off"
                value={pw}
                onChange={(e) => setPw(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && pw) void src.submitPassword(pw); }}
                data-testid="pdf-password-input"
              />
            </div>
            <Btn onClick={() => void src.submitPassword(pw)} disabled={!pw} data-testid="pdf-password-submit">{tr("Buka PDF")}</Btn>
            <Btn variant="ghost" onClick={() => { setPw(""); src.clear(); onReset?.(); }}>{tr("Batal")}</Btn>
          </div>
          {src.passwordWrong && <GamatoInlineAlert tone="error" message={tr("Password salah. Coba lagi.")} />}
        </div>
      </div>
    );
  }

  if (src.status === "ready" && src.file) {
    const first = src.info?.pageSizes[0];
    return (
      <div className={className} data-testid="pdf-source-ready">
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden">
          <div className="flex items-center gap-3 px-5 py-3.5">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-indigo-50 dark:bg-indigo-500/10 text-indigo-600 dark:text-indigo-300"><FileText className="w-5 h-5" /></span>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-100 truncate">{src.file.name}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {formatBytes(src.file.size)} · {tr("{0} halaman", src.pageCount)}{first ? ` · ${pageSizeLabel(first.w, first.h)}` : ""}
              </p>
            </div>
            <label className="cursor-pointer p-2 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-500/10 rounded-lg transition-colors" title={tr("Ganti file")}>
              <RefreshCw className="w-4 h-4" />
              <span className="sr-only">{tr("Ganti file")}</span>
              <input type="file" accept="application/pdf,.pdf" className="hidden" onChange={(e) => { if (e.target.files?.length) accept(Array.from(e.target.files)); e.target.value = ""; }} />
            </label>
            <button type="button" onClick={() => { src.clear(); onReset?.(); }} className="p-2 text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-500/10 rounded-lg transition-colors" aria-label={tr("Hapus file")}>
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
          {(src.wasEncrypted || src.repaired) && (
            <div className="flex flex-wrap gap-2 px-5 pb-3.5">
              {src.wasEncrypted && (
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20 px-2.5 py-1 rounded-full">
                  <ShieldCheck className="w-3 h-3" />{tr("Terenkripsi — dibuka & diproses tanpa enkripsi")}
                </span>
              )}
              {src.repaired && (
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/20 px-2.5 py-1 rounded-full">
                  <Wrench className="w-3 h-3" />{tr("Struktur PDF rusak diperbaiki otomatis")}
                </span>
              )}
            </div>
          )}
        </div>
        {src.notice && <p className="mt-2 text-xs text-amber-700 dark:text-amber-300 flex items-center gap-1.5"><AlertCircle className="w-3.5 h-3.5 shrink-0" />{src.notice}</p>}
      </div>
    );
  }

  return (
    <div className={className} data-testid="pdf-source-empty">
      <Dropzone
        onFiles={accept}
        accept="application/pdf,.pdf"
        multiple={false}
        label={label ?? tr("Drop file PDF di sini")}
        sublabel={sublabel ?? tr("atau klik untuk browse")}
        icon={icon ?? <FileText className="w-8 h-8 text-slate-400 dark:text-slate-500" />}
        isDragging={dragging}
        setIsDragging={setDragging}
      />
      {(src.error || src.notice) && <div className="mt-3"><GamatoInlineAlert tone={src.error ? "error" : "warning"} message={src.error || src.notice || ""} /></div>}
    </div>
  );
};
