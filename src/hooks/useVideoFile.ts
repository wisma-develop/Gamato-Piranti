import { safeMsg } from "@/lib/safety";
import { useCallback, useEffect, useRef, useState } from "react";
import { loadVideoMeta, type VideoMeta } from "@/lib/videoEngine";
import { probeVideoFile, type ProbeInfo } from "@/lib/videoRender";
import { tr } from "@/i18n";

export function useVideoFile() {
  const [meta, setMeta] = useState<VideoMeta | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [info, setInfo] = useState<ProbeInfo | null>(null);
  const urlRef = useRef<string | null>(null);

  const load = useCallback(async (file: File) => {
    setError(null);
    setIsLoading(true);
    try {
      let m: VideoMeta;
      try {
        m = await loadVideoMeta(file);
      } catch (metaErr) {
        // <video> gagal memuat: cari tahu kenapa agar pesannya spesifik (mis. HEVC/H.265 yang tidak didukung browser).
        let why: ProbeInfo | null = null;
        try {
          why = await Promise.race([probeVideoFile(file), new Promise<null>((r) => setTimeout(() => r(null), 2000))]);
        } catch {
          why = null;
        }
        if (why && why.hasVideo && !why.canDecodeVideo) {
          throw new Error(tr("Browser ini tidak bisa membaca kodek video file ini ({0}). Coba ekspor ulang video sumber ke H.264/MP4, atau gunakan Chrome/Edge/Safari versi desktop terbaru.", why.videoCodec ?? "?"));
        }
        throw metaErr;
      }
      // Probe lewat WebCodecs: durasi pasti (webm rekaman bisa "Infinity"), fps, ada/tidaknya audio, kodek.
      let pi: ProbeInfo | null = null;
      try {
        pi = await probeVideoFile(file);
      } catch {
        pi = null;
      }
      if (pi && pi.duration > 0 && (!m.duration || Math.abs(pi.duration - m.duration) > 0.5)) m.duration = pi.duration;
      if (pi && pi.hasVideo && !pi.canDecodeVideo) {
        URL.revokeObjectURL(m.url);
        throw new Error(tr("Browser ini tidak bisa membaca kodek video file ini ({0}). Coba ekspor ulang video sumber ke H.264/MP4, atau gunakan Chrome/Edge/Safari versi desktop terbaru.", pi.videoCodec ?? "?"));
      }
      setInfo(pi);
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
      urlRef.current = m.url;
      setMeta(m);
    } catch (err: any) {
      setError(safeMsg(err) || tr("Gagal memuat video."));
    } finally {
      setIsLoading(false);
    }
  }, []);

  const reset = useCallback(() => {
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = null;
    setMeta(null);
    setInfo(null);
    setError(null);
  }, []);

  useEffect(() => {
    return () => {
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    };
  }, []);

  return { meta, info, error, isLoading, load, reset };
}
