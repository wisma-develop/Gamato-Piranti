import React, { useEffect, useRef, useState } from "react";
import { Bold, Italic, ListOrdered, Link2, Image as ImageIcon, AlignLeft, AlignCenter, AlignRight, Type, Rows3, Square, Circle, Minus, ArrowRight, Shapes, Palette, Highlighter, Table2, IndentIncrease, IndentDecrease, SeparatorHorizontal } from "lucide-react";
import { cn } from "@/utils/cn";
import { GamatoTooltip } from "@/components/ui/GamatoTooltip";
import { GamatoSelect } from "@/components/ui/GamatoSelect";
import { fileToDataUrl } from "@/lib/file";
import { useDialog } from "@/hooks/useDialog";
import { AnchoredPortal } from "@/components/ui/AnchoredPortal";
import { ColorSwatchPicker } from "./ColorSwatchPicker";
import { cmdBold, cmdItalic, cmdUnderline, cmdStrikethrough, cmdSubscript, cmdSuperscript,
  cmdToggleList, cmdAlign, cmdForeColor, cmdHighlight,
  cmdFontName, cmdFontSize, cmdChangeCaseSelection, cmdInsertLink, cmdInsertImage, cmdRemoveFormat,
  cmdSetLineHeight, cmdSetSpaceAfter, cmdInsertShape, type ShapeKind,
  cmdSetBlockStyle, currentBlockStyle, cmdIndentBlocks, cmdInsertHr, cmdInsertPageBreak, cmdInsertTable, cmdTableOp, cmdSetCellBackground, tableContext,
  type BlockStyle, type TableOp,
} from "./commands";
import { tr } from "@/i18n";

const FONT_FAMILIES = [
  { id: "Alan Sans, sans-serif", label: tr("Alan Sans") },
  { id: "Arial, sans-serif", label: tr("Arial") },
  { id: "Georgia, serif", label: tr("Georgia") },
  { id: "'Times New Roman', serif", label: tr("Times New Roman") },
  { id: "'Courier New', monospace", label: tr("Courier New") },
  { id: "'Playfair Display', serif", label: tr("Playfair Display") },
];

const FONT_SIZES = [12, 14, 16, 18, 20, 24, 28, 32, 40, 48];

const TEXT_COLOR_PRESETS = ["#0f172a", "#dc2626", "#ea580c", "#ca8a04", "#16a34a", "#0891b2", "#2563eb", "#4f46e5", "#a21caf", "#db2777", "#64748b", "#ffffff"];
const HIGHLIGHT_COLOR_PRESETS = ["#fef08a", "#fde68a", "#bbf7d0", "#a7f3d0", "#bfdbfe", "#c7d2fe", "#fbcfe8", "#fecaca"];
const SHAPE_COLOR_PRESETS = ["#4f46e5", "#0f172a", "#dc2626", "#ea580c", "#16a34a", "#0891b2", "#a21caf", "#64748b"];

/** Small pill/square button used throughout the toolbar. */
const ToolBtn: React.FC<{
  onClick: () => void;
  title: string;
  active?: boolean;
  className?: string;
  children: React.ReactNode;
}> = ({ onClick, title, active, className, children }) => (
  <GamatoTooltip label={title}>
    <button
      type="button"
      aria-label={title}
      aria-pressed={active === undefined ? undefined : active}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={cn(
        "h-8 min-w-[2rem] px-2 inline-flex items-center justify-center rounded-lg text-sm font-semibold transition-colors",
        active
          ? "bg-indigo-600 text-white"
          : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800",
        className
      )}
    >
      {/* teks singkat di tombol (Tx, AA, x₂) bersifat dekoratif; nama aksesibel = aria-label */}
      <span aria-hidden="true" className="inline-flex items-center justify-center">{children}</span>
    </button>
  </GamatoTooltip>
);

const Sep: React.FC = () => <div className="w-px h-6 bg-slate-200 dark:bg-slate-700 mx-1 shrink-0" />;

