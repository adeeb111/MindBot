/* Answers built from what is known, in three steps (docs/THEORY.md, sections 8 and 10):
     plan       what to say: the facts, the conclusion, and nothing else (made by said.ts and reason.ts)
     realize    how to say it: word order, "manages" or "manage", lists joined with "and", a or an, your or you,
                briefly or in full (you said "I prefer short answers": brief)
     check      the sentence still says the plan: every name and value in it, a "no" kept a no, a yes not turned
                into a no, and every number the plan has. A sentence that fails is never shown: the plain facts are.
   English for now; other languages get their own realize, never a translation of these English shapes. */
import { tidyOwn } from './tidy';
import { saidFacts } from './said';
import { numText } from './fmt';

export type Style = 'short' | 'full';
export interface Fact { s: string; rel: string; o: string; neg?: boolean }

export type Plan =
  /** one or more facts about the same thing ("Sarah and Omar manage David") */
  | { say: 'facts'; facts: Fact[]; /** the side the question already named, left out when brief */ given?: 's' | 'o' }
  /** nothing known: what isn't, said plainly */
  | { say: 'unknown'; s: string; rel: string }
  /** a chain from one to another ("John is above David, through Sarah") */
  | { say: 'chain'; top: string; bottom: string; via: string[]; asked: 'yes-no' | 'direct' }
  /** amounts added or compared, each with where it came from */
  | { say: 'amounts'; op: 'sum' | 'difference' | 'more' | 'less' | 'is-more' | 'is-less'; a: { label: string; v: number }; b: { label: string; v: number }; unit: string };

/** How you like answers: short when you said so (said.ts keeps "you · prefers · short answers"). */
export function styleNow(): Style {
  return saidFacts().some(f => f.s === 'you' && f.rel === 'prefers' && /short/.test(f.o)) ? 'short' : 'full';
}

