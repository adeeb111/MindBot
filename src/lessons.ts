/* Lessons: anything you teach MindBot in plain sentences, about any subject, read by the grammar of the sentence and
   never by its subject. Nothing here knows what a Zeron, a router or a penguin is.

     "Every Zeron requires a blue crystal to operate."   a rule: whatever is a Zeron requires a blue crystal (to operate)
     "Alpha is a Zeron."                                  a fact: Alpha is one of the kind
     "Penguins cannot fly."                               a rule said in the negative: it overrides "birds can fly"
     "Not all glimmers glow at night."                    a limit: no "all", and for one glimmer, "I can't tell"
     "A damaged crystal causes overheating."              a cause, followed forwards ("what happens if") and back ("why")
     "If the pump rattles, tighten the bolts."            what to do when
     "To reset a Quill, hold the dial, then ..."          how to do something, step by step
     "I prefer green tea over black tea."                 a preference

   Facts and rules become MIR atoms and rules (developmental/mir.ts, reasoning.ts): `deduce` derives what follows, with
   a proof, and a rule's own negation is its exception, so the particular beats the general (Pip the penguin can't fly,
   though birds can). Every answer says how it is known: told, worked out (and from which sentences), possible (a chain
   no one confirmed), contradicted, or not known, and why not.

   Each thing kept holds the sentence it came from and when (provenance), can be corrected ("actually, ...") or
   forgotten ("forget that ..."), and a newer statement that contradicts an older one replaces it, saying so.

   Honest limit: the reading is English grammar (word order, -s endings, a short list of auxiliary and imperative words).
   It needs no word for any subject, but it is not yet a full parser, and other languages need their own reading. */
import { local } from './space';
import { deduce, type Rule, type Proof } from './developmental/reasoning';
import type { Atom } from './developmental/mir';

const KEY = 'lessons.v1';
const MAX = 400;

interface Told { said: string; at: number }
/** A fact (q "one": about one named thing) or a rule about a kind (q "all"), or a limit ("notall": not every one). */
export interface Claim extends Told {
  q: 'one' | 'all' | 'notall';
  s: string; ss: string;
  /** relation: "isa", "be" (a property), a verb's base form, with its modal ("can fly") */
  v: string;
  /** the verb as a base form, as said ("need", "run"); "" for "isa" and "be" */
  vl: string;
  o: string; os: string;
  why?: string; whys?: string;
  neg: boolean;
}
export interface Cause extends Told { c: string[]; cs: string; e: string[]; es: string }
export interface Advice extends Told { c: string[]; cs: string; a: string }
export interface Steps extends Told { g: string[]; gs: string; steps: string[] }
export interface Pref extends Told { a: string; b?: string; sign: 1 | -1 }
export interface Book { claims: Claim[]; causes: Cause[]; advice: Advice[]; steps: Steps[]; prefs: Pref[] }

const empty = (): Book => ({ claims: [], causes: [], advice: [], steps: [], prefs: [] });
export function book(): Book {
  try { const b = JSON.parse(local.getItem(KEY) ?? 'null') as Book | null; return b && Array.isArray(b.claims) ? { ...empty(), ...b } : empty(); } catch { return empty(); }
}
const save = (b: Book) => {
  for (const k of ['claims', 'causes', 'advice', 'steps', 'prefs'] as const) if (b[k].length > MAX) (b[k] as unknown[]).splice(0, b[k].length - MAX);
  local.setItem(KEY, JSON.stringify(b));
};
/** Whether anything was taught (chat.ts asks before loading this module's answers). */
export const anyLessons = () => /"(?:said)"/.test(local.getItem(KEY) ?? '');

// ---------------------------------------------------------------- words

