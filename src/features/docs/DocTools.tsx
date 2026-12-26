import { stripAll } from "@/lib/stripRepeat";
import { safeMsg } from "@/lib/safety";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { FileText, Download, Copy, ChevronUp, ChevronDown, Printer, Settings2, X } from "lucide-react";
import { cn } from "@/utils/cn";
import { sanitizeFileName, sanitizeText } from "@/utils/sanitize";
import { downloadBlob } from "@/lib/file";
import { Input, Btn, SectionBadge } from "@/components/ui/primitives";
import { RichToolbar } from "./richtext/RichToolbar";
import { ImageInspector } from "./richtext/ImageInspector";
import { parseEditorDoc } from "./richtext/parseEditor";
import { cleanEditorHtml, paginate } from "./richtext/paginate";
import { DEFAULT_PAGE_SETUP, CM_TO_PX, normalizePageSetup, pageDimsPt, type PageSetup, type PaperSize } from "./richtext/pageSetup";
import { importFileToHtml, textToHtml, importKindOf } from "./richtext/importDocs";
import { blocksToMarkdown, buildHtmlDocument, printHtmlDocument } from "./richtext/exportText";
import { cmdIndentBlocks, tableContext, cmdInsertImage } from "./richtext/commands";
import { GamatoSelect } from "@/components/ui/GamatoSelect";
import { fileToDataUrl } from "@/lib/file";
import { exportDocxFromBlocks } from "./richtext/exportDocx";
import { exportPdfFromBlocks } from "./richtext/exportPdf";
import { useHistoryState, useDebouncedCommit } from "@/hooks/useHistoryState";
import { useAutosave, useDraft } from "@/hooks/useAutosave";
import { sanitizeEditorHtml } from "@/lib/sanitizeHtml";
import { AutosaveBar } from "@/components/ui/AutosaveBar";
import { GamatoInlineAlert } from "@/components/ui/GamatoInlineAlert";
import { GamatoDesktopRecommended } from "@/components/ui/GamatoDesktopRecommended";
import { msgStarts, tr } from "@/i18n";

const TEMPLATES: Record<"notulen" | "surat" | "catatan", { name: string; text: string }> = {
  notulen: {
    name: tr("Notulen Gamato"),
    text: tr("NOTULEN RAPAT\nGamato Piranti\n\nAgenda:\n- \n\nPeserta:\n- \n\nRingkasan:\n- \n\nKeputusan:\n- \n\nTindak Lanjut:\n- "),
  },
  surat: {
    name: tr("Surat Gamato"),
    text: tr("Surabaya, .................................... 20..\n\nKepada Yth.\n...........................................\nDi Tempat\n\nPerihal: ...........................................\n\nDengan hormat,\n\n...\n\nHormat kami,\nGamato Piranti\n"),
  },
  catatan: {
    name: tr("Catatan Gamato"),
    text: tr("Catatan kerja Gamato Piranti\n\n- "),
  },
};

const DRAFT_KEY = "gamato.draft.docstudio";
const EMPTY_DOC = "<p><br></p>";

