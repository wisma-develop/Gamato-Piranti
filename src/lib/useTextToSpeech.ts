import { useEffect, useRef, useState } from "react";

export interface SpeakOptions {
  voiceURI?: string;
  rate?: number;
  pitch?: number;
  volume?: number;
  /** Fired when the utterance finishes speaking normally. */
  onEnd?: () => void;
  /** Fired if the utterance is interrupted or fails. */
  onError?: (event: SpeechSynthesisErrorEvent) => void;
}

/**
 * Memotong teks menjadi potongan ≤ max karakter di batas kalimat / koma / spasi.
 * Chrome sering berhenti membaca tiba-tiba setelah ±15 detik pada teks panjang (terutama suara jaringan);
 * memecah per kalimat dan memutarnya berurutan menghindari bug itu dan memberi progres yang nyata.
 */
export function splitSpeechText(text: string, max = 180): string[] {
  const out: string[] = [];
  const sentences = text.replace(/\r/g, "").split(/(?<=[.!?…。！？])\s+|\n+/u).map((x) => x.trim()).filter(Boolean);
  for (const sen of sentences) {
    let rest = sen;
    while (rest.length > max) {
      let cut = rest.lastIndexOf(", ", max);
      if (cut < max * 0.4) cut = rest.lastIndexOf(" ", max);
      if (cut < max * 0.3) cut = max;
      out.push(rest.slice(0, cut + 1).trim());
      rest = rest.slice(cut + 1).trim();
    }
    if (rest) out.push(rest);
  }
  return out;
}

/**
 * Thin React wrapper around the browser's native SpeechSynthesis API.
 * Playback happens through the device speakers — the Web Speech API itself
 * never exposes the synthesized audio as a capturable stream. To offer a
 * downloadable file, AudioTextToSpeech additionally supports recording the
 * *tab's own audio output* while an utterance plays (via getDisplayMedia +
 * MediaRecorder) and re-encoding it to .wav — see recordSpeechToWav there.
 */
export function useTextToSpeech() {
  const supported = typeof window !== "undefined" && "speechSynthesis" in window;
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const utterRef = useRef<SpeechSynthesisUtterance | null>(null);
  const sessionRef = useRef(0);
  const [progress, setProgress] = useState<{ index: number; total: number } | null>(null);

  useEffect(() => {
    if (!supported) return;
    const loadVoices = () => setVoices(window.speechSynthesis.getVoices());
    loadVoices();
    window.speechSynthesis.onvoiceschanged = loadVoices;
    return () => {
      window.speechSynthesis.cancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supported]);

  const speak = (text: string, opts: SpeakOptions = {}) => {
    if (!supported || !text.trim()) return;
    const session = ++sessionRef.current;
    window.speechSynthesis.cancel();
    const chunks = splitSpeechText(text);
    if (!chunks.length) return;
    const voice = voices.find((v) => v.voiceURI === opts.voiceURI);
    let failed = false;
    chunks.forEach((chunk, i) => {
      const utter = new SpeechSynthesisUtterance(chunk);
      if (voice) { utter.voice = voice; utter.lang = voice.lang; }
      utter.rate = opts.rate ?? 1;
      utter.pitch = opts.pitch ?? 1;
      utter.volume = opts.volume ?? 1;
      utter.onstart = () => {
        if (session !== sessionRef.current) return;
        setIsSpeaking(true);
        setIsPaused(false);
        setProgress({ index: i, total: chunks.length });
      };
      utter.onend = () => {
        if (session !== sessionRef.current || failed) return;
        if (i === chunks.length - 1) {
          setIsSpeaking(false);
          setIsPaused(false);
          setProgress(null);
          opts.onEnd?.();
        }
      };
      utter.onerror = (event) => {
        if (session !== sessionRef.current || failed) return;
        failed = true;
        setIsSpeaking(false);
        setIsPaused(false);
        setProgress(null);
        opts.onError?.(event);
      };
      if (i === 0) utterRef.current = utter;
      window.speechSynthesis.speak(utter);
    });
  };

  const pause = () => {
    if (!supported) return;
    window.speechSynthesis.pause();
    setIsPaused(true);
  };
  const resume = () => {
    if (!supported) return;
    window.speechSynthesis.resume();
    setIsPaused(false);
  };
  const stop = () => {
    if (!supported) return;
    sessionRef.current++;
    window.speechSynthesis.cancel();
    setProgress(null);
    setIsSpeaking(false);
    setIsPaused(false);
  };

  return { supported, voices, isSpeaking, isPaused, progress, speak, pause, resume, stop };
}
