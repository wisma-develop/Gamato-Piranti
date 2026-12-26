import { tr } from "@/i18n";
// Lightweight, dependency-free browser video editing engine.
//
// Deliberate architecture choice: this uses native <video> + <canvas> +
// MediaRecorder instead of a WASM encoder (e.g. ffmpeg.wasm). That keeps the
// entire Video menu at ~0KB of extra dependencies (vs. ffmpeg.wasm's 25-30MB
// download), matching the "ringan" (lightweight) requirement. The trade-off,
// stated honestly rather than hidden: export runs in real time — exporting a
// 1-minute clip takes roughly a minute, since we are literally playing the
// source and re-encoding it live via the browser's own built-in encoder.
// WebM is the most reliable output format across browsers; MP4 is offered
// automatically when the browser's MediaRecorder supports it.

export type VideoMeta = { url: string; duration: number; width: number; height: number; file: File };

export function loadVideoMeta(file: File): Promise<VideoMeta> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement("video");
    v.preload = "metadata";
    v.muted = true;
    v.onloadedmetadata = () => {
      // Some MediaRecorder-produced webm blobs report duration as Infinity
      // until the browser has actually seeked through them once (a known,
      // widely-documented MediaRecorder/Matroska quirk — the container's
      // duration field isn't finalized on live-recorded blobs). `v.duration
      // || 0` does NOT catch this since Infinity is truthy; every caller
      // downstream (trim ranges, frame sampling, segment export) would
      // otherwise receive an Infinite duration and loop forever.
      const duration = Number.isFinite(v.duration) ? v.duration : 0;
      resolve({ url, duration, width: v.videoWidth, height: v.videoHeight, file });
    };
    v.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error(tr("Gagal membaca file video. Pastikan formatnya didukung (MP4, WebM, atau MOV).")));
    };
    v.src = url;
  });
}

export function formatTime(sec: number): string {
  if (!isFinite(sec) || sec < 0) sec = 0;
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const cs = Math.floor((sec - Math.floor(sec)) * 100);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(cs).padStart(2, "0")}`;
}

export type ExportFormat = { mimeType: string; ext: string; label: string };

const CANDIDATE_FORMATS: ExportFormat[] = [
  { mimeType: "video/mp4;codecs=h264", ext: "mp4", label: tr("MP4") },
  { mimeType: "video/webm;codecs=vp9,opus", ext: "webm", label: tr("WebM (VP9)") },
  { mimeType: "video/webm;codecs=vp8,opus", ext: "webm", label: tr("WebM (VP8)") },
  { mimeType: "video/webm", ext: "webm", label: tr("WebM") },
];

export function getSupportedExportFormats(): ExportFormat[] {
  if (typeof MediaRecorder === "undefined") return [];
  return CANDIDATE_FORMATS.filter((f) => {
    try {
      return MediaRecorder.isTypeSupported(f.mimeType);
    } catch {
      return false;
    }
  });
}

export function getBestExportFormat(): ExportFormat | null {
  return getSupportedExportFormats()[0] ?? null;
}

export function isVideoExportSupported(): boolean {
  return typeof MediaRecorder !== "undefined" && typeof HTMLCanvasElement.prototype.captureStream === "function";
}

/** Creates a detached (not appended to the DOM) <video> element — works fine for canvas drawing + playback. */
export function createOffscreenVideo(src: string): HTMLVideoElement {
  const v = document.createElement("video");
  v.src = src;
  v.playsInline = true;
  v.crossOrigin = "anonymous";
  return v;
}

/** Computes a "contain"-fit rectangle so a video draws without distortion (letterboxed) inside a target box. */
export function computeContainRect(sourceW: number, sourceH: number, targetW: number, targetH: number) {
  const scale = Math.min(targetW / (sourceW || 1), targetH / (sourceH || 1));
  const w = sourceW * scale;
  const h = sourceH * scale;
  return { x: (targetW - w) / 2, y: (targetH - h) / 2, w, h };
}

export type ExportProgressCallback = (progress: number) => void;

/** Grabs a single frame from a video at a given time as a PNG image. */

export interface FrameSampleResult {
  imageData: ImageData;
  delayMs: number;
}

/**
 * Samples a range of a video at a fixed frame rate, returning raw ImageData
 * per frame (not encoded Blobs) — built for GIF export, where encoding each
 * sampled frame to a PNG Blob and back (like captureVideoFrame does for a
 * single-frame thumbnail) would be wasted work repeated dozens of times.
 * Reuses one <video> + one <canvas> across every sample instead of
 * recreating them per frame.
 */
export async function sampleVideoFrames(opts: {
  sourceUrl: string;
  start: number;
  end: number;
  fps: number;
  /** Downscales output frames when the source is wider than this, keeping exported GIFs a sane file size. */
  maxWidth?: number;
  onProgress?: (fraction: number) => void;
}): Promise<FrameSampleResult[]> {
  const { sourceUrl, start, end, fps, maxWidth, onProgress } = opts;
  // Frame dibaca langsung dari data video (WebCodecs) — akurat per-frame dan jauh lebih cepat daripada seek <video>.
  const { grabFrames } = await import("@/lib/videoRender");
  const blob = await (await fetch(sourceUrl)).blob();
  const duration = Math.max(0, end - start);
  const frameInterval = 1 / Math.max(1, fps);
  const frameCount = Math.max(1, Math.round(duration / frameInterval));
  const delayMs = Math.round(frameInterval * 1000);
  const times = Array.from({ length: frameCount }, (_, i) => Math.min(Math.max(start, end - 0.001), start + i * frameInterval));
  const canvases = await grabFrames(blob, times, { maxWidth, onProgress: (f) => onProgress?.(f * 0.9) });
  const frames: FrameSampleResult[] = [];
  for (let i = 0; i < canvases.length; i++) {
    const c = canvases[i];
    frames.push({ imageData: c.getContext("2d")!.getImageData(0, 0, c.width, c.height), delayMs });
    // lepaskan memori kanvas segera
    c.width = c.height = 0;
    onProgress?.(0.9 + ((i + 1) / canvases.length) * 0.1);
  }
  return frames;
}
