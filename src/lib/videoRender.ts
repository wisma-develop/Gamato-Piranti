// Mesin render video Gamato — TIDAK real-time, frame-akurat, deterministik.
//
// Menggantikan jalur lama (putar <video> + captureStream + MediaRecorder) yang bergantung pada timing rAF: di beberapa
// browser/perangkat hasilnya hanya berisi segelintir frame (video "beku" sementara audio jalan terus). Mesin ini
// membaca frame lewat WebCodecs (mediabunny CanvasSink), menggambarnya ke canvas (filter/crop/teks/transisi), lalu
// meng-encode frame demi frame (CanvasSource) — durasi hasil selalu tepat, kecepatan bukan lagi 1× durasi video.
//
// Audio dicampur sendiri (kecepatan, volume, crossfade, fade) lalu di-encode berdampingan dengan video.

import { tr } from "@/i18n";
import { CONTAINER_META, ensureAacEncoder, VIDEO_PREF, AUDIO_PREF, type VideoContainer } from "@/lib/videoContainer";

type MB = typeof import("mediabunny");

export interface ProbeInfo {
  duration: number;
  width: number;
  height: number;
  fps: number;
  hasVideo: boolean;
  hasAudio: boolean;
  videoCodec: string | null;
  audioCodec: string | null;
  sampleRate: number;
  channels: number;
  /** bitrate rata-rata keseluruhan (bps) */
  bitrate: number;
  canDecodeVideo: boolean;
}

export async function probeVideoFile(file: Blob): Promise<ProbeInfo> {
  const mb = await import("mediabunny");
  const input = new mb.Input({ source: new mb.BlobSource(file), formats: mb.ALL_FORMATS });
  try {
    const vt = await input.getPrimaryVideoTrack();
    const at = await input.getPrimaryAudioTrack();
    const duration = await input.computeDuration();
    let fps = 0;
    if (vt) {
      try {
        const st = await vt.computePacketStats(300);
        fps = st.averagePacketRate;
      } catch {
        /* abaikan */
      }
    }
    let canDecodeVideo = false;
    if (vt) {
      try {
        canDecodeVideo = await vt.canDecode();
      } catch {
        canDecodeVideo = false;
      }
    }
    return {
      duration: Number.isFinite(duration) ? duration : 0,
      width: vt?.displayWidth ?? 0,
      height: vt?.displayHeight ?? 0,
      fps: fps > 0 ? fps : 30,
      hasVideo: !!vt,
      hasAudio: !!at,
      videoCodec: vt?.codec ?? null,
      audioCodec: at?.codec ?? null,
      sampleRate: at?.sampleRate ?? 0,
      channels: at?.numberOfChannels ?? 0,
      bitrate: duration > 0 ? Math.round((file.size * 8) / duration) : 0,
      canDecodeVideo,
    };
  } finally {
    try {
      input.dispose();
    } catch {
      /* abaikan */
    }
  }
}

// ─── Tipe publik ─────────────────────────────────────────────────────────────

export type TransitionKind =
  | "cut"
  | "fade"
  | "dip"
  | "wipeleft"
  | "wiperight"
  | "wipeup"
  | "wipedown"
  | "slideleft"
  | "slideright"
  | "slideup"
  | "slidedown"
  | "zoom"
  | "circle";

export const TRANSITION_LABELS: Record<TransitionKind, string> = {
  cut: tr("Cut (langsung)"),
  fade: tr("Crossfade"),
  dip: tr("Lewat hitam"),
  wipeleft: tr("Sapu ke kiri"),
  wiperight: tr("Sapu ke kanan"),
  wipeup: tr("Sapu ke atas"),
  wipedown: tr("Sapu ke bawah"),
  slideleft: tr("Geser ke kiri"),
  slideright: tr("Geser ke kanan"),
  slideup: tr("Geser ke atas"),
  slidedown: tr("Geser ke bawah"),
  zoom: tr("Zoom"),
  circle: tr("Iris lingkaran"),
};

