import { LOCALE, tr } from "@/i18n";
// ─── Sheet Studio — Formula Engine ──────────────────────────────────────────
// A small, dependency-free spreadsheet formula engine: tokenizer → recursive-
// descent parser → AST evaluator. Supports cell references (A1), ranges
// (A1:B10), arithmetic (+ - * / ^ %), comparisons (= <> < > <= >=), string
// concatenation (&), and a practical set of built-in functions.
//
// This module is pure (no DOM/React) and safe to unit-test with plain Node.

export type CellValue = string | number | boolean | null;
export type FormulaError =
  | "#DIV/0!"
  | "#REF!"
  | "#VALUE!"
  | "#NAME?"
  | "#CIRCULAR!"
  | "#N/A"
  | "#NUM!"
  | "#ERROR!";
export interface CellErrorValue {
  error: FormulaError;
}
export type EvalResult = CellValue | CellErrorValue;

export function isErrorValue(v: unknown): v is CellErrorValue {
  return typeof v === "object" && v !== null && "error" in v;
}

// ─── Address helpers ─────────────────────────────────────────────────────
// Columns are 0-based internally (0 = A, 25 = Z, 26 = AA, ...); rows are
// 0-based internally but 1-based in formula/display text (row 0 = "1").

export function colIndexToLabel(index: number): string {
  let n = index + 1;
  let out = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    out = String.fromCharCode(65 + rem) + out;
    n = Math.floor((n - 1) / 26);
  }
  return out;
}

export function colLabelToIndex(label: string): number {
  let n = 0;
  for (let i = 0; i < label.length; i++) {
    n = n * 26 + (label.charCodeAt(i) - 64);
  }
  return n - 1;
}

export interface CellAddr {
  col: number;
  row: number;
  /** nama sheet bila referensi berbentuk Sheet2!A1 (selain itu: sheet yang sama) */
  sheet?: string;
}

const CELL_REF_RE = /^\$?([A-Za-z]{1,3})\$?(\d+)$/;

export function parseCellAddr(text: string): CellAddr | null {
  const m = CELL_REF_RE.exec(text);
  if (!m) return null;
  return { col: colLabelToIndex(m[1].toUpperCase()), row: parseInt(m[2], 10) - 1 };
}

export function addrToLabel(addr: CellAddr): string {
  return `${colIndexToLabel(addr.col)}${addr.row + 1}`;
}

// ─── Tokenizer ───────────────────────────────────────────────────────────

type TokenType =
  | "number"
  | "string"
  | "ref"
  | "ident"
  | "op"
  | "lparen"
  | "rparen"
  | "comma"
  | "colon"
  | "sheet"
  | "error"
  | "eof";

interface Token {
  type: TokenType;
  value: string;
}

function tokenize(src: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  const n = src.length;
  while (i < n) {
    const c = src[i];
    if (c === " " || c === "\t") {
      i++;
      continue;
    }
    if (c === "(") {
      tokens.push({ type: "lparen", value: c });
      i++;
      continue;
    }
    if (c === ")") {
      tokens.push({ type: "rparen", value: c });
      i++;
      continue;
    }
    if (c === "," || c === ";") {
      tokens.push({ type: "comma", value: "," });
      i++;
      continue;
    }
    if (c === ":") {
      tokens.push({ type: "colon", value: c });
      i++;
      continue;
    }
    if (c === '"') {
      let j = i + 1;
      let out = "";
      while (j < n && (src[j] !== '"' || src[j + 1] === '"')) {
        if (src[j] === '"' && src[j + 1] === '"') {
          // gaya Excel: "" di dalam teks = satu tanda kutip
          out += '"';
          j += 2;
        } else if (src[j] === "\\" && src[j + 1] === '"') {
          out += '"';
          j += 2;
        } else {
          out += src[j];
          j++;
        }
      }
      tokens.push({ type: "string", value: out });
      i = j + 1;
      continue;
    }
    if (/[0-9]/.test(c) || (c === "." && /[0-9]/.test(src[i + 1] || ""))) {
      let j = i;
      while (j < n && /[0-9.]/.test(src[j])) j++;
      // scientific notation, e.g. 1.5e10
      if (src[j] === "e" || src[j] === "E") {
        let k = j + 1;
        if (src[k] === "+" || src[k] === "-") k++;
        if (/[0-9]/.test(src[k] || "")) {
          k++;
          while (/[0-9]/.test(src[k] || "")) k++;
          j = k;
        }
      }
      tokens.push({ type: "number", value: src.slice(i, j) });
      i = j;
      continue;
    }
    if (c === "#") {
      const em = /^#(?:REF!|N\/A|DIV\/0!|VALUE!|NAME\?|NUM!|NULL!)/.exec(src.slice(i));
      if (em) {
        tokens.push({ type: "error", value: em[0] });
        i += em[0].length;
        continue;
      }
    }
    if (c === "'") {
      let j = i + 1;
      let name = "";
      while (j < n && (src[j] !== "'" || src[j + 1] === "'")) {
        if (src[j] === "'" ) { name += "'"; j += 2; } else { name += src[j]; j++; }
      }
      if (src[j + 1] === "!") {
        tokens.push({ type: "sheet", value: name });
        i = j + 2;
        continue;
      }
      i = j + 1;
      continue;
    }
    if (/[A-Za-z_$]/.test(c)) {
      let j = i;
      while (j < n && (/[A-Za-z0-9_$]/.test(src[j]) || (src[j] === "." && /[A-Za-z]/.test(src[j + 1] || "")))) j++;
      const word = src.slice(i, j);
      if (src[j] === "!" && src[j + 1] !== "=") {
        tokens.push({ type: "sheet", value: word });
        i = j + 1;
        continue;
      }
      tokens.push({ type: /^\$?[A-Za-z]{1,3}\$?[0-9]+$/.test(word) ? "ref" : "ident", value: word });
      i = j;
      continue;
    }
    if (c === "<" || c === ">" || c === "=") {
      let op = c;
      if ((c === "<" && src[i + 1] === ">") || (c === "<" && src[i + 1] === "=") || (c === ">" && src[i + 1] === "=")) {
        op = c + src[i + 1];
        i += 2;
      } else {
        i += 1;
      }
      tokens.push({ type: "op", value: op });
      continue;
    }
    if ("+-*/^%&".includes(c)) {
      tokens.push({ type: "op", value: c });
      i++;
      continue;
    }
    // Unknown character — skip it defensively rather than throwing, the
    // parser will surface a #VALUE!/#NAME? error if the resulting token
    // stream doesn't make sense.
    i++;
  }
  tokens.push({ type: "eof", value: "" });
  return tokens;
}

// ─── AST ─────────────────────────────────────────────────────────────────

type Node =
  | { kind: "num"; value: number }
  | { kind: "str"; value: string }
  | { kind: "err"; value: string }
  | { kind: "bool"; value: boolean }
  | { kind: "ref"; addr: CellAddr }
  | { kind: "range"; from: CellAddr; to: CellAddr }
  | { kind: "unary"; op: "-" | "+"; arg: Node }
  | { kind: "percent"; arg: Node }
  | { kind: "binary"; op: string; left: Node; right: Node }
  | { kind: "call"; name: string; args: Node[] };

class ParseError extends Error {}

class Parser {
  private pos = 0;
  constructor(private tokens: Token[]) {}

  private peek(): Token {
    return this.tokens[this.pos];
  }
  private next(): Token {
    return this.tokens[this.pos++];
  }
  private expect(type: TokenType): Token {
    const t = this.next();
    if (t.type !== type) throw new ParseError(`Expected ${type}, got ${t.type}`);
    return t;
  }

  parse(): Node {
    const node = this.parseComparison();
    if (this.peek().type !== "eof") throw new ParseError(tr("Unexpected trailing tokens"));
    return node;
  }

  private parseComparison(): Node {
    let left = this.parseConcat();
    while (this.peek().type === "op" && ["=", "<>", "<", ">", "<=", ">="].includes(this.peek().value)) {
      const op = this.next().value;
      const right = this.parseConcat();
      left = { kind: "binary", op, left, right };
    }
    return left;
  }

  private parseConcat(): Node {
    let left = this.parseAdditive();
    while (this.peek().type === "op" && this.peek().value === "&") {
      this.next();
      const right = this.parseAdditive();
      left = { kind: "binary", op: "&", left, right };
    }
    return left;
  }

