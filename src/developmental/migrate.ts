/* Moving what Ask kept the old way (memory.ts parts) into the one paged store (paged-store.ts), so stated facts,
   taught answers and the notes you asked it to remember are one memory that V2 reasoning reads too.
   - What moves: said (facts you stated, as they are: they are already Items), answers (taught answers), life (the
     cards you told it to keep; a "remember my sister is Rima" note also becomes the fact you · sister · Rima),
     glossary (your words) and pins (pinned answers). Each keeps where it came from: "you said", and when.
   - What stays: used, thread, flows and lessons are working state (what you opened, the chat, ranking votes), not
     things known; they are read where they are.
   - Lazily, a little at a time: each first use in a turn moves at most STEP items, so no turn waits on it. Until it
     is done, Ask reads the old keys (and writes both), so nothing is missing on the way.
   - Idempotent: an item already in the store is not written again, so running it twice changes nothing.
   - Reversible: the old keys are left as they are (and still written), so an older release still finds them. The
     marker <space>.mem.v2.migrated records that and when it was done.
   - A cut-off run leaves the store consistent (paged-store.ts writes are marked dirty until done) and the next use
     carries on: nothing is counted from a position in a list, only from what the store holds. */
import { local, onSpace } from '../space.ts';
import type { Item } from '../contracts.ts';
import { find, has, put, remove, scan, type Kind } from './paged-store.ts';

export const MARKER = 'mem.v2.migrated';
/** Items moved at most, each first use in a turn. */
export const STEP = 256;
interface Marker { v: 1; done: boolean; at: number; moved: number; from: string }

let done: boolean | null = null;
onSpace(() => { done = null; });

const marker = (): Marker | null => { try { return JSON.parse(local.getItem(MARKER) ?? 'null') as Marker | null; } catch { return null; } };

/* the old parts, read here as memory.ts keeps them (its KEYS), so this module loads in plain Node on its own */
const OLD = { said: 'agent.said', answers: 'agent.answers', life: 'agent.life', glossary: 'agent.glossary', pins: 'agent.pins' } as const;
const read = <T>(p: keyof typeof OLD): T[] => { try { const v = JSON.parse(local.getItem(OLD[p]) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; } };
interface Glossed { term: string; means: string }
interface Pin { q: string; text: string; at: number }
interface Card { q: string; a: string; at: number; year?: number }
interface Taught { q: string; a: string; at: number }
const fnv = (s: string) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(36); };
const you = (said: string, at: number) => ({ from: 'you' as const, said: said.slice(0, 200), at });

/* ---------------------------------------------------------------- the old shapes, as Items */

export const taughtItem = (t: Taught): Item => ({ id: `taught:${fnv(t.q)}:${t.at}`, s: t.q, rel: 'taught answer', o: t.a, known: 'said', source: you(`when I ask ${t.q}, say ${t.a}`, t.at), at: t.at, confidence: 1 });
export const itemTaught = (x: Item): Taught => ({ q: x.s, a: x.o, at: x.at });
export const cardItem = (c: Card): Item => ({ id: `life:${c.q}`, s: 'you', rel: `card ${c.q}`, o: c.a, known: 'said', source: you(c.q.startsWith('fact ') ? c.a : c.q, c.at), at: c.at, confidence: 1, ...(c.year ? { when: String(c.year) } : {}) });
export const glossItem = (g: Glossed, at: number): Item => ({ id: `gloss:${g.term.toLowerCase()}`, s: g.term, rel: 'means', o: g.means, known: 'said', source: you(`${g.term} means ${g.means}`, at), at, confidence: 1 });
export const pinItem = (p: Pin): Item => ({ id: `pin:${p.at}:${fnv(p.q)}`, s: p.q, rel: 'pinned answer', o: p.text, known: 'said', source: you(p.q, p.at), at: p.at, confidence: 1 });

