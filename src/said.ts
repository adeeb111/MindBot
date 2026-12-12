/* What you tell MindBot about yourself and the people around you, kept as facts (contracts.ts: Item, known "said"):
     "my car is a Corolla"          you · car · Corolla
     "I live in Ottawa"             you · home · Ottawa
     "actually my colour is red"    the newer one replaces the older (the same subject and relation)
     "John manages Sarah"           John · manages · Sarah
     "Sarah is 29"                  Sarah · age · 29
     "John is Sarah's father"       John · father of · Sarah
   and asked back: "what car do I have", "where do I live", "who manages Sarah". Every fact is shown in Memory and
   can be removed; "forget my car" takes it away. Numbers, emails and passwords are never kept (thread.ts masked), and
   neither is anything about health, money owed or feelings said in passing: those are said back with care, not kept. */
import { read, store } from './memory';
import type { Item } from './contracts';
import { compose } from './compose';
import { path } from './rules';
import { onSpace } from './space';
import { migrated } from './developmental/migrate.ts';
import * as Kept from './developmental/paged-store.ts';

/* Where they are kept: the one paged store (developmental/paged-store.ts), once what was kept the old way has moved
   there (developmental/migrate.ts); until then the old key agent.said. Every write goes to both, so the old key still
   has the latest (up to its 500) for an older release, and nothing is missing while the move is under way. */
const legacy = (): Item[] => read<Item>('said');
const keep = (l: Item[]) => store('said', l.slice(-500));
/** At most this many facts about other people stay in memory for reasoning over them all (the newest); every fact
 *  about you stays. A question about one thing reads its own page, whatever the size. */
export const RESIDENT_FACTS = 4096;
let view: { epoch: string; l: Item[] } | null = null;
onSpace(() => { view = null; });
function build(): Item[] {
  const mine: Item[] = [];
  let others: Item[] = [];
  Kept.scan('said', x => {
    if (x.s === 'you') { mine.push(x); return; }
    others.push(x);
    if (others.length > RESIDENT_FACTS * 2) others = others.sort((a, b) => b.at - a.at).slice(0, RESIDENT_FACTS);
  });
  others = others.sort((a, b) => b.at - a.at).slice(0, RESIDENT_FACTS);
  return [...mine, ...others].sort((a, b) => a.at - b.at);
}
const all = (): Item[] => {
  if (!migrated()) return legacy();
  const e = Kept.epoch('said');
  if (!view || view.epoch !== e) view = { epoch: e, l: build() };
  return view.l;
};
/* after a write of our own: the view changed the same way, so it need not be read again */
const touched = (f: (l: Item[]) => Item[]) => { if (view) view = { epoch: Kept.epoch('said'), l: f(view.l) }; };
export const saidFacts = all;
export function forgetSaid(id: string) {
  const was = legacy().find(x => x.id === id);
  keep(legacy().filter(x => x.id !== id));
  Kept.remove('said', x => x.id === id, was);
  touched(l => l.filter(x => x.id !== id));
}

/* words for the same thing, so "internet provider" and "ISP" are one fact */
const SAME: Record<string, string> = {
  'internet provider': 'isp', 'internet company': 'isp', isp: 'isp', 'internet service provider': 'isp',
  colour: 'colour', color: 'colour', 'favourite colour': 'favourite colour', 'favorite color': 'favourite colour', 'favorite colour': 'favourite colour', 'favourite color': 'favourite colour', 'fav colour': 'favourite colour', 'fav color': 'favourite colour',
  'mobile': 'phone', 'cell': 'phone', 'cell phone': 'phone', 'mobile phone': 'phone',
  job: 'job', work: 'job', occupation: 'job', employer: 'employer', company: 'employer',
  home: 'home', city: 'home', town: 'home', hometown: 'from',
  boss: 'manager', manager: 'manager',
};
export const relOf = (w: string) => { const k = w.toLowerCase().replace(/\s+/g, ' ').trim(); return SAME[k] ?? k; };
const cap = (s: string) => s.replace(/^\p{Ll}/u, c => c.toUpperCase());
const clean = (s: string) => s.trim().replace(/^(?:a|an|the)\s+/i, '').replace(/[.!?,;:]+$/, '').trim();

