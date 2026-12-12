/* The folder index, kept on disk: the files of the person's folders, read into pieces, with a word list and the
   postings of each word, in pages of a store the app gives (SQLite in Node: node.ts sqlitePages; IndexedDB in a
   browser or the desktop WebView: browser-store.ts idbPages; memoryPages for tests). Only a small working set stays
   in memory: the pages read most recently, under a byte cap, and the writes not yet flushed. A question loads only
   the pages of the word list its words start with, the postings of those words, and the few files whose pieces score
   best; the rest of the folder stays on disk.

     fx.m              how many files, pieces and words in all; the next file number
     fx.p:<path>       the file's number (add, remove, has, list by source)
     fx.h:<id>         the file's name, dates and size
     fx.u:<id>:<n>     its text, 8 units a page (a question loads only the pages its best pieces are in)
     fx.t:<id>         the words it holds, with how many of its pieces hold each (to remove it again)
     fx.v:<letter>     the words that start with a letter: how many pieces hold each, and which posting pages
     fx.s:<word>:<n>   the postings of a word for files n*64 to n*64+63: file, piece, count, piece length
     fx.c:<path>       a file cut for space: its date then, so it is not read again until it changes

   Scores are the search's own (find.ts): the files loaded are searched with the index's figures for all its files
   (Corpus), so a passage scores as it would with every file in memory. Browser-safe: it imports nothing from Node. */
import { pieces, terms, groupsOf, reach, retrieve, type Doc, type Corpus, type Passage } from './find.ts';
import type { KeptStore } from './space.ts';
import { hashText, type Admit } from './lifecycle.ts';
/* (IndexedDB pages, for a browser or the desktop WebView: here so a host imports the folder index from one place) */
export { idbPages } from './developmental/browser-store.ts';

/** Where the index keeps its pages. `write` applies every change at once (null deletes), in one transaction where
 *  the store has them. `keys` lists the keys that start with a prefix. */
export interface PageStore {
  get(key: string): string | null | Promise<string | null>;
  write(changes: [string, string | null][]): void | Promise<void>;
  keys(prefix: string): string[] | Promise<string[]>;
}

/** Pages in memory (tests, or a host with nowhere to keep them). */
export function memoryPages(): PageStore & { size(): number } {
  const m = new Map<string, string>();
  return {
    get: k => m.get(k) ?? null,
    write: cs => { for (const [k, v] of cs) { if (v === null) m.delete(k); else m.set(k, v); } },
    keys: p => [...m.keys()].filter(k => k.startsWith(p)),
    size: () => { let n = 0; for (const [k, v] of m) n += (k.length + v.length) * 2; return n; },
  };
}

/** Pages in a store an app already gave MindBot (createMindBot({ store })), under a prefix. */
export function keptPages(store: KeptStore, prefix = 'mindbot.folder.'): PageStore {
  return {
    get: k => store.getItem(prefix + k),
    write: cs => { for (const [k, v] of cs) { if (v === null) store.removeItem(prefix + k); else store.setItem(prefix + k, v); } },
    keys: p => store.keys(prefix + p).map(k => k.slice(prefix.length)),
  };
}

/** The knowledge lifecycle a MindBot puts on the folder index it was given (createMindBot({ folder }), lifecycle.ts):
 *  each file added is admitted with its content hash first. A forgotten file (or one under a forgotten folder) is
 *  refused and not indexed; a changed one replaces the old version, and what was learned from that version is taken
 *  back (`retract`, which must not wait on the folder index). A file removed is retracted too. */
export interface FolderGate {
  admit(path: string, hash: string): Admit | Promise<Admit>;
  retract(path: string): void;
}

type Meta = { v: 1; next: number; N: number; len: number; files: number };
type Head = { path: string; name: string; modified?: number; rev?: string; /** its content hash (lifecycle.ts hashText) */ hash?: string; boost?: number; strict?: boolean; units: number; pieces: number; len: number; chars: number; /** for a large file: the unit each piece is in */ pu?: string };
type Vocab = Map<string, { df: number; segs: number[] }>;
export interface FolderStats { files: number; pieces: number; words: number; /** bytes of the working set in memory now */ working: number; cacheBytes: number }

