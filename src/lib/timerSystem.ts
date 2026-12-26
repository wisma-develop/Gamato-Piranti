// Fasilitas sistem untuk alat Timer: judul tab (sisa waktu terlihat saat tab lain aktif) dan Screen Wake Lock
// (layar tidak mati selama ada timer berjalan). Sengaja berupa modul biasa (bukan state React) agar detak tiap
// detik tidak memicu render ulang seluruh alat.

const titles = new Map<string, string>();
let baseTitle: string | null = null;

function applyTitle(): void {
  if (typeof document === "undefined") return;
  const first = titles.values().next().value as string | undefined;
  if (first) {
    if (baseTitle === null) baseTitle = document.title;
    document.title = `${first} · ${baseTitle}`;
  } else if (baseTitle !== null) {
    document.title = baseTitle;
    baseTitle = null;
  }
}

/** Setel/hapus (null) teks judul tab milik satu mode. */
export function setTabTitle(id: string, text: string | null): void {
  if (text) { if (titles.get(id) === text) return; titles.set(id, text); }
  else if (!titles.delete(id)) return;
  applyTitle();
}

let wakeEnabled = false;
const running = new Set<string>();
let lock: WakeLockSentinel | null = null;

async function syncWake(): Promise<void> {
  if (typeof document === "undefined" || !("wakeLock" in navigator)) return;
  const want = wakeEnabled && running.size > 0 && document.visibilityState === "visible";
  if (want && !lock) {
    try {
      const l = await navigator.wakeLock.request("screen");
      lock = l;
      l.addEventListener("release", () => { if (lock === l) lock = null; });
    } catch { /* ditolak (mis. baterai hemat) */ }
  } else if (!want && lock) {
    const l = lock; lock = null;
    void l.release().catch(() => {});
  }
}
if (typeof document !== "undefined") document.addEventListener("visibilitychange", () => { void syncWake(); });

export function setWakeEnabled(v: boolean): void { wakeEnabled = v; void syncWake(); }
export function setModeRunning(id: string, v: boolean): void {
  if (v) running.add(id); else running.delete(id);
  void syncWake();
}

/** Format jam: 1:02:03 / 02:03 (+ .cc bila `ms`). `ceil` dipakai hitung mundur agar 00:00 hanya saat selesai. */
export function fmtClock(msTotal: number, opts: { ms?: boolean; ceil?: boolean; forceHours?: boolean } = {}): string {
  const neg = msTotal < 0;
  let v = Math.abs(msTotal);
  v = opts.ceil && !opts.ms ? Math.ceil(v / 1000) * 1000 : v;
  const totalSec = Math.floor(v / 1000);
  const cs = Math.floor((v % 1000) / 10);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  const p2 = (n: number) => String(n).padStart(2, "0");
  const base = h > 0 || opts.forceHours ? `${h}:${p2(m)}:${p2(s)}` : `${p2(m)}:${p2(s)}`;
  return (neg ? "−" : "") + base + (opts.ms ? `.${p2(cs)}` : "");
}
