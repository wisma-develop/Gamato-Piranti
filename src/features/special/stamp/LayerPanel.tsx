import React from "react";
import {
  ArrowDown, ArrowUp, Circle, Copy, Eye, EyeOff, Image as ImageIcon, Lock, Minus, QrCode, RotateCcw, Spline, Star, Trash2, Type, Unlock, PenLine,
} from "lucide-react";
import { Input, Select, Textarea, Label } from "@/components/ui/primitives";
import { GamatoSlider } from "@/components/ui/GamatoSlider";
import { GamatoCheckbox } from "@/components/ui/GamatoCheckbox";
import { GamatoColorPicker } from "@/components/ui/GamatoColorPicker";
import { FontPicker } from "@/components/ui/FontPicker";
import type { UseCustomFontsResult } from "@/hooks/useCustomFonts";
import type { ImageLayer, InkParams, LayerType, StampDesign, StampLayer, SymbolKind } from "@/lib/stamp/model";
import { cn } from "@/utils/cn";
import { tr } from "@/i18n";

type Patch = Partial<Record<string, unknown>>;

export const SliderRow: React.FC<{ label: string; value: number; min: number; max: number; step?: number; unit?: string; onChange: (v: number) => void }> = ({ label, value, min, max, step = 1, unit = "", onChange }) => (
  <div>
    <div className="flex items-center justify-between text-xs font-semibold text-slate-600 dark:text-slate-300">
      <span>{label}</span>
      <span className="tabular-nums text-slate-500 dark:text-slate-400">{Math.round(value * 100) / 100}{unit}</span>
    </div>
    <GamatoSlider min={min} max={max} step={step} value={value} onChange={onChange} aria-label={label} />
  </div>
);

const TYPE_META: Record<LayerType, { icon: React.ReactNode; name: string }> = {
  frame: { icon: <Circle className="w-4 h-4" />, name: tr("Bingkai") },
  arc: { icon: <Spline className="w-4 h-4" />, name: tr("Teks melengkung") },
  text: { icon: <Type className="w-4 h-4" />, name: tr("Teks") },
  symbol: { icon: <Star className="w-4 h-4" />, name: tr("Simbol") },
  line: { icon: <Minus className="w-4 h-4" />, name: tr("Garis") },
  image: { icon: <ImageIcon className="w-4 h-4" />, name: tr("Gambar") },
  qr: { icon: <QrCode className="w-4 h-4" />, name: tr("Kode QR") },
};

export const SYMBOLS: { id: SymbolKind; label: string }[] = [
  { id: "star", label: tr("Bintang") }, { id: "star6", label: tr("Bintang 6") }, { id: "dot", label: tr("Titik") }, { id: "diamond", label: tr("Wajik") },
  { id: "check", label: tr("Centang") }, { id: "cross", label: tr("Silang") }, { id: "heart", label: tr("Hati") }, { id: "shield", label: tr("Perisai") },
  { id: "crown", label: tr("Mahkota") }, { id: "flower", label: tr("Bunga") }, { id: "gear", label: tr("Roda gigi") }, { id: "laurel", label: tr("Daun laurel") },
  { id: "bolt", label: tr("Petir") }, { id: "leaf", label: tr("Daun") }, { id: "phone", label: tr("Telepon") }, { id: "home", label: tr("Rumah") },
];

export const layerTitle = (l: StampLayer) => {
  if (l.type === "text" || l.type === "arc") return l.text.split("\n")[0] || TYPE_META[l.type].name;
  if (l.type === "symbol") return SYMBOLS.find((s) => s.id === l.symbol)?.label ?? TYPE_META.symbol.name;
  return TYPE_META[l.type].name;
};

const iconBtn = "inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100 disabled:opacity-30 disabled:pointer-events-none";

export const INK_MODES: { id: InkParams["mode"]; label: string }[] = [
  { id: "auto", label: tr("Otomatis (disarankan)") },
  { id: "threshold", label: tr("Hitam-putih tegas") },
  { id: "adaptive", label: tr("Foto (cahaya tidak rata)") },
  { id: "color", label: tr("Angkat tinta dari scan") },
  { id: "edges", label: tr("Garis tepi / sketsa") },
  { id: "halftone", label: tr("Titik raster (halftone)") },
  { id: "original", label: tr("Warna asli, hapus latar") },
];