/* never kept from a passing remark: health, money owed, secrets (said back, not stored) */
const PRIVATE = /\b(?:password|pin|passcode|ssn|social insurance|sin number|credit card|card number|bank account|account number|diagnos\w*|illness|disease|cancer|depress\w*|anxiety|medication|pills?|dose|therapy|pregnan\w*|debt|owe|salary|income|weight)\b/i;
/* people words: "my wife's name is X" goes through moves.ts, which asks before keeping someone */
const PERSON = /^(?:wife|husband|partner|girlfriend|boyfriend|sister|brother|son|daughter|mum|mom|mother|dad|father|boss|manager|friend|best friend|grandma|grandpa|grandmother|grandfather|uncle|aunt|cousin|kid|baby|colleague|coworker|neighbour|neighbor|dog|cat|pet)$/i;
const COLOURS = /^(?:red|orange|yellow|green|blue|purple|violet|pink|brown|black|white|grey|gray|silver|gold|navy|teal|maroon|beige)$/i;
const NAME = '\\p{Lu}[\\p{L}\'-]*(?:\\s+\\p{Lu}[\\p{L}\'-]*)?';
const VERB_REL: [RegExp, string][] = [
  [/^(?:manages|supervises|leads|is the manager of|is the boss of|is in charge of)$/i, 'manages'],
  [/^(?:reports to|works for|works under)$/i, 'reports to'],
  [/^(?:is married to)$/i, 'married to'],
];
/* "X is Y's father": the family words, and what the relation is called */
/* what is said of someone by name ("Anna's birthday"); not their name, nor a word for a person (that is a relation) */
const OF_PERSON = /^(?:birthday|job|employer|company|car|home|city|hometown|email|favou?rite\s+[a-z]+|nickname|team|role|title|school|address|hobby|dog|cat|pet)$/i;
/* jobs, so "Priya is a doctor" is kept for someone not met before (anyone else is kept once you told me of them) */
const JOBS = /^(?:doctor|nurse|teacher|lawyer|engineer|developer|programmer|designer|accountant|dentist|pharmacist|chef|cook|driver|pilot|student|professor|manager|scientist|writer|artist|architect|electrician|plumber|carpenter|mechanic|farmer|police officer|firefighter|soldier|cashier|lawyer|banker|consultant|analyst|researcher|therapist|surgeon|vet|veterinarian|journalist|photographer|musician|actor|actress|salesperson|realtor|librarian|paramedic|software engineer|software developer|web developer|data scientist|civil engineer|project manager)$/i;
const FAMILY = /^(father|dad|mother|mum|mom|son|daughter|brother|sister|wife|husband|manager|boss|grandfather|grandmother|uncle|aunt|friend)$/i;

