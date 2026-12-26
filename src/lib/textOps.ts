// Operasi teks per-baris untuk alat "Teks & Data Lab". Murni (tanpa React) sehingga mudah diuji.

export type OpId =
  | "trim" | "collapse" | "removeEmpty" | "dedupe" | "sort" | "reverse" | "shuffle" | "number" | "prefix" | "suffix" | "wrap"
  | "case" | "replace" | "keep" | "drop" | "extract" | "join" | "split" | "slice" | "noAccent" | "slug" | "truncate";

export type Params = Record<string, string | boolean>;

const MAX = 2_000_000;
const isTrue = (v: string | boolean | undefined) => v === true || v === "true";
const words = (s: string): string[] => s.normalize("NFKD").replace(/[\u0300-\u036f]/g, (m) => m).split(/[^\p{L}\p{N}]+|(?<=\p{Ll})(?=\p{Lu})/u).filter(Boolean);

function cryptoShuffle<T>(a: T[]): T[] {
  const r = a.slice();
  const buf = new Uint32Array(1);
  for (let i = r.length - 1; i > 0; i--) { crypto.getRandomValues(buf); const j = buf[0] % (i + 1); [r[i], r[j]] = [r[j], r[i]]; }
  return r;
}

export function escapeRegExp(s: string): string { return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }

export function buildRegex(pattern: string, opts: { regex: boolean; caseSens: boolean; whole?: boolean; global?: boolean }): RegExp {
  let src = opts.regex ? pattern : escapeRegExp(pattern);
  if (opts.whole) src = `(?<![\\p{L}\\p{N}_])(?:${src})(?![\\p{L}\\p{N}_])`;
  return new RegExp(src, `${opts.global === false ? "" : "g"}${opts.caseSens ? "" : "i"}u`);
}

