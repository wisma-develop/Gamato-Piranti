import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { hitTest, layerBounds, outputSizeMm, renderStamp, type Images } from "@/lib/stamp/render";
import { round1, type StampDesign, type StampLayer } from "@/lib/stamp/model";
import { cn } from "@/utils/cn";
import { tr } from "@/i18n";

type Patch = Partial<Record<string, unknown>>;
type Drag =
  | { kind: "move"; id: string; start: [number, number]; x: number; y: number; rotation: number; orbit: boolean }
  | { kind: "size"; id: string; center: [number, number]; dist: number; layer: StampLayer }
  | { kind: "rotate"; id: string; center: [number, number]; angle: number; rotation: number };

/** Skala ukuran lapisan dengan faktor `k` (dipakai gagang ubah ukuran). */
export function scaleLayer(l: StampLayer, k: number): Patch {
  const c = (v: number, min = 0.5, max = 200) => round1(Math.min(max, Math.max(min, v * k)));
  switch (l.type) {
    case "text": return { size: c(l.size, 1, 60), ...(l.maxWidth ? { maxWidth: c(l.maxWidth, 3) } : {}) };
    case "arc": return { size: c(l.size, 1, 20) };
    case "line": return { length: c(l.length, 1) };
    case "frame": return { inset: round1(Math.min(60, Math.max(0, l.inset + (1 - k) * 12))) };
    default: return { size: c(l.size, 1) };
  }
}

