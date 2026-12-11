import type { LocalStore, Snapshot } from "./v2.ts";

type Record = { generation: number; snapshot: Snapshot };

export class BrowserStore implements LocalStore {
  private generation: number | undefined;

  private constructor(private readonly db: IDBDatabase, private readonly namespace: string) {
    db.onversionchange = () => db.close();
  }

  static async open(namespace: string): Promise<BrowserStore> {
    if (!/^[a-z0-9][a-z0-9_-]{0,63}$/.test(namespace)) throw new Error("Invalid research namespace");
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("mindbot-research", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("instances");
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error("Close other MindBot research tabs to upgrade"));
      request.onsuccess = () => resolve(request.result);
    });
    return new BrowserStore(db, namespace);
  }

  async load(): Promise<Snapshot | null> {
    const record = await new Promise<Record | undefined>((resolve, reject) => {
      const request = this.db.transaction("instances").objectStore("instances").get(this.namespace);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    if (record && (!Number.isSafeInteger(record.generation) || record.generation < 1 || !record.snapshot)) {
      throw new Error("Invalid research memory record");
    }
    this.generation = record?.generation ?? 0;
    return record?.snapshot ?? null;
  }

  async save(snapshot: Snapshot): Promise<void> {
    const expected = this.generation;
    if (expected === undefined || expected >= Number.MAX_SAFE_INTEGER) throw new Error("Invalid memory generation");
    if (new Blob([JSON.stringify(snapshot)]).size > 16 * 1024 * 1024) throw new Error("Memory byte budget");
    await new Promise<void>((resolve, reject) => {
      const tx = this.db.transaction("instances", "readwrite", { durability: "strict" });
      const store = tx.objectStore("instances");
      const request = store.get(this.namespace);
      let stale = false;
      request.onsuccess = () => {
        if ((request.result?.generation ?? 0) !== expected) {
          stale = true;
          tx.abort();
          return;
        }
        store.put({ generation: expected + 1, snapshot }, this.namespace);
      };
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(stale ? new Error("Stale research writer. Reopen the instance.") :
        tx.error ?? new Error("Research transaction aborted"));
    });
    this.generation = expected + 1;
  }

  close(): void {
    this.db.close();
  }
}

/** Pages for the folder index (folder-index.ts) in IndexedDB, for a browser or the desktop app's WebView: one database
 *  per name, one object store; a flush is one transaction, keys by prefix through a key range. */
export function idbPages(name = "mindbot-folder"): import("../folder-index.ts").PageStore {
  let opening: Promise<IDBDatabase> | null = null;
  const db = () => opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const r = indexedDB.open(name, 1);
    r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains("pages")) r.result.createObjectStore("pages"); };
    r.onsuccess = () => { const d = r.result; d.onclose = () => { opening = null; }; d.onversionchange = () => { d.close(); opening = null; }; resolve(d); };
    r.onerror = () => { opening = null; reject(r.error); };
  });
  const ask = <T>(work: (s: IDBObjectStore) => IDBRequest<T>) => db().then(d => new Promise<T>((resolve, reject) => {
    const q = work(d.transaction("pages").objectStore("pages"));
    q.onsuccess = () => resolve(q.result);
    q.onerror = () => reject(q.error);
  }));
  return {
    get: async k => { const v = await ask(s => s.get(k) as IDBRequest<unknown>); return typeof v === "string" ? v : null; },
    write: async changes => {
      const d = await db();
      await new Promise<void>((resolve, reject) => {
        const t = d.transaction("pages", "readwrite"), s = t.objectStore("pages");
        for (const [k, v] of changes) { if (v === null) s.delete(k); else s.put(v, k); }
        t.oncomplete = () => resolve();
        t.onerror = t.onabort = () => reject(t.error);
      });
    },
    keys: async prefix => (await ask(s => s.getAllKeys(IDBKeyRange.bound(prefix, prefix + "￿")))).map(String),
  };
}