  private parseAdditive(): Node {
    let left = this.parseMultiplicative();
    while (this.peek().type === "op" && (this.peek().value === "+" || this.peek().value === "-")) {
      const op = this.next().value;
      const right = this.parseMultiplicative();
      left = { kind: "binary", op, left, right };
    }
    return left;
  }

  private parseMultiplicative(): Node {
    let left = this.parseUnary();
    while (this.peek().type === "op" && (this.peek().value === "*" || this.peek().value === "/")) {
      const op = this.next().value;
      const right = this.parseUnary();
      left = { kind: "binary", op, left, right };
    }
    return left;
  }

  private parseUnary(): Node {
    if (this.peek().type === "op" && (this.peek().value === "-" || this.peek().value === "+")) {
      const op = this.next().value as "-" | "+";
      return { kind: "unary", op, arg: this.parseUnary() };
    }
    return this.parsePower();
  }

  private parsePower(): Node {
    let left = this.parsePostfix();
    if (this.peek().type === "op" && this.peek().value === "^") {
      this.next();
      const right = this.parseUnary(); // right-associative, allows unary after ^
      left = { kind: "binary", op: "^", left, right };
    }
    return left;
  }

  private parsePostfix(): Node {
    let node = this.parsePrimary();
    while (this.peek().type === "op" && this.peek().value === "%") {
      this.next();
      node = { kind: "percent", arg: node };
    }
    return node;
  }

  private parsePrimary(): Node {
    const t = this.peek();
    if (t.type === "number") {
      this.next();
      return { kind: "num", value: parseFloat(t.value) };
    }
    if (t.type === "string") {
      this.next();
      return { kind: "str", value: t.value };
    }
    if (t.type === "error") {
      this.next();
      return { kind: "err", value: t.value };
    }
    if (t.type === "lparen") {
      this.next();
      const inner = this.parseComparison();
      this.expect("rparen");
      return inner;
    }
    if (t.type === "sheet") {
      this.next();
      const rt = this.expect("ref");
      const a1 = parseCellAddr(rt.value);
      if (!a1) throw new ParseError(`Invalid cell reference: ${rt.value}`);
      a1.sheet = t.value;
      if (this.peek().type === "colon") {
        this.next();
        const t2 = this.expect("ref");
        const a2 = parseCellAddr(t2.value);
        if (!a2) throw new ParseError(`Invalid cell reference: ${t2.value}`);
        a2.sheet = t.value;
        return { kind: "range", from: a1, to: a2 };
      }
      return { kind: "ref", addr: a1 };
    }
    if (t.type === "ref") {
      this.next();
      const addr = parseCellAddr(t.value);
      if (!addr) throw new ParseError(`Invalid cell reference: ${t.value}`);
      if (this.peek().type === "colon") {
        this.next();
        const t2 = this.expect("ref");
        const addr2 = parseCellAddr(t2.value);
        if (!addr2) throw new ParseError(`Invalid cell reference: ${t2.value}`);
        return { kind: "range", from: addr, to: addr2 };
      }
      return { kind: "ref", addr };
    }
    if (t.type === "ident") {
      this.next();
      const upper = t.value.toUpperCase();
      if (upper === "TRUE") return { kind: "bool", value: true };
      if (upper === "FALSE") return { kind: "bool", value: false };
      if (this.peek().type === "lparen") {
        this.next();
        const args: Node[] = [];
        if (this.peek().type !== "rparen") {
          args.push(this.parseComparison());
          while (this.peek().type === "comma") {
            this.next();
            args.push(this.parseComparison());
          }
        }
        this.expect("rparen");
        return { kind: "call", name: upper, args };
      }
      // Bare identifier with no call — treat as a #NAME? error at eval time.
      return { kind: "call", name: `__NAME__${t.value}`, args: [] };
    }
    throw new ParseError(tr("Unexpected token: {0} {1}", t.type, t.value));
  }
}

export function parseFormula(src: string): Node {
  return new Parser(tokenize(src)).parse();
}

// ─── Evaluator ───────────────────────────────────────────────────────────

export type CellResolver = (addr: CellAddr) => EvalResult;