const SEG = 64, PER_PAGE = 8, NAME_PIECE = 1048575;
const letterOf = (w: string) => w.normalize('NFD').replace(/[̀-ͯ]/g, '')[0] ?? '_';

/** A file in a folder that is read on its own, without the person picking it: Downloads, Documents, Desktop. First to
 *  be cut when space runs out, and read last. */
export const isLowFolder = (path: string) => /(?:^|[\\/])(?:Downloads|Documents|Desktop)(?:[\\/]|$)/i.test(path);

/** A small cache of pages under a byte cap, oldest out first. */
class Lru<V> {
  private m = new Map<string, { v: V; n: number }>();
  used = 0;
  cap: number;
  constructor(cap: number) { this.cap = cap; }
  get(k: string): V | undefined { const e = this.m.get(k); if (!e) return undefined; this.m.delete(k); this.m.set(k, e); return e.v; }
  set(k: string, v: V, n: number) {
    this.delete(k);
    if (n > this.cap) return;
    this.m.set(k, { v, n }); this.used += n;
    for (const [ok, oe] of this.m) { if (this.used <= this.cap) break; this.m.delete(ok); this.used -= oe.n; }
  }
  delete(k: string) { const e = this.m.get(k); if (e) { this.m.delete(k); this.used -= e.n; } }
  clear() { this.m.clear(); this.used = 0; }
  resize(cap: number) { this.cap = Math.max(0, cap); this.set('\u0000', undefined as V, 0); this.delete('\u0000'); }
}

function parseVocab(s: string | null): Vocab {
  const v: Vocab = new Map();
  if (!s) return v;
  for (const line of s.split('\n')) { if (!line) continue; const [w, df, segs] = line.split('\t'); v.set(w, { df: Number(df), segs: segs ? segs.split(',').map(Number) : [] }); }
  return v;
}
const vocabText = (v: Vocab) => { const out: string[] = []; for (const [w, e] of v) out.push(`${w}\t${e.df}\t${e.segs.join(',')}`); return out.join('\n'); };
const vocabCost = (v: Vocab) => { let n = 64; for (const w of v.keys()) n += w.length * 2 + 120; return n; };

/* The rows of the postings of a question's words: one per piece, its key (file × 2^20 + its place; the file's name
   NAME_PIECE) and, in one flat array, the counts of the words (column per word) and the piece's length (last column).
   Read digit by digit: no string per posting. (Kept apart from the question's other work, so what the engine compiles
   for a hot loop stays small.) */
function postingRows(raws: string[], rawWord: number[], L: number): { keys: number[]; tfs: Float64Array } {
  const row = new Map<number, number>(), keys: number[] = [];
  let tfs = new Float64Array(256 * L);
  for (let r = 0; r < raws.length; r++) {
    const raw = raws[r], wi = rawWord[r], n = raw.length;
    let i = 0;
    while (i < n) {
      let file = 0, piece = 0, count = 0, len = 0, c = raw.charCodeAt(i);
      while (i < n && c !== 46) { file = file * 10 + c - 48; c = raw.charCodeAt(++i); }
      c = raw.charCodeAt(++i);
      if (c === 110) { piece = NAME_PIECE; c = raw.charCodeAt(++i); } else while (i < n && c !== 46) { piece = piece * 10 + c - 48; c = raw.charCodeAt(++i); }
      c = raw.charCodeAt(++i);
      while (i < n && c !== 46) { count = count * 10 + c - 48; c = raw.charCodeAt(++i); }
      c = raw.charCodeAt(++i);
      while (i < n && c !== 32) { len = len * 10 + c - 48; c = raw.charCodeAt(++i); }
      i++;
      const key = file * 1048576 + piece;
      let k = row.get(key);
      if (k === undefined) {
        k = keys.length; keys.push(key); row.set(key, k);
        if ((k + 1) * L > tfs.length) { const t = new Float64Array(tfs.length * 2); t.set(tfs); tfs = t; }
        tfs[k * L + L - 1] = len;
      }
      tfs[k * L + wi] = count;
    }
  }
  return { keys, tfs };
}

