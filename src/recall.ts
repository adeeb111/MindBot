// Recall: a question about what you told MindBot, read once and looked up in everything it keeps from you.
//
// Each store reads its own questions with its own patterns (said.ts "what is my X", entity-talk.ts "where does X
// live", taught.ts the question taught or a close rewording, memory.ts word meanings used only to widen a search). A
// question worded any other way fell through to file search: "what phone do I have?", "which city is Omar in?",
// "where does Sam work now?", "what does PO mean?". Recall runs when nothing answered (chat.ts), reads the question
// into one frame (who it is about, the words that say what about them, a year or "now", yes-or-no) and asks every
// store with it, through one shared set of words for each kind of relation.
//
// It only answers from what you said, in MindBot's own wording, and says so. When the question is about someone you
// told it of but not about this, it says it wasn't told; when it is about no one and nothing you told it, it returns
// null and the turn goes on as before.

import { saidFacts, answerAbout } from './said';
import { local } from './space';
import { glossary } from './memory';
import { taughtAnswers, namesApp } from './taught';

export interface Recalled { text: string; why: string }

/* words that say nothing about what is asked */
const GLUE = new Set('a an the is are was were be been am do does did done to of in on at for with from by about as and or but if so that this these those it its i me my mine you your he she him her his they them their we us our what which who whom whose where when why how can could would should will shall may might must please tell know say said kind sort type any some one there here now currently today these days moment still yet ever again also just really much many very'.split(' '));
/* a simple stem: "lives", "living", "lived" → "live"; "parents" → "parent" */
const stem = (w: string) => w.replace(/'s$/, '').replace(/(?:ies)$/, 'y').replace(/(?<=\w{3})(?:ing|ed)$/, '').replace(/(?<=\w{3})e?s$/, '').replace(/(?<=\w{3})e$/, '');
const words = (s: string) => s.toLowerCase().replace(/[\u2019`]/g, '\'').match(/[a-z0-9']+/g) ?? [];

/* the words that ask about each kind of relation; a fact's relation belongs to the kind its own words name */
const KINDS: Record<string, string[]> = {
  home: ['live', 'liv', 'based', 'city', 'town', 'home', 'resid', 'stay', 'located', 'place', 'lives in', 'where'],
  work: ['work', 'job', 'employer', 'employ', 'company', 'firm', 'office', 'works at', 'worked at'],
  car: ['car', 'drive', 'driv', 'vehicle'],
  age: ['old', 'age'],
  from: ['from', 'born', 'country'],
};
const kindOfRel = (rel: string): string | null => {
  const r = rel.toLowerCase();
  if (/^(?:lives? in|home|city|hometown|address)$/.test(r)) return 'home';
  if (/^(?:works? at|worked at|employer|company)$/.test(r)) return 'work';
  if (r === 'car') return 'car';
  if (r === 'age') return 'age';
  if (/^(?:from|country|birthplace)$/.test(r)) return 'from';
  return null;
};
/* verbs of having, which any thing of yours can be asked with ("what phone do I have / use / ride") */
const HAVE = new Set(['have', 'hav', 'own', 'got', 'use', 'us', 'ride', 'rid', 'carry', 'carri', 'bought', 'buy', 'call', 'nam', 'named', 'called']);
/** Every word that matters in the question is covered by the fact: its relation's words, the words for its kind, a
 *  verb of having, the one it is about, or a year. "What colour is my phone?" is not answered by "Your phone is a
 *  Pixel": "colour" is not covered, so the honest answer is that it wasn't told. */
function covers(rel: string, asked: Set<string>, about: string[], value = ''): boolean {
  const own = new Set([...words(rel), ...words(value)].map(stem));
  const k = kindOfRel(rel), cues = new Set(k ? KINDS[k].flatMap(c => c.split(' ')).map(stem) : []);
  return [...asked].every(w => own.has(w) || cues.has(w) || HAVE.has(w) || about.includes(w) || /^\d+$/.test(w));
}
/** How well a fact's relation fits the question's words: its own words, or the kind of relation they ask about. */
function fit(rel: string, asked: Set<string>, raw: string): number {
  const own = words(rel).map(stem).filter(w => !GLUE.has(w));
  let n = own.filter(w => asked.has(w)).length * 2;
  const k = kindOfRel(rel);
  if (k && KINDS[k].some(c => c.includes(' ') ? raw.includes(c) : asked.has(stem(c)) || asked.has(c))) n += 2;
  return n;
}

/* the facts about named people and things (entity-talk.ts), loaded only when there are any: most turns never need it */
type Ent = Awaited<ReturnType<typeof import('./entity-talk')['recallFacts']>>;
async function recallFacts(now: Date): Promise<Ent> { return /"facts":\[\{/.test(local.getItem('entities.v1') ?? '') ? (await import('./entity-talk')).recallFacts(now) : []; }

/** Everyone and everything you told MindBot of by name, longest first (so "Mia Lopez" before "Mia"). */
function names(ents: Ent): string[] {
  const set = new Set<string>();
  for (const f of saidFacts()) { if (f.s !== 'you') set.add(f.s); if (/ of$|^(?:manages|reports to)$/.test(f.rel)) set.add(f.o); }
  for (const f of ents) set.add(f.name);
  return [...set].filter(n => /^\p{Lu}/u.test(n)).sort((a, b) => b.length - a.length);
}

/** Whether the text names someone or something you told MindBot of. */
export const namedIn = async (text: string, now: Date = new Date()) => { const t = text.toLowerCase(); return names(await recallFacts(now)).some(n => new RegExp(`(?:^|[^\\p{L}])${n.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:'s)?(?:$|[^\\p{L}])`, 'u').test(t)); };

const ROLE: Record<string, { rel: string; inverse?: boolean }[]> = {
  mother: [{ rel: 'mother of' }], mum: [{ rel: 'mother of' }], mom: [{ rel: 'mother of' }],
  father: [{ rel: 'father of' }], dad: [{ rel: 'father of' }],
  parent: [{ rel: 'mother of' }, { rel: 'father of' }],
  manager: [{ rel: 'manages' }, { rel: 'reports to', inverse: true }], boss: [{ rel: 'manages' }, { rel: 'reports to', inverse: true }],
};

/** The answer to a question about what you told MindBot, or null when it is not one. */
export async function recall(question: string, now: Date = new Date()): Promise<Recalled | null> {
  /* nothing kept that could answer it, and not about you: done before any pattern runs (most turns stop here; each
     pattern that runs keeps compiled code in memory) */
  const terms = glossary(), taught = taughtAnswers(), personal = /\b(?:i|me|my|mine)\b/i.test(question);
  const ents = !personal || terms.length || taught.length ? await recallFacts(now) : [];
  const named = names(ents);
  if (!terms.length && !taught.length && !personal && !named.length) return null;
  const raw = question.trim().toLowerCase().replace(/[\u2019`]/g, '\'')
    .replace(/\b(what|where|who|how|when)(?:'s|s)\b/g, '$1 is').replace(/[?!.]+\s*$/, '');
  if (!raw || raw.length > 200) return null;
  const ws = words(raw);
  const first = ws[0] ?? '';
  const yesNo = /^(?:is|are|was|were|do|does|did|has|have|had)$/.test(first);
  if (!yesNo && !/^(?:what|which|where|who|when|how)$/.test(first) && !/\?\s*$/.test(question)) return null;

  /* a word you taught the meaning of: "what does PO mean?", "what is PO short for?", "what's an SOW?" */
  for (const g of terms) {
    const t = g.term.toLowerCase();
    if (!new RegExp(`\\b${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(raw)) continue;
    if (/\b(?:mean|means|meaning|stand|stands|short|abbreviation)\b/.test(raw) || new RegExp(`^what\\s+is\\s+(?:an?\\s+|the\\s+)?${t}$`).test(raw)) {
      return { text: `${g.term} means ${g.means}.`, why: 'Answered from a word you taught: not from your files.' };
    }
  }

  /* an answer you taught, asked in other words: every word that matters in the taught question is in this one */
  const asked = new Set(ws.filter(w => !GLUE.has(w)).map(stem));
  for (const k of taught) {
    if (namesApp(k.a)) continue;
    const need = words(k.q).filter(w => !GLUE.has(w)).map(stem);
    const extra = [...asked].filter(w => !need.includes(w) && !/^(?:find|located|kept|put)$/.test(w));
    if (need.length >= 2 && need.every(w => asked.has(w)) && extra.length <= 2) return { text: k.a, why: `Your own answer, taught for "${k.q}": asked in other words.` };
  }

  const year = /\b(19\d\d|20\d\d)\b/.exec(raw)?.[1];
  const nowAsked = /\b(?:now|currently|today|these days|at the moment|anymore|still)\b/.test(raw);

  /* about you */
  if (personal) {
    const facts = saidFacts().filter(f => f.s === 'you' && !f.negated);
    let best: { rel: string; n: number } | null = null;
    for (const f of facts) { const n = fit(f.rel, asked, raw); if (n > 0 && covers(f.rel, asked, [], f.o) && (!best || n > best.n)) best = { rel: f.rel, n }; }
    if (best) { const a = answerAbout({ s: 'you', rel: best.rel }); if (a.found) return { text: a.text, why: 'Answered from what you stated about yourself: not from your files.' }; }
    return null;
  }

  /* about someone or something you named */
  const who = named.find(n => new RegExp(`(?:^|[^\\p{L}])${n.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:'s)?(?:$|[^\\p{L}])`, 'u').test(raw));
  if (!who) return null;
  const W = who.toLowerCase();
  const said = 'Answered from what you stated about them: not from your files.';

  /* "who is X's mother / are X's parents / is X's boss": the relation pointing at them */
  const role = new RegExp(`${W}'s\\s+(mother|mum|mom|father|dad|parents?|manager|boss)\\b`).exec(raw) ?? new RegExp(`\\b(mother|mum|mom|father|dad|parents?|manager|boss)\\s+of\\s+${W}\\b`).exec(raw);
  if (role) {
    const want = ROLE[role[1].replace(/s$/, '')] ?? [];
    const hits = saidFacts().filter(f => !f.negated && want.some(r => r.rel === f.rel && (r.inverse ? f.s.toLowerCase() === W : f.o.toLowerCase() === W)));
    if (!hits.length) return { text: `I don't know. You haven't told me ${who}'s ${role[1]}.`, why: said };
    const lines = hits.map(f => f.rel === 'reports to' ? `${who} reports to ${f.o}` : f.rel === 'manages' ? `${f.s} manages ${who}` : `${f.s} is ${who}'s ${f.rel.replace(/ of$/, '')}`);
    return { text: `${lines.join(', and ')}.`, why: said };
  }

  /* the facts about them, those that fit the words asked, at the time asked */
  type F = { rel: string; o: string; text: string; inYear(y: number): boolean; nowHolds: boolean; past: boolean; dated?: boolean };
  const theirs: F[] = ents.filter(f => f.name.toLowerCase() === W);
  for (const f of saidFacts().filter(x => x.s.toLowerCase() === W && !x.negated && !/ of$|^(?:manages|reports to)$/.test(x.rel))) {
    const a = answerAbout({ s: f.s, rel: f.rel });
    if (a.found) theirs.push({ rel: f.rel, o: f.o, text: a.text.replace(/\.$/, ''), inYear: () => true, nowHolds: true, past: false });
  }
  /* "where is Omar?": where they live, then where they work */
  const where = (rel: string) => first === 'where' ? ({ home: 1.5, work: 1 } as Record<string, number>)[kindOfRel(rel) ?? ''] ?? 0 : 0;
  const about = words(who).map(stem);
  const scored = theirs.map(f => ({ f, n: fit(f.rel, asked, raw) + where(f.rel) })).filter(x => x.n > 0 && covers(x.f.rel, asked, about, x.f.o));
  const top = Math.max(0, ...scored.map(x => x.n));
  let fits = scored.filter(x => x.n === top).map(x => x.f);
  if (!fits.length) {
    /* asked about them, but not about anything you told: say so, rather than search files for it */
    return theirs.length || yesNo ? null : { text: `I don't know. You haven't told me that about ${who}.`, why: said };
  }
  /* a year asked: what held then, by its dates; a fact said without dates is known for now, so it answers a past year
     only when nothing dated does */
  if (year) { const then = fits.filter(f => f.inYear(+year)), dated = then.filter(f => f.dated); fits = dated.length ? dated : then.filter(f => !f.dated && +year >= now.getFullYear()); }
  else if (nowAsked || /^(?:does|is|are|do)$/.test(first) || /\b(?:does|is)\b/.test(raw.split(W)[0] ?? '')) { const cur = fits.filter(f => f.nowHolds); if (cur.length) fits = cur; }
  if (yesNo) {
    /* "did Sam work at Acme in 2020?": yes when a fact with that value holds then; no, with what is known, when not */
    const named = theirs.filter(f => raw.includes(f.o.toLowerCase()) && fit(f.rel, asked, raw) > 0);
    if (!named.length) return null;
    const holds = named.filter(f => year ? f.inYear(+year) : f.nowHolds);
    return { text: holds.length ? `Yes. ${holds[0].text}.` : `No. ${named.map(f => f.text).join('. ')}.`, why: said };
  }
  if (!fits.length) return { text: `I don't know${year ? ` about ${year}` : ''}. What you told me: ${[...new Set(scored.map(x => x.f.text))].join('. ')}.`, why: said };
  return { text: `${[...new Set(fits.map(f => f.text))].join('. ')}.`, why: said };
}
