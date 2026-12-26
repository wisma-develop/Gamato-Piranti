import { safeMsg } from "@/lib/safety";
import { useEffect, useMemo, useRef, useState } from "react";
import { AudioLines, Upload, Download, Loader2, Square, VolumeX, Film, X } from "lucide-react";
import { Dropzone } from "@/components/ui/Dropzone";
import { GamatoPlayer } from "@/components/ui/GamatoPlayer";
import { GamatoAudioPlayer } from "@/components/ui/GamatoAudioPlayer";
import { TimeRangeSlider } from "@/components/ui/TimeRangeSlider";
import { ToolInfoPanel } from "@/components/ui/ToolInfoPanel";
import { GamatoDesktopRecommended } from "@/components/ui/GamatoDesktopRecommended";
import { GamatoInlineAlert } from "@/components/ui/GamatoInlineAlert";
import { AudioExportPanel, buildSpec, kbpsOf, useExportState } from "@/components/ui/AudioExportPanel";
import { Btn } from "@/components/ui/primitives";
import { downloadBlob } from "@/lib/file";
import { sanitizeFileName } from "@/utils/sanitize";
import { decodeFileToPcm, probeAudioTrack, type AudioProbe } from "@/lib/audioDecode";
import { encodeAudio, estimateSize, FORMAT_META } from "@/lib/audioExport";
import { LOCALE, tr } from "@/i18n";

const MEDIA_RE = /\.(mp4|m4v|mov|webm|mkv|avi|ogv|3gp|ts|mts|m2ts|mp3|wav|ogg|m4a|flac|opus|aac)$/i;

function fmtBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}
function fmtTime(t: number): string {
  if (!Number.isFinite(t) || t < 0) return "0:00";
  const m = Math.floor(t / 60);
  const s = Math.floor(t % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export function AudioExtractFromVideo() {
  const [file, setFile] = useState<File | null>(null);
  const [probe, setProbe] = useState<AudioProbe | null | undefined>(undefined); // undefined = sedang dibaca, null = tak dikenali
  const [url, setUrl] = useState<string | null>(null);
  const [isVideo, setIsVideo] = useState(false);
  const [ui, setUi] = useExportState();
  const [isDragging, setIsDragging] = useState(false);
  const [start, setStart] = useState(0);
  const [end, setEnd] = useState(0);
  const [duration, setDuration] = useState(0);
  const [running, setRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState("");
  const [info, setInfo] = useState<{ msg: string; tone: "success" | "error" | "warning" | "info" } | null>(null);
  const [result, setResult] = useState<{ blob: Blob; url: string; ext: string; label: string; info: string } | null>(null);
  const cancelRef = useRef({ cancelled: false });
  const resultUrlRef = useRef<string | null>(null);

  const dropResult = () => {
    if (resultUrlRef.current) URL.revokeObjectURL(resultUrlRef.current);
    resultUrlRef.current = null;
    setResult(null);
  };
  useEffect(() => () => { if (resultUrlRef.current) URL.revokeObjectURL(resultUrlRef.current); }, []);
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);

  const load = async (files: File[]) => {
    const f = files.find((x) => x.type.startsWith("video/") || x.type.startsWith("audio/") || MEDIA_RE.test(x.name));
    if (!f) return setInfo({ msg: tr("Pilih file video (MP4, MOV, WebM, MKV…) atau audio."), tone: "error" });
    dropResult();
    setInfo(null);
    setFile(f);
    setProbe(undefined);
    setIsVideo(f.type.startsWith("video/") || /\.(mp4|m4v|mov|webm|mkv|avi|ogv|3gp|ts|mts|m2ts)$/i.test(f.name));
    setUrl(URL.createObjectURL(f));
    const p = await probeAudioTrack(f);
    setProbe(p);
    if (p && p.hasAudio && p.duration > 0) { setDuration(p.duration); setStart(0); setEnd(p.duration); }
  };

  const reset = () => { dropResult(); setFile(null); setProbe(undefined); setUrl(null); setInfo(null); setDuration(0); };

  const noAudio = probe !== undefined && probe !== null && !probe.hasAudio;
  const trimmed = duration > 0 && (start > 0.01 || end < duration - 0.01);

  const run = async () => {
    if (!file) return;
    cancelRef.current = { cancelled: false };
    setRunning(true);
    setInfo(null);
    dropResult();
    setProgress(0.02);
    setStage(tr("Membaca track audio…"));
    try {
      const pcm = await decodeFileToPcm(file, { ...(trimmed ? { start, end } : {}), onProgress: (f) => setProgress(0.02 + f * 0.5) });
      if (cancelRef.current.cancelled) throw new Error(tr("Dibatalkan."));
      setStage(tr("Mengkodekan {0}…", FORMAT_META[ui.format].label));
      const spec = await buildSpec(ui, { signal: cancelRef.current, onProgress: (f) => setProgress(0.52 + f * 0.46) });
      const r = await encodeAudio(pcm, spec);
      if (cancelRef.current.cancelled) throw new Error(tr("Dibatalkan."));
      const u = URL.createObjectURL(r.blob);
      resultUrlRef.current = u;
      setResult({ blob: r.blob, url: u, ext: r.ext, label: r.label, info: r.info });
      setProgress(1);
      setInfo({ msg: tr("Audio berhasil diambil ({0}).", fmtBytes(r.blob.size)), tone: "success" });
    } catch (e: any) {
      setInfo({ msg: safeMsg(e) || tr("Gagal mengekstrak audio."), tone: cancelRef.current.cancelled ? "warning" : "error" });
    } finally {
      setRunning(false);
    }
  };

  const baseName = file ? sanitizeFileName(file.name.replace(/\.[^.]+$/, "")) || "audio" : "audio";
  const download = () => result && downloadBlob(result.blob, `${baseName}.${result.ext}`);

  const seconds = trimmed ? Math.max(0, end - start) : duration;
  const estimate = useMemo(() => {
    if (!seconds || !probe || !probe.hasAudio) return null;
    const ch = ui.channels === "mono" ? 1 : ui.channels === "stereo" ? 2 : Math.min(2, probe.channels || 2);
    const sr = ui.sampleRate || probe.sampleRate || 44100;
    return estimateSize(ui.format, seconds, { kbps: kbpsOf(ui), depth: ui.format === "flac" ? ui.flacDepth : ui.depth, sampleRate: ui.format === "opus" ? 48000 : sr, channels: ch });
  }, [seconds, probe, ui]);

  return (
    <div className="grid lg:grid-cols-[minmax(0,1fr)_380px] gap-6 items-start" data-testid="aext-root">
      <div className="space-y-4 min-w-0">
        <GamatoDesktopRecommended toolName="Ekstrak Audio dari Video" />
        {!file ? (
          <Dropzone
            onFiles={load}
            accept="video/*,audio/*"
            multiple={false}
            isDragging={isDragging}
            setIsDragging={setIsDragging}
            label={tr("Drop file video di sini")}
            sublabel={tr("MP4, MOV, WebM, MKV, AVI — suaranya diambil jadi file audio terpisah")}
            icon={<Upload className="w-8 h-8" />}
          />
        ) : (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 p-4 shadow-sm flex items-center gap-3">
            <Film className="w-5 h-5 text-indigo-500 shrink-0" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-100 truncate">{file.name}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {fmtBytes(file.size)}
                {probe && probe.hasAudio ? ` · ${fmtTime(probe.duration)} · ${probe.codec.toUpperCase()} · ${probe.sampleRate.toLocaleString(LOCALE)} Hz · ${probe.channels === 1 ? tr("Mono") : probe.channels === 2 ? tr("Stereo") : `${probe.channels} ch`}` : ""}
              </p>
            </div>
            <button type="button" aria-label={tr("Ganti file")} disabled={running} onClick={reset} className="p-1.5 text-slate-400 hover:text-red-500 disabled:opacity-40" data-testid="aext-reset"><X className="w-4 h-4" /></button>
          </div>
        )}
        {info && <GamatoInlineAlert message={info.msg} tone={info.tone} />}

        {noAudio && (
          <div className="rounded-2xl border border-amber-300 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/10 p-4 flex items-start gap-3" role="alert" data-testid="aext-noaudio">
            <VolumeX className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-bold text-amber-800 dark:text-amber-300">{tr("Video ini tidak punya suara")}</p>
              <p className="text-xs text-amber-700 dark:text-amber-400 mt-0.5">{tr("Tidak ditemukan track audio di berkas ini (video bisu), jadi tidak ada yang bisa diekstrak. Coba video lain.")}</p>
            </div>
          </div>
        )}
        {probe === null && file && <GamatoInlineAlert tone="warning" message={tr("Format berkas ini tidak dikenali secara langsung — coba tetap ekstrak; bila gagal, ekspor ulang video ke MP4.")} />}

        {file && url && !noAudio && (
          <>
            {isVideo ? <GamatoPlayer src={url} label={file.name} /> : <GamatoAudioPlayer src={url} label={file.name} />}
            {duration > 0 && (
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 p-5 shadow-sm space-y-2">
                <p className="text-sm font-bold text-slate-700 dark:text-slate-200">{tr("Bagian yang Diambil")}</p>
                <TimeRangeSlider duration={duration} start={start} end={end} onChange={(s, e) => { setStart(s); setEnd(e); dropResult(); }} />
              </div>
            )}
          </>
        )}

        {result && (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-emerald-200 dark:border-emerald-500/30 p-5 shadow-sm space-y-3" data-testid="aext-result">
            <GamatoAudioPlayer src={result.url} label={tr("Hasil ({0})", result.label)} />
            <div className="flex items-center justify-between gap-3">
              <p className="text-xs text-slate-500 dark:text-slate-400">{result.label} · {result.info} · {fmtBytes(result.blob.size)}</p>
              <Btn onClick={download} className="gap-2" data-testid="aext-download"><Download className="w-4 h-4" />{tr("Unduh Audio")}</Btn>
            </div>
          </div>
        )}
      </div>

      <div className="space-y-4 lg:sticky lg:top-24">
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 p-5 shadow-sm space-y-4">
          <AudioExportPanel state={ui} onChange={(p) => { setUi(p); dropResult(); }} disabled={running} sourceRate={probe?.sampleRate || undefined} />
          {estimate !== null && <p className="text-xs text-slate-500 dark:text-slate-400">{tr("Perkiraan ukuran hasil ≈ {0}", fmtBytes(estimate))}{ui.format === "flac" ? tr(" (tergantung isi)") : ""}</p>}
          {running && (
            <div className="space-y-1">
              <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden"><div className="h-full bg-indigo-500 transition-all" style={{ width: `${Math.round(progress * 100)}%` }} /></div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5"><Loader2 className="w-3 h-3 animate-spin" />{stage} {Math.round(progress * 100)}%</p>
            </div>
          )}
          {running ? (
            <Btn variant="danger" className="w-full gap-2" onClick={() => { cancelRef.current.cancelled = true; }} data-testid="aext-cancel"><Square className="w-4 h-4" />{tr("Batalkan")}</Btn>
          ) : (
            <Btn onClick={run} disabled={!file || noAudio || probe === undefined || (duration > 0 && end <= start)} className="w-full gap-2" data-testid="aext-run">
              <AudioLines className="w-4 h-4" />{tr("Ekstrak Audio")}
            </Btn>
          )}
        </div>
        <ToolInfoPanel
          icon={<AudioLines className="w-5 h-5" />}
          label={tr("Ekstrak Audio dari Video")}
          desc={tr("Ambil suara, pilih bagian, format, dan kualitas")}
          points={[
            tr("Track audio dibaca langsung tanpa memutar video (bukan real-time) — video panjang pun cepat."),
            tr("Pilih MP3/AAC untuk kompatibilitas, FLAC/WAV untuk kualitas penuh, atau Opus untuk ukuran terkecil."),
            tr("Video tanpa suara terdeteksi otomatis, jadi kamu tidak mengunduh berkas kosong."),
            tr("Semua diproses di browser — video tidak diunggah ke mana pun."),
          ]}
        />
      </div>
    </div>
  );
}
