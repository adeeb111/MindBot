/* Which thing a name means, without ever merging two things on a guess.
     "Rogers Inc."   and "Rogers"                 the same name without "Inc."                          -> one, said so
     "Rogers"        and "Rogers Communications"  a shorter form of the name                            -> asked
     "Rogers"  with "Rogers Communications" and "Rogers Sugar" known                                     -> asked which
     "Sam Carter" (from Canada) and "Samuel Carter" (from Brazil)                                       -> kept apart
   A mention is scored against every known entity, with the reason for each score (exact name, the same name ignoring
   case, accents and punctuation, an organisation suffix such as Inc. or Ltd. left off, a possessive, initials, a
   shorter form). Only a clear winner resolves; two close candidates, or one that is only likely, come back as
   ambiguous with the candidates, so the conversation asks.
   A merge is a record (who said so, what was said, when, the evidence), never a rewrite: the entities and their facts
   stay as they were, and a merge only links them. Undoing it marks the record undone, so the entities and every fact
   of each are exactly as they were before. Different birth dates, birthplaces or countries block a merge, and say
   why. */
import type { Item } from '../contracts.ts';

export interface Entity {
  id: string;
  name: string;
  at: number;
  /** what identifies it: born, birthplace, country (they block a merge when they differ), kind */
  attrs: Record<string, string>;
  /** how it is yours, when it is ("your ISP") */
  note?: string;
}
export interface MergeRecord {
  id: string; a: string; b: string;
  /** who said they are one: you, or the resolver when the evidence was clear */
  by: 'you' | 'resolver';
  said: string; at: number; evidence: string[];
  undone?: { at: number; said: string };
}
export interface Distinct { a: string; b: string; by: 'you' | 'resolver'; said: string; at: number }
export interface Book { v: 1; entities: Entity[]; merges: MergeRecord[]; distinct: Distinct[]; facts: Item[] }
export interface Candidate { id: string; name: string; score: number; reason: string; group: string[] }
export interface Blocked { id: string; name: string; conflicts: string[] }
export type Resolution =
  | { state: 'resolved'; entity: Candidate; candidates: Candidate[]; blocked: Blocked[] }
  | { state: 'ambiguous'; candidates: Candidate[]; blocked: Blocked[] }
  | { state: 'new'; candidates: Candidate[]; blocked: Blocked[] };

/** A clear winner scores at least this. */
export const SURE = 0.8;
/** Below this a known entity is not a candidate at all. */
export const MAYBE = 0.5;
/** Two candidates closer than this are both asked about. */
export const CLOSE = 0.15;
/** What identifies a thing: two different values mean two different things. */
export const IDENTITY = ['born', 'birthplace', 'country'] as const;

export const emptyBook = (): Book => ({ v: 1, entities: [], merges: [], distinct: [], facts: [] });

/* legal forms of an organisation: "Rogers Inc." is Rogers */
const LEGAL = new Set(['inc', 'incorporated', 'ltd', 'limited', 'llc', 'corp', 'corporation', 'co', 'company', 'plc', 'gmbh', 'ag', 'sa', 'pty', 'llp', 'lp', 'bv', 'nv', 'srl', 'oy', 'ab']);
/* words that describe an organisation without naming another one: "Rogers Communications" may be Rogers */
const DESCRIPTOR = new Set(['communications', 'group', 'holdings', 'technologies', 'technology', 'systems', 'international', 'media', 'wireless', 'telecom', 'solutions', 'services', 'enterprises', 'industries', 'partners', 'global']);

export interface Forms { raw: string; plain: string; tokens: string[]; core: string[]; legal: string; initials: string }
/** A name in the forms compared: as written, plain (case, accents, possessive and punctuation gone), its core (legal
 *  suffix and a leading "the" gone) and the initials of the core. */
