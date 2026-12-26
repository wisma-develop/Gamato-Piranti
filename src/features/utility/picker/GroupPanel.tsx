import { useState } from "react";
import { Copy, Crown, Download, ListOrdered, RotateCcw, Shuffle, Users } from "lucide-react";
import { Btn, Input, Select, Textarea } from "@/components/ui/primitives";
import { GamatoCheckbox } from "@/components/ui/GamatoCheckbox";
import { usePersistentState } from "@/hooks/usePersistentState";
import { randInt, shuffle, splitGroups } from "@/lib/pickEngine";
import { beep, unlockAudio } from "@/lib/alarmSound";
import { cn } from "@/utils/cn";
import { pick, tr } from "@/i18n";
import { Box, Chip, NumField, PanelFrame, copyText, csvCell, saveText, usePick } from "./pickerShared";

interface GState { sub: "groups" | "order"; names: string; mode: "groups" | "size"; value: number; prefix: string; leaders: boolean; balanced: boolean }
const initial = (): GState => ({
  sub: "groups",
  names: pick("Budi\nSiti\nAndi\nDewi\nRudi\nLina\nTono\nMaya\nFajar\nNita\nHendra\nRara", "Alex\nSam\nJordan\nTaylor\nRiley\nCasey\nMorgan\nAvery\nQuinn\nJamie\nDrew\nSkyler"),
  mode: "groups", value: 3, prefix: pick("Tim", "Team"), leaders: false, balanced: true,
});

const parseNames = (t: string) => t.split(/\r?\n/).map((x) => x.trim()).filter(Boolean).slice(0, 5000);

