// Shared audio decoding helpers (used by the audio editor and the transcriber).

import type { PCM } from "@/lib/audioEditEngine";
import { peekWavSampleRate } from "@/lib/audioEditEngine";
import { tr } from "@/i18n";

/** Reads the sample rate of an MP3 (skips ID3v2, finds first frame header) or null. */
export function peekMp3SampleRate(buf: ArrayBuffer): number | null {
  const v = new Uint8Array(buf);
  let o = 0;
  if (v.length > 10 && v[0] === 0x49 && v[1] === 0x44 && v[2] === 0x33) o = 10 + (((v[6] & 0x7f) << 21) | ((v[7] & 0x7f) << 14) | ((v[8] & 0x7f) << 7) | (v[9] & 0x7f));
  for (let i = o; i < Math.min(v.length - 4, o + 8192); i++) {
    if (v[i] === 0xff && (v[i + 1] & 0xe0) === 0xe0) {
      const ver = (v[i + 1] >> 3) & 3; // 3 = MPEG1, 2 = MPEG2, 0 = MPEG2.5
      const idx = (v[i + 2] >> 2) & 3;
      if (ver === 1 || idx === 3) continue;
      const base = [44100, 48000, 32000][idx];
      return ver === 3 ? base : ver === 2 ? base / 2 : base / 4;
    }
  }
  return null;
}

export class NoAudioTrackError extends Error {
  constructor() {
    super(tr("Berkas ini tidak punya track audio (video bisu), jadi tidak ada suara yang bisa diambil."));
    this.name = "NoAudioTrackError";
  }
}

export interface AudioProbe {
  hasAudio: boolean;
  duration: number;
  sampleRate: number;
  channels: number;
  codec: string;
  canDecode: boolean;
}

/** Membaca info track audio sebuah berkas (audio atau video) tanpa mendekode isinya. null = format tak dikenali mediabunny. */
export async function probeAudioTrack(file: Blob): Promise<AudioProbe | null> {
  let input: import("mediabunny").Input | null = null;
  try {
    const mb = await import("mediabunny");
    input = new mb.Input({ source: new mb.BlobSource(file), formats: mb.ALL_FORMATS });
    const at = await input.getPrimaryAudioTrack();
    if (!at) return { hasAudio: false, duration: 0, sampleRate: 0, channels: 0, codec: "", canDecode: false };
    let duration = 0;
    try { duration = await at.computeDuration(); } catch { /* abaikan */ }
    let canDecode = false;
    try { canDecode = await at.canDecode(); } catch { /* abaikan */ }
    return { hasAudio: true, duration: Number.isFinite(duration) ? duration : 0, sampleRate: at.sampleRate, channels: at.numberOfChannels, codec: at.codec ?? "", canDecode };
  } catch {
    return null;
  } finally {
    try { input?.dispose(); } catch { /* abaikan */ }
  }
}

/**
 * Mendekode track audio lewat WebCodecs (mediabunny) — bukan real-time, hemat memori untuk video besar,
 * mempertahankan laju sampel asli, dan mendeteksi video tanpa audio. Mengembalikan null bila formatnya
 * tidak dikenali / tidak bisa didekode (pemanggil lalu memakai decodeAudioData).
 */
