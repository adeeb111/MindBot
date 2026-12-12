/* Things and people you tell Ask about, by name, kept apart unless they are clearly one (developmental/entities.ts):
     "remember Rogers is my ISP"                      Rogers, your ISP (and the fact: your ISP is Rogers)
     "Rogers Inc. raised prices in 2025"              Rogers Inc. taken to be Rogers, and said so
     "Rogers raised prices"   (two Rogers known)      "Do you mean Rogers Communications (your ISP) or Rogers Sugar?"
     "the ISP one"                                     the answer: a merge you stated
     "forget that Rogers and Rogers Inc. are the same" apart again, each with its own facts
     "Sam worked at Acme from 2019 to 2022"           a fact with dates (developmental/scope-time.ts)
     "does Sam work at Acme?"                         "Not now, as far as I know: Sam worked at Acme from 2019 to 2022."
   Kept in this MindBot's namespace (space.ts), read when a message is about one of these, never held between turns.
   A question about a name nobody told it about is left to the rest of Ask. */
import { local, session } from './space';
import type { Item, Scope, Interval } from './contracts';
import * as E from './developmental/entities.ts';
import * as W from './developmental/scope-time.ts';
import * as Said from './said';
import { rx } from './rx';

const KEY = 'entities.v1', ASK = 'entities.ask';
/** At most this many of each are kept (the oldest facts go first). */
export const LIMITS = { entities: 1000, facts: 3000, merges: 1000, distinct: 1000 };

export function load(): E.Book {
  try {
    const b = JSON.parse(local.getItem(KEY) ?? 'null') as E.Book | null;
    if (b && b.v === 1 && [b.entities, b.merges, b.distinct, b.facts].every(Array.isArray)) return b;
  } catch { /* unreadable: start again, the old value stays until the next save */ }
  return E.emptyBook();
}
function save(b: E.Book) {
  b.facts = b.facts.slice(-LIMITS.facts);
  b.merges = b.merges.slice(-LIMITS.merges);
  b.distinct = b.distinct.slice(-LIMITS.distinct);
  if (b.entities.length > LIMITS.entities) {
    const used = new Set([...b.facts.map(f => f.s), ...b.merges.flatMap(m => [m.a, m.b])]);
    const spare = b.entities.filter(e => !used.has(e.id)).slice(0, b.entities.length - LIMITS.entities).map(e => e.id);
    b.entities = b.entities.filter(e => !spare.includes(e.id)).slice(-LIMITS.entities);
  }
  try { local.setItem(KEY, JSON.stringify(b)); } catch { /* not kept: storage is full */ }
}