export const DocTools: React.FC = () => {
  const editorRef = useRef<HTMLDivElement>(null);
  const editorWrapRef = useRef<HTMLDivElement>(null);
  // Draf dari sesi sebelumnya (HTML editor + nama file). HTML disanitasi sebelum dimasukkan lagi ke editor.
  const draft = useDraft<{ html: string; fileName: string; page?: PageSetup }>(DRAFT_KEY);
  const draftHtml = useMemo(() => (draft && typeof draft.data.html === "string" ? sanitizeEditorHtml(draft.data.html) || null : null), [draft]);
  const initialHtmlRef = useRef<string>(draftHtml ?? EMPTY_DOC);

  const [fileName, setFileName] = useState(draft && typeof draft.data.fileName === "string" && draft.data.fileName ? draft.data.fileName : tr("Gamato Piranti Dokumen"));
  const [docInfo, setDocInfoRaw] = useState<string | null>(null);
  const [docTone, setDocTone] = useState<"success" | "warning" | null>(null);
  const setDocInfo = (msg: string | null, tone?: "success" | "warning") => {
    setDocInfoRaw(msg);
    setDocTone(tone ?? null);
  };
  const [page, setPage] = useState<PageSetup>(() => normalizePageSetup(draft?.data?.page));
  const [pageOpen, setPageOpen] = useState(false);
  const [matchCase, setMatchCase] = useState(false);
  const [wholeWord, setWholeWord] = useState(false);
  const [matchState, setMatchState] = useState({ total: 0, index: -1 });
  const matchesRef = useRef<Range[]>([]);
  const findInputRef = useRef<HTMLInputElement>(null);
  const [pageCount, setPageCount] = useState(1);
  const [headings, setHeadings] = useState<{ text: string; level: number; i: number }[]>([]);
  const [isImporting, setIsImporting] = useState(false);
  const [dropping, setDropping] = useState(false);
  const [findText, setFindText] = useState("");
  const [replaceText, setReplaceText] = useState("");
  const [snapshot, setSnapshot] = useState<string | null>(null);
  const [snapshotLabel, setSnapshotLabel] = useState<string | null>(null);
  const [plainText, setPlainText] = useState("");
  const [isExporting, setIsExporting] = useState(false);
  const [selectedImg, setSelectedImg] = useState<HTMLImageElement | null>(null);

  useEffect(() => {
    try {
      document.execCommand("defaultParagraphSeparator", false, "p");
    } catch {
      // Older browsers may not support this — the editor still works fine.
    }
  }, []);

  // ─── Undo/Redo covering EVERY kind of edit, not just typing ─────────────
  // document.execCommand("undo") only reliably tracks the browser's own
  // native typing history — it has no idea about formatting commands,
  // image resize/rotate/crop/align, shapes, paragraph spacing, or any of
  // the other DOM surgery this editor does directly. So instead of relying
  // on it, the editor's entire innerHTML is snapshotted: once immediately
  // after every discrete action (a toolbar click, an image edit, find &
  // replace, a template load, ...), and — while the user is simply typing —
  // debounced so a whole burst of keystrokes becomes one undo step instead
  // of one per character.
  const contentHistory = useHistoryState<string>(initialHtmlRef.current);
  const draftValue = useMemo(() => ({ html: contentHistory.state, fileName, page }), [contentHistory.state, fileName, page]);
  const autosave = useAutosave({ key: DRAFT_KEY, value: draftValue, restored: !!draftHtml });
  const { schedule: scheduleContentCommit, flushNow: flushContentCommit } = useDebouncedCommit(contentHistory.commit, 800);
  const commitHistory = (opts?: { continuous?: boolean }) => {
    const el = editorRef.current;
    if (!el) return;
    contentHistory.set(cleanEditorHtml(el), { commit: !opts?.continuous });
    if (opts?.continuous) scheduleContentCommit();
  };
  const applyRestoredHtml = (html: string | undefined) => {
    if (html === undefined) return;
    const el = editorRef.current;
    if (!el) return;
    el.innerHTML = html;
    setSelectedImg(null); // any selected <img> reference may no longer exist in the new DOM
    syncFromDom();
  };
  const handleUndo = () => applyRestoredHtml(contentHistory.undo());
  const handleRedo = () => applyRestoredHtml(contentHistory.redo());

  // Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z inside the editor go through the custom
  // history above — and we explicitly stop the browser's own native undo
  // from *also* firing, since the two would operate on separate, now
  // out-of-sync histories and produce confusing, inconsistent results.
  const handleEditorKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Tab" && handleTab(e)) return;
    const meta = e.ctrlKey || e.metaKey;
    if (!meta) return;
    const key = e.key.toLowerCase();
    if (key === "f" || key === "h") {
      e.preventDefault();
      findInputRef.current?.focus();
      findInputRef.current?.select();
      return;
    }
    if (key === "z" && !e.shiftKey) {
      e.preventDefault();
      handleUndo();
    } else if (key === "y" || (key === "z" && e.shiftKey)) {
      e.preventDefault();
      handleRedo();
    }
  };

  // Editor kontenEditable diinisialisasi SEKALI secara imperatif (bukan lewat
  // dangerouslySetInnerHTML di JSX). Ini sengaja dipisah total dari siklus
  // render React: sejak baris ini jalan, isi editor 100% dikuasai oleh DOM
  // asli / ketikan pengguna — React tidak pernah lagi menyentuh innerHTML-nya
  // sampai kita panggil setEditorHtml() secara eksplisit (template/import/
  // snapshot). Ini menghilangkan segala kemungkinan ambigu reconciliation
  // yang bisa mereset kursor/ketikan di tengah jalan.
  useEffect(() => {
    const el = editorRef.current;
    if (!el) return;
    el.innerHTML = initialHtmlRef.current;
    syncFromDom();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [hasImages, setHasImages] = useState(false);
  const syncFromDom = () => {
    const el = editorRef.current;
    if (!el) return;
    // innerText sebuah paragraf kosong (<p><br></p>) adalah "\n" — dibuang agar dokumen kosong = 0 karakter/baris.
    setPlainText((el.innerText || "").replace(/\u200b/g, "").replace(/\n+$/g, ""));
    setHasImages(!!el.querySelector("img, table, hr"));
    schedulePaginate();
    setHeadings(Array.from(el.querySelectorAll("h1,h2,h3,h4")).map((h, i) => ({ text: (h.textContent || "").trim(), level: parseInt(h.tagName[1], 10), i })).filter((h) => h.text));
  };
  const pageRef = useRef(page);
  pageRef.current = page;

  // ─── Paginasi: editor tampil sebagai lembar kertas terpisah ────────────────
  const PAGE_GAP = 28;
  const [zoomMode, setZoomMode] = useState<"auto" | "fit" | number>("auto");
  const [deskW, setDeskW] = useState(0);
  const deskRef = useRef<HTMLDivElement>(null);
  const composingRef = useRef(false);
  const pagTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const paperW = Math.round((pageDimsPt(page).w / 72) * 96);
  const paperH = Math.round((pageDimsPt(page).h / 72) * 96);
  const fitZ = deskW > 0 ? Math.max(0.25, (deskW - 8) / paperW) : 1;
  const zoom = zoomMode === "fit" ? Math.min(2, fitZ) : zoomMode === "auto" ? Math.min(1, fitZ) : zoomMode;
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const runPaginate = () => {
    const el = editorRef.current;
    if (!el || composingRef.current) return;
    const p = pageRef.current;
    const n = paginate(el, { P: Math.round((pageDimsPt(p).h / 72) * 96), G: PAGE_GAP, mt: p.margins.top * CM_TO_PX, mb: p.margins.bottom * CM_TO_PX }, zoomRef.current);
    setPageCount(n);
  };
  const schedulePaginate = () => {
    if (pagTimer.current) clearTimeout(pagTimer.current);
    pagTimer.current = setTimeout(runPaginate, 70);
  };
  useEffect(() => {
    const el = deskRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setDeskW(el.clientWidth - (parseFloat(getComputedStyle(el).paddingLeft) || 0) * 2));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    runPaginate();
    (document as Document & { fonts?: { ready: Promise<unknown> } }).fonts?.ready.then(runPaginate);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, zoom]);
  // Ctrl + roda mouse = zoom (seperti Word)
  useEffect(() => {
    const el = deskRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      setZoomMode((m) => {
        const cur = m === "auto" || m === "fit" ? zoomRef.current : m;
        return Math.min(2, Math.max(0.25, Math.round((cur + (e.deltaY < 0 ? 0.1 : -0.1)) * 20) / 20));
      });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []);

  /** For every discrete edit (toolbar command, image edit, find & replace, template load, ...): sync stats AND record an undo step immediately. */
  const afterEdit = () => {
    syncFromDom();
    commitHistory();
  };

  // Deselect the currently-selected image when the user clicks anywhere
  // outside it and outside its floating inspector toolbar/handles.
  useEffect(() => {
    if (!selectedImg) return;
    const onDocMouseDown = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      if (target === selectedImg) return;
      if (target.closest("[data-image-inspector]")) return;
      setSelectedImg(null);
    };
    document.addEventListener("mousedown", onDocMouseDown);
    return () => document.removeEventListener("mousedown", onDocMouseDown);
  }, [selectedImg]);

  const handleEditorClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.tagName === "IMG") {
      setSelectedImg(target as HTMLImageElement);
    } else if (selectedImg) {
      setSelectedImg(null);
    }
  };

  const setEditorHtml = (html: string) => {
    if (!editorRef.current) return;
    editorRef.current.innerHTML = html;
    afterEdit();
  };

  const stats = useMemo(
    () => ({
      chars: plainText.replace(/\n/g, "").length,
      words: (plainText.match(/\S+/g) || []).length,
      lines: plainText.split(/\r?\n/).filter((l) => l.trim()).length,
    }),
    [plainText]
  );

  // A document containing only an image (no typed text) should still be
  // exportable — don't gate the export buttons on plainText alone.
  const hasContent = plainText.trim().length > 0 || hasImages;
  useEffect(() => {
    syncFromDom();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page]);

  const outline = useMemo(() => {
    if (headings.length) return headings.map((h) => ({ line: h.text, index: h.i, level: h.level, heading: true }));
    return plainText.split(/\r?\n/).reduce<{ line: string; index: number; level: number; heading: boolean }[]>((acc, line, idx) => {
      const t = line.trim();
      if (!t) return acc;
      if (t.length <= 80 && t === t.toUpperCase() && /[A-ZÀ-ÖØ-Ý]/.test(t)) acc.push({ line: t, index: idx, level: 1, heading: false });
      return acc;
    }, []);
  }, [plainText, headings]);
  const goToHeading = (i: number) => {
    const el = editorRef.current;
    const h = el?.querySelectorAll("h1,h2,h3,h4")[i] as HTMLElement | undefined;
    if (!h) return;
    h.scrollIntoView({ block: "center", behavior: "smooth" });
    const r = document.createRange();
    r.selectNodeContents(h);
    r.collapse(true);
    const sel = window.getSelection();
    el?.focus({ preventScroll: true });
    sel?.removeAllRanges();
    sel?.addRange(r);
  };

  const generateTemplate = (kind: keyof typeof TEMPLATES) => {
    const tpl = TEMPLATES[kind];
    setEditorHtml(textToHtml(tpl.text));
    setFileName(tpl.name);
    setDocInfo(tr("Template dimuat."));
  };

  const quickClean = (kind: "trim" | "noBlank") => {
    const el = editorRef.current;
    if (!el) return;
    if (kind === "trim") {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let node = walker.nextNode();
      while (node) {
        node.textContent = (node.textContent || "").replace(/[ \t]+/g, " ");
        node = walker.nextNode();
      }
      setDocInfo(tr("Spasi ganda dirapikan."));
    } else {
      Array.from(el.children).forEach((child) => {
        const empty = !(child.textContent || "").trim() && !child.querySelector("img");
        if (empty && (child.tagName === "P" || child.tagName === "DIV")) child.remove();
      });
      setDocInfo(tr("Baris kosong dihapus."));
    }
    afterEdit();
  };

  // ─── Cari & ganti (opsi: huruf besar-kecil, kata utuh; sorot semua kecocokan; berikutnya/sebelumnya) ───
  const escapeRe = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const buildRegex = (): RegExp | null => {
    if (!findText) return null;
    let src = escapeRe(findText);
    if (wholeWord) src = `(?<![\\p{L}\\p{N}_])${src}(?![\\p{L}\\p{N}_])`;
    try {
      return new RegExp(src, `g${matchCase ? "" : "i"}u`);
    } catch {
      return null;
    }
  };
  const paintHighlights = (ranges: Range[], idx: number) => {
    const reg = (window as unknown as { CSS?: { highlights?: Map<string, unknown> }; Highlight?: new (...r: Range[]) => unknown });
    const hl = reg.CSS?.highlights;
    const HL = reg.Highlight;
    if (!hl || !HL) return;
    if (!ranges.length) {
      hl.delete("gp-find");
      hl.delete("gp-find-current");
      return;
    }
    hl.set("gp-find", new HL(...ranges));
    if (idx >= 0 && ranges[idx]) hl.set("gp-find-current", new HL(ranges[idx]));
    else hl.delete("gp-find-current");
  };
  const refreshMatches = (keepIndex = false) => {
    const el = editorRef.current;
    const re = buildRegex();
    const ranges: Range[] = [];
    if (el && re) {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, {
        acceptNode: (n) => ((n.parentElement?.closest("[data-pagebreak]") ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT)),
      });
      let node = walker.nextNode();
      while (node && ranges.length < 5000) {
        const t = node.textContent || "";
        re.lastIndex = 0;
        let m: RegExpExecArray | null;
        while ((m = re.exec(t)) && ranges.length < 5000) {
          if (m[0].length === 0) { re.lastIndex++; continue; }
          const r = document.createRange();
          r.setStart(node, m.index);
          r.setEnd(node, m.index + m[0].length);
          ranges.push(r);
        }
        node = walker.nextNode();
      }
    }
    matchesRef.current = ranges;
    const idx = ranges.length ? (keepIndex ? Math.min(Math.max(matchState.index, 0), ranges.length - 1) : 0) : -1;
    setMatchState({ total: ranges.length, index: idx });
    paintHighlights(ranges, idx);
  };
  useEffect(() => {
    refreshMatches();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [findText, matchCase, wholeWord]);
  useEffect(() => {
    if (findText) refreshMatches(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plainText]);
  useEffect(() => () => paintHighlights([], -1), []);

  const stepMatch = (dir: 1 | -1) => {
    const ranges = matchesRef.current;
    if (!ranges.length) return;
    const idx = (matchState.index + dir + ranges.length) % ranges.length;
    setMatchState({ total: ranges.length, index: idx });
    paintHighlights(ranges, idx);
    ranges[idx].startContainer.parentElement?.scrollIntoView({ block: "center", behavior: "smooth" });
  };

  const replaceCurrent = () => {
    const ranges = matchesRef.current;
    const r = ranges[matchState.index];
    if (!r) {
      setDocInfo(tr("Teks tidak ditemukan."), "warning");
      return;
    }
    const node = r.startContainer as Text;
    node.replaceData(r.startOffset, r.endOffset - r.startOffset, replaceText);
    setDocInfo(tr("1 kemunculan diganti."), "success");
    afterEdit();
    refreshMatches(true);
  };

  const runFindReplace = () => {
    const el = editorRef.current;
    const re = buildRegex();
    if (!el || !re) return;
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let node = walker.nextNode();
    let count = 0;
    while (node) {
      const t = node.textContent || "";
      re.lastIndex = 0;
      const next = t.replace(re, () => {
        count++;
        return replaceText;
      });
      if (next !== t) node.textContent = next;
      node = walker.nextNode();
    }
    setDocInfo(count === 0 ? tr("Teks tidak ditemukan.") : tr("{0} kemunculan diganti.", count), count === 0 ? "warning" : "success");
    afterEdit();
    refreshMatches();
  };

  const changeCase = (kind: "upper" | "lower" | "title") => {
    const el = editorRef.current;
    if (!el) return;
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let node = walker.nextNode();
    while (node) {
      const t = node.textContent || "";
      node.textContent =
        kind === "upper" ? t.toUpperCase() : kind === "lower" ? t.toLowerCase() : t.replace(/\w\S*/g, (w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
      node = walker.nextNode();
    }
    setDocInfo(tr("Huruf diubah."));
    afterEdit();
  };

  const importFile = async (file: File | undefined | null) => {
    if (!file) return;
    if (!importKindOf(file)) {
      setDocInfo(tr("Format tidak didukung. Gunakan .docx, .md, .html, atau .txt."), "warning");
      return;
    }
    setIsImporting(true);
    try {
      const { html, kind, page: importedPage } = await importFileToHtml(file);
      setEditorHtml(html);
      if (importedPage) setPage(importedPage);
      setFileName(sanitizeFileName(file.name.replace(/\.[^.]+$/, "")) || fileName);
      setDocInfo(kind === "docx" ? tr("File .docx berhasil diimpor. Ctrl+Z untuk membatalkan.") : tr("File {0} berhasil diimpor. Ctrl+Z untuk membatalkan.", `.${kind}`), "success");
    } catch (e) {
      setDocInfo(tr("Gagal mengimpor: {0}", safeMsg(e) || tr("Terjadi kesalahan tak terduga.")), "warning");
    } finally {
      setIsImporting(false);
    }
  };

  const saveSnapshot = () => {
    if (!editorRef.current) return;
    setSnapshot(cleanEditorHtml(editorRef.current));
    setSnapshotLabel(fileName);
    setDocInfo(tr("Snapshot disimpan."));
  };

  const restoreSnapshot = () => {
    if (!snapshot) return;
    setEditorHtml(snapshot);
    setDocInfo(tr("Snapshot dipulihkan."));
  };

  const baseName = () => sanitizeFileName(fileName || "gamato-dokumen");

  const exportDocx = async () => {
    const el = editorRef.current;
    if (!el || !hasContent) return;
    setIsExporting(true);
    try {
      const blocks = parseEditorDoc(el);
      const blob = await exportDocxFromBlocks(blocks, fileName || tr("Gamato Piranti Dokumen"), { page });
      downloadBlob(blob, `${baseName()}.docx`);
      setDocInfo(tr("Dokumen .docx berhasil disiapkan."), "success");
    } catch {
      setDocInfo(tr("Gagal menyusun .docx."), "warning");
    } finally {
      setIsExporting(false);
    }
  };

  const exportPdf = async () => {
    const el = editorRef.current;
    if (!el || !hasContent) return;
    setIsExporting(true);
    try {
      const blocks = parseEditorDoc(el);
      const report = { replaced: 0 };
      const blob = await exportPdfFromBlocks(blocks, fileName || tr("Gamato Piranti Dokumen"), { page, report });
      downloadBlob(blob, `${baseName()}.pdf`);
      if (report.replaced > 0) setDocInfo(tr("Disimpan sebagai PDF. {0} karakter (mis. emoji) tidak bisa dirender dan diganti \"?\".", report.replaced), "warning");
      else setDocInfo(tr("Disimpan sebagai PDF."), "success");
    } catch {
      setDocInfo(tr("Gagal menyusun PDF."), "warning");
    } finally {
      setIsExporting(false);
    }
  };

  const downloadTxt = () => {
    if (!plainText) return;
    downloadBlob(new Blob([plainText], { type: "text/plain;charset=utf-8" }), `${baseName()}.txt`);
    setDocInfo(tr("Diekspor sebagai .txt."), "success");
  };

  const exportHtml = () => {
    const el = editorRef.current;
    if (!el || !hasContent) return;
    downloadBlob(new Blob([buildHtmlDocument(el, fileName, page)], { type: "text/html;charset=utf-8" }), `${baseName()}.html`);
    setDocInfo(tr("Diekspor sebagai .html."), "success");
  };

  const exportMd = () => {
    const el = editorRef.current;
    if (!el || !hasContent) return;
    downloadBlob(new Blob([blocksToMarkdown(parseEditorDoc(el))], { type: "text/markdown;charset=utf-8" }), `${baseName()}.md`);
    setDocInfo(tr("Diekspor sebagai .md."), "success");
  };

  const printDoc = async () => {
    const el = editorRef.current;
    if (!el || !hasContent) return;
    try {
      await printHtmlDocument(buildHtmlDocument(el, fileName, page, true));
    } catch {
      setDocInfo(tr("Gagal membuka dialog cetak."), "warning");
    }
  };

  const setMargin = (k: keyof PageSetup["margins"], v: number) => setPage((p) => normalizePageSetup({ ...p, margins: { ...p.margins, [k]: v } }));
  const marginPreset = (cm: number) => setPage((p) => ({ ...p, margins: { top: cm, right: cm, bottom: cm, left: cm } }));

  // Tab di daftar = naik/turun tingkat; Tab di tabel = sel berikutnya (baris baru di sel terakhir).
  const handleTab = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const el = editorRef.current;
    if (!el) return false;
    const ctx = tableContext(el);
    const sel = window.getSelection();
    const inLi = !!sel?.anchorNode && !!(sel.anchorNode.nodeType === 1 ? (sel.anchorNode as Element) : sel.anchorNode.parentElement)?.closest("li");
    if (ctx) {
      e.preventDefault();
      const cells = Array.from(ctx.table.querySelectorAll("td,th")) as HTMLElement[];
      const idx = cells.indexOf(ctx.cell);
      const target = cells[idx + (e.shiftKey ? -1 : 1)];
      if (!target && !e.shiftKey) {
        const nr = ctx.table.insertRow(-1);
        Array.from(ctx.row.cells).forEach((c) => {
          const td = nr.insertCell(-1);
          td.setAttribute("style", (c.getAttribute("style") || "").replace(/background-color:[^;]+;?/, "").replace(/font-weight:[^;]+;?/, ""));
          td.innerHTML = "<br>";
        });
        const first = nr.cells[0];
        const r = document.createRange();
        r.selectNodeContents(first);
        r.collapse(true);
        sel?.removeAllRanges();
        sel?.addRange(r);
        afterEdit();
        return true;
      }
      if (target) {
        const r = document.createRange();
        r.selectNodeContents(target);
        r.collapse(false);
        sel?.removeAllRanges();
        sel?.addRange(r);
      }
      return true;
    }
    if (inLi) {
      e.preventDefault();
      cmdIndentBlocks(e.shiftKey ? -1 : 1, el);
      afterEdit();
      return true;
    }
    return false;
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    const html = e.clipboardData.getData("text/html");
    const imgFile = Array.from(e.clipboardData.files).find((f) => f.type.startsWith("image/"));
    if (imgFile && !html) {
      e.preventDefault();
      fileToDataUrl(imgFile).then((u) => {
        cmdInsertImage(u);
        afterEdit();
      });
      return;
    }
    if (!html) return; // teks polos: perilaku bawaan
    e.preventDefault();
    const doc = new DOMParser().parseFromString(sanitizeEditorHtml(stripAll(html, /<!--[\s\S]*?-->/g)), "text/html");
    doc.body.querySelectorAll("[data-autobreak], .gp-pgend").forEach((n) => n.remove());
    doc.body.querySelectorAll("*").forEach((n) => {
      n.removeAttribute("class");
      n.removeAttribute("id");
      const st = n.getAttribute("style");
      if (st) {
        const keep = st.split(";").filter((d) => /^\s*(color|background-color|font-weight|font-style|text-decoration|text-align|font-family|font-size|margin-left)\s*:/i.test(d) && !/mso-/i.test(d));
        if (keep.length) n.setAttribute("style", keep.join(";"));
        else n.removeAttribute("style");
      }
    });
    document.execCommand("insertHTML", false, doc.body.innerHTML);
    afterEdit();
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    const files = Array.from(e.dataTransfer?.files ?? []);
    if (!files.length) return;
    e.preventDefault();
    setDropping(false);
    const f = files[0];
    if (f.type.startsWith("image/")) {
      editorRef.current?.focus();
      cmdInsertImage(await fileToDataUrl(f));
      afterEdit();
    } else await importFile(f);
  };

  const miniBtn = "text-xs font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 px-3 py-1.5 rounded-lg transition-colors";
  const fieldCls = "w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-sm text-slate-800 dark:text-slate-100";

  return (
    <div className="space-y-6">
      <AutosaveBar autosave={autosave} what="dokumen" />
      <GamatoDesktopRecommended toolName="Doc Studio" />
      <div className="grid lg:grid-cols-[1fr_280px] gap-6 items-start">
      {/* Editor */}
      <div className="space-y-4">
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-clip">
          <div className="flex items-center justify-between gap-3 px-5 py-3 bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700">
            <div className="flex items-center gap-2 min-w-0">
              <FileText className="w-5 h-5 text-slate-400 dark:text-slate-500 shrink-0" />
              <Input
                value={fileName}
                onChange={(e) => setFileName(sanitizeText(e.target.value))}
                aria-label={tr("Nama dokumen")}
                className="border-0 bg-transparent p-0 font-bold text-slate-800 dark:text-slate-100 text-base focus:ring-0 shadow-none"
                placeholder={tr("Nama dokumen")}
              />
            </div>
            <label className="text-sm text-indigo-600 dark:text-indigo-400 font-semibold cursor-pointer hover:text-indigo-700 shrink-0 focus-within:underline">
              {isImporting ? tr("Memproses…") : tr("Impor file")}
              <input type="file" accept=".docx,.md,.markdown,.html,.htm,.txt,text/plain" className="sr-only" aria-label={tr("Impor file")} onChange={(e) => { importFile(e.target.files?.[0]); e.target.value = ""; }} />
            </label>
          </div>

          {/* Template & quick-clean row */}
          <div className="flex flex-wrap gap-2 px-5 py-3 border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900">
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400 self-center mr-1">{tr("Template:")}</span>
            {(["notulen", "surat", "catatan"] as const).map((k) => (
              <button key={k} type="button" onClick={() => generateTemplate(k)} className={miniBtn}>
                {TEMPLATES[k].name.replace(" Gamato", "")}
              </button>
            ))}
            <button type="button" onClick={() => setPageOpen((v) => !v)} aria-expanded={pageOpen} className={cn(miniBtn, "ml-auto inline-flex items-center gap-1.5", pageOpen && "bg-indigo-600 text-white hover:bg-indigo-700 dark:bg-indigo-600 dark:hover:bg-indigo-700")}>
              <Settings2 className="w-3.5 h-3.5" />
              {tr("Tata letak halaman")}
            </button>
          </div>

          {/* Tata letak halaman */}
          {pageOpen && (
            <div className="px-5 py-4 border-b border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-800/40 space-y-4" role="group" aria-label={tr("Tata letak halaman")}>
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">{tr("Tata letak halaman")}</p>
                <button type="button" aria-label={tr("Tutup")} onClick={() => setPageOpen(false)} className="p-1 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"><X className="w-4 h-4" /></button>
              </div>
              <div className="grid sm:grid-cols-3 gap-3">
                <GamatoSelect label={tr("Ukuran kertas")} value={page.size} onChange={(e) => setPage((p) => ({ ...p, size: e.target.value as PaperSize }))}>
                  {(["A4", "A3", "A5", "Letter", "Legal"] as const).map((k) => <option key={k} value={k}>{k}</option>)}
                </GamatoSelect>
                <GamatoSelect label={tr("Orientasi")} value={page.orientation} onChange={(e) => setPage((p) => ({ ...p, orientation: e.target.value as "portrait" | "landscape" }))}>
                  <option value="portrait">{tr("Potret")}</option>
                  <option value="landscape">{tr("Lanskap")}</option>
                </GamatoSelect>
                <GamatoSelect label={tr("Preset margin")} value="" onChange={(e) => marginPreset(parseFloat(e.target.value))}>
                  <option value="" disabled>{tr("Pilih…")}</option>
                  <option value="2.54">{tr("Normal (2,54 cm)")}</option>
                  <option value="1.27">{tr("Sempit (1,27 cm)")}</option>
                  <option value="1.9">{tr("Sedang (1,9 cm)")}</option>
                  <option value="3.81">{tr("Lebar (3,81 cm)")}</option>
                </GamatoSelect>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {([["top", tr("Atas (cm)")], ["bottom", tr("Bawah (cm)")], ["left", tr("Kiri (cm)")], ["right", tr("Kanan (cm)")]] as const).map(([k, l]) => (
                  <label key={k} className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                    {l}
                    <input type="number" step={0.1} min={0} max={8} value={page.margins[k]} onChange={(e) => setMargin(k, parseFloat(e.target.value))} className={cn(fieldCls, "mt-1")} />
                  </label>
                ))}
              </div>
              <div className="grid sm:grid-cols-2 gap-3">
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  {tr("Teks header (kepala halaman)")}
                  <input type="text" maxLength={300} value={page.header} onChange={(e) => setPage((p) => ({ ...p, header: e.target.value }))} placeholder={tr("mis. Laporan Bulanan")} className={cn(fieldCls, "mt-1")} />
                </label>
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  {tr("Teks footer (kaki halaman)")}
                  <input type="text" maxLength={300} value={page.footer} onChange={(e) => setPage((p) => ({ ...p, footer: e.target.value }))} placeholder={tr("mis. Rahasia — hal. {halaman}/{total}")} className={cn(fieldCls, "mt-1")} />
                </label>
              </div>
              <div className="grid sm:grid-cols-2 gap-3">
                <GamatoSelect label={tr("Nomor halaman")} value={page.pageNumbers} onChange={(e) => setPage((p) => ({ ...p, pageNumbers: e.target.value as PageSetup["pageNumbers"] }))}>
                  <option value="none">{tr("Tanpa nomor")}</option>
                  <option value="number">{tr("1, 2, 3 …")}</option>
                  <option value="of">{tr("Halaman 1 dari N")}</option>
                </GamatoSelect>
                <GamatoSelect label={tr("Posisi nomor")} value={page.pageNumberAlign} disabled={page.pageNumbers === "none"} onChange={(e) => setPage((p) => ({ ...p, pageNumberAlign: e.target.value as PageSetup["pageNumberAlign"] }))}>
                  <option value="left">{tr("Kiri")}</option>
                  <option value="center">{tr("Tengah")}</option>
                  <option value="right">{tr("Kanan")}</option>
                </GamatoSelect>
              </div>
              <div className="flex items-center justify-between gap-3">
                <p className="text-xs text-slate-500 dark:text-slate-400">{tr("Token {halaman} dan {total} di header/footer diganti nomor halaman saat ekspor .pdf/.docx. Pengaturan ini juga berlaku untuk cetak.")}</p>
                <button type="button" className={miniBtn} onClick={() => setPage(normalizePageSetup(DEFAULT_PAGE_SETUP))}>{tr("Reset")}</button>
              </div>
            </div>
          )}

          <div className="flex flex-wrap gap-2 px-5 py-3 border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900">
            <span className="text-xs font-bold text-slate-500 dark:text-slate-400 self-center mr-1">{tr("Ubah:")}</span>
            {([
              ["trim", tr("Rapikan spasi")],
              ["noBlank", tr("Hapus baris kosong")],
            ] as const).map(([k, l]) => (
              <button key={k} type="button" onClick={() => quickClean(k)} className={miniBtn}>
                {l}
              </button>
            ))}
            {([
              ["upper", "AA", tr("HURUF BESAR SEMUA (seluruh dokumen)")],
              ["lower", "aa", tr("huruf kecil semua (seluruh dokumen)")],
              ["title", "Aa", tr("Huruf Besar Per Kata (seluruh dokumen)")],
            ] as const).map(([k, l, t]) => (
              <button key={k} type="button" title={t} aria-label={t} onClick={() => changeCase(k)} className={miniBtn}>
                {l}
              </button>
            ))}
          </div>

          {/* Cari & ganti */}
          <div className="px-5 py-3 border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 space-y-2" role="search" aria-label={tr("Cari & ganti")}>
            <div className="flex gap-3 items-end flex-wrap">
              <div className="flex-1 min-w-[9rem]">
                <label className="block text-sm font-semibold text-slate-700 dark:text-slate-200 mb-1.5" htmlFor="doc-find">{tr("Cari")}</label>
                <input
                  id="doc-find"
                  ref={findInputRef}
                  type="text"
                  value={findText}
                  onChange={(e) => setFindText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") { e.preventDefault(); stepMatch(e.shiftKey ? -1 : 1); }
                    if (e.key === "Escape") { setFindText(""); editorRef.current?.focus(); }
                  }}
                  placeholder={tr("Teks yang dicari…")}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2 text-sm text-slate-900 dark:text-slate-100 shadow-sm placeholder:text-slate-400 focus:border-indigo-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/10"
                />
              </div>
              <div className="flex-1 min-w-[9rem]">
                <Input label={tr("Ganti dengan")} value={replaceText} onChange={(e) => setReplaceText(e.target.value)} placeholder={tr("Teks pengganti…")} className="py-2" />
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => stepMatch(-1)} disabled={!matchState.total} aria-label={tr("Kecocokan sebelumnya")} className={cn(miniBtn, "disabled:opacity-40")}><ChevronUp className="w-3.5 h-3.5" /></button>
              <button type="button" onClick={() => stepMatch(1)} disabled={!matchState.total} aria-label={tr("Kecocokan berikutnya")} className={cn(miniBtn, "disabled:opacity-40")}><ChevronDown className="w-3.5 h-3.5" /></button>
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 min-w-[4.5rem]" aria-live="polite">
                {findText ? (matchState.total ? `${matchState.index + 1} / ${matchState.total}` : tr("0 hasil")) : ""}
              </span>
              <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"><input type="checkbox" checked={matchCase} onChange={(e) => setMatchCase(e.target.checked)} className="accent-indigo-600" />{tr("Huruf besar/kecil")}</label>
              <label className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"><input type="checkbox" checked={wholeWord} onChange={(e) => setWholeWord(e.target.checked)} className="accent-indigo-600" />{tr("Kata utuh")}</label>
              <span className="flex-1" />
              <Btn onClick={replaceCurrent} disabled={!matchState.total} variant="secondary" className="py-1.5 text-xs">{tr("Ganti")}</Btn>
              <Btn onClick={runFindReplace} disabled={!matchState.total} variant="secondary" className="py-1.5 text-xs">{tr("Ganti semua")}</Btn>
              <button type="button" onClick={() => { setFindText(""); setReplaceText(""); }} className="text-xs text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 shrink-0">{tr("Reset")}</button>
            </div>
          </div>

          <div className="sticky top-16 z-30 bg-white dark:bg-slate-900 shadow-sm">
          {/* Rich text formatting toolbar */}
          <RichToolbar editorRef={editorRef} onAfterCommand={afterEdit} onUndo={handleUndo} onRedo={handleRedo} canUndo={contentHistory.canUndo} canRedo={contentHistory.canRedo} onNotice={(m) => setDocInfo(m, "warning")} />

          {/* Kertas — lembar-lembar terpisah (WYSIWYG dengan ekspor) */}
          <div className="flex flex-wrap items-center gap-2 px-4 py-2 border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 text-xs" role="group" aria-label={tr("Zoom halaman")}>
            <span className="font-bold text-slate-500 dark:text-slate-400 mr-1">{tr("Zoom")}</span>
            <button type="button" aria-label={tr("Perkecil")} onClick={() => setZoomMode(Math.max(0.25, Math.round((zoom - 0.1) * 20) / 20))} className={miniBtn}>−</button>
            <span className="min-w-[3rem] text-center font-bold text-slate-700 dark:text-slate-200" aria-live="polite">{Math.round(zoom * 100)}%</span>
            <button type="button" aria-label={tr("Perbesar")} onClick={() => setZoomMode(Math.min(2, Math.round((zoom + 0.1) * 20) / 20))} className={miniBtn}>+</button>
            <button type="button" onClick={() => setZoomMode(1)} className={cn(miniBtn, zoomMode === 1 && "ring-2 ring-indigo-400")}>100%</button>
            <button type="button" onClick={() => setZoomMode("fit")} className={cn(miniBtn, zoomMode === "fit" && "ring-2 ring-indigo-400")}>{tr("Lebar halaman")}</button>
            <button type="button" onClick={() => setZoomMode("auto")} className={cn(miniBtn, zoomMode === "auto" && "ring-2 ring-indigo-400")}>{tr("Otomatis")}</button>
            <span className="ml-auto font-semibold text-slate-500 dark:text-slate-400">{hasContent ? pageCount : 1} {tr("halaman")}</span>
          </div>
          </div>
          <div
            ref={deskRef}
            className={cn("gp-desk p-2 sm:p-5 overflow-x-auto transition-colors", dropping && "ring-2 ring-indigo-400 ring-inset")}
            onDragOver={(e) => { if (e.dataTransfer?.types?.includes("Files")) { e.preventDefault(); setDropping(true); } }}
            onDragLeave={() => setDropping(false)}
            onDrop={handleDrop}
          >
            <div
              ref={editorWrapRef}
              className="relative mx-auto"
              style={{ width: paperW * zoom, height: Math.max(1, pageCount * (paperH + PAGE_GAP) - PAGE_GAP) * zoom }}
            >
              <div className="absolute left-0 top-0" style={{ width: paperW, transform: `scale(${zoom})`, transformOrigin: "top left" }}>
                <div
                  ref={editorRef}
                  contentEditable
                  suppressContentEditableWarning
                  role="textbox"
                  aria-multiline="true"
                  aria-label={tr("Isi dokumen")}
                  spellCheck
                  onInput={() => {
                    syncFromDom();
                    commitHistory({ continuous: true });
                  }}
                  onCompositionStart={() => { composingRef.current = true; }}
                  onCompositionEnd={() => { composingRef.current = false; schedulePaginate(); }}
                  onBlur={() => {
                    syncFromDom();
                    flushContentCommit();
                  }}
                  onKeyDown={handleEditorKeyDown}
                  onClick={(e) => {
                    const t = e.target as HTMLElement;
                    if (t.classList?.contains("gp-pgend") || t.closest?.("[data-autobreak]")) {
                      // klik di area kosong bawah halaman terakhir → kursor ke akhir dokumen
                      const el = editorRef.current;
                      const blocks = Array.from(el?.children ?? []).filter((c) => !c.hasAttribute("data-autobreak") && !c.classList.contains("gp-pgend"));
                      const last = blocks[blocks.length - 1] as HTMLElement | undefined;
                      if (last) {
                        const r = document.createRange();
                        r.selectNodeContents(last);
                        r.collapse(false);
                        const sel = window.getSelection();
                        sel?.removeAllRanges();
                        sel?.addRange(r);
                        el?.focus();
                      }
                    }
                    handleEditorClick(e);
                  }}
                  onPaste={handlePaste}
                  data-placeholder={tr("Mulai menulis di sini, atau gunakan template di atas…")}
                  className={cn(
                    "gp-doc relative text-slate-800 dark:text-slate-100 focus:outline-none",
                    "empty:before:content-[attr(data-placeholder)] empty:before:text-slate-400 dark:empty:before:text-slate-500"
                  )}
                  style={{
                    width: paperW,
                    minHeight: paperH,
                    boxSizing: "border-box",
                    paddingTop: page.margins.top * CM_TO_PX,
                    paddingBottom: 0,
                    paddingLeft: page.margins.left * CM_TO_PX,
                    paddingRight: page.margins.right * CM_TO_PX,
                    backgroundImage: `repeating-linear-gradient(to bottom, var(--gp-paper) 0, var(--gp-paper) ${paperH}px, var(--gp-desk) ${paperH}px, var(--gp-desk) ${paperH + PAGE_GAP}px)`,
                  }}
                />
                {/* header / footer / nomor halaman pada tiap lembar */}
                <div className="absolute inset-0 pointer-events-none select-none" aria-hidden="true">
                  {Array.from({ length: Math.min(pageCount, 500) }, (_, k) => {
                    const top = k * (paperH + PAGE_GAP);
                    const num = page.pageNumbers === "number" ? String(k + 1) : page.pageNumbers === "of" ? `${tr("Halaman")} ${k + 1} ${tr("dari")} ${pageCount}` : "";
                    const fill = (t: string) => t.replace(/\{(halaman|page)\}/gi, String(k + 1)).replace(/\{(total|pages)\}/gi, String(pageCount));
                    const txt = "absolute text-[12px] text-slate-500 dark:text-slate-400 whitespace-nowrap";
                    const pos = page.pageNumberAlign === "left" ? { left: page.margins.left * CM_TO_PX } : page.pageNumberAlign === "right" ? { right: page.margins.right * CM_TO_PX } : { left: "50%", transform: "translateX(-50%)" };
                    const fy = Math.max(14, page.margins.bottom * CM_TO_PX * 0.5);
                    return (
                      <React.Fragment key={k}>
                        {page.header.trim() && <span className={txt} style={{ top: top + Math.max(10, page.margins.top * CM_TO_PX * 0.45), left: page.margins.left * CM_TO_PX }}>{fill(page.header)}</span>}
                        {page.footer.trim() && <span className={txt} style={{ top: top + paperH - fy - (num ? 18 : 6), left: page.margins.left * CM_TO_PX }}>{fill(page.footer)}</span>}
                        {num && <span className={txt} style={{ top: top + paperH - fy, ...pos }}>{num}</span>}
                      </React.Fragment>
                    );
                  })}
                </div>
              </div>
              {selectedImg && editorWrapRef.current && (
                <div data-image-inspector>
                  <ImageInspector containerRef={editorWrapRef} img={selectedImg} scale={zoom} onChanged={afterEdit} onDeselect={() => setSelectedImg(null)} />
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Export buttons */}
        <div className="flex flex-wrap gap-3">
          <Btn onClick={exportDocx} disabled={isExporting || !hasContent} className="bg-indigo-600 hover:bg-indigo-700 text-white border-0 shadow-md shadow-indigo-600/20">
            {tr("Unduh .docx")}
          </Btn>
          <Btn onClick={exportPdf} disabled={isExporting || !hasContent} variant="secondary" className="gap-2">
            <Download className="w-4 h-4" />
            {tr("Unduh .pdf")}
          </Btn>
          <Btn onClick={downloadTxt} disabled={!plainText.trim()} variant="secondary" className="gap-2">
            <Download className="w-4 h-4" />
            {tr("Unduh .txt")}
          </Btn>
          <Btn onClick={exportHtml} disabled={!hasContent} variant="secondary" className="gap-2">
            <Download className="w-4 h-4" />
            {tr("Unduh .html")}
          </Btn>
          <Btn onClick={exportMd} disabled={!hasContent} variant="secondary" className="gap-2">
            <Download className="w-4 h-4" />
            {tr("Unduh .md")}
          </Btn>
          <Btn onClick={printDoc} disabled={!hasContent} variant="secondary" className="gap-2">
            <Printer className="w-4 h-4" />
            {tr("Cetak")}
          </Btn>
          <Btn onClick={saveSnapshot} disabled={!hasContent} variant="ghost" className="gap-2">
            <Copy className="w-4 h-4" />
            {tr("Snapshot")}
          </Btn>
          <Btn onClick={restoreSnapshot} disabled={!snapshot} variant="ghost">
            {tr("Pulihkan")}{snapshotLabel ? ` "${snapshotLabel}"` : ""}
          </Btn>
        </div>

        {docInfo && <GamatoInlineAlert message={docInfo} tone={docTone ?? (msgStarts(docInfo, "Gagal") || msgStarts(docInfo, "Teks tidak") ? "warning" : "success")} />}

        <p className="text-xs text-slate-500 dark:text-slate-400 px-1">
          {tr("Gambar yang disisipkan (termasuk hasil crop, ukuran, dan posisinya) ikut tersimpan utuh baik di ekspor")} <b>{tr(".pdf")}</b> {tr("maupun")} <b>{tr(".docx")}</b> {tr("— sama seperti yang tampil di editor.")}
        </p>
      </div>

      {/* Stats sidebar */}
      <div className="space-y-4 lg:sticky lg:top-24">
        <div className="bg-slate-900 dark:ring-1 dark:ring-slate-700 rounded-2xl p-5 text-white space-y-4">
          <p className="text-xs font-bold uppercase tracking-widest text-slate-300">{tr("Statistik")}</p>
          <div className="grid grid-cols-3 gap-3">
            {([
              [tr("Kata"), stats.words],
              [tr("Karakter"), stats.chars],
              [tr("Baris"), stats.lines],
            ] as const).map(([l, v]) => (
              <div key={l} className="text-center bg-slate-800 rounded-xl p-3">
                <div className="text-2xl font-bold text-white">{v}</div>
                <div className="text-xs text-slate-300 mt-0.5">{l}</div>
              </div>
            ))}
          </div>
          <div className="grid grid-cols-2 gap-3 text-center">
            <div className="bg-slate-800 rounded-xl p-2.5">
              <div className="text-lg font-bold text-white">{hasContent ? `≈ ${pageCount}` : 0}</div>
              <div className="text-xs text-slate-300">{tr("Halaman")}</div>
            </div>
            <div className="bg-slate-800 rounded-xl p-2.5">
              <div className="text-lg font-bold text-white">{stats.words ? Math.max(1, Math.round(stats.words / 200)) : 0}</div>
              <div className="text-xs text-slate-300">{tr("Menit baca")}</div>
            </div>
          </div>

          <div>
            <p className="text-xs font-bold uppercase tracking-widest text-slate-300 mb-2">{tr("Preview")}</p>
            <div className="bg-slate-800 rounded-xl p-3 max-h-40 overflow-hidden text-xs text-slate-300 leading-relaxed font-mono">
              {plainText ? (
                plainText
                  .split("\n")
                  .slice(0, 10)
                  .map((l, i) => (
                    <p key={i} className="truncate">
                      {l || "​"}
                    </p>
                  ))
              ) : (
                <p className="text-slate-300">{tr("Mulai menulis…")}</p>
              )}
            </div>
          </div>

          {outline.length > 0 && (
            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-slate-300 mb-2">{tr("Outline")}</p>
              <ul className="space-y-1">
                {outline.slice(0, 12).map((item) => (
                  <li key={`${item.index}-${item.line}`} style={{ paddingLeft: `${(item.level - 1) * 10}px` }}>
                    {item.heading ? (
                      <button type="button" onClick={() => goToHeading(item.index)} className="w-full text-left text-xs text-slate-300 hover:text-white truncate flex gap-1.5">
                        <span className="text-slate-400">›</span>
                        <span className="truncate">{item.line}</span>
                      </button>
                    ) : (
                      <span className="text-xs text-slate-300 truncate flex gap-1.5"><span className="text-slate-400">›</span>{item.line}</span>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <SectionBadge>{tr("Native — data tidak dikirim")}</SectionBadge>
        </div>
      </div>
    </div>
    </div>
  );
};
