import React, { useMemo } from "react";
import { isErrorValue, type EvalResult } from "./formulaEngine";
import type { ChartDef } from "./sheetModel";
import { normRange } from "./condFormat";
import { tr } from "@/i18n";

const COLORS = ["#4f46e5", "#f59e0b", "#10b981", "#ef4444", "#0ea5e9", "#8b5cf6", "#ec4899", "#84cc16"];
const W = 640, H = 340;

const toNum = (v: EvalResult): number | null => (typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" && !Number.isNaN(Number(v)) ? Number(v) : null);
const label = (v: EvalResult) => (v === null ? "" : isErrorValue(v) ? v.error : String(v));

/** Skala "bagus" untuk sumbu: kembalikan batas & langkah yang membulat. */
function niceScale(min: number, max: number, ticks = 5) {
  if (min === max) { max = min + 1; if (min === 0) max = 1; }
  const span = max - min;
  const raw = span / ticks;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const norm = raw / mag;
  const step = (norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10) * mag;
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const out: number[] = [];
  for (let v = lo; v <= hi + step / 2; v += step) out.push(Math.round(v / step) * step);
  return { lo, hi, ticks: out };
}
const fmtNum = (n: number) => (Math.abs(n) >= 1e6 ? `${+(n / 1e6).toFixed(2)}M` : Math.abs(n) >= 1e4 ? `${+(n / 1e3).toFixed(1)}k` : String(+n.toFixed(4)));

export interface ChartData { categories: string[]; series: { name: string; values: (number | null)[] }[] }

export function extractChartData(def: ChartDef, valueAt: (row: number, col: number) => EvalResult): ChartData {
  const r = normRange(def.range);
  const firstDataRow = r.r1 + (def.header ? 1 : 0);
  const firstDataCol = r.c1 + (def.labels ? 1 : 0);
  const categories: string[] = [];
  for (let row = firstDataRow; row <= r.r2; row++) categories.push(def.labels ? label(valueAt(row, r.c1)) : String(row - firstDataRow + 1));
  const series: ChartData["series"] = [];
  for (let col = firstDataCol; col <= r.c2; col++) {
    const name = def.header ? label(valueAt(r.r1, col)) : `${tr("Seri")} ${col - firstDataCol + 1}`;
    const values: (number | null)[] = [];
    for (let row = firstDataRow; row <= r.r2; row++) values.push(toNum(valueAt(row, col)));
    series.push({ name: name || `${tr("Seri")} ${series.length + 1}`, values });
  }
  return { categories, series };
}

export function chartSvgString(svg: SVGSVGElement): string {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  clone.setAttribute("width", String(W));
  clone.setAttribute("height", String(H));
  clone.style.color = "#0f172a";
  const bg = document.createElementNS("http://www.w3.org/2000/svg", "rect");
  bg.setAttribute("width", String(W)); bg.setAttribute("height", String(H)); bg.setAttribute("fill", "#ffffff");
  clone.insertBefore(bg, clone.firstChild);
  return new XMLSerializer().serializeToString(clone);
}

export async function chartToPngBlob(svg: SVGSVGElement): Promise<Blob> {
  const url = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(chartSvgString(svg));
  const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error("img")); i.src = url; });
  const c = document.createElement("canvas");
  c.width = W * 2; c.height = H * 2;
  const ctx = c.getContext("2d")!;
  ctx.scale(2, 2);
  ctx.drawImage(img, 0, 0, W, H);
  return new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("blob"))), "image/png"));
}

