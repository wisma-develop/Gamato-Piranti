import React, { useEffect, useMemo, useRef, useState } from "react";
import { Mic, MicOff, Copy, Download, RefreshCw, Languages } from "lucide-react";
import { cn } from "@/utils/cn";
import { downloadBlob } from "@/lib/file";
import { Select, Textarea, Btn } from "@/components/ui/primitives";
import { GamatoCheckbox } from "@/components/ui/GamatoCheckbox";
import { ToolInfoPanel } from "@/components/ui/ToolInfoPanel";
import { GamatoInlineAlert } from "@/components/ui/GamatoInlineAlert";
import { copyText as gamatoCopyText, describePermissionError, queryPermission, type PermFailure } from "@/lib/permissions";
import { GamatoPermissionNotice } from "@/components/ui/GamatoPermissionNotice";
import { tr } from "@/i18n";

const LANGUAGES: { id: string; label: string }[] = [
  { id: "id-ID", label: tr("Bahasa Indonesia") },
  { id: "en-US", label: tr("English (US)") },
  { id: "en-GB", label: tr("English (UK)") },
  { id: "en-AU", label: "English (AU)" },
  { id: "ms-MY", label: "Bahasa Melayu" },
  { id: "jv-ID", label: "Basa Jawa" },
  { id: "su-ID", label: "Basa Sunda" },
  { id: "es-ES", label: "Español" },
  { id: "fr-FR", label: "Français" },
  { id: "de-DE", label: "Deutsch" },
  { id: "it-IT", label: "Italiano" },
  { id: "pt-BR", label: "Português (Brasil)" },
  { id: "nl-NL", label: "Nederlands" },
  { id: "ru-RU", label: "Русский" },
  { id: "tr-TR", label: "Türkçe" },
  { id: "ar-SA", label: "العربية" },
  { id: "hi-IN", label: "हिन्दी" },
  { id: "th-TH", label: "ไทย" },
  { id: "vi-VN", label: "Tiếng Việt" },
  { id: "ja-JP", label: "日本語" },
  { id: "ko-KR", label: "한국어" },
  { id: "zh-CN", label: "中文 (简体)" },
  { id: "zh-TW", label: "中文 (繁體)" },
];

/** Perintah suara → simbol. Urutan penting: frasa terpanjang lebih dulu. */
const COMMANDS: Record<"id" | "en", [string, string][]> = {
  id: [
    ["paragraf baru", "\n\n"], ["baris baru", "\n"], ["titik koma", ";"], ["titik dua", ":"], ["tanda tanya", "?"], ["tanda seru", "!"],
    ["buka kurung", "("], ["tutup kurung", ")"], ["tanda kutip", "\""], ["titik", "."], ["koma", ","],
  ],
  en: [
    ["new paragraph", "\n\n"], ["new line", "\n"], ["question mark", "?"], ["exclamation mark", "!"], ["exclamation point", "!"], ["semicolon", ";"], ["colon", ":"],
    ["open parenthesis", "("], ["close parenthesis", ")"], ["period", "."], ["full stop", "."], ["comma", ","],
  ],
};

export function applyVoiceCommands(text: string, locale: string): string {
  const set = locale.startsWith("id") || locale.startsWith("ms") || locale.startsWith("jv") || locale.startsWith("su") ? COMMANDS.id : locale.startsWith("en") ? COMMANDS.en : null;
  if (!set) return text;
  let out = text;
  for (const [phrase, sym] of set) {
    const eatAfter = sym === "\n" || sym === "\n\n" || sym === "(" || sym === "\"";
    const re = new RegExp(`\\s*(?<![\\p{L}\\p{N}])${phrase.replace(/ /g, "\\s+")}(?![\\p{L}\\p{N}])${eatAfter ? "\\s*" : ""}`, "giu");
    out = out.replace(re, sym);
  }
  return out;
}

