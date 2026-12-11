/* The one store of record for facts, for both engines (docs/THEORY.md, storage). Every fact MindBot knows from a
   source is one row here, a contract Item (contracts.ts) with the source it came from and the engine that learned it:
     engine 'v1'   a file fact read by the basic engine (store.ts: "Amount due: $1,200.00" → Acme · amount due · …)
     engine 'v2'   a fact the research engine learned (v2.ts), kept whole in `v2` so the engine gets it back exactly
   Kept in the namespace of the store the app passes (space.ts: a file on disk in Node, localStorage in the browser):
     <space>.facts.index               which pages exist, how many rows each holds, and a generation that moves with
                                       every write (so a reader knows when what it built from the table is stale)
     <space>.facts.page.v1.17          the rows of the sources whose name falls in that bucket, all of one engine
   All the rows of one source sit in one page, so forgetting a source is one page written, and a source's facts are
   one page read. A label lookup reads the pages of an engine one at a time and keeps none of them.
   Nothing here loads the research engine: the basic engine reads what the research engine learned through this table
   (stages/learned.ts), and the research engine reads and writes it through developmental/fact-store.ts. */
import type { Item } from './contracts';
import type { Kept } from './space';
import type { Fact as V2Fact } from './developmental/v2';

export type Engine = 'v1' | 'v2';
/** One fact as kept: an Item, the source it came from (`src`, the key a forget uses) and the engine that learned it. */
export interface FactRow extends Item {
  engine: Engine;
  src: string;
  /** v1: the line the fact was read from, and the file's name */
  evidence?: string;
  file?: string;
  /** v2: the research engine's own fact, kept whole */
  v2?: V2Fact;
  /** v2: order of learning (the engine reads its facts back in this order) */
  n?: number;
}

/** Pages per engine. */
export const BUCKETS = 256;
const INDEX = 'facts.index', PAGE = 'facts.page.';
/** The one-time move of the research engine's facts out of its snapshot (developmental/fact-store.ts). */
export const V2_MOVED = 'facts.v2.moved';
interface Index { v: 1; gen: number; dirty?: 1; pages: Record<string, number> }

