import { useState } from "react";
import { Copy, Download, RefreshCw } from "lucide-react";
import { Btn, Input, Select } from "@/components/ui/primitives";
import { GamatoCheckbox } from "@/components/ui/GamatoCheckbox";
import { PanelCard } from "@/components/ui/PanelCard";
import { usePersistentState } from "@/hooks/usePersistentState";
import { dotVariants, isEmail, plusAliases, randomAliases } from "@/lib/urlTools";
import { copyToClipboard } from "@/lib/utilityHelpers";
import { downloadBlob } from "@/lib/file";
import { tr } from "@/i18n";

type Mode = "plus" | "dots" | "random";
interface S { mode: Mode; email: string; label: string; domain: string; prefix: string; count: number; date: boolean }

export function UtilityAliasEmail() {
  const [s, setS] = usePersistentState<S>("gp-util-alias-v1", { mode: "plus", email: "", label: "", domain: "example.com", prefix: "gp", count: 5, date: true });
  const p = (x: Partial<S>) => setS((o) => ({ ...o, ...x }));
  const [list, setList] = useState<string[]>([]);
  const [msg, setMsg] = useState("");

  const generate = () => {
    const n = Math.max(1, Math.min(50, Math.floor(s.count) || 1));
    setMsg("");
    if (s.mode === "random") { if (!/^[^\s@]+\.[^\s@]{2,}$/.test(s.domain.trim().replace(/^@/, ""))) { setList([]); setMsg(tr("Domain tidak valid.")); return; } setList(randomAliases(s.domain, s.prefix, n)); return; }
    if (!isEmail(s.email)) { setList([]); setMsg(tr("Masukkan email utama yang valid.")); return; }
    if (s.mode === "plus") { setList(plusAliases(s.email, s.label, n, s.date)); return; }
    if (!/@(gmail|googlemail)\.com$/i.test(s.email.trim())) setMsg(tr("Catatan: trik titik hanya berlaku di Gmail."));
    const v = dotVariants(s.email, n);
    setList(v);
    if (!v.length) setMsg(tr("Nama terlalu pendek untuk dibuat varian titik."));
  };
  const copy = async (t: string) => setMsg((await copyToClipboard(t)) ? tr("Disalin!") : tr("Gagal menyalin."));

  return (
    <PanelCard title={tr("Alias & Temp Email Planner")} subtitle={tr("Buat alamat alias untuk mendaftar di layanan: plus-address, varian titik Gmail, atau alamat acak untuk domain/forwarder milikmu")}>
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(280px,420px)_minmax(0,1fr)]">
        <div className="space-y-3">
          <Select id="alias-mode" label={tr("Jenis alias")} value={s.mode} onChange={(e) => p({ mode: e.target.value as Mode })}>
            <option value="plus">{tr("Plus-address (nama+label@domain)")}</option><option value="dots">{tr("Varian titik Gmail (n.a.m.a@gmail.com)")}</option><option value="random">{tr("Acak untuk domain sendiri (catch-all)")}</option>
          </Select>
          {s.mode !== "random" ? <Input id="alias-email" label={tr("Email utama")} type="email" value={s.email} onChange={(e) => p({ email: e.target.value.trim() })} placeholder="nama@gmail.com" autoComplete="off" /> : (
            <div className="grid grid-cols-2 gap-3"><Input id="alias-domain" label={tr("Domain")} value={s.domain} onChange={(e) => p({ domain: e.target.value })} placeholder="domainku.id" /><Input id="alias-prefix" label={tr("Awalan")} value={s.prefix} onChange={(e) => p({ prefix: e.target.value })} /></div>
          )}
          {s.mode === "plus" && <><Input id="alias-label" label={tr("Label (mis. nama layanan)")} value={s.label} onChange={(e) => p({ label: e.target.value })} placeholder={tr("toko-online")} /><GamatoCheckbox checked={s.date} onChange={(v) => p({ date: v })} label={tr("Sertakan tanggal")} /></>}
          <div><label htmlFor="alias-count" className="mb-1.5 block text-sm font-semibold text-slate-700 dark:text-slate-300">{tr("Jumlah alias")}</label><input id="alias-count" type="number" min={1} max={50} value={s.count} onChange={(e) => p({ count: Math.max(1, Math.min(50, Math.floor(Number(e.target.value)) || 1)) })} className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100" /></div>
          <Btn onClick={generate} data-testid="alias-go" className="w-full gap-2"><RefreshCw className="h-4 w-4" />{tr("Buat alias")}</Btn>
          <p className="text-xs text-slate-600 dark:text-slate-300">{tr("Gamato Piranti tidak membuat kotak masuk. Alias plus/titik masuk ke inbox utamamu; alamat acak butuh domain dengan catch-all atau layanan forwarder.")}</p>
        </div>
        <div className="min-w-0 space-y-3">
          {msg && <p role="status" className="text-xs font-semibold text-amber-800 dark:text-amber-200" data-testid="alias-msg">{msg}</p>}
          {list.length > 0 && <>
            <ul className="space-y-2" data-testid="alias-list">{list.map((a, i) => <li key={a + i} className="flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-emerald-300"><code className="min-w-0 flex-1 break-all font-mono text-sm" data-testid="alias-value">{a}</code><button type="button" aria-label={tr("Salin alias #{0}", i + 1)} onClick={() => void copy(a)} className="rounded-lg p-1.5 text-emerald-200 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"><Copy className="h-4 w-4" /></button></li>)}</ul>
            <div className="flex gap-1.5"><Btn variant="secondary" className="px-3 py-2 text-xs" onClick={() => void copy(list.join("\n"))}><Copy className="h-3.5 w-3.5" />{tr("Salin semua")}</Btn><Btn variant="secondary" className="px-3 py-2 text-xs" onClick={() => downloadBlob(new Blob([list.join("\n")], { type: "text/plain;charset=utf-8" }), "gamato-alias.txt")}><Download className="h-3.5 w-3.5" />.txt</Btn></div>
          </>}
        </div>
      </div>
    </PanelCard>
  );
}
