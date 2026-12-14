import { useEffect, useState } from "react";
import { Music2, Tag, ImagePlus, X, Info } from "lucide-react";
import { cn } from "@/utils/cn";
import { Input, Select } from "@/components/ui/primitives";
import { GamatoCheckbox } from "@/components/ui/GamatoCheckbox";
import { detectExportCaps, FORMAT_META, type AudioTags, type ExportCaps, type ExportSpec, type OutFormat } from "@/lib/audioExport";
import { tr } from "@/i18n";

export interface ExportUiState {
  format: OutFormat;
  mp3Kbps: number;
  opusKbps: number;
  aacKbps: number;
  depth: 16 | 24 | 32;
  flacDepth: 16 | 24;
  sampleRate: number;
  channels: "keep" | "mono" | "stereo";
  normalize: boolean;
  dither: boolean;
  voice: boolean;
  title: string;
  artist: string;
  album: string;
  year: string;
  genre: string;
  comment: string;
  track: string;
  /** sampul dalam data URL (disimpan di memori saja, tidak di localStorage) */
  coverUrl: string | null;
}

const KEY = "gamato.audio.export.v1";
const DEFAULTS: ExportUiState = {
  format: "mp3", mp3Kbps: 192, opusKbps: 96, aacKbps: 160, depth: 16, flacDepth: 16, sampleRate: 0, channels: "keep",
  normalize: false, dither: false, voice: false, title: "", artist: "", album: "", year: "", genre: "", comment: "", track: "", coverUrl: null,
};

export const MP3_KBPS = [96, 128, 160, 192, 256, 320];
export const OPUS_KBPS = [16, 24, 32, 48, 64, 96, 128, 160, 192, 256];
export const AAC_KBPS = [64, 96, 128, 160, 192, 256, 320];
const RATES = [8000, 16000, 22050, 32000, 44100, 48000];

/** State ekspor yang diingat antar kunjungan (pengaturan teknis saja — tag & sampul selalu mulai kosong). */
export function useExportState(): [ExportUiState, (p: Partial<ExportUiState>) => void] {
  const [s, setS] = useState<ExportUiState>(() => {
    try {
      const raw = JSON.parse(localStorage.getItem(KEY) || "null");
      if (raw && typeof raw === "object") return { ...DEFAULTS, ...raw, title: "", artist: "", album: "", year: "", genre: "", comment: "", track: "", coverUrl: null };
    } catch { /* abaikan */ }
    return DEFAULTS;
  });
  const patch = (p: Partial<ExportUiState>) =>
    setS((prev) => {
      const next = { ...prev, ...p };
      try {
        const { title: _t, artist: _a, album: _al, year: _y, genre: _g, comment: _c, track: _tr, coverUrl: _cv, ...tech } = next;
        localStorage.setItem(KEY, JSON.stringify(tech));
      } catch { /* abaikan */ }
      return next;
    });
  return [s, patch];
}

export function kbpsOf(s: ExportUiState): number {
  return s.format === "mp3" ? s.mp3Kbps : s.format === "opus" ? s.opusKbps : s.aacKbps;
}

/** Mengubah gambar sampul (data URL) menjadi JPEG ≤ 600 px agar tag tidak membengkak. */
async function coverFromUrl(url: string): Promise<{ data: Uint8Array; mime: string } | undefined> {
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const k = Math.min(1, 600 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.naturalWidth * k));
    c.height = Math.max(1, Math.round(img.naturalHeight * k));
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    const blob: Blob | null = await new Promise((r) => c.toBlob(r, "image/jpeg", 0.88));
    if (!blob) return undefined;
    return { data: new Uint8Array(await blob.arrayBuffer()), mime: "image/jpeg" };
  } catch {
    return undefined;
  }
}