const fnv = (s: string) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h; };
const pageOf = (engine: Engine, src: string) => `${engine}.${fnv(src) % BUCKETS}`;
const parse = (raw: string | null): FactRow[] => { try { const v = JSON.parse(raw ?? '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };

/** The fact table in one namespace. Holds only its index in memory; every read goes to the store. Throws when there
 *  is no store to read (plain Node without one): callers keep what they have for the session. */
export class FactTable {
  private readonly kept: Pick<Kept, 'getItem' | 'setItem' | 'removeItem' | 'keys'>;
  constructor(kept: Pick<Kept, 'getItem' | 'setItem' | 'removeItem' | 'keys'>) { this.kept = kept; }

  private index(): Index {
    let got: Index | null = null;
    const raw = this.kept.getItem(INDEX);
    try { got = raw ? JSON.parse(raw) as Index : null; } catch { got = null; }
    if (got && got.v === 1 && !got.dirty && got.pages && typeof got.pages === 'object') return got;
    /* none, unreadable, or a write cut off halfway: worked out again from the pages themselves */
    const pages: Record<string, number> = {};
    for (const k of this.kept.keys()) if (k.startsWith(PAGE)) { const n = parse(this.kept.getItem(k)).length; if (n) pages[k.slice(PAGE.length)] = n; else this.kept.removeItem(k); }
    const next: Index = { v: 1, gen: (got?.gen ?? 0) + 1, pages };
    if (raw !== null || Object.keys(pages).length) this.kept.setItem(INDEX, JSON.stringify(next));
    return next;
  }
  /** Moves with every write, from any reader of the same namespace. */
  gen(): number { return this.index().gen; }
  private page(key: string): FactRow[] { return parse(this.kept.getItem(PAGE + key)); }
  /* several pages as one change: index marked dirty, pages written, index clean with a new generation */
  private write(changed: Map<string, FactRow[]>): number {
    const ix = this.index();
    if (!changed.size) return ix.gen;
    ix.dirty = 1; this.kept.setItem(INDEX, JSON.stringify(ix));
    for (const [k, l] of changed) {
      if (l.length) { this.kept.setItem(PAGE + k, JSON.stringify(l)); ix.pages[k] = l.length; }
      else { this.kept.removeItem(PAGE + k); delete ix.pages[k]; }
    }
    delete ix.dirty; ix.gen++;
    this.kept.setItem(INDEX, JSON.stringify(ix));
    return ix.gen;
  }
  private pages(engine?: Engine): string[] { return Object.keys(this.index().pages).filter(k => !engine || k.startsWith(`${engine}.`)); }

  /** How many rows (of one engine, or all). Reads the index only. */
  count(engine?: Engine): number { return Object.entries(this.index().pages).reduce((n, [k, c]) => n + (!engine || k.startsWith(`${engine}.`) ? c : 0), 0); }
  /** Every row of an engine, one page at a time; `fn` returning false stops. Nothing read stays in memory. */
  scan(engine: Engine, fn: (r: FactRow) => boolean | void) {
    for (const k of this.pages(engine)) for (const r of this.page(k)) if (fn(r) === false) return;
  }
  rows(engine: Engine): FactRow[] { const out: FactRow[] = []; this.scan(engine, r => { out.push(r); }); return out; }
  /** The rows of one source (one page read for each engine asked). */
  ofSource(src: string, engine?: Engine): FactRow[] {
    return (engine ? [engine] : ['v1', 'v2'] as Engine[]).flatMap(e => this.page(pageOf(e, src)).filter(r => r.src === src));
  }
  /** Every source with rows (of one engine, or all). */
  sources(engine?: Engine): string[] { const out = new Set<string>(); for (const e of engine ? [engine] : ['v1', 'v2'] as Engine[]) this.scan(e, r => { out.add(r.src); }); return [...out]; }

  /** Puts in place the rows of these sources, for one engine: what each source had before goes in the same change
   *  (a source with no rows given loses all it had). The new generation. */
  replaceSources(engine: Engine, bySource: Map<string, FactRow[]>): number {
    const changed = new Map<string, FactRow[]>();
    for (const [src, rows] of bySource) {
      const k = pageOf(engine, src), l = changed.get(k) ?? this.page(k);
      changed.set(k, [...l.filter(r => r.src !== src), ...rows.map(r => ({ ...r, engine, src }))]);
    }
    return this.write(changed);
  }
  /** Every row of one source, from both engines. How many went. */
  forget(src: string): number {
    const changed = new Map<string, FactRow[]>();
    let n = 0;
    for (const e of ['v1', 'v2'] as Engine[]) {
      const k = pageOf(e, src), l = this.page(k), left = l.filter(r => r.src !== src);
      if (left.length !== l.length) { n += l.length - left.length; changed.set(k, left); }
    }
    this.write(changed);
    return n;
  }
  /** Every row of one engine (or all). */
  clear(engine?: Engine): number {
    const changed = new Map<string, FactRow[]>();
    for (const k of this.pages(engine)) changed.set(k, []);
    return this.write(changed);
  }
  /** The research engine's facts, written as a whole: rows not in `facts` go, changed ones are written, the rest are
   *  left as they are (so a save that changed one source writes one page). Order of learning kept in `n`. */
  setV2(facts: readonly V2Fact[]): number {
    const had = new Map<string, FactRow>();
    let top = 0;
    this.scan('v2', r => { had.set(r.id, r); if ((r.n ?? 0) > top) top = r.n ?? 0; });
    const want = new Set(facts.map(f => f.id)), bySource = new Map<string, FactRow[]>(), touched = new Set<string>();
    for (const f of facts) {
      const h = had.get(f.id);
      if (h && h.src === f.source && JSON.stringify(h.v2) === JSON.stringify(f)) continue;
      touched.add(f.source);
      if (h) touched.add(h.src);
    }
    for (const [id, r] of had) if (!want.has(id)) touched.add(r.src);
    if (!touched.size) return this.gen();
    for (const src of touched) bySource.set(src, []);
    for (const f of facts) if (touched.has(f.source)) bySource.get(f.source)!.push(fromV2(f, had.get(f.id)?.n ?? ++top));
    return this.replaceSources('v2', bySource);
  }
  /** The research engine's facts, in the order it learned them. */
  v2Facts(): V2Fact[] { return this.rows('v2').filter(r => r.v2).sort((a, b) => (a.n ?? 0) - (b.n ?? 0)).map(r => r.v2!); }

  /** Rows whose relation holds every word of `label` ("rent" finds "monthly rent"), and, given `about`, whose subject
   *  is it. Read a page at a time. */
  find(engine: Engine, label: string, about?: string): FactRow[] {
    const want = words(label);
    if (!want.length) return [];
    const ab = about ? words(about).join(' ') : '';
    const out: FactRow[] = [];
    this.scan(engine, r => { const rel = words(r.rel).join(' '); if (want.every(w => rel.split(' ').includes(w) || rel.includes(w)) && (!ab || words(r.s).join(' ') === ab)) out.push(r); });
    return out;
  }
}

/** A label read into words: lower case, punctuation and the joins of an engine's names ("monthly-rent") as spaces. */
export const words = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N} ]+/gu, ' ').replace(/\s+/g, ' ').trim().replace(/^(?:the|our|your|my)\s+/, '').split(' ').filter(w => w.length > 2 || /\d/.test(w));

/** The research engine's fact as a row: subject, relation and the rest of its arguments as the object. */
export function fromV2(f: V2Fact, n: number): FactRow {
  const [s = '', ...rest] = f.atom.args;
  return {
    id: f.id, s, rel: f.atom.relation, o: rest.join(' '), known: 'file',
    source: { from: 'file', path: f.source, where: f.span ?? `Revision ${f.revision}` },
    at: f.provenance?.observedAt ?? 0, confidence: f.provenance?.extractionConfidence ?? 1,
    ...(f.negative ? { negated: true } : {}), ...(f.provenance?.scope ? { scope: f.provenance.scope } : {}),
    engine: 'v2', src: f.source, v2: f, n,
  };
}

/* MIR keeps a leading "$" for variables, so a value like "$1,200.00" is written "\$1,200.00" in the engine's view */
const asArg = (s: string) => (s.startsWith('$') ? `\\${s}` : s).slice(0, 128);
const ok = (s: string) => s.length > 0 && s.length <= 128 && !s.startsWith('$');
/** Prefix of the ids the research engine sees the basic engine's file facts under: a view, never written back. */
export const V1_VIEW = 'v1-';
/** A file fact (engine v1) as the research engine sees it, or null when it can't be one of its facts. */
export function v1AsV2(r: FactRow): V2Fact | null {
  const rel = r.rel.trim(), s = asArg(r.s.trim()), o = asArg(r.o.trim()), ver = r.source.from === 'file' ? r.source.ver : undefined;
  if (!ok(rel) || !ok(s) || !ok(o) || !ok(r.src)) return null;
  return { id: `${V1_VIEW}${fnv(r.id).toString(36)}${fnv(r.id + '\u0000').toString(36)}`, source: r.src, revision: `v1-${ver ?? 0}`, atom: { relation: rel, args: [s, o] }, negative: !!r.negated };
}
