import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AlarmClock, BellRing, ChevronDown, Crown, Flag, Hourglass, Maximize2, PictureInPicture2, Play, Presentation, Settings2, Timer as TimerIcon, CalendarClock, Dumbbell, Volume2, VolumeX, X, AppWindow, Trash2, Upload } from "lucide-react";
import { Btn } from "@/components/ui/primitives";
import { Select } from "@/components/ui/primitives";
import { GamatoSlider } from "@/components/ui/GamatoSlider";
import { GamatoCheckbox } from "@/components/ui/GamatoCheckbox";
import { SettingsTabBar, type SettingsTabDef } from "@/components/ui/SettingsTabs";
import { usePersistentState } from "@/hooks/usePersistentState";
import { ALARM_KINDS, playAlarmOnce, startAlarmLoop, unlockAudio, type AlarmHandle, type AlarmKind } from "@/lib/alarmSound";
import { hasDocumentPip, openPopup } from "@/lib/popupWindow";
import { setTabTitle, setWakeEnabled } from "@/lib/timerSystem";
import { cn } from "@/utils/cn";
import { tr } from "@/i18n";
import { Box, NumField } from "../picker/pickerShared";
import { ModeActiveContext, STAGE_THEME, TimerContext, type DisplayMode, type StageTheme, type TimerCtx, type TimerSettings } from "./timerShared";
import { CountdownMode } from "./CountdownMode";
import { StopwatchMode } from "./StopwatchMode";
import { PomodoroMode } from "./PomodoroMode";
import { IntervalMode } from "./IntervalMode";
import { MeetingMode } from "./MeetingMode";
import { EventMode } from "./EventMode";
import { ChessMode } from "./ChessMode";

type Mode = "countdown" | "stopwatch" | "pomodoro" | "interval" | "meeting" | "event" | "chess";
interface HubState extends TimerSettings { tab: Mode }

const initial = (): HubState => ({ sound: true, volume: 0.7, alarm: "bell", loops: 0, notify: false, wake: true, vibrate: true, ms: false, theme: "dark", tab: "countdown" });
const STAGE_BASE = "fixed inset-0 z-[90] flex items-center justify-center overflow-y-auto px-4 pb-8 pt-28 sm:px-10 md:pt-24";
const ALARM_NAME: Record<AlarmKind, () => string> = {
  bell: () => tr("Bel"), digital: () => tr("Jam digital"), chime: () => tr("Lonceng"), siren: () => tr("Sirene"), gong: () => "Gong", fanfare: () => "Fanfare",
};

interface Alert { id: number; title: string; body?: string }

/** Mode yang punya sesuatu berjalan di penyimpanan (timer jalan / acara mendatang) — harus tetap dipasang agar alarmnya bunyi. */
function persistedActive(): Mode[] {
  const read = (k: string): Record<string, unknown> | null => { try { const v: unknown = JSON.parse(window.localStorage.getItem(k) ?? "null"); return v && typeof v === "object" ? (v as Record<string, unknown>) : null; } catch { return null; } };
  const out: Mode[] = [];
  const cd = read("gp-timer-countdown-v1");
  if (Array.isArray(cd?.timers) && (cd.timers as { status?: string }[]).some((t) => t.status === "running")) out.push("countdown");
  if (read("gp-timer-stopwatch-v1")?.running === true) out.push("stopwatch");
  if (read("gp-timer-pomodoro-v1")?.running === true) out.push("pomodoro");
  const ev = read("gp-timer-event-v1");
  if (Array.isArray(ev?.events) && (ev.events as { at?: number }[]).some((e) => typeof e.at === "number" && e.at > Date.now())) out.push("event");
  return out;
}

