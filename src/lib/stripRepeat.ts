/** Hapus pola berulang sampai tidak tersisa (satu kali replace bisa menyisakan tag yang tersusun ulang). */
export function stripAll(s: string, re: RegExp): string {
  let prev: string;
  do { prev = s; s = s.replace(re, ""); } while (s !== prev);
  return s;
}
