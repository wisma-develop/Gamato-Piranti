import React, { useEffect, useRef, useState } from "react";
import { Languages, ArrowLeftRight, Copy, Loader2, Trash2, Volume2 } from "lucide-react";
import { Label, Select, Textarea, Btn } from "@/components/ui/primitives";
import { ToolInfoPanel } from "@/components/ui/ToolInfoPanel";
import { GamatoTooltip } from "@/components/ui/GamatoTooltip";
import { usePersistentState } from "@/hooks/usePersistentState";
import { copyToClipboard } from "@/lib/utilityHelpers";
import { translateText, TranslateError, WORLD_LANGUAGES, MAX_TRANSLATE_CHARS } from "@/lib/translate";
import { tr } from "@/i18n";

interface Hist { id: number; from: string; to: string; src: string; out: string }
const TTS_LANG: Record<string, string> = { id: "id-ID", en: "en-US", ar: "ar-SA", "zh-CN": "zh-CN", ja: "ja-JP", ko: "ko-KR", es: "es-ES", fr: "fr-FR", de: "de-DE", it: "it-IT", pt: "pt-PT", ru: "ru-RU", nl: "nl-NL", th: "th-TH", vi: "vi-VN", hi: "hi-IN", tr: "tr-TR", ms: "ms-MY", pl: "pl-PL", uk: "uk-UA", el: "el-GR", sv: "sv-SE", he: "he-IL", fa: "fa-IR" };

