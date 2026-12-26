import { safeMsg } from "@/lib/safety";
import { useEffect, useMemo, useRef, useState } from "react";
import { Layers, Upload, Trash2, ArrowUp, ArrowDown, Plus, Volume2, VolumeX, Loader2 } from "lucide-react";
import { VideoContainerPicker, useVideoContainerChoice } from "@/components/ui/VideoContainerPicker";
import { Dropzone } from "@/components/ui/Dropzone";
import { GamatoSlider } from "@/components/ui/GamatoSlider";
import { GamatoSelect } from "@/components/ui/GamatoSelect";
import { GamatoColorPicker } from "@/components/ui/GamatoColorPicker";
import { ToolInfoPanel } from "@/components/ui/ToolInfoPanel";
import { Label } from "@/components/ui/primitives";
import { GamatoDesktopRecommended } from "@/components/ui/GamatoDesktopRecommended";
import { formatTime } from "@/lib/videoEngine";
import { layoutPieces, probeVideoFile, grabFrames, renderVideo, TRANSITION_LABELS, type ProbeInfo, type RenderPiece, type TransitionKind } from "@/lib/videoRender";
import { tr } from "@/i18n";
import { card, cap, FPS_OPTIONS, ResultCard, RenderProgress, RunButton, TimeField, fmtBytes, isVideoFile, pickFps, resolveContainer, useRenderJob } from "./videoKit";

type Clip = { id: string; file: File; info: ProbeInfo; thumb: string | null; start: number; end: number; volume: number; mute: boolean; trans: TransitionKind | "global" };
let cid = 0;

const RATIOS: { id: string; label: string; r: number | null }[] = [
  { id: "first", label: tr("Ikuti klip pertama"), r: null },
  { id: "16:9", label: "16:9", r: 16 / 9 },
  { id: "9:16", label: "9:16", r: 9 / 16 },
  { id: "1:1", label: "1:1", r: 1 },
  { id: "4:3", label: "4:3", r: 4 / 3 },
  { id: "4:5", label: "4:5", r: 4 / 5 },
];
const TRANS_KINDS = Object.keys(TRANSITION_LABELS) as TransitionKind[];
const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);

