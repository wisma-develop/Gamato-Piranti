// Generator & penilai kata sandi. Semua acak berasal dari crypto.getRandomValues dengan rejection sampling (tanpa modulo bias).

export function randInt(max: number): number {
  if (max <= 0 || max > 2 ** 32) throw new RangeError("max");
  const lim = Math.floor(2 ** 32 / max) * max;
  const buf = new Uint32Array(1);
  do { crypto.getRandomValues(buf); } while (buf[0] >= lim);
  return buf[0] % max;
}
const pickOf = (s: string): string => s[randInt(s.length)];
function shuffleInPlace<T>(a: T[]): T[] { for (let i = a.length - 1; i > 0; i--) { const j = randInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }

export const SETS = {
  upper: "ABCDEFGHIJKLMNOPQRSTUVWXYZ",
  lower: "abcdefghijklmnopqrstuvwxyz",
  digit: "0123456789",
  symbol: "!@#$%^&*()-_=+[]{};:,.?/~",
} as const;
const AMBIGUOUS = /[Il1O0oS5Z2B8|`'"]/g;

export interface PwOpts { length: number; upper: boolean; lower: boolean; digit: boolean; symbol: boolean; noAmbiguous: boolean; customSymbols: string; exclude: string; noRepeat: boolean; startLetter: boolean }
export const defaultPw = (): PwOpts => ({ length: 16, upper: true, lower: true, digit: true, symbol: false, noAmbiguous: true, customSymbols: "", exclude: "", noRepeat: false, startLetter: false });

export function charPools(o: PwOpts): string[] {
  const clean = (s: string) => Array.from(new Set(Array.from(s))).filter((c) => !o.exclude.includes(c) && !(o.noAmbiguous && new RegExp(AMBIGUOUS.source).test(c))).join("");
  const pools: string[] = [];
  if (o.upper) pools.push(clean(SETS.upper));
  if (o.lower) pools.push(clean(SETS.lower));
  if (o.digit) pools.push(clean(SETS.digit));
  if (o.symbol) pools.push(clean(o.customSymbols.trim() ? o.customSymbols : SETS.symbol));
  return pools.filter(Boolean);
}

export function poolSize(o: PwOpts): number { return new Set(charPools(o).join("")).size; }

/** Menghasilkan satu kata sandi; menjamin minimal satu karakter dari tiap kelompok yang dipilih. Null bila tidak ada karakter. */
export function genPassword(o: PwOpts): string | null {
  const pools = charPools(o);
  const all = Array.from(new Set(pools.join("")));
  if (!all.length) return null;
  const len = Math.max(pools.length, Math.min(256, Math.floor(o.length)));
  for (let attempt = 0; attempt < 200; attempt++) {
    const out: string[] = pools.map((p) => pickOf(p));
    while (out.length < len) out.push(all[randInt(all.length)]);
    shuffleInPlace(out);
    if (o.startLetter) {
      const letters = out.findIndex((c) => /[A-Za-z]/.test(c));
      if (letters > 0) [out[0], out[letters]] = [out[letters], out[0]];
      if (!/[A-Za-z]/.test(out[0]) && (o.upper || o.lower)) continue;
    }
    if (o.noRepeat) { let bad = false; for (let i = 1; i < out.length; i++) if (out[i] === out[i - 1]) bad = true; if (bad) continue; }
    return out.join("");
  }
  return null;
}

export const entropyBits = (pool: number, len: number): number => (pool > 1 ? len * Math.log2(pool) : 0);

// ───────────────────────────────────────── passphrase (suku kata)
const CONS = "bcdfghjklmnprstvwyz";
const VOW = "aiueo";
export const SYLLABLES = CONS.length * VOW.length; // 95

export interface PhraseOpts { words: number; sylPerWord: number; sep: string; capitalize: boolean; addNumber: boolean }
export const defaultPhrase = (): PhraseOpts => ({ words: 4, sylPerWord: 3, sep: "-", capitalize: false, addNumber: false });
export function genPassphrase(o: PhraseOpts): { text: string; bits: number } {
  const w = Math.max(1, Math.min(12, Math.floor(o.words))), s = Math.max(2, Math.min(5, Math.floor(o.sylPerWord)));
  const words = Array.from({ length: w }, () => { let x = ""; for (let i = 0; i < s; i++) x += pickOf(CONS) + pickOf(VOW); return o.capitalize ? x[0].toUpperCase() + x.slice(1) : x; });
  let text = words.join(o.sep);
  let bits = w * s * Math.log2(SYLLABLES);
  if (o.addNumber) { const n = randInt(100); text += o.sep + String(n).padStart(2, "0"); bits += Math.log2(100); }
  return { text, bits };
}

// ───────────────────────────────────────── PIN
export function genPin(len: number, noPatterns: boolean): string {
  const n = Math.max(3, Math.min(16, Math.floor(len)));
  for (let a = 0; a < 500; a++) {
    let s = "";
    for (let i = 0; i < n; i++) s += randInt(10);
    if (!noPatterns) return s;
    const d = Array.from(s, Number);
    const repeated = d.every((x) => x === d[0]);
    const asc = d.every((x, i) => i === 0 || x === d[i - 1] + 1), desc = d.every((x, i) => i === 0 || x === d[i - 1] - 1);
    if (!repeated && !asc && !desc) return s;
  }
  return "";
}

// ───────────────────────────────────────── token & UUID
export type TokenFormat = "hex" | "base64" | "urlsafe" | "base32" | "alnum";
export function genToken(bytes: number, fmt: TokenFormat): string {
  const n = Math.max(4, Math.min(256, Math.floor(bytes)));
  if (fmt === "alnum") { const a = SETS.upper + SETS.lower + SETS.digit; let s = ""; for (let i = 0; i < n; i++) s += a[randInt(a.length)]; return s; }
  const b = new Uint8Array(n);
  crypto.getRandomValues(b);
  if (fmt === "hex") return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  if (fmt === "base32") { const A = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"; let bits = 0, v = 0, s = ""; for (const x of b) { v = (v << 8) | x; bits += 8; while (bits >= 5) { s += A[(v >>> (bits - 5)) & 31]; bits -= 5; } } if (bits > 0) s += A[(v << (5 - bits)) & 31]; return s; }
  let bin = ""; b.forEach((x) => { bin += String.fromCharCode(x); });
  const b64 = btoa(bin);
  return fmt === "base64" ? b64 : b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export const uuidV4 = (): string => crypto.randomUUID();
export function uuidV7(now = Date.now()): string {
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  const ts = BigInt(now);
  for (let i = 0; i < 6; i++) b[i] = Number((ts >> BigInt(8 * (5 - i))) & 0xffn);
  b[6] = (b[6] & 0x0f) | 0x70;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

// ───────────────────────────────────────── penilaian
const COMMON = new Set(["password", "123456", "12345678", "123456789", "qwerty", "abc123", "111111", "password1", "iloveyou", "admin", "welcome", "letmein", "monkey", "dragon", "sandi", "kata sandi", "rahasia", "indonesia", "bismillah", "sayang", "123123", "000000", "qwerty123", "1q2w3e4r", "passw0rd", "p@ssw0rd", "admin123", "12345", "1234567890", "qazwsx", "zxcvbnm", "asdfghjkl"]);

export interface Rating { bits: number; level: 0 | 1 | 2 | 3 | 4; pool: number; flags: string[] }
export function ratePassword(pw: string): Rating {
  const flags: string[] = [];
  if (!pw) return { bits: 0, level: 0, pool: 0, flags };
  let pool = 0;
  if (/[a-z]/.test(pw)) pool += 26;
  if (/[A-Z]/.test(pw)) pool += 26;
  if (/\d/.test(pw)) pool += 10;
  if (/[^A-Za-z0-9]/.test(pw)) pool += 33;
  let bits = entropyBits(pool, pw.length);
  const lower = pw.toLowerCase();
  if (COMMON.has(lower)) { bits = Math.min(bits, 8); flags.push("common"); }
  if (/^(.)\1+$/.test(pw)) { bits = Math.min(bits, 6); flags.push("repeat"); }
  else if (/(.)\1{2,}/.test(pw)) { bits -= 6; flags.push("runs"); }
  const seqs = ["0123456789", "abcdefghijklmnopqrstuvwxyz", "qwertyuiop", "asdfghjkl", "zxcvbnm"];
  for (const q of seqs) for (let i = 0; i + 4 <= q.length; i++) { const f = q.slice(i, i + 4); if (lower.includes(f) || lower.includes([...f].reverse().join(""))) { bits -= 8; flags.push("sequence"); break; } }
  if (/^\d+$/.test(pw)) flags.push("digitsOnly");
  if (/^[a-zA-Z]+$/.test(pw)) flags.push("lettersOnly");
  if (pw.length < 8) flags.push("short");
  bits = Math.max(0, bits);
  const level = bits < 28 ? 0 : bits < 40 ? 1 : bits < 60 ? 2 : bits < 80 ? 3 : 4;
  return { bits, level: level as Rating["level"], pool, flags: Array.from(new Set(flags)) };
}

/** Perkiraan waktu tebak pada serangan offline 10^10 tebakan/detik (rata-rata = setengah ruang). */
export function crackSeconds(bits: number): number { return Math.pow(2, Math.max(0, bits - 1)) / 1e10; }
