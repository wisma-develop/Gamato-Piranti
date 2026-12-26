// Mesin ekspresi ilmiah (tanpa eval). Mendukung: + − × ÷ * / ^ mod, %, !, kurung, perkalian implisit (2π, 3(4+5)),
// fungsi trigonometri (derajat/radian), logaritma, akar, konstanta π e, dan `ans`.

export type AngleMode = "deg" | "rad";
export type CalcErrCode = "empty" | "char" | "syntax" | "paren" | "div0" | "domain" | "unknownFn" | "overflow";
export class CalcError extends Error { constructor(public code: CalcErrCode, public detail = "") { super(code); } }

type Tok = { t: "num"; v: number } | { t: "op"; v: string } | { t: "id"; v: string } | { t: "(" } | { t: ")" } | { t: "," };

const snap = (r: number): number => (Math.abs(r) < 1e-14 ? 0 : r);
const FN1: Record<string, (x: number, a: AngleMode) => number> = {
  sin: (x, a) => snap(Math.sin(a === "deg" ? (x * Math.PI) / 180 : x)),
  cos: (x, a) => snap(Math.cos(a === "deg" ? (x * Math.PI) / 180 : x)),
  tan: (x, a) => (a === "deg" && Math.abs(((x % 180) + 180) % 180 - 90) < 1e-9 ? NaN : snap(Math.tan(a === "deg" ? (x * Math.PI) / 180 : x))),
  asin: (x, a) => { const r = Math.asin(x); return a === "deg" ? (r * 180) / Math.PI : r; },
  acos: (x, a) => { const r = Math.acos(x); return a === "deg" ? (r * 180) / Math.PI : r; },
  atan: (x, a) => { const r = Math.atan(x); return a === "deg" ? (r * 180) / Math.PI : r; },
  sinh: (x) => Math.sinh(x), cosh: (x) => Math.cosh(x), tanh: (x) => Math.tanh(x),
  ln: (x) => Math.log(x), log: (x) => Math.log10(x), log2: (x) => Math.log2(x),
  sqrt: (x) => Math.sqrt(x), cbrt: (x) => Math.cbrt(x), abs: (x) => Math.abs(x), exp: (x) => Math.exp(x),
  floor: (x) => Math.floor(x), ceil: (x) => Math.ceil(x), round: (x) => Math.round(x), fact: (x) => factorial(x),
};
const FN2: Record<string, (a: number, b: number) => number> = { pow: Math.pow, mod: (a, b) => a % b, root: (a, b) => Math.pow(b, 1 / a), logb: (a, b) => Math.log(b) / Math.log(a) };
const CONST: Record<string, number> = { pi: Math.PI, "π": Math.PI, e: Math.E, tau: Math.PI * 2, phi: (1 + Math.sqrt(5)) / 2 };

export function factorial(n: number): number {
  if (!Number.isInteger(n) || n < 0) throw new CalcError("domain");
  if (n > 170) throw new CalcError("overflow");
  let r = 1;
  for (let i = 2; i <= n; i++) r *= i;
  return r;
}

function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  const s = src.replace(/\u2212|\u2013/g, "-").replace(/[×·]/g, "*").replace(/÷/g, "/").replace(/\s+/g, " ");
  while (i < s.length) {
    const c = s[i];
    if (c === " ") { i++; continue; }
    if (/[0-9.]/.test(c)) {
      const m = /^(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?/.exec(s.slice(i));
      if (!m) throw new CalcError("syntax");
      // "2e" bukan notasi ilmiah bila tidak diikuti angka — regex di atas sudah menanganinya
      out.push({ t: "num", v: Number(m[0]) }); i += m[0].length; continue;
    }
    if (/[A-Za-zπ_]/.test(c)) { const m = /^[A-Za-zπ_][A-Za-z0-9_]*/.exec(s.slice(i))!; out.push({ t: "id", v: m[0].toLowerCase() }); i += m[0].length; continue; }
    if ("+-*/^%!".includes(c)) { out.push({ t: "op", v: c }); i++; continue; }
    if (c === "(") { out.push({ t: "(" }); i++; continue; }
    if (c === ")") { out.push({ t: ")" }); i++; continue; }
    if (c === ",") { out.push({ t: "," }); i++; continue; }
    throw new CalcError("char", c);
  }
  return out;
}

class P {
  i = 0;
  constructor(private tk: Tok[], private angle: AngleMode, private ans: number) {}
  private peek() { return this.tk[this.i]; }
  private isOp(v: string) { const t = this.peek(); return !!t && t.t === "op" && t.v === v; }
  private startsOperand(t: Tok | undefined): boolean { return !!t && (t.t === "num" || t.t === "(" || (t.t === "id" && t.v !== "mod")); }

