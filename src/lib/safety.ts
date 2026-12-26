// Pesan galat aman: hanya teks buatan aplikasi (lewat tr) yang boleh tampil; detail teknis disembunyikan.
const known = new Set<string>();
export function remember(s: string): string {
  known.add(s);
  if (known.size > 3000) known.delete(known.values().next().value!);
  return s;
}
export function safeMsg(e: unknown): string {
  const m = (e as { message?: unknown } | null)?.message;
  return typeof m === "string" && known.has(m) ? m : "";
}

/** Cek berkas terhadap atribut `accept`. Longgar untuk MIME kosong/varian agar berkas sah tidak tertolak. */
export function fileAllowed(f: File, accept?: string): boolean {
  if (!accept || !f.type) return true;
  const name = f.name.toLowerCase();
  const media = /^(audio|video)\//;
  return accept.toLowerCase().split(",").map((t) => t.trim()).some((t) => {
    if (t.startsWith(".")) return name.endsWith(t);
    if (t.endsWith("/*")) return f.type.startsWith(t.slice(0, -1)) || (media.test(t) && media.test(f.type));
    return f.type === t || name.endsWith("." + t.split("/")[1]);
  });
}

/** Tanggal lokal YYYY-MM-DD (toISOString memakai UTC sehingga bisa mundur sehari di Indonesia). */
export function localDate(d = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
