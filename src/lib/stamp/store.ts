// Koleksi stempel tersimpan di perangkat (IndexedDB — muat gambar besar, tidak seperti localStorage).
import type { StampDesign } from "./model";

export interface SavedStamp { id: string; name: string; updated: number; thumb: string; design: StampDesign; assets: Record<string, string> }

const DB = "gamato-stamp", STORE = "stamps";

function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(DB, 1);
    open.onupgradeneeded = () => { open.result.createObjectStore(STORE, { keyPath: "id" }); };
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => { resolve(req.result); db.close(); };
      tx.onerror = tx.onabort = () => { reject(tx.error); db.close(); };
    };
  });
}

export const listStamps = async () => ((await run("readonly", (s) => s.getAll())) as SavedStamp[]).sort((a, b) => b.updated - a.updated);
export const saveStamp = (v: SavedStamp) => run("readwrite", (s) => s.put(v));
export const deleteStamp = (id: string) => run("readwrite", (s) => s.delete(id));
