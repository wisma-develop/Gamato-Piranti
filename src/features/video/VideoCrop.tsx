import { useEffect, useMemo, useRef, useState } from "react";
import { Crop, Upload, Play, Pause, RotateCw, FlipHorizontal, FlipVertical, Maximize2, Volume2, VolumeX } from "lucide-react";
import { VideoContainerPicker, useVideoContainerChoice } from "@/components/ui/VideoContainerPicker";
import { Dropzone } from "@/components/ui/Dropzone";
import { GamatoSlider } from "@/components/ui/GamatoSlider";
import { GamatoSelect } from "@/components/ui/GamatoSelect";
import { GamatoColorPicker } from "@/components/ui/GamatoColorPicker";
import { TimeRangeSlider } from "@/components/ui/TimeRangeSlider";
import { ToolInfoPanel } from "@/components/ui/ToolInfoPanel";
import { Btn } from "@/components/ui/primitives";
import { GamatoDesktopRecommended } from "@/components/ui/GamatoDesktopRecommended";
import { useVideoFile } from "@/hooks/useVideoFile";
import { formatTime } from "@/lib/videoEngine";
import { renderVideo, computeContain, type PieceDraw } from "@/lib/videoRender";
import { canvasFilterSupported } from "@/lib/videoFx";
import { cn } from "@/utils/cn";
import { tr } from "@/i18n";
import { card, cap, FPS_OPTIONS, fmtBytes, fmtClock, isVideoFile, pickFps, RenderProgress, ResultCard, RunButton, resolveContainer, useRenderJob } from "./videoKit";

export type CropBox = { x: number; y: number; w: number; h: number };
type Handle = "move" | "n" | "s" | "e" | "w" | "nw" | "ne" | "sw" | "se";
type Mode = "crop" | "fit";

const RATIOS: { id: string; label: string; ratio: number | null }[] = [
  { id: "free", label: tr("Bebas"), ratio: null },
  { id: "original", label: tr("Asli"), ratio: -1 },
  { id: "1:1", label: "1:1", ratio: 1 },
  { id: "9:16", label: "9:16", ratio: 9 / 16 },
  { id: "16:9", label: "16:9", ratio: 16 / 9 },
  { id: "4:5", label: "4:5", ratio: 4 / 5 },
  { id: "4:3", label: "4:3", ratio: 4 / 3 },
  { id: "3:4", label: "3:4", ratio: 3 / 4 },
  { id: "21:9", label: "21:9", ratio: 21 / 9 },
  { id: "2:3", label: "2:3", ratio: 2 / 3 },
];

const MIN = 16;
const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);

/** Kotak terbesar berasio `ratio` yang muat di W×H, dipusatkan. */
export function fitBox(W: number, H: number, ratio: number): CropBox {
  let w = W;
  let h = W / ratio;
  if (h > H) {
    h = H;
    w = H * ratio;
  }
  return { x: (W - w) / 2, y: (H - h) / 2, w, h };
}

/** Menghitung kotak baru saat `handle` ditarik ke titik (px,py) [koordinat piksel video]. `ratio` null = bebas. */
export function dragBox(start: CropBox, handle: Handle, px: number, py: number, dx: number, dy: number, W: number, H: number, ratio: number | null): CropBox {
  const cl = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
  if (handle === "move") return { ...start, x: cl(start.x + dx, 0, W - start.w), y: cl(start.y + dy, 0, H - start.h) };
  const right = start.x + start.w;
  const bottom = start.y + start.h;
  const isCorner = handle.length === 2;
  if (isCorner) {
    const ax = handle.includes("w") ? right : start.x;
    const ay = handle.includes("n") ? bottom : start.y;
    px = cl(px, 0, W);
    py = cl(py, 0, H);
    let w = Math.max(MIN, Math.abs(px - ax));
    let h = Math.max(MIN, Math.abs(py - ay));
    const goRight = px >= ax;
    const goDown = py >= ay;
    const maxW = goRight ? W - ax : ax;
    const maxH = goDown ? H - ay : ay;
    if (ratio) {
      w = Math.max(w, h * ratio);
      h = w / ratio;
      if (w > maxW) {
        w = maxW;
        h = w / ratio;
      }
      if (h > maxH) {
        h = maxH;
        w = h * ratio;
      }
    } else {
      w = Math.min(w, maxW);
      h = Math.min(h, maxH);
    }
    return { x: goRight ? ax : ax - w, y: goDown ? ay : ay - h, w, h };
  }
  // sisi
  let { x, y, w, h } = start;
  if (handle === "e") w = cl(px - x, MIN, W - x);
  if (handle === "w") {
    const nx = cl(px, 0, right - MIN);
    w = right - nx;
    x = nx;
  }
  if (handle === "s") h = cl(py - y, MIN, H - y);
  if (handle === "n") {
    const ny = cl(py, 0, bottom - MIN);
    h = bottom - ny;
    y = ny;
  }
  if (ratio) {
    if (handle === "e" || handle === "w") {
      const cy = start.y + start.h / 2;
      let nh = w / ratio;
      if (nh > H) {
        nh = H;
        w = nh * ratio;
        if (handle === "w") x = right - w;
      }
      h = nh;
      y = cl(cy - h / 2, 0, H - h);
    } else {
      const cx = start.x + start.w / 2;
      let nw = h * ratio;
      if (nw > W) {
        nw = W;
        h = nw / ratio;
        if (handle === "n") y = bottom - h;
      }
      w = nw;
      x = cl(cx - w / 2, 0, W - w);
    }
  }
  return { x, y, w, h };
}

