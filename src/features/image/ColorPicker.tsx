import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pipette, Upload, Copy, Check, Download, Plus, X } from "lucide-react";
import { Dropzone } from "@/components/ui/Dropzone";
import { ToolInfoPanel } from "@/components/ui/ToolInfoPanel";
import { Btn, Select } from "@/components/ui/primitives";
import { useImageFromFile } from "@/hooks/useImageFromFile";
import { copyToClipboard } from "@/lib/utilityHelpers";
import { downloadBlob } from "@/lib/file";
import { rgbToHsl, extractPalette, type PaletteColor } from "@/lib/color";
import { tr } from "@/i18n";

type Picked = { hex: string; r: number; g: number; b: number };

const MAX_DISPLAY_WIDTH = 1600;
const LOUPE = 11; // piksel per sisi
const toHex = (r: number, g: number, b: number) => `#${[r, g, b].map((n) => n.toString(16).padStart(2, "0")).join("")}`.toUpperCase();
const lum = (r: number, g: number, b: number) => {
  const f = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const contrast = (a: Picked, bgHex: "#FFFFFF" | "#000000") => {
  const l1 = lum(a.r, a.g, a.b);
  const l2 = bgHex === "#FFFFFF" ? 1 : 0;
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
};
const cmyk = (r: number, g: number, b: number) => {
  const k = 1 - Math.max(r, g, b) / 255;
  if (k >= 1) return [0, 0, 0, 100];
  const c = (1 - r / 255 - k) / (1 - k), m = (1 - g / 255 - k) / (1 - k), y = (1 - b / 255 - k) / (1 - k);
  return [c, m, y, k].map((v) => Math.round(v * 100));
};
const fromHex = (hex: string): Picked => ({ hex, r: parseInt(hex.slice(1, 3), 16), g: parseInt(hex.slice(3, 5), 16), b: parseInt(hex.slice(5, 7), 16) });

const Badge: React.FC<{ ok: boolean; label: string }> = ({ ok, label }) => (
  <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${ok ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300" : "bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300"}`}>{label}</span>
);

export function ColorPicker() {
  const [file, setFile] = useState<File | null>(null);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [hover, setHover] = useState<Picked | null>(null);
  const [palette, setPalette] = useState<PaletteColor[]>([]);
  const [palSize, setPalSize] = useState(8);
  const [saved, setSaved] = useState<string[]>([]);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [expFmt, setExpFmt] = useState<"css" | "json" | "tailwind">("css");
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const loupeRef = useRef<HTMLCanvasElement>(null);
  const imgDataRef = useRef<ImageData | null>(null);
  const img = useImageFromFile(file);
  const hasEyeDropper = typeof window !== "undefined" && "EyeDropper" in window;

  const handleFiles = (files: File[]) => {
    const f = files.find((x) => x.type.startsWith("image/"));
    if (f) {
      setFile(f);
      setPicked(null);
      setHover(null);
    }
  };

  useEffect(() => {
    if (!img || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const scale = Math.min(1, MAX_DISPLAY_WIDTH / Math.max(img.naturalWidth, img.naturalHeight));
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    imgDataRef.current = ctx.getImageData(0, 0, canvas.width, canvas.height);
    setPalette(extractPalette(imgDataRef.current, palSize));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [img]);

  useEffect(() => {
    if (imgDataRef.current) setPalette(extractPalette(imgDataRef.current, palSize));
  }, [palSize]);

  const locate = (e: React.PointerEvent<HTMLCanvasElement> | React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current!;
    const rect = canvas.getBoundingClientRect();
    return {
      x: Math.min(canvas.width - 1, Math.max(0, Math.floor(((e.clientX - rect.left) / rect.width) * canvas.width))),
      y: Math.min(canvas.height - 1, Math.max(0, Math.floor(((e.clientY - rect.top) / rect.height) * canvas.height))),
    };
  };
  const readAt = (x: number, y: number): Picked | null => {
    const d = imgDataRef.current;
    if (!d) return null;
    const i = (y * d.width + x) * 4;
    return { hex: toHex(d.data[i], d.data[i + 1], d.data[i + 2]), r: d.data[i], g: d.data[i + 1], b: d.data[i + 2] };
  };

  const drawLoupe = (x: number, y: number) => {
    const lc = loupeRef.current;
    const src = canvasRef.current;
    if (!lc || !src) return;
    const ctx = lc.getContext("2d")!;
    ctx.imageSmoothingEnabled = false;
    const half = (LOUPE - 1) / 2;
    ctx.clearRect(0, 0, lc.width, lc.height);
    ctx.drawImage(src, x - half, y - half, LOUPE, LOUPE, 0, 0, lc.width, lc.height);
    const cell = lc.width / LOUPE;
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2;
    ctx.strokeRect(half * cell, half * cell, cell, cell);
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 1;
    ctx.strokeRect(half * cell - 1, half * cell - 1, cell + 2, cell + 2);
  };

  const onMove = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    const { x, y } = locate(e);
    const c = readAt(x, y);
    if (c) {
      setHover(c);
      drawLoupe(x, y);
    }
  }, []);

  const onClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const { x, y } = locate(e);
    const c = readAt(x, y);
    if (c) setPicked(c);
  };

  const copy = async (text: string, key: string) => {
    if (await copyToClipboard(text)) {
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((k) => (k === key ? null : k)), 1200);
    }
  };

  const eyeDrop = async () => {
    try {
      const r = await new (window as any).EyeDropper().open();
      if (r?.sRGBHex) setPicked(fromHex(String(r.sRGBHex).toUpperCase()));
    } catch {
      /* dibatalkan pengguna */
    }
  };

  const hsl = picked ? rgbToHsl(picked.r, picked.g, picked.b) : null;
  const exportSource = useMemo(() => (saved.length ? saved : palette.map((p) => p.hex.toUpperCase())), [saved, palette]);
  const exportText = useMemo(() => {
    if (expFmt === "json") return JSON.stringify(exportSource, null, 2);
    if (expFmt === "tailwind") return `colors: {\n${exportSource.map((h, i) => `  'brand-${i + 1}': '${h}',`).join("\n")}\n}`;
    return `:root {\n${exportSource.map((h, i) => `  --color-${i + 1}: ${h};`).join("\n")}\n}`;
  }, [exportSource, expFmt]);

  const downloadPalettePng = () => {
    if (!exportSource.length) return;
    const n = exportSource.length;
    const cw = 160;
    const c = document.createElement("canvas");
    c.width = cw * Math.min(n, 6);
    c.height = 200 * Math.ceil(n / 6);
    const ctx = c.getContext("2d")!;
    exportSource.forEach((hex, i) => {
      const x = (i % 6) * cw;
      const y = Math.floor(i / 6) * 200;
      ctx.fillStyle = hex;
      ctx.fillRect(x, y, cw, 160);
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(x, y + 160, cw, 40);
      ctx.fillStyle = "#0f172a";
      ctx.font = "bold 18px monospace";
      ctx.textAlign = "center";
      ctx.fillText(hex, x + cw / 2, y + 187);
    });
    c.toBlob((b) => b && downloadBlob(b, "gamato-palet.png"), "image/png");
  };

  const cm = picked ? cmyk(picked.r, picked.g, picked.b) : null;
  const cw = picked ? contrast(picked, "#FFFFFF") : 0;
  const cb = picked ? contrast(picked, "#000000") : 0;
  const card = "bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 p-5 shadow-sm";

  return (
    <div className="grid lg:grid-cols-[1fr_340px] gap-6 items-start">
      <div className="space-y-4 min-w-0">
        {!file ? (
          <Dropzone onFiles={handleFiles} accept="image/*" multiple={false} label={tr("Drop gambar di sini")} sublabel={tr("JPG, PNG, WEBP — klik di gambar untuk ambil warna")} icon={<Upload className="w-8 h-8" />} />
        ) : (
          <div className={card + " !p-4"}>
            <canvas ref={canvasRef} data-testid="cp-canvas" onClick={onClick} onPointerMove={onMove} onPointerLeave={() => setHover(null)} className="w-full h-auto rounded-xl cursor-crosshair block" aria-label={tr("Gambar — klik untuk mengambil warna")} />
            <div className="flex flex-wrap items-center justify-between gap-2 mt-2">
              <p className="text-xs text-slate-400 dark:text-slate-500">{tr("Klik di mana saja pada gambar untuk mengambil warnanya.")}</p>
              {hover && <p className="text-xs font-mono text-slate-600 dark:text-slate-300 flex items-center gap-1.5"><span className="inline-block w-3.5 h-3.5 rounded border border-slate-300" style={{ backgroundColor: hover.hex }} />{hover.hex}</p>}
            </div>
          </div>
        )}

        {palette.length > 0 && (
          <div className={card + " space-y-3"}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm font-bold text-slate-700 dark:text-slate-200">{tr("Palet Warna Dominan")}</p>
              <div className="w-36">
                <Select aria-label={tr("Jumlah warna")} value={String(palSize)} onChange={(e) => setPalSize(Number(e.target.value))}>
                  {[4, 6, 8, 12].map((n) => (<option key={n} value={n}>{tr("{0} warna", n)}</option>))}
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-4 sm:grid-cols-6 lg:grid-cols-8 gap-2">
              {palette.map((c) => (
                <button key={c.hex} type="button" onClick={() => setPicked({ hex: c.hex.toUpperCase(), r: c.r, g: c.g, b: c.b })} className="group flex flex-col items-center gap-1.5" title={c.hex}>
                  <span className="w-full aspect-square rounded-xl border border-slate-200 dark:border-slate-700 shadow-sm block group-hover:scale-105 transition-transform" style={{ backgroundColor: c.hex }} />
                  <span className="text-[10px] font-mono text-slate-400 dark:text-slate-500">{c.hex}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {(palette.length > 0 || saved.length > 0) && (
          <div className={card + " space-y-3"}>
            <p className="text-sm font-bold text-slate-700 dark:text-slate-200">{tr("Koleksi & Ekspor")}</p>
            {saved.length > 0 ? (
              <ul className="flex flex-wrap gap-2" aria-label={tr("Warna tersimpan")}>
                {saved.map((h) => (
                  <li key={h} className="flex items-center gap-1.5 pl-1.5 pr-1 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-mono text-slate-700 dark:text-slate-200">
                    <button type="button" onClick={() => setPicked(fromHex(h))} className="flex items-center gap-1.5" title={h}><span className="w-4 h-4 rounded border border-slate-300" style={{ backgroundColor: h }} />{h}</button>
                    <button type="button" onClick={() => setSaved((s) => s.filter((x) => x !== h))} aria-label={tr("Hapus {0}", h)} className="p-0.5 text-slate-400 hover:text-red-500"><X className="w-3 h-3" /></button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-slate-400 dark:text-slate-500">{tr("Belum ada warna tersimpan — ekspor memakai palet dominan.")}</p>
            )}
            <div className="grid sm:grid-cols-[160px_1fr] gap-3 items-start">
              <Select aria-label={tr("Format ekspor")} value={expFmt} onChange={(e) => setExpFmt(e.target.value as typeof expFmt)}>
                <option value="css">CSS variables</option>
                <option value="json">JSON</option>
                <option value="tailwind">Tailwind</option>
              </Select>
              <pre className="text-xs font-mono bg-slate-50 dark:bg-slate-800 rounded-xl p-3 overflow-x-auto max-h-40 text-slate-700 dark:text-slate-200" data-testid="cp-export">{exportText}</pre>
            </div>
            <div className="flex flex-wrap gap-2">
              <Btn variant="secondary" className="text-xs py-1.5" onClick={() => copy(exportText, "export")}>{copiedKey === "export" ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}{tr("Salin")}</Btn>
              <Btn variant="secondary" className="text-xs py-1.5" onClick={downloadPalettePng}><Download className="w-3.5 h-3.5" />{tr("Unduh PNG palet")}</Btn>
            </div>
          </div>
        )}
      </div>

      <div className="space-y-4 lg:sticky lg:top-24">
        {file && (
          <div className={card + " flex items-center gap-4"}>
            <canvas ref={loupeRef} width={132} height={132} className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 shrink-0" style={{ width: 88, height: 88, imageRendering: "pixelated" }} aria-label={tr("Kaca pembesar")} />
            <div className="min-w-0">
              <p className="text-xs font-bold uppercase tracking-widest text-slate-400">{tr("Kaca pembesar")}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">{tr("Arahkan kursor ke gambar untuk melihat piksel dari dekat.")}</p>
              {hasEyeDropper && <Btn variant="secondary" className="text-xs py-1.5 mt-2" onClick={eyeDrop}><Pipette className="w-3.5 h-3.5" />{tr("Pipet layar")}</Btn>}
            </div>
          </div>
        )}
        {picked && hsl && cm ? (
          <div className={card + " space-y-3"} data-testid="cp-result">
            <div className="w-full h-24 rounded-xl border border-slate-200 dark:border-slate-700 shadow-inner" style={{ backgroundColor: picked.hex }} />
            {[
              { key: "hex", label: tr("HEX"), value: picked.hex },
              { key: "rgb", label: tr("RGB"), value: `rgb(${picked.r}, ${picked.g}, ${picked.b})` },
              { key: "hsl", label: tr("HSL"), value: `hsl(${hsl.h}, ${hsl.s}%, ${hsl.l}%)` },
              { key: "cmyk", label: "CMYK", value: `cmyk(${cm[0]}%, ${cm[1]}%, ${cm[2]}%, ${cm[3]}%)` },
            ].map((row) => (
              <button key={row.key} type="button" onClick={() => copy(row.value, row.key)} className="w-full flex items-center justify-between bg-slate-50 dark:bg-slate-800 rounded-xl px-4 py-2.5 text-sm hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors">
                <span className="text-slate-400 dark:text-slate-500 font-semibold text-xs uppercase tracking-wide">{row.label}</span>
                <span className="flex items-center gap-2 font-mono text-slate-800 dark:text-slate-100 text-xs sm:text-sm">
                  {row.value}
                  {copiedKey === row.key ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5 text-slate-400" />}
                </span>
              </button>
            ))}
            <div className="grid grid-cols-2 gap-2 text-xs">
              {([["#FFFFFF", cw, tr("di atas putih")], ["#000000", cb, tr("di atas hitam")]] as const).map(([bg, ratio, lab]) => (
                <div key={bg} className="rounded-xl border border-slate-200 dark:border-slate-700 overflow-hidden">
                  <div className="px-3 py-2 font-bold text-sm" style={{ backgroundColor: bg, color: picked.hex }}>Aa 123</div>
                  <div className="px-3 py-2 space-y-1 bg-slate-50 dark:bg-slate-800">
                    <p className="text-slate-500 dark:text-slate-400">{lab} · <b className="text-slate-800 dark:text-slate-100 tabular-nums">{ratio.toFixed(2)}:1</b></p>
                    <div className="flex gap-1 flex-wrap"><Badge ok={ratio >= 4.5} label="AA" /><Badge ok={ratio >= 7} label="AAA" /><Badge ok={ratio >= 3} label={tr("AA besar")} /></div>
                  </div>
                </div>
              ))}
            </div>
            <Btn variant="secondary" className="w-full text-xs py-2" disabled={saved.includes(picked.hex) || saved.length >= 24} onClick={() => setSaved((s) => [...s, picked.hex])}>
              <Plus className="w-3.5 h-3.5" />{saved.includes(picked.hex) ? tr("Sudah di koleksi") : tr("Simpan ke koleksi")}
            </Btn>
          </div>
        ) : (
          <div className={card + " text-sm text-slate-400 dark:text-slate-500 text-center"}>{tr("Belum ada warna dipilih.")}</div>
        )}

        {file && (
          <button type="button" onClick={() => { setFile(null); setPicked(null); setPalette([]); imgDataRef.current = null; }} className="w-full text-xs text-slate-400 hover:text-red-500 font-semibold">
            {tr("Ganti Gambar")}
          </button>
        )}

        <ToolInfoPanel
          icon={<Pipette className="w-5 h-5" />}
          label={tr("Color Picker & Palette")}
          desc={tr("Ambil warna & palet dominan dari gambar")}
          points={[
            tr("Klik gambar untuk membaca warna piksel; kaca pembesar menampilkan piksel dari dekat."),
            tr("Palet dominan 4–12 warna dihitung otomatis — klik salah satu untuk melihat detailnya."),
            tr("HEX/RGB/HSL/CMYK tinggal diklik untuk disalin, lengkap dengan cek kontras WCAG."),
            tr("Simpan warna ke koleksi lalu ekspor sebagai CSS, JSON, Tailwind, atau PNG."),
          ]}
        />
      </div>
    </div>
  );
}
