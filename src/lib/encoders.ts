// Fungsi encode/decode murni untuk alat "JSON & Encoder". Tidak ada sanitasi yang mengubah data: apa yang masuk,
// itulah yang di-encode (byte-per-byte UTF-8).

const enc = new TextEncoder();
const dec = new TextDecoder("utf-8", { fatal: true });

export function bytesToBase64(bytes: Uint8Array, urlSafe = false, pad = true, wrap = 0): string {
  let bin = "";
  const CH = 0x8000;
  for (let i = 0; i < bytes.length; i += CH) bin += String.fromCharCode(...bytes.subarray(i, i + CH));
  let s = btoa(bin);
  if (urlSafe) s = s.replace(/\+/g, "-").replace(/\//g, "_");
  if (!pad) s = s.replace(/=+$/, "");
  if (wrap > 0) s = s.replace(new RegExp(`(.{${wrap}})`, "g"), "$1\n").replace(/\n$/, "");
  return s;
}

/** Terima Base64 biasa / URL-safe, dengan atau tanpa padding, dan abaikan spasi/baris baru/awalan data URI. */
export function base64ToBytes(input: string): Uint8Array {
  let s = input.trim().replace(/^data:[^,]*;base64,/i, "").replace(/\s+/g, "").replace(/-/g, "+").replace(/_/g, "/");
  if (/[^A-Za-z0-9+/=]/.test(s)) throw new Error("karakter");
  s = s.replace(/=+$/, "");
  if (s.length % 4 === 1) throw new Error("panjang");
  s += "=".repeat((4 - (s.length % 4)) % 4);
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export const textToBase64 = (t: string, urlSafe = false, pad = true, wrap = 0): string => bytesToBase64(enc.encode(t), urlSafe, pad, wrap);
export const base64ToText = (b: string): string => dec.decode(base64ToBytes(b)); // melempar bila bukan UTF-8 valid

export function hexEncode(t: string): string { return Array.from(enc.encode(t)).map((b) => b.toString(16).padStart(2, "0")).join(" "); }
export function hexDecode(h: string): string {
  const s = h.replace(/0x/gi, "").replace(/[\s,:-]+/g, "");
  if (!/^[0-9a-fA-F]*$/.test(s) || s.length % 2) throw new Error("hex");
  const out = new Uint8Array(s.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(s.slice(i * 2, i * 2 + 2), 16);
  return dec.decode(out);
}

export const unicodeEscape = (t: string): string => Array.from(t).map((c) => { const cp = c.codePointAt(0)!; return cp < 128 && cp >= 32 ? c : cp > 0xffff ? `\\u{${cp.toString(16)}}` : `\\u${cp.toString(16).padStart(4, "0")}`; }).join("");
export const unicodeUnescape = (t: string): string => t.replace(/\\u\{([0-9a-fA-F]+)\}|\\u([0-9a-fA-F]{4})/g, (_m, a: string | undefined, b: string | undefined) => String.fromCodePoint(parseInt((a ?? b)!, 16)));

const HTML_ESC: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const htmlEscape = (t: string): string => t.replace(/[&<>"']/g, (c) => HTML_ESC[c]);
export function htmlUnescape(t: string): string {
  const named: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0", copy: "©", reg: "®", hellip: "…", mdash: "—", ndash: "–", euro: "€" };
  return t.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-zA-Z]+);/g, (m, e: string) => {
    if (e[0] === "#") { const cp = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return Number.isFinite(cp) && cp <= 0x10ffff ? String.fromCodePoint(cp) : m; }
    return named[e] ?? m;
  });
}

// ─────────────────────────────────────────────── JSON

export type JsonErrCode = "end" | "token" | "key" | "trailingComma" | "colon" | "commaOrEnd" | "unterminated" | "control" | "escape" | "number" | "extra";
export interface JsonErr { code: JsonErrCode; found: string; line: number; col: number; pos: number }

/** Parser JSON ketat yang hanya mencari posisi & jenis kesalahan pertama (pesan bawaan browser tidak selalu memuat posisi). */
export function locateJsonError(text: string): { pos: number; code: JsonErrCode } | null {
  const n = text.length;
  let i = 0;
  type E = { pos: number; code: JsonErrCode };
  const err = (code: JsonErrCode, pos = i): E => ({ pos, code });
  const ws = () => { while (i < n && (text[i] === " " || text[i] === "\t" || text[i] === "\n" || text[i] === "\r")) i++; };
  const str = (): E | null => {
    const start = i;
    i++;
    for (;;) {
      if (i >= n) return err("unterminated", start);
      const c = text[i];
      if (c === '"') { i++; return null; }
      if (c < " ") return err("control");
      if (c === "\\") {
        i++;
        if (i >= n) return err("unterminated", start);
        const e = text[i];
        if ('"\\/bfnrt'.includes(e)) i++;
        else if (e === "u") { if (!/^[0-9a-fA-F]{4}$/.test(text.slice(i + 1, i + 5))) return err("escape"); i += 5; }
        else return err("escape");
      } else i++;
    }
  };
  const num = (): E | null => {
    const re = /-?(0|[1-9]\d*)(\.\d+)?([eE][+-]?\d+)?/y;
    re.lastIndex = i;
    const m = re.exec(text);
    if (!m) return err("number");
    i += m[0].length;
    if (i < n && /[\d.eE+]/.test(text[i])) return err("number");
    return null;
  };
  const value = (): E | null => {
    ws();
    if (i >= n) return err("end");
    const c = text[i];
    if (c === "{") {
      i++; ws();
      if (text[i] === "}") { i++; return null; }
      for (;;) {
        ws();
        if (i >= n) return err("end");
        if (text[i] !== '"') return err(text[i] === "}" ? "trailingComma" : "key");
        let e = str(); if (e) return e;
        ws(); if (i >= n) return err("end");
        if (text[i] !== ":") return err("colon");
        i++;
        e = value(); if (e) return e;
        ws(); if (i >= n) return err("end");
        if (text[i] === ",") { i++; continue; }
        if (text[i] === "}") { i++; return null; }
        return err("commaOrEnd");
      }
    }
    if (c === "[") {
      i++; ws();
      if (text[i] === "]") { i++; return null; }
      for (;;) {
        ws();
        if (i >= n) return err("end");
        if (text[i] === "]") return err("trailingComma");
        const e = value(); if (e) return e;
        ws(); if (i >= n) return err("end");
        if (text[i] === ",") { i++; continue; }
        if (text[i] === "]") { i++; return null; }
        return err("commaOrEnd");
      }
    }
    if (c === '"') return str();
    if (c === "-" || (c >= "0" && c <= "9")) return num();
    for (const lit of ["true", "false", "null"]) if (text.startsWith(lit, i)) { i += lit.length; return null; }
    return err("token");
  };
  const e = value();
  if (e) return e;
  ws();
  return i < n ? err("extra") : null;
}

export function parseJson(text: string): { ok: true; value: unknown } | { ok: false; err: JsonErr } {
  try { return { ok: true, value: JSON.parse(text) }; } catch {
    const loc = locateJsonError(text) ?? { pos: 0, code: "token" as JsonErrCode };
    let line = 1, col = 1;
    for (let i = 0; i < Math.min(loc.pos, text.length); i++) { if (text[i] === "\n") { line++; col = 1; } else col++; }
    return { ok: false, err: { code: loc.code, found: loc.pos < text.length ? text[loc.pos] : "", line, col, pos: loc.pos } };
  }
}

/** Perbaiki "JSON longgar": komentar baris dan blok, koma berlebih, kutip tunggal, kunci tanpa kutip, True/False/None. */
export function repairJson(text: string): string {
  let out = "";
  let i = 0;
  const n = text.length;
  while (i < n) {
    const c = text[i];
    if (c === '"' || c === "'") {
      let j = i + 1, body = "";
      while (j < n && text[j] !== c) { if (text[j] === "\\" && j + 1 < n) { body += text[j] + text[j + 1]; j += 2; } else { body += text[j]; j++; } }
      if (c === "'") body = body.replace(/\\'/g, "'").replace(/(?<!\\)"/g, '\\"');
      out += `"${body}"`;
      i = j + 1;
    } else if (c === "/" && text[i + 1] === "/") { while (i < n && text[i] !== "\n") i++; }
    else if (c === "/" && text[i + 1] === "*") { const e = text.indexOf("*/", i + 2); i = e < 0 ? n : e + 2; }
    else if (/[A-Za-z_$]/.test(c)) {
      let j = i; while (j < n && /[\w$]/.test(text[j])) j++;
      const word = text.slice(i, j);
      let k = j; while (k < n && /\s/.test(text[k])) k++;
      if (text[k] === ":") out += `"${word}"`;
      else out += ({ True: "true", False: "false", None: "null", undefined: "null", NaN: "null" } as Record<string, string>)[word] ?? word;
      i = j;
    } else { out += c; i++; }
  }
  return out.replace(/,(\s*[}\]])/g, "$1");
}