/* The files whose name holds a word of the question as asked. */
function namedFiles(keys: number[], tfs: Float64Array, L: number, qsAt: number[]): Set<number> {
  const named = new Set<number>();
  for (let k = 0; k < keys.length; k++) {
    if (keys[k] % 1048576 !== NAME_PIECE) continue;
    for (const i of qsAt) if (tfs[k * L + i] > 0) { named.add(Math.floor(keys[k] / 1048576)); break; }
  }
  return named;
}

/* Each piece scored as the search scores it (find.ts retrieve): BM25 over the question's word groups, and how sure
   (the share of the question's weight it holds, in tenths). */
function scoreRows(keys: number[], tfs: Float64Array, L: number, G: number[][], idfs: number[], lws: number[], kin: boolean[], heldOf: number[], total: number, avg: number, named: Set<number>): { sure: Float64Array; score: Float64Array } {
  const n = keys.length, sure = new Float64Array(n), score = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    let sc = 0, held = 0;
    const base = k * L, plen = tfs[base + L - 1];
    for (let gi = 0; gi < G.length; gi++) {
      let best = 0, bestI = -1;
      const g = G[gi];
      for (let j = 0; j < g.length; j++) { const i = g[j], f = tfs[base + i]; if (!f) continue; const v = idfs[i] * lws[i] * (f * 2.2) / (f + 1.2 * (0.25 + 0.75 * plen / avg)); if (v > best) { best = v; bestI = i; } }
      if (best) { sc += best; held += heldOf[gi] * (kin[bestI] ? lws[bestI] : 1); }
    }
    sure[k] = Math.round(Math.min(1, held / total) * 10);
    score[k] = sc * (named.has(Math.floor(keys[k] / 1048576)) ? 1.6 : 1);
  }
  return { sure, score };
}

/* The best `want` files by their best piece (surest, then highest score, then first indexed), and the best 6 pieces of
   each (not its name), as a sort of every piece would give them, without sorting every piece. */
function bestFiles(keys: number[], sure: Float64Array, score: Float64Array, want: number): { ids: number[]; need: Map<number, Set<number>> } {
  const before = (a: number, b: number) => sure[b] - sure[a] || score[b] - score[a] || keys[a] - keys[b];
  const top = new Map<number, number>();
  for (let k = 0; k < keys.length; k++) { const id = Math.floor(keys[k] / 1048576), t = top.get(id); if (t === undefined || before(k, t) < 0) top.set(id, k); }
  const ids = [...top.values()].sort(before).slice(0, want).map(k => Math.floor(keys[k] / 1048576));
  const chosen = new Map<number, number[]>(ids.map(id => [id, []]));
  for (let k = 0; k < keys.length; k++) chosen.get(Math.floor(keys[k] / 1048576))?.push(k);
  const need = new Map<number, Set<number>>();
  for (const [id, ks] of chosen) {
    const s = new Set<number>();
    for (const k of ks.sort(before)) { const pi = keys[k] % 1048576; if (pi !== NAME_PIECE) s.add(pi); if (s.size >= 6) break; }
    need.set(id, s);
  }
  return { ids, need };
}

/** The folder index. Every call is safe to make at any time: calls run one after another. Writes are kept in memory
 *  and flushed together (when more than `flushBytes` wait, on flush(), and before a search sees them it reads them
 *  from memory), so a crash loses at most the files added since the last flush, never half a file. */
export class FolderIndex {
  private pages: PageStore;
  private cache: Lru<string>;
  private vocabs: Lru<Vocab>;
  private dirty = new Map<string, string | null>();
  private dirtyVocab = new Map<string, Vocab>();
  private dirtyBytes = 0;
  private flushBytes: number;
  private meta: Meta | null = null;
  private chain: Promise<unknown> = Promise.resolve();
  private gate: FolderGate | null = null;

