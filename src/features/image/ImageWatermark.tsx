import { safeMsg } from "@/lib/safety";
import React, { useEffect, useRef, useState } from "react";
import { GamatoDesktopRecommended } from "@/components/ui/GamatoDesktopRecommended";
import { Layers, Image as ImageIcon, Loader2, Download, Type } from "lucide-react";
import { cn } from "@/utils/cn";
import { downloadBlob } from "@/lib/file";
import { loadImageFromUrl, canvasToBlob } from "@/lib/canvas";
import { roundRect } from "@/lib/businessDocCanvas";
import { loadGamatoIcon, GAMATO_NAME, type GamatoIcon } from "@/lib/gamatoIcon";
import { Btn, Select, Label, Textarea, Input } from "@/components/ui/primitives";
import { GamatoCheckbox } from "@/components/ui/GamatoCheckbox";
import { GamatoSlider } from "@/components/ui/GamatoSlider";
import { GamatoColorPicker } from "@/components/ui/GamatoColorPicker";
import { Dropzone } from "@/components/ui/Dropzone";
import { ToolInfoPanel } from "@/components/ui/ToolInfoPanel";
import { GamatoInlineAlert } from "@/components/ui/GamatoInlineAlert";
import { useHistoryState, useDebouncedCommit } from "@/hooks/useHistoryState";
import { UndoRedoBar } from "@/components/ui/UndoRedoBar";
import { msgStarts, tr } from "@/i18n";

type Position = "top-left" | "top-center" | "top-right" | "middle-left" | "center" | "middle-right" | "bottom-left" | "bottom-center" | "bottom-right" | "tile";

const POSITIONS: { id: Position; label: string }[] = [
  { id: "top-left", label: "↖" },
  { id: "top-center", label: "↑" },
  { id: "top-right", label: "↗" },
  { id: "middle-left", label: "←" },
  { id: "center", label: "•" },
  { id: "middle-right", label: "→" },
  { id: "bottom-left", label: "↙" },
  { id: "bottom-center", label: "↓" },
  { id: "bottom-right", label: "↘" },
  { id: "tile", label: "▦" },
];

const FONT_FAMILIES = [tr("Alan Sans, sans-serif"), tr("Arial, sans-serif"), tr("Georgia, serif"), "'Times New Roman', serif", "'Courier New', monospace"];

function anchorCenter(pos: Position, cw: number, ch: number, boxW: number, boxH: number): [number, number] {
  const mx = 0.04 * cw;
  const my = 0.04 * ch;
  let x = cw / 2;
  let y = ch / 2;
  if (pos.includes("left")) x = mx + boxW / 2;
  else if (pos.includes("right")) x = cw - mx - boxW / 2;
  if (pos.includes("top")) y = my + boxH / 2;
  else if (pos.includes("bottom")) y = ch - my - boxH / 2;
  return [x, y];
}

type WatermarkConfig = {
  mode: "text" | "icon" | "logo";
  /** Mode "icon": tampilkan teks di samping ikon Gamato Piranti. */
  iconLabel: boolean;
  text: string;
  fontFamily: string;
  sizePercent: number;
  color: string;
  opacity: number;
  rotation: number;
  position: Position;
  spacing: number;
  outputFormat: "png" | "jpeg";
};

const DEFAULT_WATERMARK_CONFIG: WatermarkConfig = {
  mode: "icon",
  iconLabel: true,
  text: GAMATO_NAME,
  fontFamily: FONT_FAMILIES[0],
  sizePercent: 6,
  color: "#ffffff",
  opacity: 70,
  rotation: 0,
  position: "bottom-right",
  spacing: 14,
  outputFormat: "png",
};

