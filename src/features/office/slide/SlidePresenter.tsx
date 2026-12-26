import { createPortal } from "react-dom";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { SLIDE_HEIGHT, SLIDE_WIDTH, type Deck, type Slide, type SlideElement } from "./slideModel";
import { SlideView } from "./SlideView";
import { tr } from "@/i18n";

interface StepInfo {
  stepOf: Record<string, number>;
  delayOf: Record<string, number>;
  total: number;
}

/** Menyusun urutan animasi: klik membuka langkah baru; withPrev ikut langkah berjalan; afterPrev menunggu animasi sebelumnya. */
export function buildSteps(slide: Slide): StepInfo {
  const stepOf: Record<string, number> = {};
  const delayOf: Record<string, number> = {};
  let step = 0;
  let lastStart = 0;
  let lastDur = 0;
  for (const el of slide.elements) {
    const a = el.anim;
    if (!a || a.type === "none") continue;
    const dur = a.type === "appear" ? 1 : a.duration ?? 500;
    if (a.trigger === "click") {
      step += 1;
      lastStart = 0;
    } else if (a.trigger === "afterPrev") lastStart = lastStart + lastDur;
    // withPrev: lastStart tetap
    stepOf[el.id] = step;
    delayOf[el.id] = lastStart;
    lastDur = dur;
  }
  return { stepOf, delayOf, total: step };
}

const ease = "cubic-bezier(.2,.7,.2,1)";

