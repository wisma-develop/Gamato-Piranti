import { safeMsg } from "@/lib/safety";
import React, { useMemo, useState } from "react";
import { ShieldCheck, Loader2, Zap, Eye, EyeOff, Dices, Copy, Lock } from "lucide-react";
import { PDFDocument, StandardFonts, rgb, degrees } from "pdf-lib";
import { downloadBlob } from "@/lib/file";
import { loadPdfDocument, renderPageToCanvas } from "@/lib/pdfKit/pdfjsLazy";
import { canvasToBlob } from "@/lib/canvas";
import { encryptPdf, decryptPdf, inspectEncryption, type PdfPermissions } from "@/lib/pdfKit/qpdf";
import { baseName } from "@/lib/pdfKit/source";
import { pdfBlob } from "@/lib/pdfKit/output";
import { usePdfSource } from "@/hooks/usePdfSource";
import { PdfSourceBox } from "@/components/pdf/PdfSourceBox";
import { Btn, Select, Input } from "@/components/ui/primitives";
import { GamatoCheckbox } from "@/components/ui/GamatoCheckbox";
import { SettingsTabBar } from "@/components/ui/SettingsTabs";
import { GamatoInlineAlert } from "@/components/ui/GamatoInlineAlert";
import { ToolInfoPanel } from "@/components/ui/ToolInfoPanel";
import { tr } from "@/i18n";

type Mode = "password" | "flatten";

function randomPassword(len = 20): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*";
  const buf = new Uint32Array(len);
  crypto.getRandomValues(buf);
  return Array.from(buf, (n) => chars[n % chars.length]).join("");
}

function strength(pw: string): { score: number; label: string } {
  if (!pw) return { score: 0, label: "" };
  let s = 0;
  if (pw.length >= 8) s++;
  if (pw.length >= 12) s++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) s++;
  if (/\d/.test(pw)) s++;
  if (/[^A-Za-z0-9]/.test(pw)) s++;
  const score = Math.min(4, s);
  return { score, label: [tr("Sangat lemah"), tr("Lemah"), tr("Cukup"), tr("Kuat"), tr("Sangat kuat")][score] };
}

