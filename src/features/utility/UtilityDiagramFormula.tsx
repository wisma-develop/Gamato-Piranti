import { safeMsg } from "@/lib/safety";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import "katex/dist/katex.min.css";
import { Workflow, Sigma, Download, Image as ImageIcon, Copy, Loader2 } from "lucide-react";
import { cn } from "@/utils/cn";
import { Textarea, Btn } from "@/components/ui/primitives";
import { ToolInfoPanel } from "@/components/ui/ToolInfoPanel";
import { GamatoDesktopRecommended } from "@/components/ui/GamatoDesktopRecommended";
import { useDarkMode } from "@/hooks/useDarkMode";
import { downloadBlob } from "@/lib/file";
import { loadImageFromUrl, makeCanvas, canvasToBlob } from "@/lib/canvas";
import { copyToClipboard } from "@/lib/utilityHelpers";
import { useHistoryState, useDebouncedCommit } from "@/hooks/useHistoryState";
import { useAutosave, useDraft } from "@/hooks/useAutosave";
import { AutosaveBar } from "@/components/ui/AutosaveBar";
import { UndoRedoBar } from "@/components/ui/UndoRedoBar";
import { tr } from "@/i18n";

type Mode = "diagram" | "formula";

const DIAGRAM_TEMPLATES = [
  {
    id: "flowchart",
    label: tr("Flowchart"),
    code: tr(`flowchart TD\n    A[Mulai] --> B{Sudah Login?}\n    B -- Ya --> C[Tampilkan Dashboard]\n    B -- Tidak --> D[Halaman Login]\n    D --> B\n    C --> E[Selesai]`),
  },
  {
    id: "sequence",
    label: tr("Sequence"),
    code: tr(`sequenceDiagram\n    participant U as User\n    participant A as Aplikasi\n    participant S as Server\n    U->>A: Buka halaman\n    A->>S: Minta data\n    S-->>A: Kirim data\n    A-->>U: Tampilkan hasil`),
  },
  {
    id: "struktur",
    label: tr("Struktur Organisasi"),
    code: tr(`flowchart TD\n    CEO[Direktur Utama] --> CTO[Kepala Teknologi]\n    CEO --> CFO[Kepala Keuangan]\n    CTO --> DEV[Tim Developer]\n    CTO --> QA[Tim QA]\n    CFO --> ACC[Tim Akuntansi]`),
  },
  {
    id: "pie",
    label: tr("Pie Chart"),
    code: tr(`pie title Sumber Trafik\n    "Organik" : 45\n    "Sosial Media" : 30\n    "Iklan" : 15\n    "Lainnya" : 10`),
  },
  {
    id: "mindmap",
    label: tr("Mindmap"),
    code: tr(`mindmap\n  root((Ide Bisnis))\n    Produk\n      Kualitas\n      Kemasan\n    Pemasaran\n      Sosial Media\n      Promosi\n    Keuangan\n      Modal\n      Untung`),
  },
  {
    id: "class",
    label: tr("Class Diagram"),
    code: tr(`classDiagram\n    class Pengguna {\n      +String nama\n      +String email\n      +masuk()\n    }\n    class Pesanan {\n      +int id\n      +hitungTotal()\n    }\n    Pengguna "1" --> "*" Pesanan : membuat`),
  },
  {
    id: "state",
    label: tr("State Diagram"),
    code: tr(`stateDiagram-v2\n    [*] --> Draf\n    Draf --> Review : kirim\n    Review --> Disetujui : setuju\n    Review --> Draf : revisi\n    Disetujui --> [*]`),
  },
  {
    id: "er",
    label: tr("ER Diagram"),
    code: tr(`erDiagram\n    PELANGGAN ||--o{ PESANAN : membuat\n    PESANAN ||--|{ ITEM : berisi\n    PRODUK ||--o{ ITEM : dijual\n    PELANGGAN {\n      int id\n      string nama\n    }`),
  },
  {
    id: "gantt",
    label: tr("Gantt"),
    code: tr(`gantt\n    title Jadwal Proyek\n    dateFormat YYYY-MM-DD\n    section Perencanaan\n    Riset      :a1, 2026-01-05, 7d\n    Desain     :after a1, 10d\n    section Pengembangan\n    Coding     :2026-01-22, 20d\n    Uji coba   :10d`),
  },
  {
    id: "journey",
    label: tr("User Journey"),
    code: tr(`journey\n    title Perjalanan Belanja Online\n    section Cari\n      Buka aplikasi: 5: Pembeli\n      Cari produk: 4: Pembeli\n    section Beli\n      Bayar: 3: Pembeli\n      Terima barang: 5: Pembeli, Kurir`),
  },
] as const;