  expr(): number { return this.add(); }
  private add(): number {
    let l = this.mul();
    for (;;) {
      if (this.isOp("+")) { this.i++; const r = this.mul(); l = this.pct(l, r, "+"); }
      else if (this.isOp("-")) { this.i++; const r = this.mul(); l = this.pct(l, r, "-"); }
      else return l;
    }
  }
  /** "a + b%" = a + a·b/100 (perilaku kalkulator kantor). `b%` mandiri tetap b/100. */
  private pending: number | null = null;
  private pct(l: number, r: number, op: "+" | "-"): number {
    if (this.pending !== null) { const pr = this.pending; this.pending = null; r = (l * pr) / 100; }
    return op === "+" ? l + r : l - r;
  }
  private mul(): number {
    let l = this.unary();
    for (;;) {
      const t = this.peek();
      if (this.isOp("*")) { this.i++; l *= this.unary(); }
      else if (this.isOp("/")) { this.i++; const r = this.unary(); if (r === 0) throw new CalcError("div0"); l /= r; }
      else if (t && t.t === "id" && t.v === "mod") { this.i++; const r = this.unary(); if (r === 0) throw new CalcError("div0"); l %= r; }
      else if (this.startsOperand(t)) { l *= this.pow(); } // perkalian implisit: 2π, 3(4+1), (1+2)(3+4)
      else return l;
    }
  }
  private unary(): number {
    if (this.isOp("-")) { this.i++; return -this.unary(); }
    if (this.isOp("+")) { this.i++; return this.unary(); }
    return this.pow();
  }
  private pow(): number {
    const base = this.post();
    if (this.isOp("^")) { this.i++; const e = this.unary(); const r = Math.pow(base, e); if (Number.isNaN(r)) throw new CalcError("domain"); return r; }
    return base;
  }
  private post(): number {
    let v = this.atom();
    for (;;) {
      if (this.isOp("!")) { this.i++; v = factorial(v); }
      else if (this.isOp("%")) { this.i++; this.pending = v; v = v / 100; }
      else return v;
    }
  }
  private args(): number[] {
    const a: number[] = [];
    if (this.peek()?.t === ")") { this.i++; return a; }
    for (;;) {
      a.push(this.expr());
      const t = this.peek();
      if (t?.t === ",") { this.i++; continue; }
      if (t?.t === ")") { this.i++; return a; }
      throw new CalcError("paren");
    }
  }
  private atom(): number {
    const t = this.tk[this.i++];
    if (!t) throw new CalcError("syntax");
    if (t.t === "num") return t.v;
    if (t.t === "(") { const v = this.expr(); if (this.peek()?.t !== ")") throw new CalcError("paren"); this.i++; return v; }
    if (t.t === "id") {
      if (this.peek()?.t === "(") {
        this.i++;
        const a = this.args();
        if (FN1[t.v]) { if (a.length !== 1) throw new CalcError("syntax"); const r = FN1[t.v](a[0], this.angle); if (Number.isNaN(r)) throw new CalcError("domain"); return r; }
        if (t.v === "min" || t.v === "max") { if (a.length < 1) throw new CalcError("syntax"); return t.v === "min" ? Math.min(...a) : Math.max(...a); }
        if (FN2[t.v]) { if (a.length !== 2) throw new CalcError("syntax"); const r = FN2[t.v](a[0], a[1]); if (Number.isNaN(r)) throw new CalcError("domain"); return r; }
        throw new CalcError("unknownFn", t.v);
      }
      if (t.v === "ans") return this.ans;
      if (t.v in CONST) return CONST[t.v];
      if (FN1[t.v] || FN2[t.v]) throw new CalcError("syntax"); // fungsi tanpa kurung
      throw new CalcError("unknownFn", t.v);
    }
    throw new CalcError("syntax");
  }
}

/** Evaluasi ekspresi. Melempar CalcError. */
export function evaluate(src: string, angle: AngleMode = "deg", ans = 0): number {
  if (!src.trim()) throw new CalcError("empty");
  const tk = tokenize(src);
  const p = new P(tk, angle, ans);
  const v = p.expr();
  if (p.i < tk.length) throw new CalcError(tk[p.i].t === ")" ? "paren" : "syntax");
  if (!Number.isFinite(v)) throw new CalcError(Number.isNaN(v) ? "domain" : "overflow");
  return v;
}

/** Bulatkan ke 12 digit signifikan agar 0.1+0.2 tampil 0.3 dan sin(180°) tampil 0. */
export function formatResult(v: number): string {
  if (v === 0) return "0";
  const r = Number(v.toPrecision(12));
  const abs = Math.abs(r);
  if (abs >= 1e15 || abs < 1e-9) return r.toExponential(8).replace(/\.?0+e/, "e");
  return String(r);
}
