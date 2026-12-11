// Gamato Piranti — pembaca & penghapus metadata gambar (JPEG, PNG, WebP) tanpa dependensi.
// Penghapusan bersifat LOSSLESS: byte piksel tidak disentuh (tidak ada re-encode), hanya segmen metadata dibuang.
import { tr } from "@/i18n";

export type MetaKind = "jpeg" | "png" | "webp" | "other";

export interface MetaItem {
  label: string;
  value: string;
  /** Berpotensi membocorkan privasi (lokasi, perangkat, nama, waktu). */
  sensitive?: boolean;
}

export interface MetaReport {
  kind: MetaKind;
  items: MetaItem[];
  /** Ada koordinat GPS. */
  gps?: { lat: number; lon: number; alt?: number };
  orientation: number;
  /** Total byte metadata yang akan dibuang. */
  removable: number;
  hasThumbnail: boolean;
}

export function sniffKind(b: Uint8Array): MetaKind {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8) return "jpeg";
  if (b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "png";
  if (b.length > 12 && ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 4) === "WEBP") return "webp";
  return "other";
}

function ascii(b: Uint8Array, off: number, len: number): string {
  let s = "";
  for (let i = off; i < off + len && i < b.length; i++) s += String.fromCharCode(b[i]);
  return s;
}

// ───────────────────────── TIFF / EXIF ─────────────────────────

const TAGS: Record<number, [string, boolean]> = {
  0x010e: ["Deskripsi gambar", true],
  0x010f: ["Merek kamera/perangkat", true],
  0x0110: ["Model kamera/perangkat", true],
  0x0112: ["Orientasi", false],
  0x0131: ["Perangkat lunak", true],
  0x0132: ["Tanggal & waktu", true],
  0x013b: ["Pembuat (artist)", true],
  0x8298: ["Hak cipta", true],
  0x829a: ["Waktu eksposur", false],
  0x829d: ["Bukaan (f)", false],
  0x8827: ["ISO", false],
  0x9003: ["Tanggal asli pemotretan", true],
  0x9004: ["Tanggal digitalisasi", true],
  0x9286: ["Komentar pengguna", true],
  0x920a: ["Panjang fokus (mm)", false],
  0xa430: ["Nama pemilik kamera", true],
  0xa431: ["Nomor seri bodi", true],
  0xa434: ["Model lensa", true],
  0xa435: ["Nomor seri lensa", true],
  0xa420: ["ID unik gambar", true],
};
const TYPE_SIZE = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8];

interface TiffResult {
  items: MetaItem[];
  gps?: { lat: number; lon: number; alt?: number };
  orientation: number;
  hasThumbnail: boolean;
}

