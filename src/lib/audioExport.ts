// Mesin ekspor audio terpadu — dipakai Konversi Audio, Ekstrak Audio, dan Edit Audio.
//
// Semua format di-encode di browser, TIDAK real-time:
//   MP3  → LAME (lamejs, JS murni)             WAV  → penulis RIFF buatan sendiri (16/24-bit PCM, 32-bit float)
//   FLAC → encoder buatan sendiri (di bawah)    Opus → WebCodecs AudioEncoder + muxer Ogg buatan sendiri
//   M4A  → AAC lewat mediabunny (+ encoder WASM bila browser tak punya)
// Tag metadata (judul, artis, album, tahun, genre, komentar, nomor trek, sampul) ditulis ke tiap format
// yang mendukungnya: ID3v2.3 (MP3), VORBIS_COMMENT + PICTURE (FLAC), OpusTags (Opus), LIST/INFO (WAV), ilst (M4A).

import { PCM, pcmFrames, resamplePcm, toMono, toStereo, normalizePeak, slicePcm, encodeWavPcm, yieldUi } from "@/lib/audioEditEngine";
import { tr } from "@/i18n";

/* ───────────────────────────── tipe publik ───────────────────────────── */

export type OutFormat = "mp3" | "wav" | "flac" | "opus" | "m4a";

export interface AudioTags {
  title?: string;
  artist?: string;
  album?: string;
  year?: string;
  genre?: string;
  comment?: string;
  track?: string;
  cover?: { data: Uint8Array; mime: string };
}

export interface ExportSpec {
  format: OutFormat;
  /** MP3 / Opus / AAC (kbps total) */
  kbps?: number;
  /** WAV: 16 | 24 | 32 (float). FLAC: 16 | 24 */
  depth?: 16 | 24 | 32;
  /** 0 = pertahankan */
  sampleRate?: number;
  channels?: "keep" | "mono" | "stereo";
  /** puncak ternormalisasi ke dB (mis. -1); undefined = tidak */
  normalizeDb?: number;
  dither?: boolean;
  /** detik */
  start?: number;
  end?: number;
  tags?: AudioTags;
  opusApplication?: "audio" | "voip";
  onProgress?: (f: number) => void;
  signal?: { cancelled: boolean };
}

export interface ExportResult {
  blob: Blob;
  ext: string;
  mime: string;
  label: string;
  /** laju sampel/kanal/bitrate efektif — ditampilkan ke pengguna */
  info: string;
}

export const FORMAT_META: Record<OutFormat, { label: string; ext: string; mime: string }> = {
  mp3: { label: "MP3", ext: "mp3", mime: "audio/mpeg" },
  wav: { label: "WAV", ext: "wav", mime: "audio/wav" },
  flac: { label: "FLAC", ext: "flac", mime: "audio/flac" },
  opus: { label: "Opus (.opus)", ext: "opus", mime: "audio/ogg" },
  m4a: { label: "AAC (.m4a)", ext: "m4a", mime: "audio/mp4" },
};

export interface ExportCaps {
  opus: boolean;
  m4a: boolean;
}

let capsCache: Promise<ExportCaps> | null = null;
/**
 * Memeriksa (sekali) encoder mana yang tersedia di browser ini — TANPA memuat modul berat apa pun
 * (encoder AAC WASM ±240 KB baru dimuat saat benar-benar mengekspor M4A).
 */
export function detectExportCaps(): Promise<ExportCaps> {
  if (!capsCache) {
    capsCache = (async () => {
      let opus = false;
      try {
        opus = typeof AudioEncoder !== "undefined" && !!(await AudioEncoder.isConfigSupported({ codec: "opus", sampleRate: 48000, numberOfChannels: 2, bitrate: 96000 })).supported;
      } catch { opus = false; }
      // AAC: encoder asli bila ada, kalau tidak encoder WASM bawaan (butuh WebAssembly)
      const m4a = typeof WebAssembly !== "undefined" || typeof AudioEncoder !== "undefined";
      return { opus, m4a };
    })();
  }
  return capsCache;
}

const cancelCheck = (s?: { cancelled: boolean }) => {
  if (s?.cancelled) throw new Error(tr("Dibatalkan."));
};

/* ───────────────────────────── utilitas byte ───────────────────────────── */

