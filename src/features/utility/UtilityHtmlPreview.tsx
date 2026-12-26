import React, { useEffect, useMemo, useRef, useState } from "react";
import { AppWindow, Copy, Download, ExternalLink, FileUp, Maximize2, Play, RotateCcw, RotateCw, Smartphone, Tablet, Monitor, Laptop, Terminal, Trash2 } from "lucide-react";
import { cn } from "@/utils/cn";
import { Btn } from "@/components/ui/primitives";
import { GamatoCheckbox } from "@/components/ui/GamatoCheckbox";
import { ToolInfoPanel } from "@/components/ui/ToolInfoPanel";
import { downloadBlob } from "@/lib/file";
import { copyToClipboard } from "@/lib/utilityHelpers";
import { useHistoryState, useDebouncedCommit } from "@/hooks/useHistoryState";
import { useAutosave, useDraft } from "@/hooks/useAutosave";
import { AutosaveBar } from "@/components/ui/AutosaveBar";
import { UndoRedoBar } from "@/components/ui/UndoRedoBar";
import { tr } from "@/i18n";

const STARTER = tr("<!DOCTYPE html>\n<html lang=\"id\">\n<head>\n<meta charset=\"UTF-8\" />\n<style>\n  body { font-family: sans-serif; padding: 24px; color: #0f172a; background: #f8fafc; }\n  h1 { color: #4f46e5; }\n  .card { background: #fff; border-radius: 16px; padding: 20px; box-shadow: 0 1px 3px rgba(0,0,0,0.1); }\n  button { margin-top: 12px; padding: 8px 16px; border-radius: 8px; border: none; background: #4f46e5; color: #fff; cursor: pointer; }\n</style>\n</head>\n<body>\n  <div class=\"card\">\n    <h1>Halo dari Gamato Piranti! 👋</h1>\n    <p>Tulis HTML, CSS, dan JavaScript di sini — hasilnya langsung tampil di panel preview.</p>\n    <button onclick=\"alert('Script juga jalan di sini!')\">Coba klik aku</button>\n  </div>\n</body>\n</html>");

type Device = "mobile" | "tablet" | "laptop" | "desktop";
const DEVICE_WIDTH: Record<Device, number> = { mobile: 375, tablet: 768, laptop: 1280, desktop: 0 };
const DEVICE_ICONS: { id: Device; icon: typeof Smartphone; label: () => string }[] = [
  { id: "mobile", icon: Smartphone, label: () => tr("Ponsel (375px)") },
  { id: "tablet", icon: Tablet, label: () => tr("Tablet (768px)") },
  { id: "laptop", icon: Laptop, label: () => tr("Laptop (1280px)") },
  { id: "desktop", icon: Monitor, label: () => tr("Lebar penuh") },
];

