// Model data Stempel Maker. Semua ukuran dalam MILIMETER, titik (0,0) = pusat stempel,
// sehingga pratinjau layar dan ekspor (PNG/SVG/PDF di DPI apa pun) identik.
import { tr } from "@/i18n";

export type StampShape = "circle" | "oval" | "rect" | "rounded" | "hexagon" | "octagon" | "triangle" | "diamond" | "shield" | "none";
export type FrameStyle = "solid" | "double" | "dashed" | "dotted" | "serrated" | "scallop" | "rope";
export type SymbolKind = "star" | "star6" | "dot" | "diamond" | "check" | "cross" | "heart" | "shield" | "crown" | "flower" | "gear" | "laurel" | "bolt" | "leaf" | "phone" | "home";
export type InkMode = "auto" | "threshold" | "adaptive" | "color" | "edges" | "halftone" | "original";
export type DateFormat = "long" | "short" | "numeric" | "dot" | "iso";

export interface InkParams {
  mode: InkMode;
  threshold: number;      // 1..254 — ambang hitam/putih (atau sensitivitas garis/warna)
  autoThreshold: boolean; // Otsu
  brightness: number;     // -100..100
  contrast: number;       // -100..100
  invert: boolean;
  removeBg: number;       // 0..100 — toleransi hapus latar (mode warna asli)
  despeckle: number;      // 0..100 — buang bintik kecil
  thickness: number;      // -4..4 — tebal/tipiskan garis (piksel sumber)
  dot: number;            // 3..16 — ukuran raster halftone
  crop: [number, number, number, number]; // kiri, atas, kanan, bawah (%) sumber
  autoTrim: boolean;
}

export const DEFAULT_INK: InkParams = {
  mode: "auto", threshold: 128, autoThreshold: true, brightness: 0, contrast: 0, invert: false,
  removeBg: 30, despeckle: 8, thickness: 0, dot: 7, crop: [0, 0, 0, 0], autoTrim: true,
};

interface Base {
  id: string;
  x: number; y: number;
  rotation: number;       // derajat, searah jarum jam
  visible: boolean;
  locked?: boolean;
  color?: string;         // "" / undefined = ikut warna tinta utama
  knockout?: boolean;     // "negatif": melubangi tinta di bawahnya
}
export interface FrameLayer extends Base { type: "frame"; inset: number; width: number; style: FrameStyle; fill: boolean }
export interface ArcLayer extends Base {
  type: "arc"; text: string; side: "top" | "bottom"; inset: number; size: number; font: string;
  bold: boolean; italic: boolean; upper: boolean; spacing: number; spread: number;
}
export interface TextLayer extends Base {
  type: "text"; text: string; size: number; font: string; bold: boolean; italic: boolean; upper: boolean;
  spacing: number; align: "left" | "center" | "right"; lineHeight: number; maxWidth: number;
  box: "none" | "solid" | "double" | "rounded"; boxPad: number; boxWidth: number;
}
export interface SymbolLayer extends Base { type: "symbol"; symbol: SymbolKind; size: number; mirror: boolean }
export interface LineLayer extends Base { type: "line"; length: number; width: number; dashed: boolean }
export interface ImageLayer extends Base { type: "image"; asset: string; size: number; clip: "none" | "circle" | "square"; ink: InkParams }
export interface QrLayer extends Base { type: "qr"; content: string; size: number }

export type StampLayer = FrameLayer | ArcLayer | TextLayer | SymbolLayer | LineLayer | ImageLayer | QrLayer;
export type LayerType = StampLayer["type"];

export interface StampEffects {
  wear: number;     // 0..100 — tinta aus / bolong
  grain: number;    // 0..100 — butiran tinta
  rough: number;    // 0..100 — tepi tidak rata
  bleed: number;    // 0..100 — tinta melebar
  pressure: number; // 0..100 — tekanan tidak merata
  double: number;   // 0..100 — bayangan cap ganda
  opacity: number;  // 10..100
  seed: number;
}
export const NO_EFFECTS: StampEffects = { wear: 0, grain: 0, rough: 0, bleed: 0, pressure: 0, double: 0, opacity: 100, seed: 7 };

export interface StampDesign {
  v: 1;
  name: string;
  shape: StampShape;
  wMm: number;
  hMm: number;
  color: string;
  tilt: number;
  effects: StampEffects;
  date: string;       // ISO yyyy-mm-dd; "" = hari ini
  dateFormat: DateFormat;
  number: string;     // untuk token {nomor}
  layers: StampLayer[];
}

export const INK_PRESETS: { label: string; value: string }[] = [
  { label: tr("Biru Ungu (khas cap)"), value: "#2b3a9f" },
  { label: tr("Biru"), value: "#1d4ed8" },
  { label: tr("Merah"), value: "#c1121f" },
  { label: tr("Hitam"), value: "#111111" },
  { label: tr("Ungu"), value: "#6b21a8" },
  { label: tr("Hijau"), value: "#166534" },
];