const te = new TextEncoder();
const u32le = (n: number) => new Uint8Array([n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255]);
const u32be = (n: number) => new Uint8Array([(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]);

function concatBytes(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((a, p) => a + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

const hasTags = (t?: AudioTags): t is AudioTags => !!t && !!(t.title || t.artist || t.album || t.year || t.genre || t.comment || t.track || t.cover);

/** Pasangan KEY=value gaya Vorbis (dipakai FLAC & Opus). */
export function vorbisComments(t: AudioTags): string[] {
  const out: string[] = [];
  const add = (k: string, v?: string) => { if (v && v.trim()) out.push(`${k}=${v.trim()}`); };
  add("TITLE", t.title); add("ARTIST", t.artist); add("ALBUM", t.album); add("DATE", t.year);
  add("GENRE", t.genre); add("COMMENT", t.comment); add("TRACKNUMBER", t.track);
  return out;
}

function vorbisCommentBody(vendor: string, comments: string[]): Uint8Array {
  const v = te.encode(vendor);
  const parts: Uint8Array[] = [u32le(v.length), v, u32le(comments.length)];
  for (const c of comments) { const b = te.encode(c); parts.push(u32le(b.length), b); }
  return concatBytes(parts);
}

/* ───────────────────────────── ID3v2.3 (MP3) ───────────────────────────── */

function syncsafe(n: number): Uint8Array {
  return new Uint8Array([(n >> 21) & 0x7f, (n >> 14) & 0x7f, (n >> 7) & 0x7f, n & 0x7f]);
}

function utf16Text(s: string): Uint8Array {
  const out = new Uint8Array(2 + s.length * 2);
  out[0] = 0xff; out[1] = 0xfe;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); out[2 + i * 2] = c & 255; out[3 + i * 2] = c >> 8; }
  return out;
}

function id3Frame(id: string, body: Uint8Array): Uint8Array {
  return concatBytes([te.encode(id), u32be(body.length), new Uint8Array([0, 0]), body]);
}

/** Header ID3v2.3 yang ditempel di depan aliran MP3. */
export function buildId3v2(t: AudioTags): Uint8Array {
  const frames: Uint8Array[] = [];
  const text = (id: string, v?: string) => {
    if (v && v.trim()) frames.push(id3Frame(id, concatBytes([new Uint8Array([1]), utf16Text(v.trim())])));
  };
  text("TIT2", t.title); text("TPE1", t.artist); text("TALB", t.album); text("TYER", t.year);
  text("TCON", t.genre); text("TRCK", t.track);
  if (t.comment && t.comment.trim()) {
    // COMM: encoding(1) + language(3) + short desc (UTF-16 kosong + terminator) + teks
    frames.push(id3Frame("COMM", concatBytes([new Uint8Array([1]), te.encode("ind"), new Uint8Array([0xff, 0xfe, 0, 0]), utf16Text(t.comment.trim())])));
  }
  if (t.cover) {
    frames.push(id3Frame("APIC", concatBytes([new Uint8Array([0]), te.encode(t.cover.mime), new Uint8Array([0, 3, 0]), t.cover.data])));
  }
  const body = concatBytes(frames);
  return concatBytes([te.encode("ID3"), new Uint8Array([3, 0, 0]), syncsafe(body.length), body]);
}

/* ───────────────────────────── WAV LIST/INFO ───────────────────────────── */

async function withWavInfo(wav: Blob, t: AudioTags): Promise<Blob> {
  const items: [string, string | undefined][] = [["INAM", t.title], ["IART", t.artist], ["IPRD", t.album], ["ICRD", t.year], ["IGNR", t.genre], ["ICMT", t.comment], ["ITRK", t.track]];
  const subs: Uint8Array[] = [];
  for (const [id, v] of items) {
    if (!v || !v.trim()) continue;
    const b = te.encode(v.trim() + "\0");
    const pad = b.length % 2 ? 1 : 0;
    subs.push(concatBytes([te.encode(id), u32le(b.length), b, new Uint8Array(pad)]));
  }
  if (!subs.length) return wav;
  const listBody = concatBytes([te.encode("INFO"), ...subs]);
  const list = concatBytes([te.encode("LIST"), u32le(listBody.length), listBody]);
  const head = new DataView(await wav.slice(0, 12).arrayBuffer());
  const newSize = head.getUint32(4, true) + list.length;
  const riff = new Uint8Array(await wav.slice(0, 12).arrayBuffer());
  riff.set(u32le(newSize), 4);
  return new Blob([riff as BlobPart, wav.slice(12), list as BlobPart], { type: "audio/wav" });
}

/* ───────────────────────────── FLAC ───────────────────────────── */

class BitWriter {
  buf: Uint8Array;
  pos = 0;
  private acc = 0;
  private nb = 0;
  constructor(cap = 1 << 16) { this.buf = new Uint8Array(cap); }
  private ensure(extra: number) {
    if (this.pos + extra <= this.buf.length) return;
    const nb = new Uint8Array(Math.max(this.buf.length * 2, this.pos + extra + 1024));
    nb.set(this.buf.subarray(0, this.pos));
    this.buf = nb;
  }
  /** n ≤ 24, 0 ≤ v < 2^n */
  private put(v: number, n: number) {
    this.acc = this.acc * 2 ** n + v;
    this.nb += n;
    this.ensure(8);
    while (this.nb >= 8) {
      const sh = 2 ** (this.nb - 8);
      const byte = Math.floor(this.acc / sh);
      this.buf[this.pos++] = byte & 255;
      this.acc -= byte * sh;
      this.nb -= 8;
    }
  }
  write(v: number, n: number) {
    if (n <= 0) return;
    if (n > 24) { const hi = Math.floor(v / 65536); this.put(hi, n - 16); this.put(v - hi * 65536, 16); } else this.put(v, n);
  }
  /** bilangan bertanda n-bit (komplemen dua) */
  writeSigned(v: number, n: number) { this.write(v < 0 ? v + 2 ** n : v, n); }
  unary(q: number) { while (q >= 24) { this.put(0, 24); q -= 24; } this.put(1, q + 1); }
  alignZero() { if (this.nb) this.put(0, 8 - this.nb); }
  bytes(): Uint8Array { return this.buf.subarray(0, this.pos); }
}

let crc8Table: Uint8Array | null = null;
function crc8(b: Uint8Array): number {
  if (!crc8Table) {
    crc8Table = new Uint8Array(256);
    for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 0x80 ? ((c << 1) ^ 0x07) & 255 : (c << 1) & 255; crc8Table[i] = c; }
  }
  let c = 0;
  for (let i = 0; i < b.length; i++) c = crc8Table[c ^ b[i]];
  return c;
}
let crc16Table: Uint16Array | null = null;
function crc16(b: Uint8Array): number {
  if (!crc16Table) {
    crc16Table = new Uint16Array(256);
    for (let i = 0; i < 256; i++) { let c = i << 8; for (let k = 0; k < 8; k++) c = c & 0x8000 ? ((c << 1) ^ 0x8005) & 0xffff : (c << 1) & 0xffff; crc16Table[i] = c; }
  }
  let c = 0;
  for (let i = 0; i < b.length; i++) c = ((c << 8) & 0xffff) ^ crc16Table[((c >> 8) ^ b[i]) & 255];
  return c;
}

