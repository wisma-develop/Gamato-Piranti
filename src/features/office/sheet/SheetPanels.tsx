import React, { useRef, useState } from "react";
import { Trash2, Download, Plus } from "lucide-react";
import { GamatoSelect } from "@/components/ui/GamatoSelect";
import { cn } from "@/utils/cn";
import { tr } from "@/i18n";
import { colIndexToLabel, type EvalResult } from "./formulaEngine";
import { parseRangeLabel, rangeToLabel } from "./condFormat";
import { SheetChart, chartSvgString, chartToPngBlob, extractChartData } from "./SheetChart";
import type { CellRange, ChartDef, ChartType, CondKind, CondRule } from "./sheetModel";

const colIdx = (l: string) => l.split("").reduce((a, ch) => a * 26 + ch.charCodeAt(0) - 64, 0) - 1;
const label = (r: CellRange) => rangeToLabel(r, colIndexToLabel);
const field = "w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-sm text-slate-900 dark:text-slate-100";
const btn = "h-8 px-3 rounded-lg border text-xs font-semibold transition-colors border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40";

const KIND_LABEL: Record<CondKind, string> = {
  gt: "Lebih besar dari", gte: "Lebih besar atau sama dengan", lt: "Lebih kecil dari", lte: "Lebih kecil atau sama dengan", eq: "Sama dengan", neq: "Tidak sama dengan", between: "Di antara",
  textContains: "Teks mengandung", textBegins: "Teks diawali", empty: "Sel kosong", notEmpty: "Sel terisi", duplicate: "Nilai duplikat", top: "N nilai tertinggi", bottom: "N nilai terendah",
  aboveAvg: "Di atas rata-rata", belowAvg: "Di bawah rata-rata", colorScale: "Skala warna", dataBar: "Batang data",
};
const NEEDS_V1: CondKind[] = ["gt", "gte", "lt", "lte", "eq", "neq", "between", "textContains", "textBegins", "top", "bottom"];

const PRESETS: { name: string; style: NonNullable<CondRule["style"]> }[] = [
  { name: "Merah muda", style: { bg: "#fecaca", color: "#991b1b" } },
  { name: "Kuning", style: { bg: "#fef08a", color: "#854d0e" } },
  { name: "Hijau", style: { bg: "#bbf7d0", color: "#166534" } },
  { name: "Biru", style: { bg: "#bfdbfe", color: "#1e3a8a" } },
  { name: "Teks merah tebal", style: { color: "#dc2626", bold: true } },
];