export const StampCanvas: React.FC<{
  design: StampDesign;
  images: Images;
  fontTick: number;
  selectedId: string | null;
  zoom: number;
  guides: boolean;
  onSelect: (id: string | null) => void;
  onPatch: (id: string, patch: Patch) => void;
  onCommit: () => void;
  onDelete: (id: string) => void;
  onDuplicate: (id: string) => void;
}> = ({ design, images, fontTick, selectedId, zoom, guides, onSelect, onPatch, onCommit, onDelete, onDuplicate }) => {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drag = useRef<Drag | null>(null);
  const [width, setWidth] = useState(320);
  const [snap, setSnap] = useState<{ x: boolean; y: boolean }>({ x: false, y: false });

  // diukur sebelum tampil pertama → kanvas tidak melompat ukuran (CLS)
  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    setWidth(Math.max(120, el.clientWidth));
    const ro = new ResizeObserver(([e]) => setWidth(Math.max(120, e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const size = outputSizeMm(design);
  // tampilan muat di lebar panel & tinggi layar, lalu dikali zoom
  const fit = Math.min(width - 16, 520, (Math.min(width, 520) * size.w) / Math.max(size.w, size.h));
  const cssW = Math.max(80, fit * zoom);
  const cssH = (cssW * size.h) / size.w;

  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      const view = canvasRef.current;
      if (!view) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const s = Math.min((cssW * dpr) / size.w, 2000 / Math.max(size.w, size.h));
      const out = renderStamp(design, images, s);
      view.width = out.width;
      view.height = out.height;
      view.getContext("2d")?.drawImage(out, 0, 0);
    });
    return () => cancelAnimationFrame(raf);
  }, [design, images, cssW, size.w, size.h, fontTick]);

  const selected = design.layers.find((l) => l.id === selectedId) ?? null;
  const bounds = useMemo(
    () => (selected && selected.visible ? layerBounds(design, selected, images) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [design, selected, images, fontTick],
  );

  /** Koordinat pointer → mm relatif pusat stempel (tilt dibatalkan). */
  const toMm = (e: React.PointerEvent): [number, number] => {
    const r = canvasRef.current!.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width - 0.5) * size.w;
    const y = ((e.clientY - r.top) / r.height - 0.5) * size.h;
    const a = (-design.tilt * Math.PI) / 180;
    return [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
  };

  const startMove = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    const [mx, my] = toMm(e);
    const hit = hitTest(design, images, mx, my);
    onSelect(hit?.id ?? null);
    wrapRef.current?.focus({ preventScroll: true });
    if (!hit) return;
    drag.current = { kind: "move", id: hit.id, start: [mx, my], x: hit.x, y: hit.y, rotation: hit.rotation, orbit: hit.type === "arc" };
    canvasRef.current!.setPointerCapture(e.pointerId);
  };

  const centerOf = (): [number, number] =>
    selected?.type === "arc" || selected?.type === "frame" || !bounds ? [selected?.x ?? 0, selected?.y ?? 0] : [bounds.x + bounds.w / 2, bounds.y + bounds.h / 2];

  const startHandle = (kind: "size" | "rotate") => (e: React.PointerEvent) => {
    if (!selected) return;
    e.stopPropagation();
    e.preventDefault();
    const [mx, my] = toMm(e);
    const center = centerOf();
    drag.current = kind === "size"
      ? { kind, id: selected.id, center, dist: Math.max(0.5, Math.hypot(mx - center[0], my - center[1])), layer: selected }
      : { kind, id: selected.id, center, angle: Math.atan2(my - center[1], mx - center[0]), rotation: selected.rotation };
    canvasRef.current!.setPointerCapture(e.pointerId);
  };

  const move = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    const [mx, my] = toMm(e);
    if (d.kind === "move") {
      if (d.orbit) {
        // teks melengkung digeser memutari pusat
        const delta = ((Math.atan2(my, mx) - Math.atan2(d.start[1], d.start[0])) * 180) / Math.PI;
        onPatch(d.id, { rotation: normalize(d.rotation + delta, e.shiftKey) });
        return;
      }
      let x = d.x + mx - d.start[0], y = d.y + my - d.start[1];
      const sx = Math.abs(x) < 0.7, sy = Math.abs(y) < 0.7;
      if (sx) x = 0;
      if (sy) y = 0;
      setSnap({ x: sx, y: sy });
      onPatch(d.id, { x: round1(x), y: round1(y) });
    } else if (d.kind === "size") {
      const k = Math.max(0.1, Math.hypot(mx - d.center[0], my - d.center[1]) / d.dist);
      onPatch(d.id, scaleLayer(d.layer, k));
    } else {
      const delta = ((Math.atan2(my - d.center[1], mx - d.center[0]) - d.angle) * 180) / Math.PI;
      onPatch(d.id, { rotation: normalize(d.rotation + delta, e.shiftKey) });
    }
  };

  const end = () => {
    if (!drag.current) return;
    drag.current = null;
    setSnap({ x: false, y: false });
    onCommit();
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (!selected) return;
    const step = e.shiftKey ? 2 : 0.2;
    const arrows: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (arrows[e.key]) {
      e.preventDefault();
      if (selected.locked) return;
      onPatch(selected.id, { x: round1(selected.x + arrows[e.key][0]), y: round1(selected.y + arrows[e.key][1]) });
    } else if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); onDelete(selected.id); }
    else if (e.key === "Escape") onSelect(null);
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d") { e.preventDefault(); onDuplicate(selected.id); }
  };

  const u = size.w / cssW; // mm per piksel CSS
  const handle = 7 * u;

  return (
    <div
      ref={wrapRef}
      tabIndex={0}
      onKeyDown={onKeyDown}
      role="application"
      aria-label={tr("Kanvas stempel. Klik objek untuk memilih, seret untuk memindah, tombol panah untuk menggeser.")}
      className="max-w-full overflow-auto rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/60"
      data-testid="stamp-stage"
    >
      <div className="relative mx-auto my-2" style={{ width: cssW, height: cssH }}>
        <canvas
          ref={canvasRef}
          data-testid="stamp-canvas"
          onPointerDown={startMove}
          onPointerMove={move}
          onPointerUp={end}
          onPointerCancel={end}
          className={cn("block cursor-pointer", selected ? "touch-none" : "touch-pan-y")}
          style={{ width: cssW, height: cssH, maxWidth: "none" }}
        />
        <svg
          className="pointer-events-none absolute inset-0 overflow-visible"
          style={{ width: cssW, height: cssH, maxWidth: "none" }}
          viewBox={`${-size.w / 2} ${-size.h / 2} ${size.w} ${size.h}`}
          aria-hidden="true"
        >
          <g transform={`rotate(${design.tilt})`}>
            {guides && (
              <g stroke="#94a3b8" strokeWidth={u} strokeDasharray={`${4 * u} ${4 * u}`} fill="none" opacity={0.7}>
                <line x1={-design.wMm / 2} x2={design.wMm / 2} y1={0} y2={0} />
                <line y1={-design.hMm / 2} y2={design.hMm / 2} x1={0} x2={0} />
                <rect x={-design.wMm / 2} y={-design.hMm / 2} width={design.wMm} height={design.hMm} />
              </g>
            )}
            {snap.x && <line x1={0} x2={0} y1={-size.h / 2} y2={size.h / 2} stroke="#ec4899" strokeWidth={1.5 * u} />}
            {snap.y && <line y1={0} y2={0} x1={-size.w / 2} x2={size.w / 2} stroke="#ec4899" strokeWidth={1.5 * u} />}
            {selected && bounds && (
              <g data-testid="stamp-selection">
                <rect x={bounds.x} y={bounds.y} width={bounds.w} height={bounds.h} fill="none" stroke="#6366f1" strokeWidth={1.5 * u} strokeDasharray={`${5 * u} ${3 * u}`} />
                {!selected.locked && (
                  <>
                    <line x1={bounds.x + bounds.w / 2} x2={bounds.x + bounds.w / 2} y1={bounds.y} y2={bounds.y - 18 * u} stroke="#6366f1" strokeWidth={u} />
                    <circle data-testid="stamp-rotate" cx={bounds.x + bounds.w / 2} cy={bounds.y - 18 * u} r={handle} fill="#fff" stroke="#6366f1" strokeWidth={2 * u} className="pointer-events-auto cursor-grab touch-none" onPointerDown={startHandle("rotate")} onPointerMove={move} onPointerUp={end} />
                    <rect data-testid="stamp-resize" x={bounds.x + bounds.w - handle} y={bounds.y + bounds.h - handle} width={handle * 2} height={handle * 2} rx={2 * u} fill="#6366f1" className="pointer-events-auto cursor-nwse-resize touch-none" onPointerDown={startHandle("size")} onPointerMove={move} onPointerUp={end} />
                  </>
                )}
              </g>
            )}
          </g>
        </svg>
      </div>
    </div>
  );
};

function normalize(deg: number, shift: boolean) {
  let d = ((((deg + 180) % 360) + 360) % 360) - 180;
  if (shift) d = Math.round(d / 15) * 15;
  else if (Math.abs(d) < 2.5) d = 0;
  return Math.round(d);
}
