// Pembungkus qpdf (WebAssembly) — dimuat MALAS hanya saat benar-benar dibutuhkan
// (membuka PDF terenkripsi, Unlock, Protect, perbaikan PDF rusak, optimasi kompres).
// Seluruh pemrosesan tetap di perangkat: berkas ditulis ke sistem berkas virtual WASM di memori.
import { tr } from "@/i18n";

export class PdfPasswordError extends Error {
  kind: "need" | "wrong";
  constructor(kind: "need" | "wrong") {
    super(kind === "need" ? tr("PDF ini dilindungi password. Masukkan password untuk membukanya.") : tr("Password salah. Coba lagi."));
    this.name = "PdfPasswordError";
    this.kind = kind;
  }
}

let wasmUrl: Promise<string> | null = null;
function getWasmUrl(): Promise<string> {
  if (!wasmUrl) {
    wasmUrl = import("@neslinesli93/qpdf-wasm/dist/qpdf.wasm?url").then((m) => m.default as string);
    wasmUrl.catch(() => { wasmUrl = null; });
  }
  return wasmUrl;
}

export interface QpdfResult { code: number; stdout: string; stderr: string; output: Uint8Array | null }

let lock: Promise<unknown> = Promise.resolve();

/**
 * Menjalankan qpdf dengan argumen CLI. `/in.pdf` = masukan, `/out.pdf` = keluaran. Satu instance baru per panggilan.
 * Catatan: glue emscripten ini mengikat `console.log/error` saat inisialisasi (opsi `print` diabaikan), jadi keluaran
 * ditangkap dengan menimpa `console` sementara — panggilan diserialkan agar penimpaan tidak saling bertabrakan.
 */
export function runQpdf(args: string[], input: Uint8Array, extra: Record<string, Uint8Array> = {}): Promise<QpdfResult> {
  const job = lock.then(() => runQpdfNow(args, input, extra));
  lock = job.catch(() => undefined);
  return job;
}

async function runQpdfNow(args: string[], input: Uint8Array, extra: Record<string, Uint8Array>): Promise<QpdfResult> {
  const [createModule, url] = await Promise.all([
    import("@neslinesli93/qpdf-wasm").then((m) => m.default as unknown as (o: Record<string, unknown>) => Promise<any>),
    getWasmUrl(),
  ]);
  let stdout = "";
  let stderr = "";
  const origLog = console.log;
  const origErr = console.error;
  const fmt = (a: unknown[]) => a.map((x) => (typeof x === "string" ? x : String(x))).join(" ") + "\n";
  console.log = (...a: unknown[]) => { stdout += fmt(a); };
  console.error = (...a: unknown[]) => { stderr += fmt(a); };
  let code = 0;
  let output: Uint8Array | null = null;
  try {
    const q = await createModule({
      locateFile: (p: string) => (p.endsWith(".wasm") ? url : p),
      noInitialRun: true,
    });
    q.FS.writeFile("/in.pdf", input);
    for (const [p, b] of Object.entries(extra)) q.FS.writeFile(p, b);
    try {
      code = q.callMain(args) ?? 0;
    } catch (e: any) {
      code = typeof e?.status === "number" ? e.status : 2;
      if (typeof e?.status !== "number") stderr += String(e?.message ?? e);
    }
    try {
      const o = q.FS.readFile("/out.pdf") as Uint8Array;
      if (o && o.length > 0) output = new Uint8Array(o); // salin keluar dari heap WASM
    } catch { /* tidak ada keluaran */ }
  } finally {
    console.log = origLog;
    console.error = origErr;
  }
  return { code, stdout, stderr, output };
}

/** Argumen kata sandi qpdf (kosong = coba tanpa password / password pengguna kosong). */
const pwArg = (pw: string) => `--password=${pw}`;