/** Menyusun ExportSpec dari state UI (async karena sampul perlu di-decode). */
export async function buildSpec(s: ExportUiState, extra: Partial<ExportSpec> = {}): Promise<ExportSpec> {
  const tags: AudioTags = { title: s.title, artist: s.artist, album: s.album, year: s.year, genre: s.genre, comment: s.comment, track: s.track };
  if (s.coverUrl) tags.cover = await coverFromUrl(s.coverUrl);
  return {
    format: s.format,
    kbps: kbpsOf(s),
    depth: s.format === "flac" ? s.flacDepth : s.depth,
    sampleRate: s.sampleRate,
    channels: s.channels,
    normalizeDb: s.normalize ? -1 : undefined,
    dither: s.dither && s.format !== "mp3",
    opusApplication: s.voice ? "voip" : "audio",
    tags,
    ...extra,
  };
}

const FORMAT_CARDS: { id: OutFormat; sub: () => string }[] = [
  { id: "mp3", sub: () => tr("Universal") },
  { id: "wav", sub: () => tr("Lossless") },
  { id: "flac", sub: () => tr("Lossless kecil") },
  { id: "opus", sub: () => tr("Paling efisien") },
  { id: "m4a", sub: () => tr("iPhone / Apple") },
];

const chip = (on: boolean) =>
  cn(
    "py-2 rounded-xl text-xs font-semibold border-2 transition-all",
    on ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300" : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-slate-300"
  );