export const RichToolbar: React.FC<{
  editorRef: React.RefObject<HTMLDivElement | null>;
  onAfterCommand: () => void;
  onUndo: () => void;
  onRedo: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onNotice?: (msg: string) => void;
}> = ({ editorRef, onAfterCommand, onUndo, onRedo, canUndo, canRedo, onNotice }) => {
  const dialog = useDialog();
  const [fontSize, setFontSize] = useState(16);
  const [shapeMenuOpen, setShapeMenuOpen] = useState(false);
  const [blockStyle, setBlockStyle] = useState<BlockStyle | "other">("p");
  const [inTable, setInTable] = useState(false);
  const [tableMenuOpen, setTableMenuOpen] = useState(false);
  const tableAnchorRef = useRef<HTMLDivElement>(null);
  const [tblRows, setTblRows] = useState(3);
  const [tblCols, setTblCols] = useState(3);
  const [tblHeader, setTblHeader] = useState(true);
  const [cellColorOpen, setCellColorOpen] = useState(false);
  const shapeAnchorRef = useRef<HTMLDivElement>(null);
  const [textColorOpen, setTextColorOpen] = useState(false);
  const [highlightOpen, setHighlightOpen] = useState(false);
  const [shapeStroke, setShapeStroke] = useState("#4f46e5");
  const [shapeFill, setShapeFill] = useState("transparent");
  const [shapeColorOpen, setShapeColorOpen] = useState<"stroke" | "fill" | null>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  // Any focusable trigger (Gamato's custom select/dropdown, color swatch
  // picker, or anything that opens an async modal like the link dialog)
  // steals window focus the moment it's interacted with, which collapses
  // whatever text selection the user had made in the editor. Regular ToolBtn
  // buttons dodge this with onMouseDown={preventDefault} (focus never leaves
  // the editor at all), but that trick can't be used on our dropdown/color
  // triggers — doing so stops them from opening. Instead we explicitly
  // snapshot the Selection Range the moment the user starts interacting with
  // one of these controls, then restore that exact Range right before
  // running the formatting command — regardless of whatever focus juggling
  // happened in between. This is what was silently breaking Highlight, Text
  // Color, Font Family and Font Size on any selected text.
  const savedRangeRef = useRef<Range | null>(null);

  const saveSelection = () => {
    const sel = window.getSelection();
    if (sel && sel.rangeCount > 0 && editorRef.current && editorRef.current.contains(sel.anchorNode)) {
      savedRangeRef.current = sel.getRangeAt(0).cloneRange();
    }
  };

  const restoreSelection = () => {
    if (!savedRangeRef.current) return;
    const sel = window.getSelection();
    if (!sel) return;
    sel.removeAllRanges();
    sel.addRange(savedRangeRef.current);
  };

  /**
   * For plain toolbar buttons (Bold, Italic, lists, align, ...): these never
   * lose focus/selection in the first place (ToolBtn's onMouseDown already
   * prevents that), so this must NOT touch the selection at all — doing so
   * previously clobbered a perfectly fresh selection with a stale one saved
   * from an earlier, unrelated color/font pick.
   */
  const withFocus = (fn: () => void) => {
    editorRef.current?.focus();
    fn();
    onAfterCommand();
  };

  /**
   * For controls that DO lose the selection (Gamato's custom dropdowns,
   * color swatch pickers, and anything that opens an async modal like the
   * link dialog): restores the Range captured by saveSelection() right before
   * running the command, then immediately discards it so it can never leak
   * into a later, unrelated action.
   */
  const withRestoredSelection = (fn: () => void) => {
    editorRef.current?.focus();
    restoreSelection();
    savedRangeRef.current = null;
    fn();
    onAfterCommand();
  };

  // ─── Active-state indicators (bold/italic/align/list/etc. light up when
  // the current selection already has that formatting, like every other
  // word processor) ───────────────────────────────────────────────────────
  const [activeStates, setActiveStates] = useState<Record<string, boolean>>({});
  useEffect(() => {
    const update = () => {
      const el = editorRef.current;
      const sel = window.getSelection();
      if (!el || !sel || !sel.anchorNode || !el.contains(sel.anchorNode)) return;
      setBlockStyle(currentBlockStyle(el));
      setInTable(!!tableContext(el));
      try {
        setActiveStates({
          bold: document.queryCommandState("bold"),
          italic: document.queryCommandState("italic"),
          underline: document.queryCommandState("underline"),
          strikethrough: document.queryCommandState("strikeThrough"),
          subscript: document.queryCommandState("subscript"),
          superscript: document.queryCommandState("superscript"),
          insertUnorderedList: document.queryCommandState("insertUnorderedList"),
          insertOrderedList: document.queryCommandState("insertOrderedList"),
          justifyLeft: document.queryCommandState("justifyLeft"),
          justifyCenter: document.queryCommandState("justifyCenter"),
          justifyRight: document.queryCommandState("justifyRight"),
          justifyFull: document.queryCommandState("justifyFull"),
        });
      } catch {
        // queryCommandState can throw on an empty/detached selection — safe to ignore.
      }
    };
    document.addEventListener("selectionchange", update);
    return () => document.removeEventListener("selectionchange", update);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleInsertLink = async () => {
    // Snapshot the selection right now, BEFORE the async modal dialog opens
    // and steals focus — otherwise cmdInsertLink sees no selection at all
    // and falls back to inserting the raw URL as new text instead of
    // turning the user's selected words into a hyperlink.
    saveSelection();
    const values = await dialog.form({
      title: tr("Sisipkan Tautan"),
      description: tr("Masukkan alamat URL. Jika ada teks yang sedang diblok, teks itu akan otomatis menjadi hyperlink ke alamat ini — persis seperti di Word."),
      icon: <Link2 className="w-5 h-5" />,
      submitLabel: tr("Sisipkan"),
      fields: [
        { key: "url", label: tr("URL Tautan"), placeholder: "https://example.com", required: true, type: "text" },
      ],
    });
    const url = values?.url?.trim();
    if (!url) return;
    withRestoredSelection(() => cmdInsertLink(url));
  };

  const handleInsertImage = () => imageInputRef.current?.click();

  const handleImageFile = async (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    const dataUrl = await fileToDataUrl(file);
    withFocus(() => cmdInsertImage(dataUrl));
    if (imageInputRef.current) imageInputRef.current.value = "";
  };

  const SHAPE_OPTIONS: { kind: ShapeKind; label: string; icon: React.ReactNode }[] = [
    { kind: "rectangle", label: tr("Kotak"), icon: <Square className="w-4 h-4" /> },
    { kind: "circle", label: tr("Lingkaran"), icon: <Circle className="w-4 h-4" /> },
    { kind: "line", label: tr("Garis"), icon: <Minus className="w-4 h-4" /> },
    { kind: "arrow", label: tr("Panah"), icon: <ArrowRight className="w-4 h-4" /> },
  ];

  const handleInsertShape = async (kind: ShapeKind) => {
    setShapeMenuOpen(false);
    setShapeColorOpen(null);
    editorRef.current?.focus();
    restoreSelection();
    savedRangeRef.current = null;
    await cmdInsertShape(kind, { stroke: shapeStroke, fill: shapeFill });
    onAfterCommand();
  };

  return (
    <div className="flex flex-wrap items-center gap-1 px-3 py-2 border-b border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900">
      {/* Undo / redo — covers every edit (formatting, images, shapes, spacing, ...), not just typing */}
      <ToolBtn title={tr("Urungkan (Ctrl+Z)")} onClick={onUndo} className={!canUndo ? "opacity-30 pointer-events-none" : undefined}>↺</ToolBtn>
      <ToolBtn title={tr("Ulangi (Ctrl+Y)")} onClick={onRedo} className={!canRedo ? "opacity-30 pointer-events-none" : undefined}>↻</ToolBtn>

      <Sep />

      {/* Gaya paragraf */}
      <GamatoTooltip label={tr("Gaya paragraf")}>
        <GamatoSelect
          value={blockStyle === "other" ? "" : blockStyle}
          onMouseDown={(e) => { e.stopPropagation(); saveSelection(); }}
          onFocus={saveSelection}
          onChange={(e) => { if (editorRef.current) withRestoredSelection(() => cmdSetBlockStyle(e.target.value as BlockStyle, editorRef.current!)); }}
          className="h-8 px-2 py-0 rounded-lg text-xs font-medium max-w-[8rem]"
          aria-label={`${tr("Gaya paragraf")}: ${({ p: tr("Normal"), h1: tr("Judul 1"), h2: tr("Judul 2"), h3: tr("Judul 3"), h4: tr("Judul 4"), quote: tr("Kutipan") } as Record<string, string>)[blockStyle] ?? tr("Gaya")}`}
        >
          <option value="" disabled>{tr("Gaya")}</option>
          <option value="p">{tr("Normal")}</option>
          <option value="h1">{tr("Judul 1")}</option>
          <option value="h2">{tr("Judul 2")}</option>
          <option value="h3">{tr("Judul 3")}</option>
          <option value="h4">{tr("Judul 4")}</option>
          <option value="quote">{tr("Kutipan")}</option>
        </GamatoSelect>
      </GamatoTooltip>

      {/* Font family */}
      <GamatoTooltip label={tr("Jenis font")}>
        <GamatoSelect
          onMouseDown={(e) => { e.stopPropagation(); saveSelection(); }}
          onFocus={saveSelection}
          onChange={(e) => withRestoredSelection(() => cmdFontName(e.target.value))}
          defaultValue=""
          className="h-8 px-2 py-0 rounded-lg text-xs font-medium max-w-[8.5rem]"
        >
          <option value="" disabled>
            {tr("Font")}
          </option>
          {FONT_FAMILIES.map((f) => (
            <option key={f.id} value={f.id}>
              {f.label}
            </option>
          ))}
        </GamatoSelect>
      </GamatoTooltip>

      {/* Font size */}
      <div className="flex items-center gap-1">
        <Type className="w-4 h-4 text-slate-400 dark:text-slate-500" />
        <GamatoTooltip label={tr("Ukuran font")}>
          <GamatoSelect
            value={fontSize}
            onMouseDown={(e) => { e.stopPropagation(); saveSelection(); }}
            onFocus={saveSelection}
            onChange={(e) => {
              const px = parseInt(e.target.value);
              setFontSize(px);
              if (editorRef.current) withRestoredSelection(() => cmdFontSize(px, editorRef.current!));
            }}
            className="h-8 px-2 py-0 rounded-lg text-xs font-medium w-16"
          >
            {FONT_SIZES.map((s) => (
              <option key={s} value={s}>{tr("{0}px", s)}</option>
            ))}
          </GamatoSelect>
        </GamatoTooltip>
      </div>

      <Sep />

      <ToolBtn title={tr("Tebal (Bold)")} onClick={() => withFocus(cmdBold)} active={activeStates.bold}>
        <Bold className="w-4 h-4" />
      </ToolBtn>
      <ToolBtn title={tr("Miring (Italic)")} onClick={() => withFocus(cmdItalic)} active={activeStates.italic}>
        <Italic className="w-4 h-4" />
      </ToolBtn>
      <ToolBtn title={tr("Garis bawah (Underline)")} onClick={() => withFocus(cmdUnderline)} active={activeStates.underline} className="underline">
        {tr("U")}
      </ToolBtn>
      <ToolBtn title={tr("Coret (Strikethrough)")} onClick={() => withFocus(cmdStrikethrough)} active={activeStates.strikethrough} className="line-through">
        {tr("S")}
      </ToolBtn>

      <Sep />

      {/* Case conversion — all operate on the currently selected/blocked text */}
      <ToolBtn title={tr("HURUF BESAR SEMUA (dari teks terpilih)")} onClick={() => withFocus(() => cmdChangeCaseSelection("upper"))}>
        {tr("AA")}
      </ToolBtn>
      <ToolBtn title={tr("Huruf Besar Per Kata (dari teks terpilih)")} onClick={() => withFocus(() => cmdChangeCaseSelection("title"))}>
        {tr("Aa")}
      </ToolBtn>
      <ToolBtn title={tr("Kalimat Awal Kapital (dari teks terpilih)")} onClick={() => withFocus(() => cmdChangeCaseSelection("sentence"))}>
        {tr("A.a")}
      </ToolBtn>
      <ToolBtn title={tr("huruf kecil semua (dari teks terpilih)")} onClick={() => withFocus(() => cmdChangeCaseSelection("lower"))}>
        {tr("aa")}
      </ToolBtn>

      <Sep />

      {/* Text color */}
      <div className="relative">
        <ToolBtn title={tr("Warna teks")} onClick={() => { saveSelection(); setTextColorOpen((v) => !v); }} active={textColorOpen}>
          <Palette className="w-4 h-4" />
        </ToolBtn>
        {textColorOpen && (
          <ColorSwatchPicker
            presets={TEXT_COLOR_PRESETS}
            onCustomPickerOpen={saveSelection}
            onClose={() => setTextColorOpen(false)}
            onPick={(color) => withRestoredSelection(() => cmdForeColor(color))}
          />
        )}
      </div>

      {/* Highlight color */}
      <div className="relative">
        <ToolBtn title={tr("Sorot teks (highlight)")} onClick={() => { saveSelection(); setHighlightOpen((v) => !v); }} active={highlightOpen}>
          <Highlighter className="w-4 h-4" />
        </ToolBtn>
        {highlightOpen && (
          <ColorSwatchPicker
            presets={HIGHLIGHT_COLOR_PRESETS}
            allowNone
            noneLabel={tr("Hapus sorotan")}
            onCustomPickerOpen={saveSelection}
            onClose={() => setHighlightOpen(false)}
            onPick={(color) => withRestoredSelection(() => cmdHighlight(color))}
          />
        )}
      </div>

      <Sep />

      <ToolBtn title={tr("Rata kiri")} onClick={() => withFocus(() => cmdAlign("left"))} active={activeStates.justifyLeft}>
        <AlignLeft className="w-4 h-4" />
      </ToolBtn>
      <ToolBtn title={tr("Rata tengah")} onClick={() => withFocus(() => cmdAlign("center"))} active={activeStates.justifyCenter}>
        <AlignCenter className="w-4 h-4" />
      </ToolBtn>
      <ToolBtn title={tr("Rata kanan")} onClick={() => withFocus(() => cmdAlign("right"))} active={activeStates.justifyRight}>
        <AlignRight className="w-4 h-4" />
      </ToolBtn>
      <ToolBtn title={tr("Rata kiri-kanan (justify)")} onClick={() => withFocus(() => cmdAlign("justify"))} active={activeStates.justifyFull}>
        ≣
      </ToolBtn>

      <Sep />

      {/* Line spacing */}
      <div className="flex items-center gap-1">
        <Rows3 className="w-4 h-4 text-slate-400 dark:text-slate-500" />
        <GamatoTooltip label={tr("Spasi antar baris")}>
          <GamatoSelect
            defaultValue=""
            onMouseDown={(e) => { e.stopPropagation(); saveSelection(); }}
            onFocus={saveSelection}
            onChange={(e) => {
              const v = parseFloat(e.target.value);
              if (editorRef.current) withRestoredSelection(() => cmdSetLineHeight(v, editorRef.current!));
            }}
            className="h-8 px-2 py-0 rounded-lg text-xs font-medium w-[4.5rem]"
          >
            <option value="" disabled>
              {tr("Baris")}
            </option>
            <option value="1">1.0</option>
            <option value="1.15">1.15</option>
            <option value="1.5">1.5</option>
            <option value="2">2.0</option>
          </GamatoSelect>
        </GamatoTooltip>
      </div>

      {/* Space after paragraph */}
      <GamatoTooltip label={tr("Spasi setelah paragraf")}>
        <GamatoSelect
          defaultValue=""
          onMouseDown={(e) => { e.stopPropagation(); saveSelection(); }}
          onFocus={saveSelection}
          onChange={(e) => {
            const v = parseInt(e.target.value);
            if (editorRef.current) withRestoredSelection(() => cmdSetSpaceAfter(v, editorRef.current!));
          }}
          className="h-8 px-2 py-0 rounded-lg text-xs font-medium w-[6.5rem]"
        >
          <option value="" disabled>
            {tr("Sp. Paragraf")}
          </option>
          <option value="0">{tr("Tanpa spasi")}</option>
          <option value="8">{tr("Kecil")}</option>
          <option value="16">{tr("Sedang")}</option>
          <option value="28">{tr("Besar")}</option>
        </GamatoSelect>
      </GamatoTooltip>

      <Sep />

      <ToolBtn
        title={tr("Daftar bullet")}
        onClick={() => { if (editorRef.current) withFocus(() => cmdToggleList("bullet", editorRef.current!)); }}
        active={activeStates.insertUnorderedList}
      >
        •≡
      </ToolBtn>
      <ToolBtn
        title={tr("Daftar bernomor")}
        onClick={() => { if (editorRef.current) withFocus(() => cmdToggleList("number", editorRef.current!)); }}
        active={activeStates.insertOrderedList}
      >
        <ListOrdered className="w-4 h-4" />
      </ToolBtn>
      <ToolBtn title={tr("Kurangi indentasi")} onClick={() => { if (editorRef.current) withFocus(() => cmdIndentBlocks(-1, editorRef.current!)); }}>
        <IndentDecrease className="w-4 h-4" />
      </ToolBtn>
      <ToolBtn title={tr("Tambah indentasi")} onClick={() => { if (editorRef.current) withFocus(() => cmdIndentBlocks(1, editorRef.current!)); }}>
        <IndentIncrease className="w-4 h-4" />
      </ToolBtn>

      <Sep />

      <ToolBtn title={tr("Subscript (mis. H₂O)")} onClick={() => withFocus(cmdSubscript)} active={activeStates.subscript}>
        <span>
          {tr("X")}<sub>2</sub>
        </span>
      </ToolBtn>
      <ToolBtn title={tr("Superscript (mis. x²)")} onClick={() => withFocus(cmdSuperscript)} active={activeStates.superscript}>
        <span>
          {tr("X")}<sup>2</sup>
        </span>
      </ToolBtn>

      <Sep />

      <ToolBtn title={tr("Sisipkan tautan")} onClick={handleInsertLink}>
        <Link2 className="w-4 h-4" />
      </ToolBtn>
      <ToolBtn title={tr("Sisipkan gambar")} onClick={handleInsertImage}>
        <ImageIcon className="w-4 h-4" />
      </ToolBtn>
      <input ref={imageInputRef} type="file" accept="image/*" className="hidden" onChange={(e) => handleImageFile(e.target.files)} />

      {/* Shapes */}
      <div className="relative" ref={shapeAnchorRef}>
        <ToolBtn title={tr("Sisipkan bentuk")} onClick={() => setShapeMenuOpen((v) => !v)} active={shapeMenuOpen}>
          <Shapes className="w-4 h-4" />
        </ToolBtn>
        {shapeMenuOpen && (
          <>
            <div className="fixed inset-0 z-10" onClick={() => { setShapeMenuOpen(false); setShapeColorOpen(null); }} />
            <AnchoredPortal anchorRef={shapeAnchorRef} open role="dialog" aria-label={tr("Sisipkan bentuk")} offset={4} className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg p-2.5 w-64 max-w-[calc(100vw-1rem)]">
              <p className="text-[11px] font-bold uppercase tracking-wide text-slate-400 dark:text-slate-500 mb-1.5">{tr("Warna bentuk")}</p>
              <div className="flex items-center gap-2 mb-2.5">
                <div className="relative flex-1">
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => setShapeColorOpen(shapeColorOpen === "stroke" ? null : "stroke")}
                    className="w-full h-8 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center gap-2 px-2 text-xs font-semibold text-slate-600 dark:text-slate-300"
                  >
                    <span className="w-4 h-4 rounded-full border-2 shrink-0" style={{ borderColor: shapeStroke }} />
                    {tr("Garis (stroke)")}
                  </button>
                  {shapeColorOpen === "stroke" && (
                    <ColorSwatchPicker presets={SHAPE_COLOR_PRESETS} onClose={() => setShapeColorOpen(null)} onPick={setShapeStroke} />
                  )}
                </div>
                <div className="relative flex-1">
                  <button
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => setShapeColorOpen(shapeColorOpen === "fill" ? null : "fill")}
                    className="w-full h-8 rounded-lg border border-slate-200 dark:border-slate-700 flex items-center gap-2 px-2 text-xs font-semibold text-slate-600 dark:text-slate-300"
                  >
                    <span className="w-4 h-4 rounded-full border border-slate-300 dark:border-slate-600 shrink-0" style={{ backgroundColor: shapeFill === "transparent" ? undefined : shapeFill }} />
                    {tr("Isi (fill)")}
                  </button>
                  {shapeColorOpen === "fill" && (
                    <ColorSwatchPicker presets={SHAPE_COLOR_PRESETS} allowNone noneLabel={tr("Tanpa isi")} onClose={() => setShapeColorOpen(null)} onPick={setShapeFill} />
                  )}
                </div>
              </div>
              <p className="text-[11px] font-bold uppercase tracking-wide text-slate-400 dark:text-slate-500 mb-1.5">{tr("Pilih bentuk")}</p>
              <div className="flex gap-1">
                {SHAPE_OPTIONS.map((s) => (
                  <button
                    key={s.kind}
                    type="button"
                    title={s.label}
                    onMouseDown={(e) => { e.preventDefault(); saveSelection(); }}
                    onClick={() => handleInsertShape(s.kind)}
                    className="h-10 w-10 inline-flex items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700 transition-colors"
                  >
                    {s.icon}
                  </button>
                ))}
              </div>
            </AnchoredPortal>
          </>
        )}
      </div>

      {/* Tabel */}
      <div className="relative" ref={tableAnchorRef}>
        <ToolBtn title={tr("Sisipkan tabel")} onClick={() => { saveSelection(); setTableMenuOpen((v) => !v); }} active={tableMenuOpen}>
          <Table2 className="w-4 h-4" />
        </ToolBtn>
        {tableMenuOpen && (
          <>
            <div className="fixed inset-0 z-10" onClick={() => setTableMenuOpen(false)} />
            <AnchoredPortal anchorRef={tableAnchorRef} open role="dialog" aria-label={tr("Sisipkan tabel")} offset={4} className="bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl shadow-lg p-3 w-60 max-w-[calc(100vw-1rem)] space-y-2.5">
              <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">{tr("Ukuran tabel")}</p>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  {tr("Jumlah baris")}
                  <input type="number" min={1} max={50} value={tblRows} onChange={(e) => setTblRows(Math.max(1, Math.min(50, parseInt(e.target.value) || 1)))} className="mt-1 w-full rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 px-2 py-1.5 text-sm" />
                </label>
                <label className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                  {tr("Jumlah kolom")}
                  <input type="number" min={1} max={12} value={tblCols} onChange={(e) => setTblCols(Math.max(1, Math.min(12, parseInt(e.target.value) || 1)))} className="mt-1 w-full rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-900 px-2 py-1.5 text-sm" />
                </label>
              </div>
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer">
                <input type="checkbox" checked={tblHeader} onChange={(e) => setTblHeader(e.target.checked)} className="accent-indigo-600" />
                {tr("Baris pertama sebagai judul kolom")}
              </label>
              <button
                type="button"
                onClick={() => { setTableMenuOpen(false); if (editorRef.current) withRestoredSelection(() => cmdInsertTable(editorRef.current!, tblRows, tblCols, tblHeader)); }}
                className="w-full h-9 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold"
              >
                {tr("Sisipkan")}
              </button>
            </AnchoredPortal>
          </>
        )}
      </div>
      <ToolBtn title={tr("Garis pemisah")} onClick={() => { if (editorRef.current) withFocus(() => cmdInsertHr(editorRef.current!)); }}>—</ToolBtn>
      <ToolBtn title={tr("Pemisah halaman")} onClick={() => { if (editorRef.current) withFocus(() => cmdInsertPageBreak(editorRef.current!, tr("Pemisah halaman"))); }}>
        <SeparatorHorizontal className="w-4 h-4" />
      </ToolBtn>

      <Sep />

      <ToolBtn title={tr("Hapus semua format")} onClick={() => withFocus(cmdRemoveFormat)}>
        {tr("Tx")}
      </ToolBtn>

      {inTable && (
        <div className="basis-full flex flex-wrap items-center gap-1 pt-2 mt-1 border-t border-slate-100 dark:border-slate-800" role="toolbar" aria-label={tr("Alat tabel")}>
          <span className="text-[11px] font-bold uppercase tracking-wide text-indigo-600 dark:text-indigo-400 mr-1">{tr("Tabel")}</span>
          {([
            ["rowAbove", tr("+ Baris atas")],
            ["rowBelow", tr("+ Baris bawah")],
            ["colLeft", tr("+ Kolom kiri")],
            ["colRight", tr("+ Kolom kanan")],
            ["delRow", tr("− Baris")],
            ["delCol", tr("− Kolom")],
            ["mergeRight", tr("Gabung ke kanan")],
            ["split", tr("Pisah sel")],
            ["toggleHeader", tr("Baris judul")],
            ["delTable", tr("Hapus tabel")],
          ] as [TableOp, string][]).map(([op, label]) => (
            <button
              key={op}
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                if (!editorRef.current) return;
                editorRef.current.focus();
                const err = cmdTableOp(op, editorRef.current);
                if (err === "merged") onNotice?.(tr("Pisahkan sel gabungan dulu sebelum menambah/menghapus kolom."));
                else if (err === "no-neighbor") onNotice?.(tr("Tidak ada sel di sebelah kanan untuk digabung."));
                onAfterCommand();
              }}
              className={cn("h-7 px-2 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800", op === "delTable" && "text-red-600 dark:text-red-400")}
            >
              {label}
            </button>
          ))}
          <div className="relative">
            <button
              type="button"
              onMouseDown={(e) => { e.preventDefault(); saveSelection(); }}
              onClick={() => setCellColorOpen((v) => !v)}
              className="h-7 px-2 rounded-lg text-xs font-semibold border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {tr("Warna sel")}
            </button>
            {cellColorOpen && (
              <ColorSwatchPicker
                presets={["#f1f5f9", "#fef08a", "#bbf7d0", "#bfdbfe", "#fbcfe8", "#fecaca", "#e9d5ff", "#fed7aa"]}
                allowNone
                noneLabel={tr("Tanpa warna")}
                onClose={() => setCellColorOpen(false)}
                onPick={(c) => { if (editorRef.current) withRestoredSelection(() => cmdSetCellBackground(editorRef.current!, c === "transparent" ? null : c)); }}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
};