const FLAC_BLOCK = 4096;

interface SubframePlan {
  bits: number;
  write: (w: BitWriter) => void;
}

/** Merencanakan subframe terbaik (konstan / FIXED order 0–4 + Rice berpartisi / verbatim) untuk satu kanal. */
function planSubframe(x: Int32Array, bps: number): SubframePlan {
  const n = x.length;
  let allSame = true;
  for (let i = 1; i < n; i++) if (x[i] !== x[0]) { allSame = false; break; }
  if (allSame) return { bits: 8 + bps, write: (w) => { w.write(0, 8); w.writeSigned(x[0], bps); } };

  let best: { order: number; res: Int32Array; sumAbs: number } | null = null;
  const maxOrder = Math.min(4, n - 1);
  let prev: Int32Array = x;
  for (let order = 0; order <= maxOrder; order++) {
    let res: Int32Array;
    if (order === 0) res = x;
    else {
      res = new Int32Array(n);
      for (let i = order; i < n; i++) res[i] = prev[i] - prev[i - 1];
      // (prev sudah residual orde sebelumnya, indeks < order tidak dipakai)
    }
    let s = 0;
    for (let i = order; i < n; i++) s += Math.abs(res[i]);
    if (!best || s < best.sumAbs) best = { order, res, sumAbs: s };
    prev = res;
  }
  const { order, res } = best!;

  // pencarian partisi Rice
  const u = new Float64Array(n);
  for (let i = order; i < n; i++) { const r = res[i]; u[i] = r >= 0 ? 2 * r : -2 * r - 1; }
  const cost = (sum: number, cnt: number, k: number) => cnt * (k + 1) + Math.floor(sum / 2 ** k);
  const bestK = (sum: number, cnt: number): { k: number; bits: number } => {
    if (cnt <= 0) return { k: 0, bits: 0 };
    const mean = sum / cnt;
    const est = mean < 1 ? 0 : Math.min(30, Math.floor(Math.log2(mean)));
    let bk = 0, bb = Infinity;
    for (let k = Math.max(0, est - 1); k <= Math.min(30, est + 1); k++) { const b = cost(sum, cnt, k); if (b < bb) { bb = b; bk = k; } }
    return { k: bk, bits: bb };
  };
  let bestPo = 0, bestBits = Infinity, bestParams: number[] = [];
  for (let po = 0; po <= 6; po++) {
    const parts = 1 << po;
    if (n % parts !== 0 || n / parts <= order) break;
    const psz = n / parts;
    let bits = 0;
    const params: number[] = [];
    for (let p = 0; p < parts; p++) {
      const a = p === 0 ? order : p * psz;
      const b = (p + 1) * psz;
      let sum = 0;
      for (let i = a; i < b; i++) sum += u[i];
      const r = bestK(sum, b - a);
      bits += r.bits + 5;
      params.push(r.k);
    }
    if (bits < bestBits) { bestBits = bits; bestPo = po; bestParams = params; }
  }
  const fixedBits = 8 + order * bps + 2 + 4 + bestBits;
  const verbatimBits = 8 + n * bps;
  if (!isFinite(bestBits) || verbatimBits <= fixedBits) {
    return { bits: verbatimBits, write: (w) => { w.write(1 << 1, 8); for (let i = 0; i < n; i++) w.writeSigned(x[i], bps); } };
  }
  return {
    bits: fixedBits,
    write: (w) => {
      w.write(((8 + order) << 1) & 0xff, 8); // 0 + 001ooo + wasted 0
      for (let i = 0; i < order; i++) w.writeSigned(x[i], bps);
      w.write(1, 2); // RICE2 (parameter 5-bit)
      w.write(bestPo, 4);
      const parts = 1 << bestPo;
      const psz = n / parts;
      for (let p = 0; p < parts; p++) {
        const k = bestParams[p];
        w.write(k, 5);
        const a = p === 0 ? order : p * psz;
        const b = (p + 1) * psz;
        for (let i = a; i < b; i++) {
          const v = u[i];
          const q = Math.floor(v / 2 ** k);
          w.unary(q);
          if (k > 0) w.write(v - q * 2 ** k, k);
        }
      }
    },
  };
}