function parseTiff(b: Uint8Array, start: number): TiffResult {
  const res: TiffResult = { items: [], orientation: 1, hasThumbnail: false };
  if (start + 8 > b.length) return res;
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const le = b[start] === 0x49;
  if (!(b[start] === 0x49 || b[start] === 0x4d)) return res;
  const u16 = (o: number) => dv.getUint16(o, le);
  const u32 = (o: number) => dv.getUint32(o, le);
  const readVals = (entryOff: number): (number | string)[] | null => {
    const type = u16(entryOff + 2);
    const count = u32(entryOff + 4);
    const size = (TYPE_SIZE[type] ?? 0) * count;
    if (!size || count > 4096) return null;
    const dataOff = size <= 4 ? entryOff + 8 : start + u32(entryOff + 8);
    if (dataOff + size > b.length) return null;
    if (type === 2) return [ascii(b, dataOff, count).replace(/\0+$/g, "").trim()];
    if (type === 7) return [ascii(b, dataOff, Math.min(count, 256)).replace(/[^\x20-\x7e]/g, "").trim()];
    const out: (number | string)[] = [];
    for (let i = 0; i < count; i++) {
      const o = dataOff + i * TYPE_SIZE[type];
      if (type === 1) out.push(b[o]);
      else if (type === 3) out.push(u16(o));
      else if (type === 4) out.push(u32(o));
      else if (type === 5) out.push(u32(o + 4) ? u32(o) / u32(o + 4) : 0);
      else if (type === 9) out.push(dv.getInt32(o, le));
      else if (type === 10) out.push(dv.getInt32(o + 4, le) ? dv.getInt32(o, le) / dv.getInt32(o + 4, le) : 0);
      else out.push(0);
    }
    return out;
  };
  const readIfd = (rel: number, kind: "main" | "exif" | "gps", depth = 0) => {
    const off = start + rel;
    if (depth > 3 || off + 2 > b.length) return null;
    const n = u16(off);
    if (n > 512) return null;
    const entries: Record<number, (number | string)[]> = {};
    for (let i = 0; i < n; i++) {
      const eo = off + 2 + i * 12;
      if (eo + 12 > b.length) break;
      const tag = u16(eo);
      if (kind === "main" && tag === 0x8769) {
        const v = u32(eo + 8);
        readIfd(v, "exif", depth + 1);
        continue;
      }
      if (kind === "main" && tag === 0x8825) {
        const v = u32(eo + 8);
        const g = readIfd(v, "gps", depth + 1);
        if (g) {
          const lat = g[2] as number[] | undefined;
          const lon = g[4] as number[] | undefined;
          if (lat && lon && lat.length >= 3 && lon.length >= 3) {
            let la = (lat[0] as number) + (lat[1] as number) / 60 + (lat[2] as number) / 3600;
            let lo = (lon[0] as number) + (lon[1] as number) / 60 + (lon[2] as number) / 3600;
            if (String(g[1]?.[0] ?? "N").toUpperCase().startsWith("S")) la = -la;
            if (String(g[3]?.[0] ?? "E").toUpperCase().startsWith("W")) lo = -lo;
            const altv = g[6]?.[0];
            res.gps = { lat: la, lon: lo, alt: typeof altv === "number" ? (g[5]?.[0] === 1 ? -altv : altv) : undefined };
          }
        }
        continue;
      }
      const vals = readVals(eo);
      if (!vals) continue;
      (entries as any)[tag] = vals;
      if (kind === "gps") continue;
      if (tag === 0x0112) res.orientation = Number(vals[0]) || 1;
      const def = TAGS[tag];
      if (def && String(vals[0] ?? "") !== "") {
        let v = vals.length > 1 && tag !== 0x9286 ? vals.join(", ") : String(vals[0]);
        if (tag === 0x829a && typeof vals[0] === "number") v = vals[0] < 1 && vals[0] > 0 ? `1/${Math.round(1 / vals[0])} s` : `${vals[0]} s`;
        if (tag === 0x829d && typeof vals[0] === "number") v = `f/${(vals[0] as number).toFixed(1)}`;
        if (tag === 0x920a && typeof vals[0] === "number") v = (vals[0] as number).toFixed(1);
        if (tag === 0x0112) v = String(vals[0]);
        res.items.push({ label: tr(def[0]), value: v, sensitive: def[1] });
      }
    }
    // IFD berikutnya (IFD1 = thumbnail) hanya untuk IFD utama.
    if (kind === "main") {
      const next = off + 2 + n * 12;
      if (next + 4 <= b.length && u32(next) > 0) res.hasThumbnail = true;
    }
    return entries;
  };
  readIfd(u32(start + 4), "main");
  return res;
}

// ───────────────────────── Pembaca ─────────────────────────