export function forms(name: string): Forms {
  const raw = name.trim().replace(/\s+/g, ' ');
  const plain = raw.normalize('NFD').replace(/\p{M}/gu, '').replace(/[\u2019`]/g, '\'').replace(/'s\b/gi, '').replace(/'(?=\s|$)/g, '')
    .toLowerCase().replace(/[^\p{L}\p{N}& ]+/gu, ' ').replace(/\s+/g, ' ').trim();
  const tokens = plain ? plain.split(' ') : [];
  const core = tokens[0] === 'the' && tokens.length > 1 ? tokens.slice(1) : [...tokens];
  while (core.length > 1 && LEGAL.has(core[core.length - 1])) core.pop();
  const lead = tokens[0] === 'the' && tokens.length > 1 ? 1 : 0;
  const legal = tokens.slice(lead + core.length).join(' ');
  const initials = core.filter(w => w !== 'and' && w !== 'of' && w !== '&').map(w => w[0]).join('');
  return { raw, plain, tokens, core, legal, initials };
}

const startsWith = (long: string[], short: string[]) => short.length < long.length && short.every((w, i) => long[i] === w);
const legalWords = (f: Forms) => f.legal ? f.raw.split(' ').slice(-f.legal.split(' ').length).join(' ') : '';
/** How well a mention fits a name, and why; 0 when it does not. */
export function score(mention: string, name: string): { score: number; reason: string } {
  const m = forms(mention), e = forms(name);
  if (!m.plain || !e.plain) return { score: 0, reason: '' };
  if (m.raw === e.raw) return { score: 1, reason: 'the same name' };
  if (m.plain === e.plain) return { score: 0.95, reason: 'the same name, written differently' };
  if (m.core.join(' ') === e.core.join(' ')) {
    const off = legalWords(m) || legalWords(e);
    return { score: 0.85, reason: off ? `the same name without "${off}"` : 'the same name without "the"' };
  }
  /* initials: "IBM" and "International Business Machines" */
  const one = m.tokens.length === 1 && m.raw.length >= 2 && m.raw.length <= 6 && m.raw === m.raw.toUpperCase();
  const other = e.tokens.length === 1 && e.raw.length >= 2 && e.raw.length <= 6 && e.raw === e.raw.toUpperCase();
  if (one && e.initials.length >= 2 && m.plain === e.initials) return { score: 0.55, reason: `"${m.raw}" are the initials of "${e.raw}"` };
  if (other && m.initials.length >= 2 && e.plain === m.initials) return { score: 0.55, reason: `"${e.raw}" are the initials of "${m.raw}"` };
  /* a person's initial: "S. Carter" and "Sam Carter" */
  if (m.core.length === e.core.length && m.core.length > 1 && m.core.at(-1) === e.core.at(-1) &&
      m.core.slice(0, -1).every((w, i) => w === e.core[i] || ((w.length === 1 || e.core[i].length === 1) && w[0] === e.core[i][0])) &&
      m.core.slice(0, -1).some((w, i) => w !== e.core[i])) return { score: 0.6, reason: 'an initial of the same name' };
  /* a shorter form: "Rogers" may be "Rogers Communications" or "Rogers Sugar" */
  if (startsWith(e.core, m.core)) return { score: 0.6, reason: `"${m.raw}" is the start of "${e.raw}"` };
  if (startsWith(m.core, e.core)) {
    const extra = m.core.slice(e.core.length);
    if (extra.every(w => DESCRIPTOR.has(w))) return { score: 0.6, reason: `"${m.raw}" is "${e.raw}" with "${extra.join(' ')}"` };
  }
  return { score: 0, reason: '' };
}

/** The entity groups: entities linked by merges that stand, each id to the sorted ids of its group. */
export function groups(book: Book): Map<string, string[]> {
  const parent = new Map<string, string>();
  const root = (x: string): string => { let r = x; while (parent.has(r) && parent.get(r) !== r) r = parent.get(r)!; return r; };
  for (const e of book.entities) parent.set(e.id, e.id);
  for (const m of book.merges) if (!m.undone && parent.has(m.a) && parent.has(m.b)) parent.set(root(m.a), root(m.b));
  const by = new Map<string, string[]>();
  for (const e of book.entities) { const r = root(e.id); by.set(r, [...(by.get(r) ?? []), e.id]); }
  const out = new Map<string, string[]>();
  for (const l of by.values()) { const s = l.sort(); for (const id of s) out.set(id, s); }
  return out;
}
export const entity = (book: Book, id: string) => book.entities.find(e => e.id === id);
export const groupOf = (book: Book, id: string) => groups(book).get(id) ?? [id];
/** The entity named exactly this (ignoring case, accents and punctuation), if one is. */
export const named = (book: Book, name: string) => { const p = forms(name).plain; return book.entities.find(e => forms(e.name).raw === forms(name).raw) ?? book.entities.find(e => forms(e.name).plain === p); };

/** What a group knows about itself: every identifying value of each member (a group may already hold two values only
 *  when a person merged it that way). */
export function groupAttrs(book: Book, ids: string[]): Map<string, Set<string>> {
  const out = new Map<string, Set<string>>();
  for (const id of ids) for (const [k, v] of Object.entries(entity(book, id)?.attrs ?? {})) out.set(k, (out.get(k) ?? new Set()).add(v.toLowerCase()));
  return out;
}
/** Identity evidence that disagrees between two sets of values: "born: 1980 / 1975". */
export function conflicts(a: Map<string, Set<string>> | Record<string, string>, b: Map<string, Set<string>> | Record<string, string>): string[] {
  const read = (x: Map<string, Set<string>> | Record<string, string>) => x instanceof Map ? x : new Map(Object.entries(x).map(([k, v]) => [k, new Set([v.toLowerCase()])]));
  const A = read(a), B = read(b), out: string[] = [];
  for (const k of IDENTITY) {
    const x = A.get(k), y = B.get(k);
    if (!x?.size || !y?.size) continue;
    if (![...x].some(v => y.has(v)) && !sameYear(x, y)) out.push(`${k}: ${[...x].join(', ')} / ${[...y].join(', ')}`);
  }
  return out;
}
/* "born 1980" and "born 1980-03-02" agree */
const sameYear = (x: Set<string>, y: Set<string>) => [...x].some(a => [...y].some(b => (a.length === 4 || b.length === 4) && a.slice(0, 4) === b.slice(0, 4)));
const distinctPair = (book: Book, ga: string[], gb: string[]) => book.distinct.some(d => (ga.includes(d.a) && gb.includes(d.b)) || (ga.includes(d.b) && gb.includes(d.a)));

/** Which known entity a mention means. `attrs`: what the sentence says identifies it (born, country), so a candidate
 *  that disagrees is blocked, never merged. */
export function resolve(book: Book, mention: string, attrs: Record<string, string> = {}): Resolution {
  const gs = groups(book), seen = new Set<string>(), candidates: Candidate[] = [], blocked: Blocked[] = [];
  for (const e of book.entities) {
    const group = gs.get(e.id) ?? [e.id], key = group.join('|');
    if (seen.has(key)) continue;
    seen.add(key);
    let best = { score: 0, reason: '', id: e.id };
    for (const id of group) { const s = score(mention, entity(book, id)!.name); if (s.score > best.score) best = { ...s, id }; }
    if (best.score < MAYBE) continue;
    const c = conflicts(groupAttrs(book, group), attrs);
    const lead = entity(book, group[0])!;
    if (c.length) { blocked.push({ id: best.id, name: entity(book, best.id)!.name, conflicts: c }); continue; }
    candidates.push({ id: best.id, name: entity(book, best.id)!.name, score: best.score, reason: best.reason, group: group.includes(best.id) ? group : [lead.id] });
  }
  candidates.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  if (!candidates.length) return { state: 'new', candidates, blocked };
  const top = candidates[0];
  /* a rival you said is a different thing is no rival */
  const rivals = candidates.slice(1).filter(c => !distinctPair(book, top.group, c.group));
  if (top.score >= SURE && (!rivals.length || top.score - rivals[0].score > CLOSE + 1e-9)) return { state: 'resolved', entity: top, candidates, blocked };
  return { state: 'ambiguous', candidates: [top, ...rivals].slice(0, 3), blocked };
}

let n = 0;
const id = (p: string) => `${p}-${Date.now().toString(36)}-${(n++).toString(36)}${Math.round(Math.random() * 1e4).toString(36)}`;
/** A new entity for a name. */
export function addEntity(book: Book, name: string, attrs: Record<string, string> = {}, note?: string): Entity {
  const e: Entity = { id: id('ent'), name: name.trim(), at: Date.now(), attrs: { ...attrs }, ...(note ? { note } : {}) };
  book.entities.push(e);
  return e;
}

/** Records that two entities are one. Refused, with the reasons, when what identifies them disagrees. A merge you
 *  state takes away a "different" you stated before for the two. */
export function merge(book: Book, a: string, b: string, o: { by: 'you' | 'resolver'; said: string; evidence: string[] }): { ok: true; record?: MergeRecord } | { ok: false; conflicts: string[] } {
  const ga = groupOf(book, a), gb = groupOf(book, b);
  if (ga.includes(b)) return { ok: true };
  const c = conflicts(groupAttrs(book, ga), groupAttrs(book, gb));
  if (c.length) return { ok: false, conflicts: c };
  if (o.by === 'resolver' && distinctPair(book, ga, gb)) return { ok: false, conflicts: ['you said they are different'] };
  if (o.by === 'you') book.distinct = book.distinct.filter(d => !((ga.includes(d.a) && gb.includes(d.b)) || (ga.includes(d.b) && gb.includes(d.a))));
  const record: MergeRecord = { id: id('merge'), a, b, by: o.by, said: o.said.slice(0, 200), at: Date.now(), evidence: o.evidence.slice(0, 4) };
  book.merges.push(record);
  return { ok: true, record };
}

/** Undoes what joins two entities (the merges on the way from one to the other, newest first) and records them as
 *  different. The records stay, marked undone; the entities and their facts are as they were. The merges undone. */
export function unmerge(book: Book, a: string, b: string, said: string): MergeRecord[] {
  const undone: MergeRecord[] = [];
  for (let guard = 0; guard < 64 && groupOf(book, a).includes(b); guard++) {
    const path = pathOf(book, a, b);
    if (!path.length) break;
    const newest = path.sort((x, y) => y.at - x.at)[0];
    newest.undone = { at: Date.now(), said: said.slice(0, 200) };
    undone.push(newest);
  }
  if (!book.distinct.some(d => (d.a === a && d.b === b) || (d.a === b && d.b === a))) book.distinct.push({ a, b, by: 'you', said: said.slice(0, 200), at: Date.now() });
  return undone;
}
function pathOf(book: Book, a: string, b: string): MergeRecord[] {
  const live = book.merges.filter(m => !m.undone), back = new Map<string, MergeRecord>([[a, undefined as unknown as MergeRecord]]);
  const queue = [a];
  for (const x of queue) {
    if (x === b) break;
    for (const m of live) {
      const y = m.a === x ? m.b : m.b === x ? m.a : null;
      if (y && !back.has(y)) { back.set(y, m); queue.push(y); }
    }
  }
  if (!back.has(b)) return [];
  const out: MergeRecord[] = [];
  for (let x = b; x !== a;) { const m = back.get(x)!; out.push(m); x = m.a === x ? m.b : m.a; }
  return out;
}
/** Records that two entities are different things, so the resolver never takes one for the other. */
export function markDistinct(book: Book, a: string, b: string, by: 'you' | 'resolver', said: string) {
  if (!book.distinct.some(d => (d.a === a && d.b === b) || (d.a === b && d.b === a))) book.distinct.push({ a, b, by, said: said.slice(0, 200), at: Date.now() });
}
/** The merge record that stands between two entities of one group, if a direct one does. */
export const mergeBetween = (book: Book, a: string, b: string) => book.merges.find(m => !m.undone && ((m.a === a && m.b === b) || (m.a === b && m.b === a)));
/** Every fact of an entity's group, read through the merges that stand. */
export const factsOf = (book: Book, ids: string[]) => book.facts.filter(f => ids.includes(f.s));
