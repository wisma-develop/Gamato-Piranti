import { safeMsg } from "@/lib/safety";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { GamatoDesktopRecommended } from "@/components/ui/GamatoDesktopRecommended";
import { Crop as CropIcon, Download, FlipHorizontal2, FlipVertical2, Image as ImageIcon, Loader2, RotateCcw, RotateCw, ArrowLeftRight } from "lucide-react";
import { cn } from "@/utils/cn";
import { downloadBlob } from "@/lib/file";
import { baseName, decodeImage, encodeCanvas, FMT_EXT, makeCanvasSafe, resample, type Decoded, type RasterFmt } from "@/lib/imageIO";
import { sanitizeFileName } from "@/utils/sanitize";
import { Btn, Select } from "@/components/ui/primitives";
import { Dropzone } from "@/components/ui/Dropzone";
import { ToolInfoPanel } from "@/components/ui/ToolInfoPanel";
import { GamatoInlineAlert } from "@/components/ui/GamatoInlineAlert";
import { GamatoColorPicker } from "@/components/ui/GamatoColorPicker";
import { useHistoryState, useDebouncedCommit } from "@/hooks/useHistoryState";
import { UndoRedoBar } from "@/components/ui/UndoRedoBar";
import { msgStarts, tr } from "@/i18n";
import { NumField, OptCard, Seg, SliderRow } from "./ImageBatchTool";

type Handle = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w";
type Shape = "rect" | "ellipse" | "rounded";
interface Sel { x: number; y: number; w: number; h: number } // pecahan 0..1 dari gambar (setelah rotasi/flip)
interface Xf { rot: number; fh: boolean; fv: boolean }

const MIN_PX = 8;
const PRESETS: { id: string; label: string; ratio: number | null }[] = [
  { id: "free", label: tr("Bebas"), ratio: null },
  { id: "orig", label: tr("Asli"), ratio: -1 },
  { id: "1:1", label: "1:1", ratio: 1 },
  { id: "4:3", label: "4:3", ratio: 4 / 3 },
  { id: "3:4", label: "3:4", ratio: 3 / 4 },
  { id: "3:2", label: "3:2", ratio: 3 / 2 },
  { id: "2:3", label: "2:3", ratio: 2 / 3 },
  { id: "16:9", label: "16:9", ratio: 16 / 9 },
  { id: "9:16", label: "9:16", ratio: 9 / 16 },
  { id: "4:5", label: "4:5", ratio: 4 / 5 },
  { id: "21:9", label: "21:9", ratio: 21 / 9 },
  { id: "custom", label: tr("Kustom"), ratio: null },
];

const clamp = (v: number, a: number, b: number) => Math.min(Math.max(v, a), b);

/** Persegi dari dua sudut (jangkar + penunjuk), dengan rasio opsional, di dalam batas gambar. */
function fromCorners(ax: number, ay: number, px: number, py: number, iw: number, ih: number, r: number | null) {
  px = clamp(px, 0, iw);
  py = clamp(py, 0, ih);
  const sx = px >= ax ? 1 : -1;
  const sy = py >= ay ? 1 : -1;
  let w = Math.abs(px - ax);
  let h = Math.abs(py - ay);
  if (r) {
    if (w / r > h) h = w / r;
    else w = h * r;
    const maxW = sx > 0 ? iw - ax : ax;
    const maxH = sy > 0 ? ih - ay : ay;
    const k = Math.min(1, maxW / Math.max(w, 1e-6), maxH / Math.max(h, 1e-6));
    w *= k;
    h *= k;
  }
  return { x: sx > 0 ? ax : ax - w, y: sy > 0 ? ay : ay - h, w, h };
}