const ERR = (error: FormulaError): CellErrorValue => ({ error });

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}(?:[ T]\d{2}:\d{2}(?::\d{2})?)?$/;
const DAY_MS = 86400000;
const EXCEL_EPOCH = Date.UTC(1899, 11, 30);
function parseIsoDate(s: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(s);
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +(m[4] || 0), +(m[5] || 0), +(m[6] || 0)));
  return Number.isNaN(d.getTime()) ? null : d;
}
function dateToSerial(d: Date): number {
  return (d.getTime() - EXCEL_EPOCH) / DAY_MS;
}
function serialToDate(n: number): Date {
  return new Date(EXCEL_EPOCH + Math.round(n * DAY_MS));
}
function isoDay(d: Date): string {
  return `${String(d.getUTCFullYear()).padStart(4, "0")}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
}

function toNumber(v: EvalResult): number | CellErrorValue {
  if (isErrorValue(v)) return v;
  if (v === null || v === "") return 0;
  if (typeof v === "number") return v;
  if (typeof v === "boolean") return v ? 1 : 0;
  if (ISO_DATE_RE.test(v.trim())) {
    const d = parseIsoDate(v.trim());
    if (d) return dateToSerial(d);
  }
  const n = parseFloat(v);
  return Number.isNaN(n) ? ERR("#VALUE!") : n;
}

function toStr(v: EvalResult): string {
  if (isErrorValue(v)) return v.error;
  if (v === null) return "";
  if (typeof v === "boolean") return v ? "TRUE" : "FALSE";
  return String(v);
}

function truthy(v: EvalResult): boolean {
  if (isErrorValue(v)) return false;
  if (typeof v === "boolean") return v;
  if (typeof v === "number") return v !== 0;
  if (typeof v === "string") return v !== "";
  return false;
}

function flattenRange(node: Extract<Node, { kind: "range" }>, resolve: CellResolver): EvalResult[] {
  const r1 = Math.min(node.from.row, node.to.row);
  const r2 = Math.max(node.from.row, node.to.row);
  const c1 = Math.min(node.from.col, node.to.col);
  const c2 = Math.max(node.from.col, node.to.col);
  const out: EvalResult[] = [];
  for (let r = r1; r <= r2; r++) {
    for (let c = c1; c <= c2; c++) {
      out.push(resolve({ col: c, row: r, sheet: node.from.sheet }));
    }
  }
  return out;
}

function collectArgValues(nodes: Node[], resolve: CellResolver): EvalResult[] {
  const out: EvalResult[] = [];
  for (const n of nodes) {
    if (n.kind === "range") out.push(...flattenRange(n, resolve));
    else out.push(evalNode(n, resolve));
  }
  return out;
}

function numericArgs(values: EvalResult[]): number[] | CellErrorValue {
  const nums: number[] = [];
  for (const v of values) {
    if (v === null || v === "") continue; // blank cells are ignored by aggregate fns
    const n = toNumber(v);
    if (isErrorValue(n)) {
      if (typeof v === "string") continue; // non-numeric text ignored (matches common spreadsheet SUM behavior)
      return n;
    }
    nums.push(n);
  }
  return nums;
}

/** Type guard for the `number[] | CellErrorValue` shape returned by `numericArgs` — distinct from `isErrorValue` (which only accepts a scalar `EvalResult`, and an array isn't one). */
function isNumericArgsError(v: number[] | CellErrorValue): v is CellErrorValue {
  return !Array.isArray(v);
}

const FUNCTIONS: Record<string, (args: Node[], resolve: CellResolver) => EvalResult> = {
  SUM: (args, resolve) => {
    const nums = numericArgs(collectArgValues(args, resolve));
    if (isNumericArgsError(nums)) return nums;
    return nums.reduce((a, b) => a + b, 0);
  },
  AVERAGE: (args, resolve) => {
    const nums = numericArgs(collectArgValues(args, resolve));
    if (isNumericArgsError(nums)) return nums;
    if (!nums.length) return ERR("#DIV/0!");
    return nums.reduce((a, b) => a + b, 0) / nums.length;
  },
  MIN: (args, resolve) => {
    const nums = numericArgs(collectArgValues(args, resolve));
    if (isNumericArgsError(nums)) return nums;
    return nums.length ? Math.min(...nums) : 0;
  },
  MAX: (args, resolve) => {
    const nums = numericArgs(collectArgValues(args, resolve));
    if (isNumericArgsError(nums)) return nums;
    return nums.length ? Math.max(...nums) : 0;
  },
  MEDIAN: (args, resolve) => {
    const nums = numericArgs(collectArgValues(args, resolve));
    if (isNumericArgsError(nums)) return nums;
    if (!nums.length) return ERR("#DIV/0!");
    const sorted = [...nums].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  },
  COUNT: (args, resolve) => {
    const values = collectArgValues(args, resolve);
    return values.filter((v) => typeof v === "number" || (typeof v === "string" && v !== "" && !Number.isNaN(parseFloat(v)))).length;
  },
  COUNTA: (args, resolve) => {
    const values = collectArgValues(args, resolve);
    return values.filter((v) => v !== null && v !== "").length;
  },
  PRODUCT: (args, resolve) => {
    const nums = numericArgs(collectArgValues(args, resolve));
    if (isNumericArgsError(nums)) return nums;
    return nums.reduce((a, b) => a * b, 1);
  },
  IF: (args, resolve) => {
    if (args.length < 2) return ERR("#VALUE!");
    const cond = evalNode(args[0], resolve);
    if (isErrorValue(cond)) return cond;
    if (truthy(cond)) return evalNode(args[1], resolve);
    return args.length > 2 ? evalNode(args[2], resolve) : false;
  },
  AND: (args, resolve) => {
    for (const a of args) {
      const v = evalNode(a, resolve);
      if (isErrorValue(v)) return v;
      if (!truthy(v)) return false;
    }
    return true;
  },
  OR: (args, resolve) => {
    for (const a of args) {
      const v = evalNode(a, resolve);
      if (isErrorValue(v)) return v;
      if (truthy(v)) return true;
    }
    return false;
  },
  NOT: (args, resolve) => {
    if (!args.length) return ERR("#VALUE!");
    const v = evalNode(args[0], resolve);
    if (isErrorValue(v)) return v;
    return !truthy(v);
  },
  ROUND: (args, resolve) => {
    const v = toNumber(evalNode(args[0], resolve));
    if (isErrorValue(v)) return v;
    const d = args[1] ? toNumber(evalNode(args[1], resolve)) : 0;
    if (isErrorValue(d)) return d;
    const f = Math.pow(10, d);
    return Math.round(v * f) / f;
  },
  ABS: (args, resolve) => {
    const v = toNumber(evalNode(args[0], resolve));
    return isErrorValue(v) ? v : Math.abs(v);
  },
  SQRT: (args, resolve) => {
    const v = toNumber(evalNode(args[0], resolve));
    if (isErrorValue(v)) return v;
    return v < 0 ? ERR("#NUM!") : Math.sqrt(v);
  },
  POWER: (args, resolve) => {
    const base = toNumber(evalNode(args[0], resolve));
    const exp = toNumber(evalNode(args[1], resolve));
    if (isErrorValue(base)) return base;
    if (isErrorValue(exp)) return exp;
    return Math.pow(base, exp);
  },
  INT: (args, resolve) => {
    const v = toNumber(evalNode(args[0], resolve));
    return isErrorValue(v) ? v : Math.floor(v);
  },
  MOD: (args, resolve) => {
    const a = toNumber(evalNode(args[0], resolve));
    const b = toNumber(evalNode(args[1], resolve));
    if (isErrorValue(a)) return a;
    if (isErrorValue(b)) return b;
    if (b === 0) return ERR("#DIV/0!");
    return a - Math.floor(a / b) * b;
  },
  PI: () => Math.PI,
  CONCAT: (args, resolve) => args.map((a) => toStr(evalNode(a, resolve))).join(""),
  CONCATENATE: (args, resolve) => args.map((a) => toStr(evalNode(a, resolve))).join(""),
  LEN: (args, resolve) => toStr(evalNode(args[0], resolve)).length,
  UPPER: (args, resolve) => toStr(evalNode(args[0], resolve)).toUpperCase(),
  LOWER: (args, resolve) => toStr(evalNode(args[0], resolve)).toLowerCase(),
  TRIM: (args, resolve) => toStr(evalNode(args[0], resolve)).trim(),
  LEFT: (args, resolve) => {
    const s = toStr(evalNode(args[0], resolve));
    const n = args[1] ? toNumber(evalNode(args[1], resolve)) : 1;
    if (isErrorValue(n)) return n;
    return s.slice(0, Math.max(0, n));
  },
  RIGHT: (args, resolve) => {
    const s = toStr(evalNode(args[0], resolve));
    const n = args[1] ? toNumber(evalNode(args[1], resolve)) : 1;
    if (isErrorValue(n)) return n;
    return n <= 0 ? "" : s.slice(-n);
  },
  MID: (args, resolve) => {
    const s = toStr(evalNode(args[0], resolve));
    const start = toNumber(evalNode(args[1], resolve));
    const len = toNumber(evalNode(args[2], resolve));
    if (isErrorValue(start)) return start;
    if (isErrorValue(len)) return len;
    return s.slice(Math.max(0, start - 1), Math.max(0, start - 1) + Math.max(0, len));
  },
  TODAY: () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  },
};

// ─── Fungsi tambahan (v2.19) ────────────────────────────────────────────────
type Fn = (args: Node[], resolve: CellResolver) => EvalResult;

const ev = (args: Node[], i: number, resolve: CellResolver): EvalResult => (args[i] ? evalNode(args[i], resolve) : null);
const numAt = (args: Node[], i: number, resolve: CellResolver, def?: number): number | CellErrorValue => {
  if (!args[i]) return def === undefined ? ERR("#VALUE!") : def;
  return toNumber(evalNode(args[i], resolve));
};
const isE = (v: unknown): v is CellErrorValue => isErrorValue(v);

function grid(node: Node | undefined, resolve: CellResolver): EvalResult[][] {
  if (!node) return [];
  if (node.kind !== "range") return [[evalNode(node, resolve)]];
  const r1 = Math.min(node.from.row, node.to.row), r2 = Math.max(node.from.row, node.to.row);
  const c1 = Math.min(node.from.col, node.to.col), c2 = Math.max(node.from.col, node.to.col);
  const out: EvalResult[][] = [];
  for (let r = r1; r <= r2; r++) {
    const row: EvalResult[] = [];
    for (let c = c1; c <= c2; c++) row.push(resolve({ col: c, row: r, sheet: node.from.sheet }));
    out.push(row);
  }
  return out;
}
const flat = (node: Node | undefined, resolve: CellResolver): EvalResult[] => grid(node, resolve).flat();

function nums(values: EvalResult[]): number[] {
  const out: number[] = [];
  for (const v of values) {
    if (typeof v === "number") out.push(v);
    else if (typeof v === "string" && v.trim() !== "" && !Number.isNaN(Number(v))) out.push(Number(v));
  }
  return out;
}

/** Kriteria gaya Excel: 5, ">=10", "<>x", "a*", "=". */
function makeCriteria(c: EvalResult): (v: EvalResult) => boolean {
  if (typeof c === "number") return (v) => (typeof v === "number" ? v === c : typeof v === "string" && v.trim() !== "" && Number(v) === c);
  if (typeof c === "boolean") return (v) => v === c;
  const s = toStr(c);
  const m = /^(>=|<=|<>|=|>|<)?([\s\S]*)$/.exec(s)!;
  const op = m[1] || "=";
  const rhs = m[2];
  const rn = rhs.trim() !== "" && !Number.isNaN(Number(rhs)) ? Number(rhs) : null;
  const wild = /[*?]/.test(rhs) ? new RegExp("^" + rhs.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".") + "$", "i") : null;
  return (v) => {
    if (isE(v)) return false;
    if (rn !== null) {
      const vn = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" && !Number.isNaN(Number(v)) ? Number(v) : null;
      if (vn === null) return op === "<>";
      switch (op) {
        case "=": return vn === rn;
        case "<>": return vn !== rn;
        case ">": return vn > rn;
        case "<": return vn < rn;
        case ">=": return vn >= rn;
        default: return vn <= rn;
      }
    }
    const vs = toStr(v);
    if (wild && (op === "=" || op === "<>")) return op === "=" ? wild.test(vs) : !wild.test(vs);
    const a = vs.toLowerCase(), b = rhs.toLowerCase();
    switch (op) {
      case "=": return a === b;
      case "<>": return a !== b;
      case ">": return a > b;
      case "<": return a < b;
      case ">=": return a >= b;
      default: return a <= b;
    }
  };
}

/** Mask baris yang memenuhi semua pasangan (rentang, kriteria) mulai dari indeks `from`. */
function ifsMask(args: Node[], from: number, resolve: CellResolver): boolean[] | CellErrorValue {
  let mask: boolean[] | null = null;
  for (let i = from; i + 1 < args.length + 1 && args[i]; i += 2) {
    if (!args[i + 1]) return ERR("#VALUE!");
    const values = flat(args[i], resolve);
    const crit = ev(args, i + 1, resolve);
    if (isE(crit)) return crit;
    const test = makeCriteria(crit);
    if (mask && mask.length !== values.length) return ERR("#VALUE!");
    const cur = values.map(test);
    mask = mask ? mask.map((b, k) => b && cur[k]) : cur;
  }
  return mask ?? [];
}

const pick = <T,>(arr: T[], mask: boolean[]): T[] => arr.filter((_, i) => mask[i]);

function matchIndex(look: EvalResult, values: EvalResult[], type: number): number {
  if (type === 0) {
    if (typeof look === "string" && /[*?]/.test(look)) {
      const re = new RegExp("^" + look.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".") + "$", "i");
      return values.findIndex((v) => typeof v === "string" && re.test(v));
    }
    return values.findIndex((v) => looseEq(v, look));
  }
  let best = -1;
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (v === null || isE(v)) continue;
    const c = cmpVals(v, look);
    if (type === 1 ? c <= 0 : c >= 0) best = i;
    else if (type === 1 && c > 0) break;
  }
  return best;
}
function looseEq(a: EvalResult, b: EvalResult): boolean {
  if (typeof a === "number" && typeof b === "number") return a === b;
  if (typeof a === "number" && typeof b === "string" && b.trim() !== "" && Number(b) === a) return true;
  if (typeof b === "number" && typeof a === "string" && a.trim() !== "" && Number(a) === b) return true;
  return toStr(a).toLowerCase() === toStr(b).toLowerCase();
}
function cmpVals(a: EvalResult, b: EvalResult): number {
  if (typeof a === "number" && typeof b === "number") return a - b;
  return toStr(a).toLowerCase().localeCompare(toStr(b).toLowerCase());
}

function dateArg(v: EvalResult): Date | null {
  if (typeof v === "number") return serialToDate(v);
  if (typeof v === "string") return parseIsoDate(v.trim()) ?? (!Number.isNaN(Number(v)) && v.trim() !== "" ? serialToDate(Number(v)) : null);
  return null;
}
const MONTHS_ID = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
const DAYS_ID = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];

function formatText(v: EvalResult, fmt: string): string {
  if (isE(v)) return v.error;
  const f = fmt;
  if (/[dmyhs]/i.test(f.replace(/"[^"]*"/g, "")) && !/^[#0.,%\s]*$/.test(f)) {
    const d = dateArg(v);
    if (!d) return toStr(v);
    const p2 = (n: number) => String(n).padStart(2, "0");
    return f.replace(/yyyy|yy|mmmm|mmm|mm|m|dddd|ddd|dd|d|hh|h|ss|AM\/PM/gi, (t) => {
      switch (t.toLowerCase()) {
        case "yyyy": return String(d.getUTCFullYear());
        case "yy": return p2(d.getUTCFullYear() % 100);
        case "mmmm": return MONTHS_ID[d.getUTCMonth()];
        case "mmm": return MONTHS_ID[d.getUTCMonth()].slice(0, 3);
        case "mm": return p2(d.getUTCMonth() + 1);
        case "m": return String(d.getUTCMonth() + 1);
        case "dddd": return DAYS_ID[d.getUTCDay()];
        case "ddd": return DAYS_ID[d.getUTCDay()].slice(0, 3);
        case "dd": return p2(d.getUTCDate());
        case "d": return String(d.getUTCDate());
        case "hh": return p2(d.getUTCHours());
        case "h": return String(d.getUTCHours());
        case "ss": return p2(d.getUTCSeconds());
        default: return d.getUTCHours() >= 12 ? "PM" : "AM";
      }
    });
  }
  const n = toNumber(v);
  if (isE(n)) return toStr(v);
  const pct = f.includes("%");
  const dec = (f.split(".")[1] || "").replace(/[^0#]/g, "").length;
  const thousands = /,/.test(f.split(".")[0]);
  const val = pct ? n * 100 : n;
  const body = val.toLocaleString(LOCALE, { minimumFractionDigits: dec, maximumFractionDigits: dec, useGrouping: thousands });
  const prefix = /^([^#0.,]*)/.exec(f)?.[1].replace(/"/g, "") ?? "";
  const suffix = /([^#0.,%]*)$/.exec(f)?.[1].replace(/"/g, "") ?? "";
  return `${prefix}${body}${pct ? "%" : ""}${suffix}`;
}

function percentileOf(sorted: number[], p: number): number {
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx), hi = Math.ceil(idx);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}
function gcd(a: number, b: number): number { return b === 0 ? Math.abs(a) : gcd(b, a % b); }

const m1 = (f: (n: number) => number): Fn => (a, r) => {
  const v = numAt(a, 0, r);
  if (isE(v)) return v;
  const o = f(v);
  return Number.isFinite(o) ? o : ERR("#NUM!");
};

function pmtOf(rate: number, nper: number, pv: number, fv = 0, type = 0): number {
  if (rate === 0) return -(pv + fv) / nper;
  const pow = Math.pow(1 + rate, nper);
  return -(rate * (fv + pv * pow)) / ((1 + rate * type) * (pow - 1));
}

const EXTRA: Record<string, Fn> = {
  // — Agregasi bersyarat —
  SUMIF: (a, r) => {
    const rng = flat(a[0], r);
    const crit = ev(a, 1, r);
    if (isE(crit)) return crit;
    const test = makeCriteria(crit);
    const sumRng = a[2] ? flat(a[2], r) : rng;
    return nums(rng.map((v, i) => (test(v) ? sumRng[i] ?? null : null))).reduce((x, y) => x + y, 0);
  },
  SUMIFS: (a, r) => {
    const mask = ifsMask(a, 1, r);
    if (!Array.isArray(mask)) return mask;
    return nums(pick(flat(a[0], r), mask)).reduce((x, y) => x + y, 0);
  },
  COUNTIF: (a, r) => {
    const crit = ev(a, 1, r);
    if (isE(crit)) return crit;
    return flat(a[0], r).filter(makeCriteria(crit)).length;
  },
  COUNTIFS: (a, r) => {
    const mask = ifsMask(a, 0, r);
    return Array.isArray(mask) ? mask.filter(Boolean).length : mask;
  },
  AVERAGEIF: (a, r) => {
    const rng = flat(a[0], r);
    const crit = ev(a, 1, r);
    if (isE(crit)) return crit;
    const test = makeCriteria(crit);
    const avgRng = a[2] ? flat(a[2], r) : rng;
    const n = nums(rng.map((v, i) => (test(v) ? avgRng[i] ?? null : null)));
    return n.length ? n.reduce((x, y) => x + y, 0) / n.length : ERR("#DIV/0!");
  },
  AVERAGEIFS: (a, r) => {
    const mask = ifsMask(a, 1, r);
    if (!Array.isArray(mask)) return mask;
    const n = nums(pick(flat(a[0], r), mask));
    return n.length ? n.reduce((x, y) => x + y, 0) / n.length : ERR("#DIV/0!");
  },
  MAXIFS: (a, r) => {
    const mask = ifsMask(a, 1, r);
    if (!Array.isArray(mask)) return mask;
    const n = nums(pick(flat(a[0], r), mask));
    return n.length ? Math.max(...n) : 0;
  },
  MINIFS: (a, r) => {
    const mask = ifsMask(a, 1, r);
    if (!Array.isArray(mask)) return mask;
    const n = nums(pick(flat(a[0], r), mask));
    return n.length ? Math.min(...n) : 0;
  },
  SUMPRODUCT: (a, r) => {
    const arrays = a.map((x) => flat(x, r).map((v) => (typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" && !Number.isNaN(Number(v)) ? Number(v) : 0)));
    if (!arrays.length) return ERR("#VALUE!");
    if (arrays.some((x) => x.length !== arrays[0].length)) return ERR("#VALUE!");
    return arrays[0].reduce((s, _, i) => s + arrays.reduce((p, x) => p * x[i], 1), 0);
  },
  COUNTBLANK: (a, r) => a.flatMap((x) => flat(x, r)).filter((v) => v === null || v === "").length,

  // — Matematika —
  ROUNDUP: (a, r) => {
    const v = numAt(a, 0, r), d = numAt(a, 1, r, 0);
    if (isE(v)) return v;
    if (isE(d)) return d;
    const f = Math.pow(10, d);
    return (v < 0 ? -Math.ceil(-v * f - 1e-9) : Math.ceil(v * f - 1e-9)) / f;
  },
  ROUNDDOWN: (a, r) => {
    const v = numAt(a, 0, r), d = numAt(a, 1, r, 0);
    if (isE(v)) return v;
    if (isE(d)) return d;
    const f = Math.pow(10, d);
    return Math.trunc(v * f + (v < 0 ? -1e-9 : 1e-9)) / f;
  },
  TRUNC: (a, r) => EXTRA.ROUNDDOWN(a, r),
  CEILING: (a, r) => {
    const v = numAt(a, 0, r), s = numAt(a, 1, r, 1);
    if (isE(v)) return v;
    if (isE(s)) return s;
    return s === 0 ? 0 : Math.ceil(v / s - 1e-12) * s;
  },
  FLOOR: (a, r) => {
    const v = numAt(a, 0, r), s = numAt(a, 1, r, 1);
    if (isE(v)) return v;
    if (isE(s)) return s;
    return s === 0 ? 0 : Math.floor(v / s + 1e-12) * s;
  },
  MROUND: (a, r) => {
    const v = numAt(a, 0, r), s = numAt(a, 1, r);
    if (isE(v)) return v;
    if (isE(s)) return s;
    return s === 0 ? 0 : Math.round(v / s) * s;
  },
  QUOTIENT: (a, r) => {
    const x = numAt(a, 0, r), y = numAt(a, 1, r);
    if (isE(x)) return x;
    if (isE(y)) return y;
    return y === 0 ? ERR("#DIV/0!") : Math.trunc(x / y);
  },
  SIGN: m1(Math.sign),
  EXP: m1(Math.exp),
  LN: m1((n) => (n > 0 ? Math.log(n) : NaN)),
  LOG10: m1((n) => (n > 0 ? Math.log10(n) : NaN)),
  LOG: (a, r) => {
    const v = numAt(a, 0, r), b = numAt(a, 1, r, 10);
    if (isE(v)) return v;
    if (isE(b)) return b;
    return v > 0 && b > 0 && b !== 1 ? Math.log(v) / Math.log(b) : ERR("#NUM!");
  },
  SIN: m1(Math.sin), COS: m1(Math.cos), TAN: m1(Math.tan), ASIN: m1(Math.asin), ACOS: m1(Math.acos), ATAN: m1(Math.atan),
  DEGREES: m1((n) => (n * 180) / Math.PI),
  RADIANS: m1((n) => (n * Math.PI) / 180),
  FACT: m1((n) => { if (n < 0 || n > 170) return NaN; let o = 1; for (let i = 2; i <= Math.floor(n); i++) o *= i; return o; }),
  GCD: (a, r) => { const n = a.flatMap((x) => flat(x, r)).map(Number); return n.some((x) => !Number.isFinite(x)) ? ERR("#VALUE!") : n.reduce((x, y) => gcd(x, y), 0); },
  LCM: (a, r) => { const n = a.flatMap((x) => flat(x, r)).map(Number); return n.some((x) => !Number.isFinite(x) || x <= 0) ? ERR("#VALUE!") : n.reduce((x, y) => (x * y) / gcd(x, y), 1); },
  EVEN: m1((n) => { const c = Math.ceil(Math.abs(n)); return Math.sign(n) * (c % 2 ? c + 1 : c); }),
  ODD: m1((n) => { const c = Math.ceil(Math.abs(n)); return Math.sign(n || 1) * (c % 2 ? c : c + 1); }),
  RAND: () => Math.random(),
  RANDBETWEEN: (a, r) => {
    const lo = numAt(a, 0, r), hi = numAt(a, 1, r);
    if (isE(lo)) return lo;
    if (isE(hi)) return hi;
    return hi < lo ? ERR("#NUM!") : Math.floor(Math.random() * (Math.floor(hi) - Math.ceil(lo) + 1)) + Math.ceil(lo);
  },

  // — Statistik —
  LARGE: (a, r) => { const n = nums(flat(a[0], r)).sort((x, y) => y - x); const k = numAt(a, 1, r); if (isE(k)) return k; return k >= 1 && k <= n.length ? n[Math.floor(k) - 1] : ERR("#NUM!"); },
  SMALL: (a, r) => { const n = nums(flat(a[0], r)).sort((x, y) => x - y); const k = numAt(a, 1, r); if (isE(k)) return k; return k >= 1 && k <= n.length ? n[Math.floor(k) - 1] : ERR("#NUM!"); },
  RANK: (a, r) => {
    const x = numAt(a, 0, r);
    if (isE(x)) return x;
    const n = nums(flat(a[1], r));
    const asc = numAt(a, 2, r, 0);
    if (isE(asc)) return asc;
    if (!n.includes(x)) return ERR("#N/A");
    return n.filter((v) => (asc ? v < x : v > x)).length + 1;
  },
  STDEV: (a, r) => { const n = nums(a.flatMap((x) => flat(x, r))); if (n.length < 2) return ERR("#DIV/0!"); const m = n.reduce((x, y) => x + y, 0) / n.length; return Math.sqrt(n.reduce((s, v) => s + (v - m) ** 2, 0) / (n.length - 1)); },
  STDEVP: (a, r) => { const n = nums(a.flatMap((x) => flat(x, r))); if (!n.length) return ERR("#DIV/0!"); const m = n.reduce((x, y) => x + y, 0) / n.length; return Math.sqrt(n.reduce((s, v) => s + (v - m) ** 2, 0) / n.length); },
  VAR: (a, r) => { const n = nums(a.flatMap((x) => flat(x, r))); if (n.length < 2) return ERR("#DIV/0!"); const m = n.reduce((x, y) => x + y, 0) / n.length; return n.reduce((s, v) => s + (v - m) ** 2, 0) / (n.length - 1); },
  VARP: (a, r) => { const n = nums(a.flatMap((x) => flat(x, r))); if (!n.length) return ERR("#DIV/0!"); const m = n.reduce((x, y) => x + y, 0) / n.length; return n.reduce((s, v) => s + (v - m) ** 2, 0) / n.length; },
  MODE: (a, r) => { const n = nums(a.flatMap((x) => flat(x, r))); const c = new Map<number, number>(); n.forEach((v) => c.set(v, (c.get(v) ?? 0) + 1)); let best: number | null = null, bc = 1; for (const [v, k] of c) if (k > bc) { best = v; bc = k; } return best ?? ERR("#N/A"); },
  PERCENTILE: (a, r) => { const n = nums(flat(a[0], r)).sort((x, y) => x - y); const p = numAt(a, 1, r); if (isE(p)) return p; return n.length && p >= 0 && p <= 1 ? percentileOf(n, p) : ERR("#NUM!"); },
  QUARTILE: (a, r) => { const n = nums(flat(a[0], r)).sort((x, y) => x - y); const q = numAt(a, 1, r); if (isE(q)) return q; return n.length && q >= 0 && q <= 4 ? percentileOf(n, q / 4) : ERR("#NUM!"); },
  CORREL: (a, r) => {
    const x = nums(flat(a[0], r)), y = nums(flat(a[1], r));
    if (x.length !== y.length || x.length < 2) return ERR("#N/A");
    const mx = x.reduce((p, q) => p + q, 0) / x.length, my = y.reduce((p, q) => p + q, 0) / y.length;
    let sxy = 0, sxx = 0, syy = 0;
    x.forEach((v, i) => { sxy += (v - mx) * (y[i] - my); sxx += (v - mx) ** 2; syy += (y[i] - my) ** 2; });
    return sxx && syy ? sxy / Math.sqrt(sxx * syy) : ERR("#DIV/0!");
  },

  // — Logika & informasi —
  IFERROR: (a, r) => { const v = ev(a, 0, r); return isE(v) ? ev(a, 1, r) : v; },
  IFNA: (a, r) => { const v = ev(a, 0, r); return isE(v) && v.error === "#N/A" ? ev(a, 1, r) : v; },
  IFS: (a, r) => { for (let i = 0; i + 1 < a.length; i += 2) { const c = ev(a, i, r); if (isE(c)) return c; if (truthy(c)) return ev(a, i + 1, r); } return ERR("#N/A"); },
  SWITCH: (a, r) => {
    const v = ev(a, 0, r);
    if (isE(v)) return v;
    let i = 1;
    for (; i + 1 < a.length; i += 2) if (looseEq(v, ev(a, i, r))) return ev(a, i + 1, r);
    return i < a.length ? ev(a, i, r) : ERR("#N/A");
  },
  XOR: (a, r) => a.flatMap((x) => flat(x, r)).filter((v) => truthy(v)).length % 2 === 1,
  TRUE: () => true,
  FALSE: () => false,
  ISNUMBER: (a, r) => typeof ev(a, 0, r) === "number",
  ISTEXT: (a, r) => { const v = ev(a, 0, r); return typeof v === "string" && v !== ""; },
  ISBLANK: (a, r) => { const v = ev(a, 0, r); return v === null || v === ""; },
  ISERROR: (a, r) => isE(ev(a, 0, r)),
  ISNA: (a, r) => { const v = ev(a, 0, r); return isE(v) && v.error === "#N/A"; },
  ISEVEN: (a, r) => { const v = numAt(a, 0, r); return isE(v) ? v : Math.floor(Math.abs(v)) % 2 === 0; },
  ISODD: (a, r) => { const v = numAt(a, 0, r); return isE(v) ? v : Math.floor(Math.abs(v)) % 2 === 1; },
  CHOOSE: (a, r) => { const i = numAt(a, 0, r); if (isE(i)) return i; const k = Math.floor(i); return k >= 1 && k < a.length ? ev(a, k, r) : ERR("#VALUE!"); },
  N: (a, r) => { const v = ev(a, 0, r); return typeof v === "number" ? v : typeof v === "boolean" ? (v ? 1 : 0) : 0; },
  T: (a, r) => { const v = ev(a, 0, r); return typeof v === "string" ? v : ""; },

  // — Teks —
  FIND: (a, r) => { const f = toStr(ev(a, 0, r)), t = toStr(ev(a, 1, r)), s = numAt(a, 2, r, 1); if (isE(s)) return s; const i = t.indexOf(f, Math.max(0, s - 1)); return i < 0 ? ERR("#VALUE!") : i + 1; },
  SEARCH: (a, r) => { const f = toStr(ev(a, 0, r)).toLowerCase(), t = toStr(ev(a, 1, r)).toLowerCase(), s = numAt(a, 2, r, 1); if (isE(s)) return s; const i = t.indexOf(f, Math.max(0, s - 1)); return i < 0 ? ERR("#VALUE!") : i + 1; },
  SUBSTITUTE: (a, r) => {
    const t = toStr(ev(a, 0, r)), o = toStr(ev(a, 1, r)), n = toStr(ev(a, 2, r));
    if (!o) return t;
    if (!a[3]) return t.split(o).join(n);
    const k = numAt(a, 3, r);
    if (isE(k)) return k;
    let idx = -1, count = 0;
    while (count < k) { idx = t.indexOf(o, idx + 1); if (idx < 0) return t; count++; }
    return t.slice(0, idx) + n + t.slice(idx + o.length);
  },
  REPLACE: (a, r) => { const t = toStr(ev(a, 0, r)), s = numAt(a, 1, r), l = numAt(a, 2, r); if (isE(s)) return s; if (isE(l)) return l; return t.slice(0, Math.max(0, s - 1)) + toStr(ev(a, 3, r)) + t.slice(Math.max(0, s - 1) + Math.max(0, l)); },
  REPT: (a, r) => { const n = numAt(a, 1, r); if (isE(n)) return n; return n < 0 || n > 10000 ? ERR("#VALUE!") : toStr(ev(a, 0, r)).repeat(Math.floor(n)); },
  PROPER: (a, r) => toStr(ev(a, 0, r)).toLowerCase().replace(/(^|[^\p{L}\p{N}])(\p{L})/gu, (_m, p, c) => p + c.toUpperCase()),
  TEXT: (a, r) => formatText(ev(a, 0, r), toStr(ev(a, 1, r))),
  VALUE: (a, r) => { const v = ev(a, 0, r); if (typeof v === "number") return v; const s = toStr(v).trim().replace(/%$/, ""); const n = Number(s.replace(/,/g, "")); if (s === "" || Number.isNaN(n)) { const d = parseIsoDate(s); return d ? dateToSerial(d) : ERR("#VALUE!"); } return toStr(v).trim().endsWith("%") ? n / 100 : n; },
  TEXTJOIN: (a, r) => { const d = toStr(ev(a, 0, r)); const skip = truthy(ev(a, 1, r)); const parts = a.slice(2).flatMap((x) => flat(x, r)).map(toStr); return (skip ? parts.filter((p) => p !== "") : parts).join(d); },
  EXACT: (a, r) => toStr(ev(a, 0, r)) === toStr(ev(a, 1, r)),
  CHAR: (a, r) => { const n = numAt(a, 0, r); return isE(n) ? n : n >= 1 && n <= 1114111 ? String.fromCodePoint(Math.floor(n)) : ERR("#VALUE!"); },
  CODE: (a, r) => toStr(ev(a, 0, r)).codePointAt(0) ?? ERR("#VALUE!"),
  CLEAN: (a, r) => toStr(ev(a, 0, r)).replace(/[\u0000-\u001f]/g, ""),

  // — Pencarian —
  VLOOKUP: (a, r) => {
    const look = ev(a, 0, r);
    if (isE(look)) return look;
    const g = grid(a[1], r);
    const col = numAt(a, 2, r);
    if (isE(col)) return col;
    const approx = a[3] ? truthy(ev(a, 3, r)) : true;
    if (!g.length || col < 1 || col > g[0].length) return ERR("#REF!");
    const i = matchIndex(look, g.map((row) => row[0]), approx ? 1 : 0);
    return i < 0 ? ERR("#N/A") : g[i][Math.floor(col) - 1];
  },
  HLOOKUP: (a, r) => {
    const look = ev(a, 0, r);
    if (isE(look)) return look;
    const g = grid(a[1], r);
    const row = numAt(a, 2, r);
    if (isE(row)) return row;
    const approx = a[3] ? truthy(ev(a, 3, r)) : true;
    if (!g.length || row < 1 || row > g.length) return ERR("#REF!");
    const i = matchIndex(look, g[0], approx ? 1 : 0);
    return i < 0 ? ERR("#N/A") : g[Math.floor(row) - 1][i];
  },
  MATCH: (a, r) => { const look = ev(a, 0, r); if (isE(look)) return look; const t = numAt(a, 2, r, 1); if (isE(t)) return t; const i = matchIndex(look, flat(a[1], r), t); return i < 0 ? ERR("#N/A") : i + 1; },
  INDEX: (a, r) => {
    const g = grid(a[0], r);
    const rr = numAt(a, 1, r, 1), cc = numAt(a, 2, r, 1);
    if (isE(rr)) return rr;
    if (isE(cc)) return cc;
    // vektor satu baris: INDEX(A1:E1, n) dianggap kolom ke-n
    const oneRow = g.length === 1 && !a[2];
    const ri = oneRow ? 0 : Math.floor(rr) - 1;
    const ci = oneRow ? Math.floor(rr) - 1 : Math.floor(cc) - 1;
    if (ri < 0 || ci < 0 || ri >= g.length || ci >= (g[0]?.length ?? 0)) return ERR("#REF!");
    return g[ri][ci];
  },
  XLOOKUP: (a, r) => {
    const look = ev(a, 0, r);
    if (isE(look)) return look;
    const i = matchIndex(look, flat(a[1], r), 0);
    if (i < 0) return a[3] ? ev(a, 3, r) : ERR("#N/A");
    const ret = flat(a[2], r);
    return ret[i] ?? ERR("#REF!");
  },
  ROW: (a) => { const n = a[0]; return n && (n.kind === "ref" || n.kind === "range") ? (n.kind === "ref" ? n.addr.row : Math.min(n.from.row, n.to.row)) + 1 : ERR("#VALUE!"); },
  COLUMN: (a) => { const n = a[0]; return n && (n.kind === "ref" || n.kind === "range") ? (n.kind === "ref" ? n.addr.col : Math.min(n.from.col, n.to.col)) + 1 : ERR("#VALUE!"); },
  ROWS: (a, r) => grid(a[0], r).length,
  COLUMNS: (a, r) => grid(a[0], r)[0]?.length ?? 0,

  // — Tanggal (disimpan sebagai teks YYYY-MM-DD; aritmetika memakai nomor seri gaya Excel) —
  NOW: () => { const d = new Date(); const p = (n: number) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`; },
  DATE: (a, r) => {
    const y = numAt(a, 0, r), m = numAt(a, 1, r), d = numAt(a, 2, r);
    if (isE(y)) return y;
    if (isE(m)) return m;
    if (isE(d)) return d;
    return isoDay(new Date(Date.UTC(y, m - 1, d)));
  },
  YEAR: (a, r) => { const d = dateArg(ev(a, 0, r)); return d ? d.getUTCFullYear() : ERR("#VALUE!"); },
  MONTH: (a, r) => { const d = dateArg(ev(a, 0, r)); return d ? d.getUTCMonth() + 1 : ERR("#VALUE!"); },
  DAY: (a, r) => { const d = dateArg(ev(a, 0, r)); return d ? d.getUTCDate() : ERR("#VALUE!"); },
  HOUR: (a, r) => { const d = dateArg(ev(a, 0, r)); return d ? d.getUTCHours() : ERR("#VALUE!"); },
  MINUTE: (a, r) => { const d = dateArg(ev(a, 0, r)); return d ? d.getUTCMinutes() : ERR("#VALUE!"); },
  WEEKDAY: (a, r) => { const d = dateArg(ev(a, 0, r)); const t = numAt(a, 1, r, 1); if (!d) return ERR("#VALUE!"); if (isE(t)) return t; const w = d.getUTCDay(); return t === 2 ? ((w + 6) % 7) + 1 : t === 3 ? (w + 6) % 7 : w + 1; },
  DAYS: (a, r) => { const e = dateArg(ev(a, 0, r)), s = dateArg(ev(a, 1, r)); return e && s ? Math.round((e.getTime() - s.getTime()) / DAY_MS) : ERR("#VALUE!"); },
  EDATE: (a, r) => { const d = dateArg(ev(a, 0, r)), n = numAt(a, 1, r); if (!d) return ERR("#VALUE!"); if (isE(n)) return n; const day = d.getUTCDate(); const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + Math.trunc(n), 1)); const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate(); t.setUTCDate(Math.min(day, last)); return isoDay(t); },
  EOMONTH: (a, r) => { const d = dateArg(ev(a, 0, r)), n = numAt(a, 1, r); if (!d) return ERR("#VALUE!"); if (isE(n)) return n; return isoDay(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + Math.trunc(n) + 1, 0))); },
  DATEDIF: (a, r) => {
    const s = dateArg(ev(a, 0, r)), e = dateArg(ev(a, 1, r));
    const u = toStr(ev(a, 2, r)).toUpperCase();
    if (!s || !e) return ERR("#VALUE!");
    if (e < s) return ERR("#NUM!");
    let months = (e.getUTCFullYear() - s.getUTCFullYear()) * 12 + e.getUTCMonth() - s.getUTCMonth();
    if (e.getUTCDate() < s.getUTCDate()) months--;
    if (u === "D") return Math.round((e.getTime() - s.getTime()) / DAY_MS);
    if (u === "M") return months;
    if (u === "Y") return Math.floor(months / 12);
    if (u === "YM") return months % 12;
    return ERR("#NUM!");
  },
  NETWORKDAYS: (a, r) => {
    const s = dateArg(ev(a, 0, r)), e = dateArg(ev(a, 1, r));
    if (!s || !e) return ERR("#VALUE!");
    const [lo, hi] = s <= e ? [s, e] : [e, s];
    let n = 0;
    for (let t = lo.getTime(); t <= hi.getTime(); t += DAY_MS) { const w = new Date(t).getUTCDay(); if (w !== 0 && w !== 6) n++; }
    return s <= e ? n : -n;
  },

  // — Keuangan —
  PMT: (a, r) => { const rate = numAt(a, 0, r), n = numAt(a, 1, r), pv = numAt(a, 2, r), fv = numAt(a, 3, r, 0), t = numAt(a, 4, r, 0); for (const x of [rate, n, pv, fv, t]) if (isE(x)) return x; return n === 0 ? ERR("#NUM!") : pmtOf(rate as number, n as number, pv as number, fv as number, t as number); },
  FV: (a, r) => { const rate = numAt(a, 0, r), n = numAt(a, 1, r), pmt = numAt(a, 2, r), pv = numAt(a, 3, r, 0), t = numAt(a, 4, r, 0); for (const x of [rate, n, pmt, pv, t]) if (isE(x)) return x; const R = rate as number, N = n as number, P = pmt as number, V = pv as number, T = t as number; return R === 0 ? -(V + P * N) : -(V * Math.pow(1 + R, N) + P * (1 + R * T) * ((Math.pow(1 + R, N) - 1) / R)); },
  PV: (a, r) => { const rate = numAt(a, 0, r), n = numAt(a, 1, r), pmt = numAt(a, 2, r), fv = numAt(a, 3, r, 0), t = numAt(a, 4, r, 0); for (const x of [rate, n, pmt, fv, t]) if (isE(x)) return x; const R = rate as number, N = n as number, P = pmt as number, F = fv as number, T = t as number; return R === 0 ? -(F + P * N) : -(F + P * (1 + R * T) * ((Math.pow(1 + R, N) - 1) / R)) / Math.pow(1 + R, N); },
  NPV: (a, r) => { const rate = numAt(a, 0, r); if (isE(rate)) return rate; const flows = nums(a.slice(1).flatMap((x) => flat(x, r))); return flows.reduce((s, v, i) => s + v / Math.pow(1 + rate, i + 1), 0); },
  IRR: (a, r) => {
    const f = nums(flat(a[0], r));
    if (f.length < 2 || !f.some((x) => x < 0) || !f.some((x) => x > 0)) return ERR("#NUM!");
    let rate = 0.1;
    for (let k = 0; k < 100; k++) {
      let v = 0, d = 0;
      f.forEach((c, i) => { v += c / Math.pow(1 + rate, i); d -= (i * c) / Math.pow(1 + rate, i + 1); });
      if (Math.abs(d) < 1e-12) break;
      const next = rate - v / d;
      if (!Number.isFinite(next)) return ERR("#NUM!");
      if (Math.abs(next - rate) < 1e-10) return next;
      rate = next;
    }
    return ERR("#NUM!");
  },
};
Object.assign(FUNCTIONS, EXTRA, { "STDEV.S": EXTRA.STDEV, "STDEV.P": EXTRA.STDEVP, "VAR.S": EXTRA.VAR, "VAR.P": EXTRA.VARP, "MODE.SNGL": EXTRA.MODE, "RANK.EQ": EXTRA.RANK, "PERCENTILE.INC": EXTRA.PERCENTILE, "QUARTILE.INC": EXTRA.QUARTILE });

