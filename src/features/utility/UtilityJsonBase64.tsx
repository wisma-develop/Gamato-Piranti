import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowDownUp, Braces, CheckCircle2, Copy, Download, FileUp, Hash, KeyRound, Link2, Sparkles, Trash2, Wrench, XCircle } from "lucide-react";
import { Btn, Input, Select, Textarea } from "@/components/ui/primitives";
import { GamatoCheckbox } from "@/components/ui/GamatoCheckbox";
import { PanelCard } from "@/components/ui/PanelCard";
import { SettingsTabBar, type SettingsTabDef } from "@/components/ui/SettingsTabs";
import { UndoRedoBar } from "@/components/ui/UndoRedoBar";
import { useHistoryState, useDebouncedCommit } from "@/hooks/useHistoryState";
import {
  base64ToBytes, base64ToText, bytesToBase64, csvToJson, decodeJwt, digest, hexDecode, hexEncode, hmac, htmlEscape, htmlUnescape,
  jsonStats, jsonToCsv, parseJson, queryPath, repairJson, sniffMime, sortKeysDeep, textToBase64, unicodeEscape, unicodeUnescape, utf8,
  type HashAlg, type JsonErrCode,
} from "@/lib/encoders";
import { copyToClipboard } from "@/lib/utilityHelpers";
import { downloadBlob } from "@/lib/file";
import { LOCALE, tr } from "@/i18n";

type Tab = "json" | "b64" | "conv" | "hash";

const ERR_MSG: Record<JsonErrCode, () => string> = {
  end: () => tr("Data berakhir terlalu cepat — ada tanda penutup yang hilang."),
  token: () => tr("Karakter tak terduga."),
  key: () => tr("Nama properti harus diapit tanda kutip ganda (\")."),
  trailingComma: () => tr("Koma berlebih di akhir (trailing comma)."),
  colon: () => tr("Diharapkan tanda titik dua “:” setelah nama properti."),
  commaOrEnd: () => tr("Diharapkan koma atau tanda penutup."),
  unterminated: () => tr("String tidak ditutup dengan tanda kutip."),
  control: () => tr("Karakter kontrol dalam string harus di-escape (mis. \\n)."),
  escape: () => tr("Urutan escape tidak valid dalam string."),
  number: () => tr("Angka tidak valid."),
  extra: () => tr("Ada isi tambahan setelah JSON selesai."),
};

