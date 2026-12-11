/* The desktop app's library: the text MindBot has read from the folders the person picked, kept on this computer
   (IndexedDB inside the app) and loaded once at start, so a question never makes it open a file.
   The app (Rust, desktop/src-tauri) lists and reads the folders; the indexer (src/developmental/restraint.ts) decides
   when and how much; this file turns what was read into text units and keeps them.
   - A file already kept, with the same size and date, is not offered again, so a pass after the weekly wait only
     reads what is new or changed.
   - After a full pass, files no longer in the folders are dropped.
   - The library has a cap on how much text it holds; past it, new files wait and the app says so. */
import { readFormat, formatOf } from '../../src/sdk/formats';
import type { Doc, IndexEntry, IndexJob, IndexReport } from '../../src/index';

export interface Kept { path: string; root: string; name: string; size: number; modified: number; units: { where: string; text: string }[] }
/** Where kept files live: IndexedDB in the app, memory in tests. */
export interface Shelf { all(): Promise<Kept[]>; put(k: Kept): Promise<void>; del(paths: string[]): Promise<void>; clear(): Promise<void> }
/** What the app's Rust side lists for each file (desktop/files-core Entry). */
export interface Listed { path: string; root: string; size: number; modified: number; local: boolean; why?: string | null }
/** Calls into the app (Tauri's invoke). */
export type Invoke = <T>(command: string, args?: Record<string, unknown>) => Promise<T>;

/** MindBot's whole budget is about 30 MB on top of its host. The library takes at most about 2.5 million characters
 *  (roughly 8 MB in memory, measured), which leaves the rest for the engine while it answers. */
export const CAP_CHARS = 2_500_000;
const MAX_UNITS = 4000;

const nameOf = (path: string) => path.split(/[\\/]/).pop() ?? path;
const lines = (text: string) => text.split(/\r?\n/).map((t, k) => ({ where: `Line ${k + 1}`, text: t.trim() })).filter(u => u.text);

/** A file's text as the parts MindBot reads, with where each part is. */
export function unitsOf(path: string, text: string): Kept['units'] {
  const name = nameOf(path);
  try {
    const piece = readFormat({ source: path, revision: '1', format: formatOf(name), text, name }, { maxUnits: MAX_UNITS });
    const units = piece.units.map(u => ({ where: u.section ? `${u.section} · line ${u.line}` : `Line ${u.line}`, text: u.text.trim() })).filter(u => u.text);
    if (units.length) return units;
  } catch { /* too large or not that format: read it line by line */ }
  return lines(text).slice(0, MAX_UNITS);
}

export function memoryShelf(): Shelf {
  const m = new Map<string, Kept>();
  return {
    all: async () => [...m.values()],
    put: async k => { m.set(k.path, k); },
    del: async ps => { for (const p of ps) m.delete(p); },
    clear: async () => { m.clear(); },
  };
}

export function idbShelf(name = 'mindbot-desktop-files'): Shelf {
  let opening: Promise<IDBDatabase> | null = null;
  const db = () => opening ??= new Promise<IDBDatabase>((res, rej) => {
    const r = indexedDB.open(name, 1);
    r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains('files')) r.result.createObjectStore('files', { keyPath: 'path' }); };
    r.onsuccess = () => { const d = r.result; d.onclose = () => { opening = null; }; res(d); };
    r.onerror = () => { opening = null; rej(r.error); };
  });
  const tx = async (mode: IDBTransactionMode, work: (s: IDBObjectStore) => void) => {
    const d = await db();
    await new Promise<void>((res, rej) => { const t = d.transaction('files', mode); work(t.objectStore('files')); t.oncomplete = () => res(); t.onerror = t.onabort = () => rej(t.error); });
  };
  return {
    all: async () => {
      const d = await db();
      return new Promise<Kept[]>((res, rej) => { const q = d.transaction('files').objectStore('files').getAll(); q.onsuccess = () => res(q.result as Kept[]); q.onerror = () => rej(q.error); });
    },
    put: k => tx('readwrite', s => { s.put(k); }),
    del: ps => tx('readwrite', s => { for (const p of ps) s.delete(p); }),
    clear: () => tx('readwrite', s => { s.clear(); }),
  };
}