export function sortKeysDeep(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sortKeysDeep);
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return Object.fromEntries(Object.keys(o).sort((a, b) => a.localeCompare(b)).map((k) => [k, sortKeysDeep(o[k])]));
  }
  return v;
}

export function jsonStats(v: unknown): { keys: number; depth: number; nodes: number } {
  let keys = 0, nodes = 0;
  const walk = (x: unknown, d: number): number => {
    nodes++;
    if (Array.isArray(x)) return x.reduce<number>((m, i) => Math.max(m, walk(i, d + 1)), d);
    if (x && typeof x === "object") { const o = x as Record<string, unknown>; const ks = Object.keys(o); keys += ks.length; return ks.reduce((m, k) => Math.max(m, walk(o[k], d + 1)), d); }
    return d;
  };
  const depth = walk(v, 0);
  return { keys, nodes, depth };
}

/** Ambil nilai dengan path sederhana: a.b[0].c  atau  ["kunci spasi"].x */
export function queryPath(v: unknown, path: string): { ok: true; value: unknown } | { ok: false } {
  const toks: (string | number)[] = [];
  const re = /\[\s*(\d+)\s*\]|\[\s*"((?:[^"\\]|\\.)*)"\s*\]|\.?([^.[\]]+)/g;
  let m: RegExpExecArray | null;
  const p = path.trim().replace(/^\$\.?/, "");
  while (p && (m = re.exec(p))) toks.push(m[1] !== undefined ? Number(m[1]) : m[2] !== undefined ? m[2].replace(/\\"/g, '"') : m[3]);
  let cur: unknown = v;
  for (const t of toks) {
    if (cur === null || typeof cur !== "object") return { ok: false };
    const o = cur as Record<string | number, unknown>;
    if (!(t in o)) return { ok: false };
    cur = o[t];
  }
  return { ok: true, value: cur };
}

const csvCell = (v: unknown): string => {
  const s = v === null || v === undefined ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** Array objek → CSV (kolom = gabungan semua kunci tingkat atas). */
export function jsonToCsv(v: unknown): string | null {
  const rows = Array.isArray(v) ? v : [v];
  if (!rows.length || rows.some((r) => r === null || typeof r !== "object" || Array.isArray(r))) return null;
  const cols: string[] = [];
  for (const r of rows as Record<string, unknown>[]) for (const k of Object.keys(r)) if (!cols.includes(k)) cols.push(k);
  return [cols.map(csvCell).join(","), ...(rows as Record<string, unknown>[]).map((r) => cols.map((c) => csvCell(r[c])).join(","))].join("\n");
}

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", q = false;
  const src = text.replace(/^\ufeff/, "");
  const delim = (src.split("\n", 1)[0].match(/;/g)?.length ?? 0) > (src.split("\n", 1)[0].match(/,/g)?.length ?? 0) ? ";" : (src.split("\n", 1)[0].includes("\t") ? "\t" : ",");
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (q) { if (c === '"') { if (src[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === delim) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && src[i + 1] === "\n") i++; row.push(cell); cell = ""; if (row.some((x) => x !== "") || row.length > 1) rows.push(row); row = []; }
    else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x !== "") || row.length > 1) rows.push(row);
  return rows;
}