export function GroupPanel() {
  const ctx = usePick();
  const [s, setS, resetS] = usePersistentState<GState>("gp-picker-group-v1", initial());
  const patch = (p: Partial<GState>) => setS((o) => ({ ...o, ...p }));
  const [groups, setGroups] = useState<{ name: string; members: string[]; leader: number }[] | null>(null);
  const [order, setOrder] = useState<string[] | null>(null);
  const names = parseNames(s.names);

  const doGroups = () => {
    unlockAudio();
    if (names.length < 1) return;
    const g = splitGroups(names, s.mode, s.value, ctx.rng, s.balanced);
    const res = g.map((members, i) => ({ name: `${s.prefix.trim() || tr("Tim")} ${i + 1}`, members, leader: s.leaders && members.length ? randInt(ctx.rng, members.length) : -1 }));
    setGroups(res);
    ctx.addHistory({ mode: tr("Kelompok"), title: ctx.title, results: res.map((r) => `${r.name}: ${r.members.join(", ")}`), seed: ctx.seed || undefined });
    if (ctx.sound) beep(600, 100, ctx.volume * 0.5);
    ctx.confetti();
  };
  const doOrder = () => {
    unlockAudio();
    if (names.length < 1) return;
    const o = shuffle(names, ctx.rng);
    setOrder(o);
    ctx.addHistory({ mode: tr("Urutan"), title: ctx.title, results: o, seed: ctx.seed || undefined });
    if (ctx.sound) beep(600, 100, ctx.volume * 0.5);
  };

  const groupsText = () => (groups ?? []).map((g) => `${g.name}\n${g.members.map((m, i) => `- ${m}${i === g.leader ? ` (${tr("Ketua")})` : ""}`).join("\n")}`).join("\n\n");
  const groupsCsv = () => ["Kelompok,Nama,Peran", ...(groups ?? []).flatMap((g) => g.members.map((m, i) => `${csvCell(g.name)},${csvCell(m)},${i === g.leader ? "Ketua" : ""}`))].join("\r\n");

  const editor = (
    <>
      <Box title={tr("Jenis")}>
        <div className="flex gap-1.5">
          <Chip active={s.sub === "groups"} onClick={() => patch({ sub: "groups" })}>{tr("Bagi kelompok")}</Chip>
          <Chip active={s.sub === "order"} onClick={() => patch({ sub: "order" })}>{tr("Urutan giliran")}</Chip>
        </div>
      </Box>
      <Box title={tr("Daftar nama")}>
        <Textarea id="group-names" label={tr("Satu nama per baris")} rows={9} value={s.names} onChange={(e) => patch({ names: e.target.value })} spellCheck={false} />
        <p className="text-xs text-slate-500 dark:text-slate-400">{tr("{0} nama", names.length)}</p>
      </Box>
      {s.sub === "groups" && (
        <Box title={tr("Pembagian")}>
          <div className="grid grid-cols-2 gap-3">
            <Select label={tr("Cara bagi")} value={s.mode} onChange={(e) => patch({ mode: e.target.value as GState["mode"] })}>
              <option value="groups">{tr("Jumlah kelompok")}</option>
              <option value="size">{tr("Anggota per kelompok")}</option>
            </Select>
            <NumField id="group-value" label={s.mode === "groups" ? tr("Jumlah kelompok") : tr("Anggota per kelompok")} value={s.value} min={1} max={500} onChange={(v) => patch({ value: Math.floor(v) })} />
          </div>
          <Input label={tr("Awalan nama kelompok")} value={s.prefix} maxLength={20} onChange={(e) => patch({ prefix: e.target.value })} />
          <GamatoCheckbox checked={s.leaders} onChange={(v) => patch({ leaders: v })} label={tr("Tunjuk ketua kelompok secara acak")} />
          {s.mode === "size" && <GamatoCheckbox checked={s.balanced} onChange={(v) => patch({ balanced: v })} label={tr("Ratakan jumlah anggota (sisa tidak menumpuk di kelompok terakhir)")} />}
        </Box>
      )}
      <Btn variant="ghost" className="px-3 py-1.5 text-xs" onClick={() => { resetS(); setGroups(null); setOrder(null); }}><RotateCcw className="h-3.5 w-3.5" />{tr("Atur ulang alat")}</Btn>
    </>
  );

  const stageArea = (
    <div className="rounded-3xl border border-indigo-200 bg-gradient-to-br from-indigo-50 via-white to-emerald-50 p-5 text-slate-900 shadow-sm dark:border-indigo-500/30 dark:from-slate-900 dark:via-slate-900 dark:to-indigo-950 dark:text-white">
      <div className="mb-4 flex flex-wrap items-center justify-center gap-2">
        {s.sub === "groups" ? (
          <>
            <Btn onClick={doGroups} disabled={!names.length} data-testid="group-go" className="px-8 py-3 text-base">{groups ? <Shuffle className="h-5 w-5" /> : <Users className="h-5 w-5" />}{groups ? tr("Acak ulang") : tr("Bagi sekarang")}</Btn>
            <Btn variant="secondary" disabled={!groups} onClick={async () => { await copyText(groupsText()); }} className="py-3"><Copy className="h-4 w-4" />{tr("Salin")}</Btn>
            <Btn variant="secondary" disabled={!groups} onClick={() => saveText("gamato-kelompok.csv", groupsCsv(), "text/csv")} className="py-3"><Download className="h-4 w-4" />CSV</Btn>
          </>
        ) : (
          <>
            <Btn onClick={doOrder} disabled={!names.length} data-testid="order-go" className="px-8 py-3 text-base"><ListOrdered className="h-5 w-5" />{order ? tr("Acak ulang") : tr("Acak urutan")}</Btn>
            <Btn variant="secondary" disabled={!order} onClick={async () => { await copyText((order ?? []).map((n, i) => `${i + 1}. ${n}`).join("\n")); }} className="py-3"><Copy className="h-4 w-4" />{tr("Salin")}</Btn>
          </>
        )}
      </div>
      {s.sub === "groups" ? (
        groups ? (
          <div className={cn("grid gap-3", ctx.stage ? "grid-cols-[repeat(auto-fit,minmax(260px,1fr))]" : "grid-cols-[repeat(auto-fit,minmax(200px,1fr))]")} data-testid="group-results">
            {groups.map((g, gi) => (
              <section key={gi} className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200 dark:bg-slate-800 dark:ring-slate-700" aria-label={g.name}>
                <h3 className="mb-2 flex items-center justify-between text-sm font-extrabold text-indigo-700 dark:text-indigo-300"><span>{g.name}</span><span className="text-xs font-semibold text-slate-500 dark:text-slate-400">{g.members.length}</span></h3>
                <ul className="space-y-1 text-sm text-slate-800 dark:text-slate-100">
                  {g.members.map((m, i) => <li key={i} className="flex items-center gap-1.5">{i === g.leader ? <Crown className="h-3.5 w-3.5 shrink-0 text-amber-500" aria-label={tr("Ketua")} /> : <span className="h-3.5 w-3.5 shrink-0" />}<span className={cn("truncate", i === g.leader && "font-bold")}>{m}</span></li>)}
                </ul>
              </section>
            ))}
          </div>
        ) : <p className="py-10 text-center text-sm text-slate-600 dark:text-slate-300">{tr("Isi daftar nama lalu tekan “Bagi sekarang”")}</p>
      ) : order ? (
        <ol className="mx-auto grid max-w-3xl gap-2 sm:grid-cols-2" data-testid="order-results">
          {order.map((n, i) => <li key={i} className="flex items-center gap-3 rounded-xl bg-white px-3 py-2 text-sm font-semibold shadow-sm ring-1 ring-slate-200 dark:bg-slate-800 dark:ring-slate-700"><span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-indigo-600 text-xs font-extrabold text-white tabular-nums">{i + 1}</span><span className="truncate">{n}</span></li>)}
        </ol>
      ) : <p className="py-10 text-center text-sm text-slate-600 dark:text-slate-300">{tr("Isi daftar nama lalu tekan “Acak urutan”")}</p>}
    </div>
  );
  return <PanelFrame editor={editor} stageArea={stageArea} />;
}