  private maxLen: number;
  private low: (path: string) => boolean;
  /** maxWords: the words it keeps at most (about 24 bytes on disk a word, so 12 million is about 300 MB, Topogram's
   *  limit); past it files are cut, low-priority folders first (`low`: Downloads, Documents and Desktop unless set),
   *  then the oldest. A cut file is remembered with its date, so it is not read again until it changes. */
  constructor(pages: PageStore, o: { cacheBytes?: number; flushBytes?: number; maxWords?: number; low?: (path: string) => boolean } = {}) {
    this.pages = pages;
    this.maxLen = o.maxWords ?? 12_000_000;
    this.low = o.low ?? isLowFolder;
    const cap = o.cacheBytes ?? 2 * 1048576;
    this.cache = new Lru<string>(Math.floor(cap / 2));
    this.vocabs = new Lru<Vocab>(Math.ceil(cap / 2));
    this.flushBytes = o.flushBytes ?? 4 * 1048576;
  }

  private serial<T>(work: () => Promise<T>): Promise<T> {
    const job = this.chain.then(work);
    this.chain = job.catch(() => undefined);
    return job;
  }

  private async read(k: string): Promise<string | null> {
    if (this.dirty.has(k)) return this.dirty.get(k)!;
    const c = this.cache.get(k);
    if (c !== undefined) return c;
    const v = await this.pages.get(k);
    if (v !== null && !k.startsWith('fx.u:')) this.cache.set(k, v, k.length * 2 + v.length * 2 + 64);
    return v;
  }
  private put(k: string, v: string | null) {
    const old = this.dirty.get(k);
    if (typeof old === 'string') this.dirtyBytes -= old.length * 2;
    this.dirty.set(k, v);
    if (v !== null) this.dirtyBytes += v.length * 2;
    this.cache.delete(k);
  }
  private async vocab(letter: string): Promise<Vocab> {
    const k = `fx.v:${letter}`;
    const d = this.dirtyVocab.get(letter);
    if (d) return d;
    const c = this.vocabs.get(k);
    if (c) return c;
    const v = parseVocab(await this.pages.get(k));
    this.vocabs.set(k, v, vocabCost(v));
    return v;
  }
  private async vocabForWrite(letter: string): Promise<Vocab> {
    let v = this.dirtyVocab.get(letter);
    if (!v) { v = new Map(await this.vocab(letter)); this.dirtyVocab.set(letter, v); this.vocabs.delete(`fx.v:${letter}`); this.dirtyBytes += vocabCost(v); }
    return v;
  }
  private async loadMeta(): Promise<Meta> {
    if (this.meta) return this.meta;
    const raw = await this.read('fx.m');
    let m: Meta | null = null;
    try { m = raw ? JSON.parse(raw) as Meta : null; } catch { m = null; }
    this.meta = m && m.v === 1 ? m : { v: 1, next: 0, N: 0, len: 0, files: 0 };
    return this.meta;
  }

  /** Puts the knowledge lifecycle of a MindBot on this index (createMindBot({ folder }) does), or takes it off (null).
   *  One MindBot's at a time: give each MindBot its own folder index. */
  useGate(gate: FolderGate | null) { this.gate = gate; }