function utf8Number(n: number): number[] {
  if (n < 0x80) return [n];
  if (n < 0x800) return [0xc0 | (n >> 6), 0x80 | (n & 63)];
  if (n < 0x10000) return [0xe0 | (n >> 12), 0x80 | ((n >> 6) & 63), 0x80 | (n & 63)];
  if (n < 0x200000) return [0xf0 | (n >> 18), 0x80 | ((n >> 12) & 63), 0x80 | ((n >> 6) & 63), 0x80 | (n & 63)];
  if (n < 0x4000000) return [0xf8 | (n >> 24), 0x80 | ((n >> 18) & 63), 0x80 | ((n >> 12) & 63), 0x80 | ((n >> 6) & 63), 0x80 | (n & 63)];
  return [0xfc | (n >> 30), 0x80 | ((n >> 24) & 63), 0x80 | ((n >> 18) & 63), 0x80 | ((n >> 12) & 63), 0x80 | ((n >> 6) & 63), 0x80 | (n & 63)];
}

export interface FlacOptions {
  depth: 16 | 24;
  tags?: AudioTags;
  dither?: boolean;
  onProgress?: (f: number) => void;
  signal?: { cancelled: boolean };
}

/** Encoder FLAC lossless buatan sendiri (stereo decorrelation + prediktor FIXED + Rice berpartisi). */
export async function encodeFlac(pcm: PCM, o: FlacOptions): Promise<Blob> {
  const nCh = Math.min(pcm.channels.length, 8);
  const total = pcmFrames(pcm);
  if (!nCh || !total) throw new Error(tr("Audio kosong."));
  const bps = o.depth;
  const scale = bps === 16 ? 32768 : 8388608;
  const maxV = scale - 1;

  const parts: Uint8Array[] = [te.encode("fLaC")];
  const tagsOn = hasTags(o.tags);
  const sr = pcm.sampleRate;
  if (sr > 655350) throw new Error(tr("Laju sampel terlalu tinggi untuk FLAC."));

  // STREAMINFO (34 byte)
  const si = new BitWriter(64);
  const blk = Math.min(FLAC_BLOCK, total);
  si.write(blk, 16); si.write(blk, 16); si.write(0, 24); si.write(0, 24);
  si.write(sr, 20); si.write(nCh - 1, 3); si.write(bps - 1, 5);
  si.write(Math.floor(total / 2 ** 32), 4); si.write(total >>> 0, 32);
  for (let i = 0; i < 16; i++) si.write(0, 8); // MD5 tidak dihitung (nol = "tidak diketahui")
  const siBytes = si.bytes().slice();
  parts.push(new Uint8Array([tagsOn ? 0x00 : 0x80, 0, 0, 34]), siBytes);
  if (tagsOn) {
    const t = o.tags!;
    const vc = vorbisCommentBody("Gamato Piranti", vorbisComments(t));
    if (t.cover) {
      const mime = te.encode(t.cover.mime);
      const pic = concatBytes([u32be(3), u32be(mime.length), mime, u32be(0), u32be(0), u32be(0), u32be(24), u32be(0), u32be(t.cover.data.length), t.cover.data]);
      parts.push(new Uint8Array([4, (vc.length >> 16) & 255, (vc.length >> 8) & 255, vc.length & 255]), vc);
      parts.push(new Uint8Array([0x80 | 6, (pic.length >> 16) & 255, (pic.length >> 8) & 255, pic.length & 255]), pic);
    } else {
      parts.push(new Uint8Array([0x80 | 4, (vc.length >> 16) & 255, (vc.length >> 8) & 255, vc.length & 255]), vc);
    }
  }

  const q = (x: number, ditherAmt: number): number => {
    let v = Math.round(Math.max(-1, Math.min(1, x)) * scale + ditherAmt);
    return v > maxV ? maxV : v < -scale ? -scale : v;
  };
  const dith = !!o.dither;

  let frameNo = 0;
  let sinceYield = 0;
  for (let off = 0; off < total; off += FLAC_BLOCK, frameNo++) {
    cancelCheck(o.signal);
    const n = Math.min(FLAC_BLOCK, total - off);
    const ch: Int32Array[] = [];
    for (let c = 0; c < nCh; c++) {
      const a = new Int32Array(n);
      const src = pcm.channels[c];
      for (let i = 0; i < n; i++) a[i] = q(src[off + i], dith ? Math.random() - Math.random() : 0);
      ch.push(a);
    }

    // pilih penugasan kanal
    let assign = nCh - 1; // independen
    let plans: SubframePlan[];
    let bpsList: number[];
    if (nCh === 2) {
      const L = ch[0], R = ch[1];
      const M = new Int32Array(n), S = new Int32Array(n);
      for (let i = 0; i < n; i++) { M[i] = (L[i] + R[i]) >> 1; S[i] = L[i] - R[i]; }
      const pL = planSubframe(L, bps), pR = planSubframe(R, bps), pM = planSubframe(M, bps), pS = planSubframe(S, bps + 1);
      const opts = [
        { a: 1, bits: pL.bits + pR.bits, p: [pL, pR], b: [bps, bps] },
        { a: 8, bits: pL.bits + pS.bits, p: [pL, pS], b: [bps, bps + 1] },
        { a: 9, bits: pS.bits + pR.bits, p: [pS, pR], b: [bps + 1, bps] },
        { a: 10, bits: pM.bits + pS.bits, p: [pM, pS], b: [bps, bps + 1] },
      ];
      const best = opts.reduce((m, x) => (x.bits < m.bits ? x : m));
      assign = best.a; plans = best.p; bpsList = best.b;
    } else {
      plans = ch.map((c) => planSubframe(c, bps));
      bpsList = ch.map(() => bps);
    }

    const w = new BitWriter(1 << 15);
    w.write(0xfff8, 16); // sync + ukuran blok tetap
    const bsCode = n === FLAC_BLOCK ? 12 : 7;
    w.write(bsCode, 4);
    w.write(0, 4); // laju sampel dari STREAMINFO
    w.write(assign, 4);
    w.write(bps === 16 ? 4 : 6, 3);
    w.write(0, 1);
    for (const b of utf8Number(frameNo)) w.write(b, 8);
    if (bsCode === 7) w.write(n - 1, 16);
    w.write(crc8(w.bytes()), 8);
    for (const p of plans) p.write(w);
    w.alignZero();
    w.write(crc16(w.bytes()), 16);
    parts.push(w.bytes().slice());
    void bpsList;

    if (++sinceYield >= 24) {
      sinceYield = 0;
      o.onProgress?.(Math.min(0.99, off / total));
      await yieldUi();
    }
  }
  o.onProgress?.(1);
  return new Blob(parts as BlobPart[], { type: "audio/flac" });
}