/** Menghapus enkripsi. Password kosong membuka PDF yang hanya dibatasi izinnya (owner-only). */
export async function decryptPdf(bytes: Uint8Array, password = ""): Promise<Uint8Array> {
  const r = await runQpdf([pwArg(password), "--decrypt", "/in.pdf", "/out.pdf"], bytes);
  if (r.output && (r.code === 0 || r.code === 3)) return r.output; // 3 = peringatan saja
  if (/invalid password/i.test(r.stderr)) throw new PdfPasswordError(password ? "wrong" : "need");
  throw new Error(tr("Gagal membuka PDF terenkripsi.") + (r.stderr ? " " + r.stderr.split("\n")[0] : ""));
}

export interface PdfPermissions {
  print: boolean;
  copy: boolean;
  modify: boolean;
  annotate: boolean;
  fillForms: boolean;
  assemble: boolean;
}

/** Enkripsi AES-256 (R6) / AES-128 dengan password buka & password pemilik serta izin. */
export async function encryptPdf(
  bytes: Uint8Array,
  opts: { userPassword: string; ownerPassword: string; keyBits?: 128 | 256; permissions: PdfPermissions }
): Promise<Uint8Array> {
  const p = opts.permissions;
  const bits = opts.keyBits ?? 256;
  const args = ["--encrypt", opts.userPassword, opts.ownerPassword, String(bits)];
  args.push(`--print=${p.print ? "full" : "none"}`);
  args.push(`--extract=${p.copy ? "y" : "n"}`);
  args.push(`--modify=${p.modify ? "all" : "none"}`);
  args.push(`--annotate=${p.annotate ? "y" : "n"}`);
  args.push(`--form=${p.fillForms ? "y" : "n"}`);
  args.push(`--assemble=${p.assemble ? "y" : "n"}`);
  if (bits === 128) args.push("--use-aes=y");
  args.push("--", "/in.pdf", "/out.pdf");
  const r = await runQpdf(args, bytes);
  if (!r.output || (r.code !== 0 && r.code !== 3)) throw new Error(tr("Gagal mengenkripsi PDF.") + (r.stderr ? " " + r.stderr.split("\n")[0] : ""));
  return r.output;
}

/** Membangun ulang struktur PDF yang rusak/terpotong (xref hilang, dsb.). */
export async function repairPdf(bytes: Uint8Array): Promise<Uint8Array> {
  const r = await runQpdf(["/in.pdf", "/out.pdf"], bytes);
  if (r.output && (r.code === 0 || r.code === 3)) return r.output;
  throw new Error(tr("PDF rusak dan tidak bisa diperbaiki."));
}

/** Pemadatan struktur: kompres ulang aliran Flate, object streams, buang objek tak terpakai. */
export async function optimizePdf(bytes: Uint8Array, opts: { linearize?: boolean } = {}): Promise<Uint8Array | null> {
  const args = ["--recompress-flate", "--compression-level=9", "--object-streams=generate", "--stream-data=compress"];
  if (opts.linearize) args.push("--linearize");
  args.push("/in.pdf", "/out.pdf");
  const r = await runQpdf(args, bytes);
  return r.output && (r.code === 0 || r.code === 3) ? r.output : null;
}

export interface EncryptionInfo {
  encrypted: boolean;
  method: string;
  revision: string;
  /** label qpdf (Inggris) → diizinkan? */
  permissions: { label: string; allowed: boolean }[];
}

/** Membaca jenis enkripsi & izin PDF (tanpa mengubah berkas). */
export async function inspectEncryption(bytes: Uint8Array, password = ""): Promise<EncryptionInfo> {
  const r = await runQpdf([pwArg(password), "--show-encryption", "/in.pdf"], bytes);
  const out = r.stdout;
  if (/File is not encrypted/i.test(out)) return { encrypted: false, method: "", revision: "", permissions: [] };
  const permissions: { label: string; allowed: boolean }[] = [];
  for (const line of out.split("\n")) {
    const m = line.match(/^(.+?):\s+(allowed|not allowed)\s*$/);
    if (m) permissions.push({ label: m[1].trim(), allowed: m[2] === "allowed" });
  }
  const method = (out.match(/stream encryption method:\s*(\S+)/)?.[1] ?? out.match(/file encryption method:\s*(\S+)/)?.[1] ?? "").trim();
  const revision = (out.match(/^R = (\d+)/m)?.[1] ?? "").trim();
  return { encrypted: true, method, revision, permissions };
}