export interface PieceDrawInfo {
  /** ukuran kanvas keluaran */
  w: number;
  h: number;
  /** waktu pada timeline keluaran (detik) */
  t: number;
  /** waktu pada video sumber (detik) */
  srcTime: number;
  pieceIndex: number;
}

/** Menggambar satu frame sumber ke kanvas keluaran. Default: "contain" di atas latar. */
export type PieceDraw = (ctx: CanvasRenderingContext2D, frame: CanvasImageSource, fw: number, fh: number, info: PieceDrawInfo) => void;

export interface RenderPiece {
  source: Blob;
  /** detik pada video sumber */
  start: number;
  end: number;
  /** 0.1–16 (default 1). Nada audio ikut berubah. */
  speed?: number;
  /** 0–4 (default 1) */
  volume?: number;
  mute?: boolean;
  draw?: PieceDraw;
  /** transisi menuju potongan berikutnya (diabaikan pada potongan terakhir) */
  transitionAfter?: { type: TransitionKind; duration: number } | null;
}

export interface RenderOptions {
  pieces: RenderPiece[];
  width: number;
  height: number;
  fps: number;
  container: VideoContainer;
  /** bps; kosong = otomatis (kualitas tinggi) */
  videoBitrate?: number;
  audioBitrate?: number;
  includeAudio?: boolean;
  background?: string;
  /** digambar di atas setiap frame (teks, watermark, dll.) — `t` = waktu keluaran */
  overlay?: (ctx: CanvasRenderingContext2D, t: number, w: number, h: number) => void;
  fadeIn?: number;
  fadeOut?: number;
  onProgress?: (p: number) => void;
  signal?: { cancelled: boolean };
}

export interface RenderResult {
  blob: Blob;
  ext: string;
  mime: string;
  label: string;
  width: number;
  height: number;
  duration: number;
  videoCodec: string;
  audioCodec: string | null;
  /** catatan jujur untuk pengguna (kodek cadangan, dll.) */
  note?: string;
}

// ─── Utilitas ────────────────────────────────────────────────────────────────

const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);

export function computeContain(sw: number, sh: number, tw: number, th: number) {
  const s = Math.min(tw / (sw || 1), th / (sh || 1));
  const w = sw * s;
  const h = sh * s;
  return { x: (tw - w) / 2, y: (th - h) / 2, w, h };
}

export function defaultDraw(bg = "#000000"): PieceDraw {
  return (ctx, frame, fw, fh, info) => {
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, info.w, info.h);
    const r = computeContain(fw, fh, info.w, info.h);
    ctx.drawImage(frame, r.x, r.y, r.w, r.h);
  };
}

function newCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
}

const AUDIO_RATE = 48000;

function crossGain(kind: TransitionKind, p: number, incoming: boolean): number {
  if (kind === "dip") {
    if (incoming) return p > 0.5 ? Math.sin((p - 0.5) * Math.PI) : 0;
    return p < 0.5 ? Math.cos(p * Math.PI) : 0;
  }
  return incoming ? Math.sin((p * Math.PI) / 2) : Math.cos((p * Math.PI) / 2);
}

