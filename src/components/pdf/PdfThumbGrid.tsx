import React, { useEffect, useRef, useState } from "react";
import { Loader2 } from "lucide-react";
import { cn } from "@/utils/cn";
import type { ThumbDoc } from "@/lib/pdfKit/thumbs";
import { tr } from "@/i18n";

export interface ThumbItem {
  id: string;
  /** Indeks halaman sumber (0-based); -1 = halaman kosong. */
  page: number;
  /** Putaran tambahan (derajat, kelipatan 90) — hanya visual & dipakai alat saat ekspor. */
  rot: number;
}

const Tile: React.FC<{
  doc: ThumbDoc | null;
  item: ThumbItem;
  index: number;
  width: number;
  selected?: boolean;
  dimmed?: boolean;
  badge?: string;
  reorderable?: boolean;
  onClick?: (e: React.MouseEvent) => void;
  onDragStart?: () => void;
  onDragOverTile?: () => void;
  onDropTile?: () => void;
  dropHere?: boolean;
  overlay?: React.ReactNode;
  tone?: "default" | "remove";
}> = ({ doc, item, index, width, selected, dimmed, badge, reorderable, onClick, onDragStart, onDragOverTile, onDropTile, dropHere, overlay, tone }) => {
  const ref = useRef<HTMLDivElement>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined") { setVisible(true); return; }
    const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { setVisible(true); io.disconnect(); } }, { rootMargin: "300px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!visible || !doc || item.page < 0) return;
    let off = false;
    doc.thumb(item.page + 1, width).then((u) => { if (!off) setUrl(u); }).catch(() => undefined);
    return () => { off = true; };
  }, [visible, doc, item.page, width]);

  const rotated = ((item.rot % 360) + 360) % 360;
  const sideways = rotated === 90 || rotated === 270;

  return (
    <div
      ref={ref}
      data-testid="thumb-tile"
      data-index={index}
      data-page={item.page}
      draggable={reorderable}
      onDragStart={(e) => { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", String(index)); onDragStart?.(); }}
      onDragOver={(e) => { if (reorderable) { e.preventDefault(); onDragOverTile?.(); } }}
      onDrop={(e) => { if (reorderable) { e.preventDefault(); onDropTile?.(); } }}
      className={cn("relative group select-none", reorderable && "cursor-grab active:cursor-grabbing")}
      style={{ width }}
    >
      <div
        role={onClick ? "button" : undefined}
        tabIndex={onClick ? 0 : undefined}
        aria-pressed={onClick ? !!selected : undefined}
        aria-label={tr("Halaman {0}", item.page + 1)}
        onClick={onClick}
        onKeyDown={(e) => { if (onClick && (e.key === " " || e.key === "Enter")) { e.preventDefault(); onClick(e as unknown as React.MouseEvent); } }}
        className={cn(
          "relative overflow-hidden rounded-lg border-2 bg-slate-100 dark:bg-slate-800 transition-all flex items-center justify-center",
          selected
            ? tone === "remove" ? "border-red-500 ring-2 ring-red-500/30" : "border-indigo-500 ring-2 ring-indigo-500/30"
            : "border-slate-200 dark:border-slate-700 hover:border-indigo-300",
          dropHere && "ring-2 ring-indigo-400",
          dimmed && "opacity-40"
        )}
        style={{ height: Math.round(width * 1.38) }}
      >
        {item.page < 0 ? (
          <div className="w-[88%] h-[88%] bg-white border border-dashed border-slate-300 rounded flex items-center justify-center text-[10px] text-slate-400">{tr("Kosong")}</div>
        ) : url ? (
          <img
            src={url}
            alt=""
            draggable={false}
            className="block max-w-none"
            style={{
              width: sideways ? Math.round(width * 1.38) * 0.72 : "100%",
              height: "auto",
              transform: `rotate(${rotated}deg)`,
              transition: "transform .2s",
              maxHeight: sideways ? width : undefined,
              objectFit: "contain",
            }}
          />
        ) : (
          <Loader2 className="w-4 h-4 animate-spin text-slate-400" />
        )}
        {tone === "remove" && selected && <div className="absolute inset-0 bg-red-500/20 grid place-items-center pointer-events-none"><span className="text-red-700 dark:text-red-200 font-black text-2xl">✕</span></div>}
        {overlay && <div className="absolute inset-x-0 top-0 flex justify-end gap-1 p-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100 transition-opacity">{overlay}</div>}
      </div>
      <p className="mt-1 text-center text-[11px] font-semibold text-slate-500 dark:text-slate-400">{badge ?? index + 1}</p>
    </div>
  );
};

/** Kisi thumbnail halaman: pilih (klik / shift-klik), atur ulang (seret), overlay aksi per halaman. */
export const PdfThumbGrid: React.FC<{
  doc: ThumbDoc | null;
  items: ThumbItem[];
  width?: number;
  selected?: Set<string>;
  tone?: "default" | "remove";
  onItemClick?: (item: ThumbItem, index: number, e: React.MouseEvent) => void;
  reorderable?: boolean;
  onReorder?: (items: ThumbItem[]) => void;
  renderOverlay?: (item: ThumbItem, index: number) => React.ReactNode;
  badge?: (item: ThumbItem, index: number) => string;
  dimmed?: (item: ThumbItem, index: number) => boolean;
  className?: string;
}> = ({ doc, items, width = 112, selected, tone, onItemClick, reorderable, onReorder, renderOverlay, badge, dimmed, className }) => {
  const dragFrom = useRef<number | null>(null);
  const [over, setOver] = useState<number | null>(null);

  const drop = (to: number) => {
    const from = dragFrom.current;
    dragFrom.current = null;
    setOver(null);
    if (from === null || from === to || !onReorder) return;
    const next = items.slice();
    const [m] = next.splice(from, 1);
    next.splice(to, 0, m);
    onReorder(next);
  };

  return (
    <div className={cn("grid gap-3 justify-center sm:justify-start", className)} style={{ gridTemplateColumns: `repeat(auto-fill, ${width}px)` }} data-testid="thumb-grid">
      {items.map((it, i) => (
        <Tile
          key={it.id}
          doc={doc}
          item={it}
          index={i}
          width={width}
          selected={selected?.has(it.id)}
          dimmed={dimmed?.(it, i)}
          badge={badge?.(it, i)}
          tone={tone}
          reorderable={reorderable}
          onClick={onItemClick ? (e) => onItemClick(it, i, e) : undefined}
          onDragStart={() => { dragFrom.current = i; }}
          onDragOverTile={() => setOver(i)}
          onDropTile={() => drop(i)}
          dropHere={over === i && dragFrom.current !== null && dragFrom.current !== i}
          overlay={renderOverlay?.(it, i)}
        />
      ))}
    </div>
  );
};

export const makeThumbItems = (count: number): ThumbItem[] =>
  Array.from({ length: count }, (_, i) => ({ id: `p${i}`, page: i, rot: 0 }));
