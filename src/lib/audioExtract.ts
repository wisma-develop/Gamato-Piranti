// Ekstraksi audio cepat (non-real-time) untuk alat di luar Menu Audio — Konversi Video & Universal Converter.
// Track audio dibaca lewat WebCodecs, lalu di-encode ke Opus (.opus) bila browser mendukung, atau WAV bila tidak.
import { decodeFileToPcm } from "@/lib/audioDecode";
import { detectExportCaps, encodeAudio, type ExportResult } from "@/lib/audioExport";

export async function extractAudioAuto(file: File, o: { start?: number; end?: number; onProgress?: (f: number) => void } = {}): Promise<ExportResult> {
  const pcm = await decodeFileToPcm(file, { start: o.start, end: o.end, onProgress: (f) => o.onProgress?.(f * 0.5) });
  const caps = await detectExportCaps();
  return encodeAudio(pcm, { format: caps.opus ? "opus" : "wav", kbps: 128, depth: 16, onProgress: (f) => o.onProgress?.(0.5 + f * 0.5) });
}