/** Menyusun A (keluar) dan B (masuk) pada progres p (0–1) ke `ctx`. */
function composeTransition(ctx: CanvasRenderingContext2D, A: HTMLCanvasElement, B: HTMLCanvasElement, kind: TransitionKind, p: number, w: number, h: number) {
  ctx.save();
  ctx.globalAlpha = 1;
  switch (kind) {
    case "fade":
      ctx.drawImage(A, 0, 0);
      ctx.globalAlpha = p;
      ctx.drawImage(B, 0, 0);
      break;
    case "dip":
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, w, h);
      if (p < 0.5) {
        ctx.globalAlpha = 1 - p * 2;
        ctx.drawImage(A, 0, 0);
      } else {
        ctx.globalAlpha = (p - 0.5) * 2;
        ctx.drawImage(B, 0, 0);
      }
      break;
    case "wipeleft":
    case "wiperight":
    case "wipeup":
    case "wipedown": {
      ctx.drawImage(A, 0, 0);
      ctx.beginPath();
      if (kind === "wipeleft") ctx.rect(w * (1 - p), 0, w * p, h);
      else if (kind === "wiperight") ctx.rect(0, 0, w * p, h);
      else if (kind === "wipeup") ctx.rect(0, h * (1 - p), w, h * p);
      else ctx.rect(0, 0, w, h * p);
      ctx.clip();
      ctx.drawImage(B, 0, 0);
      break;
    }
    case "slideleft":
      ctx.drawImage(A, -w * p, 0);
      ctx.drawImage(B, w * (1 - p), 0);
      break;
    case "slideright":
      ctx.drawImage(A, w * p, 0);
      ctx.drawImage(B, -w * (1 - p), 0);
      break;
    case "slideup":
      ctx.drawImage(A, 0, -h * p);
      ctx.drawImage(B, 0, h * (1 - p));
      break;
    case "slidedown":
      ctx.drawImage(A, 0, h * p);
      ctx.drawImage(B, 0, -h * (1 - p));
      break;
    case "zoom": {
      const s = 1 + p * 0.6;
      ctx.drawImage(B, 0, 0);
      ctx.globalAlpha = 1 - p;
      ctx.translate(w / 2, h / 2);
      ctx.scale(s, s);
      ctx.drawImage(A, -w / 2, -h / 2);
      break;
    }
    case "circle": {
      ctx.drawImage(A, 0, 0);
      const maxR = Math.hypot(w, h) / 2;
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, maxR * p, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(B, 0, 0);
      break;
    }
    default:
      ctx.drawImage(p < 0.5 ? A : B, 0, 0);
  }
  ctx.restore();
}

// ─── Pembaca audio per potongan ──────────────────────────────────────────────

class PieceAudio {
  private iter: AsyncGenerator<{ buffer: AudioBuffer; timestamp: number; duration: number }, void, unknown>;
  private baseT: number | null = null;
  private sr = 0;
  private win: Float32Array[] = [new Float32Array(0), new Float32Array(0)];
  private winStart = 0; // indeks sampel absolut (sumber) dari win[0][0]
  private ended = false;

  constructor(mb: MB, track: import("mediabunny").InputAudioTrack, private srcStart: number, srcEnd: number, private speed: number) {
    const sink = new mb.AudioBufferSink(track);
    this.iter = sink.buffers(Math.max(0, srcStart - 0.02), srcEnd + 0.1);
  }

  private append(wb: { buffer: AudioBuffer; timestamp: number }) {
    const b = wb.buffer;
    if (this.baseT === null) {
      this.baseT = wb.timestamp;
      this.sr = b.sampleRate;
    }
    const startIdx = Math.round((wb.timestamp - this.baseT) * this.sr);
    const curEnd = this.winStart + this.win[0].length;
    const n = b.length;
    const chData = [b.getChannelData(0), b.numberOfChannels > 1 ? b.getChannelData(1) : b.getChannelData(0)];
    let offset = 0;
    let padBefore = 0;
    if (startIdx > curEnd) padBefore = startIdx - curEnd;
    else if (startIdx < curEnd) offset = Math.min(n, curEnd - startIdx);
    if (offset >= n) return;
    for (let c = 0; c < 2; c++) {
      const old = this.win[c];
      const add = n - offset;
      const next = new Float32Array(old.length + padBefore + add);
      next.set(old, 0);
      next.set(chData[c].subarray(offset), old.length + padBefore);
      this.win[c] = next;
    }
  }

  private async fill(untilIdx: number) {
    while (!this.ended && this.winStart + this.win[0].length < untilIdx) {
      const r = await this.iter.next();
      if (r.done) {
        this.ended = true;
        break;
      }
      this.append(r.value);
    }
  }

