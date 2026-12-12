import { useEffect, useMemo, useRef, useState } from "react";
import { Captions, Upload, Plus, Trash2, Play, Pause, FileDown, Copy, ClipboardPaste, Volume2, VolumeX } from "lucide-react";
import { VideoContainerPicker, useVideoContainerChoice } from "@/components/ui/VideoContainerPicker";
import { Dropzone } from "@/components/ui/Dropzone";
import { GamatoSlider } from "@/components/ui/GamatoSlider";
import { GamatoSelect } from "@/components/ui/GamatoSelect";
import { GamatoCheckbox } from "@/components/ui/GamatoCheckbox";
import { GamatoColorPicker } from "@/components/ui/GamatoColorPicker";
import { ToolInfoPanel } from "@/components/ui/ToolInfoPanel";
import { Btn, Label } from "@/components/ui/primitives";
import { GamatoDesktopRecommended } from "@/components/ui/GamatoDesktopRecommended";
import { useVideoFile } from "@/hooks/useVideoFile";
import { downloadBlob } from "@/lib/file";
import { sanitizeFileName } from "@/utils/sanitize";
import { formatTime } from "@/lib/videoEngine";
import { renderVideo } from "@/lib/videoRender";
import { cn } from "@/utils/cn";
import { tr } from "@/i18n";
import { card, cap, FPS_OPTIONS, RES_OPTIONS, RenderProgress, ResultCard, RunButton, TimeField, fmtBytes, fmtClock, isVideoFile, pickFps, resolveContainer, scaledDims, useRenderJob } from "./videoKit";
import { DEFAULT_CAP_STYLE, activeCaption, distributeScript, drawCaption, generateSrt, generateTxt, generateVtt, newCapId, parseSubtitles, type CapStyle, type Caption } from "./subtitleCore";

const SliderRow = ({ label, value, min, max, step = 1, suffix = "", onChange, id }: { label: string; value: number; min: number; max: number; step?: number; suffix?: string; onChange: (v: number) => void; id: string }) => (
  <div data-testid={`st-${id}`}>
    <div className="flex justify-between items-center mb-1">
      <Label>{label}</Label>
      <span className="text-sm font-bold text-indigo-600 dark:text-indigo-400">{value}{suffix}</span>
    </div>
    <GamatoSlider min={min} max={max} step={step} value={value} onChange={onChange} aria-label={label} />
  </div>
);