const FORMULA_SYMBOLS: [string, string][] = [
  ["a/b", "\\frac{a}{b}"], ["√", "\\sqrt{x}"], ["xⁿ", "x^{n}"], ["xₙ", "x_{n}"], ["Σ", "\\sum_{i=1}^{n}"], ["∫", "\\int_{a}^{b}"], ["lim", "\\lim_{x \\to 0}"],
  ["±", "\\pm"], ["×", "\\times"], ["÷", "\\div"], ["≤", "\\leq"], ["≥", "\\geq"], ["≠", "\\neq"], ["≈", "\\approx"], ["∞", "\\infty"],
  ["π", "\\pi"], ["θ", "\\theta"], ["α", "\\alpha"], ["β", "\\beta"], ["λ", "\\lambda"], ["Δ", "\\Delta"], ["Ω", "\\Omega"], ["→", "\\rightarrow"], ["∈", "\\in"],
  ["( )", "\\left( x \\right)"], ["[ ]", "\\begin{bmatrix} a & b \\\\ c & d \\end{bmatrix}"], ["sin", "\\sin\\theta"], ["log", "\\log_{b} x"],
];

const FORMULA_TEMPLATES = [
  { id: "pythagoras", label: tr("Pythagoras"), code: "a^2 + b^2 = c^2" },
  { id: "kuadratik", label: tr("Rumus ABC"), code: "x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}" },
  { id: "lingkaran", label: tr("Luas Lingkaran"), code: "A = \\pi r^2" },
  { id: "sigma", label: tr("Sigma"), code: "\\sum_{i=1}^{n} i = \\frac{n(n+1)}{2}" },
  { id: "integral", label: tr("Integral"), code: "\\int_{a}^{b} f(x)\\,dx = F(b) - F(a)" },
  { id: "matrix", label: tr("Matriks"), code: "\\begin{bmatrix} a & b \\\\ c & d \\end{bmatrix}" },
] as const;

function ensureSvgDimensions(svg: string): string {
  if (/<svg[^>]*\swidth=/.test(svg) && /<svg[^>]*\sheight=/.test(svg)) return svg;
  const match = svg.match(/viewBox="[-\d.]+\s+[-\d.]+\s+([\d.]+)\s+([\d.]+)"/);
  if (!match) return svg;
  const w = Math.ceil(parseFloat(match[1]));
  const h = Math.ceil(parseFloat(match[2]));
  if (!w || !h) return svg;
  return svg.replace("<svg", `<svg width="${w}" height="${h}"`);
}

const DRAFT_KEY = "gamato.draft.diagramrumus";
interface DiagramDraft { mode: Mode; diagram: string; formula: string }