  /** `n0` = indeks sampel keluaran (48 kHz) relatif terhadap awal potongan. */
  async read(n0: number, count: number): Promise<Float32Array[]> {
    const out = [new Float32Array(count), new Float32Array(count)];
    if (this.baseT === null) await this.fill(1);
    if (this.baseT === null) return out;
    const sr = this.sr;
    const idxOf = (n: number) => ((this.srcStart + (n / AUDIO_RATE) * this.speed) - this.baseT!) * sr;
    const firstIdx = idxOf(n0);
    const lastIdx = idxOf(n0 + count - 1);
    await this.fill(Math.ceil(lastIdx) + 3);
    for (let i = 0; i < count; i++) {
      const pos = idxOf(n0 + i);
      if (pos < 0) continue;
      const k = Math.floor(pos);
      const frac = pos - k;
      const local = k - this.winStart;
      for (let c = 0; c < 2; c++) {
        const w = this.win[c];
        if (local < 0 || local >= w.length) continue;
        const a = w[local];
        const bb = local + 1 < w.length ? w[local + 1] : a;
        out[c][i] = a + (bb - a) * frac;
      }
    }
    // buang sampel yang tak diperlukan lagi
    const drop = Math.floor(firstIdx) - 4 - this.winStart;
    if (drop > 20000) {
      for (let c = 0; c < 2; c++) this.win[c] = this.win[c].slice(drop);
      this.winStart += drop;
    }
    return out;
  }

  async close() {
    try {
      await this.iter.return?.(undefined);
    } catch {
      /* abaikan */
    }
  }
}

// ─── Render utama ────────────────────────────────────────────────────────────

interface Layout {
  starts: number[];
  ends: number[];
  durs: number[];
  /** durasi transisi efektif menuju potongan berikutnya (0 = cut) */
  tDur: number[];
  tKind: TransitionKind[];
  total: number;
}

export function layoutPieces(pieces: RenderPiece[]): Layout {
  const durs = pieces.map((p) => Math.max(0.04, (p.end - p.start) / Math.min(16, Math.max(0.1, p.speed ?? 1))));
  const tDur: number[] = [];
  const tKind: TransitionKind[] = [];
  for (let i = 0; i < pieces.length; i++) {
    const tr0 = pieces[i].transitionAfter;
    if (i === pieces.length - 1 || !tr0 || tr0.type === "cut" || tr0.duration <= 0) {
      tDur.push(0);
      tKind.push("cut");
    } else {
      // transisi tidak boleh lebih panjang dari separuh potongan terpendek di sekitarnya (cukup dua lapis sekaligus)
      const lim = Math.min(durs[i], durs[i + 1]) / 2;
      const prevT = i > 0 ? tDur[i - 1] : 0;
      const room = durs[i] - prevT - 0.04;
      tDur.push(Math.max(0, Math.min(tr0.duration, lim, room)));
      tKind.push(tr0.type);
    }
  }
  const starts: number[] = [];
  const ends: number[] = [];
  let cursor = 0;
  for (let i = 0; i < pieces.length; i++) {
    const s = i === 0 ? 0 : cursor - tDur[i - 1];
    starts.push(s);
    cursor = s + durs[i];
    ends.push(cursor);
  }
  return { starts, ends, durs, tDur, tKind, total: cursor };
}

