import { safeMsg } from "@/lib/safety";
import { useEffect, useMemo, useRef, useState } from "react";
import { FileAudio, Upload, Download, Loader2, Package, X, CheckCircle2, AlertTriangle, Square } from "lucide-react";
import { Dropzone } from "@/components/ui/Dropzone";
import { GamatoAudioPlayer } from "@/components/ui/GamatoAudioPlayer";
import { TimeRangeSlider } from "@/components/ui/TimeRangeSlider";
import { ToolInfoPanel } from "@/components/ui/ToolInfoPanel";
import { GamatoDesktopRecommended } from "@/components/ui/GamatoDesktopRecommended";
import { GamatoInlineAlert } from "@/components/ui/GamatoInlineAlert";
import { AudioExportPanel, buildSpec, kbpsOf, useExportState } from "@/components/ui/AudioExportPanel";
import { Btn } from "@/components/ui/primitives";
import { downloadBlob } from "@/lib/file";
import { sanitizeFileName } from "@/utils/sanitize";
import { decodeFileToPcm, probeAudioTrack } from "@/lib/audioDecode";
import { encodeAudio, estimateSize, FORMAT_META } from "@/lib/audioExport";
import { LOCALE, tr } from "@/i18n";

interface Item {
  id: string;
  file: File;
  duration: number | null;
  sampleRate: number | null;
  channels: number | null;
  noAudio?: boolean;
  status: "queued" | "working" | "done" | "error";
  progress: number;
  message?: string;
  result?: { blob: Blob; url: string; ext: string; label: string; info: string };
}

