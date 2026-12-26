// Parser rentang halaman bersama: "1-3,5,8-" · "ganjil/genap" · "akhir" · "5-akhir" · "semua".
// Mengembalikan indeks 0-based + daftar token yang tidak valid (agar UI bisa menjelaskan kenapa).
import { tr } from "@/i18n";

export interface PageParse {
  /** Urutan sesuai input (boleh duplikat) — untuk Atur Ulang. */
  ordered: number[];
  /** Himpunan unik terurut naik — untuk Ekstrak/Hapus/Putar. */
  set: number[];
  /** Token yang tidak valid / di luar jumlah halaman. */
  invalid: string[];
}

const KW_ALL = /^(semua|all|\*)$/i;
const KW_ODD = /^(ganjil|odd)$/i;
const KW_EVEN = /^(genap|even)$/i;
const LAST = "(?:akhir|terakhir|last|end)";

function pos(tok: string, total: number): number | null {
  const t = tok.trim();
  if (new RegExp(`^${LAST}$`, "i").test(t)) return total;
  if (/^\d+$/.test(t)) return parseInt(t, 10);
  return null;
}

export function parsePages(input: string, total: number): PageParse {
  const ordered: number[] = [];
  const invalid: string[] = [];
  const parts = input.split(/[,;\n]+/).map((p) => p.trim()).filter(Boolean);
  for (const part of parts) {
    if (KW_ALL.test(part)) { for (let i = 0; i < total; i++) ordered.push(i); continue; }
    if (KW_ODD.test(part)) { for (let i = 0; i < total; i += 2) ordered.push(i); continue; }
    if (KW_EVEN.test(part)) { for (let i = 1; i < total; i += 2) ordered.push(i); continue; }
    const m = part.match(/^(\S*?)\s*[-–—]\s*(\S*)$/);
    if (m && (m[1] !== "" || m[2] !== "")) {
      let a = m[1] === "" ? 1 : pos(m[1], total);
      let b = m[2] === "" ? total : pos(m[2], total);
      if (a === null || b === null || a < 1 || b < 1 || a > total || b > total) { invalid.push(part); continue; }
      if (a <= b) for (let p = a; p <= b; p++) ordered.push(p - 1);
      else for (let p = a; p >= b; p--) ordered.push(p - 1); // "5-2" = urutan terbalik (berguna di Atur Ulang)
      continue;
    }
    const n = pos(part, total);
    if (n === null || n < 1 || n > total) { invalid.push(part); continue; }
    ordered.push(n - 1);
  }
  const set = Array.from(new Set(ordered)).sort((x, y) => x - y);
  return { ordered, set, invalid };
}

/** Kompatibel dengan fungsi lama (`parsePageSpec`): himpunan unik terurut. */
export function parsePageSpec(input: string, totalPages: number): number[] {
  return parsePages(input, totalPages).set;
}

/** Ubah himpunan indeks (0-based) menjadi teks ringkas "1-3,5,8-9". */
export function formatPageSet(indices: number[]): string {
  const s = Array.from(new Set(indices)).sort((a, b) => a - b);
  const out: string[] = [];
  let i = 0;
  while (i < s.length) {
    let j = i;
    while (j + 1 < s.length && s[j + 1] === s[j] + 1) j++;
    out.push(j > i ? `${s[i] + 1}-${s[j] + 1}` : `${s[i] + 1}`);
    i = j + 1;
  }
  return out.join(",");
}

export function invalidMessage(invalid: string[]): string | null {
  if (!invalid.length) return null;
  return tr("Tidak valid / di luar jumlah halaman: {0}", invalid.slice(0, 4).join(", ") + (invalid.length > 4 ? "…" : ""));
}

/** Pecah teks "1-3; 4-6; 7-" menjadi kelompok rentang (tiap kelompok = satu berkas). */
export function parseRanges(input: string, total: number): { groups: number[][]; invalid: string[] } {
  const groups: number[][] = [];
  const invalid: string[] = [];
  for (const chunk of input.split(/[;\n]+/).map((c) => c.trim()).filter(Boolean)) {
    const r = parsePages(chunk, total);
    invalid.push(...r.invalid);
    if (r.ordered.length) groups.push(r.ordered);
  }
  return { groups, invalid };
}