export class Library {
  private kept = new Map<string, Kept>();
  private chars = 0;
  private cached: Doc[] | null = null;
  /** Files that waited because the library was full, in the last pass. */
  full = 0;
  /** The last full listing: what each pass found, by reason, for the folders panel. */
  skipped: Record<string, number> = {};
  private listed: Set<string> | null = null;
  private truncated = false;

  constructor(private shelf: Shelf, private invoke: Invoke, private limit = 20000, private cap = CAP_CHARS) {}

  /** Loads what was kept, once, at start. */
  async load() {
    let all: Kept[] = [];
    try { all = await this.shelf.all(); } catch { all = []; }
    for (const k of all) this.add(k);
  }

  private add(k: Kept) {
    const old = this.kept.get(k.path);
    if (old) this.chars -= size(old);
    this.kept.set(k.path, k);
    this.chars += size(k);
    this.cached = null;
  }

  get files() { return this.kept.size; }
  get used() { return this.chars / this.cap; }
  /** A rough size of the library in memory, in bytes (text plus the cost of each part). */
  get bytes() { let parts = 0; for (const k of this.kept.values()) parts += k.units.length; return this.chars * 3 + parts * 64; }
  nameOf(path: string) { return this.kept.get(path)?.name ?? nameOf(path); }

  /** What MindBot answers from. Built once per change, not per question. */
  docs(): Doc[] {
    return this.cached ??= [...this.kept.values()].map(k => ({ path: k.path, name: k.name, modified: k.modified, units: k.units }));
  }

  /** One index pass's work: list through the app, offering only new or changed files; read through the app; keep. */
  job(): IndexJob {
    this.full = 0;
    const listed = new Set<string>();
    this.listed = listed;
    this.truncated = false;
    const skipped: Record<string, number> = {};
    const roots = new Map<string, string>();
    return {
      list: async () => {
        const all = await this.invoke<Listed[]>('list_files');
        this.truncated = all.length >= this.limit;
        const out: IndexEntry[] = [];
        for (const e of all) {
          listed.add(e.path);
          roots.set(e.path, e.root);
          if (!e.local) { skipped[e.why ?? 'unsure'] = (skipped[e.why ?? 'unsure'] ?? 0) + 1; }
          const k = this.kept.get(e.path);
          if (k && k.size === e.size && k.modified === e.modified) continue;
          out.push({ path: e.path, size: e.size, modified: e.modified, local: e.local, ...(e.why ? { why: e.why as IndexEntry['why'] } : {}) });
        }
        this.skipped = skipped;
        return out;
      },
      read: entry => this.invoke<string>('read_file', { path: entry.path }),
      take: async (entry, content) => {
        const text = typeof content === 'string' ? content : new TextDecoder().decode(content);
        const units = unitsOf(entry.path, text);
        const k: Kept = { path: entry.path, root: roots.get(entry.path) ?? '', name: nameOf(entry.path), size: entry.size ?? text.length, modified: entry.modified ?? 0, units };
        const old = this.kept.get(entry.path);
        if (this.chars - (old ? size(old) : 0) + size(k) > this.cap) { this.full++; return; }
        this.add(k);
        try { await this.shelf.put(k); } catch { /* kept for this session only */ }
      },
    };
  }

  /** After a pass: when it finished and its listing was whole, files no longer in the folders go. */
  async afterPass(report: IndexReport) {
    const listed = this.listed;
    this.listed = null;
    if (report.status !== 'done' || !listed || this.truncated) return;
    const gone = [...this.kept.keys()].filter(p => !listed.has(p));
    await this.drop(gone);
  }

  /** Forgets the files under a folder the person removed. */
  async dropRoot(root: string) {
    await this.drop([...this.kept.values()].filter(k => k.root === root).map(k => k.path));
  }

  private async drop(paths: string[]) {
    if (!paths.length) return;
    for (const p of paths) { const k = this.kept.get(p); if (k) { this.chars -= size(k); this.kept.delete(p); } }
    this.cached = null;
    try { await this.shelf.del(paths); } catch { /* gone from memory; the shelf tries again next time */ }
  }

  async clear() {
    this.kept.clear(); this.chars = 0; this.cached = null; this.skipped = {}; this.full = 0;
    try { await this.shelf.clear(); } catch { /* nothing kept */ }
  }
}

function size(k: Kept) { let n = 0; for (const u of k.units) n += u.text.length + u.where.length; return n; }
