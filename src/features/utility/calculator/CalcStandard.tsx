import React, { useCallback, useEffect, useRef, useState } from "react";
import { Copy, Delete, History, Trash2 } from "lucide-react";
import { cn } from "@/utils/cn";
import { usePersistentState } from "@/hooks/usePersistentState";
import { formatResult } from "@/lib/sciCalc";
import { copyToClipboard } from "@/lib/utilityHelpers";
import { tr } from "@/i18n";

type Op = "+" | "-" | "×" | "÷";
type KeyVariant = "num" | "op" | "action" | "equals" | "mem";
interface HistItem { id: number; expr: string; result: string }

function compute(a: number, b: number, op: Op): number {
  switch (op) {
    case "+": return a + b;
    case "-": return a - b;
    case "×": return a * b;
    case "÷": return b === 0 ? NaN : a / b;
  }
}
const fmt = (n: number): string => (Number.isFinite(n) ? formatResult(n) : tr("Error"));
const num = (s: string): number => parseFloat(s);

export const CalcStandard: React.FC = () => {
  const [display, setDisplay] = useState("0");
  const [expr, setExpr] = useState("");
  const [stored, setStored] = useState<number | null>(null);
  const [pendingOp, setPendingOp] = useState<Op | null>(null);
  const [waitingNext, setWaitingNext] = useState(false);
  const [last, setLast] = useState<{ op: Op; b: number } | null>(null); // untuk "=" berulang
  const [memory, setMemory] = usePersistentState<number>("gp-calc-memory-v1", 0);
  const [hist, setHist] = usePersistentState<HistItem[]>("gp-calc-history-v1", []);
  const [msg, setMsg] = useState("");
  const isErr = display === tr("Error");

  const pushHist = useCallback((e: string, r: string) => setHist((h) => [{ id: Date.now() + Math.random(), expr: e, result: r }, ...h].slice(0, 30)), [setHist]);

  const inputDigit = (d: string) => {
    if (isErr) { setDisplay(d === "." ? "0." : d); setWaitingNext(false); setExpr(""); setStored(null); setPendingOp(null); return; }
    if (waitingNext || display === "0") {
      if (d === "." && !waitingNext && display === "0") { setDisplay("0."); return; }
      setDisplay(d === "." ? "0." : d);
      setWaitingNext(false);
      return;
    }
    if (d === "." && display.includes(".")) return;
    if (display.replace("-", "").replace(".", "").length >= 15) return;
    setDisplay(display + d);
  };

  const clearAll = () => { setDisplay("0"); setExpr(""); setStored(null); setPendingOp(null); setWaitingNext(false); setLast(null); };
  const clearEntry = () => { setDisplay("0"); setWaitingNext(false); };
  const backspace = () => {
    if (waitingNext || isErr) return;
    setDisplay((d) => (d.length <= 1 || (d.length === 2 && d.startsWith("-")) ? "0" : d.slice(0, -1)));
  };
  const toggleSign = () => setDisplay((d) => (isErr || d === "0" ? d : d.startsWith("-") ? d.slice(1) : `-${d}`));

  /** Persen seperti kalkulator kantor: a + b% → b% dari a; a × b% → b/100. */
  const percent = () => {
    if (isErr) return;
    const cur = num(display);
    let v: number;
    if (pendingOp && stored !== null && (pendingOp === "+" || pendingOp === "-")) v = (stored * cur) / 100;
    else v = cur / 100;
    setDisplay(fmt(v)); setWaitingNext(false);
  };

  const unary = (kind: "sqrt" | "sq" | "inv") => {
    if (isErr) return;
    const cur = num(display);
    const v = kind === "sqrt" ? (cur < 0 ? NaN : Math.sqrt(cur)) : kind === "sq" ? cur * cur : cur === 0 ? NaN : 1 / cur;
    const label = kind === "sqrt" ? `√(${fmt(cur)})` : kind === "sq" ? `sqr(${fmt(cur)})` : `1/(${fmt(cur)})`;
    setExpr(label); setDisplay(fmt(v)); setWaitingNext(true);
    if (Number.isFinite(v)) pushHist(label, fmt(v));
  };

  const applyOp = (op: Op) => {
    if (isErr) return;
    const current = num(display);
    if (pendingOp && !waitingNext && stored !== null) {
      const result = compute(stored, current, pendingOp);
      setStored(result);
      setDisplay(fmt(result));
      setExpr(`${fmt(result)} ${op}`);
      if (!Number.isFinite(result)) { setPendingOp(null); setStored(null); setWaitingNext(true); return; }
    } else {
      setStored(current);
      setExpr(`${fmt(current)} ${op}`);
    }
    setPendingOp(op);
    setWaitingNext(true);
    setLast(null);
  };

  const equals = () => {
    if (isErr) return;
    const current = num(display);
    if (pendingOp !== null && stored !== null) {
      const result = compute(stored, current, pendingOp);
      const e = `${fmt(stored)} ${pendingOp} ${fmt(current)} =`;
      setExpr(e);
      setDisplay(fmt(result));
      if (Number.isFinite(result)) { pushHist(e.replace(" =", ""), fmt(result)); setLast({ op: pendingOp, b: current }); }
      setStored(null); setPendingOp(null); setWaitingNext(true);
    } else if (last) {
      const result = compute(current, last.b, last.op);
      const e = `${fmt(current)} ${last.op} ${fmt(last.b)} =`;
      setExpr(e); setDisplay(fmt(result)); setWaitingNext(true);
      if (Number.isFinite(result)) pushHist(e.replace(" =", ""), fmt(result));
    }
  };

  const mem = (k: "mc" | "mr" | "mplus" | "mminus") => {
    if (k === "mc") setMemory(0);
    else if (k === "mr") { setDisplay(fmt(memory)); setWaitingNext(false); }
    else if (!isErr) setMemory((m) => Number((m + (k === "mplus" ? 1 : -1) * num(display)).toPrecision(15)));
    if (k !== "mr") setWaitingNext(true);
  };

  // Keyboard (hanya saat fokus tidak di kolom isian)
  const apiRef = useRef({ inputDigit, applyOp, equals, backspace, clearAll, clearEntry, percent });
  apiRef.current = { inputDigit, applyOp, equals, backspace, clearAll, clearEntry, percent };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const a = apiRef.current;
      const k = e.key;
      if (/^[0-9]$/.test(k)) a.inputDigit(k);
      else if (k === "." || k === ",") a.inputDigit(".");
      else if (k === "+") a.applyOp("+");
      else if (k === "-") a.applyOp("-");
      else if (k === "*" || k === "x" || k === "X") a.applyOp("×");
      else if (k === "/") a.applyOp("÷");
      else if (k === "%") a.percent();
      else if (k === "=" || (k === "Enter" && t?.tagName !== "BUTTON")) a.equals();
      else if (k === "Backspace") a.backspace();
      else if (k === "Escape") a.clearAll();
      else if (k === "Delete") a.clearEntry();
      else return;
      e.preventDefault();
      // Tahap capture + stopPropagation: tombol "/" = bagi di kalkulator, bukan pintasan pencarian global (Ctrl+K tetap bisa).
      e.stopPropagation();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  const KEYS: { label: string; aria: string; k: string; onClick: () => void; variant: KeyVariant }[] = [
    { label: "MC", aria: tr("Hapus memori"), k: "mc", onClick: () => mem("mc"), variant: "mem" },
    { label: "MR", aria: tr("Panggil memori"), k: "mr", onClick: () => mem("mr"), variant: "mem" },
    { label: "M+", aria: tr("Tambah ke memori"), k: "m+", onClick: () => mem("mplus"), variant: "mem" },
    { label: "M−", aria: tr("Kurangi dari memori"), k: "m-", onClick: () => mem("mminus"), variant: "mem" },
    { label: "%", aria: tr("Persen"), k: "%", onClick: percent, variant: "action" },
    { label: "CE", aria: tr("Hapus isian"), k: "ce", onClick: clearEntry, variant: "action" },
    { label: tr("C"), aria: tr("Hapus semua"), k: "c", onClick: clearAll, variant: "action" },
    { label: "⌫", aria: tr("Hapus satu angka"), k: "bs", onClick: backspace, variant: "action" },
    { label: "1/x", aria: tr("Kebalikan"), k: "inv", onClick: () => unary("inv"), variant: "action" },
    { label: "x²", aria: tr("Kuadrat"), k: "sq", onClick: () => unary("sq"), variant: "action" },
    { label: "√", aria: tr("Akar kuadrat"), k: "sqrt", onClick: () => unary("sqrt"), variant: "action" },
    { label: "÷", aria: tr("Bagi"), k: "/", onClick: () => applyOp("÷"), variant: "op" },
    { label: "7", aria: "7", k: "7", onClick: () => inputDigit("7"), variant: "num" },
    { label: "8", aria: "8", k: "8", onClick: () => inputDigit("8"), variant: "num" },
    { label: "9", aria: "9", k: "9", onClick: () => inputDigit("9"), variant: "num" },
    { label: "×", aria: tr("Kali"), k: "*", onClick: () => applyOp("×"), variant: "op" },
    { label: "4", aria: "4", k: "4", onClick: () => inputDigit("4"), variant: "num" },
    { label: "5", aria: "5", k: "5", onClick: () => inputDigit("5"), variant: "num" },
    { label: "6", aria: "6", k: "6", onClick: () => inputDigit("6"), variant: "num" },
    { label: "−", aria: tr("Kurang"), k: "-", onClick: () => applyOp("-"), variant: "op" },
    { label: "1", aria: "1", k: "1", onClick: () => inputDigit("1"), variant: "num" },
    { label: "2", aria: "2", k: "2", onClick: () => inputDigit("2"), variant: "num" },
    { label: "3", aria: "3", k: "3", onClick: () => inputDigit("3"), variant: "num" },
    { label: "+", aria: tr("Tambah"), k: "+", onClick: () => applyOp("+"), variant: "op" },
    { label: "±", aria: tr("Ganti tanda"), k: "neg", onClick: toggleSign, variant: "action" },
    { label: "0", aria: "0", k: "0", onClick: () => inputDigit("0"), variant: "num" },
    { label: ".", aria: tr("Desimal"), k: ".", onClick: () => inputDigit("."), variant: "num" },
    { label: "=", aria: tr("Sama dengan"), k: "=", onClick: equals, variant: "equals" },
  ];

  return (
    <div className="grid items-start gap-5 md:grid-cols-[minmax(260px,320px)_minmax(0,1fr)] md:justify-center">
      <div className="w-full max-w-xs space-y-3 justify-self-center">
        <div className="bg-slate-900 rounded-2xl px-5 py-4 text-right space-y-1" data-testid="calc-screen">
          <p className="text-xs text-slate-400 h-4 truncate" data-testid="calc-expr">{expr || "\u00A0"}</p>
          <p className="text-3xl font-bold text-white truncate tabular-nums" role="status" aria-live="polite" data-testid="calc-display">{display}</p>
          <p className="h-4 text-xs text-slate-400" data-testid="calc-mem">{memory !== 0 ? `M = ${fmt(memory)}` : "\u00A0"}</p>
        </div>
        <div className="grid grid-cols-4 gap-2" role="group" aria-label={tr("Tombol kalkulator")}>
          {KEYS.map((k) => (
            <button
              key={k.k}
              type="button"
              onClick={k.onClick}
              aria-label={k.aria}
              data-key={k.k}
              className={cn(
                "h-12 rounded-xl text-base font-semibold transition-all active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/50",
                k.variant === "num" && "bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-200 dark:hover:bg-slate-700",
                k.variant === "op" && "bg-indigo-100 dark:bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-200 dark:hover:bg-indigo-500/25",
                k.variant === "action" && "bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-300 dark:hover:bg-slate-600",
                k.variant === "mem" && "bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800",
                k.variant === "equals" && "bg-indigo-600 text-white hover:bg-indigo-700",
              )}
            >
              {k.k === "bs" ? <Delete className="mx-auto h-4 w-4" /> : k.label}
            </button>
          ))}
        </div>
        <p className="text-xs text-slate-600 dark:text-slate-300">{tr("Bisa diketik lewat papan ketik: angka, + − * /, Enter, Backspace, Esc.")}</p>
      </div>

      <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900" aria-label={tr("Riwayat")}>
        <div className="mb-2 flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-slate-600 dark:text-slate-300"><History className="h-3.5 w-3.5" />{tr("Riwayat")}</h3>
          <button type="button" onClick={() => setHist([])} disabled={!hist.length} className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-900 disabled:opacity-40 dark:text-slate-300 dark:hover:text-white"><Trash2 className="h-3.5 w-3.5" />{tr("Hapus")}</button>
        </div>
        {hist.length === 0 ? <p className="text-xs text-slate-600 dark:text-slate-300">{tr("Perhitungan yang selesai muncul di sini.")}</p> : (
          <ul className="max-h-72 space-y-1 overflow-auto" data-testid="calc-history">
            {hist.map((h) => (
              <li key={h.id} className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-slate-50 dark:hover:bg-slate-800">
                <button type="button" onClick={() => { setDisplay(h.result); setWaitingNext(true); }} className="min-w-0 flex-1 text-right focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40" aria-label={tr("Pakai hasil {0}", h.result)}>
                  <span className="block truncate text-xs text-slate-600 dark:text-slate-300">{h.expr} =</span>
                  <span className="block truncate text-base font-bold tabular-nums text-slate-900 dark:text-white">{h.result}</span>
                </button>
                <button type="button" onClick={async () => setMsg((await copyToClipboard(h.result)) ? tr("Disalin!") : tr("Gagal menyalin."))} aria-label={tr("Salin {0}", h.result)} className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-700"><Copy className="h-3.5 w-3.5" /></button>
              </li>
            ))}
          </ul>
        )}
        {msg && <p role="status" className="mt-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300">{msg}</p>}
        <button type="button" onClick={async () => setMsg((await copyToClipboard(display)) ? tr("Disalin!") : tr("Gagal menyalin."))} className="mt-3 inline-flex items-center gap-2 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"><Copy className="h-3.5 w-3.5" />{tr("Salin layar")}</button>
      </section>
    </div>
  );
};
