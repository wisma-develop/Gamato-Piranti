import { useMemo, useState } from "react";
import { Copy, ExternalLink, Eraser, Link2, Plus, Trash2 } from "lucide-react";
import { Btn, Input, Textarea } from "@/components/ui/primitives";
import { PanelCard } from "@/components/ui/PanelCard";
import { SettingsTabBar, type SettingsTabDef } from "@/components/ui/SettingsTabs";
import { buildUrl, cleanTracking, detectMedia, parseUrl, TRACKING_PARAMS } from "@/lib/urlTools";
import { copyToClipboard } from "@/lib/utilityHelpers";
import { tr } from "@/i18n";

type Tab = "inspect" | "clean";
const isWeb = (p: { protocol: string } | null): boolean => !!p && (p.protocol === "http:" || p.protocol === "https:");

export function UtilityMediaLink() {
  const [tab, setTab] = useState<Tab>("inspect");
  const [url, setUrl] = useState("");
  const [params, setParams] = useState<[string, string][] | null>(null); // null = ikut hasil parse
  const [note, setNote] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [mediaErr, setMediaErr] = useState(false);
  const [bulk, setBulk] = useState("");

  const parsed = useMemo(() => parseUrl(url), [url]);
  const media = useMemo(() => (parsed ? detectMedia(url) : null), [parsed, url]);
  const cur = params ?? parsed?.params ?? [];
  const built = parsed ? buildUrl(parsed, cur) : "";
  const trackers = cur.filter(([k]) => TRACKING_PARAMS.test(k)).length;

  const setUrlAndReset = (v: string) => { setUrl(v); setParams(null); setLoaded(false); setMediaErr(false); setNote(""); };
  const upd = (i: number, k: 0 | 1, v: string) => setParams(cur.map((r, j) => (j === i ? (k === 0 ? [v, r[1]] : [r[0], v]) : r)) as [string, string][]);
  const copy = async (t: string) => setNote((await copyToClipboard(t)) ? tr("Disalin!") : tr("Gagal menyalin."));

  const bulkOut = useMemo(() => bulk.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => { const r = cleanTracking(l); return r ? { src: l, ...r } : { src: l, url: "", removed: [] as string[] }; }), [bulk]);
  const tabs: SettingsTabDef<Tab>[] = [
    { id: "inspect", label: tr("Analisis & edit URL"), icon: <Link2 className="h-4 w-4" /> },
    { id: "clean", label: tr("Bersihkan banyak link"), icon: <Eraser className="h-4 w-4" /> },
  ];
  const kindLabel: Record<string, string> = { image: tr("Gambar"), video: tr("Video"), audio: tr("Audio"), pdf: "PDF", youtube: "YouTube", vimeo: "Vimeo", spotify: "Spotify", unknown: tr("Halaman / tidak dikenali") };

  return (
    <PanelCard title={tr("Helper Link & Media")} subtitle={tr("Bedah URL jadi bagian-bagiannya, edit parameter, hapus pelacak (utm, fbclid, …), dan kenali jenis media — tanpa mengunggah apa pun")}>
      <SettingsTabBar tabs={tabs} active={tab} onChange={setTab} />
      {note && <p role="status" className="text-xs font-semibold text-emerald-700 dark:text-emerald-300" data-testid="link-note">{note}</p>}

      {tab === "inspect" ? (
        <div className="space-y-4">
          <Input id="link-url" label={tr("URL")} value={url} onChange={(e) => setUrlAndReset(e.target.value)} placeholder="https://contoh.com/halaman?utm_source=ig&id=5" spellCheck={false} autoComplete="off" />
          {url.trim() && !parsed && <p role="alert" className="text-sm font-semibold text-rose-700 dark:text-rose-300" data-testid="link-invalid">{tr("URL tidak valid.")}</p>}
          {parsed && !isWeb(parsed) && <p role="alert" className="text-sm font-semibold text-amber-800 dark:text-amber-200" data-testid="link-proto">{tr("Protokol “{0}” bukan http/https — dianalisis saja, tidak dibuka dan tidak ditampilkan sebagai tautan.", parsed.protocol)}</p>}
          {parsed && (
            <div className="grid gap-5 lg:grid-cols-2">
              <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
                <h3 className="text-xs font-bold uppercase tracking-widest text-slate-600 dark:text-slate-300">{tr("Bagian URL")}</h3>
                <dl className="space-y-1 text-sm" data-testid="link-parts">
                  {([[tr("Protokol"), parsed.protocol], [tr("Host"), parsed.hostname], [tr("Port"), parsed.port || tr("(bawaan)")], [tr("Path"), parsed.pathname], [tr("Fragmen"), parsed.hash || "—"], [tr("Pengguna"), parsed.username || "—"], [tr("Asal (origin)"), parsed.origin]] as [string, string][]).map(([k, v]) => <div key={k} className="flex justify-between gap-3"><dt className="text-slate-600 dark:text-slate-300">{k}</dt><dd className="break-all text-right font-mono text-xs font-semibold text-slate-900 dark:text-white">{v}</dd></div>)}
                </dl>
                {media && <p className="rounded-xl bg-indigo-50 px-3 py-2 text-sm font-semibold text-indigo-900 dark:bg-indigo-500/15 dark:text-indigo-100" data-testid="link-kind">{tr("Jenis: {0}", kindLabel[media.kind])}{media.ext ? ` (.${media.ext})` : ""}{media.id ? ` · ID ${media.id}` : ""}</p>}
                {media?.embed && <div className="space-y-1"><p className="text-xs font-semibold text-slate-600 dark:text-slate-300">{tr("Tautan embed")}</p><div className="flex items-center gap-2"><code className="min-w-0 flex-1 break-all rounded-lg bg-slate-100 p-2 text-xs dark:bg-slate-800 dark:text-slate-100" data-testid="link-embed">{media.embed}</code><button type="button" aria-label={tr("Salin tautan embed")} onClick={() => void copy(media.embed!)} className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"><Copy className="h-4 w-4" /></button></div></div>}
                {media?.thumb && <p className="break-all text-xs text-slate-600 dark:text-slate-300">{tr("Thumbnail")}: {media.thumb}</p>}
              </section>

              <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
                <div className="flex items-center justify-between gap-2"><h3 className="text-xs font-bold uppercase tracking-widest text-slate-600 dark:text-slate-300">{tr("Parameter ({0})", cur.length)}</h3>
                  <div className="flex gap-1.5"><Btn variant="secondary" className="px-3 py-1.5 text-xs" disabled={trackers === 0} onClick={() => setParams(cur.filter(([k]) => !TRACKING_PARAMS.test(k)))} data-testid="link-strip"><Eraser className="h-3.5 w-3.5" />{tr("Hapus pelacak ({0})", trackers)}</Btn><Btn variant="secondary" className="px-3 py-1.5 text-xs" onClick={() => setParams([...cur, ["", ""]])}><Plus className="h-3.5 w-3.5" />{tr("Tambah")}</Btn></div></div>
                {cur.length === 0 ? <p className="text-xs text-slate-600 dark:text-slate-300">{tr("Tidak ada parameter.")}</p> : (
                  <ul className="space-y-2" data-testid="link-params">
                    {cur.map(([k, v], i) => (
                      <li key={i} className="flex items-center gap-2">
                        <input aria-label={tr("Nama parameter {0}", i + 1)} value={k} onChange={(e) => upd(i, 0, e.target.value)} className={`min-w-0 flex-1 rounded-lg border px-2 py-1.5 font-mono text-xs dark:bg-slate-800 dark:text-slate-100 ${TRACKING_PARAMS.test(k) ? "border-amber-400 bg-amber-50 dark:border-amber-500/60" : "border-slate-200 bg-white dark:border-slate-700"}`} />
                        <span aria-hidden="true">=</span>
                        <input aria-label={tr("Nilai parameter {0}", i + 1)} value={v} onChange={(e) => upd(i, 1, e.target.value)} className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2 py-1.5 font-mono text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100" />
                        <button type="button" aria-label={tr("Hapus parameter {0}", i + 1)} onClick={() => setParams(cur.filter((_, j) => j !== i))} className="rounded-lg p-1.5 text-red-700 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10"><Trash2 className="h-4 w-4" /></button>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="space-y-1"><p className="text-xs font-semibold text-slate-600 dark:text-slate-300">{tr("URL hasil")}</p><code className="block break-all rounded-lg bg-slate-900 p-3 text-xs text-emerald-300" data-testid="link-built">{built}</code></div>
                <div className="flex flex-wrap gap-1.5"><Btn variant="secondary" className="px-3 py-1.5 text-xs" onClick={() => void copy(built)} data-testid="link-copy"><Copy className="h-3.5 w-3.5" />{tr("Salin URL hasil")}</Btn>
                  {isWeb(parsed) && <a href={built} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"><ExternalLink className="h-3.5 w-3.5" />{tr("Buka di tab baru")}</a>}</div>
              </section>
            </div>
          )}

          {parsed && isWeb(parsed) && media && ["image", "video", "audio", "youtube", "vimeo", "spotify", "pdf"].includes(media.kind) && (
            <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 dark:border-slate-700 dark:bg-slate-900">
              <h3 className="text-xs font-bold uppercase tracking-widest text-slate-600 dark:text-slate-300">{tr("Pratinjau")}</h3>
              {!loaded ? <><p className="text-xs text-slate-600 dark:text-slate-300">{tr("Memuat pratinjau akan menghubungi server tujuan. Muat hanya untuk tautan yang kamu percaya.")}</p><Btn onClick={() => setLoaded(true)} data-testid="link-load" className="px-4 py-2 text-xs">{tr("Muat pratinjau")}</Btn></> : mediaErr ? <p role="alert" className="text-sm font-semibold text-amber-800 dark:text-amber-200">{tr("Tidak bisa dimuat (diblokir, tidak ada, atau bukan berkas media langsung).")}</p> : (
                <div data-testid="link-preview">
                  {media.kind === "image" && <img src={built} alt={tr("Pratinjau tautan")} referrerPolicy="no-referrer" onError={() => setMediaErr(true)} className="max-h-80 rounded-lg" />}
                  {media.kind === "video" && <video src={built} controls preload="metadata" onError={() => setMediaErr(true)} className="max-h-80 w-full rounded-lg" />}
                  {media.kind === "audio" && <audio src={built} controls preload="metadata" onError={() => setMediaErr(true)} className="w-full" />}
                  {(media.kind === "youtube" || media.kind === "vimeo" || media.kind === "spotify") && <iframe src={media.embed} title={tr("Pemutar tersemat")} sandbox="allow-scripts allow-same-origin allow-presentation" allow="encrypted-media; picture-in-picture" referrerPolicy="no-referrer" className="aspect-video w-full rounded-lg border-0" loading="lazy" />}
                  {media.kind === "pdf" && <p className="text-sm text-slate-700 dark:text-slate-200">{tr("PDF tidak ditampilkan di sini — buka di tab baru.")}</p>}
                </div>
              )}
            </section>
          )}
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-2"><Textarea id="link-bulk" label={tr("Satu URL per baris")} rows={12} value={bulk} onChange={(e) => setBulk(e.target.value)} spellCheck={false} className="font-mono text-xs" placeholder="https://contoh.com/?utm_source=x&id=1" /></div>
          <div className="space-y-2">
            <Textarea id="link-bulk-out" label={tr("URL bersih")} rows={12} value={bulkOut.map((r) => r.url || tr("(URL tidak valid)")).join("\n")} readOnly spellCheck={false} className="font-mono text-xs" />
            <p className="text-xs text-slate-600 dark:text-slate-300" data-testid="link-bulk-stats">{tr("{0} link · {1} parameter pelacak dihapus", bulkOut.length, bulkOut.reduce((a, r) => a + r.removed.length, 0))}</p>
            <Btn variant="secondary" className="px-3 py-1.5 text-xs" disabled={!bulkOut.length} onClick={() => void copy(bulkOut.map((r) => r.url).filter(Boolean).join("\n"))}><Copy className="h-3.5 w-3.5" />{tr("Salin semua")}</Btn>
          </div>
        </div>
      )}
    </PanelCard>
  );
}