function evalNode(node: Node, resolve: CellResolver): EvalResult {
  switch (node.kind) {
    case "num":
      return node.value;
    case "err":
      return ERR(node.value as CellErrorValue["error"]);
    case "str":
      return node.value;
    case "bool":
      return node.value;
    case "ref":
      return resolve(node.addr);
    case "range": {
      // A bare range used where a scalar is expected: fall back to its first cell (matches common spreadsheet leniency).
      const values = flattenRange(node, resolve);
      return values.length ? values[0] : null;
    }
    case "unary": {
      const v = toNumber(evalNode(node.arg, resolve));
      if (isErrorValue(v)) return v;
      return node.op === "-" ? -v : v;
    }
    case "percent": {
      const v = toNumber(evalNode(node.arg, resolve));
      if (isErrorValue(v)) return v;
      return v / 100;
    }
    case "binary": {
      if (node.op === "&") {
        const l = evalNode(node.left, resolve);
        if (isErrorValue(l)) return l;
        const r = evalNode(node.right, resolve);
        if (isErrorValue(r)) return r;
        return toStr(l) + toStr(r);
      }
      if (["=", "<>", "<", ">", "<=", ">="].includes(node.op)) {
        const l = evalNode(node.left, resolve);
        if (isErrorValue(l)) return l;
        const r = evalNode(node.right, resolve);
        if (isErrorValue(r)) return r;
        let cmp: number;
        if (typeof l === "number" && typeof r === "number") cmp = l - r;
        else cmp = toStr(l).localeCompare(toStr(r));
        switch (node.op) {
          case "=":
            return cmp === 0;
          case "<>":
            return cmp !== 0;
          case "<":
            return cmp < 0;
          case ">":
            return cmp > 0;
          case "<=":
            return cmp <= 0;
          case ">=":
            return cmp >= 0;
        }
      }
      const l = toNumber(evalNode(node.left, resolve));
      if (isErrorValue(l)) return l;
      const r = toNumber(evalNode(node.right, resolve));
      if (isErrorValue(r)) return r;
      switch (node.op) {
        case "+":
          return l + r;
        case "-":
          return l - r;
        case "*":
          return l * r;
        case "/":
          return r === 0 ? ERR("#DIV/0!") : l / r;
        case "^":
          return Math.pow(l, r);
      }
      return ERR("#VALUE!");
    }
    case "call": {
      if (node.name.startsWith("__NAME__")) return ERR("#NAME?");
      const fn = FUNCTIONS[node.name];
      if (!fn) return ERR("#NAME?");
      try {
        return fn(node.args, resolve);
      } catch {
        return ERR("#VALUE!");
      }
    }
  }
}