const bytesLabel = (n: number) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(2)} MB`);
const save = (name: string, data: BlobPart, type: string) => downloadBlob(new Blob([data], { type }), name);

// ═══════════════════════════════════════════════ JSON
type JsonState = { input: string; output: string };

function JsonTab() {
  const history = useHistoryState<JsonState>({ input: "", output: "" });
  const { input, output } = history.state;
  const { schedule } = useDebouncedCommit(history.commit, 600);
  const [indent, setIndent] = useState("2");
  const [path, setPath] = useState("");
  const [note, setNote] = useState("");
  const setField = (k: keyof JsonState, v: string) => { history.set((p) => ({ ...p, [k]: v }), { commit: false }); schedule(); };
  const run = (out: string, msg = "") => { history.set((p) => ({ ...p, output: out })); setNote(msg); };

  const parsed = useMemo(() => (input.trim() ? parseJson(input) : null), [input]);
  const ind = indent === "tab" ? "\t" : Number(indent);
  const stats = parsed?.ok ? jsonStats(parsed.value) : null;
  const q = parsed?.ok && path.trim() ? queryPath(parsed.value, path) : null;

  const needValid = (): unknown | undefined => {
    if (!parsed) { setNote(tr("Isi JSON dulu.")); return undefined; }
    if (!parsed.ok) { setNote(tr("JSON belum valid — lihat pesan kesalahan di atas.")); return undefined; }
    return parsed.value;
  };
  const format = () => { const v = needValid(); if (v !== undefined) run(JSON.stringify(v, null, ind), tr("Diformat.")); };
  const minify = () => { const v = needValid(); if (v !== undefined) run(JSON.stringify(v), tr("Diminify: {0} → {1}", bytesLabel(new Blob([input]).size), bytesLabel(new Blob([JSON.stringify(v)]).size))); };
  const sortKeys = () => { const v = needValid(); if (v !== undefined) run(JSON.stringify(sortKeysDeep(v), null, ind), tr("Kunci diurutkan A→Z (rekursif).")); };
  const toCsv = () => { const v = needValid(); if (v === undefined) return; const c = jsonToCsv(v); if (c === null) setNote(tr("CSV butuh array objek, mis. [{\"a\":1},{\"a\":2}].")); else run(c, tr("Dikonversi ke CSV.")); };
  const fromCsv = () => { const r = csvToJson(input); if (!r || !r.length) setNote(tr("CSV kosong atau tidak terbaca.")); else run(JSON.stringify(r, null, ind), tr("{0} baris dikonversi ke JSON.", r.length)); };
  const escapeStr = () => run(JSON.stringify(input), tr("Teks di-escape menjadi string JSON."));
  const unescapeStr = () => { try { const v: unknown = JSON.parse(input.trim().startsWith('"') ? input.trim() : `"${input.trim()}"`); run(String(v), tr("String JSON di-unescape.")); } catch { setNote(tr("Bukan string JSON yang valid.")); } };
  const repair = () => { const r = repairJson(input); const p = parseJson(r); if (p.ok) { history.set((s) => ({ ...s, input: r, output: JSON.stringify(p.value, null, ind) })); setNote(tr("JSON longgar diperbaiki (komentar, koma berlebih, kutip tunggal, kunci tanpa kutip).")); } else setNote(tr("Tidak bisa diperbaiki otomatis — periksa baris {0}, kolom {1}.", p.err.line, p.err.col)); };
  const useOut = () => { history.set((p) => ({ ...p, input: p.output })); setNote(tr("Hasil dipindah ke input.")); };
  const importFile = async (f?: File) => { if (!f) return; if (f.size > 10 * 1048576) { setNote(tr("Berkas terlalu besar (maks 10 MB).")); return; } const t = await f.text(); history.set((p) => ({ ...p, input: t.replace(/^\ufeff/, "") })); setNote(tr("Berkas “{0}” dimuat.", f.name)); };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2" data-testid="json-status" role="status">
          {!parsed ? <span className="text-xs text-slate-600 dark:text-slate-300">{tr("Tempel JSON di kiri.")}</span>
            : parsed.ok ? <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-800 dark:bg-emerald-500/15 dark:text-emerald-200"><CheckCircle2 className="h-3.5 w-3.5" />{tr("JSON valid")} · {bytesLabel(new Blob([input]).size)} · {stats?.keys} {tr("kunci")} · {tr("kedalaman")} {stats?.depth}</span>
            : <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-3 py-1 text-xs font-bold text-rose-800 dark:bg-rose-500/15 dark:text-rose-200"><XCircle className="h-3.5 w-3.5" />{tr("Baris {0}, kolom {1}: {2}", parsed.err.line, parsed.err.col, ERR_MSG[parsed.err.code]())}{parsed.err.found && parsed.err.code === "token" ? ` “${parsed.err.found}”` : ""}</span>}
        </div>
        <UndoRedoBar canUndo={history.canUndo} canRedo={history.canRedo} onUndo={history.undo} onRedo={history.redo} />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-3">
          <Textarea id="json-in" label={tr("Input (JSON, teks, atau CSV)")} rows={16} value={input} onChange={(e) => setField("input", e.target.value)} placeholder={tr("Tempel JSON atau teks di sini…")} spellCheck={false} className="font-mono text-xs" />
          <div className="flex flex-wrap gap-1.5">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 focus-within:ring-2 focus-within:ring-indigo-500/40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
              <FileUp className="h-3.5 w-3.5" />{tr("Impor berkas")}<input type="file" accept=".json,.csv,.txt,application/json,text/*" className="sr-only" onChange={(e) => { void importFile(e.target.files?.[0]); e.target.value = ""; }} />
            </label>
            <Btn variant="danger" className="px-3 py-1.5 text-xs" onClick={() => { history.set((p) => ({ ...p, input: "" })); setNote(""); }}><Trash2 className="h-3.5 w-3.5" />{tr("Kosongkan")}</Btn>
          </div>
        </div>
        <div className="space-y-3">
          <Textarea id="json-out" label={tr("Hasil")} rows={16} value={output} onChange={(e) => setField("output", e.target.value)} placeholder={tr("Hasil muncul di sini…")} spellCheck={false} className="font-mono text-xs" />
          <div className="flex flex-wrap gap-1.5">
            <Btn variant="secondary" className="px-3 py-1.5 text-xs" disabled={!output} onClick={async () => setNote((await copyToClipboard(output)) ? tr("Disalin!") : tr("Gagal menyalin."))}><Copy className="h-3.5 w-3.5" />{tr("Salin")}</Btn>
            <Btn variant="secondary" className="px-3 py-1.5 text-xs" disabled={!output} onClick={() => save("gamato-hasil.json", output, "application/json")}><Download className="h-3.5 w-3.5" />.json</Btn>
            <Btn variant="secondary" className="px-3 py-1.5 text-xs" disabled={!output} onClick={() => save("gamato-hasil.csv", "\ufeff" + output, "text/csv;charset=utf-8")}><Download className="h-3.5 w-3.5" />.csv</Btn>
            <Btn variant="secondary" className="px-3 py-1.5 text-xs" disabled={!output} onClick={useOut}><ArrowDownUp className="h-3.5 w-3.5" />{tr("Jadikan input")}</Btn>
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-end gap-2 rounded-2xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/50">
        <div className="w-32"><Select id="json-indent" label={tr("Indentasi")} value={indent} onChange={(e) => setIndent(e.target.value)}><option value="2">{tr("2 spasi")}</option><option value="4">{tr("4 spasi")}</option><option value="tab">Tab</option></Select></div>
        <Btn onClick={format} data-testid="json-format" className="px-3 py-2 text-xs"><Braces className="h-3.5 w-3.5" />{tr("Format")}</Btn>
        <Btn variant="secondary" onClick={minify} data-testid="json-minify" className="px-3 py-2 text-xs">{tr("Minify")}</Btn>
        <Btn variant="secondary" onClick={sortKeys} className="px-3 py-2 text-xs">{tr("Urutkan kunci")}</Btn>
        <Btn variant="secondary" onClick={repair} data-testid="json-repair" className="px-3 py-2 text-xs"><Wrench className="h-3.5 w-3.5" />{tr("Perbaiki otomatis")}</Btn>
        <Btn variant="secondary" onClick={toCsv} data-testid="json-tocsv" className="px-3 py-2 text-xs">JSON → CSV</Btn>
        <Btn variant="secondary" onClick={fromCsv} data-testid="json-fromcsv" className="px-3 py-2 text-xs">CSV → JSON</Btn>
        <Btn variant="secondary" onClick={escapeStr} className="px-3 py-2 text-xs">{tr("Escape string")}</Btn>
        <Btn variant="secondary" onClick={unescapeStr} className="px-3 py-2 text-xs">{tr("Unescape string")}</Btn>
      </div>
      <div className="grid gap-3 md:grid-cols-[minmax(0,320px)_1fr] md:items-start">
        <Input id="json-path" label={tr("Ambil nilai (path), mis. data.items[0].nama")} value={path} onChange={(e) => setPath(e.target.value)} placeholder="a.b[0].c" spellCheck={false} />
        <div className="min-h-[2.5rem] md:pt-7" data-testid="json-query">
          {q && (q.ok ? <pre className="max-h-40 overflow-auto rounded-xl bg-slate-50 p-3 text-xs text-slate-800 dark:bg-slate-800 dark:text-slate-100">{typeof q.value === "string" ? q.value : JSON.stringify(q.value, null, 2)}</pre> : <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">{tr("Path tidak ditemukan.")}</p>)}
        </div>
      </div>
      {note && <p role="status" className="text-xs font-semibold text-slate-700 dark:text-slate-200" data-testid="json-note">{note}</p>}
    </div>
  );
}

// ═══════════════════════════════════════════════ Base64
function Base64Tab() {
  const [text, setText] = useState("");
  const [b64, setB64] = useState("");
  const [urlSafe, setUrlSafe] = useState(false);
  const [pad, setPad] = useState(true);
  const [wrap, setWrap] = useState(false);
  const [err, setErr] = useState("");
  const [file, setFile] = useState<{ name: string; size: number; mime: string } | null>(null);
  const [dataUri, setDataUri] = useState(false);
  const [dlName, setDlName] = useState("gamato-file");
  const [preview, setPreview] = useState<string | null>(null);
  const previewRef = useRef<string | null>(null);
  useEffect(() => () => { if (previewRef.current) URL.revokeObjectURL(previewRef.current); }, []);

  const encode = () => { setErr(""); setB64(textToBase64(text, urlSafe, pad, wrap ? 76 : 0)); setFile(null); };
  const decode = () => {
    try { setText(base64ToText(b64)); setErr(""); }
    catch (e) { setErr(e instanceof Error && e.message === "karakter" ? tr("Base64 berisi karakter yang tidak valid.") : e instanceof Error && e.message === "panjang" ? tr("Panjang Base64 tidak valid.") : tr("Hasil decode bukan teks UTF-8 — gunakan “Unduh sebagai berkas”.")); }
  };
  const fileToB64 = async (f?: File) => {
    if (!f) return;
    if (f.size > 25 * 1048576) { setErr(tr("Berkas terlalu besar (maks 25 MB).")); return; }
    const bytes = new Uint8Array(await f.arrayBuffer());
    const mime = f.type || sniffMime(bytes);
    const body = bytesToBase64(bytes, urlSafe, pad, wrap ? 76 : 0);
    setB64(dataUri ? `data:${mime};base64,${body.replace(/\n/g, "")}` : body);
    setFile({ name: f.name, size: f.size, mime }); setDlName(f.name); setErr("");
    if (previewRef.current) URL.revokeObjectURL(previewRef.current);
    previewRef.current = mime.startsWith("image/") ? URL.createObjectURL(f) : null;
    setPreview(previewRef.current);
  };
  const downloadDecoded = () => {
    try {
      const bytes = base64ToBytes(b64);
      const mime = /^data:([^;,]+)/i.exec(b64.trim())?.[1] ?? sniffMime(bytes);
      const ext = ({ "image/png": "png", "image/jpeg": "jpg", "image/gif": "gif", "image/webp": "webp", "application/pdf": "pdf", "application/zip": "zip", "audio/mpeg": "mp3", "text/plain": "txt", "application/json": "json", "image/svg+xml": "svg", "video/mp4": "mp4" } as Record<string, string>)[mime];
      const name = /\.[A-Za-z0-9]{1,5}$/.test(dlName) || !ext ? dlName : `${dlName}.${ext}`;
      save(name, bytes as BlobPart, mime);
      if (previewRef.current) URL.revokeObjectURL(previewRef.current);
      previewRef.current = mime.startsWith("image/") ? URL.createObjectURL(new Blob([bytes as BlobPart], { type: mime })) : null;
      setPreview(previewRef.current); setErr("");
    } catch { setErr(tr("Base64 tidak valid, tidak bisa dijadikan berkas.")); }
  };

  const tBytes = new Blob([text]).size;
  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-3">
          <Textarea id="b64-text" label={tr("Teks")} rows={9} value={text} onChange={(e) => setText(e.target.value)} placeholder={tr("Tulis atau tempel teks apa adanya (tab, baris baru, <, > dipertahankan)")} spellCheck={false} className="font-mono text-xs" />
          <p className="text-xs text-slate-600 dark:text-slate-300">{tr("{0} karakter · {1} (UTF-8)", text.length, bytesLabel(tBytes))}</p>
          <Btn onClick={encode} data-testid="b64-encode" className="w-full gap-2">{tr("Teks → Base64")}</Btn>
        </div>
        <div className="space-y-3">
          <Textarea id="b64-code" label="Base64" rows={9} value={b64} onChange={(e) => setB64(e.target.value)} placeholder={tr("Hasil / tempel Base64 di sini (biasa, URL-safe, atau data URI)")} spellCheck={false} className="font-mono text-xs" />
          <p className="text-xs text-slate-600 dark:text-slate-300">{tr("{0} karakter Base64", b64.length)}{file ? ` · ${file.name} (${bytesLabel(file.size)}, ${file.mime})` : ""}</p>
          <Btn onClick={decode} variant="secondary" data-testid="b64-decode" className="w-full gap-2">{tr("Base64 → Teks")}</Btn>
        </div>
      </div>
      <div className="grid gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/50 md:grid-cols-2">
        <div className="space-y-2">
          <GamatoCheckbox checked={urlSafe} onChange={setUrlSafe} label={tr("URL-safe (- dan _ pengganti + dan /)")} />
          <GamatoCheckbox checked={pad} onChange={setPad} label={tr("Sertakan padding “=”")} />
          <GamatoCheckbox checked={wrap} onChange={setWrap} label={tr("Pecah per 76 karakter (MIME)")} />
          <GamatoCheckbox checked={dataUri} onChange={setDataUri} label={tr("Berkas → data URI (data:mime;base64,…)")} />
        </div>
        <div className="space-y-2">
          <div className="flex flex-wrap gap-1.5">
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 focus-within:ring-2 focus-within:ring-indigo-500/40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
              <FileUp className="h-3.5 w-3.5" />{tr("Berkas → Base64")}<input type="file" className="sr-only" data-testid="b64-file" onChange={(e) => { void fileToB64(e.target.files?.[0]); e.target.value = ""; }} />
            </label>
            <Btn variant="secondary" className="px-3 py-2 text-xs" disabled={!b64.trim()} onClick={async () => setErr((await copyToClipboard(b64)) ? "" : tr("Gagal menyalin."))}><Copy className="h-3.5 w-3.5" />{tr("Salin Base64")}</Btn>
          </div>
          <div className="flex items-end gap-2"><div className="min-w-0 flex-1"><Input id="b64-name" label={tr("Nama berkas hasil")} value={dlName} onChange={(e) => setDlName(e.target.value)} /></div>
            <Btn variant="secondary" className="px-3 py-2 text-xs" disabled={!b64.trim()} onClick={downloadDecoded} data-testid="b64-download"><Download className="h-3.5 w-3.5" />{tr("Unduh sebagai berkas")}</Btn></div>
        </div>
      </div>
      {preview && <div className="rounded-2xl border border-slate-200 p-3 dark:border-slate-700"><p className="mb-2 text-xs font-bold uppercase tracking-widest text-slate-600 dark:text-slate-300">{tr("Pratinjau gambar")}</p><img src={preview} alt={tr("Pratinjau hasil decode")} className="max-h-64 rounded-lg" /></div>}
      {err && <p role="alert" className="text-sm font-semibold text-rose-700 dark:text-rose-300" data-testid="b64-error">{err}</p>}
    </div>
  );
}

// ═══════════════════════════════════════════════ URL / HTML / dll.
type ConvOp = "uriComp" | "uriFull" | "uriDecode" | "htmlEsc" | "htmlUnesc" | "uniEsc" | "uniUnesc" | "hexEnc" | "hexDec" | "upper" | "lower" | "slug";
const OPS: [ConvOp, () => string][] = [
  ["uriComp", () => tr("URL encode (komponen)")], ["uriFull", () => tr("URL encode (alamat penuh)")], ["uriDecode", () => tr("URL decode")],
  ["htmlEsc", () => tr("HTML escape")], ["htmlUnesc", () => tr("HTML unescape")], ["uniEsc", () => tr("Unicode escape (\\uXXXX)")], ["uniUnesc", () => tr("Unicode unescape")],
  ["hexEnc", () => tr("Teks → Hex (UTF-8)")], ["hexDec", () => tr("Hex → Teks")], ["upper", () => tr("HURUF BESAR")], ["lower", () => tr("huruf kecil")], ["slug", () => tr("Slug URL")],
];
function convert(op: ConvOp, t: string): string {
  switch (op) {
    case "uriComp": return encodeURIComponent(t);
    case "uriFull": return encodeURI(t);
    case "uriDecode": return decodeURIComponent(t.replace(/\+/g, " "));
    case "htmlEsc": return htmlEscape(t);
    case "htmlUnesc": return htmlUnescape(t);
    case "uniEsc": return unicodeEscape(t);
    case "uniUnesc": return unicodeUnescape(t);
    case "hexEnc": return hexEncode(t);
    case "hexDec": return hexDecode(t);
    case "upper": return t.toLocaleUpperCase(LOCALE);
    case "lower": return t.toLocaleLowerCase(LOCALE);
    case "slug": return t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  }
}
function ConvTab() {
  const [op, setOp] = useState<ConvOp>("uriComp");
  const [text, setText] = useState("");
  const [copied, setCopied] = useState("");
  const result = useMemo(() => { try { return { out: convert(op, text), err: "" }; } catch { return { out: "", err: tr("Input tidak valid untuk operasi ini.") }; } }, [op, text]);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-1.5" role="group" aria-label={tr("Operasi")}>
        {OPS.map(([k, l]) => <button key={k} type="button" aria-pressed={op === k} onClick={() => setOp(k)} className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40 ${op === k ? "border-indigo-500 bg-indigo-600 text-white" : "border-slate-200 bg-white text-slate-700 hover:bg-indigo-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"}`}>{l()}</button>)}
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Textarea id="conv-in" label={tr("Input")} rows={9} value={text} onChange={(e) => setText(e.target.value)} spellCheck={false} className="font-mono text-xs" />
        <div className="space-y-2">
          <Textarea id="conv-out" label={tr("Hasil (langsung)")} rows={9} value={result.out} readOnly spellCheck={false} className="font-mono text-xs" />
          {result.err && <p role="alert" className="text-xs font-semibold text-rose-700 dark:text-rose-300">{result.err}</p>}
          <div className="flex gap-1.5"><Btn variant="secondary" className="px-3 py-1.5 text-xs" disabled={!result.out} onClick={async () => setCopied((await copyToClipboard(result.out)) ? tr("Disalin!") : tr("Gagal menyalin."))}><Copy className="h-3.5 w-3.5" />{tr("Salin")}</Btn><Btn variant="secondary" className="px-3 py-1.5 text-xs" disabled={!result.out} onClick={() => setText(result.out)}><ArrowDownUp className="h-3.5 w-3.5" />{tr("Jadikan input")}</Btn>{copied && <span className="self-center text-xs text-emerald-700 dark:text-emerald-300">{copied}</span>}</div>
        </div>
      </div>
    </div>
  );
}