/* people you name in a note to keep: "my sister is Rima", "my sister is called Rima", "Rima is my sister" */
const KIN = 'sister|brother|wife|husband|partner|son|daughter|mum|mom|mother|dad|father|boss|manager|friend|best friend|grandma|grandpa|grandmother|grandfather|uncle|aunt|cousin|dog|cat|girlfriend|boyfriend|colleague|neighbour|neighbor';
const NAME = "\\p{Lu}[\\p{L}'-]+(?:\\s+\\p{Lu}[\\p{L}'-]+)?";
const kin = (w: string) => w.toLowerCase().replace(/^(?:mum|mom)$/, 'mother').replace(/^dad$/, 'father').replace(/^boss$/, 'manager').replace(/^neighbor$/, 'neighbour');
export function personOf(text: string): { s: string; rel: string; o: string } | null {
  const t = text.trim().replace(/[\u2019`]/g, '\'').replace(/[.!]+$/, '');
  let m = new RegExp(`^my\\s+(${KIN})(?:'s\\s+name\\s+is|\\s+is\\s+called|\\s+is\\s+named|\\s+is)\\s+(${NAME})$`, 'iu').exec(t);
  if (m) return { s: 'you', rel: kin(m[1]), o: m[2] };
  m = new RegExp(`^(${NAME})\\s+is\\s+my\\s+(${KIN})$`, 'iu').exec(t);
  if (m && /^\p{Lu}/u.test(m[1])) return { s: 'you', rel: kin(m[2]), o: m[1] };
  return null;
}
/** The fact a kept note states, if it names someone: kept with the note, and gone with it. */
export function cardFact(c: Card): Item | null {
  if (!c.q.startsWith('fact ')) return null;
  const f = personOf(c.a);
  return f ? { id: `said-life:${c.q}`, ...f, known: 'said', source: you(c.a, c.at), at: c.at, confidence: 1 } : null;
}

/* ---------------------------------------------------------------- the move */

function wanted(): [Kind, Item][] {
  const now = marker()?.at ?? Date.now(), out: [Kind, Item][] = [];
  for (const x of read<Item>('said')) if (x && x.id && x.s && x.rel) out.push(['said', x]);
  for (const t of read<Taught>('answers')) if (t?.q) out.push(['answers', taughtItem(t)]);
  for (const c of read<Card>('life')) if (c?.q) { out.push(['life', cardItem(c)]); const f = cardFact(c); if (f) out.push(['said', f]); }
  for (const g of read<Glossed>('glossary')) if (g?.term) out.push(['glossary', glossItem(g, now)]);
  for (const p of read<Pin>('pins')) if (p?.q) out.push(['pins', pinItem(p)]);
  return out;
}

/** Moves up to `budget` items not in the store yet. True when nothing is left to move (and the marker says so). */
export function step(budget = STEP): boolean {
  const m = marker();
  if (m?.done) return true;
  const start: Marker = m ?? { v: 1, done: false, at: Date.now(), moved: 0, from: 'memory.ts parts: said, answers, life, glossary, pins' };
  if (!m) local.setItem(MARKER, JSON.stringify(start));
  const missing = wanted().filter(([k, x]) => !has(k, x));
  const now = missing.slice(0, budget), byKind = new Map<Kind, Item[]>();
  for (const [k, x] of now) { const l = byKind.get(k) ?? []; l.push(x); byKind.set(k, l); }
  for (const [k, l] of byKind) put(k, l);
  const finished = missing.length <= budget;
  local.setItem(MARKER, JSON.stringify({ ...start, moved: start.moved + now.length, done: finished, ...(finished ? { doneAt: Date.now() } : {}) }));
  return finished;
}

/** Whether Ask reads the one store now. The first call in a namespace moves a step if the move isn't done. */
export function migrated(): boolean {
  /* (the marker is looked at each time: a forget clears it with everything else, and the move starts again) */
  if (done && local.getItem(MARKER) !== null) return true;
  try { done = step(); } catch { done = false; }
  return done;
}
export const migration = () => marker();

/* ---------------------------------------------------------------- kept in step with the old parts after the move */

/** After memory.ts saves life, glossary or pins: the same set in the store (and the facts named in notes). */
export function mirror(part: 'life' | 'glossary' | 'pins', list: unknown[]) {
  const kind: Kind = part;
  const items = part === 'life' ? (list as Card[]).map(cardItem) : part === 'glossary' ? (list as Glossed[]).map(g => glossItem(g, Date.now())) : (list as Pin[]).map(pinItem);
  const want = new Map(items.map(x => [x.id, x]));
  const had: Item[] = [];
  scan(kind, x => { had.push(x); });
  const gone = had.filter(x => !want.has(x.id));
  const fresh = items.filter(x => { const h = had.find(y => y.id === x.id); return !h || h.o !== x.o || h.when !== x.when || (part === 'glossary' ? false : h.at !== x.at); });
  if (gone.length) remove(kind, x => gone.some(g => g.id === x.id));
  if (fresh.length) put(kind, part === 'glossary' ? fresh.map(x => { const h = had.find(y => y.id === x.id); return h ? { ...x, at: h.at, source: h.source } : x; }) : fresh);
  if (part !== 'life') return;
  /* the facts named in notes: one more for each new note, and one less for each note taken away */
  for (const g of gone) { const f = cardFact({ q: g.id.slice(5), a: g.o, at: g.at }); if (f) remove('said', x => x.id === f.id, f); }
  const facts = (list as Card[]).map(cardFact).filter((f): f is Item => !!f && !find('said', f.s, f.rel).some(x => x.id === f.id && x.o === f.o));
  if (facts.length) put('said', facts);
}
