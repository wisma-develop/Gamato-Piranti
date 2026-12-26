// Suara untuk alat Timer & Roda/Undian — disintesis dengan Web Audio (tanpa berkas audio, tanpa unduhan).
// Browser menuntut AudioContext dibuat/dilanjutkan dari gestur pengguna → panggil `unlockAudio()` di klik tombol.

let ctx: AudioContext | null = null;

export function getAudioCtx(): AudioContext | null {
  if (ctx) return ctx;
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AC) return null;
  try { ctx = new AC(); } catch { ctx = null; }
  return ctx;
}

/** Panggil dari handler klik/tekan (gestur pengguna) agar suara boleh diputar kemudian (alarm, tik roda, dll.). */
export function unlockAudio(): void {
  const c = getAudioCtx();
  if (c && c.state === "suspended") void c.resume().catch(() => {});
}

export type AlarmKind = "bell" | "digital" | "chime" | "siren" | "gong" | "fanfare";
export const ALARM_KINDS: readonly AlarmKind[] = ["bell", "digital", "chime", "siren", "gong", "fanfare"] as const;

interface Note { f: number; t: number; d: number; type?: OscillatorType; g?: number; f2?: number }

function playNotes(notes: Note[], volume: number): number {
  const c = getAudioCtx();
  if (!c) return 0;
  if (c.state === "suspended") void c.resume().catch(() => {});
  const t0 = c.currentTime + 0.02;
  let end = 0;
  const master = c.createGain();
  master.gain.value = Math.max(0, Math.min(1, volume));
  master.connect(c.destination);
  for (const n of notes) {
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = n.type ?? "sine";
    osc.frequency.setValueAtTime(n.f, t0 + n.t);
    if (n.f2) osc.frequency.linearRampToValueAtTime(n.f2, t0 + n.t + n.d);
    const peak = (n.g ?? 0.5);
    g.gain.setValueAtTime(0.0001, t0 + n.t);
    g.gain.exponentialRampToValueAtTime(peak, t0 + n.t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + n.t + n.d);
    osc.connect(g); g.connect(master);
    osc.start(t0 + n.t);
    osc.stop(t0 + n.t + n.d + 0.05);
    end = Math.max(end, n.t + n.d + 0.05);
  }
  return end * 1000;
}

const PATTERNS: Record<AlarmKind, () => Note[]> = {
  bell: () => [0, 0.7].flatMap((t) => [
    { f: 880, t, d: 1.1, g: 0.5 }, { f: 1760, t, d: 0.7, g: 0.18 }, { f: 2637, t, d: 0.4, g: 0.08 },
  ]),
  digital: () => Array.from({ length: 4 }, (_, i) => ({ f: 1000, t: i * 0.2, d: 0.1, type: "square" as const, g: 0.22 })),
  chime: () => [523.25, 659.25, 783.99, 1046.5].map((f, i) => ({ f, t: i * 0.22, d: 0.7, type: "triangle" as const, g: 0.45 })),
  siren: () => [{ f: 620, f2: 1000, t: 0, d: 0.5, type: "sawtooth" as const, g: 0.22 }, { f: 1000, f2: 620, t: 0.5, d: 0.5, type: "sawtooth" as const, g: 0.22 }],
  gong: () => [{ f: 196, t: 0, d: 2.2, g: 0.6 }, { f: 392.5, t: 0, d: 1.6, g: 0.25 }, { f: 587, t: 0, d: 1, g: 0.1 }],
  fanfare: () => [392, 523.25, 659.25, 783.99].map((f, i) => ({ f, t: i * 0.14, d: i === 3 ? 0.8 : 0.22, type: "triangle" as const, g: 0.45 }))
    .concat([{ f: 1046.5, t: 0.56, d: 0.8, type: "triangle" as const, g: 0.25 }]),
};

/** Putar satu siklus alarm. Mengembalikan durasi (ms). */
export function playAlarmOnce(kind: AlarmKind, volume: number): number {
  return playNotes(PATTERNS[kind](), volume);
}

export interface AlarmHandle { stop: () => void }

/** Ulangi alarm sampai `stop()` dipanggil (atau `maxLoops` tercapai). `customUrl` = berkas suara pengguna. */
export function startAlarmLoop(kind: AlarmKind, volume: number, opts: { customUrl?: string | null; maxLoops?: number; onDone?: () => void } = {}): AlarmHandle {
  let stopped = false;
  let timer = 0;
  let audio: HTMLAudioElement | null = null;
  const finish = () => { if (stopped) return; stopped = true; window.clearTimeout(timer); audio?.pause(); audio = null; opts.onDone?.(); };
  const runSynth = () => {
    let loops = 0;
    const run = () => {
      if (stopped) return;
      const dur = playAlarmOnce(kind, volume);
      loops++;
      if (opts.maxLoops && loops >= opts.maxLoops) { timer = window.setTimeout(finish, dur + 50); return; }
      timer = window.setTimeout(run, Math.max(500, dur + 450));
    };
    run();
  };
  if (opts.customUrl) {
    const a = new Audio(opts.customUrl);
    audio = a;
    a.volume = Math.max(0, Math.min(1, volume));
    let loops = 0;
    a.addEventListener("ended", () => {
      loops++;
      if (stopped) return;
      if (opts.maxLoops && loops >= opts.maxLoops) finish();
      else void a.play().catch(() => {});
    });
    // Berkas rusak / tidak didukung / diblokir → jatuh ke nada bawaan agar alarm tetap berbunyi.
    a.addEventListener("error", () => { if (!stopped && audio === a) { audio = null; runSynth(); } });
    void a.play().catch(() => { if (!stopped && audio === a) { audio = null; runSynth(); } });
  } else {
    runSynth();
  }
  return { stop: () => { stopped = true; window.clearTimeout(timer); audio?.pause(); audio = null; } };
}

export function beep(freq = 880, ms = 120, volume = 0.4, type: OscillatorType = "sine"): void {
  playNotes([{ f: freq, t: 0, d: ms / 1000, type, g: 0.5 }], volume);
}

/** Klik pendek untuk roda berputar. */
export function tick(volume = 0.4): void {
  playNotes([{ f: 1400, t: 0, d: 0.03, type: "triangle", g: 0.6 }], volume);
}

export function fanfare(volume = 0.5): void { playAlarmOnce("fanfare", volume); }

/** Kilau untuk gacha: makin langka makin panjang/tinggi. */
export function sparkle(level: 0 | 1 | 2 | 3, volume = 0.5): void {
  const base = [523.25, 587.33, 659.25, 783.99][level];
  const n = 2 + level * 2;
  const notes: Note[] = Array.from({ length: n }, (_, i) => ({ f: base * Math.pow(1.122, i * (level >= 2 ? 2 : 1)), t: i * 0.08, d: 0.25 + level * 0.1, type: "triangle", g: 0.4 }));
  playNotes(notes, volume);
}

export function speak(text: string, lang: string): void {
  try {
    if (!("speechSynthesis" in window)) return;
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang;
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(u);
  } catch { /* tidak didukung */ }
}