const TEMPLATES: { id: string; label: () => string; code: string }[] = [
  { id: "blank", label: () => tr("Kosong"), code: "<!DOCTYPE html>\n<html lang=\"id\">\n<head>\n<meta charset=\"UTF-8\" />\n<meta name=\"viewport\" content=\"width=device-width, initial-scale=1\" />\n<title>Halaman baru</title>\n</head>\n<body>\n\n</body>\n</html>\n" },
  { id: "landing", label: () => tr("Landing page"), code: "<!DOCTYPE html>\n<html lang=\"id\"><head><meta charset=\"UTF-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1\"><title>Landing</title>\n<style>*{box-sizing:border-box}body{margin:0;font-family:system-ui,sans-serif;color:#0f172a}header{padding:72px 24px;text-align:center;background:linear-gradient(135deg,#6366f1,#8b5cf6);color:#fff}h1{margin:0 0 12px;font-size:clamp(28px,6vw,48px)}.btn{display:inline-block;margin-top:20px;padding:12px 24px;border-radius:12px;background:#fff;color:#4f46e5;font-weight:700;text-decoration:none}section{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:16px;max-width:960px;margin:40px auto;padding:0 16px}.card{padding:20px;border:1px solid #e2e8f0;border-radius:16px}</style></head>\n<body><header><h1>Produk Hebat Kamu</h1><p>Satu kalimat yang menjelaskan manfaat utama.</p><a class=\"btn\" href=\"#\">Mulai sekarang</a></header>\n<section><div class=\"card\"><h3>Cepat</h3><p>Deskripsi singkat.</p></div><div class=\"card\"><h3>Aman</h3><p>Deskripsi singkat.</p></div><div class=\"card\"><h3>Gratis</h3><p>Deskripsi singkat.</p></div></section></body></html>\n" },
  { id: "form", label: () => tr("Formulir"), code: "<!DOCTYPE html>\n<html lang=\"id\"><head><meta charset=\"UTF-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1\"><title>Formulir</title>\n<style>body{font-family:system-ui,sans-serif;background:#f1f5f9;display:grid;place-items:center;min-height:100vh;margin:0}form{background:#fff;padding:24px;border-radius:16px;width:min(92vw,380px);display:grid;gap:12px;box-shadow:0 10px 30px rgba(15,23,42,.1)}label{display:grid;gap:4px;font-size:14px;font-weight:600}input,textarea{padding:10px 12px;border:1px solid #cbd5e1;border-radius:10px;font:inherit}button{padding:12px;border:0;border-radius:10px;background:#4f46e5;color:#fff;font-weight:700;cursor:pointer}</style></head>\n<body><form onsubmit=\"event.preventDefault();console.log('Terkirim:',Object.fromEntries(new FormData(this)))\"><label>Nama<input name=\"nama\" required></label><label>Email<input name=\"email\" type=\"email\" required></label><label>Pesan<textarea name=\"pesan\" rows=\"3\"></textarea></label><button>Kirim</button></form></body></html>\n" },
  { id: "flex", label: () => tr("Grid & Flexbox"), code: "<!DOCTYPE html>\n<html lang=\"id\"><head><meta charset=\"UTF-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1\"><title>Layout</title>\n<style>body{margin:0;padding:16px;font-family:system-ui,sans-serif}.row{display:flex;gap:12px;flex-wrap:wrap;margin-bottom:16px}.row>div{flex:1 1 140px;padding:24px;border-radius:12px;background:#e0e7ff;text-align:center;font-weight:700}.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(100px,1fr));gap:8px}.grid>div{aspect-ratio:1;border-radius:10px;background:#c7d2fe;display:grid;place-items:center}</style></head>\n<body><div class=\"row\"><div>Flex 1</div><div>Flex 2</div><div>Flex 3</div></div><div class=\"grid\">\n<div>1</div><div>2</div><div>3</div><div>4</div><div>5</div><div>6</div><div>7</div><div>8</div></div></body></html>\n" },
  { id: "js", label: () => tr("JavaScript + console"), code: "<!DOCTYPE html>\n<html lang=\"id\"><head><meta charset=\"UTF-8\"><title>JS</title>\n<style>body{font-family:system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0}button{font-size:20px;padding:14px 28px;border:0;border-radius:12px;background:#4f46e5;color:#fff;cursor:pointer}</style></head>\n<body><button id=\"b\">Klik: 0</button>\n<script>\nlet n = 0;\nconst b = document.getElementById('b');\nb.addEventListener('click', () => { n++; b.textContent = 'Klik: ' + n; console.log('klik ke', n); });\nconsole.info('Siap!');\n<\/script></body></html>\n" },
];

const DRAFT_KEY = "gamato.draft.htmlpreview";

/** Skrip yang disuntikkan HANYA ke iframe preview: meneruskan console & error ke panel di bawah. */
const CONSOLE_HOOK = "<script>(function(){var f=function(x){try{return typeof x==='object'&&x!==null?JSON.stringify(x):String(x)}catch(e){return String(x)}};var p=function(t,a){try{parent.postMessage({__gp:1,t:t,m:Array.prototype.map.call(a,f).join(' ')},'*')}catch(e){}};['log','info','warn','error'].forEach(function(k){var o=console[k];console[k]=function(){p(k,arguments);o.apply(console,arguments)}});window.addEventListener('error',function(e){p('error',[e.message+(e.lineno?' (baris '+e.lineno+')':'')])});window.addEventListener('unhandledrejection',function(e){p('error',['Promise ditolak: '+(e.reason&&e.reason.message||e.reason)])})})();<\/script>";
const withHook = (html: string): string => (/<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, (m) => m + CONSOLE_HOOK) : CONSOLE_HOOK + html);

