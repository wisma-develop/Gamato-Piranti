import { useEffect, useMemo, useRef, useState } from "react";
import { Scissors, Upload, Plus, Trash2, Volume2, VolumeX, ChevronsLeft, ChevronLeft, ChevronRight, ChevronsRight, FolderArchive, Crosshair } from "lucide-react";
import { VideoContainerPicker, useVideoContainerChoice } from "@/components/ui/VideoContainerPicker";
import { Dropzone } from "@/components/ui/Dropzone";
import { GamatoPlayer } from "@/components/ui/GamatoPlayer";
import { GamatoSlider } from "@/components/ui/GamatoSlider";
import { GamatoSelect } from "@/components/ui/GamatoSelect";
import { TimeRangeSlider } from "@/components/ui/TimeRangeSlider";
import { ToolInfoPanel } from "@/components/ui/ToolInfoPanel";
import { Btn, Label } from "@/components/ui/primitives";
import { GamatoDesktopRecommended } from "@/components/ui/GamatoDesktopRecommended";
import { useVideoFile } from "@/hooks/useVideoFile";
import { downloadBlob } from "@/lib/file";
import { sanitizeFileName } from "@/utils/sanitize";
import { formatTime } from "@/lib/videoEngine";
import { renderVideo } from "@/lib/videoRender";
import { cn } from "@/utils/cn";
import { tr } from "@/i18n";
import { card, cap, FPS_OPTIONS, RES_OPTIONS, RenderProgress, ResultCard, RunButton, TimeField, fmtBytes, fmtClock, isVideoFile, pickFps, resolveContainer, scaledDims, seekBy, useRenderJob } from "./videoKit";

type Mode = "trim" | "cut" | "split";
type Seg = { id: string; start: number; end: number };
let segCounter = 0;
const newId = () => `s${Date.now().toString(36)}${segCounter++}`;

export function computeKeepSegments(duration: number, remove: { start: number; end: number }[]) {
  const sorted = remove
    .map((s) => ({ start: Math.max(0, Math.min(duration, Math.min(s.start, s.end))), end: Math.max(0, Math.min(duration, Math.max(s.start, s.end))) }))
    .filter((s) => s.end > s.start)
    .sort((a, b) => a.start - b.start);
  const keep: { start: number; end: number }[] = [];
  let cursor = 0;
  for (const seg of sorted) {
    if (seg.start > cursor) keep.push({ start: cursor, end: seg.start });
    cursor = Math.max(cursor, seg.end);
  }
  if (cursor < duration) keep.push({ start: cursor, end: duration });
  return keep.filter((k) => k.end - k.start > 0.05);
}

/** Titik potong → bagian-bagian berurutan dalam rentang [from, to]. */
export function partsFromMarkers(from: number, to: number, markers: number[]) {
  const pts = Array.from(new Set(markers.filter((m) => m > from + 0.05 && m < to - 0.05).map((m) => Math.round(m * 1000) / 1000))).sort((a, b) => a - b);
  const edges = [from, ...pts, to];
  const parts: { start: number; end: number }[] = [];
  for (let i = 0; i < edges.length - 1; i++) parts.push({ start: edges[i], end: edges[i + 1] });
  return parts;
}

