import React, { useRef, useState } from "react";
import { Copy, History, Trash2 } from "lucide-react";
import { cn } from "@/utils/cn";
import { usePersistentState } from "@/hooks/usePersistentState";
import { CalcError, evaluate, formatResult, type AngleMode, type CalcErrCode } from "@/lib/sciCalc";
import { copyToClipboard } from "@/lib/utilityHelpers";
import { tr } from "@/i18n";

interface Hist { id: number; expr: string; result: string }
const ERR: Record<CalcErrCode, () => string> = {
  empty: () => tr("Tulis ekspresi dulu."), char: () => tr("Karakter tidak dikenali."), syntax: () => tr("Bentuk ekspresi tidak valid."), paren: () => tr("Kurung tidak seimbang."),
  div0: () => tr("Tidak bisa dibagi nol."), domain: () => tr("Di luar domain fungsi (mis. √ atau ln bilangan negatif)."), unknownFn: () => tr("Fungsi atau nama tidak dikenal."), overflow: () => tr("Hasil terlalu besar."),
};

const ROWS: { t: string; ins: string; aria?: string; v?: "fn" | "num" | "op" | "eq" }[][] = [
  [{ t: "sin", ins: "sin(", v: "fn" }, { t: "cos", ins: "cos(", v: "fn" }, { t: "tan", ins: "tan(", v: "fn" }, { t: "ln", ins: "ln(", v: "fn" }, { t: "log", ins: "log(", v: "fn" }],
  [{ t: "sin⁻¹", ins: "asin(", aria: "arcsin", v: "fn" }, { t: "cos⁻¹", ins: "acos(", aria: "arccos", v: "fn" }, { t: "tan⁻¹", ins: "atan(", aria: "arctan", v: "fn" }, { t: "eˣ", ins: "exp(", v: "fn" }, { t: "√", ins: "sqrt(", aria: "akar", v: "fn" }],
  [{ t: "xʸ", ins: "^", aria: "pangkat", v: "op" }, { t: "x²", ins: "^2", v: "op" }, { t: "n!", ins: "!", aria: "faktorial", v: "op" }, { t: "π", ins: "π", v: "fn" }, { t: "e", ins: "e", v: "fn" }],
  [{ t: "(", ins: "(", v: "op" }, { t: ")", ins: ")", v: "op" }, { t: "mod", ins: " mod ", v: "op" }, { t: "%", ins: "%", v: "op" }, { t: "Ans", ins: "ans", v: "fn" }],
  [{ t: "7", ins: "7", v: "num" }, { t: "8", ins: "8", v: "num" }, { t: "9", ins: "9", v: "num" }, { t: "÷", ins: "÷", v: "op" }, { t: "⌫", ins: "", aria: "hapus", v: "op" }],
  [{ t: "4", ins: "4", v: "num" }, { t: "5", ins: "5", v: "num" }, { t: "6", ins: "6", v: "num" }, { t: "×", ins: "×", v: "op" }, { t: "C", ins: "", aria: "bersihkan", v: "op" }],
  [{ t: "1", ins: "1", v: "num" }, { t: "2", ins: "2", v: "num" }, { t: "3", ins: "3", v: "num" }, { t: "−", ins: "−", v: "op" }, { t: "=", ins: "", aria: "hitung", v: "eq" }],
  [{ t: "0", ins: "0", v: "num" }, { t: ".", ins: ".", v: "num" }, { t: "EXP", ins: "e", aria: "eksponen", v: "op" }, { t: "+", ins: "+", v: "op" }, { t: ",", ins: ",", aria: "koma pemisah argumen", v: "op" }],
];