export function readMeta(b: Uint8Array): MetaReport {
  const kind = sniffKind(b);
  const rep: MetaReport = { kind, items: [], orientation: 1, removable: 0, hasThumbnail: false };
  const merge = (t: TiffResult) => {
    rep.items.push(...t.items);
    rep.gps = t.gps ?? rep.gps;
    rep.orientation = t.orientation;
    rep.hasThumbnail = t.hasThumbnail;
  };
  if (kind === "jpeg") {
    let i = 2;
    while (i + 4 < b.length && b[i] === 0xff) {
      const m = b[i + 1];
      if (m === 0xff) { i++; continue; }
      if (m === 0xda || m === 0xd9) break;
      if ((m >= 0xd0 && m <= 0xd7) || m === 0x01) { i += 2; continue; }
      const len = (b[i + 2] << 8) | b[i + 3];
      const seg = i + 4;
      if (m === 0xe1 && ascii(b, seg, 6) === "Exif\0\0") {
        merge(parseTiff(b, seg + 6));
        rep.removable += len + 2;
      } else if (m === 0xe1 && ascii(b, seg, 28).startsWith("http://ns.adobe.com/xap/1.0/")) {
        rep.items.push({ label: tr("Data XMP"), value: tr("{0} byte (bisa memuat riwayat edit, nama, lokasi)", len), sensitive: true });
        rep.removable += len + 2;
      } else if (m === 0xe2 && ascii(b, seg, 11) === "ICC_PROFILE") {
        rep.items.push({ label: tr("Profil warna ICC"), value: tr("{0} byte (tidak sensitif)", len) });
      } else if (m === 0xed) {
        rep.items.push({ label: tr("Data IPTC/Photoshop"), value: tr("{0} byte (bisa memuat byline, keterangan, lokasi)", len), sensitive: true });
        rep.removable += len + 2;
      } else if (m === 0xfe) {
        rep.items.push({ label: tr("Komentar JPEG"), value: ascii(b, seg, Math.min(len - 2, 120)), sensitive: true });
        rep.removable += len + 2;
      } else if (m >= 0xe3 && m <= 0xef && m !== 0xee) {
        rep.items.push({ label: tr("Segmen aplikasi APP{0}", m - 0xe0), value: tr("{0} byte", len), sensitive: true });
        rep.removable += len + 2;
      }
      i += 2 + len;
    }
  } else if (kind === "png") {
    let i = 8;
    while (i + 8 <= b.length) {
      const len = ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
      const type = ascii(b, i + 4, 4);
      const data = i + 8;
      if (type === "eXIf") {
        merge(parseTiff(b, data));
        rep.removable += len + 12;
      } else if (type === "tEXt" || type === "iTXt" || type === "zTXt") {
        const nul = b.indexOf(0, data);
        const key = ascii(b, data, Math.max(0, Math.min(nul - data, 40)));
        rep.items.push({ label: tr("Teks PNG: {0}", key), value: type === "tEXt" ? ascii(b, nul + 1, Math.min(len - (nul - data) - 1, 120)) : tr("{0} byte (terkompresi)", len), sensitive: true });
        rep.removable += len + 12;
      } else if (type === "tIME") {
        rep.items.push({ label: tr("Waktu modifikasi"), value: `${(b[data] << 8) | b[data + 1]}-${b[data + 2]}-${b[data + 3]}`, sensitive: true });
        rep.removable += len + 12;
      }
      if (type === "IEND") break;
      i += 12 + len;
    }
  } else if (kind === "webp") {
    let i = 12;
    while (i + 8 <= b.length) {
      const type = ascii(b, i, 4);
      const len = b[i + 4] | (b[i + 5] << 8) | (b[i + 6] << 16) | (b[i + 7] << 24);
      const data = i + 8;
      if (type === "EXIF") {
        merge(parseTiff(b, ascii(b, data, 6) === "Exif\0\0" ? data + 6 : data));
        rep.removable += len + 8;
      } else if (type === "XMP ") {
        rep.items.push({ label: tr("Data XMP"), value: tr("{0} byte (bisa memuat riwayat edit, nama, lokasi)", len), sensitive: true });
        rep.removable += len + 8;
      }
      i += 8 + len + (len & 1);
    }
  }
  return rep;
}

// ───────────────────────── Penghapus (lossless) ─────────────────────────

export interface StripOptions {
  keepOrientation: boolean;
  keepIcc: boolean;
}

export interface StripResult {
  bytes: Uint8Array;
  /** Orientasi ≠ 1 tapi format tidak bisa menyimpannya → pemanggil harus "membakar" rotasi ke piksel. */
  needsBake: boolean;
}

function concat(parts: Uint8Array[]): Uint8Array {
  let n = 0;
  for (const p of parts) n += p.length;
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

function minimalExif(orientation: number): Uint8Array {
  // APP1 "Exif\0\0" + TIFF big-endian dengan satu tag Orientation.
  const tiff = [0x4d, 0x4d, 0, 0x2a, 0, 0, 0, 8, 0, 1, 0x01, 0x12, 0, 3, 0, 0, 0, 1, 0, orientation, 0, 0, 0, 0, 0, 0];
  const body = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff];
  const len = body.length + 2;
  return new Uint8Array([0xff, 0xe1, (len >> 8) & 255, len & 255, ...body]);
}