export function VideoTrim() {
  const { meta, info, error: loadError, isLoading, load, reset } = useVideoFile();
  const [mode, setMode] = useState<Mode>("trim");
  const [trimStart, setTrimStart] = useState(0);
  const [trimEnd, setTrimEnd] = useState(0);
  const [remove, setRemove] = useState<Seg[]>([]);
  const [markers, setMarkers] = useState<number[]>([]);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(100);
  const [fadeIn, setFadeIn] = useState(0);
  const [fadeOut, setFadeOut] = useState(0);
  const [resH, setResH] = useState(0);
  const [fpsChoice, setFpsChoice] = useState(0);
  const [playhead, setPlayhead] = useState(0);
  const [container, setContainer] = useVideoContainerChoice();
  const [zip, setZip] = useState<{ blob: Blob; count: number } | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const job = useRenderJob();

  useEffect(() => {
    if (!meta) return;
    setTrimStart(0);
    setTrimEnd(meta.duration);
    setRemove([]);
    setMarkers([]);
    setZip(null);
    job.clear();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meta]);

  const duration = meta?.duration ?? 0;
  const fps = info?.fps || 30;
  const hasAudio = info ? info.hasAudio : true;

  const keep = useMemo(() => {
    if (!meta) return [];
    if (mode === "trim") return trimEnd - trimStart > 0.04 ? [{ start: trimStart, end: trimEnd }] : [];
    if (mode === "cut") return computeKeepSegments(meta.duration, remove);
    return [];
  }, [mode, trimStart, trimEnd, remove, meta]);

  const parts = useMemo(() => (mode === "split" && meta ? partsFromMarkers(trimStart, trimEnd, markers) : []), [mode, markers, trimStart, trimEnd, meta]);
  const resultDuration = mode === "split" ? trimEnd - trimStart : keep.reduce((s, k) => s + (k.end - k.start), 0);
  const out = meta ? scaledDims(meta.width, meta.height, resH) : { w: 0, h: 0 };

  const handleFiles = (files: File[]) => {
    const f = files.find(isVideoFile);
    if (f) load(f);
  };

  const addRemove = () => {
    if (!meta) return;
    const mid = Math.min(Math.max(playhead, 0), meta.duration);
    setRemove((p) => [...p, { id: newId(), start: Math.max(0, mid - 1), end: Math.min(meta.duration, mid + 1) }]);
  };
  const patchRemove = (id: string, patch: Partial<Seg>) => setRemove((p) => p.map((s) => (s.id === id ? { ...s, ...patch } : s)));

  const fillMarkers = (kind: "equal" | "every", n: number) => {
    if (!meta || n <= 0) return;
    const span = trimEnd - trimStart;
    const pts: number[] = [];
    if (kind === "equal") for (let i = 1; i < n; i++) pts.push(trimStart + (span * i) / n);
    else for (let t = trimStart + n; t < trimEnd - 0.05; t += n) pts.push(t);
    setMarkers(pts);
  };
  const [everySec, setEverySec] = useState(10);
  const [equalN, setEqualN] = useState(3);

  const baseName = meta?.file.name.replace(/\.[^.]+$/, "") || "video";

  const buildPieces = (segs: { start: number; end: number }[]) =>
    segs.map((sg) => ({ source: meta!.file, start: sg.start, end: sg.end, volume: volume / 100, mute: muted || !hasAudio }));

  const runExport = async () => {
    if (!meta) return;
    setZip(null);
    const cont = resolveContainer(container, meta.file);
    const common = { width: out.w, height: out.h, fps: pickFps(fps, fpsChoice), container: cont, includeAudio: !muted && hasAudio };
    if (mode !== "split") {
      if (!keep.length) return;
      await job.run((c, onP) => renderVideo({ ...common, pieces: buildPieces(keep), fadeIn, fadeOut, signal: c, onProgress: onP }));
      return;
    }
    if (!parts.length) return;
    await job.run(async (c, onP) => {
      const JSZip = (await import("jszip")).default;
      const z = new JSZip();
      let first: Awaited<ReturnType<typeof renderVideo>> | null = null;
      const pad = String(parts.length).length;
      for (let i = 0; i < parts.length; i++) {
        const r = await renderVideo({ ...common, pieces: buildPieces([parts[i]]), fadeIn: i === 0 ? fadeIn : 0, fadeOut: i === parts.length - 1 ? fadeOut : 0, signal: c, onProgress: (p) => onP((i + p) / parts.length) });
        z.file(`${sanitizeFileName(baseName)}-bagian-${String(i + 1).padStart(pad, "0")}.${r.ext}`, r.blob);
        if (!first) first = r;
      }
      const blob = await z.generateAsync({ type: "blob", compression: "STORE" });
      setZip({ blob, count: parts.length });
      return first!;
    });
  };

  const stepBtn = "p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40";
  const tab = (m: Mode, label: string) => (
    <button key={m} type="button" data-testid={`mode-${m}`} onClick={() => setMode(m)} className={cn("py-2.5 px-2 rounded-xl text-sm font-semibold border-2 transition-all", mode === m ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300" : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300")}>
      {label}
    </button>
  );

  return (
    <div className="space-y-4">
      <GamatoDesktopRecommended toolName="Potong Video" />
      <div className="grid lg:grid-cols-[1fr_340px] gap-6 items-start">
        <div className="space-y-4">
          {!meta ? (
            <Dropzone onFiles={handleFiles} accept="video/*" multiple={false} label={isLoading ? tr("Memuat video…") : tr("Drop video di sini")} sublabel={tr("MP4, WebM, MOV — diproses langsung di browser")} icon={<Upload className="w-8 h-8" />} />
          ) : (
            <>
              <GamatoPlayer ref={videoRef} src={meta.url} label={meta.file.name} onTimeUpdate={setPlayhead} />

              <div className={card}>
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1" role="group" aria-label={tr("Navigasi frame")}>
                    <button type="button" className={stepBtn} aria-label={tr("Mundur 1 detik")} onClick={() => seekBy(videoRef.current, -1, duration)}><ChevronsLeft className="w-4 h-4" /></button>
                    <button type="button" className={stepBtn} aria-label={tr("Mundur 1 frame")} data-testid="frame-back" onClick={() => seekBy(videoRef.current, -1 / fps, duration)}><ChevronLeft className="w-4 h-4" /></button>
                    <span className="px-2 text-xs font-mono text-slate-600 dark:text-slate-300 min-w-[78px] text-center" data-testid="playhead">{fmtClock(playhead)}</span>
                    <button type="button" className={stepBtn} aria-label={tr("Maju 1 frame")} data-testid="frame-fwd" onClick={() => seekBy(videoRef.current, 1 / fps, duration)}><ChevronRight className="w-4 h-4" /></button>
                    <button type="button" className={stepBtn} aria-label={tr("Maju 1 detik")} onClick={() => seekBy(videoRef.current, 1, duration)}><ChevronsRight className="w-4 h-4" /></button>
                  </div>
                  <span className="text-[11px] text-slate-500">{tr("{0} fps", Math.round(fps * 100) / 100)}</span>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {tab("trim", tr("Simpan 1 Bagian"))}
                  {tab("cut", tr("Buang Bagian"))}
                  {tab("split", tr("Bagi Jadi File"))}
                </div>

                {(mode === "trim" || mode === "split") && (
                  <div className="space-y-3">
                    <TimeRangeSlider duration={duration} start={trimStart} end={trimEnd} onChange={(s, e) => { setTrimStart(s); setTrimEnd(e); }} playhead={playhead} minGap={0.05} />
                    <div className="grid grid-cols-[1fr_auto_1fr] gap-2 items-end">
                      <div>
                        <Label>{tr("Mulai")}</Label>
                        <TimeField label={tr("Waktu mulai")} testId="trim-start" value={trimStart} max={trimEnd - 0.05} onCommit={setTrimStart} />
                      </div>
                      <span className="pb-2 text-slate-400 text-sm">→</span>
                      <div>
                        <Label>{tr("Akhir")}</Label>
                        <TimeField label={tr("Waktu akhir")} testId="trim-end" value={trimEnd} min={trimStart + 0.05} max={duration} onCommit={setTrimEnd} />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <Btn variant="secondary" className="gap-1.5 text-xs" onClick={() => setTrimStart(Math.min(playhead, trimEnd - 0.05))} data-testid="set-start"><Crosshair className="w-3.5 h-3.5" />{tr("Mulai = posisi sekarang")}</Btn>
                      <Btn variant="secondary" className="gap-1.5 text-xs" onClick={() => setTrimEnd(Math.max(playhead, trimStart + 0.05))} data-testid="set-end"><Crosshair className="w-3.5 h-3.5" />{tr("Akhir = posisi sekarang")}</Btn>
                    </div>
                  </div>
                )}

                {mode === "cut" && (
                  <div className="space-y-3">
                    <div className="relative h-3 rounded-full bg-emerald-100 dark:bg-emerald-500/15 overflow-hidden" aria-hidden="true">
                      {remove.map((s) => (
                        <div key={s.id} className="absolute top-0 h-full bg-red-400" style={{ left: `${(Math.min(s.start, s.end) / duration) * 100}%`, width: `${(Math.abs(s.end - s.start) / duration) * 100}%` }} />
                      ))}
                      <div className="absolute top-0 h-full w-0.5 bg-slate-900 dark:bg-white" style={{ left: `${(playhead / (duration || 1)) * 100}%` }} />
                    </div>
                    <p className="text-xs text-slate-500">{tr("Hijau = disimpan, merah = dibuang.")}</p>
                    {remove.map((seg, i) => (
                      <div key={seg.id} className="grid grid-cols-[1fr_1fr_auto] gap-2 items-center border border-slate-200 dark:border-slate-700 rounded-xl p-2.5" data-testid="cut-row">
                        <TimeField label={tr("Buang dari (bagian {0})", i + 1)} value={seg.start} max={duration} onCommit={(v) => patchRemove(seg.id, { start: v })} />
                        <TimeField label={tr("Buang sampai (bagian {0})", i + 1)} value={seg.end} max={duration} onCommit={(v) => patchRemove(seg.id, { end: v })} />
                        <button type="button" aria-label={tr("Hapus bagian ini")} onClick={() => setRemove((p) => p.filter((x) => x.id !== seg.id))} className="p-2 text-slate-500 hover:text-red-500"><Trash2 className="w-4 h-4" /></button>
                        <div className="col-span-3 flex gap-2">
                          <button type="button" className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400" onClick={() => patchRemove(seg.id, { start: playhead })}>{tr("Dari posisi sekarang")}</button>
                          <button type="button" className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400" onClick={() => patchRemove(seg.id, { end: playhead })}>{tr("Sampai posisi sekarang")}</button>
                        </div>
                      </div>
                    ))}
                    <Btn onClick={addRemove} variant="secondary" className="w-full gap-2 text-sm" data-testid="add-cut"><Plus className="w-4 h-4" />{tr("Tambah Bagian yang Dibuang")}</Btn>
                  </div>
                )}

                {mode === "split" && (
                  <div className="space-y-3 border-t border-slate-100 dark:border-slate-800 pt-3">
                    <p className={cap}>{tr("Titik potong")}</p>
                    <div className="grid grid-cols-[1fr_auto] gap-2 items-end">
                      <div>
                        <Label>{tr("Bagi rata menjadi")}</Label>
                        <input type="number" min={2} max={200} value={equalN} onChange={(e) => setEqualN(Math.max(2, Math.min(200, parseInt(e.target.value) || 2)))} aria-label={tr("Jumlah bagian")} className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100" />
                      </div>
                      <Btn variant="secondary" className="text-xs" onClick={() => fillMarkers("equal", equalN)} data-testid="split-equal">{tr("Terapkan")}</Btn>
                    </div>
                    <div className="grid grid-cols-[1fr_auto] gap-2 items-end">
                      <div>
                        <Label>{tr("Setiap … detik")}</Label>
                        <input type="number" min={1} value={everySec} onChange={(e) => setEverySec(Math.max(1, parseFloat(e.target.value) || 1))} aria-label={tr("Interval detik")} className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100" />
                      </div>
                      <Btn variant="secondary" className="text-xs" onClick={() => fillMarkers("every", everySec)} data-testid="split-every">{tr("Terapkan")}</Btn>
                    </div>
                    <div className="flex gap-2">
                      <Btn variant="secondary" className="flex-1 text-xs gap-1.5" onClick={() => setMarkers((m) => [...m, playhead])} data-testid="add-marker"><Plus className="w-3.5 h-3.5" />{tr("Titik potong di posisi sekarang")}</Btn>
                      <Btn variant="ghost" className="text-xs" onClick={() => setMarkers([])} disabled={!markers.length}>{tr("Hapus semua")}</Btn>
                    </div>
                    <ol className="space-y-1" data-testid="split-parts">
                      {parts.map((p, i) => (
                        <li key={i} className="flex justify-between text-xs font-mono bg-slate-50 dark:bg-slate-800 rounded-lg px-3 py-1.5 text-slate-700 dark:text-slate-200">
                          <span>{tr("Bagian {0}", i + 1)}</span>
                          <span>{fmtClock(p.start)} → {fmtClock(p.end)} ({formatTime(p.end - p.start)})</span>
                        </li>
                      ))}
                    </ol>
                  </div>
                )}

                <div className="flex items-center justify-between text-sm bg-slate-50 dark:bg-slate-800 rounded-xl px-4 py-2.5">
                  <span className="text-slate-500 dark:text-slate-400">{mode === "split" ? tr("{0} bagian · total", parts.length) : tr("Durasi hasil")}</span>
                  <span className="font-bold text-slate-800 dark:text-slate-100 font-mono" data-testid="result-duration">{formatTime(resultDuration)}</span>
                </div>
              </div>

              <div className={card}>
                <p className={cap}>{tr("Audio & transisi")}</p>
                <button type="button" onClick={() => setMuted((v) => !v)} disabled={!hasAudio} className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200 font-medium disabled:opacity-50" data-testid="toggle-audio">
                  {muted || !hasAudio ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                  {!hasAudio ? tr("Video ini tidak punya audio") : muted ? tr("Audio dibisukan") : tr("Audio disertakan")}
                </button>
                <div>
                  <div className="flex justify-between mb-1"><Label>{tr("Volume")}</Label><span className="text-sm font-bold text-indigo-600 dark:text-indigo-400">{volume}%</span></div>
                  <GamatoSlider min={0} max={200} step={5} value={volume} onChange={setVolume} disabled={muted || !hasAudio} aria-label={tr("Volume")} />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <div className="flex justify-between mb-1"><Label>{tr("Fade in")}</Label><span className="text-sm font-bold text-indigo-600 dark:text-indigo-400">{fadeIn}s</span></div>
                    <GamatoSlider min={0} max={5} step={0.5} value={fadeIn} onChange={setFadeIn} aria-label={tr("Fade in")} />
                  </div>
                  <div>
                    <div className="flex justify-between mb-1"><Label>{tr("Fade out")}</Label><span className="text-sm font-bold text-indigo-600 dark:text-indigo-400">{fadeOut}s</span></div>
                    <GamatoSlider min={0} max={5} step={0.5} value={fadeOut} onChange={setFadeOut} aria-label={tr("Fade out")} />
                  </div>
                </div>
              </div>

              <ResultCard
                job={job}
                baseName={baseName}
                suffix={mode === "cut" ? "potong" : mode === "split" ? "bagian-1" : "trim"}
                hideDownload={mode === "split" && !!zip}
                extra={
                  mode === "split" && zip ? (
                    <Btn onClick={() => downloadBlob(zip.blob, `${sanitizeFileName(baseName)}-bagian.zip`)} className="w-full gap-2" data-testid="download-zip">
                      <FolderArchive className="w-4 h-4" />
                      {tr("Unduh {0} bagian (ZIP · {1})", zip.count, fmtBytes(zip.blob.size))}
                    </Btn>
                  ) : null
                }
              />
            </>
          )}
          {loadError && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{loadError}</p>}
          {job.error && <p role="alert" className="text-sm text-red-600 dark:text-red-400" data-testid="export-error">{job.error}</p>}
        </div>

        <div className="space-y-4 lg:sticky lg:top-24">
          {meta && (
            <div className={card}>
              <p className={cap}>{meta.file.name}</p>
              <p className="text-sm text-slate-600 dark:text-slate-300">{tr("{0}×{1} · {2}", meta.width, meta.height, formatTime(meta.duration))}</p>
              {info && <p className="text-[11px] text-slate-500">{[info.videoCodec?.toUpperCase(), info.audioCodec ? info.audioCodec.toUpperCase() : tr("tanpa audio"), fmtBytes(meta.file.size)].filter(Boolean).join(" · ")}</p>}
              <div className="grid grid-cols-2 gap-2">
                <GamatoSelect label={tr("Resolusi")} value={String(resH)} onChange={(e) => setResH(Number(e.target.value))}>
                  {RES_OPTIONS.map((o) => <option key={o.v} value={o.v}>{o.label}</option>)}
                </GamatoSelect>
                <GamatoSelect label={tr("Frame rate")} value={String(fpsChoice)} onChange={(e) => setFpsChoice(Number(e.target.value))}>
                  {FPS_OPTIONS.map((o) => <option key={o.v} value={o.v}>{o.label}</option>)}
                </GamatoSelect>
              </div>
              <p className="text-[11px] text-slate-500">{tr("Keluaran: {0}×{1}", out.w, out.h)}</p>
              <VideoContainerPicker value={container} onChange={setContainer} disabled={job.running} />
              <RenderProgress job={job} label={tr("Memproses…")} />
              <RunButton job={job} onClick={runExport} disabled={mode === "split" ? !parts.length : !keep.length} icon={mode === "split" ? <FolderArchive className="w-4 h-4" /> : <Scissors className="w-4 h-4" />}>
                {mode === "split" ? tr("Bagi & Ekspor ZIP") : tr("Potong & Ekspor")}
              </RunButton>
              <button type="button" onClick={() => { job.clear(); setZip(null); reset(); }} className="w-full text-xs text-slate-500 hover:text-red-500 font-semibold">{tr("Ganti Video")}</button>
            </div>
          )}
          <ToolInfoPanel
            icon={<Scissors className="w-5 h-5" />}
            label={tr("Potong Video")}
            desc={tr("Trim, cut & bagi video — frame-akurat")}
            points={[
              tr("Diproses frame demi frame lewat WebCodecs — bukan perekaman real-time, jadi hasil selalu utuh dan tepat durasinya."),
              tr("Video tidak pernah diunggah ke server — semua pemrosesan terjadi di perangkatmu."),
              tr("Fade in/out, volume, resolusi, dan frame rate bisa diatur sekaligus."),
            ]}
          />
        </div>
      </div>
    </div>
  );
}
