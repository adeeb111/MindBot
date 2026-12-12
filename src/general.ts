/* General knowledge: what MindBot knows before you tell it anything, from the education packages it comes with
   (education/*.json: capitals, planets, months, what CPU stands for...). Used only when nothing else answers a turn:
     "what is the capital of France?"   Paris is the capital of France. From MindBot's built-in knowledge: ...
     "is 9 a prime number?"             No. 9 is not a prime number. From MindBot's built-in knowledge: ...
     "what is the capital of Atlantis?" (nothing: the turn keeps its old reply)
   It answers only what a package settles (the V2 report is positive-support, or negative-support for a yes or no),
   and every answer names the package it came from. Files you added always come first: chat.ts asks here only when
   they had nothing.
   Light by design, because Ask is a side feature in every app: nothing is loaded when this module is imported. The
   first question that needs it reads the slim index (general-index.json: the facts a V2 mind holds once the packages
   pinned in education/manifest.json are installed, made at build time and checked against those digests), about
   1 MB in memory. Only when the index does not match the pins are the packages installed into a V2 mind, as before.
   After a quiet spell (idle.ts) it is let go and read again on the next question. Packages that teach only language
   lessons (no facts) are left out: they answer none of these questions. Nothing here ever throws into the host: a
   package that fails to load just means no general knowledge. */
import type { Atom } from './developmental/mir';
import type { MindBotV2, Fact as V2Fact } from './developmental/v2';
import { onIdle, touch } from './idle.ts';

/** A package's facts, by relation, for finding the missing part of a question; every answer is then checked
 *  against the package's report (`report` below: what the V2 mind reports for that fact). */
interface General { byRel: Map<string, Fact[]>; keys: Map<string, Fact[]>; titles: Map<string, { id: string; title: string; domain: string }> }
/** A fact as general knowledge keeps it: only what answers read. */
type Fact = Pick<V2Fact, 'id' | 'source' | 'atom' | 'negative'>;

/* the packages with facts, loaded only when first needed (esbuild bundles each, as with plain-words.json); used only
   when the slim index (general-index.json) does not match the pinned digests */
const FILES: Record<string, () => Promise<{ default: unknown }>> = {
  'foundations-common-sense': () => import('../education/foundations-common-sense.json', { with: { type: 'json' } }),
  'foundations-computing': () => import('../education/foundations-computing.json', { with: { type: 'json' } }),
  'foundations-documents': () => import('../education/foundations-documents.json', { with: { type: 'json' } }),
  'foundations-geography': () => import('../education/foundations-geography.json', { with: { type: 'json' } }),
  'foundations-logic': () => import('../education/foundations-logic.json', { with: { type: 'json' } }),
  'foundations-money': () => import('../education/foundations-money.json', { with: { type: 'json' } }),
  'foundations-maths': () => import('../education/foundations-maths.json', { with: { type: 'json' } }),
  'foundations-science': () => import('../education/foundations-science.json', { with: { type: 'json' } }),
  'foundations-time': () => import('../education/foundations-time.json', { with: { type: 'json' } }),
};

const keyOf = (a: Atom) => `${a.relation}\u0000${a.args.join('\u0000')}`;
let built: Promise<General | null> | undefined;
/** Whether the general mind has been asked for yet (it is never built at import time). */
export const generalBuilt = () => built !== undefined;
/** Lets the general mind go (tests; memory pressure; idle.ts after a quiet spell). The next question builds it again. */
export const dropGeneral = () => { built = undefined; kept = undefined; };
onIdle(dropGeneral);

/** The slim index: every fact the packages give, in the order a V2 mind holds them, one line each, with the digests
 *  of the packages it was made from. Written by `npm run education:general-index`; tests/general-index.test.ts
 *  checks that it is what installing the pinned packages into a V2 mind gives, report for report. */
export interface GeneralIndex { format: 'mindbot-general-index'; version: 1; digests: Record<string, string>; titles: [string, string, string, string][]; facts: string }
const FIELD = '\t', ARG = '|';
/* a fact's usual id, "<source>.<relation>-<args>", is left out of its line (an empty field) */
const usualId = (source: string, a: Atom) => `${source}.${[a.relation, ...a.args].join('-')}`;