const list = (xs: string[]) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs.at(-1)}`);
const an = (w: string) => (/^(?:[aeio]|u(?![nr]i)|hou?r)/i.test(w) && !/^(?:one|uni|eu)/i.test(w) ? 'an' : 'a');
const cap = (s: string) => s.replace(/^\p{Ll}/u, c => c.toUpperCase());
const money = (v: number, unit: string) => `${unit}${numText(v, 'en-US', { minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 })}`;

/* how each relation is said about you, and about a person, in full; the short form is its value alone */
const YOU: Record<string, (o: string) => string> = {
  car: o => `You drive ${an(o)} ${o}.`, home: o => `You live in ${o}.`, from: o => `You're from ${o}.`,
  employer: o => `You work at ${o}.`, job: o => `You're ${an(o)} ${o}.`, prefers: o => `You prefer ${o}.`,
  isp: o => `Your internet provider is ${o}.`, name: o => `You're ${o}.`, age: o => `You're ${o}.`,
};
/* things you own, said with "a" before the make or model ("Your bike is a Trek", not "Your bike is Trek") */
const OWNED = /^(?:bike|bicycle|motorbike|motorcycle|scooter|truck|van|boat|phone|laptop|computer|pc|tablet|watch|camera|guitar|piano|tv|console|printer|router|keyboard|headphones|car)$/i;
function aboutYou(f: Fact, style: Style): string {
  const two = /^favourite /.test(f.rel) ? null : /^(\S+) (colour|year|make|model|size|brand|kind|type)$/.exec(f.rel);
  if (f.neg) return `You told me your ${two ? `${two[1]}'s ${two[2]}` : f.rel} isn't ${f.o}.`;
  const owned = OWNED.test(f.rel) && !/^(?:a|an|the|my|\d)\b/i.test(f.o);
  if (style === 'short') return `${cap(f.rel === 'car' || f.rel === 'job' || owned ? `${an(f.o)} ${f.o}` : f.o)}.`;
  if (owned && !YOU[f.rel]) return `Your ${f.rel} is ${an(f.o)} ${f.o}.`;
  if (two) return /^\d{4}$/.test(f.o) && two[2] === 'year' ? `Your ${two[1]} is from ${f.o}.` : `Your ${two[1]} is ${f.o}.`;
  return (YOU[f.rel] ?? (o => `Your ${f.rel} is ${o}.`))(f.o);
}
/* a relation between people: the verb, agreeing with how many do it */
function verb(rel: string, many: boolean, neg: boolean): string {
  const v: Record<string, [string, string, string]> = { manages: ['manages', 'manage', "doesn't manage"], 'reports to': ['reports to', 'report to', "doesn't report to"], 'married to': ['is married to', 'are married to', "isn't married to"], 'part of': ['is part of', 'are part of', "isn't part of"], 'connects to': ['connects to', 'connect to', "doesn't connect to"] };
  const w = v[rel];
  if (w) return neg ? (many ? w[2].replace("doesn't", "don't").replace("isn't", "aren't") : w[2]) : many ? w[1] : w[0];
  return `${neg ? (many ? "aren't" : "isn't") : many ? 'are' : 'is'} ${rel}`;
}

const RELATIONS = new Set(['manages', 'reports to', 'married to', 'part of', 'connects to', 'older than', 'taller than']);
/** The plan said in words, in the style asked. */
export function realize(p: Plan, style: Style = styleNow()): string {
  switch (p.say) {
    case 'facts': {
      const f = p.facts[0];
      if (f.s === 'you') return aboutYou(f, style);
      if (/ of$/.test(f.rel) && f.rel !== 'part of') return style === 'short' ? `${list(p.facts.map(x => x.s))}.` : `${list(p.facts.map(x => x.s))} ${p.facts.length > 1 ? 'are' : 'is'} ${f.o}'s ${f.rel.slice(0, -3)}${p.facts.length > 1 ? 's' : ''}.`;
      if (f.rel === 'age') return style === 'short' ? `${f.o}.` : `${f.s} is ${f.o}.`;
      /* something of theirs ("Anna's birthday is March 3"): not a relation between two */
      if (!RELATIONS.has(f.rel)) {
        if (style === 'short') return `${f.o}.`;
        const theirs = !f.neg && ({ home: o => `${f.s} lives in ${o}.`, employer: o => `${f.s} works at ${o}.`, job: o => `${f.s} is ${/^[aeiou]/i.test(o) ? 'an' : 'a'} ${o}.` } as Record<string, (o: string) => string>)[f.rel];
        return theirs ? theirs(f.o) : `${f.s}'s ${f.rel} ${f.neg ? "isn't" : 'is'} ${f.o}.`;
      }
      /* the same relation and object: the subjects joined ("Sarah and Omar manage David") */
      const sameO = p.facts.every(x => x.o === f.o && x.rel === f.rel), sameS = p.facts.every(x => x.s === f.s && x.rel === f.rel);
      if (style === 'short') return `${list(sameO ? p.facts.map(x => x.s) : p.facts.map(x => x.o))}.`;
      if (sameO) return `${list(p.facts.map(x => x.s))} ${verb(f.rel, p.facts.length > 1, !!f.neg)} ${f.o}.`;
      if (sameS) return `${f.s} ${verb(f.rel, false, !!f.neg)} ${list(p.facts.map(x => x.o))}.`;
      return p.facts.map(x => `${x.s} ${verb(x.rel, false, !!x.neg)} ${x.o}.`).join(' ');
    }
    case 'unknown': {
      if (p.s !== 'you') return `You haven't told me ${p.rel === 'manages' ? `who manages ${p.s}` : ({ home: `where ${p.s} lives`, employer: `where ${p.s} works`, job: `what ${p.s} does`, age: `how old ${p.s} is`, from: `where ${p.s} is from` } as Record<string, string>)[p.rel] ?? `${p.s}'s ${p.rel}`}.`;
      const two = /^favourite /.test(p.rel) ? null : /^(\S+) (colour|year|make|model|size|brand|kind|type)$/.exec(p.rel);
      return two ? `You haven't told me what ${two[2]} your ${two[1]} is.` : p.rel === 'age' ? 'You haven\'t told me how old you are.' : `You haven't told me ${({ isp: 'your internet provider', home: 'where you live', from: 'where you\'re from', employer: 'where you work', job: 'what you do' } as Record<string, string>)[p.rel] ?? `your ${p.rel}`} yet.`;
    }
    case 'chain': {
      const links = [p.top, ...p.via, p.bottom], steps = links.slice(0, -1).map((x, k) => `${x} manages ${links[k + 1]}`).join(', and ');
      if (p.asked === 'direct') return p.via.length ? (style === 'short' ? `Not directly: through ${list(p.via)}.` : `Not directly, as far as you've told me: ${steps}.`) : `Yes, ${p.top} manages ${p.bottom} directly.`;
      if (!p.via.length) return `Yes, ${p.top} manages ${p.bottom} directly.`;
      return style === 'short' ? `Yes, through ${list(p.via)}.` : `Yes, through ${list(p.via)}: ${steps}.`;
    }
    case 'amounts': {
      const { a, b, unit } = p, A = money(a.v, unit), B = money(b.v, unit), both = `the ${a.label} is ${A} and the ${b.label} is ${B}`;
      if (p.op === 'sum') return style === 'short' ? `${money(a.v + b.v, unit)}.` : `${money(a.v + b.v, unit)}: ${both}.`;
      if (p.op === 'difference') return style === 'short' ? `${money(Math.abs(a.v - b.v), unit)}.` : `${money(Math.abs(a.v - b.v), unit)}: ${both}.`;
      if (a.v === b.v) return `They're the same: ${A} each.`;
      if (p.op === 'is-more' || p.op === 'is-less') { const yes = p.op === 'is-more' ? a.v > b.v : a.v < b.v; return style === 'short' ? `${yes ? 'Yes' : 'No'}.` : `${yes ? 'Yes' : 'No'}: ${both}.`; }
      const first = (a.v > b.v) === (p.op === 'more') ? a.label : b.label;
      return style === 'short' ? `The ${first}.` : `The ${first}: ${both}.`;
    }
  }
}