export function VideoSubtitle() {
  const { meta, info, error: loadError, isLoading, load, reset } = useVideoFile();
  const [caps, setCaps] = useState<Caption[]>([]);
  const [st, setSt] = useState<CapStyle>(DEFAULT_CAP_STYLE);
  const [playhead, setPlayhead] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [resH, setResH] = useState(0);
  const [fpsChoice, setFpsChoice] = useState(0);
  const [muted, setMuted] = useState(false);
  const [container, setContainer] = useVideoContainerChoice();
  const [note, setNote] = useState<string | null>(null);
  const [script, setScript] = useState("");
  const [shift, setShift] = useState(0);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const importRef = useRef<HTMLInputElement>(null);
  const job = useRenderJob();

  const hasAudio = info ? info.hasAudio : true;
  const fps = info?.fps || 30;

  useEffect(() => {
    if (!meta) return;
    setCaps([{ id: newCapId(), start: 0, end: Math.min(3, meta.duration), text: tr("Tulis teks di sini…") }]);
    job.clear();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meta]);

  const active = useMemo(() => activeCaption(caps, playhead), [caps, playhead]);

  // pratinjau: kanvas overlay digambar dengan fungsi yang SAMA dengan ekspor
  useEffect(() => {
    const c = canvasRef.current;
    const stage = stageRef.current;
    if (!c || !stage || !meta) return;
    const w = stage.clientWidth;
    const h = Math.round((w * meta.height) / meta.width);
    if (c.width !== w || c.height !== h) {
      c.width = w;
      c.height = h;
    }
    const ctx = c.getContext("2d")!;
    ctx.clearRect(0, 0, c.width, c.height);
    if (active) drawCaption(ctx, active.text, c.width, c.height, st);
  }, [active, st, meta, playhead]);

  useEffect(() => {
    document.fonts?.load?.(`700 20px "Alan Sans"`).catch(() => {});
  }, []);

  const baseName = meta?.file.name.replace(/\.[^.]+$/, "") || "video";
  const out = meta ? scaledDims(meta.width, meta.height, resH) : { w: 0, h: 0 };

  const patch = (id: string, p: Partial<Caption>) => setCaps((c) => c.map((x) => (x.id === id ? { ...x, ...p } : x)));
  const setStKey = <K extends keyof CapStyle>(k: K, v: CapStyle[K]) => setSt((s) => ({ ...s, [k]: v }));

  const addCaption = () => {
    if (!meta) return;
    const start = Math.min(playhead, Math.max(0, meta.duration - 0.5));
    setCaps((c) => [...c, { id: newCapId(), start, end: Math.min(meta.duration, start + 2), text: tr("Teks baru") }].sort((a, b) => a.start - b.start));
  };
  const seek = (t: number) => {
    const v = videoRef.current;
    if (v) {
      v.pause();
      v.currentTime = Math.min(Math.max(0, t), meta?.duration ?? t);
    }
    setPlayhead(t);
  };

  const doImport = async (f: File | undefined) => {
    if (!f) return;
    const txt = await f.text();
    const r = parseSubtitles(txt);
    if (!r.captions.length) {
      setNote(tr("Tidak ada caption yang bisa dibaca dari file ini. Pastikan formatnya SRT atau VTT."));
      return;
    }
    setCaps(r.captions);
    setNote(tr("{0} caption diimpor{1}.", r.captions.length, r.skipped ? tr(" ({0} blok dilewati karena rusak)", r.skipped) : ""));
  };

  const shiftAll = () => {
    if (!meta || !shift) return;
    setCaps((c) => c.map((x) => ({ ...x, start: Math.max(0, x.start + shift), end: Math.max(0.05, x.end + shift) })).filter((x) => x.start < meta.duration));
    setNote(tr("Semua caption digeser {0} detik.", shift));
  };

  const dl = (kind: "srt" | "vtt" | "txt") => {
    const content = kind === "srt" ? generateSrt(caps) : kind === "vtt" ? generateVtt(caps) : generateTxt(caps);
    downloadBlob(new Blob([content], { type: "text/plain;charset=utf-8" }), `${sanitizeFileName(baseName)}.${kind}`);
  };

  const runBurn = async () => {
    if (!meta) return;
    await document.fonts?.load?.(`700 24px "Alan Sans"`).catch(() => {});
    const sorted = [...caps].sort((a, b) => a.start - b.start);
    await job.run((c, onP) =>
      renderVideo({
        pieces: [{ source: meta.file, start: 0, end: meta.duration, mute: muted || !hasAudio }],
        width: out.w,
        height: out.h,
        fps: pickFps(fps, fpsChoice),
        container: resolveContainer(container, meta.file),
        includeAudio: !muted && hasAudio,
        overlay: (ctx, t, W, H) => {
          const cap = activeCaption(sorted, t);
          if (cap) drawCaption(ctx, cap.text, W, H, st);
        },
        signal: c,
        onProgress: onP,
      })
    );
  };

  const handleFiles = (files: File[]) => {
    const f = files.find(isVideoFile);
    if (f) load(f);
  };
  const posBtn = (v: CapStyle["position"], label: string) => (
    <button key={v} type="button" role="radio" aria-checked={st.position === v} data-testid={`pos-${v}`} onClick={() => setStKey("position", v)} className={cn("py-2 rounded-xl text-xs font-bold border-2", st.position === v ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-500/10 text-indigo-700 dark:text-indigo-300" : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300")}>{label}</button>
  );
  const ta = "w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100 resize-y focus:outline-none focus:ring-2 focus:ring-indigo-500/20";

  return (
    <div className="space-y-4">
      <GamatoDesktopRecommended toolName="Teks & Subtitle" />
      <div className="grid lg:grid-cols-[1fr_340px] gap-6 items-start">
        <div className="space-y-4">
          {!meta ? (
            <Dropzone onFiles={handleFiles} accept="video/*" multiple={false} label={isLoading ? tr("Memuat video…") : tr("Drop video di sini")} sublabel={tr("MP4, WebM, MOV — diproses langsung di browser")} icon={<Upload className="w-8 h-8" />} />
          ) : (
            <>
              <div className={card}>
                <div ref={stageRef} className="relative w-full bg-black rounded-xl overflow-hidden" style={{ aspectRatio: `${meta.width}/${meta.height}` }} data-testid="sub-stage">
                  <video ref={videoRef} src={meta.url} muted={muted} playsInline onTimeUpdate={(e) => setPlayhead(e.currentTarget.currentTime)} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} className="absolute inset-0 w-full h-full" />
                  <canvas ref={canvasRef} aria-hidden="true" data-testid="sub-overlay" className="absolute inset-0 w-full h-full pointer-events-none" style={{ display: "block" }} />
                </div>
                <div className="flex items-center gap-3">
                  <button type="button" onClick={() => { const v = videoRef.current; if (v) (v.paused ? v.play() : v.pause()); }} aria-label={playing ? tr("Jeda") : tr("Putar")} className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200"><>{playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}</></button>
                  <div className="flex-1"><GamatoSlider min={0} max={meta.duration} step={0.01} value={Math.min(playhead, meta.duration)} onChange={seek} aria-label={tr("Posisi pratinjau")} /></div>
                  <span className="text-xs font-mono text-slate-600 dark:text-slate-300 w-16 text-right" data-testid="playhead">{fmtClock(playhead)}</span>
                </div>
              </div>

              <div className={card}>
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <p className={cap}>{tr("Caption ({0})", caps.length)}</p>
                  <div className="flex gap-2 flex-wrap">
                    <input ref={importRef} type="file" accept=".srt,.vtt,text/vtt,application/x-subrip,text/plain" className="hidden" data-testid="import-sub" onChange={(e) => { doImport(e.target.files?.[0]); e.target.value = ""; }} />
                    <Btn variant="secondary" className="text-xs gap-1.5" onClick={() => importRef.current?.click()}><Upload className="w-3.5 h-3.5" />{tr("Impor SRT/VTT")}</Btn>
                    <Btn variant="secondary" className="text-xs gap-1.5" onClick={addCaption} data-testid="add-caption"><Plus className="w-3.5 h-3.5" />{tr("Tambah di posisi sekarang")}</Btn>
                  </div>
                </div>
                {note && <p className="text-xs text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-500/10 rounded-lg px-3 py-2" role="status" data-testid="sub-note">{note}</p>}
                <div className="space-y-3 max-h-[28rem] overflow-y-auto pr-1">
                  {caps.map((c, i) => (
                    <div key={c.id} data-testid="caption-row" className={cn("rounded-xl border p-3 space-y-2", active?.id === c.id ? "border-indigo-400 bg-indigo-50/50 dark:bg-indigo-500/5" : "border-slate-200 dark:border-slate-700")}>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold text-slate-500 w-5">{i + 1}</span>
                        <TimeField label={tr("Mulai caption {0}", i + 1)} value={c.start} max={meta.duration} onCommit={(v) => patch(c.id, { start: v, end: Math.max(c.end, v + 0.1) })} />
                        <span className="text-slate-400 text-xs">→</span>
                        <TimeField label={tr("Akhir caption {0}", i + 1)} value={c.end} max={meta.duration} min={c.start + 0.05} onCommit={(v) => patch(c.id, { end: v })} />
                        <button type="button" aria-label={tr("Duplikat caption")} onClick={() => setCaps((l) => [...l, { ...c, id: newCapId(), start: Math.min(meta.duration - 0.1, c.end), end: Math.min(meta.duration, c.end + (c.end - c.start)) }].sort((a, b) => a.start - b.start))} className="p-1.5 text-slate-500 hover:text-indigo-600"><Copy className="w-4 h-4" /></button>
                        <button type="button" aria-label={tr("Hapus caption")} onClick={() => setCaps((l) => l.filter((x) => x.id !== c.id))} className="p-1.5 text-slate-500 hover:text-red-500"><Trash2 className="w-4 h-4" /></button>
                      </div>
                      <textarea rows={2} aria-label={tr("Teks caption {0}", i + 1)} value={c.text} onChange={(e) => patch(c.id, { text: e.target.value })} className={ta} />
                      <div className="flex gap-3 text-[11px] font-semibold text-indigo-600 dark:text-indigo-400">
                        <button type="button" onClick={() => patch(c.id, { start: Math.min(playhead, c.end - 0.05) })}>{tr("Mulai = posisi sekarang")}</button>
                        <button type="button" onClick={() => patch(c.id, { end: Math.max(playhead, c.start + 0.05) })}>{tr("Akhir = posisi sekarang")}</button>
                        <button type="button" onClick={() => seek(c.start)}>{tr("Lompat ke sini")}</button>
                      </div>
                    </div>
                  ))}
                </div>
                <details className="rounded-xl border border-slate-200 dark:border-slate-700 p-3">
                  <summary className="text-sm font-semibold text-slate-700 dark:text-slate-200 cursor-pointer flex items-center gap-2"><ClipboardPaste className="w-4 h-4" />{tr("Tempel naskah → caption otomatis")}</summary>
                  <div className="space-y-2 mt-3">
                    <textarea rows={5} value={script} onChange={(e) => setScript(e.target.value)} aria-label={tr("Naskah")} placeholder={tr("Satu baris = satu caption. Waktu dibagi sebanding panjang teks di seluruh durasi video.")} className={ta} data-testid="script-input" />
                    <Btn variant="secondary" className="text-xs" data-testid="script-apply" disabled={!script.trim()} onClick={() => { setCaps(distributeScript(script, 0, meta.duration)); setNote(tr("Caption dibuat dari naskah.")); }}>{tr("Buat caption dari naskah")}</Btn>
                  </div>
                </details>
                <div className="grid grid-cols-[1fr_auto] gap-2 items-end">
                  <div>
                    <Label>{tr("Geser semua waktu (detik, boleh negatif)")}</Label>
                    <input type="number" step={0.1} value={shift} onChange={(e) => setShift(parseFloat(e.target.value) || 0)} aria-label={tr("Geser waktu")} className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-slate-100" data-testid="shift-input" />
                  </div>
                  <Btn variant="secondary" className="text-xs" onClick={shiftAll} disabled={!shift} data-testid="shift-apply">{tr("Terapkan")}</Btn>
                </div>
              </div>

              <div className={card}>
                <p className={cap}>{tr("Gaya teks")}</p>
                <div className="grid grid-cols-2 gap-3">
                  <GamatoSelect label={tr("Font")} value={st.family} onChange={(e) => setStKey("family", e.target.value as CapStyle["family"])}>
                    <option value="alan">Alan Sans</option>
                    <option value="sans">Arial / Sans-serif</option>
                    <option value="serif">Georgia / Serif</option>
                    <option value="mono">Courier / Monospace</option>
                    <option value="impact">Impact</option>
                  </GamatoSelect>
                  <SliderRow id="size" label={tr("Ukuran (% tinggi)")} value={st.size} min={2} max={14} step={0.5} suffix="%" onChange={(v) => setStKey("size", v)} />
                </div>
                <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                  <GamatoCheckbox checked={st.bold} onChange={(v) => setStKey("bold", v)} label={tr("Tebal")} />
                  <GamatoCheckbox checked={st.italic} onChange={(v) => setStKey("italic", v)} label={tr("Miring")} />
                  <GamatoCheckbox checked={st.upper} onChange={(v) => setStKey("upper", v)} label={tr("HURUF BESAR")} />
                  <GamatoCheckbox checked={st.shadow} onChange={(v) => setStKey("shadow", v)} label={tr("Bayangan")} />
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  <GamatoColorPicker value={st.color} onChange={(v) => setStKey("color", v)} label={tr("Warna teks")} />
                  <div className="space-y-2">
                    <GamatoCheckbox checked={st.outline} onChange={(v) => setStKey("outline", v)} label={tr("Garis tepi")} testId="outline-toggle" />
                    {st.outline && <GamatoColorPicker value={st.outlineColor} onChange={(v) => setStKey("outlineColor", v)} label={tr("Warna garis tepi")} />}
                  </div>
                  <div className="space-y-2">
                    <GamatoCheckbox checked={st.box} onChange={(v) => setStKey("box", v)} label={tr("Kotak latar")} testId="box-toggle" />
                    {st.box && <GamatoColorPicker value={st.boxColor} onChange={(v) => setStKey("boxColor", v)} label={tr("Warna kotak")} />}
                  </div>
                </div>
                {st.outline && <SliderRow id="outw" label={tr("Tebal garis tepi")} value={st.outlineWidth} min={5} max={100} suffix="%" onChange={(v) => setStKey("outlineWidth", v)} />}
                {st.box && <SliderRow id="boxo" label={tr("Opasitas kotak")} value={st.boxOpacity} min={10} max={100} suffix="%" onChange={(v) => setStKey("boxOpacity", v)} />}
                <div>
                  <Label>{tr("Posisi")}</Label>
                  <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label={tr("Posisi")}>
                    {posBtn("top", tr("Atas"))}{posBtn("middle", tr("Tengah"))}{posBtn("bottom", tr("Bawah"))}
                  </div>
                </div>
                {st.position !== "middle" && <SliderRow id="margin" label={tr("Jarak dari tepi")} value={st.margin} min={1} max={30} step={0.5} suffix="%" onChange={(v) => setStKey("margin", v)} />}
                <button type="button" onClick={() => setMuted((v) => !v)} disabled={!hasAudio} className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200 font-medium disabled:opacity-50">
                  {muted || !hasAudio ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                  {!hasAudio ? tr("Video ini tidak punya audio") : muted ? tr("Audio dibisukan") : tr("Audio disertakan")}
                </button>
              </div>

              <ResultCard job={job} baseName={baseName} suffix="subtitle" />
            </>
          )}
          {loadError && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{loadError}</p>}
          {job.error && <p role="alert" className="text-sm text-red-600 dark:text-red-400" data-testid="export-error">{job.error}</p>}
        </div>

        <div className="space-y-4 lg:sticky lg:top-24">
          {meta && (
            <div className={card}>
              <p className={cap}>{meta.file.name}</p>
              <p className="text-sm text-slate-600 dark:text-slate-300">{tr("{0}×{1} · {2}", meta.width, meta.height, formatTime(meta.duration))} · {fmtBytes(meta.file.size)}</p>
              <div className="grid grid-cols-3 gap-2">
                <Btn variant="secondary" className="text-xs gap-1" onClick={() => dl("srt")} disabled={!caps.length} data-testid="dl-srt"><FileDown className="w-3.5 h-3.5" />SRT</Btn>
                <Btn variant="secondary" className="text-xs gap-1" onClick={() => dl("vtt")} disabled={!caps.length} data-testid="dl-vtt"><FileDown className="w-3.5 h-3.5" />VTT</Btn>
                <Btn variant="secondary" className="text-xs gap-1" onClick={() => dl("txt")} disabled={!caps.length} data-testid="dl-txt"><FileDown className="w-3.5 h-3.5" />TXT</Btn>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <GamatoSelect label={tr("Resolusi")} value={String(resH)} onChange={(e) => setResH(Number(e.target.value))}>
                  {RES_OPTIONS.map((o) => <option key={o.v} value={o.v}>{o.label}</option>)}
                </GamatoSelect>
                <GamatoSelect label={tr("Frame rate")} value={String(fpsChoice)} onChange={(e) => setFpsChoice(Number(e.target.value))}>
                  {FPS_OPTIONS.map((o) => <option key={o.v} value={o.v}>{o.label}</option>)}
                </GamatoSelect>
              </div>
              <VideoContainerPicker value={container} onChange={setContainer} disabled={job.running} />
              <RenderProgress job={job} />
              <RunButton job={job} onClick={runBurn} disabled={!caps.length} icon={<Captions className="w-4 h-4" />}>{tr("Bakar ke Video & Ekspor")}</RunButton>
              <button type="button" onClick={() => { job.clear(); reset(); }} className="w-full text-xs text-slate-500 hover:text-red-500 font-semibold">{tr("Ganti Video")}</button>
            </div>
          )}
          <ToolInfoPanel
            icon={<Captions className="w-5 h-5" />}
            label={tr("Teks & Subtitle")}
            desc={tr("Caption bertempo — ekspor file atau bakar ke video")}
            points={[
              tr("Pratinjau teks digambar dengan mesin yang sama dengan hasil ekspor."),
              tr("Impor/ekspor SRT & VTT, geser sinkronisasi, dan buat caption dari naskah."),
              tr("Video tidak pernah diunggah ke server — semua pemrosesan terjadi di perangkatmu."),
            ]}
          />
        </div>
      </div>
    </div>
  );
}