/** The slim index made from a V2 mind with the packages installed (the generator and its test). */
export function indexOf(mind: MindBotV2, pkgs: { package: { id: string; title: string; domain: string } }[], digests: Record<string, string>): GeneralIndex {
  const lines: string[] = [], titles: GeneralIndex['titles'] = pkgs.map(p => [`package.${p.package.id}`, p.package.id, p.package.title, p.package.domain]);
  for (const f of mind.exportSnapshot().facts) {
    if (f.atom.relation.startsWith('package-')) continue;
    for (const x of [f.id, f.source, f.atom.relation, ...f.atom.args]) if (x.includes(FIELD) || x.includes(ARG) || x.includes('\n')) throw Error(`A fact the slim index cannot hold: ${f.id}`);
    let at = titles.findIndex(t => t[0] === f.source);
    if (at < 0) at = titles.push([f.source, f.source, f.source, '']) - 1;
    lines.push([String(at), f.negative ? '1' : '0', f.atom.relation, f.atom.args.join(ARG), f.id === usualId(f.source, f.atom) ? '' : f.id].join(FIELD));
  }
  return { format: 'mindbot-general-index', version: 1, digests, titles, facts: lines.join('\n') };
}

/** General knowledge from facts in the V2 mind's order (no copies: each fact object is shared by every index). */
function fromFacts(facts: Iterable<Fact>, titles: Map<string, { id: string; title: string; domain: string }>): General {
  const byRel = new Map<string, Fact[]>(), keys = new Map<string, Fact[]>();
  for (const f of facts) {
    if (f.atom.relation.startsWith('package-')) continue;
    const l = byRel.get(f.atom.relation);
    if (l) l.push(f); else byRel.set(f.atom.relation, [f]);
    const k = keyOf(f.atom), m = keys.get(k);
    if (m) m.push(f); else keys.set(k, [f]);
  }
  return { byRel, keys, titles };
}

/** The facts the slim index holds, in the V2 mind's order (its test). */
export function readIndex(ix: GeneralIndex): Fact[] {
  const facts: Fact[] = [];
  for (const line of ix.facts.split('\n')) {
    const [at, neg, relation, args, id] = line.split(FIELD);
    const source = ix.titles[Number(at)][0], atom = { relation, args: args === '' ? [] : args.split(ARG) };
    facts.push({ id: id || usualId(source, atom), source, negative: neg === '1', atom });
  }
  return facts;
}

/* the slim index, when it was made from exactly the pinned packages; null sends the build to the full V2 install */
async function slim(rows: { id: string; digest: string }[]): Promise<General | null> {
  const ix = (await import('./general-index.json', { with: { type: 'json' } })).default as unknown as GeneralIndex;
  if (ix.format !== 'mindbot-general-index' || ix.version !== 1) return null;
  if (Object.keys(ix.digests).length !== rows.length || rows.some(r => ix.digests[r.id] !== r.digest)) return null;
  return fromFacts(readIndex(ix), new Map(ix.titles.filter(t => t[3] !== '' || t[0] !== t[2]).map(([source, id, title, domain]) => [source, { id, title, domain }])));
}

/* the packages installed into one read-only V2 mind, as before the slim index (a digest that does not match) */
async function full(rows: { id: string; digest: string }[]): Promise<General> {
  const [{ MindBotV2 }, { installAll }] = await Promise.all([import('./developmental/v2.ts'), import('./developmental/package.ts')]);
  const pkgs = await Promise.all(rows.map(async r => ({ package: (await FILES[r.id]()).default as import('./developmental/package.ts').EducationPackage })));
  const pinned = new Map(rows.map(r => [r.id, r.digest]));
  /* memory only: the mind keeps its own state, and nothing is saved anywhere */
  const mind = new MindBotV2({ load: async () => null, save: async () => undefined });
  await mind.open();
  await installAll(mind, pkgs, p => ({ pinnedDigest: pinned.get(p.id) }));
  const titles = new Map(pkgs.map(p => [`package.${p.package.id}`, { id: p.package.id, title: p.package.title, domain: p.package.domain }]));
  /* (only the facts are kept: the mind itself is let go) */
  return fromFacts(mind.exportSnapshot().facts, titles);
}

