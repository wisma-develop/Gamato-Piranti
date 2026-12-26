import { safeMsg } from "@/lib/safety";
import { useMemo, useRef, useState } from "react";
import { AudioFormatPicker, useAudioOutChoice } from "@/components/ui/AudioFormatPicker";
import { encodeMp3, audioBufferToPcm } from "@/lib/mp3Encoder";
import { Volume2, Play, Pause, Square, VolumeX, Download, Loader2, Circle } from "lucide-react";
import { Select, Label, Textarea, Btn } from "@/components/ui/primitives";
import { GamatoSlider } from "@/components/ui/GamatoSlider";
import { useTextToSpeech } from "@/lib/useTextToSpeech";
import { ToolInfoPanel } from "@/components/ui/ToolInfoPanel";
import { encodeAudioBufferToWav } from "@/lib/audioEngine";
import { downloadBlob } from "@/lib/file";
import { sanitizeFileName } from "@/utils/sanitize";
import { cn } from "@/utils/cn";
import { requestDisplay, stopStream, PermissionError } from "@/lib/permissions";
import { tr } from "@/i18n";

// The Web Speech API only ever plays audio through the device speakers — it
// never exposes the synthesized speech as a capturable MediaStream, so there
// is no direct "give me the audio buffer" path. What genuinely works without
// a server or a heavy TTS-engine dependency is capturing this *tab's own
// audio output* while the utterance plays (getDisplayMedia + MediaRecorder),
// then re-encoding that recording to .wav with the project's existing
// encoder. This only works in Chromium-based browsers (Chrome/Edge/Opera)
// that support tab-audio sharing, and requires the user to keep the "share
// audio" checkbox ticked in the picker — both real, honest constraints of
// the approach, surfaced in the UI below rather than hidden.
function isRecordingSupported() {
  return typeof navigator !== "undefined" && !!navigator.mediaDevices?.getDisplayMedia && typeof MediaRecorder !== "undefined";
}

