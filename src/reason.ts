/* Conclusions from the facts you stated about people (said.ts), each with how it was reached:
     direct       "who manages David?"            Sarah (you said so)
     a chain      "is John above David?"          yes, through Sarah
     direct or    "does John directly manage      not that you've said: John manages Sarah, who manages David
     not          David?"
     reverse      "who does John manage?"         Sarah
     family       "who is David's grandfather?"   John: John is Sarah's father, and Sarah is David's father
     ages         "who is older, John or Sarah?"  John (34 to 29)
   Nothing is concluded that the stated facts don't give, and "no" is only said when the facts settle it; otherwise it
   says what it does know. */
import { saidFacts } from './said';
import type { Item } from './contracts';
import { compose } from './compose';
import { factsFor } from './store';
import { factsOf as factsOfDoc, sameName } from './ontology';
import type { Doc } from './find';
import { path, reach, type Truth } from './rules';
import { deduce, type Rule as GenericRule, type Proof } from './developmental/reasoning';
import { slug, phrase, kind, type Background } from './general';
import type { Atom } from './developmental/mir';
import { dateText, numText } from './fmt';

const NAME = '\\p{Lu}[\\p{L}\'-]*';
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const people = (rel: string) => saidFacts().filter(f => f.s !== 'you' && f.rel === rel && !f.negated);
/** said not to hold: "John doesn't manage David" */
const denied = (a: string, b: string) => saidFacts().some(f => f.negated && f.rel === 'manages' && same(f.s, a) && same(f.o, b)) || saidFacts().some(f => f.negated && f.rel === 'reports to' && same(f.s, b) && same(f.o, a));
/** who manages whom, from "X manages Y" and "Y reports to X" */
function edges(): [string, string][] {
  const out: [string, string][] = [];
  for (const f of people('manages')) out.push([f.s, f.o]);
  for (const f of people('reports to')) out.push([f.o, f.s]);
  for (const f of people('manager of')) out.push([f.s, f.o]);
  return out;
}
const bossesOf = (p: string) => edges().filter(([, b]) => same(b, p)).map(([a]) => a);
const teamOf = (p: string) => edges().filter(([a]) => same(a, p)).map(([, b]) => b);
/** the chain from the one above down to the one below, or null (rules.ts: path) */
const chain = (top: string, bottom: string) => path(edges(), top, bottom);
const parentOf = (p: string) => saidFacts().filter(f => f.s !== 'you' && /^(?:father|mother) of$/.test(f.rel) && same(f.o, p));
const known = (p: string) => saidFacts().some(f => same(f.s, p) || same(f.o, p));
const list = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);

