import { useEffect, useMemo, useRef, useState } from "react";
import { Sparkles, Upload, RotateCcw, FlipHorizontal, FlipVertical, Volume2, VolumeX } from "lucide-react";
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
import { formatTime } from "@/lib/videoEngine";
import { renderVideo, computeContain, type PieceDraw } from "@/lib/videoRender";
import { FX_DEFAULT, drawWithFx, fxCss, useCssFilterPath, type FxParams } from "@/lib/videoFx";
import { cn } from "@/utils/cn";
import { tr } from "@/i18n";
import { card, cap, FPS_OPTIONS, RES_OPTIONS, RenderProgress, ResultCard, RunButton, TimeField, fmtBytes, isVideoFile, pickFps, resolveContainer, scaledDims, useRenderJob } from "./videoKit";

const PRESETS: { id: string; label: string; fx: Partial<FxParams> }[] = [
  { id: "normal", label: tr("Normal"), fx: {} },
  { id: "grayscale", label: tr("Hitam-Putih"), fx: { grayscale: 100 } },
  { id: "sepia", label: tr("Sepia"), fx: { sepia: 80 } },
  { id: "vintage", label: tr("Vintage"), fx: { sepia: 35, contrast: 110, brightness: 95, saturation: 85, vignette: 25 } },
  { id: "cool", label: tr("Dingin"), fx: { hue: 15, saturation: 110, brightness: 102 } },
  { id: "warm", label: tr("Hangat"), fx: { hue: -10, saturation: 115, brightness: 103 } },
  { id: "highcontrast", label: tr("Kontras Tinggi"), fx: { contrast: 140, saturation: 120 } },
  { id: "cinema", label: tr("Sinematik"), fx: { contrast: 115, saturation: 90, brightness: 95, hue: -5, vignette: 35 } },
  { id: "vivid", label: tr("Cerah"), fx: { saturation: 150, contrast: 110, brightness: 103 } },
  { id: "matte", label: tr("Pudar (Matte)"), fx: { contrast: 85, brightness: 108, saturation: 80 } },
  { id: "noir", label: tr("Noir"), fx: { grayscale: 100, contrast: 135, brightness: 90, vignette: 40 } },
  { id: "negative", label: tr("Negatif"), fx: { invert: 100 } },
];
const SPEEDS = [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4];

const SliderRow = ({ label, value, min, max, step = 1, suffix = "", onChange, id }: { label: string; value: number; min: number; max: number; step?: number; suffix?: string; onChange: (v: number) => void; id: string }) => (
  <div data-testid={`fx-${id}`}>
    <div className="flex justify-between items-center mb-1">
      <Label>{label}</Label>
      <span className="text-sm font-bold text-indigo-600 dark:text-indigo-400">{value}{suffix}</span>
    </div>
    <GamatoSlider min={min} max={max} step={step} value={value} onChange={onChange} aria-label={label} />
  </div>
);