const uid = () => `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
const AUDIO_RE = /\.(mp3|wav|ogg|oga|m4a|aac|flac|opus|weba|webm|mp4|mov|mkv|wma|aiff?|amr)$/i;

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
const chName = (n: number | null) => (n === 1 ? tr("Mono") : n === 2 ? tr("Stereo") : n ? `${n} channel` : "");

export function AudioConvertHub() {
  const [items, setItems] = useState<Item[]>([]);
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const [ui, setUi] = useExportState();
  const [isDragging, setIsDragging] = useState(false);
  const [trimStart, setTrimStart] = useState(0);
  const [trimEnd, setTrimEnd] = useState(0);
  const [running, setRunning] = useState(false);
  const [info, setInfo] = useState<{ msg: string; tone: "success" | "error" | "warning" | "info" } | null>(null);
  const cancelRef = useRef({ cancelled: false });
  const [srcUrl, setSrcUrl] = useState<string | null>(null);

  const patch = (id: string, p: Partial<Item>) => setItems((is) => is.map((i) => (i.id === id ? { ...i, ...p } : i)));
  const single = items.length === 1 ? items[0] : null;

  useEffect(() => () => { itemsRef.current.forEach((i) => i.result && URL.revokeObjectURL(i.result.url)); }, []);

  // sumber untuk pemutar pratinjau (hanya saat 1 file)
  useEffect(() => {
    if (!single || single.noAudio) { setSrcUrl(null); return; }
    const u = URL.createObjectURL(single.file);
    setSrcUrl(u);
    return () => URL.revokeObjectURL(u);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [single?.id, single?.noAudio]);

  const clearResults = () =>
    setItems((is) => is.map((i) => {
      if (i.result) URL.revokeObjectURL(i.result.url);
      return i.noAudio ? i : { ...i, result: undefined, status: "queued", progress: 0, message: undefined };
    }));

  const addFiles = async (files: File[]) => {
    const ok = files.filter((f) => f.type.startsWith("audio/") || f.type.startsWith("video/") || AUDIO_RE.test(f.name));
    if (!ok.length) return setInfo({ msg: tr("Pilih file audio (MP3, WAV, OGG, M4A, FLAC…) atau video yang berisi audio."), tone: "error" });
    setInfo(null);
    const fresh: Item[] = ok.map((file) => ({ id: uid(), file, duration: null, sampleRate: null, channels: null, status: "queued", progress: 0 }));
    setItems((is) => [...is, ...fresh]);
    for (const it of fresh) {
      const pr = await probeAudioTrack(it.file);
      if (pr && !pr.hasAudio) {
        patch(it.id, { status: "error", noAudio: true, message: tr("Berkas ini tidak punya track audio.") });
      } else if (pr) {
        patch(it.id, { duration: pr.duration || null, sampleRate: pr.sampleRate || null, channels: pr.channels || null });
      } else {
        // format tak dikenali mediabunny → metadata lewat elemen <audio>
        const url = URL.createObjectURL(it.file);
        const a = document.createElement("audio");
        a.preload = "metadata";
        a.src = url;
        a.onloadedmetadata = () => { if (isFinite(a.duration)) patch(it.id, { duration: a.duration }); URL.revokeObjectURL(url); };
        a.onerror = () => URL.revokeObjectURL(url);
      }
    }
  };

  // reset rentang pangkas saat berkas tunggal berubah / durasinya diketahui
  useEffect(() => {
    if (single?.duration) { setTrimStart(0); setTrimEnd(single.duration); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [single?.id, single?.duration]);

  const removeItem = (id: string) => setItems((is) => { const t = is.find((i) => i.id === id); if (t?.result) URL.revokeObjectURL(t.result.url); return is.filter((i) => i.id !== id); });
  const resetAll = () => { itemsRef.current.forEach((i) => i.result && URL.revokeObjectURL(i.result.url)); setItems([]); setInfo(null); };

  const baseName = (n: string) => sanitizeFileName(n.replace(/\.[^.]+$/, "")) || "audio";
  const outName = (it: Item) => `${baseName(it.file.name)}.${it.result?.ext ?? FORMAT_META[ui.format].ext}`;

  const runAll = async () => {
    cancelRef.current = { cancelled: false };
    setRunning(true);
    setInfo(null);
    clearResults();
    const todo = itemsRef.current.filter((i) => !i.noAudio);
    let okCount = 0;
    for (const it of todo) {
      if (cancelRef.current.cancelled) break;
      try {
        patch(it.id, { status: "working", progress: 0.02, message: tr("Mendekode…") });
        const useTrim = !!single && !!single.duration && trimEnd > trimStart && (trimStart > 0.01 || trimEnd < single.duration - 0.01);
        const pcm = await decodeFileToPcm(it.file, useTrim ? { start: trimStart, end: trimEnd } : {});
        if (cancelRef.current.cancelled) throw new Error(tr("Dibatalkan."));
        patch(it.id, { progress: 0.2, message: tr("Mengkodekan {0}…", FORMAT_META[ui.format].label) });
        const spec = await buildSpec(ui, { signal: cancelRef.current, onProgress: (f) => patch(it.id, { progress: 0.2 + f * 0.78 }) });
        const r = await encodeAudio(pcm, spec);
        if (cancelRef.current.cancelled) throw new Error(tr("Dibatalkan."));
        patch(it.id, { status: "done", progress: 1, message: undefined, result: { blob: r.blob, url: URL.createObjectURL(r.blob), ext: r.ext, label: r.label, info: r.info } });
        okCount++;
      } catch (e: any) {
        patch(it.id, { status: "error", progress: 0, message: safeMsg(e) || tr("Gagal mengonversi audio.") });
      }
    }
    setRunning(false);
    if (cancelRef.current.cancelled) setInfo({ msg: tr("Dibatalkan."), tone: "warning" });
    else if (okCount) setInfo({ msg: tr("{0} file selesai dikonversi.", okCount), tone: "success" });
  };

  const downloadOne = (it: Item) => it.result && downloadBlob(it.result.blob, outName(it));
  const downloadZip = async () => {
    const done = items.filter((i) => i.result);
    if (!done.length) return;
    const { default: JSZip } = await import("jszip");
    const zip = new JSZip();
    const used = new Set<string>();
    for (const it of done) {
      let n = outName(it);
      let k = 2;
      while (used.has(n)) n = outName(it).replace(/(\.[^.]+)$/, `-${k++}$1`);
      used.add(n);
      zip.file(n, await it.result!.blob.arrayBuffer());
    }
    downloadBlob(await zip.generateAsync({ type: "blob" }), "audio-hasil-konversi.zip");
  };

  const doneCount = items.filter((i) => i.result).length;
  const validCount = items.filter((i) => !i.noAudio).length;
  const canRun = validCount > 0 && !running && (!single || !single.duration || trimEnd > trimStart);
  const totalSec = useMemo(() => {
    if (single && single.duration) return Math.max(0, trimEnd - trimStart);
    return items.reduce((a, i) => a + (i.noAudio ? 0 : i.duration ?? 0), 0);
  }, [items, single, trimStart, trimEnd]);
  const estimate = useMemo(() => {
    if (!totalSec) return null;
    const ch = ui.channels === "mono" ? 1 : ui.channels === "stereo" ? 2 : (single?.channels ?? 2);
    const sr = ui.sampleRate || single?.sampleRate || 44100;
    return estimateSize(ui.format, totalSec, { kbps: kbpsOf(ui), depth: ui.format === "flac" ? ui.flacDepth : ui.depth, sampleRate: ui.format === "opus" ? 48000 : sr, channels: ch });
  }, [totalSec, ui, single]);

  const label = FORMAT_META[ui.format].label;

  return (
    <div className="grid lg:grid-cols-[minmax(0,1fr)_380px] gap-6 items-start" data-testid="aconv-root">
      <div className="space-y-4 min-w-0">
        <GamatoDesktopRecommended toolName="Konversi Audio" />

        <Dropzone
          onFiles={addFiles}
          accept="audio/*,video/*"
          multiple
          isDragging={isDragging}
          setIsDragging={setIsDragging}
          label={items.length ? tr("Tambah audio lain") : tr("Drop file audio di sini")}
          sublabel={tr("MP3, WAV, OGG, M4A, FLAC, Opus — atau video; bisa banyak file sekaligus")}
          icon={<Upload className="w-8 h-8" />}
        />
        {info && <GamatoInlineAlert message={info.msg} tone={info.tone} />}

        {single && srcUrl && (
          <>
            <GamatoAudioPlayer src={srcUrl} label={single.file.name} />
            {single.duration ? (
              <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 p-5 shadow-sm space-y-2">
                <p className="text-sm font-bold text-slate-700 dark:text-slate-200">{tr("Rentang yang Dikonversi")}</p>
                <TimeRangeSlider duration={single.duration} start={trimStart} end={trimEnd} onChange={(s, e) => { setTrimStart(s); setTrimEnd(e); clearResults(); }} />
              </div>
            ) : null}
          </>
        )}

        {items.length > 0 && (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 p-5 shadow-sm space-y-3" data-testid="aconv-list">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold uppercase tracking-widest text-slate-400 dark:text-slate-500">{tr("{0} file", items.length)}</p>
              <button type="button" onClick={resetAll} disabled={running} className="text-xs font-semibold text-red-600 dark:text-red-400 disabled:opacity-40">{tr("Hapus semua")}</button>
            </div>
            <ul className="space-y-2">
              {items.map((it) => (
                <li key={it.id} className="rounded-xl border border-slate-200 dark:border-slate-700 p-3 space-y-2" data-testid="aconv-item">
                  <div className="flex items-center gap-3">
                    <FileAudio className="w-5 h-5 text-indigo-500 shrink-0" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-slate-800 dark:text-slate-100 truncate">{it.file.name}</p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {fmtBytes(it.file.size)}
                        {it.duration ? ` · ${fmtTime(it.duration)}` : ""}
                        {it.sampleRate ? ` · ${it.sampleRate.toLocaleString(LOCALE)} Hz` : ""}
                        {it.channels ? ` · ${chName(it.channels)}` : ""}
                      </p>
                    </div>
                    {it.status === "done" && it.result && (
                      <>
                        <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 flex items-center gap-1 shrink-0"><CheckCircle2 className="w-3.5 h-3.5" />{fmtBytes(it.result.blob.size)}</span>
                        <Btn variant="secondary" className="text-xs py-1.5 px-3 gap-1.5" onClick={() => downloadOne(it)} data-testid="aconv-dl"><Download className="w-3.5 h-3.5" />{tr("Unduh")}</Btn>
                      </>
                    )}
                    {it.status === "error" && <span className="text-xs font-semibold text-red-600 dark:text-red-400 flex items-center gap-1 shrink-0"><AlertTriangle className="w-3.5 h-3.5" />{tr("Gagal")}</span>}
                    <button type="button" aria-label={tr("Hapus")} disabled={running} onClick={() => removeItem(it.id)} className="p-1.5 text-slate-400 hover:text-red-500 disabled:opacity-40"><X className="w-4 h-4" /></button>
                  </div>
                  {it.status === "working" && (
                    <div className="space-y-1">
                      <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden"><div className="h-full bg-indigo-500 transition-all" style={{ width: `${Math.round(it.progress * 100)}%` }} /></div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">{it.message} {Math.round(it.progress * 100)}%</p>
                    </div>
                  )}
                  {it.status === "error" && it.message && <p className="text-xs text-red-600 dark:text-red-400">{it.message}</p>}
                  {it.status === "done" && it.result && (
                    <div className="space-y-1.5">
                      <GamatoAudioPlayer src={it.result.url} label={tr("Hasil ({0})", it.result.label)} />
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">{it.result.label} · {it.result.info}</p>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      <div className="space-y-4 lg:sticky lg:top-24">
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 p-5 shadow-sm space-y-4">
          <AudioExportPanel state={ui} onChange={(p) => { setUi(p); if (doneCount) clearResults(); }} disabled={running} sourceRate={single?.sampleRate ?? undefined} />
          {estimate !== null && items.length > 0 && (
            <p className="text-xs text-slate-500 dark:text-slate-400" data-testid="aconv-estimate">{tr("Perkiraan ukuran hasil ≈ {0}", fmtBytes(estimate))}{ui.format === "flac" ? tr(" (tergantung isi)") : ""}</p>
          )}
          {running ? (
            <Btn variant="danger" className="w-full gap-2" onClick={() => { cancelRef.current.cancelled = true; }} data-testid="aconv-cancel"><Square className="w-4 h-4" />{tr("Batalkan")}</Btn>
          ) : (
            <Btn onClick={runAll} disabled={!canRun} className="w-full gap-2" data-testid="aconv-run">
              <FileAudio className="w-4 h-4" />
              {validCount > 1 ? tr("Konversi {0} file ke {1}", validCount, label) : tr("Konversi ke {0}", label)}
            </Btn>
          )}
          {running && <p className="flex items-center gap-2 text-xs text-slate-500"><Loader2 className="w-3.5 h-3.5 animate-spin" />{tr("Memproses di perangkatmu…")}</p>}
          {doneCount > 1 && (
            <Btn variant="secondary" className="w-full gap-2" onClick={downloadZip} data-testid="aconv-zip"><Package className="w-4 h-4" />{tr("Unduh semua ({0}) — ZIP", doneCount)}</Btn>
          )}
        </div>

        <ToolInfoPanel
          icon={<FileAudio className="w-5 h-5" />}
          label={tr("Konversi Audio — {0}", label)}
          desc={tr("Ganti format, bitrate, sample rate, kanal, plus tag & sampul")}
          points={[
            tr("Dibaca lewat WebCodecs lalu di-encode langsung di browser — bukan real-time, jadi file 5 menit biasanya selesai dalam hitungan detik."),
            ui.format === "flac" || ui.format === "wav"
              ? tr("Mode lossless: tidak ada penurunan mutu. FLAC ±40–60% lebih kecil dari WAV dengan kualitas identik.")
              : tr("Format lossy: pilih bitrate lebih tinggi untuk mutu lebih jernih, lebih rendah untuk file lebih kecil."),
            tr("Banyak file sekaligus → unduh satu per satu atau sebagai ZIP. Pangkas rentang tersedia saat hanya satu file."),
            tr("File tidak pernah diunggah ke server mana pun."),
          ]}
        />
      </div>
    </div>
  );
}
