/* What MindBot keeps, for an app to show and change (bot.mind(), bot.change()): only real data, nothing made up.

     facts     what you told it about you and your people (said.ts), each with when it was said
     taught    answers you taught ("when I ask X, say Y", taught.ts)
     words     your words ("PO means purchase order", memory.ts glossary)
     parts     each kept part against its budget (memory.ts usage)
     map       the facts drawn as links: you, the people and things they name, and how they are joined

   A change goes through the same code a message would: correcting a fact keeps it the way "actually my car is a
   Civic" would, forgetting it the way "forget my car" would. */
import { saidFacts, forgetSaid, tell } from './said';
import { taughtAnswers, forgetAnswer } from './taught';
import { glossary, unteach, usage, type Part } from './memory';
import { told, lifeGet, forget as forgetCard } from './voice';
import { sayDate } from './talk';
import { compose } from './compose';
import { entityFacts, changeEntityFact } from './entity-talk';

export interface MindFact { id: string; s: string; rel: string; o: string; at: number; negated?: boolean; /** said as MindBot says it ('Your car is a Civic', 'John manages Sarah') */ label?: string }
export interface MindNode { id: string; label: string; kind: 'you' | 'person' | 'thing'; links: number }
export interface MindLink { from: string; to: string; label: string; fact: string }
export interface Mind {
  facts: MindFact[];
  taught: { q: string; a: string; at: number }[];
  words: { term: string; means: string }[];
  /** the rest of what you told it: what to call you, notes to remember, your dates, reminders, its lines */
  notes: { q: string; label: string; at: number }[];
  parts: { part: Part; used: number; budget: number; count: number }[];
  map: { nodes: MindNode[]; links: MindLink[] };
}
export type MindChange =
  | { forgetFact: string }
  | { correctFact: { id: string; o: string } }
  | { forgetTaught: string }
  | { forgetWord: string }
  | { forgetNote: string };

/** At most this many points on the map (the ones with the most links): a map past that is a list. */
export const MAP_MAX = 40;

/* the relations that join people: what they join to is a person, not a thing */
const PEOPLE = /^(sister|brother|wife|husband|son|daughter|mum|mom|mother|dad|father|partner|boss|manager|friend|best friend|grandma|grandpa|uncle|aunt|cousin|child|parent|colleague|manages|reports to|father of|mother of|married to|friend of|works with)$/;

/** The facts as a map: "you" in the middle, each fact a link from its subject to what it names. Notes of the shape
 *  "My sister is Mia" (kept when you said so) are links too. */
export function mapOf(facts: MindFact[], notes: { label: string }[] = []): Mind['map'] {
  const nodes = new Map<string, MindNode>(), links: MindLink[] = [];
  const node = (label: string, kind: MindNode['kind']) => {
    const id = label.toLowerCase();
    const n = nodes.get(id) ?? { id, label: kind === 'you' ? 'You' : label, kind, links: 0 };
    /* something told about later, or joined by a people word, is a person */
    if (kind === 'person' && n.kind === 'thing') n.kind = 'person';
    nodes.set(id, n);
    return n;
  };
  const link = (s: string, rel: string, o: string, fact: string) => {
    const a = node(s === 'you' ? 'you' : s, s === 'you' ? 'you' : 'person');
    const b = node(o, PEOPLE.test(rel) && /^\p{Lu}/u.test(o) ? 'person' : 'thing');
    if (a.id === b.id) return;
    a.links++; b.links++;
    links.push({ from: a.id, to: b.id, label: rel, fact });
  };
  for (const f of facts) if (!f.negated) link(f.s, f.rel, f.o, f.id);
  for (const n of notes) {
    const m = /^My ([a-z]+(?: [a-z]+)?) is (\p{Lu}[\p{L}'-]+(?: \p{Lu}[\p{L}'-]+)?)$/u.exec(n.label);
    if (m && PEOPLE.test(m[1])) link('you', m[1], m[2], '');
  }
  /* a subject of facts of its own is a person ("Mia is 29") */
  for (const f of facts) if (f.s !== 'you') { const n = nodes.get(f.s.toLowerCase()); if (n) n.kind = 'person'; }
  const keep = new Set([...nodes.values()].sort((x, y) => (x.kind === 'you' ? -1 : y.kind === 'you' ? 1 : y.links - x.links)).slice(0, MAP_MAX).map(n => n.id));
  return { nodes: [...nodes.values()].filter(n => keep.has(n.id)), links: links.filter(l => keep.has(l.from) && keep.has(l.to)) };
}

export function mindNow(): Mind {
  const label = (x: { s: string; rel: string; o: string; negated?: boolean }) => { try { return compose({ say: 'facts', facts: [{ s: x.s, rel: x.rel, o: x.o, neg: x.negated }] }, 'full').replace(/\.$/, ''); } catch { return undefined; } };
  const facts = saidFacts().map(x => ({ id: x.id, s: x.s, rel: x.rel, o: x.o, at: x.at, ...(x.negated ? { negated: true } : {}), ...(label(x) ? { label: label(x) } : {}) }));
  /* what was told about named people and things, with dates (entity-talk.ts): "Mia lives in Ottawa" */
  for (const e of entityFacts()) facts.push({ id: e.id, s: e.name, rel: e.rel, o: e.o, at: e.at, label: `${e.name} ${e.rel} ${e.o}${e.when ? ` (${e.when})` : ''}` });
  facts.sort((a, b) => a.at - b.at);
  /* (the facts are listed above; told() lists them first, by their "said " key) */
  const notes = told(sayDate).filter(x => !x.q.startsWith('said ')).map(x => ({ ...x, at: lifeGet(x.q)?.at ?? 0 }));
  return { facts, taught: taughtAnswers(), words: glossary(), notes, parts: usage(), map: mapOf(facts, notes) };
}

/** One change from the app; false when what it names is not kept. */
export function changeMind(c: MindChange): boolean {
  if ('forgetFact' in c) { if (c.forgetFact.startsWith('ent-fact-')) return changeEntityFact(c.forgetFact, null); if (!saidFacts().some(x => x.id === c.forgetFact)) return false; forgetSaid(c.forgetFact); return true; }
  if ('correctFact' in c) {
    if (c.correctFact.id.startsWith('ent-fact-')) return !!c.correctFact.o.trim() && changeEntityFact(c.correctFact.id, c.correctFact.o.trim().slice(0, 200));
    const was = saidFacts().find(x => x.id === c.correctFact.id), o = c.correctFact.o.trim().slice(0, 200);
    if (!was || !o) return false;
    /* the old value goes first: for people relations more than one value may stand, and a correction replaces */
    forgetSaid(was.id);
    tell({ s: was.s, rel: was.rel, o, ...(was.negated ? { neg: true } : {}) }, `(corrected in Memory) ${was.s} ${was.rel} ${o}`);
    return true;
  }
  if ('forgetTaught' in c) { if (!taughtAnswers().some(x => x.q === c.forgetTaught)) return false; forgetAnswer(c.forgetTaught); return true; }
  if ('forgetNote' in c) { if (!lifeGet(c.forgetNote)) return false; return forgetCard(c.forgetNote); }
  if ('forgetWord' in c) { if (!glossary().some(x => x.term === c.forgetWord)) return false; unteach(c.forgetWord); return true; }
  return false;
}
