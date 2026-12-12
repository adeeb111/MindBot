/* Lessons: anything you teach MindBot in plain sentences, about any subject, read by the grammar of the sentence and
   never by its subject. Nothing here knows what a Zeron, a router or a penguin is.

     "Every Zeron requires a blue crystal to operate."   a rule: whatever is a Zeron requires a blue crystal (to operate)
     "Alpha is a Zeron."                                  a fact: Alpha is one of the kind
     "Penguins cannot fly."                               a rule said in the negative: it overrides "birds can fly"
     "Yaffs that are sick grow thin hair."                a rule with a condition, and a cause (sick -> thin hair)
     "Not all glimmers glow at night."                    a limit: no "all", and for one glimmer, "I can't tell"
     "A damaged crystal causes overheating."              a cause, followed forwards ("what happens if") and back ("why")
     "If the pump rattles, tighten the bolts."            what to do when
     "To reset a Quill, hold the dial, then ..."          how to do something, step by step
     "I prefer green tea over black tea."                 a preference

   Facts and rules become MIR atoms and rules (developmental/mir.ts, reasoning.ts): `deduce` derives what follows, with
   a proof, and the particular beats the general (Pip the penguin can't fly, though birds can). Every answer says how it
   is known: told, worked out (and from which sentences), possible (a chain no one confirmed), contradicted, or not
   known, and why not. When no structure fits a question, the taught or worked-out sentence that matches it best is
   quoted, never turned into a yes or a no.

   Each thing kept holds the sentence it came from and when (provenance), can be corrected ("actually, ...") or
   forgotten ("forget that ..."), and a newer statement that contradicts an older one replaces it, saying so.

   The words: which words can be verbs, adjectives or adverbs, and which share a common sense, come from WordNet
   (lexicon.json, scripts/build-lexicon.mjs), loaded only when a lesson is read or asked about. Honest limit: this is
   English grammar read by rules, not a full parser; other languages need their own reading. */
import { local } from './space';
import { deduce, type Rule, type Proof } from './developmental/reasoning';
import type { Atom } from './developmental/mir';
import type { Teacher, TeachRequest } from './host';
import { recallFacts } from './entity-talk';

const KEY = 'lessons.v1';
const MAX = 400;

interface Told {
  said: string; at: number;
  /** who taught it: absent for you; a teacher's name for what a teacher taught and enough of them agreed on */
  src?: string[];
}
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
  /** only for those of the kind that are so ("that are sick", "with white tails", "in Pell"): the words' stems */
  r?: string[];
  /** only so when this holds ("Gruffins can fly if it is warm"), or always so unless it holds (`unless`) */
  if?: string; unless?: boolean;
  /** "most": so for most of the kind, not all: a member probably is */
  most?: boolean;
  neg: boolean;
}
export interface Cause extends Told { c: string[]; cs: string; e: string[]; es: string }
/** what to do when (`k` absent), before doing something ("before"), after it ("after"), or how to tell it worked
 *  ("check": `a` is the sign) */
export interface Advice extends Told { c: string[]; cs: string; a: string; k?: 'before' | 'after' | 'check' }
export interface Steps extends Told { g: string[]; gs: string; steps: string[] }
export interface Pref extends Told { a: string; b?: string; sign: 1 | -1 }
/** something that held and no longer does ("Dorrin used to guard the gate"): `base` is it said as if it still held */
export interface Was extends Told { base: string; bc: string[] }
/** something tried and how it went ("I trimmed the wick and it did not help"); `ctx`: what it was tried for */
export interface Tried extends Told { act: string; ac: string[]; ok: boolean; ctx: string[] }
/** one thing like another ("a Brindle is like a Morrow"): what holds for one may hold for the other, never surely */
export interface Like extends Told { a: string; as: string; b: string; bs: string }
/** a teacher's sentence not yet accepted: who said it, and why it waits */
export interface Pending { said: string; at: number; src: string[]; why: string }
/** what was replaced or revoked, and by what */
export interface Revision { said: string; at: number; by: string; src?: string[] }
/** a question it could not answer, kept so it knows its own gaps */
export interface Gap { q: string; at: number }
export interface Book {
  claims: Claim[]; causes: Cause[]; advice: Advice[]; steps: Steps[]; prefs: Pref[];
  was: Was[]; tried: Tried[]; likes: Like[]; pending: Pending[]; history: Revision[]; gaps: Gap[];
}
const LISTS = ['claims', 'causes', 'advice', 'steps', 'prefs', 'was', 'tried', 'likes', 'pending', 'history', 'gaps'] as const;
/* the lists that hold what you taught (not what waits, what was replaced or what it couldn't answer) */
const TAUGHT = ['claims', 'causes', 'advice', 'steps', 'prefs', 'was', 'tried', 'likes'] as const;
const taught = (b: Book): Told[] => TAUGHT.flatMap(k => b[k] as Told[]);

const empty = (): Book => ({ claims: [], causes: [], advice: [], steps: [], prefs: [], was: [], tried: [], likes: [], pending: [], history: [], gaps: [] });
export function book(): Book {
  try { const b = JSON.parse(local.getItem(KEY) ?? 'null') as Book | null; return b && Array.isArray(b.claims) ? { ...empty(), ...b } : empty(); } catch { return empty(); }
}
const save = (b: Book) => {
  for (const k of LISTS) { const max = k === 'gaps' || k === 'pending' ? 60 : k === 'history' ? 120 : MAX; if (b[k].length > max) (b[k] as unknown[]).splice(0, b[k].length - max); }
  local.setItem(KEY, JSON.stringify(b));
};

// ---------------------------------------------------------------- the words (WordNet, lexicon.json)

/* The tables stay the strings they were loaded as (" word word ... "): looked up in place, not unpacked into sets, which
   cost 2.5 MB of heap; a word's sense groups are found once, the first time it is compared, and remembered. */
interface Lex { v: string; a: string; r: string; syn: string[] }
let lex: Lex = { v: ' ', a: ' ', r: ' ', syn: [] };
let lexLoaded = false;
const senses = new Map<string, number[]>();
async function loadLex() {
  if (lexLoaded) return;
  lexLoaded = true;
  try {
    const j = (await import('./lexicon.json', { with: { type: 'json' } })).default as unknown as Lex;
    lex = { v: ` ${j.v} `, a: ` ${j.a} `, r: ` ${j.r} `, syn: j.syn };
  } catch { /* no word table: the reading falls back to word endings */ }
}
const inTable = (table: string, w: string) => table.includes(` ${w} `);
function sensesOf(w: string): number[] {
  let g = senses.get(w);
  if (!g) {
    g = [];
    const pad = ` ${w} `;
    for (let i = 0; i < lex.syn.length; i++) if (` ${lex.syn[i].slice(2)} `.includes(pad)) g.push(i);
    if (senses.size > 4000) senses.clear();
    senses.set(w, g);
  }
  return g;
}