/** A fact you stated, or null. `fix`: it corrects one said before ("actually", "no wait"). */
export function tellOf(text: string): { s: string; rel: string; o: string; fix: boolean; neg?: boolean } | null {
  let t = text.trim().replace(/[\u2019`]/g, '\'');
  const fix = /^(?:actually|no wait|wait|correction|sorry|oops|no)\b[,!.\s]*/i.test(t);
  t = t.replace(/^(?:actually|no wait|wait|correction|sorry|oops|no|well|so|ok|okay|btw|by the way|fyi|just so you know)\b[,!.\s]*/i, '').replace(/^(?:please\s+)?(?:remember|note|keep in mind)(?:\s+that)?\s+/i, '');
  if (/\?\s*$/.test(t) || PRIVATE.test(t)) return null;
  let m: RegExpExecArray | null;
  /* about you */
  if ((m = /^my\s+((?:fav(?:ou?rite)?\s+)?[a-z]+(?:\s+[a-z]+)?)\s+is\s+(?:called\s+|named\s+)?(.{1,60})$/i.exec(t)) && !/\bname$/i.test(m[1])) {
    const thing = m[1].replace(/^fav\b/i, 'favourite').replace(/^favorite\b/i, 'favourite');
    if (PERSON.test(thing)) return null;
    const v = clean(m[2]);
    if (!/^\p{Lu}/u.test(v) && !/^favourite/i.test(thing) && !COLOURS.test(v)) return thing === 'age' ? moreTold(t, fix) : null;
    if (COLOURS.test(v) && !/colou?r$/i.test(thing)) return { s: 'you', rel: `${relOf(thing)} colour`, o: v.toLowerCase(), fix };
    return { s: 'you', rel: relOf(thing), o: v, fix };
  }
  if ((m = /^i\s+(?:drive|have)\s+(?:a|an)\s+(.{1,40})$/i.exec(t)) && /^(?:drive)/i.test(t.split(/\s+/)[1])) return { s: 'you', rel: 'car', o: clean(m[1]), fix };
  if ((m = /^i\s+(?:now\s+|still\s+)?live\s+in\s+(.{1,60})$/i.exec(t))) return { s: 'you', rel: 'home', o: cap(clean(m[1])), fix };
  if ((m = /^i(?:'m|m| am)\s+from\s+(.{1,60})$/i.exec(t))) return { s: 'you', rel: 'from', o: cap(clean(m[1])), fix };
  if ((m = /^i\s+work\s+(?:at|for)\s+(.{1,60})$/i.exec(t))) return { s: 'you', rel: 'employer', o: clean(m[1]), fix };
  if ((m = /^i(?:'m|m| am)\s+(?:a|an)\s+([a-z]+(?:\s+[a-z]+)?)$/i.exec(t)) && !/\b(?:bit|little|lot)\b/i.test(m[1])) return { s: 'you', rel: 'job', o: clean(m[1]), fix };
  if ((m = /^i\s+(?:prefer|like|want)\s+(short|shorter|long|longer|brief|detailed)\s+(?:answers|replies)$/i.exec(t)) || (m = /^(?:keep|make)\s+(?:your\s+)?(?:answers|replies)\s+(short|brief|long|detailed)(?:\s+please)?$/i.exec(t))) return { s: 'you', rel: 'prefers', o: `${/short|brief/i.test(m[1]) ? 'short' : 'detailed'} answers`, fix };
  /* no longer, or not: "Sarah no longer manages David", "John doesn't manage David" (a known no) */
  const negx = new RegExp(`^(${NAME})\\s+(?:no\\s+longer|doesn'?t|does\\s+not|never|stopped)\\s+(manag(?:e|es|ing)|supervis(?:e|es|ing)|lead(?:s|ing)?|report(?:s|ing)?\\s+to|work(?:s|ing)?\\s+for)\\s+(${NAME})$`, 'u');
  if ((m = negx.exec(t))) return { s: m[1], rel: /^report|^work/i.test(m[2]) ? 'reports to' : 'manages', o: m[3], fix, neg: true };
  /* about people: "John manages Sarah", "Sarah reports to John", "John is Sarah's father", "Sarah is 29" */
  const rx = new RegExp(`^(${NAME})\\s+(manages|supervises|leads|is the manager of|is the boss of|is in charge of|reports to|works for|works under|is married to)\\s+(${NAME})$`, 'u');
  if ((m = rx.exec(t))) return { s: m[1], rel: VERB_REL.find(([r]) => r.test(m![2]))![1], o: m[3], fix };
  /* parts and links, for things as well as people: "Router A is part of Rack B", "Router A connects to Router B" */
  const THING = '\\p{Lu}[\\p{L}\\p{N}\'-]*(?:\\s+[\\p{Lu}\\p{N}][\\p{L}\\p{N}\'-]*)?';
  if ((m = new RegExp(`^(${THING})\\s+is\\s+(?:a\\s+)?part\\s+of\\s+(${THING})$`, 'u').exec(t))) return { s: m[1], rel: 'part of', o: m[2], fix };
  if ((m = new RegExp(`^(${THING})\\s+(?:connects|is\\s+connected|links)\\s+to\\s+(${THING})$`, 'u').exec(t))) return { s: m[1], rel: 'connects to', o: m[2], fix };
  const fam = new RegExp(`^(${NAME})\\s+is\\s+(${NAME})'s\\s+([a-z]+)$`, 'u');
  if ((m = fam.exec(t)) && FAMILY.test(m[3])) return { s: m[1], rel: `${m[3].toLowerCase().replace(/^(?:dad)$/, 'father').replace(/^(?:mum|mom)$/, 'mother').replace(/^boss$/, 'manager')} of`, o: m[2], fix };
  const age = new RegExp(`^(${NAME})\\s+is\\s+(\\d{1,3})(?:\\s+years?\\s+old)?$`, 'u');
  if ((m = age.exec(t)) && Number(m[2]) < 130) return { s: m[1], rel: 'age', o: m[2], fix };
  /* (the rest in their own function, compiled only when tried) */
  return moreTold(t, fix);
}

/** What tellOf reads past the first patterns: a move, your age, who is older, someone's job or something of theirs. */
function moreTold(t: string, fix: boolean): { s: string; rel: string; o: string; fix: boolean; neg?: boolean } | null {
  let m: RegExpExecArray | null;
  /* a move replaces where you live: "I moved to Toronto", "we just moved to Calgary" */
  if (/moved|relocated/i.test(t) && (m = /^(?:i|we)(?:'ve|\s+have)?\s+(?:just\s+|recently\s+)?(?:moved|relocated)\s+to\s+(\p{Lu}.{0,59})$/iu.exec(t))) return { s: 'you', rel: 'home', o: cap(clean(m[1])), fix: true };
  /* your age: "I'm 36", "I am 36 years old", "my age is 36", "I just turned 36" (a new one replaces the old) */
  if (/\d/.test(t) && (m = /^(?:i(?:'m|m| am)(?:\s+now)?|my\s+age\s+is|i(?:\s+just)?\s+turned)\s+(\d{1,3})(?:\s+years?(?:\s+old)?|\s+yrs?(?:\s+old)?)?(?:\s+now)?$/i.exec(t)) && Number(m[1]) > 0 && Number(m[1]) < 130) return { s: 'you', rel: 'age', o: m[1], fix: true };
  /* who is older or taller than whom: kept one way round ("Kim is younger than Sam" is Sam · older than · Kim) */
  if (t.includes(' than ') && (m = new RegExp(`^(${NAME})\\s+is\\s+(?:a\\s+(?:bit|little|lot)\\s+|much\\s+)?(older|younger|taller|shorter)\\s+than\\s+(${NAME})$`, 'u').exec(t))) {
    const w = m[2].toLowerCase(), up = w === 'older' || w === 'taller';
    return { s: up ? m[1] : m[3], rel: `${w === 'younger' ? 'older' : w === 'shorter' ? 'taller' : w} than`, o: up ? m[3] : m[1], fix };
  }
  /* what someone does: "Priya is a doctor" (where they live or work, with dates: entity-talk.ts) */
  if ((t.includes(' is a ') || t.includes(' is an ')) && (m = new RegExp(`^(${NAME})\\s+is\\s+(?:a|an)\\s+([a-z]+(?:\\s+[a-z]+)?)$`, 'u').exec(t)) && !/^(?:my|your|our|he|she|they|it|this|that|there)$/i.test(m[1]) && !/\b(?:bit|little|lot|good|great|bad|nice|real|total|big)\b/i.test(m[2]) && (knownPerson(m[1]) || JOBS.test(m[2]))) return { s: m[1], rel: 'job', o: clean(m[2]), fix: true };
  /* something of someone's: "Anna's birthday is March 3", "Omar's job is nurse" (one value each; "my dog's name is
     Rex" is about someone of yours, asked first by moves.ts) */
  if (t.includes("'s ") && (m = new RegExp(`^(${NAME})'s\\s+([a-z]+(?:\\s+[a-z]+)?)\\s+is\\s+(.{1,60})$`, 'u').exec(t)) && OF_PERSON.test(m[2]) && !/^(?:my|your|our|his|her|their|the|this|that)$/i.test(m[1])) return { s: m[1], rel: relOf(m[2]), o: clean(m[3]), fix };
  return null;
}

/** "my password is ...", "my PIN is ...": never kept, and said plainly. */
export const secretSaid = (text: string) => /\bmy\s+(?:\w+\s+)?(?:password|passcode|pin|pin number|card number|credit card(?: number)?|bank account(?: number)?|account number|ssn|social insurance number|sin)\s+(?:is|=|:)/i.test(text);
export const SECRET = 'I don\'t keep passwords, PINs or card numbers, even when you tell me. A password manager is the safe place for them.';

/** Keeps a fact you stated; a newer one for the same subject and relation replaces the older (one value each, except
 *  people relations, where Sarah can manage two people). */
export function tell(f: { s: string; rel: string; o: string; neg?: boolean }, said: string): Item {
  /* a no replaces the yes it contradicts (and the other way round); everything reasoned from it changes with it,
     because conclusions are worked out from the facts each time they are asked, never stored (reason.ts) */
  const many = f.s !== 'you' && ['manages', 'part of', 'connects to', 'older than', 'taller than'].includes(f.rel);
  /* "Kim is older than Sam" takes back "Sam is older than Kim" */
  if (/^(?:older|taller) than$/.test(f.rel)) {
    const back = (x: Item) => x.rel === f.rel && x.s.toLowerCase() === f.o.toLowerCase() && x.o.toLowerCase() === f.s.toLowerCase();
    keep(legacy().filter(x => !back(x)));
    Kept.remove('said', back, { s: f.o, rel: f.rel });
    touched(l => l.filter(x => !back(x)));
  }
  const item: Item = { id: `said-${Date.now()}-${Math.round(Math.random() * 1e6)}`, s: f.s, rel: f.rel, o: f.o, known: 'said', source: { from: 'you', said: said.slice(0, 200), at: Date.now() }, at: Date.now(), confidence: 1, ...(f.neg ? { negated: true } : {}) };
  const same = (x: Item) => x.s.toLowerCase() === f.s.toLowerCase() && x.rel === f.rel && (f.neg || !many || x.o.toLowerCase() === f.o.toLowerCase()) && (!f.neg || x.o.toLowerCase() === f.o.toLowerCase());
  keep([...legacy().filter(x => !same(x)), item]);
  /* (the facts it replaces are in the same page: one subject, one relation) */
  Kept.put('said', [item], same);
  touched(l => [...l.filter(x => !same(x)), item]);
  return item;
}

/** A comparison that the ones you told me before already turn round ("Lee is older than Sam" after "Sam is older than
 *  Kim" and "Kim is older than Lee"): what it clashes with, said, or null. The direct reverse is a correction. */
export function clashOf(f: { s: string; rel: string; o: string }): string | null {
  if (!/^(?:older|taller) than$/.test(f.rel)) return null;
  const links = all().filter(x => x.rel === f.rel && !x.negated).map(x => [x.s, x.o] as [string, string]);
  const p = path(links, f.o, f.s);
  if (!p || p.length < 3) return null;
  return `That doesn't fit what you told me before: ${p.slice(0, -1).map((x, k) => `${x} is ${f.rel} ${p[k + 1]}`).join(', and ')}. Which is right? Say "forget that \u2026" about the wrong one first.`;
}

/** "forget my car", "forget that John manages Sarah": how many facts went; 0 when it names a fact none of which was
 *  kept; null when it is not about a fact you stated. */
export function forgetOf(text: string): number | null {
  const m = /^\s*(?:please\s+)?forget\s+(?:that\s+)?(.+?)\s*[.!]?$/i.exec(text);
  if (!m) return null;
  const f = tellOf(m[1]);
  let hit: (x: Item) => boolean, where: { s: string; rel: string }, sure = !!f;
  if (f) { hit = x => x.s.toLowerCase() === f.s.toLowerCase() && x.rel === f.rel && x.o.toLowerCase() === f.o.toLowerCase(); where = f; }
  else {
    const my = /^(?:my|about my)\s+(.+)$/i.exec(m[1]);
    /* "forget where I live", "forget what I do for work": the question's own thing */
    const asked = askOf(m[1].replace(/^where\s+i\s+(live|work|come\s+from)$/i, 'where do i $1').replace(/^where\s+i(?:'m|\s+am)\s+from$/i, 'where am i from').replace(/^how\s+old\s+i\s+am$/i, 'how old am i').replace(/^what\s+i\s+drive$/i, 'what do i drive'));
    const theirs = new RegExp(`^(${NAME})'s\\s+([a-z]+(?:\\s+[a-z]+)?)$`, 'u').exec(m[1]);
    if (!my && !asked && !(theirs && OF_PERSON.test(theirs[2]))) return null;
    const s0 = asked ? asked.s : theirs && !my ? theirs[1] : 'you';
    const rel = asked ? asked.rel : theirs && !my ? relOf(theirs[2]) : relOf(my![1].replace(/^fav(?:ou?rite)?\b/i, 'favourite'));
    hit = x => x.s.toLowerCase() === s0.toLowerCase() && (x.rel === rel || x.rel.startsWith(`${rel} `));
    where = { s: s0, rel };
    sure = !my;
  }
  /* forgotten from both: the one store and the old key */
  const before = legacy(), left = before.filter(x => !hit(x));
  if (left.length !== before.length) keep(left);
  /* a fact kept from a note ("remember my sister is Rima") goes with its note, or the note would say it again */
  const kept = Kept.find('said', where.s, where.rel).filter(hit);
  const notes = new Set(kept.filter(x => x.id.startsWith('said-life:')).map(x => x.id.slice('said-life:'.length)));
  if (notes.size) store('life', read<{ q: string }>('life').filter(c => !notes.has(c.q)));
  Kept.remove('said', hit, where);
  touched(l => l.filter(x => !hit(x)));
  const gone = Math.max(kept.length, before.length - left.length);
  /* (0: it was a fact of yours to forget, and none was kept; null: not one, as "forget my files" is not) */
  return gone || (sure ? 0 : null);
}

/** What a question asks about you, from what you said: { rel } of "you", or null when it isn't one. */
export function askOf(text: string): { s: string; rel: string } | null {
  const t = text.trim().replace(/[\u2019`]/g, '\'').replace(/\?+\s*$/, '').trimEnd().replace(/^(?:so|and|ok|okay|hey|um+)\b[,\s]*/i, '');
  let m: RegExpExecArray | null;
  if (/^(?:what|which)\s+car\s+do\s+i\s+(?:have|drive|own)|^what\s+do\s+i\s+drive$/i.test(t)) return { s: 'you', rel: 'car' };
  if ((m = /^what\s+(colou?r|year|make|model|size|brand|kind|type)\s+is\s+my\s+([a-z]+)(?:\s+again)?$/i.exec(t))) return { s: 'you', rel: `${relOf(m[2])} ${relOf(m[1])}` };
  if (/^how\s+old\s+am\s+i|^what(?:'s|\s+is)\s+my\s+age/i.test(t)) return { s: 'you', rel: 'age' };
  if (/^when\s+(?:is|was)\s+my\s+birthday|^when\s+was\s+i\s+born/i.test(t)) return { s: 'you', rel: 'birthday' };
  if (/^what(?:'s|\s+is)\s+my\s+(?:phone|mobile|cell)(?:\s+number)?/i.test(t)) return { s: 'you', rel: 'phone' };
  if (/^where\s+do\s+i\s+live|^where(?:'s| is)\s+my\s+home|^what\s+city\s+do\s+i\s+live\s+in/i.test(t)) return { s: 'you', rel: 'home' };
  if (/^where\s+am\s+i\s+from|^where\s+(?:do|did)\s+i\s+come\s+from/i.test(t)) return { s: 'you', rel: 'from' };
  if (/^where\s+do\s+i\s+work|^who\s+do\s+i\s+work\s+for/i.test(t)) return { s: 'you', rel: 'employer' };
  if (/^what(?:'s| is)?\s+(?:do\s+i\s+do\s+for\s+(?:a\s+)?(?:living|work)|my\s+job)$/i.test(t)) return { s: 'you', rel: 'job' };
  if ((m = /^(?:what|who)(?:'s|s|\s+is|\s+was)\s+my\s+((?:fav(?:ou?rite)?\s+)?[a-z]+(?:\s+[a-z]+){0,2}?)(?:\s+again)?$/i.exec(t)) && !/\bname$/i.test(m[1]) && !PERSON.test(m[1]) && !PERSON.test(m[1].replace(/\s+called$/i, ''))) return { s: 'you', rel: relOf(m[1].replace(/^fav\b/i, 'favourite').replace(/^favorite\b/i, 'favourite')) };
  /* someone of yours ("who is my sister", "what's my sister's name"): only when you told me who, as a fact kept
     (a note "remember my sister is Rima" keeps one: developmental/migrate.ts); otherwise the notes answer it */
  if ((m = /^(?:who(?:'s|s|\s+is)\s+my\s+([a-z]+(?:\s+friend)?)|what(?:'s|s|\s+is)\s+my\s+([a-z]+(?:\s+friend)?)(?:'s\s+name|\s+called)|what\s+is\s+my\s+([a-z]+(?:\s+friend)?)\s+called)(?:\s+again)?$/i.exec(t))) {
    const rel = (m[1] ?? m[2] ?? m[3]).toLowerCase().replace(/^(?:mum|mom)$/, 'mother').replace(/^dad$/, 'father').replace(/^boss$/, 'manager');
    if (PERSON.test(rel) && factsOf('you', rel).some(x => !x.negated)) return { s: 'you', rel };
  }
  /* where someone lives or works, what they do: only for someone you told me about */
  if (/^(?:where does|what does|is) /i.test(t) && (m = new RegExp(`^where\\s+does\\s+(${NAME})\\s+(live|work)$|^what\\s+does\\s+(${NAME})\\s+do(?:\\s+for\\s+(?:a\\s+)?(?:living|work))?$|^is\\s+(${NAME})\\s+(?:a|an)\\s+[a-z]+(?:\\s+[a-z]+)?$`, 'u').exec(t))) {
    const who = m[1] ?? m[3] ?? m[4], rel = m[2] ? (/live/i.test(m[2]) ? 'home' : 'employer') : 'job';
    if (factsOf(who, rel).length || knownPerson(who)) return { s: who, rel };
  }
  /* something of someone's you told me ("when is Anna's birthday", "what is Omar's job"): only when it was kept, so
     a question about a company in your files ("what is Acme's address?") still goes to the files */
  if ((m = new RegExp(`^(?:what|when|where|who)(?:'s|s|\\s+is|\\s+was)\\s+(${NAME})'s\\s+([a-z]+(?:\\s+[a-z]+)?)(?:\\s+again)?$`, 'u').exec(t)) && OF_PERSON.test(m[2])) {
    const rel = relOf(m[2]);
    if (factsOf(m[1], rel).length || knownPerson(m[1])) return { s: m[1], rel };
  }
  return null;
}

/** A question about someone of yours by what they are to you ("how old is my sister?"), with their name in its place
 *  ("how old is Anna?"), when you told me who they are; else null. "Who is my sister" itself is askOf's. */
export function namedOf(text: string): string | null {
  let changed = false;
  const out = text.replace(/\bmy\s+([a-z]+(?:\s+friend)?)\b(?!\s+(?:is|was)\s+(?:called|named)\b)/gi, (all, w: string) => {
    const rel = w.toLowerCase().replace(/^(?:mum|mom)$/, 'mother').replace(/^dad$/, 'father').replace(/^boss$/, 'manager');
    if (!PERSON.test(rel)) return all;
    const f = factsOf('you', rel).filter(x => !x.negated).at(-1);
    if (!f || !/^\p{Lu}/u.test(f.o)) return all;
    changed = true;
    return f.o;
  });
  return changed ? out : null;
}

/** Everything you told me about you and your people, forgotten (the facts, from the paged store and the old key).
 *  How many went. */
export function forgetAllSaid(): number {
  const n = Math.max(legacy().length, saidFacts().length);
  keep([]);
  Kept.remove('said', () => true);
  view = null;
  return n;
}

/** Someone you told me about: a fact with them in it, or one of your people by that name. */
export const knownPerson = (name: string) => { const n = name.toLowerCase(); return all().some(x => x.s.toLowerCase() === n || (x.s === 'you' && PERSON.test(x.rel) && x.o.toLowerCase() === n)); };

/** The facts of one subject and relation, oldest first (one page of the store read, however many are kept). */
export const factsOf = (s: string, rel: string) => (migrated() ? Kept.find('said', s, rel) : legacy()).filter(x => x.s.toLowerCase() === s.toLowerCase() && x.rel === rel).sort((a, b) => a.at - b.at);

/** The answer to a question about you from what you said (worded by compose.ts), or how to say it isn't known. */
export function answerAbout(q: { s: string; rel: string }): { text: string; found: boolean } {
  const f = factsOf(q.s, q.rel).at(-1);
  if (f) return { text: compose({ say: 'facts', facts: [{ s: q.s, rel: q.rel, o: f.o, neg: f.negated }] }), found: true };
  if (q.rel === 'birthday' && q.s === 'you') return { text: 'You haven\'t told me your birthday. Say "my birthday is \u2026" and I\'ll remember it.', found: false };
  if (/password|passcode|pin|card|account|ssn|sin\b/.test(q.rel)) return { text: SECRET, found: false };
  return { text: compose({ say: 'unknown', s: q.s, rel: q.rel }), found: false };
}

/** What a stated fact is said back as, when kept. */
export function keptLine(f: { s: string; rel: string; o: string; neg?: boolean }): string {
  if (f.neg) return `Got it: ${compose({ say: 'facts', facts: [f] }, 'full')} Anything I worked out from it before no longer holds.`;
  if (f.s === 'you' && f.rel === 'prefers') return `Got it: ${f.o} from now on.`;
  return `Got it${f.s === 'you' ? ', I\'ll remember that' : ''}. ${compose({ say: 'facts', facts: [f] }, 'full')}`;
}
