import { safeMsg } from "@/lib/safety";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Download, Eraser, Image as ImageIcon, Loader2, Pipette, RotateCcw, Undo2 } from "lucide-react";
import { downloadBlob } from "@/lib/file";
import { baseName, decodeImage, encodeCanvas, FMT_EXT, flatten, makeCanvasSafe, resample, type Decoded, type RasterFmt } from "@/lib/imageIO";
import { averageCorners, compose, computeAlpha, stamp, type KeyParams, type RGB } from "@/lib/chromaKey";
import { sanitizeFileName } from "@/utils/sanitize";
import { Btn } from "@/components/ui/primitives";
import { GamatoColorPicker } from "@/components/ui/GamatoColorPicker";
import { GamatoCheckbox } from "@/components/ui/GamatoCheckbox";
import { Dropzone } from "@/components/ui/Dropzone";
import { ToolInfoPanel } from "@/components/ui/ToolInfoPanel";
import { GamatoInlineAlert } from "@/components/ui/GamatoInlineAlert";
import { msgStarts, tr } from "@/i18n";
import { OptCard, Seg, SliderRow } from "./ImageBatchTool";

type Tool = "pick" | "erase" | "restore";
type Mode = "edge" | "global";
type PBg = "checker" | "white" | "black" | "custom";

