// Autosave: the open document lives in this browser's IndexedDB so a reload or crash loses nothing.
// Nothing is sent anywhere. One session is kept; it is cleared when the user starts over.
import type { DocState, ExportOptions, OcrWord, TextLine } from "./types";

const DB = "pdfe";
const STORE = "session";
const KEY = "current";

export type SavedSource = { id: string; name: string; bytes: Uint8Array; rasterOnly: boolean };
export type SavedSession = {
  savedAt: number;
  fileName: string;
  doc: DocState;
  sources: SavedSource[];
  exportOpts: Partial<ExportOptions>;
  ocrLines: Record<string, TextLine[]>;
  ocrWords: Record<string, OcrWord[]>;
};

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise<T>((resolve, reject) => {
    const t = db.transaction(STORE, mode);
    const req = fn(t.objectStore(STORE));
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    t.oncomplete = () => db.close();
  });
}

export async function saveSession(s: SavedSession) {
  try {
    await tx("readwrite", (st) => st.put(s, KEY));
  } catch {
    /* private mode or storage full: autosave is best effort */
  }
}

export async function loadSession(): Promise<SavedSession | null> {
  try {
    if (typeof indexedDB === "undefined") return null;
    const s = (await tx("readonly", (st) => st.get(KEY))) as SavedSession | undefined;
    return s && s.doc?.pages?.length ? s : null;
  } catch {
    return null;
  }
}

export async function clearSession() {
  try {
    await tx("readwrite", (st) => st.delete(KEY));
  } catch {
    /* ignore */
  }
}