/** Panel format bersyarat: daftar aturan + formulir tambah aturan. */
export const CondPanel: React.FC<{
  rules: CondRule[];
  selection: CellRange;
  onAdd: (r: Omit<CondRule, "id">) => void;
  onDelete: (id: string) => void;
  onClose: () => void;
}> = ({ rules, selection, onAdd, onDelete, onClose }) => {
  const [kind, setKind] = useState<CondKind>("gt");
  const [v1, setV1] = useState("");
  const [v2, setV2] = useState("");
  const [preset, setPreset] = useState(0);
  const [range, setRange] = useState("");
  const [scale3, setScale3] = useState(false);
  const [err, setErr] = useState("");
  const shown = range || label(selection);
  const isScale = kind === "colorScale", isBar = kind === "dataBar";

  const add = () => {
    const rg = parseRangeLabel(shown, colIdx);
    if (!rg) return setErr(tr("Rentang tidak valid (contoh: A1:C10)."));
    if (NEEDS_V1.includes(kind) && v1.trim() === "") return setErr(tr("Isi nilai pembanding."));
    if (kind === "between" && v2.trim() === "") return setErr(tr("Isi kedua nilai batas."));
    setErr("");
    onAdd({
      range: rg, kind, v1: v1 || undefined, v2: v2 || undefined,
      style: isScale || isBar ? undefined : PRESETS[preset].style,
      colors: isScale ? (scale3 ? { c1: "#f87171", c2: "#fde047", c3: "#4ade80" } : { c1: "#ffffff", c3: "#34d399" }) : isBar ? { c1: "#60a5fa" } : undefined,
    });
  };

  return (
    <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm space-y-3" aria-label={tr("Format bersyarat")}>
      <div className="flex items-center justify-between">
        <h3 className="font-bold text-slate-900 dark:text-slate-100 text-sm">{tr("Format bersyarat")}</h3>
        <button type="button" onClick={onClose} className={btn}>{tr("Tutup")}</button>
      </div>
      <div className="grid sm:grid-cols-[1fr_1fr_1fr] gap-3 items-end">
        <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">{tr("Rentang")}
          <input value={shown} onChange={(e) => setRange(e.target.value.toUpperCase())} className={cn(field, "mt-1 font-mono")} aria-label={tr("Rentang")} />
        </label>
        <GamatoSelect label={tr("Aturan")} value={kind} onChange={(e) => setKind(e.target.value as CondKind)}>
          {(Object.keys(KIND_LABEL) as CondKind[]).map((k) => <option key={k} value={k}>{tr(KIND_LABEL[k])}</option>)}
        </GamatoSelect>
        {NEEDS_V1.includes(kind) && (
          <div className="flex gap-2">
            <input value={v1} onChange={(e) => setV1(e.target.value)} placeholder={kind === "top" || kind === "bottom" ? "10" : tr("Nilai")} aria-label={tr("Nilai")} className={field} />
            {kind === "between" && <input value={v2} onChange={(e) => setV2(e.target.value)} placeholder={tr("sampai")} aria-label={tr("Nilai batas atas")} className={field} />}
          </div>
        )}
        {isScale && (
          <label className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300"><input type="checkbox" checked={scale3} onChange={(e) => setScale3(e.target.checked)} className="accent-indigo-600" />{tr("3 warna (merah–kuning–hijau)")}</label>
        )}
      </div>
      {!isScale && !isBar && (
        <div className="flex flex-wrap items-center gap-2" role="radiogroup" aria-label={tr("Gaya")}>
          <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">{tr("Gaya")}</span>
          {PRESETS.map((p, i) => (
            <button key={p.name} type="button" role="radio" aria-checked={preset === i} onClick={() => setPreset(i)} className={cn("h-8 px-3 rounded-lg text-xs font-bold border-2", preset === i ? "border-indigo-500" : "border-transparent")} style={{ background: p.style.bg ?? "#f1f5f9", color: p.style.color, fontWeight: p.style.bold ? 800 : 600 }}>
              {tr(p.name)}
            </button>
          ))}
        </div>
      )}
      {err && <p className="text-xs font-semibold text-red-600 dark:text-red-400" role="alert">{err}</p>}
      <button type="button" onClick={add} className={cn(btn, "bg-indigo-600 text-white border-indigo-600 hover:bg-indigo-700 inline-flex items-center gap-1.5")}><Plus className="w-3.5 h-3.5" />{tr("Tambah aturan")}</button>

      {rules.length > 0 && (
        <ul className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800 pt-1">
          {rules.map((r, i) => (
            <li key={r.id} className="flex items-center gap-3 py-2 text-sm text-slate-700 dark:text-slate-200">
              <span className="text-xs font-bold text-slate-400 w-5">{i + 1}</span>
              <span className="font-mono text-xs">{label(r.range)}</span>
              <span className="flex-1 truncate">{tr(KIND_LABEL[r.kind])}{r.v1 ? ` ${r.v1}` : ""}{r.v2 ? ` – ${r.v2}` : ""}</span>
              <span className="w-12 h-5 rounded border border-slate-200 dark:border-slate-700" style={{ background: r.style?.bg ?? (r.colors ? `linear-gradient(90deg, ${r.colors.c1}, ${r.colors.c3 ?? r.colors.c1})` : "#fff") }} aria-hidden="true" />
              <button type="button" onClick={() => onDelete(r.id)} aria-label={`${tr("Hapus aturan")} ${i + 1}`} className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-500/10"><Trash2 className="w-4 h-4" /></button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
};

const CHART_TYPES: [ChartType, string][] = [["column", "Kolom"], ["bar", "Batang"], ["line", "Garis"], ["area", "Area"], ["pie", "Pie"], ["doughnut", "Donat"], ["scatter", "Sebar"]];

/** Kartu satu grafik: pengaturan + pratinjau + unduh PNG/SVG. */
const ChartCard: React.FC<{ def: ChartDef; valueAt: (r: number, c: number) => EvalResult; onChange: (patch: Partial<ChartDef>) => void; onDelete: () => void }> = ({ def, valueAt, onChange, onDelete }) => {
  const svgRef = useRef<SVGSVGElement>(null);
  const [rangeText, setRangeText] = useState(label(def.range));
  const [bad, setBad] = useState(false);
  const data = extractChartData(def, valueAt);
  const dl = (blob: Blob, name: string) => { const u = URL.createObjectURL(blob); const a = document.createElement("a"); a.href = u; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 1000); };
  const name = (def.title || "grafik").replace(/[^\w\-]+/g, "_");
  return (
    <article className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm space-y-3">
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 items-end">
        <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">{tr("Judul grafik")}
          <input value={def.title} onChange={(e) => onChange({ title: e.target.value })} className={cn(field, "mt-1")} />
        </label>
        <GamatoSelect label={tr("Jenis")} value={def.type} onChange={(e) => onChange({ type: e.target.value as ChartType })}>
          {CHART_TYPES.map(([k, l]) => <option key={k} value={k}>{tr(l)}</option>)}
        </GamatoSelect>
        <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">{tr("Rentang data")}
          <input value={rangeText} aria-invalid={bad} onChange={(e) => { const t = e.target.value.toUpperCase(); setRangeText(t); const r = parseRangeLabel(t, colIdx); setBad(!r); if (r) onChange({ range: r }); }} className={cn(field, "mt-1 font-mono", bad && "border-red-400")} />
        </label>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs font-semibold text-slate-600 dark:text-slate-300">
          <label className="flex items-center gap-1.5"><input type="checkbox" checked={def.header} onChange={(e) => onChange({ header: e.target.checked })} className="accent-indigo-600" />{tr("Baris 1 = nama seri")}</label>
          <label className="flex items-center gap-1.5"><input type="checkbox" checked={def.labels} onChange={(e) => onChange({ labels: e.target.checked })} className="accent-indigo-600" />{tr("Kolom 1 = label")}</label>
          {(def.type === "column" || def.type === "bar" || def.type === "area") && <label className="flex items-center gap-1.5"><input type="checkbox" checked={!!def.stacked} onChange={(e) => onChange({ stacked: e.target.checked })} className="accent-indigo-600" />{tr("Bertumpuk")}</label>}
          <label className="flex items-center gap-1.5"><input type="checkbox" checked={def.legend !== false} onChange={(e) => onChange({ legend: e.target.checked })} className="accent-indigo-600" />{tr("Legenda")}</label>
        </div>
      </div>
      <div className="flex justify-center rounded-xl bg-slate-50 dark:bg-slate-800/50 p-2 overflow-x-auto">
        <SheetChart ref={svgRef} def={def} data={data} />
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={cn(btn, "inline-flex items-center gap-1.5")} onClick={async () => svgRef.current && dl(await chartToPngBlob(svgRef.current), `${name}.png`)}><Download className="w-3.5 h-3.5" />PNG</button>
        <button type="button" className={cn(btn, "inline-flex items-center gap-1.5")} onClick={() => svgRef.current && dl(new Blob([`<?xml version="1.0" encoding="UTF-8"?>\n${chartSvgString(svgRef.current)}`], { type: "image/svg+xml" }), `${name}.svg`)}><Download className="w-3.5 h-3.5" />SVG</button>
        <button type="button" className={cn(btn, "ml-auto inline-flex items-center gap-1.5 text-red-600 dark:text-red-400")} onClick={onDelete}><Trash2 className="w-3.5 h-3.5" />{tr("Hapus grafik")}</button>
      </div>
    </article>
  );
};

export const ChartPanel: React.FC<{
  charts: ChartDef[];
  valueAt: (r: number, c: number) => EvalResult;
  onAdd: (type: ChartType) => void;
  onChange: (id: string, patch: Partial<ChartDef>) => void;
  onDelete: (id: string) => void;
}> = ({ charts, valueAt, onAdd, onChange, onDelete }) => (
  <section className="space-y-3" aria-label={tr("Grafik")}>
    <div className="flex flex-wrap items-center gap-2">
      <h3 className="font-bold text-slate-900 dark:text-slate-100 text-sm mr-2">{tr("Grafik")}</h3>
      {CHART_TYPES.map(([k, l]) => (
        <button key={k} type="button" onClick={() => onAdd(k)} className={cn(btn, "inline-flex items-center gap-1.5")}><Plus className="w-3.5 h-3.5" />{tr(l)}</button>
      ))}
      <span className="text-xs text-slate-500 dark:text-slate-400">{tr("Grafik memakai sel yang sedang dipilih sebagai rentang data.")}</span>
    </div>
    {charts.map((c) => (
      <ChartCard key={c.id} def={c} valueAt={valueAt} onChange={(p) => onChange(c.id, p)} onDelete={() => onDelete(c.id)} />
    ))}
  </section>
);
