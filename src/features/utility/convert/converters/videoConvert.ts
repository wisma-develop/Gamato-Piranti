// ─── Video converter — thin wrapper around the existing video engine ───────
// True arbitrary-codec video transcoding needs ffmpeg (or similar), which
// isn't available offline. What's genuinely achievable — and already proven
// in this codebase by VideoTrim/VideoMerge/VideoCrop — is playing the source
// through a <video> element and re-capturing it via MediaRecorder into
// whichever container/codec the *browser itself* best supports (typically
// WebM/VP9 in Chrome). This reuses that exact, already-working pipeline
// rather than reimplementing it — deliberately NOT modified, since it's
// shared production code for several existing tools.
import {
  extractAudioFromVideo,
  loadVideoMeta,
  sampleVideoFrames,
  type ExportProgressCallback,
} from "@/lib/videoEngine";
import { encodeGif } from "@/lib/gifEncoder";
import { tr } from "@/i18n";

/** Keeps exported GIFs a sane size/time — same spirit as the dedicated Video-to-GIF tool's own sensible defaults. Longer clips are simply cut to this length rather than silently failing or producing a huge file. */
export const VIDEO_GIF_MAX_SECONDS = 15;

export function isVideoConvertSupported(): boolean {
  return typeof VideoEncoder !== "undefined" && typeof VideoDecoder !== "undefined";
}

export function getVideoOutputExt(): string {
  return "webm";
}

/** Mengonversi seluruh video (isi tidak berubah) ke WebM lewat mesin WebCodecs Gamato — bukan perekaman real-time. */
export async function convertVideoFile(file: File, onProgress?: ExportProgressCallback): Promise<Blob> {
  if (!isVideoConvertSupported()) throw new Error(tr("Browser ini belum mendukung WebCodecs. Gunakan Chrome, Edge, atau Safari terbaru di desktop."));
  const { renderVideo, probeVideoFile } = await import("@/lib/videoRender");
  const info = await probeVideoFile(file);
  if (!info.hasVideo) throw new Error(tr("File ini tidak berisi track video."));
  const r = await renderVideo({
    pieces: [{ source: file, start: 0, end: info.duration }],
    width: info.width,
    height: info.height,
    fps: Math.min(60, Math.round(info.fps || 30)),
    container: "webm",
    includeAudio: info.hasAudio,
    onProgress,
  });
  return r.blob;
}

export async function extractAudioFromVideoFile(file: File, onProgress?: ExportProgressCallback): Promise<Blob> {
  const meta = await loadVideoMeta(file);
  try {
    return await extractAudioFromVideo({ sourceUrl: meta.url, start: 0, end: meta.duration, onProgress });
  } finally {
    URL.revokeObjectURL(meta.url);
  }
}

/** Converts (the first `VIDEO_GIF_MAX_SECONDS` of) a video into an animated GIF, reusing the exact frame-sampling + GIF-encoding pipeline already proven in the dedicated Video Convert Hub. */
export async function videoToGifFile(file: File, onProgress?: ExportProgressCallback): Promise<Blob> {
  const meta = await loadVideoMeta(file);
  try {
    const end = Math.min(meta.duration, VIDEO_GIF_MAX_SECONDS);
    const frames = await sampleVideoFrames({
      sourceUrl: meta.url,
      start: 0,
      end,
      fps: 10,
      maxWidth: 480,
      onProgress: (f) => onProgress?.(f * 0.9),
    });
    const blob = await encodeGif(frames, { onProgress: (f) => onProgress?.(0.9 + f * 0.1) });
    onProgress?.(1);
    return blob;
  } finally {
    URL.revokeObjectURL(meta.url);
  }
}
