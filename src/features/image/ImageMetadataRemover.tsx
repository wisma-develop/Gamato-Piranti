import React from "react";
import { Eraser, MapPin, ShieldAlert, ShieldCheck } from "lucide-react";
import { GamatoCheckbox } from "@/components/ui/GamatoCheckbox";
import { tr } from "@/i18n";
import { readMeta, stripMeta, type MetaReport } from "@/lib/imageMeta";
import { encodeCanvas, FMT_EXT, fmtBytes, resample, type RasterFmt } from "@/lib/imageIO";
import { decodeImage } from "@/lib/imageIO";
import { ImageBatchTool, OptCard, Seg, type BatchToolConfig } from "./ImageBatchTool";

type Mode = "lossless" | "reencode";
interface O {
  mode: Mode;
  keepOrientation: boolean;
  keepIcc: boolean;
}

const EXT_OF: Record<string, string> = { jpeg: "jpg", png: "png", webp: "webp" };

async function bytesOf(f: Blob) {
  return new Uint8Array(await f.arrayBuffer());
}

const cfg: BatchToolConfig<O> = {
  icon: <Eraser className="w-5 h-5" />,
  label: tr("Hapus Metadata"),
  desc: tr("Bersihkan EXIF, GPS, dan jejak lain"),
  points: [
    tr("Lihat dulu apa yang tersimpan di fotomu: kamera, tanggal, perangkat lunak, dan koordinat GPS."),
    tr("Mode lossless membuang metadata tanpa menyentuh piksel — kualitas 100% sama (JPEG, PNG, WEBP)."),
    tr("Setelah dibersihkan, hasilnya diperiksa ulang dan jumlah metadata tersisa ditampilkan."),
    tr("Orientasi foto bisa dipertahankan supaya tidak tiba-tiba miring."),
  ],
  suffix: "clean",
  cta: tr("Bersihkan"),
  needsDecode: false,
  initial: { mode: "lossless", keepOrientation: true, keepIcc: true },
  async analyze(file) {
    return readMeta(new Uint8Array(await file.arrayBuffer()));
  },
  async process({ file }, o) {
    const bytes = await bytesOf(file);
    const before = readMeta(bytes);
    if (o.mode === "lossless") {
      const res = stripMeta(bytes, { keepOrientation: o.keepOrientation, keepIcc: o.keepIcc });
      if (res && !res.needsBake) {
        const after = readMeta(res.bytes);
        const left = after.items.filter((i) => i.sensitive).length;
        return {
          blob: new Blob([res.bytes as BlobPart], { type: file.type || "application/octet-stream" }),
          w: 0,
          h: 0,
          ext: EXT_OF[before.kind],
          note: left ? tr("{0} metadata sensitif tersisa", left) : tr("0 metadata sensitif tersisa"),
        };
      }
    }
    // Re-encode: piksel digambar ulang (orientasi EXIF otomatis terterapkan) → semua metadata hilang.
    const d = await decodeImage(file, file.name);
    try {
      const canvas = resample(d.source, d.width, d.height, d.width, d.height);
      const fmt: RasterFmt = /jpe?g/i.test(file.type) ? "jpeg" : /webp/i.test(file.type) ? "webp" : "png";
      const blob = await encodeCanvas(canvas, fmt, 0.95);
      return { blob, w: d.width, h: d.height, ext: FMT_EXT[fmt], note: tr("Dirender ulang (re-encode)") };
    } finally {
      d.close();
    }
  },
  renderOptions(o, set) {
    return (
      <>
        <Seg<Mode>
          label={tr("Cara membersihkan")}
          value={o.mode}
          onChange={(mode) => set({ mode })}
          cols="grid-cols-2"
          options={[
            { id: "lossless", label: tr("Lossless (disarankan)"), hint: tr("Piksel tidak disentuh") },
            { id: "reencode", label: tr("Render ulang piksel"), hint: tr("Untuk format yang tidak didukung lossless") },
          ]}
        />
        <p className="text-xs text-slate-500 dark:text-slate-400">
          {o.mode === "lossless" ? tr("Metadata dibuang langsung dari berkas — tanpa kompresi ulang. Format lain (GIF, BMP, AVIF, dll.) otomatis dirender ulang.") : tr("Gambar digambar ulang ke kanvas baru lalu disimpan lagi; ukuran file bisa sedikit berubah.")}
        </p>
        {o.mode === "lossless" && (
          <div className="grid sm:grid-cols-2 gap-3">
            <GamatoCheckbox checked={o.keepOrientation} onChange={(keepOrientation) => set({ keepOrientation })} label={tr("Pertahankan orientasi foto")} />
            <GamatoCheckbox checked={o.keepIcc} onChange={(keepIcc) => set({ keepIcc })} label={tr("Pertahankan profil warna ICC")} />
          </div>
        )}
      </>
    );
  },
  renderDetail(item) {
    const r = item.report as MetaReport | undefined;
    if (!r) return null;
    const sens = r.items.filter((i) => i.sensitive);
    return (
      <OptCard title={tr("Metadata yang ditemukan")}>
        <div className="flex flex-wrap items-center gap-2">
          {sens.length || r.gps ? (
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 px-2.5 py-1 rounded-full"><ShieldAlert className="w-3.5 h-3.5" />{tr("{0} data berpotensi sensitif", sens.length + (r.gps ? 1 : 0))}</span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/30 px-2.5 py-1 rounded-full"><ShieldCheck className="w-3.5 h-3.5" />{tr("Tidak ada metadata sensitif")}</span>
          )}
          {r.removable > 0 && <span className="text-xs text-slate-500 dark:text-slate-400">{tr("Bisa dibuang: {0}", fmtBytes(r.removable))}</span>}
          {r.hasThumbnail && <span className="text-xs text-slate-500 dark:text-slate-400">· {tr("memuat thumbnail tertanam")}</span>}
        </div>
        {r.gps && (
          <div className="flex items-start gap-2 rounded-xl border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/10 px-3 py-2.5 text-sm text-red-700 dark:text-red-300">
            <MapPin className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{tr("Lokasi GPS tersimpan")}: <b className="tabular-nums">{r.gps.lat.toFixed(5)}, {r.gps.lon.toFixed(5)}</b></span>
          </div>
        )}
        {r.items.length > 0 ? (
          <dl className="grid md:grid-cols-2 gap-x-6 gap-y-1.5 text-sm max-h-56 overflow-y-auto">
            {r.items.map((i, n) => (
              <div key={n} className="flex justify-between gap-3 border-b border-slate-100 dark:border-slate-800 py-1">
                <dt className="text-slate-500 dark:text-slate-400 shrink-0">{i.label}</dt>
                <dd className={i.sensitive ? "font-semibold text-slate-800 dark:text-slate-100 text-right break-all" : "text-slate-700 dark:text-slate-300 text-right break-all"}>{i.value}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="text-sm text-slate-500 dark:text-slate-400">{r.kind === "other" ? tr("Format ini tidak punya parser metadata — gunakan \"Render ulang piksel\" untuk memastikan bersih.") : tr("Tidak ada metadata yang bisa dibaca.")}</p>
        )}
      </OptCard>
    );
  },
};

export const ImageMetadataRemover: React.FC = () => <ImageBatchTool cfg={cfg} />;
