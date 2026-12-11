// A small IndexedDB in memory, enough for desktop/ui/library.ts idbShelf and src/developmental/browser-store.ts
// idbPages: databases with versions and an upgrade, object stores with or without a key path, get, getAll,
// getAllKeys (with a bound range), put, delete, clear, a cursor, and transactions that complete once their requests
// have answered. Callbacks run later (a macrotask), as in a browser. Values are copied in and out (structuredClone).
type Key = string;
type Req = { result?: unknown; error?: unknown; onsuccess?: (() => void) | null; onerror?: (() => void) | null; onupgradeneeded?: (() => void) | null; transaction?: Tx | null };

class Store {
  rows = new Map<Key, unknown>();
  keyPath?: string;
  constructor(keyPath?: string) { this.keyPath = keyPath; }
}
class Db {
  name: string;
  version = 0;
  stores = new Map<string, Store>();
  onclose: (() => void) | null = null;
  onversionchange: (() => void) | null = null;
  constructor(name: string) { this.name = name; }
  get objectStoreNames() { const names = [...this.stores.keys()]; return { contains: (n: string) => this.stores.has(n), length: names.length }; }
  createObjectStore(name: string, o: { keyPath?: string } = {}) { const s = new Store(o.keyPath); this.stores.set(name, s); return s; }
  deleteObjectStore(name: string) { this.stores.delete(name); }
  transaction(names: string | string[], _mode?: string) { return new Tx(this, Array.isArray(names) ? names : [names]); }
  close() { /* nothing to let go */ }
}
class Tx {
  db: Db;
  names: string[];
  pending = 0;
  done = false;
  oncomplete: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onabort: (() => void) | null = null;
  error: unknown = null;
  constructor(db: Db, names: string[]) { this.db = db; this.names = names; setTimeout(() => this.maybeDone(), 0); }
  objectStore(name: string) {
    const s = this.db.stores.get(name);
    if (!s) throw new Error(`no store ${name}`);
    return new StoreHandle(this, s);
  }
  request(work: () => unknown): Req {
    const r: Req = {};
    this.pending++;
    setTimeout(() => {
      try { r.result = work(); r.onsuccess?.(); } catch (e) { r.error = e; r.onerror?.(); }
      this.pending--;
      this.maybeDone();
    }, 0);
    return r;
  }
  maybeDone() { if (this.pending || this.done) return; setTimeout(() => { if (this.pending || this.done) return; this.done = true; this.oncomplete?.(); }, 0); }
}
const copy = <T>(v: T): T => (v === undefined ? v : structuredClone(v));
class StoreHandle {
  tx: Tx;
  s: Store;
  constructor(tx: Tx, s: Store) { this.tx = tx; this.s = s; }
  private keyOf(v: unknown, k?: Key) { return this.s.keyPath ? String((v as Record<string, unknown>)[this.s.keyPath]) : String(k); }
  get(k: Key) { return this.tx.request(() => copy(this.s.rows.get(String(k)))); }
  getAll() { return this.tx.request(() => [...this.s.rows.values()].map(copy)); }
  getAllKeys(range?: { lower: string; upper: string }) {
    return this.tx.request(() => [...this.s.rows.keys()].filter(k => !range || (k >= range.lower && k <= range.upper)).sort());
  }
  put(v: unknown, k?: Key) { const key = this.keyOf(v, k), val = copy(v); this.s.rows.set(key, val); return this.tx.request(() => key); }
  delete(k: Key) { this.s.rows.delete(String(k)); return this.tx.request(() => undefined); }
  clear() { this.s.rows.clear(); return this.tx.request(() => undefined); }
  openCursor() {
    const keys = [...this.s.rows.keys()].sort();
    let at = 0;
    const r: Req = {};
    const next = () => {
      this.tx.pending++;
      setTimeout(() => {
        const k = keys[at++];
        r.result = k === undefined ? null : { key: k, value: copy(this.s.rows.get(k)), continue: next };
        r.onsuccess?.();
        this.tx.pending--;
        this.tx.maybeDone();
      }, 0);
    };
    next();
    return r;
  }
}

/** Puts a fresh IndexedDB in memory on globalThis (and IDBKeyRange); returns it, to make another start see the
 *  same databases. */
export function fakeIndexedDB(dbs = new Map<string, Db>()) {
  const factory = {
    dbs,
    open(name: string, version = 1) {
      const r: Req = {};
      setTimeout(() => {
        let db = dbs.get(name);
        if (!db) { db = new Db(name); dbs.set(name, db); }
        if (db.version < version) {
          const tx = new Tx(db, [...db.stores.keys()]);
          r.result = db; r.transaction = tx;
          db.version = version;
          tx.objectStore = (n: string) => { const s = db!.stores.get(n); if (!s) throw new Error(`no store ${n}`); return new StoreHandle(tx, s); };
          r.onupgradeneeded?.();
          tx.oncomplete = () => { r.transaction = null; r.onsuccess?.(); };
          tx.maybeDone();
        } else { r.result = db; r.onsuccess?.(); }
      }, 0);
      return r;
    },
    deleteDatabase(name: string) { dbs.delete(name); return {}; },
  };
  const g = globalThis as Record<string, unknown>;
  g.indexedDB = factory;
  g.IDBKeyRange = { bound: (lower: string, upper: string) => ({ lower, upper }) };
  return factory;
}