/** Pengaturan mesin gambar → tinta. */
const ImageInkControls: React.FC<{ layer: ImageLayer; detected?: string; onPatch: (p: Patch) => void }> = ({ layer, detected, onPatch }) => {
  const ink = layer.ink;
  const set = (p: Partial<InkParams>) => onPatch({ ink: { ...ink, ...p } });
  const eff = ink.mode === "auto" ? detected : ink.mode;
  return (
    <div className="space-y-3 rounded-xl border border-slate-200 dark:border-slate-700 p-3">
      <Select label={tr("Mesin olah gambar")} value={ink.mode} onChange={(e) => set({ mode: e.target.value as InkParams["mode"] })}>
        {INK_MODES.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
      </Select>
      {ink.mode === "auto" && detected && (
        <p className="text-[11px] text-slate-500 dark:text-slate-400">{tr("Terdeteksi: {0}", INK_MODES.find((m) => m.id === detected)?.label ?? detected)}</p>
      )}
      {eff === "threshold" && (
        <GamatoCheckbox checked={ink.autoThreshold} onChange={(v) => set({ autoThreshold: v })} label={tr("Ambang otomatis")} />
      )}
      {((eff === "threshold" && !ink.autoThreshold) || eff === "adaptive" || eff === "edges" || eff === "color") && (
        <SliderRow label={eff === "threshold" ? tr("Ambang") : tr("Sensitivitas")} value={ink.threshold} min={1} max={254} onChange={(v) => set({ threshold: v })} />
      )}
      {eff === "halftone" && <SliderRow label={tr("Ukuran titik")} value={ink.dot} min={3} max={16} onChange={(v) => set({ dot: v })} />}
      {eff === "original" ? (
        <SliderRow label={tr("Toleransi hapus latar")} value={ink.removeBg} min={0} max={100} onChange={(v) => set({ removeBg: v })} />
      ) : (
        eff !== "color" && (
          <>
            <SliderRow label={tr("Kecerahan")} value={ink.brightness} min={-100} max={100} onChange={(v) => set({ brightness: v })} />
            <SliderRow label={tr("Kontras")} value={ink.contrast} min={-100} max={100} onChange={(v) => set({ contrast: v })} />
          </>
        )
      )}
      <SliderRow label={tr("Tebal garis")} value={ink.thickness} min={-4} max={4} unit=" px" onChange={(v) => set({ thickness: v })} />
      <SliderRow label={tr("Bersihkan bintik")} value={ink.despeckle} min={0} max={100} onChange={(v) => set({ despeckle: v })} />
      <div className="flex flex-wrap gap-x-4 gap-y-2">
        <GamatoCheckbox checked={ink.invert} onChange={(v) => set({ invert: v })} label={tr("Balik (negatif)")} />
        <GamatoCheckbox checked={ink.autoTrim} onChange={(v) => set({ autoTrim: v })} label={tr("Pangkas tepi kosong")} />
      </div>
      <details className="text-sm">
        <summary className="cursor-pointer text-xs font-semibold text-indigo-600 dark:text-indigo-400">{tr("Pangkas manual")}</summary>
        <div className="mt-2 grid grid-cols-2 gap-3">
          {[tr("Kiri"), tr("Atas"), tr("Kanan"), tr("Bawah")].map((label, i) => (
            <SliderRow key={label} label={label} unit="%" value={ink.crop[i]} min={0} max={45} onChange={(v) => set({ crop: ink.crop.map((c, j) => (j === i ? v : c)) as InkParams["crop"] })} />
          ))}
        </div>
      </details>
    </div>
  );
};

export const LayerPanel: React.FC<{
  design: StampDesign;
  selectedId: string | null;
  detectedMode?: string;
  fonts: UseCustomFontsResult;
  onSelect: (id: string | null) => void;
  onPatch: (id: string, patch: Patch) => void;
  onMove: (id: string, dir: 1 | -1) => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
}> = ({ design, selectedId, detectedMode, fonts, onSelect, onPatch, onMove, onDuplicate, onDelete }) => {
  const sel = design.layers.find((l) => l.id === selectedId) ?? null;
  const patch = (p: Patch) => sel && onPatch(sel.id, p);
  const half = Math.ceil(Math.max(design.wMm, design.hMm) / 2) + 5;

  const fontControls = (l: Extract<StampLayer, { type: "text" | "arc" }>) => (
    <>
      <FontPicker
        label={tr("Font")}
        value={l.font}
        onChange={(font) => patch({ font })}
        customFonts={fonts.customFonts}
        isFontLoading={fonts.isFontLoading}
        fontError={fonts.fontError}
        onUpload={fonts.addCustomFont}
        onRemoveCustomFont={(id) => fonts.removeCustomFont(id, (fb) => patch({ font: fb }))}
      />
      <div className="flex flex-wrap gap-x-4 gap-y-2">
        <GamatoCheckbox checked={l.bold} onChange={(v) => patch({ bold: v })} label={tr("Tebal")} />
        <GamatoCheckbox checked={l.italic} onChange={(v) => patch({ italic: v })} label={tr("Miring")} />
        <GamatoCheckbox checked={l.upper} onChange={(v) => patch({ upper: v })} label={tr("HURUF BESAR")} />
      </div>
    </>
  );

  return (
    <div className="space-y-4">
      <ul className="max-h-56 space-y-1 overflow-y-auto pr-1 [scrollbar-width:thin]" data-testid="stamp-layers" aria-label={tr("Daftar lapisan")}>
        {[...design.layers].reverse().map((l) => {
          const index = design.layers.indexOf(l);
          return (
            <li key={l.id} className={cn("flex items-center gap-1 rounded-xl border px-2 py-1", l.id === selectedId ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-500/10" : "border-slate-200 dark:border-slate-700")}>
              <button type="button" onClick={() => onSelect(l.id)} aria-pressed={l.id === selectedId} className={cn("flex min-w-0 flex-1 items-center gap-2 py-1 text-left text-sm font-medium text-slate-700 dark:text-slate-200", !l.visible && "opacity-50")}>
                <span className="shrink-0 text-slate-400">{TYPE_META[l.type].icon}</span>
                <span className="truncate">{layerTitle(l)}</span>
              </button>
              <button type="button" className={iconBtn} onClick={() => onPatch(l.id, { visible: !l.visible })} aria-label={l.visible ? tr("Sembunyikan") : tr("Tampilkan")} title={l.visible ? tr("Sembunyikan") : tr("Tampilkan")}>{l.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}</button>
              <button type="button" className={iconBtn} onClick={() => onPatch(l.id, { locked: !l.locked })} aria-label={l.locked ? tr("Buka kunci") : tr("Kunci")} title={l.locked ? tr("Buka kunci") : tr("Kunci")}>{l.locked ? <Lock className="w-3.5 h-3.5 text-amber-600" /> : <Unlock className="w-3.5 h-3.5" />}</button>
              <button type="button" className={iconBtn} onClick={() => onMove(l.id, 1)} disabled={index === design.layers.length - 1} aria-label={tr("Naikkan")} title={tr("Naikkan")}><ArrowUp className="w-3.5 h-3.5" /></button>
              <button type="button" className={iconBtn} onClick={() => onMove(l.id, -1)} disabled={index === 0} aria-label={tr("Turunkan")} title={tr("Turunkan")}><ArrowDown className="w-3.5 h-3.5" /></button>
            </li>
          );
        })}
        {!design.layers.length && <li className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-4 text-center text-sm text-slate-500">{tr("Belum ada objek. Tambahkan dari tombol di atas pratinjau.")}</li>}
      </ul>

      {!sel ? (
        <p className="text-xs text-slate-500 dark:text-slate-400"><PenLine className="mr-1 inline w-3.5 h-3.5" />{tr("Klik objek di pratinjau atau daftar untuk mengubahnya.")}</p>
      ) : (
        <div className="space-y-3 border-t border-slate-100 dark:border-slate-800 pt-3" data-testid="stamp-props">
          <div className="flex items-center justify-between gap-2">
            <Label>{TYPE_META[sel.type].name}</Label>
            <span className="flex gap-1">
              <button type="button" className={iconBtn} onClick={() => onDuplicate(sel.id)} aria-label={tr("Gandakan")} title={tr("Gandakan (Ctrl+D)")}><Copy className="w-4 h-4" /></button>
              <button type="button" className={cn(iconBtn, "hover:text-red-600")} onClick={() => onDelete(sel.id)} aria-label={tr("Hapus objek")} title={tr("Hapus objek")}><Trash2 className="w-4 h-4" /></button>
            </span>
          </div>

          {(sel.type === "text" || sel.type === "arc") && (
            <>
              <Textarea label={tr("Isi teks")} rows={sel.type === "text" ? 2 : 1} value={sel.text} maxLength={600} onChange={(e) => patch({ text: e.target.value })} />
              <p className="-mt-1 text-[11px] text-slate-500 dark:text-slate-400">{tr("Otomatis: {tanggal} {hari} {bulan} {tahun} {nomor}")}</p>
              {fontControls(sel)}
              <SliderRow label={tr("Ukuran huruf")} unit=" mm" value={sel.size} min={1} max={sel.type === "arc" ? 10 : 24} step={0.1} onChange={(v) => patch({ size: v })} />
              <SliderRow label={tr("Jarak huruf")} unit=" mm" value={sel.spacing} min={-0.5} max={4} step={0.05} onChange={(v) => patch({ spacing: v })} />
            </>
          )}
          {sel.type === "arc" && (
            <>
              <Select label={tr("Posisi")} value={sel.side} onChange={(e) => patch({ side: e.target.value })}>
                <option value="top">{tr("Lengkung atas")}</option>
                <option value="bottom">{tr("Lengkung bawah")}</option>
              </Select>
              <SliderRow label={tr("Jarak dari tepi")} unit=" mm" value={sel.inset} min={0} max={Math.min(design.wMm, design.hMm) / 2} step={0.1} onChange={(v) => patch({ inset: v })} />
              <SliderRow label={tr("Bentang maksimum")} unit="°" value={sel.spread} min={20} max={360} onChange={(v) => patch({ spread: v })} />
            </>
          )}
          {sel.type === "text" && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <Select label={tr("Perataan")} value={sel.align} onChange={(e) => patch({ align: e.target.value })}>
                  <option value="left">{tr("Rata kiri")}</option>
                  <option value="center">{tr("Tengah")}</option>
                  <option value="right">{tr("Rata kanan")}</option>
                </Select>
                <Select label={tr("Kotak")} value={sel.box} onChange={(e) => patch({ box: e.target.value })}>
                  <option value="none">{tr("Tanpa")}</option>
                  <option value="solid">{tr("Persegi")}</option>
                  <option value="rounded">{tr("Sudut bulat")}</option>
                  <option value="double">{tr("Ganda")}</option>
                </Select>
              </div>
              <SliderRow label={tr("Jarak baris")} value={sel.lineHeight} min={0.8} max={2.5} step={0.05} onChange={(v) => patch({ lineHeight: v })} />
              <SliderRow label={tr("Lebar maksimum (0 = bebas)")} unit=" mm" value={sel.maxWidth} min={0} max={design.wMm} step={0.5} onChange={(v) => patch({ maxWidth: v })} />
              {sel.box !== "none" && (
                <div className="grid grid-cols-2 gap-3">
                  <SliderRow label={tr("Jarak kotak")} unit=" mm" value={sel.boxPad} min={0} max={6} step={0.1} onChange={(v) => patch({ boxPad: v })} />
                  <SliderRow label={tr("Tebal kotak")} unit=" mm" value={sel.boxWidth} min={0.1} max={3} step={0.05} onChange={(v) => patch({ boxWidth: v })} />
                </div>
              )}
            </>
          )}
          {sel.type === "frame" && (
            <>
              <Select label={tr("Gaya garis")} value={sel.style} onChange={(e) => patch({ style: e.target.value })}>
                <option value="solid">{tr("Garis penuh")}</option>
                <option value="double">{tr("Ganda")}</option>
                <option value="dashed">{tr("Putus-putus")}</option>
                <option value="dotted">{tr("Titik-titik")}</option>
                <option value="serrated">{tr("Bergerigi")}</option>
                <option value="scallop">{tr("Bergelombang")}</option>
                <option value="rope">{tr("Tali pilin")}</option>
              </Select>
              <SliderRow label={tr("Jarak dari tepi")} unit=" mm" value={sel.inset} min={0} max={Math.min(design.wMm, design.hMm) / 2} step={0.1} onChange={(v) => patch({ inset: v })} />
              <SliderRow label={tr("Tebal garis")} unit=" mm" value={sel.width} min={0.1} max={4} step={0.05} onChange={(v) => patch({ width: v })} />
              <GamatoCheckbox checked={sel.fill} onChange={(v) => patch({ fill: v })} label={tr("Isi penuh")} />
            </>
          )}
          {sel.type === "symbol" && (
            <>
              <Select label={tr("Simbol")} value={sel.symbol} onChange={(e) => patch({ symbol: e.target.value })}>
                {SYMBOLS.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
              </Select>
              <SliderRow label={tr("Ukuran")} unit=" mm" value={sel.size} min={0.8} max={Math.max(design.wMm, design.hMm)} step={0.1} onChange={(v) => patch({ size: v })} />
              <GamatoCheckbox checked={sel.mirror} onChange={(v) => patch({ mirror: v })} label={tr("Gandakan di sisi seberang")} />
            </>
          )}
          {sel.type === "line" && (
            <>
              <SliderRow label={tr("Panjang")} unit=" mm" value={sel.length} min={1} max={design.wMm} step={0.5} onChange={(v) => patch({ length: v })} />
              <SliderRow label={tr("Tebal garis")} unit=" mm" value={sel.width} min={0.1} max={4} step={0.05} onChange={(v) => patch({ width: v })} />
              <GamatoCheckbox checked={sel.dashed} onChange={(v) => patch({ dashed: v })} label={tr("Putus-putus")} />
            </>
          )}
          {sel.type === "qr" && (
            <>
              <Input label={tr("Isi QR (tautan / teks)")} value={sel.content} maxLength={600} onChange={(e) => patch({ content: e.target.value })} />
              <SliderRow label={tr("Ukuran")} unit=" mm" value={sel.size} min={5} max={Math.max(design.wMm, design.hMm)} step={0.5} onChange={(v) => patch({ size: v })} />
            </>
          )}
          {sel.type === "image" && (
            <>
              <SliderRow label={tr("Lebar")} unit=" mm" value={sel.size} min={2} max={Math.max(design.wMm, design.hMm) * 1.5} step={0.5} onChange={(v) => patch({ size: v })} />
              <Select label={tr("Potongan")} value={sel.clip} onChange={(e) => patch({ clip: e.target.value })}>
                <option value="none">{tr("Tanpa potongan")}</option>
                <option value="circle">{tr("Lingkaran")}</option>
                <option value="square">{tr("Persegi")}</option>
              </Select>
              <ImageInkControls layer={sel} detected={detectedMode} onPatch={patch} />
            </>
          )}

          <div className="grid grid-cols-2 gap-3">
            <SliderRow label={tr("Posisi X")} unit=" mm" value={sel.x} min={-half} max={half} step={0.1} onChange={(v) => patch({ x: v })} />
            <SliderRow label={tr("Posisi Y")} unit=" mm" value={sel.y} min={-half} max={half} step={0.1} onChange={(v) => patch({ y: v })} />
          </div>
          <SliderRow label={tr("Putar objek")} unit="°" value={sel.rotation} min={-180} max={180} onChange={(v) => patch({ rotation: v })} />
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <GamatoCheckbox checked={!!sel.color} onChange={(v) => patch({ color: v ? design.color : "" })} label={tr("Warna sendiri")} />
            <GamatoCheckbox checked={!!sel.knockout} onChange={(v) => patch({ knockout: v })} label={tr("Lubangi tinta di bawahnya")} />
          </div>
          {sel.color && <GamatoColorPicker label={tr("Warna objek")} value={sel.color} onChange={(color) => patch({ color })} />}
          <button type="button" onClick={() => patch({ x: 0, y: 0, rotation: 0 })} className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 dark:text-indigo-400"><RotateCcw className="w-3 h-3" />{tr("Kembalikan ke tengah")}</button>
        </div>
      )}
    </div>
  );
};