function appendChunk(prev: string, chunkIn: string, o: { capitalize: boolean; stamp?: string }): string {
  let chunk = chunkIn.trim();
  if (!chunk) return prev;
  const startsNewSentence = !prev || /[.!?]\s*$|\n\s*$/.test(prev);
  if (o.capitalize) {
    if (startsNewSentence) chunk = chunk.charAt(0).toLocaleUpperCase() + chunk.slice(1);
    chunk = chunk.replace(/([.!?]\s+|\n\s*)(\p{L})/gu, (_m, a: string, b: string) => a + b.toLocaleUpperCase());
  }
  if (o.stamp) chunk = `${o.stamp} ${chunk}`;
  if (!prev) return chunk;
  if (/^[.,;:!?)\n]/.test(chunk) || /\n$|\($/.test(prev)) return prev + chunk;
  if (o.stamp) return `${prev}\n${chunk}`;
  return `${prev} ${chunk}`;
}

const mmss = (s: number) => `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export const AudioSpeechToText: React.FC = () => {
  const [lang, setLang] = useState(() => {
    try { return localStorage.getItem("gamato.stt.lang") || "id-ID"; } catch { return "id-ID"; }
  });
  const [transcript, setTranscript] = useState("");
  const [interim, setInterim] = useState("");
  const [isListening, setIsListening] = useState(false);
  const [info, setInfo] = useState<{ msg: string; tone: "warning" | "success" | "info" } | null>(null);
  const [permFail, setPermFail] = useState<PermFailure | null>(null);
  const [commands, setCommands] = useState(false);
  const [capitalize, setCapitalize] = useState(true);
  const [stamps, setStamps] = useState(false);
  const recognitionRef = useRef<any>(null);
  const wantRef = useRef(false);
  const startedAt = useRef(0);
  const failRef = useRef(0);
  const optsRef = useRef({ commands, capitalize, stamps, lang });
  optsRef.current = { commands, capitalize, stamps, lang };

  const SpeechRecognitionCtor = typeof window !== "undefined" ? (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition : null;
  const supported = !!SpeechRecognitionCtor;

  useEffect(() => () => { wantRef.current = false; try { recognitionRef.current?.abort?.(); } catch { /* abaikan */ } }, []);
  useEffect(() => { try { localStorage.setItem("gamato.stt.lang", lang); } catch { /* abaikan */ } }, [lang]);

  const begin = () => {
    if (!SpeechRecognitionCtor) return;
    const recognition = new SpeechRecognitionCtor();
    recognition.lang = optsRef.current.lang;
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;

    recognition.onresult = (event: any) => {
      failRef.current = 0;
      let finalChunk = "";
      let interimChunk = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const res = event.results[i];
        if (res.isFinal) finalChunk += res[0].transcript;
        else interimChunk += res[0].transcript;
      }
      if (finalChunk) {
        const o = optsRef.current;
        const text = o.commands ? applyVoiceCommands(finalChunk, o.lang) : finalChunk;
        const stamp = o.stamps ? `[${mmss((Date.now() - startedAt.current) / 1000)}]` : undefined;
        setTranscript((prev) => appendChunk(prev, text, { capitalize: o.capitalize, stamp }));
      }
      setInterim(interimChunk);
    };
    recognition.onerror = async (e: any) => {
      const code: string = e?.error || "";
      if (code === "aborted" || code === "no-speech") return; // Chrome menutup sendiri saat hening → onend memulai ulang
      wantRef.current = false;
      setIsListening(false);
      if (code === "not-allowed" || code === "service-not-allowed") {
        const prior = await queryPermission("microphone");
        setPermFail(describePermissionError("microphone", { name: "NotAllowedError" }, prior));
      } else if (code === "audio-capture") {
        setPermFail(describePermissionError("microphone", { name: "NotFoundError" }));
      } else if (code === "network") {
        setInfo({ msg: tr("Pengenalan suara memakai layanan bawaan browser dan butuh koneksi internet. Periksa koneksi lalu coba lagi."), tone: "warning" });
      } else if (code === "language-not-supported") {
        setInfo({ msg: tr("Bahasa ini belum didukung oleh browsermu. Pilih bahasa lain."), tone: "warning" });
      } else {
        setInfo({ msg: tr("Terjadi kendala: {0}. Coba lagi.", code || tr("tidak diketahui")), tone: "warning" });
      }
    };
    recognition.onend = () => {
      setInterim("");
      if (wantRef.current) {
        // Chrome menghentikan sesi setelah hening / ±60 detik → sambung otomatis selama pengguna belum menekan berhenti
        if (++failRef.current > 6) {
          wantRef.current = false;
          setIsListening(false);
          setInfo({ msg: tr("Pendengaran terhenti berulang kali. Periksa mikrofon lalu mulai lagi."), tone: "warning" });
          return;
        }
        setTimeout(() => { if (wantRef.current) { try { begin(); } catch { wantRef.current = false; setIsListening(false); } } }, 200);
      } else setIsListening(false);
    };
    recognitionRef.current = recognition;
    recognition.start();
  };

  const start = () => {
    if (!SpeechRecognitionCtor) return;
    setInfo(null);
    setPermFail(null);
    failRef.current = 0;
    wantRef.current = true;
    startedAt.current = Date.now();
    try {
      begin();
      setIsListening(true);
    } catch {
      wantRef.current = false;
      setInfo({ msg: tr("Pengenalan suara tidak bisa dimulai. Tunggu sebentar lalu coba lagi."), tone: "warning" });
    }
  };

  const stop = () => {
    wantRef.current = false;
    try { recognitionRef.current?.stop(); } catch { /* abaikan */ }
    setIsListening(false);
  };

  const stats = useMemo(() => ({ words: (transcript.match(/\S+/g) || []).length, chars: transcript.length }), [transcript]);

  const copyText = async () => {
    setInfo((await gamatoCopyText(transcript)) ? { msg: tr("Teks disalin ke clipboard."), tone: "success" } : { msg: tr("Gagal menyalin teks."), tone: "warning" });
  };
  const base = "gamato-speech-to-text";
  const downloadTxt = () => transcript && downloadBlob(new Blob([transcript], { type: "text/plain;charset=utf-8" }), `${base}.txt`);
  const downloadMd = () => transcript && downloadBlob(new Blob([`# ${tr("Transkrip Ucapan")}\n\n${transcript.replace(/\n/g, "  \n")}\n`], { type: "text/markdown;charset=utf-8" }), `${base}.md`);
  const downloadDocx = async () => {
    if (!transcript) return;
    const { Document, Packer, Paragraph, TextRun, HeadingLevel } = await import("docx");
    const paras = transcript.split(/\n/).map((l) => new Paragraph({ spacing: { after: 120 }, children: [new TextRun({ text: l, size: 24 })] }));
    const doc = new Document({ sections: [{ children: [new Paragraph({ heading: HeadingLevel.HEADING_1, children: [new TextRun(tr("Transkrip Ucapan"))] }), ...paras] }] });
    downloadBlob(await Packer.toBlob(doc), `${base}.docx`);
  };

  if (!supported) {
    return (
      <div className="max-w-xl mx-auto bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded-2xl p-6 text-center space-y-2">
        <MicOff className="w-8 h-8 mx-auto text-amber-500" />
        <p className="font-bold text-amber-700 dark:text-amber-400">{tr("Browser ini belum mendukung Speech to Text")}</p>
        <p className="text-sm text-amber-600 dark:text-amber-400">{tr("Fitur ini menggunakan Web Speech API bawaan browser. Coba buka dengan Google Chrome atau Microsoft Edge terbaru.")}</p>
      </div>
    );
  }

  const cmdHint = lang.startsWith("en") ? '"period", "comma", "new line"' : lang.startsWith("id") || lang.startsWith("ms") || lang.startsWith("jv") || lang.startsWith("su") ? '"titik", "koma", "baris baru"' : "";

  return (
    <div className="grid lg:grid-cols-[1fr_320px] gap-6 items-start" data-testid="stt-root">
      <div className="space-y-5 min-w-0">
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 p-6 shadow-sm flex flex-col items-center gap-4">
          <button
            type="button"
            onClick={isListening ? stop : start}
            aria-label={isListening ? tr("Hentikan perekaman") : tr("Mulai merekam")}
            aria-pressed={isListening}
            data-testid="stt-toggle"
            className={cn("w-24 h-24 rounded-full flex items-center justify-center transition-all shadow-lg", isListening ? "bg-red-500 hover:bg-red-600 animate-pulse" : "bg-indigo-600 hover:bg-indigo-700")}
          >
            {isListening ? <MicOff className="w-9 h-9 text-white" /> : <Mic className="w-9 h-9 text-white" />}
          </button>
          <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">{isListening ? tr("Mendengarkan… klik untuk berhenti") : tr("Klik mikrofon untuk mulai bicara")}</p>
          <div className="w-full max-w-xs">
            <Select label={tr("Bahasa")} value={lang} onChange={(e) => setLang(e.target.value)} disabled={isListening} data-testid="stt-lang">
              {LANGUAGES.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
            </Select>
          </div>
          <div className="w-full grid sm:grid-cols-3 gap-x-4 gap-y-2 border-t border-slate-100 dark:border-slate-800 pt-4">
            <GamatoCheckbox checked={capitalize} onChange={setCapitalize} label={tr("Huruf kapital otomatis")} testId="stt-cap" />
            <GamatoCheckbox checked={stamps} onChange={setStamps} label={tr("Sisipkan waktu [mm:ss]")} testId="stt-stamp" />
            <GamatoCheckbox checked={commands} onChange={setCommands} label={tr("Perintah suara tanda baca")} testId="stt-cmd" />
          </div>
          {commands && cmdHint && <p className="text-xs text-slate-500 dark:text-slate-400 -mt-1 self-start">{tr("Ucapkan")} {cmdHint} {tr("untuk menyisipkan tanda baca / baris baru.")}</p>}
          {commands && !cmdHint && <p className="text-xs text-amber-600 dark:text-amber-400 -mt-1 self-start">{tr("Perintah suara belum tersedia untuk bahasa ini.")}</p>}
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 p-5 shadow-sm space-y-3">
          <div className="flex items-center justify-between gap-3">
            <p className="text-xs font-bold uppercase tracking-widest text-slate-400 dark:text-slate-500">{tr("Hasil Transkrip")}</p>
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums" data-testid="stt-stats">{tr("{0} kata · {1} karakter", stats.words, stats.chars)}</span>
            <button type="button" onClick={() => { setTranscript(""); setInterim(""); }} disabled={!transcript} className="text-xs text-red-600 font-semibold flex items-center gap-1 disabled:opacity-40" data-testid="stt-clear">
              <RefreshCw className="w-3.5 h-3.5" /> {tr("Bersihkan")}
            </button>
          </div>
          <Textarea rows={10} value={transcript} onChange={(e) => setTranscript(e.target.value)} placeholder={tr("Teks hasil ucapan akan muncul di sini…")} data-testid="stt-text" />
          <p className={cn("text-sm italic min-h-5 px-1", interim ? "text-indigo-600 dark:text-indigo-300" : "text-transparent select-none")} aria-live="polite" data-testid="stt-interim">{interim || "·"}</p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <Btn onClick={copyText} disabled={!transcript} variant="secondary" className="gap-2 text-sm" data-testid="stt-copy"><Copy className="w-4 h-4" /> {tr("Salin")}</Btn>
            <Btn onClick={downloadTxt} disabled={!transcript} variant="secondary" className="gap-2 text-sm" data-testid="stt-txt"><Download className="w-4 h-4" /> .txt</Btn>
            <Btn onClick={downloadMd} disabled={!transcript} variant="secondary" className="gap-2 text-sm" data-testid="stt-md"><Download className="w-4 h-4" /> .md</Btn>
            <Btn onClick={downloadDocx} disabled={!transcript} variant="secondary" className="gap-2 text-sm" data-testid="stt-docx"><Download className="w-4 h-4" /> .docx</Btn>
          </div>
        </div>

        <GamatoPermissionNotice failure={permFail} onRetry={start} onDismiss={() => setPermFail(null)} />
        {info && <GamatoInlineAlert message={info.msg} tone={info.tone} />}
      </div>

      <ToolInfoPanel
        icon={<Languages className="w-5 h-5" />}
        label={tr("Speech to Text")}
        desc={tr("Ucapan menjadi teks, langsung")}
        points={[
          tr("Sesi mendengarkan otomatis disambung bila browser menutupnya saat hening — kamu tak perlu menekan mulai lagi."),
          tr("Huruf kapital otomatis, perintah suara tanda baca, dan penanda waktu bisa dinyalakan sesuai kebutuhan."),
          tr("Teks bisa diedit langsung, lalu disalin atau diunduh sebagai .txt / .md / .docx."),
          tr("Catatan: pengenalan suara ini memakai layanan bawaan browser (di Chrome/Edge audio diproses oleh penyedia browser, bukan oleh Gamato). Untuk transkrip yang 100% di perangkat, pakai alat Transkrip Audio."),
        ]}
      />
    </div>
  );
};