/** The packages pinned in education/manifest.json that hold facts. */
export async function pinnedRows(): Promise<{ id: string; digest: string }[]> {
  const manifest = await import('../education/manifest.json', { with: { type: 'json' } });
  return (manifest.default as unknown as { packages: { id: string; digest: string; facts: number }[] }).packages.filter(p => p.facts > 0 && FILES[p.id]).map(p => ({ id: p.id, digest: p.digest }));
}

function general(): Promise<General | null> {
  touch();
  return built ??= (async () => {
    try {
      const rows = await pinnedRows();
      return await slim(rows).catch(() => null) ?? await full(rows);
    } catch { return null; }
  })();
}

// ---------------------------------------------------------------------------------------------- names and phrases

/** A name as the packages write it: "the United States" -> "united-states", "Washington DC" -> "washington-dc". */
export const slug = (s: string) => s.trim().toLowerCase().replace(/[\u2019']/g, '').replace(/^(?:a|an|the)\s+/, '').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '');
const SPECIAL: Record<string, string> = { dc: 'DC', uk: 'UK', usa: 'USA', nacl: 'NaCl' };
const SMALL = new Set(['of', 'and', 'the', 'in', 'on']);
/** A package's name for something, said in words; `cap` for names of places, months, days and planets. */
export function shown(id: string, cap = false): string {
  if (SPECIAL[id]) return SPECIAL[id];
  const words = id.split('-').map((w, i) => SPECIAL[w] ?? (cap && (i === 0 || !SMALL.has(w)) ? w.charAt(0).toUpperCase() + w.slice(1) : w));
  return words.join(' ');
}
const formula = (f: string) => SPECIAL[f] ?? f.toUpperCase();
const article = (w: string) => (/^[aeiou]/i.test(w) && !/^(?:uni|one|eu)/i.test(w) ? 'an' : 'a');
const NUMBER_KIND: Record<string, string> = { prime: 'prime number', odd: 'odd number', even: 'even number', 'perfect-number': 'perfect number' };
/** "a planet", "an odd number" */
export const kind = (c: string) => { const w = NUMBER_KIND[c] ?? shown(c); return `${article(w)} ${w}`; };
const upFirst = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** A name as the person typed it, with capitals for places, months and days when they typed none ("france" ->
 *  "France", "the united states" -> "the United States"). */
const asTyped = (typed: string, cap: boolean) => !cap || /\p{Lu}/u.test(typed) ? typed
  : typed.split(' ').map(w => (SMALL.has(w) ? w : upFirst(w))).join(' ');

/* which relations name places, months and days, so their names are written with capitals */
const CAP_DOMAINS = new Set(['geography', 'time']);

/** How a fact is said: the words for each relation, given each side as already shown. */
const SAY: Record<string, (a: string, b: string) => string> = {
  'capital-of': (a, b) => `${a} is the capital of ${b}`,
  'located-in': (a, b) => `${a} is in ${b}`,
  'part-of': (a, b) => `${a} is part of ${b}`,
  member: (a, b) => `${a} is ${b}`,
  subclass: (a, b) => `every ${a} is ${b}`,
  'days-in-month': (a, b) => `${a} has ${b} days`,
  'stands-for': (a, b) => `${a} stands for ${b}`,
  'chemical-symbol': (a, b) => `the chemical symbol for ${a} is ${b}`,
  'atomic-number': (a, b) => `the atomic number of ${a} is ${b}`,
  'chemical-formula': (a, b) => `the chemical formula of ${a} is ${b}`,
  'moon-count': (a, b) => `${a} has ${b} moon${b === '1' ? '' : 's'}`,
  'young-of': (a, b) => `a baby ${a} is called ${article(b)} ${b}`,
  'sound-of': (a, b) => `${article(a)} ${a} says ${b}`,
  opposite: (a, b) => `the opposite of ${a} is ${b}`,
  'next-month': (a, b) => `${b} comes after ${a}`,
  'previous-month': (a, b) => `${b} comes before ${a}`,
  'next-day': (a, b) => `${b} comes after ${a}`,
  'previous-day': (a, b) => `${b} comes before ${a}`,
  'default-port': (a, b) => `${a} uses port ${b} by default`,
  sides: (a, b) => `${article(a)} ${a} has ${b} sides`,
  'used-for': (a, b) => `${article(a)} ${a} is used for ${b}`,
  means: (a, b) => `${a} means ${b}`,
  borders: (a, b) => `${a} borders ${b}`,
  'lives-in': (a, b) => `${a === 'you' ? 'you live' : `${a} lives`} in ${b}`,
  'comes-from': (a, b) => `${a === 'you' ? 'you are' : `${a} is`} from ${b}`,
};
const NOT: Record<string, (a: string, b: string) => string> = {
  member: (a, b) => `${a} is not ${b}`,
  subclass: (a, b) => `${a} is not a kind of ${b.replace(/^an?\s+/, '')}`,
  'capital-of': (a, b) => `${a} is not the capital of ${b}`,
  'located-in': (a, b) => `${a} is not in ${b}`,
  borders: (a, b) => `${a} does not border ${b}`,
};

/** A fact in words, for answers and for the steps of a reasoned answer. `given` holds names as the person typed them. */
export function phrase(a: Atom, negative = false, cap = false, given: Record<string, string> = {}): string {
  const [x, y] = a.args;
  const side = (id: string, i: number) => (i === 0 && (a.relation === 'stands-for' || a.relation === 'default-port') && id.length <= 6 ? id.toUpperCase() : undefined) ?? given[id] ?? (a.relation === 'member' && i === 1 ? kind(id) : a.relation === 'subclass' && i === 1 ? kind(id)
    : a.relation === 'stands-for' && i === 0 ? id.toUpperCase() : a.relation === 'chemical-formula' && i === 1 ? formula(id)
      : a.relation === 'chemical-symbol' && i === 1 ? id : shown(id, cap || (a.relation === 'capital-of' || a.relation === 'located-in' || a.relation === 'borders' || a.relation === 'lives-in' || a.relation === 'comes-from')));
  const words = negative ? NOT[a.relation] : SAY[a.relation];
  if (!words) return `${side(x, 0)} ${negative ? 'is not' : 'is'} ${shown(a.relation)} ${y === undefined ? '' : side(y, 1)}`.trim();
  return words(side(x, 0), y === undefined ? '' : side(y, 1));
}

// ---------------------------------------------------------------------------------------------- the question reader

/* The wordings it reads, one row each: the relation, which side is asked for (0 or 1; none for a yes or no), and the
   sentence with {x} for the first side and {y} for the second. Nothing else is read: a question worded another way
   gets the old reply. */
interface Wording { rel: string | string[]; find?: 0 | 1; forms: string[]; symmetric?: boolean }
const WORDINGS: Wording[] = [
  { rel: 'capital-of', find: 0, forms: ['what is the capital(?: city)? of {y}', 'what is {y}s capital(?: city)?', 'which city is the capital of {y}', 'name the capital of {y}', 'capital of {y}'] },
  { rel: 'capital-of', forms: ['is {x} the capital(?: city)? of {y}'] },
  { rel: 'located-in', find: 1, forms: ['(?:which|what) continent is {x} (?:in|on)', 'on which continent is {x}', 'in which continent is {x}', 'where is {x}'] },
  { rel: 'located-in', forms: ['is {x} (?:located |found )?in {y}', 'is {x} a country in {y}'] },
  { rel: 'borders', symmetric: true, forms: ['does {x} (?:border|share a border with) {y}', 'is {x} next to {y}'] },
  { rel: 'days-in-month', find: 1, forms: ['how many days (?:are )?(?:there )?in {x}', 'how many days does {x} have', 'how long is {x}'] },
  { rel: 'stands-for', find: 1, forms: ['what does {x} stand for', 'what is {x} short for', 'what is the full form of {x}', 'what is {x} an abbreviation for'] },
  { rel: 'chemical-symbol', find: 1, forms: ['what is the (?:chemical )?symbol (?:for|of) {x}'] },
  { rel: 'atomic-number', find: 1, forms: ['what is the atomic number of {x}', 'what is {x}s atomic number'] },
  { rel: 'chemical-formula', find: 1, forms: ['what is the (?:chemical )?formula (?:for|of) {x}'] },
  { rel: 'moon-count', find: 1, forms: ['how many moons does {x} have', 'how many moons (?:are there )?(?:around|orbit) {x}'] },
  { rel: 'young-of', find: 1, forms: ['what is a baby {x} called', 'what do you call a baby {x}', 'what is (?:the young|a young) {x} called', 'what is the young of {x} called', 'what is a young {x}'] },
  { rel: 'sound-of', find: 1, forms: ['what (?:sound|noise) does {x} make', 'what does {x} say'] },
  { rel: 'opposite', find: 1, symmetric: true, forms: ['what is the opposite of {x}', 'what is the antonym of {x}'] },
  { rel: 'next-month', find: 1, forms: ['what month comes after {x}', 'what is the month after {x}', 'which month comes after {x}'] },
  { rel: 'previous-month', find: 1, forms: ['what month comes before {x}', 'what is the month before {x}', 'which month comes before {x}'] },
  { rel: 'next-day', find: 1, forms: ['what day comes after {x}', 'what is the day after {x}', 'which day comes after {x}'] },
  { rel: 'previous-day', find: 1, forms: ['what day comes before {x}', 'what is the day before {x}', 'which day comes before {x}'] },
  { rel: 'default-port', find: 1, forms: ['what port does {x} use', 'what is the (?:default )?port (?:for|of) {x}', 'which port does {x} use', 'what port is {x}'] },
  { rel: 'sides', find: 1, forms: ['how many sides does {x} have', 'how many sides (?:has|is there on) {x}'] },
  { rel: 'used-for', find: 1, forms: ['what is {x} used for', 'what do (?:you|we|people) use {x} for', 'what is {x} for'] },
  { rel: 'means', find: 1, forms: ['what does {x} mean', 'what is meant by {x}', 'what is the meaning of {x}', 'define {x}', 'explain {x}', 'what is (?:a|an) {x} on (?:a|an|my) [\\p{L} -]+'] },
  { rel: ['member', 'subclass'], forms: ['is {x} (?:a|an) {y}', 'is {x} {y}', 'are {x} {y}'] },
];
const SLOT = "[\\p{L}\\p{N}][\\p{L}\\p{N} .'\u2019-]{0,48}?";
const COMPILED = WORDINGS.map(w => ({ w, rx: w.forms.map(f => new RegExp(`^${f.replace('{x}', `(?<x>${SLOT})`).replace('{y}', `(?<y>${SLOT})`)}$`, 'iu')) }));

/** The question in a plain form: "What's the capital of France?" -> "what is the capital of france". */
function plainQuestion(text: string): string {
  return text.trim().replace(/[\u2019`]/g, '\'').replace(/[?!.]+\s*$/, '')
    .replace(/^(?:so|and|ok|okay|hey|um+|hmm+|please|quick question)\b[,\s]*/i, '')
    .replace(/^(?:(?:do|would)\s+you\s+know|can\s+you\s+tell\s+me|could\s+you\s+tell\s+me|tell\s+me|i\s+wonder)\s+/i, '')
    .replace(/\bwhat(?:'s|s)\b/gi, 'what is').replace(/\s+/g, ' ').replace(/(\p{L})'s\b/gu, '$1s').trim();
}

/** The forms a name may take in the packages: as written, singular, without "number". */
function names(s: string): string[] {
  const base = slug(s);
  const out = [base];
  if (/ies$/.test(base)) out.push(base.replace(/ies$/, 'y'));
  else if (/[^s]s$/.test(base)) out.push(base.slice(0, -1));
  const noNumber = base.replace(/-numbers?$/, '');
  if (noNumber !== base) out.push(noNumber);
  if (/-element$/.test(base) === false) out.push(`${base}-element`);
  return [...new Set(out.filter(Boolean))];
}

export interface GeneralAnswer { text: string; atom: Atom; negative: boolean; package: { id: string; title: string } }
/** What `kind` of question the person asked last, to read "and Japan?" after "what is the capital of France?". */
export interface Asked { rel: string; find: 0 | 1 }

function from(g: General, f: Fact) { return g.titles.get(f.source) ?? { id: f.source, title: f.source, domain: '' }; }
const credit = (title: string) => `From MindBot's built-in knowledge: ${title}.`;

/** The package's report on one fact: "positive-support", "negative-support", "conflicting" or "unknown". */
function report(g: General, a: Atom) {
  /* (a quick look first: most guesses at a name are in no package, and the full report reads every fact) */
  const same = g.keys.get(keyOf(a));
  if (!same) return { state: 'unknown', fact: undefined };
  /* what V2's report says of a fact: supported, denied or both, by the facts with the same atom, the first as evidence */
  const p = same.some(f => !f.negative), n = same.some(f => f.negative);
  return { state: p && n ? 'conflicting' : p ? 'positive-support' : 'negative-support', fact: same[0] };
}

/** A yes or no from the packages, or null when they don't settle it. */
function yesNo(g: General, rels: string[], xs: string[], ys: string[], typed: { x: string; y: string }, symmetric: boolean): GeneralAnswer | null {
  let no: GeneralAnswer | null = null;
  for (const rel of rels) for (const x of xs) for (const y of ys) {
    const tries: Atom[] = [{ relation: rel, args: [x, y] }, ...(symmetric ? [{ relation: rel, args: [y, x] }] : [])];
    for (const a of tries) {
      const r = report(g, a);
      if (!r.fact || (r.state !== 'positive-support' && r.state !== 'negative-support')) continue;
      const p = from(g, r.fact), cap = CAP_DOMAINS.has(p.domain);
      /* a name found only in another form ("whales" as "whale") is said in the package's form, not as typed */
      const said = (t: string, id: string) => slug(t) === id ? asTyped(t, cap) : rel === 'member' ? `${article(shown(id))} ${shown(id, cap)}` : shown(id, cap);
      const tx = said(rel === 'subclass' ? typed.x.replace(/^(?:a|an|the)\s+/i, '') : typed.x, x), ty = said(rel === 'subclass' ? typed.y.replace(/^(?:a|an|the)\s+/i, '') : typed.y, y);
      const given = { [a.args[0]]: a.args[0] === x ? tx : ty, ...(rel === 'member' || rel === 'subclass' ? {} : { [a.args[1]]: a.args[1] === y ? ty : tx }) };
      const answer = { atom: a, package: { id: p.id, title: p.title } };
      if (r.state === 'positive-support') return { ...answer, negative: false, text: `Yes. ${upFirst(phrase(a, false, cap, given))}. ${credit(p.title)}` };
      no ??= { ...answer, negative: true, text: `No. ${upFirst(phrase(a, true, cap, given))}. ${credit(p.title)}` };
    }
  }
  return no;
}

/** The missing side of a fact, when the packages give it. */
function find(g: General, rel: string, side: 0 | 1, givens: string[], typed: string, symmetric: boolean): GeneralAnswer | null {
  const facts = g.byRel.get(rel) ?? [];
  for (const given of givens) {
    const hits: { a: Atom; f: Fact }[] = [];
    for (const f of facts) {
      if (f.negative) continue;
      if (f.atom.args[1 - side] === given) hits.push({ a: f.atom, f });
      else if (symmetric && f.atom.args[side] === given) hits.push({ a: { relation: rel, args: [...f.atom.args].reverse() }, f });
    }
    /* each answer must be one the package reports as supported, and not disputed */
    const sure = hits.filter(h => report(g, h.f.atom).state === 'positive-support').slice(0, 3);
    if (!sure.length) continue;
    const p = from(g, sure[0].f), cap = CAP_DOMAINS.has(p.domain);
    const name = slug(typed) === given ? asTyped(typed.replace(/^(?:a|an)\s+/i, ''), cap) : undefined;
    const text = sure.map(h => phrase(h.a, false, cap, name === undefined ? {} : { [given]: name })).join('; ');
    let extra = '';
    if (rel === 'days-in-month') { const leap = (g.byRel.get('days-in-month-leap-year') ?? []).find(f => !f.negative && f.atom.args[0] === given); if (leap) extra = ` (${leap.atom.args[1]} in a leap year)`; }
    return { atom: sure[0].a, negative: false, package: { id: p.id, title: p.title }, text: `${upFirst(text)}${extra}. ${credit(p.title)}` };
  }
  return null;
}

/* "what is the largest planet?": a relation that names its one answer ("largest-planet(jupiter)") */
const SUPERLATIVE = /^(?:what|which)\s+(?:is|was)\s+the\s+((?:largest|biggest|smallest|highest|tallest|longest|deepest|hottest|closest|nearest|farthest|furthest|coldest|first|last|shortest)\b.{0,60})$/i;
const SAME_WORD: Record<string, string> = { biggest: 'largest', nearest: 'closest', furthest: 'farthest', tallest: 'highest' };
function superlative(g: General, q: string): GeneralAnswer | null {
  const m = SUPERLATIVE.exec(q);
  if (!m) return null;
  const want = slug(m[1]).replace(/^[a-z]+/, w => SAME_WORD[w] ?? w);
  const rels = [...g.byRel.keys()].filter(r => (g.byRel.get(r)![0].atom.args.length === 1) && (r === want || r.startsWith(`${want}-`)));
  if (rels.length !== 1) return null;
  const f = g.byRel.get(rels[0])!.filter(x => !x.negative && report(g, x.atom).state === 'positive-support');
  if (f.length !== 1) return null;
  const p = from(g, f[0]);
  return { atom: f[0].atom, negative: false, package: { id: p.id, title: p.title }, text: `The ${shown(rels[0])} is ${shown(f[0].atom.args[0], true)}. ${credit(p.title)}` };
}

/** An answer from the packages, or null (never throws). `asked` is the kind of question answered before, so a
 *  follow-up such as "and Japan?" or "what about Spain?" is read as the same question about something else. */
export async function askGeneral(text: string, asked?: Asked | null): Promise<(GeneralAnswer & { asked?: Asked }) | null> {
  try {
    /* a question is short: a long text is never read here (and every pattern below stays cheap on 200 characters) */
    const head = text.trim();
    if (head.length > 200) return null;
    const more = asked ? /^\s*(?:and|what about|how about|and what about)\s+(?:for\s+)?([\p{L}\p{N}][\p{L}\p{N} .'\u2019-]{0,44}?)[\s?!.]*$/iu.exec(head) : null;
    const q = plainQuestion(head);
    if (!q || q.split(' ').length > 14) return null;
    /* only questions: a statement is never answered from a package */
    if (!more && !/^(?:what|which|who|where|how|is|are|does|do|name|capital|on|in|define|explain)\b/i.test(q)) return null;
    const g = await general();
    if (!g) return null;
    if (more && asked) { const x = more[1]; const r = find(g, asked.rel, asked.find, names(x), x, asked.rel === 'opposite'); return r && { ...r, asked }; }
    const sup = superlative(g, q);
    if (sup) return sup;
    for (const { w, rx } of COMPILED) for (const r of rx) {
      const m = r.exec(q);
      if (!m?.groups) continue;
      const rels = Array.isArray(w.rel) ? w.rel : [w.rel];
      const x = m.groups.x?.trim(), y = m.groups.y?.trim();
      if (w.find === undefined) {
        if (!x || !y) continue;
        const hit = yesNo(g, rels, names(x), names(y), { x, y }, !!w.symmetric);
        if (hit) return hit;
        continue;
      }
      const given = w.find === 0 ? y : x;
      if (!given) continue;
      const hit = find(g, rels[0], w.find, names(given), given, !!w.symmetric);
      if (hit) return { ...hit, asked: { rel: rels[0], find: w.find } };
    }
    return null;
  } catch { return null; }
}

/* the relations the generic reasoning in reason.ts works on */
const BACKGROUND = ['located-in', 'capital-of', 'part-of', 'member', 'subclass'];
/** The packages' facts for reasoning (reason.ts reasonGeneric): undisputed ones, and the denials (negative), with where
 *  each came from.
 *  Builds the general mind on first use; empty when it can't. */
export type Background = { atom: Atom; from: string; cap: boolean; negative?: boolean }[];
let kept: { of: General; facts: Background } | undefined;
export async function background(): Promise<Background> {
  try {
    const g = await general();
    if (!g) return [];
    if (kept?.of === g) return kept.facts;
    const out: Background = [];
    for (const rel of BACKGROUND) {
      const facts = g.byRel.get(rel) ?? [];
      const denied = new Set(facts.filter(f => f.negative).map(f => f.atom.args.join('\u0000')));
      for (const f of facts) {
        const p = from(g, f);
        /* a fact a package also denies is left out; a denial is kept as one, to block what would contradict it */
        if (f.negative) out.push({ atom: f.atom, from: p.title, cap: CAP_DOMAINS.has(p.domain), negative: true });
        else if (!denied.has(f.atom.args.join('\u0000'))) out.push({ atom: f.atom, from: p.title, cap: CAP_DOMAINS.has(p.domain) });
      }
    }
    kept = { of: g, facts: out };
    return out;
  } catch { return []; }
}
