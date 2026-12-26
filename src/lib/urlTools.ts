import { localDate } from "@/lib/safety";
// Alat URL & alias email (murni).
export const TRACKING_PARAMS = /^(utm_[a-z0-9_]+|fbclid|gclid|gbraid|wbraid|dclid|msclkid|igshid|igsh|mc_eid|mc_cid|_hsenc|_hsmi|yclid|ttclid|twclid|li_fat_id|ref|ref_src|ref_url|si|spm|scid|s_cid|cmpid|cid|vero_id|oly_enc_id|oly_anon_id|mkt_tok)$/i;

export interface ParsedUrl { href: string; protocol: string; username: string; password: string; host: string; hostname: string; port: string; pathname: string; hash: string; params: [string, string][]; origin: string }
export function parseUrl(input: string): ParsedUrl | null {
  const t = input.trim();
  if (!t) return null;
  let u: URL;
  try { u = new URL(/^[a-z][a-z0-9+.-]*:/i.test(t) ? t : `https://${t}`); } catch { return null; }
  return { href: u.href, protocol: u.protocol, username: u.username, password: u.password, host: u.host, hostname: u.hostname, port: u.port, pathname: u.pathname, hash: u.hash, params: [...u.searchParams.entries()], origin: u.origin };
}
export function buildUrl(p: ParsedUrl, params: [string, string][]): string {
  const u = new URL(p.href);
  u.search = "";
  for (const [k, v] of params) if (k !== "") u.searchParams.append(k, v);
  return u.href;
}
export function cleanTracking(input: string): { url: string; removed: string[] } | null {
  const p = parseUrl(input);
  if (!p) return null;
  const removed: string[] = [];
  const kept = p.params.filter(([k]) => { if (TRACKING_PARAMS.test(k)) { removed.push(k); return false; } return true; });
  return { url: buildUrl(p, kept), removed };
}

export type MediaKind = "image" | "video" | "audio" | "pdf" | "youtube" | "vimeo" | "spotify" | "unknown";
export interface MediaInfo { kind: MediaKind; ext: string; id?: string; embed?: string; thumb?: string }
export function detectMedia(input: string): MediaInfo | null {
  const p = parseUrl(input);
  if (!p) return null;
  const host = p.hostname.replace(/^www\./, "").replace(/^m\./, "");
  const path = p.pathname;
  if (host === "youtu.be" || host === "youtube.com" || host === "music.youtube.com" || host === "youtube-nocookie.com") {
    const id = host === "youtu.be" ? path.slice(1).split("/")[0] : (new URL(p.href).searchParams.get("v") ?? /^\/(?:embed|shorts|live)\/([\w-]{6,})/.exec(path)?.[1]);
    if (id && /^[\w-]{6,}$/.test(id)) return { kind: "youtube", ext: "", id, embed: `https://www.youtube-nocookie.com/embed/${id}`, thumb: `https://i.ytimg.com/vi/${id}/hqdefault.jpg` };
  }
  if (host === "vimeo.com") { const id = /^\/(\d+)/.exec(path)?.[1]; if (id) return { kind: "vimeo", ext: "", id, embed: `https://player.vimeo.com/video/${id}` }; }
  if (host === "open.spotify.com") { const m = /^\/(track|album|playlist|episode|show)\/(\w+)/.exec(path); if (m) return { kind: "spotify", ext: "", id: m[2], embed: `https://open.spotify.com/embed/${m[1]}/${m[2]}` }; }
  const ext = /\.([a-z0-9]{2,5})$/i.exec(path)?.[1]?.toLowerCase() ?? "";
  if (/^(png|jpe?g|gif|webp|avif|svg|bmp|ico)$/.test(ext)) return { kind: "image", ext };
  if (/^(mp4|webm|mov|m4v|ogv)$/.test(ext)) return { kind: "video", ext };
  if (/^(mp3|m4a|wav|ogg|oga|flac|aac|opus)$/.test(ext)) return { kind: "audio", ext };
  if (ext === "pdf") return { kind: "pdf", ext };
  return { kind: "unknown", ext };
}

// ───────────────────────────────────────── alias email
export function isEmail(s: string): boolean { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s.trim()); }
const rnd = (n: number): number => { const b = new Uint32Array(1); const lim = Math.floor(2 ** 32 / n) * n; do { crypto.getRandomValues(b); } while (b[0] >= lim); return b[0] % n; };
const ALNUM = "abcdefghijklmnopqrstuvwxyz0123456789";
export const randomTag = (len = 6): string => Array.from({ length: len }, () => ALNUM[rnd(ALNUM.length)]).join("");

/** user+tag@domain */
export function plusAliases(email: string, label: string, count: number, withDate: boolean): string[] {
  const [local, domain] = email.trim().split("@");
  const stamp = localDate().replace(/-/g, "");
  const clean = label.trim().toLowerCase().replace(/[^a-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "");
  return Array.from({ length: count }, () => `${local}+${[clean, withDate ? stamp : "", randomTag(4)].filter(Boolean).join("-")}@${domain}`);
}
/** Varian titik Gmail: a.b.c@gmail.com (acak, unik). */
export function dotVariants(email: string, count: number): string[] {
  const [local, domain] = email.trim().split("@");
  const base = local.replace(/\./g, "");
  if (base.length < 2) return [];
  const slots = base.length - 1;
  const max = Math.min(count, 2 ** slots - 1);
  const out = new Set<string>();
  let guard = 0;
  while (out.size < max && guard++ < 5000) {
    const mask = 1 + rnd(2 ** Math.min(slots, 30) - 1);
    let s = "";
    for (let i = 0; i < base.length; i++) { s += base[i]; if (i < slots && (mask >> i) & 1) s += "."; }
    if (s !== base) out.add(s);
  }
  return [...out].map((l) => `${l}@${domain}`);
}
export function randomAliases(domain: string, prefix: string, count: number): string[] {
  const d = domain.trim().replace(/^@/, "");
  const pre = prefix.trim().toLowerCase().replace(/[^a-z0-9._-]+/g, "") || "gp";
  return Array.from({ length: count }, () => `${pre}-${randomTag(8)}@${d}`);
}
