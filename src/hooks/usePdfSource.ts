import { safeMsg } from "@/lib/safety";
import { useCallback, useRef, useState } from "react";
import { PDFDocument } from "pdf-lib";
import { openPdfBytes, pickPdfs, rejectedMessage, PdfPasswordError } from "@/lib/pdfKit/source";
import { tr } from "@/i18n";

export type PdfSourceStatus = "idle" | "loading" | "password" | "ready" | "error";

export interface PdfSourceInfo {
  title: string;
  author: string;
  pageSizes: { w: number; h: number }[];
  rotations: number[];
}

export interface PdfSource {
  file: File | null;
  /** Byte PDF bersih (sudah didekripsi/diperbaiki bila perlu) — selalu dipakai alat, bukan berkas mentah. */
  bytes: Uint8Array | null;
  pageCount: number;
  info: PdfSourceInfo | null;
  status: PdfSourceStatus;
  error: string | null;
  notice: string | null;
  passwordWrong: boolean;
  /** Password yang dipakai membuka berkas (hanya di memori; kosong bila tak perlu). */
  password: string;
  wasEncrypted: boolean;
  repaired: boolean;
  load: (files: File[]) => Promise<void>;
  submitPassword: (pw: string) => Promise<void>;
  clear: () => void;
}

/** Satu sumber PDF untuk alat 1-berkas: validasi, password, perbaikan, jumlah halaman. */
export function usePdfSource(): PdfSource {
  const [file, setFile] = useState<File | null>(null);
  const [bytes, setBytes] = useState<Uint8Array | null>(null);
  const [pageCount, setPageCount] = useState(0);
  const [info, setInfo] = useState<PdfSourceInfo | null>(null);
  const [status, setStatus] = useState<PdfSourceStatus>("idle");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [passwordWrong, setPasswordWrong] = useState(false);
  const [wasEncrypted, setWasEncrypted] = useState(false);
  const [repaired, setRepaired] = useState(false);
  const [password, setPassword] = useState("");
  const pending = useRef<File | null>(null);
  const token = useRef(0);

  const finish = useCallback(async (f: File, pw: string, myToken: number) => {
    try {
      const opened = await openPdfBytes(f, pw);
      const doc = await PDFDocument.load(opened.bytes, { updateMetadata: false });
      if (myToken !== token.current) return;
      const pages = doc.getPages();
      setFile(f);
      setBytes(opened.bytes);
      setPageCount(pages.length);
      setInfo({
        title: doc.getTitle() || "",
        author: doc.getAuthor() || "",
        pageSizes: pages.map((p) => ({ w: p.getWidth(), h: p.getHeight() })),
        rotations: pages.map((p) => p.getRotation().angle),
      });
      setWasEncrypted(opened.wasEncrypted);
      setPassword(pw);
      setRepaired(opened.repaired);
      setPasswordWrong(false);
      setError(null);
      setStatus("ready");
      pending.current = null;
    } catch (e: any) {
      if (myToken !== token.current) return;
      if (e instanceof PdfPasswordError) {
        pending.current = f;
        setFile(f);
        setPasswordWrong(e.kind === "wrong");
        setStatus("password");
        return;
      }
      setBytes(null);
      setFile(null);
      setPageCount(0);
      setInfo(null);
      setError(safeMsg(e) || tr("Gagal membuka PDF."));
      setStatus("error");
    }
  }, []);

  const load = useCallback(async (files: File[]) => {
    const { accepted, rejected } = pickPdfs(files);
    if (!accepted.length) {
      setError(rejectedMessage(rejected) || tr("Pilih file PDF."));
      setNotice(null);
      if (status !== "ready") setStatus("error");
      return;
    }
    const myToken = ++token.current;
    setNotice(rejected.length ? rejectedMessage(rejected) : accepted.length > 1 ? tr("Hanya file pertama yang dipakai: {0}.", accepted[0].name) : null);
    setError(null);
    setStatus("loading");
    await finish(accepted[0], "", myToken);
  }, [finish, status]);

  const submitPassword = useCallback(async (pw: string) => {
    const f = pending.current;
    if (!f) return;
    const myToken = ++token.current;
    setStatus("loading");
    await finish(f, pw, myToken);
  }, [finish]);

  const clear = useCallback(() => {
    token.current++;
    pending.current = null;
    setFile(null); setBytes(null); setPageCount(0); setInfo(null);
    setStatus("idle"); setError(null); setNotice(null);
    setPasswordWrong(false); setWasEncrypted(false); setRepaired(false); setPassword("");
  }, []);

  return { file, bytes, pageCount, info, status, error, notice, passwordWrong, password, wasEncrypted, repaired, load, submitPassword, clear };
}
