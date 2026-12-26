import { useMemo, useState } from "react";
import { Copy, Download, Eye, EyeOff, Gift, RotateCcw, Share2 } from "lucide-react";
import { Btn, Input, Textarea } from "@/components/ui/primitives";
import { GamatoCheckbox } from "@/components/ui/GamatoCheckbox";
import { usePersistentState } from "@/hooks/usePersistentState";
import { secretSanta } from "@/lib/pickEngine";
import { unlockAudio, beep } from "@/lib/alarmSound";
import { pick, tr } from "@/i18n";
import { Box, PanelFrame, copyText, csvCell, saveText, usePick } from "./pickerShared";

interface SState { names: string; rules: string; symmetric: boolean; budget: string; date: string }
const initial = (): SState => ({
  names: pick("Budi\nSiti\nAndi\nDewi\nRudi\nLina", "Alex\nSam\nJordan\nTaylor\nRiley\nCasey"),
  rules: "", symmetric: true, budget: "", date: "",
});

export function SantaPanel() {
  const ctx = usePick();
  const [s, setS, resetS] = usePersistentState<SState>("gp-picker-santa-v1", initial());
  const patch = (p: Partial<SState>) => setS((o) => ({ ...o, ...p }));
  const [pairs, setPairs] = useState<number[] | null>(null);
  const [shownRows, setShownRows] = useState<Set<number>>(new Set());
  const [err, setErr] = useState("");
  const [dupNote, setDupNote] = useState("");

  const names = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const raw of s.names.split(/\r?\n/)) {
      const n = raw.trim();
      if (!n) continue;
      const k = n.toLowerCase();
      if (seen.has(k)) continue;
      seen.add(k); out.push(n);
    }
    return out.slice(0, 500);
  }, [s.names]);

  const message = (giver: string, receiver: string) => {
    const extra = [s.budget.trim() && tr("Batas harga: {0}.", s.budget.trim()), s.date.trim() && tr("Tukar kado: {0}.", s.date.trim())].filter(Boolean).join(" ");
    return tr("Halo {0}! 🎁 Kamu jadi Secret Santa untuk {1}. Rahasiakan ya!", giver, receiver) + (extra ? ` ${extra}` : "");
  };

  const generate = () => {
    unlockAudio();
    setErr(""); setShownRows(new Set());
    const raw = s.names.split(/\r?\n/).map((x) => x.trim()).filter(Boolean).length;
    setDupNote(raw > names.length ? tr("{0} nama kembar diabaikan.", raw - names.length) : "");
    if (names.length < 2) { setPairs(null); setErr(tr("Minimal 2 peserta berbeda.")); return; }
    const idx = new Map(names.map((n, i) => [n.toLowerCase(), i]));
    const forb = new Set<string>();
    let unknown = 0;
    for (const line of s.rules.split(/\r?\n/)) {
      const m = line.split(/\s*(?:-|–|—|>|→)\s*/);
      if (m.length !== 2 || !m[0].trim() || !m[1].trim()) continue;
      const a = idx.get(m[0].trim().toLowerCase()), b = idx.get(m[1].trim().toLowerCase());
      if (a === undefined || b === undefined) { unknown++; continue; }
      forb.add(`${a}>${b}`);
      if (s.symmetric) forb.add(`${b}>${a}`);
    }
    const res = secretSanta(names.length, forb, ctx.rng);
    if (!res) { setPairs(null); setErr(tr("Tidak ada susunan yang memenuhi aturan. Kurangi larangan atau tambah peserta.")); return; }
    if (unknown) setDupNote((d) => `${d} ${tr("{0} aturan dilewati (nama tidak ditemukan).", unknown)}`.trim());
    setPairs(res);
    ctx.addHistory({ mode: "Secret Santa", title: ctx.title, results: [tr("{0} pasangan dibuat (penerima dirahasiakan)", names.length)], seed: ctx.seed || undefined });
    if (ctx.sound) beep(700, 120, ctx.volume * 0.5);
    ctx.confetti();
  };

  const toggle = (i: number) => setShownRows((p) => { const n = new Set(p); if (n.has(i)) n.delete(i); else n.add(i); return n; });
  const csv = () => ["Pemberi,Penerima", ...(pairs ?? []).map((r, g) => `${csvCell(names[g])},${csvCell(names[r])}`)].join("\r\n");

  const editor = (
    <>
      <Box title={tr("Peserta")}>
        <Textarea id="santa-names" label={tr("Satu nama per baris")} rows={8} value={s.names} onChange={(e) => patch({ names: e.target.value })} spellCheck={false} />
        <p className="text-xs text-slate-500 dark:text-slate-400">{tr("{0} peserta", names.length)}</p>
      </Box>
      <Box title={tr("Aturan (opsional)")}>
        <Textarea id="santa-rules" label={tr("Larangan: “A - B” = A tidak boleh memberi ke B")} rows={3} value={s.rules} onChange={(e) => patch({ rules: e.target.value })} placeholder="Budi - Siti" spellCheck={false} />
        <GamatoCheckbox checked={s.symmetric} onChange={(v) => patch({ symmetric: v })} label={tr("Larangan berlaku dua arah (pasangan / saudara)")} />
      </Box>
      <Box title={tr("Info untuk pesan")}>
        <div className="grid grid-cols-2 gap-3">
          <Input label={tr("Batas harga")} value={s.budget} onChange={(e) => patch({ budget: e.target.value })} placeholder="Rp100.000" />
          <Input label={tr("Tanggal tukar kado")} value={s.date} onChange={(e) => patch({ date: e.target.value })} placeholder="25 Des" />
        </div>
      </Box>
      <Btn variant="ghost" className="px-3 py-1.5 text-xs" onClick={() => { resetS(); setPairs(null); }}><RotateCcw className="h-3.5 w-3.5" />{tr("Atur ulang alat")}</Btn>
    </>
  );

  const stageArea = (
    <div className="rounded-3xl border border-rose-200 bg-gradient-to-br from-rose-50 via-white to-emerald-50 p-5 text-slate-900 shadow-sm dark:border-rose-500/30 dark:from-slate-900 dark:via-slate-900 dark:to-rose-950 dark:text-white">
      <div className="mb-4 flex flex-wrap items-center justify-center gap-2">
        <Btn onClick={generate} data-testid="santa-go" className="px-8 py-3 text-base"><Gift className="h-5 w-5" />{pairs ? tr("Undi ulang") : tr("Undi Secret Santa")}</Btn>
        <Btn variant="secondary" disabled={!pairs} onClick={() => setShownRows(new Set())} className="py-3"><EyeOff className="h-4 w-4" />{tr("Sembunyikan semua")}</Btn>
        <Btn variant="secondary" disabled={!pairs} onClick={() => saveText("gamato-secret-santa.csv", csv(), "text/csv")} className="py-3"><Download className="h-4 w-4" />CSV</Btn>
      </div>
      {err && <p role="alert" className="mb-3 text-center text-sm font-semibold text-rose-600 dark:text-rose-400">{err}</p>}
      {dupNote && <p role="status" className="mb-3 text-center text-xs text-slate-600 dark:text-slate-300">{dupNote}</p>}
      {pairs ? (
        <>
          <p className="mb-3 text-center text-xs text-slate-600 dark:text-slate-300">{tr("Penerima disembunyikan. Serahkan perangkat ke tiap peserta untuk menekan “Lihat”, atau kirim pesannya satu per satu.")}</p>
          <ul className="mx-auto max-w-2xl space-y-2" data-testid="santa-results">
            {pairs.map((r, g) => (
              <li key={g} className="flex flex-wrap items-center gap-2 rounded-xl bg-white px-3 py-2.5 shadow-sm ring-1 ring-slate-200 dark:bg-slate-800 dark:ring-slate-700">
                <span className="min-w-0 flex-1 truncate text-sm font-bold">{names[g]}</span>
                <span className="text-slate-400" aria-hidden="true">→</span>
                <span className="min-w-[7rem] flex-1 truncate text-sm font-semibold text-rose-600 dark:text-rose-300" data-testid="santa-receiver">{shownRows.has(g) ? names[r] : "••••••"}</span>
                <button type="button" onClick={() => toggle(g)} aria-label={shownRows.has(g) ? tr("Sembunyikan penerima {0}", names[g]) : tr("Lihat penerima {0}", names[g])} className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-700">{shownRows.has(g) ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button>
                <button type="button" onClick={async () => { await copyText(message(names[g], names[r])); }} aria-label={tr("Salin pesan untuk {0}", names[g])} className="rounded-lg p-1.5 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-700"><Copy className="h-4 w-4" /></button>
                <a href={`https://wa.me/?text=${encodeURIComponent(message(names[g], names[r]))}`} target="_blank" rel="noopener noreferrer" aria-label={tr("Kirim pesan untuk {0} lewat WhatsApp", names[g])} className="rounded-lg p-1.5 text-emerald-700 hover:bg-emerald-50 dark:text-emerald-300 dark:hover:bg-slate-700"><Share2 className="h-4 w-4" /></a>
              </li>
            ))}
          </ul>
        </>
      ) : !err && <p className="py-10 text-center text-sm text-slate-600 dark:text-slate-300">{tr("Isi peserta lalu tekan “Undi Secret Santa”")}</p>}
    </div>
  );
  return <PanelFrame editor={editor} stageArea={stageArea} />;
}