export const UtilityWorldDictionary: React.FC = () => {
  const [pair, setPair] = usePersistentState<{ from: string; to: string }>("gp-util-dict-pair-v1", { from: "id", to: "en" });
  const { from, to } = pair;
  const [input, setInput] = useState("");
  const [output, setOutput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [hist, setHist] = usePersistentState<Hist[]>("gp-util-dict-hist-v1", []);
  const abortRef = useRef<AbortController | null>(null);
  useEffect(() => () => abortRef.current?.abort(), []);

  const charCount = input.length;
  const overLimit = charCount > MAX_TRANSLATE_CHARS;
  const canSpeak = typeof window !== "undefined" && "speechSynthesis" in window;

  const runTranslate = async () => {
    if (!input.trim() || overLimit || isLoading) return;
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;
    setIsLoading(true); setError(null); setOutput(""); setNote("");
    try {
      const result = await translateText(input, from, to, ac.signal);
      if (ac.signal.aborted) return;
      if (!result) setError(tr("Tidak ada hasil untuk teks ini."));
      else {
        setOutput(result);
        setHist((h) => [{ id: Date.now(), from, to, src: input.trim(), out: result }, ...h.filter((x) => !(x.src === input.trim() && x.from === from && x.to === to))].slice(0, 15));
      }
    } catch (err) {
      if (ac.signal.aborted) return;
      setError(err instanceof TranslateError ? err.message : tr("Gagal menerjemahkan. Coba lagi."));
    } finally {
      if (!ac.signal.aborted) setIsLoading(false);
    }
  };

  const swap = () => {
    abortRef.current?.abort();
    setPair({ from: to, to: from });
    setInput(output || input);
    setOutput(""); setError(null); setIsLoading(false);
  };

  const speak = (text: string, lang: string) => {
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = TTS_LANG[lang] ?? lang;
      window.speechSynthesis.speak(u);
    } catch { setNote(tr("Suara tidak tersedia di browser ini.")); }
  };
  const copy = async (t: string) => setNote((await copyToClipboard(t)) ? tr("Disalin!") : tr("Gagal menyalin."));

  return (
    <div className="grid lg:grid-cols-[1fr_320px] gap-6 items-start">
      <div className="space-y-5">
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 p-5 shadow-sm space-y-4">
          <div className="grid grid-cols-[1fr_auto_1fr] gap-3 items-end">
            <Select id="dict-from" label={tr("Dari Bahasa")} value={from} onChange={(e) => setPair({ from: e.target.value, to })}>
              {WORLD_LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
            </Select>
            <GamatoTooltip label={tr("Tukar bahasa")}>
              <button type="button" onClick={swap} aria-label={tr("Tukar bahasa asal dan tujuan")} data-testid="dict-swap" className="mb-0.5 p-3 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors">
                <ArrowLeftRight className="w-4 h-4" />
              </button>
            </GamatoTooltip>
            <Select id="dict-to" label={tr("Ke Bahasa")} value={to} onChange={(e) => setPair({ from, to: e.target.value })}>
              {WORLD_LANGUAGES.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
            </Select>
          </div>

          <div>
            <Textarea id="dict-input" label={tr("Kata / Kalimat")} rows={5} value={input} onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); void runTranslate(); } }}
              placeholder={tr("Ketik kata atau kalimat yang ingin dicari artinya…")} />
            <div className="mt-1 flex items-center justify-between gap-2">
              <div className="flex gap-1.5">
                {canSpeak && <Btn variant="ghost" className="px-2.5 py-1 text-xs" disabled={!input.trim()} onClick={() => speak(input, from)}><Volume2 className="w-3.5 h-3.5" />{tr("Dengarkan")}</Btn>}
                <Btn variant="ghost" className="px-2.5 py-1 text-xs" disabled={!input} onClick={() => { setInput(""); setOutput(""); setError(null); }}><Trash2 className="w-3.5 h-3.5" />{tr("Kosongkan")}</Btn>
              </div>
              <p className={`text-xs text-right ${overLimit ? "text-red-600 font-semibold" : "text-slate-600 dark:text-slate-300"}`} data-testid="dict-count">{tr("{0}/{1} karakter", charCount, MAX_TRANSLATE_CHARS)}</p>
            </div>
          </div>

          <Btn onClick={runTranslate} disabled={isLoading || !input.trim() || overLimit} data-testid="dict-go" className="w-full gap-2">
            {isLoading ? <><Loader2 className="w-4 h-4 animate-spin" />{tr("Menerjemahkan…")}</> : <><Languages className="w-4 h-4" />{tr("Cari Arti / Terjemahkan")}</>}
          </Btn>
          <p className="text-xs text-slate-600 dark:text-slate-300">{tr("Pintasan: Ctrl/⌘ + Enter untuk menerjemahkan.")}</p>
        </div>

        {output && (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 p-5 shadow-sm space-y-3" aria-live="polite">
            <Label>{tr("Hasil")}</Label>
            <p className="text-lg font-semibold text-slate-800 dark:text-slate-100 leading-relaxed" data-testid="dict-output">{output}</p>
            <div className="flex flex-wrap gap-2">
              <Btn onClick={() => void copy(output)} variant="secondary" className="gap-2 text-xs"><Copy className="w-3.5 h-3.5" />{tr("Salin Hasil")}</Btn>
              {canSpeak && <Btn onClick={() => speak(output, to)} variant="secondary" className="gap-2 text-xs"><Volume2 className="w-3.5 h-3.5" />{tr("Dengarkan")}</Btn>}
              {note && <span role="status" className="self-center text-xs font-semibold text-emerald-700 dark:text-emerald-300">{note}</span>}
            </div>
          </div>
        )}

        {hist.length > 0 && (
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 p-5 shadow-sm space-y-3">
            <div className="flex items-center justify-between"><Label>{tr("Riwayat terjemahan")}</Label><Btn variant="ghost" className="px-2.5 py-1 text-xs" onClick={() => setHist([])}><Trash2 className="w-3.5 h-3.5" />{tr("Hapus riwayat")}</Btn></div>
            <ul className="space-y-2" data-testid="dict-history">
              {hist.map((h) => (
                <li key={h.id}>
                  <button type="button" onClick={() => { setPair({ from: h.from, to: h.to }); setInput(h.src); setOutput(h.out); setError(null); }} className="w-full rounded-xl border border-slate-200 p-3 text-left text-sm hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40 dark:border-slate-700 dark:hover:bg-slate-800">
                    <span className="block truncate text-slate-600 dark:text-slate-300">{h.src}</span>
                    <span className="block truncate font-semibold text-slate-900 dark:text-white">{h.out}</span>
                  </button>
                </li>
              ))}
            </ul>
            <p className="text-xs text-slate-600 dark:text-slate-300">{tr("Riwayat hanya tersimpan di perangkat ini.")}</p>
          </div>
        )}
      </div>

      <ToolInfoPanel
        icon={<Languages className="w-5 h-5" />}
        label={tr("Kamus Dunia")}
        desc={tr("Terjemahan & arti kata lintas bahasa")}
        points={[
          tr("Mendukung puluhan bahasa dunia, dari Indonesia dan Inggris hingga Jepang, Arab, dan Jawa."),
          tr("Tekan tombol tukar (⇄) untuk membalik arah terjemahan dengan cepat."),
          tr("Satu-satunya alat di Rak Utilitas yang butuh koneksi internet — teks diproses oleh layanan terjemahan pihak ketiga, bukan disimpan Gamato Piranti."),
        ]}
        info={error}
        infoTone="error"
        badgeText={tr("Butuh koneksi internet")}
      />
    </div>
  );
};
