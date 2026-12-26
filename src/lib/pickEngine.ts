// Mesin acak murni (tanpa React) untuk Roda / Undian / Gacha / Dadu / Kelompok / Secret Santa.
// Semua pemilihan memakai crypto.getRandomValues (tidak bias, tidak bisa ditebak) atau — bila pengguna mengisi
// "seed" — PRNG sfc32 yang bisa diulang persis (untuk undian yang perlu diaudit).

export type Rng = () => number; // [0, 1)

export function cryptoRng(): Rng {
  const buf = new Uint32Array(2);
  return () => {
    crypto.getRandomValues(buf);
    // 53 bit presisi → seragam di [0,1)
    return ((buf[0] >>> 5) * 67108864 + (buf[1] >>> 6)) / 9007199254740992;
  };
}

function cyrb128(str: string): [number, number, number, number] {
  let h1 = 1779033703, h2 = 3144134277, h3 = 1013904242, h4 = 2773480762;
  for (let i = 0; i < str.length; i++) {
    const k = str.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  return [(h1 ^ h2 ^ h3 ^ h4) >>> 0, (h2 ^ h1) >>> 0, (h3 ^ h1) >>> 0, (h4 ^ h1) >>> 0];
}

function sfc32(a: number, b: number, c: number, d: number): Rng {
  return () => {
    a >>>= 0; b >>>= 0; c >>>= 0; d >>>= 0;
    const t = (((a + b) | 0) + d) | 0;
    d = (d + 1) | 0;
    a = b ^ (b >>> 9);
    b = (c + (c << 3)) | 0;
    c = (c << 21) | (c >>> 11);
    c = (c + t) | 0;
    return (t >>> 0) / 4294967296;
  };
}

export function seededRng(seed: string): Rng {
  const [a, b, c, d] = cyrb128(seed);
  const r = sfc32(a, b, c, d);
  for (let i = 0; i < 15; i++) r(); // buang keluaran awal
  return r;
}

export const randInt = (rng: Rng, maxExclusive: number): number => Math.min(maxExclusive - 1, Math.floor(rng() * maxExclusive));

export function shuffle<T>(arr: readonly T[], rng: Rng): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = randInt(rng, i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ─────────────────────────────────────────── Daftar entri berbobot

export interface PickEntry {
  /** Nomor baris (0-based) di teks sumber — dipakai untuk menghapus/mengeliminasi baris tertentu. */
  line: number;
  label: string;
  weight: number;
}

const WEIGHT_RE = /^(.*?)\s*(?:\*|×|\t|;)\s*(\d+(?:[.,]\d+)?)\s*$/;
export const MAX_WEIGHT = 1000;

/** "Nama" atau "Nama*3" (juga "Nama;3" / tab dari spreadsheet) → entri berbobot. Baris kosong dilewati. */
export function parseEntries(text: string): PickEntry[] {
  const out: PickEntry[] = [];
  text.split(/\r?\n/).forEach((raw, line) => {
    const t = raw.trim();
    if (!t) return;
    const m = WEIGHT_RE.exec(t);
    if (m && m[1].trim()) {
      const w = Number(m[2].replace(",", "."));
      out.push({ line, label: m[1].trim(), weight: Math.min(MAX_WEIGHT, Math.max(0, Number.isFinite(w) ? w : 1)) });
    } else {
      out.push({ line, label: t, weight: 1 });
    }
  });
  return out;
}

export function weightedIndex(weights: readonly number[], rng: Rng): number {
  let total = 0;
  for (const w of weights) total += w > 0 ? w : 0;
  if (total <= 0) return -1;
  let r = rng() * total;
  for (let i = 0; i < weights.length; i++) {
    const w = weights[i] > 0 ? weights[i] : 0;
    if (w === 0) continue;
    if (r < w) return i;
    r -= w;
  }
  for (let i = weights.length - 1; i >= 0; i--) if (weights[i] > 0) return i; // selisih pembulatan
  return -1;
}

/** Ambil `n` indeks (berbobot). `unique` = tanpa pengulangan. Mengembalikan indeks ke `weights`. */
export function pickIndices(weights: readonly number[], n: number, rng: Rng, unique: boolean): number[] {
  const w = weights.slice();
  const out: number[] = [];
  for (let k = 0; k < n; k++) {
    const i = weightedIndex(w, rng);
    if (i < 0) break;
    out.push(i);
    if (unique) w[i] = 0;
  }
  return out;
}

// ─────────────────────────────────────────── Kelompok & urutan

export function splitGroups<T>(items: readonly T[], mode: "groups" | "size", value: number, rng: Rng, balanced = true): T[][] {
  const n = items.length;
  if (n === 0) return [];
  const v = Math.max(1, Math.floor(value) || 1);
  const k = mode === "groups" ? Math.min(v, n) : Math.ceil(n / Math.min(v, n));
  const sh = shuffle(items, rng);
  const groups: T[][] = Array.from({ length: k }, () => []);
  if (balanced || mode === "groups") {
    sh.forEach((x, i) => groups[i % k].push(x));
  } else {
    const size = Math.min(v, n);
    sh.forEach((x, i) => groups[Math.min(k - 1, Math.floor(i / size))].push(x));
  }
  return groups;
}

/** Secret Santa: tiap orang memberi ke satu orang lain; tidak ada yang memberi ke diri sendiri / pasangan terlarang. */
export function secretSanta(count: number, forbidden: ReadonlySet<string>, rng: Rng): number[] | null {
  if (count < 2) return null;
  const ok = (g: number, r: number) => g !== r && !forbidden.has(`${g}>${r}`);
  for (let attempt = 0; attempt < 3000; attempt++) {
    const perm = shuffle(Array.from({ length: count }, (_, i) => i), rng);
    let good = true;
    for (let i = 0; i < count && good; i++) if (!ok(i, perm[i])) good = false;
    if (good) return perm;
  }
  // Cadangan deterministik: pencarian runut-balik (menjamin hasil bila ada solusi)
  const order = shuffle(Array.from({ length: count }, (_, i) => i), rng);
  const used = new Array<boolean>(count).fill(false);
  const res = new Array<number>(count).fill(-1);
  const cand = shuffle(Array.from({ length: count }, (_, i) => i), rng);
  let steps = 0;
  const bt = (p: number): boolean => {
    if (p === count) return true;
    if (++steps > 200000) return false;
    const g = order[p];
    for (const r of cand) {
      if (used[r] || !ok(g, r)) continue;
      used[r] = true; res[g] = r;
      if (bt(p + 1)) return true;
      used[r] = false; res[g] = -1;
    }
    return false;
  };
  return bt(0) ? res : null;
}

// ─────────────────────────────────────────── Dadu

export interface DiceTermResult {
  label: string;
  sign: 1 | -1;
  sides: number;
  rolls: number[];
  kept: boolean[];
  subtotal: number;
}
export interface DiceResult {
  expr: string;
  terms: DiceTermResult[];
  modifier: number;
  total: number;
}
export type DiceError = "empty" | "invalid" | "limit";

const DICE_TOKEN = /([+-]?)\s*(?:(\d*)\s*[dD]\s*(\d+|%)\s*(?:(kh|kl|k)\s*(\d+))?|(\d+))/iy;

/** Notasi dadu: "2d6+3", "d20", "4d6kh3" (ambil 3 tertinggi), "2d20kl1" (ambil terendah), "d%" = d100. */
export function rollNotation(exprRaw: string, rng: Rng): DiceResult | { error: DiceError } {
  const expr = exprRaw.replace(/\s+/g, "");
  if (!expr) return { error: "empty" };
  const terms: DiceTermResult[] = [];
  let modifier = 0, pos = 0, totalDice = 0;
  const src = exprRaw.trim().replace(/[×*]/g, "");
  DICE_TOKEN.lastIndex = 0;
  while (pos < src.length) {
    DICE_TOKEN.lastIndex = pos;
    const m = DICE_TOKEN.exec(src);
    if (!m || m.index !== pos) {
      if (/^\s+$/.test(src.slice(pos))) break;
      return { error: "invalid" };
    }
    pos = DICE_TOKEN.lastIndex;
    if (terms.length + 1 > 30) return { error: "limit" };
    const sign: 1 | -1 = m[1] === "-" ? -1 : 1;
    if (m[6] !== undefined) {
      const v = Number(m[6]);
      if (v > 1e9) return { error: "limit" };
      modifier += sign * v;
      continue;
    }
    const count = m[2] === "" || m[2] === undefined ? 1 : Number(m[2]);
    const sides = m[3] === "%" ? 100 : Number(m[3]);
    if (count < 1 || count > 100 || sides < 2 || sides > 10000) return { error: "limit" };
    totalDice += count;
    if (totalDice > 300) return { error: "limit" };
    const rolls = Array.from({ length: count }, () => 1 + randInt(rng, sides));
    const kept = new Array<boolean>(count).fill(true);
    let label = `${count}d${m[3] === "%" ? "%" : sides}`;
    if (m[4]) {
      const mode = m[4].toLowerCase() === "kl" ? "l" : "h";
      const keep = Math.max(0, Math.min(count, Number(m[5] ?? "1")));
      label += `k${mode}${keep}`;
      const order = rolls.map((v, i) => [v, i] as const).sort((a, b) => (mode === "h" ? b[0] - a[0] : a[0] - b[0]));
      kept.fill(false);
      for (let j = 0; j < keep; j++) kept[order[j][1]] = true;
    }
    const subtotal = rolls.reduce((s, v, i) => s + (kept[i] ? v : 0), 0) * sign;
    terms.push({ label: (sign < 0 ? "−" : "") + label, sign, sides, rolls, kept, subtotal });
  }
  if (!terms.length && modifier === 0 && !/\d/.test(expr)) return { error: "invalid" };
  const total = terms.reduce((s, t) => s + t.subtotal, 0) + modifier;
  return { expr: exprRaw.trim(), terms, modifier, total };
}

// ─────────────────────────────────────────── Gacha

export type Rarity = "N" | "R" | "SR" | "SSR";
export const RARITIES: readonly Rarity[] = ["N", "R", "SR", "SSR"] as const;
const RANK: Record<Rarity, number> = { N: 0, R: 1, SR: 2, SSR: 3 };

export interface GachaConfig {
  rates: Record<Rarity, number>;
  /** Tarikan ke-N tanpa SSR → SSR dijamin (0 = nonaktif). */
  hardPity: number;
  /** Paket 10x menjamin minimal 1 item R atau lebih. */
  guaranteeTen: boolean;
  items: Record<Rarity, PickEntry[]>;
}
export interface GachaState { sinceTop: number }
export interface GachaPull { rarity: Rarity; label: string; pity: boolean }

export function gachaPullOnce(cfg: GachaConfig, st: GachaState, rng: Rng, forceMinRank = 0): GachaPull | null {
  const avail = RARITIES.filter((r) => cfg.items[r].some((e) => e.weight > 0) && cfg.rates[r] > 0);
  if (!avail.length) return null;
  let rarity: Rarity;
  let pity = false;
  const topAvail = cfg.items.SSR.some((e) => e.weight > 0);
  if (cfg.hardPity > 0 && topAvail && st.sinceTop + 1 >= cfg.hardPity) {
    rarity = "SSR"; pity = true;
  } else {
    let pool = avail;
    if (forceMinRank > 0) {
      const f = avail.filter((r) => RANK[r] >= forceMinRank);
      if (f.length) pool = f;
    }
    rarity = pool[weightedIndex(pool.map((r) => cfg.rates[r]), rng)] ?? pool[0];
  }
  const list = cfg.items[rarity];
  const idx = weightedIndex(list.map((e) => e.weight), rng);
  if (idx < 0) return null;
  return { rarity, label: list[idx].label, pity };
}