// ═══════════════════════════════════════════════ Hash & JWT
const ALGS: HashAlg[] = ["SHA-1", "SHA-256", "SHA-384", "SHA-512"];
function HashTab() {
  const [text, setText] = useState("");
  const [fileBytes, setFileBytes] = useState<{ name: string; bytes: Uint8Array } | null>(null);
  const [key, setKey] = useState("");
  const [hashes, setHashes] = useState<Record<string, string>>({});
  const [jwt, setJwt] = useState("");
  const [copied, setCopied] = useState("");

  useEffect(() => {
    let off = false;
    const data = fileBytes ? fileBytes.bytes : utf8(text);
    (async () => {
      const out: Record<string, string> = {};
      for (const a of ALGS) out[a] = key ? await hmac(a, key, data) : await digest(a, data);
      if (!off) setHashes(out);
    })().catch(() => { if (!off) setHashes({}); });
    return () => { off = true; };
  }, [text, fileBytes, key]);

  const j = useMemo(() => (jwt.trim() ? decodeJwt(jwt) : null), [jwt]);
  const claim = (v: unknown) => (typeof v === "number" ? new Date(v * 1000).toLocaleString(LOCALE) : null);
  const now = Date.now() / 1000;
  const pl = j && !("error" in j) && j.payload && typeof j.payload === "object" ? (j.payload as Record<string, unknown>) : null;

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <section className="space-y-3">
        <h3 className="flex items-center gap-2 text-sm font-bold text-slate-800 dark:text-slate-100"><Hash className="h-4 w-4 text-indigo-500" />{tr("Hash & HMAC")}</h3>
        <Textarea id="hash-text" label={tr("Teks")} rows={5} value={text} onChange={(e) => { setText(e.target.value); setFileBytes(null); }} spellCheck={false} className="font-mono text-xs" />
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 focus-within:ring-2 focus-within:ring-indigo-500/40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
            <FileUp className="h-3.5 w-3.5" />{tr("Hash berkas")}<input type="file" className="sr-only" data-testid="hash-file" onChange={async (e) => { const f = e.target.files?.[0]; if (f && f.size <= 200 * 1048576) setFileBytes({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) }); e.target.value = ""; }} />
          </label>
          {fileBytes && <span className="text-xs text-slate-600 dark:text-slate-300">{fileBytes.name} · {bytesLabel(fileBytes.bytes.length)} <button type="button" className="font-semibold text-indigo-700 underline dark:text-indigo-300" onClick={() => setFileBytes(null)}>{tr("lepas")}</button></span>}
        </div>
        <Input id="hash-key" label={tr("Kunci HMAC (opsional — kosong = hash biasa)")} value={key} onChange={(e) => setKey(e.target.value)} autoComplete="off" spellCheck={false} />
        <ul className="space-y-2" data-testid="hash-list">
          {ALGS.map((a) => (
            <li key={a} className="rounded-xl border border-slate-200 p-2.5 dark:border-slate-700">
              <div className="mb-1 flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-200"><span>{key ? `HMAC-${a}` : a}</span><button type="button" onClick={async () => { await copyToClipboard(hashes[a] ?? ""); setCopied(a); }} className="rounded p-1 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800" aria-label={tr("Salin {0}", a)}><Copy className="h-3.5 w-3.5" /></button></div>
              <code className="block break-all font-mono text-[11px] text-slate-800 dark:text-slate-100" data-hash={a}>{hashes[a] ?? "…"}</code>
            </li>
          ))}
        </ul>
        {copied && <p className="text-xs text-emerald-700 dark:text-emerald-300" role="status">{tr("{0} disalin.", copied)}</p>}
        <p className="text-xs text-slate-600 dark:text-slate-300">{tr("MD5 sengaja tidak disediakan (tidak aman). Semua dihitung di perangkatmu.")}</p>
      </section>
      <section className="space-y-3">
        <h3 className="flex items-center gap-2 text-sm font-bold text-slate-800 dark:text-slate-100"><KeyRound className="h-4 w-4 text-indigo-500" />{tr("Dekoder JWT")}</h3>
        <Textarea id="jwt-in" label={tr("Token JWT")} rows={5} value={jwt} onChange={(e) => setJwt(e.target.value)} placeholder="eyJhbGciOi…" spellCheck={false} className="font-mono text-xs" />
        {j && ("error" in j ? <p role="alert" className="text-sm font-semibold text-rose-700 dark:text-rose-300" data-testid="jwt-error">{tr("Bukan JWT yang valid.")}</p> : (
          <div className="space-y-2" data-testid="jwt-result">
            <div className="grid gap-2 sm:grid-cols-2">
              <div><p className="mb-1 text-xs font-bold uppercase tracking-widest text-slate-600 dark:text-slate-300">Header</p><pre className="max-h-48 overflow-auto rounded-xl bg-slate-50 p-3 text-xs dark:bg-slate-800 dark:text-slate-100">{JSON.stringify(j.header, null, 2)}</pre></div>
              <div><p className="mb-1 text-xs font-bold uppercase tracking-widest text-slate-600 dark:text-slate-300">Payload</p><pre className="max-h-48 overflow-auto rounded-xl bg-slate-50 p-3 text-xs dark:bg-slate-800 dark:text-slate-100">{JSON.stringify(j.payload, null, 2)}</pre></div>
            </div>
            {pl && <ul className="space-y-1 text-xs text-slate-700 dark:text-slate-200">
              {(["iat", "nbf", "exp"] as const).map((k) => claim(pl[k]) && <li key={k}><b>{k}</b>: {claim(pl[k])}{k === "exp" && <span className={`ml-2 rounded-full px-2 py-0.5 font-bold ${(pl.exp as number) < now ? "bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-200" : "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-200"}`} data-testid="jwt-exp">{(pl.exp as number) < now ? tr("kedaluwarsa") : tr("masih berlaku")}</span>}</li>)}
            </ul>}
            <p className="flex items-start gap-1.5 text-xs text-amber-800 dark:text-amber-200"><Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0" />{tr("Hanya dekode — tanda tangan TIDAK diverifikasi. Jangan percaya isi token tanpa verifikasi di server.")}</p>
          </div>
        ))}
        <p className="flex items-start gap-1.5 text-xs text-slate-600 dark:text-slate-300"><Link2 className="mt-0.5 h-3.5 w-3.5 shrink-0" />{tr("Token tidak dikirim ke mana pun.")}</p>
      </section>
    </div>
  );
}

export function UtilityJsonBase64() {
  const [tab, setTab] = useState<Tab>("json");
  const tabs: SettingsTabDef<Tab>[] = [
    { id: "json", label: "JSON", icon: <Braces className="h-4 w-4" /> },
    { id: "b64", label: "Base64 & Berkas", icon: <FileUp className="h-4 w-4" /> },
    { id: "conv", label: tr("URL, HTML & Hex"), icon: <Link2 className="h-4 w-4" /> },
    { id: "hash", label: tr("Hash & JWT"), icon: <Hash className="h-4 w-4" /> },
  ];
  return (
    <PanelCard title={tr("JSON & Encoder Lab")} subtitle={tr("Validasi & format JSON, Base64 untuk teks/berkas, URL/HTML/Hex, hash, HMAC, dan JWT — semua di perangkatmu")}>
      <SettingsTabBar tabs={tabs} active={tab} onChange={setTab} />
      {tab === "json" && <JsonTab />}
      {tab === "b64" && <Base64Tab />}
      {tab === "conv" && <ConvTab />}
      {tab === "hash" && <HashTab />}
    </PanelCard>
  );
}