/** Penyaji layar penuh: masuk fullscreen browser otomatis, hanya menampilkan isi slide (tanpa tombol/UI). */
export const SlidePresenter: React.FC<{ deck: Deck; startIndex: number; onExit: () => void }> = ({ deck, startIndex, onExit }) => {
  const rootRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ idx: Math.min(startIndex, deck.slides.length - 1), prev: null as number | null, key: 0, settled: false });
  const [step, setStep] = useState(0);
  const [black, setBlack] = useState(false);
  const [scale, setScale] = useState(1);
  const [cursorHidden, setCursorHidden] = useState(false);
  const cursorTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const exitedRef = useRef(false);

  const viewRef = useRef(view);
  viewRef.current = view;
  const steps = useMemo(() => deck.slides.map(buildSteps), [deck]);
  const cur = steps[view.idx];
  const reduceMotion = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

  const exit = useCallback(() => {
    if (exitedRef.current) return;
    exitedRef.current = true;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    onExit();
  }, [onExit]);

  // fullscreen otomatis (dipicu dari klik "Tampilkan") + keluar bila pengguna menutup fullscreen (Esc)
  useEffect(() => {
    const el = document.documentElement;
    if (!document.fullscreenElement) el.requestFullscreen?.().catch(() => {});
    const onFs = () => {
      if (!document.fullscreenElement) exit();
    };
    document.addEventListener("fullscreenchange", onFs);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    rootRef.current?.focus();
    return () => {
      // jangan keluar dari fullscreen di sini: efek bisa dipasang-lepas-pasang (StrictMode) dan itu akan menutup penyaji; keluar hanya lewat exit()
      document.removeEventListener("fullscreenchange", onFs);
      document.body.style.overflow = prevOverflow;
    };
  }, [exit]);

  useEffect(() => {
    const measure = () => setScale(Math.min(window.innerWidth / SLIDE_WIDTH, window.innerHeight / SLIDE_HEIGHT));
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  const goTo = useCallback(
    (to: number, settled: boolean) => {
      setStep(settled ? steps[to].total : 0);
      setBlack(false);
      const v = viewRef.current;
      const tr0 = deck.slides[to].transition;
      const dur = reduceMotion || !tr0 || tr0.type === "none" ? 0 : tr0.duration ?? 600;
      const key = v.key + 1;
      setView({ idx: to, prev: dur ? v.idx : null, key, settled });
      if (dur) setTimeout(() => setView((x) => (x.key === key ? { ...x, prev: null } : x)), dur + 40);
    },
    [deck.slides, steps, reduceMotion]
  );

  const next = useCallback(() => {
    if (black) return setBlack(false);
    if (step < cur.total) return setStep((s) => s + 1);
    if (view.idx < deck.slides.length - 1) return goTo(view.idx + 1, false);
    exit();
  }, [black, step, cur.total, view.idx, deck.slides.length, goTo, exit]);

  const prev = useCallback(() => {
    if (step > 0) return setStep((s) => s - 1);
    if (view.idx > 0) goTo(view.idx - 1, true);
  }, [step, view.idx, goTo]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const k = e.key;
      if (k === "Escape") { e.preventDefault(); exit(); }
      else if (k === "ArrowRight" || k === "ArrowDown" || k === " " || k === "Enter" || k === "PageDown" || k === "n" || k === "N") { e.preventDefault(); next(); }
      else if (k === "ArrowLeft" || k === "ArrowUp" || k === "Backspace" || k === "PageUp" || k === "p" || k === "P") { e.preventDefault(); prev(); }
      else if (k === "Home") { e.preventDefault(); goTo(0, false); }
      else if (k === "End") { e.preventDefault(); goTo(deck.slides.length - 1, true); }
      else if (k === "b" || k === "B" || k === ".") setBlack((b) => !b);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [next, prev, exit, goTo, deck.slides.length]);

  const poke = () => {
    setCursorHidden(false);
    if (cursorTimer.current) clearTimeout(cursorTimer.current);
    cursorTimer.current = setTimeout(() => setCursorHidden(true), 1800);
  };
  useEffect(() => {
    poke();
    return () => { if (cursorTimer.current) clearTimeout(cursorTimer.current); };
  }, []);

  // geser (swipe) di layar sentuh, roda mouse, klik kanan = mundur
  const touch = useRef<{ x: number; t: number } | null>(null);
  const wheelLock = useRef(0);

  const animFor = (slideIdx: number, settled: boolean) => (el: SlideElement) => {
    const a = el.anim;
    if (!a || a.type === "none") return {};
    const info = steps[slideIdx];
    const st = info.stepOf[el.id] ?? 0;
    const shown = st <= (slideIdx === view.idx ? step : info.total);
    if (!shown) return { hidden: true };
    if (settled || reduceMotion) return {};
    const dur = a.type === "appear" ? 1 : a.duration ?? 500;
    return { style: { animation: `gp-a-${a.type} ${dur}ms ${ease} ${info.delayOf[el.id] ?? 0}ms both` } };
  };

  const slideLayer = (idx: number, role: "in" | "out" | "only") => {
    const tType = deck.slides[view.idx].transition?.type ?? "none";
    const dur = deck.slides[view.idx].transition?.duration ?? 600;
    const style: React.CSSProperties = { position: "absolute", inset: 0, width: SLIDE_WIDTH, height: SLIDE_HEIGHT };
    if (role !== "only" && tType !== "none") style.animation = `gp-t-${role}-${tType} ${dur}ms ${ease} both`;
    if (role === "out") style.zIndex = tType === "push" || tType === "fade" ? 1 : 0;
    if (role === "in") style.zIndex = tType === "push" || tType === "fade" ? 2 : 3;
    // saat bertransisi, elemen beranimasi di slide masuk dianggap "settled" bila kembali mundur
    return (
      <div key={`${idx}-${view.key}-${role}`} style={style}>
        <SlideView slide={deck.slides[idx]} anim={animFor(idx, role === "out" ? true : view.settled)} />
      </div>
    );
  };

  return createPortal(
    <div
      ref={rootRef}
      role="dialog"
      aria-modal="true"
      aria-label={tr("Mode tampilkan presentasi")}
      tabIndex={-1}
      onMouseMove={poke}
      onClick={() => next()}
      onContextMenu={(e) => { e.preventDefault(); prev(); }}
      onWheel={(e) => {
        const now = Date.now();
        if (now - wheelLock.current < 450 || Math.abs(e.deltaY) < 10) return;
        wheelLock.current = now;
        if (e.deltaY > 0) next(); else prev();
      }}
      onTouchStart={(e) => { touch.current = { x: e.touches[0].clientX, t: Date.now() }; }}
      onTouchEnd={(e) => {
        const t = touch.current;
        touch.current = null;
        if (!t) return;
        const dx = e.changedTouches[0].clientX - t.x;
        if (Math.abs(dx) > 50 && Date.now() - t.t < 800) { e.stopPropagation(); dx < 0 ? next() : prev(); }
      }}
      className="fixed inset-0 z-[1000] bg-black flex items-center justify-center overflow-hidden outline-none select-none"
      style={{ cursor: cursorHidden ? "none" : "default" }}
    >
      <div style={{ width: SLIDE_WIDTH * scale, height: SLIDE_HEIGHT * scale, position: "relative", overflow: "hidden", visibility: black ? "hidden" : "visible" }}>
        <div style={{ width: SLIDE_WIDTH, height: SLIDE_HEIGHT, transform: `scale(${scale})`, transformOrigin: "top left", position: "absolute", left: 0, top: 0 }}>
          {view.prev !== null && slideLayer(view.prev, "out")}
          {slideLayer(view.idx, view.prev !== null ? "in" : "only")}
        </div>
      </div>
      <span className="sr-only" aria-live="polite">{`${tr("Slide")} ${view.idx + 1} / ${deck.slides.length}`}</span>
    </div>,
    document.body
  );
};
