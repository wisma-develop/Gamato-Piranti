import { fileAllowed } from "@/lib/safety";
import { Component, useEffect, useState, type ReactNode } from "react";

// Halaman galat & status jaringan. Detail teknis sengaja tidak ditampilkan ke pengguna.
const t = (id: string, en: string) => (document.documentElement.lang === "en" ? en : id);

class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() {
    if (!this.state.failed) return this.props.children;
    const off = !navigator.onLine;
    return (
      <main role="alert" className="min-h-screen flex flex-col items-center justify-center gap-3 p-6 text-center bg-white text-slate-900 dark:bg-slate-900 dark:text-white">
        <h1 className="text-2xl font-bold">{off ? t("Koneksi terputus", "You're offline") : t("Halaman gagal dimuat", "This page failed to load")}</h1>
        <p className="text-sm text-slate-500 max-w-sm">{t("Periksa jaringanmu, lalu muat ulang.", "Check your network, then reload.")}</p>
        <button type="button" onClick={() => location.reload()} className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white">{t("Muat ulang", "Reload")}</button>
        <a href="/" className="text-sm text-blue-600">{t("Ke Beranda", "Go home")}</a>
      </main>
    );
  }
}

export function ErrorGuard({ children }: { children: ReactNode }) {
  const [online, setOnline] = useState(navigator.onLine);
  const [rejected, setRejected] = useState(false);
  // Penjaga semua <input type="file">: berkas di luar `accept` dibuang sebelum sampai ke alat.
  useEffect(() => {
    let timer = 0;
    const guard = (e: Event) => {
      const el = e.target as HTMLInputElement;
      if (el?.type !== "file" || !el.accept || !el.files?.length) return;
      const all = Array.from(el.files);
      const ok = all.filter((f) => fileAllowed(f, el.accept));
      if (ok.length === all.length) return;
      const dt = new DataTransfer();
      ok.forEach((f) => dt.items.add(f));
      el.files = dt.files;
      setRejected(true);
      clearTimeout(timer);
      timer = window.setTimeout(() => setRejected(false), 4000);
    };
    addEventListener("change", guard, true);
    return () => { removeEventListener("change", guard, true); clearTimeout(timer); };
  }, []);
  useEffect(() => {
    const sync = () => setOnline(navigator.onLine);
    addEventListener("online", sync);
    addEventListener("offline", sync);
    return () => { removeEventListener("online", sync); removeEventListener("offline", sync); };
  }, []);
  return (
    <>
      <Boundary>{children}</Boundary>
      {rejected && (
        <div role="alert" className="fixed top-20 left-1/2 -translate-x-1/2 z-[9999] rounded-full bg-red-600 px-4 py-2 text-xs font-semibold text-white shadow-lg whitespace-nowrap">
          {t("Berkas ditolak: tipe tidak didukung", "File rejected: unsupported type")}
        </div>
      )}
      {!online && (
        <div role="status" className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[9999] rounded-full bg-slate-900 px-4 py-2 text-xs font-semibold text-white shadow-lg whitespace-nowrap">
          {t("Offline — sebagian fitur butuh internet", "Offline — some features need internet")}
        </div>
      )}
    </>
  );
}
