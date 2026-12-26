import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CircleDot, Dices, Download, Gift, History, Maximize2, Shuffle, Sparkles, Trash2, Users, Volume2, VolumeX, X, Copy, Disc3, RefreshCw } from "lucide-react";
import { Btn, Input } from "@/components/ui/primitives";
import { GamatoSlider } from "@/components/ui/GamatoSlider";
import { GamatoCheckbox } from "@/components/ui/GamatoCheckbox";
import { SettingsTabBar, type SettingsTabDef } from "@/components/ui/SettingsTabs";
import { usePersistentState } from "@/hooks/usePersistentState";
import { cryptoRng, seededRng, type Rng } from "@/lib/pickEngine";
import { unlockAudio } from "@/lib/alarmSound";
import { cn } from "@/utils/cn";
import { tr } from "@/i18n";
import { Box, ConfettiLayer, PickContext, copyText, csvCell, fmtTime, prefersReducedMotion, saveText, type ConfettiApi, type HistoryItem, type PickCtx } from "./pickerShared";
import { WheelPanel } from "./WheelPanel";
import { DrawPanel } from "./DrawPanel";
import { GachaPanel } from "./GachaPanel";
import { DicePanel } from "./DicePanel";
import { GroupPanel } from "./GroupPanel";
import { SantaPanel } from "./SantaPanel";

type Tab = "wheel" | "draw" | "gacha" | "dice" | "group" | "santa";
type StageTheme = "dark" | "light" | "neon" | "gold" | "ocean";

interface HubState { sound: boolean; volume: number; seed: string; title: string; theme: StageTheme; tab: Tab }

const STAGE_BASE = "fixed inset-0 z-[90] overflow-y-auto px-4 pb-24 pt-28 sm:px-10 md:pt-24";
const STAGE_THEME: Record<StageTheme, { cls: string; swatch: string; name: () => string }> = {
  dark: { cls: "bg-gradient-to-br from-slate-950 via-indigo-950 to-slate-900 text-white", swatch: "#312e81", name: () => tr("Gelap") },
  light: { cls: "bg-gradient-to-br from-white via-indigo-50 to-sky-100 text-slate-900", swatch: "#e0e7ff", name: () => tr("Terang") },
  neon: { cls: "bg-black text-fuchsia-50 [background-image:radial-gradient(circle_at_20%_20%,rgba(217,70,239,.28),transparent_45%),radial-gradient(circle_at_80%_80%,rgba(34,211,238,.24),transparent_45%)]", swatch: "#d946ef", name: () => "Neon" },
  gold: { cls: "bg-gradient-to-br from-amber-950 via-stone-900 to-amber-900 text-amber-50", swatch: "#b45309", name: () => tr("Emas") },
  ocean: { cls: "bg-gradient-to-br from-sky-900 via-cyan-900 to-teal-900 text-white", swatch: "#0e7490", name: () => tr("Samudra") },
};

const initial = (): HubState => ({ sound: true, volume: 0.6, seed: "", title: "", theme: "dark", tab: "wheel" });