export const ImageWatermark: React.FC = () => {
  const [file, setFile] = useState<File | null>(null);
  const [baseImg, setBaseImg] = useState<HTMLImageElement | null>(null);
  const [logoImg, setLogoImg] = useState<HTMLImageElement | null>(null);
  // Ikon asli Gamato Piranti (sudah dipangkas dari ruang transparan, di-cache).
  const [gIcon, setGIcon] = useState<GamatoIcon | null>(null);
  useEffect(() => {
    let alive = true;
    void loadGamatoIcon().then((i) => { if (alive) setGIcon(i); });
    return () => { alive = false; };
  }, []);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Seluruh pengaturan watermark (teks/logo, gaya, posisi) punya riwayat
  // Undo/Redo, digabung jadi satu langkah setelah jeda singkat. Nama
  // variabel & setter dipertahankan sama persis supaya JSX di bawah tidak
  // perlu diubah satu per satu.
  const wmHistory = useHistoryState<WatermarkConfig>(() => DEFAULT_WATERMARK_CONFIG);
  const wmConfig = wmHistory.state;
  const { schedule: scheduleWmCommit } = useDebouncedCommit(wmHistory.commit, 600);
  function setWmField<K extends keyof WatermarkConfig>(key: K, value: WatermarkConfig[K]) {
    wmHistory.set((prev) => ({ ...prev, [key]: value }), { commit: false });
    scheduleWmCommit();
  }
  const { mode, iconLabel, text, fontFamily, sizePercent, color, opacity, rotation, position, spacing, outputFormat } = wmConfig;
  const setMode = (v: "text" | "icon" | "logo") => setWmField("mode", v);
  const setIconLabel = (v: boolean) => setWmField("iconLabel", v);
  const setText = (v: string) => setWmField("text", v);
  const setFontFamily = (v: string) => setWmField("fontFamily", v);
  const setSizePercent = (v: number) => setWmField("sizePercent", v);
  const setColor = (v: string) => setWmField("color", v);
  const setOpacity = (v: number) => setWmField("opacity", v);
  const setRotation = (v: number) => setWmField("rotation", v);
  const setPosition = (v: Position) => setWmField("position", v);
  const setSpacing = (v: number) => setWmField("spacing", v);
  const setOutputFormat = (v: "png" | "jpeg") => setWmField("outputFormat", v);

  const [isWorking, setIsWorking] = useState(false);
  const [info, setInfo] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const addFiles = async (incoming: File[]) => {
    const f = incoming.find((x) => x.type.startsWith("image/"));
    if (!f) return;
    const url = URL.createObjectURL(f);
    const img = await loadImageFromUrl(url);
    URL.revokeObjectURL(url);
    setFile(f);
    setBaseImg(img);
    setInfo(null);
  };

  const addLogo = async (files: FileList | null) => {
    const f = files?.[0];
    if (!f) return;
    const url = URL.createObjectURL(f);
    const img = await loadImageFromUrl(url);
    URL.revokeObjectURL(url);
    setLogoImg(img);
  };

  const render = () => {
    const canvas = canvasRef.current;
    if (!canvas || !baseImg) return;
    canvas.width = baseImg.naturalWidth;
    canvas.height = baseImg.naturalHeight;
    const ctx = canvas.getContext("2d")!;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    // JPEG tidak mendukung transparansi → pratinjau memakai latar putih yang sama dengan hasil unduhan.
    if (outputFormat === "jpeg") {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    ctx.drawImage(baseImg, 0, 0);
    ctx.globalAlpha = opacity / 100;
    ctx.fillStyle = color;

    if (mode === "text" && text.trim()) {
      const size = (sizePercent / 100) * canvas.width;
      ctx.font = `bold ${size}px ${fontFamily}`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const boxW = ctx.measureText(text).width;
      const boxH = size;
      if (position === "tile") {
        const stepX = boxW + (spacing / 100) * canvas.width;
        const stepY = boxH * 2.2 + (spacing / 100) * canvas.width;
        for (let y = -stepY; y < canvas.height + stepY; y += stepY) {
          for (let x = -stepX; x < canvas.width + stepX; x += stepX) {
            ctx.save();
            ctx.translate(x, y);
            ctx.rotate((rotation * Math.PI) / 180);
            ctx.fillText(text, 0, 0);
            ctx.restore();
          }
        }
      } else {
        const [ax, ay] = anchorCenter(position, canvas.width, canvas.height, boxW, boxH);
        ctx.save();
        ctx.translate(ax, ay);
        ctx.rotate((rotation * Math.PI) / 180);
        ctx.fillText(text, 0, 0);
        ctx.restore();
      }
    } else if (mode === "icon" && gIcon) {
      const iconW = (sizePercent / 100) * canvas.width * 1.6;
      const iconH = iconW / gIcon.ratio;
      const label = iconLabel ? text.trim() || GAMATO_NAME : "";
      const fontPx = iconH * 0.36;
      ctx.font = `bold ${fontPx}px ${fontFamily}`;
      const gapX = label ? iconH * 0.26 : 0;
      const labelW = label ? ctx.measureText(label).width : 0;
      const boxW = iconW + gapX + labelW;
      const boxH = iconH;
      const draw = (cx: number, cy: number) => {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate((rotation * Math.PI) / 180);
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        ctx.drawImage(gIcon.canvas, -boxW / 2, -iconH / 2, iconW, iconH);
        if (label) {
          ctx.font = `bold ${fontPx}px ${fontFamily}`;
          ctx.textAlign = "left";
          ctx.textBaseline = "middle";
          // bayangan halus agar teks terang tetap terbaca di foto yang terang
          ctx.shadowColor = "rgba(0,0,0,0.45)";
          ctx.shadowBlur = iconH * 0.07;
          ctx.shadowOffsetY = iconH * 0.015;
          ctx.fillText(label, -boxW / 2 + iconW + gapX, iconH * 0.02);
        }
        ctx.restore();
      };
      if (position === "tile") {
        const stepX = boxW + (spacing / 100) * canvas.width;
        const stepY = boxH * 1.6 + (spacing / 100) * canvas.width;
        let row = 0;
        for (let y = -stepY; y < canvas.height + stepY; y += stepY, row++) {
          for (let x = -stepX + (row % 2 ? stepX / 2 : 0); x < canvas.width + stepX; x += stepX) draw(x, y);
        }
      } else {
        const [ax, ay] = anchorCenter(position, canvas.width, canvas.height, boxW, boxH);
        draw(ax, ay);
      }
    } else if (mode === "logo" && logoImg) {
      const boxW = (sizePercent / 100) * canvas.width * 2.5;
      const boxH = logoImg.naturalHeight * (boxW / logoImg.naturalWidth);
      const draw = (cx: number, cy: number) => {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate((rotation * Math.PI) / 180);
        // Rounded corners otomatis, walau logo yang diunggah berbentuk kotak tajam.
        const radius = Math.min(boxW, boxH) * 0.16;
        roundRect(ctx, -boxW / 2, -boxH / 2, boxW, boxH, radius);
        ctx.clip();
        ctx.drawImage(logoImg, -boxW / 2, -boxH / 2, boxW, boxH);
        ctx.restore();
      };
      if (position === "tile") {
        const stepX = boxW + (spacing / 100) * canvas.width;
        const stepY = boxH + (spacing / 100) * canvas.width;
        for (let y = -stepY; y < canvas.height + stepY; y += stepY) {
          for (let x = -stepX; x < canvas.width + stepX; x += stepX) draw(x, y);
        }
      } else {
        const [ax, ay] = anchorCenter(position, canvas.width, canvas.height, boxW, boxH);
        draw(ax, ay);
      }
    }
    ctx.globalAlpha = 1;
  };

  useEffect(() => {
    render();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [baseImg, logoImg, gIcon, iconLabel, mode, text, fontFamily, sizePercent, color, opacity, rotation, position, spacing, outputFormat]);

  const handleDownload = async () => {
    if (!canvasRef.current) return;
    setIsWorking(true);
    try {
      const mime = outputFormat === "png" ? "image/png" : "image/jpeg";
      const blob = await canvasToBlob(canvasRef.current, mime, mime === "image/jpeg" ? 0.92 : undefined);
      const base = (file?.name || "gambar").replace(/\.[^.]+$/, "");
      downloadBlob(blob, `${base}-watermark.${outputFormat === "png" ? "png" : "jpg"}`);
      setInfo(tr("Watermark berhasil ditambahkan."));
    } catch (err: any) {
      setInfo("" + (safeMsg(err) || tr("Gagal memproses gambar.")));
    } finally {
      setIsWorking(false);
    }
  };

  return (
    <div className="grid lg:grid-cols-[1fr_340px] gap-6 items-start">
      <GamatoDesktopRecommended toolName={tr("Watermark Gambar")} className="lg:col-span-full" />
      <div className="space-y-5">
        {!baseImg ? (
          <Dropzone
            onFiles={addFiles}
            accept="image/*"
            multiple={false}
            label={tr("Drop gambar di sini")}
            sublabel={tr("JPG, PNG, WEBP")}
            icon={<ImageIcon className="w-8 h-8 text-slate-400 dark:text-slate-500" />}
            isDragging={isDragging}
            setIsDragging={setIsDragging}
          />
        ) : (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3 bg-slate-50 dark:bg-slate-800 border-b border-slate-100 dark:border-slate-800">
              <p className="text-sm font-bold text-slate-700 dark:text-slate-200 truncate">{file?.name}</p>
              <button
                type="button"
                onClick={() => {
                  setFile(null);
                  setBaseImg(null);
                  setInfo(null);
                }}
                className="text-sm text-red-500 font-semibold hover:text-red-700 shrink-0"
              >
                {tr("Ganti File")}
              </button>
            </div>
            <div className="p-4 flex justify-center bg-slate-100 dark:bg-slate-950">
              <canvas ref={canvasRef} className="max-w-full max-h-[460px] rounded-lg shadow" />
            </div>
          </div>
        )}

        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 p-5 shadow-sm space-y-4">
          <div className="flex items-center justify-between -mt-1 mb-1">
            <p className="text-xs font-bold uppercase tracking-widest text-slate-400 dark:text-slate-500">{tr("Pengaturan Watermark")}</p>
            <UndoRedoBar canUndo={wmHistory.canUndo} canRedo={wmHistory.canRedo} onUndo={wmHistory.undo} onRedo={wmHistory.redo} hideLabel />
          </div>
          <div className="grid grid-cols-3 gap-2" data-testid="wm-modes">
            {([
              ["icon", tr("Ikon Gamato"), <Layers key="g" className="w-4 h-4" />],
              ["text", tr("Teks"), <Type key="t" className="w-4 h-4" />],
              ["logo", tr("Logo Sendiri"), <ImageIcon key="i" className="w-4 h-4" />],
            ] as const).map(([id, label, icon]) => (
              <button
                key={id}
                type="button"
                data-testid={`wm-mode-${id}`}
                onClick={() => setMode(id)}
                className={cn(
                  "flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-semibold border-2 transition-all",
                  mode === id ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300" : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300"
                )}
              >
                {icon}
                {label}
              </button>
            ))}
          </div>

          {mode === "icon" && (
            <div className="space-y-3">
              <div className="flex items-center gap-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 p-3">
                <img src="/gamato-piranti.png" alt="" className="w-10 h-10 object-contain" />
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-snug">{tr("Memakai ikon asli Gamato Piranti — tajam di semua ukuran, tanpa perlu mengunggah apa pun.")}</p>
              </div>
              <GamatoCheckbox checked={iconLabel} onChange={setIconLabel} label={<span className="text-sm text-slate-700 dark:text-slate-300">{tr("Tampilkan teks di samping ikon")}</span>} testId="wm-icon-label" />
              {iconLabel && (
                <>
                  <Input label={tr("Teks di samping ikon")} value={text} onChange={(e) => setText(e.target.value)} placeholder={GAMATO_NAME} data-testid="wm-icon-text" />
                  <Select label={tr("Font")} value={fontFamily} onChange={(e) => setFontFamily(e.target.value)}>
                    {FONT_FAMILIES.map((f) => (
                      <option key={f} value={f}>
                        {f.split(",")[0].replace(/'/g, "")}
                      </option>
                    ))}
                  </Select>
                  <div className="flex items-center gap-3">
                    <Label>{tr("Warna teks")}</Label>
                    <GamatoColorPicker value={color} onChange={setColor} />
                  </div>
                </>
              )}
            </div>
          )}
          {mode === "text" && (
            <>
              <Textarea label={tr("Teks Watermark")} rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder={tr("Contoh: © Namamu 2026")} />
              <Select label={tr("Font")} value={fontFamily} onChange={(e) => setFontFamily(e.target.value)}>
                {FONT_FAMILIES.map((f) => (
                  <option key={f} value={f}>
                    {f.split(",")[0].replace(/'/g, "")}
                  </option>
                ))}
              </Select>
              <div className="flex items-center gap-3">
                <Label>{tr("Warna")}</Label>
                <GamatoColorPicker value={color} onChange={setColor} />
              </div>
            </>
          )}
          {mode === "logo" && (
            <div>
              <Label>{tr("Upload Logo (PNG transparan disarankan)")}</Label>
              <input type="file" accept="image/*" onChange={(e) => addLogo(e.target.files)} className="mt-1.5 text-sm text-slate-600 dark:text-slate-300" />
            </div>
          )}

          <div>
            <div className="flex justify-between items-center mb-1.5">
              <Label>{tr("Ukuran")}</Label>
              <span className="text-sm font-bold text-indigo-600 dark:text-indigo-400">{sizePercent}%</span>
            </div>
            <GamatoSlider min={2} max={30} value={sizePercent} onChange={setSizePercent} aria-label={tr("Ukuran watermark")} />
          </div>
          <div>
            <div className="flex justify-between items-center mb-1.5">
              <Label>{tr("Opacity")}</Label>
              <span className="text-sm font-bold text-indigo-600 dark:text-indigo-400">{opacity}%</span>
            </div>
            <GamatoSlider min={5} max={100} value={opacity} onChange={setOpacity} aria-label="Opasitas" />
          </div>
          <div>
            <div className="flex justify-between items-center mb-1.5">
              <Label>{tr("Rotasi")}</Label>
              <span className="text-sm font-bold text-indigo-600 dark:text-indigo-400">{rotation}°</span>
            </div>
            <GamatoSlider min={-45} max={45} value={rotation} onChange={setRotation} aria-label={tr("Rotasi")} />
          </div>

          <div>
            <Label>{tr("Posisi")}</Label>
            <div className="grid grid-cols-5 gap-1.5 mt-1.5">
              {POSITIONS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPosition(p.id)}
                  title={p.id}
                  className={cn(
                    "h-9 rounded-lg text-base font-bold border-2 transition-all",
                    position === p.id ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300" : "border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400"
                  )}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {position === "tile" && (
            <div>
              <div className="flex justify-between items-center mb-1.5">
                <Label>{tr("Jarak antar pola")}</Label>
                <span className="text-sm font-bold text-indigo-600 dark:text-indigo-400">{spacing}%</span>
              </div>
              <GamatoSlider min={2} max={40} value={spacing} onChange={setSpacing} aria-label={tr("Jarak pola")} />
            </div>
          )}

          <Select label={tr("Format Output")} value={outputFormat} onChange={(e) => setOutputFormat(e.target.value as any)}>
            <option value="png">{tr("PNG")}</option>
            <option value="jpeg">{tr("JPEG")}</option>
          </Select>
        </div>

        {info && <GamatoInlineAlert message={info} tone={msgStarts(info, "Gagal") ? "error" : "success"} />}

        <Btn onClick={handleDownload} disabled={isWorking || !baseImg} className="w-full py-4 text-base">
          {isWorking ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              {tr("Memproses…")}
            </>
          ) : (
            <>
              <Download className="w-4 h-4" />
              {tr("Unduh Gambar")}
            </>
          )}
        </Btn>
      </div>

      <ToolInfoPanel
        icon={<Layers className="w-5 h-5" />}
        label={tr("Watermark Gambar")}
        desc={tr("Ikon Gamato, teks, atau logo")}
        points={[
          tr("Watermark teks atau logo, bisa sekali tempel atau diulang (tile) ke seluruh gambar."),
          tr("Atur ukuran, warna, opacity, rotasi, dan posisi secara real-time di preview."),
        ]}
      />
    </div>
  );
};
