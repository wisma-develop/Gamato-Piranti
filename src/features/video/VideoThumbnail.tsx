import { safeMsg } from "@/lib/safety";
import { useEffect, useRef, useState } from "react";
import { Camera, Upload, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Trash2, Download, FolderArchive, LayoutGrid, Wand2, Loader2 } from "lucide-react";
import { Dropzone } from "@/components/ui/Dropzone";
import { GamatoPlayer } from "@/components/ui/GamatoPlayer";
import { GamatoSlider } from "@/components/ui/GamatoSlider";
import { GamatoSelect } from "@/components/ui/GamatoSelect";
import { GamatoColorPicker } from "@/components/ui/GamatoColorPicker";
import { GamatoCheckbox } from "@/components/ui/GamatoCheckbox";
import { ToolInfoPanel } from "@/components/ui/ToolInfoPanel";
import { Btn, Label } from "@/components/ui/primitives";
import { GamatoDesktopRecommended } from "@/components/ui/GamatoDesktopRecommended";
import { useVideoFile } from "@/hooks/useVideoFile";
import { downloadBlob } from "@/lib/file";
import { sanitizeFileName } from "@/utils/sanitize";
import { formatTime } from "@/lib/videoEngine";
import { grabFrames, canvasToBlob } from "@/lib/videoRender";
import { tr } from "@/i18n";
import { card, cap, fmtBytes, fmtClock, isVideoFile, seekBy } from "./videoKit";

type Fmt = "png" | "jpeg" | "webp";
type Shot = { id: string; time: number; canvas: HTMLCanvasElement; url: string };
const MIME: Record<Fmt, string> = { png: "image/png", jpeg: "image/jpeg", webp: "image/webp" };
const EXT: Record<Fmt, string> = { png: "png", jpeg: "jpg", webp: "webp" };
let sid = 0;

function scaleCanvas(src: HTMLCanvasElement, maxW: number): HTMLCanvasElement {
  if (!maxW || src.width <= maxW) return src;
  const c = document.createElement("canvas");
  c.width = maxW;
  c.height = Math.round((src.height * maxW) / src.width);
  const ctx = c.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(src, 0, 0, c.width, c.height);
  return c;
}