const QUOTES1 = new RegExp(`[${String.fromCharCode(0x2018, 0x2019)}\`]`, 'g');
const QUOTES2 = new RegExp(`[${String.fromCharCode(0x201c, 0x201d)}]`, 'g');
const clean = (s: string) => s.replace(QUOTES1, '\'').replace(QUOTES2, '"').replace(/\s+/g, ' ').trim();
const toks = (s: string) => clean(s).replace(/[,;:!?"()]/g, ' ').replace(/\.(?=\s|$)/g, ' ').split(' ').filter(Boolean);
const DET = new Set(['a', 'an', 'the', 'some', 'any', 'every', 'all', 'each', 'no', 'this', 'that', 'these', 'those', 'its', 'their', 'his', 'her', 'my', 'your', 'our', 'one']);
const sing = (w: string) => w.length > 4 && /ies$/.test(w) ? `${w.slice(0, -3)}y` : w.length > 3 && /(?:ss|us|is|ous)$/.test(w) ? w : w.length > 4 && /(?:ches|shes|xes|sses)$/.test(w) ? w.slice(0, -2) : w.length > 2 && /[^s']s$/.test(w) ? w.slice(0, -1) : w;
const plural = (w: string) => w.length > 3 && /[^s']s$/.test(w) && !/(?:ss|us|is|ous)$/.test(w);
/** a noun phrase's key: lower case, no leading articles, the last word singular ("the blue Crystals" -> "blue crystal") */
function key(ws: string[]): string {
  const x = ws.map(w => w.toLowerCase().replace(/'s$/, '')).filter(Boolean);
  while (x.length && DET.has(x[0])) x.shift();
  if (x.length) x[x.length - 1] = sing(x[x.length - 1]);
  return x.join(' ');
}
const STOP = new Set('a an the is are was were be been being am of to in on at for with by and or it its this that there what when whenever if why how do does did would could should will can may might must i you my your me we us they them he she his her their our happen happens happened happening now then so get gets got any some please tell know about also still just very really much many one thing things ought done which who whom whose where kind sort type true out up off over down away back'.split(' '));
/* a word's stem, for matching a word said in another form ("overheats", "overheating" -> "overheat") */
const stem = (w: string) => { let x = w.toLowerCase().replace(/'s$/, ''); x = x.replace(/(?<=\w{3})(?:ing|ed|es|s|ly)$/, ''); return x.replace(/(?<=\w{3})e$/, ''); };
/** the words of a phrase that carry meaning, lower case */
const content = (s: string) => [...new Set(toks(s).flatMap(w => w.toLowerCase().replace(/'s$/, '').split('-')).filter(w => w && !STOP.has(w)))];
const stems = (s: string) => [...new Set(content(s).map(stem))];

const PAST: Record<string, string> = Object.fromEntries('went:go made:make took:take got:get ran:run gave:give ate:eat eaten:eat grew:grow grown:grow wove:weave woven:weave froze:freeze frozen:freeze broke:break broken:break fell:fall fallen:fall left:leave kept:keep held:hold found:find brought:bring bought:buy thought:think told:tell said:say saw:see seen:see wrote:write written:write drove:drive driven:drive rode:ride spoke:speak spoken:speak stood:stand sat:sit lay:lie laid:lay wound:wind spun:spin began:begin begun:begin sang:sing swam:swim flew:fly flown:fly drank:drink bit:bite bitten:bite hid:hide hidden:hide shook:shake shaken:shake struck:strike sold:sell sent:send spent:spend built:build lost:lose meant:mean met:meet paid:pay fed:feed fought:fight felt:feel led:lead lit:light slept:sleep stuck:stick swept:sweep taught:teach threw:throw thrown:throw woke:wake won:win wore:wear worn:wear tore:tear torn:tear chose:choose chosen:choose forgot:forget forgotten:forget rose:rise risen:rise shone:shine shot:shoot sank:sink sunk:sink stole:steal stolen:steal swung:swing wept:weep bent:bend bled:bleed fled:flee hung:hang knew:know known:know sought:seek shrank:shrink slid:slide swore:swear sworn:swear rang:ring rung:ring sprang:spring burnt:burn dug:dig dealt:deal heard:hear'.split(' ').map(x => x.split(':') as [string, string]));
const IRREG: Record<string, string> = { has: 'have', had: 'have', does: 'do', did: 'do', goes: 'go', is: 'be', are: 'be', was: 'be', were: 'be', am: 'be' };
/** a verb's base form: "requires" -> "require", "flies" -> "fly", "reaches" -> "reach", "wound" -> "wind" */
function lemma(w: string): string {
  const x = w.toLowerCase();
  if (IRREG[x]) return IRREG[x];
  if (PAST[x]) return PAST[x];
  if (/[^aeiou]ies$/.test(x)) return `${x.slice(0, -3)}y`;
  if (/(?:ches|shes|sses|xes|zes|oes)$/.test(x)) return x.slice(0, -2);
  if (/[^s]s$/.test(x) && x.length > 3) return x.slice(0, -1);
  return x;
}
/** every base form a word could be ("cooled" -> cool; "stopped" -> stop; "rang" -> ring; "flowers" -> flower) */
function bases(w: string): string[] {
  const x = w.toLowerCase().replace(/'s$/, '');
  const out = [x, lemma(x), sing(x)];
  if (PAST[x]) out.push(PAST[x]);
  let m: RegExpExecArray | null;
  if ((m = /^(.{2,}?)ied$/.exec(x))) out.push(`${m[1]}y`);
  for (const end of ['ed', 'ing']) if ((m = new RegExp(`^(.{2,}?)${end}$`).exec(x))) out.push(m[1], `${m[1]}e`, /(\w)\1$/.test(m[1]) ? m[1].slice(0, -1) : m[1]);
  return [...new Set(out)];
}
const MODAL = new Set(['can', 'could', 'must', 'should', 'will', 'would', 'may', 'might', 'shall']);
const BE = new Set(['is', 'are', 'was', 'were', 'am', 'be', 'been', 'being']);
const NEG_AUX: Record<string, [string, string]> = {
  cannot: ['can', ''], "can't": ['can', ''], "couldn't": ['could', ''], "mustn't": ['must', ''], "shouldn't": ['should', ''], "won't": ['will', ''], "wouldn't": ['would', ''],
  "doesn't": ['', ''], "don't": ['', ''], "didn't": ['', ''], "isn't": ['', 'be'], "aren't": ['', 'be'], "wasn't": ['', 'be'], "weren't": ['', 'be'], "hasn't": ['', ''], "haven't": ['', ''],
};
const AUXISH = (w: string) => MODAL.has(w.toLowerCase()) || BE.has(w.toLowerCase()) || !!NEG_AUX[w.toLowerCase()] || /^(?:does|do|did|has|have|had|not|never)$/i.test(w);
const canVerb = (w: string) => AUXISH(w) || bases(w).some(b => inTable(lex.v, b));
const isAdj = (w: string) => inTable(lex.a, w.toLowerCase()) || /(?:ous|ful|less|able|ible|ic|ive|al|ish)$/.test(w.toLowerCase());
const isAdv = (w: string) => inTable(lex.r, w.toLowerCase()) || /ly$/.test(w.toLowerCase());
/** the same word, another form of it, or a word sharing one of its common senses ("bloom", "flower") */
function same(a: string, b: string): boolean {
  if (a === b) return true;
  const sa = stem(a), sb = stem(b);
  if (sa === sb || (sa.length >= 3 && sb.startsWith(sa)) || (sb.length >= 3 && sa.startsWith(sb))) return true;
  const A = bases(a), B = bases(b);
  if (A.some(x => B.includes(x))) return true;
  const ga = new Set(A.flatMap(sensesOf));
  return ga.size > 0 && B.some(x => sensesOf(x).some(i => ga.has(i)));
}
/** whether the words `have` cover the words `need`: all of them, or for three or more, all but one in three */
function covers(need: string[], have: string[]): boolean {
  if (!need.length) return false;
  const hit = need.filter(n => have.some(h => same(n, h))).length;
  return need.length <= 2 ? hit === need.length : hit >= Math.ceil(need.length * 2 / 3);
}

const SKIP = new Set(['also', 'only', 'always', 'usually', 'often', 'sometimes', 'really', 'still', 'generally', 'normally', 'typically', 'just', 'now', 'mostly']);
/* words that mean the same relation: asked with one, told with the other */
const relKey = (modal: string, base: string) => `${modal ? `${modal} ` : ''}${base === 'need' ? 'require' : base}`;
/* "can reach" and "reach" ask the same thing of what is known */
const bare = (v: string) => v.replace(/^!/, '').replace(/^(?:can|could|will|would|must|should|may|might|shall) /, '');
const relEq = (a: string, b: string) => { const x = bare(a), y = bare(b); return x === y || (x !== 'isa' && x !== 'be' && y !== 'isa' && y !== 'be' && same(x, y)); };
const objEq = (have: string, asked: string) => {
  if (!asked) return true;
  if (!have) return false;
  const h = have.split(' '), a = asked.split(' ');
  return a.every(x => h.some(y => same(x, y))) || h.every(x => a.some(y => same(x, y)));
};
/** the third person: "need" -> "needs", "fly" -> "flies", "have" -> "has" */
const third = (w: string) => w === 'have' ? 'has' : w === 'be' ? 'is' : w === 'do' ? 'does' : /(?:s|sh|ch|x|z|o)$/.test(w) ? `${w}es` : /[^aeiou]y$/.test(w) ? `${w.slice(0, -1)}ies` : `${w}s`;
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const FIX = /^(?:sorry,?\s+i\s+was\s+wrong|i\s+was\s+wrong|i\s+made\s+a\s+mistake|let\s+me\s+correct\s+(?:that|myself)|actually|no\s+wait|wait|correction|sorry|oops|no)\b[,:;!.\s-]*/i;
const unfix = (s: string) => { let t = s; for (let i = 0; i < 3 && FIX.test(t); i++) t = t.replace(FIX, ''); return t; };
/** a sentence as said, to be quoted inside another: no full stop, no "actually", a lower-case start unless a name */
function quote(said: string): string {
  const s = unfix(clean(said)).replace(/[.!]+$/, '');
  if (/^(?:A|An|The|Every|All|Each|No|Not|Some|Most|Any|Many)\s/.test(s)) return s.charAt(0).toLowerCase() + s.slice(1);
  return /^(?:I\b|\p{Lu}[\p{Ll}]*\s+\p{Lu}|\p{Lu}\S*\s+(?:is|was|has|can|cannot|can't|does|doesn't|will|must)\b)/u.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1);
}
/** what you said of yourself, said back to you: "I trimmed the wick" -> "you trimmed the wick" */
const yours = (said: string) => quote(said).replace(/^(?:i|we)\b/i, 'you').replace(/\b(?:I|we)\b/g, 'you').replace(/\b(?:my|our)\b/gi, 'your');
const list = (xs: string[]) => xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`;

// ---------------------------------------------------------------- reading what is taught

const IMP = /^(?:check|do|restart|reboot|reset|call|use|try|replace|run|stop|start|turn|switch|ask|tell|look|investigate|contact|open|close|unplug|plug|update|wait|test|measure|clean|remove|add|send|save|write|verify|ensure|make|go|take|keep|avoid|don't|do not|never|always|tighten|loosen|press|hold|push|pull|lower|raise|move|cool|warm|heat|charge|refill|fill|empty|drain|clear|flush|disconnect|connect|report|note|inspect|apply|set|change|swap|leave|get|put|let|cover|hang|dry|wipe|oil|wind|feed|water|shut|lock|unlock|bring|throw|call|give|bury|wrap|soak|rinse|wash|stir|boil|roll|place|lay|store|repeat|you should|you must|you need to|please|be sure to|make sure)\b/i;
const CAUSE_AFTER = /^(?:the (?:cause|reason) is|it'?s because(?: of)?|it is because(?: of)?|that'?s because(?: of)?|that is because(?: of)?|it'?s caused by|it is caused by|that means|it means|blame)\s+/i;
const CAUSE_VERB = /^(.+?)\s+(?:can\s+|may\s+|will\s+|often\s+|usually\s+|always\s+|might\s+|could\s+|sometimes\s+|tends?\s+to\s+)?(causes?|caused|cause|leads?\s+to|led\s+to|results?\s+in|resulted\s+in|triggers?|brings?\s+about|brings?|brought|gives?|makes?|made|make|stops?|stopped)\s+(.+)$/i;
const NUM: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10 };

type Read = { claim: Claim } | { cause: Cause } | { advice: Advice } | { steps: Steps; at?: number } | { pref: Pref } | { was: Was } | { tried: Tried } | { like: Like };

/* how something tried went: it worked, or it did not */
const WENT_OK = /^(?:(?:really\s+|finally\s+)?(?:worked|helped)|fixed\b|solved\b|did\s+the\s+trick|sorted\s+it(?:\s+out)?|cured\s+it|was\s+(?:the\s+)?(?:fix|answer|solution))/i;
const WENT_BAD = /^(?:(?:did\s+not|didn't|does\s+not|doesn't|never)\s+(?:really\s+)?(?:help|work|fix|do\s+anything|change\s+anything|solve)|failed|made\s+(?:it|things|\w+)\s+worse|was\s+(?:no|not\s+(?:any|much))\s+(?:help|use|good)|had\s+no\s+effect|was\s+useless|changed\s+nothing|did\s+nothing|was\s+a\s+waste)/i;
const WHEN_SAID = /\s+(?:last\s+\w+|yesterday|earlier(?:\s+today)?|before|already|this\s+(?:morning|week|evening)|once|twice|a\s+while\s+ago|recently|today|again)\b/gi;
/** "I trimmed the wick last week and it did not help", "Cleaning the glass fixed it", "That worked": what was tried
 *  and whether it worked; act "" when it is what was last advised ("that"). */
function readTried(t: string, said: string, at: number): Tried | null {
  let m: RegExpExecArray | null, act = '', went = '';
  if ((m = /^(?:i|we)\s+(?:tried\s+|already\s+tried\s+)?(.+?)\s*,?\s+(?:(?:and|but)\s+(?:it|that|this)|which|but\s+it)\s+(.+)$/i.exec(t))) { act = m[1]; went = m[2]; }
  else if ((m = /^(?:that|this|it|doing\s+that)\s+(.+)$/i.exec(t))) went = m[1];
  else if ((m = /^(\S+ing\b.*?|.{1,40}?)\s+((?:did\s+not|didn't|does\s+not|doesn't|never)\s+(?:really\s+)?(?:help|work|fix|solve)\b.*|fixed\s+.{1,40}|solved\s+.{1,40}|did\s+the\s+trick.*|(?:really\s+)?(?:worked|helped)\b.*|failed.*|made\s+\S+\s+worse.*|had\s+no\s+effect.*|changed\s+nothing.*|did\s+nothing.*)$/i.exec(t))) {
    /* a plain subject ("The pump worked") is no trial: only "doing something", or "X fixed it" */
    if (!/^\S+ing\b/i.test(m[1]) && !/^(?:fixed|solved)\s+(?:it|that|the\s+problem)$/i.test(m[2])) return null;
    act = m[1]; went = m[2];
  } else return null;
  went = went.replace(WHEN_SAID, '').trim();
  const ok = WENT_OK.test(went) ? true : WENT_BAD.test(went) ? false : null;
  if (ok === null) return null;
  act = act.replace(WHEN_SAID, '').replace(/^(?:tried|already\s+tried)\s+/i, '').trim();
  return { act, ac: content(act), ok, ctx: [], said, at };
}

/** "Dorrin used to guard the gate", "Dorrin no longer guards it", "The bridge was closed until last spring": what held
 *  and doesn't now, kept said as if it still held ("Dorrin guards the gate") */
function readWas(t: string, said: string, at: number): Was | null {
  /* not "I'm used to the noise" (being used to something), not "sleeps until 9" (a time of day) */
  if (!/\b(?:used\s+to|no\s+longer|any\s*more|formerly|until\s+(?:last|recently|a\s+\w+\s+ago))/i.test(t) || /\b(?:am|'m|is|are|was|were|be|been|get|got|getting)\s+used\s+to\b/i.test(t)) return null;
  let base = t.replace(/\s+until\s+(?:last|recently|a\s+\w+\s+ago)[^,]*$/i, '').replace(/\b(?:stayed|remained|kept)\s+(?=\w)/i, 'was ').replace(/\bformerly\s+/i, '').replace(/\bused\s+to\s+/i, '').replace(/\bno\s+longer\s+/i, '');
  /* "..., but she doesn't anymore": the rest only says it ended */
  base = base.replace(/\s*,?\s+(?:but|and)\s+(?:\S+\s+)?(?:doesn't|does\s+not|don't|do\s+not|isn't|is\s+not|aren't|no\s+longer|not|now)\b.*$/i, '').replace(/\s*;.*$/, '');
  if (/\bany\s*more\b/i.test(base)) base = base.replace(/\s*\bany\s*more\b/i, '').replace(/\b(?:doesn't|does\s+not)\s+(\w+)/i, (_x, v: string) => third(v)).replace(/\b(?:don't|do\s+not)\s+/i, '').replace(/\b(is|are|was|were)(?:n't|\s+not)\b/i, '$1');
  base = base.trim();
  const bc = content(base);
  return bc.length >= 2 ? { base, bc, said, at } : null;
}

/** "A Brindle is like a Morrow", "Brindles are similar to Morrows", "A Brindle resembles a Morrow" */
function readLike(t: string, said: string, at: number): Like | null {
  const m = /^(.+?)\s+(?:(?:is|are)\s+(?:(?:very|much|quite|a\s+lot|a\s+bit|rather|just|somewhat|a\s+little)\s+)?(?:like|similar\s+to|akin\s+to|comparable\s+to)|resembles?)\s+(.+)$/i.exec(t);
  if (!m || toks(m[1]).length > 4 || toks(m[2]).length > 4 || PRONOUN.test(toks(m[1])[0] ?? '')) return null;
  const bare = (x: string) => x.replace(/^(?:a|an|the)\s+/i, '').trim();
  const a = key(toks(m[1])), b = key(toks(m[2]));
  return a && b && a !== b ? { a, as: bare(m[1]), b, bs: bare(m[2]), said, at } : null;
}
/* a sentence's first word said as an order ("Wet it and dry it", "Water the beds"): a verb in its own base form, not
   followed by a verb of its own ("water floods" is a subject and its verb) */
const orders = (rest: string) => {
  if (IMP.test(rest)) return true;
  const [w0 = '', nx0 = ''] = toks(rest);
  const w = w0.toLowerCase(), nx = nx0.toLowerCase();
  /* "Fish swim", "Thin hair can...": a subject and its verb, not an order; "Open the vent", "Forget what...": an order */
  return !DET.has(w) && !PRONOUN.test(w) && lemma(w) === w && inTable(lex.v, w) && !THIRD(nx0) && !AUXISH(nx) && !/^(?:on|in|at|of|from|with|near|by|for|to|over|under|into|and|or|but|is|are|was|were)$/.test(nx) && (DET.has(nx) || PRONOUN.test(nx) || (!canVerb(nx) && !isAdj(w)));
};

const cause = (cs: string, es: string, said: string, at: number): Cause => ({ c: content(cs), cs: cs.trim(), e: content(es), es: es.trim(), said, at });

/** One sentence read into what it teaches (several things for "X is a Y that Zs"), or nothing. `last`: the sentence
 *  taught before it (a numbered step belongs to what was being described). */
function readOne(sentence: string, at: number, last: string): Read[] {
  const said = clean(sentence).replace(/[.!]+$/, '');
  /* "at seven o'clock, not six": the correction's own "not" goes */
  const t = unfix(said).replace(/,\s+not\s+[^,]+(?=,|$)/i, '').replace(/^(?:now|these\s+days|nowadays)\s*,?\s+/i, '').trim();
  if (!t || /\?\s*$/.test(t) || t.split(' ').length > 40) return [];
  let m: RegExpExecArray | null;
  /* a preference */
  if ((m = /^i\s+(?:prefer|like|love|enjoy)\s+(.+?)\s+(?:over|to|more than|better than|rather than|instead of)\s+(.+)$/i.exec(t)) ||
      (m = /^i(?:'d| would)\s+rather\s+(?:have\s+)?(.+?)\s+than\s+(.+)$/i.exec(t))) return [{ pref: { a: m[1].trim(), b: m[2].trim(), sign: 1, said, at } }];
  if ((m = /^i\s+(?:can't|cannot|can not)\s+(?:stand|bear)\s+(.+?)(?:\s*,?\s+because\b.*)?$/i.exec(t)) || (m = /^i\s+(?:don't|do not|really don't|never)\s+(?:like|enjoy|want)\s+(.+?)(?:\s*,?\s+because\b.*)?$/i.exec(t)) || (m = /^i\s+(?:dislike|hate|detest|loathe)\s+(.+?)(?:\s*,?\s+because\b.*)?$/i.exec(t))) return [{ pref: { a: m[1].trim(), sign: -1, said, at } }];
  if ((m = /^i\s+(?:really\s+)?(?:like|love|enjoy|prefer|adore)\s+(.+?)(?:\s*,?\s+but\b.*)?$/i.exec(t))) return [{ pref: { a: m[1].trim().replace(/^my\s+/i, ''), sign: 1, said, at } }];
  /* what was tried and how it went; what held once and doesn't now; one thing like another */
  const tried = readTried(t, said, at);
  if (tried) return [{ tried }];
  const was = readWas(t, said, at);
  if (was) return [{ was }];
  const like = readLike(t, said, at);
  if (like) return [{ like }];
  /* how to tell it worked: "You know the stove is lit when the chimney hums" */
  if ((m = /^(?:you(?:'ll|\s+will|\s+can|\s+should)?\s+(?:know|tell|see)|the\s+sign\s+(?:that|of))\s+(?:that\s+)?(.+?)\s+(?:when|if|once|because|by)\s+(.+)$/i.exec(t))) return [{ advice: { c: content(m[1]), cs: m[1].trim(), a: m[2].trim(), k: 'check', said, at } }];
  /* how to do something: "To X, (first) A, then B, (and finally) C" */
  if ((m = /^(?:to|in order to|how to)\s+(.+?)\s*[,:]\s*(.+)$/i.exec(t))) {
    const steps = stepsIn(m[2]);
    if (steps.length >= 2) return [{ steps: { g: content(m[1]), gs: m[1].trim(), steps, said, at } }];
  }
  /* "First the elders light the lantern, then the children carry it...": the steps of what was being described */
  if (/^(?:first|firstly)\b/i.test(t) && /\b(?:then|finally|next|after\s+that)\b/i.test(t) && last) {
    const steps = stepsIn(t);
    if (steps.length >= 2) return [{ steps: { g: content(last), gs: last.replace(/[.!]+$/, ''), steps, said, at } }];
  }
  /* a numbered step ("Step one is to boil the sap", "The last step is to cool the beads"): part of what was described */
  if ((m = /^(?:step\s+(\w+)|the\s+(\w+)\s+step|(first|next|then|finally|lastly)),?\s+(?:is\s+)?(?:to\s+)?(.+)$/i.exec(t)) && (m[1] || m[2] || m[3])) {
    const word = (m[1] ?? m[2] ?? m[3]).toLowerCase();
    const n = NUM[word] ?? (/^\d+$/.test(word) ? Number(word) : /^(?:last|final|finally|lastly)$/.test(word) ? 99 : /^(?:next|then)$/.test(word) ? 50 : 0);
    if (n) return [{ steps: { g: content(last), gs: last.replace(/[.!]+$/, ''), steps: [m[4].replace(/[.,]+$/, '').trim()], said, at }, at: n }];
  }
  /* an order ("Combine the invoices and add a watermark") asks for something to be done: it teaches nothing */
  if (orders(t) && !/^(?:to|in\s+order\s+to)\b/i.test(t)) return [];
  /* "if this, then that": a cause, a cause to look for, or what to do */
  /* "Unless the head elder is present, the lantern cannot be lit": so, except when the condition holds */
  if ((m = /^unless\s+(.+?)\s*,\s*(.+)$/i.exec(t)) || (m = /^(.+?)\s*,?\s+unless\s+(.+)$/i.exec(t))) {
    const [cond, main] = /^unless/i.test(t) ? [m[1], m[2]] : [m[2], m[1]];
    const cs = readClaim(main, said, at).map(c => ({ ...c, if: cond.trim(), unless: true }));
    if (cs.length) return cs.map(claim => ({ claim }));
  }
  if ((m = /^(?:if|when|whenever|once|should|in\s+case(?:\s+of)?|in\s+the\s+event\s+(?:of|that)|after|before|during|in|on)\s+(.+?)(?:\s*,\s*|\s+then\s+)(?:then\s+)?(.+)$/i.exec(t))) {
    const cond = m[1].trim(), rest = m[2].trim();
    const by = CAUSE_AFTER.exec(rest);
    if (by) return [{ cause: cause(rest.slice(by[0].length), cond, said, at) }];
    if (orders(rest)) {
      const lead = /^(before|after)\b/i.exec(t)?.[1].toLowerCase() as 'before' | 'after' | undefined;
      return [{ advice: { c: content(cond), cs: cond, a: rest, ...(lead ? { k: lead } : {}), said, at } }];
    }
    if (/^(?:if|when|whenever|once|should|in\s+case|in\s+the\s+event|after)\b/i.test(t)) return [{ cause: cause(cond, rest, said, at) }, ...readClaim(rest, said, at).map(c => ({ claim: { ...c, if: cond } }))];
  }
  if ((m = /^(.+?)\s+(?:is|are|was|were|can be|may be|is often|is usually)\s+caused\s+by\s+(.+)$/i.exec(t))) return [{ cause: cause(m[2], m[1], said, at) }];
  if ((m = /^(.+?)\s*,?\s+(?:happens?\s+|occurs?\s+)?because(?:\s+of)?\s+(.+)$/i.exec(t))) return [{ cause: cause(m[2], m[1], said, at) }, ...readClaims(m[1], said, at)];
  if ((m = CAUSE_VERB.exec(t)) && !/^(?:every|all|each|no|not)\b/i.test(t)) {
    /* "Ice stops the water wheel": what stops is the effect */
    const es = /^stop/i.test(m[2]) ? `${m[3]} stops` : m[3];
    /* not inside "a clock that has stopped" or after "is", "has": there it is not the sentence's verb */
    const before = toks(m[1]);
    if (!before.some(w => /^(?:that|which|who)$/i.test(w)) && !AUXISH(before.at(-1) ?? '')) return [{ cause: cause(m[1], es, said, at) }];
  }
  /* "the loom runs slowly when the belt is loose": the condition after */
  if ((m = /^(.+?)\s+(?:when|whenever|if|once|after)\s+(.+)$/i.exec(t)) && toks(m[1]).length >= 2) {
    const head = subjectOf(m[1]);
    const cond = m[2].replace(/^(?:it|they)(?:'s|\s+is|\s+are|'re)?\s+/i, `${head} `).replace(/^(?=heated|cooled|wet|dry|broken|damaged|cracked|frozen|opened|closed)/i, `${head} `);
    return [{ cause: cause(cond === m[2] && !/\s/.test(m[2]) ? `${head} ${m[2]}` : cond, m[1], said, at) }, ...(/^(?:if|once)\b/i.test(t.slice(m[1].length + 1)) ? readClaim(m[1], said, at).map(c => ({ claim: { ...c, if: m![2].trim() } })) : [])];
  }
  return readClaims(t, said, at);
}

/* the words a pronoun at the start of a clause stands for: the subject of what was said just before */
const PRON = /^(it|its|he|she|they|their|his|her|them)\b\s*/i;
function antecedent(prev: string): string {
  const t = unfix(clean(prev)).replace(/[.!]+$/, '').replace(/^(?:now|these\s+days|nowadays|today)\s*,?\s+/i, '');
  if (PRON.test(t)) return '';
  const c = readClaim(t, t, 0)[0];
  if (c && c.s !== '*') return c.q === 'one' ? c.ss : (/^(?:a|an|the)\s/i.test(t) ? `${/^the\s/i.test(t) ? 'the' : 'a'} ${c.ss}` : c.ss);
  const s = subjectOf(t.replace(/^(?:if|when|once|to)\s+\S+\s+/i, ''));
  return toks(s).length <= 5 ? s : '';
}
/** One sentence as the clauses it says one by one ("X, but Y; Z", "X, so Y"), each pronoun at a clause's start put back
 *  as what it stands for ("It is powered by a crank" -> "The Pellick press is powered by a crank"). A sentence that reads
 *  whole as a procedure, a condition, a trial or a past state is kept whole. */
function clausesOf(sentence: string, prev: string): string[] {
  const t = clean(sentence).replace(/[.!]+$/, '');
  const whole = readOne(t, 0, prev);
  const plain = !whole.length || whole.every(x => 'claim' in x);
  const parts = plain ? t.split(/\s*;\s*|,\s+(?:but|so|and\s+so|except\s+that|whereas|while)\s+(?!(?:it|that|this|which)\s+(?:did|didn't|does|doesn't|worked|helped|failed|was)\b)/i).filter(Boolean) : [t];
  const out: string[] = [];
  let before = prev;
  for (const p0 of parts) {
    let p = p0.replace(/^(?:and|but|so|now)\s*,?\s+/i, '');
    const pm = PRON.exec(p);
    if (pm) {
      const who = antecedent(before);
      if (who) p = /^(?:its|their|his|her)$/i.test(pm[1]) ? `${who}'s ${p.slice(pm[0].length)}` : `${who} ${p.slice(pm[0].length)}`;
    }
    out.push(p.charAt(0).toUpperCase() + p.slice(1));
    before = p;
  }
  return out.length > 1 && out.slice(1).every(x => !readOne(x, 0, '').length) ? [t] : out;
}
/** "X, not Y" said as a correction: each taught sentence with Y in it, said again with X in Y's place (the words of X
 *  lined up with Y by the words around Y: "heated for three hours" -> "four hours, not three" -> "for four hours") */
function substitute(b: Book, sentence: string): string[] {
  const t = unfix(clean(sentence)).replace(/[.!]+$/, '');
  const m = /^(.*?)\s*,\s+not\s+(?:a\s+|an\s+|the\s+)?([^,]+?)(?:\s*,.*)?$/i.exec(t);
  if (!m) return [];
  const y = m[2].trim(), k = toks(y).length, pre = toks(m[1]);
  if (!k || k > 3 || pre.length < k) return [];
  const out: string[] = [];
  for (const x of taught(b)) {
    const at = new RegExp(`(^|\\s)${y.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=\\s|$)`, 'i').exec(x.said);
    if (!at) continue;
    const ws = toks(x.said), i = toks(x.said.slice(0, at.index + at[1].length)).length;
    const after = ws[i + k]?.toLowerCase(), before = ws[i - 1]?.toLowerCase();
    let j = pre.length - k;
    for (let n = 0; n + k <= pre.length; n++) if ((after && pre[n + k]?.toLowerCase() === after) || (before && pre[n - 1]?.toLowerCase() === before)) { j = n; break; }
    const put = pre.slice(j, j + k).join(' ');
    if (put.toLowerCase() === y.toLowerCase()) continue;
    out.push(`${x.said.slice(0, at.index + at[1].length)}${put}${x.said.slice(at.index + at[0].length)}`);
    for (const k2 of TAUGHT) (b[k2] as Told[]) = (b[k2] as Told[]).filter(z => z.said !== x.said);
    b.history.push({ said: x.said, at: Date.now(), by: sentence });
  }
  return out;
}

/** the steps in "first A, then B, and finally C" or "A, B, and C" (a list of orders) */
function stepsIn(s: string): string[] {
  const parts = s.split(/\s*(?:,|;)?\s*(?:and\s+)?(?:then|after\s+that|next|finally|lastly|and\s+finally)\s*,?\s+|\s*;\s*|\.\s+/i).map(x => x.replace(/^(?:first|firstly|start\s+by|begin\s+by)\s*,?\s*/i, '').replace(/[.,]+$/, '').trim()).filter(Boolean);
  /* "loosen the bolt, level the legs": each part said as an order is a step of its own */
  return parts.flatMap(x => { const sub = x.split(/\s*,\s*(?:and\s+)?/).map(y => y.trim()).filter(Boolean); return sub.length > 1 && sub.every(y => orders(y)) ? sub : [x]; });
}

/* the subject's words of a clause, for "it" in its condition ("pellow cracks when it's heated") */
function subjectOf(s: string): string {
  const ws = toks(s);
  const v = ws.findIndex((w, i) => i > 0 && (AUXISH(w) || /^\p{Ll}/u.test(w) && canVerb(w) && !isAdj(w) && !isAdv(w)));
  return ws.slice(0, v > 0 ? v : 1).join(' ');
}

const PRONOUN = /^(?:i|you|it|this|that|he|she|they|we|there|here|what|who|which|my|your|me|let|please|ok|okay|yes|no|thanks|thank)$/i;
const THIRD = (w: string) => w.length > 3 && /[^s]s$/.test(w) && !/(?:ss|us|is|ous)$/i.test(w) && /^\p{Ll}/u.test(w);
const RELATIVE = /^(?:that|which|who|whose|with|without|in|on|at|near|from|of|for|by|where|living|having)$/i;

/** "X, and Y": each part that reads alone */
function readClaims(t: string, said: string, at: number): Read[] {
  const parts = t.split(/,?\s+and\s+(?=(?:the|a|an|\p{Lu})\S*\s+\S+\s)/u);
  const out: Read[] = [];
  for (const p of parts) for (const c of readClaim(p, said, at)) out.push({ claim: c });
  return out;
}

/** "Every Zeron requires a blue crystal to operate", "Alpha is a Zeron", "Penguins cannot fly", "Not all X Y",
 *  "Yaffs that are sick grow thin hair": the claims a sentence makes (several for "X is a Y that Zs") */
function readClaim(t: string, said: string, at: number): Claim[] {
  /* "Nothing that is quiet is loud", "Everyone who lives in the vale keeps goats": a rule about anything so narrowed */
  const any = /^(nothing|no\s*one|nobody|everything|everyone|everybody|anything|anyone|anybody)\s+(?=(?:that|who|which)\s)/i.exec(t);
  if (any) return readClaim(`${/^no/i.test(any[1]) ? 'no' : 'every'} thing ${t.slice(any[0].length)}`, said, at).map(c => c.s === 'thing' ? { ...c, s: '*', ss: /one|body/i.test(any[1]) ? 'anyone' : 'anything' } : c);
  let ws = toks(t);
  /* "is able to X", "is allowed to X": can X */
  const joined = ws.join(' ').replace(/\b(?:is|are|was|were)\s+(not\s+)?(?:able|allowed|permitted)\s+to\b/gi, (_x, n: string | undefined) => n ? 'cannot' : 'can');
  ws = joined.split(' ');
  if (ws.length < 2) return [];
  let i = 0, q: Claim['q'] = 'one', flip = false, generic = false;
  const w0 = ws[0].toLowerCase();
  if (w0 === 'not' && /^(?:all|every|each)$/i.test(ws[1] ?? '')) { q = 'notall'; i = 2; }
  else if (/^(?:every|each|all|any|most|usually)$/.test(w0)) { q = 'all'; i = 1; }
  else if (w0 === 'no') { q = 'all'; flip = true; i = 1; }
  else if (/^(?:some|many)$/.test(w0)) { q = 'notall'; flip = true; i = 1; }
  else if (/^(?:a|an|the)$/.test(w0)) { generic = true; i = 1; }
  if (q !== 'one' && /^(?:of)$/i.test(ws[i] ?? '')) i++;
  if (q !== 'one' && /^(?:the)$/i.test(ws[i] ?? '')) i++;
  if (i >= ws.length || PRONOUN.test(ws[i])) return [];
  /* the subject: its head, then a "that ..." / "with ..." / "in ..." part that narrows it */
  let j = i;
  let named = false;
  if (q === 'one' && !generic && /^\p{Lu}/u.test(ws[0])) {
    j = 1;
    while (j < ws.length && (/^\p{Lu}/u.test(ws[j]) || /^\d+$/.test(ws[j])) && !AUXISH(ws[j])) j++;
    const next = ws[j] ?? '';
    /* one word that looks plural, said with a plural verb ("Penguins cannot fly", "Glimmers are plants"): a kind */
    if (j === 1 && plural(ws[0]) && !/^(?:is|was|has|does|doesn't|isn't|wasn't|hasn't)$/i.test(next) && !THIRD(next)) generic = true;
    else named = true;
    /* "Thrumweed flowers are poisonous": a word before "are" belongs to the subject */
    while (j < ws.length - 1 && !AUXISH(ws[j]) && !RELATIVE.test(ws[j]) && AUXISH(ws[j + 1]) && !/^(?:not|never)$/i.test(ws[j + 1])) { j++; named = false; generic = true; }
  } else {
    j = i + 1;
    while (j < ws.length && !RELATIVE.test(ws[j]) && !AUXISH(ws[j]) && !(THIRD(ws[j]) && !AUXISH(ws[j + 1] ?? '')) && !(plural(ws[j - 1]) && canVerb(ws[j]) && !isAdj(ws[j]))) j++;
  }
  const head = ws.slice(i, j);
  if (!head.length || head.length > 4 || j >= ws.length) return [];
  /* the narrowing part: up to the main verb, past the part's own verb and what follows it */
  let r: string[] | undefined;
  if (RELATIVE.test(ws[j]) && j > i) {
    const start = j;
    let k = j + 1, seenVerb = /^(?:with|without|in|on|at|near|from|of|for|by|having|living)$/i.test(ws[j]) ? 1 : 0;
    for (; k < ws.length; k++) {
      const w = ws[k];
      const verby = AUXISH(w) || (/^\p{Ll}/u.test(w) && canVerb(w) && !isAdv(w) && !(isAdj(w) && !THIRD(w)) && !DET.has(w.toLowerCase()));
      if (!seenVerb) { if (verby) seenVerb = 2; continue; }
      if (seenVerb === 2 && (AUXISH(w) || verby && k > start + 2 && !/ed$/.test(w))) { if (!AUXISH(ws[k - 1]) || MODAL.has(w.toLowerCase()) || NEG_AUX[w.toLowerCase()]) break; continue; }
      if (seenVerb === 2) continue;
      if (AUXISH(w) || (verby && (THIRD(w) || plural(head.at(-1) ?? '') || generic || q !== 'one'))) break;
    }
    if (k >= ws.length) return [];
    r = stems(ws.slice(start + 1, k).filter(w => !/^(?:is|are|was|were|has|have|had|been|be)$/i.test(w)).join(' '));
    j = k;
    if (q === 'one') { q = 'all'; generic = true; }
  }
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
    if (/^(?:has|have|had)$/.test(w) && k + 1 < ws.length && /(?:ed|en)$/i.test(ws[k + 1])) continue;
    if (SKIP.has(w)) continue;
    break;
  }
  if (k >= ws.length) return [];
  const sKey = key(head);
  if (!sKey) return [];
  const base: Omit<Claim, 'v' | 'vl' | 'o' | 'os'> = { q, s: sKey, ss: head.join(' '), neg, said, at, ...(r?.length ? { r } : {}), ...(w0 === 'most' ? { most: true } : {}) };
  const out: Claim[] = [];
  /* "belongs to the dusk-crawler family", "is a kind of vine": what kind it is */
  const kindOf = /^(?:a\s+)?(?:kind|type|sort|form|member|variety|species|breed)\s+of\s+(?:the\s+)?(.+)$/i.exec(ws.slice(k).join(' '));
  const belongs = !be && /^belongs?$|^belonged$/i.test(ws[k]) ? /^to\s+(?:the\s+)?(.+?)\s+(?:family|group|class|order|kind|tribe|line|genus|type)\b/i.exec(ws.slice(k + 1).join(' ')) : null;
  if ((be && kindOf) || belongs) {
    const rest = toks((kindOf ?? belongs)![1]);
    return [...out, ...kinds(base, rest, named)];
  }
  if (be) {
    const rest = ws.slice(k);
    if (/^(?:a|an)$/i.test(rest[0]) && rest.length > 1) return [...out, ...kinds(base, rest.slice(1), named)];
    /* "Glimmers are plants": a plural noun after a plural subject names a kind */
    if (!named && rest.length === 1 && plural(rest[0]) && !isAdj(rest[0]) && (plural(head[head.length - 1]) || q !== 'one')) return [{ ...base, v: 'isa', vl: '', o: key(rest), os: `a ${sing(rest[0].toLowerCase())}` }];
    if (rest.length > 8) return [];
    return [{ ...base, v: 'be', vl: '', o: key(rest.filter((w, n) => !(n === 0 && /^(?:in|on|at|near|from|by)$/i.test(w)) || rest.length === 1)), os: rest.join(' ') }];
  }
  const verb = ws[k];
  if (!/^\p{L}+$/u.test(verb) || DET.has(verb.toLowerCase())) return [];
  const vl = lemma(verb);
  let rest = ws.slice(k + 1);
  let why: string | undefined, whys: string | undefined;
  const to = rest.findIndex((w, n) => n > 0 && /^to$/i.test(w) && rest[n + 1] && !DET.has(rest[n + 1].toLowerCase()) && canVerb(rest[n + 1]));
  if (to > 0) { whys = rest.slice(to).join(' '); why = lemma(rest[to + 1]); rest = rest.slice(0, to); if (/^order$/i.test(rest.at(-1) ?? '') && /^in$/i.test(rest.at(-2) ?? '')) rest = rest.slice(0, -2); }
  if (rest.length > 10) return [];
  const os = rest.join(' ');
  /* "runs on fresh water": the preposition stays in the words, not in the key */
  const o = key(rest.filter((w, n) => !(n === 0 && /^(?:on|in|at|to|with|from|into|onto|through|by|for|over|under|during|across|around)$/i.test(w))));
  return [{ ...base, v: relKey(modal, vl), vl, o, os, ...(why ? { why, whys } : {}) }];
}

/** "Alpha is a small burrowing animal that lives on Varrow": a kind (animal), what it is like (small, burrowing), and
 *  what the rest says (Alpha lives on Varrow); "a marsh town" is a kind of town too. */
function kinds(base: Omit<Claim, 'v' | 'vl' | 'o' | 'os'>, np: string[], named: boolean): Claim[] {
  const cut = np.findIndex((w, n) => n > 0 && RELATIVE.test(w));
  const core = cut > 0 ? np.slice(0, cut) : np;
  const tail = cut > 0 ? np.slice(cut) : [];
  let h = core.length - 1;
  const mods: string[] = [];
  while (h > 0 && (isAdj(core[0]) || /ing$/i.test(core[0]) || /-/.test(core[0])) && !DET.has(core[0].toLowerCase())) { mods.push(core.shift()!); h--; }
  const kindKey = key(core);
  const said = `a${/^[aeiou]/i.test(core.join(' ')) ? 'n' : ''} ${[...mods, ...core].join(' ')}${tail.length ? ` ${tail.join(' ')}` : ''}`;
  const out: Claim[] = [{ ...base, v: 'isa', vl: '', o: kindKey, os: said }];
  for (const a of mods) out.push({ ...base, v: 'be', vl: '', o: a.toLowerCase(), os: a.toLowerCase() });
  /* "a marsh town" is a town: said as a rule about the kind, once */
  if (core.length > 1 && !base.neg) out.push({ q: 'all', s: kindKey, ss: core.join(' '), v: 'isa', vl: '', o: key(core.slice(-1)), os: `a ${sing(core.at(-1)!.toLowerCase())}`, neg: false, said: base.said, at: base.at });
  if (tail.length && !base.neg) {
    const subject = named ? base.ss : `${base.q === 'all' ? 'every ' : ''}${base.ss}`;
    const rel = /^(?:that|which|who)$/i.test(tail[0]) ? tail.slice(1) : ['is', ...tail];
    for (const c of readClaim(`${subject} ${rel.join(' ')}`, base.said, base.at)) out.push(c);
  }
  return out;
}

/** Reads what you taught, keeps it, and says back what was kept; null when nothing in it reads as a lesson. */
export async function learn(text: string, now = Date.now(), src?: string[]): Promise<string | null> {
  await loadLex();
  const b = book();
  const r = absorb(b, text, now, src);
  if (!r) return null;
  save(b);
  return [`Got it: ${r.said.join('. ')}.`, ...r.notes].join(' ');
}
const sentencesOf = (text: string) => clean(text).split(/(?<=[.!])\s+(?=\p{Lu})/u).filter(Boolean);
/** What a text teaches, kept in `b` (not saved): the sentences kept and notes on what they replaced; null for none. */
const ASKS = /\?$|^(?:how|what|why|when|where|who|which)\s+(?:do|does|did|is|are|was|were|can|could|should|would|will|has|have|to|much|many|long|often|about)\b|^(?:can|could|should|would|do|does|did|is|are|will)\s+(?:i|you|we|they|it|he|she|there|this|that|my)\b|,\s*(?:so|anyway|anyways)\s+(?:how|what|why|where|when|which|can|could|should)\b/i;
function absorb(b: Book, text: string, now: number, src?: string[]): { said: string[]; notes: string[] } | null {
  const last = () => [...b.claims, ...b.causes, ...b.advice, ...b.steps, ...b.tried].sort((x, y) => y.at - x.at)[0]?.said ?? '';
  const reads: { s: string; r: Read[] }[] = [];
  for (const sentence of sentencesOf(text)) for (const s of clausesOf(sentence, last())) {
    /* a question, with or without its "?", is asked, not taught ("how do I get it running again") */
    if (ASKS.test(s.trim())) continue;
    reads.push({ s, r: readOne(s, now, last()) });
    /* "the tool is called a whistlehook, not a whistlepick": what was said with the wrong word, said again right */
    if (FIX.test(clean(sentence))) for (const again of substitute(b, sentence)) reads.push({ s: again, r: readOne(again, now, last()) });
  }
  if (!reads.some(x => x.r.length)) return null;
  const said: string[] = [], notes: string[] = [];
  let kept = 0;
  for (const { s, r } of reads) {
    if (!r.length) { notes.push(`I couldn't read "${s.replace(/[.!]+$/, '')}" as something to keep.`); continue; }
    const fix = FIX.test(clean(s));
    for (const x of r) {
      if (src) {
        const v = Object.values(x)[0] as Told; v.src = src;
        /* a teacher never replaces what you told: not your advice for the same case, nor your steps for the same task */
        const yours = (y: Told) => !y.src || y.src.includes('you');
        if ('advice' in x && b.advice.some(y => yours(y) && y.k === x.advice.k && covers(y.c, x.advice.c) && covers(x.advice.c, y.c))) continue;
        if ('steps' in x && !x.at && b.steps.some(y => yours(y) && covers(y.g, x.steps.g) && covers(x.steps.g, y.g))) continue;
        if ('claim' in x && b.claims.some(y => yours(y) && y.s === x.claim.s && y.v === x.claim.v && y.q === x.claim.q && y.o === x.claim.o && y.neg !== x.claim.neg)) continue;
        kept++;
      }
      if ('claim' in x) {
        const c = x.claim;
        const like = (y: Claim) => y.s === c.s && y.v === c.v && y.q === c.q && JSON.stringify(y.r ?? []) === JSON.stringify(c.r ?? []);
        const opposite = b.claims.filter(y => like(y) && y.o === c.o && y.neg !== c.neg);
        const replaced = fix ? b.claims.filter(y => like(y) && y.neg === c.neg && y.o !== c.o && c.v !== 'isa') : [];
        const gone = [...opposite, ...replaced];
        b.claims = b.claims.filter(y => !gone.includes(y) && !(like(y) && y.o === c.o && y.neg === c.neg));
        b.claims.push(c);
        if (gone.length) { notes.push(`That replaces what you told me before: "${quote(gone[0].said)}".`); for (const y of gone) b.history.push({ said: y.said, at: now, by: c.said, ...(y.src ? { src: y.src } : {}) }); }
        /* said again as so now: no longer past */
        const cc = content(unfix(clean(c.said)));
        b.was = b.was.filter(y => !sameWords(y.bc, cc));
        /* "yaffs that are sick grow thin hair": also a cause, sick -> thin hair, for "why" and "what happens" */
        if (c.r?.length && c.v !== 'isa') {
          const ws = toks(unfix(clean(s)));
          /* split at the main verb (with its modal or "not"), after the part that narrows the subject */
          const rel = ws.findIndex(w => RELATIVE.test(w));
          let k = ws.findIndex((w, i) => i > rel && bases(w).includes(c.vl));
          while (k > 0 && /^(?:can|cannot|can't|may|might|will|would|must|could|should|doesn't|don't|does|do|never|not|usually|often|always|sometimes)$/i.test(ws[k - 1])) k--;
          const cut = k > 0 ? k : ws.length;
          b.causes.push({ c: [...new Set([...content(c.ss), ...content(ws.slice(0, cut).join(' '))])], cs: ws.slice(0, cut).join(' '), e: [...new Set([...content(c.ss), ...content(ws.slice(cut).join(' '))])], es: ws.slice(cut).join(' '), said: c.said, at: c.at, ...(c.src ? { src: c.src } : {}) });
        }
      } else if ('cause' in x) { b.causes = b.causes.filter(y => !(y.cs.toLowerCase() === x.cause.cs.toLowerCase() && y.es.toLowerCase() === x.cause.es.toLowerCase())); b.causes.push(x.cause); }
      else if ('advice' in x) { b.advice = b.advice.filter(y => !(y.k === x.advice.k && covers(y.c, x.advice.c) && covers(x.advice.c, y.c))); b.advice.push(x.advice); }
      else if ('was' in x) {
        /* what held and doesn't now: what was told of it as still so is out of date */
        const w = x.was, same2 = (said: string) => sameWords(w.bc, content(unfix(clean(said))));
        const old = b.claims.filter(y => same2(y.said));
        if (old.length) { b.claims = b.claims.filter(y => !old.includes(y)); for (const y of old) b.history.push({ said: y.said, at: now, by: w.said }); notes.push(`So "${quote(old[0].said)}" is out of date now.`); }
        b.was = b.was.filter(y => !sameWords(y.bc, w.bc));
        b.was.push(w);
      } else if ('tried' in x) {
        const tr = x.tried, prev = [...b.tried, ...b.advice, ...b.causes, ...b.claims, ...b.steps].sort((p, q) => q.at - p.at)[0];
        /* "that worked": what was last advised */
        if (!tr.act) { const a = [...b.advice].sort((p, q) => q.at - p.at)[0]; if (!a) continue; tr.act = a.a; tr.ac = content(a.a); }
        /* what it was tried for: what was being talked about */
        tr.ctx = prev ? [...new Set([...('ctx' in prev ? (prev as Tried).ctx : []), ...content('cs' in prev ? (prev as Advice).cs : prev.said)])] : [];
        b.tried.push(tr);
      } else if ('like' in x) { b.likes = b.likes.filter(y => !(y.a === x.like.a && y.b === x.like.b)); b.likes.push(x.like); }
      else if ('steps' in x) {
        if (x.at) {
          /* a numbered step joins the procedure being described, in its place */
          const open = b.steps.find(y => y.said === x.steps.gs || (y as Steps & { n?: number[] }).n);
          const p = (open ?? { ...x.steps, steps: [], n: [] as number[] }) as Steps & { n?: number[] };
          if (!open) b.steps.push(p);
          p.n = p.n ?? p.steps.map((_, i) => i + 1);
          const at = x.at === 50 ? (p.n.length ? Math.max(...p.n.filter(n => n < 99)) + 1 : 1) : x.at;
          p.steps.push(x.steps.steps[0]); p.n.push(at);
          const order = p.steps.map((st, i) => ({ st, n: p.n![i] })).sort((a, b2) => a.n - b2.n);
          p.steps = order.map(o => o.st); p.n = order.map(o => o.n);
        } else { b.steps = b.steps.filter(y => !(covers(y.g, x.steps.g) && covers(x.steps.g, y.g))); b.steps.push(x.steps); }
      } else { const p = x.pref; b.prefs = b.prefs.filter(y => !(y.a.toLowerCase() === p.a.toLowerCase() || (p.b && y.a.toLowerCase() === p.b.toLowerCase() && y.b?.toLowerCase() === p.a.toLowerCase()))); b.prefs.push(p); }
    }
    said.push(cap(quote(s)));
  }
  if (src && !kept) return null;
  return { said, notes };
}

/** Forgets what was taught about something ("forget that every Zeron requires a blue crystal", "forget what I taught
 *  you about Zerons"); the number of things forgotten, or null when the request names nothing taught. */
export async function forget(text: string): Promise<number | null> {
  await loadLex();
  const m = /^\s*(?:please\s+)?(?:forget|unlearn|drop|remove)\s+(?:that\s+|what\s+i\s+(?:told|taught)\s+you\s+about\s+|everything\s+about\s+|about\s+)?(.+?)[.!]?\s*$/i.exec(clean(text));
  if (!m) return null;
  const b = book(), want = content(m[1]);
  if (!want.length) return null;
  const hits = (said: string) => covers(want, content(said));
  const n0 = taught(b).length;
  for (const k of TAUGHT) { const keep = (b[k] as Told[]).filter(x => !hits(x.said)); for (const x of b[k] as Told[]) if (!keep.includes(x)) b.history.push({ said: x.said, at: Date.now(), by: 'forgotten', ...(x.src ? { src: x.src } : {}) }); (b[k] as Told[]) = keep; }
  const n = n0 - taught(b).length;
  if (n) save(b);
  return n || null;
}

// ---------------------------------------------------------------- reasoning over it

const atom = (c: Claim, s: string): Atom => ({ relation: `${c.neg ? '!' : ''}${c.v}`, args: [s, c.o] });
interface World { proofs: Map<string, Proof>; given: Map<string, Claim>; rules: Map<string, Claim>; b: Book }
const keyOf = (a: Atom) => `${a.relation}(${a.args.join(',')})`;
/** Everything that follows from what was taught, with a proof each; `about`: kinds asked of as "a glimmer" (one
 *  member, imagined, named "#glimmer"), with what the question says it is like ("a white-tailed skarn"). */
function world(b: Book, about: { k: string; props?: string[] }[] = []): World {
  const facts: Atom[] = [], given = new Map<string, Claim>(), rules: Rule[] = [], byId = new Map<string, Claim>();
  for (const c of b.claims) {
    if (c.if) continue;
    if (c.q === 'one') {
      const a = atom(c, c.s);
      facts.push(a); given.set(keyOf(a), c);
      /* what is said of a thing is something it is: a premise for rules narrowed to "those in Pell", "those that are sick" */
      if (!c.neg) for (const w of [...stems(c.o), ...(c.vl ? [stem(c.vl)] : [])]) facts.push({ relation: 'prop', args: [c.s, w] });
    } else if (c.q === 'all') {
      const id = `t${rules.length}`, then = atom(c, '?x');
      /* no exception here: when a rule and its opposite both apply, the more particular one wins (beats()) */
      const kindIf = c.s === '*' ? [] : [{ relation: 'isa', args: ['?x', c.s] }];
      if (!kindIf.length && !c.r?.length) continue;
      rules.push({ id, if: [...kindIf, ...(c.r ?? []).map(w => ({ relation: 'prop', args: ['?x', w] }))], then });
      byId.set(id, c);
      if (!c.neg && c.v === 'be') for (const w of stems(c.o)) rules.push({ id: `${id}p${w}`, if: [...kindIf, ...(c.r ?? []).map(x => ({ relation: 'prop', args: ['?x', x] }))], then: { relation: 'prop', args: ['?x', w] } });
    }
  }
  for (const a of about) {
    facts.push({ relation: 'isa', args: [`#${a.k}`, a.k] });
    for (const p of a.props ?? []) facts.push({ relation: 'prop', args: [`#${a.k}`, p] });
  }
  let proofs = new Map<string, Proof>();
  try { proofs = deduce(facts, rules).proofs; } catch { /* past the budget: what is given still answers */ }
  for (const [k, p] of [...proofs]) if (p.fact.relation === 'prop') proofs.delete(k);
  return { proofs, given, rules: byId, b };
}
/** Whether conclusion p overrides its opposite q: what was told of the thing itself beats any rule, and a rule about
 *  a narrower kind, or one with more conditions, beats one about a wider kind ("penguins cannot fly" over "birds can
 *  fly", "white-tailed skarns stay" over "skarns migrate"). Neither: they disagree. */
function beats(w: World, p: Proof, q: Proof): boolean {
  if (!!p.given !== !!q.given) return !!p.given;
  const cp = p.rule ? w.rules.get(p.rule) : undefined, cq = q.rule ? w.rules.get(q.rule) : undefined;
  if (!cp || !cq) return false;
  if (cp.s === cq.s) return (cp.r?.length ?? 0) > (cq.r?.length ?? 0);
  return world(w.b, [{ k: cp.s }]).proofs.has(`isa(#${cp.s},${cq.s})`);
}
/** the sentences a proof rests on, in the order they lead to it */
function because(w: World, p: Proof, out: Claim[] = []): Claim[] {
  for (const f of p.from) because(w, f, out);
  const c = p.rule ? w.rules.get(p.rule) : w.given.get(keyOf(p.fact));
  if (c && !out.includes(c)) out.push(c);
  return out;
}
const by = (c?: Told) => c?.src ? `${list(c.src)} taught me` : 'you told me';
const how = (w: World, p: Proof) => p.given ? `${cap(by(w.given.get(keyOf(p.fact))))} so.` : `I worked that out: ${list(because(w, p).map(c => quote(c.said) + (c.src ? ` (from ${list(c.src)})` : '')))}.`;
const derived = (w: World, s: string) => [...w.proofs.values()].filter(p => p.fact.args[0] === s && (p.given || p.rule?.startsWith('t') && !/p/.test(p.rule.slice(1))));
const claimOf = (w: World, p: Proof) => p.rule ? w.rules.get(p.rule) : w.given.get(keyOf(p.fact));
/** a derived fact in words, about its subject as asked */
function say(w: World, p: Proof, name: string): string {
  const c = claimOf(w, p);
  if (!c) return '';
  const modal = /^(?:can|could|must|should|will|would|may|might|shall) /.exec(c.v)?.[0].trim();
  const verb = c.v === 'isa' || c.v === 'be' ? (c.neg ? 'is not' : 'is') : modal ? (c.neg ? (modal === 'can' ? 'cannot' : `${modal} not`) : modal) + ` ${c.vl}` : c.neg ? `does not ${c.vl}` : third(c.vl);
  return [name, verb, c.os, c.whys].filter(Boolean).join(' ');
}

/* the names and kinds taught, to find what a question is about */
function known(b: Book): Map<string, string> {
  const m = new Map<string, string>();
  const PREP = /^(?:on|in|at|to|with|from|into|through|by|for)\s+/i;
  for (const c of b.claims) {
    if (c.s !== '*') m.set(c.s, c.ss);
    if (c.v === 'isa') m.set(c.o, c.os.replace(/^(?:a|an)\s+/i, '').split(/\s+(?:that|which|who|with|in|on|of|near)\s+/)[0]);
    /* a named thing as the object ("Router A can reach Router B") is a name too */
    else if (c.o && /^\p{Lu}/u.test(c.os.replace(PREP, ''))) m.set(c.o, c.os.replace(PREP, ''));
  }
  return m;
}
/** the thing a question's words start with: its key, the words used, whether it is a kind, and what the words before
 *  its name say it is like ("a white-tailed skarn") */
function subjectAt(ws: string[], names: Map<string, string>): { k: string; n: number; generic: boolean; props: string[] } | null {
  let lead = 0, generic = false;
  if (/^(?:a|an|the|every|all|each|any|one)$/i.test(ws[0] ?? '')) { lead = 1; generic = true; }
  for (let start = lead; start <= Math.min(lead + 2, ws.length - 1); start++) {
    for (let n = Math.min(5, ws.length - start); n >= 1; n--) {
      const k = key(ws.slice(start, start + n));
      if (names.has(k)) return { k, n: start + n, generic: generic || start > lead || !/^\p{Lu}/u.test(ws[start]), props: stems(ws.slice(lead, start).join(' ')) };
    }
  }
  return null;
}
const isKind = (b: Book, k: string) => b.claims.some(c => (c.q !== 'one' && c.s === k) || (c.v === 'isa' && c.o === k));
const display = (names: Map<string, string>, k: string, generic: boolean) => generic ? `a ${sing(names.get(k) ?? k)}` : names.get(k) ?? k;
/** the kinds a thing is (proved) */
const kindsOf = (w: World, s: string) => [...w.proofs.values()].filter(p => p.fact.relation === 'isa' && p.fact.args[0] === s).map(p => p.fact.args[1]);

export interface Answer { text: string; why: string }

/** An answer from what was taught, or null when the question is about nothing taught. */
/** What you told about named people and things where they live and work (entity-talk.ts), as facts the lessons'
 *  rules can use ("everyone who lives in the vale keeps goats" + "Tavi lives in the vale"); not kept here twice. */
function withNamed(b: Book): Book {
  let facts: ReturnType<typeof recallFacts> = [];
  try { facts = recallFacts(new Date()).filter(f => f.nowHolds); } catch { return b; }
  if (!facts.length) return b;
  const extra = facts.map((f): Claim => {
    const [verb, ...prep] = f.rel.split(' ');
    const vl = lemma(verb);
    return { q: 'one', s: key(toks(f.name)), ss: f.name, v: relKey('', vl), vl, o: key(toks(f.o)), os: [...prep, f.o].join(' '), neg: false, said: `${f.name} ${f.rel} ${f.o}`, at: 0 };
  }).filter(c => !b.claims.some(y => y.s === c.s && y.v === c.v && y.o === c.o));
  return { ...b, claims: [...b.claims, ...extra] };
}
function reply(b0: Book, t: string, full: string): Answer | null {
  const b = withNamed(b0);
  const first = assess(b, t) ?? whyNot(b, t) ?? past(b, t) ?? triedQ(b, t);
  if (first) return first;
  const claimed = claims(b, t);
  if (claimed && !/^I don't know/.test(claimed.text)) return claimed;
  return pref(b, t) ?? skill(b, t) ?? steps(b, t) ?? advice(b, t) ?? causes(b, t) ?? likeness(b, t) ?? recall(b, t, full) ?? claimed;
}
export async function answer(question: string): Promise<Answer | null> {
  const b = book();
  if (!taught(b).length && !b.pending.length) return null;
  await loadLex();
  const full = clean(question);
  /* "I've wound the spindle. What comes next?": the question is the last sentence, the rest is what it is about */
  const t = full.replace(/\?+\s*$/, '').trim().replace(/^(?:in|at|on|during|for)\s+(?=(?:which|what)\b)/i, '');
  if (!t || !(/\?\s*$/.test(full) || /^(?:what|why|how|which|who|where|when|does|do|did|can|could|is|are|was|were|must|will|would|should|has|have|tell\s+me|teach\s+me|show\s+me|explain|describe|name)\b/i.test(t) || /\b(?:why|what\s+now|what\s+next|what'?s\s+the\s+cause|what\s+is\s+the\s+cause)$/i.test(t))) return null;
  const a = reply(b, t, full);
  /* what it could not answer is kept, so it knows its gaps */
  if (a && /^(?:I don't know|I can't tell|You've told me two things that disagree)/.test(a.text) && !b.gaps.some(g => g.q === full)) { b.gaps.push({ q: full, at: Date.now() }); save(b); }
  if (a && !/^(?:I don't know|I can't tell)/.test(a.text) && b.gaps.some(g => g.q === full)) { b.gaps = b.gaps.filter(g => g.q !== full); save(b); }
  return a;
}

// ---------------------------------------------------------------- what held once, what was tried, what is like what

/* the same words, every one of them, both ways: a past state is about this one thing, not one like it */
const sameWords = (a: string[], b: string[]) => a.length > 0 && a.every(x => b.some(y => same(x, y))) && b.every(x => a.some(y => same(x, y)));
const PAST_Q = /^(?:did|was|were|had)\b|\b(?:ever|used\s+to|before|formerly|in\s+the\s+past|once)\b/i;
/** "Does Dorrin guard the north gate?" after "Dorrin no longer guards it": no, not now; "Did he ever?": yes, once */
function past(b: Book, t: string): Answer | null {
  if (!b.was.length || !/^(?:does|do|is|are|can|has|have|did|was|were|had|could|will)\b/i.test(t)) return null;
  const q = content(t.replace(/^\S+\s+/, '').replace(/\b(?:these\s+days|nowadays|at\s+the\s+moment|any\s*more|right\s+now)\b/gi, '')).filter(w => !/^(?:ever|currently|anymore|longer|before|formerly|used|still|today|past|once)$/.test(w));
  /* the same thing (its subject named), in its own words or near enough */
  const hit = [...b.was].reverse().find(x => sameWords(x.bc, q) || (q.some(w => same(w, x.bc[0])) && covers(x.bc, q) && covers(q, x.bc)));
  /* said again since, as so now: not past any more */
  if (hit && b.claims.some(c => c.at > hit.at && sameWords(content(unfix(clean(c.said))).filter(w => !/^(?:again|now)$/.test(w)), hit.bc))) return null;
  if (!hit) return null;
  const why = 'What you told me held once and no longer does.';
  return PAST_Q.test(t) ? { text: `Yes, but not any more: you told me ${quote(hit.said)}.`, why } : { text: `No, not any more: you told me ${quote(hit.said)}.`, why };
}

const matchAct = (ac: string[], words: string[]) => ac.length > 0 && covers(ac, words) && covers(words.filter(w => !/^(?:work|worked|help|helped|fix|fixed|solve|solved|try|tried|trick)$/.test(w)), ac);
/** what happened when it was tried, said after the advice to do it */
function outcomes(b: Book, act: string, ctx: string[]): string {
  const ac = content(act);
  const own = [...b.tried].reverse().find(x => matchAct(x.ac, ac));
  const other = b.tried.filter(x => x !== own && x.ok && !matchAct(x.ac, ac) && ctx.length && x.ctx.some(w => ctx.some(c => same(w, c))));
  const parts: string[] = [];
  if (own) parts.push(own.ok ? `It worked when you tried it: you told me ${yours(own.said)}.` : `But when you tried it, it didn't help: you told me ${yours(own.said)}.`);
  if (other.length) parts.push(`${own && !own.ok ? 'What worked' : 'Also worked'}: ${list(other.map(x => yours(x.said)))}.`);
  return parts.join(' ');
}
/** "Did trimming the wick work?", "What worked for the lantern?", "What didn't help?" */
function triedQ(b: Book, t: string): Answer | null {
  if (!b.tried.length) return null;
  const why = 'From what you told me you tried.';
  let m: RegExpExecArray | null;
  if ((m = /^(?:did|does|has|have|would|will)\s+(.+?)\s+(?:work|help|fix|solve|do\s+the\s+trick|worked|helped|do\s+(?:any|much)\s+good|make\s+(?:a|any)\s+difference)\b/i.exec(t))) {
    const qa = content(m[1]);
    const tr = [...b.tried].reverse().find(x => matchAct(x.ac, qa)) ?? [...b.tried].reverse().find(x => qa.length > 0 && qa.some(w => x.ac.some(a => same(a, w))) && covers(qa, [...x.ac, ...x.ctx]));
    return tr ? { text: `${tr.ok ? 'Yes' : 'No'}: you told me ${yours(tr.said)}.`, why } : null;
  }
  if ((m = /^what\s+(?:has\s+)?(didn't|did\s+not|never|has\s+not|hasn't)?\s*(?:worked|helped|fixed|solved|did\s+the\s+trick|work|help|fix)\b(.*)$/i.exec(t))) {
    const ok = !m[1], about = content(m[2]);
    const hits = b.tried.filter(x => x.ok === ok && (!about.length || covers(about, [...x.ctx, ...x.ac])));
    return hits.length ? { text: `${cap(list(hits.map(x => quote(x.act || x.said))))}: you told me ${list(hits.map(x => yours(x.said)))}.`, why } : null;
  }
  return null;
}

/** "Does a Brindle need fresh oil?" after "a Brindle is like a Morrow" and "every Morrow needs fresh oil": possibly,
 *  by likeness, never surely; "Is a Brindle a Morrow?": being like one is not being one */
function likeness(b: Book, t: string): Answer | null {
  if (!b.likes.length) return null;
  const ws = toks(t);
  for (const L of [...b.likes].reverse()) {
    for (let i = 0; i < ws.length; i++) for (let n = Math.min(4, ws.length - i); n >= 1; n--) {
      if (key(ws.slice(i, i + n)) !== L.a) continue;
      const after = ws.slice(i + n);
      const why = 'A guess from likeness: not told, not verified.';
      if (/^(?:is|are)$/i.test(ws[0]) && key(after) === L.b) return { text: `Not that you've told me: you told me ${quote(L.said)}, and being like one isn't being one.`, why };
      const t2 = [...ws.slice(0, i), ...(plural(ws[i + n - 1]) ? [L.bs.replace(/^(\S+)$/, x => plural(x) ? x : `${x}s`)] : toks(L.bs)), ...after].join(' ');
      const r = claims(b, t2);
      if (!r || !/^(?:Yes|No)\b/.test(r.text)) continue;
      const yes = /^Yes/.test(r.text);
      const rest = r.text.replace(/^(?:Yes|No)[.,:]?\s*/, '');
      /* the two as said, with their articles ("a Morrow") */
      const as = (x: string) => new RegExp(`(?:\\b(?:a|an|the)\\s+)?${x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i').exec(quote(L.said))?.[0] ?? x;
      return { text: `${yes ? 'Possibly' : 'Possibly not'}: you told me ${quote(L.said)}, and for ${as(L.bs)}, ${yes ? 'yes' : 'no'}${rest ? ` (${rest.replace(/\.$/, '').replace(/^(?!I\b)\p{Lu}/u, x => x.toLowerCase())})` : ''}. That's a guess from the likeness, not something you told me about ${as(L.as)}.`, why };
    }
  }
  return null;
}

// ---------------------------------------------------------------- skills: before, if it goes wrong, how to tell

/** "What do I check before lighting the stove?", "How can I tell the stove is lit?" */
function skill(b: Book, t: string): Answer | null {
  const q = content(t);
  const why = 'From how you told me to do it.';
  if (/\b(?:how\s+(?:can|do|will|would|could|should)\s+(?:i|we|you)\s+(?:tell|know|check|see|be\s+sure)|how\s+will\s+i\s+know|what\s+(?:shows|tells\s+(?:me|you))|what\s+is\s+the\s+sign)\b/i.test(t)) {
    const a = [...b.advice].reverse().find(x => x.k === 'check' && covers(x.c, q));
    if (a) return { text: `When ${a.a.replace(/[.!]+$/, '')}: you told me ${quote(a.said)}.`, why };
  }
  const when = /\b(before|after)\b/i.exec(t)?.[1].toLowerCase();
  if (when) {
    const a = [...b.advice].reverse().find(x => x.k === when && covers(x.c, q));
    if (a) return { text: `${cap(a.a.replace(/[.!]+$/, ''))}: you told me ${quote(a.said)}.`, why };
  }
  return null;
}
/* what belongs with a procedure: what to make sure of first, what to do if a step goes wrong, how to tell it worked */
function withSkill(b: Book, s: Steps): { pre: Advice[]; fix: Advice[]; check: Advice[] } {
  const stepWords = s.steps.flatMap(st => content(st));
  return {
    pre: b.advice.filter(a => a.k === 'before' && covers(a.c, s.g)),
    fix: b.advice.filter(a => !a.k && a.c.some(w => w.length > 3 && stepWords.some(x => same(w, x))) && /\b(?:not|n't|fails?|won't|never|no)\b/i.test(a.cs)),
    check: b.advice.filter(a => a.k === 'check' && covers(s.g.filter(g => !/^(?:light|make|do|get)$/.test(g)), a.c)),
  };
}

// ---------------------------------------------------------------- knowing what it knows

/** the rules and limits about a kind that disagree: "tambers sleep in winter" and "not all tambers sleep in winter" */
function conflicts(b: Book, kinds: string[]): [Claim, Claim][] {
  const out: [Claim, Claim][] = [];
  for (const c of b.claims) if (c.q === 'all' && !c.neg && kinds.includes(c.s) && !c.r?.length)
    for (const l of b.claims) if (l.q === 'notall' && !l.neg && l.s === c.s && (l.v === c.v || relEq(l.v, c.v)) && objEq(c.o, l.o)) out.push([c, l]);
  return out;
}
/** How well it knows something: what was told, worked out, disagrees, is out of date, waits for a teacher, and what it
 *  was asked and could not answer, with what to do next. */
function assess(b: Book, t: string): Answer | null {
  const m = /^(?:how\s+(?:well|much)\s+do\s+you\s+know(?:\s+about)?|how\s+sure\s+are\s+you\s+about|how\s+confident\s+are\s+you\s+about|what\s+do\s+you\s+(?:not|n't)\s+know\s+about|what\s+don't\s+you\s+know\s+about|what\s+are\s+your\s+gaps\s+(?:about|on|in)|what\s+are\s+you\s+(?:unsure|not\s+sure)\s+(?:of|about))\s+(.+)$/i.exec(t)
    ?? /^(?:what\s+(?:are|is)\s+your\s+(?:gaps?|weak\s+spots?)|what\s+don't\s+you\s+know|what\s+do\s+you\s+not\s+know|what\s+should\s+i\s+teach\s+you(?:\s+next)?|what\s+are\s+you\s+unsure\s+(?:of|about))$/i.exec(t);
  if (!m) return null;
  const names = known(b);
  const why = 'What I know about what you taught, and what I do not.';
  const about = m[1] ? subjectAt(toks(m[1]), names) : null;
  /* something never taught is the app's to answer */
  if (m[1] && !about) return null;
  const gapsOf = (k?: string) => b.gaps.filter(g => !k || content(g.q).some(w => same(w, names.get(k)?.split(' ').at(-1) ?? k)));
  if (!about) {
    const kinds = [...new Set(b.claims.filter(c => c.q !== 'one').map(c => c.s))];
    const cf = conflicts(b, kinds);
    const lines = [
      cf.length ? `What you taught disagrees: ${list(cf.slice(0, 3).map(([c, l]) => `"${quote(c.said)}" and "${quote(l.said)}"`))}.` : '',
      b.gaps.length ? `You asked me things I couldn't answer: ${list(b.gaps.slice(-3).map(g => `"${g.q}"`))}.` : '',
      b.pending.length ? `${b.pending.length} thing${b.pending.length === 1 ? '' : 's'} a teacher said ${b.pending.length === 1 ? 'waits' : 'wait'} for you or another teacher to confirm.` : '',
    ].filter(Boolean);
    return { text: lines.length ? `${lines.join(' ')} ${cf.length ? 'Tell me which is right.' : 'Teach me those, and I\'ll keep them.'}` : 'Nothing you taught disagrees, and I\'ve answered everything you asked about it. Past what you taught me, I don\'t know.', why };
  }
  /* "Tambers": a kind, though said with a capital */
  const kind = isKind(b, about.k) && (about.generic || !b.claims.some(c => c.q === 'one' && c.s === about.k));
  const id = kind ? `#${about.k}` : about.k;
  const w = world(b, kind ? [{ k: about.k }] : []);
  const name = kind ? (names.get(about.k) ?? about.k) : display(names, about.k, false);
  const all = derived(w, id).filter(p => !(kind && p.fact.relation === 'isa' && p.fact.args[1] === about.k));
  const told = kind ? b.claims.filter(c => c.s === about.k || (c.v === 'isa' && c.o === about.k)).length : all.filter(p => p.given).length;
  const worked = all.filter(p => !p.given && !(kind && claimOf(w, p)?.s === about.k)).length;
  const kinds = kindsOf(w, id);
  const cf = conflicts(b, kinds);
  const open = b.claims.filter(l => l.q === 'notall' && kinds.includes(l.s) && !cf.some(([, x]) => x === l));
  const old = b.was.filter(x => x.bc.some(c => same(c, about.k.split(' ').at(-1)!)));
  const waiting = b.pending.filter(x => content(x.said).some(c => same(c, about.k.split(' ').at(-1)!)));
  const asked = gapsOf(about.k);
  const subj = kind ? `a ${sing(names.get(about.k) ?? about.k)}` : name;
  /* what is known, said; where a narrower rule overrides a wider one (an exception); where neither wins (disagree) */
  const yesP = all.filter(p => !p.fact.relation.startsWith('!')), noP = all.filter(p => p.fact.relation.startsWith('!'));
  const pairs = yesP.flatMap(p => noP.filter(q => relEq(q.fact.relation, p.fact.relation) && objEq(p.fact.args[1], q.fact.args[1])).map(q => [p, q] as const));
  const excepted = pairs.filter(([p, q]) => beats(w, p, q) || beats(w, q, p));
  const clash = pairs.filter(x => !excepted.includes(x));
  const lost = new Set(excepted.map(([p, q]) => beats(w, p, q) ? q : p));
  const facts = all.filter(p => !lost.has(p) && !clash.some(([y, n]) => y === p || n === p) && claimOf(w, p) && !cf.some(([c]) => relEq(c.v, p.fact.relation) && objEq(c.o, p.fact.args[1]))).slice(0, 5).map(p => say(w, p, 'it').replace(/^it\s+/, ''));
  const conds = b.claims.filter(c => c.if && (c.s === about.k || kinds.includes(c.s)));
  const fought = b.history.filter(h => /teachers disagree/.test(h.by) && content(h.said).some(c => same(c, about.k.split(' ').at(-1)!)));
  const parts = [`About ${name}: you told me ${told} thing${told === 1 ? '' : 's'}${worked ? `, and I worked out ${worked} more` : ''}.${facts.length ? ` I know ${kind ? 'that one' : 'it'} ${list(facts)}.` : ''}`];
  for (const [p, q] of excepted) { const [win, lose] = beats(w, p, q) ? [p, q] : [q, p]; parts.push(`An exception: ${list(because(w, lose).map(c => `"${quote(c.said)}"`))}, but ${list(because(w, win).filter(c => !because(w, lose).includes(c)).map(c => `"${quote(c.said)}"`))}, and the narrower one wins.`); }
  if (clash.length) parts.push(`I can't tell whether ${subj} ${say(w, clash[0][0], '').trim()}: ${list([...because(w, clash[0][0]), ...because(w, clash[0][1])].map(c => `"${quote(c.said)}"`))} disagree.`);
  if (conds.length) parts.push(`Only sometimes: ${list(conds.map(c => `"${quote(c.said)}"`))}.`);
  if (fought.length) parts.push(`Teachers disagreed about ${list(fought.slice(-2).map(h => `"${quote(h.said)}"`))}, so I kept nothing of it.`);
  if (cf.length) parts.push(`I can't tell ${list(cf.map(([c]) => `whether ${subj} ${say2(c)}`))}: you told me ${list(cf.flatMap(([c, l]) => [`"${quote(c.said)}"`, `"${quote(l.said)}"`]))}, and those disagree.`);
  if (open.length) parts.push(`Open: ${list(open.map(l => `"${quote(l.said)}"`))}, so for any one I can't tell.`);
  if (old.length) parts.push(`Out of date: ${list(old.map(x => `"${quote(x.said)}"`))}.`);
  if (waiting.length) parts.push(`Not yet qualified (a teacher said it, not confirmed): ${list(waiting.map(x => `"${quote(x.said)}"`))}.`);
  if (asked.length) parts.push(`You asked me ${list(asked.slice(-3).map(g => `"${g.q}"`))}, and I didn't know.`);
  parts.push(cf.length || clash.length ? 'Next: tell me which of those is right.' : asked.length ? 'Next: teach me the answer to that.' : `Past that, I don't know anything about ${name}.`);
  return { text: parts.join(' '), why };
}
/* a rule's predicate in words ("sleeps in winter") */
const say2 = (c: Claim) => c.v === 'isa' ? `is ${c.os}` : c.v === 'be' ? `is ${c.os}` : `${third(c.vl)} ${c.os}`.trim();
/** "Why can't you tell me whether Rook sleeps in winter?": the reason the answer is what it is */
function whyNot(b: Book, t: string): Answer | null {
  const sure = /^how\s+(?:sure|certain|confident)\s+are\s+you\s+(?:that|whether|if)\s+(.+)$/i.exec(t);
  if (sure) {
    const c = readClaim(sure[1], sure[1], 0)[0];
    const q = c ? askOf(c) : '';
    const r = (q && (claims(b, q) ?? likeness(b, q))) || null;
    if (!r) return { text: `Not at all: you haven't told me that.`, why: 'Nothing taught answers it.' };
    if (/^Yes\b/.test(r.text)) return { text: `Sure: ${r.text.replace(/^Yes[.,:]?\s*/, '')}`, why: r.why };
    if (/^No\b/.test(r.text)) return { text: `Sure it isn't so: ${r.text.replace(/^No[.,:]?\s*/, '')}`, why: r.why };
    if (/^(?:Possibly|Probably)/.test(r.text)) return { text: `Not sure: ${r.text}`, why: r.why };
    return { text: `Not sure: ${r.text}`, why: r.why };
  }
  const m = /^why\s+(?:can't|cannot|can\s+not|couldn't|don't|do\s+not)\s+you\s+(?:tell(?:\s+me)?|say|know|answer)\s+(?:whether|if)\s+(.+)$/i.exec(t);
  if (!m) return null;
  const r = claims(b, `is it true that ${m[1]}`);
  if (!r) return null;
  if (/^(?:Yes|No)\b/.test(r.text)) return { text: `I can: ${r.text}`, why: r.why };
  return { text: `Because ${r.text.replace(/^I don't know\.\s*/, '').replace(/^I can't tell\.\s*/, '').replace(/^\p{Lu}/u, x => x.toLowerCase())}`, why: r.why };
}

/** Whether a message names something you taught (a thing, a kind, something like it): then what was taught is asked
 *  first, before small talk ("are krells afraid of thunder?") or files. */
export function mentions(text: string): boolean {
  const b = book();
  const ws = toks(text).map(w => w.toLowerCase().replace(/'s$/, ''));
  const names = new Set<string>();
  for (const c of b.claims) { names.add(c.s); if (c.v === 'isa') names.add(c.o); }
  for (const l of b.likes) { names.add(l.a); names.add(l.b); }
  for (const w of b.was) if (w.bc[0]) names.add(sing(w.bc[0]));
  for (let i = 0; i < ws.length; i++) for (let n = 1; n <= 3 && i + n <= ws.length; n++) {
    const k = key(ws.slice(i, i + n));
    if (k.length > 2 && !STOP.has(k) && names.has(k)) return true;
  }
  return false;
}

/** A turn about what was taught rather than teaching: "study Tambers" (with the host's teachers), "confirm that",
 *  "forget what Ada taught you", "how well do you know Tambers?", "why can't you tell me whether ...". */
export async function about(text: string, teachers: Teacher[]): Promise<Answer | null> {
  const t = clean(text).replace(/[?.!]+\s*$/, '').trim();
  /* "study Tambers", "ask your teachers about the Feld stove": a short name, not a request about a file or the app */
  const s = /^(?:please\s+)?(?:study|learn\s+more\s+about|ask\s+(?:your\s+|the\s+)?teachers?\s+about)\s+((?:the\s+)?\S+(?:\s+\S+){0,2})$/i.exec(t);
  const why = 'Studying with teachers.';
  if (s && !/\b(?:this|that|these|those|it|attached|files?|pdfs?|documents?|pages?|folders?|and|how|why|my)\b/i.test(s[1])) {
    if (!teachers.length) return { text: `I have no teachers to ask, so I can only learn ${s[1]} from you. Tell me about it in plain sentences, and I'll keep it.`, why };
    return { text: studied(s[1], await study(s[1], teachers)), why };
  }
  const b = book();
  if (!taught(b).length && !b.pending.length) return null;
  if (b.pending.length) { const r = await settle(t); if (r) return { text: r, why }; }
  if (/\b(?:taught|told|said)\b/i.test(t)) { const r = await revoke(t); if (r) return { text: r, why }; }
  await loadLex();
  return assess(withNamed(b), t) ?? whyNot(withNamed(b), t);
}

// ---------------------------------------------------------------- preferences

function pref(b: Book, t: string): Answer | null {
  if (!b.prefs.length || !/\b(?:prefer|like|love|favou?rite|rather|enjoy|want|stand|hate)\b/i.test(t) || !/\b(?:i|my|me)\b/i.test(t)) return null;
  /* "how do I like my mallowdark?": the way it was said to be liked */
  if (/^how\s+do\s+i\s+(?:like|prefer|take|want)\b/i.test(t)) {
    const p = [...b.prefs].reverse().find(x => x.sign > 0 && content(t).some(w => content(x.a).some(y => same(w, y))));
    if (p) return { text: `${cap(p.a.replace(/^(?:my\s+)?/i, '').split(/\s+/).slice(content(t).filter(w => !/^(?:like|prefer|take|want)$/.test(w)).length).join(' ') || p.a)}: you told me ${quote(p.said).replace(/^i\b/i, 'you').replace(/\bmy\b/gi, 'your')}.`, why: 'From what you told me you prefer.' };
  }
  const low = t.toLowerCase(), has = (x: string) => low.includes(x.toLowerCase());
  const why = 'From what you told me you prefer.';
  for (const p of b.prefs) {
    if (!p.b || !(has(p.a) && has(p.b))) continue;
    const told = `you told me ${yours(p.said)}`;
    /* "do I like B more than A?" */
    const m = /^(?:do|would)\s+i\s+(?:like|prefer|love|enjoy)\s+(.+?)\s+(?:more than|better than|over|to)\s+(.+)$/i.exec(t);
    if (m) return { text: `${m[1].toLowerCase().includes(p.a.toLowerCase()) ? 'Yes' : 'No'}: ${told}.`, why };
    return { text: `${cap(p.a)}: ${told}.`, why };
  }
  /* "would I want sugar in my tea?" after "I prefer my tea without sugar" */
  for (const p of b.prefs) {
    const wo = /\bwithout\s+(\S+)/i.exec(p.a);
    if (wo && has(wo[1]) && !/\bwithout\b/i.test(t) && /^(?:do|would|will|should)\b/i.test(t)) return { text: `No: you told me ${yours(p.said)}.`, why };
  }
  if (/^(?:do|would|will)\s+i\s+(?:like|love|enjoy|want|prefer)\b/i.test(t)) {
    const p = [...b.prefs].reverse().find(x => covers(content(x.a), content(t)));
    if (p) return { text: `${p.sign > 0 ? 'Yes' : 'No'}: you told me ${yours(p.said)}.`, why };
  }
  if (/\bfavou?rite\b|\b(?:what|which|name)\b.*\b(?:prefer|like|love|enjoy)\b/i.test(t)) {
    const liked = b.prefs.filter(p => p.sign > 0);
    const about = liked.filter(p => content(t).some(w => content(p.a).some(x => same(w, x))));
    const use = about.length ? about : liked;
    if (use.length) return { text: `You told me ${list(use.map(p => yours(p.said)))}.`, why };
  }
  return null;
}

// ---------------------------------------------------------------- how to do something

function steps(b: Book, t: string): Answer | null {
  if (!b.steps.length || !/\b(?:how|steps?|first|next|then|after|afterwards|last|final|finish|finally|begin|start|comes?|thing\s+to\s+do)\b/i.test(t)) return null;
  const q = content(t);
  /* the procedure asked about: by what it is for, or by one of its steps */
  const score = (s: Steps) => s.g.filter(g => q.some(w => same(g, w))).length * 2 + Math.max(0, ...s.steps.map(st => content(st).filter(x => q.some(w => same(x, w))).length));
  const s = [...b.steps].sort((x, y) => score(y) - score(x))[0];
  const nextQ = /\b(?:next|after|then|afterwards|following)\b/i.test(t);
  if (!s || score(s) < (nextQ ? 1 : 2)) return null;
  const why = `From how you told me to ${s.gs}.`;
  /* which step: "after X", "what comes next" (after a step named in the question), the first, the last */
  const named = s.steps.map((st, i) => ({ i, n: content(st).filter(x => q.some(w => same(x, w))).length, of: content(st).length })).filter(x => x.n > 0 && x.n >= Math.ceil(x.of / 2)).sort((x, y) => y.n - x.n)[0];
  if (named && /\b(?:after|next|then|afterwards|comes?|following)\b/i.test(t)) return s.steps[named.i + 1] ? { text: `${cap(s.steps[named.i + 1])}.`, why } : { text: `That's the last step: ${s.steps[named.i]}.`, why };
  if (/\b(?:first|begin|start\s+with|very\s+first)\b/i.test(t)) return { text: `${cap(s.steps[0])}.`, why };
  if (/\b(?:last|final|finish|finally|end)\b/i.test(t)) return { text: `${cap(s.steps.at(-1)!)}.`, why };
  if (!/\bhow\b|\bsteps?\b/i.test(t)) return null;
  const k = withSkill(b, s);
  const went = b.tried.filter(x => covers(s.g, x.ac) || covers(x.ac, s.g));
  return { text: [`To ${s.gs.replace(/^(?:to\s+)/i, '')}:`,
    ...k.pre.map(a => `First, ${a.a.replace(/[.!]+$/, '')}.`),
    ...s.steps.map((x, i) => `${i + 1}. ${cap(x)}.`),
    ...k.fix.map(a => `If ${a.cs}: ${a.a.replace(/[.!]+$/, '')}.`),
    ...k.check.map(a => `You'll know it worked when ${a.a.replace(/[.!]+$/, '')}.`),
    ...went.slice(-1).map(x => x.ok ? 'You told me it worked when you did it.' : `You told me it didn't work once: ${yours(x.said)}.`)].join('\n'), why };
}

// ---------------------------------------------------------------- what to do when

function advice(b: Book, t: string): Answer | null {
  if (!b.advice.length || !/^what\s+if\b|\b(?:which|what)\s+\w+\s+(?:should|do|can|must|would)\s+(?:i|we)\s+(?:use|take|choose|pick|try|get)\b|\b(?:what\s+(?:should|do|can|must|would|ought)\s+(?:i|we|you)(?:\s+to)?\s+do|what\s+should\s+be\s+done|what\s+(?:needs|has)\s+to\s+be\s+done|what\s+now|what\s+next|what\s+to\s+do|what\s+do\s+(?:i|we)\s+do|how\s+do\s+(?:i|we)\s+(?:handle|fix|deal\s+with)|what\s+(?:should|do|can)\s+(?:i|we)\s+(?:check|try))\b/i.test(t)) return null;
  const q = content(t);
  const a = [...b.advice].reverse().find(x => x.k !== 'check' && covers(x.c, q));
  if (!a) return null;
  const went = outcomes(b, a.a, a.c);
  return { text: `${cap(a.a.replace(/[.!]+$/, ''))}: you told me ${quote(a.said)}.${went ? ` ${went}` : ''}`, why: 'From what you told me to do.' };
}

// ---------------------------------------------------------------- causes

const FORWARD = /^what\s+(?:happens|will\s+happen|would\s+happen|could\s+happen|can\s+happen|might\s+happen|happened)\s+(?:to\s+(.+?)\s+)?(?:if|when|once|after|in\s+case)\s+(.+)$|^what\s+(?:can|could|does|will|would|might|may|do)\s+(.+?)\s+(?:lead\s+to|cause|result\s+in|trigger|bring\s+about|bring|make)(?:\s+.*)?$|^what\s+(?:are|is)\s+the\s+(?:effects?|results?|consequences?)\s+of\s+(.+)$|^(?:if|when|once|in\s+case(?:\s+of)?|should)\s+(.+?),\s*(?:what|how)\b.*$/i;
const BACK = /\b(?:why|cause[sd]?|reason|investigate|check|look\s+at|look\s+for|inspect|suspect|diagnose|examine|to\s+blame|explains?)\b/i;

/** the causes that follow from a condition, in order: those it meets, then what their effects lead to */
function follow(b: Book, cond: string[]): Cause[] {
  const chain = b.causes.filter(c => covers(c.c, cond));
  for (let i = 0; i < chain.length && chain.length < 6; i++) for (const c of b.causes) if (!chain.includes(c) && covers(c.c, chain[i].e)) chain.push(c);
  return chain;
}
function causes(b: Book, t: string): Answer | null {
  if (!b.causes.length) return null;
  const w = world(b);
  const fwd = FORWARD.exec(t);
  if (fwd) {
    const cond = [fwd[1], fwd[2], fwd[3], fwd[4], fwd[5]].filter(Boolean).join(' ');
    const owner = /^(\p{Lu}[\p{L}\d]*(?:\s+\p{Lu}[\p{L}\d]*)*)'s\b/u.exec(cond)?.[1];
    const q = content(cond).filter(x => !owner || x !== owner.toLowerCase());
    const chain = follow(b, q);
    if (!chain.length) return null;
    const first = chain.filter(c => covers(c.c, q));
    const effects = [...new Set(chain.map(c => c.es.replace(/[.!]+$/, '')))];
    let tie = '';
    if (owner) {
      const link = derived(w, key([owner])).find(p => p.fact.relation !== 'isa' && first.some(c => c.c.some(x => p.fact.args[1].split(' ').some(y => same(x, y)))));
      if (link) tie = `, and ${say(w, link, owner)}${link.given ? '' : ` (${list(because(w, link).filter(c => c.q === 'one').map(c => quote(c.said)))})`}`;
    }
    const text = `${cap(effects.length > 1 ? `${effects[0]}, and then ${list(effects.slice(1))}` : effects[0])}: ${list(chain.map(c => quote(c.said)))}${tie}.`;
    return { text, why: 'Followed the causes you taught me.' };
  }
  /* "could the mist lead to a rash?": a chain from what is named to what is asked */
  const yn = /^(?:can|could|does|do|will|would|might|may|is|are)\s+(.+?)\s+(?:lead\s+to|cause|result\s+in|bring|give|make|trigger)\s+(.+)$/i.exec(t)
    ?? /^(?:can|could|does|do|will|would|might|may)\s+(.+?)\s+(\S+(?:\s+\S+)?)$/i.exec(t);
  if (yn) {
    const chain = follow(b, content(yn[1]));
    const target = content(yn[2]);
    const end = chain.findIndex(c => target.length && covers(target, c.e));
    if (end >= 0) {
      const used = chain.slice(0, end + 1);
      const no = /\b(?:not|never|no|doesn't|don't|cannot|can't|won't)\b/i.test(chain[end].es);
      return { text: `${no ? 'No' : 'Yes, it can'}: ${list(used.map(c => quote(c.said)))}.`, why: 'Followed the causes you taught me.' };
    }
    if (yn[0].match(/\b(?:lead\s+to|cause|result\s+in|trigger)\b/i) && chain.length) return null;
  }
  if (!BACK.test(t)) return null;
  const q = content(t);
  const hits = b.causes.filter(c => covers(c.e, q));
  if (!hits.length) return null;
  /* and what each cause comes from in turn */
  const deeper = b.causes.filter(c => !hits.includes(c) && hits.some(h => covers(h.c, c.e)));
  const owner = /\b(?:if|when|does|did|would|is)\s+(\p{Lu}[\p{L}\d]*)/u.exec(clean(t))?.[1];
  const look = (c: Cause) => {
    const that = /^(?:a|an|the)?\s*(.+?)\s+(?:that|which|who)\s+(.+)$/i.exec(c.cs);
    if (that) return `whether the ${that[1]} ${that[2]}`;
    const ws = c.cs.replace(/^(?:a|an|the)\s+/i, '').split(' ');
    if (owner && ws.length === 2 && /ed$/i.test(ws[0])) return `whether ${owner}'s ${ws[1]} is ${ws[0]}`;
    return c.cs.replace(/^(?:a|an|the)\s+/i, '');
  };
  const only = hits.length === 1 ? ` It's the only cause of that you've taught me, so it's where I'd start, not a certainty.` : '';
  const more = deeper.length ? ` ${cap(list(deeper.map(c => quote(c.said))))}.` : '';
  const lead = /\b(?:investigate|check|look|inspect|examine|suspect|diagnose)\b/i.test(t) ? `I'd check ${list(hits.map(look))}` : `Most likely ${list(hits.map(c => c.cs.replace(/^(?:a|an|the)\s+/i, x => x.toLowerCase())))}`;
  return { text: `${lead}: you taught me ${list(hits.map(c => quote(c.said)))}.${more}${only}`, why: 'Worked back from the effect to the causes you taught me.' };
}

// ---------------------------------------------------------------- facts and rules

function claims(b: Book, t0: string): Answer | null {
  if (!b.claims.length) return null;
  const names = known(b);
  let t = t0;
  let m: RegExpExecArray | null;
  /* "is it true that every glimmet can swim?": judged as the claim it names */
  const known2 = /^how\s+do\s+you\s+know\s+(?:that\s+)?(.+)$/i.exec(t);
  if (known2) {
    const r = claims(b, `is it true that ${known2[1]}`);
    return r && /^Yes\b/.test(r.text) ? { ...r, text: r.text.replace(/^Yes[.,:]?\s*/, '') } : r;
  }
  const judged = /^(?:is\s+it\s+true\s+that|do\s+you\s+think\s+(?:that\s+)?|would\s+you\s+say\s+(?:that\s+)?|is\s+it\s+the\s+case\s+that)\s+(.+)$/i.exec(t);
  if (judged) {
    const c = readClaim(judged[1], judged[1], 0)[0];
    if (!c) return null;
    const aux = c.v === 'isa' || c.v === 'be' ? 'is' : /^can /.test(c.v) ? 'can' : 'does';
    const verb = c.v === 'isa' ? `a ${c.o}` : c.v === 'be' ? c.os : `${bare(c.v)} ${c.os}`;
    const r = claims(b, `${aux} ${c.q === 'all' ? 'every ' : ''}${c.ss} ${verb}`);
    return r && c.neg ? { ...r, text: r.text.replace(/^Yes\b/, 'No').replace(/^No\b(?!:)/, 'Yes') } : r;
  }
  t = t.replace(/\b(?:is|are)\s+(not\s+)?(?:able|allowed|permitted)\s+to\b/gi, (_x, n: string | undefined) => n ? 'cannot' : 'can');
  /* "what kind of place is Quillfen?": what kind it is */
  if ((m = /^what\s+(?:kind|sort|type)\s+of\s+(?:\w+\s+)?(?:is|are)\s+(.+)$/i.exec(t))) {
    const s = subjectAt(m[1].split(' '), names);
    if (!s) return null;
    const kind = s.generic && isKind(b, s.k);
    const w = world(b, kind ? [{ k: s.k }] : []);
    const isa = derived(w, kind ? `#${s.k}` : s.k).filter(p => p.fact.relation === 'isa' && p.fact.args[1] !== s.k);
    if (!isa.length) return null;
    return { text: `${cap(say(w, isa[0], display(names, s.k, kind)))}. ${how(w, isa[0])}`, why: 'Told.' };
  }
  /* "what does Alpha need (to operate)?", "what does Kel run on?", "which season does thrumweed bloom in?" */
  if ((m = /^(?:what|which(?:\s+\w+)?|when|where|how\s+(?:much|many|often|long))\s+(does|do|did|can|could|must|should|will|would)\s+(.+)$/i.exec(t))) {
    const rest = m[2].split(' ');
    const s = subjectAt(rest, names);
    if (!s || rest.length <= s.n) return null;
    const kind = s.generic && isKind(b, s.k);
    const id = kind ? `#${s.k}` : s.k;
    const w = world(b, kind ? [{ k: s.k, props: s.props }] : []);
    const v = relKey(MODAL.has(m[1].toLowerCase()) ? m[1].toLowerCase() : '', lemma(rest[s.n]));
    const after = rest.slice(s.n + 1);
    const to = after.findIndex(x => /^to$/i.test(x));
    const purpose = to >= 0 && after[to + 1] ? lemma(after[to + 1]) : '';
    const name = display(names, s.k, kind);
    const hits = derived(w, id).filter(p => !p.fact.relation.startsWith('!') && relEq(p.fact.relation, v));
    const fit = hits.filter(p => { const c = claimOf(w, p); return !purpose || !c?.why || c.why === purpose; });
    if (!fit.length) return { text: `I don't know. You haven't told me that about ${name}.`, why: 'Nothing taught answers it.' };
    const p = fit[fit.length - 1];
    return { text: `${cap(fit.map(x => say(w, x, name)).join('; '))}. ${how(w, p)}`, why: p.given ? 'Told.' : 'Worked out from what you taught.' };
  }
  /* "what is Alpha?", "tell me about Alpha", "what do you know about Zerons?" */
  if ((m = /^(?:what\s+(?:is|are)|who\s+is|tell\s+me\s+about|what\s+do\s+you\s+know\s+about|describe)\s+(.+)$/i.exec(t))) {
    const ws = m[1].split(' ');
    const s = subjectAt(ws, names);
    if (!s || s.n !== ws.length) return null;
    const kind = s.generic && isKind(b, s.k);
    const w = world(b, kind ? [{ k: s.k, props: s.props }] : []);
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
  const w = world(b, kind ? [{ k: s.k, props: s.props }] : []);
  const name = display(names, s.k, kind);
  const pred = rest.slice(n).filter(x => !SKIP.has(x.toLowerCase()));
  if (!pred.length) return null;
  let v: string, o: string, without = '';
  if (BE.has(aux)) {
    let p = pred;
    const not = /^not$/i.test(p[0]); if (not) p = p.slice(1);
    if (/^(?:a|an)$/i.test(p[0]) && p.length > 1) { v = 'isa'; o = key(p.slice(1)); }
    else if (p.length === 1 && plural(p[0]) && all) { v = 'isa'; o = key(p); }
    else { v = 'be'; o = key(p.filter((x, i) => !(i === 0 && /^(?:in|on|at|near|from|by)$/i.test(x)) || p.length === 1)); }
  } else {
    const vb = lemma(pred[0]);
    v = relKey(MODAL.has(aux) ? aux : '', vb);
    const tail = pred.slice(1);
    const wo = tail.findIndex(x => /^without$/i.test(x));
    if (wo >= 0) { without = key(tail.slice(wo + 1)); o = key(tail.slice(0, wo)); }
    else o = key(tail.filter((x, i) => !(i === 0 && /^(?:on|in|at|to|with|from|into|through|by|for|during|across|around)$/i.test(x))));
  }
  const why = (p: Proof) => p.given ? 'Told.' : 'Worked out from what you taught.';
  /* "can Alpha operate without a crystal?": what it needs for that */
  if (without) {
    const purpose = lemma(pred[0]);
    const need = derived(w, id).find(p => !p.fact.relation.startsWith('!') && objEq(p.fact.args[1], without) && (() => { const c = claimOf(w, p); return c?.why === purpose || bare(p.fact.relation) === 'require'; })());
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
    const rule = b.claims.find(c => c.q === 'all' && c.s === s.k && !c.r?.length && (c.v === v || relEq(c.v, v)) && objEq(c.o, o) && !c.neg);
    if (rule?.most) return { text: `Not every one: you told me ${quote(rule.said)}.`, why: 'Told.' };
    if (rule || yes.length) return { text: `Yes${rule ? `: you told me ${quote(rule.said)}.` : `. ${how(w, yes[0])}`}`, why: 'Told.' };
    return { text: `I don't know. You haven't told me whether every ${names.get(s.k)} ${v === 'be' ? `is ${o}` : 'does that'}.`, why: 'Nothing taught answers it.' };
  }
  if (yes.length && no.length) {
    if (yes.some(p => no.every(q => beats(w, p, q)))) return { text: `Yes. ${how(w, yes.find(p => no.every(q => beats(w, p, q)))!)}`, why: 'The more particular of two things you taught.' };
    if (no.some(p => yes.every(q => beats(w, p, q)))) { const p = no.find(x => yes.every(q => beats(w, x, q)))!; return { text: `No. ${how(w, p)}`, why: 'The more particular of two things you taught.' }; }
    return { text: `You've told me two things that disagree: ${list([...because(w, yes[0]), ...because(w, no[0])].map(c => quote(c.said)))}. Which is right?`, why: 'What you taught disagrees.' };
  }
  const kinds = kindsOf(w, id);
  /* "Gruffins can fly if it is warm": only so when that holds; "...unless the elder is present": so, except then */
  if (!yes.length && !no.length) {
    const cond = b.claims.find(c => c.if && (c.s === s.k || kinds.includes(c.s)) && (c.v === v || relEq(c.v, v)) && objEq(c.o, o));
    if (cond) {
      const pos = !cond.neg;
      return { text: cond.unless ? `${pos ? 'Yes' : 'No'}, unless ${cond.if}: you told me ${quote(cond.said)}.` : `${pos ? 'Only' : 'Not'} if ${cond.if}: you told me ${quote(cond.said)}.`, why: 'Told, with a condition.' };
    }
  }
  if (yes.length && !yes[0].given) {
    /* "tambers sleep in winter" and "not all tambers sleep in winter": for one tamber, they disagree */
    const lim = limits(kinds).filter(l => !l.neg && because(w, yes[0]).some(c => c.q === 'all' && c.s === l.s));
    if (lim.length) return { text: `I can't tell. You've told me two things that disagree: ${list([...because(w, yes[0]).filter(c => c.q === 'all'), lim[0]].map(c => `"${quote(c.said)}"`))}. Which is right?`, why: 'What you taught disagrees.' };
  }
  if (yes.length && because(w, yes[0]).some(c => c.most)) return { text: `Probably, but not surely. ${how(w, yes[0])}`, why: 'Most of a kind, not all.' };
  if (yes.length) return { text: `Yes. ${how(w, yes[0])}`, why: why(yes[0]) };
  if (no.length) return { text: `No. ${how(w, no[0])}`, why: why(no[0]) };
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

// ---------------------------------------------------------------- studying with teachers

/* the question a claim answers, to ask before and after something new is taken in */
function askOf(c: Claim): string {
  const subj = c.q === 'one' ? c.ss : `every ${sing(c.ss)}`;
  if (c.v === 'isa') return `is ${subj} ${c.os}`;
  if (c.v === 'be') return `is ${subj} ${c.os}`;
  const modal = /^(?:can|could|must|should|will|would|may|might|shall) /.exec(c.v)?.[0].trim();
  return `${modal ?? 'does'} ${subj} ${c.vl} ${c.os}`.trim();
}
const verdictOf = (a: Answer | null) => /^(Yes|No|I can't tell|You've told me two)/.exec(a?.text ?? '')?.[1] ?? '';
/* what a sentence teaches, as a shape to compare (who said it and when left out) */
const shape = (r: Read[]) => JSON.stringify(r.map(x => { const v = { ...(Object.values(x)[0] as object) } as Record<string, unknown>; delete v.said; delete v.at; delete v.src; return [Object.keys(x)[0], v]; }));
const opposite = (r: Read[]) => r.length === 1 && 'claim' in r[0] ? shape([{ claim: { ...r[0].claim, neg: !r[0].claim.neg } }]) : '';

export interface Study { asked: string[]; accepted: string[]; waiting: string[]; rejected: { said: string; why: string }[]; failed: string[]; shared?: number }
/** Studies something with the host's teachers: asks each for what it lacks (an explanation, exceptions,
 *  counterexamples, the questions it couldn't answer), reads the replies as lessons, and keeps only what
 *    - enough teachers said (two; with one teacher, nothing is kept until you confirm it),
 *    - no teacher contradicts, and nothing you told contradicts (what you told always wins),
 *    - and passes an exam it sets itself, offline, with no teacher: everything you taught is asked again with the new
 *      thing taken in, and must answer the same, and the new thing must answer as taught.
 *  The rest waits ("not qualified") or is turned away, with why. Taken in, it carries the teachers' names. */
export async function study(about: string, teachers: Teacher[], timeoutMs = 8000): Promise<Study> {
  await loadLex();
  const b = book();
  const words = content(about);
  /* what it shares with teachers: only rules and facts you taught about it, never what you said of yourself */
  const known = b.claims.filter(x => !/^(?:i|we|my|our)\b/i.test(x.said) && content(x.said).some(w => words.some(v => same(v, w)))).map(x => quote(x.said)).slice(0, 12);
  const asks: Omit<TeachRequest, 'about' | 'known'>[] = [{ want: 'explain' }, { want: 'exceptions' }, { want: 'counterexamples' }];
  for (const g of b.gaps.filter(g => content(g.q).some(w => words.some(v => same(v, w)))).slice(-3)) asks.push({ want: 'answer', question: g.q });
  const out: Study = { asked: [], accepted: [], waiting: [], rejected: [], failed: [], shared: known.length };
  const votes = new Map<string, { said: string; r: Read[]; by: Set<string> }>();
  const now = Date.now();
  /* every teacher and every question at once, each with its own time limit: one slow teacher holds nothing up */
  const replies = await Promise.all(teachers.slice(0, 4).map(async t => ({ t, got: await Promise.all(asks.map(async a => {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeoutMs);
    try { return String(await Promise.race([t.ask({ ...a, about, known }, ctl.signal), new Promise<never>((_, no) => ctl.signal.addEventListener('abort', () => no(new Error('timed out')), { once: true }))]) ?? ''); }
    catch { return null; } finally { clearTimeout(timer); }
  })) })));
  for (const { t, got } of replies) {
    /* a teacher counts only if it answered everything: half an answer is no vote */
    if (got.some(x => x === null)) { out.failed.push(t.name); continue; }
    out.asked.push(t.name);
    for (const reply of got) for (const s of sentencesOf(reply!.slice(0, 2000)).slice(0, 12)) {
      /* a teacher speaking as "I" is no lesson about the subject: what you prefer and tried, only you can say */
      if (/^(?:i|we|my|our)\b/i.test(clean(s))) continue;
      const r = readOne(s, now, '').filter(x => !('pref' in x) && !('tried' in x));
      if (!r.length) continue;
      const k = shape(r);
      const row = votes.get(k) ?? { said: clean(s).replace(/[.!]+$/, ''), r, by: new Set<string>() };
      row.by.add(t.name); votes.set(k, row);
    }
  }
  /* two teachers must say it: one alone is never enough, however sure it sounds */
  const need = 2;
  const mine = new Set(b.claims.filter(c => !c.src).map(c => shape([{ claim: c }])));
  const have = new Set(taught(b).flatMap(x => readOne(x.said, 0, '').map(r => shape([r]))));
  let checked = 0;
  for (const [k, v] of votes) {
    if (have.has(k)) continue;
    const opp = opposite(v.r);
    const by = [...v.by].sort();
    if (opp && mine.has(opp)) { out.rejected.push({ said: v.said, why: 'it contradicts what you told me' }); b.history.push({ said: v.said, at: now, by: 'turned away: contradicts what you told me', src: by }); continue; }
    if (opp && votes.has(opp)) { out.rejected.push({ said: v.said, why: 'teachers disagree' }); b.history.push({ said: v.said, at: now, by: 'turned away: teachers disagree', src: by }); continue; }
    if (by.length < need) { out.waiting.push(v.said); b.pending = b.pending.filter(p => p.said !== v.said); b.pending.push({ said: v.said, at: now, src: by, why: out.asked.length < 2 ? 'one teacher: needs you to confirm' : `needs ${need} teachers to agree` }); continue; }
    /* the exam: offline, on a copy, with no teacher; a bounded number per study */
    const fail = ++checked > 24 ? 'too much at once: ask me to study it again' : exam(b, v.said, by);
    if (fail) { out.rejected.push({ said: v.said, why: fail }); b.history.push({ said: v.said, at: now, by: `turned away: ${fail}`, src: by }); continue; }
    if (!absorb(b, v.said, now, by)) { out.rejected.push({ said: v.said, why: 'it would replace what you told me' }); continue; }
    b.pending = b.pending.filter(p => p.said !== v.said);
    out.accepted.push(`${v.said} (${list(by)})`);
  }
  save(b);
  return out;
}
/** The exam a new thing must pass before it is kept: on a copy of what is known, everything you taught answers as
 *  before, and the new thing answers as it was said. Why it failed, or "" when it passed. */
function exam(b: Book, said: string, src: string[]): string {
  const before = structuredClone(b) as Book, after = structuredClone(b) as Book;
  if (!absorb(after, said, Date.now(), src)) return 'I couldn\'t read it';
  /* what you told, and what follows from it for each named thing: none may answer otherwise */
  const mine = before.claims.filter(x => !x.src && x.q !== 'notall');
  const asks = mine.map(c => ({ q: askOf(c), c }));
  for (const n of mine.filter(c => c.q === 'one')) for (const r of mine.filter(c => c.q === 'all' && !c.r?.length)) asks.push({ q: askOf({ ...r, q: 'one', ss: n.ss }), c: r });
  for (const { q, c } of asks.slice(0, 60)) {
    if (verdictOf(claims(before, q)) !== verdictOf(claims(after, q))) return `it would change what you taught me ("${quote(c.said)}")`;
  }
  const fresh = after.claims.filter(c => c.said === clean(said).replace(/[.!]+$/, '') && c.q !== 'notall' && !c.r?.length);
  for (const c of fresh) if (verdictOf(claims(after, askOf(c))) !== (c.neg ? 'No' : 'Yes')) return 'I couldn\'t answer from it as it was said';
  return '';
}
/** "confirm that" / "reject what Ada said": what teachers said in the last study, waiting for you. Only those words:
 *  "keep it" or "drop it" may be about anything. */
export async function settle(text: string): Promise<string | null> {
  const m = /^\s*(?:yes,?\s+)?(?:(confirm|accept|approve)|(reject|refuse))\s+(?:that|it|those|them|all\s+of\s+(?:that|them)|what\s+(?:the\s+)?teachers?\s+said|(?:everything\s+)?what\s+(\S+(?:\s+\S+)?)\s+said)\s*[.!]?\s*$/i.exec(clean(text));
  if (!m) return null;
  await loadLex();
  const b = book();
  if (!b.pending.length) return 'Nothing a teacher said is waiting for you.';
  /* "that" is the last study's; a teacher named reaches back to anything of theirs still waiting */
  const last = Math.max(...b.pending.map(p => p.at));
  const pick = b.pending.filter(p => m[3] ? p.src.some(s => s.toLowerCase() === m[3].toLowerCase()) : p.at === last);
  if (!pick.length) return `Nothing ${m[3]} said is waiting.`;
  b.pending = b.pending.filter(p => !pick.includes(p));
  if (m[2]) { for (const p of pick) b.history.push({ said: p.said, at: Date.now(), by: 'you turned it away', src: p.src }); save(b); return `Turned away: ${list(pick.map(p => `"${quote(p.said)}"`))}.`; }
  const kept: string[] = [], failed: string[] = [];
  for (const p of pick) {
    const fail = exam(b, p.said, [...p.src, 'you']);
    if (fail) { failed.push(`"${quote(p.said)}": ${fail}`); continue; }
    if (absorb(b, p.said, Date.now(), [...p.src, 'you'])) kept.push(`"${quote(p.said)}"`);
    else failed.push(`"${quote(p.said)}": it would replace what you told me`);
  }
  save(b);
  return [kept.length ? `Kept, from ${list([...new Set(pick.flatMap(p => p.src))])} and you: ${list(kept)}.` : '', failed.length ? `Not kept, though you confirmed: ${failed.join('; ')}.` : ''].filter(Boolean).join(' ');
}
/** "forget what Ada taught you": Ada's word taken back. What only Ada said goes; what others agreed with goes back to
 *  waiting, since fewer teachers now say it; what you confirmed stays, as yours; what of Ada's waits is dropped. */
export async function revoke(text: string): Promise<string | null> {
  const m = /^\s*(?:please\s+)?(?:forget|unlearn|revoke|drop)\s+(?:everything\s+|all\s+)?(?:that\s+)?(?:what\s+)?(\S+(?:\s+\S+)?)\s+(?:taught|told|said)(?:\s+(?:you|me))?\s*[.!]?\s*$/i.exec(clean(text));
  if (!m || /^(?:i|you)$/i.test(m[1])) return null;
  const b = book(), who = m[1].toLowerCase();
  const of = (x: { src?: string[] }) => !!x.src?.some(s => s.toLowerCase() === who);
  if (![...taught(b), ...b.pending].some(of)) return null;
  let gone = 0, back = 0, yours = 0;
  const now = Date.now();
  const waiting = b.pending.filter(of);
  for (const p of waiting) p.src = p.src.filter(s => s.toLowerCase() !== who);
  b.pending = b.pending.filter(p => p.src.length);
  for (const k of TAUGHT) (b[k] as Told[]) = (b[k] as Told[]).filter(x => {
    if (!of(x)) return true;
    const rest = x.src!.filter(s => s.toLowerCase() !== who);
    if (rest.includes('you')) { x.src = rest; yours++; return true; }
    b.history.push({ said: x.said, at: now, by: `taken back: ${m[1]}'s word`, src: x.src });
    if (rest.length) { b.pending = b.pending.filter(p => p.said !== x.said); b.pending.push({ said: x.said, at: now, src: rest, why: 'fewer teachers say it now' }); back++; } else gone++;
    return false;
  });
  save(b);
  const n = (x: number) => `${x} thing${x === 1 ? '' : 's'}`;
  return [`Done: I've let go of ${n(gone + back + yours + waiting.length)} ${m[1]} taught.`, gone ? `${cap(n(gone))} only ${m[1]} said ${gone === 1 ? 'is' : 'are'} gone.` : '', back ? `${cap(n(back))} another teacher also said now ${back === 1 ? 'waits' : 'wait'} for you to confirm.` : '', yours ? `${cap(n(yours))} you confirmed ${yours === 1 ? 'stays' : 'stay'}, as yours.` : '', waiting.length ? `Dropped ${m[1]} from ${n(waiting.length)} still waiting.` : ''].filter(Boolean).join(' ');
}
/** Says what a study did, plainly. */
export function studied(about: string, s: Study): string {
  if (!s.asked.length) return `I couldn't reach any teacher about ${about}${s.failed.length ? ` (${list(s.failed)} didn't answer)` : ''}.`;
  const parts = [`I asked ${list(s.asked)} about ${about}${s.shared ? `, and shared the ${s.shared} thing${s.shared === 1 ? '' : 's'} you taught me about it` : ''}.`];
  if (s.accepted.length) parts.push(`Kept, after my own check: ${list(s.accepted.map(x => `"${x}"`))}.`);
  if (s.waiting.length) parts.push(`Not kept yet, waiting for ${s.asked.length < 2 ? 'you to confirm' : 'another teacher or you'}: ${list(s.waiting.map(x => `"${x}"`))}.`);
  if (s.rejected.length) parts.push(`Turned away: ${list(s.rejected.map(x => `"${x.said}" (${x.why})`))}.`);
  if (!s.accepted.length && !s.waiting.length && !s.rejected.length) parts.push('Nothing they said was new, or something I could read.');
  if (s.failed.length) parts.push(`${list(s.failed)} didn't answer in time.`);
  return parts.join(' ');
}

// ---------------------------------------------------------------- the sentence that answers best

/** No structure fits: the taught (or worked-out) sentence whose words cover the question best, quoted as it was said.
 *  Never a yes or a no from a match alone: for a yes-or-no question it says it isn't sure and shows what it has. */
const NUMBER = /\b(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|twenty|hundred|dozen|half|once|twice|several|few)\b/i;
const ATTR = /^(?:colou?rs?|kinds?|types?|sorts?|sizes?|shapes?|names?|days?|seasons?|times?|places?|ways?|things?|parts?|materials?)$/;
function recall(b: Book, t: string, full: string): Answer | null {
  const q = content(t);
  const wh = /^(?:who|what|which|where|when|how\s+(?:many|much|long|often|far|old))\b/i.test(t);
  /* "how many...": the answer has a number in it; "what colour...": the colour asked for is not a word to find */
  const count = /^how\s+(?:many|much|long|often|far|old)\b/i.test(t);
  const focus = q.find(w => !ATTR.test(w));
  if (!q.length) return null;
  /* the names the question uses ("Beta", "Haldry") must all be in the sentence: a sentence about something else is no answer */
  const proper = toks(full).filter((x, i) => i > 0 && /^\p{Lu}/u.test(x) && x !== 'I').map(x => x.toLowerCase().replace(/'s$/, ''));
  const names = known(b);
  const lines: { text: string; how: string }[] = [];
  for (const c of taught(b)) if (!b.was.includes(c as Was) || PAST_Q.test(t)) lines.push({ text: quote(c.said), how: c.src ? `${list(c.src)} taught me` : 'You told me' });
  /* what follows for the things the question names: "a glimmet is covered in grey scales" */
  const ws = toks(t);
  for (let i = 0; i < ws.length; i++) {
    const s = subjectAt(ws.slice(i), names);
    if (!s) continue;
    const kind = s.generic && isKind(b, s.k);
    const w = world(b, kind ? [{ k: s.k, props: s.props }] : []);
    const name = display(names, s.k, kind);
    for (const p of derived(w, kind ? `#${s.k}` : s.k)) if (!p.given && p.fact.relation !== 'isa') lines.push({ text: say(w, p, name), how: `I worked out from what you taught that` });
    break;
  }
  const scored = lines.map(l => {
    const have = content(l.text);
    const hit = q.filter(x => have.some(h => same(x, h))).length;
    return { l, hit, extra: have.length - hit };
  }).filter(x => x.hit >= 2 && x.hit >= Math.ceil(q.length * 0.6) && proper.every(p => content(x.l.text).some(h => same(p, h)))
    /* "who built the kiln?", "how many people live there?": the word asked about must be there, not only the rest */
    && (!wh || (count ? NUMBER.test(x.l.text) : !focus || content(x.l.text).some(h => same(focus, h))))).sort((x, y) => y.hit - x.hit || x.extra - y.extra);
  if (!scored.length) return null;
  const best = scored[0].l;
  const yn = /^(?:does|do|did|can|could|is|are|must|will|would|should|has|have|was|were)\b/i.test(t);
  return { text: `${yn ? 'I\'m not sure. ' : ''}${best.how} ${best.text}.`, why: 'The closest thing you taught.' };
}
