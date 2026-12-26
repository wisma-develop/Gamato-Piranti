import { safeMsg } from "@/lib/safety";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Plus, X, Copy } from "lucide-react";
import { cn } from "@/utils/cn";
import { sanitizeFileName } from "@/utils/sanitize";
import { downloadBlob, fileToDataUrl } from "@/lib/file";
import { readPptxSlides } from "@/lib/officeReaders";
import { useHistoryState, useDebouncedCommit } from "@/hooks/useHistoryState";
import { useAutosave, useDraft } from "@/hooks/useAutosave";
import { AutosaveBar } from "@/components/ui/AutosaveBar";
import { GamatoDesktopRecommended } from "@/components/ui/GamatoDesktopRecommended";
import { useToast } from "@/components/ui/GamatoToast";
import {
  createEmptyDeck,
  createEmptySlide,
  createTitleSlide,
  newId,
  SLIDE_WIDTH,
  SLIDE_HEIGHT,
  DECK_THEMES,
  applyLayout,
  applyThemeToDeck,
  type LayoutKind,
  createTable,
  tableRowHeight,
  type ElementAnim,
  type SlideTransition,
  type TableElement,
  type Deck,
  type Slide,
  type SlideElement,
  type ShapeKind,
  type TextAlign,
} from "./slide/slideModel";
import { deckToImagesZipBlob, deckToPdfBlob } from "./slide/exportPdf";
import { deckToPptxBlob } from "./slide/exportPptx";
import { SlideToolbar } from "./slide/SlideToolbar";
import { SlideContextBar, type TableOp } from "./slide/SlideContextBar";
import { SlidePresenter } from "./slide/SlidePresenter";
import { SlideCanvas } from "./slide/SlideCanvas";
import { tr } from "@/i18n";

const DRAFT_KEY = "gamato.draft.slidestudio";
const isValidDeck = (v: unknown): v is Deck => {
  const d = v as Deck | null;
  return !!d && typeof d.title === "string" && Array.isArray(d.slides) && d.slides.length > 0
    && d.slides.every((sl) => !!sl && typeof sl.id === "string" && typeof sl.background === "string" && Array.isArray(sl.elements));
};