function applyHandle(mode: Handle | "move", s: { x: number; y: number; w: number; h: number }, dx: number, dy: number, iw: number, ih: number, r: number | null) {
  if (mode === "move") return { ...s, x: clamp(s.x + dx, 0, iw - s.w), y: clamp(s.y + dy, 0, ih - s.h) };
  const L = s.x;
  const T = s.y;
  const R = s.x + s.w;
  const B = s.y + s.h;
  if (mode.length === 2) {
    const ax = mode.includes("w") ? R : L;
    const ay = mode.includes("n") ? B : T;
    const px = (mode.includes("w") ? L : R) + dx;
    const py = (mode.includes("n") ? T : B) + dy;
    const rect = fromCorners(ax, ay, px, py, iw, ih, r);
    if (rect.w < MIN_PX || rect.h < MIN_PX) return s;
    return rect;
  }
  let nl = L;
  let nr = R;
  let nt = T;
  let nb = B;
  if (mode === "e") nr = clamp(R + dx, L + MIN_PX, iw);
  if (mode === "w") nl = clamp(L + dx, 0, R - MIN_PX);
  if (mode === "s") nb = clamp(B + dy, T + MIN_PX, ih);
  if (mode === "n") nt = clamp(T + dy, 0, B - MIN_PX);
  if (!r) return { x: nl, y: nt, w: nr - nl, h: nb - nt };
  if (mode === "e" || mode === "w") {
    const cy = T + s.h / 2;
    let w = nr - nl;
    w = Math.min(w, 2 * Math.min(cy, ih - cy) * r);
    const h = w / r;
    return { x: mode === "e" ? L : R - w, y: cy - h / 2, w, h };
  }
  const cx = L + s.w / 2;
  let h = nb - nt;
  h = Math.min(h, (2 * Math.min(cx, iw - cx)) / r);
  const w = h * r;
  return { x: cx - w / 2, y: mode === "s" ? T : B - h, w, h };
}

function transformed(d: Decoded, xf: Xf, maxSide?: number): HTMLCanvasElement {
  const swap = xf.rot % 180 !== 0;
  const tw = swap ? d.height : d.width;
  const th = swap ? d.width : d.height;
  const k = maxSide ? Math.min(1, maxSide / Math.max(tw, th)) : 1;
  const cw = Math.max(1, Math.round(tw * k));
  const ch = Math.max(1, Math.round(th * k));
  const { canvas, ctx } = makeCanvasSafe(cw, ch);
  ctx.translate(cw / 2, ch / 2);
  ctx.rotate((xf.rot * Math.PI) / 180);
  ctx.scale(xf.fh ? -1 : 1, xf.fv ? -1 : 1);
  const dw = swap ? ch : cw;
  const dh = swap ? cw : ch;
  ctx.drawImage(d.source, -dw / 2, -dh / 2, dw, dh);
  return canvas;
}

const toggleBtn = (on: boolean) =>
  cn(
    "inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-semibold border-2 disabled:opacity-40 transition-all",
    on ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300" : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-slate-300"
  );