/* a name: capitalised words ("Rogers Inc.", "Sam Carter", "S. Carter", "AT&T") */
const NAME = '((?:\\p{Lu}|\\d)[\\p{L}\\p{N}\'.&-]*(?:\\s+(?:\\p{Lu}[\\p{L}\\p{N}\'.&-]*|&)){0,4}?)';
const STOP = /^(?:I|I'm|My|The|It|It's|This|That|These|Those|He|She|They|We|You|What|Who|Whom|Where|When|Why|How|Is|Are|Was|Were|Do|Does|Did|Can|Could|Will|Would|Should|Please|Remember|Yes|No|Ok|Okay|Hi|Hello|Hey|Thanks|And|But|So|If|Then|There|Here|Today|Tomorrow|Yesterday|Our|Your|His|Her|Their|Its|A|An|Ask|Let|Let's|Note|Also|Actually)$/;
const okName = (n: string) => !STOP.test(n.split(/\s+/)[0]) && n.length <= 60;
const PERSON = /^(?:wife|husband|partner|girlfriend|boyfriend|sister|brother|son|daughter|mum|mom|mother|dad|father|boss|manager|friend|best friend|grandma|grandpa|grandmother|grandfather|uncle|aunt|cousin|kid|baby|colleague|coworker|neighbour|neighbor|dog|cat|pet|name)$/i;
/* things that happened, as said and as asked ("raised", "did ... raise") */
const EVENTS: [string, string][] = [['raise', 'raised'], ['lower', 'lowered'], ['increase', 'increased'], ['cut', 'cut'], ['buy', 'bought'], ['acquire', 'acquired'], ['sell', 'sold'], ['launch', 'launched'], ['open', 'opened'], ['close', 'closed'], ['join', 'joined'], ['leave', 'left'], ['hire', 'hired'], ['sue', 'sued'], ['announce', 'announced'], ['release', 'released'], ['change', 'changed'], ['drop', 'dropped']];
const PAST = EVENTS.map(e => e[1]).join('|'), BASE = EVENTS.map(e => e[0]).join('|');
const pastOf = (base: string) => EVENTS.find(e => e[0] === base.toLowerCase())?.[1] ?? base;
const cap = (s: string) => s.replace(/^\p{Ll}/u, c => c.toUpperCase());
const relWord = (rel: string) => rel.toLowerCase() === 'isp' ? 'ISP' : rel.toLowerCase();

interface Told {
  name: string;
  attrs?: Record<string, string>;
  /** "Rogers is my ISP": the relation, as said */
  yours?: string;
  /** said as a correction ("actually", "no wait"): it replaces what was said before, rather than following it */
  fix?: boolean;
  fact?: { rel: string; o: string; past?: boolean; scope?: Scope; interval?: Interval; when?: string };
}
interface Pending { kind: 'tell' | 'ask'; mention: string; said: string; told?: Told; question?: string; options: { id: string; name: string; label: string }[] }

const WH = new Set(['how', 'what', 'why', 'when', 'where', 'who', 'which']);
const AUX = new Set(['do', 'does', 'did', 'is', 'are', 'was', 'were', 'can', 'could', 'should', 'would', 'will', 'has', 'have', 'to']);
const WHO = new Set(['i', 'you', 'we', 'they', 'it', 'he', 'she', 'there', 'this', 'that', 'my']);
/** A statement about a named thing or person, or null. */
export function toldOf(text: string): Told | null {
  let t = text.trim().replace(/[\u2019`]/g, '\'').replace(/[.!]+$/, '').trim();
  /* "actually", "no wait", "sorry": a correction, read like anything else said (as said.ts does) */
  const fix = /^(?:actually|no wait|wait|correction|sorry|oops|no)\b[,!.\s]*/i.test(t);
  t = t.replace(/^(?:actually|no wait|wait|correction|sorry|oops|no|well|so|ok|okay|btw|by the way|fyi|just so you know)\b[,!.\s]*/i, '');
  /* "Raj also works at Globex", "Lena lives in Denver too": read without the "also" (settle() sees it in what was said) */
  t = t.replace(/^(\S+(?:\s+\p{Lu}\S*)?)\s+also\s+(?=[a-z])/u, '$1 ').replace(/,?\s+(?:too|as well)$/i, '');
  const told = toldOfPlain(t);
  return told && fix ? { ...told, fix } : told;
}
function toldOfPlain(text: string): Told | null {
  let t = text;
  const remember = /^(?:please\s+)?(?:remember|note|keep in mind)(?:\s+that)?\s+/i.test(t);
  t = t.replace(/^(?:please\s+)?(?:remember|note|keep in mind)(?:\s+that)?\s+/i, '');
  if (/\?\s*$/.test(t)) return null;
  /* a question without its "?" ("how do I get it running again") is no statement ("Will Smith lives…" still is) */
  { const [a, b] = t.toLowerCase().split(/\s+/, 2); if ((WH.has(a) && AUX.has(b)) || (AUX.has(a) && WHO.has(b))) return null; }
  let m: RegExpExecArray | null;
  if ((m = rx(`^${NAME}\\s+is\\s+my\\s+([a-z][a-z ]{0,30})$`, 'iu').exec(t)) && okName(m[1]) && /^\p{Lu}|^\d/u.test(m[1]) && !PERSON.test(m[2].trim())) return { name: m[1], yours: m[2].trim() };
  /* what identifies someone: when and where they were born, where they are from */
  if ((m = rx(`^${NAME}\\s+was\\s+born\\s+(?:in|on)\\s+(.{1,40})$`, 'u').exec(t)) && okName(m[1])) {
    const d = W.dateSpan(m[2]);
    if (d) return { name: m[1], attrs: { born: d.from === d.to ? d.from : d.from.slice(0, 4) } };
    if (/^\p{Lu}/u.test(m[2])) return { name: m[1], attrs: { birthplace: m[2].trim() } };
    return null;
  }
  if ((m = rx(`^${NAME}\\s+(?:is|was|comes)\\s+(?:originally\\s+)?from\\s+(\\p{Lu}[\\p{L} .'-]{1,40})$`, 'u').exec(t)) && okName(m[1])) return { name: m[1], attrs: { country: m[2].trim() } };
  if (remember && (m = rx(`^${NAME}\\s+is\\s+(an?\\s+[a-z][a-z -]{1,40})$`, 'u').exec(t)) && okName(m[1])) return { name: m[1], attrs: { kind: m[2].trim() } };
  /* facts that hold for a time, or happened at one */
  const time = W.parseInterval(t);
  const rest = time ? t.replace(time.said, ' ').replace(/\s+/g, ' ').trim() : t;
  const timed = time ? { interval: time.interval, when: W.intervalWords(time.interval) } : {};
  const place = (o: string) => { const p = /^(.+?)\s+in\s+(\p{Lu}[\p{L}'-]*(?:\s+\p{Lu}[\p{L}'-]*){0,2})$/u.exec(o); return p ? { o: p[1], place: p[2] } : { o }; };
  /* "works for" alone is a person's manager (said.ts); with dates it is a job */
  if ((m = rx(`^${NAME}\\s+(works|worked|has\\s+worked|is\\s+working|was\\s+working)\\s+(at|for)\\s+(.{1,60})$`, 'u').exec(rest)) && okName(m[1]) && (m[3] === 'at' || time)) {
    const { o, place: p } = place(m[4]);
    if (!/^\p{Lu}|^\d/u.test(o)) return null;
    return { name: m[1], fact: { rel: 'works at', o, past: /^(?:worked|was)/.test(m[2]) && !/^has/.test(m[2]), scope: { org: o, ...(p ? { place: p } : {}) }, ...timed } };
  }
  if ((m = rx(`^${NAME}\\s+(lives|lived|has\\s+lived)\\s+in\\s+(\\p{Lu}[\\p{L} .'-]{1,40})$`, 'u').exec(rest)) && okName(m[1])) return { name: m[1], fact: { rel: 'lives in', o: m[3].trim(), past: m[2] === 'lived', scope: { place: m[3].trim() }, ...timed } };
  if ((m = rx(`^${NAME}\\s+(${PAST})\\s+(?:its\\s+|their\\s+|the\\s+)?(.{1,50})$`, 'u').exec(rest)) && okName(m[1])) {
    const { o, place: p } = place(m[3]);
    return { name: m[1], fact: { rel: m[2].toLowerCase(), o: o.trim(), ...(p ? { scope: { place: p } } : {}), ...timed } };
  }
  return null;
}

/** One turn about named things, or null when the message is not one (the rest of Ask answers it). */
export function entityTurn(text: string, now: Date = new Date()): { text: string; note: string } | null {
  const t = text.trim().replace(/[\u2019`]/g, '\'');
  const pending = readPending();
  if (pending) {
    clearPending();
    const got = answerPending(pending, t, now);
    if (got) return got;
  }
  let m: RegExpExecArray | null;
  const N = NAME, SAME = '(?:the\\s+same|one\\s+and\\s+the\\s+same|one)(?:\\s+(?:company|person|thing|place|one|organi[sz]ation|business|people|companies|things))?';
  /* "forget that Rogers and Rogers Inc. are the same", "Rogers and Rogers Sugar are different" */
  if ((m = rx(`^(?:please\\s+)?forget\\s+(?:that\\s+)?${N}\\s+and\\s+${N}\\s+are\\s+${SAME}\\s*[.!]?$`, 'iu').exec(t))
    || (m = rx(`^${N}\\s+and\\s+${N}\\s+are\\s+(?:not\\s+${SAME}|different(?:\\s+(?:companies|people|things|ones))?)\\s*[.!]?$`, 'iu').exec(t))) return apart(m[1], m[2], t);
  if ((m = rx(`^(?:remember\\s+(?:that\\s+)?)?${N}\\s+and\\s+${N}\\s+are\\s+${SAME}\\s*[.!]?$`, 'iu').exec(t))
    || (m = rx(`^(?:remember\\s+(?:that\\s+)?)?${N}\\s+is\\s+the\\s+same\\s+(?:company\\s+|person\\s+|thing\\s+|one\\s+)?as\\s+${N}\\s*[.!]?$`, 'iu').exec(t))) return together(m[1], m[2], t);
  const told = toldOf(t);
  if (told) return tell(told, t);
  return ask(t, now);
}

function together(a: string, b: string, said: string) {
  const book = load();
  const ea = E.named(book, a) ?? E.addEntity(book, a), eb = E.named(book, b) ?? E.addEntity(book, b);
  const r = E.merge(book, ea.id, eb.id, { by: 'you', said, evidence: ['you said so'] });
  if (!r.ok) {
    save(book);
    return { text: `I can't take ${ea.name} and ${eb.name} to be the same: ${clash(book, ea.id, eb.id)}. I've kept them apart.`, note: `A merge you asked for was blocked by identity evidence that disagrees (${r.conflicts.join('; ')}).` };
  }
  save(book);
  return { text: `Got it: ${ea.name} and ${eb.name} are the same. Say "forget that ${ea.name} and ${eb.name} are the same" to undo it.`, note: `Recorded as one: a merge you stated, kept as a record and reversible.` };
}
function apart(a: string, b: string, said: string) {
  const book = load();
  const ea = E.named(book, a), eb = E.named(book, b);
  if (ea && eb && E.groupOf(book, ea.id).includes(eb.id)) {
    const undone = E.unmerge(book, ea.id, eb.id, said);
    save(book);
    return { text: `Done: ${ea.name} and ${eb.name} are apart again, each with its own facts.`, note: `Undid ${undone.length} merge record${undone.length === 1 ? '' : 's'}; nothing either one was told was lost.` };
  }
  if (/^\s*(?:please\s+)?forget\b/i.test(said)) return { text: `I didn't have ${ea?.name ?? a} and ${eb?.name ?? b} as the same, so there was nothing to undo.`, note: 'No merge to undo.' };
  const x = ea ?? E.addEntity(book, a), y = eb ?? E.addEntity(book, b);
  E.markDistinct(book, x.id, y.id, 'you', said);
  save(book);
  return { text: `Got it: ${x.name} and ${y.name} are different. I won't take one for the other.`, note: 'Recorded as two different things.' };
}

/* what disagrees between two groups, in words: "Sam Carter is from Canada but Samuel Carter is from Brazil" */
function clash(book: E.Book, a: string, b: string): string {
  const A = E.groupAttrs(book, E.groupOf(book, a)), B = E.groupAttrs(book, E.groupOf(book, b));
  const na = E.entity(book, a)!.name, nb = E.entity(book, b)!.name;
  const how = (k: string, v: string) => k === 'country' ? `is from ${cap(v)}` : k === 'birthplace' ? `was born in ${cap(v)}` : `was born in ${v}`;
  return E.conflicts(A, B).map(c => { const k = c.split(':')[0]; return `${na} ${how(k, [...A.get(k)!][0])} but ${nb} ${how(k, [...B.get(k)!][0])}`; }).join(', and ') || 'you said they are different';
}
const label = (book: E.Book, id: string) => {
  const g = E.groupOf(book, id), e = E.entity(book, id)!;
  const note = g.map(x => E.entity(book, x)?.note).find(Boolean), kind = g.map(x => E.entity(book, x)?.attrs.kind).find(Boolean);
  return `${e.name}${note ? ` (${note})` : kind ? ` (${kind})` : ''}`;
};
function question(mention: string, options: Pending['options']) {
  const l = options.map(o => o.label);
  if (l.length === 1) return `Do you mean ${l[0]}, or a different ${mention}?`;
  return `Do you mean ${l.slice(0, -1).join(', ')} or ${l.at(-1)}?`;
}

/* where a stated name lands: an entity of its own, linked to one it is clearly the same as, or a question */
function place(book: E.Book, told: Told, said: string): { id: string; line?: string } | { ask: Pending } {
  const r = E.resolve(book, told.name, told.attrs ?? {});
  const exact = E.named(book, told.name);
  if (exact && (r.state !== 'ambiguous' || r.candidates[0]?.group.includes(exact.id)) && !r.blocked.some(b => E.groupOf(book, b.id).includes(exact.id))) return { id: exact.id };
  if (r.state === 'resolved') {
    const e = E.addEntity(book, told.name, told.attrs);
    const got = E.merge(book, e.id, r.entity.id, { by: 'resolver', said, evidence: [r.entity.reason] });
    if (got.ok) return { id: e.id, line: `I took ${told.name} to be ${label(book, r.entity.id)}: ${r.entity.reason}. If they're different, say "${told.name} and ${r.entity.name} are different".` };
    return { id: e.id };
  }
  if (r.state === 'ambiguous') return { ask: { kind: 'tell', mention: told.name, said, told, options: r.candidates.map(c => ({ id: c.id, name: c.name, label: label(book, c.id) })) } };
  const e = exact ?? E.addEntity(book, told.name, told.attrs);
  if (r.blocked.length) {
    for (const b of r.blocked) E.markDistinct(book, e.id, b.id, 'resolver', said);
    return { id: e.id, line: `I kept ${told.name} apart from ${r.blocked.map(b => b.name).join(' and ')}: ${clash(book, e.id, r.blocked[0].id)}.` };
  }
  return { id: e.id };
}

function tell(told: Told, said: string): { text: string; note: string } | null {
  const book = load();
  let first = '';
  /* the fact about you is kept as every fact about you is (said.ts), whatever the name turns out to be */
  if (told.yours) first = keepYours(told.yours, told.name, said);
  const p = place(book, told, said);
  if ('ask' in p) {
    save(book);
    writePending(p.ask);
    return { text: `${first ? `${first} ` : ''}${question(told.name, p.ask.options)}`, note: `"${told.name}" could be ${p.ask.options.length} things you told me about: asked which, rather than guessing.` };
  }
  const line = settle(book, p.id, told, said);
  save(book);
  return { text: [first || line.kept, p.line].filter(Boolean).join(' '), note: line.note };
}
/* the fact about you, kept and said back as said.ts keeps every fact about you */
function keepYours(rel: string, name: string, said: string): string {
  const f = { s: 'you', rel: Said.relOf(rel), o: name };
  Said.tell(f, said);
  return Said.keptLine(f);
}

/* the entity known: its note, what identifies it, and the fact */
function settle(book: E.Book, id: string, told: Told, said: string): { kept: string; note: string } {
  const e = E.entity(book, id)!;
  if (told.yours) { e.note = `your ${relWord(told.yours)}`; return { kept: `Got it: ${e.name} is your ${relWord(told.yours)}.`, note: 'Kept who it is to you.' }; }
  if (told.attrs) {
    const was = Object.entries(told.attrs).filter(([k, v]) => e.attrs[k] && e.attrs[k].toLowerCase() !== v.toLowerCase()).map(([k]) => `${k} was ${e.attrs[k]}`);
    Object.assign(e.attrs, told.attrs);
    const what = Object.entries(told.attrs).map(([k, v]) => k === 'country' ? `${e.name} is from ${v}` : k === 'born' ? `${e.name} was born ${v.length === 4 ? 'in' : 'on'} ${v}` : k === 'birthplace' ? `${e.name} was born in ${v}` : `${e.name} is ${v}`).join('; ');
    return { kept: `Got it: ${what}.${was.length ? ` (That replaces what you said before: ${was.join(', ')}.)` : ''}`, note: 'Kept what identifies them.' };
  }
  const f = told.fact!;
  const item: Item = {
    id: `ent-fact-${Date.now().toString(36)}-${Math.round(Math.random() * 1e6).toString(36)}`, s: id, rel: f.rel, o: f.o, known: 'said',
    source: { from: 'you', said: said.slice(0, 200), at: Date.now() }, at: Date.now(), confidence: 1,
    ...(f.scope ? { scope: W.scopeString(f.scope), scoped: f.scope } : {}),
    ...(f.interval ? { interval: f.interval, when: f.when } : f.past ? { when: 'before now' } : {}),
  };
  const same = (x: Item) => x.s === id && x.rel === item.rel && E.forms(x.o).core.join(' ') === E.forms(item.o).core.join(' ') && JSON.stringify(x.interval ?? null) === JSON.stringify(item.interval ?? null);
  /* where someone lives or works, said now without dates, next to another value said before as now. The words say which:
     "also", "too", "another", "second" keep both (two jobs, two homes); a correction drops the old one; "moved", "now",
     "left" move it into the past. Said with none of these, it is taken as a change, and the reply says so, so a wrong
     guess is seen and put right rather than kept silently. */
  const now1 = (x: Item) => x.s === id && x.rel === item.rel && !x.interval && x.when !== 'before now' && E.forms(x.o).core.join(' ') !== E.forms(item.o).core.join(' ');
  const single = /^(?:lives in|works at)$/.test(item.rel) && !item.interval && !item.when;
  const both = /\b(?:also|too|as well|another|second|other|both)\b/i.test(said);
  const changed = told.fix || /\b(?:moved|now|nowadays|these days|left|quit|changed|switched|new job|no longer|any ?more|instead)\b/i.test(said);
  const older = single && !both ? book.facts.filter(now1) : [];
  const kept = book.facts.filter(x => !(told.fix && older.includes(x))).map(x => older.includes(x) ? { ...x, when: 'before now' } : x);
  book.facts = [...kept.filter(x => !same(x)), item];
  const guessed = older.length && !changed ? ` I've taken that as replacing ${older.map(x => x.o).join(' and ')}; if both hold, say "${e.name} also ${item.rel === 'lives in' ? 'lives in' : 'works at'} ${older[0].o}".` : '';
  return { kept: `Got it: ${line(book, item, new Date())}.${guessed}`, note: `Kept as a fact you stated about ${e.name}${item.interval ? `, holding ${item.when}` : ''}${item.scoped ? ` (${W.scopeString(item.scoped)})` : ''}.` };
}

/* a fact in words, in the tense today gives it */
function line(book: E.Book, f: Item, now: Date, as?: string): string {
  const n = as ?? E.entity(book, f.s)?.name ?? f.s;
  const where = f.scoped?.place && f.rel !== 'lives in' ? ` in ${f.scoped.place}` : '';
  if (f.rel === 'works at' || f.rel === 'lives in') {
    const [is, was, has, will] = f.rel === 'works at' ? ['works at', 'worked at', 'has worked at', 'will work at'] : ['lives in', 'lived in', 'has lived in', 'will live in'];
    if (f.interval) {
      const r = W.relation(f.interval, W.today(now)), w = W.intervalWords(f.interval);
      if (r === 'after') return `${n} ${was} ${f.o}${where} ${w}`;
      if (r === 'before') return `${n} ${will} ${f.o}${where} ${w}`;
      return f.interval.from && !f.interval.to ? `${n} ${has} ${f.o}${where} ${w}` : `${n} ${is} ${f.o}${where} (${w})`;
    }
    return `${n} ${f.when === 'before now' ? was : is} ${f.o}${where}`;
  }
  return `${n} ${f.rel} ${f.o}${where}${f.interval ? ` ${W.intervalWords(f.interval)}` : ''}`;
}

/* how a fact of another member was read as this one's: "you said Rogers is Rogers Communications" */
function through(book: E.Book, f: Item, asked: string): string {
  const e = E.entity(book, f.s);
  if (!e || e.name === asked) return '';
  const m = book.merges.find(x => !x.undone && (x.a === f.s || x.b === f.s));
  const how = m?.by === 'resolver' ? `I took them to be the same: ${m.evidence[0]}` : 'you said they are the same';
  return ` (as ${e.name}; ${how})`;
}

/* a question about a named thing or person: answered only when it is known */
function ask(t: string, now: Date, chosen?: string): { text: string; note: string } | null {
  const q = t.replace(/\?+\s*$/, '').trim().replace(/^(?:so|and|ok|okay|hey)\b[,\s]*/i, '');
  let m: RegExpExecArray | null, kind: 'work' | 'live' | 'event' | 'about' | null = null, mention = '', o = '', verb = '';
  let time: Interval | undefined;
  const timed = W.parseInterval(q), qq = timed ? q.replace(timed.said, ' ').replace(/\s+/g, ' ').trim() : q;
  if ((m = rx(`^(?:does|is)\\s+${NAME}\\s+(?:still\\s+)?(?:work|working)\\s+(?:at|for)\\s+(.{1,60})$`, 'u').exec(q))) { kind = 'work'; mention = m[1]; o = m[2]; }
  else if ((m = rx(`^where\\s+(?:does|did)\\s+${NAME}\\s+work$`, 'u').exec(q))) { kind = 'work'; mention = m[1]; }
  else if ((m = rx(`^(?:does|is)\\s+${NAME}\\s+(?:still\\s+)?(?:live|living)\\s+in\\s+(.{1,60})$`, 'u').exec(q))) { kind = 'live'; mention = m[1]; o = m[2]; }
  else if ((m = rx(`^where\\s+(?:does|did)\\s+${NAME}\\s+live$`, 'u').exec(q))) { kind = 'live'; mention = m[1]; }
  else if ((m = rx(`^did\\s+${NAME}\\s+(${BASE})\\s+(?:its\\s+|their\\s+|the\\s+)?(.{1,50})$`, 'iu').exec(qq))) { kind = 'event'; mention = m[1]; verb = pastOf(m[2]); o = m[3]; time = timed?.interval; }
  else if ((m = rx(`^(?:what\\s+do\\s+you\\s+know\\s+about|tell\\s+me\\s+about|who\\s+is|what\\s+is)\\s+${NAME}$`, 'iu').exec(q))) { kind = 'about'; mention = m[1]; }
  if (!kind || !okName(mention)) return null;
  const book = load();
  if (!book.entities.length) return null;
  let id = chosen;
  if (!id) {
    const r = E.resolve(book, mention), exact = E.named(book, mention);
    if (exact && (r.state !== 'ambiguous' || r.candidates[0]?.group.includes(exact.id))) id = exact.id;
    else if (r.state === 'resolved') id = r.entity.id;
    else if (r.state === 'ambiguous' && kind !== 'about' || (r.state === 'ambiguous' && /^(?:what do you know|tell me)/i.test(q))) {
      const p: Pending = { kind: 'ask', mention, said: t, question: t, options: r.candidates.map(c => ({ id: c.id, name: c.name, label: label(book, c.id) })) };
      writePending(p);
      return { text: question(mention, p.options), note: `"${mention}" could be ${p.options.length} things you told me about: asked which, rather than guessing.` };
    }
  }
  if (!id) return null;
  const group = E.groupOf(book, id), name = E.entity(book, id)!.name, facts = E.factsOf(book, group);
  const note = 'Answered from what you stated about them, read through the merges that stand.';
  if (kind === 'about') {
    const lines = [label(book, id) !== name ? `${name} is ${label(book, id).slice(name.length + 2, -1)}.` : '',
      ...facts.map(f => `${cap(line(book, f, now))}${through(book, f, name)}.`)].filter(Boolean);
    return { text: lines.length ? lines.join(' ') : `You told me about ${name}, but nothing more yet.`, note };
  }
  if (kind === 'event') {
    const hits = facts.filter(f => f.rel === verb && sameThing(f.o, o) && (!time || !f.interval || overlaps(f.interval, time)));
    if (hits.length) return { text: `Yes: ${hits.map(f => `${line(book, f, now)}${through(book, f, name)}`).join('; ')}.`, note };
    return { text: `I don't know. You haven't told me that ${name} ${verb} ${o}${time ? ` ${W.intervalWords(time)}` : ''}.`, note };
  }
  const rel = kind === 'work' ? 'works at' : 'lives in';
  const all = facts.filter(f => f.rel === rel), hits = o ? all.filter(f => sameThing(f.o, o)) : all;
  if (!hits.length) {
    if (all.length) return { text: `Not that I know of. ${all.map(f => cap(line(book, f, now)) + through(book, f, name)).join('. ')}.`, note };
    return { text: `I don't know. You haven't told me where ${name} ${kind === 'work' ? 'works' : 'lives'}.`, note };
  }
  if (!o) return { text: `${hits.map(f => cap(line(book, f, now)) + through(book, f, name)).join('. ')}.`, note };
  const today = W.today(now);
  const nowHit = hits.find(f => f.when !== 'before now' && (!f.interval || W.relation(f.interval, today) === 'during'));
  if (nowHit) return { text: `Yes: ${line(book, nowHit, now)}${through(book, nowHit, name)}.`, note };
  const f = hits.at(-1)!;
  if (f.interval && W.relation(f.interval, today) === 'before') return { text: `Not yet: ${line(book, f, now)}${through(book, f, name)}.`, note };
  return { text: `Not now, as far as I know: ${line(book, f, now)}${through(book, f, name)}.`, note };
}
const sameThing = (a: string, b: string) => { const x = E.forms(a).core.join(' '), y = E.forms(b).core.join(' '); return x === y || E.score(a, b).score >= E.SURE; };
const overlaps = (a: Interval, b: Interval) => (!a.to || !b.from || a.to >= b.from) && (!b.to || !a.from || b.to >= a.from);

/* the answer to "which one do you mean?" */
function answerPending(p: Pending, reply: string, now: Date): { text: string; note: string } | null {
  const r = reply.toLowerCase().replace(/[.!?]+$/, '').trim();
  if (r.split(/\s+/).length > 8) return null;
  let pick: number | 'new' | null = null;
  if (/^(?:neither|none|nope|no\b|not\s+(?:those|them|either|that one|any)|(?:a\s+|it'?s\s+a\s+|an?\s+)?(?:different|another|new|other)\b|something else|someone else)/.test(r)) pick = 'new';
  else {
    const ord = /\b(first|1st|second|2nd|third|3rd)\b/.exec(r)?.[1];
    if (ord) pick = /^(?:first|1st)$/.test(ord) ? 0 : /^(?:second|2nd)$/.test(ord) ? 1 : 2;
    else {
      const mine = new Set(E.forms(p.mention).tokens);
      const hits = p.options.map((o, i) => {
        const words = [...E.forms(o.label).tokens].filter(w => !mine.has(w) && w.length >= 3 && !['your', 'the', 'one', 'and'].includes(w));
        return words.some(w => rx(`\\b${w.replace(/[^\p{L}\p{N}]/gu, '')}\\b`, 'u').test(r)) || E.forms(o.name).plain === E.forms(r).plain ? i : -1;
      }).filter(i => i >= 0);
      if (hits.length === 1) pick = hits[0];
      else if (p.options.length === 1 && /^(?:yes|yeah|yep|right|correct|that one|sure|exactly)\b/.test(r)) pick = 0;
    }
  }
  if (pick === null || (typeof pick === 'number' && !p.options[pick])) return null;
  const book = load();
  if (p.kind === 'ask') {
    if (pick === 'new') return { text: `Then I don't know about that ${p.mention}: you haven't told me about it.`, note: 'None of the ones known.' };
    return ask(p.question!, now, p.options[pick].id);
  }
  const told = p.told!;
  let id: string, line0: string;
  if (pick === 'new') {
    const e = E.named(book, told.name) && !p.options.some(o => E.groupOf(book, o.id).includes(E.named(book, told.name)!.id)) ? E.named(book, told.name)! : E.addEntity(book, told.name, told.attrs);
    for (const o of p.options) E.markDistinct(book, e.id, o.id, 'you', reply);
    id = e.id; line0 = `Got it: ${told.name} is a different one, kept apart from ${p.options.map(o => o.name).join(' and ')}.`;
  } else {
    const o = p.options[pick], exact = E.named(book, told.name);
    if (exact && E.groupOf(book, o.id).includes(exact.id)) id = exact.id;
    else if (E.forms(o.name).raw === E.forms(told.name).raw) id = o.id;
    else {
      const e = E.addEntity(book, told.name, told.attrs);
      const got = E.merge(book, e.id, o.id, { by: 'you', said: reply, evidence: ['you said so'] });
      if (!got.ok) { save(book); return { text: `I can't take ${told.name} to be ${o.name}: ${clash(book, e.id, o.id)}.`, note: 'Blocked by identity evidence that disagrees.' }; }
      id = e.id;
    }
    line0 = `Got it: ${told.name} is ${o.label}.`;
  }
  const kept = settle(book, id, told, p.said);
  save(book);
  return { text: [line0, told.yours ? '' : kept.kept].filter(Boolean).join(' '), note: 'Recorded from your answer: a merge you stated, or a different one.' };
}

function readPending(): Pending | null { try { return JSON.parse(session.getItem(ASK) ?? 'null') as Pending | null; } catch { return null; } }
function writePending(p: Pending) { try { session.setItem(ASK, JSON.stringify(p)); } catch { /* not kept: the question is asked again */ } }
function clearPending() { try { session.removeItem(ASK); } catch { /* nothing kept */ } }

/** "my ISP is Rogers" kept the usual way (said.ts): the name is noted as yours, when it is clearly one thing. */
export function noteYours(rel: string, name: string) {
  if (!/^\p{Lu}|^\d/u.test(name) || PERSON.test(rel) || !okName(name)) return;
  const book = load();
  const exact = E.named(book, name), r = E.resolve(book, name);
  const id = exact?.id ?? (r.state === 'new' && !r.blocked.length ? E.addEntity(book, name).id : undefined);
  if (!id) return;
  E.entity(book, id)!.note = `your ${relWord(rel)}`;
  save(book);
}

/** The facts kept about named people and things ("Mia lives in Ottawa", "Sam worked at Acme from 2019 to 2022"),
 *  with the name each is about, for an app's Memory screen (my-mind.ts). */
export function entityFacts(): { id: string; name: string; rel: string; o: string; at: number; when?: string }[] {
  const b = load();
  return b.facts.map(f => ({ id: f.id, name: E.entity(b, f.s)?.name ?? f.s, rel: f.rel, o: f.o, at: f.at, ...(f.when ? { when: f.when } : {}) }));
}
/** The facts about named people and things, for recall.ts: each with its words in the tense today gives it, and
 *  whether it held in a given year (true when it has no dates: said as holding now). */
export function recallFacts(now: Date): { name: string; rel: string; o: string; past: boolean; dated: boolean; text: string; inYear(y: number): boolean; nowHolds: boolean }[] {
  const b = load(), t = W.today(now);
  return b.facts.filter(f => !f.negated).map(f => {
    const i = f.interval;
    return {
      name: E.entity(b, f.s)?.name ?? f.s, rel: f.rel, o: f.o, dated: !!i, past: !!(i ? W.relation(i, t) === 'after' : f.when === 'before now'),
      text: line(b, f, now),
      inYear: (y: number) => !i ? f.when !== 'before now' : (!i.from || i.from <= `${y}-12-31`) && (!i.to || i.to >= `${y}-01-01`),
      nowHolds: i ? W.relation(i, t) === 'during' : f.when !== 'before now',
    };
  });
}
/** Takes one such fact away, or puts another value in its place; false when it is not kept. */
export function changeEntityFact(id: string, o: string | null): boolean {
  const b = load(), f = b.facts.find(x => x.id === id);
  if (!f) return false;
  if (o === null) b.facts = b.facts.filter(x => x.id !== id);
  else { f.o = o; f.at = Date.now(); }
  save(b);
  return true;
}