let uidN = 0;
export const uid = () => `l${Date.now().toString(36)}${(uidN++).toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;

const base = (over: Partial<Base> = {}): Base => ({ id: uid(), x: 0, y: 0, rotation: 0, visible: true, ...over });

export const mk = {
  frame: (o: Partial<FrameLayer> = {}): FrameLayer => ({ ...base(), type: "frame", inset: 0.8, width: 0.8, style: "solid", fill: false, ...o }),
  arc: (o: Partial<ArcLayer> = {}): ArcLayer => ({ ...base(), type: "arc", text: tr("TEKS MELENGKUNG"), side: "top", inset: 4.2, size: 3.4, font: "Montserrat", bold: true, italic: false, upper: true, spacing: 0.3, spread: 220, ...o }),
  text: (o: Partial<TextLayer> = {}): TextLayer => ({ ...base(), type: "text", text: tr("TEKS"), size: 4, font: "Montserrat", bold: true, italic: false, upper: true, spacing: 0.2, align: "center", lineHeight: 1.2, maxWidth: 0, box: "none", boxPad: 1.4, boxWidth: 0.6, ...o }),
  symbol: (o: Partial<SymbolLayer> = {}): SymbolLayer => ({ ...base(), type: "symbol", symbol: "star", size: 3, mirror: false, ...o }),
  line: (o: Partial<LineLayer> = {}): LineLayer => ({ ...base(), type: "line", length: 20, width: 0.5, dashed: false, ...o }),
  image: (asset: string, o: Partial<ImageLayer> = {}): ImageLayer => ({ ...base(), type: "image", asset, size: 18, clip: "none", ...o, ink: { ...DEFAULT_INK, ...(o.ink ?? {}) } }),
  qr: (o: Partial<QrLayer> = {}): QrLayer => ({ ...base(), type: "qr", content: "https://gamatopiranti.zone.id", size: 12, ...o }),
};

const design = (o: Partial<StampDesign>): StampDesign => ({
  v: 1, name: tr("Stempel Saya"), shape: "circle", wMm: 40, hMm: 40, color: "#2b3a9f", tilt: 0,
  effects: { ...NO_EFFECTS }, date: "", dateFormat: "long", number: "001", layers: [], ...o,
});

export interface StampTemplate { id: string; label: string; group: "company" | "status" | "info"; make: () => StampDesign }

const status = (id: string, label: string, word: string, color: string, extra?: string): StampTemplate => ({
  id, label, group: "status",
  make: () => design({
    name: label, shape: "rounded", wMm: 60, hMm: extra ? 30 : 24, color, tilt: -6,
    effects: { ...NO_EFFECTS, wear: 22, grain: 25, rough: 20 },
    layers: [
      mk.frame({ inset: 0.6, width: 1.3 }),
      mk.frame({ inset: 2.6, width: 0.45 }),
      mk.text({ text: word, size: extra ? 8.5 : 9, font: "Oswald", maxWidth: 50, spacing: 0.6, y: extra ? -3.4 : 0 }),
      ...(extra ? [mk.line({ y: 3, length: 48, width: 0.35 }), mk.text({ text: extra, size: 3.4, upper: false, maxWidth: 50, y: 7.4 })] : []),
    ],
  }),
});

export const TEMPLATES: StampTemplate[] = [
  {
    id: "company-round", label: tr("Perusahaan Bulat"), group: "company",
    make: () => design({
      name: tr("Stempel Perusahaan"),
      layers: [
        mk.frame({ inset: 0.6, width: 1.1 }), mk.frame({ inset: 2.0, width: 0.35 }), mk.frame({ inset: 8.6, width: 0.45 }),
        mk.arc({ text: tr("PT GAMATO SEJAHTERA ABADI"), side: "top", inset: 5.2, size: 3.3, spread: 200 }),
        mk.arc({ text: tr("JAKARTA · INDONESIA"), side: "bottom", inset: 5.2, size: 2.7, spread: 118 }),
        mk.symbol({ symbol: "star", size: 2.6, x: 13.9, y: 5.1, mirror: true }),
        mk.text({ text: "GSA", size: 8, font: "Playfair Display" }),
      ],
    }),
  },
  {
    id: "company-logo", label: tr("Bulat + Logo"), group: "company",
    make: () => design({
      name: tr("Stempel Organisasi"), wMm: 42, hMm: 42,
      layers: [
        mk.frame({ inset: 0.7, width: 1.2, style: "double" }), mk.frame({ inset: 9.4, width: 0.4 }),
        mk.arc({ text: tr("YAYASAN PENDIDIKAN NUSANTARA"), inset: 5.6, size: 3.1 }),
        mk.arc({ text: tr("KOTA DENPASAR"), side: "bottom", inset: 5.6, size: 2.8, spread: 130 }),
        mk.symbol({ symbol: "laurel", size: 17 }),
        mk.symbol({ symbol: "star", size: 7, y: -0.5 }),
      ],
    }),
  },
  {
    id: "oval-shop", label: tr("Oval Toko"), group: "company",
    make: () => design({
      name: tr("Stempel Toko"), shape: "oval", wMm: 52, hMm: 34,
      layers: [
        mk.frame({ inset: 0.6, width: 1 }), mk.frame({ inset: 2.1, width: 0.35 }),
        mk.arc({ text: tr("TOKO MAJU BERSAMA"), inset: 5.2, size: 3.4, spread: 170 }),
        mk.arc({ text: tr("TELP. 0812-3456-7890"), side: "bottom", inset: 4.8, size: 2.5, spread: 140 }),
        mk.text({ text: tr("GROSIR & ECERAN"), size: 3.2, maxWidth: 32 }),
        mk.symbol({ symbol: "diamond", size: 1.8, x: 20.5, mirror: true }),
      ],
    }),
  },
  {
    id: "name", label: tr("Nama & Jabatan"), group: "company",
    make: () => design({
      name: tr("Stempel Nama"), shape: "rect", wMm: 55, hMm: 20,
      layers: [
        mk.text({ text: tr("Budi Santoso, S.E."), upper: false, size: 4.6, font: "Playfair Display", y: -3, maxWidth: 50 }),
        mk.line({ y: 1.2, length: 44, width: 0.35 }),
        mk.text({ text: tr("DIREKTUR UTAMA"), size: 3, y: 5, spacing: 0.8, maxWidth: 50 }),
      ],
    }),
  },
  {
    id: "address", label: tr("Alamat Usaha"), group: "info",
    make: () => design({
      name: tr("Stempel Alamat"), shape: "rect", wMm: 60, hMm: 24, color: "#111111",
      layers: [
        mk.frame({ inset: 0.4, width: 0.6 }),
        mk.text({ text: tr("CV KARYA MANDIRI"), size: 4.6, font: "Oswald", y: -6, maxWidth: 54 }),
        mk.text({ text: tr("Jl. Merdeka No. 10, Amlapura\nTelp. (0363) 123456"), size: 2.9, bold: false, upper: false, y: 3, maxWidth: 54, lineHeight: 1.35 }),
      ],
    }),
  },
  {
    id: "date", label: tr("Stempel Tanggal"), group: "info",
    make: () => design({
      name: tr("Stempel Tanggal"), shape: "circle", wMm: 38, hMm: 38, color: "#c1121f", dateFormat: "short",
      layers: [
        mk.frame({ inset: 0.5, width: 1 }),
        mk.line({ y: -4.2, length: 34, width: 0.45 }), mk.line({ y: 4.2, length: 34, width: 0.45 }),
        mk.text({ text: "{tanggal}", size: 4.4, font: "Oswald", maxWidth: 33 }),
        mk.arc({ text: tr("DITERIMA"), inset: 5.6, size: 3.6, spread: 120 }),
        mk.arc({ text: tr("BAGIAN UMUM"), side: "bottom", inset: 5.6, size: 2.8, spread: 120 }),
      ],
    }),
  },
  {
    id: "seal", label: tr("Segel Bergerigi"), group: "info",
    make: () => design({
      name: tr("Segel Garansi"), color: "#166534", wMm: 40, hMm: 40,
      layers: [
        mk.frame({ inset: 1.2, width: 0.9, style: "scallop" }), mk.frame({ inset: 3.6, width: 0.5 }), mk.frame({ inset: 10.2, width: 0.4, style: "dotted" }),
        mk.arc({ text: tr("GARANSI RESMI"), inset: 6.9, size: 3.4, spread: 150 }),
        mk.arc({ text: tr("PRODUK ASLI"), side: "bottom", inset: 6.9, size: 3, spread: 130 }),
        mk.symbol({ symbol: "shield", size: 12 }),
        mk.symbol({ symbol: "check", size: 6, color: "#166534", knockout: true, y: -0.4 }),
      ],
    }),
  },
  {
    id: "library", label: tr("Koleksi Buku"), group: "info",
    make: () => design({
      name: tr("Stempel Buku"), shape: "octagon", color: "#6b21a8", wMm: 40, hMm: 40,
      layers: [
        mk.frame({ inset: 0.8, width: 0.9 }), mk.frame({ inset: 2.6, width: 0.3 }),
        mk.text({ text: tr("Perpustakaan"), upper: false, size: 4.4, font: "Great Vibes", y: -8, maxWidth: 30 }),
        mk.text({ text: tr("PRIBADI"), size: 3, spacing: 1.2, y: -3 }),
        mk.line({ y: 0.4, length: 24, width: 0.35 }),
        mk.text({ text: tr("Nama Pemilik"), upper: false, size: 3.6, font: "Dancing Script", y: 5, maxWidth: 30 }),
        mk.text({ text: tr("No. {nomor}"), upper: false, size: 2.6, y: 11 }),
      ],
    }),
  },
  status("paid", tr("LUNAS"), tr("LUNAS"), "#c1121f", "{tanggal}"),
  status("received", tr("DITERIMA"), tr("DITERIMA"), "#1d4ed8", "{tanggal}"),
  status("approved", tr("DISETUJUI"), tr("DISETUJUI"), "#166534"),
  status("rejected", tr("DITOLAK"), tr("DITOLAK"), "#c1121f"),
  status("copy", tr("SESUAI ASLI"), tr("SALINAN SESUAI ASLI"), "#2b3a9f"),
  status("draft", tr("DRAF"), tr("DRAF"), "#475569"),
  status("secret", tr("RAHASIA"), tr("RAHASIA"), "#c1121f"),
  status("original", tr("ASLI"), tr("ASLI"), "#2b3a9f"),
  status("fragile", tr("JANGAN DIBANTING"), tr("JANGAN DIBANTING"), "#c1121f", tr("FRAGILE · Mudah pecah")),
];

/** Desain kosong berbentuk "bebas" untuk satu gambar (alur cepat unggah → stempel). */
export function imageDesign(assetId: string, aspect: number): StampDesign {
  const w = aspect >= 1 ? 40 : 40 * aspect, h = aspect >= 1 ? 40 / aspect : 40;
  return design({ name: tr("Stempel dari Gambar"), shape: "none", wMm: round1(w + 2), hMm: round1(h + 2), layers: [mk.image(assetId, { size: round1(w) })] });
}

/** Bungkus gambar di tengah stempel bulat perusahaan. */
export function imageInSealDesign(assetId: string): StampDesign {
  const d = TEMPLATES[0].make();
  d.layers = d.layers.filter((l) => !(l.type === "text"));
  d.layers.push(mk.image(assetId, { size: 18, clip: "circle" }));
  return d;
}

export const round1 = (n: number) => Math.round(n * 10) / 10;

const isNum = (v: unknown, min: number, max: number, d: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : d);

/** Validasi desain dari draf / koleksi / berkas impor — data rusak tidak boleh menjatuhkan aplikasi. */
export function sanitizeDesign(raw: unknown): StampDesign | null {
  const d = raw as Partial<StampDesign> | null;
  if (!d || typeof d !== "object" || d.v !== 1 || !Array.isArray(d.layers)) return null;
  const fresh = design({});
  const layers: StampLayer[] = [];
  for (const l of d.layers.slice(0, 60)) {
    if (!l || typeof l !== "object" || !(l.type in mk)) continue;
    const proto = (l.type === "image" ? mk.image("", { ink: (l as ImageLayer).ink }) : (mk[l.type] as () => StampLayer)()) as unknown as Record<string, unknown>;
    const out: Record<string, unknown> = { ...proto };
    for (const [k, v] of Object.entries(l)) {
      if (k === "ink") continue;
      if (!(k in proto) && !["locked", "color", "knockout"].includes(k)) continue;
      if (k in proto && typeof v !== typeof proto[k]) continue;
      if (typeof v === "number" && !Number.isFinite(v)) continue;
      out[k] = typeof v === "number" ? Math.max(-400, Math.min(400, v)) : typeof v === "string" ? v.slice(0, 600) : v;
    }
    layers.push(out as unknown as StampLayer);
  }
  return {
    ...fresh,
    name: typeof d.name === "string" ? d.name.slice(0, 80) : fresh.name,
    shape: (d.shape as StampShape) || "circle",
    wMm: isNum(d.wMm, 8, 200, 40),
    hMm: isNum(d.hMm, 8, 200, 40),
    color: typeof d.color === "string" && /^#[0-9a-f]{6}$/i.test(d.color) ? d.color : fresh.color,
    tilt: isNum(d.tilt, -180, 180, 0),
    effects: { ...NO_EFFECTS, ...(d.effects && typeof d.effects === "object" ? d.effects : {}) },
    date: typeof d.date === "string" ? d.date : "",
    dateFormat: (["long", "short", "numeric", "dot", "iso"] as const).includes(d.dateFormat as DateFormat) ? (d.dateFormat as DateFormat) : "long",
    number: typeof d.number === "string" ? d.number.slice(0, 40) : "001",
    layers,
  };
}