/** Parse + evaluate a formula string (without the leading "="). */
export function evaluateFormula(formulaBody: string, resolve: CellResolver): EvalResult {
  try {
    const ast = parseFormula(formulaBody);
    return evalNode(ast, resolve);
  } catch {
    return ERR("#ERROR!");
  }
}

/** Extract every distinct cell address a formula depends on (single refs + range bounds expanded). Used for dependency-graph / cycle detection. */
export function extractDependencies(formulaBody: string): CellAddr[] {
  let ast: Node;
  try {
    ast = parseFormula(formulaBody);
  } catch {
    return [];
  }
  const deps: CellAddr[] = [];
  const walk = (node: Node) => {
    switch (node.kind) {
      case "ref":
        deps.push(node.addr);
        return;
      case "range": {
        const r1 = Math.min(node.from.row, node.to.row);
        const r2 = Math.max(node.from.row, node.to.row);
        const c1 = Math.min(node.from.col, node.to.col);
        const c2 = Math.max(node.from.col, node.to.col);
        for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) deps.push({ col: c, row: r });
        return;
      }
      case "unary":
      case "percent":
        walk(node.arg);
        return;
      case "binary":
        walk(node.left);
        walk(node.right);
        return;
      case "call":
        node.args.forEach(walk);
        return;
      default:
        return;
    }
  };
  walk(ast);
  return deps;
}

