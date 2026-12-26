import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { TextLayer as PdfTextLayer } from "pdfjs-dist";
import { BookOpen, ChevronLeft, ChevronRight, ZoomIn, ZoomOut, RotateCw, Search, X, PanelLeft, Maximize2, Download, Moon, Loader2, ListTree, LayoutGrid, ChevronUp, ChevronDown } from "lucide-react";
import type { loadPdfDocument } from "@/lib/pdfRender";
import { downloadBlob } from "@/lib/file";
import { formatBytes } from "@/lib/pdfKit/source";
import { pdfBlob } from "@/lib/pdfKit/output";
import { usePdfSource } from "@/hooks/usePdfSource";
import { useThumbDoc } from "@/hooks/useThumbDoc";
import { PdfSourceBox } from "@/components/pdf/PdfSourceBox";
import { PdfThumbGrid, makeThumbItems } from "@/components/pdf/PdfThumbGrid";
import { Input } from "@/components/ui/primitives";
import { ToolInfoPanel } from "@/components/ui/ToolInfoPanel";
import { cn } from "@/utils/cn";
import { tr } from "@/i18n";

type PDFDoc = Awaited<ReturnType<typeof loadPdfDocument>>;
const loadDoc = async (buf: ArrayBuffer) => (await import("@/lib/pdfRender")).loadPdfDocument(buf);
interface Hit { page: number; item: number; start: number; len: number }
interface OutlineNode { title: string; page: number | null; children: OutlineNode[] }

const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4];