export const AudioTextToSpeech: React.FC = () => {
  const [outChoice, setOutChoice] = useAudioOutChoice();
  const { supported, voices, isSpeaking, isPaused, progress, speak, pause, resume, stop } = useTextToSpeech();
  const [langFilter, setLangFilter] = useState("");
  const [text, setText] = useState(tr("Halo! Ini contoh teks yang akan dibacakan oleh Gamato Piranti."));
  const [voiceURI, setVoiceURI] = useState("");
  const [rate, setRate] = useState(1);
  const [pitch, setPitch] = useState(1);
  const [volume, setVolume] = useState(1);
  const [isRecording, setIsRecording] = useState(false);
  const [recordStage, setRecordStage] = useState<string | null>(null);
  const [recordError, setRecordError] = useState<string | null>(null);
  const [recordDone, setRecordDone] = useState<string | null>(null);
  const displayStreamRef = useRef<MediaStream | null>(null);

  const recordingSupported = isRecordingSupported();
  const langs = useMemo(() => Array.from(new Set(voices.map((v) => (v.lang || "").split(/[-_]/)[0]).filter(Boolean))).sort(), [voices]);
  const shownVoices = useMemo(() => (langFilter ? voices.filter((v) => (v.lang || "").toLowerCase().startsWith(langFilter)) : voices), [voices, langFilter]);
  const effectiveVoiceURI = (shownVoices.some((v) => v.voiceURI === voiceURI) ? voiceURI : "") || shownVoices.find((v) => v.lang?.startsWith("id"))?.voiceURI || shownVoices[0]?.voiceURI || "";
  const words = (text.match(/\S+/g) || []).length;
  const estSec = Math.round((words / (150 * rate)) * 60);
  const importTxt = (f?: File) => {
    if (!f) return;
    const r = new FileReader();
    r.onload = () => setText(String(r.result ?? "").slice(0, 200000));
    r.readAsText(f);
  };

  const cleanupDisplayStream = () => {
    stopStream(displayStreamRef.current);
    displayStreamRef.current = null;
  };

  const recordAndDownload = async () => {
    if (!text.trim() || isRecording || isSpeaking) return;
    setRecordError(null);
    setRecordDone(null);

    if (!recordingSupported) {
      setRecordError(tr("Rekam & unduh audio butuh dukungan berbagi audio tab, yang saat ini hanya tersedia di browser berbasis Chromium (Chrome/Edge/Opera) versi terbaru."));
      return;
    }

    setIsRecording(true);
    setRecordStage(tr("Menunggu izin berbagi tab…"));
    try {
      const displayStream = await requestDisplay({
        video: true,
        audio: true,
        // Chrome-only hints so the picker defaults to "share this tab" with
        // audio pre-selected — ignored harmlessly by browsers that don't
        // recognize them.
        preferCurrentTab: true,
        selfBrowserSurface: "include",
        systemAudio: "include",
      } as DisplayMediaStreamOptions);
      displayStreamRef.current = displayStream;

      const audioTracks = displayStream.getAudioTracks();
      displayStream.getVideoTracks().forEach((t) => t.stop());
      if (!audioTracks.length) {
        throw new Error(tr("Tidak ada audio yang dibagikan. Saat muncul pilihan tab, pastikan centang \"Bagikan audio tab ini\" sebelum menekan tombol Bagikan."));
      }

      const audioOnlyStream = new MediaStream(audioTracks);
      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus") ? "audio/webm;codecs=opus" : "audio/webm";
      const recorder = new MediaRecorder(audioOnlyStream, { mimeType });
      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunks.push(e.data);
      };
      const recorded = new Promise<Blob>((resolve, reject) => {
        recorder.onstop = () => resolve(new Blob(chunks, { type: mimeType }));
        recorder.onerror = (e) => reject(e);
      });

      setRecordStage(tr("Merekam…"));
      recorder.start();
      await new Promise<void>((resolve, reject) => {
        speak(text, {
          voiceURI: effectiveVoiceURI,
          rate,
          pitch,
          volume,
          onEnd: resolve,
          onError: () => reject(new Error(tr("Pembacaan teks terhenti sebelum selesai."))),
        });
      });
      // Give the tail end of the audio a moment to flush through before cutting the recording.
      await new Promise((r) => setTimeout(r, 400));
      recorder.stop();
      const rawBlob = await recorded;
      cleanupDisplayStream();

      if (rawBlob.size < 400) {
        throw new Error(tr("Tidak ada audio yang terekam. Pastikan Volume di atas 0% dan tab tidak di-mute saat berbagi audio, lalu coba lagi."));
      }

      setRecordStage(outChoice.format === "mp3" ? "Menyusun file .mp3…" : "Menyusun file .wav…");
      const arrayBuffer = await rawBlob.arrayBuffer();
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      const decodeCtx = new AudioCtx();
      let audioBuffer: AudioBuffer;
      try {
        audioBuffer = await decodeCtx.decodeAudioData(arrayBuffer);
      } finally {
        decodeCtx.close().catch(() => {});
      }
      const base = sanitizeFileName(text.slice(0, 40).trim() || "gamato-tts") || "gamato-tts";
      if (outChoice.format === "mp3") {
        downloadBlob(await encodeMp3(audioBufferToPcm(audioBuffer), { kbps: outChoice.kbps }), `${base}.mp3`);
        setRecordDone(tr("Audio berhasil direkam dan diunduh sebagai .mp3."));
      } else {
        downloadBlob(encodeAudioBufferToWav(audioBuffer), `${base}.wav`);
        setRecordDone(tr("Audio berhasil direkam dan diunduh sebagai .wav."));
      }
    } catch (err: any) {
      stop();
      if (err instanceof PermissionError && err.failure.code !== "dismissed") {
        setRecordError(`${err.failure.title}. ${err.failure.message}`);
      } else if (err?.name === "NotAllowedError" || err instanceof PermissionError) {
        setRecordError(tr("Berbagi tab dibatalkan atau ditolak. Coba lagi, pilih \"Tab ini\", dan pastikan \"Bagikan audio tab ini\" dicentang."));
      } else {
        setRecordError(safeMsg(err) || tr("Gagal merekam audio."));
      }
    } finally {
      cleanupDisplayStream();
      setIsRecording(false);
      setRecordStage(null);
    }
  };

  if (!supported) {
    return (
      <div className="max-w-xl mx-auto bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded-2xl p-6 text-center space-y-2">
        <VolumeX className="w-8 h-8 mx-auto text-amber-500" />
        <p className="font-bold text-amber-700 dark:text-amber-400">{tr("Browser ini belum mendukung Text to Speech")}</p>
        <p className="text-sm text-amber-600 dark:text-amber-400">{tr("Coba buka dengan browser modern seperti Chrome, Edge, Firefox, atau Safari terbaru.")}</p>
      </div>
    );
  }

  return (
    <div className="grid lg:grid-cols-[1fr_320px] gap-6 items-start">
      <div className="space-y-5">
        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 p-5 shadow-sm">
          <Textarea label={tr("Teks yang akan dibacakan")} rows={8} value={text} onChange={(e) => setText(e.target.value)} placeholder={tr("Tulis atau tempel teks di sini…")} data-testid="tts-text" />
          <div className="flex flex-wrap items-center justify-between gap-2 mt-3 text-xs text-slate-500 dark:text-slate-400">
            <span data-testid="tts-stats">{tr("{0} kata · {1} karakter · ≈ {2} detik", words, text.length, estSec)}</span>
            <span className="flex items-center gap-3">
              <label className="font-semibold text-indigo-600 dark:text-indigo-300 cursor-pointer">{tr("Buka .txt")}<input type="file" accept=".txt,text/plain" className="sr-only" data-testid="tts-import" onChange={(e) => { importTxt(e.target.files?.[0]); e.target.value = ""; }} /></label>
              <button type="button" onClick={() => setText("")} disabled={!text} className="font-semibold text-red-600 dark:text-red-400 disabled:opacity-40">{tr("Kosongkan")}</button>
            </span>
          </div>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 p-5 shadow-sm space-y-4">
          {langs.length > 1 && (
            <Select label={tr("Bahasa suara")} value={langFilter} onChange={(e) => setLangFilter(e.target.value)} data-testid="tts-langfilter">
              <option value="">{tr("Semua bahasa")}</option>
              {langs.map((l) => <option key={l} value={l}>{l.toUpperCase()}</option>)}
            </Select>
          )}
          <Select label={tr("Suara")} value={effectiveVoiceURI} onChange={(e) => setVoiceURI(e.target.value)} data-testid="tts-voice">
            {shownVoices.map((v) => (
              <option key={v.voiceURI} value={v.voiceURI}>
                {v.name} ({v.lang})
              </option>
            ))}
          </Select>
          <div>
            <div className="flex justify-between items-center mb-1.5">
              <Label>{tr("Kecepatan")}</Label>
              <span className="text-sm font-bold text-indigo-600 dark:text-indigo-400">{tr("{0}x", rate.toFixed(1))}</span>
            </div>
            <GamatoSlider min={0.5} max={3} step={0.1} value={rate} onChange={setRate} aria-label={tr("Kecepatan bicara")} />
          </div>
          <div>
            <div className="flex justify-between items-center mb-1.5">
              <Label>{tr("Nada (Pitch)")}</Label>
              <span className="text-sm font-bold text-indigo-600 dark:text-indigo-400">{pitch.toFixed(1)}</span>
            </div>
            <GamatoSlider min={0} max={2} step={0.1} value={pitch} onChange={setPitch} aria-label={tr("Nada suara")} />
          </div>
          <div>
            <div className="flex justify-between items-center mb-1.5">
              <Label>{tr("Volume")}</Label>
              <span className="text-sm font-bold text-indigo-600 dark:text-indigo-400">{Math.round(volume * 100)}%</span>
            </div>
            <GamatoSlider min={0} max={1} step={0.05} value={volume} onChange={setVolume} aria-label={tr("Volume")} />
          </div>
        </div>

        {progress && progress.total > 1 && (
          <div className="space-y-1" data-testid="tts-progress">
            <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden"><div className="h-full bg-indigo-500 transition-all" style={{ width: `${Math.round(((progress.index + 1) / progress.total) * 100)}%` }} /></div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">{tr("Membaca bagian {0} dari {1}", progress.index + 1, progress.total)}</p>
          </div>
        )}
        <div className="flex gap-3">
          {!isSpeaking ? (
            <Btn onClick={() => speak(text, { voiceURI: effectiveVoiceURI, rate, pitch, volume })} disabled={!text.trim() || isRecording} className="flex-1 py-4 gap-2" data-testid="tts-play">
              <Play className="w-4 h-4" /> {tr("Putar")}
            </Btn>
          ) : (
            <Btn onClick={isPaused ? resume : pause} disabled={isRecording} className="flex-1 py-4 gap-2">
              {isPaused ? (
                <>
                  <Play className="w-4 h-4" /> {tr("Lanjutkan")}
                </>
              ) : (
                <>
                  <Pause className="w-4 h-4" /> {tr("Jeda")}
                </>
              )}
            </Btn>
          )}
          <Btn onClick={stop} disabled={!isSpeaking || isRecording} variant="secondary" className="gap-2" data-testid="tts-stop">
            <Square className="w-4 h-4" /> {tr("Stop")}
          </Btn>
        </div>

        <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-700 p-5 shadow-sm space-y-3">
          <AudioFormatPicker value={outChoice} onChange={setOutChoice} disabled={isRecording} nativeTitle="WAV" nativeLabel={tr("Tanpa kompresi, ukuran besar")} />
          <Btn
            onClick={recordAndDownload}
            disabled={!text.trim() || isRecording || isSpeaking}
            variant="secondary"
            className={cn("w-full py-3.5 gap-2", isRecording && "border-red-300 text-red-600 dark:border-red-500/40 dark:text-red-400")}
          >
            {isRecording ? (
              <>
                <Circle className="w-3 h-3 fill-red-500 text-red-500 animate-pulse" />
                {recordStage || tr("Merekam…")}
              </>
            ) : (
              <>
                <Download className="w-4 h-4" /> {tr("Rekam & Unduh Audio (.")}{outChoice.format === "mp3" ? "mp3" : "wav"})
              </>
            )}
          </Btn>
          {(recordStage === "Menyusun file .wav…" || recordStage === "Menyusun file .mp3…") && (
            <p className="flex items-center gap-2 text-xs text-slate-400 dark:text-slate-500">
              <Loader2 className="w-3.5 h-3.5 animate-spin" /> {recordStage}
            </p>
          )}
          {recordError && <p className="text-xs text-red-600 dark:text-red-400">{recordError}</p>}
          {recordDone && !recordError && <p className="text-xs text-emerald-600 dark:text-emerald-400">{recordDone}</p>}
          <p className="text-xs text-slate-400 dark:text-slate-500">
            {recordingSupported
              ? tr("Browser akan meminta izin berbagi tab — pilih \"Tab ini\" dan pastikan opsi \"Bagikan audio tab ini\" dicentang. Rekaman diproses sepenuhnya di perangkatmu, lalu diunduh sebagai .wav.")
              : tr("Fitur ini butuh browser berbasis Chromium (Chrome/Edge/Opera) versi terbaru yang mendukung berbagi audio tab.")}
          </p>
        </div>
      </div>

      <ToolInfoPanel
        icon={<Volume2 className="w-5 h-5" />}
        label={tr("Text to Speech")}
        desc={tr("Teks dibacakan otomatis")}
        points={[
          tr("Pilih suara sesuai bahasa teksmu untuk hasil pelafalan terbaik."),
          tr("Atur kecepatan, nada, dan volume sesuai kebutuhan."),
          tr("Rekam & Unduh mengubah hasil bacaan menjadi file .wav yang bisa disimpan atau dibagikan."),
        ]}
      />
    </div>
  );
};