export const ImageCrop: React.FC = () => {
  const [file, setFile] = useState<File | null>(null);
  const [dec, setDec] = useState<Decoded | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [xf, setXf] = useState<Xf>({ rot: 0, fh: false, fv: false });
  const selHistory = useHistoryState<Sel>({ x: 0.1, y: 0.1, w: 0.8, h: 0.8 });
  const sel = selHistory.state;
  const setSel = selHistory.set;
  const { schedule: scheduleSelCommit, flushNow: flushSelCommit } = useDebouncedCommit(selHistory.commit, 400);
  const [preset, setPreset] = useState("free");
  const [customW, setCustomW] = useState(16);
  const [customH, setCustomH] = useState(10);
  const [shape, setShape] = useState<Shape>("rect");
  const [radius, setRadius] = useState(20);
  const [outFmt, setOutFmt] = useState<RasterFmt>("png");
  const [quality, setQuality] = useState(92);
  const [bg, setBg] = useState("#ffffff");
  const [outW, setOutW] = useState(0);
  const [isWorking, setIsWorking] = useState(false);
  const [info, setInfo] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);
  const urlRef = useRef<string | null>(null);

  const iw = dec ? (xf.rot % 180 ? dec.height : dec.width) : 0;
  const ih = dec ? (xf.rot % 180 ? dec.width : dec.height) : 0;

  const ratio = useMemo<number | null>(() => {
    const p = PRESETS.find((x) => x.id === preset);
    if (!p || preset === "free") return null;
    if (preset === "orig") return iw && ih ? iw / ih : null;
    if (preset === "custom") return customW > 0 && customH > 0 ? customW / customH : null;
    return p.ratio;
  }, [preset, iw, ih, customW, customH]);

  useEffect(() => {
    if (!dec) return;
    let dead = false;
    const c = transformed(dec, xf, 1600);
    c.toBlob((b) => {
      if (!b || dead) return;
      const u = URL.createObjectURL(b);
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
      urlRef.current = u;
      setPreviewUrl(u);
    }, "image/png");
    return () => {
      dead = true;
    };
  }, [dec, xf]);

  useEffect(
    () => () => {
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    },
    []
  );

  const resetSel = useCallback(() => selHistory.reset({ x: 0.1, y: 0.1, w: 0.8, h: 0.8 }), [selHistory]);

  const addFiles = async (incoming: File[]) => {
    const f = incoming.find((x) => x.type.startsWith("image/") || /\.(svg|avif|heic)$/i.test(x.name));
    if (!f) return;
    try {
      const d = await decodeImage(f, f.name);
      dec?.close();
      setFile(f);
      setDec(d);
      setXf({ rot: 0, fh: false, fv: false });
      setPreset("free");
      resetSel();
      setInfo(null);
    } catch (e: any) {
      setInfo(tr("Gagal.") + " " + safeMsg(e));
    }
  };

  const fitRatio = useCallback(
    (r: number | null) => {
      if (!r || !iw || !ih) return;
      const cx = (sel.x + sel.w / 2) * iw;
      const cy = (sel.y + sel.h / 2) * ih;
      let w = sel.w * iw;
      let h = w / r;
      if (h > sel.h * ih * 1.0001) {
        h = sel.h * ih;
        w = h * r;
      }
      const k = Math.min(1, iw / w, ih / h);
      w *= k;
      h *= k;
      const x = clamp(cx - w / 2, 0, iw - w);
      const y = clamp(cy - h / 2, 0, ih - h);
      setSel({ x: x / iw, y: y / ih, w: w / iw, h: h / ih });
    },
    [iw, ih, sel, setSel]
  );

  const choosePreset = (id: string) => {
    setPreset(id);
    const p = PRESETS.find((x) => x.id === id)!;
    const r = id === "orig" ? iw / ih : id === "custom" ? (customW > 0 && customH > 0 ? customW / customH : null) : p.ratio;
    fitRatio(r);
  };

  useEffect(() => {
    if (preset === "custom") fitRatio(ratio);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customW, customH]);

  const swapRatio = () => {
    if (preset === "custom") {
      setCustomW(customH);
      setCustomH(customW);
      return;
    }
    const map: Record<string, string> = { "4:3": "3:4", "3:4": "4:3", "3:2": "2:3", "2:3": "3:2", "16:9": "9:16", "9:16": "16:9", "4:5": "5:4", "21:9": "9:21" };
    if (map[preset]) {
      if (!PRESETS.some((p) => p.id === map[preset])) {
        setPreset("custom");
        const [a, b] = map[preset].split(":").map(Number);
        setCustomW(a);
        setCustomH(b);
      } else choosePreset(map[preset]);
    }
  };

  const track = (onMove: (ev: PointerEvent) => void) => {
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      flushSelCommit();
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };

  const drag = (mode: Handle | "move") => (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const rect = boxRef.current?.getBoundingClientRect();
    if (!rect || !iw) return;
    const sx0 = e.clientX;
    const sy0 = e.clientY;
    const s0 = { x: sel.x * iw, y: sel.y * ih, w: sel.w * iw, h: sel.h * ih };
    track((ev) => {
      const dx = ((ev.clientX - sx0) / rect.width) * iw;
      const dy = ((ev.clientY - sy0) / rect.height) * ih;
      const n = applyHandle(mode, s0, dx, dy, iw, ih, ratio);
      setSel({ x: n.x / iw, y: n.y / ih, w: n.w / iw, h: n.h / ih }, { commit: false });
      scheduleSelCommit();
    });
  };

  const startNew = (e: React.PointerEvent) => {
    const rect = boxRef.current?.getBoundingClientRect();
    if (!rect || !iw) return;
    e.preventDefault();
    const ax = clamp(((e.clientX - rect.left) / rect.width) * iw, 0, iw);
    const ay = clamp(((e.clientY - rect.top) / rect.height) * ih, 0, ih);
    track((ev) => {
      const px = ((ev.clientX - rect.left) / rect.width) * iw;
      const py = ((ev.clientY - rect.top) / rect.height) * ih;
      const n = fromCorners(ax, ay, px, py, iw, ih, ratio);
      if (n.w < 2 || n.h < 2) return;
      setSel({ x: n.x / iw, y: n.y / ih, w: n.w / iw, h: n.h / ih }, { commit: false });
      scheduleSelCommit();
    });
  };

  const onKey = (e: React.KeyboardEvent) => {
    const step = e.shiftKey ? 10 : 1;
    const map: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    const m = map[e.key];
    if (!m || !iw) return;
    e.preventDefault();
    const n = applyHandle(e.altKey ? "se" : "move", { x: sel.x * iw, y: sel.y * ih, w: sel.w * iw, h: sel.h * ih }, m[0], m[1], iw, ih, ratio);
    setSel({ x: n.x / iw, y: n.y / ih, w: n.w / iw, h: n.h / ih }, { commit: false });
    scheduleSelCommit();
  };

  const px = { x: Math.round(sel.x * iw), y: Math.round(sel.y * ih), w: Math.max(1, Math.round(sel.w * iw)), h: Math.max(1, Math.round(sel.h * ih)) };
  const setPx = (patch: Partial<typeof px>) => {
    const n = { ...px, ...patch };
    n.w = clamp(n.w, MIN_PX, iw);
    n.h = clamp(n.h, MIN_PX, ih);
    n.x = clamp(n.x, 0, iw - n.w);
    n.y = clamp(n.y, 0, ih - n.h);
    setSel({ x: n.x / iw, y: n.y / ih, w: n.w / iw, h: n.h / ih });
  };

  const rotate = (dir: 1 | -1) => {
    setXf((x) => ({ ...x, rot: (x.rot + (dir === 1 ? 90 : 270)) % 360 }));
    resetSel();
  };

  const handleCrop = async () => {
    if (!file || !dec) return;
    setIsWorking(true);
    setInfo(null);
    try {
      const full = transformed(dec, xf);
      const sx = Math.round(sel.x * full.width);
      const sy = Math.round(sel.y * full.height);
      const sw = Math.max(1, Math.min(full.width - sx, Math.round(sel.w * full.width)));
      const sh = Math.max(1, Math.min(full.height - sy, Math.round(sel.h * full.height)));
      const { canvas, ctx } = makeCanvasSafe(sw, sh);
      ctx.save();
      if (shape === "ellipse") {
        ctx.beginPath();
        ctx.ellipse(sw / 2, sh / 2, sw / 2, sh / 2, 0, 0, Math.PI * 2);
        ctx.clip();
      } else if (shape === "rounded") {
        ctx.beginPath();
        ctx.roundRect(0, 0, sw, sh, (Math.min(sw, sh) * radius) / 100);
        ctx.clip();
      }
      ctx.drawImage(full, sx, sy, sw, sh, 0, 0, sw, sh);
      ctx.restore();
      let out = canvas;
      if (outW > 0 && outW !== sw) out = resample(canvas, sw, sh, outW, (sh * outW) / sw);
      const blob = await encodeCanvas(out, outFmt, quality / 100, bg);
      downloadBlob(blob, `${sanitizeFileName(baseName(file.name))}-crop.${FMT_EXT[outFmt]}`);
      setInfo(tr("Gambar berhasil dipotong.") + ` ${out.width}×${out.height} px`);
    } catch (err: any) {
      setInfo(tr("Gagal memotong gambar.") + " " + safeMsg(err));
    } finally {
      setIsWorking(false);
    }
  };

  const H: { id: Handle; pos: string; cur: string; label: string }[] = [
    { id: "nw", pos: "top-0 left-0", cur: "cursor-nwse-resize", label: tr("Sudut kiri atas") },
    { id: "n", pos: "top-0 left-1/2", cur: "cursor-ns-resize", label: tr("Sisi atas") },
    { id: "ne", pos: "top-0 left-full", cur: "cursor-nesw-resize", label: tr("Sudut kanan atas") },
    { id: "e", pos: "top-1/2 left-full", cur: "cursor-ew-resize", label: tr("Sisi kanan") },
    { id: "se", pos: "top-full left-full", cur: "cursor-nwse-resize", label: tr("Sudut kanan bawah") },
    { id: "s", pos: "top-full left-1/2", cur: "cursor-ns-resize", label: tr("Sisi bawah") },
    { id: "sw", pos: "top-full left-0", cur: "cursor-nesw-resize", label: tr("Sudut kiri bawah") },
    { id: "w", pos: "top-1/2 left-0", cur: "cursor-ew-resize", label: tr("Sisi kiri") },
  ];
  const radiusCss = shape === "ellipse" ? "50%" : shape === "rounded" ? `${radius * 0.5}%` : undefined;
  const hasImg = !!dec && !!previewUrl;

  return (
    <div className="grid lg:grid-cols-[1fr_320px] gap-6 items-start">
      <GamatoDesktopRecommended toolName={tr("Crop Gambar")} className="lg:col-span-full" />
      <div className="space-y-5 min-w-0">
        {!hasImg ? (
          <Dropzone onFiles={addFiles} accept="image/*,.svg,.avif" multiple={false} label={tr("Drop gambar di sini")} sublabel={tr("JPG, PNG, WEBP, GIF, SVG")} icon={<ImageIcon className="w-8 h-8 text-slate-400 dark:text-slate-500" />} isDragging={isDragging} setIsDragging={setIsDragging} />
        ) : (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden">
            <div className="flex items-center justify-between gap-3 px-5 py-3 bg-slate-50 dark:bg-slate-800 border-b border-slate-100 dark:border-slate-800">
              <p className="text-sm font-bold text-slate-700 dark:text-slate-200 truncate">{file?.name} <span className="font-normal text-slate-400">· {iw}×{ih}</span></p>
              <button
                type="button"
                onClick={() => {
                  dec?.close();
                  setDec(null);
                  setFile(null);
                  setPreviewUrl(null);
                  setInfo(null);
                }}
                className="text-sm text-red-500 font-semibold hover:text-red-700 shrink-0"
              >
                {tr("Ganti File")}
              </button>
            </div>
            <div className="p-4 sm:p-8 flex justify-center bg-slate-100 dark:bg-slate-950">
              <div ref={boxRef} onPointerDown={startNew} data-testid="crop-stage" className="relative select-none max-w-full touch-none" style={{ width: "min(100%, 640px)", aspectRatio: `${iw} / ${ih}`, cursor: "crosshair" }}>
                <img src={previewUrl!} alt="" className="absolute inset-0 w-full h-full object-fill pointer-events-none" draggable={false} />
                <div
                  role="group"
                  tabIndex={0}
                  aria-label={tr("Area crop {0}×{1} px — gunakan tombol panah untuk menggeser", px.w, px.h)}
                  data-testid="crop-box"
                  onKeyDown={onKey}
                  onPointerDown={drag("move")}
                  className="absolute border-2 border-white outline outline-1 outline-indigo-500 cursor-move touch-none focus:outline-2 focus:outline-indigo-400"
                  style={{ left: `${sel.x * 100}%`, top: `${sel.y * 100}%`, width: `${sel.w * 100}%`, height: `${sel.h * 100}%`, boxShadow: "0 0 0 9999px rgba(15,23,42,0.58)", borderRadius: radiusCss }}
                >
                  <span aria-hidden className="pointer-events-none absolute inset-y-0 left-1/3 w-px bg-white/45" />
                  <span aria-hidden className="pointer-events-none absolute inset-y-0 left-2/3 w-px bg-white/45" />
                  <span aria-hidden className="pointer-events-none absolute inset-x-0 top-1/3 h-px bg-white/45" />
                  <span aria-hidden className="pointer-events-none absolute inset-x-0 top-2/3 h-px bg-white/45" />
                  <span className="pointer-events-none absolute -top-7 left-0 rounded-md bg-slate-900/85 px-2 py-0.5 text-[11px] font-semibold text-white tabular-nums whitespace-nowrap">{px.w}×{px.h}</span>
                  {H.map((h) => (
                    <div key={h.id} role="presentation" title={h.label} data-handle={h.id} onPointerDown={drag(h.id)} className={cn("absolute w-6 h-6 -m-3 grid place-items-center touch-none z-10", h.pos, h.cur)}>
                      <span className="block w-3 h-3 rounded-full bg-white border-2 border-indigo-600 shadow" />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        <OptCard title={tr("Rasio Crop")}>
          <div className="flex flex-wrap items-center justify-between gap-2 -mt-2">
            <span className="text-xs text-slate-500 dark:text-slate-400">{tr("Seret di luar kotak untuk membuat area baru · panah = geser 1 px (Shift = 10 px)")}</span>
            <UndoRedoBar canUndo={selHistory.canUndo} canRedo={selHistory.canRedo} onUndo={selHistory.undo} onRedo={selHistory.redo} hideLabel />
          </div>
          <div className="flex flex-wrap gap-2">
            {PRESETS.map((p) => (
              <button key={p.id} type="button" onClick={() => choosePreset(p.id)} disabled={!dec} aria-pressed={preset === p.id} className={cn("px-3 py-1.5 rounded-xl text-sm font-semibold border-2 transition-all disabled:opacity-40", preset === p.id ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300" : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-slate-300")}>
                {p.label}
              </button>
            ))}
            <button type="button" onClick={swapRatio} disabled={!dec || preset === "free" || preset === "1:1" || preset === "orig"} className="px-3 py-1.5 rounded-xl text-sm font-semibold border-2 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 disabled:opacity-40 inline-flex items-center gap-1.5" aria-label={tr("Tukar orientasi rasio")} title={tr("Tukar orientasi rasio")}>
              <ArrowLeftRight className="w-4 h-4" />
            </button>
          </div>
          {preset === "custom" && (
            <div className="grid grid-cols-2 gap-3 max-w-xs">
              <NumField label={tr("Rasio lebar")} value={customW} min={1} max={100} onChange={setCustomW} />
              <NumField label={tr("Rasio tinggi")} value={customH} min={1} max={100} onChange={setCustomH} />
            </div>
          )}
        </OptCard>

        <OptCard title={tr("Posisi & ukuran (px)")}>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <NumField label="X" value={px.x} min={0} max={Math.max(0, iw)} onChange={(x) => dec && setPx({ x })} />
            <NumField label="Y" value={px.y} min={0} max={Math.max(0, ih)} onChange={(y) => dec && setPx({ y })} />
            <NumField label={tr("Lebar")} value={px.w} min={1} max={Math.max(1, iw)} onChange={(w) => dec && setPx(ratio ? { w, h: Math.round(w / ratio) } : { w })} />
            <NumField label={tr("Tinggi")} value={px.h} min={1} max={Math.max(1, ih)} onChange={(h) => dec && setPx(ratio ? { h, w: Math.round(h * ratio) } : { h })} />
          </div>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => rotate(-1)} disabled={!dec} className={toggleBtn(false)}><RotateCcw className="w-4 h-4" />{tr("Putar kiri 90°")}</button>
            <button type="button" onClick={() => rotate(1)} disabled={!dec} className={toggleBtn(false)}><RotateCw className="w-4 h-4" />{tr("Putar kanan 90°")}</button>
            <button type="button" onClick={() => setXf((x) => ({ ...x, fh: !x.fh }))} disabled={!dec} aria-pressed={xf.fh} className={toggleBtn(xf.fh)}><FlipHorizontal2 className="w-4 h-4" />{tr("Balik H")}</button>
            <button type="button" onClick={() => setXf((x) => ({ ...x, fv: !x.fv }))} disabled={!dec} aria-pressed={xf.fv} className={toggleBtn(xf.fv)}><FlipVertical2 className="w-4 h-4" />{tr("Balik V")}</button>
            <button type="button" onClick={resetSel} disabled={!dec} className="px-3 py-2 rounded-xl text-sm font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-slate-100 disabled:opacity-40">{tr("Reset area")}</button>
          </div>
        </OptCard>

        <OptCard title={tr("Bentuk & Output")}>
          <Seg<Shape> label={tr("Bentuk potongan")} value={shape} onChange={(s) => { setShape(s); if (s !== "rect" && outFmt === "jpeg") setOutFmt("png"); }} cols="grid-cols-3" options={[{ id: "rect", label: tr("Persegi") }, { id: "ellipse", label: tr("Oval / Lingkaran") }, { id: "rounded", label: tr("Sudut bulat") }]} />
          {shape === "rounded" && <SliderRow label={tr("Kebulatan sudut")} value={radius} min={0} max={50} unit="%" onChange={setRadius} />}
          <div className="grid sm:grid-cols-2 gap-4">
            <Select label={tr("Format Output")} value={outFmt} onChange={(e) => setOutFmt(e.target.value as RasterFmt)}>
              <option value="png">{tr("PNG")}</option>
              <option value="jpeg">{tr("JPEG")}</option>
              <option value="webp">{tr("WEBP")}</option>
            </Select>
            <NumField label={tr("Lebar keluaran (0 = asli)")} value={outW} min={0} max={16384} suffix="px" onChange={setOutW} />
          </div>
          {outFmt !== "png" && <SliderRow label={tr("Kualitas")} value={quality} min={10} max={100} unit="%" onChange={setQuality} />}
          {outFmt === "jpeg" && shape !== "rect" && (
            <div className="flex items-center gap-3">
              <GamatoColorPicker value={bg} onChange={setBg} label={tr("Warna latar")} />
              <span className="text-sm text-slate-600 dark:text-slate-300">{tr("Warna latar di luar bentuk")}</span>
            </div>
          )}
        </OptCard>

        {info && <GamatoInlineAlert message={info} tone={msgStarts(info, "Gagal") ? "error" : "success"} />}

        <Btn onClick={handleCrop} disabled={isWorking || !dec} className="w-full py-4 text-base" data-testid="crop-run">
          {isWorking ? (<><Loader2 className="w-4 h-4 animate-spin" />{tr("Memproses…")}</>) : (<><Download className="w-4 h-4" />{tr("Potong & Unduh")}</>)}
        </Btn>
      </div>

      <ToolInfoPanel
        icon={<CropIcon className="w-5 h-5" />}
        label={tr("Crop Gambar")}
        desc={tr("Potong area tertentu")}
        points={[
          tr("Tarik 8 titik (sudut & sisi) atau geser kotak; rasio terkunci saat preset dipilih."),
          tr("Atur posisi & ukuran tepat dalam piksel, atau seret di luar kotak untuk area baru."),
          tr("Putar & balik gambar sebelum memotong; potong oval/lingkaran atau sudut bulat (PNG/WEBP transparan)."),
          tr("Hasil dipotong dari resolusi asli, bukan dari pratinjau."),
        ]}
      />
    </div>
  );
};