export async function renderVideo(opts: RenderOptions): Promise<RenderResult> {
  const { pieces, container, fps: fpsIn, signal, onProgress } = opts;
  if (!pieces.length) throw new Error(tr("Tidak ada bagian video yang dipilih."));
  if (typeof VideoEncoder === "undefined" || typeof VideoDecoder === "undefined") {
    throw new Error(tr("Browser ini belum mendukung WebCodecs. Gunakan Chrome, Edge, atau Safari terbaru di desktop."));
  }
  const mb = await import("mediabunny");
  const W = even(opts.width);
  const H = even(opts.height);
  const fps = Math.min(120, Math.max(1, Math.round(fpsIn || 30)));
  const L = layoutPieces(pieces);
  const N = Math.max(1, Math.round(L.total * fps));

  // ── buka semua sumber (satu Input per Blob unik)
  const inputs = new Map<Blob, import("mediabunny").Input>();
  const getInput = (b: Blob) => {
    let i = inputs.get(b);
    if (!i) {
      i = new mb.Input({ source: new mb.BlobSource(b), formats: mb.ALL_FORMATS });
      inputs.set(b, i);
    }
    return i;
  };
  const disposeAll = () => {
    for (const i of inputs.values()) {
      try {
        i.dispose();
      } catch {
        /* abaikan */
      }
    }
  };

  // ── pilih kodek
  const videoCodec = await mb.getFirstEncodableVideoCodec(VIDEO_PREF[container] as any, { width: W, height: H });
  if (!videoCodec) {
    disposeAll();
    throw new Error(tr("Browser ini tidak memiliki encoder video yang dibutuhkan (H.264/VP9). Coba Chrome, Edge, atau Safari terbaru di desktop."));
  }

  // ── siapkan trek sumber
  const vTracks: (import("mediabunny").InputVideoTrack | null)[] = [];
  const aTracks: (import("mediabunny").InputAudioTrack | null)[] = [];
  try {
    for (let i = 0; i < pieces.length; i++) {
      const inp = getInput(pieces[i].source);
      const vt = await inp.getPrimaryVideoTrack();
      if (vt && !(await vt.canDecode())) {
        throw new Error(tr("Browser ini tidak bisa membaca kodek video file ini ({0}). Coba ekspor ulang video sumber ke H.264/MP4, atau gunakan Chrome/Edge/Safari versi desktop terbaru.", vt.codec ?? "?"));
      }
      vTracks.push(vt);
      let at = await inp.getPrimaryAudioTrack();
      if (at && !(await at.canDecode().catch(() => false))) at = null;
      aTracks.push(at);
    }
  } catch (e) {
    disposeAll();
    throw e;
  }

  const wantAudio = opts.includeAudio !== false && pieces.some((p, i) => !p.mute && aTracks[i]);
  let audioCodec: string | null = null;
  if (wantAudio) {
    if (container === "webm") audioCodec = await mb.getFirstEncodableAudioCodec(AUDIO_PREF.webm as any);
    else audioCodec = (await ensureAacEncoder(mb)) ? "aac" : await mb.getFirstEncodableAudioCodec(["opus"] as any);
  }

  // ── output
  const format = container === "mp4" ? new mb.Mp4OutputFormat({ fastStart: "in-memory" }) : container === "mov" ? new mb.MovOutputFormat({ fastStart: "in-memory" }) : new mb.WebMOutputFormat();
  const output = new mb.Output({ format, target: new mb.BufferTarget() });
  const canvas = newCanvas(W, H);
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) {
    disposeAll();
    throw new Error(tr("Canvas 2D tidak didukung di browser ini."));
  }
  ctx.imageSmoothingQuality = "high";

  const bpp = videoCodec === "avc" ? 0.1 : videoCodec === "av1" ? 0.05 : 0.075;
  const vBitrate = Math.round(opts.videoBitrate ?? Math.min(80e6, Math.max(400e3, W * H * fps * bpp)));
  const videoSource = new mb.CanvasSource(canvas, { codec: videoCodec as any, bitrate: vBitrate, keyFrameInterval: 2 });
  output.addVideoTrack(videoSource, { frameRate: fps });
  let audioSource: import("mediabunny").AudioBufferSource | null = null;
  if (wantAudio && audioCodec) {
    audioSource = new mb.AudioBufferSource({ codec: audioCodec as any, bitrate: opts.audioBitrate ?? 128e3 });
    output.addAudioTrack(audioSource);
  }

  // ── potongan: bingkai awal/akhir & penyuplai frame
  const kStart = pieces.map((_, i) => Math.max(0, Math.ceil(L.starts[i] * fps - 1e-6)));
  const kEnd = pieces.map((_, i) => Math.min(N - 1, Math.max(kStart[i], Math.ceil(L.ends[i] * fps - 1e-6) - 1)));
  kEnd[pieces.length - 1] = N - 1;

  const srcTimeAt = (i: number, k: number) => {
    const sp = Math.min(16, Math.max(0.1, pieces[i].speed ?? 1));
    const t = k / fps;
    return Math.min(pieces[i].end - 0.001, Math.max(pieces[i].start, pieces[i].start + (t - L.starts[i]) * sp));
  };

  type Feed = { next: () => Promise<{ canvas: CanvasImageSource; w: number; h: number } | null>; close: () => Promise<void> };
  const makeFeed = (i: number): Feed => {
    const vt = vTracks[i];
    if (!vt) return { next: async () => null, close: async () => {} };
    const sink = new mb.CanvasSink(vt, { poolSize: 0 });
    function* stamps() {
      for (let k = kStart[i]; k <= kEnd[i]; k++) yield srcTimeAt(i, k);
    }
    const it = sink.canvasesAtTimestamps(stamps());
    let last: { canvas: CanvasImageSource; w: number; h: number } | null = null;
    return {
      next: async () => {
        const r = await it.next();
        if (!r.done && r.value) {
          const c = r.value.canvas as HTMLCanvasElement | OffscreenCanvas;
          last = { canvas: c as CanvasImageSource, w: c.width, h: c.height };
        }
        return last;
      },
      close: async () => {
        try {
          await it.return?.(undefined);
        } catch {
          /* abaikan */
        }
      },
    };
  };

  const feeds: (Feed | null)[] = pieces.map(() => null);
  const audios: (PieceAudio | null)[] = pieces.map((p, i) => (wantAudio && !p.mute && aTracks[i] ? new PieceAudio(mb, aTracks[i]!, p.start, p.end, Math.min(16, Math.max(0.1, p.speed ?? 1))) : null));

  const bg = opts.background ?? "#000000";
  const baseDraw = defaultDraw(bg);
  const layerA = newCanvas(W, H);
  const layerB = newCanvas(W, H);
  const lctxA = layerA.getContext("2d", { alpha: false })!;
  const lctxB = layerB.getContext("2d", { alpha: false })!;
  lctxA.imageSmoothingQuality = "high";
  lctxB.imageSmoothingQuality = "high";

  // ── audio: campur per potongan per potongan 1 detik, disisipkan setiap ±1 detik video
  const audioEnvelope = (i: number, t: number): number => {
    const p = pieces[i];
    let g = Math.min(4, Math.max(0, p.volume ?? 1));
    if (i > 0 && L.tDur[i - 1] > 0) {
      const d = L.tDur[i - 1];
      if (t < L.starts[i] + d) g *= crossGain(L.tKind[i - 1], Math.max(0, (t - L.starts[i]) / d), true);
    }
    if (L.tDur[i] > 0) {
      const d = L.tDur[i];
      if (t > L.ends[i] - d) g *= crossGain(L.tKind[i], Math.min(1, (t - (L.ends[i] - d)) / d), false);
    }
    if (opts.fadeIn && opts.fadeIn > 0 && t < opts.fadeIn) g *= Math.max(0, t / opts.fadeIn);
    if (opts.fadeOut && opts.fadeOut > 0 && t > L.total - opts.fadeOut) g *= Math.max(0, (L.total - t) / opts.fadeOut);
    return g;
  };

  const totalAudioSamples = Math.round(L.total * AUDIO_RATE);
  let audioDone = 0;
  const pushAudioUntil = async (untilSample: number) => {
    if (!audioSource) return;
    const CH = 24000;
    while (audioDone < untilSample) {
      const n0 = audioDone;
      const n = Math.min(CH, untilSample - n0);
      const mix = [new Float32Array(n), new Float32Array(n)];
      for (let i = 0; i < pieces.length; i++) {
        const a = audios[i];
        if (!a) continue;
        const pStart = Math.round(L.starts[i] * AUDIO_RATE);
        const pEnd = Math.round(L.ends[i] * AUDIO_RATE);
        const lo = Math.max(n0, pStart);
        const hi = Math.min(n0 + n, pEnd);
        if (hi <= lo) continue;
        const pcm = await a.read(lo - pStart, hi - lo);
        for (let s = 0; s < hi - lo; s++) {
          const g = audioEnvelope(i, (lo + s) / AUDIO_RATE);
          mix[0][lo - n0 + s] += pcm[0][s] * g;
          mix[1][lo - n0 + s] += pcm[1][s] * g;
        }
      }
      for (let s = 0; s < n; s++) {
        // pembatas lunak sederhana agar penjumlahan tidak membuat klip keras
        for (let c = 0; c < 2; c++) {
          const v = mix[c][s];
          mix[c][s] = v > 1 ? 1 : v < -1 ? -1 : v;
        }
      }
      const buf = new AudioBuffer({ numberOfChannels: 2, length: n, sampleRate: AUDIO_RATE });
      buf.copyToChannel(mix[0], 0);
      buf.copyToChannel(mix[1], 1);
      await audioSource.add(buf);
      audioDone += n;
    }
  };

  const cleanup = async () => {
    for (const f of feeds) await f?.close();
    for (const a of audios) await a?.close();
    disposeAll();
  };

  try {
    await output.start();
    const frameDur = 1 / fps;
    for (let k = 0; k < N; k++) {
      if (signal?.cancelled) throw new Error("Dibatalkan.");
      const t = k / fps;

      // potongan aktif pada frame ini
      const active: number[] = [];
      for (let i = 0; i < pieces.length; i++) if (k >= kStart[i] && k <= kEnd[i]) active.push(i);
      if (!active.length) active.push(pieces.length - 1);
      for (const i of active) if (!feeds[i]) feeds[i] = makeFeed(i);

      const frames: { i: number; f: { canvas: CanvasImageSource; w: number; h: number } | null }[] = [];
      for (const i of active) frames.push({ i, f: await feeds[i]!.next() });

      const drawPiece = (target: CanvasRenderingContext2D, i: number, f: { canvas: CanvasImageSource; w: number; h: number } | null) => {
        const info: PieceDrawInfo = { w: W, h: H, t, srcTime: srcTimeAt(i, Math.min(Math.max(k, kStart[i]), kEnd[i])), pieceIndex: i };
        if (!f) {
          target.fillStyle = bg;
          target.fillRect(0, 0, W, H);
          return;
        }
        (pieces[i].draw ?? baseDraw)(target, f.canvas, f.w, f.h, info);
      };

      if (frames.length >= 2) {
        const a = frames[0];
        const b = frames[1];
        const idxA = Math.min(a.i, b.i);
        const tIdx = idxA;
        const d = L.tDur[tIdx] || frameDur;
        const p = Math.min(1, Math.max(0, (t - L.starts[tIdx + 1]) / d));
        drawPiece(lctxA, a.i, a.f);
        drawPiece(lctxB, b.i, b.f);
        ctx.fillStyle = bg;
        ctx.fillRect(0, 0, W, H);
        composeTransition(ctx, layerA, layerB, L.tKind[tIdx], p, W, H);
      } else {
        drawPiece(ctx, frames[0].i, frames[0].f);
      }

      opts.overlay?.(ctx, t, W, H);
      if (opts.fadeIn && opts.fadeIn > 0 && t < opts.fadeIn) {
        ctx.save();
        ctx.globalAlpha = 1 - t / opts.fadeIn;
        ctx.fillStyle = "#000";
        ctx.fillRect(0, 0, W, H);
        ctx.restore();
      }
      if (opts.fadeOut && opts.fadeOut > 0 && t > L.total - opts.fadeOut) {
        ctx.save();
        ctx.globalAlpha = Math.min(1, 1 - (L.total - t) / opts.fadeOut);
        ctx.fillStyle = "#000";
        ctx.fillRect(0, 0, W, H);
        ctx.restore();
      }

      await videoSource.add(t, frameDur);

      // lepaskan umpan potongan yang sudah selesai
      for (let i = 0; i < pieces.length; i++) {
        if (feeds[i] && k >= kEnd[i]) {
          await feeds[i]!.close();
          feeds[i] = null;
        }
      }
      if (k % fps === fps - 1 || k === N - 1) {
        await pushAudioUntil(k === N - 1 ? totalAudioSamples : Math.min(totalAudioSamples, Math.round(((k + 1) / fps) * AUDIO_RATE)));
        onProgress?.(Math.min(0.99, (k + 1) / N));
      }
    }
    videoSource.close();
    audioSource?.close();
    await output.finalize();
  } catch (e) {
    try {
      await output.cancel();
    } catch {
      /* abaikan */
    }
    await cleanup();
    throw e;
  }
  await cleanup();

  const buffer = output.target.buffer;
  if (!buffer || !buffer.byteLength) throw new Error(tr("Hasil konversi kosong."));
  const meta = CONTAINER_META[container];
  onProgress?.(1);

  const names: Record<string, string> = { avc: "H.264", vp9: "VP9", vp8: "VP8", av1: "AV1", aac: "AAC", opus: "Opus", vorbis: "Vorbis" };
  let note: string | undefined;
  if (container !== "webm") {
    const parts: string[] = [];
    if (videoCodec !== "avc") parts.push(tr("Browser ini tidak punya encoder H.264, jadi {0} berisi video {1}. Aman diputar di Chrome, Edge, Firefox, Android, VLC, dan Safari/Mac terbaru; pemutar lama mungkin tidak bisa. Untuk H.264 penuh, ekspor dari Chrome/Edge/Safari desktop.", meta.label, names[videoCodec] ?? videoCodec));
    if (audioCodec && audioCodec !== "aac") parts.push(tr("Audio memakai {0}.", names[audioCodec] ?? audioCodec));
    if (parts.length) note = parts.join(" ");
  }
  return {
    blob: new Blob([buffer], { type: meta.mime }),
    ext: meta.ext,
    mime: meta.mime,
    label: meta.label,
    width: W,
    height: H,
    duration: L.total,
    videoCodec,
    audioCodec,
    note,
  };
}