const EXTRACT: Record<string, RegExp> = {
  email: /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g,
  url: /https?:\/\/[^\s<>"')\]]+/g,
  number: /-?\d+(?:[.,]\d+)*/g,
  phone: /(?:\+62|62|0)8[1-9][0-9]{6,10}|\+?\d[\d\s().-]{7,}\d/g,
  hashtag: /#[\p{L}\p{N}_]+/gu,
  mention: /@[\p{L}\p{N}_.]+/gu,
};

/** Terapkan satu operasi. Melempar Error("regex") bila pola salah. */
export function runOp(text: string, op: OpId, p: Params): string {
  if (text.length > MAX) throw new Error("size");
  const lines = text.split(/\r?\n/);
  const out = (l: string[]) => l.join("\n");
  switch (op) {
    case "trim": return out(lines.map((l) => l.trim()));
    case "collapse": return out(lines.map((l) => l.replace(/[ \t\u00a0]+/g, " ")));
    case "removeEmpty": return out(lines.filter((l) => l.trim() !== ""));
    case "dedupe": {
      const ci = isTrue(p.ci), seen = new Set<string>();
      const consecutive = p.mode === "consecutive";
      if (consecutive) return out(lines.filter((l, i) => i === 0 || (ci ? l.toLowerCase() !== lines[i - 1].toLowerCase() : l !== lines[i - 1])));
      return out(lines.filter((l) => { const k = ci ? l.toLowerCase() : l; if (seen.has(k)) return false; seen.add(k); return true; }));
    }
    case "sort": {
      const how = String(p.how ?? "az");
      const num = (l: string) => { const m = /-?\d+(?:[.,]\d+)?/.exec(l); return m ? Number(m[0].replace(",", ".")) : NaN; };
      const cmpText = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: "base" });
      const s = lines.slice();
      if (how === "az") s.sort(cmpText);
      else if (how === "za") s.sort((a, b) => cmpText(b, a));
      else if (how === "natural") s.sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" }));
      else if (how === "num" || how === "numdesc") s.sort((a, b) => { const x = num(a), y = num(b); if (Number.isNaN(x) && Number.isNaN(y)) return 0; if (Number.isNaN(x)) return 1; if (Number.isNaN(y)) return -1; return how === "num" ? x - y : y - x; });
      else if (how === "len") s.sort((a, b) => a.length - b.length);
      else if (how === "lendesc") s.sort((a, b) => b.length - a.length);
      return out(s);
    }
    case "reverse": return isTrue(p.chars) ? out(lines.map((l) => Array.from(l).reverse().join(""))) : out(lines.slice().reverse());
    case "shuffle": return out(cryptoShuffle(lines));
    case "number": {
      const start = Number(p.start) || 1, fmt = String(p.format ?? "{n}. ");
      const pad = isTrue(p.pad) ? String(start + lines.length - 1).length : 0;
      let n = start;
      return out(lines.map((l) => (l.trim() === "" && isTrue(p.skipEmpty) ? l : `${fmt.replace("{n}", String(n++).padStart(pad, "0"))}${l}`)));
    }
    case "prefix": return out(lines.map((l) => (l === "" && isTrue(p.skipEmpty) ? l : `${p.text ?? ""}${l}`)));
    case "suffix": return out(lines.map((l) => (l === "" && isTrue(p.skipEmpty) ? l : `${l}${p.text ?? ""}`)));
    case "wrap": return out(lines.map((l) => (l === "" && isTrue(p.skipEmpty) ? l : `${p.left ?? ""}${l}${p.right ?? ""}`)));
    case "case": {
      const how = String(p.how ?? "upper");
      const f = (l: string): string => {
        switch (how) {
          case "upper": return l.toUpperCase();
          case "lower": return l.toLowerCase();
          case "title": return l.toLowerCase().replace(/(^|[\s\-_/([])(\p{L})/gu, (_m, a: string, c: string) => a + c.toUpperCase());
          case "sentence": return l.toLowerCase().replace(/(^\s*|[.!?]\s+)(\p{L})/gu, (_m, a: string, c: string) => a + c.toUpperCase());
          case "camel": { const w = words(l).map((x) => x.toLowerCase()); return w.map((x, i) => (i ? x[0].toUpperCase() + x.slice(1) : x)).join(""); }
          case "pascal": return words(l).map((x) => x[0].toUpperCase() + x.slice(1).toLowerCase()).join("");
          case "snake": return words(l).map((x) => x.toLowerCase()).join("_");
          case "kebab": return words(l).map((x) => x.toLowerCase()).join("-");
          case "swap": return Array.from(l).map((c) => (c === c.toUpperCase() ? c.toLowerCase() : c.toUpperCase())).join("");
          default: return l;
        }
      };
      return out(lines.map(f));
    }
    case "replace": {
      const find = String(p.find ?? "");
      if (!find) return text;
      let re: RegExp;
      try { re = buildRegex(find, { regex: isTrue(p.regex), caseSens: isTrue(p.caseSens), whole: isTrue(p.whole) }); } catch { throw new Error("regex"); }
      const rep = String(p.rep ?? "").replace(/\\n/g, "\n").replace(/\\t/g, "\t");
      return text.replace(re, isTrue(p.regex) ? rep : rep.replace(/\$/g, "$$$$"));
    }
    case "keep": case "drop": {
      const pat = String(p.text ?? "");
      if (!pat) return text;
      let re: RegExp;
      try { re = buildRegex(pat, { regex: isTrue(p.regex), caseSens: isTrue(p.caseSens), global: false }); } catch { throw new Error("regex"); }
      return out(lines.filter((l) => re.test(l) === (op === "keep")));
    }
    case "extract": {
      const re = EXTRACT[String(p.what ?? "email")];
      const found = text.match(new RegExp(re.source, re.flags)) ?? [];
      const clean = String(p.what) === "phone" ? found.map((x) => x.trim()) : found;
      return out(isTrue(p.unique) ? Array.from(new Set(clean)) : clean);
    }
    case "join": return lines.join(String(p.sep ?? ", ").replace(/\\n/g, "\n").replace(/\\t/g, "\t"));
    case "split": {
      const sep = String(p.sep ?? ",").replace(/\\n/g, "\n").replace(/\\t/g, "\t");
      if (!sep) return text;
      const parts = text.split(sep);
      return out(isTrue(p.trim) ? parts.map((x) => x.trim()) : parts);
    }
    case "slice": {
      const mode = String(p.mode ?? "first"), n = Math.max(0, Math.floor(Number(p.n) || 0));
      if (mode === "first") return out(lines.slice(0, n));
      if (mode === "last") return out(n === 0 ? [] : lines.slice(-n));
      if (mode === "skipFirst") return out(lines.slice(n));
      return out(lines.filter((_l, i) => (i + 1) % Math.max(1, n) === 0)); // setiap baris ke-n
    }
    case "noAccent": return out(lines.map((l) => l.normalize("NFD").replace(/[\u0300-\u036f]/g, "")));
    case "slug": return out(lines.map((l) => l.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")));
    case "truncate": { const n = Math.max(1, Math.floor(Number(p.n) || 80)); return out(lines.map((l) => (Array.from(l).length > n ? Array.from(l).slice(0, n).join("") + (isTrue(p.ellipsis) ? "…" : "") : l))); }
  }
}

export interface TextStats { lines: number; nonEmpty: number; words: number; chars: number; charsNoSpace: number; unique: number; bytes: number }
export function textStats(t: string): TextStats {
  const lines = t === "" ? [] : t.split(/\r?\n/);
  const ne = lines.filter((l) => l.trim() !== "");
  return {
    lines: lines.length, nonEmpty: ne.length, words: (t.match(/\S+/g) ?? []).length, chars: Array.from(t).length,
    charsNoSpace: Array.from(t.replace(/\s/g, "")).length, unique: new Set(ne).size, bytes: new TextEncoder().encode(t).length,
  };
}

export interface SetResult { union: string[]; inter: string[]; onlyA: string[]; onlyB: string[]; sym: string[] }
export function compareLists(a: string, b: string, ci: boolean, trim: boolean): SetResult {
  const norm = (l: string) => { const t = trim ? l.trim() : l; return ci ? t.toLowerCase() : t; };
  const parse = (s: string) => { const m = new Map<string, string>(); for (const l of s.split(/\r?\n/)) { const k = norm(l); if (k === "") continue; if (!m.has(k)) m.set(k, trim ? l.trim() : l); } return m; };
  const A = parse(a), B = parse(b);
  const onlyA = [...A].filter(([k]) => !B.has(k)).map(([, v]) => v);
  const onlyB = [...B].filter(([k]) => !A.has(k)).map(([, v]) => v);
  const inter = [...A].filter(([k]) => B.has(k)).map(([, v]) => v);
  return { union: [...A.values(), ...onlyB], inter, onlyA, onlyB, sym: [...onlyA, ...onlyB] };
}