// ─── Penulisan ulang referensi (salin/tempel, isi, sisip/hapus baris & kolom) ───
// Aman terhadap teks dalam tanda kutip ("A1") dan nama fungsi (LOG10( ...).
const REF_REWRITE_RE = /((?:'(?:[^']|'')+'|[A-Za-z_][A-Za-z0-9_.]*)!)?(?<![A-Za-z0-9_.$])(\$?)([A-Za-z]{1,3})(\$?)(\d+)(?::(\$?)([A-Za-z]{1,3})(\$?)(\d+))?(?![A-Za-z0-9_(!])/g;

export interface RefMatch {
  sheet?: string;
  from: { col: number; row: number; absCol: boolean; absRow: boolean };
  to?: { col: number; row: number; absCol: boolean; absRow: boolean };
}

function refText(p: { col: number; row: number; absCol: boolean; absRow: boolean }): string {
  return `${p.absCol ? "$" : ""}${colIndexToLabel(p.col)}${p.absRow ? "$" : ""}${p.row + 1}`;
}

/** Menerapkan `fn` pada setiap referensi sel/rentang di rumus (tanpa awalan "="). `fn` mengembalikan RefMatch baru atau null (= #REF!). */
export function rewriteRefs(body: string, fn: (m: RefMatch) => RefMatch | null): string {
  return body
    .split(/("(?:[^"]|"")*")/)
    .map((seg, i) => {
      if (i % 2 === 1) return seg; // literal teks
      return seg.replace(REF_REWRITE_RE, (_all, prefix: string | undefined, a1: string, c1: string, a2: string, r1: string, b1?: string, c2?: string, b2?: string, r2?: string) => {
        const m: RefMatch = {
          sheet: prefix ? prefix.slice(0, -1).replace(/^'|'$/g, "").replace(/''/g, "'") : undefined,
          from: { col: colLabelToIndex(c1.toUpperCase()), row: parseInt(r1, 10) - 1, absCol: a1 === "$", absRow: a2 === "$" },
          to: c2 !== undefined ? { col: colLabelToIndex(c2.toUpperCase()), row: parseInt(r2!, 10) - 1, absCol: b1 === "$", absRow: b2 === "$" } : undefined,
        };
        const out = fn(m);
        if (!out) return "#REF!";
        const pre = prefix ?? "";
        return pre + refText(out.from) + (out.to ? ":" + refText(out.to) : "");
      });
    })
    .join("");
}

