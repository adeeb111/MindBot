/* The ledger of sources (lifecycle.ts says what it is for), loaded when a MindBot first needs it: a turn given
   documents, a forget, or a ledger already kept. */
import type { Kept } from './space';
import { under, LEDGER_KEY as KEY, type Admit, type SourceStatus } from './lifecycle';

type Row = { h?: string; f?: 1; t: number; r?: [number, number, 0 | 1]; p?: string[] };
type Book = { v: 1; rows: Record<string, Row>; folders?: string[]; migrated?: 1 };
const MAX_ROWS = 50000;

export class Ledger {
  private raw: string | null | undefined;
  private book: Book = { v: 1, rows: {} };
  private readonly kept: Pick<Kept, 'getItem' | 'setItem'>;
  private readonly relearnChanged: boolean;
  constructor(kept: Pick<Kept, 'getItem' | 'setItem'>, o: { relearnChanged?: boolean } = {}) {
    this.kept = kept;
    this.relearnChanged = o.relearnChanged === true;
  }
  /* read again only when what is kept changed (bot.forget clears it under the ledger) */
  private now(): Book {
    let raw: string | null = null;
    try { raw = this.kept.getItem(KEY); } catch { return this.book; }
    if (raw === this.raw) return this.book;
    this.raw = raw;
    try { const b = raw ? JSON.parse(raw) as Book : null; this.book = b && b.v === 1 && b.rows && typeof b.rows === 'object' ? b : { v: 1, rows: {} }; } catch { this.book = { v: 1, rows: {} }; }
    return this.book;
  }
  private held = 0;
  private dirty = false;
  /** Runs `work` with saving held until it ends: one write for many changes (a turn admitting many documents). */
  batch<T>(work: () => T): T {
    this.held++;
    try { return work(); } finally { if (--this.held === 0 && this.dirty) this.save(); }
  }
  /** Whether the research engine's own tombstones were moved in already (migrate). */
  migrated(): boolean { return this.now().migrated === 1; }
  private save() {
    if (this.held) { this.dirty = true; return; }
    this.dirty = false;
    const b = this.book, keys = Object.keys(b.rows);
    /* past the cap the oldest live rows go; tombstones and pending forgets are never dropped */
    if (keys.length > MAX_ROWS) for (const k of keys.filter(k => !b.rows[k].f).sort((x, y) => b.rows[x].t - b.rows[y].t).slice(0, keys.length - MAX_ROWS)) delete b.rows[k];
    const raw = JSON.stringify(b);
    try { this.kept.setItem(KEY, raw); this.raw = raw; } catch { /* kept for this session only */ }
  }
  private folderOf(path: string) { return (this.now().folders ?? []).find(f => under(path, f)); }