export const SheetChart = React.forwardRef<SVGSVGElement, { def: ChartDef; data: ChartData }>(({ def, data }, ref) => {
  const { categories, series } = data;
  const L = def.type === "bar" ? 84 : 56, R = 18, T = def.title ? 44 : 20;
  const legend = def.legend !== false && (series.length > 1 || def.type === "pie" || def.type === "doughnut");
  const B = (def.type === "pie" || def.type === "doughnut" ? 20 : 54) + (legend ? 22 : 0);
  const pw = W - L - R, ph = H - T - B;
  const n = categories.length;

  const body = useMemo(() => {
    if (!n || !series.length) return null;
    const out: React.ReactNode[] = [];
    if (def.type === "pie" || def.type === "doughnut") {
      const vals = series[0].values.map((v) => Math.max(0, v ?? 0));
      const total = vals.reduce((a, b) => a + b, 0);
      if (total <= 0) return <text x={W / 2} y={H / 2} textAnchor="middle" fill="currentColor" opacity={0.6}>{tr("Tidak ada nilai positif untuk digambar.")}</text>;
      const cx = W / 2 - (legend ? 70 : 0), cy = T + (H - T - 30) / 2, rad = Math.min(ph, pw) / 2 + 10;
      let a0 = -Math.PI / 2;
      vals.forEach((v, i) => {
        const a1 = a0 + (v / total) * Math.PI * 2;
        const large = a1 - a0 > Math.PI ? 1 : 0;
        const p = (a: number, rr: number) => `${cx + rr * Math.cos(a)} ${cy + rr * Math.sin(a)}`;
        const inner = def.type === "doughnut" ? rad * 0.55 : 0;
        const d = v / total >= 0.9999
          ? `M ${p(0, rad)} A ${rad} ${rad} 0 1 1 ${p(Math.PI, rad)} A ${rad} ${rad} 0 1 1 ${p(0, rad)} ${inner ? `M ${p(0, inner)} A ${inner} ${inner} 0 1 0 ${p(Math.PI, inner)} A ${inner} ${inner} 0 1 0 ${p(0, inner)}` : ""}`
          : `M ${p(a0, rad)} A ${rad} ${rad} 0 ${large} 1 ${p(a1, rad)} ${inner ? `L ${p(a1, inner)} A ${inner} ${inner} 0 ${large} 0 ${p(a0, inner)}` : `L ${cx} ${cy}`} Z`;
        out.push(<path key={i} d={d} fill={COLORS[i % COLORS.length]} stroke="#fff" strokeWidth={1.5} fillRule="evenodd"><title>{`${categories[i]}: ${fmtNum(v)} (${((v / total) * 100).toFixed(1)}%)`}</title></path>);
        if (v / total > 0.05) {
          const am = (a0 + a1) / 2, rr = inner ? (rad + inner) / 2 : rad * 0.65;
          out.push(<text key={`t${i}`} x={cx + rr * Math.cos(am)} y={cy + rr * Math.sin(am)} textAnchor="middle" dominantBaseline="middle" fontSize={12} fontWeight={700} fill="#fff">{`${((v / total) * 100).toFixed(0)}%`}</text>);
        }
        a0 = a1;
      });
      return <>{out}</>;
    }

    const stacked = !!def.stacked && (def.type === "column" || def.type === "bar" || def.type === "area");
    let min = 0, max = 0;
    if (stacked) {
      for (let i = 0; i < n; i++) {
        let pos = 0, neg = 0;
        series.forEach((s) => { const v = s.values[i] ?? 0; if (v >= 0) pos += v; else neg += v; });
        max = Math.max(max, pos); min = Math.min(min, neg);
      }
    } else {
      series.forEach((s) => s.values.forEach((v) => { if (v !== null) { max = Math.max(max, v); min = Math.min(min, v); } }));
    }
    if (def.type === "line" || def.type === "scatter") {
      const all = series.flatMap((s) => s.values).filter((v): v is number => v !== null);
      if (all.length) {
        const lo = Math.min(...all), hi = Math.max(...all);
        max = hi;
        min = lo >= 0 ? (lo > hi * 0.5 ? lo - (hi - lo) * 0.1 : 0) : lo;
      }
    }
    const sc = niceScale(min, max);
    const horizontal = def.type === "bar";
    const val2px = (v: number) => (horizontal ? L + ((v - sc.lo) / (sc.hi - sc.lo)) * pw : T + ph - ((v - sc.lo) / (sc.hi - sc.lo)) * ph);
    // sumbu & garis bantu
    sc.ticks.forEach((t, i) => {
      const p = val2px(t);
      out.push(horizontal
        ? <g key={`g${i}`}><line x1={p} y1={T} x2={p} y2={T + ph} stroke="currentColor" opacity={0.12} /><text x={p} y={T + ph + 16} textAnchor="middle" fontSize={11} fill="currentColor" opacity={0.7}>{fmtNum(t)}</text></g>
        : <g key={`g${i}`}><line x1={L} y1={p} x2={L + pw} y2={p} stroke="currentColor" opacity={0.12} /><text x={L - 8} y={p} textAnchor="end" dominantBaseline="middle" fontSize={11} fill="currentColor" opacity={0.7}>{fmtNum(t)}</text></g>);
    });
    const band = (horizontal ? ph : pw) / n;
    const catPos = (i: number) => (horizontal ? T + band * i + band / 2 : L + band * i + band / 2);
    const skip = Math.ceil(n / Math.max(2, Math.floor((horizontal ? ph / 18 : pw / 56))));
    categories.forEach((c, i) => {
      if (i % skip) return;
      const txt = c.length > 12 ? c.slice(0, 11) + "…" : c;
      out.push(horizontal
        ? <text key={`c${i}`} x={L - 8} y={catPos(i)} textAnchor="end" dominantBaseline="middle" fontSize={11} fill="currentColor" opacity={0.8}>{txt}</text>
        : <text key={`c${i}`} x={catPos(i)} y={T + ph + 16} textAnchor="middle" fontSize={11} fill="currentColor" opacity={0.8}>{txt}</text>);
    });
    out.push(horizontal ? <line key="ax" x1={val2px(0)} y1={T} x2={val2px(0)} y2={T + ph} stroke="currentColor" opacity={0.4} /> : <line key="ax" x1={L} y1={val2px(0)} x2={L + pw} y2={val2px(0)} stroke="currentColor" opacity={0.4} />);

    if (def.type === "column" || def.type === "bar") {
      const k = series.length;
      const inner = stacked ? band * 0.62 : (band * 0.7) / k;
      series.forEach((s, si) => {
        s.values.forEach((v, i) => {
          if (v === null) return;
          let a: number, b: number;
          if (stacked) {
            let base = 0;
            for (let q = 0; q < si; q++) { const pv = series[q].values[i] ?? 0; if ((pv >= 0) === (v >= 0)) base += pv; }
            a = base; b = base + v;
          } else { a = 0; b = v; }
          const off = stacked ? -inner / 2 : -((band * 0.7) / 2) + si * inner;
          const x1 = val2px(a), x2 = val2px(b);
          const rect = horizontal
            ? { x: Math.min(x1, x2), y: catPos(i) + off, width: Math.abs(x2 - x1), height: inner }
            : { x: catPos(i) + off, y: Math.min(x1, x2), width: inner, height: Math.abs(x2 - x1) };
          out.push(<rect key={`r${si}-${i}`} {...rect} rx={2} fill={COLORS[si % COLORS.length]}><title>{`${s.name} — ${categories[i]}: ${fmtNum(v)}`}</title></rect>);
        });
      });
    } else if (def.type === "line" || def.type === "area" || def.type === "scatter") {
      series.forEach((s, si) => {
        const color = COLORS[si % COLORS.length];
        const pts = s.values.map((v, i) => (v === null ? null : { x: catPos(i), y: val2px(v), v, i }));
        if (def.type === "area") {
          const run = pts.filter(Boolean) as { x: number; y: number }[];
          if (run.length) out.push(<polygon key={`a${si}`} points={`${run[0].x},${val2px(0)} ${run.map((p) => `${p.x},${p.y}`).join(" ")} ${run[run.length - 1].x},${val2px(0)}`} fill={color} opacity={0.25} />);
        }
        if (def.type !== "scatter") {
          let d = "";
          pts.forEach((p) => { if (!p) return; d += `${d ? "L" : "M"}${p.x} ${p.y} `; });
          out.push(<path key={`l${si}`} d={d} fill="none" stroke={color} strokeWidth={2.5} strokeLinejoin="round" />);
        }
        pts.forEach((p) => p && out.push(<circle key={`p${si}-${p.i}`} cx={p.x} cy={p.y} r={def.type === "scatter" ? 5 : 3.5} fill={color} stroke="#fff" strokeWidth={1}><title>{`${s.name} — ${categories[p.i]}: ${fmtNum(p.v)}`}</title></circle>));
      });
    }
    return <>{out}</>;
  }, [def, data, n, series, categories, L, T, pw, ph, legend]);

  return (
    <svg ref={ref} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={def.title || tr("Grafik")} className="w-full h-auto text-slate-800 dark:text-slate-100" style={{ maxWidth: W }}>
      {def.title && <text x={W / 2} y={24} textAnchor="middle" fontSize={16} fontWeight={700} fill="currentColor">{def.title}</text>}
      {body ?? <text x={W / 2} y={H / 2} textAnchor="middle" fill="currentColor" opacity={0.6} fontSize={13}>{tr("Pilih rentang data yang berisi angka.")}</text>}
      {legend && (
        <g>
          {(def.type === "pie" || def.type === "doughnut" ? categories : series.map((s) => s.name)).slice(0, 8).map((name, i) => {
            const per = 640 / Math.min(8, (def.type === "pie" || def.type === "doughnut" ? categories : series).length);
            return (
              <g key={i} transform={`translate(${16 + i * per}, ${H - 14})`}>
                <rect width={11} height={11} y={-10} rx={2} fill={COLORS[i % COLORS.length]} />
                <text x={16} fontSize={11} fill="currentColor" opacity={0.85}>{name.length > 14 ? name.slice(0, 13) + "…" : name}</text>
              </g>
            );
          })}
        </g>
      )}
    </svg>
  );
});
SheetChart.displayName = "SheetChart";
