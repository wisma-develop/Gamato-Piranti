import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, Copy, Download, FileUp, ListPlus, Plus, Trash2, Wand2 } from "lucide-react";
import { Btn, Input, Select, Textarea } from "@/components/ui/primitives";
import { GamatoCheckbox } from "@/components/ui/GamatoCheckbox";
import { PanelCard } from "@/components/ui/PanelCard";
import { SettingsTabBar, type SettingsTabDef } from "@/components/ui/SettingsTabs";
import { usePersistentState } from "@/hooks/usePersistentState";
import { compareLists, runOp, textStats, type OpId, type Params } from "@/lib/textOps";
import { copyToClipboard } from "@/lib/utilityHelpers";
import { downloadBlob } from "@/lib/file";
import { tr } from "@/i18n";

type Tab = "pipe" | "cmp";
type PField = { key: string; label: () => string; type: "text" | "bool" | "select" | "number"; opts?: [string, () => string][]; def: string | boolean; w?: string };
interface OpDef { label: () => string; group: () => string; params?: PField[] }
interface Step { id: number; op: OpId; p: Params; on: boolean }

const G = { clean: () => tr("Bersihkan"), order: () => tr("Urutan & jumlah"), edit: () => tr("Ubah isi"), find: () => tr("Cari & saring"), conv: () => tr("Konversi") };
const skip: PField = { key: "skipEmpty", label: () => tr("Lewati baris kosong"), type: "bool", def: true };
const REGEX: PField[] = [{ key: "regex", label: () => tr("Regex"), type: "bool", def: false }, { key: "caseSens", label: () => tr("Huruf besar-kecil dibedakan"), type: "bool", def: false }];