  /** Whether a document may be learned, and how: `hash` is its content now. Records a new or changed hash. */
  admit(path: string, hash: string, now = Date.now()): Admit {
    const b = this.now(), row = b.rows[path];
    if (row?.p?.length) return 'refused';
    if (row?.f) {
      if (!this.relearnChanged || !row.h || row.h === hash) return 'refused';
      b.rows[path] = { h: hash, t: now };
      this.save();
      return 'changed';
    }
    if (this.folderOf(path)) return 'refused';
    if (!row) { b.rows[path] = { h: hash, t: now }; this.save(); return 'new'; }
    if (row.h === hash) return 'same';
    b.rows[path] = { h: hash, t: now };
    this.save();
    return 'changed';
  }
  /** Whether a source is refused (forgotten, under a forgotten folder, or still being forgotten). Records nothing. */
  refused(path: string): boolean { const row = this.now().rows[path]; return !!row?.f || !!row?.p?.length || !!this.folderOf(path); }
  /** The tombstone, written before any store is reached: `stores` are those still to forget it. */
  tombstone(path: string, stores: string[], now = Date.now()) {
    const b = this.now(), row = b.rows[path];
    b.rows[path] = { ...(row?.h ? { h: row.h } : {}), f: 1, t: now, ...(stores.length ? { p: [...new Set([...(row?.p ?? []), ...stores])] } : {}) };
    this.save();
  }
  /** A whole folder tombstoned: every file under it, known or not, is refused until relearn(folder). */
  tombstoneFolder(folder: string) { const b = this.now(); b.folders = [...new Set([...(b.folders ?? []), folder])].slice(-1024); this.save(); }
  /** One store reached for a forget. */
  done(path: string, store: string) {
    const row = this.now().rows[path];
    if (!row?.p) return;
    row.p = row.p.filter(s => s !== store);
    if (!row.p.length) delete row.p;
    this.save();
  }
  /** Forgets still under way: each source and the stores it is waiting on. */
  pending(): [string, string[]][] { return Object.entries(this.now().rows).filter(([, r]) => r.p?.length).map(([k, r]) => [k, [...r.p!]]); }
  /** Lifts the tombstone of a source, or of a folder and every source under it, so it may be learned again. Not
   *  while a forget of it is still under way (finish those first): those stay refused. How many were lifted. */
  relearn(pathOrFolder: string): number {
    const b = this.now();
    let n = 0;
    if (b.folders?.includes(pathOrFolder)) { b.folders = b.folders.filter(f => f !== pathOrFolder); if (!b.folders.length) delete b.folders; n++; }
    for (const [k, r] of Object.entries(b.rows)) if (r.f && !r.p?.length && under(k, pathOrFolder)) { delete b.rows[k]; n++; }
    if (n) this.save();
    return n;
  }
  /** Lets go of a live source's row (a document the app no longer has: bot.retract). A tombstone, or a forget still
   *  under way, stays. Whether a row went. */
  drop(path: string): boolean {
    const b = this.now(), row = b.rows[path];
    if (!row || row.f || row.p?.length) return false;
    delete b.rows[path];
    this.save();
    return true;
  }
  /** How much of a document was read, when a cap cut it; n >= m clears it. */
  markRead(path: string, n: number, m: number, unit: 'characters' | 'bytes' = 'characters') {
    const rows = this.now().rows;
    let row = rows[path];
    if (row?.f) return;
    if (!row) { if (n >= m) return; row = rows[path] = { t: Date.now() }; }
    if (n >= m) { if (!row.r) return; delete row.r; } else if (row.r && row.r[0] === n && row.r[1] === m) return; else row.r = [n, m, unit === 'bytes' ? 1 : 0];
    this.save();
  }
  /** Sources known under a folder (or everywhere), live and forgotten. */
  paths(folder?: string): string[] { return Object.keys(this.now().rows).filter(k => !folder || under(k, folder)); }
  /** One source's status, or undefined. */
  get(path: string): SourceStatus | undefined { const r = this.now().rows[path]; return r ? status(path, r) : undefined; }
  /** Every source known: what was learned, what was forgotten, what a cap cut short. */
  list(): SourceStatus[] { return Object.entries(this.now().rows).map(([k, r]) => status(k, r)); }
  /** Folders forgotten as a whole. */
  folders(): string[] { return [...(this.now().folders ?? [])]; }
  /** One-time move of the research engine's own tombstones into the ledger (its list stays, as a copy for backups).
   *  Whether this call moved them. */
  migrate(forgotten: readonly string[], now = Date.now()): boolean {
    const b = this.now();
    if (b.migrated) return false;
    for (const s of forgotten) if (typeof s === 'string' && s && !b.rows[s]?.f) b.rows[s] = { f: 1, t: now };
    b.migrated = 1;
    this.save();
    return true;
  }
  /** What the research engine reads its tombstones through (v2.ts useLedger). */
  view() { return { has: (source: string) => !!this.now().rows[source]?.f, add: (source: string) => { if (!this.now().rows[source]?.f) this.tombstone(source, []); } }; }
}
const status = (path: string, r: Row): SourceStatus => ({
  path, state: r.f ? 'forgotten' : 'live', at: r.t,
  ...(r.h ? { hash: r.h } : {}),
  ...(r.r ? { read: { n: r.r[0], m: r.r[1], unit: r.r[2] ? 'bytes' as const : 'characters' as const } } : {}),
  ...(r.p?.length ? { pending: [...r.p] } : {}),
});