export const PdfProtect: React.FC = () => {
  const src = usePdfSource();
  const [mode, setMode] = useState<Mode>("password");
  // mode password
  const [userPw, setUserPw] = useState("");
  const [userPw2, setUserPw2] = useState("");
  const [ownerPw, setOwnerPw] = useState(() => randomPassword());
  const [show, setShow] = useState(false);
  const [keyBits, setKeyBits] = useState<"256" | "128">("256");
  const [perm, setPerm] = useState<PdfPermissions>({ print: true, copy: false, modify: false, annotate: false, fillForms: true, assemble: false });
  // mode flatten
  const [quality, setQuality] = useState(2.2);
  const [addWatermark, setAddWatermark] = useState(true);
  const [watermarkText, setWatermarkText] = useState("DILARANG MENYALIN");

  const [isWorking, setIsWorking] = useState(false);
  const [progressLabel, setProgressLabel] = useState<string | null>(null);
  const [res, setRes] = useState<{ text: string; tone: "success" | "error" } | null>(null);

  const st = useMemo(() => strength(userPw), [userPw]);
  const mismatch = userPw !== "" && userPw2 !== "" && userPw !== userPw2;
  const pwBlocked = mode === "password" && (!(userPw || ownerPw) || (userPw !== "" && userPw !== userPw2) || !ownerPw);
  const setP = (k: keyof PdfPermissions, v: boolean) => setPerm((p) => ({ ...p, [k]: v }));

  const runPassword = async () => {
    if (!src.bytes || !src.file) return;
    const out = await encryptPdf(src.bytes, { userPassword: userPw, ownerPassword: ownerPw, keyBits: keyBits === "256" ? 256 : 128, permissions: perm });
    // Verifikasi ulang: berkas harus benar-benar terenkripsi & terbuka dengan password yang dipilih.
    const info = await inspectEncryption(out, userPw || ownerPw);
    if (!info.encrypted) throw new Error(tr("Verifikasi gagal: hasil tidak terenkripsi."));
    if (userPw) {
      let wrongOk = false;
      try { await decryptPdf(out, userPw + "x"); } catch { wrongOk = true; }
      if (!wrongOk) throw new Error(tr("Verifikasi gagal: password salah ikut membuka berkas."));
      await decryptPdf(out, userPw);
    }
    downloadBlob(pdfBlob(out), `${baseName(src.file.name)}-protected.pdf`);
    setRes({
      text: userPw
        ? tr("PDF dienkripsi AES-{0} dan sudah diverifikasi: butuh password untuk membukanya.", keyBits)
        : tr("PDF dienkripsi AES-{0}: terbuka tanpa password, tetapi izin dibatasi (hanya pemilik yang bisa mengubahnya).", keyBits),
      tone: "success",
    });
  };

  const runFlatten = async () => {
    if (!src.bytes || !src.file) return;
    const srcPdf = await loadPdfDocument(src.bytes.slice().buffer as ArrayBuffer);
    const outDoc = await PDFDocument.create();
    const font = addWatermark ? await outDoc.embedFont(StandardFonts.HelveticaBold) : null;
    for (let i = 1; i <= srcPdf.numPages; i++) {
      setProgressLabel(tr("Mengunci halaman {0} dari {1}…", i, srcPdf.numPages));
      const canvas = await renderPageToCanvas(srcPdf, i, quality);
      const blob = await canvasToBlob(canvas, "image/jpeg", 0.9);
      const embedded = await outDoc.embedJpg(new Uint8Array(await blob.arrayBuffer()));
      const page = outDoc.addPage([embedded.width, embedded.height]);
      page.drawImage(embedded, { x: 0, y: 0, width: embedded.width, height: embedded.height });
      if (addWatermark && watermarkText.trim() && font) {
        const safe = watermarkText.replace(/[^\x20-\x7e\xa0-\xff]/g, "?");
        const size = embedded.width * 0.07;
        const tw = font.widthOfTextAtSize(safe, size);
        page.drawText(safe, { x: (embedded.width - tw) / 2, y: embedded.height / 2, size, font, color: rgb(0.85, 0.15, 0.15), opacity: 0.28, rotate: degrees(35) });
      }
    }
    downloadBlob(pdfBlob(await outDoc.save()), "gamato-protected.pdf");
    setRes({ text: tr("Berhasil dikunci — {0} halaman diubah menjadi gambar (teks tidak lagi bisa disalin/diedit langsung).", srcPdf.numPages), tone: "success" });
  };

  const handleRun = async () => {
    setRes(null);
    setIsWorking(true);
    try {
      if (mode === "password") await runPassword(); else await runFlatten();
    } catch (err: any) {
      setRes({ text: safeMsg(err) || tr("Gagal mengunci PDF."), tone: "error" });
    } finally {
      setIsWorking(false);
      setProgressLabel(null);
    }
  };

  const pwType = show ? "text" : "password";

  return (
    <div className="grid lg:grid-cols-[1fr_320px] gap-6 items-start">
      <div className="space-y-5">
        <PdfSourceBox src={src} onReset={() => setRes(null)} />

        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 p-5 shadow-sm space-y-4" data-testid="protect-options">
          <SettingsTabBar
            tabs={[{ id: "password", label: tr("Password & Izin (AES)") }, { id: "flatten", label: tr("Kunci Konten (gambar)") }]}
            active={mode}
            onChange={(id: Mode) => { setMode(id); setRes(null); }}
          />

          {mode === "password" ? (
            <div className="space-y-4">
              <div className="grid sm:grid-cols-2 gap-4">
                <Input label={tr("Password untuk membuka (opsional)")} type={pwType} autoComplete="new-password" value={userPw} onChange={(e) => setUserPw(e.target.value)} data-testid="user-pw" />
                <Input label={tr("Ulangi password")} type={pwType} autoComplete="new-password" value={userPw2} onChange={(e) => setUserPw2(e.target.value)} disabled={!userPw} data-testid="user-pw2" />
              </div>
              {userPw && (
                <div className="flex items-center gap-3 text-xs" data-testid="pw-strength">
                  <div className="flex gap-1 flex-1">{[0, 1, 2, 3].map((i) => <span key={i} className={`h-1.5 flex-1 rounded-full ${i < st.score ? (st.score >= 3 ? "bg-emerald-500" : st.score === 2 ? "bg-amber-400" : "bg-red-400") : "bg-slate-200 dark:bg-slate-700"}`} />)}</div>
                  <span className="font-semibold text-slate-500">{st.label}</span>
                </div>
              )}
              {mismatch && <p className="text-xs text-red-500">{tr("Password tidak sama.")}</p>}
              <div>
                <div className="flex gap-2 items-end">
                  <div className="flex-1"><Input label={tr("Password pemilik (untuk mengubah izin)")} type={pwType} autoComplete="off" value={ownerPw} onChange={(e) => setOwnerPw(e.target.value)} data-testid="owner-pw" /></div>
                  <Btn variant="secondary" className="!px-3" onClick={() => setOwnerPw(randomPassword())} aria-label={tr("Buat acak")}><Dices className="w-4 h-4" /></Btn>
                  <Btn variant="secondary" className="!px-3" onClick={() => void navigator.clipboard?.writeText(ownerPw)} aria-label={tr("Salin")}><Copy className="w-4 h-4" /></Btn>
                  <Btn variant="secondary" className="!px-3" onClick={() => setShow((v) => !v)} aria-label={tr("Tampilkan password")}>{show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}</Btn>
                </div>
                <p className="mt-1.5 text-xs text-slate-400">{tr("Simpan password pemilik! Tanpa password ini, izin tidak bisa diubah lagi dan tidak ada cara memulihkannya.")}</p>
              </div>
              <Select label={tr("Kekuatan enkripsi")} value={keyBits} onChange={(e) => setKeyBits(e.target.value as "256" | "128")}>
                <option value="256">{tr("AES-256 (disarankan)")}</option>
                <option value="128">{tr("AES-128 (kompatibel pembaca lama)")}</option>
              </Select>
              <div>
                <p className="text-sm font-semibold text-slate-700 dark:text-slate-300 mb-2">{tr("Izin pengguna")}</p>
                <div className="grid sm:grid-cols-2 gap-2.5">
                  <GamatoCheckbox checked={perm.print} onChange={(v) => setP("print", v)} label={tr("Boleh mencetak")} />
                  <GamatoCheckbox checked={perm.copy} onChange={(v) => setP("copy", v)} label={tr("Boleh menyalin teks/gambar")} />
                  <GamatoCheckbox checked={perm.modify} onChange={(v) => setP("modify", v)} label={tr("Boleh mengubah isi")} />
                  <GamatoCheckbox checked={perm.annotate} onChange={(v) => setP("annotate", v)} label={tr("Boleh memberi anotasi")} />
                  <GamatoCheckbox checked={perm.fillForms} onChange={(v) => setP("fillForms", v)} label={tr("Boleh mengisi formulir")} />
                  <GamatoCheckbox checked={perm.assemble} onChange={(v) => setP("assemble", v)} label={tr("Boleh menyusun halaman")} />
                </div>
              </div>
              <p className="text-xs text-slate-400">{tr("Catatan: pembatasan izin ditegakkan oleh aplikasi pembaca yang patuh standar (Acrobat, Chrome, dll). Untuk kerahasiaan sejati, isi password untuk membuka.")}</p>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded-xl px-4 py-3 text-sm text-amber-700 dark:text-amber-400">
                <b>{tr("Bukan proteksi password.")}</b> {tr("Mode ini mengubah setiap halaman jadi gambar, sehingga teks tidak bisa disalin (copy-paste) atau diedit langsung — cocok untuk membagikan dokumen yang tidak boleh diubah. Untuk password sungguhan, pakai tab Password & Izin.")}
              </div>
              <Select label={tr("Kualitas Render")} value={quality} onChange={(e) => setQuality(parseFloat(e.target.value))}>
                <option value={1.5}>{tr("Standar")}</option>
                <option value={2.2}>{tr("Tinggi")}</option>
                <option value={3}>{tr("Sangat Tinggi")}</option>
              </Select>
              <GamatoCheckbox checked={addWatermark} onChange={setAddWatermark} label={tr("Tambahkan watermark peringatan")} />
              {addWatermark && <Input label={tr("Teks Watermark")} value={watermarkText} onChange={(e) => setWatermarkText(e.target.value)} />}
            </div>
          )}
        </div>

        {progressLabel && <div className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400 px-1"><Loader2 className="w-4 h-4 animate-spin" />{progressLabel}</div>}
        {res?.tone === "error" && <GamatoInlineAlert message={res.text} tone="error" />}

        <Btn onClick={handleRun} disabled={isWorking || src.status !== "ready" || pwBlocked} className="w-full py-4 text-base" data-testid="protect-run">
          {isWorking ? <><Loader2 className="w-4 h-4 animate-spin" />{tr("Memproses…")}</> : <>{mode === "password" ? <Lock className="w-4 h-4" /> : <Zap className="w-4 h-4" />}{mode === "password" ? tr("Enkripsi PDF") : tr("Kunci Konten PDF")}</>}
        </Btn>
      </div>

      <ToolInfoPanel
        icon={<ShieldCheck className="w-5 h-5" />}
        label={tr("Protect")}
        desc={tr("Lindungi PDF")}
        points={[
          tr("Password sungguhan: enkripsi AES-256/128 standar PDF (RC4 tidak dipakai)."),
          tr("Atur izin cetak/salin/ubah, dan hasil diverifikasi ulang sebelum diunduh."),
          tr("Atau 'Kunci Konten': halaman jadi gambar agar tak bisa disalin."),
          tr("Password tidak pernah meninggalkan perangkatmu."),
        ]}
        info={res?.tone === "success" ? res.text : null}
        infoTone="success"
      />
    </div>
  );
};
