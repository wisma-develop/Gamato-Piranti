// Pengatur waktu yang TIDAK diperlambat browser saat tab di latar belakang.
// Timer biasa (setInterval) di tab tersembunyi dibatasi 1×/detik bahkan 1×/menit (intensive throttling) → alarm
// bisa terlambat. Web Worker tidak dibatasi seperti itu, jadi detak dikirim dari worker; bila worker tak tersedia
// (mis. dibatasi kebijakan), jatuh ke setInterval biasa. Semua perhitungan sisa waktu tetap memakai cap waktu
// absolut (Date.now), jadi detak hanya "membangunkan" tampilan — tidak pernah menjadi sumber kebenaran waktu.

import { useEffect, useRef } from "react";

type Cb = () => void;
let worker: Worker | null = null;
let workerFailed = false;
let nextId = 1;
const subs = new Map<number, Cb>();

function ensureWorker(): Worker | null {
  if (worker || workerFailed) return worker;
  try {
    const src = "const t=new Map();onmessage=e=>{const d=e.data;if(d.cmd==='start'){clearInterval(t.get(d.id));t.set(d.id,setInterval(()=>postMessage(d.id),d.ms));}else if(d.cmd==='stop'){clearInterval(t.get(d.id));t.delete(d.id);}};";
    const url = URL.createObjectURL(new Blob([src], { type: "text/javascript" }));
    worker = new Worker(url);
    URL.revokeObjectURL(url);
    worker.onmessage = (e: MessageEvent<number>) => subs.get(e.data)?.();
    worker.onerror = () => { workerFailed = true; worker?.terminate(); worker = null; };
  } catch {
    workerFailed = true;
    worker = null;
  }
  return worker;
}

export function subscribeTick(cb: Cb, ms: number): () => void {
  const id = nextId++;
  subs.set(id, cb);
  const w = ensureWorker();
  let fallback = 0;
  if (w) w.postMessage({ cmd: "start", id, ms });
  else fallback = window.setInterval(cb, ms);
  return () => {
    subs.delete(id);
    if (w && worker === w) w.postMessage({ cmd: "stop", id });
    if (fallback) window.clearInterval(fallback);
  };
}

/** Jalankan `cb` tiap `ms` milidetik selama `active`. */
export function useTick(active: boolean, ms: number, cb: Cb): void {
  const ref = useRef(cb);
  ref.current = cb;
  useEffect(() => {
    if (!active) return;
    return subscribeTick(() => ref.current(), ms);
  }, [active, ms]);
}
