import { useCallback, useEffect, useMemo, useState } from "react";
import { Copy, Dices, Download, Eye, EyeOff, Fingerprint, KeyRound, RefreshCw, ShieldCheck, Type } from "lucide-react";
import { Btn, Input, Select } from "@/components/ui/primitives";
import { GamatoCheckbox } from "@/components/ui/GamatoCheckbox";
import { GamatoSlider } from "@/components/ui/GamatoSlider";
import { PanelCard } from "@/components/ui/PanelCard";
import { SettingsTabBar, type SettingsTabDef } from "@/components/ui/SettingsTabs";
import { usePersistentState } from "@/hooks/usePersistentState";
import { copyToClipboard } from "@/lib/utilityHelpers";
import { downloadBlob } from "@/lib/file";
import { LOCALE, tr } from "@/i18n";
import { crackSeconds, defaultPhrase, defaultPw, entropyBits, genPassphrase, genPassword, genPin, genToken, poolSize, ratePassword, uuidV4, uuidV7, type PhraseOpts, type PwOpts, type TokenFormat } from "@/lib/passgen";

type Tab = "pw" | "phrase" | "pin" | "token" | "check";
interface S { tab: Tab; pw: PwOpts; phrase: PhraseOpts; pinLen: number; pinNoPattern: boolean; tokBytes: number; tokFmt: TokenFormat; count: number; uuid: "v4" | "v7" }
const initial = (): S => ({ tab: "pw", pw: defaultPw(), phrase: defaultPhrase(), pinLen: 6, pinNoPattern: true, tokBytes: 32, tokFmt: "hex", count: 1, uuid: "v4" });

const LEVEL = [
  { name: () => tr("Sangat lemah"), bar: "bg-red-500", text: "text-red-700 dark:text-red-300" },
  { name: () => tr("Lemah"), bar: "bg-orange-500", text: "text-orange-700 dark:text-orange-300" },
  { name: () => tr("Sedang"), bar: "bg-amber-500", text: "text-amber-700 dark:text-amber-300" },
  { name: () => tr("Kuat"), bar: "bg-lime-500", text: "text-lime-700 dark:text-lime-300" },
  { name: () => tr("Sangat kuat"), bar: "bg-emerald-500", text: "text-emerald-700 dark:text-emerald-300" },
];

function humanTime(sec: number): string {
  const n = (v: number, d = 0) => v.toLocaleString(LOCALE, { maximumFractionDigits: d });
  if (sec < 1) return tr("seketika");
  if (sec < 60) return tr("{0} detik", n(sec));
  if (sec < 3600) return tr("{0} menit", n(sec / 60));
  if (sec < 86400) return tr("{0} jam", n(sec / 3600));
  if (sec < 86400 * 365) return tr("{0} hari", n(sec / 86400));
  const y = sec / (86400 * 365);
  if (y < 1e3) return tr("{0} tahun", n(y));
  if (y < 1e6) return tr("{0} ribu tahun", n(y / 1e3));
  if (y < 1e9) return tr("{0} juta tahun", n(y / 1e6));
  if (y < 1e12) return tr("{0} miliar tahun", n(y / 1e9));
  return tr("lebih dari 1 triliun tahun");
}

function Meter({ bits, level }: { bits: number; level: number }) {
  return (
    <div role="img" aria-label={tr("Kekuatan: {0}, sekitar {1} bit", LEVEL[level].name(), Math.round(bits))} data-testid="pw-meter">
      <div className="flex gap-1">{LEVEL.map((l, i) => <span key={i} className={`h-2 flex-1 rounded-full ${i <= level ? l.bar : "bg-slate-200 dark:bg-slate-700"}`} />)}</div>
      <p className={`mt-1 text-xs font-bold ${LEVEL[level].text}`} data-testid="pw-level">{LEVEL[level].name()} · {Math.round(bits)} {tr("bit")} · {tr("perkiraan tebak offline: {0}", humanTime(crackSeconds(bits)))}</p>
    </div>
  );
}