export function AudioExportPanel({
  state, onChange, disabled, hide = [], sourceRate,
}: {
  state: ExportUiState;
  onChange: (p: Partial<ExportUiState>) => void;
  disabled?: boolean;
  /** format yang disembunyikan */
  hide?: OutFormat[];
  sourceRate?: number;
}) {
  const [caps, setCaps] = useState<ExportCaps | null>(null);
  const [tagsOpen, setTagsOpen] = useState(false);
  useEffect(() => { detectExportCaps().then(setCaps); }, []);

  const unavailable = (f: OutFormat) => (f === "opus" ? caps?.opus === false : f === "m4a" ? caps?.m4a === false : false);
  const cards = FORMAT_CARDS.filter((c) => !hide.includes(c.id));
  // pindah otomatis bila format tersimpan tidak tersedia di browser ini
  useEffect(() => {
    if (caps && unavailable(state.format)) onChange({ format: "mp3" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [caps]);

  const f = state.format;
  const setCover = (file?: File) => {
    if (!file) return onChange({ coverUrl: null });
    const r = new FileReader();
    r.onload = () => onChange({ coverUrl: String(r.result) });
    r.readAsDataURL(file);
  };
  const kbpsList = f === "mp3" ? MP3_KBPS : f === "opus" ? OPUS_KBPS : AAC_KBPS;
  const kbpsNow = kbpsOf(state);
  const setKbps = (k: number) => onChange(f === "mp3" ? { mp3Kbps: k } : f === "opus" ? { opusKbps: k } : { aacKbps: k });
  const hasTagData = !!(state.title || state.artist || state.album || state.year || state.genre || state.comment || state.track || state.coverUrl);

  return (
    <div className="space-y-4" data-testid="export-panel">
      <div>
        <p className="text-sm font-bold text-slate-700 dark:text-slate-200 mb-2 flex items-center gap-1.5">
          <Music2 className="w-3.5 h-3.5 text-indigo-500" /> {tr("Format Hasil")}
        </p>
        <div className={cn("grid gap-1.5", cards.length >= 5 ? "grid-cols-5" : cards.length === 4 ? "grid-cols-4" : "grid-cols-3")} role="radiogroup" aria-label={tr("Format hasil")}>
          {cards.map((c) => {
            const off = unavailable(c.id);
            return (
              <button
                key={c.id}
                type="button"
                role="radio"
                aria-checked={f === c.id}
                disabled={disabled || off}
                title={off ? tr("Browser ini tidak mendukung encoder format ini") : undefined}
                data-testid={`fmt-${c.id}`}
                onClick={() => onChange({ format: c.id })}
                className={cn("rounded-xl border-2 px-1 py-2 text-center transition-all disabled:opacity-40", f === c.id ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-500/10" : "border-slate-200 dark:border-slate-700 hover:border-slate-300")}
              >
                <span className={cn("block text-xs font-bold", f === c.id ? "text-indigo-700 dark:text-indigo-300" : "text-slate-700 dark:text-slate-200")}>{c.id === "m4a" ? "AAC" : FORMAT_META[c.id].label.replace(" (.opus)", "")}</span>
                <span className="block text-[10px] text-slate-600 dark:text-slate-400 leading-tight mt-0.5">{off ? tr("Tidak tersedia") : c.sub()}</span>
              </button>
            );
          })}
        </div>
        <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-2 flex items-start gap-1.5 leading-snug">
          <Info className="w-3 h-3 mt-0.5 shrink-0" />
          <span>
            {f === "mp3" && tr("Diputar di hampir semua perangkat. Bitrate lebih tinggi = lebih jernih, file lebih besar.")}
            {f === "wav" && tr("Tanpa kompresi — kualitas penuh, file besar. Cocok untuk diedit lagi atau studio.")}
            {f === "flac" && tr("Lossless: kualitas identik dengan WAV tetapi ±40–60% lebih kecil. Didukung pemutar modern & Android.")}
            {f === "opus" && tr("Paling efisien untuk suara & musik pada bitrate rendah. Berkas .opus (Ogg) — didukung Chrome, Firefox, VLC, Android, WhatsApp.")}
            {f === "m4a" && tr("AAC dalam wadah .m4a — kompatibel dengan iPhone, Apple Music, dan hampir semua pemutar.")}
          </span>
        </p>
      </div>

      {(f === "mp3" || f === "opus" || f === "m4a") && (
        <div>
          <p className="text-sm font-bold text-slate-700 dark:text-slate-200 mb-2">{tr("Kualitas (Bitrate)")}</p>
          <div className={cn("grid gap-1.5", f === "opus" ? "grid-cols-5" : "grid-cols-6")} role="radiogroup" aria-label={tr("Bitrate")}>
            {kbpsList.map((k) => (
              <button key={k} type="button" role="radio" aria-checked={kbpsNow === k} disabled={disabled} onClick={() => setKbps(k)} className={chip(kbpsNow === k)} data-testid={`kbps-${k}`}>
                {k}
              </button>
            ))}
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1.5">{tr("kbps — makin tinggi makin jernih. Suara/podcast: 64–128, musik: 128–256.")}</p>
        </div>
      )}

      {(f === "wav" || f === "flac") && (
        <div>
          <p className="text-sm font-bold text-slate-700 dark:text-slate-200 mb-2">{tr("Kedalaman bit")}</p>
          <div className={cn("grid gap-1.5", f === "wav" ? "grid-cols-3" : "grid-cols-2")} role="radiogroup" aria-label={tr("Kedalaman bit")}>
            {(f === "wav" ? ([16, 24, 32] as const) : ([16, 24] as const)).map((d) => {
              const on = (f === "wav" ? state.depth : state.flacDepth) === d;
              return (
                <button key={d} type="button" role="radio" aria-checked={on} disabled={disabled} onClick={() => onChange(f === "wav" ? { depth: d as 16 | 24 | 32 } : { flacDepth: d as 16 | 24 })} className={chip(on)} data-testid={`depth-${d}`}>
                  {d === 32 ? tr("32-bit float") : tr("{0}-bit", d)}
                </button>
              );
            })}
          </div>
          {!(f === "wav" && state.depth === 32) && (
            <div className="mt-2">
              <GamatoCheckbox checked={state.dither} onChange={(v) => onChange({ dither: v })} label={tr("Dither (TPDF) — lebih halus saat sumber punya lebih banyak bit")} />
            </div>
          )}
        </div>
      )}

      {f === "opus" && (
        <GamatoCheckbox checked={state.voice} onChange={(v) => onChange({ voice: v })} label={tr("Optimalkan untuk suara bicara (VoIP) — lebih jernih di bitrate rendah")} />
      )}

      <div className="grid grid-cols-2 gap-3">
        <Select label={tr("Sample rate")} value={String(state.sampleRate)} onChange={(e) => onChange({ sampleRate: parseInt(e.target.value) })} disabled={disabled} data-testid="exp-samplerate">
          <option value="0">{sourceRate ? tr("Asli ({0} Hz)", sourceRate) : tr("Asli")}</option>
          {RATES.map((r) => <option key={r} value={r}>{tr("{0} Hz", r)}</option>)}
        </Select>
        <Select label={tr("Kanal")} value={state.channels} onChange={(e) => onChange({ channels: e.target.value as ExportUiState["channels"] })} disabled={disabled} data-testid="exp-channels">
          <option value="keep">{tr("Asli")}</option>
          <option value="mono">{tr("Mono")}</option>
          <option value="stereo">{tr("Stereo")}</option>
        </Select>
      </div>
      <GamatoCheckbox checked={state.normalize} onChange={(v) => onChange({ normalize: v })} label={tr("Normalisasi puncak ke −1 dB (volume dinaikkan tanpa clipping)")} testId="exp-normalize" />

      <div className="rounded-xl border border-slate-200 dark:border-slate-700">
        <button type="button" onClick={() => setTagsOpen((v) => !v)} aria-expanded={tagsOpen} className="w-full flex items-center justify-between gap-2 px-4 py-3 text-left" data-testid="tags-toggle">
          <span className="flex items-center gap-2 text-sm font-bold text-slate-700 dark:text-slate-200"><Tag className="w-3.5 h-3.5 text-indigo-500" /> {tr("Tag & sampul (opsional)")}</span>
          <span className="text-[10px] font-bold text-indigo-600 dark:text-indigo-300">{hasTagData ? tr("Terisi") : tagsOpen ? tr("Tutup") : tr("Buka")}</span>
        </button>
        {tagsOpen && (
          <div className="px-4 pb-4 pt-1 grid grid-cols-2 gap-3 border-t border-slate-100 dark:border-slate-800">
            <div className="col-span-2"><Input label={tr("Judul")} value={state.title} onChange={(e) => onChange({ title: e.target.value })} data-testid="tag-title" /></div>
            <Input label={tr("Artis")} value={state.artist} onChange={(e) => onChange({ artist: e.target.value })} data-testid="tag-artist" />
            <Input label={tr("Album")} value={state.album} onChange={(e) => onChange({ album: e.target.value })} />
            <Input label={tr("Tahun")} value={state.year} inputMode="numeric" maxLength={4} onChange={(e) => onChange({ year: e.target.value.replace(/\D/g, "") })} />
            <Input label={tr("No. trek")} value={state.track} inputMode="numeric" maxLength={3} onChange={(e) => onChange({ track: e.target.value.replace(/\D/g, "") })} />
            <div className="col-span-2"><Input label={tr("Genre")} value={state.genre} onChange={(e) => onChange({ genre: e.target.value })} /></div>
            <div className="col-span-2"><Input label={tr("Komentar")} value={state.comment} onChange={(e) => onChange({ comment: e.target.value })} /></div>
            <div className="col-span-2">
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5">{tr("Sampul album")}</p>
              {state.coverUrl ? (
                <div className="flex items-center gap-3">
                  <img src={state.coverUrl} alt={tr("Sampul album")} className="w-16 h-16 rounded-xl object-cover border border-slate-200 dark:border-slate-700" />
                  <button type="button" onClick={() => setCover(undefined)} className="text-xs font-semibold text-red-600 dark:text-red-400 flex items-center gap-1"><X className="w-3.5 h-3.5" /> {tr("Hapus")}</button>
                </div>
              ) : (
                <label className="flex items-center justify-center gap-2 border-2 border-dashed border-slate-300 dark:border-slate-600 rounded-xl py-3 text-xs font-semibold text-slate-500 dark:text-slate-400 cursor-pointer hover:border-indigo-400">
                  <ImagePlus className="w-4 h-4" /> {tr("Pilih gambar (JPG/PNG)")}
                  <input type="file" accept="image/*" className="sr-only" data-testid="tag-cover" onChange={(e) => { setCover(e.target.files?.[0]); e.target.value = ""; }} />
                </label>
              )}
              {state.coverUrl && f !== "mp3" && f !== "flac" && f !== "m4a" && <p className="text-[11px] text-amber-700 dark:text-amber-400 mt-1">{tr("Format ini tidak menyimpan sampul — gunakan MP3, FLAC, atau AAC.")}</p>}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
