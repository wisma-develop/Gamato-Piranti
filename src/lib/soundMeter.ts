// DSP ringan untuk Pengukur Kekuatan Suara: FFT radix-2, bobot-A (IEC 61672), nama nada, kategori kebisingan.

export class Fft {
  readonly n: number;
  private cos: Float32Array;
  private sin: Float32Array;
  private rev: Uint32Array;
  readonly window: Float32Array;
  /** Σ w² — untuk koreksi daya jendela (Parseval) */
  readonly winPower: number;
  re: Float32Array;
  im: Float32Array;

  constructor(n: number) {
    if ((n & (n - 1)) !== 0) throw new Error("FFT size harus pangkat 2");
    this.n = n;
    this.cos = new Float32Array(n / 2);
    this.sin = new Float32Array(n / 2);
    for (let i = 0; i < n / 2; i++) { this.cos[i] = Math.cos((2 * Math.PI * i) / n); this.sin[i] = Math.sin((2 * Math.PI * i) / n); }
    this.rev = new Uint32Array(n);
    const bits = Math.log2(n);
    for (let i = 0; i < n; i++) { let r = 0; for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b); this.rev[i] = r; }
    this.window = new Float32Array(n);
    let wp = 0;
    for (let i = 0; i < n; i++) { const w = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1)); this.window[i] = w; wp += w * w; }
    this.winPower = wp;
    this.re = new Float32Array(n);
    this.im = new Float32Array(n);
  }

  /** Mengisi re/im dengan sinyal berjendela lalu FFT di tempat. */
  forward(x: Float32Array) {
    const n = this.n;
    for (let i = 0; i < n; i++) { this.re[this.rev[i]] = x[i] * this.window[i]; this.im[this.rev[i]] = 0; }
    for (let size = 2; size <= n; size <<= 1) {
      const half = size >> 1;
      const step = n / size;
      for (let i = 0; i < n; i += size) {
        for (let j = 0, k = 0; j < half; j++, k += step) {
          const a = i + j;
          const b = a + half;
          const tr_ = this.re[b] * this.cos[k] + this.im[b] * this.sin[k];
          const ti = -this.re[b] * this.sin[k] + this.im[b] * this.cos[k];
          this.re[b] = this.re[a] - tr_;
          this.im[b] = this.im[a] - ti;
          this.re[a] += tr_;
          this.im[a] += ti;
        }
      }
    }
  }
}

/** Respons bobot-A dalam skala daya (A(f)²), ternormalisasi 0 dB pada 1 kHz. */
export function aWeightPower(f: number): number {
  if (f <= 0) return 0;
  const f2 = f * f;
  const c1 = 20.598997 ** 2, c2 = 107.65265 ** 2, c3 = 737.86223 ** 2, c4 = 12194.217 ** 2;
  const ra = (c4 * f2 * f2) / ((f2 + c1) * Math.sqrt((f2 + c2) * (f2 + c3)) * (f2 + c4));
  const a1000 = 1.2588966; // 10^(2.0/20) → normalisasi pada 1 kHz
  const a = ra * a1000;
  return a * a;
}

export interface FrameAnalysis {
  /** mean-square (daya) berbobot-Z dan berbobot-A, skala penuh = 1.0 untuk sinus amplitudo √2·... (relatif dBFS RMS) */
  msZ: number;
  msA: number;
  /** dBFS puncak sampel */
  peakDb: number;
  /** frekuensi dominan (Hz) atau 0 */
  domHz: number;
}