/** Menggeser referensi relatif (A1 → B2 dst.) — dipakai saat menyalin/mengisi rumus. */
export function shiftFormula(raw: string, dRow: number, dCol: number): string {
  if (!raw.startsWith("=")) return raw;
  const mv = (p: { col: number; row: number; absCol: boolean; absRow: boolean }) => ({ ...p, col: p.absCol ? p.col : p.col + dCol, row: p.absRow ? p.row : p.row + dRow });
  const out = rewriteRefs(raw.slice(1), (m) => {
    const f = mv(m.from);
    const t = m.to ? mv(m.to) : undefined;
    if (f.col < 0 || f.row < 0 || (t && (t.col < 0 || t.row < 0))) { return null; }
    return { ...m, from: f, to: t };
  });
  return "=" + out;
}

export type StructuralOp =
  | { kind: "insertRow"; at: number; count: number }
  | { kind: "deleteRow"; from: number; to: number }
  | { kind: "insertCol"; at: number; count: number }
  | { kind: "deleteCol"; from: number; to: number };

const norm = (s: string) => s.trim().toLowerCase();

/**
 * Menyesuaikan rumus setelah baris/kolom disisipkan atau dihapus pada `targetSheet`.
 * `formulaSheet` = sheet tempat rumus berada (referensi tanpa awalan merujuk ke sheet itu).
 */