function stripJpeg(b: Uint8Array, o: StripOptions, orientation: number): StripResult {
  const parts: Uint8Array[] = [b.subarray(0, 2)];
  let i = 2;
  let exifInserted = !(o.keepOrientation && orientation > 1);
  const insertExif = () => {
    if (!exifInserted) {
      parts.push(minimalExif(orientation));
      exifInserted = true;
    }
  };
  while (i + 1 < b.length) {
    if (b[i] !== 0xff) {
      parts.push(b.subarray(i));
      break;
    }
    const m = b[i + 1];
    if (m === 0xff) { i++; continue; }
    if (m === 0xda) {
      insertExif();
      const hl = (b[i + 2] << 8) | b[i + 3];
      let end = b.length;
      for (let j = i + 2 + hl; j + 1 < b.length; j++) {
        if (b[j] === 0xff && b[j + 1] === 0xd9) { end = j + 2; break; }
      }
      parts.push(b.subarray(i, end));
      break;
    }
    if (m === 0xd9) { insertExif(); parts.push(b.subarray(i, i + 2)); break; }
    if ((m >= 0xd0 && m <= 0xd8) || m === 0x01) { parts.push(b.subarray(i, i + 2)); i += 2; continue; }
    const len = (b[i + 2] << 8) | b[i + 3];
    const seg = b.subarray(i, i + 2 + len);
    let keep = true;
    if (m === 0xe1 || m === 0xed || m === 0xfe) keep = false;
    else if (m === 0xe2) keep = o.keepIcc && ascii(b, i + 4, 11) === "ICC_PROFILE";
    else if (m >= 0xe3 && m <= 0xef && m !== 0xee) keep = false;
    if (keep) parts.push(seg);
    if (m === 0xe0) insertExif(); // letakkan EXIF minimal tepat setelah JFIF
    i += 2 + len;
  }
  return { bytes: concat(parts), needsBake: false };
}

function stripPng(b: Uint8Array, o: StripOptions, orientation: number): StripResult {
  const KEEP = new Set(["IHDR", "PLTE", "IDAT", "IEND", "tRNS", "gAMA", "cHRM", "sRGB", "sBIT", "bKGD", "pHYs", "acTL", "fcTL", "fdAT", "cICP", "mDCv", "cLLi"]);
  const parts: Uint8Array[] = [b.subarray(0, 8)];
  let i = 8;
  while (i + 8 <= b.length) {
    const len = ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
    const type = ascii(b, i + 4, 4);
    const end = Math.min(b.length, i + 12 + len);
    if (KEEP.has(type) || (type === "iCCP" && o.keepIcc)) parts.push(b.subarray(i, end));
    if (type === "IEND") break;
    i = end;
  }
  return { bytes: concat(parts), needsBake: o.keepOrientation && orientation > 1 };
}

function stripWebp(b: Uint8Array, o: StripOptions, orientation: number): StripResult {
  const parts: Uint8Array[] = [];
  let i = 12;
  while (i + 8 <= b.length) {
    const type = ascii(b, i, 4);
    const len = (b[i + 4] | (b[i + 5] << 8) | (b[i + 6] << 16) | (b[i + 7] << 24)) >>> 0;
    const end = Math.min(b.length, i + 8 + len + (len & 1));
    if (type === "EXIF" || type === "XMP " || (type === "ICCP" && !o.keepIcc)) {
      /* buang */
    } else {
      const chunk = b.slice(i, end);
      if (type === "VP8X" && chunk.length > 8) {
        chunk[8] &= ~(0x08 | 0x04 | (o.keepIcc ? 0 : 0x20)); // bendera EXIF, XMP, (ICC)
      }
      parts.push(chunk);
    }
    i = end;
  }
  const body = concat(parts);
  const head = new Uint8Array(12);
  head.set(b.subarray(0, 12));
  const size = body.length + 4;
  head[4] = size & 255;
  head[5] = (size >> 8) & 255;
  head[6] = (size >> 16) & 255;
  head[7] = (size >> 24) & 255;
  return { bytes: concat([head, body]), needsBake: o.keepOrientation && orientation > 1 };
}

/** null bila format tidak didukung penghapusan lossless (pemanggil jatuh ke re-encode kanvas). */
export function stripMeta(b: Uint8Array, o: StripOptions): StripResult | null {
  const rep = readMeta(b);
  if (rep.kind === "jpeg") return stripJpeg(b, o, rep.orientation);
  if (rep.kind === "png") return stripPng(b, o, rep.orientation);
  if (rep.kind === "webp") return stripWebp(b, o, rep.orientation);
  return null;
}