const OPS: Record<OpId, OpDef> = {
  trim: { label: () => tr("Pangkas spasi di tepi baris"), group: G.clean },
  collapse: { label: () => tr("Gabungkan spasi ganda"), group: G.clean },
  removeEmpty: { label: () => tr("Hapus baris kosong"), group: G.clean },
  noAccent: { label: () => tr("Hilangkan aksen (é → e)"), group: G.clean },
  dedupe: { label: () => tr("Hapus duplikat"), group: G.clean, params: [{ key: "mode", label: () => tr("Jenis"), type: "select", def: "all", opts: [["all", () => tr("Semua duplikat")], ["consecutive", () => tr("Hanya yang berurutan")]] }, { key: "ci", label: () => tr("Abaikan besar-kecil huruf"), type: "bool", def: true }] },
  sort: { label: () => tr("Urutkan"), group: G.order, params: [{ key: "how", label: () => tr("Cara"), type: "select", def: "az", opts: [["az", () => "A → Z"], ["za", () => "Z → A"], ["natural", () => tr("Alami (f2 < f10)")], ["num", () => tr("Angka naik")], ["numdesc", () => tr("Angka turun")], ["len", () => tr("Terpendek dulu")], ["lendesc", () => tr("Terpanjang dulu")]] }] },
  reverse: { label: () => tr("Balik urutan"), group: G.order, params: [{ key: "chars", label: () => tr("Balik huruf per baris (bukan urutan baris)"), type: "bool", def: false }] },
  shuffle: { label: () => tr("Acak urutan"), group: G.order },
  slice: { label: () => tr("Ambil / lewati baris"), group: G.order, params: [{ key: "mode", label: () => tr("Mode"), type: "select", def: "first", opts: [["first", () => tr("N baris pertama")], ["last", () => tr("N baris terakhir")], ["skipFirst", () => tr("Lewati N baris pertama")], ["every", () => tr("Setiap baris ke-N")]] }, { key: "n", label: () => "N", type: "number", def: "10" }] },
  number: { label: () => tr("Beri nomor"), group: G.edit, params: [{ key: "start", label: () => tr("Mulai dari"), type: "number", def: "1" }, { key: "format", label: () => tr("Format ({n} = nomor)"), type: "text", def: "{n}. " }, { key: "pad", label: () => tr("Nol di depan (01, 02…)"), type: "bool", def: false }, skip] },
  prefix: { label: () => tr("Tambah awalan"), group: G.edit, params: [{ key: "text", label: () => tr("Teks awalan"), type: "text", def: "" }, skip] },
  suffix: { label: () => tr("Tambah akhiran"), group: G.edit, params: [{ key: "text", label: () => tr("Teks akhiran"), type: "text", def: "" }, skip] },
  wrap: { label: () => tr("Apit tiap baris"), group: G.edit, params: [{ key: "left", label: () => tr("Kiri"), type: "text", def: '"' }, { key: "right", label: () => tr("Kanan"), type: "text", def: '"' }, skip] },
  case: { label: () => tr("Ubah huruf"), group: G.edit, params: [{ key: "how", label: () => tr("Jenis"), type: "select", def: "upper", opts: [["upper", () => tr("HURUF BESAR")], ["lower", () => tr("huruf kecil")], ["title", () => "Title Case"], ["sentence", () => tr("Kalimat")], ["camel", () => "camelCase"], ["pascal", () => "PascalCase"], ["snake", () => "snake_case"], ["kebab", () => "kebab-case"], ["swap", () => tr("tUKAR bESAR-kECIL")]] }] },
  replace: { label: () => tr("Cari & ganti"), group: G.edit, params: [{ key: "find", label: () => tr("Cari"), type: "text", def: "" }, { key: "rep", label: () => tr("Ganti dengan (\\n = baris baru)"), type: "text", def: "" }, ...REGEX, { key: "whole", label: () => tr("Kata utuh"), type: "bool", def: false }] },
  truncate: { label: () => tr("Potong panjang baris"), group: G.edit, params: [{ key: "n", label: () => tr("Maks karakter"), type: "number", def: "80" }, { key: "ellipsis", label: () => tr("Tambah …"), type: "bool", def: true }] },
  keep: { label: () => tr("Simpan baris yang cocok"), group: G.find, params: [{ key: "text", label: () => tr("Mengandung"), type: "text", def: "" }, ...REGEX] },
  drop: { label: () => tr("Buang baris yang cocok"), group: G.find, params: [{ key: "text", label: () => tr("Mengandung"), type: "text", def: "" }, ...REGEX] },
  extract: { label: () => tr("Ekstrak pola"), group: G.find, params: [{ key: "what", label: () => tr("Ambil"), type: "select", def: "email", opts: [["email", () => "Email"], ["url", () => "URL"], ["phone", () => tr("Nomor telepon")], ["number", () => tr("Angka")], ["hashtag", () => "#hashtag"], ["mention", () => "@mention"]] }, { key: "unique", label: () => tr("Hanya yang unik"), type: "bool", def: true }] },
  join: { label: () => tr("Gabung baris → satu baris"), group: G.conv, params: [{ key: "sep", label: () => tr("Pemisah (\\n, \\t didukung)"), type: "text", def: ", " }] },
  split: { label: () => tr("Pecah teks → baris"), group: G.conv, params: [{ key: "sep", label: () => tr("Pemisah"), type: "text", def: "," }, { key: "trim", label: () => tr("Pangkas hasil"), type: "bool", def: true }] },
  slug: { label: () => tr("Jadikan slug URL"), group: G.conv },
};

const defaults = (op: OpId): Params => Object.fromEntries((OPS[op].params ?? []).map((f) => [f.key, f.def]));
let sid = Date.now();
const mk = (op: OpId, p: Params = {}): Step => ({ id: sid++, op, p: { ...defaults(op), ...p }, on: true });

const PRESETS: { id: string; label: () => string; steps: () => Step[] }[] = [
  { id: "list", label: () => tr("Rapikan daftar"), steps: () => [mk("trim"), mk("removeEmpty"), mk("dedupe"), mk("sort", { how: "az" })] },
  { id: "email", label: () => tr("Kumpulkan email unik"), steps: () => [mk("extract", { what: "email", unique: true }), mk("case", { how: "lower" }), mk("dedupe"), mk("sort", { how: "az" })] },
  { id: "csv", label: () => tr("Daftar → satu baris (CSV)"), steps: () => [mk("trim"), mk("removeEmpty"), mk("join", { sep: "," })] },
  { id: "sql", label: () => tr("Daftar → nilai SQL IN (…)"), steps: () => [mk("trim"), mk("removeEmpty"), mk("dedupe"), mk("wrap", { left: "'", right: "'" }), mk("join", { sep: ", " })] },
  { id: "num", label: () => tr("Beri nomor & rapikan"), steps: () => [mk("trim"), mk("removeEmpty"), mk("number", { pad: true })] },
];