/** Menghitung daya Z/A dari satu blok sampel (panjang = fft.n) + spektrum magnitudo (dB) pada `spec`. */
export function analyzeBlock(fft: Fft, x: Float32Array, sampleRate: number, aw: Float32Array, spec: Float32Array): FrameAnalysis {
  const n = fft.n;
  let peak = 0;
  for (let i = 0; i < n; i++) { const v = Math.abs(x[i]); if (v > peak) peak = v; }
  fft.forward(x);
  let sumZ = 0;
  let sumA = 0;
  let maxMag = 0;
  let maxK = 0;
  const half = n / 2;
  const norm = 1 / (n * fft.winPower);
  for (let k = 0; k <= half; k++) {
    const p = fft.re[k] * fft.re[k] + fft.im[k] * fft.im[k];
    const wgt = k === 0 || k === half ? 1 : 2; // spektrum sisi-ganda
    sumZ += wgt * p;
    sumA += wgt * p * aw[k];
    spec[k] = p;
    if (k >= 2 && p > maxMag) { maxMag = p; maxK = k; }
  }
  let domHz = 0;
  if (maxK > 1 && maxK < half) {
    const a = Math.log(spec[maxK - 1] + 1e-20), b = Math.log(spec[maxK] + 1e-20), c = Math.log(spec[maxK + 1] + 1e-20);
    const d = a - 2 * b + c;
    const off = d !== 0 ? (0.5 * (a - c)) / d : 0;
    domHz = ((maxK + off) * sampleRate) / n;
  }
  return { msZ: sumZ * norm, msA: sumA * norm, peakDb: peak > 0 ? 20 * Math.log10(peak) : -120, domHz };
}

export function makeAWeights(n: number, sampleRate: number): Float32Array {
  const w = new Float32Array(n / 2 + 1);
  for (let k = 0; k <= n / 2; k++) w[k] = aWeightPower((k * sampleRate) / n);
  return w;
}

const NOTES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
export function noteName(hz: number): string {
  if (!(hz > 20)) return "—";
  const midi = Math.round(69 + 12 * Math.log2(hz / 440));
  const cents = Math.round(1200 * Math.log2(hz / (440 * 2 ** ((midi - 69) / 12))));
  return `${NOTES[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}${cents >= 0 ? "+" : ""}${cents}¢`;
}

export const msToDb = (ms: number) => (ms > 1e-14 ? 10 * Math.log10(ms) : -140);

export interface NoiseBand {
  max: number;
  label: string;
  example: string;
  color: string;
  tone: string;
}

/** Kategori kebisingan (dB, berbobot-A, setelah kalibrasi). */
export const NOISE_BANDS: NoiseBand[] = [
  { max: 30, label: "Sangat hening", example: "Studio / kamar tidur malam hari", color: "#10b981", tone: "text-emerald-600 dark:text-emerald-400" },
  { max: 45, label: "Tenang", example: "Perpustakaan, ruang kerja sepi", color: "#34d399", tone: "text-emerald-600 dark:text-emerald-400" },
  { max: 60, label: "Normal", example: "Percakapan biasa, kantor", color: "#a3e635", tone: "text-lime-600 dark:text-lime-400" },
  { max: 75, label: "Ramai", example: "Restoran, jalan raya dari trotoar", color: "#fbbf24", tone: "text-amber-600 dark:text-amber-400" },
  { max: 85, label: "Keras", example: "Lalu lintas padat, pabrik ringan", color: "#fb923c", tone: "text-orange-600 dark:text-orange-400" },
  { max: 100, label: "Sangat keras", example: "Konser, mesin berat — batasi paparan", color: "#ef4444", tone: "text-red-600 dark:text-red-400" },
  { max: 999, label: "Berbahaya", example: "Risiko kerusakan pendengaran cepat", color: "#b91c1c", tone: "text-red-700 dark:text-red-400" },
];

export const bandFor = (db: number): NoiseBand => NOISE_BANDS.find((b) => db < b.max) ?? NOISE_BANDS[NOISE_BANDS.length - 1];

/**
 * Batas paparan harian aman (NIOSH: 85 dBA = 8 jam, tiap +3 dB waktu dibagi dua). Mengembalikan jam.
 */
export function safeHours(dbA: number): number {
  if (!(dbA > 0)) return Infinity;
  return 8 / 2 ** ((dbA - 85) / 3);
}
