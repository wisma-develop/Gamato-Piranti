import { useCallback, useEffect, useRef, useState } from "react";

/**
 * useState yang otomatis tersimpan di localStorage (debounce singkat) dan dipulihkan saat alat dibuka lagi.
 * - Objek polos digabung dengan nilai awal → kolom baru di versi mendatang tidak membuat data lama rusak.
 * - Semua akses storage dibungkus try/catch (mode privat / penyimpanan penuh tidak membuat alat error).
 * - `reset()` menghapus data tersimpan dan mengembalikan nilai awal.
 */
function readStored<T>(key: string, initial: T): T {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw == null) return initial;
    const parsed: unknown = JSON.parse(raw);
    if (initial && typeof initial === "object" && !Array.isArray(initial)) {
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return initial;
      return { ...(initial as object), ...(parsed as object) } as T;
    }
    if (Array.isArray(initial)) return Array.isArray(parsed) ? (parsed as T) : initial;
    return typeof parsed === typeof initial ? (parsed as T) : initial;
  } catch {
    return initial;
  }
}

export function usePersistentState<T>(key: string, initial: T): [T, (v: T | ((p: T) => T)) => void, () => void] {
  const initialRef = useRef(initial);
  const [value, setValue] = useState<T>(() => readStored(key, initial));
  const latest = useRef(value);
  latest.current = value;
  const dirty = useRef(false);

  const set = useCallback((v: T | ((p: T) => T)) => {
    dirty.current = true;
    setValue(v);
  }, []);

  useEffect(() => {
    if (!dirty.current) return;
    const t = window.setTimeout(() => {
      try { window.localStorage.setItem(key, JSON.stringify(latest.current)); } catch { /* penuh / diblokir */ }
    }, 250);
    return () => window.clearTimeout(t);
  }, [key, value]);

  // Pastikan perubahan terakhir tidak hilang bila tab ditutup tepat setelah mengetik.
  useEffect(() => {
    const flush = () => {
      if (!dirty.current) return;
      try { window.localStorage.setItem(key, JSON.stringify(latest.current)); } catch { /* abaikan */ }
    };
    window.addEventListener("pagehide", flush);
    return () => window.removeEventListener("pagehide", flush);
  }, [key]);

  const reset = useCallback(() => {
    dirty.current = false;
    try { window.localStorage.removeItem(key); } catch { /* abaikan */ }
    setValue(initialRef.current);
  }, [key]);

  return [value, set, reset];
}