/** Halaman pembungkus untuk tab baru: kode pengguna berjalan di iframe ber-sandbox (origin terisolasi dari situs ini). */
const wrapperPage = (html: string): string =>
  `<!doctype html><meta charset="utf-8"><title>Gamato Preview</title><style>html,body{margin:0;height:100%}iframe{border:0;width:100%;height:100%;background:#fff}</style><iframe sandbox="allow-scripts allow-modals allow-forms allow-popups" srcdoc="${html.replace(/&/g, "&amp;").replace(/"/g, "&quot;")}"></iframe>`;

interface LogLine { t: "log" | "info" | "warn" | "error"; m: string }

export const UtilityHtmlPreview: React.FC = () => {
  const draft = useDraft<{ code: string; device: Device }>(DRAFT_KEY);
  const draftCode = typeof draft?.data?.code === "string" && draft.data.code ? draft.data.code : null;
  const codeHistory = useHistoryState<string>(draftCode ?? STARTER);
  const code = codeHistory.state;
  const { schedule: scheduleCodeCommit } = useDebouncedCommit(codeHistory.commit, 600);
  const setCode = (v: string) => { codeHistory.set(v, { commit: false }); scheduleCodeCommit(); };
  const [previewCode, setPreviewCode] = useState(draftCode ?? STARTER);
  const [runKey, setRunKey] = useState(0);
  const [auto, setAuto] = useState(true);
  const [device, setDevice] = useState<Device>(draft?.data?.device === "mobile" || draft?.data?.device === "tablet" || draft?.data?.device === "laptop" ? draft.data.device : "desktop");
  const [landscape, setLandscape] = useState(false);
  const [customW, setCustomW] = useState("");
  const [logs, setLogs] = useState<LogLine[]>([]);
  const [showLog, setShowLog] = useState(true);
  const [note, setNote] = useState("");
  const draftValue = useMemo(() => ({ code, device }), [code, device]);
  const autosave = useAutosave({ key: DRAFT_KEY, value: draftValue, restored: !!draftCode });
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);

  const shownRef = useRef(previewCode);
  shownRef.current = previewCode;
  useEffect(() => {
    if (!auto) return;
    if (timerRef.current) clearTimeout(timerRef.current);
    // Hanya muat ulang (dan kosongkan console) bila kode memang berubah — jangan hapus log yang baru muncul.
    timerRef.current = setTimeout(() => { if (code !== shownRef.current) { setLogs([]); setPreviewCode(code); } }, 500);
    return () => { if (timerRef.current) clearTimeout(timerRef.current); };
  }, [code, auto]);

  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      const d = e.data as { __gp?: number; t?: LogLine["t"]; m?: string } | null;
      if (!d || d.__gp !== 1 || e.source !== frameRef.current?.contentWindow) return;
      setLogs((l) => [...l.slice(-299), { t: d.t ?? "log", m: String(d.m ?? "") }]);
    };
    window.addEventListener("message", onMsg);
    return () => window.removeEventListener("message", onMsg);
  }, []);

  const run = () => { setLogs([]); setPreviewCode(code); setRunKey((k) => k + 1); };

  const openInNewTab = () => {
    const url = URL.createObjectURL(new Blob([wrapperPage(code)], { type: "text/html" }));
    const w = window.open(url, "_blank");
    if (!w) setNote(tr("Tab baru diblokir browser — izinkan popup untuk situs ini."));
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };
  const download = () => downloadBlob(new Blob([code], { type: "text/html" }), "gamato-preview.html");
  const reset = () => { codeHistory.reset(STARTER); setPreviewCode(STARTER); setLogs([]); };
  const importFile = async (f: File | undefined) => {
    if (!f) return;
    if (f.size > 2 * 1048576) { setNote(tr("Berkas terlalu besar (maks 2 MB).")); return; }
    const t = (await f.text()).replace(/^\ufeff/, "");
    codeHistory.set(t); setPreviewCode(t); setLogs([]); setNote(tr("Berkas “{0}” dimuat.", f.name));
  };
  const fullscreen = () => { const el = stageRef.current; if (el?.requestFullscreen) void el.requestFullscreen().catch(() => setNote(tr("Layar penuh tidak tersedia."))); };

  const baseW = device === "desktop" ? 0 : DEVICE_WIDTH[device];
  const customN = Number(customW);
  const width = customW && Number.isFinite(customN) && customN >= 200 && customN <= 3000 ? customN : baseW ? (landscape && device !== "laptop" ? (device === "mobile" ? 667 : 1024) : baseW) : 0;
  const lines = code.split("\n").length;

  return (
    <div className="grid lg:grid-cols-2 gap-6 items-start">
      <AutosaveBar autosave={autosave} what="kode HTML" className="lg:col-span-2" />
      <div className="space-y-3 min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <p className="text-sm font-bold text-slate-700 dark:text-slate-200">{tr("Kode HTML / CSS / JS")}</p>
          <div className="flex flex-wrap items-center gap-2">
            <UndoRedoBar canUndo={codeHistory.canUndo} canRedo={codeHistory.canRedo} onUndo={codeHistory.undo} onRedo={codeHistory.redo} hideLabel />
            <button type="button" onClick={reset} className="flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors shrink-0">
              <RotateCcw className="w-3.5 h-3.5" />{tr("Reset ke Template")}
            </button>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={tr("Templat")}>
          {TEMPLATES.map((t) => <button key={t.id} type="button" data-testid={`tpl-${t.id}`} onClick={() => { codeHistory.set(t.code); setPreviewCode(t.code); setLogs([]); }} className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-indigo-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">{t.label()}</button>)}
        </div>
        <textarea
          id="html-code"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          spellCheck={false}
          aria-label={tr("Kode HTML, CSS, dan JavaScript")}
          className="w-full h-[420px] rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-900 text-slate-100 font-mono text-xs leading-relaxed p-4 shadow-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/40 resize-y"
        />
        <p className="text-xs text-slate-600 dark:text-slate-300" data-testid="html-stats">{tr("{0} baris · {1} karakter · {2} KB", lines, code.length, (new Blob([code]).size / 1024).toFixed(1))}</p>
        <div className="flex flex-wrap gap-2">
          <Btn onClick={openInNewTab} variant="secondary" className="gap-2 text-xs"><ExternalLink className="w-3.5 h-3.5" />{tr("Buka di Tab Baru")}</Btn>
          <Btn onClick={download} variant="secondary" className="gap-2 text-xs"><Download className="w-3.5 h-3.5" />{tr("Unduh .html")}</Btn>
          <Btn onClick={async () => setNote((await copyToClipboard(code)) ? tr("Kode disalin!") : tr("Gagal menyalin."))} variant="secondary" className="gap-2 text-xs"><Copy className="w-3.5 h-3.5" />{tr("Salin kode")}</Btn>
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 focus-within:ring-2 focus-within:ring-indigo-500/40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
            <FileUp className="w-3.5 h-3.5" />{tr("Impor .html")}<input type="file" accept=".html,.htm,.txt,text/html,text/plain" data-testid="html-file" className="sr-only" onChange={(e) => { void importFile(e.target.files?.[0]); e.target.value = ""; }} />
          </label>
        </div>
        {note && <p role="status" className="text-xs font-semibold text-slate-700 dark:text-slate-200" data-testid="html-note">{note}</p>}
      </div>

      <div className="space-y-3 min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-bold text-slate-700 dark:text-slate-200">{tr("Preview")}</p>
          <div className="flex flex-wrap items-center gap-2">
            <GamatoCheckbox checked={auto} onChange={setAuto} label={tr("Otomatis")} />
            <Btn onClick={run} variant="secondary" className="gap-1.5 px-3 py-1.5 text-xs" data-testid="html-run"><Play className="w-3.5 h-3.5" />{tr("Jalankan")}</Btn>
            <div className="flex items-center gap-1 bg-slate-100 dark:bg-slate-800 rounded-xl p-1" role="group" aria-label={tr("Ukuran layar")}>
              {DEVICE_ICONS.map(({ id, icon: Icon, label }) => (
                <button key={id} type="button" onClick={() => { setDevice(id); setCustomW(""); }} title={label()} aria-label={label()} aria-pressed={device === id && !customW}
                  className={cn("p-1.5 rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40", device === id && !customW ? "bg-white dark:bg-slate-700 text-indigo-600 dark:text-indigo-300 shadow-sm" : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white")}>
                  <Icon className="w-4 h-4" />
                </button>
              ))}
            </div>
            <button type="button" onClick={() => setLandscape((v) => !v)} aria-pressed={landscape} aria-label={tr("Putar (lanskap)")} title={tr("Putar (lanskap)")} className={cn("rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800", landscape && "bg-slate-100 dark:bg-slate-800")}><RotateCw className="w-4 h-4" /></button>
            <input aria-label={tr("Lebar kustom (px)")} placeholder={tr("lebar px")} value={customW} onChange={(e) => setCustomW(e.target.value.replace(/\D/g, "").slice(0, 4))} inputMode="numeric" className="w-20 rounded-lg border border-slate-200 bg-white px-2 py-1.5 text-xs dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100" />
            <button type="button" onClick={fullscreen} aria-label={tr("Preview layar penuh")} title={tr("Preview layar penuh")} className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800"><Maximize2 className="w-4 h-4" /></button>
          </div>
        </div>
        <div ref={stageRef} className="bg-slate-100 dark:bg-slate-800 rounded-2xl border border-slate-200 dark:border-slate-700 p-3 overflow-auto">
          <div className="mx-auto transition-all" style={{ width: width ? `${width}px` : "100%", maxWidth: "none" }} data-testid="html-frame-wrap" data-width={width || "full"}>
            <iframe
              key={runKey}
              ref={frameRef}
              title={tr("Gamato HTML Preview")}
              srcDoc={withHook(previewCode)}
              sandbox="allow-scripts allow-modals allow-forms allow-popups"
              data-testid="html-frame"
              className="w-full h-[420px] bg-white rounded-xl border border-slate-300 dark:border-slate-600 shadow-sm"
            />
          </div>
        </div>
        <section className="rounded-2xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900" aria-label="Console">
          <div className="flex items-center justify-between gap-2 px-4 py-2">
            <button type="button" onClick={() => setShowLog((v) => !v)} aria-expanded={showLog} className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-slate-700 dark:text-slate-200"><Terminal className="w-3.5 h-3.5" />Console ({logs.length})</button>
            <button type="button" onClick={() => setLogs([])} disabled={!logs.length} className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-900 disabled:opacity-40 dark:text-slate-300 dark:hover:text-white"><Trash2 className="w-3.5 h-3.5" />{tr("Bersihkan")}</button>
          </div>
          {showLog && (
            <ul className="max-h-40 overflow-auto border-t border-slate-100 px-4 py-2 font-mono text-xs dark:border-slate-800" data-testid="html-console">
              {logs.length === 0 ? <li className="text-slate-600 dark:text-slate-300">{tr("console.log, peringatan, dan error dari preview tampil di sini.")}</li> : logs.map((l, i) => (
                <li key={i} data-level={l.t} className={cn("whitespace-pre-wrap break-words py-0.5", l.t === "error" && "text-red-700 dark:text-red-300", l.t === "warn" && "text-amber-700 dark:text-amber-300", (l.t === "log" || l.t === "info") && "text-slate-800 dark:text-slate-100")}>{l.t === "error" ? "✖ " : l.t === "warn" ? "⚠ " : "› "}{l.m}</li>
              ))}
            </ul>
          )}
        </section>
        <ToolInfoPanel
          icon={<AppWindow className="w-5 h-5" />}
          label={tr("HTML Preview")}
          desc={tr("Live preview HTML, CSS & JavaScript")}
          points={[
            tr("Preview berjalan di iframe sandbox — script tetap bisa jalan, tapi terisolasi dari halaman utama Gamato Piranti."),
            tr("“Buka di Tab Baru” juga memakai iframe sandbox, sehingga kode tidak bisa membaca data situs ini."),
            tr("Kode tidak pernah dikirim ke server mana pun — semuanya diproses di browser."),
          ]}
        />
      </div>
    </div>
  );
};