const PageView: React.FC<{
  pdf: PDFDoc; num: number; scale: number; rot: number; w: number; h: number; dark: boolean;
  query: string; hits: Hit[]; curHit: number; onRegister: (n: number, el: HTMLDivElement | null) => void;
}> = React.memo(({ pdf, num, scale, rot, w, h, dark, query, hits, curHit, onRegister }) => {
  const host = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const textHost = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  const [ready, setReady] = useState(false);

  useEffect(() => { onRegister(num, host.current); return () => onRegister(num, null); }, [num, onRegister]);
  useEffect(() => {
    const el = host.current; if (!el) return;
    const io = new IntersectionObserver((es) => setVisible(es.some((e) => e.isIntersecting)), { rootMargin: "700px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    const cv = canvas.current, th = textHost.current;
    if (!cv || !th) return;
    if (!visible) { cv.width = 0; cv.height = 0; th.replaceChildren(); setReady(false); return; }
    let cancelled = false;
    let task: { cancel: () => void } | null = null;
    let tl: InstanceType<typeof PdfTextLayer> | null = null;
    (async () => {
      try {
        const page = await pdf.getPage(num);
        const vp = page.getViewport({ scale, rotation: rot });
        const dpr = Math.min(2, window.devicePixelRatio || 1);
        cv.width = Math.floor(vp.width * dpr); cv.height = Math.floor(vp.height * dpr);
        cv.style.width = `${Math.floor(vp.width)}px`; cv.style.height = `${Math.floor(vp.height)}px`;
        const ctx = cv.getContext("2d")!;
        const rt = page.render({ canvasContext: ctx, viewport: vp, transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined });
        task = rt;
        await rt.promise;
        if (cancelled) return;
        th.replaceChildren();
        th.style.setProperty("--scale-factor", String(scale));
        th.style.width = `${Math.floor(vp.width)}px`; th.style.height = `${Math.floor(vp.height)}px`;
        const { TextLayer } = await import("pdfjs-dist");
        tl = new TextLayer({ textContentSource: page.streamTextContent(), container: th, viewport: vp });
        await tl.render();
        if (!cancelled) setReady(true);
      } catch { /* dibatalkan / halaman gagal */ }
    })();
    return () => { cancelled = true; try { task?.cancel(); } catch { /* */ } try { tl?.cancel(); } catch { /* */ } };
  }, [visible, pdf, num, scale, rot]);

  // sorot hasil pencarian pada lapisan teks (per item teks)
  useEffect(() => {
    const th = textHost.current;
    if (!th || !ready) return;
    th.querySelectorAll("mark.gp-hit").forEach((m) => m.replaceWith(document.createTextNode(m.textContent || "")));
    th.normalize();
    if (!query) return;
    const spans = Array.from(th.querySelectorAll<HTMLElement>(":scope > span:not(.markedContent)"));
    const mine = hits.map((h, gi) => ({ ...h, gi })).filter((h) => h.page === num);
    // kelompokkan per item, proses dari belakang agar indeks tetap valid
    const byItem = new Map<number, typeof mine>();
    mine.forEach((h) => { const a = byItem.get(h.item) ?? []; a.push(h); byItem.set(h.item, a); });
    byItem.forEach((arr, item) => {
      const sp = spans[item];
      if (!sp || sp.children.length) return;
      const text = sp.textContent || "";
      const frag = document.createDocumentFragment();
      let pos = 0;
      arr.sort((a, b) => a.start - b.start).forEach((h) => {
        if (h.start < pos || h.start + h.len > text.length) return;
        frag.append(document.createTextNode(text.slice(pos, h.start)));
        const m = document.createElement("mark");
        m.className = "gp-hit" + (h.gi === curHit ? " gp-cur" : "");
        m.dataset.gi = String(h.gi);
        m.textContent = text.slice(h.start, h.start + h.len);
        frag.append(m);
        pos = h.start + h.len;
      });
      frag.append(document.createTextNode(text.slice(pos)));
      sp.replaceChildren(frag);
    });
  }, [ready, query, hits, curHit, num]);

  return (
    <div ref={host} data-page={num} className="relative mx-auto mb-3 bg-white shadow-md ring-1 ring-slate-200 dark:ring-slate-700" style={{ width: w * scale, height: h * scale }}>
      <canvas ref={canvas} className="block" style={{ maxWidth: "none", filter: dark ? "invert(1) hue-rotate(180deg)" : undefined }} />
      <div ref={textHost} className="textLayer" />
      {!ready && visible && <div className="absolute inset-0 grid place-items-center"><Loader2 className="w-5 h-5 animate-spin text-slate-300" /></div>}
    </div>
  );
});
PageView.displayName = "PageView";

export const PdfReader: React.FC = () => {
  const src = usePdfSource();
  const [pdf, setPdf] = useState<PDFDoc | null>(null);
  const [sizes, setSizes] = useState<{ w: number; h: number }[]>([]);
  const [zoom, setZoom] = useState<number | "fit">("fit");
  const [fitScale, setFitScale] = useState(1);
  const [rot, setRot] = useState(0);
  const [dark, setDark] = useState(false);
  const [cur, setCur] = useState(1);
  const [pageInput, setPageInput] = useState("1");
  const [side, setSide] = useState<null | "thumbs" | "outline">(null);
  const [outline, setOutline] = useState<OutlineNode[]>([]);
  const [meta, setMeta] = useState<Record<string, string>>({});
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [curHit, setCurHit] = useState(-1);
  const [searching, setSearching] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const pageEls = useRef<Map<number, HTMLDivElement>>(new Map());
  const textCache = useRef<Map<number, string[]>>(new Map());
  const thumbDoc = useThumbDoc(src.bytes);

  const register = useCallback((n: number, el: HTMLDivElement | null) => { if (el) pageEls.current.set(n, el); else pageEls.current.delete(n); }, []);

  // buka dokumen pdf.js dari byte yang sudah bersih
  useEffect(() => {
    setPdf(null); setSizes([]); setOutline([]); setMeta({}); setQuery(""); setHits([]); setCurHit(-1); setCur(1); setPageInput("1"); setRot(0); textCache.current.clear();
    if (src.status !== "ready" || !src.bytes) return;
    let off = false;
    let doc: PDFDoc | null = null;
    (async () => {
      doc = await loadDoc(src.bytes!.slice().buffer as ArrayBuffer);
      if (off) { doc.destroy(); return; }
      const sz: { w: number; h: number }[] = [];
      for (let i = 1; i <= doc.numPages; i++) {
        const p = await doc.getPage(i); const v = p.getViewport({ scale: 1 }); sz.push({ w: v.width, h: v.height });
        if (i % 25 === 0) await new Promise((r) => setTimeout(r, 0));
        if (off) return;
      }
      setSizes(sz); setPdf(doc);
      try {
        const m = await doc.getMetadata(); const info: any = m.info || {};
        setMeta({ title: info.Title || "", author: info.Author || "", producer: info.Producer || "", creator: info.Creator || "", created: info.CreationDate ? String(info.CreationDate).replace(/^D:(\d{4})(\d{2})(\d{2}).*/, "$1-$2-$3") : "" });
      } catch { /* */ }
      try {
        const ol = await doc.getOutline();
        const conv = async (items: any[]): Promise<OutlineNode[]> => Promise.all(items.map(async (it) => {
          let page: number | null = null;
          try {
            const dest = typeof it.dest === "string" ? await doc!.getDestination(it.dest) : it.dest;
            if (dest) page = (await doc!.getPageIndex(dest[0])) + 1;
          } catch { /* */ }
          return { title: it.title, page, children: await conv(it.items || []) };
        }));
        if (ol) setOutline(await conv(ol));
      } catch { /* */ }
    })();
    return () => { off = true; try { doc?.destroy(); } catch { /* */ } };
  }, [src.status, src.bytes]);

  // skala "muat lebar"
  useEffect(() => {
    const el = scroller.current;
    if (!el || !sizes.length) return;
    const calc = () => { const w0 = rot % 180 === 90 ? sizes[0].h : sizes[0].w; setFitScale(Math.max(0.3, (el.clientWidth - 32) / w0)); };
    calc();
    const ro = new ResizeObserver(calc); ro.observe(el);
    return () => ro.disconnect();
  }, [sizes, rot, side, pdf]);

  const scale = zoom === "fit" ? fitScale : zoom;
  const dims = (i: number) => { const s = sizes[i]; return rot % 180 === 90 ? { w: s.h, h: s.w } : s; };

  const goTo = useCallback((n: number, smooth = true) => {
    if (!pdf) return;
    const page = Math.min(Math.max(1, n), pdf.numPages);
    const el = pageEls.current.get(page), sc = scroller.current;
    if (el && sc) sc.scrollTo({ top: el.offsetTop - 8, behavior: smooth && Math.abs(page - cur) <= 1 ? "smooth" : "auto" });
    setCur(page); setPageInput(String(page));
  }, [pdf, cur]);

  // halaman aktif mengikuti posisi gulir
  const onScroll = () => {
    const sc = scroller.current; if (!sc || !pdf) return;
    const mid = sc.scrollTop + sc.clientHeight * 0.35;
    let best = 1;
    pageEls.current.forEach((el, n) => { if (el.offsetTop <= mid) best = Math.max(best, n); });
    setCur(best); setPageInput(String(best));
  };

  // ── pencarian teks ──
  const runSearch = useCallback(async (q: string) => {
    if (!pdf || !q.trim()) { setHits([]); setCurHit(-1); return; }
    setSearching(true);
    const needle = q.toLowerCase();
    const found: Hit[] = [];
    for (let p = 1; p <= pdf.numPages; p++) {
      let items = textCache.current.get(p);
      if (!items) { const c = await (await pdf.getPage(p)).getTextContent(); items = c.items.map((it: any) => (typeof it.str === "string" ? it.str : "")); textCache.current.set(p, items); }
      items.forEach((str, item) => {
        const low = str.toLowerCase(); let from = 0, k: number;
        while ((k = low.indexOf(needle, from)) !== -1) { found.push({ page: p, item, start: k, len: needle.length }); from = k + needle.length; }
      });
      if (found.length > 2000) break;
    }
    setHits(found); setCurHit(found.length ? 0 : -1); setSearching(false);
    if (found.length) goTo(found[0].page);
  }, [pdf, goTo]);

  useEffect(() => { const t = setTimeout(() => void runSearch(query), 350); return () => clearTimeout(t); }, [query, runSearch]);

  const stepHit = (d: number) => {
    if (!hits.length) return;
    const n = (curHit + d + hits.length) % hits.length;
    setCurHit(n); goTo(hits[n].page);
    setTimeout(() => wrap.current?.querySelector(`mark[data-gi="${n}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" }), 250);
  };

  const zoomStep = (d: number) => {
    const base = scale; const list = ZOOMS;
    const next = d > 0 ? list.find((z) => z > base + 0.01) ?? list[list.length - 1] : [...list].reverse().find((z) => z < base - 0.01) ?? list[0];
    setZoom(next);
  };

  const fullscreen = () => { void wrap.current?.requestFullscreen?.(); };
  const items = useMemo(() => makeThumbItems(pdf?.numPages ?? 0), [pdf]);

  const renderOutline = (nodes: OutlineNode[], depth = 0): React.ReactNode =>
    nodes.map((n, i) => (
      <div key={`${depth}-${i}`}>
        <button type="button" disabled={!n.page} onClick={() => n.page && goTo(n.page)} className="w-full text-left text-xs py-1 pr-2 rounded hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-300 disabled:opacity-60 truncate" style={{ paddingLeft: 8 + depth * 12 }}>
          {n.title}{n.page ? <span className="text-slate-400"> · {n.page}</span> : null}
        </button>
        {n.children.length > 0 && renderOutline(n.children, depth + 1)}
      </div>
    ));

  const tb = "grid h-8 w-8 place-items-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 transition-colors";
  const ready = src.status === "ready" && pdf;

  return (
    <div className="grid lg:grid-cols-[1fr_300px] gap-6 items-start">
      <div className="space-y-5 min-w-0">
        {src.status !== "ready" && <PdfSourceBox src={src} sublabel={tr("atau klik untuk browse — dibuka langsung di browser")} />}
        {src.status === "ready" && !pdf && <div className="flex items-center justify-center gap-2 p-10 text-sm text-slate-500"><Loader2 className="w-5 h-5 animate-spin" />{tr("Membuka PDF…")}</div>}
        {ready && (
          <div ref={wrap} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden flex flex-col" data-testid="reader">
            <div className="flex flex-wrap items-center gap-1 px-3 py-2 bg-slate-50 dark:bg-slate-800 border-b border-slate-100 dark:border-slate-700">
              <button type="button" className={tb} aria-label={tr("Panel samping")} onClick={() => setSide(side ? null : "thumbs")}><PanelLeft className="w-4 h-4" /></button>
              <p className="text-sm font-bold text-slate-700 dark:text-slate-200 truncate max-w-[10rem] sm:max-w-[16rem] mr-1">{src.file?.name}</p>
              <span className="mx-1 h-5 w-px bg-slate-200 dark:bg-slate-700" />
              <button type="button" className={tb} aria-label={tr("Sebelumnya")} onClick={() => goTo(cur - 1)} disabled={cur <= 1}><ChevronLeft className="w-4 h-4" /></button>
              <Input value={pageInput} aria-label={tr("Halaman")} onChange={(e) => setPageInput(e.target.value.replace(/\D/g, ""))} onKeyDown={(e) => { if (e.key === "Enter") goTo(parseInt(pageInput || "1", 10)); }} className="!w-14 !py-1 text-center !text-xs" data-testid="reader-page" />
              <span className="text-xs text-slate-400" data-testid="reader-total">/ {pdf.numPages}</span>
              <button type="button" className={tb} aria-label={tr("Berikutnya")} onClick={() => goTo(cur + 1)} disabled={cur >= pdf.numPages}><ChevronRight className="w-4 h-4" /></button>
              <span className="mx-1 h-5 w-px bg-slate-200 dark:bg-slate-700" />
              <button type="button" className={tb} aria-label={tr("Perkecil")} onClick={() => zoomStep(-1)}><ZoomOut className="w-4 h-4" /></button>
              <button type="button" className="px-1.5 h-8 rounded-lg text-xs font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 min-w-[3.2rem]" onClick={() => setZoom("fit")} data-testid="reader-zoom" title={tr("Muat lebar")}>{Math.round(scale * 100)}%</button>
              <button type="button" className={tb} aria-label={tr("Perbesar")} onClick={() => zoomStep(1)}><ZoomIn className="w-4 h-4" /></button>
              <button type="button" className={tb} aria-label={tr("Putar tampilan")} onClick={() => setRot((r) => (r + 90) % 360)}><RotateCw className="w-4 h-4" /></button>
              <button type="button" className={cn(tb, dark && "bg-indigo-50 dark:bg-indigo-500/20 text-indigo-600")} aria-label={tr("Mode gelap")} onClick={() => setDark((d) => !d)}><Moon className="w-4 h-4" /></button>
              <button type="button" className={tb} aria-label={tr("Layar penuh")} onClick={fullscreen}><Maximize2 className="w-4 h-4" /></button>
              <button type="button" className={tb} aria-label={tr("Unduh")} onClick={() => src.bytes && downloadBlob(pdfBlob(src.bytes), src.file?.name || "dokumen.pdf")}><Download className="w-4 h-4" /></button>
              <button type="button" className={tb} aria-label={tr("Tutup")} onClick={() => src.clear()}><X className="w-4 h-4" /></button>
              <div className="flex items-center gap-1 ml-auto w-full sm:w-auto">
                <Search className="w-4 h-4 text-slate-400 shrink-0" />
                <Input value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") stepHit(e.shiftKey ? -1 : 1); }} placeholder={tr("Cari teks…")} aria-label={tr("Cari teks")} className="!py-1 !text-xs sm:!w-44" data-testid="reader-search" />
                {query && <span className="text-xs text-slate-500 whitespace-nowrap" data-testid="reader-hits">{searching ? "…" : hits.length ? `${curHit + 1}/${hits.length}` : tr("0 hasil")}</span>}
                <button type="button" className={tb} aria-label={tr("Hasil sebelumnya")} onClick={() => stepHit(-1)} disabled={!hits.length}><ChevronUp className="w-4 h-4" /></button>
                <button type="button" className={tb} aria-label={tr("Hasil berikutnya")} onClick={() => stepHit(1)} disabled={!hits.length}><ChevronDown className="w-4 h-4" /></button>
              </div>
            </div>
            <div className="flex min-h-0" style={{ height: "min(78vh, 760px)" }}>
              {side && (
                <div className="w-44 shrink-0 border-r border-slate-100 dark:border-slate-700 flex flex-col bg-slate-50/60 dark:bg-slate-800/40">
                  <div className="flex p-1 gap-1 border-b border-slate-100 dark:border-slate-700">
                    <button type="button" onClick={() => setSide("thumbs")} className={cn("flex-1 grid place-items-center h-7 rounded-md", side === "thumbs" ? "bg-white dark:bg-slate-700 shadow-sm text-indigo-600" : "text-slate-400")} aria-label={tr("Thumbnail")}><LayoutGrid className="w-4 h-4" /></button>
                    <button type="button" onClick={() => setSide("outline")} className={cn("flex-1 grid place-items-center h-7 rounded-md", side === "outline" ? "bg-white dark:bg-slate-700 shadow-sm text-indigo-600" : "text-slate-400")} aria-label={tr("Daftar isi")}><ListTree className="w-4 h-4" /></button>
                  </div>
                  <div className="flex-1 overflow-y-auto p-2">
                    {side === "thumbs" ? (
                      <PdfThumbGrid doc={thumbDoc} items={items} width={104} selected={new Set([`p${cur - 1}`])} onItemClick={(it) => goTo(it.page + 1, false)} className="!grid-cols-1 justify-items-center" />
                    ) : outline.length ? renderOutline(outline) : <p className="text-xs text-slate-400 p-2">{tr("PDF ini tidak punya daftar isi.")}</p>}
                  </div>
                </div>
              )}
              <div ref={scroller} onScroll={onScroll} className={cn("relative flex-1 overflow-auto p-4 min-w-0", dark ? "bg-slate-800" : "bg-slate-100 dark:bg-slate-950")} data-testid="reader-scroll">
                {sizes.map((_, i) => {
                  const d = dims(i);
                  return <PageView key={i} pdf={pdf} num={i + 1} scale={scale} rot={rot} w={d.w} h={d.h} dark={dark} query={query} hits={hits} curHit={curHit} onRegister={register} />;
                })}
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="space-y-4">
        {ready && (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 p-5 shadow-sm space-y-3" data-testid="reader-info">
            <p className="text-xs font-bold uppercase tracking-widest text-slate-400 dark:text-slate-500">{tr("Info Dokumen")}</p>
            <dl className="text-sm space-y-2">
              {[
                [tr("Judul"), meta.title || src.file?.name.replace(/\.pdf$/i, "") || "—"],
                [tr("Penulis"), meta.author || "—"],
                [tr("Jumlah Halaman"), String(pdf.numPages)],
                [tr("Ukuran File"), src.file ? formatBytes(src.file.size) : "—"],
                [tr("Dibuat"), meta.created || "—"],
                [tr("Aplikasi"), meta.producer || meta.creator || "—"],
              ].map(([k, v]) => (
                <div key={k}><dt className="text-xs text-slate-400 dark:text-slate-500">{k}</dt><dd className="font-semibold text-slate-700 dark:text-slate-200 break-words">{v}</dd></div>
              ))}
            </dl>
          </div>
        )}
        <ToolInfoPanel
          icon={<BookOpen className="w-5 h-5" />}
          label={tr("PDF Reader")}
          desc={tr("Baca langsung di browser")}
          points={[
            tr("Dirender native oleh engine Gamato Piranti (pdf.js) — cepat & tanpa upload ke server."),
            tr("Gulir kontinu, zoom, putar, mode gelap, layar penuh."),
            tr("Cari teks dengan sorotan, pilih & salin teks langsung dari halaman."),
            tr("Thumbnail & daftar isi (bookmark) di panel samping; PDF ber-password bisa dibuka."),
          ]}
        />
      </div>
    </div>
  );
};
