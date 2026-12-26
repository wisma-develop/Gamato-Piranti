import { safeMsg } from "@/lib/safety";
import React, { useMemo, useState } from "react";
import { FileOutput, Loader2, Zap } from "lucide-react";
import { PDFDocument } from "pdf-lib";
import { stampGamatoBranding } from "@/lib/pdfBranding";
import { baseName } from "@/lib/pdfKit/source";
import { deliverFiles, pdfBlob, type OutFile } from "@/lib/pdfKit/output";
import { parseRanges, invalidMessage } from "@/lib/pdfKit/pageSpec";
import { usePdfSource } from "@/hooks/usePdfSource";
import { PdfSourceBox } from "@/components/pdf/PdfSourceBox";
import { Btn, Input } from "@/components/ui/primitives";
import { SettingsTabBar } from "@/components/ui/SettingsTabs";
import { ToolInfoPanel } from "@/components/ui/ToolInfoPanel";
import { tr } from "@/i18n";

type Mode = "each" | "every" | "ranges";

const label = (g: number[]) => (g.length === 1 ? `${g[0] + 1}` : g.every((p, i) => i === 0 || p === g[i - 1] + 1) ? `${g[0] + 1}-${g[g.length - 1] + 1}` : g.map((p) => p + 1).join(","));

export const PdfSplit: React.FC = () => {
  const src = usePdfSource();
  const [mode, setMode] = useState<Mode>("each");
  const [every, setEvery] = useState("2");
  const [ranges, setRanges] = useState("1-3; 4-");
  const [isWorking, setIsWorking] = useState(false);
  const [res, setRes] = useState<{ text: string; tone: "success" | "error" } | null>(null);

  const plan = useMemo(() => {
    const n = src.pageCount;
    if (!n) return { groups: [] as number[][], invalid: null as string | null };
    if (mode === "each") return { groups: Array.from({ length: n }, (_, i) => [i]), invalid: null };
    if (mode === "every") {
      const k = Math.max(1, Math.min(n, parseInt(every, 10) || 0));
      if (!parseInt(every, 10) || parseInt(every, 10) < 1) return { groups: [], invalid: tr("Isi jumlah halaman per file (minimal 1).") };
      const g: number[][] = [];
      for (let i = 0; i < n; i += k) g.push(Array.from({ length: Math.min(k, n - i) }, (_, j) => i + j));
      return { groups: g, invalid: null };
    }
    const r = parseRanges(ranges, n);
    return { groups: r.groups, invalid: invalidMessage(r.invalid) };
  }, [mode, every, ranges, src.pageCount]);

  const handleRun = async () => {
    if (!src.bytes || !src.file || !plan.groups.length || plan.invalid) return;
    setRes(null);
    setIsWorking(true);
    try {
      const srcDoc = await PDFDocument.load(src.bytes, { updateMetadata: false });
      const base = baseName(src.file.name);
      const files: OutFile[] = [];
      for (const g of plan.groups) {
        const out = await PDFDocument.create();
        (await out.copyPages(srcDoc, g)).forEach((p) => out.addPage(p));
        await stampGamatoBranding(out);
        files.push({ name: `gamato-${base}-hal-${label(g).replace(/,/g, "_")}.pdf`, blob: pdfBlob(await out.save()) });
      }
      const kind = await deliverFiles(files, `gamato-${base}-pecah.zip`);
      setRes({ text: kind === "zip" ? tr("PDF dipecah menjadi {0} file (ZIP).", files.length) : tr("PDF dipecah menjadi {0} file.", files.length), tone: "success" });
    } catch (err: any) {
      setRes({ text: safeMsg(err) || tr("Gagal memproses PDF."), tone: "error" });
    } finally {
      setIsWorking(false);
    }
  };

  return (
    <div className="grid lg:grid-cols-[1fr_320px] gap-6 items-start">
      <div className="space-y-5">
        <PdfSourceBox src={src} onReset={() => setRes(null)} />
        {src.status === "ready" && (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 p-5 shadow-sm space-y-4" data-testid="split-options">
            <SettingsTabBar
              tabs={[
                { id: "each", label: tr("Tiap halaman") },
                { id: "every", label: tr("Tiap N halaman") },
                { id: "ranges", label: tr("Rentang kustom") },
              ]}
              active={mode}
              onChange={(id: Mode) => { setMode(id); setRes(null); }}
            />
            {mode === "every" && <Input label={tr("Halaman per file")} type="number" min={1} value={every} onChange={(e) => setEvery(e.target.value)} data-testid="split-every" />}
            {mode === "ranges" && (
              <div>
                <Input label={tr("Rentang (pisahkan file dengan titik koma)")} value={ranges} onChange={(e) => setRanges(e.target.value)} placeholder="1-3; 4-6; 7-" data-testid="split-ranges" />
                <p className="mt-1.5 text-xs text-slate-400">{tr("Contoh: 1-3; 4-6; 7- → tiga file. Tanda minus di akhir = sampai halaman terakhir.")}</p>
              </div>
            )}
            {plan.invalid && <p className="text-xs text-red-500">{plan.invalid}</p>}
            {plan.groups.length > 0 && (
              <div data-testid="split-preview">
                <p className="text-xs font-bold uppercase tracking-widest text-slate-400 mb-2">{tr("Hasil: {0} file", plan.groups.length)}</p>
                <div className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto">
                  {plan.groups.slice(0, 200).map((g, i) => (
                    <span key={i} className="text-xs font-semibold text-slate-600 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg px-2.5 py-1">
                      #{i + 1} · {tr("hal.")} {label(g)}
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
        <Btn onClick={handleRun} disabled={isWorking || src.status !== "ready" || !plan.groups.length || !!plan.invalid} className="w-full py-4 text-base" data-testid="split-run">
          {isWorking ? <><Loader2 className="w-4 h-4 animate-spin" />{tr("Memproses…")}</> : <><Zap className="w-4 h-4" />{tr("Split PDF")}</>}
        </Btn>
      </div>
      <ToolInfoPanel
        icon={<FileOutput className="w-5 h-5" />}
        label={tr("Pecah")}
        desc={tr("Tiap halaman jadi file")}
        points={[tr("Pecah per halaman, per N halaman, atau per rentang sendiri."), tr("Hasil lebih dari satu file diunduh sebagai satu ZIP."), tr("Pratinjau daftar file sebelum memproses.")]}
        info={res?.text ?? null}
        infoTone={res?.tone ?? "success"}
      />
    </div>
  );
};