/** An answer reasoned from what you said, or null when the question isn't one it can reason about. */
export function reasonOf(text: string): { text: string; using: Item[]; truth?: Truth } | null {
  const t = text.trim().replace(/[\u2019`]/g, '\'').replace(/\?+\s*$/, '').trimEnd();
  let m: RegExpExecArray | null;
  const N = `(${NAME})`;
  const rx = (s: string) => new RegExp(`^${s}$`, 'iu');
  if (!saidFacts().some(f => f.s !== 'you')) return null;

  /* who manages X / who is X's manager or boss */
  if ((m = rx(`who\\s+(?:manages|supervises|is\\s+in\\s+charge\\s+of)\\s+${N}`).exec(t)) || (m = rx(`who\\s+is\\s+${N}'s\\s+(?:manager|boss|direct\\s+manager)`).exec(t)) || (m = rx(`who\\s+does\\s+${N}\\s+report\\s+to`).exec(t))) {
    const b = bossesOf(m[1]);
    return { text: b.length ? compose({ say: 'facts', facts: b.map(x => ({ s: x, rel: 'manages', o: m![1] })), given: 'o' }) : known(m[1]) ? compose({ say: 'unknown', s: m[1], rel: 'manages' }) : `I don't know ${m[1]} yet.`, using: [] };
  }
  /* who does X manage / who is under X / who reports to X */
  if ((m = rx(`who\\s+does\\s+${N}\\s+(?:manage|supervise|lead)`).exec(t)) || (m = rx(`who\\s+(?:is|are)\\s+(?:under|below)\\s+${N}`).exec(t)) || (m = rx(`who\\s+reports\\s+to\\s+${N}`).exec(t))) {
    const team = teamOf(m[1]);
    return { text: team.length ? compose({ say: 'facts', facts: team.map(x => ({ s: m![1], rel: 'manages', o: x })), given: 's' }) : `You haven't told me anyone ${m[1]} manages.`, using: [] };
  }
  /* does X directly manage Y / is X Y's direct manager */
  if ((m = rx(`(?:does|is)\\s+${N}\\s+(?:directly\\s+manage|(?:the\\s+)?direct\\s+manager\\s+of)\\s+${N}`).exec(t)) || ((m = rx(`is\\s+${N}\\s+${N}'s\\s+direct\\s+(?:manager|boss)`).exec(t)))) {
    const [a, b] = [m[1], m[2]];
    if (denied(a, b)) return { text: `No: you told me ${a} doesn't manage ${b}.`, using: [] };
    if (bossesOf(b).some(x => same(x, a))) return { text: compose({ say: 'chain', top: a, bottom: b, via: [], asked: 'direct' }), using: [] };
    const c = chain(a, b);
    return { text: c ? compose({ say: 'chain', top: a, bottom: b, via: c.slice(1, -1), asked: 'direct' }) : `Not that you've told me.`, using: [] };
  }
  /* does X manage Y / is X Y's boss */
  if ((m = rx(`does\\s+${N}\\s+manage\\s+${N}`).exec(t)) || (m = rx(`is\\s+${N}\\s+${N}'s\\s+(?:boss|manager)`).exec(t))) {
    const [a, b] = [m[1], m[2]];
    if (denied(a, b)) return { text: `No: you told me ${a} doesn't manage ${b}.`, using: [] };
    if (bossesOf(b).some(x => same(x, a))) return { text: `Yes, ${a} manages ${b}.`, using: [] };
    const c = chain(a, b);
    if (c) return { text: compose({ say: 'chain', top: a, bottom: b, via: c.slice(1, -1), asked: 'yes-no' }), using: [] };
    if (chain(b, a)) return { text: `No, it's the other way round: ${b} is above ${a}.`, using: [] };
    return { text: `Not that you've told me.`, using: [] };
  }
  /* is X above / over Y, is Y under / below X */
  const over = rx(`is\\s+${N}\\s+(?:above|over|senior\\s+to)\\s+${N}`).exec(t), under = over ? null : rx(`is\\s+${N}\\s+(?:under|below|beneath|junior\\s+to)\\s+${N}`).exec(t);
  if (over || under) {
    const [a, b] = over ? [over[1], over[2]] : [under![2], under![1]];
    const c = chain(a, b);
    if (c) return { text: compose({ say: 'chain', top: a, bottom: b, via: c.slice(1, -1), asked: 'yes-no' }), using: [] };
    if (chain(b, a)) return { text: `No, it's the other way round: ${b} is above ${a}.`, using: [] };
    return { text: `Not that you've told me.`, using: [] };
  }
  /* who is X's grandfather / grandmother; what is X to Y */
  if ((m = rx(`who\\s+is\\s+${N}'s\\s+(grandfather|grandmother|grandpa|grandma|father|mother|dad|mum|mom)`).exec(t))) {
    const [p, role] = [m[1], m[2].toLowerCase()];
    const parents = parentOf(p);
    if (/^grand/.test(role)) {
      const gp = parents.flatMap(x => parentOf(x.s).map(g => ({ g, via: x.s })));
      const want = /father|pa/.test(role) ? 'father of' : 'mother of';
      const hit = gp.filter(x => x.g.rel === want);
      return { text: hit.length ? `${hit[0].g.s}: ${hit[0].g.s} is ${hit[0].via}'s ${want.slice(0, -3)}, and ${hit[0].via} is ${p}'s parent.` : `You haven't told me ${p}'s ${role}.`, using: [] };
    }
    const want = /father|dad/.test(role) ? 'father of' : 'mother of';
    const hit = parents.find(x => x.rel === want);
    return { text: hit ? `${hit.s} is ${p}'s ${want.slice(0, -3)}.` : `You haven't told me ${p}'s ${role}.`, using: [] };
  }
  if ((m = rx(`what\\s+is\\s+${N}\\s+to\\s+${N}`).exec(t))) {
    const [a, b] = [m[1], m[2]];
    const direct = parentOf(b).find(x => same(x.s, a));
    if (direct) return { text: `${a} is ${b}'s ${direct.rel.slice(0, -3)}.`, using: [] };
    const via = parentOf(b).find(x => parentOf(x.s).some(g => same(g.s, a)));
    if (via) { const g = parentOf(via.s).find(x => same(x.s, a))!; return { text: `${a} is ${b}'s grand${g.rel.slice(0, -3)}: ${a} is ${via.s}'s ${g.rel.slice(0, -3)}, and ${via.s} is ${b}'s parent.`, using: [] }; }
    const c = chain(a, b);
    if (c) return { text: `${a} is above ${b} at work${c.length > 2 ? `, through ${list(c.slice(1, -1))}` : ''}.`, using: [] };
    return { text: `You haven't told me how ${a} and ${b} are related.`, using: [] };
  }
  /* "is the router part of rack B?", "can router A reach router C?": the same rules on other relations */
  const PART = '(\\p{Lu}[\\p{L}\\p{N}\'-]*(?:\\s+[\\p{Lu}\\p{N}][\\p{L}\\p{N}\'-]*)?)';
  if ((m = rx(`is\\s+${PART}\\s+(?:a\\s+)?part\\s+of\\s+${PART}`).exec(t))) {
    const links = people('part of').map(f => [f.s, f.o] as [string, string]), p = path(links, m[1], m[2]);
    return p ? { text: p.length === 2 ? `Yes, you told me ${m[1]} is part of ${m[2]}.` : `Yes, through ${list(p.slice(1, -1))}: ${p.slice(0, -1).map((x, k) => `${x} is part of ${p[k + 1]}`).join(', and ')}.`, using: [], truth: p.length === 2 ? 'said' : 'inferred' } : { text: `Not that you've told me.`, using: [], truth: 'unknown' };
  }
  if ((m = rx(`(?:can|does)\\s+${PART}\\s+(?:reach|connect\\s+to|get\\s+to)\\s+${PART}`).exec(t)) || (m = rx(`is\\s+there\\s+a\\s+(?:path|route|link)\\s+(?:from|between)\\s+${PART}\\s+(?:to|and)\\s+${PART}`).exec(t))) {
    const links = people('connects to').map(f => [f.s, f.o] as [string, string]), p = reach(links, m[1], m[2]);
    return p ? { text: p.length === 2 ? `Yes, they're connected directly.` : `Yes, through ${list(p.slice(1, -1))}: ${p.join(' \u2192 ')}.`, using: [], truth: p.length === 2 ? 'said' : 'inferred' } : { text: `Not through any link you've told me.`, using: [], truth: 'unknown' };
  }
  /* who is older, X or Y / is X older than Y / how old is X */
  const age = (p: string) => { const f = people('age').filter(x => same(x.s, p)).at(-1); return f ? Number(f.o) : null; };
  /* from "Sam is older than Kim" and "Kim is older than Lee", when the ages aren't both known: the order told */
  const MORE: Record<string, [string, boolean]> = { older: ['older than', true], younger: ['older than', false], taller: ['taller than', true], shorter: ['taller than', false] };
  const order = (w: string, a: string, b: string): { text: string; truth: Truth } | null => {
    const [rel, up] = MORE[w], links = people(rel).map(f => [f.s, f.o] as [string, string]);
    if (!links.length) return null;
    const [hi, lo] = up ? [a, b] : [b, a], p = path(links, hi, lo), q = p ? null : path(links, lo, hi);
    const said = (c: string[]) => c.slice(0, -1).map((x, k) => `${x} is ${rel} ${c[k + 1]}`).join(', and ');
    if (p) return { text: p.length === 2 ? `${a}: you told me ${said(p)}.` : `${a}: ${said(p)}.`, truth: p.length === 2 ? 'said' : 'inferred' };
    if (q) return { text: `${b}: ${said(q)}.`, truth: q.length === 2 ? 'said' : 'inferred' };
    return { text: `I can't tell: you haven't told me how ${a} and ${b} compare.`, truth: 'unknown' };
  };
  if ((m = rx(`who\\s+is\\s+(older|younger|taller|shorter),?\\s+${N}\\s+or\\s+${N}`).exec(t)) && (age(m[2]) === null || age(m[3]) === null || !/older|younger/i.test(m[1]))) {
    const o = order(m[1].toLowerCase(), m[2], m[3]);
    if (o) {
      const w = m[1].toLowerCase(), [rel, up] = MORE[w], links = people(rel).map(f => [f.s, f.o] as [string, string]);
      const first = path(links, up ? m[2] : m[3], up ? m[3] : m[2]) ? m[2] : path(links, up ? m[3] : m[2], up ? m[2] : m[3]) ? m[3] : null;
      return { text: first ? `${first} is ${w}: ${o.text.replace(/^[^:]+:\s*/, '')}` : o.text, using: [], truth: o.truth };
    }
  }
  if ((m = rx(`is\\s+${N}\\s+(older|younger|taller|shorter)\\s+than\\s+${N}`).exec(t)) && (age(m[1]) === null || age(m[3]) === null || !/older|younger/i.test(m[2]))) {
    const w = m[2].toLowerCase(), [rel, up] = MORE[w], links = people(rel).map(f => [f.s, f.o] as [string, string]);
    if (links.length) {
      const yes = path(links, up ? m[1] : m[3], up ? m[3] : m[1]), no = yes ? null : path(links, up ? m[3] : m[1], up ? m[1] : m[3]);
      const said = (c: string[]) => c.slice(0, -1).map((x, k) => `${x} is ${rel} ${c[k + 1]}`).join(', and ');
      if (yes) return { text: `Yes${yes.length > 2 ? `, through ${list(yes.slice(1, -1))}` : ''}: ${said(yes)}.`, using: [], truth: yes.length === 2 ? 'said' : 'inferred' };
      if (no) return { text: `No: ${said(no)}.`, using: [], truth: 'false' };
      return { text: `I can't tell: you haven't told me how ${m[1]} and ${m[3]} compare.`, using: [], truth: 'unknown' };
    }
  }
  /* who is the oldest / youngest / tallest / shortest: the one with nobody above (or below), when the order settles it */
  if ((m = rx(`who(?:'s|\\s+is)\\s+(?:the\\s+)?(oldest|youngest|tallest|shortest)(?:\\s+(?:one|of\\s+(?:them|all|us)))?`).exec(t))) {
    const w = m[1].toLowerCase(), base = ({ oldest: 'older', youngest: 'younger', tallest: 'taller', shortest: 'shorter' } as Record<string, string>)[w];
    const [rel, up] = MORE[base], links = people(rel).map(f => [f.s, f.o] as [string, string]);
    const names = [...new Map(links.flat().map(x => [x.toLowerCase(), x])).values()];
    if (links.length) {
      const top = names.filter(x => names.every(y => same(x, y) || (up ? path(links, x, y) : path(links, y, x))));
      if (top.length === 1) {
        const far = names.filter(y => !same(y, top[0])).map(y => (up ? path(links, top[0], y) : path(links, y, top[0]))!).sort((a, b) => b.length - a.length)[0];
        return { text: `${top[0]} is the ${w}: ${far.slice(0, -1).map((x, k) => `${x} is ${rel} ${far[k + 1]}`).join(', and ')}.`, using: [], truth: 'inferred' };
      }
      return { text: `I can't tell who is the ${w} from what you've told me.`, using: [], truth: 'unknown' };
    }
    if (/oldest|youngest/.test(w)) {
      const aged = people('age').map(f => ({ s: f.s, v: Number(f.o) })), byName = [...new Map(aged.map(x => [x.s.toLowerCase(), x])).values()];
      if (byName.length >= 2) {
        const best = byName.sort((a, b) => (w === 'oldest' ? b.v - a.v : a.v - b.v))[0];
        return { text: `${best.s} is the ${w}: ${byName.map(x => `${x.s} is ${x.v}`).join(', ')}.`, using: [], truth: 'inferred' };
      }
    }
  }
  if ((m = rx(`who\\s+is\\s+(older|younger),?\\s+${N}\\s+or\\s+${N}`).exec(t))) {
    const [w, a, b] = [m[1].toLowerCase(), m[2], m[3]], x = age(a), y = age(b);
    if (x === null || y === null) return { text: `You haven't told me ${x === null ? a : b}'s age.`, using: [] };
    if (x === y) return { text: `They're the same age, ${x}.`, using: [] };
    const pick = (w === 'older') === (x > y) ? a : b;
    return { text: `${pick} is ${w}: ${a} is ${x} and ${b} is ${y}.`, using: [] };
  }
  if ((m = rx(`is\\s+${N}\\s+(older|younger)\\s+than\\s+${N}`).exec(t))) {
    const [a, w, b] = [m[1], m[2].toLowerCase(), m[3]], x = age(a), y = age(b);
    if (x === null || y === null) return { text: `You haven't told me ${x === null ? a : b}'s age.`, using: [] };
    const yes = w === 'older' ? x > y : x < y;
    return { text: `${yes ? 'Yes' : 'No'}: ${a} is ${x} and ${b} is ${y}.`, using: [] };
  }
  if ((m = rx(`how\\s+old\\s+is\\s+${N}`).exec(t))) { const x = age(m[1]); return { text: x === null ? `You haven't told me ${m[1]}'s age.` : `${m[1]} is ${x}.`, using: [] }; }
  /* none of the rules above: the general ones, over what you said alone (chat.ts adds MindBot's own knowledge) */
  return reasonGeneric(t);
}

// ---------------------------------------------------------------- general rules (developmental/reasoning.ts)

/* A few rules that hold of anything, declared once: being in a place carries up to where that place is, a part of a
   part is a part of the whole, a member of a kind is a member of every kind it belongs to. Each conclusion is worked
   out from the facts each time it is asked, never stored, and only a proof counts (no guesses). A package's denial
   ("a whale is not a fish") blocks a conclusion that would contradict it. */
const v = (relation: string, ...args: string[]): Atom => ({ relation, args });
const GENERIC: GenericRule[] = [
  { id: 'capital-is-in', if: [v('capital-of', '?x', '?y')], then: v('located-in', '?x', '?y'), unless: [v('not-located-in', '?x', '?y')] },
  { id: 'in-is-in', if: [v('located-in', '?x', '?y'), v('located-in', '?y', '?z')], then: v('located-in', '?x', '?z'), unless: [v('not-located-in', '?x', '?z')] },
  { id: 'part-of-part', if: [v('part-of', '?x', '?y'), v('part-of', '?y', '?z')], then: v('part-of', '?x', '?z'), unless: [v('not-part-of', '?x', '?z')] },
  { id: 'member-of-kind', if: [v('member', '?x', '?c'), v('subclass', '?c', '?d')], then: v('member', '?x', '?d'), unless: [v('not-member', '?x', '?d')] },
  { id: 'kind-of-kind', if: [v('subclass', '?c', '?d'), v('subclass', '?d', '?e')], then: v('subclass', '?c', '?e'), unless: [v('not-subclass', '?c', '?e')] },
  { id: 'lives-in-where', if: [v('lives-in', '?p', '?x'), v('located-in', '?x', '?y')], then: v('lives-in', '?p', '?y') },
  { id: 'from-where', if: [v('comes-from', '?p', '?x'), v('located-in', '?x', '?y')], then: v('comes-from', '?p', '?y') },
];
const FOLLOWS = new Set(GENERIC.flatMap(r => r.if.map(a => a.relation)));
/** Each general rule in words, as an answer shows it. */
const RULE_TEXT: Record<string, string> = {
  'capital-is-in': 'a capital is in its country', 'in-is-in': 'what is in a place is in every place that place is in',
  'part-of-part': 'a part of a part is a part of the whole', 'member-of-kind': 'a member of a kind is a member of every kind that kind belongs to',
  'kind-of-kind': 'a kind of a kind is a kind of the larger kind', 'lives-in-where': 'living in a place is living in every place it is in',
  'from-where': 'coming from a place is coming from every place it is in',
};

/** A rule the Cognitive Compiler found in the packages and verified (compiler.ts verifyRules, src/verified-rules.json):
 *  the clause over $0..$7, and how it held up. */
export interface CompiledRule {
  rule: { premises: Atom[]; conclusion: Atom; exceptions: Atom[] };
  support: number; counter: number;
  heldOut: { right: number; wrong: number; precision: number | null };
  generalization: { right: number; wrong: number; precision: number | null };
  used?: boolean;
}
const toVar = (a: Atom): Atom => ({ relation: a.relation, args: a.args.map(x => (x.startsWith('$') ? `?${x.slice(1)}` : x)) });
/** The same premises and conclusion, whatever the variables are called. */
const shapeOf = (prem: Atom[], concl: Atom) => {
  const names = new Map<string, string>();
  const norm = (a: Atom) => `${a.relation}(${a.args.map(x => (/^[?$]/.test(x) ? (names.get(x) ?? names.set(x, `v${names.size}`).get(x)!) : x)).join(',')})`;
  return [...prem.map(norm), '->', norm(concl)].join(' ');
};
const HAND = new Set(GENERIC.map(r => shapeOf(r.if, r.then)));
/** A compiled rule in words: "if a is part of b, and b is part of c, then a is part of c". */
export function ruleText(r: { premises: Atom[]; conclusion: Atom }): string {
  const letter = (x: string) => (/^[?$]\d$/.test(x) ? 'abcdefgh'[Number(x.slice(1))] : x);
  const say = (a: Atom) => phrase({ relation: a.relation, args: a.args.map(letter) }, false, false, Object.fromEntries(a.args.filter(x => /^[?$]\d$/.test(x)).map(x => [letter(x), letter(x)])));
  return `if ${r.premises.map(say).join(', and ')}, then ${say(r.conclusion)}`;
}
/** Only rules that are used (they held out and generalized), that the hand rules don't already give, as rules for
 *  deduce, with their words. */
export function usable(rules: readonly CompiledRule[]): { rule: GenericRule; text: string }[] {
  const out: { rule: GenericRule; text: string }[] = [];
  for (const [i, c] of rules.entries()) {
    if (!c.used || HAND.has(shapeOf(c.rule.premises, c.rule.conclusion))) continue;
    const pct = (p: number | null) => (p === null ? '' : ` (${Math.round(p * 100)}%)`);
    out.push({
      rule: { id: `compiled-${i}`, if: c.rule.premises.map(toVar), then: toVar(c.rule.conclusion), unless: c.rule.exceptions.map(toVar) },
      text: `${ruleText(c.rule)}: a rule found in MindBot's built-in knowledge, with ${c.support} supporting cases, confirmed on ${c.heldOut.right} held-out facts${pct(c.heldOut.precision)} and ${c.generalization.right} in other subjects${pct(c.generalization.precision)}`,
    });
  }
  return out;
}
const RULES_USED = (p: Proof, into: Set<string>): Set<string> => { if (p.rule) into.add(p.rule); for (const q of p.from) RULES_USED(q, into); return into; };
/** At most this many facts go into one proof search, found by following links out from what was asked about. */
const REACH = { facts: 240, depth: 8 };

const pkey = (a: Atom) => `${a.relation}(${a.args.join(',')})`;
/** the steps of a proof, the facts it rests on, in order */
const leaves = (p: Proof): Atom[] => (p.given ? [p.fact] : p.from.flatMap(leaves));

/** What you said, in the shape the general rules read: "Router A is part of Rack B", "I live in Ottawa". */
function saidAtoms(): { atom: Atom; shown: Record<string, string> }[] {
  const out: { atom: Atom; shown: Record<string, string> }[] = [];
  for (const f of saidFacts()) {
    if (f.negated) continue;
    const rel = f.rel === 'part of' ? 'part-of' : f.s === 'you' && f.rel === 'home' ? 'lives-in' : f.s === 'you' && f.rel === 'from' ? 'comes-from' : null;
    if (!rel) continue;
    const s = f.s === 'you' ? 'you' : slug(f.s), o = slug(f.o);
    if (s && o) out.push({ atom: v(rel, s, o), shown: { [s]: f.s, [o]: f.o } });
  }
  return out;
}

/** The questions the general rules answer: the fact asked about, and the names as typed. */
function goalOf(t: string): { goals: Atom[]; x: string; y: string } | null {
  const q = t.trim().replace(/[\u2019`]/g, '\'').replace(/[?!.]+\s*$/, '');
  const NAME = "([\\p{L}\\p{N}][\\p{L}\\p{N} .'-]{0,48}?)";
  const rx = (s: string) => new RegExp(`^${s}$`, 'iu');
  let m: RegExpExecArray | null;
  if ((m = rx(`(?:do\\s+i|i)\\s+live\\s+in\\s+${NAME}`).exec(q)) || (m = rx(`is\\s+my\\s+(?:home|house|place)\\s+in\\s+${NAME}`).exec(q))) return { goals: [v('lives-in', 'you', slug(m[1]))], x: 'you', y: m[1] };
  if ((m = rx(`(?:am\\s+i|do\\s+i\\s+come)\\s+from\\s+${NAME}`).exec(q))) return { goals: [v('comes-from', 'you', slug(m[1]))], x: 'you', y: m[1] };
  if ((m = rx(`is\\s+${NAME}\\s+(?:a\\s+)?part\\s+of\\s+${NAME}`).exec(q))) return { goals: [v('part-of', slug(m[1]), slug(m[2]))], x: m[1], y: m[2] };
  if ((m = rx(`is\\s+${NAME}\\s+(?:located\\s+|found\\s+)?in\\s+${NAME}`).exec(q))) return { goals: [v('located-in', slug(m[1]), slug(m[2]))], x: m[1], y: m[2] };
  if ((m = rx(`is\\s+${NAME}\\s+(?:a|an)\\s+(?:kind\\s+of\\s+|type\\s+of\\s+)?${NAME}`).exec(q))) return { goals: [v('member', slug(m[1]), slug(m[2])), v('subclass', slug(m[1]), slug(m[2]))], x: m[1], y: m[2] };
  return null;
}

/** Whether the general rules could read this as a question at all (cheap; the reason stage asks before it loads
 *  MindBot's built-in knowledge, so a turn that is no such question costs nothing). */
export const genericAsks = (text: string) => { try { return goalOf(text) !== null; } catch { return false; } };

/** An answer worked out with the general rules from what you said and, when given, MindBot's own knowledge
 *  (general.ts background). Only a conclusion that takes at least one rule is given: a fact said or known as it is
 *  is answered elsewhere. Null when the facts don't prove it (never a "no" from silence). Bounded: the facts are only
 *  those reached from what was asked about, and the proof search has its own step budget. */
export function reasonGeneric(text: string, known: Background = [], compiled: readonly { rule: GenericRule; text: string }[] = []): { text: string; using: Item[]; truth: Truth; sources?: string[]; rules?: string[] } | null {
  try {
    const follows = compiled.length ? new Set([...FOLLOWS, ...compiled.flatMap(c => c.rule.if.map(a => a.relation))]) : FOLLOWS;
    const goal = goalOf(text);
    if (!goal) return null;
    const said = saidAtoms();
    if (!said.length && !known.length) return null;
    /* every fact by the thing it is about, with where it came from */
    const by = new Map<string, { atom: Atom; from: string; cap: boolean }[]>();
    const put = (atom: Atom, from: string, cap: boolean) => { const l = by.get(atom.args[0]); if (l) l.push({ atom, from, cap }); else by.set(atom.args[0], [{ atom, from, cap }]); };
    const names: Record<string, string> = {};
    for (const s of said) { put(s.atom, '', true); Object.assign(names, s.shown); }
    for (const k of known) if (follows.has(k.atom.relation) || k.negative) put(k.negative ? v(`not-${k.atom.relation}`, ...k.atom.args) : k.atom, k.from, k.cap);
    /* only what is linked to the thing asked about */
    const start = goal.goals[0].args[0], chosen: { atom: Atom; from: string; cap: boolean }[] = [];
    let frontier = [start];
    const seen = new Set(frontier);
    for (let d = 0; d < REACH.depth && frontier.length && chosen.length < REACH.facts; d++) {
      const next: string[] = [];
      for (const e of frontier) for (const f of by.get(e) ?? []) {
        if (chosen.length >= REACH.facts) break;
        chosen.push(f);
        const o = f.atom.args[1];
        if (o !== undefined && !f.atom.relation.startsWith('not-') && !seen.has(o)) { seen.add(o); next.push(o); }
      }
      frontier = next;
    }
    if (!chosen.length) return null;
    const { proofs } = deduce(chosen.map(c => c.atom), compiled.length ? [...GENERIC, ...compiled.map(c => c.rule)] : GENERIC);
    const proof = goal.goals.map(g => proofs.get(pkey(g))).find(p => p && !p.given);
    if (!proof) return null;
    const steps = leaves(proof);
    const whence = (a: Atom) => chosen.find(c => pkey(c.atom) === pkey(a));
    /* names as you typed them, or as the facts give them */
    const typedX = goal.x.replace(/^(?:a|an|the)\s+/i, ''), typedY = goal.y.replace(/^(?:a|an|the)\s+/i, '');
    const given = (a: Atom) => {
      const g: Record<string, string> = {};
      for (const id of a.args) if (names[id]) g[id] = names[id];
      if (a.args[0] === slug(goal.x) && goal.x !== 'you' && !names[a.args[0]]) g[a.args[0]] = a.relation === 'member' ? goal.x : typedX;
      if (a.args[1] === slug(goal.y) && a.relation !== 'member' && a.relation !== 'subclass' && !names[a.args[1]]) g[a.args[1]] = typedY;
      return g;
    };
    const say = (a: Atom) => phrase(a, false, !!whence(a)?.cap, given(a));
    const head = say(proof.fact);
    const froms = [...new Set(steps.map(a => whence(a)?.from ?? ''))];
    const credit = froms.includes('') && froms.length > 1 ? `what you told me and MindBot's built-in knowledge: ${froms.filter(Boolean).join(', ')}` : froms.includes('') ? 'what you told me' : `MindBot's built-in knowledge: ${froms.join(', ')}`;
    const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
    const words = new Map([...Object.entries(RULE_TEXT), ...compiled.map(c => [c.rule.id, c.text] as [string, string])]);
    const rules = [...RULES_USED(proof, new Set())].map(id => words.get(id) ?? id);
    return { text: `Yes. ${cap(head)}: ${steps.map(say).join(', and ')}. Worked out from ${credit}.`, using: [], truth: 'inferred', sources: froms.filter(Boolean), rules };
  } catch { return null; }
}

/* "Is every X a Y?": one member of X that is known not to be a Y settles it, so the answer is a counterexample:
     "is every odd number prime?"   No: 9 is an odd number, but 9 is not a prime number.
   A member counts as not a Y when a package says so, or when it belongs to a kind that shares no members with Y (the
   disjoint kinds verify-rules.ts lists, such as even and odd). With no counterexample, "yes" needs a proof that every
   X is a Y (the subclass facts and rules); otherwise null: what isn't known isn't answered. */
export function counterOf(text: string, known: Background, disjoint: readonly (readonly [string, string])[] = []): { text: string; using: Item[]; truth: Truth; sources: string[]; rules: string[] } | null {
  try {
    const q = text.trim().replace(/[\u2019`]/g, '\'').replace(/[?!.]+\s*$/, '');
    if (q.length > 200) return null;
    const m = /^(?:is|are)\s+(?:every|each|all(?:\s+the)?)\s+(.+)$/iu.exec(q) ?? /^is\s+there\s+(?:a|an|any)\s+(.+?)\s+that\s+is\s+not\s+(.+)$/iu.exec(q);
    if (!m) return null;
    const members = new Map<string, { c: string; from: string; cap: boolean }[]>(), subs = new Map<string, string[]>();
    const denied = new Map<string, { from: string; cap: boolean }>(), classes = new Set<string>();
    for (const k of known) {
      const [a, b] = k.atom.args;
      if (k.atom.relation === 'member') {
        classes.add(b);
        if (k.negative) denied.set(`${a}\u0000${b}`, k);
        else (members.get(b) ?? members.set(b, []).get(b)!).push({ c: a, from: k.from, cap: k.cap });
      } else if (k.atom.relation === 'subclass' && !k.negative) { classes.add(a); classes.add(b); (subs.get(b) ?? subs.set(b, []).get(b)!).push(a); }
    }
    /* "odd numbers" is the class odd, "birds" is bird */
    const cls = (w: string) => {
      const b = slug(w), forms = [b, b.replace(/ies$/, 'y'), b.replace(/s$/, ''), b.replace(/-numbers?$/, ''), b.replace(/es$/, '')];
      return forms.find(f => classes.has(f));
    };
    /* "every odd number prime": try each place the words split into the two kinds */
    let X: string | undefined, Y: string | undefined;
    const drop = (w: string) => w.replace(/^(?:(?:a|an)\s+)?(?:kind\s+of\s+|type\s+of\s+)?/i, '');
    if (m[2] !== undefined) { X = cls(m[1]); Y = cls(drop(m[2])); }
    else {
      const words = m[1].split(/\s+/).slice(0, 12);
      for (let i = 1; i < words.length && !(X && Y); i++) { const x = cls(words.slice(0, i).join(' ')), y = cls(drop(words.slice(i).join(' '))); if (x && y) { X = x; Y = y; } }
    }
    if (!X || !Y || X === Y) return null;
    /* the kinds each thing belongs to, up the subclass links */
    const up = new Map<string, string[]>();
    for (const [b, as] of subs) for (const a of as) (up.get(a) ?? up.set(a, []).get(a)!).push(b);
    const kindsOf = new Map<string, Set<string>>();
    for (const [c, ms] of members) for (const x of ms) (kindsOf.get(x.c) ?? kindsOf.set(x.c, new Set()).get(x.c)!).add(c);
    const above = (c: string) => { const out = new Set<string>(), todo = [c]; while (todo.length && out.size < 64) { const k = todo.pop()!; if (out.has(k)) continue; out.add(k); todo.push(...(up.get(k) ?? [])); } return out; };
    const apart = new Map<string, Set<string>>();
    for (const [a, b] of disjoint) { (apart.get(a) ?? apart.set(a, new Set()).get(a)!).add(b); (apart.get(b) ?? apart.set(b, new Set()).get(b)!).add(a); }
    /* the members of X, and of every kind of X */
    const inside: { c: string; via: string; from: string; cap: boolean }[] = [];
    const todo = [X], seen = new Set<string>();
    while (todo.length && seen.size < 64) { const k = todo.shift()!; if (seen.has(k)) continue; seen.add(k); for (const x of members.get(k) ?? []) inside.push({ ...x, via: k }); todo.push(...(subs.get(k) ?? [])); }
    const bare = (c: string) => kind(c).replace(/^an?\s+/, ''), thing = (id: string) => (/^\p{N}/u.test(id) ? id : kind(id));
    const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
    const exists = m[2] !== undefined, head = exists ? 'Yes' : 'No';
    const notEvery = exists ? `So not every ${bare(X)} is ${kind(Y)}.` : `One counterexample is enough: not every ${bare(X)} is ${kind(Y)}.`;
    const law = `one ${bare(X)} that is not ${kind(Y)} shows that not every ${bare(X)} is ${kind(Y)}`;
    for (const z of inside.slice(0, 2000)) {
      const no = denied.get(`${z.c}\u0000${Y}`);
      if (no) {
        return { text: `${head}. ${cap(thing(z.c))} is ${kind(z.via)}, but ${/^\p{N}/u.test(z.c) ? z.c : 'it'} is not ${kind(Y)}. ${notEvery}`, using: [], truth: 'inferred', sources: [...new Set([z.from, no.from])], rules: [law] };
      }
      for (const k of [...(kindsOf.get(z.c) ?? [])].flatMap(c => [...above(c)])) {
        if (!apart.get(k)?.has(Y)) continue;
        const kf = members.get(k)?.find(x => x.c === z.c) ?? z;
        return { text: `${head}. ${cap(thing(z.c))} is ${kind(z.via)}, but ${/^\p{N}/u.test(z.c) ? z.c : 'it'} is also ${kind(k)}, and nothing is both ${kind(k)} and ${kind(Y)}. ${notEvery}`, using: [], truth: 'inferred', sources: [...new Set([z.from, kf.from])], rules: [law, `${kind(k)} and ${kind(Y)} share no members`] };
      }
    }
    /* no counterexample: yes only with a proof that every X is a Y ("is there an X that is not a Y?" is not settled) */
    if (!exists && above(X).has(Y)) {
      const r = reasonGeneric(`is ${X} a kind of ${Y}`, known.filter(k => k.atom.relation === 'subclass'));
      if (r) return { text: r.text, using: [], truth: 'inferred', sources: r.sources ?? [], rules: r.rules ?? [] };
      const f = known.find(k => k.atom.relation === 'subclass' && !k.negative && k.atom.args[0] === X && k.atom.args[1] === Y);
      if (f) return { text: `Yes. ${cap(phrase(f.atom))}.`, using: [], truth: 'said', sources: [f.from], rules: [] };
    }
    return null;
  } catch { return null; }
}