export const CalcScientific: React.FC = () => {
  const [expr, setExpr] = useState("");
  const [angle, setAngle] = usePersistentState<AngleMode>("gp-calc-angle-v1", "deg");
  const [result, setResult] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const [ans, setAns] = useState(0);
  const [hist, setHist] = usePersistentState<Hist[]>("gp-calc-sci-history-v1", []);
  const [msg, setMsg] = useState("");
  const ref = useRef<HTMLInputElement>(null);

  const insert = (s: string) => {
    const el = ref.current;
    const a = el?.selectionStart ?? expr.length, b = el?.selectionEnd ?? expr.length;
    const v = expr.slice(0, a) + s + expr.slice(b);
    setExpr(v); setResult(null); setErr("");
    requestAnimationFrame(() => { el?.focus(); const p = a + s.length; el?.setSelectionRange(p, p); });
  };
  const backspace = () => {
    const el = ref.current;
    const a = el?.selectionStart ?? expr.length, b = el?.selectionEnd ?? expr.length;
    const [from, to] = a !== b ? [a, b] : [Math.max(0, a - 1), a];
    setExpr(expr.slice(0, from) + expr.slice(to)); setResult(null); setErr("");
    requestAnimationFrame(() => { el?.focus(); el?.setSelectionRange(from, from); });
  };
  const calc = () => {
    try {
      const v = evaluate(expr, angle, ans);
      const r = formatResult(v);
      setResult(r); setErr(""); setAns(v);
      setHist((h) => [{ id: Date.now() + Math.random(), expr: expr.trim(), result: r }, ...h].slice(0, 30));
    } catch (e) { setResult(null); setErr(e instanceof CalcError ? ERR[e.code]() + (e.code === "unknownFn" && e.detail ? ` (${e.detail})` : "") : tr("Gagal menghitung.")); }
  };

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(300px,420px)_minmax(0,1fr)]">
      <div className="space-y-3">
        <div className="rounded-2xl bg-slate-900 p-4">
          <label htmlFor="sci-expr" className="sr-only">{tr("Ekspresi")}</label>
          <input id="sci-expr" ref={ref} value={expr} onChange={(e) => { setExpr(e.target.value); setResult(null); setErr(""); }} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); calc(); } }}
            placeholder="sin(30) + 2π × 3!" spellCheck={false} autoComplete="off" inputMode="text" data-testid="sci-input"
            className="w-full bg-transparent text-right font-mono text-xl text-white placeholder:text-slate-500 focus:outline-none" />
          <p className="mt-2 min-h-[2rem] text-right text-3xl font-bold tabular-nums text-emerald-300" role="status" aria-live="polite" data-testid="sci-result">{result ?? "\u00A0"}</p>
          {err && <p role="alert" className="text-right text-xs font-semibold text-rose-300" data-testid="sci-error">{err}</p>}
        </div>
        <div className="flex items-center gap-2" role="group" aria-label={tr("Satuan sudut")}>
          {(["deg", "rad"] as AngleMode[]).map((m) => <button key={m} type="button" aria-pressed={angle === m} onClick={() => setAngle(m)} data-testid={`angle-${m}`} className={cn("rounded-full border px-3 py-1.5 text-xs font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40", angle === m ? "border-indigo-500 bg-indigo-600 text-white" : "border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200")}>{m === "deg" ? tr("Derajat") : tr("Radian")}</button>)}
          <span className="text-xs text-slate-600 dark:text-slate-300" data-testid="sci-ans">Ans = {formatResult(ans)}</span>
        </div>
        <div className="grid grid-cols-5 gap-2" role="group" aria-label={tr("Tombol kalkulator ilmiah")}>
          {ROWS.flat().map((k) => (
            <button key={k.t + k.ins} type="button" aria-label={k.aria ?? k.t} data-key={k.t}
              onClick={() => (k.t === "=" ? calc() : k.t === "C" ? (setExpr(""), setResult(null), setErr("")) : k.t === "⌫" ? backspace() : insert(k.ins))}
              className={cn("h-11 rounded-xl text-sm font-semibold transition-all active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/50",
                k.v === "num" && "bg-slate-100 text-slate-800 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700",
                k.v === "fn" && "bg-violet-100 text-violet-800 hover:bg-violet-200 dark:bg-violet-500/15 dark:text-violet-200",
                k.v === "op" && "bg-indigo-100 text-indigo-800 hover:bg-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-200",
                k.v === "eq" && "bg-indigo-600 text-white hover:bg-indigo-700")}>{k.t}</button>
          ))}
        </div>
        <p className="text-xs text-slate-600 dark:text-slate-300">{tr("Ketik langsung atau pakai tombol. Mendukung kurung, 2π, 3(4+5), 200+10% (= 220), pow(2,10), root(3,27), logb(2,8), min/max.")}</p>
      </div>
      <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900" aria-label={tr("Riwayat")}>
        <div className="mb-2 flex items-center justify-between"><h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-slate-600 dark:text-slate-300"><History className="h-3.5 w-3.5" />{tr("Riwayat")}</h3>
          <button type="button" onClick={() => setHist([])} disabled={!hist.length} className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-900 disabled:opacity-40 dark:text-slate-300 dark:hover:text-white"><Trash2 className="h-3.5 w-3.5" />{tr("Hapus")}</button></div>
        {hist.length === 0 ? <p className="text-xs text-slate-600 dark:text-slate-300">{tr("Perhitungan yang selesai muncul di sini.")}</p> : (
          <ul className="max-h-80 space-y-1 overflow-auto" data-testid="sci-history">
            {hist.map((h) => (
              <li key={h.id} className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-slate-50 dark:hover:bg-slate-800">
                <button type="button" onClick={() => { setExpr(h.expr); setResult(h.result); setErr(""); }} className="min-w-0 flex-1 text-right focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40" aria-label={tr("Muat ulang {0}", h.expr)}>
                  <span className="block truncate font-mono text-xs text-slate-600 dark:text-slate-300">{h.expr}</span><span className="block truncate text-base font-bold tabular-nums text-slate-900 dark:text-white">= {h.result}</span>
                </button>
                <button type="button" onClick={async () => setMsg((await copyToClipboard(h.result)) ? tr("Disalin!") : tr("Gagal menyalin."))} aria-label={tr("Salin {0}", h.result)} className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-700"><Copy className="h-3.5 w-3.5" /></button>
              </li>
            ))}
          </ul>
        )}
        {msg && <p role="status" className="mt-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300">{msg}</p>}
      </section>
    </div>
  );
};