const HANDLES: { id: Handle; cls: string; cursor: string }[] = [
  { id: "nw", cls: "left-0 top-0 -translate-x-1/2 -translate-y-1/2", cursor: "nwse-resize" },
  { id: "n", cls: "left-1/2 top-0 -translate-x-1/2 -translate-y-1/2", cursor: "ns-resize" },
  { id: "ne", cls: "right-0 top-0 translate-x-1/2 -translate-y-1/2", cursor: "nesw-resize" },
  { id: "e", cls: "right-0 top-1/2 translate-x-1/2 -translate-y-1/2", cursor: "ew-resize" },
  { id: "se", cls: "right-0 bottom-0 translate-x-1/2 translate-y-1/2", cursor: "nwse-resize" },
  { id: "s", cls: "left-1/2 bottom-0 -translate-x-1/2 translate-y-1/2", cursor: "ns-resize" },
  { id: "sw", cls: "left-0 bottom-0 -translate-x-1/2 translate-y-1/2", cursor: "nesw-resize" },
  { id: "w", cls: "left-0 top-1/2 -translate-x-1/2 -translate-y-1/2", cursor: "ew-resize" },
];

export function VideoCrop() {
  const { meta, info, error: loadError, isLoading, load, reset } = useVideoFile();
  const [mode, setMode] = useState<Mode>("crop");
  const [ratioId, setRatioId] = useState("original");
  const [box, setBox] = useState<CropBox>({ x: 0, y: 0, w: 1, h: 1 });
  const [rot, setRot] = useState(0);
  const [flipH, setFlipH] = useState(false);
  const [flipV, setFlipV] = useState(false);
  const [outH, setOutH] = useState(0);
  const [fitRatio, setFitRatio] = useState("9:16");
  const [bgKind, setBgKind] = useState<"blur" | "color">("blur");
  const [bgColor, setBgColor] = useState("#000000");
  const [trimStart, setTrimStart] = useState(0);
  const [trimEnd, setTrimEnd] = useState(0);
  const [muted, setMuted] = useState(false);
  const [fpsChoice, setFpsChoice] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [playhead, setPlayhead] = useState(0);
  const [container, setContainer] = useVideoContainerChoice();
  const stageRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const job = useRenderJob();

  const W = meta?.width ?? 0;
  const H = meta?.height ?? 0;
  const hasAudio = info ? info.hasAudio : true;
  const fps = info?.fps || 30;

  const ratioValue = useMemo(() => {
    const r = RATIOS.find((x) => x.id === ratioId);
    if (!r || r.ratio === null) return null;
    return r.ratio === -1 ? (W && H ? W / H : null) : r.ratio;
  }, [ratioId, W, H]);

  useEffect(() => {
    if (!meta) return;
    setTrimStart(0);
    setTrimEnd(meta.duration);
    setRatioId("original");
    setBox({ x: 0, y: 0, w: meta.width, h: meta.height });
    setRot(0);
    setFlipH(false);
    setFlipV(false);
    job.clear();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meta]);

  const applyRatio = (id: string) => {
    setRatioId(id);
    const r = RATIOS.find((x) => x.id === id)!;
    const val = r.ratio === null ? null : r.ratio === -1 ? W / H : r.ratio;
    if (val) setBox(fitBox(W, H, val));
  };

  const beginDrag = (handle: Handle) => (e: React.PointerEvent) => {
    if (!stageRef.current || !W) return;
    e.preventDefault();
    e.stopPropagation();
    const rect = stageRef.current.getBoundingClientRect();
    const sx = W / rect.width;
    const sy = H / rect.height;
    const start = { ...box };
    const x0 = e.clientX;
    const y0 = e.clientY;
    const move = (ev: PointerEvent) => {
      const px = (ev.clientX - rect.left) * sx;
      const py = (ev.clientY - rect.top) * sy;
      setBox(dragBox(start, handle, px, py, (ev.clientX - x0) * sx, (ev.clientY - y0) * sy, W, H, ratioValue));
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };

  const setNum = (k: keyof CropBox, v: number) => {
    if (isNaN(v)) return;
    setRatioId("free");
    setBox((b) => {
      const n = { ...b, [k]: v };
      n.w = Math.min(Math.max(MIN, n.w), W);
      n.h = Math.min(Math.max(MIN, n.h), H);
      n.x = Math.min(Math.max(0, n.x), W - n.w);
      n.y = Math.min(Math.max(0, n.y), H - n.h);
      return n;
    });
  };

  const togglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) v.play();
    else v.pause();
  };

  // Ukuran keluaran
  const swap = rot === 90 || rot === 270;
  const cropOut = (() => {
    const bw = swap ? box.h : box.w;
    const bh = swap ? box.w : box.h;
    if (!outH || outH >= bh) return { w: even(bw), h: even(bh) };
    return { w: even((bw * outH) / bh), h: even(outH) };
  })();
  const fitOut = (() => {
    const r = RATIOS.find((x) => x.id === fitRatio)?.ratio ?? 9 / 16;
    const base = outH || 1080;
    // `base` = sisi PENDEK untuk 9:16 / 1:1 …, tinggi untuk landscape: pakai tinggi bila rasio ≥1, lebar bila <1
    return r >= 1 ? { w: even(base * r), h: even(base) } : { w: even(base), h: even(base / r) };
  })();
  const out = mode === "crop" ? cropOut : fitOut;

  const runExport = async () => {
    if (!meta) return;
    const useBlur = canvasFilterSupported();
    const bx = { ...box };
    const draw: PieceDraw =
      mode === "crop"
        ? (ctx, frame, fw, fh, i) => {
            const k = fw / meta.width;
            const s = { x: bx.x * k, y: bx.y * (fh / meta.height), w: bx.w * k, h: bx.h * (fh / meta.height) };
            ctx.save();
            ctx.translate(i.w / 2, i.h / 2);
            ctx.rotate((rot * Math.PI) / 180);
            ctx.scale(flipH ? -1 : 1, flipV ? -1 : 1);
            const dw = swap ? i.h : i.w;
            const dh = swap ? i.w : i.h;
            ctx.drawImage(frame, s.x, s.y, s.w, s.h, -dw / 2, -dh / 2, dw, dh);
            ctx.restore();
          }
        : (ctx, frame, fw, fh, i) => {
            if (bgKind === "color") {
              ctx.fillStyle = bgColor;
              ctx.fillRect(0, 0, i.w, i.h);
            } else {
              ctx.fillStyle = "#000";
              ctx.fillRect(0, 0, i.w, i.h);
              // latar blur: frame yang sama, diperbesar menutupi kanvas
              const sc = Math.max(i.w / fw, i.h / fh);
              ctx.save();
              if (useBlur) ctx.filter = `blur(${Math.round(i.w / 40)}px) brightness(0.7)`;
              ctx.drawImage(frame, (i.w - fw * sc) / 2, (i.h - fh * sc) / 2, fw * sc, fh * sc);
              ctx.restore();
              if (!useBlur) {
                ctx.fillStyle = "rgba(0,0,0,0.55)";
                ctx.fillRect(0, 0, i.w, i.h);
              }
            }
            const r = computeContain(fw, fh, i.w, i.h);
            ctx.save();
            ctx.translate(i.w / 2, i.h / 2);
            ctx.scale(flipH ? -1 : 1, flipV ? -1 : 1);
            ctx.drawImage(frame, -i.w / 2 + r.x, -i.h / 2 + r.y, r.w, r.h);
            ctx.restore();
          };
    await job.run((c, onP) =>
      renderVideo({
        pieces: [{ source: meta.file, start: trimStart, end: trimEnd, mute: muted || !hasAudio, draw }],
        width: out.w,
        height: out.h,
        fps: pickFps(fps, fpsChoice),
        container: resolveContainer(container, meta.file),
        includeAudio: !muted && hasAudio,
        signal: c,
        onProgress: onP,
      })
    );
  };

  const pct = (v: number, t: number) => `${(v / (t || 1)) * 100}%`;
  const handleFiles = (files: File[]) => {
    const f = files.find(isVideoFile);
    if (f) load(f);
  };
  const tabBtn = (m: Mode, label: string) => (
    <button key={m} type="button" data-testid={`mode-${m}`} onClick={() => setMode(m)} className={cn("py-2.5 rounded-xl text-sm font-semibold border-2 transition-all", mode === m ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300" : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300")}>{label}</button>
  );
  const numCls = "w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 text-xs font-mono text-slate-900 dark:text-slate-100";

  return (
    <div className="space-y-4">
      <GamatoDesktopRecommended toolName="Crop & Resize Video" />
      <div className="grid lg:grid-cols-[1fr_340px] gap-6 items-start">
        <div className="space-y-4">
          {!meta ? (
            <Dropzone onFiles={handleFiles} accept="video/*" multiple={false} label={isLoading ? tr("Memuat video…") : tr("Drop video di sini")} sublabel={tr("MP4, WebM, MOV — diproses langsung di browser")} icon={<Upload className="w-8 h-8" />} />
          ) : (
            <>
              <div className={card}>
                <div className="grid grid-cols-2 gap-2">
                  {tabBtn("crop", tr("Potong (Crop)"))}
                  {tabBtn("fit", tr("Pas-kan ke Rasio"))}
                </div>

                <div className="flex justify-center bg-slate-900 rounded-xl p-2 select-none touch-none">
                  <div ref={stageRef} className="relative max-w-full" style={{ width: Math.min(W, 720), aspectRatio: `${W}/${H}` }} data-testid="crop-stage">
                    <video ref={videoRef} src={meta.url} muted playsInline onTimeUpdate={(e) => setPlayhead(e.currentTarget.currentTime)} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} className="absolute inset-0 w-full h-full" style={{ transform: mode === "fit" ? `${flipH ? "scaleX(-1)" : ""} ${flipV ? "scaleY(-1)" : ""}` : undefined }} />
                    {mode === "crop" && (
                      <>
                        <div aria-hidden="true" className="absolute left-0 top-0 w-full bg-black/55 pointer-events-none" style={{ height: pct(box.y, H) }} />
                        <div aria-hidden="true" className="absolute left-0 bottom-0 w-full bg-black/55 pointer-events-none" style={{ height: pct(H - box.y - box.h, H) }} />
                        <div aria-hidden="true" className="absolute left-0 bg-black/55 pointer-events-none" style={{ top: pct(box.y, H), height: pct(box.h, H), width: pct(box.x, W) }} />
                        <div aria-hidden="true" className="absolute right-0 bg-black/55 pointer-events-none" style={{ top: pct(box.y, H), height: pct(box.h, H), width: pct(W - box.x - box.w, W) }} />
                        <div data-testid="crop-box" onPointerDown={beginDrag("move")} className="absolute border-2 border-white shadow-[0_0_0_1px_rgba(0,0,0,.4)] cursor-move" style={{ left: pct(box.x, W), top: pct(box.y, H), width: pct(box.w, W), height: pct(box.h, H) }}>
                          <div aria-hidden="true" className="absolute inset-0 pointer-events-none" style={{ backgroundImage: "linear-gradient(to right, transparent 33%, rgba(255,255,255,.35) 33%, rgba(255,255,255,.35) calc(33% + 1px), transparent calc(33% + 1px), transparent 66%, rgba(255,255,255,.35) 66%, rgba(255,255,255,.35) calc(66% + 1px), transparent calc(66% + 1px)), linear-gradient(to bottom, transparent 33%, rgba(255,255,255,.35) 33%, rgba(255,255,255,.35) calc(33% + 1px), transparent calc(33% + 1px), transparent 66%, rgba(255,255,255,.35) 66%, rgba(255,255,255,.35) calc(66% + 1px), transparent calc(66% + 1px))" }} />
                          {HANDLES.map((h) => (
                            <span key={h.id} role="slider" aria-label={tr("Handle crop {0}", h.id)} data-handle={h.id} onPointerDown={beginDrag(h.id)} className={cn("absolute w-4 h-4 sm:w-3.5 sm:h-3.5 rounded-sm bg-white border border-slate-700 shadow", h.cls)} style={{ cursor: h.cursor, touchAction: "none" }} />
                          ))}
                        </div>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <button type="button" onClick={togglePlay} aria-label={playing ? tr("Jeda") : tr("Putar")} className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200" data-testid="crop-play">{playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}</button>
                  <div className="flex-1">
                    <GamatoSlider min={0} max={meta.duration} step={0.01} value={Math.min(playhead, meta.duration)} onChange={(v) => { if (videoRef.current) videoRef.current.currentTime = v; setPlayhead(v); }} aria-label={tr("Posisi pratinjau")} />
                  </div>
                  <span className="text-xs font-mono text-slate-600 dark:text-slate-300 w-16 text-right">{fmtClock(playhead)}</span>
                </div>

                {mode === "crop" ? (
                  <div className="space-y-3">
                    <p className={cap}>{tr("Rasio kotak crop")}</p>
                    <div className="grid grid-cols-5 gap-1.5" role="radiogroup" aria-label={tr("Rasio kotak crop")}>
                      {RATIOS.map((r) => (
                        <button key={r.id} type="button" role="radio" aria-checked={ratioId === r.id} data-testid={`ratio-${r.id}`} onClick={() => applyRatio(r.id)} className={cn("py-2 rounded-lg text-xs font-bold border-2", ratioId === r.id ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300" : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300")}>{r.label}</button>
                      ))}
                    </div>
                    <div className="grid grid-cols-4 gap-2">
                      {(["x", "y", "w", "h"] as const).map((k) => (
                        <label key={k} className="block text-[11px] font-semibold text-slate-500">
                          {k === "x" ? "X" : k === "y" ? "Y" : k === "w" ? tr("Lebar") : tr("Tinggi")}
                          <input data-testid={`box-${k}`} type="number" className={numCls} value={Math.round(box[k])} onChange={(e) => setNum(k, parseFloat(e.target.value))} />
                        </label>
                      ))}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Btn variant="secondary" className="text-xs gap-1.5" onClick={() => { setRatioId("free"); setBox({ x: 0, y: 0, w: W, h: H }); }}><Maximize2 className="w-3.5 h-3.5" />{tr("Reset kotak")}</Btn>
                      <Btn variant="secondary" className="text-xs gap-1.5" data-testid="rotate" onClick={() => setRot((r) => (r + 90) % 360)}><RotateCw className="w-3.5 h-3.5" />{tr("Putar 90° ({0}°)", rot)}</Btn>
                      <Btn variant={flipH ? "primary" : "secondary"} className="text-xs gap-1.5" onClick={() => setFlipH((v) => !v)}><FlipHorizontal className="w-3.5 h-3.5" />{tr("Balik H")}</Btn>
                      <Btn variant={flipV ? "primary" : "secondary"} className="text-xs gap-1.5" onClick={() => setFlipV((v) => !v)}><FlipVertical className="w-3.5 h-3.5" />{tr("Balik V")}</Btn>
                    </div>
                    <p className="text-[11px] text-slate-500">{tr("Putar & balik diterapkan pada hasil crop.")}</p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    <p className={cap}>{tr("Rasio kanvas hasil")}</p>
                    <div className="grid grid-cols-5 gap-1.5" role="radiogroup" aria-label={tr("Rasio kanvas hasil")}>
                      {RATIOS.filter((r) => r.ratio && r.ratio > 0).map((r) => (
                        <button key={r.id} type="button" role="radio" aria-checked={fitRatio === r.id} data-testid={`fit-${r.id}`} onClick={() => setFitRatio(r.id)} className={cn("py-2 rounded-lg text-xs font-bold border-2", fitRatio === r.id ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300" : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300")}>{r.label}</button>
                      ))}
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <button type="button" onClick={() => setBgKind("blur")} data-testid="bg-blur" className={cn("py-2 rounded-xl text-xs font-bold border-2", bgKind === "blur" ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300" : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300")}>{tr("Latar blur")}</button>
                      <button type="button" onClick={() => setBgKind("color")} data-testid="bg-color" className={cn("py-2 rounded-xl text-xs font-bold border-2", bgKind === "color" ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300" : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300")}>{tr("Warna solid")}</button>
                    </div>
                    {bgKind === "color" && <GamatoColorPicker value={bgColor} onChange={setBgColor} label={tr("Warna latar")} />}
                    <div className="flex gap-2">
                      <Btn variant={flipH ? "primary" : "secondary"} className="text-xs gap-1.5" onClick={() => setFlipH((v) => !v)}><FlipHorizontal className="w-3.5 h-3.5" />{tr("Balik H")}</Btn>
                      <Btn variant={flipV ? "primary" : "secondary"} className="text-xs gap-1.5" onClick={() => setFlipV((v) => !v)}><FlipVertical className="w-3.5 h-3.5" />{tr("Balik V")}</Btn>
                    </div>
                    <p className="text-[11px] text-slate-500">{tr("Video utuh ditaruh di tengah kanvas berasio pilihan — tanpa ada bagian yang terpotong.")}</p>
                  </div>
                )}
              </div>

              <div className={card}>
                <p className={cap}>{tr("Bagian video")}</p>
                <TimeRangeSlider duration={meta.duration} start={trimStart} end={trimEnd} onChange={(s, e) => { setTrimStart(s); setTrimEnd(e); }} playhead={playhead} minGap={0.05} />
                <p className="text-xs text-slate-500">{tr("Durasi hasil")}: <span className="font-mono font-bold text-slate-700 dark:text-slate-200">{formatTime(trimEnd - trimStart)}</span></p>
                <button type="button" onClick={() => setMuted((v) => !v)} disabled={!hasAudio} className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200 font-medium disabled:opacity-50">
                  {muted || !hasAudio ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                  {!hasAudio ? tr("Video ini tidak punya audio") : muted ? tr("Audio dibisukan") : tr("Audio disertakan")}
                </button>
              </div>

              <ResultCard job={job} baseName={meta.file.name.replace(/\.[^.]+$/, "")} suffix={mode === "crop" ? "crop" : fitRatio.replace(":", "x")} />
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
                <GamatoSelect label={mode === "crop" ? tr("Tinggi hasil") : tr("Ukuran kanvas")} value={String(outH)} onChange={(e) => setOutH(Number(e.target.value))}>
                  <option value={0}>{mode === "crop" ? tr("Sama dengan crop") : "1080"}</option>
                  {[2160, 1440, 1080, 720, 480, 360].map((v) => <option key={v} value={v}>{v}p</option>)}
                </GamatoSelect>
                <GamatoSelect label={tr("Frame rate")} value={String(fpsChoice)} onChange={(e) => setFpsChoice(Number(e.target.value))}>
                  {FPS_OPTIONS.map((o) => <option key={o.v} value={o.v}>{o.label}</option>)}
                </GamatoSelect>
              </div>
              <p className="text-[11px] text-slate-500" data-testid="out-dims">{tr("Keluaran: {0}×{1}", out.w, out.h)}</p>
              <VideoContainerPicker value={container} onChange={setContainer} disabled={job.running} />
              <RenderProgress job={job} />
              <RunButton job={job} onClick={runExport} disabled={trimEnd - trimStart < 0.05} icon={<Crop className="w-4 h-4" />}>{mode === "crop" ? tr("Crop & Ekspor") : tr("Pas-kan & Ekspor")}</RunButton>
              <button type="button" onClick={() => { job.clear(); reset(); }} className="w-full text-xs text-slate-500 hover:text-red-500 font-semibold">{tr("Ganti Video")}</button>
            </div>
          )}
          <ToolInfoPanel
            icon={<Crop className="w-5 h-5" />}
            label={tr("Crop & Resize")}
            desc={tr("Potong bingkai atau pas-kan ke rasio media sosial")}
            points={[
              tr("Seret kotak atau 8 handle-nya; angka X/Y/Lebar/Tinggi bisa diketik presisi."),
              tr("Mode Pas-kan menaruh video utuh di kanvas 9:16, 1:1, 16:9, dll. dengan latar blur atau warna."),
              tr("Video tidak pernah diunggah ke server — semua pemrosesan terjadi di perangkatmu."),
            ]}
          />
        </div>
      </div>
    </div>
  );
}
