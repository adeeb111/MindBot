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

const NAME = '\\p{Lu}[\\p{L}\'-]*';
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
const people = (rel: string) => saidFacts().filter(f => f.s !== 'you' && f.rel === rel);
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
/** the chain from the one above down to the one below, or null */
function chain(top: string, bottom: string, seen = new Set<string>()): string[] | null {
  for (const b of bossesOf(bottom)) {
    if (seen.has(b.toLowerCase())) continue;
    if (same(b, top)) return [top, bottom];
    seen.add(b.toLowerCase());
    const up = chain(top, b, seen);
    if (up) return [...up, bottom];
  }
  return null;
}
const parentOf = (p: string) => saidFacts().filter(f => f.s !== 'you' && /^(?:father|mother) of$/.test(f.rel) && same(f.o, p));
const known = (p: string) => saidFacts().some(f => same(f.s, p) || same(f.o, p));
const list = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);

/** An answer reasoned from what you said, or null when the question isn't one it can reason about. */
export function reasonOf(text: string): { text: string; using: Item[] } | null {
  const t = text.trim().replace(/[’`]/g, '\'').replace(/\s*\?+\s*$/, '');
  let m: RegExpExecArray | null;
  const N = `(${NAME})`;
  const rx = (s: string) => new RegExp(`^${s}$`, 'iu');
  if (!saidFacts().some(f => f.s !== 'you')) return null;

  /* who manages X / who is X's manager or boss */
  if ((m = rx(`who\\s+(?:manages|supervises|is\\s+in\\s+charge\\s+of)\\s+${N}`).exec(t)) || (m = rx(`who\\s+is\\s+${N}'s\\s+(?:manager|boss|direct\\s+manager)`).exec(t)) || (m = rx(`who\\s+does\\s+${N}\\s+report\\s+to`).exec(t))) {
    const b = bossesOf(m[1]);
    return { text: b.length ? `${list(b)} manage${b.length === 1 ? 's' : ''} ${m[1]}.` : known(m[1]) ? `You haven't told me who manages ${m[1]}.` : `I don't know ${m[1]} yet.`, using: [] };
  }
  /* who does X manage / who is under X / who reports to X */
  if ((m = rx(`who\\s+does\\s+${N}\\s+(?:manage|supervise|lead)`).exec(t)) || (m = rx(`who\\s+(?:is|are)\\s+(?:under|below)\\s+${N}`).exec(t)) || (m = rx(`who\\s+reports\\s+to\\s+${N}`).exec(t))) {
    const team = teamOf(m[1]);
    return { text: team.length ? `${m[1]} manages ${list(team)}.` : `You haven't told me anyone ${m[1]} manages.`, using: [] };
  }
  /* does X directly manage Y / is X Y's direct manager */
  if ((m = rx(`(?:does|is)\\s+${N}\\s+(?:directly\\s+manage|(?:the\\s+)?direct\\s+manager\\s+of)\\s+${N}`).exec(t)) || ((m = rx(`is\\s+${N}\\s+${N}'s\\s+direct\\s+(?:manager|boss)`).exec(t)))) {
    const [a, b] = [m[1], m[2]];
    if (bossesOf(b).some(x => same(x, a))) return { text: `Yes, ${a} manages ${b} directly.`, using: [] };
    const c = chain(a, b);
    return { text: c ? `Not directly, as far as you've told me: ${c.slice(0, -1).map((x, k) => `${x} manages ${c[k + 1]}`).join(', and ')}.` : `Not that you've told me.`, using: [] };
  }
  /* does X manage Y / is X Y's boss */
  if ((m = rx(`does\\s+${N}\\s+manage\\s+${N}`).exec(t)) || (m = rx(`is\\s+${N}\\s+${N}'s\\s+(?:boss|manager)`).exec(t))) {
    const [a, b] = [m[1], m[2]];
    if (bossesOf(b).some(x => same(x, a))) return { text: `Yes, ${a} manages ${b}.`, using: [] };
    const c = chain(a, b);
    if (c) return { text: `Yes, through ${list(c.slice(1, -1))}: ${c.slice(0, -1).map((x, k) => `${x} manages ${c[k + 1]}`).join(', and ')}.`, using: [] };
    if (chain(b, a)) return { text: `No, it's the other way round: ${b} is above ${a}.`, using: [] };
    return { text: `Not that you've told me.`, using: [] };
  }
  /* is X above / over Y, is Y under / below X */
  const over = rx(`is\\s+${N}\\s+(?:above|over|senior\\s+to)\\s+${N}`).exec(t), under = over ? null : rx(`is\\s+${N}\\s+(?:under|below|beneath|junior\\s+to)\\s+${N}`).exec(t);
  if (over || under) {
    const [a, b] = over ? [over[1], over[2]] : [under![2], under![1]];
    const c = chain(a, b);
    if (c) return { text: c.length === 2 ? `Yes, ${a} manages ${b} directly.` : `Yes, through ${list(c.slice(1, -1))}: ${c.slice(0, -1).map((x, k) => `${x} manages ${c[k + 1]}`).join(', and ')}.`, using: [] };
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
  /* who is older, X or Y / is X older than Y / how old is X */
  const age = (p: string) => { const f = people('age').filter(x => same(x.s, p)).at(-1); return f ? Number(f.o) : null; };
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
  return null;
}