export function PickerHub() {
  const [h, setH] = usePersistentState<HubState>("gp-picker-hub-v1", initial());
  const patch = (p: Partial<HubState>) => setH((o) => ({ ...o, ...p }));
  const [hist, setHist] = usePersistentState<HistoryItem[]>("gp-picker-history-v1", []);
  const [stage, setStage] = useState(false);
  const [streamN, setStreamN] = useState(0);
  const [histOpen, setHistOpen] = useState(false);
  const confettiRef = useRef<ConfettiApi>(null);
  const slotRef = useRef<HTMLDivElement>(null);
  const fsEntered = useRef(false);
  const seed = h.seed.trim();

  // Seed berubah / "ulang aliran" → buat RNG baru (aliran seed mulai dari awal lagi).
  const rng: Rng = useMemo(() => (seed ? seededRng(seed) : cryptoRng()), [seed, streamN]); // eslint-disable-line react-hooks/exhaustive-deps

  const addHistory = useCallback((item: Omit<HistoryItem, "id" | "t">) => {
    const now = Date.now();
    setHist((o) => [{ ...item, id: now + Math.random(), t: now }, ...o].slice(0, 300));
  }, [setHist]);
  const confetti = useCallback(() => confettiRef.current?.fire(), []);

  const ctxValue: PickCtx = useMemo(() => ({
    rng, sound: h.sound, volume: h.volume, stage, seed, title: h.title.trim(), addHistory, confetti, reduced: prefersReducedMotion(),
  }), [rng, h.sound, h.volume, stage, seed, h.title, addHistory, confetti]);

  // ── Wadah panel: satu elemen yang dipindah antara slot halaman dan <body> (mode panggung) tanpa me-mount ulang React.
  const host = useMemo(() => document.createElement("div"), []);
  useLayoutEffect(() => {
    if (stage) {
      host.className = `${STAGE_BASE} ${STAGE_THEME[h.theme].cls}`;
      if (host.parentElement !== document.body) document.body.appendChild(host);
    } else {
      host.className = "";
      if (slotRef.current && host.parentElement !== slotRef.current) slotRef.current.appendChild(host);
    }
  }, [stage, h.theme, host]);
  useEffect(() => () => host.remove(), [host]);

  // Mode panggung: kunci scroll halaman, layar penuh browser (bila diizinkan), Esc untuk keluar.
  useEffect(() => {
    if (!stage) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    fsEntered.current = false;
    if (document.documentElement.requestFullscreen) {
      document.documentElement.requestFullscreen().then(() => { fsEntered.current = true; }).catch(() => { /* ditolak → tetap mode panggung biasa */ });
    }
    const onFs = () => { if (!document.fullscreenElement && fsEntered.current) { fsEntered.current = false; setStage(false); } };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.querySelector("[data-gp-select-open]")) setStage(false); };
    document.addEventListener("fullscreenchange", onFs);
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener("fullscreenchange", onFs);
      window.removeEventListener("keydown", onKey);
      if (document.fullscreenElement) { fsEntered.current = false; void document.exitFullscreen().catch(() => {}); }
    };
  }, [stage]);

  const tabs: SettingsTabDef<Tab>[] = [
    { id: "wheel", label: tr("Roda"), icon: <Disc3 className="h-4 w-4" /> },
    { id: "draw", label: tr("Undian"), icon: <Gift className="h-4 w-4" /> },
    { id: "gacha", label: "Gacha", icon: <Sparkles className="h-4 w-4" /> },
    { id: "dice", label: tr("Dadu & Angka"), icon: <Dices className="h-4 w-4" /> },
    { id: "group", label: tr("Kelompok & Urutan"), icon: <Users className="h-4 w-4" /> },
    { id: "santa", label: "Secret Santa", icon: <Shuffle className="h-4 w-4" /> },
  ];

  const panel = h.tab === "wheel" ? <WheelPanel /> : h.tab === "draw" ? <DrawPanel /> : h.tab === "gacha" ? <GachaPanel /> : h.tab === "dice" ? <DicePanel /> : h.tab === "group" ? <GroupPanel /> : <SantaPanel />;

  const histText = () => hist.map((x) => `[${fmtTime(x.t)}] ${x.mode}${x.title ? ` — ${x.title}` : ""}: ${x.results.join(" | ")}${x.seed ? ` (seed: ${x.seed})` : ""}`).join("\n");
  const histCsv = () => ["Waktu,Mode,Judul,Hasil,Seed", ...hist.map((x) => [new Date(x.t).toISOString(), x.mode, x.title, x.results.join(" | "), x.seed ?? ""].map(csvCell).join(","))].join("\r\n");

  const stageBar = stage && (
    <>
      <div className="fixed left-1/2 top-3 z-[125] flex max-w-[calc(100vw-8rem)] -translate-x-1/2 flex-wrap justify-center gap-1.5 rounded-full bg-black/35 p-1.5 backdrop-blur" role="tablist" aria-label={tr("Mode")}>
        {tabs.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={h.tab === t.id} onClick={() => patch({ tab: t.id })} className={cn("inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold text-white transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white", h.tab === t.id ? "bg-indigo-600" : "hover:bg-white/15")}>
            {t.icon}<span className="hidden sm:inline">{t.label}</span>
          </button>
        ))}
      </div>
      <div className="fixed right-3 top-3 z-[125] flex items-center gap-1.5 rounded-full bg-black/35 p-1.5 backdrop-blur">
        {(Object.keys(STAGE_THEME) as StageTheme[]).map((k) => (
          <button key={k} type="button" aria-label={tr("Tema panggung: {0}", STAGE_THEME[k].name())} aria-pressed={h.theme === k} onClick={() => patch({ theme: k })} className={cn("h-6 w-6 rounded-full ring-2 transition focus-visible:outline-none focus-visible:ring-white", h.theme === k ? "ring-white" : "ring-transparent")} style={{ background: STAGE_THEME[k].swatch }} />
        ))}
        <button type="button" onClick={() => patch({ sound: !h.sound })} aria-pressed={h.sound} aria-label={h.sound ? tr("Matikan suara") : tr("Nyalakan suara")} className="rounded-full p-1.5 text-white hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white">{h.sound ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}</button>
        <button type="button" onClick={() => setStage(false)} aria-label={tr("Keluar dari mode panggung")} data-testid="stage-close" className="rounded-full bg-white/90 p-1.5 text-slate-900 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"><X className="h-4 w-4" /></button>
      </div>
    </>
  );

  return (
    <PickContext.Provider value={ctxValue}>
      <div className="space-y-5">
        <Box>
          <div className="grid gap-4 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_auto] md:items-end">
            <Input id="picker-title" label={tr("Judul acara (tampil di mode panggung)")} value={h.title} maxLength={80} onChange={(e) => patch({ title: e.target.value })} placeholder={tr("mis. Undian Door Prize 2026")} />
            <div>
              <Input id="picker-seed" label={tr("Seed (opsional, untuk undian yang bisa diaudit)")} value={h.seed} maxLength={60} onChange={(e) => patch({ seed: e.target.value })} placeholder={tr("kosong = acak aman (crypto)")} spellCheck={false} autoComplete="off" />
            </div>
            <Btn onClick={() => { unlockAudio(); setStage(true); }} data-testid="stage-open" className="w-full md:w-auto"><Maximize2 className="h-4 w-4" />{tr("Mode panggung")}</Btn>
          </div>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
            <GamatoCheckbox checked={h.sound} onChange={(v) => { if (v) unlockAudio(); patch({ sound: v }); }} label={tr("Efek suara")} />
            <div className="flex min-w-[180px] items-center gap-3">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">{tr("Volume")}</span>
              <div className="w-32"><GamatoSlider min={0} max={100} value={Math.round(h.volume * 100)} onChange={(v) => patch({ volume: v / 100 })} aria-label={tr("Volume")} disabled={!h.sound} /></div>
            </div>
            <p className="w-full text-xs text-slate-600 dark:text-slate-300 sm:w-auto sm:min-w-[260px] sm:flex-1" data-testid="rng-status">
              {seed ? tr("Seed aktif “{0}” — hasil dapat diulang persis dengan seed & urutan yang sama.", seed) : tr("Pemilihan memakai generator acak kriptografis browser (tidak dapat ditebak).")}
            </p>
            {seed && <Btn variant="secondary" className="px-3 py-1.5 text-xs" onClick={() => setStreamN((n) => n + 1)}><RefreshCw className="h-3.5 w-3.5" />{tr("Ulang aliran seed")}</Btn>}
          </div>
        </Box>

        <SettingsTabBar tabs={tabs} active={h.tab} onChange={(id) => patch({ tab: id })} />

        <div ref={slotRef} />
        {createPortal(
          <div role={stage ? "dialog" : undefined} aria-modal={stage ? true : undefined} aria-label={stage ? tr("Mode panggung") : undefined} data-testid={stage ? "stage" : undefined}>
            {stageBar}
            {stage && ctxValue.title && <h2 className="mb-6 text-center text-3xl font-extrabold tracking-tight sm:text-5xl" data-testid="stage-title">{ctxValue.title}</h2>}
            <div key={h.tab}>{panel}</div>
          </div>,
          host,
        )}

        <Box>
          <button type="button" onClick={() => setHistOpen((v) => !v)} aria-expanded={histOpen} className="flex w-full items-center justify-between text-left text-sm font-bold text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40 dark:text-slate-100">
            <span className="inline-flex items-center gap-2"><History className="h-4 w-4 text-indigo-500" />{tr("Riwayat hasil ({0})", hist.length)}</span>
            <span className="text-xs font-semibold text-indigo-600 dark:text-indigo-300">{histOpen ? tr("Sembunyikan") : tr("Tampilkan")}</span>
          </button>
          {histOpen && (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-1.5">
                <Btn variant="secondary" className="px-3 py-1.5 text-xs" disabled={!hist.length} onClick={async () => { await copyText(histText()); }}><Copy className="h-3.5 w-3.5" />{tr("Salin")}</Btn>
                <Btn variant="secondary" className="px-3 py-1.5 text-xs" disabled={!hist.length} onClick={() => saveText("gamato-riwayat-acak.csv", histCsv(), "text/csv")}><Download className="h-3.5 w-3.5" />CSV</Btn>
                <Btn variant="secondary" className="px-3 py-1.5 text-xs" disabled={!hist.length} onClick={() => saveText("gamato-riwayat-acak.txt", histText())}><Download className="h-3.5 w-3.5" />TXT</Btn>
                <Btn variant="danger" className="px-3 py-1.5 text-xs" disabled={!hist.length} onClick={() => setHist([])}><Trash2 className="h-3.5 w-3.5" />{tr("Hapus riwayat")}</Btn>
              </div>
              {hist.length === 0 ? <p className="text-xs text-slate-500 dark:text-slate-400">{tr("Belum ada hasil.")}</p> : (
                <ul className="max-h-72 space-y-1.5 overflow-y-auto pr-1 text-xs" data-testid="picker-history">
                  {hist.slice(0, 100).map((x) => (
                    <li key={x.id} className="rounded-lg bg-slate-50 px-3 py-2 ring-1 ring-slate-200 dark:bg-slate-800 dark:ring-slate-700">
                      <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300"><CircleDot className="h-3 w-3 text-indigo-500" /><b className="text-slate-800 dark:text-slate-100">{x.mode}</b>{x.title && <span className="truncate">— {x.title}</span>}<span className="ml-auto shrink-0 tabular-nums">{fmtTime(x.t)}</span></div>
                      <p className="mt-0.5 break-words font-semibold text-slate-900 dark:text-white">{x.results.join(" · ")}</p>
                      {x.seed && <p className="text-[11px] text-slate-500 dark:text-slate-400">seed: {x.seed}</p>}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </Box>
      </div>
      <ConfettiLayer ref={confettiRef} />
    </PickContext.Provider>
  );
}