export function VideoThumbnail() {
  const { meta, info, error: loadError, isLoading, load, reset } = useVideoFile();
  const [shots, setShots] = useState<Shot[]>([]);
  const [fmt, setFmt] = useState<Fmt>("png");
  const [quality, setQuality] = useState(92);
  const [maxW, setMaxW] = useState(0);
  const [playhead, setPlayhead] = useState(0);
  const [autoN, setAutoN] = useState(9);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [cols, setCols] = useState(3);
  const [gap, setGap] = useState(8);
  const [sheetBg, setSheetBg] = useState("#0f172a");
  const [labels, setLabels] = useState(true);
  const [sheet, setSheet] = useState<{ url: string; blob: Blob; w: number; h: number } | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const shotsRef = useRef<Shot[]>([]);
  shotsRef.current = shots;

  const fps = info?.fps || 30;
  const duration = meta?.duration ?? 0;
  const q = fmt === "png" ? undefined : quality / 100;

  const revokeAll = () => shotsRef.current.forEach((s) => URL.revokeObjectURL(s.url));
  useEffect(() => () => { revokeAll(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    revokeAll();
    setShots([]);
    setSheet((s) => {
      if (s) URL.revokeObjectURL(s.url);
      return null;
    });
    setErr(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meta]);

  const toShot = async (time: number, canvas: HTMLCanvasElement): Promise<Shot> => {
    const blob = await canvasToBlob(canvas, "image/jpeg", 0.7);
    return { id: `s${sid++}`, time, canvas, url: URL.createObjectURL(blob) };
  };

  const capture = async (times: number[], replace = false) => {
    if (!meta) return;
    setBusy(true);
    setErr(null);
    try {
      const frames = await grabFrames(meta.file, times);
      const made = await Promise.all(frames.map((c, i) => toShot(times[i], c)));
      setShots((prev) => {
        if (replace) prev.forEach((s) => URL.revokeObjectURL(s.url));
        return [...(replace ? [] : prev), ...made].sort((a, b) => a.time - b.time);
      });
      setSheet(null);
    } catch (e: any) {
      setErr(safeMsg(e) || tr("Gagal membuat gambar dari video."));
    } finally {
      setBusy(false);
    }
  };

  const captureNow = () => capture([Math.min(playhead, Math.max(0, duration - 0.001))]);
  const captureAuto = () => {
    const n = Math.max(1, autoN);
    const step = duration / n;
    capture(Array.from({ length: n }, (_, i) => Math.min(duration - 0.05, step * (i + 0.5))));
  };

  const encode = async (s: Shot) => canvasToBlob(scaleCanvas(s.canvas, maxW), MIME[fmt], q);
  const baseName = meta?.file.name.replace(/\.[^.]+$/, "") || "video";
  const nameFor = (s: Shot) => `${sanitizeFileName(baseName)}-${fmtClock(s.time).replace(/[:.]/g, "-")}.${EXT[fmt]}`;

  const downloadOne = async (s: Shot) => downloadBlob(await encode(s), nameFor(s));
  const downloadZip = async () => {
    if (!shots.length) return;
    setBusy(true);
    try {
      const JSZip = (await import("jszip")).default;
      const z = new JSZip();
      for (const s of shots) z.file(nameFor(s), await encode(s));
      downloadBlob(await z.generateAsync({ type: "blob", compression: "STORE" }), `${sanitizeFileName(baseName)}-frames.zip`);
    } finally {
      setBusy(false);
    }
  };

  const buildSheet = async () => {
    if (shots.length < 1) return;
    setBusy(true);
    try {
      const base = shots[0].canvas;
      const cellW = Math.min(480, base.width);
      const cellH = Math.round((base.height * cellW) / base.width);
      const rows = Math.ceil(shots.length / cols);
      const labelH = labels ? Math.round(cellW * 0.075) + 6 : 0;
      const W = cols * cellW + (cols + 1) * gap;
      const H = rows * (cellH + labelH) + (rows + 1) * gap;
      const c = document.createElement("canvas");
      c.width = W;
      c.height = H;
      const ctx = c.getContext("2d")!;
      ctx.imageSmoothingQuality = "high";
      ctx.fillStyle = sheetBg;
      ctx.fillRect(0, 0, W, H);
      shots.forEach((s, i) => {
        const x = gap + (i % cols) * (cellW + gap);
        const y = gap + Math.floor(i / cols) * (cellH + labelH + gap);
        ctx.drawImage(s.canvas, x, y, cellW, cellH);
        if (labels) {
          ctx.fillStyle = "#ffffff";
          ctx.font = `600 ${Math.round(cellW * 0.05)}px 'Alan Sans', Arial, sans-serif`;
          ctx.textBaseline = "middle";
          ctx.fillText(fmtClock(s.time), x + 2, y + cellH + labelH / 2);
        }
      });
      const blob = await canvasToBlob(c, MIME[fmt], q);
      setSheet((p) => {
        if (p) URL.revokeObjectURL(p.url);
        return { url: URL.createObjectURL(blob), blob, w: W, h: H };
      });
    } finally {
      setBusy(false);
    }
  };

  const handleFiles = (files: File[]) => {
    const f = files.find(isVideoFile);
    if (f) load(f);
  };
  const stepBtn = "p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800";

  return (
    <div className="space-y-4">
      <GamatoDesktopRecommended toolName="Tangkap Thumbnail" />
      <div className="grid lg:grid-cols-[1fr_340px] gap-6 items-start">
        <div className="space-y-4">
          {!meta ? (
            <Dropzone onFiles={handleFiles} accept="video/*" multiple={false} label={isLoading ? tr("Memuat video…") : tr("Drop video di sini")} sublabel={tr("MP4, WebM, MOV — diproses langsung di browser")} icon={<Upload className="w-8 h-8" />} />
          ) : (
            <>
              <GamatoPlayer ref={videoRef} src={meta.url} label={meta.file.name} onTimeUpdate={setPlayhead} />
              <div className={card}>
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1">
                    <button type="button" className={stepBtn} aria-label={tr("Mundur 1 detik")} onClick={() => seekBy(videoRef.current, -1, duration)}><ChevronsLeft className="w-4 h-4" /></button>
                    <button type="button" className={stepBtn} aria-label={tr("Mundur 1 frame")} data-testid="frame-back" onClick={() => seekBy(videoRef.current, -1 / fps, duration)}><ChevronLeft className="w-4 h-4" /></button>
                    <span className="px-2 text-xs font-mono text-slate-600 dark:text-slate-300 min-w-[78px] text-center" data-testid="playhead">{fmtClock(playhead)}</span>
                    <button type="button" className={stepBtn} aria-label={tr("Maju 1 frame")} data-testid="frame-fwd" onClick={() => seekBy(videoRef.current, 1 / fps, duration)}><ChevronRight className="w-4 h-4" /></button>
                    <button type="button" className={stepBtn} aria-label={tr("Maju 1 detik")} onClick={() => seekBy(videoRef.current, 1, duration)}><ChevronsRight className="w-4 h-4" /></button>
                  </div>
                  <Btn onClick={captureNow} disabled={busy} className="gap-2" data-testid="capture-now">{busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4" />}{tr("Tangkap frame ini")}</Btn>
                </div>
                <div className="grid grid-cols-[1fr_auto] gap-2 items-end">
                  <div>
                    <Label>{tr("Ambil otomatis (jumlah frame merata)")}</Label>
                    <input type="number" min={1} max={120} value={autoN} onChange={(e) => setAutoN(Math.max(1, Math.min(120, parseInt(e.target.value) || 1)))} aria-label={tr("Jumlah frame")} data-testid="auto-n" className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100" />
                  </div>
                  <Btn variant="secondary" onClick={captureAuto} disabled={busy} className="gap-1.5 text-xs" data-testid="capture-auto"><Wand2 className="w-3.5 h-3.5" />{tr("Ambil semua")}</Btn>
                </div>
              </div>

              <div className={card}>
                <div className="flex items-center justify-between">
                  <p className={cap}>{tr("Koleksi ({0})", shots.length)}</p>
                  {shots.length > 0 && <button type="button" className="text-xs font-semibold text-slate-500 hover:text-red-500" onClick={() => { shots.forEach((s) => URL.revokeObjectURL(s.url)); setShots([]); setSheet(null); }}>{tr("Kosongkan")}</button>}
                </div>
                {!shots.length ? (
                  <p className="text-sm text-slate-500">{tr("Belum ada frame. Geser video ke posisi yang diinginkan lalu tekan “Tangkap frame ini”, atau gunakan ambil otomatis.")}</p>
                ) : (
                  <ul className="grid grid-cols-2 sm:grid-cols-3 gap-3" data-testid="shot-list">
                    {shots.map((s) => (
                      <li key={s.id} className="rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden bg-slate-50 dark:bg-slate-800" data-testid="shot">
                        <img src={s.url} alt={tr("Frame pada {0}", fmtClock(s.time))} className="w-full aspect-video object-cover bg-black" />
                        <div className="flex items-center justify-between px-2 py-1.5">
                          <span className="text-[11px] font-mono text-slate-600 dark:text-slate-300">{fmtClock(s.time)}</span>
                          <span className="flex">
                            <button type="button" aria-label={tr("Unduh frame")} onClick={() => downloadOne(s)} className="p-1.5 text-slate-500 hover:text-indigo-600"><Download className="w-4 h-4" /></button>
                            <button type="button" aria-label={tr("Hapus frame")} onClick={() => { URL.revokeObjectURL(s.url); setShots((l) => l.filter((x) => x.id !== s.id)); setSheet(null); }} className="p-1.5 text-slate-500 hover:text-red-500"><Trash2 className="w-4 h-4" /></button>
                          </span>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              {shots.length > 0 && (
                <div className={card}>
                  <p className={cap}>{tr("Contact sheet (kolase semua frame)")}</p>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <div className="flex justify-between mb-1"><Label>{tr("Kolom")}</Label><span className="text-sm font-bold text-indigo-600 dark:text-indigo-400">{cols}</span></div>
                      <GamatoSlider min={1} max={8} step={1} value={cols} onChange={setCols} aria-label={tr("Kolom")} />
                    </div>
                    <div>
                      <div className="flex justify-between mb-1"><Label>{tr("Jarak")}</Label><span className="text-sm font-bold text-indigo-600 dark:text-indigo-400">{gap}px</span></div>
                      <GamatoSlider min={0} max={40} step={2} value={gap} onChange={setGap} aria-label={tr("Jarak")} />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-4">
                    <GamatoColorPicker value={sheetBg} onChange={setSheetBg} label={tr("Warna latar")} />
                    <GamatoCheckbox checked={labels} onChange={setLabels} label={tr("Tampilkan waktu")} />
                  </div>
                  <Btn variant="secondary" onClick={buildSheet} disabled={busy} className="gap-2" data-testid="build-sheet"><LayoutGrid className="w-4 h-4" />{tr("Buat contact sheet")}</Btn>
                  {sheet && (
                    <div className="space-y-3" data-testid="sheet-result">
                      <img src={sheet.url} alt={tr("Contact sheet")} className="w-full rounded-xl border border-slate-200 dark:border-slate-700" />
                      <Btn onClick={() => downloadBlob(sheet.blob, `${sanitizeFileName(baseName)}-sheet.${EXT[fmt]}`)} className="w-full gap-2" data-testid="download-sheet"><Download className="w-4 h-4" />{tr("Unduh contact sheet ({0}×{1} · {2})", sheet.w, sheet.h, fmtBytes(sheet.blob.size))}</Btn>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
          {(loadError || err) && <p role="alert" className="text-sm text-red-600 dark:text-red-400" data-testid="export-error">{loadError || err}</p>}
        </div>

        <div className="space-y-4 lg:sticky lg:top-24">
          {meta && (
            <div className={card}>
              <p className={cap}>{meta.file.name}</p>
              <p className="text-sm text-slate-600 dark:text-slate-300">{tr("{0}×{1} · {2}", meta.width, meta.height, formatTime(meta.duration))} · {fmtBytes(meta.file.size)}</p>
              <GamatoSelect label={tr("Format gambar")} value={fmt} onChange={(e) => setFmt(e.target.value as Fmt)}>
                <option value="png">PNG ({tr("tanpa kehilangan")})</option>
                <option value="jpeg">JPG</option>
                <option value="webp">WEBP</option>
              </GamatoSelect>
              {fmt !== "png" && (
                <div>
                  <div className="flex justify-between mb-1"><Label>{tr("Kualitas")}</Label><span className="text-sm font-bold text-indigo-600 dark:text-indigo-400">{quality}%</span></div>
                  <GamatoSlider min={40} max={100} step={1} value={quality} onChange={setQuality} aria-label={tr("Kualitas")} />
                </div>
              )}
              <GamatoSelect label={tr("Lebar maksimum")} value={String(maxW)} onChange={(e) => setMaxW(Number(e.target.value))}>
                <option value={0}>{tr("Ukuran asli")} ({meta.width}px)</option>
                {[3840, 1920, 1280, 960, 640, 480].map((w) => <option key={w} value={w}>{w}px</option>)}
              </GamatoSelect>
              <Btn onClick={downloadZip} disabled={!shots.length || busy} className="w-full gap-2" data-testid="download-zip"><FolderArchive className="w-4 h-4" />{shots.length > 1 ? tr("Unduh {0} frame (ZIP)", shots.length) : tr("Unduh frame")}</Btn>
              <button type="button" onClick={() => { reset(); }} className="w-full text-xs text-slate-500 hover:text-red-500 font-semibold">{tr("Ganti Video")}</button>
            </div>
          )}
          <ToolInfoPanel
            icon={<Camera className="w-5 h-5" />}
            label={tr("Tangkap Thumbnail")}
            desc={tr("Frame tepat, bukan tebakan")}
            points={[
              tr("Frame dibaca langsung dari data video (WebCodecs) — akurat sampai per frame, tanpa pantulan layar."),
              tr("Kumpulkan banyak frame, ambil otomatis merata, lalu unduh ZIP atau contact sheet."),
              tr("Video tidak pernah diunggah ke server — semua pemrosesan terjadi di perangkatmu."),
            ]}
          />
        </div>
      </div>
    </div>
  );
}