export async function decodeAudioTrack(file: Blob, o: { start?: number; end?: number; onProgress?: (f: number) => void } = {}): Promise<PCM | null> {
  let input: import("mediabunny").Input | null = null;
  try {
    const mb = await import("mediabunny");
    input = new mb.Input({ source: new mb.BlobSource(file), formats: mb.ALL_FORMATS });
    const at = await input.getPrimaryAudioTrack();
    if (!at) throw new NoAudioTrackError();
    if (!(await at.canDecode())) return null;
    let dur = 0;
    try { dur = await at.computeDuration(); } catch { /* abaikan */ }
    const origin = Math.max(0, o.start ?? 0);
    const sink = new mb.AudioBufferSink(at);
    const chunks: { idx: number; data: Float32Array[] }[] = [];
    let sr = 0;
    let nCh = 0;
    let endIdx = 0;
    let n = 0;
    for await (const wb of sink.buffers(origin > 0 ? origin : undefined, o.end !== undefined ? o.end : undefined)) {
      const b = wb.buffer;
      if (!sr) { sr = b.sampleRate; nCh = b.numberOfChannels; }
      let idx = Math.round((wb.timestamp - origin) * sr);
      let from = 0;
      if (idx < 0) { from = -idx; idx = 0; }
      if (from >= b.length) continue;
      const data: Float32Array[] = [];
      for (let c = 0; c < nCh; c++) {
        const src = b.getChannelData(Math.min(c, b.numberOfChannels - 1));
        data.push(src.slice(from));
      }
      chunks.push({ idx, data });
      endIdx = Math.max(endIdx, idx + b.length - from);
      if (++n % 8 === 0) {
        if (dur > 0) o.onProgress?.(Math.min(0.98, (wb.timestamp - origin) / Math.max(0.001, (o.end ?? dur) - origin)));
        await new Promise((r) => setTimeout(r, 0));
      }
    }
    if (!sr || !chunks.length) return null;
    if (o.end !== undefined) endIdx = Math.min(endIdx, Math.max(1, Math.ceil((o.end - origin) * sr)));
    const channels = Array.from({ length: nCh }, () => new Float32Array(endIdx));
    for (const ch of chunks) {
      for (let c = 0; c < nCh; c++) {
        const room = endIdx - ch.idx;
        if (room <= 0) continue;
        channels[c].set(room < ch.data[c].length ? ch.data[c].subarray(0, room) : ch.data[c], ch.idx);
      }
    }
    o.onProgress?.(1);
    return { sampleRate: sr, channels };
  } catch (e) {
    if (e instanceof NoAudioTrackError) throw e;
    return null;
  } finally {
    try { input?.dispose(); } catch { /* abaikan */ }
  }
}

export async function decodeFileToPcm(file: File, o: { start?: number; end?: number; onProgress?: (f: number) => void } = {}): Promise<PCM> {
  const viaCodecs = await decodeAudioTrack(file, o);
  if (viaCodecs) return viaCodecs;
  const ab = await file.arrayBuffer();
  const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
  // Petunjuk laju sampel HANYA untuk berkas WAV/MP3 sungguhan. Memindai byte berkas lain (mis. video WebM/MP4)
  // bisa menemukan pola "sync MP3" palsu dan menghasilkan laju sampel keliru (mis. 16 kHz) → audio jadi redup.
  const looksWav = /\.wav$/i.test(file.name) || /wav/i.test(file.type);
  const looksMp3 = /\.mp3$/i.test(file.name) || /mpeg|mp3/i.test(file.type);
  const hint = looksWav ? peekWavSampleRate(ab) : looksMp3 ? peekMp3SampleRate(ab) : null;
  let ctx: AudioContext;
  try {
    // Tanpa petunjuk laju sampel (mis. audio di dalam video), minta 48 kHz — tanpa ini sebagian perangkat/headless memakai laju perangkat yang rendah (mis. 16 kHz) sehingga hasil terdengar redup.
    ctx = new AudioCtx({ sampleRate: hint && hint >= 8000 && hint <= 96000 ? hint : 48000 });
  } catch {
    ctx = new AudioCtx();
  }
  try {
    const buf = await ctx.decodeAudioData(ab.slice(0));
    const a = Math.max(0, Math.floor((o.start ?? 0) * buf.sampleRate));
    const b = o.end !== undefined ? Math.min(buf.length, Math.ceil(o.end * buf.sampleRate)) : buf.length;
    return { sampleRate: buf.sampleRate, channels: Array.from({ length: buf.numberOfChannels }, (_, c) => (a === 0 && b === buf.length ? buf.getChannelData(c).slice() : buf.getChannelData(c).slice(a, Math.max(a + 1, b)))) };
  } catch {
    throw new Error(tr("\"{0}\" tidak bisa dibaca. Coba MP3, WAV, OGG, M4A, FLAC, atau video yang berisi audio.", file.name));
  } finally {
    ctx.close().catch(() => {});
  }
}

