/* The desktop app's library: the files MindBot has read from the folders the person picked, kept on this computer.
   With MindBot's folder index (src/folder-index.ts, in IndexedDB; use({ folder })), the text lives there only, once:
   the library keeps a small list of the files (name, folder, size, date, length) and feeds each file read into the
   folder index, which loads only the pages a question needs into its own bounded working set. Files and folders that
   go are forgotten by MindBot too (forgetSource, forgetFolder); a folder added again is learned again (relearn).
   Without a folder index (tests of the older way), the text is kept beside the list and read per question into a
   small cache, found through a compact set of each file's words.
   The app (Rust, desktop/src-tauri) lists and reads the folders; the indexer (src/developmental/restraint.ts) decides
   when and how much; this file turns what was read into text units and keeps them.
   - A file already kept, with the same size and date, is not offered again, so a pass after the weekly wait only
     reads what is new or changed.
   - After a pass, files no longer in the folders are dropped, but only from folders the app listed in full: a
     folder that was offline, unplugged, unreadable or cut short by a cap loses nothing.
   - The library has a cap on how much text it keeps; past it, new files wait and the app says so. */
import { readFormat, formatOf } from '../../src/sdk/formats';
import type { Doc, IndexEntry, IndexJob, IndexReport } from '../../src/index';
import type { FolderIndex } from '../../src/folder-index';

export interface Unit { where: string; text: string }
export interface Kept { path: string; root: string; name: string; size: number; modified: number; units: Unit[] }
/** What stays in memory for each kept file: no text, only what finds it. `keys` is a small bit set of its words. */
export interface Meta { path: string; root: string; name: string; size: number; modified: number; chars: number; parts: number; keys: Uint8Array }
/** Where kept files live: IndexedDB in the app, memory in tests. The index and the text are kept apart, so loading
 *  the index reads no text. */
export interface Shelf {
  metas(): Promise<Meta[]>;
  text(path: string): Promise<Unit[] | undefined>;
  put(meta: Meta, units: Unit[]): Promise<void>;
  del(paths: string[]): Promise<void>;
  clear(): Promise<void>;
}
/** What the app's Rust side lists for each file (desktop/files-core Entry). */
export interface Listed { path: string; root: string; size: number; modified: number; local: boolean; why?: string | null }
/** One listing (desktop/files-core Listing): whether every folder was listed in full, and which were not. */
export interface Listing { files: Listed[]; complete: boolean; incomplete?: string[] }
/** Calls into the app (Tauri's invoke). */
export type Invoke = <T>(command: string, args?: Record<string, unknown>) => Promise<T>;
/** What the library uses of MindBot's folder index (src/folder-index.ts FolderIndex). */
export type FolderLike = Pick<FolderIndex, 'add' | 'addMany' | 'remove' | 'list' | 'docs' | 'flush'>;
/** What the library tells MindBot when files or folders go, or a folder comes back (the knowledge lifecycle). */
export interface Lifecycle {
  forgetSource(path: string): Promise<unknown>;
  forgetFolder(folder: string): Promise<number>;
  relearn(pathOrFolder: string): Promise<number>;
}

/** How much text the library keeps on disk: about 2.5 million characters. */
export const CAP_CHARS = 2_500_000;
/** How much of it may be in memory at once: about 600,000 characters (roughly 2 MB), read for the question asked. */
export const CACHE_CHARS = 600_000;
const MAX_UNITS = 4000;
/* how much text one step of the move into the folder index carries (about 400 KB) */
const MOVE_CHARS = 200_000;
const NO_KEYS = new Uint8Array(0);

const nameOf = (path: string) => path.split(/[\\/]/).pop() ?? path;
const lines = (text: string) => text.split(/\r?\n/).map((t, k) => ({ where: `Line ${k + 1}`, text: t.trim() })).filter(u => u.text);

/** A file's text as the parts MindBot reads, with where each part is. */
export function unitsOf(path: string, text: string): Unit[] {
  const name = nameOf(path);
  try {
    const piece = readFormat({ source: path, revision: '1', format: formatOf(name), text, name }, { maxUnits: MAX_UNITS });
    const units = piece.units.map(u => ({ where: u.section ? `${u.section} · line ${u.line}` : `Line ${u.line}`, text: u.text.trim() })).filter(u => u.text);
    if (units.length) return units;
  } catch { /* too large or not that format: read it line by line */ }
  return lines(text).slice(0, MAX_UNITS);
}

// ---------------------------------------------------------------- the word keys (a small Bloom filter per file)