export const SlideStudio: React.FC = () => {
  const draft = useDraft<Deck>(DRAFT_KEY);
  const restored = isValidDeck(draft?.data);
  const history = useHistoryState<Deck>(() => (isValidDeck(draft?.data) ? draft.data : createEmptyDeck()));
  const deck = history.state;
  const autosave = useAutosave({ key: DRAFT_KEY, value: deck, restored });
  const [activeIdx, setActiveIdx] = useState(0);
  const activeSlide = deck.slides[Math.min(activeIdx, deck.slides.length - 1)];

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingTextId, setEditingTextId] = useState<string | null>(null);
  const [presenting, setPresenting] = useState(false);
  const [presentIdx, setPresentIdx] = useState(0);
  const [isExporting, setIsExporting] = useState(false);
  const { showToast } = useToast();
  const debounced = useDebouncedCommit(() => history.commit(), 400);

  const selectedElement: SlideElement | null = useMemo(
    () => activeSlide?.elements.find((e) => e.id === selectedId) ?? null,
    [activeSlide, selectedId]
  );

  const mutateActiveSlide = useCallback(
    (fn: (slide: Slide) => Slide, opts?: { commit?: boolean }) => {
      history.set((prev) => ({ ...prev, slides: prev.slides.map((s, i) => (i === activeIdx ? fn(s) : s)) }), opts);
    },
    [activeIdx, history]
  );

  // ─── Slide list actions ──────────────────────────────────────────────
  const addSlide = useCallback(() => {
    history.set((prev) => {
      const next = [...prev.slides];
      next.splice(activeIdx + 1, 0, createEmptySlide());
      return { ...prev, slides: next };
    });
    setActiveIdx((i) => i + 1);
    setSelectedId(null);
  }, [activeIdx, history]);

  const duplicateSlide = useCallback(() => {
    history.set((prev) => {
      const src = prev.slides[activeIdx];
      const clone: Slide = { ...src, id: newId("slide"), elements: src.elements.map((el) => ({ ...el, id: newId("el") })) };
      const next = [...prev.slides];
      next.splice(activeIdx + 1, 0, clone);
      return { ...prev, slides: next };
    });
    setActiveIdx((i) => i + 1);
  }, [activeIdx, history]);

  const removeSlide = useCallback(
    (idx: number) => {
      if (deck.slides.length <= 1) return;
      history.set((prev) => ({ ...prev, slides: prev.slides.filter((_, i) => i !== idx) }));
      setActiveIdx((cur) => Math.max(0, cur >= idx ? cur - 1 : cur));
      setSelectedId(null);
    },
    [deck.slides.length, history]
  );

  const reorderSlide = useCallback(
    (from: number, to: number) => {
      if (from === to) return;
      history.set((prev) => {
        const next = [...prev.slides];
        const [moved] = next.splice(from, 1);
        next.splice(to, 0, moved);
        return { ...prev, slides: next };
      });
      setActiveIdx(to);
    },
    [history]
  );

  // ─── Element actions ─────────────────────────────────────────────────
  const addText = useCallback(() => {
    const id = newId("el");
    mutateActiveSlide((slide) => ({
      ...slide,
      elements: [...slide.elements, { id, kind: "text", x: 260, y: 220, width: 440, height: 100, text: tr("Teks baru"), fontSize: 28, color: "#0f172a" }],
    }));
    setSelectedId(id);
  }, [mutateActiveSlide]);

  const addShape = useCallback(
    (shape: ShapeKind) => {
      const id = newId("el");
      mutateActiveSlide((slide) => ({
        ...slide,
        elements: [
          ...slide.elements,
          {
            id,
            kind: "shape",
            shape,
            x: 340,
            y: 200,
            width: shape === "line" ? 200 : 180,
            height: shape === "line" ? 0 : 180,
            fill: "#6366f1",
            strokeWidth: shape === "line" ? 4 : 0,
          },
        ],
      }));
      setSelectedId(id);
    },
    [mutateActiveSlide]
  );

  const addImage = useCallback(
    async (file: File) => {
      const dataUrl = await fileToDataUrl(file);
      const img = new Image();
      await new Promise<void>((resolve) => {
        img.onload = () => resolve();
        img.onerror = () => resolve();
        img.src = dataUrl;
      });
      const maxW = 480;
      const ratio = img.width && img.height ? img.height / img.width : 0.6;
      const width = Math.min(maxW, img.width || maxW);
      const height = width * (ratio || 0.6);
      const id = newId("el");
      mutateActiveSlide((slide) => ({
        ...slide,
        elements: [...slide.elements, { id, kind: "image", x: (960 - width) / 2, y: (540 - height) / 2, width, height, src: dataUrl }],
      }));
      setSelectedId(id);
    },
    [mutateActiveSlide]
  );

  const deleteSelected = useCallback(() => {
    if (!selectedId) return;
    mutateActiveSlide((slide) => ({ ...slide, elements: slide.elements.filter((e) => e.id !== selectedId) }));
    setSelectedId(null);
  }, [selectedId, mutateActiveSlide]);

  const bringToFront = useCallback(() => {
    if (!selectedId) return;
    mutateActiveSlide((slide) => {
      const el = slide.elements.find((e) => e.id === selectedId);
      if (!el) return slide;
      return { ...slide, elements: [...slide.elements.filter((e) => e.id !== selectedId), el] };
    });
  }, [selectedId, mutateActiveSlide]);

  const sendToBack = useCallback(() => {
    if (!selectedId) return;
    mutateActiveSlide((slide) => {
      const el = slide.elements.find((e) => e.id === selectedId);
      if (!el) return slide;
      return { ...slide, elements: [el, ...slide.elements.filter((e) => e.id !== selectedId)] };
    });
  }, [selectedId, mutateActiveSlide]);

  const changeElement = useCallback(
    (id: string, patch: Partial<SlideElement>, opts?: { commit?: boolean }) => {
      mutateActiveSlide(
        (slide) => ({
          ...slide,
          elements: slide.elements.map((e) => {
            if (e.id !== id) return e;
            const n = { ...e, ...patch } as SlideElement;
            // tinggi tabel selalu = jumlah baris × tinggi baris
            if (n.kind === "table") n.height = n.rows.length * tableRowHeight(n.fontSize);
            return n;
          }),
        }),
        opts
      );
      if (opts?.commit === false) debounced.schedule();
    },
    [mutateActiveSlide, debounced]
  );

  const commitDrag = useCallback(() => {
    debounced.flushNow();
  }, [debounced]);

  const updateTextFormat = useCallback(
    (patch: Partial<{ bold: boolean; italic: boolean; underline: boolean; fontFamily: string; align: TextAlign; color: string; fontSize: number }>) => {
      if (!selectedId) return;
      changeElement(selectedId, patch as Partial<SlideElement>);
    },
    [selectedId, changeElement]
  );

  const clipEl = useRef<SlideElement | null>(null);
  const duplicateElement = useCallback(() => {
    const src = activeSlide.elements.find((e) => e.id === selectedId) ?? clipEl.current;
    if (!src) return;
    const copy = { ...src, id: newId("el"), x: src.x + 20, y: src.y + 20 } as SlideElement;
    mutateActiveSlide((slide) => ({ ...slide, elements: [...slide.elements, copy] }));
    setSelectedId(copy.id);
  }, [activeSlide.elements, selectedId, mutateActiveSlide]);

  const alignSelected = useCallback(
    (mode: "left" | "centerH" | "right" | "top" | "centerV" | "bottom") => {
      if (!selectedId) return;
      mutateActiveSlide((slide) => ({
        ...slide,
        elements: slide.elements.map((e) => {
          if (e.id !== selectedId) return e;
          const w = Math.abs(e.width), h = Math.abs(e.height);
          const x0 = e.width < 0 ? e.width : 0, y0 = e.height < 0 ? e.height : 0;
          if (mode === "left") return { ...e, x: -x0 };
          if (mode === "centerH") return { ...e, x: (SLIDE_WIDTH - w) / 2 - x0 };
          if (mode === "right") return { ...e, x: SLIDE_WIDTH - w - x0 };
          if (mode === "top") return { ...e, y: -y0 };
          if (mode === "centerV") return { ...e, y: (SLIDE_HEIGHT - h) / 2 - y0 };
          return { ...e, y: SLIDE_HEIGHT - h - y0 };
        }),
      }));
    },
    [selectedId, mutateActiveSlide]
  );

  const applySlideLayout = useCallback(
    (kind: LayoutKind) => {
      mutateActiveSlide((slide) => applyLayout(slide, kind));
      setSelectedId(null);
    },
    [mutateActiveSlide]
  );

  const applyTheme = useCallback(
    (id: string) => {
      const th = DECK_THEMES.find((x) => x.id === id);
      if (th) history.set((prev) => applyThemeToDeck(prev, th));
    },
    [history]
  );

  const setNotes = useCallback(
    (notes: string) => mutateActiveSlide((slide) => ({ ...slide, notes }), { commit: false }),
    [mutateActiveSlide]
  );

  const exportPptx = useCallback(async () => {
    setIsExporting(true);
    try {
      downloadBlob(await deckToPptxBlob(deck), `${sanitizeFileName(deck.title || "presentasi")}.pptx`);
      showToast(tr("PPTX berhasil diunduh."), "success");
    } catch {
      showToast(tr("Gagal membuat PPTX."), "error");
    } finally {
      setIsExporting(false);
    }
  }, [deck, showToast]);

  const changeText = useCallback(
    (id: string, text: string) => {
      changeElement(id, { text } as Partial<SlideElement>, { commit: false });
    },
    [changeElement]
  );

  const setBackground = useCallback(
    (hex: string) => {
      mutateActiveSlide((slide) => ({ ...slide, background: hex }));
    },
    [mutateActiveSlide]
  );

  // ─── Import .pptx ────────────────────────────────────────────────────
  const importPptx = useCallback(
    async (file: File) => {
      try {
        const parsed = await readPptxSlides(file);
        const slides: Slide[] = parsed.map((s) => {
          const slide = createTitleSlide(s.title);
          if (s.bullets.length) {
            slide.elements.push({
              id: newId("el"),
              kind: "text",
              x: 100,
              y: 220,
              width: 760,
              height: 280,
              text: s.bullets.map((b) => `•  ${b}`).join("\n"),
              fontSize: 20,
              align: "left",
              color: "#334155",
            });
          }
          return slide;
        });
        if (!slides.length) {
          showToast(tr("Tidak ada slide yang bisa dibaca dari file .pptx ini."), "error");
          return;
        }
        history.set((prev) => ({ ...prev, slides }));
        setActiveIdx(0);
        setSelectedId(null);
        showToast(tr("{0} slide berhasil diimpor dari .pptx.", slides.length), "success");
      } catch (err: unknown) {
        showToast(safeMsg(err) || tr("Gagal membaca file .pptx."), "error");
      }
    },
    [history, showToast]
  );

  // ─── Export ──────────────────────────────────────────────────────────
  const exportPdf = useCallback(async () => {
    setIsExporting(true);
    try {
      const blob = await deckToPdfBlob(deck);
      downloadBlob(blob, `${sanitizeFileName(deck.title || "presentasi")}.pdf`);
      showToast(tr("PDF berhasil diunduh."), "success");
    } catch {
      showToast(tr("Gagal membuat PDF."), "error");
    } finally {
      setIsExporting(false);
    }
  }, [deck, showToast]);

  const exportImages = useCallback(async () => {
    setIsExporting(true);
    try {
      const blob = await deckToImagesZipBlob(deck);
      downloadBlob(blob, `${sanitizeFileName(deck.title || "presentasi")}-gambar.zip`);
      showToast(tr("Gambar (.zip) berhasil diunduh."), "success");
    } catch {
      showToast(tr("Gagal membuat gambar."), "error");
    } finally {
      setIsExporting(false);
    }
  }, [deck, showToast]);

  // ─── Keyboard shortcuts (undo/redo, delete, escape) ────────────────
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const isTyping = target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable;
      if (presenting) return; // penyaji layar penuh menangani tombolnya sendiri
      if (isTyping) return;
      const meta = e.ctrlKey || e.metaKey;
      if (meta && e.key.toLowerCase() === "z") {
        e.preventDefault();
        history.undo();
      } else if (meta && e.key.toLowerCase() === "y") {
        e.preventDefault();
        history.redo();
      } else if (meta && e.key.toLowerCase() === "d" && selectedId) {
        e.preventDefault();
        duplicateElement();
      } else if (meta && e.key.toLowerCase() === "c" && selectedId) {
        clipEl.current = activeSlide.elements.find((x) => x.id === selectedId) ?? null;
      } else if (meta && e.key.toLowerCase() === "v" && clipEl.current) {
        e.preventDefault();
        duplicateElement();
      } else if (selectedId && e.key.startsWith("Arrow")) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const dx = e.key === "ArrowLeft" ? -step : e.key === "ArrowRight" ? step : 0;
        const dy = e.key === "ArrowUp" ? -step : e.key === "ArrowDown" ? step : 0;
        mutateActiveSlide((slide) => ({ ...slide, elements: slide.elements.map((x) => (x.id === selectedId ? { ...x, x: x.x + dx, y: x.y + dy } : x)) }), { commit: false });
        debounced.schedule();
      } else if ((e.key === "Delete" || e.key === "Backspace") && selectedId) {
        e.preventDefault();
        deleteSelected();
      } else if (e.key === "Escape") {
        setSelectedId(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [presenting, deck.slides.length, selectedId, deleteSelected, history, duplicateElement, activeSlide.elements, mutateActiveSlide, debounced]);

  const startPresent = useCallback(() => {
    // Fullscreen harus diminta di dalam gestur klik ini (bukan di efek/ref yang belum ada) agar browser mengizinkannya.
    document.documentElement.requestFullscreen?.().catch(() => {});
    setPresentIdx(activeIdx);
    setPresenting(true);
  }, [activeIdx]);

  const addTable = useCallback(() => {
    const t = createTable(4, 3);
    mutateActiveSlide((slide) => ({ ...slide, elements: [...slide.elements, t] }));
    setSelectedId(t.id);
  }, [mutateActiveSlide]);

  const setTransition = useCallback((t: SlideTransition) => mutateActiveSlide((slide) => ({ ...slide, transition: t.type === "none" ? undefined : t })), [mutateActiveSlide]);
  const applyTransitionAll = useCallback(() => {
    const t = activeSlide.transition;
    history.set((prev) => ({ ...prev, slides: prev.slides.map((s) => ({ ...s, transition: t })) }));
  }, [activeSlide.transition, history]);
  const setAnim = useCallback(
    (a: ElementAnim | null) => {
      if (!selectedId) return;
      mutateActiveSlide((slide) => ({ ...slide, elements: slide.elements.map((e) => (e.id === selectedId ? ({ ...e, anim: a ?? undefined } as SlideElement) : e)) }));
    },
    [selectedId, mutateActiveSlide]
  );
  const tablePatch = useCallback(
    (patch: Partial<TableElement>) => {
      if (selectedId) changeElement(selectedId, patch as Partial<SlideElement>);
    },
    [selectedId, changeElement]
  );
  const tableOp = useCallback(
    (op: TableOp) => {
      const el = activeSlide.elements.find((e) => e.id === selectedId);
      if (!el || el.kind !== "table") return;
      let rows = el.rows.map((r) => [...r]);
      const cols = rows[0]?.length ?? 1;
      if (op === "addRow" && rows.length < 20) rows.push(Array(cols).fill(""));
      else if (op === "delRow" && rows.length > 1) rows = rows.slice(0, -1);
      else if (op === "addCol" && cols < 10) rows = rows.map((r) => [...r, ""]);
      else if (op === "delCol" && cols > 1) rows = rows.map((r) => r.slice(0, -1));
      else return;
      tablePatch({ rows });
    },
    [activeSlide.elements, selectedId, tablePatch]
  );

  if (!activeSlide) return null;

  return (
    <div className="space-y-4">
      <AutosaveBar autosave={autosave} what="presentasi" />
      <GamatoDesktopRecommended toolName="Slide Studio" />

      <SlideToolbar
        selected={selectedElement}
        background={activeSlide.background}
        onSetBackground={setBackground}
        onAddText={addText}
        onAddShape={addShape}
        onAddImage={addImage}
        onDeleteSelected={deleteSelected}
        onBringToFront={bringToFront}
        onSendToBack={sendToBack}
        onUpdateText={updateTextFormat}
        onApplyLayout={applySlideLayout}
        onApplyTheme={applyTheme}
        onAlign={alignSelected}
        onDuplicateElement={duplicateElement}
        onExportPptx={exportPptx}
        onAddTable={addTable}
        canUndo={history.canUndo}
        canRedo={history.canRedo}
        onUndo={() => history.undo()}
        onRedo={() => history.redo()}
        onPresent={startPresent}
        onImportPptx={importPptx}
        onExportPdf={exportPdf}
        onExportImages={exportImages}
      />

      <SlideContextBar
        transition={activeSlide.transition}
        onTransition={setTransition}
        onTransitionAll={applyTransitionAll}
        selected={activeSlide.elements.find((e) => e.id === selectedId) ?? null}
        onAnim={setAnim}
        onTableOp={tableOp}
        onTablePatch={tablePatch}
      />

      <div className="grid lg:grid-cols-[200px_1fr] gap-4 items-start">
        {/* Slide list sidebar */}
        <div className="flex lg:flex-col gap-2 overflow-x-auto lg:overflow-visible lg:max-h-[70vh] lg:overflow-y-auto pb-2 lg:pb-0">
          {deck.slides.map((s, i) => (
            <div
              key={s.id}
              draggable
              onDragStart={(e) => e.dataTransfer.setData("text/plain", String(i))}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const from = parseInt(e.dataTransfer.getData("text/plain"), 10);
                if (!Number.isNaN(from)) reorderSlide(from, i);
              }}
              onClick={() => {
                setActiveIdx(i);
                setSelectedId(null);
              }}
              className={cn(
                "group relative shrink-0 w-32 lg:w-full rounded-lg border-2 cursor-pointer overflow-hidden transition-colors",
                i === activeIdx ? "border-indigo-500" : "border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600"
              )}
            >
              <div className="w-full" style={{ aspectRatio: "960 / 540", background: s.background }}>
                <SlideCanvas
                  slide={s}
                  selectedId={null}
                  editingTextId={null}
                  onSelect={() => {}}
                  onChangeElement={() => {}}
                  onCommitChange={() => {}}
                  onStartEditText={() => {}}
                  onChangeText={() => {}}
                  onStopEditText={() => {}}
                  readOnly
                />
              </div>
              <span className="absolute bottom-1 left-1.5 text-[10px] font-bold text-white bg-black/50 rounded px-1.5 py-0.5">{i + 1}</span>
              {deck.slides.length > 1 && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    removeSlide(i);
                  }}
                  aria-label={tr("Hapus slide {0}", i + 1)}
                  className="absolute top-1 right-1 opacity-0 group-hover:opacity-100 transition-opacity bg-red-500 text-white rounded-full p-0.5"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>
          ))}
          <div className="flex gap-2 lg:flex-col shrink-0">
            <button
              type="button"
              onClick={addSlide}
              className="flex-1 lg:w-full flex items-center justify-center gap-1.5 py-2.5 rounded-lg border border-dashed border-slate-300 dark:border-slate-600 text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold transition-colors"
            >
              <Plus className="w-3.5 h-3.5" /> {tr("Slide")}
            </button>
            <button
              type="button"
              onClick={duplicateSlide}
              className="flex-1 lg:w-full flex items-center justify-center gap-1.5 py-2.5 rounded-lg border border-dashed border-slate-300 dark:border-slate-600 text-slate-500 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800 text-xs font-semibold transition-colors"
            >
              <Copy className="w-3.5 h-3.5" /> {tr("Duplikat")}
            </button>
          </div>
        </div>

        {/* Main editing canvas */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm">
          <SlideCanvas
            slide={activeSlide}
            selectedId={selectedId}
            editingTextId={editingTextId}
            onSelect={setSelectedId}
            onChangeElement={changeElement}
            onCommitChange={commitDrag}
            onStartEditText={setEditingTextId}
            onChangeText={changeText}
            onStopEditText={() => {
              commitDrag();
              setEditingTextId(null);
            }}
          />
          <label className="block mt-4">
            <span className="block text-xs font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400 mb-1.5">{tr("Catatan pembicara")}</span>
            <textarea
              value={activeSlide.notes ?? ""}
              onChange={(e) => setNotes(e.target.value)}
              onBlur={commitDrag}
              rows={3}
              placeholder={tr("Tulis catatan untuk slide ini (ikut diekspor ke .pptx)…")}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-800 dark:text-slate-100 placeholder:text-slate-400 resize-y"
            />
          </label>
        </div>
      </div>

      {isExporting && <p className="text-xs text-slate-400 dark:text-slate-500">{tr("Menyiapkan file untuk diunduh…")}</p>}

      {/* Mode tampil: fullscreen otomatis, hanya isi slide */}
      {presenting && <SlidePresenter deck={deck} startIndex={presentIdx} onExit={() => setPresenting(false)} />}
    </div>
  );
};
