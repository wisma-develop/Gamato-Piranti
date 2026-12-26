import React, { useMemo, useRef, useState } from "react";
import { Btn, Input } from "@/components/ui/primitives";
import { PdfThumbGrid, makeThumbItems, type ThumbItem } from "@/components/pdf/PdfThumbGrid";
import type { ThumbDoc } from "@/lib/pdfKit/thumbs";
import { formatPageSet, parsePages, invalidMessage } from "@/lib/pdfKit/pageSpec";
import { tr } from "@/i18n";

export interface PageSelection {
  sel: Set<number>;
  spec: string;
  invalid: string | null;
  setSel: (s: Iterable<number>) => void;
  setSpec: (t: string) => void;
}

/** Seleksi halaman 2 arah: klik thumbnail ⇄ teks rentang ("1-3,5"). */
export function usePageSelection(pageCount: number, initial: number[] = []): PageSelection & { reset: (indices?: number[]) => void } {
  const [sel, setSelState] = useState<Set<number>>(new Set(initial));
  const [spec, setSpecState] = useState(formatPageSet(initial));
  const [invalid, setInvalid] = useState<string | null>(null);
  const setSel = (s: Iterable<number>) => {
    const next = new Set(s);
    setSelState(next);
    setSpecState(formatPageSet(Array.from(next)));
    setInvalid(null);
  };
  const setSpec = (t: string) => {
    setSpecState(t);
    const r = parsePages(t, pageCount);
    setSelState(new Set(r.set));
    setInvalid(invalidMessage(r.invalid));
  };
  const reset = (indices: number[] = []) => { setSelState(new Set(indices)); setSpecState(formatPageSet(indices)); setInvalid(null); };
  return { sel, spec, invalid, setSel, setSpec, reset };
}

export const PageSelector: React.FC<{
  doc: ThumbDoc | null;
  pageCount: number;
  selection: PageSelection;
  tone?: "default" | "remove";
  specLabel: string;
  specPlaceholder?: string;
  hint?: string;
  rotations?: number[];
}> = ({ doc, pageCount, selection, tone, specLabel, specPlaceholder, hint, rotations }) => {
  const items = useMemo<ThumbItem[]>(() => makeThumbItems(pageCount), [pageCount]);
  const last = useRef<number | null>(null);
  const [, force] = useState(0);
  const { sel, setSel } = selection;

  const click = (it: ThumbItem, i: number, e: React.MouseEvent) => {
    const next = new Set(sel);
    if (e.shiftKey && last.current !== null) {
      const [a, b] = [Math.min(last.current, i), Math.max(last.current, i)];
      for (let k = a; k <= b; k++) next.add(k);
    } else if (next.has(it.page)) next.delete(it.page);
    else next.add(it.page);
    last.current = i;
    setSel(next);
    force((n) => n + 1);
  };

  const all = Array.from({ length: pageCount }, (_, i) => i);
  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 shadow-sm overflow-hidden" data-testid="page-selector">
      <div className="flex flex-wrap items-center gap-2 px-5 py-3 border-b border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60">
        <p className="text-sm font-bold text-slate-700 dark:text-slate-200 mr-auto" data-testid="sel-count">{tr("{0} dari {1} halaman dipilih", sel.size, pageCount)}</p>
        <Btn variant="ghost" className="!px-2.5 !py-1.5 text-xs" onClick={() => setSel(all)}>{tr("Semua")}</Btn>
        <Btn variant="ghost" className="!px-2.5 !py-1.5 text-xs" onClick={() => setSel(all.filter((i) => i % 2 === 0))}>{tr("Ganjil")}</Btn>
        <Btn variant="ghost" className="!px-2.5 !py-1.5 text-xs" onClick={() => setSel(all.filter((i) => i % 2 === 1))}>{tr("Genap")}</Btn>
        <Btn variant="ghost" className="!px-2.5 !py-1.5 text-xs" onClick={() => setSel(all.filter((i) => !sel.has(i)))}>{tr("Balik pilihan")}</Btn>
        <Btn variant="ghost" className="!px-2.5 !py-1.5 text-xs" onClick={() => setSel([])}>{tr("Kosongkan")}</Btn>
      </div>
      <div className="p-5 space-y-4">
        <div>
          <Input label={specLabel} value={selection.spec} onChange={(e) => selection.setSpec(e.target.value)} placeholder={specPlaceholder ?? tr("contoh: 1-3,5,8-")} data-testid="page-spec" />
          {selection.invalid ? <p className="mt-1.5 text-xs text-red-500">{selection.invalid}</p> : <p className="mt-1.5 text-xs text-slate-400">{hint ?? tr("Klik halaman untuk memilih (Shift+klik = rentang). Bisa juga ketik: 1-3, 5, 8-, ganjil, genap, akhir.")}</p>}
        </div>
        <div className="max-h-[540px] overflow-y-auto pr-1">
          <PdfThumbGrid
            doc={doc}
            items={items.map((it) => ({ ...it, rot: 0 }))}
            selected={new Set(Array.from(sel).map((i) => `p${i}`))}
            tone={tone}
            onItemClick={click}
            badge={(_, i) => String(i + 1) + (rotations && rotations[i] ? ` · ${rotations[i]}°` : "")}
          />
        </div>
      </div>
    </div>
  );
};