  /** Adds a file, or replaces it when its path is already indexed. With a MindBot's lifecycle on it (useGate), a
   *  forgotten file is not added, and what was learned from the version a changed file replaces is taken back. */
  add(d: Doc): Promise<void> {
    return this.serial(async () => {
      await this.putNow(d);
      if (this.dirtyBytes > this.flushBytes) await this.flushNow();
    });
  }
  /** Adds many files and flushes once. */
  addMany(ds: Iterable<Doc>): Promise<void> {
    return this.serial(async () => {
      for (const d of ds) { await this.putNow(d); if (this.dirtyBytes > this.flushBytes) await this.flushNow(); }
      await this.flushNow();
    });
  }
  /** Removes a file (by its path); false when it was not indexed. With a MindBot's lifecycle on it, what was learned
   *  from the file is taken back too, unless `retract` is false (a forget that reaches every store itself). */
  remove(path: string, o: { retract?: boolean } = {}): Promise<boolean> {
    return this.serial(async () => {
      const r = await this.removeNow(path);
      this.put(`fx.c:${path}`, null);
      if (r && o.retract !== false) this.retract(path);
      if (this.dirtyBytes > this.flushBytes) await this.flushNow();
      return r;
    });
  }
  private retract(path: string) { try { this.gate?.retract(path); } catch { /* taken back at its next change */ } }
  private async headOf(path: string): Promise<Head | null> {
    const id = await this.read(`fx.p:${path}`);
    const raw = id === null ? null : await this.read(`fx.h:${id}`);
    try { return raw ? JSON.parse(raw) as Head : null; } catch { return null; }
  }
  /* one file through the lifecycle, then into the index (replacing what its path had) */
  private async putNow(d: Doc) {
    const hash = hashText(d.units), gate = this.gate;
    let a: Admit = 'new';
    if (gate) { try { a = await gate.admit(d.path, hash); } catch { a = 'new'; } }
    const head = await this.headOf(d.path);
    /* (refused: a forget that did not reach the index yet is finished here) */
    if (a === 'refused') { await this.removeNow(d.path); return; }
    if (head && head.hash === hash && head.name === d.name && head.modified === d.modified && head.rev === d.rev) return;
    if (head) await this.removeNow(d.path);
    await this.addNow(d, hash);
    this.put(`fx.c:${d.path}`, null);
    if (a === 'changed' || (head && head.hash !== hash)) this.retract(d.path);
    if ((await this.loadMeta()).len > this.maxLen) await this.fitNow();
  }
  /* over the space it may use: files go, low-priority folders first, then the oldest, until it is at 85% */
  private async fitNow() {
    const meta = await this.loadMeta(), heads: Head[] = [];
    const paths = new Set((await this.pages.keys('fx.p:')).map(k => k.slice(5)));
    for (const [k, v] of this.dirty) if (k.startsWith('fx.p:')) { if (v === null) paths.delete(k.slice(5)); else paths.add(k.slice(5)); }
    for (const p of paths) { const h = await this.headOf(p); if (h) heads.push(h); }
    const low = (h: Head) => { try { return this.low(h.path) ? 0 : 1; } catch { return 1; } };
    heads.sort((a, b) => low(a) - low(b) || (a.modified ?? 0) - (b.modified ?? 0));
    for (const h of heads) {
      if (meta.len <= this.maxLen * 0.85) break;
      await this.removeNow(h.path);
      this.retract(h.path);
      this.put(`fx.c:${h.path}`, String(h.modified ?? 0));
    }
  }
  /** Whether a file is indexed. */
  /** Whether a file is indexed (or was cut for space) as it was at `modified`: then it need not be read again. */
  same(path: string, modified: number): Promise<boolean> {
    return this.serial(async () => {
      if ((await this.read(`fx.c:${path}`)) === String(modified)) return true;
      return (await this.headOf(path))?.modified === modified;
    });
  }
  /** The files cut for space (their paths), since none were. */
  cut(): Promise<string[]> {
    return this.serial(async () => {
      const out = new Set((await this.pages.keys('fx.c:')).map(k => k.slice(5)));
      for (const [k, v] of this.dirty) if (k.startsWith('fx.c:')) { if (v === null) out.delete(k.slice(5)); else out.add(k.slice(5)); }
      return [...out];
    });
  }
  has(path: string): Promise<boolean> { return this.serial(async () => (await this.read(`fx.p:${path}`)) !== null); }
  /** The paths of every indexed file. */
  list(): Promise<string[]> {
    return this.serial(async () => {
      const out = new Set((await this.pages.keys('fx.p:')).map(k => k.slice(5)));
      for (const [k, v] of this.dirty) if (k.startsWith('fx.p:')) { if (v === null) out.delete(k.slice(5)); else out.add(k.slice(5)); }
      return [...out];
    });
  }
  /** Writes what waits in memory to the store, in one go. */
  flush(): Promise<void> { return this.serial(() => this.flushNow()); }
  /** Lets go of the pages kept in memory (writes are flushed first). The index stays whole on disk. */
  shed(): Promise<void> { return this.serial(async () => { await this.flushNow(); this.cache.clear(); this.vocabs.clear(); this.meta = null; }); }
  /** Sets the byte cap of the pages kept in memory (the memory governor lowers it under pressure). */
  setCacheBytes(n: number) { this.cache.resize(Math.floor(n / 2)); this.vocabs.resize(Math.ceil(n / 2)); }
  /** Bytes the index holds in memory now: cached pages and writes not yet flushed. */
  workingBytes(): number { return this.cache.used + this.vocabs.used + this.dirtyBytes; }
  async stats(): Promise<FolderStats> {
    return this.serial(async () => {
      const m = await this.loadMeta();
      return { files: m.files, pieces: m.N, words: 0, working: this.workingBytes(), cacheBytes: this.cache.cap + this.vocabs.cap };
    });
  }
  /** Files by path, loaded from disk (whole). */
  docs(paths: string[]): Promise<Doc[]> {
    return this.serial(async () => { const out: Doc[] = []; for (const p of paths) { const id = await this.read(`fx.p:${p}`); if (id !== null) { const d = await this.docOf(Number(id)); if (d) out.push(d); } } return out; });
  }
  /** Every indexed file, loaded from disk: for a question about all of them (a sum of every invoice). The files are
   *  let go with the turn. */
  async all(): Promise<Doc[]> { return this.docs(await this.list()); }

