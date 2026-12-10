import React from "react";
import { GamatoSelect } from "@/components/ui/GamatoSelect";
import { GamatoColorPicker } from "@/components/ui/GamatoColorPicker";
import { cn } from "@/utils/cn";
import { tr } from "@/i18n";
import type { AnimType, ElementAnim, SlideElement, SlideTransition, TableElement, TransitionType } from "./slideModel";

const chip = "h-8 px-2.5 rounded-lg border text-xs font-semibold transition-colors";
const chipOff = "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700";
const chipOn = "bg-indigo-600 border-indigo-600 text-white";

export type TableOp = "addRow" | "delRow" | "addCol" | "delCol";

/** Bilah kontekstual di bawah toolbar: transisi slide, animasi elemen terpilih, dan alat tabel. */
export const SlideContextBar: React.FC<{
  transition?: SlideTransition;
  onTransition: (t: SlideTransition) => void;
  onTransitionAll: () => void;
  selected: SlideElement | null;
  onAnim: (a: ElementAnim | null) => void;
  onTableOp: (op: TableOp) => void;
  onTablePatch: (patch: Partial<TableElement>) => void;
}> = ({ transition, onTransition, onTransitionAll, selected, onAnim, onTableOp, onTablePatch }) => {
  const anim = selected?.anim;
  const table = selected?.kind === "table" ? selected : null;
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm" role="toolbar" aria-label={tr("Transisi, animasi, dan tabel")}>
      <div className="flex items-center gap-2">
        <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">{tr("Transisi")}</span>
        <GamatoSelect compact aria-label={tr("Transisi slide")} value={transition?.type ?? "none"} onChange={(e) => onTransition({ type: e.target.value as TransitionType, duration: transition?.duration ?? 600 })} wrapperClassName="w-32">
          <option value="none">{tr("Tanpa")}</option>
          <option value="fade">{tr("Pudar")}</option>
          <option value="slideLeft">{tr("Geser dari kanan")}</option>
          <option value="slideUp">{tr("Naik dari bawah")}</option>
          <option value="push">{tr("Dorong")}</option>
          <option value="zoom">{tr("Zoom")}</option>
          <option value="wipe">{tr("Sapu")}</option>
        </GamatoSelect>
        {transition && transition.type !== "none" && (
          <>
            <GamatoSelect compact aria-label={tr("Durasi transisi")} value={String(transition.duration ?? 600)} onChange={(e) => onTransition({ ...transition, duration: parseInt(e.target.value, 10) })} wrapperClassName="w-24">
              <option value="300">0,3 s</option>
              <option value="600">0,6 s</option>
              <option value="1000">1 s</option>
              <option value="1500">1,5 s</option>
            </GamatoSelect>
            <button type="button" onClick={onTransitionAll} className={cn(chip, chipOff)}>{tr("Terapkan ke semua slide")}</button>
          </>
        )}
      </div>

      {selected && (
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">{tr("Animasi")}</span>
          <GamatoSelect compact aria-label={tr("Animasi elemen")} value={anim?.type ?? "none"} onChange={(e) => (e.target.value === "none" ? onAnim(null) : onAnim({ type: e.target.value as AnimType, trigger: anim?.trigger ?? "click", duration: anim?.duration ?? 500 }))} wrapperClassName="w-36">
            <option value="none">{tr("Tanpa")}</option>
            <option value="appear">{tr("Muncul")}</option>
            <option value="fade">{tr("Pudar")}</option>
            <option value="flyLeft">{tr("Masuk dari kiri")}</option>
            <option value="flyRight">{tr("Masuk dari kanan")}</option>
            <option value="flyUp">{tr("Masuk dari bawah")}</option>
            <option value="flyDown">{tr("Masuk dari atas")}</option>
            <option value="zoom">{tr("Zoom")}</option>
            <option value="wipe">{tr("Sapu")}</option>
          </GamatoSelect>
          {anim && anim.type !== "none" && (
            <>
              <GamatoSelect compact aria-label={tr("Pemicu animasi")} value={anim.trigger} onChange={(e) => onAnim({ ...anim, trigger: e.target.value as ElementAnim["trigger"] })} wrapperClassName="w-44">
                <option value="click">{tr("Saat diklik")}</option>
                <option value="withPrev">{tr("Bersama sebelumnya")}</option>
                <option value="afterPrev">{tr("Setelah sebelumnya")}</option>
              </GamatoSelect>
              {anim.type !== "appear" && (
                <GamatoSelect compact aria-label={tr("Durasi animasi")} value={String(anim.duration ?? 500)} onChange={(e) => onAnim({ ...anim, duration: parseInt(e.target.value, 10) })} wrapperClassName="w-24">
                  <option value="300">0,3 s</option>
                  <option value="500">0,5 s</option>
                  <option value="800">0,8 s</option>
                  <option value="1200">1,2 s</option>
                </GamatoSelect>
              )}
            </>
          )}
        </div>
      )}

      {table && (
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={tr("Alat tabel")}>
          <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">{tr("Tabel")}</span>
          {([["addRow", tr("+ Baris")], ["delRow", tr("− Baris")], ["addCol", tr("+ Kolom")], ["delCol", tr("− Kolom")]] as [TableOp, string][]).map(([op, l]) => (
            <button key={op} type="button" onClick={() => onTableOp(op)} className={cn(chip, chipOff)}>{l}</button>
          ))}
          <button type="button" aria-pressed={table.header} onClick={() => onTablePatch({ header: !table.header })} className={cn(chip, table.header ? chipOn : chipOff)}>{tr("Baris judul")}</button>
          <button type="button" aria-pressed={!!table.zebra} onClick={() => onTablePatch({ zebra: !table.zebra })} className={cn(chip, table.zebra ? chipOn : chipOff)}>{tr("Belang")}</button>
          <button type="button" onClick={() => onTablePatch({ fontSize: Math.max(10, table.fontSize - 2) })} className={cn(chip, chipOff)} aria-label={tr("Kecilkan teks tabel")}>A−</button>
          <button type="button" onClick={() => onTablePatch({ fontSize: Math.min(48, table.fontSize + 2) })} className={cn(chip, chipOff)} aria-label={tr("Besarkan teks tabel")}>A+</button>
          <GamatoColorPicker compact label={tr("Warna judul tabel")} value={table.headerBg} onChange={(hex) => onTablePatch({ headerBg: hex })} />
          <span className="text-[11px] text-slate-500 dark:text-slate-400">{tr("Klik ganda tabel untuk mengisi sel.")}</span>
        </div>
      )}
    </div>
  );
};