const download = (name: string, text: string) => downloadBlob(new Blob(["\ufeff", text], { type: "text/plain;charset=utf-8" }), name);

export function UtilityBulkText() {
  const [tab, setTab] = useState<Tab>("pipe");
  const [input, setInput] = useState("");
  const [steps, setSteps] = usePersistentState<Step[]>("gp-util-bulk-v1", [mk("trim"), mk("removeEmpty"), mk("dedupe")]);
  const [pick, setPick] = useState<OpId>("sort");
  const [note, setNote] = useState("");
  const [a, setA] = useState(""); const [b, setB] = useState(""); const [ci, setCi] = useState(true); const [trimC, setTrimC] = useState(true);

  const upd = (id: number, f: (s: Step) => Step) => setSteps((o) => o.map((s) => (s.id === id ? f(s) : s)));
  const move = (i: number, d: number) => setSteps((o) => { const x = o.slice(); const j = i + d; if (j < 0 || j >= x.length) return o; [x[i], x[j]] = [x[j], x[i]]; return x; });

  const { output, error } = useMemo(() => {
    let t = input;
    try { for (const s of steps) if (s.on) t = runOp(t, s.op, s.p); return { output: t, error: "" }; }
    catch (e) { return { output: "", error: e instanceof Error && e.message === "regex" ? tr("Pola regex tidak valid.") : tr("Teks terlalu besar (maks 2 juta karakter).") }; }
  }, [input, steps]);
  const si = useMemo(() => textStats(input), [input]);
  const so = useMemo(() => textStats(output), [output]);
  const cmp = useMemo(() => compareLists(a, b, ci, trimC), [a, b, ci, trimC]);

  const importFile = async (f: File | undefined, set: (s: string) => void) => {
    if (!f) return;
    if (f.size > 5 * 1048576) { setNote(tr("Berkas terlalu besar (maks 5 MB).")); return; }
    set((await f.text()).replace(/^\ufeff/, "")); setNote(tr("Berkas “{0}” dimuat.", f.name));
  };
  const fileBtn = (set: (s: string) => void, testid?: string) => (
    <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 focus-within:ring-2 focus-within:ring-indigo-500/40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
      <FileUp className="h-3.5 w-3.5" />{tr("Impor .txt/.csv")}<input type="file" accept=".txt,.csv,.tsv,.log,text/*" data-testid={testid} className="sr-only" onChange={(e) => { void importFile(e.target.files?.[0], set); e.target.value = ""; }} />
    </label>
  );

  const groups = useMemo(() => {
    const m = new Map<string, OpId[]>();
    (Object.keys(OPS) as OpId[]).forEach((k) => { const g = OPS[k].group(); m.set(g, [...(m.get(g) ?? []), k]); });
    return [...m.entries()];
  }, []);

  const tabs: SettingsTabDef<Tab>[] = [
    { id: "pipe", label: tr("Pipeline teks"), icon: <Wand2 className="h-4 w-4" /> },
    { id: "cmp", label: tr("Bandingkan daftar"), icon: <ListPlus className="h-4 w-4" /> },
  ];
  const stat = (s: typeof si) => tr("{0} baris · {1} kata · {2} karakter · {3} unik", s.nonEmpty, s.words, s.chars, s.unique);
  const results: [string, string[], string][] = [[tr("Gabungan (A ∪ B)"), cmp.union, "union"], [tr("Irisan (A ∩ B)"), cmp.inter, "inter"], [tr("Hanya di A (A − B)"), cmp.onlyA, "onlyA"], [tr("Hanya di B (B − A)"), cmp.onlyB, "onlyB"], [tr("Beda simetris"), cmp.sym, "sym"]];

  return (
    <PanelCard title={tr("Teks & Data Lab")} subtitle={tr("Susun langkah pengolahan teks massal — hasil langsung berubah. Cocok untuk daftar email, nama, ID, log, dan data CSV.")}>
      <SettingsTabBar tabs={tabs} active={tab} onChange={setTab} />
      {note && <p role="status" className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">{note}</p>}
      {tab === "pipe" ? (
        <div className="space-y-4">
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="space-y-2">
              <Textarea id="bulk-in" label={tr("Input (satu item per baris)")} rows={12} value={input} onChange={(e) => setInput(e.target.value)} placeholder={tr("Tempel daftar di sini…")} spellCheck={false} className="font-mono text-xs" />
              <p className="text-xs text-slate-600 dark:text-slate-300" data-testid="bulk-in-stats">{stat(si)}</p>
              <div className="flex flex-wrap gap-1.5">{fileBtn(setInput, "bulk-file")}<Btn variant="danger" className="px-3 py-1.5 text-xs" onClick={() => setInput("")}><Trash2 className="h-3.5 w-3.5" />{tr("Kosongkan")}</Btn></div>
            </div>
            <div className="space-y-2">
              <Textarea id="bulk-out" label={tr("Hasil")} rows={12} value={output} readOnly placeholder={tr("Hasil muncul di sini…")} spellCheck={false} className="font-mono text-xs" />
              <p className="text-xs text-slate-600 dark:text-slate-300" data-testid="bulk-out-stats">{stat(so)}</p>
              {error && <p role="alert" className="text-xs font-semibold text-rose-700 dark:text-rose-300" data-testid="bulk-error">{error}</p>}
              <div className="flex flex-wrap gap-1.5">
                <Btn variant="secondary" className="px-3 py-1.5 text-xs" disabled={!output} onClick={async () => setNote((await copyToClipboard(output)) ? tr("Disalin!") : tr("Gagal menyalin."))}><Copy className="h-3.5 w-3.5" />{tr("Salin")}</Btn>
                <Btn variant="secondary" className="px-3 py-1.5 text-xs" disabled={!output} onClick={() => download("gamato-hasil.txt", output)}><Download className="h-3.5 w-3.5" />.txt</Btn>
                <Btn variant="secondary" className="px-3 py-1.5 text-xs" disabled={!output} onClick={() => { setInput(output); setNote(tr("Hasil dijadikan input.")); }}><ArrowUp className="h-3.5 w-3.5" />{tr("Jadikan input")}</Btn>
              </div>
            </div>
          </div>

          <section className="rounded-2xl border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800/40" aria-label={tr("Langkah pengolahan")}>
            <div className="mb-3 flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-xs font-bold uppercase tracking-widest text-slate-600 dark:text-slate-300">{tr("Contoh cepat")}</span>
              {PRESETS.map((p) => <button key={p.id} type="button" onClick={() => setSteps(p.steps())} className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-indigo-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">{p.label()}</button>)}
            </div>
            <ol className="space-y-2" data-testid="bulk-steps">
              {steps.length === 0 && <li className="text-xs text-slate-600 dark:text-slate-300">{tr("Belum ada langkah — hasil sama dengan input. Tambahkan langkah di bawah.")}</li>}
              {steps.map((s, i) => (
                <li key={s.id} data-testid="bulk-step" data-op={s.op} className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-xs font-bold text-white">{i + 1}</span>
                    <span className="min-w-0 flex-1 text-sm font-semibold text-slate-800 dark:text-slate-100">{OPS[s.op].label()}</span>
                    <GamatoCheckbox checked={s.on} onChange={(v) => upd(s.id, (x) => ({ ...x, on: v }))} label={tr("Aktif")} />
                    <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label={tr("Naikkan langkah {0}", i + 1)} className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-30 dark:text-slate-300 dark:hover:bg-slate-800"><ArrowUp className="h-4 w-4" /></button>
                    <button type="button" onClick={() => move(i, 1)} disabled={i === steps.length - 1} aria-label={tr("Turunkan langkah {0}", i + 1)} className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-30 dark:text-slate-300 dark:hover:bg-slate-800"><ArrowDown className="h-4 w-4" /></button>
                    <button type="button" onClick={() => setSteps((o) => o.filter((x) => x.id !== s.id))} aria-label={tr("Hapus langkah {0}", i + 1)} className="rounded-lg p-1.5 text-red-700 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10"><Trash2 className="h-4 w-4" /></button>
                  </div>
                  {(OPS[s.op].params?.length ?? 0) > 0 && (
                    <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      {OPS[s.op].params!.map((f) => f.type === "bool" ? (
                        <GamatoCheckbox key={f.key} checked={s.p[f.key] === true} onChange={(v) => upd(s.id, (x) => ({ ...x, p: { ...x.p, [f.key]: v } }))} label={f.label()} />
                      ) : f.type === "select" ? (
                        <Select key={f.key} id={`st-${s.id}-${f.key}`} label={f.label()} value={String(s.p[f.key])} onChange={(e) => upd(s.id, (x) => ({ ...x, p: { ...x.p, [f.key]: e.target.value } }))}>{f.opts!.map(([v, l]) => <option key={v} value={v}>{l()}</option>)}</Select>
                      ) : (
                        <Input key={f.key} id={`st-${s.id}-${f.key}`} label={f.label()} type={f.type === "number" ? "number" : "text"} value={String(s.p[f.key] ?? "")} onChange={(e) => upd(s.id, (x) => ({ ...x, p: { ...x.p, [f.key]: e.target.value } }))} spellCheck={false} />
                      ))}
                    </div>
                  )}
                </li>
              ))}
            </ol>
            <div className="mt-3 flex flex-wrap items-end gap-2">
              <div className="min-w-[220px] flex-1">
                <label htmlFor="bulk-pick" className="mb-1.5 block text-sm font-semibold text-slate-700 dark:text-slate-300">{tr("Tambah langkah")}</label>
                <select id="bulk-pick" value={pick} onChange={(e) => setPick(e.target.value as OpId)} className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100" data-testid="bulk-pick">
                  {groups.map(([g, ids]) => <optgroup key={g} label={g}>{ids.map((k) => <option key={k} value={k}>{OPS[k].label()}</option>)}</optgroup>)}
                </select>
              </div>
              <Btn onClick={() => setSteps((o) => [...o, mk(pick)])} data-testid="bulk-add"><Plus className="h-4 w-4" />{tr("Tambah")}</Btn>
              <Btn variant="ghost" onClick={() => setSteps([])} disabled={!steps.length}>{tr("Hapus semua langkah")}</Btn>
            </div>
          </section>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2"><Textarea id="cmp-a" label={tr("Daftar A")} rows={9} value={a} onChange={(e) => setA(e.target.value)} spellCheck={false} className="font-mono text-xs" />{fileBtn(setA)}</div>
            <div className="space-y-2"><Textarea id="cmp-b" label={tr("Daftar B")} rows={9} value={b} onChange={(e) => setB(e.target.value)} spellCheck={false} className="font-mono text-xs" />{fileBtn(setB)}</div>
          </div>
          <div className="flex flex-wrap gap-4"><GamatoCheckbox checked={ci} onChange={setCi} label={tr("Abaikan besar-kecil huruf")} /><GamatoCheckbox checked={trimC} onChange={setTrimC} label={tr("Pangkas spasi tepi")} /></div>
          <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3" data-testid="cmp-results">
            {results.map(([label, list, key]) => (
              <section key={key} className="rounded-2xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900">
                <div className="mb-2 flex items-center justify-between gap-2"><h3 className="text-xs font-bold text-slate-800 dark:text-slate-100">{label} <span className="text-slate-600 dark:text-slate-300" data-count={key}>({list.length})</span></h3>
                  <div className="flex gap-0.5"><button type="button" disabled={!list.length} onClick={async () => setNote((await copyToClipboard(list.join("\n"))) ? tr("Disalin!") : tr("Gagal menyalin."))} aria-label={tr("Salin {0}", label)} className="rounded p-1 text-slate-600 hover:bg-slate-100 disabled:opacity-30 dark:text-slate-300 dark:hover:bg-slate-800"><Copy className="h-3.5 w-3.5" /></button>
                    <button type="button" disabled={!list.length} onClick={() => download(`gamato-${key}.txt`, list.join("\n"))} aria-label={tr("Unduh {0}", label)} className="rounded p-1 text-slate-600 hover:bg-slate-100 disabled:opacity-30 dark:text-slate-300 dark:hover:bg-slate-800"><Download className="h-3.5 w-3.5" /></button></div></div>
                <pre className="max-h-44 overflow-auto whitespace-pre-wrap break-words font-mono text-xs text-slate-700 dark:text-slate-200" data-list={key}>{list.join("\n") || "—"}</pre>
              </section>
            ))}
          </div>
        </div>
      )}
    </PanelCard>
  );
}