  /** The passages that best fit the question, as find.ts retrieve finds them over every file of the index. */
  async search(question: string, k = 6): Promise<Passage[] & { fixed: [string, string][]; absent: string[] }> {
    const { docs, corpus } = await this.around(question, { files: Math.max(24, 6 * k) });
    return retrieve(docs, question, k, null, corpus);
  }

  /** The files most likely to hold the answer to a question (the best `files` by their best piece, scored as the
   *  search scores them), loaded from disk, with the index's figures for all its files. A small index (64 files or
   *  fewer) gives every file and no figures, so the search is exactly the search over every file. */
  around(question: string, o: { files?: number } = {}): Promise<{ docs: Doc[]; corpus: Corpus | null }> {
    return this.serial(async () => {
      const meta = await this.loadMeta();
      if (!meta.files) return { docs: [], corpus: null };
      if (meta.files <= 64) {
        const out: Doc[] = [];
        for (const k of new Set([...(await this.pages.keys('fx.p:')), ...[...this.dirty.keys()].filter(x => x.startsWith('fx.p:'))])) { const id = await this.read(k); if (id !== null) { const d = await this.docOf(Number(id)); if (d) out.push(d); } }
        return { docs: out, corpus: null };
      }
      const qs = [...new Set(terms(question))];
      const df = new Map<string, number>(), loaded = new Set<string>();
      const load = async (ws: string[]) => {
        for (const l of new Set(ws.map(letterOf))) {
          if (loaded.has(l)) continue;
          loaded.add(l);
          for (const [w, e] of await this.vocab(l)) df.set(w, e.df);
        }
      };
      await load(qs.flatMap(reach));
      /* a spelling fix can lead to other words (its synonyms, its related words): their pages too */
      const first = groupsOf(qs, df);
      await load(first.fixed.flatMap(([, w]) => reach(w)));
      const { each, lw } = loaded.size ? groupsOf(qs, df) : first;
      const groups = each.filter(g => g.length);
      const N = meta.N || 1, avg = meta.len / N;
      const idf = (w: string) => Math.log(1 + (N - (df.get(w) ?? 0) + 0.5) / ((df.get(w) ?? 0) + 0.5));
      const maxIdf = Math.log(1 + (N + 0.5) / 0.5);
      const total = each.reduce((n, g) => { const mine = g.filter(w => !lw.has(w)); return n + (mine.length ? Math.max(...mine.map(idf)) : g.length ? Math.max(...g.map(idf)) : maxIdf * 0.5); }, 0) || 1;
      /* the postings of every word the question may use: piece → the counts of those words, and its length */
      /* the postings of every word the question may use, read first (the only waits), then worked through in one go,
         so what is made for it dies young. A piece is a number, file × 2^20 + its place (the file's name NAME_PIECE);
         its counts sit in one flat array, a row per piece, a column per word and its length last: no object per piece */
      const W = [...new Set(groups.flat())], at = new Map(W.map((w, i) => [w, i])), L = W.length + 1;
      const raws: string[] = [], rawWord: number[] = [];
      for (const w of W) {
        const e = (await this.vocab(letterOf(w))).get(w);
        if (!e) continue;
        for (const s of e.segs) { const raw = await this.read(`fx.s:${w}:${s}`); if (raw) { raws.push(raw); rawWord.push(at.get(w)!); } }
      }
      const { keys, tfs } = postingRows(raws, rawWord, L);
      raws.length = 0;
      const G = groups.map(g => g.map(w => at.get(w)!)), idfs = W.map(idf), lws = W.map(w => lw.get(w) ?? 1), kin = W.map(w => lw.has(w));
      const heldOf = G.map(g => Math.max(...g.filter(i => !kin[i]).map(i => idfs[i]), 0));
      const qsAt = qs.map(q => at.get(q)).filter((i): i is number => i !== undefined);
      /* a question that names the file favours it, as the search does (its name is a piece of its own) */
      const named = namedFiles(keys, tfs, L, qsAt);
      const { sure, score } = scoreRows(keys, tfs, L, G, idfs, lws, kin, heldOf, total, avg, named);
      const { ids, need } = bestFiles(keys, sure, score, o.files ?? 18);
      /* (loaded in the order they were indexed, as the search over every file meets them, so ties fall the same way) */
      ids.sort((a, b) => a - b);
      const docs: Doc[] = [];
      for (const id of ids) { const d = await this.docOf(id, need.get(id)); if (d) docs.push(d); }
      return { docs, corpus: { N: meta.N, len: meta.len, df, paths: new Set(docs.map(d => d.path)) } };
    });
  }