// ---------------------------------------------------------------- numbers in words, dates, and amounts in files

const NUM_WORD: Record<string, number> = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, twenty: 20, thirty: 30, fifty: 50, hundred: 100, a: 1, an: 1 };
const numOf = (w: string) => (/^\d+(?:\.\d+)?$/.test(w) ? Number(w) : NUM_WORD[w.toLowerCase()]);
const fmt = (n: number) => (Number.isInteger(n) ? numText(n, 'en-US') : numText(n, 'en-US', { maximumFractionDigits: 2 }));

/** "I had 5 apples and ate 2, how many are left?", "if I have 10 dollars and spend 4, how much is left?",
 *  "I have 3 books and buy 2 more, how many do I have?": one taking away or adding, worked out and shown. */
export function wordProblem(text: string): string | null {
  /* ("I have 5 apples and eat 2. How many are left?": the question after a full stop is the same problem) */
  const t = text.trim().replace(/[\u2019`]/g, '\'').replace(/\s*[.;]\s+(?=(?:so\s+)?(?:how|what)\b)/i, ', ').replace(/,\s*so\s+(?=how|what)/i, ', ');
  const m = /^(?:if\s+)?i\s+(?:had|have|got)\s+(\$?\s*[\d.]+|\w+)\s+([a-z]+)\s*,?\s+(?:and\s+(?:then\s+)?|then\s+)?(?:i\s+)?([a-z]+(?:\s+away)?)\s+(\$?\s*[\d.]+|\w+)(?:\s+(?:more|of\s+them|of\s+those))?\s*,?\s+(?:how\s+(?:many|much)\b.*|what(?:'s|\s+is)\s+left.*)$/i.exec(t);
  if (!m) return null;
  const a = numOf(m[1].replace(/[$\s]/g, '')), b = numOf(m[4].replace(/[$\s]/g, '')), what = m[2].toLowerCase(), verb = m[3].toLowerCase();
  if (a === undefined || b === undefined) return null;
  const take = /^(?:ate|eat|spent|spend|lost|lose|gave away|give away|gave|give|used|use|sold|sell|broke|break|dropped|drop|paid|pay|took|take|threw away|throw away)$/.test(verb);
  const add = /^(?:got|get|bought|buy|found|find|received|receive|earned|earn|made|make|added|add|picked|pick|won|win)$/.test(verb);
  if (!take && !add) return null;
  const r = take ? a - b : a + b, money = /^(?:dollars?|bucks|euros?|pounds?|taka)$/.test(what) || /\$/.test(m[1]);
  const cash = (n: number) => `$${numText(n, 'en-US', { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;
  const shown = money ? cash(r) : `${fmt(r)} ${r === 1 ? what.replace(/s$/, '') : what}`;
  return `${shown}${take ? ' left' : ' in all'} (${money ? cash(a) : fmt(a)} ${take ? '\u2212' : '+'} ${money ? cash(b) : fmt(b)}).`;
}

const HOLIDAY: Record<string, [number, number]> = { christmas: [12, 25], xmas: [12, 25], 'christmas day': [12, 25], 'new year': [1, 1], "new year's": [1, 1], "new year's day": [1, 1], 'new years': [1, 1], halloween: [10, 31], "valentine's day": [2, 14], valentines: [2, 14], "valentine's": [2, 14], 'canada day': [7, 1], 'boxing day': [12, 26], "new year's eve": [12, 31], 'new years eve': [12, 31] };
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** "how many days until christmas", "how long till Dec 25", "days until March 3": counted from today. */
export function daysUntil(text: string, now: Date): string | null {
  const m = /^(?:how\s+many\s+days|how\s+long|days)\s+(?:is\s+it\s+)?(?:until|till|til|to|before)\s+(.+?)\s*\??$/i.exec(text.trim());
  if (!m) return null;
  const w = m[1].toLowerCase().replace(/^the\s+/, '').replace(/\s+(?:day)$/, s => (HOLIDAY[`${m[1].toLowerCase()}`] ? s : ''));
  let md = HOLIDAY[w] ?? HOLIDAY[w.replace(/\s+day$/, '')];
  if (!md) {
    const d = /^([a-z]{3})[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?$/.exec(w) ?? /^(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?([a-z]{3})[a-z]*$/.exec(w);
    if (!d) return null;
    const [mon, day] = /^\d/.test(d[1]) ? [d[2], d[1]] : [d[1], d[2]];
    const k = MONTHS.indexOf(mon);
    if (k < 0) return null;
    md = [k + 1, Number(day)];
  }
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let target = new Date(now.getFullYear(), md[0] - 1, md[1]);
  if (target < today) target = new Date(now.getFullYear() + 1, md[0] - 1, md[1]);
  const days = Math.round((target.getTime() - today.getTime()) / 86_400_000);
  const name = m[1].replace(/^the\s+/i, '').replace(/(^|\s)(\p{Ll})/gu, (_x, sp: string, c: string) => sp + c.toUpperCase()).replace(/'S\b/g, '\'s');
  return days === 0 ? `${name} is today!` : `${days} day${days === 1 ? '' : 's'} until ${name} (${dateText(target, 'en-CA', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}).`;
}

/** "what's the date tomorrow?", "what day was yesterday?", "what day will it be in 10 days?", "what day of the week
 *  was 2026-01-01?", "what date was 3 weeks ago?": worked out from today on this device's clock. */
export function dayOf(text: string, now: Date): string | null {
  const t = text.trim().toLowerCase().replace(/[\u2019`]/g, '\'').replace(/\?+\s*$/, '').trim();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const at = (n: number) => new Date(today.getFullYear(), today.getMonth(), today.getDate() + n);
  const long = (d: Date) => dateText(d, 'en-CA', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  let m: RegExpExecArray | null;
  /* tomorrow, yesterday, the day after tomorrow */
  const REL: Record<string, number> = { tomorrow: 1, yesterday: -1, 'the day after tomorrow': 2, 'the day before yesterday': -2, today: 0 };
  const rel = '(today|tomorrow|yesterday|the day after tomorrow|the day before yesterday)';
  if ((m = new RegExp(`^(?:what(?:'s|\\s+is|\\s+was|\\s+will\\s+be)\\s+)?(?:the\\s+)?(?:date|day)\\s+(?:is\\s+|was\\s+|will\\s+be\\s+)?${rel}$`).exec(t))
    || (m = new RegExp(`^what(?:'s|\\s+is|\\s+was)\\s+${rel}(?:'s)?\\s+(?:date|day)$`).exec(t))
    || (m = new RegExp(`^what\\s+(?:date|day)\\s+(?:is|was|will\\s+be|will)\\s+(?:it\\s+)?${rel}(?:\\s+be)?$`).exec(t))) {
    const k = m[1], d = at(REL[k]);
    if (k === 'today') return null;
    return `${k[0].toUpperCase()}${k.slice(1)} ${REL[k] < 0 ? 'was' : 'is'} ${long(d)}.`;
  }
  /* in 10 days, 3 weeks ago, 2 days from now */
  const UNIT: Record<string, number> = { day: 1, days: 1, week: 7, weeks: 7 };
  if ((m = /^what\s+(?:date|day)\s+(?:is|was|will)\s+(?:it\s+)?(?:be\s+)?(?:in\s+(\d{1,4})\s+(days?|weeks?)|(\d{1,4})\s+(days?|weeks?)\s+(from\s+(?:now|today)|ago))$/.exec(t))
    || (m = /^what(?:'s|\s+is|\s+was)\s+the\s+date\s+(?:in\s+(\d{1,4})\s+(days?|weeks?)|(\d{1,4})\s+(days?|weeks?)\s+(from\s+(?:now|today)|ago))$/.exec(t))) {
    const n = Number(m[1] ?? m[3]) * UNIT[m[2] ?? m[4]], back = m[5] === 'ago', d = at(back ? -n : n);
    return `${back ? `${m[3]} ${m[4]} ago was` : `${m[1] ? `In ${m[1]} ${m[2]}` : `${m[3]} ${m[4]} from now`} it will be`} ${long(d)}.`.replace(/^(\d)/, x => x);
  }
  /* what day of the week is / was / will a date be */
  if ((m = /^what\s+day(?:\s+of\s+the\s+week)?\s+(?:is|was|will\s+be|falls\s+on|does)\s+(.+?)(?:\s+(?:be|fall\s+on|on))?$/.exec(t)) || (m = /^(?:on\s+)?what\s+day\s+(?:is|was)\s+(.+)$/.exec(t))) {
    const d = dateOfWords(m[1], today);
    if (!d) return null;
    const verb = d < today ? 'was' : d > today ? 'will be' : 'is';
    return `${long(d).replace(/^(\w+), (.+)$/, '$2')} ${verb} a ${dateText(d, 'en-CA', { weekday: 'long' })}.`;
  }
  return null;
}
/* "2026-01-01", "Jan 1 2027", "1 January 2027", "March 3" (this year) */
function dateOfWords(w: string, today: Date): Date | null {
  const s = w.trim().replace(/^the\s+/, '').replace(/,/g, '');
  let m: RegExpExecArray | null, y: number, mo: number, d: number;
  const h = HOLIDAY[s.replace(/\s+(?:this|next)\s+year$/, '')] ?? HOLIDAY[s.replace(/\s+day$/, '')];
  if (h) { const t0 = new Date(today.getFullYear(), h[0] - 1, h[1]); return t0 < today || /next year$/.test(s) ? new Date(today.getFullYear() + 1, h[0] - 1, h[1]) : t0; }
  if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s))) [y, mo, d] = [+m[1], +m[2], +m[3]];
  else if ((m = /^([a-z]{3})[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:\s+(\d{4}))?$/.exec(s)) && MONTHS.includes(m[1])) [y, mo, d] = [m[3] ? +m[3] : today.getFullYear(), MONTHS.indexOf(m[1]) + 1, +m[2]];
  else if ((m = /^(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?([a-z]{3})[a-z]*(?:\s+(\d{4}))?$/.exec(s)) && MONTHS.includes(m[2])) [y, mo, d] = [m[3] ? +m[3] : today.getFullYear(), MONTHS.indexOf(m[2]) + 1, +m[1]];
  else return null;
  const out = new Date(y, mo - 1, d);
  return out.getMonth() === mo - 1 && out.getDate() === d ? out : null;
}

interface FileLine { name: string; path: string; where: string; text: string }
/** The amount the files give for a thing ("rent" -> "The monthly rent is $1,600." -> 1600), from the store (store.ts),
 *  with the line it came from. */
function amountOf(thing: string, docs: Doc[] = []): { v: number; cur: string; at: FileLine } | null {
  const w = thing.replace(/^(?:the|my|our)\s+/i, '').trim();
  /* "the Acme invoice": the one document of that kind from that name, and its total */
  const kw = /^(.+?)\s+(invoice|bill|receipt|quote|estimate)$/i.exec(w) ?? /^(invoice|bill|receipt|quote|estimate)\s+(?:from|for|to)\s+(.+)$/i.exec(w);
  if (kw && docs.length) {
    const [who, kind] = /^(?:invoice|bill|receipt|quote|estimate)$/i.test(kw[1]) ? [kw[2], kw[1]] : [kw[1], kw[2]];
    const k = ({ bill: 'invoice', estimate: 'quote' } as Record<string, string>)[kind.toLowerCase()] ?? kind.toLowerCase(), first = sameName(who).split(' ')[0];
    const fits = docs.map(d => ({ d, f: factsOfDoc(d) })).filter(x => x.f.kind === k && x.f.total && x.f.parties.some(p => sameName(p).split(' ')[0] === first));
    if (fits.length === 1) {
      const { d, f } = fits[0], u = d.units.find(x => x.where === f.total!.where);
      return { v: f.total!.value, cur: f.total!.currency || '$', at: { name: d.name, path: d.path, where: f.total!.where, text: u?.text ?? '' } };
    }
  }
  for (const f of factsFor(w)) {
    const m = /([$\u20ac£\u09f3\u20b9¥])\s?(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)/.exec(f.o);
    if (m && f.source.from === 'file') return { v: Number(m[2].replace(/,/g, '')), cur: m[1], at: { name: f.file, path: f.source.path, where: f.source.where, text: f.evidence } };
  }
  return null;
}

/** Sums and comparisons of amounts named in your files: "the rent plus the deposit", "which is more, the rent or
 *  the deposit?", "is the deposit bigger than the rent?". Each amount is the file's own, with where it is. */
export function fileMath(text: string, docs: Doc[] = []): { text: string; cites: FileLine[] } | null {
  const t = text.trim().replace(/[\u2019`]/g, '\'').replace(/\?+\s*$/, '').trimEnd();
  let m: RegExpExecArray | null, op: '+' | '-' | 'cmp' | 'cmp-big' | 'cmp-small' | null = null, a = '', b = '';
  if ((m = /^(?:what(?:'s|\s+is)\s+|how\s+much\s+is\s+)?(?:the\s+)?(.+?)\s+(?:plus|and|\+)\s+(?:the\s+)?(.+?)(?:\s+(?:together|combined|in\s+total|altogether))?$/i.exec(t)) && /plus|\+|together|combined|total|altogether/i.test(t)) { op = '+'; [a, b] = [m[1], m[2]]; }
  else if ((m = /^(?:what(?:'s|\s+is)\s+)?(?:the\s+)?(?:difference\s+between\s+)?(?:the\s+)?(.+?)\s+(?:minus|and|-)\s+(?:the\s+)?(.+)$/i.exec(t)) && /minus|difference/i.test(t)) { op = '-'; [a, b] = [m[1], m[2]]; }
  else if ((m = /^which\s+is\s+(?:more|bigger|higher|larger|less|smaller|lower|cheaper)\s*,?\s+(?:the\s+)?(.+?)\s+or\s+(?:the\s+)?(.+)$/i.exec(t))) { op = /less|smaller|lower|cheaper/i.test(t) ? 'cmp-small' : 'cmp-big'; [a, b] = [m[1], m[2]]; }
  else if ((m = /^is\s+(?:the\s+)?(.+?)\s+(more|bigger|higher|larger|less|smaller|lower|cheaper)\s+than\s+(?:the\s+)?(.+)$/i.exec(t))) { op = /less|smaller|lower|cheaper/i.test(m[2]) ? 'cmp-small' : 'cmp-big'; [a, b] = [m[1], m[3]]; op = op === 'cmp-big' ? 'cmp' : op; }
  if (!op) return null;
  const x = amountOf(a, docs), y = amountOf(b, docs);
  if (!x || !y) return null;
  if (x.cur !== y.cur) return { text: `They're in different currencies (${x.cur} and ${y.cur}), so I won't add or compare them.`, cites: [x.at, y.at] };
  const name = (s: string) => s.replace(/^(?:the|my|our)\s+/i, '');
  const plan = (o: 'sum' | 'difference' | 'more' | 'less' | 'is-more' | 'is-less') => ({ text: compose({ say: 'amounts', op: o, a: { label: name(a), v: x.v }, b: { label: name(b), v: y.v }, unit: x.cur }), cites: [x.at, y.at] });
  if (op === '+') return plan('sum');
  if (op === '-') return plan('difference');
  if (op === 'cmp') return plan('is-more');
  if (op === 'cmp-small' && /^is\s/i.test(t)) return plan('is-less');
  return plan(op === 'cmp-big' ? 'more' : 'less');
}

/** "did I pay Acme?", "is the Acme invoice paid?": yes only when a file says it was paid; a bill is not a payment. */
export function paidOf(text: string, lines: FileLine[]): { text: string; cites: FileLine[] } | null {
  const t = text.trim().replace(/\?+\s*$/, '').trimEnd();
  const m = /^(?:did\s+(?:i|we)\s+(?:already\s+)?pay|have\s+(?:i|we)\s+paid|is\s+(?:the\s+)?(.+?)\s+(?:invoice|bill)\s+paid|was\s+(?:the\s+)?(.+?)\s+(?:invoice|bill)\s+paid)\s*(?:the\s+)?(.*?)(?:\s+(?:invoice|bill))?$/i.exec(t);
  if (!m) return null;
  const who = (m[1] ?? m[2] ?? m[3] ?? '').trim();
  if (!who) return null;
  const re = new RegExp(`\\b${who.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i');
  const files = [...new Set(lines.filter(l => re.test(l.text) || re.test(l.name)).map(l => l.path))];
  if (!files.length) return null;
  const inFiles = lines.filter(l => files.includes(l.path));
  /* the line that shows the payment best: "Paid to Acme Ltd" or "Amount paid: $1,200.00" before a bare "Receipt" */
  const shows = inFiles.filter(l => /\b(?:paid(?:\s+in\s+full)?|payment\s+received|receipt|balance(?:\s+due)?:?\s*[$\u20ac£]?\s*0(?:\.00)?\b)/i.test(l.text) && !/\bun-?paid\b|amount\s+due|to\s+be\s+paid/i.test(l.text));
  const worth = (l: FileLine) => (/\b(?:paid|payment\s+received)\b/i.test(l.text) ? 2 : 0) + (re.test(l.text) ? 2 : 0) + (/[$\u20ac£\u09f3\u20b9¥]\s?\d|\d[.,]\d{2}\b/.test(l.text) ? 1 : 0);
  const paid = shows.sort((a, b) => worth(b) - worth(a))[0];
  if (paid) {
    /* and how much, from the same file, when the best line doesn't say */
    const much = /\d/.test(paid.text) ? null : inFiles.find(l => l.path === paid.path && /\bpaid\b/i.test(l.text) && /[$\u20ac£\u09f3\u20b9¥]\s?\d|\d[.,]\d{2}\b/.test(l.text));
    return { text: `Yes: ${paid.name} says "${paid.text}"${much ? ` and "${much.text}"` : ''}.`, cites: much ? [paid, much] : [paid] };
  }
  const due = inFiles.find(l => /amount\s+due|balance\s+due|total\s+due|due\s+date/i.test(l.text)) ?? inFiles[0];
  return { text: `Nothing in your files shows a payment. ${due.name} only shows the bill: "${due.text}". A bill isn't a payment.`, cites: [due] };
}