/* ───────────────────────────── M4A (AAC) ───────────────────────────── */

const AAC_RATES = [8000, 11025, 12000, 16000, 22050, 24000, 32000, 44100, 48000];

export async function encodeM4a(pcm: PCM, o: { kbps: number; tags?: AudioTags; onProgress?: (f: number) => void; signal?: { cancelled: boolean } }): Promise<Blob> {
  const mb = await import("mediabunny");
  const { ensureAacEncoder } = await import("@/lib/videoContainer");
  if (!(await ensureAacEncoder(mb))) throw new Error(tr("Browser ini tidak bisa meng-encode AAC. Pilih MP3, Opus, FLAC, atau WAV."));
  let p: PCM = pcm.channels.length > 2 ? { sampleRate: pcm.sampleRate, channels: pcm.channels.slice(0, 2) } : pcm;
  if (!AAC_RATES.includes(p.sampleRate)) p = resamplePcm(p, 44100);
  const nCh = p.channels.length;
  const total = pcmFrames(p);
  if (!total) throw new Error(tr("Audio kosong."));

  const output = new mb.Output({ format: new mb.Mp4OutputFormat({ fastStart: "in-memory" }), target: new mb.BufferTarget() });
  const source = new mb.AudioSampleSource({ codec: "aac", bitrate: Math.max(16, o.kbps) * 1000 });
  output.addAudioTrack(source);
  if (hasTags(o.tags)) {
    const t = o.tags;
    const trackNo = parseInt(t.track ?? "", 10);
    const tags: Record<string, unknown> = {
      title: t.title || undefined, artist: t.artist || undefined, album: t.album || undefined, genre: t.genre || undefined, comment: t.comment || undefined,
      trackNumber: Number.isFinite(trackNo) ? trackNo : undefined,
    };
    const yr = parseInt(t.year ?? "", 10);
    if (Number.isFinite(yr) && yr > 0) tags.date = new Date(Date.UTC(yr, 0, 1));
    if (t.cover) tags.images = [{ data: t.cover.data, mimeType: t.cover.mime, kind: "coverFront" }];
    try { output.setMetadataTags(tags as any); } catch { /* tag opsional */ }
  }
  await output.start();
  const CH = p.sampleRate; // satu detik per potongan
  for (let off = 0; off < total; off += CH) {
    cancelCheck(o.signal);
    const n = Math.min(CH, total - off);
    const planar = new Float32Array(n * nCh);
    for (let c = 0; c < nCh; c++) planar.set(p.channels[c].subarray(off, off + n), c * n);
    const s = new mb.AudioSample({ data: planar, format: "f32-planar", numberOfChannels: nCh, sampleRate: p.sampleRate, timestamp: off / p.sampleRate });
    await source.add(s);
    s.close();
    o.onProgress?.(Math.min(0.97, (off + n) / total));
    await yieldUi();
  }
  await output.finalize();
  const buf = (output.target as InstanceType<typeof mb.BufferTarget>).buffer;
  if (!buf || !buf.byteLength) throw new Error(tr("Hasil konversi kosong."));
  o.onProgress?.(1);
  return new Blob([buf], { type: "audio/mp4" });
}