  private async docOf(id: number, piecesWanted?: Set<number>): Promise<Doc | null> {
    const raw = await this.read(`fx.h:${id}`);
    if (!raw) return null;
    const h = JSON.parse(raw) as Head;
    const pagesN = Math.ceil(h.units / PER_PAGE);
    let wanted: number[] = [...Array(pagesN).keys()];
    if (h.pu && piecesWanted) {
      const pu = h.pu.split(',').map(Number), set = new Set<number>([0]);
      for (const p of piecesWanted) if (pu[p] !== undefined) set.add(Math.floor(pu[p] / PER_PAGE));
      wanted = [...set].sort((a, b) => a - b);
    }
    const units: Doc['units'] = [];
    for (const n of wanted) { const u = await this.read(`fx.u:${id}:${n}`); if (u) units.push(...JSON.parse(u) as Doc['units']); }
    const d: Doc = { path: h.path, name: h.name, units };
    if (h.modified !== undefined) d.modified = h.modified;
    /* (with no version of its own, its content hash is its version: what was worked out from an older text is not
       taken for this one) */
    if (h.rev !== undefined) d.rev = h.rev; else if (h.hash) d.rev = h.hash;
    /* only some pages: its version names them, so what was worked out from other pages is not taken for these */
    if (wanted.length < pagesN) d.rev = `${h.rev ?? h.hash ?? ''}#${wanted.join('.')}`;
    if (h.boost !== undefined) d.boost = h.boost;
    if (h.strict) d.strict = true;
    return d;
  }