const clean = (s: string) => s.replace(/[‘’`]/g, '\'').replace(/[“”]/g, '"').replace(/\s+/g, ' ').trim();
const toks = (s: string) => clean(s).replace(/[,;:!?"()]/g, ' ').replace(/\.(?=\s|$)/g, ' ').split(' ').filter(Boolean);
const DET = new Set(['a', 'an', 'the', 'some', 'any', 'every', 'all', 'each', 'no', 'this', 'that', 'these', 'those', 'its', 'their', 'his', 'her', 'my', 'your', 'our']);
const sing = (w: string) => w.length > 4 && /ies$/.test(w) ? `${w.slice(0, -3)}y` : w.length > 3 && /(?:ss|us|is|ous)$/.test(w) ? w : w.length > 4 && /(?:ches|shes|xes|sses)$/.test(w) ? w.slice(0, -2) : w.length > 2 && /[^s']s$/.test(w) ? w.slice(0, -1) : w;
const plural = (w: string) => w.length > 3 && /[^s']s$/.test(w) && !/(?:ss|us|is|ous)$/.test(w);
/** a noun phrase's key: lower case, no leading articles, the last word singular ("the blue Crystals" -> "blue crystal") */
function key(ws: string[]): string {
  const x = ws.map(w => w.toLowerCase().replace(/'s$/, '')).filter(Boolean);
  while (x.length && DET.has(x[0])) x.shift();
  if (x.length) x[x.length - 1] = sing(x[x.length - 1]);
  return x.join(' ');
}
const STOP = new Set('a an the is are was were be been am of to in on at for with by and or it its this that there what when whenever if why how do does did would could should will can may might must i you my your me we us they them he she his her their our happen happens happened happening now then so would get gets got any some please tell know about'.split(' '));
/* a word's stem, for matching a cause or a step said in other words ("overheats", "overheating" -> "overheat") */
const stem = (w: string) => { let x = w.toLowerCase().replace(/'s$/, ''); x = x.replace(/(?<=\w{3})(?:ing|ed|es|s|ly)$/, ''); return x.replace(/(?<=\w{3})e$/, ''); };
const stems = (s: string) => [...new Set(toks(s).map(w => w.toLowerCase()).filter(w => !STOP.has(w)).map(stem))];
const within = (need: string[], have: string[]) => need.length > 0 && need.every(x => have.includes(x));

const MODAL = new Set(['can', 'could', 'must', 'should', 'will', 'would', 'may', 'might', 'shall']);
const BE = new Set(['is', 'are', 'was', 'were', 'am', 'be']);
const NEG_AUX: Record<string, [string, string]> = {
  cannot: ['can', ''], "can't": ['can', ''], "couldn't": ['could', ''], "mustn't": ['must', ''], "shouldn't": ['should', ''], "won't": ['will', ''], "wouldn't": ['would', ''],
  "doesn't": ['', ''], "don't": ['', ''], "didn't": ['', ''], "isn't": ['', 'be'], "aren't": ['', 'be'], "wasn't": ['', 'be'], "weren't": ['', 'be'],
};
const SKIP = new Set(['also', 'only', 'always', 'usually', 'often', 'sometimes', 'really', 'still', 'generally', 'normally', 'typically', 'just']);
const IRREG: Record<string, string> = { has: 'have', had: 'have', does: 'do', did: 'do', goes: 'go', went: 'go', is: 'be', are: 'be', was: 'be', were: 'be', am: 'be', ran: 'run', made: 'make', took: 'take', got: 'get' };
/** a verb's base form: "requires" -> "require", "flies" -> "fly", "reaches" -> "reach" */
function lemma(w: string): string {
  const x = w.toLowerCase();
  if (IRREG[x]) return IRREG[x];
  if (/[^aeiou]ies$/.test(x)) return `${x.slice(0, -3)}y`;
  if (/(?:ches|shes|sses|xes|zes|oes)$/.test(x)) return x.slice(0, -2);
  if (/[^s]s$/.test(x) && x.length > 3) return x.slice(0, -1);
  return x;
}
/* words that mean the same relation: asked with one, told with the other */
const SAME: Record<string, string> = { need: 'require', requires: 'require', own: 'have', possess: 'have', contain: 'have', include: 'have', utilise: 'use', utilize: 'use', like: 'like', love: 'like' };
const relKey = (modal: string, base: string) => `${modal ? `${modal} ` : ''}${SAME[base] ?? base}`;
/* "can reach" and "reach" ask the same thing of what is known */
const bare = (v: string) => v.replace(/^(?:can|could|will|would|must|should|may|might|shall) /, '');
const relEq = (a: string, b: string) => bare(a.replace(/^!/, '')) === bare(b.replace(/^!/, ''));
const objEq = (have: string, asked: string) => {
  if (!asked) return true;
  if (!have) return false;
  const h = have.split(' ').map(stem), a = asked.split(' ').map(stem);
  return a.every(x => h.includes(x)) || h.every(x => a.includes(x));
};
/** the third person: "need" -> "needs", "fly" -> "flies", "have" -> "has" */
const third = (w: string) => w === 'have' ? 'has' : w === 'be' ? 'is' : w === 'do' ? 'does' : /(?:s|sh|ch|x|z|o)$/.test(w) ? `${w}es` : /[^aeiou]y$/.test(w) ? `${w.slice(0, -1)}ies` : `${w}s`;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** a sentence as said, to be quoted inside another: no full stop, no "actually", a lower-case start unless a name */
function quote(said: string): string {
  const s = clean(said).replace(/^(?:actually|no wait|wait|correction|sorry|oops|no)\b[,!.\s]*/i, '').replace(/[.!]+$/, '');
  return /^(?:I\b|\p{Lu}[\p{Ll}]*\s+\p{Lu}|\p{Lu}\S*\s+(?:is|was|has|can|cannot|can't|does|doesn't|will|must)\b)/u.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1);
}
const list = (xs: string[]) => xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`;

// ---------------------------------------------------------------- reading what is taught

const FIX = /^(?:actually|no wait|wait|correction|sorry|oops|no)\b[,!.\s]*/i;
const IMP = /^(?:check|do|restart|reboot|reset|call|use|try|replace|run|stop|start|turn|switch|ask|tell|look|investigate|contact|open|close|unplug|plug|update|wait|test|measure|clean|remove|add|send|save|write|verify|ensure|make|go|take|keep|avoid|don't|do not|never|always|tighten|loosen|press|hold|push|pull|lower|raise|move|cool|warm|charge|refill|fill|empty|drain|clear|flush|disconnect|connect|report|note|inspect|apply|set|change|swap|leave|get|put|let|you should|you must|you need to|please)\b/i;
const CAUSE_AFTER = /^(?:the (?:cause|reason) is|it'?s because(?: of)?|it is because(?: of)?|that'?s because(?: of)?|that is because(?: of)?|it'?s caused by|it is caused by|that means|it means|blame)\s+/i;

type Read = { claim: Claim } | { cause: Cause } | { advice: Advice } | { steps: Steps } | { pref: Pref };

function readOne(sentence: string, at: number): Read | null {
  const said = clean(sentence).replace(/[.!]+$/, '');
  const t = said.replace(FIX, '');
  if (!t || /\?\s*$/.test(t) || t.split(' ').length > 40) return null;
  let m: RegExpExecArray | null;
  /* a preference */
  if ((m = /^i\s+(?:prefer|like|love|enjoy)\s+(.+?)\s+(?:over|to|more than|better than|rather than|instead of)\s+(.+)$/i.exec(t)) ||
      (m = /^i(?:'d| would)\s+rather\s+(?:have\s+)?(.+?)\s+than\s+(.+)$/i.exec(t))) return { pref: { a: m[1].trim(), b: m[2].trim(), sign: 1, said, at } };
  if ((m = /^i\s+(?:really\s+)?(?:like|love|enjoy|prefer)\s+(.+)$/i.exec(t))) return { pref: { a: m[1].trim(), sign: 1, said, at } };
  if ((m = /^i\s+(?:don't|do not|really don't)\s+(?:like|enjoy|want)\s+(.+)$/i.exec(t)) || (m = /^i\s+(?:dislike|hate)\s+(.+)$/i.exec(t))) return { pref: { a: m[1].trim(), sign: -1, said, at } };
  /* how to do something: "To X, A, then B, then C" */
  if ((m = /^(?:to|in order to|how to)\s+(.+?)\s*[,:]\s*(.+)$/i.exec(t))) {
    const steps = m[2].split(/\s*(?:,|;)?\s*(?:and\s+)?(?:then|after that|next|finally|lastly|and finally)\s+|\s*;\s*|\.\s+/i).map(x => x.replace(/^(?:first|firstly|start by|begin by)\s+/i, '').replace(/[.,]+$/, '').trim()).filter(Boolean);
    if (steps.length >= 2) return { steps: { g: stems(m[1]), gs: m[1].trim(), steps, said, at } };
  }
  /* "if this, then that": a cause, a cause to look for, or what to do */
  if ((m = /^(?:if|when|whenever|once)\s+(.+?)(?:\s*,\s*|\s+then\s+)(?:then\s+)?(.+)$/i.exec(t))) {
    const cond = m[1].trim(), rest = m[2].trim();
    const by = CAUSE_AFTER.exec(rest);
    if (by) return { cause: { c: stems(rest.slice(by[0].length)), cs: rest.slice(by[0].length).trim(), e: stems(cond), es: cond, said, at } };
    if (IMP.test(rest)) return { advice: { c: stems(cond), cs: cond, a: rest, said, at } };
    return { cause: { c: stems(cond), cs: cond, e: stems(rest), es: rest, said, at } };
  }
  if ((m = /^(.+?)\s+(?:can\s+|may\s+|will\s+|often\s+|usually\s+|always\s+|might\s+|could\s+)?(?:causes?|caused|leads?\s+to|led\s+to|results?\s+in|resulted\s+in|triggers?|brings?\s+about)\s+(.+)$/i.exec(t)))
    return { cause: { c: stems(m[1]), cs: m[1].trim(), e: stems(m[2]), es: m[2].trim(), said, at } };
  if ((m = /^(.+?)\s+(?:is|are|was|were|can be|may be|is often|is usually)\s+caused\s+by\s+(.+)$/i.exec(t)))
    return { cause: { c: stems(m[2]), cs: m[2].trim(), e: stems(m[1]), es: m[1].trim(), said, at } };
  if ((m = /^(.+?)\s+(?:happens?\s+|occurs?\s+)?because(?:\s+of)?\s+(.+)$/i.exec(t)))
    return { cause: { c: stems(m[2]), cs: m[2].trim(), e: stems(m[1]), es: m[1].trim(), said, at } };
  const claim = readClaim(t, said, at);
  return claim ? { claim } : null;
}

const PRONOUN = /^(?:i|you|it|this|that|he|she|they|we|there|here|what|who|which|my|your|me|let|please|ok|okay|yes|no|thanks|thank)$/i;
const VERBISH = (w: string) => MODAL.has(w.toLowerCase()) || BE.has(w.toLowerCase()) || !!NEG_AUX[w.toLowerCase()] || /^(?:does|do|did|has|have|had|not|never)$/i.test(w);
const THIRD = (w: string) => w.length > 3 && /[^s]s$/.test(w) && !/(?:ss|us|is|ous)$/i.test(w) && /^\p{Ll}/u.test(w);

/** "Every Zeron requires a blue crystal to operate", "Alpha is a Zeron", "Penguins cannot fly", "Not all X Y" */
function readClaim(t: string, said: string, at: number): Claim | null {
  const ws = toks(t);
  if (ws.length < 2) return null;
  let i = 0, q: Claim['q'] = 'one', flip = false, generic = false;
  const w0 = ws[0].toLowerCase();
  if (w0 === 'not' && /^(?:all|every|each)$/i.test(ws[1] ?? '')) { q = 'notall'; i = 2; }
  else if (/^(?:every|each|all|any|most)$/.test(w0)) { q = 'all'; i = 1; }
  else if (w0 === 'no') { q = 'all'; flip = true; i = 1; }
  else if (/^(?:some|many)$/.test(w0)) { q = 'notall'; flip = true; i = 1; }
  else if (/^(?:a|an|the)$/.test(w0)) { generic = true; i = 1; }
  if (q !== 'one' && /^(?:of)$/i.test(ws[i] ?? '')) i++;
  if (q !== 'one' && /^(?:the)$/i.test(ws[i] ?? '')) i++;
  if (i >= ws.length || PRONOUN.test(ws[i])) return null;
  /* where the subject ends */
  let j: number;
  let named = false;
  if (q === 'one' && !generic && /^\p{Lu}/u.test(ws[0])) {
    j = 1;
    while (j < ws.length && (/^\p{Lu}/u.test(ws[j]) || /^\d+$/.test(ws[j])) && !VERBISH(ws[j])) j++;
    const next = ws[j] ?? '';
    /* one word that looks plural, said with a plural verb ("Penguins cannot fly", "Glimmers are plants"): a kind */
    if (j === 1 && plural(ws[0]) && !/^(?:is|was|has|does|doesn't|isn't|wasn't|hasn't)$/i.test(next) && !THIRD(next)) generic = true;
    else named = true;
  } else {
    j = i + 1;
    while (j < ws.length && !VERBISH(ws[j]) && !THIRD(ws[j]) && !(plural(ws[j - 1]) && j > i)) j++;
    if (j > i + 4) return null;
  }
  if (j >= ws.length) return null;
  const subj = ws.slice(i, j);
  if (generic && q === 'one') q = 'all';
  /* the verb group */
  let modal = '', neg = flip, be = false, k = j;
  for (; k < ws.length; k++) {
    const w = ws[k].toLowerCase();
    if (NEG_AUX[w]) { neg = !neg; modal = NEG_AUX[w][0] || modal; be = be || NEG_AUX[w][1] === 'be'; continue; }
    if (MODAL.has(w)) { modal = w; continue; }
    if (BE.has(w)) { be = true; continue; }
    if (w === 'not' || w === 'never') { neg = !neg; continue; }
    if (/^(?:does|do|did)$/.test(w) && k + 1 < ws.length) continue;
    if (SKIP.has(w)) continue;
    break;
  }
  if (k >= ws.length) return null;
  const sKey = key(subj);
  if (!sKey) return null;
  const base: Omit<Claim, 'v' | 'vl' | 'o' | 'os'> = { q, s: sKey, ss: subj.join(' '), neg, said, at };
  if (be) {
    const rest = ws.slice(k);
    if (/^(?:a|an)$/i.test(rest[0]) && rest.length > 1) return { ...base, v: 'isa', vl: '', o: key(rest.slice(1)), os: rest.join(' ') };
    /* "Glimmers are plants": a plural noun after a plural subject names a kind */
    if (!named && rest.length === 1 && plural(rest[0]) && plural(subj[subj.length - 1])) return { ...base, v: 'isa', vl: '', o: key(rest), os: `a ${sing(rest[0].toLowerCase())}` };
    if (rest.length > 6) return null;
    return { ...base, v: 'be', vl: '', o: key(rest), os: rest.join(' ') };
  }
  const verb = ws[k];
  if (!/^\p{L}+$/u.test(verb) || DET.has(verb.toLowerCase())) return null;
  const vl = lemma(verb);
  let rest = ws.slice(k + 1);
  let why: string | undefined, whys: string | undefined;
  const to = rest.findIndex((w, n) => n > 0 && /^to$/i.test(w) && rest[n + 1] && !DET.has(rest[n + 1].toLowerCase()));
  if (to > 0) { whys = rest.slice(to).join(' '); why = lemma(rest[to + 1]); rest = rest.slice(0, to); if (/^order$/i.test(rest.at(-1) ?? '') && /^in$/i.test(rest.at(-2) ?? '')) rest = rest.slice(0, -2); }
  if (rest.length > 8) return null;
  const os = rest.join(' ');
  /* "runs on fresh water": the preposition stays in the words, not in the key */
  const o = key(rest.filter((w, n) => !(n === 0 && /^(?:on|in|at|to|with|from|into|onto|through|by|for|over|under)$/i.test(w))));
  return { ...base, v: relKey(modal, vl), vl, o, os, ...(why ? { why, whys } : {}) };
}

/** Reads what you taught, keeps it, and says back what was kept; null when nothing in it reads as a lesson. */
export function learn(text: string, now = Date.now()): string | null {
  const sentences = clean(text).split(/(?<=[.!])\s+(?=\p{Lu})/u).filter(Boolean);
  const reads = sentences.map(s => ({ s, r: readOne(s, now) }));
  if (!reads.some(x => x.r)) return null;
  /* in a single sentence, a lone "X is Y" with nothing else is too thin to be sure of: other steps already passed on it */
  const b = book();
  const said: string[] = [], notes: string[] = [];
  for (const { s, r } of reads) {
    if (!r) { notes.push(`I couldn't read "${s.replace(/[.!]+$/, '')}" as something to keep.`); continue; }
    const fix = FIX.test(clean(s));
    if ('claim' in r) {
      const c = r.claim;
      const same = (x: Claim) => x.s === c.s && x.v.replace(/^!/, '') === c.v && x.q === c.q;
      const opposite = b.claims.filter(x => same(x) && x.o === c.o && x.neg !== c.neg);
      const replaced = fix ? b.claims.filter(x => same(x) && x.neg === c.neg && x.o !== c.o && (c.v !== 'isa')) : [];
      const gone = [...opposite, ...replaced];
      b.claims = b.claims.filter(x => !gone.includes(x) && !(same(x) && x.o === c.o && x.neg === c.neg));
      b.claims.push(c);
      if (gone.length) notes.push(`That replaces what you told me before: "${quote(gone[0].said)}".`);
    } else if ('cause' in r) { b.causes = b.causes.filter(x => !(x.cs.toLowerCase() === r.cause.cs.toLowerCase() && x.es.toLowerCase() === r.cause.es.toLowerCase())); b.causes.push(r.cause); }
    else if ('advice' in r) { b.advice = b.advice.filter(x => !(within(x.c, r.advice.c) && within(r.advice.c, x.c))); b.advice.push(r.advice); }
    else if ('steps' in r) { b.steps = b.steps.filter(x => !(within(x.g, r.steps.g) && within(r.steps.g, x.g))); b.steps.push(r.steps); }
    else { const p = r.pref; b.prefs = b.prefs.filter(x => !(x.a.toLowerCase() === p.a.toLowerCase() || (p.b && x.a.toLowerCase() === p.b.toLowerCase() && x.b?.toLowerCase() === p.a.toLowerCase()))); b.prefs.push(p); }
    said.push(cap(quote(s)));
  }
  save(b);
  return [`Got it: ${said.join('. ')}.`, ...notes].join(' ');
}

/** Forgets what was taught about something ("forget that every Zeron requires a blue crystal", "forget what I taught
 *  you about Zerons"); the number of things forgotten, or null when the request names nothing taught. */
export function forget(text: string): number | null {
  const m = /^\s*(?:please\s+)?(?:forget|unlearn|drop|remove)\s+(?:that\s+|what\s+i\s+(?:told|taught)\s+you\s+about\s+|everything\s+about\s+|about\s+)?(.+?)[.!]?\s*$/i.exec(clean(text));
  if (!m) return null;
  const b = book(), want = stems(m[1]);
  if (!want.length) return null;
  const hits = (said: string) => within(want, stems(said));
  const n0 = b.claims.length + b.causes.length + b.advice.length + b.steps.length + b.prefs.length;
  b.claims = b.claims.filter(x => !hits(x.said)); b.causes = b.causes.filter(x => !hits(x.said)); b.advice = b.advice.filter(x => !hits(x.said));
  b.steps = b.steps.filter(x => !hits(x.said)); b.prefs = b.prefs.filter(x => !hits(x.said));
  const n = n0 - (b.claims.length + b.causes.length + b.advice.length + b.steps.length + b.prefs.length);
  if (n) save(b);
  return n || null;
}

// ---------------------------------------------------------------- reasoning over it

const atom = (c: Claim, s: string): Atom => ({ relation: `${c.neg ? '!' : ''}${c.v}`, args: [s, c.o] });
interface World { proofs: Map<string, Proof>; given: Map<string, Claim>; rules: Map<string, Claim>; b: Book }
/** Everything that follows from what was taught, with a proof each; `about`: kinds asked of as "a glimmer" (one
 *  member, imagined, named "#glimmer"). */
function world(b: Book, about: string[] = []): World {
  const facts: Atom[] = [], given = new Map<string, Claim>(), rules: Rule[] = [], byId = new Map<string, Claim>();
  for (const c of b.claims) {
    if (c.q === 'one') { const a = atom(c, c.s); facts.push(a); given.set(`${a.relation}(${a.args.join(',')})`, c); }
    else if (c.q === 'all') {
      const id = `t${rules.length}`, then = atom(c, '?x');
      /* no exception here: when a rule and its opposite both apply, the more particular one wins (beats()) */
      rules.push({ id, if: [{ relation: 'isa', args: ['?x', c.s] }], then });
      byId.set(id, c);
    }
  }
  for (const k of about) facts.push({ relation: 'isa', args: [`#${k}`, k] });
  let proofs = new Map<string, Proof>();
  try { proofs = deduce(facts, rules).proofs; } catch { /* past the budget: what is given still answers */ }
  return { proofs, given, rules: byId, b };
}
/** Whether conclusion p overrides its opposite q: what was told of the thing itself beats any rule, and a rule about
 *  a narrower kind beats one about a wider kind ("penguins cannot fly" over "birds can fly"). Neither: they disagree. */
function beats(w: World, p: Proof, q: Proof): boolean {
  if (p.given !== q.given) return !!p.given;
  const kp = p.rule ? w.rules.get(p.rule)?.s : undefined, kq = q.rule ? w.rules.get(q.rule)?.s : undefined;
  if (!kp || !kq || kp === kq) return false;
  return world(w.b, [kp]).proofs.has(`isa(#${kp},${kq})`);
}
/** the sentences a proof rests on, in the order they lead to it */
function because(w: World, p: Proof, out: Claim[] = []): Claim[] {
  for (const f of p.from) because(w, f, out);
  const c = p.rule ? w.rules.get(p.rule) : w.given.get(`${p.fact.relation}(${p.fact.args.join(',')})`);
  if (c && !out.includes(c)) out.push(c);
  return out;
}
const how = (w: World, p: Proof) => p.given ? 'You told me so.' : `I worked that out: ${list(because(w, p).map(c => quote(c.said)))}.`;
const derived = (w: World, s: string) => [...w.proofs.values()].filter(p => p.fact.args[0] === s);
/** a derived fact in words, about its subject as asked */
function say(w: World, p: Proof, name: string): string {
  const c = p.rule ? w.rules.get(p.rule) : w.given.get(`${p.fact.relation}(${p.fact.args.join(',')})`);
  if (!c) return '';
  const modal = /^(?:can|could|must|should|will|would|may|might|shall) /.exec(c.v)?.[0].trim();
  const verb = c.v === 'isa' || c.v === 'be' ? (c.neg ? 'is not' : 'is') : modal ? (c.neg ? (modal === 'can' ? 'cannot' : `${modal} not`) : modal) + ` ${c.vl}` : c.neg ? `does not ${c.vl}` : third(c.vl);
  return [name, verb, c.os, c.whys].filter(Boolean).join(' ');
}

/* the names and kinds taught, longest first, to find what a question is about */
function known(b: Book): Map<string, string> {
  const m = new Map<string, string>();
  for (const c of b.claims) {
    m.set(c.s, c.ss);
    if (c.v === 'isa') m.set(c.o, c.os.replace(/^(?:a|an)\s+/i, ''));
    /* a named thing as the object ("Router A can reach Router B") is a name too */
    else if (c.o && /^\p{Lu}/u.test(c.os.replace(/^(?:on|in|at|to|with|from|into|through|by|for)\s+/i, ''))) m.set(c.o, c.os.replace(/^(?:on|in|at|to|with|from|into|through|by|for)\s+/i, ''));
  }
  return m;
}
/** the thing a question's words start with: [key, words used, generic], or null */
function subjectAt(ws: string[], names: Map<string, string>): { k: string; n: number; generic: boolean } | null {
  let lead = 0, generic = false;
  if (/^(?:a|an|the|every|all|each|any)$/i.test(ws[0] ?? '')) { lead = 1; generic = true; }
  for (let n = Math.min(5, ws.length - lead); n >= 1; n--) {
    const k = key(ws.slice(lead, lead + n));
    if (names.has(k)) return { k, n: lead + n, generic: generic || (n === 1 && plural(ws[lead]) && !/^\p{Lu}/u.test(ws[lead])) || (!/^\p{Lu}/u.test(ws[lead])) };
  }
  return null;
}
const isKind = (b: Book, k: string) => b.claims.some(c => (c.q !== 'one' && c.s === k) || (c.v === 'isa' && c.o === k));
const display = (names: Map<string, string>, k: string, generic: boolean) => generic ? `a ${sing(names.get(k) ?? k)}` : names.get(k) ?? k;
/** the kinds a thing is (proved), itself included */
const kindsOf = (w: World, s: string) => [...w.proofs.values()].filter(p => p.fact.relation === 'isa' && p.fact.args[0] === s).map(p => p.fact.args[1]);

export interface Answer { text: string; why: string }

/** An answer from what was taught, or null when the question is about nothing taught. */
export function answer(question: string): Answer | null {
  const b = book();
  const t = clean(question).replace(/\?+\s*$/, '').trim();
  /* only a question: "poor airflow causes overheating" is something taught, not asked */
  if (!t || !(/\?\s*$/.test(clean(question)) || /^(?:what|why|how|which|who|where|when|does|do|did|can|could|is|are|was|were|must|will|would|should|has|have|tell\s+me|describe)\b/i.test(t) || /\b(?:why|what\s+now|what\s+next|what'?s\s+the\s+cause|what\s+is\s+the\s+cause)$/i.test(t))) return null;
  return pref(b, t) ?? steps(b, t) ?? advice(b, t) ?? causes(b, t) ?? claims(b, t);
}

// ---------------------------------------------------------------- preferences

function pref(b: Book, t: string): Answer | null {
  if (!b.prefs.length || !/\b(?:prefer|like|love|favou?rite|rather|enjoy)\b/i.test(t) || !/\b(?:i|my|me)\b/i.test(t)) return null;
  const low = t.toLowerCase(), has = (x: string) => low.includes(x.toLowerCase());
  const why = 'From what you told me you prefer.';
  const yours = (said: string) => quote(said).replace(/^i\b/i, 'you').replace(/\bi\b/g, 'you').replace(/\bmy\b/gi, 'your');
  for (const p of b.prefs) {
    if (!p.b || !(has(p.a) && has(p.b))) continue;
    const told = `you told me ${yours(p.said)}`;
    /* "do I like B more than A?" */
    const m = /^(?:do|would)\s+i\s+(?:like|prefer|love|enjoy)\s+(.+?)\s+(?:more than|better than|over|to)\s+(.+)$/i.exec(t);
    if (m) return { text: `${m[1].toLowerCase().includes(p.a.toLowerCase()) ? 'Yes' : 'No'}: ${told}.`, why };
    return { text: `${cap(p.a)}: ${told}.`, why };
  }
  if (/\bfavou?rite\b|\bwhat\b.*\bprefer\b/i.test(t)) {
    const liked = b.prefs.filter(p => p.sign > 0);
    if (liked.length) return { text: `You told me ${list(liked.map(p => yours(p.said)))}.`, why };
  }
  for (const p of b.prefs) if (!p.b && has(p.a) && /^(?:do|would)\s+i\s+(?:like|love|enjoy|want)\b/i.test(t)) return { text: `${p.sign > 0 ? 'Yes' : 'No'}: you told me ${yours(p.said)}.`, why };
  return null;
}

// ---------------------------------------------------------------- how to do something

function steps(b: Book, t: string): Answer | null {
  if (!b.steps.length) return null;
  const m = /^(?:how\s+(?:do|can|should|would|could)\s+(?:i|you|we|one)|how\s+to|what\s+are\s+the\s+steps\s+(?:to|for)|what(?:'s|\s+is)\s+the\s+(first|last|next|second|third|final)\s+step\s+(?:to|for|in|of))\s+(.+)$/i.exec(t);
  if (!m) return null;
  const q = stems(m[2]);
  const s = b.steps.find(x => within(x.g, q));
  if (!s) return null;
  const why = `From how you told me to ${s.gs}.`;
  const n = m[1]?.toLowerCase();
  if (n) {
    const at = n === 'first' ? 0 : n === 'second' ? 1 : n === 'third' ? 2 : s.steps.length - 1;
    return s.steps[at] ? { text: `${cap(s.steps[at])}.`, why } : null;
  }
  return { text: `To ${s.gs}:\n${s.steps.map((x, i) => `${i + 1}. ${cap(x)}.`).join('\n')}`, why };
}

// ---------------------------------------------------------------- what to do when

function advice(b: Book, t: string): Answer | null {
  if (!b.advice.length || !/\b(?:what\s+(?:should|do|can|must|would)\s+(?:i|we|you)\s+do|what\s+now|what\s+next|what\s+to\s+do|what\s+do\s+(?:i|we)\s+do|how\s+do\s+(?:i|we)\s+(?:handle|fix|deal\s+with))\b/i.test(t)) return null;
  const q = stems(t);
  const a = [...b.advice].reverse().find(x => within(x.c, q));
  return a ? { text: `${cap(a.a.replace(/[.!]+$/, ''))}: you told me ${quote(a.said)}.`, why: 'From what you told me to do.' } : null;
}

// ---------------------------------------------------------------- causes

const FORWARD = /^what\s+(?:happens|will\s+happen|would\s+happen|could\s+happen|can\s+happen|might\s+happen|happened)\s+(?:if|when|once|after)\s+(.+)$|^what\s+(?:can|could|does|will|would|might|may|do)\s+(.+?)\s+(?:lead\s+to|cause|result\s+in|trigger|bring\s+about)$|^what\s+(?:are|is)\s+the\s+(?:effects?|results?|consequences?)\s+of\s+(.+)$/i;
const BACK = /\b(?:why|cause[sd]?|reason|investigate|check|look\s+at|look\s+for|inspect|suspect|diagnose|examine|to\s+blame|explains?)\b/i;

function causes(b: Book, t: string): Answer | null {
  if (!b.causes.length) return null;
  const w = world(b);
  const fwd = FORWARD.exec(t);
  if (fwd) {
    const cond = fwd[1] ?? fwd[2] ?? fwd[3];
    const owner = /^(\p{Lu}[\p{L}\d]*(?:\s+\p{Lu}[\p{L}\d]*)*)'s\b/u.exec(cond)?.[1];
    const q = stems(cond).filter(x => !owner || x !== stem(owner));
    const first = b.causes.filter(c => within(c.c, q));
    if (!first.length) return null;
    /* and what each effect leads to in turn */
    const chain: Cause[] = [...first];
    for (let i = 0; i < chain.length && chain.length < 6; i++) for (const c of b.causes) if (!chain.includes(c) && within(c.c, chain[i].e)) chain.push(c);
    const effects = [...new Set(chain.map(c => c.es.replace(/[.!]+$/, '')))];
    let tie = '';
    if (owner) {
      const o = key([owner]);
      const link = derived(w, o).find(p => p.fact.relation !== 'isa' && first.some(c => c.c.some(x => p.fact.args[1].split(' ').map(stem).includes(x))));
      if (link) tie = `, and ${say(w, link, owner)}${link.given ? '' : ` (${list(because(w, link).filter(c => c.q === 'one').map(c => quote(c.said)))})`}`;
    }
    const text = `${cap(effects.length > 1 ? `${effects[0]}, and then ${list(effects.slice(1))}` : effects[0])}: ${list(chain.map(c => quote(c.said)))}${tie}.`;
    return { text, why: 'Followed the causes you taught me.' };
  }
  if (!BACK.test(t)) return null;
  const q = stems(t);
  const hits = b.causes.filter(c => within(c.e, q));
  if (!hits.length) return null;
  /* and what each cause comes from in turn */
  const deeper = b.causes.filter(c => !hits.includes(c) && hits.some(h => within(h.c, c.e)));
  const owner = /\b(?:if|when|does|did|would|is)\s+(\p{Lu}[\p{L}\d]*)/u.exec(clean(t))?.[1];
  const look = (c: Cause) => {
    const ws = c.cs.replace(/^(?:a|an|the)\s+/i, '').split(' ');
    if (owner && ws.length === 2 && /ed$/i.test(ws[0])) return `whether ${owner}'s ${ws[1]} is ${ws[0]}`;
    return c.cs.replace(/^(?:a|an|the)\s+/i, '');
  };
  const only = hits.length === 1 ? ` It's the only cause of that you've taught me, so it's where I'd start, not a certainty.` : '';
  const more = deeper.length ? ` ${cap(list(deeper.map(c => quote(c.said))))}.` : '';
  const lead = /\b(?:investigate|check|look|inspect|examine|suspect|diagnose)\b/i.test(t) ? `I'd check ${list(hits.map(look))}` : `Most likely ${list(hits.map(c => c.cs.replace(/^(?:a|an|the)\s+/i, (x) => x.toLowerCase())))}`;
  return { text: `${lead}: you taught me ${list(hits.map(c => quote(c.said)))}.${more}${only}`, why: 'Worked back from the effect to the causes you taught me.' };
}

// ---------------------------------------------------------------- facts and rules

function claims(b: Book, t: string): Answer | null {
  if (!b.claims.length) return null;
  const names = known(b);
  let m: RegExpExecArray | null;
  /* "what does Alpha need (to operate)?", "what does Kel run on?" */
  if ((m = /^(?:what|which(?:\s+\w+)?)\s+(does|do|did|can|could|must|should|will|would)\s+(.+)$/i.exec(t))) {
    const rest = toks(m[2]);
    const s = subjectAt(rest, names);
    if (!s || rest.length <= s.n) return null;
    const kind = s.generic && isKind(b, s.k);
    const id = kind ? `#${s.k}` : s.k;
    const w = world(b, kind ? [s.k] : []);
    const v = relKey(MODAL.has(m[1].toLowerCase()) ? m[1].toLowerCase() : '', lemma(rest[s.n]));
    const after = rest.slice(s.n + 1);
    const to = after.findIndex(x => /^to$/i.test(x));
    const purpose = to >= 0 && after[to + 1] ? lemma(after[to + 1]) : '';
    const name = display(names, s.k, kind);
    const hits = derived(w, id).filter(p => !p.fact.relation.startsWith('!') && relEq(p.fact.relation, v));
    const fit = hits.filter(p => { const c = p.rule ? w.rules.get(p.rule) : w.given.get(`${p.fact.relation}(${p.fact.args.join(',')})`); return !purpose || !c?.why || c.why === purpose; });
    if (!fit.length) return { text: `I don't know. You haven't told me that about ${name}.`, why: 'Nothing taught answers it.' };
    const p = fit[fit.length - 1];
    return { text: `${cap(fit.map(x => say(w, x, name)).join('; '))}. ${how(w, p)}`, why: p.given ? 'Told.' : 'Worked out from what you taught.' };
  }
  /* "what is Alpha?", "tell me about Alpha", "what do you know about Zerons?" */
  if ((m = /^(?:what\s+(?:is|are)|who\s+is|tell\s+me\s+about|what\s+do\s+you\s+know\s+about|describe)\s+(.+)$/i.exec(t))) {
    const s = subjectAt(toks(m[1]), names);
    if (!s || s.n !== toks(m[1]).length) return null;
    const kind = s.generic && isKind(b, s.k);
    const w = world(b, kind ? [s.k] : []);
    const name = display(names, s.k, kind);
    const all = derived(w, kind ? `#${s.k}` : s.k).filter(p => !(kind && p.fact.relation === 'isa' && p.fact.args[1] === s.k));
    if (!all.length) return null;
    return { text: `${cap(all.slice(0, 6).map(p => say(w, p, name)).join('. '))}.`, why: 'What you taught, and what follows from it.' };
  }
  /* yes or no */
  if (!(m = /^(does|do|did|can|could|is|are|must|will|would|should|has|have|was|were)\s+(.+)$/i.exec(t))) return null;
  const aux = m[1].toLowerCase();
  const rest = toks(m[2]);
  const all = /^(?:every|all|each)$/i.test(rest[0] ?? '');
  const s = subjectAt(all ? rest.slice(1) : rest, names);
  if (!s) return null;
  const n = s.n + (all ? 1 : 0);
  const kind = (s.generic || all) && isKind(b, s.k);
  const id = kind ? `#${s.k}` : s.k;
  const w = world(b, kind ? [s.k] : []);
  const name = display(names, s.k, kind);
  const pred = rest.slice(n);
  if (!pred.length) return null;
  let v: string, o: string, without = '';
  if (BE.has(aux)) {
    let p = pred;
    const not = /^not$/i.test(p[0]); if (not) p = p.slice(1);
    if (/^(?:a|an)$/i.test(p[0]) && p.length > 1) { v = 'isa'; o = key(p.slice(1)); }
    else if (p.length === 1 && plural(p[0]) && all) { v = 'isa'; o = key(p); }
    else { v = 'be'; o = key(p); }
  } else {
    const vb = lemma(pred[0]);
    v = relKey(MODAL.has(aux) ? aux : '', vb);
    const tail = pred.slice(1);
    const wo = tail.findIndex(x => /^without$/i.test(x));
    if (wo >= 0) { without = key(tail.slice(wo + 1)); o = key(tail.slice(0, wo)); }
    else o = key(tail.filter((x, i) => !(i === 0 && /^(?:on|in|at|to|with|from|into|through|by|for)$/i.test(x))));
  }
  const why = (p: Proof) => p.given ? 'Told.' : 'Worked out from what you taught.';
  /* "can Alpha operate without a crystal?": what it needs for that */
  if (without) {
    const purpose = lemma(pred[0]);
    const need = derived(w, id).find(p => !p.fact.relation.startsWith('!') && objEq(p.fact.args[1], without) && (() => { const c = p.rule ? w.rules.get(p.rule) : w.given.get(`${p.fact.relation}(${p.fact.args.join(',')})`); return c?.why === purpose || bare(p.fact.relation) === 'require'; })());
    if (need) return { text: `No. ${cap(say(w, need, name))}. ${how(w, need)}`, why: why(need) };
    return { text: `I don't know. You haven't told me that ${name} needs anything to ${purpose}.`, why: 'Nothing taught answers it.' };
  }
  const yes = derived(w, id).filter(p => p.fact.relation === v || (p.fact.relation !== 'isa' && !p.fact.relation.startsWith('!') && relEq(p.fact.relation, v))).filter(p => objEq(p.fact.args[1], o));
  const no = derived(w, id).filter(p => p.fact.relation.startsWith('!') && (p.fact.relation.slice(1) === v || relEq(p.fact.relation, v))).filter(p => objEq(p.fact.args[1], o));
  /* "do all glimmers glow at night?": a limit said of the kind */
  const limits = (ks: string[]) => b.claims.filter(c => c.q === 'notall' && ks.includes(c.s) && (c.v === v || relEq(c.v, v)) && objEq(c.o, o));
  if (all) {
    const lim = limits([s.k]).filter(c => !c.neg);
    if (lim.length) return { text: `No. You told me ${quote(lim[0].said)}.`, why: 'Told.' };
    if (no.length) return { text: `No. ${how(w, no[0])}`, why: why(no[0]) };
    const rule = b.claims.find(c => c.q === 'all' && c.s === s.k && (c.v === v || relEq(c.v, v)) && objEq(c.o, o) && !c.neg);
    if (rule || yes.length) return { text: `Yes${rule ? `: you told me ${quote(rule.said)}.` : `. ${how(w, yes[0])}`}`, why: 'Told.' };
    return { text: `I don't know. You haven't told me whether every ${names.get(s.k)} ${v === 'be' ? `is ${o}` : `does that`}.`, why: 'Nothing taught answers it.' };
  }
  if (yes.length && no.length) {
    if (yes.some(p => no.every(q => beats(w, p, q)))) return { text: `Yes. ${how(w, yes.find(p => no.every(q => beats(w, p, q)))!)}`, why: 'The more particular of two things you taught.' };
    if (no.some(p => yes.every(q => beats(w, p, q)))) { const p = no.find(x => yes.every(q => beats(w, x, q)))!; return { text: `No. ${how(w, p)}`, why: 'The more particular of two things you taught.' }; }
    return { text: `You've told me two things that disagree: ${list([...because(w, yes[0]), ...because(w, no[0])].map(c => quote(c.said)))}. Which is right?`, why: 'What you taught disagrees.' };
  }
  if (yes.length) return { text: `Yes. ${how(w, yes[0])}`, why: why(yes[0]) };
  if (no.length) return { text: `No. ${how(w, no[0])}`, why: why(no[0]) };
  const kinds = kindsOf(w, id);
  const lim = limits(kinds);
  if (lim.length) return { text: `I can't tell. You told me ${quote(lim[0].said)}, and you haven't told me whether ${name} does.`, why: 'What was taught leaves it open.' };
  /* a chain through another: possible, never told */
  if (o && names.has(o) && v !== 'isa' && v !== 'be') {
    const edges = [...w.proofs.values()].filter(p => !p.fact.relation.startsWith('!') && relEq(p.fact.relation, v));
    const prev = new Map<string, Proof>([[id, edges[0]]]);
    const queue = [id];
    while (queue.length && !prev.has(o)) {
      const x = queue.shift()!;
      for (const e of edges) if (e.fact.args[0] === x && !prev.has(e.fact.args[1])) { prev.set(e.fact.args[1], e); queue.push(e.fact.args[1]); }
    }
    if (prev.has(o) && prev.get(o)!.fact.args[0] !== id) {
      const path: Proof[] = [];
      for (let at = o; at !== id;) { const e = prev.get(at)!; path.unshift(e); at = e.fact.args[0]; }
      const via = path.slice(0, -1).map(e => names.get(e.fact.args[1]) ?? e.fact.args[1]);
      return { text: `Possibly, through ${list(via)}: ${list(path.map(e => say(w, e, names.get(e.fact.args[0]) ?? e.fact.args[0])))}. That's my inference, not something you told me: it holds only if ${list(via)} passes it on.`, why: 'A possible chain: not told, not verified.' };
    }
  }
  if (!names.has(s.k)) return null;
  const what = kinds.filter(k => k !== s.k).map(k => names.get(k) ?? k);
  return { text: `I don't know. ${what.length && !kind ? `You've told me ${name} is a ${what[0]}, but not that.` : `You haven't told me that about ${name}.`}`, why: 'Nothing taught answers it.' };
}