/* ───────────────────────────── API terpadu ───────────────────────────── */

/** Menerapkan pangkas / sample rate / kanal / normalisasi sebelum encode. */
export function prepareExportPcm(src: PCM, s: Pick<ExportSpec, "start" | "end" | "sampleRate" | "channels" | "normalizeDb">): PCM {
  let p = src;
  const total = pcmFrames(p);
  if (s.start !== undefined || s.end !== undefined) {
    const a = Math.max(0, Math.min(total, Math.floor((s.start ?? 0) * p.sampleRate)));
    const b = Math.max(a, Math.min(total, s.end !== undefined ? Math.ceil(s.end * p.sampleRate) : total));
    if (a !== 0 || b !== total) p = slicePcm(p, a, b);
  }
  if (!pcmFrames(p)) throw new Error(tr("Rentang audio kosong."));
  if (s.sampleRate && s.sampleRate !== p.sampleRate) p = resamplePcm(p, s.sampleRate);
  if (s.channels === "mono" && p.channels.length > 1) p = toMono(p);
  else if (s.channels === "stereo" && p.channels.length === 1) p = toStereo(p);
  if (s.normalizeDb !== undefined && Number.isFinite(s.normalizeDb)) p = normalizePeak(p, s.normalizeDb);
  return p;
}