  private async addNow(d: Doc, hash = hashText(d.units)) {
    const meta = await this.loadMeta();
    const id = meta.next++, seg = Math.floor(id / SEG);
    const ps = pieces(d);
    const counts = new Map<string, number>(), posts = new Map<string, string[]>();
    let len = 0;
    ps.forEach((p, i) => {
      len += p.len;
      for (const [w, f] of p.tf) { counts.set(w, (counts.get(w) ?? 0) + 1); let l = posts.get(w); if (!l) posts.set(w, l = []); l.push(`${id}.${i === ps.length - 1 && p.where === 'File name' ? 'n' : i}.${f}.${p.len}`); }
    });
    for (const [w, c] of counts) {
      const v = await this.vocabForWrite(letterOf(w));
      const e = v.get(w);
      if (e) { e.df += c; if (!e.segs.includes(seg)) e.segs.push(seg); } else { v.set(w, { df: c, segs: [seg] }); this.dirtyBytes += w.length * 2 + 120; }
      const k = `fx.s:${w}:${seg}`, old = await this.read(k);
      this.put(k, old ? `${old} ${posts.get(w)!.join(' ')}` : posts.get(w)!.join(' '));
    }
    let chars = 0;
    for (const u of d.units) chars += u.text.length;
    /* the unit each piece is in: pieces are made a unit at a time, in order, and the file's name is the last */
    let pu: string | undefined;
    if (d.units.length > PER_PAGE) {
      const at: number[] = [];
      d.units.forEach((u, k) => { for (let n = pieces({ path: '', name: '', units: [u] }).length; n > 0; n--) at.push(k); });
      pu = at.join(',');
    }
    const head: Head = { path: d.path, name: d.name, hash, units: d.units.length, pieces: ps.length, len, chars, ...(pu ? { pu } : {}) };
    if (d.modified !== undefined) head.modified = d.modified;
    if (d.rev !== undefined) head.rev = d.rev;
    if (d.boost !== undefined) head.boost = d.boost;
    if (d.strict) head.strict = true;
    this.put(`fx.p:${d.path}`, String(id));
    this.put(`fx.h:${id}`, JSON.stringify(head));
    for (let n = 0; n * PER_PAGE < d.units.length; n++) this.put(`fx.u:${id}:${n}`, JSON.stringify(d.units.slice(n * PER_PAGE, (n + 1) * PER_PAGE).map(u => (u.page === undefined ? { where: u.where, text: u.text } : { where: u.where, page: u.page, text: u.text }))));
    this.put(`fx.t:${id}`, [...counts].map(([w, c]) => `${w}\t${c}`).join('\n'));
    meta.N += ps.length; meta.len += len; meta.files++;
    this.put('fx.m', JSON.stringify(meta));
  }

  private async removeNow(path: string): Promise<boolean> {
    const idRaw = await this.read(`fx.p:${path}`);
    if (idRaw === null) return false;
    const id = Number(idRaw), seg = Math.floor(id / SEG), meta = await this.loadMeta();
    const headRaw = await this.read(`fx.h:${id}`), head = headRaw ? JSON.parse(headRaw) as Head : null;
    const words = (await this.read(`fx.t:${id}`)) ?? '';
    for (const line of words.split('\n')) {
      if (!line) continue;
      const [w, c] = line.split('\t');
      const v = await this.vocabForWrite(letterOf(w)), e = v.get(w);
      const k = `fx.s:${w}:${seg}`, raw = await this.read(k);
      const rest = raw ? raw.split(' ').filter(p => !p.startsWith(`${id}.`)).join(' ') : '';
      this.put(k, rest || null);
      if (!e) continue;
      e.df -= Number(c);
      if (!rest) e.segs = e.segs.filter(s => s !== seg);
      if (e.df <= 0 || !e.segs.length) v.delete(w);
    }
    if (head) {
      for (let n = 0; n * PER_PAGE < head.units; n++) this.put(`fx.u:${id}:${n}`, null);
      meta.N -= head.pieces; meta.len -= head.len;
    }
    meta.files = Math.max(0, meta.files - 1);
    this.put(`fx.h:${id}`, null); this.put(`fx.t:${id}`, null); this.put(`fx.p:${path}`, null);
    this.put('fx.m', JSON.stringify(meta));
    return true;
  }

  private async flushNow() {
    if (!this.dirty.size && !this.dirtyVocab.size) return;
    const changes: [string, string | null][] = [...this.dirty];
    for (const [l, v] of this.dirtyVocab) changes.push([`fx.v:${l}`, v.size ? vocabText(v) : null]);
    await this.pages.write(changes);
    this.dirty.clear(); this.dirtyVocab.clear(); this.dirtyBytes = 0;
  }
}