export function UtilityPasswordToken() {
  const [s, setS, resetS] = usePersistentState<S>("gp-util-pass-v1", initial());
  const p = (x: Partial<S>) => setS((o) => ({ ...o, ...x }));
  const pw = (x: Partial<PwOpts>) => setS((o) => ({ ...o, pw: { ...o.pw, ...x } }));
  const [list, setList] = useState<string[]>([]);
  const [bits, setBits] = useState(0);
  const [info, setInfo] = useState("");
  const [uuids, setUuids] = useState<string[]>([]);
  const [show, setShow] = useState(true);
  const [check, setCheck] = useState("");
  const [showCheck, setShowCheck] = useState(false);

  const generate = useCallback(() => {
    const n = Math.max(1, Math.min(50, Math.floor(s.count)));
    const out: string[] = [];
    let b = 0;
    for (let i = 0; i < n; i++) {
      if (s.tab === "pw") { const v = genPassword(s.pw); if (v) { out.push(v); b = entropyBits(poolSize(s.pw), v.length); } }
      else if (s.tab === "phrase") { const r = genPassphrase(s.phrase); out.push(r.text); b = r.bits; }
      else if (s.tab === "pin") { const v = genPin(s.pinLen, s.pinNoPattern); if (v) { out.push(v); b = s.pinLen * Math.log2(10); } }
      else if (s.tab === "token") { const v = genToken(s.tokBytes, s.tokFmt); out.push(v); b = s.tokFmt === "alnum" ? s.tokBytes * Math.log2(62) : s.tokBytes * 8; }
    }
    setList(out); setBits(b); setInfo("");
  }, [s.tab, s.pw, s.phrase, s.pinLen, s.pinNoPattern, s.tokBytes, s.tokFmt, s.count]);
  // buat otomatis saat opsi/jenis berubah
  useEffect(() => { if (s.tab !== "check") generate(); }, [generate, s.tab]);

  const genUuids = useCallback(() => { const n = Math.max(1, Math.min(50, Math.floor(s.count))); setUuids(Array.from({ length: n }, () => (s.uuid === "v7" ? uuidV7() : uuidV4()))); }, [s.count, s.uuid]);
  useEffect(() => { if (s.tab === "token") genUuids(); }, [genUuids, s.tab]);

  const copy = async (t: string, label = "") => setInfo((await copyToClipboard(t)) ? tr("{0}Disalin!", label) : tr("Gagal menyalin."));
  const rating = useMemo(() => ratePassword(check), [check]);
  const noChars = s.tab === "pw" && list.length === 0;

  const tabs: SettingsTabDef<Tab>[] = [
    { id: "pw", label: tr("Kata sandi"), icon: <KeyRound className="h-4 w-4" /> },
    { id: "phrase", label: tr("Frasa sandi"), icon: <Type className="h-4 w-4" /> },
    { id: "pin", label: "PIN", icon: <Dices className="h-4 w-4" /> },
    { id: "token", label: tr("Token & UUID"), icon: <Fingerprint className="h-4 w-4" /> },
    { id: "check", label: tr("Cek kekuatan"), icon: <ShieldCheck className="h-4 w-4" /> },
  ];
  const countField = (
    <div><label htmlFor="pw-count" className="mb-1.5 block text-sm font-semibold text-slate-700 dark:text-slate-300">{tr("Jumlah dibuat")}</label>
      <input id="pw-count" type="number" min={1} max={50} value={s.count} onChange={(e) => p({ count: Math.max(1, Math.min(50, Math.floor(Number(e.target.value)) || 1)) })} className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100" /></div>
  );

  const outputs = (
    <div className="min-w-0 space-y-3">
      {noChars ? <p role="alert" className="rounded-2xl border-2 border-dashed border-amber-300 p-6 text-center text-sm font-semibold text-amber-800 dark:border-amber-500/40 dark:text-amber-200" data-testid="pw-empty">{tr("Tidak ada karakter yang tersedia — pilih minimal satu jenis karakter.")}</p> : (
        <>
          <ul className="space-y-2" data-testid="pw-list">
            {list.map((v, i) => (
              <li key={i} className="flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-emerald-300">
                <code className="min-w-0 flex-1 break-all font-mono text-sm" data-testid="pw-value">{show || s.tab !== "pw" ? v : "•".repeat(v.length)}</code>
                <button type="button" onClick={() => void copy(v)} aria-label={tr("Salin #{0}", i + 1)} className="rounded-lg p-1.5 text-emerald-200 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"><Copy className="h-4 w-4" /></button>
              </li>
            ))}
          </ul>
          {bits > 0 && s.tab !== "pin" && <Meter bits={bits} level={bits < 28 ? 0 : bits < 40 ? 1 : bits < 60 ? 2 : bits < 80 ? 3 : 4} />}
          {s.tab === "pin" && <p className="text-xs text-slate-600 dark:text-slate-300">{tr("PIN hanya aman bila perangkat/layanan membatasi percobaan salah.")}</p>}
          <div className="flex flex-wrap gap-1.5">
            <Btn onClick={generate} data-testid="pw-regen" className="px-4 py-2 text-xs"><RefreshCw className="h-3.5 w-3.5" />{tr("Buat ulang")}</Btn>
            <Btn variant="secondary" className="px-3 py-2 text-xs" onClick={() => void copy(list.join("\n"), list.length > 1 ? tr("Semua ") : "")}><Copy className="h-3.5 w-3.5" />{list.length > 1 ? tr("Salin semua") : tr("Salin")}</Btn>
            <Btn variant="secondary" className="px-3 py-2 text-xs" onClick={() => downloadBlob(new Blob([list.join("\n")], { type: "text/plain;charset=utf-8" }), "gamato-sandi.txt")}><Download className="h-3.5 w-3.5" />.txt</Btn>
            {s.tab === "pw" && <Btn variant="ghost" className="px-3 py-2 text-xs" onClick={() => setShow((v) => !v)}>{show ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}{show ? tr("Sembunyikan") : tr("Tampilkan")}</Btn>}
          </div>
        </>
      )}
      {info && <p role="status" className="text-xs font-semibold text-emerald-700 dark:text-emerald-300" data-testid="pw-info">{info}</p>}
    </div>
  );

  return (
    <PanelCard title={tr("Password & Token Generator")} subtitle={tr("Kata sandi, frasa sandi, PIN, token, dan UUID acak berbasis Web Crypto — tanpa bias, tidak pernah dikirim ke server")}>
      <SettingsTabBar tabs={tabs} active={s.tab} onChange={(id) => p({ tab: id })} />

      {s.tab === "pw" && (
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(280px,400px)_minmax(0,1fr)]">
          <div className="space-y-3">
            <div>
              <div className="mb-1 flex justify-between text-sm font-semibold text-slate-700 dark:text-slate-300"><span>{tr("Panjang")}</span><span className="text-indigo-700 dark:text-indigo-300" data-testid="pw-len-value">{s.pw.length}</span></div>
              <GamatoSlider min={4} max={128} value={s.pw.length} onChange={(v) => pw({ length: v })} aria-label={tr("Panjang")} />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <GamatoCheckbox checked={s.pw.upper} onChange={(v) => pw({ upper: v })} label={tr("Huruf besar (A–Z)")} />
              <GamatoCheckbox checked={s.pw.lower} onChange={(v) => pw({ lower: v })} label={tr("Huruf kecil (a–z)")} />
              <GamatoCheckbox checked={s.pw.digit} onChange={(v) => pw({ digit: v })} label={tr("Angka (0–9)")} />
              <GamatoCheckbox checked={s.pw.symbol} onChange={(v) => pw({ symbol: v })} label={tr("Simbol")} />
            </div>
            <GamatoCheckbox checked={s.pw.noAmbiguous} onChange={(v) => pw({ noAmbiguous: v })} label={tr("Hindari karakter mirip (I l 1 O 0 o …)")} />
            <GamatoCheckbox checked={s.pw.noRepeat} onChange={(v) => pw({ noRepeat: v })} label={tr("Tanpa karakter kembar berurutan")} />
            <GamatoCheckbox checked={s.pw.startLetter} onChange={(v) => pw({ startLetter: v })} label={tr("Awali dengan huruf")} />
            {s.pw.symbol && <Input id="pw-symbols" label={tr("Simbol yang dipakai (kosong = bawaan)")} value={s.pw.customSymbols} onChange={(e) => pw({ customSymbols: e.target.value })} spellCheck={false} />}
            <Input id="pw-exclude" label={tr("Karakter yang dikecualikan")} value={s.pw.exclude} onChange={(e) => pw({ exclude: e.target.value })} spellCheck={false} />
            {countField}
            <Btn variant="ghost" className="px-3 py-1.5 text-xs" onClick={resetS}>{tr("Atur ulang opsi")}</Btn>
          </div>
          {outputs}
        </div>
      )}

      {s.tab === "phrase" && (
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(280px,400px)_minmax(0,1fr)]">
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3">
              <div><label htmlFor="ph-words" className="mb-1.5 block text-sm font-semibold text-slate-700 dark:text-slate-300">{tr("Jumlah kata")}</label><input id="ph-words" type="number" min={1} max={12} value={s.phrase.words} onChange={(e) => p({ phrase: { ...s.phrase, words: Math.max(1, Math.min(12, Math.floor(Number(e.target.value)) || 1)) } })} className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100" /></div>
              <div><label htmlFor="ph-syl" className="mb-1.5 block text-sm font-semibold text-slate-700 dark:text-slate-300">{tr("Suku kata per kata")}</label><input id="ph-syl" type="number" min={2} max={5} value={s.phrase.sylPerWord} onChange={(e) => p({ phrase: { ...s.phrase, sylPerWord: Math.max(2, Math.min(5, Math.floor(Number(e.target.value)) || 2)) } })} className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100" /></div>
            </div>
            <Select id="ph-sep" label={tr("Pemisah")} value={s.phrase.sep} onChange={(e) => p({ phrase: { ...s.phrase, sep: e.target.value } })}><option value="-">{tr("Strip (-)")}</option><option value=" ">{tr("Spasi")}</option><option value=".">{tr("Titik (.)")}</option><option value="_">{tr("Garis bawah (_)")}</option><option value="">{tr("Tanpa pemisah")}</option></Select>
            <GamatoCheckbox checked={s.phrase.capitalize} onChange={(v) => p({ phrase: { ...s.phrase, capitalize: v } })} label={tr("Awali tiap kata dengan huruf besar")} />
            <GamatoCheckbox checked={s.phrase.addNumber} onChange={(v) => p({ phrase: { ...s.phrase, addNumber: v } })} label={tr("Tambah angka di akhir")} />
            {countField}
            <p className="text-xs text-slate-600 dark:text-slate-300">{tr("Kata dibentuk acak dari 95 suku kata (konsonan+vokal) sehingga mudah diucapkan; entropi dihitung jujur dari jumlah suku kata.")}</p>
          </div>
          {outputs}
        </div>
      )}

      {s.tab === "pin" && (
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(280px,400px)_minmax(0,1fr)]">
          <div className="space-y-3">
            <div><div className="mb-1 flex justify-between text-sm font-semibold text-slate-700 dark:text-slate-300"><span>{tr("Panjang PIN")}</span><span>{s.pinLen}</span></div><GamatoSlider min={3} max={16} value={s.pinLen} onChange={(v) => p({ pinLen: v })} aria-label={tr("Panjang PIN")} /></div>
            <GamatoCheckbox checked={s.pinNoPattern} onChange={(v) => p({ pinNoPattern: v })} label={tr("Hindari pola mudah (1111, 1234, 4321)")} />
            {countField}
          </div>
          {outputs}
        </div>
      )}

      {s.tab === "token" && (
        <div className="grid items-start gap-5 lg:grid-cols-2">
          <div className="space-y-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">{tr("Token acak")}</h3>
            <div className="grid grid-cols-2 gap-3">
              <div><label htmlFor="tok-bytes" className="mb-1.5 block text-sm font-semibold text-slate-700 dark:text-slate-300">{tr("Panjang (byte)")}</label><input id="tok-bytes" type="number" min={4} max={256} value={s.tokBytes} onChange={(e) => p({ tokBytes: Math.max(4, Math.min(256, Math.floor(Number(e.target.value)) || 4)) })} className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100" /></div>
              <Select id="tok-fmt" label={tr("Format")} value={s.tokFmt} onChange={(e) => p({ tokFmt: e.target.value as TokenFormat })}><option value="hex">Hex</option><option value="base64">Base64</option><option value="urlsafe">{tr("Base64 URL-safe")}</option><option value="base32">Base32</option><option value="alnum">{tr("Alfanumerik")}</option></Select>
            </div>
            {countField}
            {outputs}
          </div>
          <div className="space-y-3">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">UUID</h3>
            <Select id="uuid-ver" label={tr("Versi")} value={s.uuid} onChange={(e) => p({ uuid: e.target.value as "v4" | "v7" })}><option value="v4">{tr("v4 — acak penuh")}</option><option value="v7">{tr("v7 — berurut menurut waktu (cocok untuk kunci basis data)")}</option></Select>
            <ul className="space-y-2" data-testid="uuid-list">{uuids.map((u, i) => <li key={i} className="flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-3 text-sky-300"><code className="min-w-0 flex-1 break-all font-mono text-sm" data-testid="uuid-value">{u}</code><button type="button" onClick={() => void copy(u)} aria-label={tr("Salin UUID #{0}", i + 1)} className="rounded-lg p-1.5 text-sky-200 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300"><Copy className="h-4 w-4" /></button></li>)}</ul>
            <div className="flex gap-1.5"><Btn onClick={genUuids} data-testid="uuid-regen" className="px-4 py-2 text-xs"><RefreshCw className="h-3.5 w-3.5" />{tr("Buat ulang")}</Btn><Btn variant="secondary" className="px-3 py-2 text-xs" onClick={() => void copy(uuids.join("\n"))}><Copy className="h-3.5 w-3.5" />{tr("Salin semua")}</Btn></div>
          </div>
        </div>
      )}

      {s.tab === "check" && (
        <div className="mx-auto max-w-xl space-y-3">
          <div className="relative"><Input id="check-pw" label={tr("Kata sandi yang ingin diperiksa")} type={showCheck ? "text" : "password"} value={check} onChange={(e) => setCheck(e.target.value)} autoComplete="off" spellCheck={false} />
            <button type="button" onClick={() => setShowCheck((v) => !v)} aria-label={showCheck ? tr("Sembunyikan") : tr("Tampilkan")} className="absolute bottom-2.5 right-3 rounded-lg p-1 text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-700">{showCheck ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</button></div>
          {check ? <><Meter bits={rating.bits} level={rating.level} />
            <ul className="space-y-1 text-sm text-slate-700 dark:text-slate-200" data-testid="check-flags">
              {rating.flags.includes("common") && <li>⚠ {tr("Termasuk kata sandi yang sangat umum.")}</li>}
              {rating.flags.includes("repeat") && <li>⚠ {tr("Hanya satu karakter yang diulang.")}</li>}
              {rating.flags.includes("runs") && <li>⚠ {tr("Ada karakter yang diulang berturut-turut.")}</li>}
              {rating.flags.includes("sequence") && <li>⚠ {tr("Mengandung urutan mudah ditebak (1234, abcd, qwerty).")}</li>}
              {rating.flags.includes("digitsOnly") && <li>⚠ {tr("Hanya angka.")}</li>}
              {rating.flags.includes("lettersOnly") && <li>⚠ {tr("Hanya huruf — tambahkan angka/simbol atau perpanjang.")}</li>}
              {rating.flags.includes("short") && <li>⚠ {tr("Terlalu pendek (disarankan ≥ 12 karakter).")}</li>}
              {rating.flags.length === 0 && <li>✓ {tr("Tidak ditemukan pola lemah yang umum.")}</li>}
            </ul></> : <p className="text-sm text-slate-600 dark:text-slate-300">{tr("Ketik untuk melihat perkiraan kekuatan. Tidak dikirim ke mana pun.")}</p>}
          <p className="text-xs text-slate-600 dark:text-slate-300">{tr("Perkiraan kasar berbasis entropi & pola umum — bukan jaminan. Gunakan kata sandi unik di tiap akun dan pengelola kata sandi.")}</p>
        </div>
      )}
    </PanelCard>
  );
}