const chLabel = (n: number) => (n === 1 ? tr("mono") : n === 2 ? tr("stereo") : `${n} ch`);

export async function encodeAudio(src: PCM, s: ExportSpec): Promise<ExportResult> {
  const p = prepareExportPcm(src, s);
  const meta = FORMAT_META[s.format];
  const tags = hasTags(s.tags) ? s.tags : undefined;
  let blob: Blob;
  let info = "";
  const kbps = s.kbps ?? 192;
  switch (s.format) {
    case "wav": {
      const depth = s.depth ?? 16;
      s.onProgress?.(0.2);
      await yieldUi();
      blob = encodeWavPcm(p, depth, !!s.dither);
      if (tags) blob = await withWavInfo(blob, tags);
      s.onProgress?.(1);
      info = `${depth === 32 ? "32-bit float" : `${depth}-bit PCM`} · ${p.sampleRate} Hz · ${chLabel(p.channels.length)}`;
      break;
    }
    case "mp3": {
      const mono = s.channels === "mono" || p.channels.length === 1;
      const { encodeMp3 } = await import("@/lib/mp3Encoder");
      const raw = await encodeMp3(p, { kbps, mono, onProgress: s.onProgress });
      blob = tags ? new Blob([buildId3v2(tags) as BlobPart, raw], { type: "audio/mpeg" }) : raw;
      info = `${kbps} kbps · ${chLabel(mono ? 1 : Math.min(2, p.channels.length))}`;
      break;
    }
    case "flac": {
      const depth = s.depth === 24 ? 24 : 16;
      blob = await encodeFlac(p, { depth, tags, dither: s.dither, onProgress: s.onProgress, signal: s.signal });
      info = `${depth}-bit · ${p.sampleRate} Hz · ${chLabel(Math.min(8, p.channels.length))}`;
      break;
    }
    case "opus": {
      const { encodeOpusOgg, isOpusEncoderSupported } = await import("@/lib/audioCompress");
      if (!(await isOpusEncoderSupported())) throw new Error(tr("Browser ini belum mendukung encoder Opus (WebCodecs). Pilih MP3, FLAC, atau WAV."));
      const mono = s.channels === "mono" || p.channels.length === 1;
      blob = await encodeOpusOgg(p, { bitrate: kbps * 1000, mono, application: s.opusApplication ?? "audio", onProgress: s.onProgress, signal: s.signal, comments: tags ? vorbisComments(tags) : undefined });
      info = `${kbps} kbps · 48000 Hz · ${chLabel(mono ? 1 : Math.min(2, p.channels.length))}`;
      break;
    }
    case "m4a": {
      blob = await encodeM4a(p, { kbps, tags, onProgress: s.onProgress, signal: s.signal });
      info = `AAC ${kbps} kbps · ${chLabel(Math.min(2, p.channels.length))}`;
      break;
    }
  }
  return { blob, ext: meta.ext, mime: meta.mime, label: meta.label, info };
}

/** Perkiraan ukuran hasil (byte) untuk ditampilkan sebelum konversi. */
export function estimateSize(format: OutFormat, seconds: number, opts: { kbps: number; depth: number; sampleRate: number; channels: number }): number {
  const ch = Math.max(1, opts.channels);
  switch (format) {
    case "wav": return Math.round(seconds * opts.sampleRate * ch * (opts.depth / 8)) + 44;
    case "flac": return Math.round(seconds * opts.sampleRate * ch * (opts.depth / 8) * 0.6);
    default: return Math.round((seconds * opts.kbps * 1000) / 8);
  }
}