const STOP = new Set('the and for are was were what when where which who whom how why does did can could would should will this that these those with from into about your mine our their its his her has have had not you any all some much many tell show give find say said there here than then just also only'.split(' '));
const wordsOf = (s: string) => s.toLowerCase().normalize('NFKC').split(/[^\p{L}\p{N}]+/u).filter(w => w.length > 1);
function hash(s: string, seed: number) {
  let h = 2166136261 ^ seed;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
function setKey(keys: Uint8Array, w: string) {
  const bits = keys.length * 8, a = hash(w, 0), b = hash(w, 0x9e3779b9) | 1;
  for (let i = 0; i < 3; i++) { const n = (a + i * b) % bits; keys[n >> 3] |= 1 << (n & 7); }
}
function hasKey(keys: Uint8Array, w: string) {
  const bits = keys.length * 8;
  if (!bits) return false;
  const a = hash(w, 0), b = hash(w, 0x9e3779b9) | 1;
  for (let i = 0; i < 3; i++) { const n = (a + i * b) % bits; if (!(keys[n >> 3] & (1 << (n & 7)))) return false; }
  return true;
}
/** A file's words (and the first four letters of longer ones, so "rental" is found by "rent") as a bit set of about
 *  10 bits a word, between 32 bytes and 4 KB. */
export function keysOf(name: string, units: Unit[]): Uint8Array {
  const seen = new Set<string>();
  for (const w of wordsOf(name)) seen.add(w);
  for (const u of units) for (const w of wordsOf(u.text)) { seen.add(w); if (w.length > 4) seen.add(w.slice(0, 4)); }
  let bytes = 32;
  while (bytes * 8 < seen.size * 10 && bytes < 4096) bytes *= 2;
  const keys = new Uint8Array(bytes);
  for (const w of seen) setKey(keys, w);
  return keys;
}
/** How well a question's words fit a file's keys (0: none of them). */
function fit(m: Meta, words: string[]) {
  let n = 0;
  const name = m.name.toLowerCase();
  for (const w of words) {
    if (name.includes(w)) n += 3;
    if (hasKey(m.keys, w)) n += 2;
    else if (w.length > 4 && hasKey(m.keys, w.slice(0, 4))) n += 1;
  }
  return n;
}

const sizeOf = (units: Unit[]) => { let n = 0; for (const u of units) n += u.text.length + u.where.length; return n; };
const metaOf = (k: Kept, keys = true): Meta => ({ path: k.path, root: k.root, name: k.name, size: k.size, modified: k.modified, chars: sizeOf(k.units), parts: k.units.length, keys: keys ? keysOf(k.name, k.units) : NO_KEYS });
/** Whether a path is in one of these folders (or is one of them). */
export function under(path: string, folders: string[]) {
  return folders.some(f => { const base = f.replace(/[\\/]+$/, ''); return path === base || path.startsWith(`${base}/`) || path.startsWith(`${base}\\`); });
}

export function memoryShelf(): Shelf & { reads: number; texts(): number } {
  const metas = new Map<string, Meta>(), texts = new Map<string, Unit[]>();
  const shelf = {
    reads: 0,
    /** how many files have their text kept here */
    texts: () => texts.size,
    metas: async () => [...metas.values()],
    text: async (path: string) => { shelf.reads++; return texts.get(path); },
    put: async (m: Meta, units: Unit[]) => { metas.set(m.path, m); if (units.length) texts.set(m.path, units); else texts.delete(m.path); },
    del: async (ps: string[]) => { for (const p of ps) { metas.delete(p); texts.delete(p); } },
    clear: async () => { metas.clear(); texts.clear(); },
  };
  return shelf;
}

export function idbShelf(name = 'mindbot-desktop-files'): Shelf {
  let opening: Promise<IDBDatabase> | null = null;
  const db = () => opening ??= new Promise<IDBDatabase>((res, rej) => {
    const r = indexedDB.open(name, 2);
    r.onupgradeneeded = () => {
      const d = r.result, t = r.transaction;
      if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta', { keyPath: 'path' });
      if (!d.objectStoreNames.contains('text')) d.createObjectStore('text', { keyPath: 'path' });
      /* version 1 kept each file whole in one store: split into the index and the text */
      if (t && d.objectStoreNames.contains('files')) {
        const meta = t.objectStore('meta'), text = t.objectStore('text'), c = t.objectStore('files').openCursor();
        c.onsuccess = () => {
          const cur = c.result;
          if (!cur) { d.deleteObjectStore('files'); return; }
          const k = cur.value as Kept;
          meta.put(metaOf(k)); text.put({ path: k.path, units: k.units });
          cur.continue();
        };
      }
    };
    r.onsuccess = () => { const d = r.result; d.onclose = () => { opening = null; }; res(d); };
    r.onerror = () => { opening = null; rej(r.error); };
  });
  const tx = async (mode: IDBTransactionMode, work: (meta: IDBObjectStore, text: IDBObjectStore) => void) => {
    const d = await db();
    await new Promise<void>((res, rej) => { const t = d.transaction(['meta', 'text'], mode); work(t.objectStore('meta'), t.objectStore('text')); t.oncomplete = () => res(); t.onerror = t.onabort = () => rej(t.error); });
  };
  const get = async <T>(store: string, read: (s: IDBObjectStore) => IDBRequest) => {
    const d = await db();
    return new Promise<T>((res, rej) => { const q = read(d.transaction(store).objectStore(store)); q.onsuccess = () => res(q.result as T); q.onerror = () => rej(q.error); });
  };
  return {
    metas: () => get<Meta[]>('meta', s => s.getAll()),
    text: async path => (await get<{ units: Unit[] } | undefined>('text', s => s.get(path)))?.units,
    /* (no units: the text lives in the folder index, so none is kept here) */
    put: (m, units) => tx('readwrite', (meta, text) => { meta.put(m); if (units.length) text.put({ path: m.path, units }); else text.delete(m.path); }),
    del: ps => tx('readwrite', (meta, text) => { for (const p of ps) { meta.delete(p); text.delete(p); } }),
    clear: () => tx('readwrite', (meta, text) => { meta.clear(); text.clear(); }),
  };
}

export class Library {
  private shelf: Shelf;
  private invoke: Invoke;
  private limit: number;
  private cap: number;
  private cacheCap: number;
  private index = new Map<string, Meta>();
  private chars = 0;
  /** The text in memory, newest use last, at most cacheCap characters. */
  private cache = new Map<string, Unit[]>();
  private cacheChars = 0;
  /** Files that waited because the library was full, in the last pass. */
  full = 0;
  /** The last full listing: what each pass found, by reason, for the folders panel. */
  skipped: Record<string, number> = {};
  private listed: Set<string> | null = null;
  /** Folders the last listing did not list in full; null when it did not say (then nothing is dropped). */
  private incomplete: string[] | null = null;
  /** MindBot's folder index, where the text lives when there is one; and MindBot, told what goes and comes back. */
  private folder: FolderLike | null = null;
  private life: Lifecycle | null = null;

  constructor(shelf: Shelf, invoke: Invoke, limit = 20000, cap = CAP_CHARS, cacheCap = CACHE_CHARS) {
    this.shelf = shelf; this.invoke = invoke; this.limit = limit; this.cap = cap; this.cacheCap = cacheCap;
  }

  /** Gives the library MindBot's folder index (before load()), and MindBot itself for the lifecycle. */
  use(o: { folder?: FolderLike; life?: Lifecycle }) {
    if (o.folder) this.folder = o.folder;
    if (o.life) this.life = o.life;
  }

  /** Loads the list of what was kept, once, at start. No text is read, except once, to move text kept the older way
   *  into the folder index. */
  async load() {
    let all: Meta[] | null;
    try { all = await this.shelf.metas(); } catch { all = null; }
    for (const m of all ?? []) this.addMeta(this.folder ? { ...m, keys: NO_KEYS } : m);
    if (this.folder && all) { try { await this.settle(); } catch { /* tried again at the next start */ } }
  }

  /** Makes the list and the folder index agree: text kept the older way (beside the list) moves into the folder
   *  index, a step at a time, and is let go here; a file whose text is nowhere leaves the list, so the next pass
   *  reads it again; a file only the folder index has (a write cut short) leaves it. Nothing is read again that
   *  was kept. */
  private async settle() {
    const folder = this.folder!;
    const have = new Set(await folder.list());
    let batch: Doc[] = [], moved: Meta[] = [], chars = 0;
    const lost: string[] = [];
    const step = async () => {
      if (!batch.length) return;
      await folder.addMany(batch);
      for (const m of moved) { try { await this.shelf.put({ ...m, keys: NO_KEYS }, []); } catch { /* moved; let go next time */ } }
      batch = []; moved = []; chars = 0;
    };
    for (const m of this.list()) {
      if (have.has(m.path)) continue;
      let units: Unit[] | undefined;
      try { units = await this.shelf.text(m.path); } catch { units = undefined; }
      if (!units?.length) { lost.push(m.path); continue; }
      batch.push(this.doc(m.path, units)); moved.push(m); chars += m.chars;
      if (chars > MOVE_CHARS) await step();
    }
    await step();
    for (const p of lost) { const m = this.index.get(p); if (m) { this.chars -= m.chars; this.index.delete(p); } }
    if (lost.length) { try { await this.shelf.del(lost); } catch { /* left out of the list all the same */ } }
    for (const p of have) if (!this.index.has(p)) await folder.remove(p);
    await folder.flush();
  }

  private addMeta(m: Meta) {
    const old = this.index.get(m.path);
    if (old) this.chars -= old.chars;
    this.index.set(m.path, m);
    this.chars += m.chars;
  }
  private remember(path: string, units: Unit[], keep: Set<string> = new Set([path])) {
    const old = this.cache.get(path);
    if (old) { this.cacheChars -= sizeOf(old); this.cache.delete(path); }
    this.cache.set(path, units);
    this.cacheChars += sizeOf(units);
    for (const [p, u] of this.cache) {
      if (this.cacheChars <= this.cacheCap) break;
      if (keep.has(p)) continue;
      this.cache.delete(p); this.cacheChars -= sizeOf(u);
    }
  }

  get files() { return this.index.size; }
  get used() { return this.chars / this.cap; }
  /** Characters of text the library holds in memory now (never much more than the cache's size; none with a folder
   *  index, whose working set MindBot counts itself, bot.memory()). */
  get held() { return this.cacheChars; }
  /** A rough size of the library in memory, in bytes: the index plus the text in the cache. */
  get bytes() {
    let index = 0, parts = 0;
    for (const m of this.index.values()) index += 160 + (m.path.length + m.root.length + m.name.length) * 2 + m.keys.length;
    for (const u of this.cache.values()) parts += u.length;
    return index + this.cacheChars * 3 + parts * 64;
  }
  nameOf(path: string) { return this.index.get(path)?.name ?? nameOf(path); }
  /** The index: every kept file, without its text. */
  list(): Meta[] { return [...this.index.values()]; }

  private doc(path: string, units: Unit[]): Doc {
    const m = this.index.get(path);
    return { path, name: m?.name ?? nameOf(path), modified: m?.modified ?? 0, units };
  }
  /** The files whose text is in the library's own cache now (none with a folder index). */
  docs(): Doc[] {
    return [...this.cache].filter(([p]) => this.index.has(p)).map(([p, u]) => this.doc(p, u));
  }

  /** One file's text: from memory, else from the shelf (and then kept in memory, within the cache's size); with a
   *  folder index, from there, kept by no one after. */
  async textOf(path: string): Promise<Unit[] | undefined> {
    if (this.folder) {
      if (!this.index.has(path)) return undefined;
      try { return (await this.folder.docs([path]))[0]?.units; } catch { return undefined; }
    }
    const had = this.cache.get(path);
    if (had) { this.remember(path, had); return had; }
    if (!this.index.has(path)) return undefined;
    let units: Unit[] | undefined;
    try { units = await this.shelf.text(path); } catch { units = undefined; }
    if (units) this.remember(path, units);
    return units;
  }

  /** What MindBot answers a question from. With a folder index, nothing: MindBot searches the folder index itself
   *  (createMindBot({ folder })). Otherwise, a library that fits the cache is read whole; a bigger one gives the
   *  files whose words fit the question best, as many as fit the cache, read from the shelf only now. */
  async docsFor(question = ''): Promise<Doc[]> {
    if (this.folder) return [];
    let want: Meta[];
    if (this.chars <= this.cacheCap) want = this.list();
    else {
      const words = [...new Set(wordsOf(question))].filter(w => (w.length > 2 || /\d/.test(w)) && !STOP.has(w));
      const scored = this.list().map(m => ({ m, n: fit(m, words) })).filter(x => x.n > 0).sort((a, b) => b.n - a.n || b.m.modified - a.m.modified);
      want = [];
      let total = 0;
      for (const { m } of scored) { if (want.length && total + m.chars > this.cacheCap) continue; want.push(m); total += m.chars; }
      /* nothing fits the words (a misspelling, a pronoun): what was used last */
      if (!want.length) want = [...this.cache.keys()].map(p => this.index.get(p)).filter((m): m is Meta => !!m);
    }
    const keep = new Set(want.map(m => m.path)), out: Doc[] = [];
    for (const m of want) {
      let units = this.cache.get(m.path);
      if (!units) { try { units = await this.shelf.text(m.path); } catch { units = undefined; } }
      if (!units) continue;
      this.remember(m.path, units, keep);
      out.push(this.doc(m.path, units));
    }
    return out;
  }

  /** One index pass's work: list through the app, offering only new or changed files; read through the app; keep. */
  job(): IndexJob {
    this.full = 0;
    const listed = new Set<string>();
    this.listed = listed;
    this.incomplete = null;
    const skipped: Record<string, number> = {};
    const roots = new Map<string, string>();
    return {
      list: async () => {
        const got = await this.invoke<Listed[] | Listing>('list_files');
        /* the older app gave a bare list: whole unless it reached its cap, and then it did not say where */
        const all = Array.isArray(got) ? got : Array.isArray(got?.files) ? got.files : [];
        if (Array.isArray(got)) this.incomplete = got.length >= this.limit ? null : [];
        else this.incomplete = got?.complete === true ? [] : Array.isArray(got?.incomplete) && got.incomplete.length ? got.incomplete : null;
        const out: IndexEntry[] = [];
        for (const e of all) {
          listed.add(e.path);
          roots.set(e.path, e.root);
          if (!e.local) { skipped[e.why ?? 'unsure'] = (skipped[e.why ?? 'unsure'] ?? 0) + 1; }
          const m = this.index.get(e.path);
          if (m && m.size === e.size && m.modified === e.modified) continue;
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
        const folder = this.folder, m = metaOf(k, !folder), old = this.index.get(entry.path);
        if (this.chars - (old ? old.chars : 0) + m.chars > this.cap) { this.full++; return; }
        if (folder) {
          /* the text goes to the folder index (a changed file replaces what it had); only the list entry stays here */
          try { await folder.add(this.doc(m.path, units)); } catch { return; }
          this.addMeta(m);
          try { await this.shelf.put(m, []); } catch { /* listed for this session only; read again next start */ }
          return;
        }
        this.addMeta(m);
        this.remember(m.path, units);
        try { await this.shelf.put(m, units); } catch { /* kept for this session only */ }
      },
    };
  }

  /** After a pass that finished: files no longer listed go, but only from folders listed in full. A listing that
   *  failed, or was cut short without saying where, drops nothing. */
  async afterPass(report: IndexReport) {
    const listed = this.listed, incomplete = this.incomplete;
    this.listed = null; this.incomplete = null;
    if (report.status === 'done' && listed && incomplete) {
      const gone = [...this.index.keys()].filter(p => !listed.has(p) && !under(p, incomplete));
      /* a file gone from its folder is forgotten by MindBot too, from every store */
      await this.drop(gone, true);
    }
    /* what the pass gave the folder index is written to disk now, not kept waiting in memory */
    try { await this.folder?.flush(); } catch { /* written with the next change */ }
  }

  /** Forgets the files under a folder the person removed, here and in MindBot (forgetFolder: every store, and the
   *  folder refused until it is added again). */
  async dropRoot(root: string) {
    await this.drop(this.list().filter(m => m.root === root || under(m.path, [root])).map(m => m.path), false);
    try { await this.life?.forgetFolder(root); } catch { /* MindBot finishes forgets at its next turn */ }
    try { await this.folder?.flush(); } catch { /* written with the next change */ }
  }

  /** A folder the person added: if MindBot forgot it before (it was removed), it may learn it again. */
  async addedRoot(root: string) {
    try { await this.life?.relearn(root); } catch { /* nothing was forgotten */ }
  }

  private async drop(paths: string[], forget: boolean) {
    if (!paths.length) return;
    for (const p of paths) {
      const m = this.index.get(p);
      if (m) { this.chars -= m.chars; this.index.delete(p); }
      const u = this.cache.get(p);
      if (u) { this.cacheChars -= sizeOf(u); this.cache.delete(p); }
      /* (MindBot takes back what it learned from the file when it leaves the folder index, unless a forget follows:
         this one, or dropRoot's forgetFolder) */
      if (this.folder) { try { await this.folder.remove(p, { retract: false }); } catch { /* left out at the next start (settle) */ } }
      if (forget && this.life) { try { await this.life.forgetSource(p); } catch { /* MindBot finishes forgets at its next turn */ } }
    }
    try { await this.shelf.del(paths); } catch { /* gone from memory; the shelf tries again next time */ }
  }

  /** Lets go of every file (with "forget everything": MindBot forgets the rest itself). */
  async clear() {
    this.index.clear(); this.chars = 0; this.cache.clear(); this.cacheChars = 0; this.skipped = {}; this.full = 0;
    try { await this.shelf.clear(); } catch { /* nothing kept */ }
    if (this.folder) {
      try { for (const p of await this.folder.list()) await this.folder.remove(p); await this.folder.flush(); } catch { /* left out at the next start (settle) */ }
    }
  }
}