export function csvToJson(text: string): unknown[] | null {
  const rows = parseCsv(text);
  if (rows.length < 1) return null;
  const head = rows[0].map((h, i) => h.trim() || `kolom${i + 1}`);
  return rows.slice(1).map((r) => Object.fromEntries(head.map((h, i) => {
    const raw = r[i] ?? "";
    const num = raw.trim() !== "" && /^-?\d+(\.\d+)?$/.test(raw.trim()) && !/^0\d/.test(raw.trim()) ? Number(raw) : raw;
    return [h, num];
  })));
}

// ─────────────────────────────────────────────── Hash & JWT

export type HashAlg = "SHA-1" | "SHA-256" | "SHA-384" | "SHA-512";
const hex = (b: ArrayBuffer): string => Array.from(new Uint8Array(b)).map((x) => x.toString(16).padStart(2, "0")).join("");

export async function digest(alg: HashAlg, data: Uint8Array): Promise<string> { return hex(await crypto.subtle.digest(alg, data as BufferSource)); }
export async function hmac(alg: HashAlg, key: string, data: Uint8Array): Promise<string> {
  const k = await crypto.subtle.importKey("raw", enc.encode(key) as BufferSource, { name: "HMAC", hash: alg }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", k, data as BufferSource));
}
export const utf8 = (t: string): Uint8Array => enc.encode(t);

export interface Jwt { header: unknown; payload: unknown; signature: string; parts: number }
export function decodeJwt(token: string): Jwt | { error: string } {
  const parts = token.trim().replace(/^Bearer\s+/i, "").split(".");
  if (parts.length < 2 || parts.length > 3) return { error: "format" };
  try {
    const header = JSON.parse(base64ToText(parts[0]));
    const payload = JSON.parse(base64ToText(parts[1]));
    return { header, payload, signature: parts[2] ?? "", parts: parts.length };
  } catch { return { error: "isi" }; }
}

export function sniffMime(b: Uint8Array): string {
  const h = (n: number) => Array.from(b.subarray(0, n)).map((x) => x.toString(16).padStart(2, "0")).join("");
  const s = h(12);
  if (s.startsWith("89504e47")) return "image/png";
  if (s.startsWith("ffd8ff")) return "image/jpeg";
  if (s.startsWith("47494638")) return "image/gif";
  if (s.startsWith("25504446")) return "application/pdf";
  if (s.startsWith("504b0304")) return "application/zip";
  if (s.startsWith("52494646") && s.slice(16, 24) === "57454250") return "image/webp";
  if (s.startsWith("494433") || s.startsWith("fffb")) return "audio/mpeg";
  if (s.startsWith("4f676753")) return "audio/ogg";
  if (s.startsWith("1a45dfa3")) return "video/webm";
  if (s.slice(8, 16) === "66747970") return "video/mp4";
  try { const t = dec.decode(b.subarray(0, 4096)); if (/^\s*[[{]/.test(t)) return "application/json"; if (/^\s*<svg/i.test(t)) return "image/svg+xml"; if (!/[\u0000-\u0008]/.test(t)) return "text/plain"; } catch { /* biner */ }
  return "application/octet-stream";
}