export function VideoMerge() {
  const [clips, setClips] = useState<Clip[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [transition, setTransition] = useState<TransitionKind>("cut");
  const [transDur, setTransDur] = useState(1);
  const [ratioId, setRatioId] = useState("first");
  const [outH, setOutH] = useState(0);
  const [bg, setBg] = useState("#000000");
  const [fpsChoice, setFpsChoice] = useState(0);
  const [fadeIn, setFadeIn] = useState(0);
  const [fadeOut, setFadeOut] = useState(0);
  const [container, setContainer] = useVideoContainerChoice();
  const urls = useRef<string[]>([]);
  const job = useRenderJob();

  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);

  const addFiles = async (files: File[]) => {
    const vids = files.filter(isVideoFile);
    if (!vids.length) return;
    setLoading(true);
    setLoadErr(null);
    const added: Clip[] = [];
    const errors: string[] = [];
    for (const f of vids) {
      try {
        const info = await probeVideoFile(f);
        if (!info.hasVideo) throw new Error(tr("File ini tidak berisi track video."));
        if (!info.canDecodeVideo) throw new Error(tr("Browser ini tidak bisa membaca kodek video file ini ({0}). Coba ekspor ulang video sumber ke H.264/MP4, atau gunakan Chrome/Edge/Safari versi desktop terbaru.", info.videoCodec ?? "?"));
        let thumb: string | null = null;
        try {
          const [c] = await grabFrames(f, [Math.min(0.1, info.duration / 2)], { maxWidth: 220 });
          thumb = c.toDataURL("image/jpeg", 0.7);
        } catch {
          thumb = null;
        }
        added.push({ id: `c${cid++}`, file: f, info, thumb, start: 0, end: info.duration, volume: 100, mute: false, trans: "global" });
      } catch (e: any) {
        errors.push(`${f.name}: ${safeMsg(e) || tr("Gagal membaca video.")}`);
      }
    }
    setClips((c) => [...c, ...added]);
    if (errors.length) setLoadErr(errors.join("\n"));
    setLoading(false);
    job.clear();
  };

  const patch = (id: string, p: Partial<Clip>) => setClips((c) => c.map((x) => (x.id === id ? { ...x, ...p } : x)));
  const move = (i: number, d: number) =>
    setClips((c) => {
      const j = i + d;
      if (j < 0 || j >= c.length) return c;
      const n = [...c];
      [n[i], n[j]] = [n[j], n[i]];
      return n;
    });

  const first = clips[0];
  const out = useMemo(() => {
    if (!first) return { w: 0, h: 0 };
    const r = RATIOS.find((x) => x.id === ratioId)?.r ?? first.info.width / first.info.height;
    const baseH = outH || (RATIOS.find((x) => x.id === ratioId)?.r == null ? first.info.height : r >= 1 ? 1080 : 1920);
    // untuk rasio potret, sisi terpendek = outH (atau 1080) agar 9:16 → 1080×1920
    if (r < 1 && ratioId !== "first") {
      const short = outH ? Math.round(outH * r) : 1080;
      return { w: even(short), h: even(short / r) };
    }
    return { w: even(baseH * r), h: even(baseH) };
  }, [first, ratioId, outH]);

  const pieces: RenderPiece[] = useMemo(
    () =>
      clips.map((c, i) => ({
        source: c.file,
        start: c.start,
        end: c.end,
        volume: c.volume / 100,
        mute: c.mute || !c.info.hasAudio,
        transitionAfter: i < clips.length - 1 ? { type: c.trans === "global" ? transition : c.trans, duration: transDur } : null,
      })),
    [clips, transition, transDur]
  );
  const total = useMemo(() => (pieces.length ? layoutPieces(pieces).total : 0), [pieces]);
  const anyAudio = clips.some((c) => c.info.hasAudio && !c.mute);

  const runExport = async () => {
    if (!clips.length || !first) return;
    await job.run((c, onP) =>
      renderVideo({
        pieces,
        width: out.w,
        height: out.h,
        fps: pickFps(Math.max(...clips.map((x) => x.info.fps)), fpsChoice),
        container: resolveContainer(container, first.file),
        includeAudio: anyAudio,
        background: bg,
        fadeIn,
        fadeOut,
        signal: c,
        onProgress: onP,
      })
    );
  };

  return (
    <div className="space-y-4">
      <GamatoDesktopRecommended toolName="Gabung & Transisi Video" />
      <div className="grid lg:grid-cols-[1fr_340px] gap-6 items-start">
        <div className="space-y-4">
          <Dropzone onFiles={addFiles} accept="video/*" multiple label={loading ? tr("Membaca video…") : clips.length ? tr("Tambah video lagi") : tr("Drop beberapa video di sini")} sublabel={tr("MP4, WebM, MOV — urutan bisa diatur setelahnya")} icon={loading ? <Loader2 className="w-8 h-8 animate-spin" /> : <Upload className="w-8 h-8" />} />

          {clips.length > 0 && (
            <div className={card}>
              <div className="flex items-center justify-between">
                <p className={cap}>{tr("Urutan klip ({0})", clips.length)}</p>
                <button type="button" className="text-xs font-semibold text-slate-500 hover:text-red-500" onClick={() => { setClips([]); job.clear(); }}>{tr("Kosongkan")}</button>
              </div>
              <ol className="space-y-3" data-testid="clip-list">
                {clips.map((c, i) => (
                  <li key={c.id} data-testid="clip-row" className="rounded-xl border border-slate-200 dark:border-slate-700 p-3 space-y-3">
                    <div className="flex gap-3 items-center">
                      <div className="w-24 h-14 rounded-lg bg-slate-900 overflow-hidden shrink-0 flex items-center justify-center">
                        {c.thumb ? <img src={c.thumb} alt="" className="w-full h-full object-cover" /> : <Layers className="w-5 h-5 text-slate-500" />}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-slate-800 dark:text-slate-100 truncate">{i + 1}. {c.file.name}</p>
                        <p className="text-[11px] text-slate-500">{c.info.width}×{c.info.height} · {formatTime(c.info.duration)} · {fmtBytes(c.file.size)}</p>
                      </div>
                      <div className="flex flex-col gap-0.5">
                        <button type="button" aria-label={tr("Naikkan urutan")} disabled={i === 0} onClick={() => move(i, -1)} className="p-1 rounded text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30"><ArrowUp className="w-4 h-4" /></button>
                        <button type="button" aria-label={tr("Turunkan urutan")} disabled={i === clips.length - 1} onClick={() => move(i, 1)} className="p-1 rounded text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-30"><ArrowDown className="w-4 h-4" /></button>
                      </div>
                      <button type="button" aria-label={tr("Hapus klip")} onClick={() => setClips((l) => l.filter((x) => x.id !== c.id))} className="p-2 text-slate-500 hover:text-red-500"><Trash2 className="w-4 h-4" /></button>
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-[1fr_1fr_auto] gap-2 items-end">
                      <div><Label>{tr("Mulai")}</Label><TimeField label={tr("Mulai klip {0}", i + 1)} value={c.start} max={c.end - 0.05} onCommit={(v) => patch(c.id, { start: v })} /></div>
                      <div><Label>{tr("Akhir")}</Label><TimeField label={tr("Akhir klip {0}", i + 1)} value={c.end} min={c.start + 0.05} max={c.info.duration} onCommit={(v) => patch(c.id, { end: v })} /></div>
                      <button type="button" disabled={!c.info.hasAudio} onClick={() => patch(c.id, { mute: !c.mute })} aria-label={tr("Bisukan klip {0}", i + 1)} className="col-span-2 sm:col-span-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 disabled:opacity-40">
                        {c.mute || !c.info.hasAudio ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}{!c.info.hasAudio ? tr("Tanpa audio") : c.mute ? tr("Bisu") : tr("Audio")}
                      </button>
                    </div>
                    {c.info.hasAudio && !c.mute && (
                      <div>
                        <div className="flex justify-between"><Label>{tr("Volume")}</Label><span className="text-xs font-bold text-indigo-600 dark:text-indigo-400">{c.volume}%</span></div>
                        <GamatoSlider min={0} max={200} step={5} value={c.volume} onChange={(v) => patch(c.id, { volume: v })} aria-label={tr("Volume klip {0}", i + 1)} />
                      </div>
                    )}
                    {i < clips.length - 1 && (
                      <GamatoSelect label={tr("Transisi ke klip berikutnya")} value={c.trans} onChange={(e) => patch(c.id, { trans: e.target.value as Clip["trans"] })}>
                        <option value="global">{tr("Ikuti pengaturan umum")} ({TRANSITION_LABELS[transition]})</option>
                        {TRANS_KINDS.map((k) => <option key={k} value={k}>{TRANSITION_LABELS[k]}</option>)}
                      </GamatoSelect>
                    )}
                  </li>
                ))}
              </ol>
            </div>
          )}

          {clips.length > 0 && (
            <div className={card}>
              <p className={cap}>{tr("Transisi umum & kanvas")}</p>
              <div className="grid sm:grid-cols-2 gap-3">
                <GamatoSelect label={tr("Transisi")} value={transition} onChange={(e) => setTransition(e.target.value as TransitionKind)}>
                  {TRANS_KINDS.map((k) => <option key={k} value={k}>{TRANSITION_LABELS[k]}</option>)}
                </GamatoSelect>
                <div>
                  <div className="flex justify-between mb-1"><Label>{tr("Durasi transisi")}</Label><span className="text-sm font-bold text-indigo-600 dark:text-indigo-400">{transDur}s</span></div>
                  <GamatoSlider min={0.2} max={3} step={0.1} value={transDur} onChange={(v) => setTransDur(Math.round(v * 10) / 10)} aria-label={tr("Durasi transisi")} />
                </div>
                <GamatoSelect label={tr("Rasio kanvas")} value={ratioId} onChange={(e) => setRatioId(e.target.value)}>
                  {RATIOS.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
                </GamatoSelect>
                <GamatoSelect label={tr("Tinggi hasil")} value={String(outH)} onChange={(e) => setOutH(Number(e.target.value))}>
                  <option value={0}>{tr("Otomatis")}</option>
                  {[2160, 1440, 1080, 720, 480, 360].map((v) => <option key={v} value={v}>{v}p</option>)}
                </GamatoSelect>
              </div>
              <GamatoColorPicker value={bg} onChange={setBg} label={tr("Warna latar (bila rasio klip berbeda)")} />
              <div className="grid grid-cols-2 gap-4">
                <div><div className="flex justify-between mb-1"><Label>{tr("Fade in")}</Label><span className="text-sm font-bold text-indigo-600 dark:text-indigo-400">{fadeIn}s</span></div><GamatoSlider min={0} max={5} step={0.5} value={fadeIn} onChange={setFadeIn} aria-label={tr("Fade in")} /></div>
                <div><div className="flex justify-between mb-1"><Label>{tr("Fade out")}</Label><span className="text-sm font-bold text-indigo-600 dark:text-indigo-400">{fadeOut}s</span></div><GamatoSlider min={0} max={5} step={0.5} value={fadeOut} onChange={setFadeOut} aria-label={tr("Fade out")} /></div>
              </div>
            </div>
          )}

          <ResultCard job={job} baseName="gabungan" suffix="gabung" />
          {loadErr && <p role="alert" className="text-sm text-red-600 dark:text-red-400 whitespace-pre-line">{loadErr}</p>}
          {job.error && <p role="alert" className="text-sm text-red-600 dark:text-red-400" data-testid="export-error">{job.error}</p>}
        </div>

        <div className="space-y-4 lg:sticky lg:top-24">
          {clips.length > 0 && (
            <div className={card}>
              <div className="flex justify-between text-sm"><span className="text-slate-500">{tr("Total durasi")}</span><span className="font-bold font-mono text-slate-800 dark:text-slate-100" data-testid="total-duration">{formatTime(total)}</span></div>
              <p className="text-[11px] text-slate-500" data-testid="out-dims">{tr("Keluaran: {0}×{1}", out.w, out.h)}</p>
              <GamatoSelect label={tr("Frame rate")} value={String(fpsChoice)} onChange={(e) => setFpsChoice(Number(e.target.value))}>
                {FPS_OPTIONS.map((o) => <option key={o.v} value={o.v}>{o.label}</option>)}
              </GamatoSelect>
              <VideoContainerPicker value={container} onChange={setContainer} disabled={job.running} />
              <RenderProgress job={job} />
              <RunButton job={job} onClick={runExport} disabled={clips.length < 1} icon={<Plus className="w-4 h-4" />}>{clips.length > 1 ? tr("Gabung & Ekspor") : tr("Ekspor")}</RunButton>
            </div>
          )}
          <ToolInfoPanel
            icon={<Layers className="w-5 h-5" />}
            label={tr("Gabung & Transisi")}
            desc={tr("Satukan klip dengan 13 transisi")}
            points={[
              tr("Atur urutan, potong tiap klip, dan setel volume per klip."),
              tr("Transisi umum atau berbeda per sambungan: crossfade, geser, sapu, zoom, iris, dan lainnya."),
              tr("Klip berbeda resolusi/rasio otomatis diselaraskan ke satu kanvas."),
            ]}
          />
        </div>
      </div>
    </div>
  );
}