export function adjustFormulaForOp(raw: string, op: StructuralOp, formulaSheet: string, targetSheet: string): string {
  if (!raw.startsWith("=")) return raw;
  const axis: "row" | "col" = op.kind.endsWith("Row") ? "row" : "col";
  const adj = (m: RefMatch): RefMatch | null => {
    if (norm(m.sheet ?? formulaSheet) !== norm(targetSheet)) return m;
    const get = (p: RefMatch["from"]) => p[axis];
    const set = (p: RefMatch["from"], v: number) => ({ ...p, [axis]: v });
    if (op.kind === "insertRow" || op.kind === "insertCol") {
      const shift = (p: RefMatch["from"]) => (get(p) >= op.at ? set(p, get(p) + op.count) : p);
      return { ...m, from: shift(m.from), to: m.to ? shift(m.to) : undefined };
    }
    const { from, to } = op;
    const n = to - from + 1;
    if (!m.to) {
      const v = get(m.from);
      if (v >= from && v <= to) return null;
      return v > to ? { ...m, from: set(m.from, v - n) } : m;
    }
    const a0 = get(m.from), b0 = get(m.to);
    const lo = Math.min(a0, b0), hi = Math.max(a0, b0);
    if (lo >= from && hi <= to) return null; // seluruh rentang terhapus
    const mapEnd = (v: number, isLo: boolean) => (v > to ? v - n : v >= from ? (isLo ? from : from - 1) : v);
    const a = mapEnd(a0, a0 <= b0);
    const b = mapEnd(b0, !(a0 <= b0));
    return { ...m, from: set(m.from, a), to: set(m.to, b) };
  };
  return "=" + rewriteRefs(raw.slice(1), adj);
}