/** Does the sentence still say the plan? Names and values in it, a no kept a no, numbers kept. */
export function keeps(p: Plan, sentence: string): boolean {
  const has = (w: string) => sentence.toLowerCase().includes(w.toLowerCase());
  const saysNo = /\b(?:not|no|isn't|aren't|doesn't|don't|never)\b|n't\b/i.test(sentence.replace(/^No,?\s+(?=it'?s the other way)/i, ''));
  switch (p.say) {
    case 'facts': {
      /* briefly, the side the question named may be left out; the answer's side never is */
      const brief = !p.facts.every(f => f.s === 'you' || has(f.s)) || !p.facts.every(f => has(f.o));
      const shown = (f: Fact) => (f.s === 'you' || has(f.s) || p.given === 's') && (has(f.o) || p.given === 'o');
      return p.facts.every(shown) && (!brief || !!p.given || p.facts.every(f => f.s === 'you')) && (p.facts.some(f => f.neg) ? saysNo : !saysNo);
    }
    case 'unknown': return /haven't told me/i.test(sentence) && (p.s === 'you' || has(p.s));
    case 'chain': return p.via.every(has) && (p.asked === 'direct' && p.via.length ? /^Not directly/.test(sentence) : /^Yes/.test(sentence));
    case 'amounts': {
      const digits = sentence.replace(/,/g, '');
      const want = p.op === 'sum' ? [p.a.v + p.b.v] : p.op === 'difference' ? [Math.abs(p.a.v - p.b.v)] : [];
      return want.every(v => digits.includes(String(Number(v.toFixed(2))).replace(/\.0+$/, '')));
    }
  }
}

/** The plan said in words, checked; if the wording ever loses the meaning, the facts are said plainly instead. */
export function compose(p: Plan, style: Style = styleNow()): string {
  const s = tidyOwn(realize(p, style));
  if (keeps(p, s)) return s;
  const full = tidyOwn(realize(p, 'full'));
  if (style !== 'full' && keeps(p, full)) return full;
  return p.say === 'facts' ? p.facts.map(f => `${f.s} · ${f.neg ? 'not ' : ''}${f.rel} · ${f.o}`).join('; ') : full;
}