export function TimerHub() {
  const [st, setSt] = usePersistentState<HubState>("gp-timer-hub-v1", initial());
  const patch = (p: Partial<HubState>) => setSt((o) => ({ ...o, ...p }));
  const [display, setDisplay] = useState<DisplayMode>("inline");
  const [alerts, setAlerts] = useState<Alert[]>([]);
  const [open, setOpen] = useState(false);
  const [popupWin, setPopupWin] = useState<Window | null>(null);
  const [msg, setMsg] = useState("");
  const [customName, setCustomName] = useState("");
  const customUrl = useRef<string | null>(null);
  const alarm = useRef<AlarmHandle | null>(null);
  const stRef = useRef(st); stRef.current = st;
  const fsEntered = useRef(false);

  const fullHost = useMemo(() => document.createElement("div"), []);
  const popupHost = useMemo(() => (popupWin ? popupWin.document.createElement("div") : null), [popupWin]);
  const theme = STAGE_THEME[st.theme];

  // ── Alarm
  const dismiss = useCallback(() => {
    alarm.current?.stop(); alarm.current = null;
    setAlerts([]);
    try { navigator.vibrate?.(0); } catch { /* abaikan */ }
  }, []);
  const ring = useCallback((o: { title: string; body?: string }) => {
    const s = stRef.current;
    setAlerts((a) => [...a.slice(-2), { id: Date.now() + Math.random(), title: o.title, body: o.body }]);
    alarm.current?.stop();
    alarm.current = s.sound ? startAlarmLoop(s.alarm, s.volume, { customUrl: customUrl.current, maxLoops: s.loops > 0 ? s.loops : undefined }) : null;
    if (s.vibrate) { try { navigator.vibrate?.([400, 200, 400, 200, 800]); } catch { /* abaikan */ } }
    if (s.notify && "Notification" in window && Notification.permission === "granted") {
      try { new Notification(o.title, { body: o.body, tag: "gp-timer" }); } catch { /* abaikan */ }
    }
  }, []);
  useEffect(() => () => { alarm.current?.stop(); if (customUrl.current) URL.revokeObjectURL(customUrl.current); }, []);

  // judul tab berkedip saat alarm
  useEffect(() => {
    if (!alerts.length) { setTabTitle("alarm", null); return; }
    let on = true;
    const label = `⏰ ${alerts[alerts.length - 1].title}`;
    setTabTitle("alarm", label);
    const id = window.setInterval(() => { on = !on; setTabTitle("alarm", on ? label : null); }, 900);
    return () => { window.clearInterval(id); setTabTitle("alarm", null); };
  }, [alerts]);

  useEffect(() => { setWakeEnabled(st.wake); return () => setWakeEnabled(false); }, [st.wake]);

  // ── Layar penuh
  const closeDisplay = useCallback(() => setDisplay("inline"), []);
  useEffect(() => {
    if (display !== "full") return;
    fullHost.className = `${STAGE_BASE} ${STAGE_THEME[stRef.current.theme].cls}`;
    document.body.appendChild(fullHost);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    fsEntered.current = false;
    document.documentElement.requestFullscreen?.().then(() => { fsEntered.current = true; }).catch(() => { /* ditolak → tetap overlay */ });
    const onFs = () => { if (!document.fullscreenElement && fsEntered.current) { fsEntered.current = false; setDisplay("inline"); } };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setDisplay("inline"); };
    document.addEventListener("fullscreenchange", onFs);
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      document.removeEventListener("fullscreenchange", onFs);
      window.removeEventListener("keydown", onKey);
      fullHost.remove();
      if (document.fullscreenElement) { fsEntered.current = false; void document.exitFullscreen().catch(() => {}); }
    };
  }, [display, fullHost]);
  useEffect(() => { if (display === "full") fullHost.className = `${STAGE_BASE} ${theme.cls}`; }, [theme, display, fullHost]);

  // ── Popup
  useEffect(() => {
    if (!popupWin || !popupHost) return;
    popupHost.className = `flex min-h-[100dvh] items-center justify-center ${theme.cls}`;
    if (popupHost.parentElement !== popupWin.document.body) popupWin.document.body.appendChild(popupHost);
  }, [popupWin, popupHost, theme]);
  useEffect(() => {
    if (!popupWin) return;
    const gone = () => { setPopupWin(null); setDisplay((d) => (d === "popup" ? "inline" : d)); };
    popupWin.addEventListener("pagehide", gone);
    const id = window.setInterval(() => { if (popupWin.closed) gone(); }, 600);
    return () => { popupWin.removeEventListener("pagehide", gone); window.clearInterval(id); };
  }, [popupWin]);
  useEffect(() => () => { try { popupWin?.close(); } catch { /* abaikan */ } }, [popupWin]);
  useEffect(() => { if (display !== "popup" && popupWin) { try { popupWin.close(); } catch { /* abaikan */ } setPopupWin(null); } }, [display, popupWin]);

  const openWin = async (pip: boolean) => {
    unlockAudio();
    setMsg("");
    const w = await openPopup({ width: pip ? 420 : 460, height: pip ? 300 : 360, name: "gp-timer-popup", title: `${tr("Timer")} — Gamato Piranti`, pip });
    if (!w) { setMsg(tr("Jendela popup diblokir browser. Izinkan popup untuk situs ini lalu coba lagi.")); return; }
    setPopupWin(w);
    setDisplay("popup");
  };

  const ctx: TimerCtx = useMemo(() => ({
    settings: st, display, fullHost, popupHost, isLight: theme.light, ringing: alerts.length > 0, ring, dismiss, closeDisplay,
  }), [st, display, fullHost, popupHost, theme.light, alerts.length, ring, dismiss, closeDisplay]);

  const tabs: SettingsTabDef<Mode>[] = [
    { id: "countdown", label: tr("Hitung Mundur"), icon: <Hourglass className="h-4 w-4" /> },
    { id: "stopwatch", label: "Stopwatch", icon: <Flag className="h-4 w-4" /> },
    { id: "pomodoro", label: "Pomodoro", icon: <TimerIcon className="h-4 w-4" /> },
    { id: "interval", label: tr("Interval / HIIT"), icon: <Dumbbell className="h-4 w-4" /> },
    { id: "meeting", label: tr("Rapat & Presentasi"), icon: <Presentation className="h-4 w-4" /> },
    { id: "event", label: tr("Hitung Mundur Acara"), icon: <CalendarClock className="h-4 w-4" /> },
    { id: "chess", label: tr("Jam Catur"), icon: <Crown className="h-4 w-4" /> },
  ];
  // Hanya mode yang dibuka (atau yang punya timer/acara aktif tersimpan) yang dipasang — muat awal ringan. Setelah
  // sebuah mode pernah dibuka ia tetap terpasang (disembunyikan) sehingga timernya terus berdetak & berbunyi.
  const [visited, setVisited] = useState<Set<Mode>>(() => new Set<Mode>([st.tab, ...persistedActive()]));
  useEffect(() => { setVisited((o) => (o.has(st.tab) ? o : new Set(o).add(st.tab))); }, [st.tab]);
  const modes: { id: Mode; node: React.ReactNode }[] = [
    { id: "countdown", node: <CountdownMode /> }, { id: "stopwatch", node: <StopwatchMode /> }, { id: "pomodoro", node: <PomodoroMode /> },
    { id: "interval", node: <IntervalMode /> }, { id: "meeting", node: <MeetingMode /> }, { id: "event", node: <EventMode /> }, { id: "chess", node: <ChessMode /> },
  ];

  const testSound = () => { unlockAudio(); if (customUrl.current) { const a = new Audio(customUrl.current); a.volume = st.volume; void a.play().catch(() => {}); window.setTimeout(() => a.pause(), 4000); } else playAlarmOnce(st.alarm, st.volume); };
  const pickCustom = (f: File | undefined) => {
    if (!f) return;
    if (!f.type.startsWith("audio/")) { setMsg(tr("Pilih berkas audio (mp3, wav, ogg, …).")); return; }
    if (customUrl.current) URL.revokeObjectURL(customUrl.current);
    customUrl.current = URL.createObjectURL(f);
    setCustomName(f.name);
    setMsg("");
  };
  const clearCustom = () => { if (customUrl.current) URL.revokeObjectURL(customUrl.current); customUrl.current = null; setCustomName(""); };
  const toggleNotify = async (v: boolean) => {
    if (!v) { patch({ notify: false }); return; }
    if (!("Notification" in window)) { setMsg(tr("Browser ini tidak mendukung notifikasi.")); return; }
    const p = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
    if (p === "granted") { patch({ notify: true }); setMsg(""); } else { patch({ notify: false }); setMsg(tr("Izin notifikasi ditolak — aktifkan dari pengaturan situs di browser.")); }
  };

  const bar = (host: HTMLElement | null) => host && createPortal(
    <>
      <div className="fixed left-1/2 top-3 z-[125] flex max-w-[calc(100vw-7rem)] -translate-x-1/2 flex-wrap justify-center gap-1.5 rounded-full bg-black/35 p-1.5 backdrop-blur" role="tablist" aria-label={tr("Mode")}>
        {tabs.map((t) => (
          <button key={t.id} type="button" role="tab" aria-selected={st.tab === t.id} onClick={() => patch({ tab: t.id })} className={cn("inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold text-white transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white", st.tab === t.id ? "bg-indigo-600" : "hover:bg-white/15")}>{t.icon}<span className="hidden lg:inline">{t.label}</span></button>
        ))}
      </div>
      <div className="fixed right-3 top-3 z-[125] flex items-center gap-1.5 rounded-full bg-black/35 p-1.5 backdrop-blur">
        {(Object.keys(STAGE_THEME) as StageTheme[]).map((k) => (
          <button key={k} type="button" aria-label={tr("Tema tampilan: {0}", STAGE_THEME[k].name())} aria-pressed={st.theme === k} onClick={() => patch({ theme: k })} className={cn("h-6 w-6 rounded-full ring-2 transition focus-visible:outline-none focus-visible:ring-white", st.theme === k ? "ring-white" : "ring-transparent")} style={{ background: STAGE_THEME[k].swatch }} />
        ))}
        <button type="button" onClick={() => patch({ sound: !st.sound })} aria-pressed={st.sound} aria-label={st.sound ? tr("Matikan suara") : tr("Nyalakan suara")} className="rounded-full p-1.5 text-white hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white">{st.sound ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}</button>
        <button type="button" onClick={closeDisplay} aria-label={tr("Tutup layar penuh")} data-testid="full-close" className="rounded-full bg-white/90 p-1.5 text-slate-900 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"><X className="h-4 w-4" /></button>
      </div>
    </>,
    host,
  );

  return (
    <TimerContext.Provider value={ctx}>
      <div className="space-y-5">
        <Box>
          <div className="flex flex-wrap items-center gap-2">
            <Btn onClick={() => { unlockAudio(); setDisplay("full"); }} data-testid="open-full"><Maximize2 className="h-4 w-4" />{tr("Layar penuh")}</Btn>
            <Btn variant="secondary" onClick={() => void openWin(false)} data-testid="open-popup"><AppWindow className="h-4 w-4" />{tr("Jendela popup")}</Btn>
            {hasDocumentPip() && <Btn variant="secondary" onClick={() => void openWin(true)} data-testid="open-pip"><PictureInPicture2 className="h-4 w-4" />{tr("Mengambang (selalu di atas)")}</Btn>}
            <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} data-testid="timer-settings-toggle" className="ml-auto inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
              <Settings2 className="h-4 w-4" />{tr("Alarm & tampilan")}<ChevronDown className={cn("h-4 w-4 transition-transform", open && "rotate-180")} />
            </button>
          </div>
          {msg && <p role="alert" className="text-sm font-semibold text-amber-700 dark:text-amber-300">{msg}</p>}
          {open && (
            <div className="grid gap-5 border-t border-slate-100 pt-4 dark:border-slate-800 md:grid-cols-2 lg:grid-cols-3" data-testid="timer-settings">
              <div className="space-y-3">
                <GamatoCheckbox checked={st.sound} onChange={(v) => { if (v) unlockAudio(); patch({ sound: v }); }} label={tr("Bunyikan alarm")} />
                <Select id="tm-alarm" label={tr("Nada alarm")} value={st.alarm} onChange={(e) => patch({ alarm: e.target.value as AlarmKind })}>
                  {ALARM_KINDS.map((k) => <option key={k} value={k}>{ALARM_NAME[k]()}</option>)}
                </Select>
                <div>
                  <div className="mb-1 flex justify-between text-sm font-semibold text-slate-700 dark:text-slate-300"><span>{tr("Volume")}</span><span className="text-indigo-600 dark:text-indigo-300">{Math.round(st.volume * 100)}%</span></div>
                  <GamatoSlider min={0} max={100} value={Math.round(st.volume * 100)} onChange={(v) => patch({ volume: v / 100 })} aria-label={tr("Volume")} />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Btn variant="secondary" className="px-3 py-1.5 text-xs" onClick={testSound} data-testid="alarm-test"><Play className="h-3.5 w-3.5" />{tr("Coba bunyikan")}</Btn>
                  <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 focus-within:ring-2 focus-within:ring-indigo-500/40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
                    <Upload className="h-3.5 w-3.5" />{tr("Nada sendiri")}
                    <input type="file" accept="audio/*" className="sr-only" onChange={(e) => { pickCustom(e.target.files?.[0]); e.target.value = ""; }} />
                  </label>
                  {customName && <Btn variant="ghost" className="px-3 py-1.5 text-xs" onClick={clearCustom}><Trash2 className="h-3.5 w-3.5" />{tr("Hapus nada sendiri")}</Btn>}
                </div>
                {customName && <p className="truncate text-xs text-slate-600 dark:text-slate-300">{tr("Nada aktif: {0}", customName)}</p>}
                <NumField id="tm-loops" label={tr("Ulangi alarm (0 = sampai dimatikan)")} value={st.loops} min={0} max={60} suffix="×" onChange={(v) => patch({ loops: Math.floor(v) })} />
              </div>
              <div className="space-y-3">
                <GamatoCheckbox checked={st.notify} onChange={(v) => void toggleNotify(v)} label={tr("Notifikasi desktop saat selesai")} />
                <GamatoCheckbox checked={st.wake} onChange={(v) => patch({ wake: v })} label={tr("Jaga layar tetap menyala saat timer berjalan")} />
                <GamatoCheckbox checked={st.vibrate} onChange={(v) => patch({ vibrate: v })} label={tr("Getar saat selesai (ponsel)")} />
                <GamatoCheckbox checked={st.ms} onChange={(v) => patch({ ms: v })} label={tr("Tampilkan milidetik pada menit terakhir")} />
              </div>
              <div className="space-y-3">
                <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">{tr("Tema layar penuh & popup")}</p>
                <div className="flex flex-wrap gap-2">
                  {(Object.keys(STAGE_THEME) as StageTheme[]).map((k) => (
                    <button key={k} type="button" onClick={() => patch({ theme: k })} aria-pressed={st.theme === k} className={cn("inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40", st.theme === k ? "border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-200" : "border-slate-200 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800")}>
                      <span className="h-3.5 w-3.5 rounded-full ring-1 ring-black/20" style={{ background: STAGE_THEME[k].swatch }} />{STAGE_THEME[k].name()}
                    </button>
                  ))}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400">{tr("Alarm tetap tepat waktu walau tab di latar belakang. Pengaturan & timer tersimpan otomatis di perangkat ini.")}</p>
              </div>
            </div>
          )}
        </Box>

        <SettingsTabBar tabs={tabs} active={st.tab} onChange={(id) => patch({ tab: id })} />

        {modes.map((m) => visited.has(m.id) && (
          <div key={m.id} hidden={st.tab !== m.id}>
            <ModeActiveContext.Provider value={st.tab === m.id}>{m.node}</ModeActiveContext.Provider>
          </div>
        ))}
      </div>

      {display === "full" && bar(fullHost)}

      {alerts.length > 0 && createPortal(
        <div className="pointer-events-none fixed inset-x-0 top-4 z-[140] flex flex-col items-center gap-2 px-4" role="alert" data-testid="alarm-banner">
          {alerts.map((a) => (
            <div key={a.id} className="pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-2xl bg-red-600 p-4 text-white shadow-2xl ring-2 ring-white/40">
              <BellRing className="h-8 w-8 shrink-0 motion-safe:animate-bounce" aria-hidden="true" />
              <div className="min-w-0 flex-1"><p className="truncate text-base font-extrabold">{a.title}</p>{a.body && <p className="truncate text-sm opacity-90">{a.body}</p>}</div>
              <button type="button" onClick={dismiss} data-testid="alarm-banner-dismiss" className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-white px-3 py-2 text-sm font-bold text-red-700 hover:bg-red-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white"><AlarmClock className="h-4 w-4" />{tr("Matikan")}</button>
            </div>
          ))}
        </div>,
        document.body,
      )}
    </TimerContext.Provider>
  );
}