const PROXY = 1400;
const MAX_FULL_PX = 24_000_000;
const hex = ([r, g, b]: RGB) => `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
const unhex = (h: string): RGB => [parseInt(h.slice(1, 3), 16) || 0, parseInt(h.slice(3, 5), 16) || 0, parseInt(h.slice(5, 7), 16) || 0];
const CHECKER: React.CSSProperties = { backgroundImage: "conic-gradient(#cbd5e1 25%, #f1f5f9 0 50%, #cbd5e1 0 75%, #f1f5f9 0)", backgroundSize: "18px 18px" };

export const ImageRemoveBg: React.FC = () => {
  const [file, setFile] = useState<File | null>(null);
  const [dec, setDec] = useState<Decoded | null>(null);
  const [dims, setDims] = useState<{ w: number; h: number; pw: number; ph: number } | null>(null);
  const [keyColor, setKeyColor] = useState<RGB>([255, 255, 255]);
  const [tolerance, setTolerance] = useState(35);
  const [feather, setFeather] = useState(20);
  const [mode, setMode] = useState<Mode>("edge");
  const [choke, setChoke] = useState(0);
  const [smooth, setSmooth] = useState(1);
  const [defringe, setDefringe] = useState(true);
  const [tool, setTool] = useState<Tool>("pick");
  const [brush, setBrush] = useState(40);
  const [hardness, setHardness] = useState(60);
  const [pbg, setPbg] = useState<PBg>("checker");
  const [pbgColor, setPbgColor] = useState("#22c55e");
  const [solid, setSolid] = useState(false);
  const [solidColor, setSolidColor] = useState("#ffffff");
  const [fmt, setFmt] = useState<RasterFmt>("png");
  const [isWorking, setIsWorking] = useState(false);
  const [info, setInfo] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [undoCount, setUndoCount] = useState(0);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const cursorRef = useRef<HTMLDivElement>(null);
  const srcRef = useRef<Uint8ClampedArray | null>(null);
  const alphaRef = useRef<Uint8ClampedArray | null>(null);
  const manRef = useRef<Uint8Array | null>(null);
  const undoRef = useRef<Uint8Array[]>([]);
  const rafRef = useRef(0);
  const params = useMemo<KeyParams>(() => ({ key: keyColor, tolerance, feather, contiguous: mode === "edge", choke, smooth, defringe }), [keyColor, tolerance, feather, mode, choke, smooth, defringe]);

  const render = useCallback(() => {
    cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      const c = canvasRef.current;
      const src = srcRef.current;
      const alpha = alphaRef.current;
      if (!c || !src || !alpha) return;
      const out = compose(src, alpha, manRef.current, keyColor, defringe);
      c.getContext("2d")!.putImageData(new ImageData(out as Uint8ClampedArray<ArrayBuffer>, c.width, c.height), 0, 0);
    });
  }, [keyColor, defringe]);

  // Hitung ulang alpha otomatis saat parameter berubah.
  useEffect(() => {
    const src = srcRef.current;
    if (!src || !dims) return;
    const t = setTimeout(() => {
      alphaRef.current = computeAlpha(src, dims.pw, dims.ph, params);
      render();
    }, 40);
    return () => clearTimeout(t);
  }, [params, dims, render]);

  useEffect(() => () => { cancelAnimationFrame(rafRef.current); dec?.close(); }, [dec]);

  const addFiles = async (incoming: File[]) => {
    const f = incoming.find((x) => x.type.startsWith("image/") || /\.(svg|avif|heic)$/i.test(x.name));
    if (!f) return;
    setInfo(null);
    try {
      const d = await decodeImage(f, f.name);
      const k = Math.min(1, PROXY / Math.max(d.width, d.height));
      const pw = Math.max(1, Math.round(d.width * k));
      const ph = Math.max(1, Math.round(d.height * k));
      const px = resample(d.source, d.width, d.height, pw, ph);
      const data = px.getContext("2d", { willReadFrequently: true })!.getImageData(0, 0, pw, ph);
      srcRef.current = data.data;
      manRef.current = new Uint8Array(pw * ph).fill(128);
      undoRef.current = [];
      setUndoCount(0);
      setKeyColor(averageCorners(data.data, pw, ph));
      setDims({ w: d.width, h: d.height, pw, ph });
      alphaRef.current = null;
      setDec(d);
      setFile(f);
      setTool("pick");
    } catch (e: any) {
      setInfo(tr("Gagal memproses gambar.") + " " + safeMsg(e));
    }
  };

  // Ukuran kanvas pratinjau harus sudah terpasang sebelum putImageData.
  useEffect(() => {
    const c = canvasRef.current;
    if (c && dims) {
      c.width = dims.pw;
      c.height = dims.ph;
      if (srcRef.current) {
        alphaRef.current = computeAlpha(srcRef.current, dims.pw, dims.ph, params);
        render();
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dims]);

  const toProxy = (e: React.PointerEvent | PointerEvent) => {
    const c = canvasRef.current!;
    const r = c.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * c.width, y: ((e.clientY - r.top) / r.height) * c.height, sx: r.width / c.width, rect: r };
  };

  const moveCursor = (e: React.PointerEvent) => {
    const el = cursorRef.current;
    if (!el || tool === "pick") return;
    const { sx, rect } = toProxy(e);
    const d = brush * sx;
    el.style.width = el.style.height = `${d}px`;
    el.style.transform = `translate(${e.clientX - rect.left - d / 2}px, ${e.clientY - rect.top - d / 2}px)`;
    el.style.opacity = "1";
  };

  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dims || !srcRef.current) return;
    const p = toProxy(e);
    if (tool === "pick") {
      const x = Math.min(dims.pw - 1, Math.max(0, Math.floor(p.x)));
      const y = Math.min(dims.ph - 1, Math.max(0, Math.floor(p.y)));
      const i = (y * dims.pw + x) * 4;
      const s = srcRef.current;
      setKeyColor([s[i], s[i + 1], s[i + 2]]);
      return;
    }
    const man = manRef.current!;
    undoRef.current.push(man.slice());
    if (undoRef.current.length > 20) undoRef.current.shift();
    setUndoCount(undoRef.current.length);
    e.currentTarget.setPointerCapture(e.pointerId);
    let last = { x: p.x, y: p.y };
    const val = tool === "erase" ? 0 : 255;
    stamp(man, dims.pw, dims.ph, p.x, p.y, brush / 2, hardness / 100, val);
    render();
    const move = (ev: PointerEvent) => {
      const q = toProxy(ev);
      const dist = Math.hypot(q.x - last.x, q.y - last.y);
      const step = Math.max(1, brush / 6);
      const n = Math.max(1, Math.ceil(dist / step));
      for (let k = 1; k <= n; k++) stamp(man, dims.pw, dims.ph, last.x + ((q.x - last.x) * k) / n, last.y + ((q.y - last.y) * k) / n, brush / 2, hardness / 100, val, 0.6);
      last = { x: q.x, y: q.y };
      render();
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };

  const undoBrush = () => {
    const prev = undoRef.current.pop();
    if (prev && manRef.current) {
      manRef.current.set(prev);
      setUndoCount(undoRef.current.length);
      render();
    }
  };
  const resetBrush = () => {
    if (!manRef.current) return;
    manRef.current.fill(128);
    undoRef.current = [];
    setUndoCount(0);
    render();
  };

  const handleDownload = async () => {
    if (!dec || !dims || !file || !manRef.current) return;
    setIsWorking(true);
    setInfo(null);
    try {
      await new Promise((r) => setTimeout(r, 20));
      // Resolusi penuh (dibatasi 24 MP agar aman di memori).
      let fw = dec.width, fh = dec.height;
      let note = "";
      if (fw * fh > MAX_FULL_PX) {
        const k = Math.sqrt(MAX_FULL_PX / (fw * fh));
        fw = Math.round(fw * k); fh = Math.round(fh * k);
        note = " " + tr("(gambar sangat besar diperkecil ke {0}×{1})", fw, fh);
      }
      const base = resample(dec.source, dec.width, dec.height, fw, fh);
      const sd = base.getContext("2d", { willReadFrequently: true })!.getImageData(0, 0, fw, fh).data;
      const ratio = fw / dims.pw;
      const alpha = computeAlpha(sd, fw, fh, { ...params, choke: Math.round(choke * ratio), smooth: Math.round(smooth * ratio) });
      // Skala kuas manual ke resolusi penuh.
      let man: Uint8Array | null = null;
      if (undoRef.current.length || manRef.current.some((v) => v !== 128)) {
        const mc = makeCanvasSafe(dims.pw, dims.ph);
        const md = mc.ctx.createImageData(dims.pw, dims.ph);
        for (let j = 0; j < manRef.current.length; j++) { const v = manRef.current[j]; md.data[j * 4] = v; md.data[j * 4 + 1] = v; md.data[j * 4 + 2] = v; md.data[j * 4 + 3] = 255; }
        mc.ctx.putImageData(md, 0, 0);
        const up = resample(mc.canvas, dims.pw, dims.ph, fw, fh);
        const ud = up.getContext("2d", { willReadFrequently: true })!.getImageData(0, 0, fw, fh).data;
        man = new Uint8Array(fw * fh);
        for (let j = 0; j < man.length; j++) man[j] = ud[j * 4];
      }
      const out = compose(sd, alpha, man, keyColor, defringe);
      const { canvas, ctx } = makeCanvasSafe(fw, fh);
      ctx.putImageData(new ImageData(out as Uint8ClampedArray<ArrayBuffer>, fw, fh), 0, 0);
      const finalFmt: RasterFmt = solid ? (fmt === "png" ? "png" : fmt) : fmt === "jpeg" ? "png" : fmt;
      const final = solid ? flatten(canvas, solidColor) : canvas;
      const blob = await encodeCanvas(final, finalFmt, 0.95, solidColor);
      downloadBlob(blob, `${sanitizeFileName(baseName(file.name))}-no-bg.${FMT_EXT[finalFmt]}`);
      setInfo(tr("Background berhasil dihapus.") + ` ${fw}×${fh} px${note}`);
    } catch (err: any) {
      setInfo(tr("Gagal memproses gambar.") + " " + safeMsg(err));
    } finally {
      setIsWorking(false);
    }
  };

  const previewStyle: React.CSSProperties = pbg === "checker" ? CHECKER : { backgroundColor: pbg === "white" ? "#ffffff" : pbg === "black" ? "#000000" : pbgColor };
  const hasImg = !!file && !!dims;

  return (
    <div className="grid lg:grid-cols-[1fr_320px] gap-6 items-start">
      <div className="space-y-5 min-w-0">
        {!hasImg && (
          <Dropzone onFiles={addFiles} accept="image/*,.svg,.avif" multiple={false} label={tr("Drop gambar di sini")} sublabel={tr("Paling cocok untuk foto berlatar polos (produk, KTP, dsb.)")} icon={<ImageIcon className="w-8 h-8 text-slate-400 dark:text-slate-500" />} isDragging={isDragging} setIsDragging={setIsDragging} />
        )}
        {hasImg && (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden">
            <div className="flex items-center justify-between gap-3 px-5 py-3 bg-slate-50 dark:bg-slate-800 border-b border-slate-100 dark:border-slate-800">
              <p className="text-sm font-bold text-slate-700 dark:text-slate-200 truncate">{file!.name}<span className="ml-2 text-xs font-normal text-slate-400">{tr("{0}×{1}px", dims!.w, dims!.h)}</span></p>
              <button type="button" onClick={() => { dec?.close(); setDec(null); setFile(null); setDims(null); srcRef.current = null; alphaRef.current = null; setInfo(null); }} className="text-sm text-red-500 font-semibold hover:text-red-700 shrink-0">{tr("Ganti File")}</button>
            </div>
            <div className="p-3 sm:p-5 flex justify-center bg-slate-100 dark:bg-slate-950">
              <div className="relative" style={{ ...previewStyle, width: "min(100%, 760px)", aspectRatio: `${dims!.pw} / ${dims!.ph}`, touchAction: "none" }}>
                <canvas
                  ref={canvasRef}
                  data-testid="rb-canvas"
                  onPointerDown={onDown}
                  onPointerMove={moveCursor}
                  onPointerLeave={() => { if (cursorRef.current) cursorRef.current.style.opacity = "0"; }}
                  className="absolute inset-0 w-full h-full"
                  style={{ cursor: tool === "pick" ? "crosshair" : "none", touchAction: "none" }}
                  aria-label={tr("Pratinjau hasil")}
                />
                <div ref={cursorRef} aria-hidden className="pointer-events-none absolute top-0 left-0 rounded-full border-2 border-white opacity-0 shadow-[0_0_0_1px_rgba(0,0,0,.6)]" style={{ background: tool === "erase" ? "rgba(239,68,68,.25)" : "rgba(34,197,94,.25)" }} />
              </div>
            </div>
          </div>
        )}

        <OptCard title={tr("Alat")}>
          <Seg<Tool> value={tool} onChange={setTool} cols="grid-cols-3" label={tr("Alat aktif")} options={[{ id: "pick", label: tr("Pipet warna latar") }, { id: "erase", label: tr("Kuas hapus") }, { id: "restore", label: tr("Kuas pulihkan") }]} />
          {tool === "pick" ? (
            <div className="flex flex-wrap items-center gap-3">
              <GamatoColorPicker value={hex(keyColor)} onChange={(h) => setKeyColor(unhex(h))} label={tr("Warna background")} />
              <Btn variant="secondary" className="text-xs py-1.5" disabled={!hasImg} onClick={() => srcRef.current && dims && setKeyColor(averageCorners(srcRef.current, dims.pw, dims.ph))}>
                <Pipette className="w-3.5 h-3.5" />{tr("Deteksi dari sudut")}
              </Btn>
              <span className="text-xs text-slate-400 dark:text-slate-500">{tr("atau klik langsung pada gambar untuk mengambil warna")}</span>
            </div>
          ) : (
            <div className="space-y-4">
              <SliderRow label={tr("Ukuran kuas")} value={brush} min={4} max={200} unit=" px" onChange={setBrush} />
              <SliderRow label={tr("Kekerasan tepi kuas")} value={hardness} min={0} max={100} unit="%" onChange={setHardness} />
              <div className="flex gap-2">
                <Btn variant="secondary" className="text-xs py-1.5" disabled={!undoCount} onClick={undoBrush}><Undo2 className="w-3.5 h-3.5" />{tr("Urungkan goresan")}</Btn>
                <Btn variant="ghost" className="text-xs py-1.5" disabled={!hasImg} onClick={resetBrush}><RotateCcw className="w-3.5 h-3.5" />{tr("Reset kuas")}</Btn>
              </div>
            </div>
          )}
        </OptCard>

        <OptCard title={tr("Pengaturan")}>
          <Seg<Mode> label={tr("Cara menghapus")} value={mode} onChange={setMode} cols="grid-cols-2" options={[{ id: "edge", label: tr("Dari tepi (disarankan)"), hint: tr("Hanya latar yang tersambung ke tepi gambar") }, { id: "global", label: tr("Semua warna serupa"), hint: tr("Seperti green screen — warna yang sama di dalam objek ikut hilang") }]} />
          <p className="text-xs text-slate-500 dark:text-slate-400 -mt-2">{mode === "edge" ? tr("Warna yang sama di dalam objek (mis. mata hijau) tidak ikut terhapus.") : tr("Semua piksel berwarna serupa dihapus, termasuk di dalam objek.")}</p>
          <SliderRow label={tr("Toleransi warna")} value={tolerance} min={0} max={100} onChange={setTolerance} disabled={!hasImg} />
          <SliderRow label={tr("Kehalusan tepi (feather)")} value={feather} min={0} max={60} onChange={setFeather} disabled={!hasImg} />
          <div className="grid sm:grid-cols-2 gap-4">
            <SliderRow label={tr("Kikis tepi objek")} value={choke} min={0} max={6} unit=" px" onChange={setChoke} disabled={!hasImg} />
            <SliderRow label={tr("Haluskan tepi")} value={smooth} min={0} max={6} unit=" px" onChange={setSmooth} disabled={!hasImg} />
          </div>
          <GamatoCheckbox checked={defringe} onChange={setDefringe} label={tr("Bersihkan sisa warna latar di tepi (defringe)")} />
        </OptCard>

        <OptCard title={tr("Latar pratinjau & ekspor")}>
          <Seg<PBg> label={tr("Latar pratinjau")} value={pbg} onChange={setPbg} cols="grid-cols-4" options={[{ id: "checker", label: tr("Kotak-kotak") }, { id: "white", label: tr("Putih") }, { id: "black", label: tr("Hitam") }, { id: "custom", label: tr("Warna") }]} />
          {pbg === "custom" && <GamatoColorPicker value={pbgColor} onChange={setPbgColor} label={tr("Warna latar pratinjau")} />}
          <div className="grid sm:grid-cols-2 gap-4">
            <Seg<RasterFmt> label={tr("Format Output")} value={solid ? fmt : fmt === "jpeg" ? "png" : fmt} onChange={setFmt} cols="grid-cols-3" options={[{ id: "png", label: "PNG" }, { id: "webp", label: "WEBP" }, ...(solid ? [{ id: "jpeg" as RasterFmt, label: "JPEG" }] : [])]} />
            <div className="space-y-3">
              <GamatoCheckbox checked={solid} onChange={(v) => { setSolid(v); if (!v && fmt === "jpeg") setFmt("png"); }} label={tr("Ganti dengan warna latar solid (bukan transparan)")} />
              {solid && <GamatoColorPicker value={solidColor} onChange={setSolidColor} label={tr("Warna latar baru")} />}
            </div>
          </div>
        </OptCard>

        {info && <GamatoInlineAlert message={info} tone={msgStarts(info, "Gagal") ? "error" : "success"} />}

        <Btn onClick={handleDownload} disabled={isWorking || !hasImg} className="w-full py-4 text-base" data-testid="rb-run">
          {isWorking ? (<><Loader2 className="w-4 h-4 animate-spin" />{tr("Memproses…")}</>) : (<><Download className="w-4 h-4" />{solid ? tr("Unduh dengan Latar Baru") : tr("Unduh PNG Transparan")}</>)}
        </Btn>
      </div>

      <ToolInfoPanel
        icon={<Eraser className="w-5 h-5" />}
        label={tr("Hapus Background")}
        desc={tr("Chroma-key, warna solid")}
        points={[
          tr("Mendeteksi & menghapus warna latar (mirip green screen) — pilih mode “Dari tepi” agar warna sama di dalam objek aman."),
          tr("Sempurnakan dengan kuas hapus/pulihkan, kikis & haluskan tepi, dan defringe."),
          tr("Cocok untuk background polos: produk, dokumen, pas foto. Latar rumit/alami butuh sentuhan kuas."),
          tr("Pratinjau dipercepat, tetapi file diunduh pada resolusi asli."),
        ]}
      />
    </div>
  );
};