export function VideoFilter() {
  const { meta, info, error: loadError, isLoading, load, reset } = useVideoFile();
  const [fx, setFx] = useState<FxParams>(FX_DEFAULT);
  const [presetId, setPresetId] = useState("normal");
  const [speed, setSpeed] = useState(1);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(100);
  const [fadeIn, setFadeIn] = useState(0);
  const [fadeOut, setFadeOut] = useState(0);
  const [trimStart, setTrimStart] = useState(0);
  const [trimEnd, setTrimEnd] = useState(0);
  const [resH, setResH] = useState(0);
  const [fpsChoice, setFpsChoice] = useState(0);
  const [playhead, setPlayhead] = useState(0);
  const [container, setContainer] = useVideoContainerChoice();
  const wrapRef = useRef<HTMLDivElement>(null);
  const job = useRenderJob();

  useEffect(() => {
    if (!meta) return;
    setTrimStart(0);
    setTrimEnd(meta.duration);
    job.clear();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meta]);

  // pratinjau: kecepatan putar mengikuti pilihan
  useEffect(() => {
    const v = wrapRef.current?.querySelector("video");
    if (v) v.playbackRate = speed;
  }, [speed, meta]);

  const hasAudio = info ? info.hasAudio : true;
  const fps = info?.fps || 30;
  const out = meta ? scaledDims(meta.width, meta.height, resH) : { w: 0, h: 0 };
  const outDur = Math.max(0, trimEnd - trimStart) / speed;

  const setFxKey = <K extends keyof FxParams>(k: K, v: FxParams[K]) => {
    setFx((p) => ({ ...p, [k]: v }));
    setPresetId("custom");
  };
  const applyPreset = (id: string) => {
    const pr = PRESETS.find((p) => p.id === id)!;
    setFx((p) => ({ ...FX_DEFAULT, ...pr.fx, flipH: p.flipH, flipV: p.flipV }));
    setPresetId(id);
  };

  const previewStyle = useMemo(() => {
    const f = fxCss(fx, fx.blur * 0.4);
    const t = `${fx.flipH ? "scaleX(-1)" : ""} ${fx.flipV ? "scaleY(-1)" : ""}`.trim();
    return { filter: f || undefined, transform: t || undefined } as React.CSSProperties;
  }, [fx]);

  const handleFiles = (files: File[]) => {
    const f = files.find(isVideoFile);
    if (f) load(f);
  };

  const runExport = async () => {
    if (!meta) return;
    const useCss = useCssFilterPath();
    const draw: PieceDraw = (ctx, frame, fw, fh, i) => {
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, i.w, i.h);
      const r = computeContain(fw, fh, i.w, i.h);
      drawWithFx(ctx, frame, { x: 0, y: 0, w: fw, h: fh }, r, i.w, i.h, fx, useCss);
    };
    await job.run((c, onP) =>
      renderVideo({
        pieces: [{ source: meta.file, start: trimStart, end: trimEnd, speed, volume: volume / 100, mute: muted || !hasAudio, draw }],
        width: out.w,
        height: out.h,
        fps: pickFps(fps, fpsChoice),
        container: resolveContainer(container, meta.file),
        includeAudio: !muted && hasAudio,
        fadeIn,
        fadeOut,
        signal: c,
        onProgress: onP,
      })
    );
  };

  return (
    <div className="space-y-4">
      <GamatoDesktopRecommended toolName="Kecepatan & Filter Video" />
      <div className="grid lg:grid-cols-[1fr_340px] gap-6 items-start">
        <div className="space-y-4">
          {!meta ? (
            <Dropzone onFiles={handleFiles} accept="video/*" multiple={false} label={isLoading ? tr("Memuat video…") : tr("Drop video di sini")} sublabel={tr("MP4, WebM, MOV — diproses langsung di browser")} icon={<Upload className="w-8 h-8" />} />
          ) : (
            <>
              <div ref={wrapRef} className="relative">
                <GamatoPlayer src={meta.url} label={meta.file.name} onTimeUpdate={setPlayhead} videoStyle={previewStyle} />
                {fx.vignette > 0 && (
                  <div aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-2xl" style={{ background: `radial-gradient(ellipse at center, rgba(0,0,0,0) 45%, rgba(0,0,0,${Math.min(0.9, fx.vignette / 100)}) 100%)` }} />
                )}
              </div>
              <p className="text-[11px] text-slate-500 -mt-2">{tr("Pratinjau memakai filter yang sama dengan hasil ekspor. Posisi sekarang: {0}", formatTime(playhead))}</p>

              <div className={card}>
                <p className={cap}>{tr("Preset filter")}</p>
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2" role="radiogroup" aria-label={tr("Preset filter")}>
                  {PRESETS.map((p) => (
                    <button key={p.id} type="button" role="radio" aria-checked={presetId === p.id} data-testid={`preset-${p.id}`} onClick={() => applyPreset(p.id)} className={cn("py-2 px-1 rounded-xl text-xs font-bold border-2 transition-all", presetId === p.id ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300" : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-slate-300")}>
                      {p.label}
                    </button>
                  ))}
                </div>
                <div className="grid sm:grid-cols-2 gap-x-6 gap-y-3 pt-1">
                  <SliderRow id="brightness" label={tr("Kecerahan")} value={fx.brightness} min={0} max={200} suffix="%" onChange={(v) => setFxKey("brightness", v)} />
                  <SliderRow id="contrast" label={tr("Kontras")} value={fx.contrast} min={0} max={200} suffix="%" onChange={(v) => setFxKey("contrast", v)} />
                  <SliderRow id="saturation" label={tr("Saturasi")} value={fx.saturation} min={0} max={300} suffix="%" onChange={(v) => setFxKey("saturation", v)} />
                  <SliderRow id="hue" label={tr("Rona (hue)")} value={fx.hue} min={-180} max={180} suffix="°" onChange={(v) => setFxKey("hue", v)} />
                  <SliderRow id="sepia" label={tr("Sepia")} value={fx.sepia} min={0} max={100} suffix="%" onChange={(v) => setFxKey("sepia", v)} />
                  <SliderRow id="grayscale" label={tr("Hitam-putih")} value={fx.grayscale} min={0} max={100} suffix="%" onChange={(v) => setFxKey("grayscale", v)} />
                  <SliderRow id="blur" label={tr("Blur")} value={fx.blur} min={0} max={20} suffix="px" onChange={(v) => setFxKey("blur", v)} />
                  <SliderRow id="vignette" label={tr("Vignette")} value={fx.vignette} min={0} max={100} suffix="%" onChange={(v) => setFxKey("vignette", v)} />
                </div>
                <div className="flex flex-wrap gap-2">
                  <Btn variant={fx.flipH ? "primary" : "secondary"} className="gap-1.5 text-xs" onClick={() => setFxKey("flipH", !fx.flipH)} data-testid="flip-h"><FlipHorizontal className="w-3.5 h-3.5" />{tr("Balik horizontal")}</Btn>
                  <Btn variant={fx.flipV ? "primary" : "secondary"} className="gap-1.5 text-xs" onClick={() => setFxKey("flipV", !fx.flipV)} data-testid="flip-v"><FlipVertical className="w-3.5 h-3.5" />{tr("Balik vertikal")}</Btn>
                  <Btn variant="ghost" className="gap-1.5 text-xs" onClick={() => { setFx(FX_DEFAULT); setPresetId("normal"); }}><RotateCcw className="w-3.5 h-3.5" />{tr("Reset filter")}</Btn>
                </div>
              </div>

              <div className={card}>
                <p className={cap}>{tr("Kecepatan")}</p>
                <div className="grid grid-cols-4 sm:grid-cols-8 gap-2" role="radiogroup" aria-label={tr("Kecepatan")}>
                  {SPEEDS.map((s) => (
                    <button key={s} type="button" role="radio" aria-checked={speed === s} data-testid={`speed-${s}`} onClick={() => setSpeed(s)} className={cn("py-2 rounded-xl text-xs font-bold border-2", speed === s ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300" : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300")}>{s}×</button>
                  ))}
                </div>
                <SliderRow id="speed" label={tr("Kecepatan khusus")} value={speed} min={0.1} max={8} step={0.05} suffix="×" onChange={(v) => setSpeed(Math.round(v * 100) / 100)} />
                <p className="text-[11px] text-slate-500">{tr("Nada audio ikut naik/turun mengikuti kecepatan. Durasi hasil: {0}", formatTime(outDur))}</p>
              </div>

              <div className={card}>
                <p className={cap}>{tr("Bagian video & audio")}</p>
                <TimeRangeSlider duration={meta.duration} start={trimStart} end={trimEnd} onChange={(s, e) => { setTrimStart(s); setTrimEnd(e); }} playhead={playhead} minGap={0.05} />
                <div className="grid grid-cols-2 gap-2">
                  <TimeField label={tr("Waktu mulai")} value={trimStart} max={trimEnd - 0.05} onCommit={setTrimStart} />
                  <TimeField label={tr("Waktu akhir")} value={trimEnd} min={trimStart + 0.05} max={meta.duration} onCommit={setTrimEnd} />
                </div>
                <button type="button" onClick={() => setMuted((v) => !v)} disabled={!hasAudio} className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200 font-medium disabled:opacity-50" data-testid="toggle-audio">
                  {muted || !hasAudio ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                  {!hasAudio ? tr("Video ini tidak punya audio") : muted ? tr("Audio dibisukan") : tr("Audio disertakan")}
                </button>
                <div className="grid sm:grid-cols-3 gap-4">
                  <SliderRow id="volume" label={tr("Volume")} value={volume} min={0} max={200} step={5} suffix="%" onChange={setVolume} />
                  <SliderRow id="fadein" label={tr("Fade in")} value={fadeIn} min={0} max={5} step={0.5} suffix="s" onChange={setFadeIn} />
                  <SliderRow id="fadeout" label={tr("Fade out")} value={fadeOut} min={0} max={5} step={0.5} suffix="s" onChange={setFadeOut} />
                </div>
              </div>

              <ResultCard job={job} baseName={meta.file.name.replace(/\.[^.]+$/, "")} suffix="filter" />
            </>
          )}
          {loadError && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{loadError}</p>}
          {job.error && <p role="alert" className="text-sm text-red-600 dark:text-red-400" data-testid="export-error">{job.error}</p>}
        </div>

        <div className="space-y-4 lg:sticky lg:top-24">
          {meta && (
            <div className={card}>
              <p className={cap}>{meta.file.name}</p>
              <p className="text-sm text-slate-600 dark:text-slate-300">{tr("{0}×{1} · {2}", meta.width, meta.height, formatTime(meta.duration))} · {fmtBytes(meta.file.size)}</p>
              <div className="grid grid-cols-2 gap-2">
                <GamatoSelect label={tr("Resolusi")} value={String(resH)} onChange={(e) => setResH(Number(e.target.value))}>
                  {RES_OPTIONS.map((o) => <option key={o.v} value={o.v}>{o.label}</option>)}
                </GamatoSelect>
                <GamatoSelect label={tr("Frame rate")} value={String(fpsChoice)} onChange={(e) => setFpsChoice(Number(e.target.value))}>
                  {FPS_OPTIONS.map((o) => <option key={o.v} value={o.v}>{o.label}</option>)}
                </GamatoSelect>
              </div>
              <VideoContainerPicker value={container} onChange={setContainer} disabled={job.running} />
              <RenderProgress job={job} />
              <RunButton job={job} onClick={runExport} disabled={trimEnd - trimStart < 0.05} icon={<Sparkles className="w-4 h-4" />}>{tr("Terapkan & Ekspor")}</RunButton>
              <button type="button" onClick={() => { job.clear(); reset(); }} className="w-full text-xs text-slate-500 hover:text-red-500 font-semibold">{tr("Ganti Video")}</button>
            </div>
          )}
          <ToolInfoPanel
            icon={<Sparkles className="w-5 h-5" />}
            label={tr("Kecepatan & Filter")}
            desc={tr("Slow-motion, time-lapse, dan gradasi warna")}
            points={[
              tr("Kecepatan 0,1×–8× mengubah durasi hasil sebenarnya (bukan sekadar memutar lebih cepat)."),
              tr("8 pengaturan warna + 12 preset; pratinjau langsung sama dengan hasil ekspor."),
              tr("Video tidak pernah diunggah ke server — semua pemrosesan terjadi di perangkatmu."),
            ]}
          />
        </div>
      </div>
    </div>
  );
}