export const UtilityDiagramFormula: React.FC = () => {
  const { isDark } = useDarkMode();
  const draft = useDraft<DiagramDraft>(DRAFT_KEY);
  const [mode, setMode] = useState<Mode>(draft?.data?.mode === "formula" ? "formula" : "diagram");

  // Kode diagram (Mermaid) dan kode rumus (LaTeX) masing-masing punya
  // riwayat Undo/Redo sendiri (digabung jadi satu langkah setelah jeda).
  const diagramHistory = useHistoryState<string>(typeof draft?.data?.diagram === "string" && draft.data.diagram ? draft.data.diagram : DIAGRAM_TEMPLATES[0].code);
  const diagramCode = diagramHistory.state;
  const { schedule: scheduleDiagramCommit } = useDebouncedCommit(diagramHistory.commit, 600);
  const setDiagramCode = (v: string) => {
    diagramHistory.set(v, { commit: false });
    scheduleDiagramCommit();
  };
  const [diagramSvg, setDiagramSvg] = useState("");
  const [diagramError, setDiagramError] = useState<string | null>(null);
  const [isRendering, setIsRendering] = useState(false);

  // Kode rumus (LaTeX) punya riwayat Undo/Redo sendiri (digabung jadi satu
  // langkah setelah jeda).
  const formulaHistory = useHistoryState<string>(typeof draft?.data?.formula === "string" && draft.data.formula ? draft.data.formula : FORMULA_TEMPLATES[0].code);
  const formulaCode = formulaHistory.state;
  const draftValue = useMemo<DiagramDraft>(() => ({ mode, diagram: diagramCode, formula: formulaCode }), [mode, diagramCode, formulaCode]);
  const autosave = useAutosave({ key: DRAFT_KEY, value: draftValue, restored: !!draft });
  const { schedule: scheduleFormulaCommit } = useDebouncedCommit(formulaHistory.commit, 600);
  const setFormulaCode = (v: string) => {
    formulaHistory.set(v, { commit: false });
    scheduleFormulaCommit();
  };
  const formulaRef = useRef<HTMLDivElement>(null);
  const [formulaError, setFormulaError] = useState<string | null>(null);

  const [theme, setTheme] = useState<"auto" | "default" | "neutral" | "forest" | "dark">("auto");
  const [formulaDisplay, setFormulaDisplay] = useState(true);
  const [formulaSize, setFormulaSize] = useState(1.25);
  const idCounter = useRef(0);

  const renderDiagram = useCallback(async (code: string) => {
    if (!code.trim()) {
      setDiagramSvg("");
      return;
    }
    setIsRendering(true);
    setDiagramError(null);
    try {
      const mod = await import("mermaid");
      const mermaid = mod.default;
      // htmlLabels:false → label berupa <text> SVG murni (bukan <foreignObject>); tanpa ini kanvas "tainted" dan Unduh PNG gagal.
      mermaid.initialize({
        startOnLoad: false,
        securityLevel: "strict",
        theme: (theme === "auto" ? (isDark ? "dark" : "default") : theme) as "default",
        fontFamily: "Arial, Helvetica, sans-serif",
        htmlLabels: false,
        flowchart: { htmlLabels: false },
      } as Parameters<typeof mermaid.initialize>[0]);
      idCounter.current += 1;
      const id = `gp-mermaid-${Date.now()}-${idCounter.current}`;
      const { svg } = await mermaid.render(id, code);
      setDiagramSvg(ensureSvgDimensions(svg));
    } catch (err: any) {
      setDiagramSvg("");
      const msg = err?.message ? String(err.message).split("\n")[0] : tr("Sintaks diagram tidak valid.");
      setDiagramError(msg);
    } finally {
      setIsRendering(false);
    }
  }, [isDark, theme]);

  const renderFormula = useCallback(async (code: string) => {
    setFormulaError(null);
    if (!formulaRef.current) return;
    if (!code.trim()) {
      formulaRef.current.innerHTML = "";
      return;
    }
    try {
      const mod = await import("katex");
      const katex = mod.default;
      katex.render(code, formulaRef.current, { throwOnError: false, displayMode: formulaDisplay, strict: false });
    } catch (err: any) {
      setFormulaError(safeMsg(err) || tr("Rumus tidak valid."));
    }
  }, []);

  const insertFormulaSnippet = (snippet: string) => {
    const ta = document.getElementById("gp-formula-code") as HTMLTextAreaElement | null;
    const start = ta?.selectionStart ?? formulaCode.length;
    const end = ta?.selectionEnd ?? formulaCode.length;
    setFormulaCode(formulaCode.slice(0, start) + snippet + formulaCode.slice(end));
    requestAnimationFrame(() => {
      ta?.focus();
      const pos = start + snippet.length;
      ta?.setSelectionRange(pos, pos);
    });
  };

  const copyMathMl = async () => {
    try {
      const katex = (await import("katex")).default;
      const html = katex.renderToString(formulaCode, { throwOnError: false, displayMode: true, output: "mathml", strict: false });
      const m = /<math[\s\S]*<\/math>/.exec(html);
      await copyToClipboard(m ? m[0] : html);
    } catch {
      setFormulaError(tr("Gagal membuat MathML."));
    }
  };

  useEffect(() => {
    if (mode !== "diagram") return;
    const t = setTimeout(() => {
      renderDiagram(diagramCode);
    }, 450);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [diagramCode, mode, isDark, theme]);

  useEffect(() => {
    if (mode !== "formula") return;
    const t = setTimeout(() => {
      renderFormula(formulaCode);
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [formulaCode, mode, formulaDisplay]);

  const downloadSvg = () => {
    if (!diagramSvg) return;
    downloadBlob(new Blob([`<?xml version="1.0" encoding="UTF-8"?>\n${toXmlSvg(diagramSvg)}`], { type: "image/svg+xml" }), "gamato-diagram.svg");
  };

  /** String SVG dari Mermaid berupa HTML-serialisasi (mis. <br> tak tertutup) → <img> menolaknya. Dinormalisasi menjadi XML valid. */
  function toXmlSvg(svg: string): string {
    const doc = new DOMParser().parseFromString(svg, "text/html");
    const el = doc.querySelector("svg");
    if (!el) return svg;
    if (!el.getAttribute("xmlns")) el.setAttribute("xmlns", "http://www.w3.org/2000/svg");
    return new XMLSerializer().serializeToString(el);
  }

  const downloadPng = async () => {
    if (!diagramSvg) return;
    try {
      // data: URL (bukan blob:) — SVG berisi <foreignObject> (label mermaid) di blob: URL membuat kanvas "tainted" di Chrome modern
      const url = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(toXmlSvg(diagramSvg));
      const img = await loadImageFromUrl(url);
      const scale = 2;
      const w = (img.naturalWidth || img.width || 800) * scale;
      const h = (img.naturalHeight || img.height || 600) * scale;
      const { canvas, ctx } = makeCanvas(w, h);
      ctx.fillStyle = isDark ? "#0f172a" : "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const blob = await canvasToBlob(canvas, "image/png");
      downloadBlob(blob, "gamato-diagram.png");
    } catch (err) {
      console.error("PNG export failed:", err instanceof Error ? err.message : err);
      setDiagramError(tr("Gagal mengekspor PNG."));
    }
  };

  return (
    <div className="space-y-6">
      <AutosaveBar autosave={autosave} what="diagram/rumus" />
      <GamatoDesktopRecommended toolName="Diagram & Rumus Studio" />
      <div className="grid lg:grid-cols-[1fr_320px] gap-6 items-start">
      <div className="space-y-5">
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={() => setMode("diagram")}
            className={cn(
              "flex items-center justify-center gap-2 rounded-2xl border-2 p-4 text-sm font-bold transition-all",
              mode === "diagram"
                ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300"
                : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300"
            )}
          >
            <Workflow className="w-4 h-4" />
            {tr("Diagram / Struktur / Chart")}
          </button>
          <button
            type="button"
            onClick={() => setMode("formula")}
            className={cn(
              "flex items-center justify-center gap-2 rounded-2xl border-2 p-4 text-sm font-bold transition-all",
              mode === "formula"
                ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300"
                : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300"
            )}
          >
            <Sigma className="w-4 h-4" />
            {tr("Rumus (LaTeX)")}
          </button>
        </div>

        {mode === "diagram" ? (
          <div className="space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex flex-wrap gap-2">
                {DIAGRAM_TEMPLATES.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setDiagramCode(t.code)}
                    className="text-xs font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 px-3 py-1.5 rounded-lg transition-colors"
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              <UndoRedoBar canUndo={diagramHistory.canUndo} canRedo={diagramHistory.canRedo} onUndo={diagramHistory.undo} onRedo={diagramHistory.redo} hideLabel />
            </div>
            <div className="max-w-xs">
              <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5" htmlFor="gp-diagram-theme">{tr("Tema diagram")}</label>
              <select id="gp-diagram-theme" value={theme} onChange={(e) => setTheme(e.target.value as typeof theme)} className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 px-3 py-2 text-sm">
                <option value="auto">{tr("Otomatis (ikuti mode gelap)")}</option>
                <option value="default">{tr("Standar")}</option>
                <option value="neutral">{tr("Netral")}</option>
                <option value="forest">{tr("Hutan")}</option>
                <option value="dark">{tr("Gelap")}</option>
              </select>
            </div>
            <Textarea
              label={tr("Sintaks Diagram (Mermaid)")}
              rows={10}
              value={diagramCode}
              onChange={(e) => setDiagramCode(e.target.value)}
              className="font-mono text-xs"
            />
            {diagramError && <p className="text-sm text-red-600 dark:text-red-400">{diagramError}</p>}

            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 p-5 shadow-sm min-h-[220px] flex items-center justify-center overflow-auto">
              {isRendering ? (
                <Loader2 className="w-6 h-6 animate-spin text-slate-400" />
              ) : diagramSvg ? (
                <div className="max-w-full [&_svg]:max-w-full [&_svg]:h-auto" dangerouslySetInnerHTML={{ __html: diagramSvg }} />
              ) : (
                <p className="text-sm text-slate-400 dark:text-slate-500">{tr("Preview diagram akan tampil di sini.")}</p>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              <Btn onClick={downloadSvg} disabled={!diagramSvg} variant="secondary" className="gap-2 text-xs">
                <Download className="w-3.5 h-3.5" />
                {tr("Unduh SVG")}
              </Btn>
              <Btn onClick={downloadPng} disabled={!diagramSvg} variant="secondary" className="gap-2 text-xs">
                <ImageIcon className="w-3.5 h-3.5" />
                {tr("Unduh PNG")}
              </Btn>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex flex-wrap gap-2">
                {FORMULA_TEMPLATES.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setFormulaCode(t.code)}
                    className="text-xs font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 px-3 py-1.5 rounded-lg transition-colors"
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              <UndoRedoBar canUndo={formulaHistory.canUndo} canRedo={formulaHistory.canRedo} onUndo={formulaHistory.undo} onRedo={formulaHistory.redo} hideLabel />
            </div>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label={tr("Palet simbol")}>
              {FORMULA_SYMBOLS.map(([label, snippet]) => (
                <button
                  key={snippet}
                  type="button"
                  title={snippet}
                  aria-label={`${tr("Sisipkan")} ${snippet}`}
                  onClick={() => insertFormulaSnippet(snippet)}
                  className="min-w-9 h-8 px-2 text-sm font-semibold text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-indigo-100 dark:hover:bg-slate-700 rounded-lg transition-colors"
                >
                  {label}
                </button>
              ))}
            </div>
            <Textarea
              id="gp-formula-code"
              label={tr("Kode Rumus (LaTeX)")}
              rows={4}
              value={formulaCode}
              onChange={(e) => setFormulaCode(e.target.value)}
              className="font-mono text-xs"
            />
            {formulaError && <p className="text-sm text-red-600 dark:text-red-400">{formulaError}</p>}

            <div className="flex flex-wrap items-center gap-4">
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer">
                <input type="checkbox" checked={formulaDisplay} onChange={(e) => setFormulaDisplay(e.target.checked)} className="accent-indigo-600" />
                {tr("Mode tampilan (display)")}
              </label>
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-600 dark:text-slate-300">
                {tr("Ukuran")}
                <input type="range" min={0.8} max={3} step={0.05} value={formulaSize} onChange={(e) => setFormulaSize(parseFloat(e.target.value))} aria-label={tr("Ukuran rumus")} className="accent-indigo-600" />
              </label>
            </div>
            <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 p-8 shadow-sm min-h-[180px] flex items-center justify-center overflow-auto">
              <div ref={formulaRef} className="text-slate-900 dark:text-slate-100" style={{ fontSize: `${formulaSize}rem` }} />
            </div>

            <div className="flex flex-wrap gap-2">
              <Btn onClick={() => copyToClipboard(formulaCode)} variant="secondary" className="gap-2 text-xs">
                <Copy className="w-3.5 h-3.5" />
                {tr("Salin Kode LaTeX")}
              </Btn>
              <Btn onClick={copyMathMl} variant="secondary" className="gap-2 text-xs">
                <Copy className="w-3.5 h-3.5" />
                {tr("Salin MathML (untuk Word)")}
              </Btn>
            </div>
          </div>
        )}
      </div>

      <ToolInfoPanel
        icon={<Workflow className="w-5 h-5" />}
        label={tr("Diagram & Rumus Studio")}
        desc={tr("Maker + preview diagram, struktur, chart, dan rumus")}
        points={[
          tr("Diagram pakai sintaks Mermaid — flowchart, sequence, struktur organisasi, pie chart, hingga mindmap."),
          tr("Rumus ditulis dalam format LaTeX dan langsung dirender sebagai notasi matematika yang rapi."),
          tr("Semua dirender di browser, hasil diagram bisa diunduh sebagai SVG/PNG — tidak ada data yang dikirim ke server."),
        ]}
      />
    </div>
    </div>
  );
};