// ─── Pengambilan frame (thumbnail / GIF / contact sheet) ─────────────────────

/** Mengambil frame pada waktu tertentu (akurat, lewat WebCodecs — tanpa elemen <video>). */
export async function grabFrames(source: Blob, times: number[], opts: { maxWidth?: number; onProgress?: (p: number) => void; signal?: { cancelled: boolean } } = {}): Promise<HTMLCanvasElement[]> {
  const mb = await import("mediabunny");
  const input = new mb.Input({ source: new mb.BlobSource(source), formats: mb.ALL_FORMATS });
  try {
    const vt = await input.getPrimaryVideoTrack();
    if (!vt) throw new Error(tr("File ini tidak berisi track video."));
    if (!(await vt.canDecode())) throw new Error(tr("Browser ini tidak bisa membaca kodek video file ini ({0}). Coba ekspor ulang video sumber ke H.264/MP4, atau gunakan Chrome/Edge/Safari versi desktop terbaru.", vt.codec ?? "?"));
    const scale = opts.maxWidth && vt.displayWidth > opts.maxWidth ? opts.maxWidth / vt.displayWidth : 1;
    const sink = new mb.CanvasSink(vt, { width: scale < 1 ? Math.round(vt.displayWidth * scale) : undefined, poolSize: 0 });
    const order = times.map((t, i) => ({ t: Math.max(0, t), i })).sort((a, b) => a.t - b.t);
    const out: HTMLCanvasElement[] = new Array(times.length);
    let n = 0;
    const it = sink.canvasesAtTimestamps(order.map((o) => o.t));
    let last: HTMLCanvasElement | null = null;
    for (const o of order) {
      if (opts.signal?.cancelled) throw new Error("Dibatalkan.");
      const r = await it.next();
      const wc = r.done ? null : r.value;
      const src = (wc?.canvas as HTMLCanvasElement | undefined) ?? last;
      if (!src) throw new Error(tr("Gagal membuat gambar dari video."));
      // salin ke kanvas milik sendiri agar aman dipakai setelah iterator ditutup
      const c = newCanvas(src.width, src.height);
      c.getContext("2d")!.drawImage(src, 0, 0);
      last = c;
      out[o.i] = c;
      opts.onProgress?.(++n / order.length);
    }
    return out;
  } finally {
    try {
      input.dispose();
    } catch {
      /* abaikan */
    }
  }
}

export function canvasToBlob(c: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error(tr("Gagal membuat gambar dari video.")))), type, quality));
}
