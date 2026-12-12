/* Stage "language": a question in one of the nine grammar packs (es, fr, pt, ru, hi, zh, ar, bn, ur) answered in
   that language.

     "¿Cuál es la capital de Japón?"
        \u251c\u2500 which language: the script, then (for Latin script) the pack's own grammar words and the word list
        \u251c\u2500 read: names and the words for capital, country, where... (word list), case and other forms undone with the
        \u2502        pack (\u0424\u0440\u0430\u043d\u0446\u0438\u0438 -> \u0424\u0440\u0430\u043d\u0446\u0438\u044f), into one of the shapes the English stages know:
        \u2502        "what is the capital of japan"
        \u251c\u2500 answer: through the general stage's reader (or the reasoning one), with its source
        \u2514\u2500 say it: the answer's meaning made into a clause and said with the grammar engine:
                   "Tokio es la capital de Japón."  Fuente: ...

   It never pretends: a word it cannot say in that language gives the English answer with a plain note in that
   language, and a question it cannot read keeps the old reply, which says in English that Ask doesn't speak the
   language yet. The word list
   for a language (src/stages/words/<code>.json, a few kilobytes) and the pack are loaded only when a message is in
   that language. Nothing is kept between turns. */
import type { Reply } from '../chat';
import type { Stage } from '../runtime';
import type { Clause, NounPhrase, AnyPack } from '../developmental/grammar';
import type { Atom } from '../developmental/mir';
import { pack as cite } from './general.ts';

type Words = {
  names: Record<string, string>; kinds: Record<string, [string, 'm' | 'f' | 'n']>;
  ask: { where: string[]; what: string[]; capital: string[]; in: string[]; is: string[] };
  yes: string; no: string; source: string; inEnglish: string; cannot: string; and: string; but: string;
  /** the article a name takes ("la France", "o Brasil"), by id; a name without one takes none */
  articles?: Record<string, string>;
};

/* The articles French and Portuguese put before a country or continent: at the start of the sentence ("La France
   est…"), after "de" (du, de la, de l', des; do, da, dos, das) and after "en"/"em" (au, aux, en; no, na, nos, nas).
   The grammar packs say names bare; this puts back what a speaker says. */
export function withArticles(lang: string, w: Words, sentence: string, ids: string[]): string {
  const art = w.articles;
  if (!art || (lang !== 'fr' && lang !== 'pt')) return sentence;
  let out = sentence;
  for (const id of ids) {
    const a = art[id], n = w.names[id];
    if (!a || !n) continue;
    const esc = n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1);
    const bare = a === "l'" ? `l'${n}` : `${a} ${n}`;
    if (lang === 'fr') {
      const de = a === 'le' ? `du ${n}` : a === 'les' ? `des ${n}` : `de ${bare}`;
      const en = a === 'le' ? `au ${n}` : a === 'les' ? `aux ${n}` : `en ${n}`;
      out = out.replace(new RegExp(`(^|[\\s(])(?:de\\s+|d')${esc}(?=$|[\\s.,;])`, 'gu'), `$1${de}`)
        .replace(new RegExp(`(^|\\s)en\\s+${esc}(?=$|[\\s.,;])`, 'gu'), `$1${en}`)
        .replace(new RegExp(`^${esc}(?=\\s)`, 'u'), cap(bare));
      /* (a plural subject takes a plural verb: "Les États-Unis sont un pays et sont en Amérique du Nord") */
      if (a === 'les' && out.startsWith(cap(bare))) out = out.replace(/\best\b/g, 'sont');
    } else {
      const de = `d${a} ${n}`, em = `n${a} ${n}`;
      out = out.replace(new RegExp(`(^|\\s)de\\s+${esc}(?=$|[\\s.,;])`, 'gu'), `$1${de}`)
        .replace(new RegExp(`(^|\\s)em\\s+${esc}(?=$|[\\s.,;])`, 'gu'), `$1${em}`)
        .replace(new RegExp(`^${esc}(?=\\s)`, 'u'), cap(bare));
      if (a === 'os' && out.startsWith(cap(bare))) out = out.replace(/(^|\s)é(?=\s)/g, '$1são').replace(/(^|\s)está(?=\s|$)/g, '$1estão');
    }
  }
  return out;
}
const WORDS: Record<string, () => Promise<{ default: unknown }>> = {
  es: () => import('./words/es.json', { with: { type: 'json' } }), fr: () => import('./words/fr.json', { with: { type: 'json' } }),
  pt: () => import('./words/pt.json', { with: { type: 'json' } }), ru: () => import('./words/ru.json', { with: { type: 'json' } }),
  hi: () => import('./words/hi.json', { with: { type: 'json' } }), zh: () => import('./words/zh.json', { with: { type: 'json' } }),
  ar: () => import('./words/ar.json', { with: { type: 'json' } }), bn: () => import('./words/bn.json', { with: { type: 'json' } }),
  ur: () => import('./words/ur.json', { with: { type: 'json' } }),
};
const CAPITALS = new Set(['paris', 'madrid', 'berlin', 'rome', 'tokyo', 'beijing', 'new-delhi', 'ottawa', 'brasilia', 'cairo', 'mexico-city', 'dhaka', 'islamabad', 'lisbon', 'london', 'washington-dc']);
const CONTINENTS = new Set(['europe', 'asia', 'africa', 'north-america', 'south-america', 'oceania']);

const fold = (s: string) => s.normalize('NFC').toLocaleLowerCase();
const PUNCT = /[¿?\uff1f\u3002\uff01!¡\u060c\u061f,.;:\u0964\u06d4"\u201c\u201d«»()]/gu;
const ENGLISH_HINT = /\b(?:what|where|which|is|are|the|of|capital|does|do)\b/i;
const URDU_LETTERS = /[\u0679\u0688\u0691\u06ba\u06d2\u06d3\u06c1\u06be\u06af\u06a9\u06cc]/u;

/** The language of a message among the packs, or null. Latin script needs the pack's own words to decide. */
async function languageOf(text: string): Promise<string | null> {
  const { detectScripts } = await import('../developmental/script.ts');
  const script = detectScripts(text)[0]?.script;
  if (script === 'Cyrillic') return 'ru';
  if (script === 'Devanagari') return 'hi';
  if (script === 'Bengali') return 'bn';
  if (script === 'Han') return 'zh';
  if (script === 'Arabic') return URDU_LETTERS.test(text) ? 'ur' : 'ar';
  if (script !== 'Latin') return null;
  const tokens = fold(text).replace(PUNCT, ' ').split(/\s+/).filter(Boolean);
  if (!tokens.length || tokens.length > 24) return null;
  const marked = /[¿¡ñáéíóúãõçàèêâ\u0153]|qu'|est-ce/iu.test(text);
  if (ENGLISH_HINT.test(text) && !marked) return null;
  /* the grammar packs cost a few megabytes, so they are loaded only when the message has a mark of these languages or
     a word from one of their small word lists ("hi there" loads nothing more) */
  if (!marked) {
    const lists = await Promise.all(['es', 'fr', 'pt'].map(l => WORDS[l]().then(m => m.default as Words)));
    const listed = new Set(lists.flatMap(w => [...Object.values(w.ask).flat(), ...Object.values(w.names), ...Object.values(w.kinds).map(k => k[0])]).flatMap(x => fold(x).split(' ')));
    if (!tokens.some(t => listed.has(t))) return null;
  }
  const [{ PACKS }, { closedWords2 }] = await Promise.all([import('../developmental/grammar.ts'), import('../developmental/grammar-engine.ts')]);
  const scores: [string, number][] = [];
  for (const l of ['es', 'fr', 'pt']) {
    const w = (await WORDS[l]()).default as Words;
    const own = new Set([...closedWords2(PACKS[l] as import('../developmental/grammar-engine').Pack2), ...Object.values(w.ask).flat().map(fold)]);
    scores.push([l, tokens.filter(t => own.has(t)).length + (l === 'es' && /[¿¡ñ]/u.test(text) ? 2 : 0) + (l === 'pt' && /[ãõ]/u.test(text) ? 2 : 0) + (l === 'fr' && /[èêâ\u0153]|qu'|est-ce/u.test(text) ? 2 : 0)]);
  }
  scores.sort((a, b) => b[1] - a[1]);
  return scores[0][1] >= 2 && scores[0][1] > scores[1][1] ? scores[0][0] : null;
}

/** What the reader found: names (by the packages' ids) in the order they appear, and which question words. */
type Read = { names: string[]; kinds: string[]; where: boolean; what: boolean; capital: boolean; place: boolean; question: boolean };

function read(lang: string, w: Words, pack: AnyPack, text: string, lemmas: (t: string) => string[]): Read {
  const spaced = lang !== 'zh';
  let t = ' ' + fold(text).replace(PUNCT, ' ').replace(/\s+/g, ' ').trim() + ' ';
  /* French and Italian-style elision: "l'Allemagne" is "l' allemagne", so the name is a word of its own */
  if (lang === 'fr') t = t.replace(/(\s)(l|d|j|n|s|c|qu)['\u2019](?=\p{L})/gu, "$1$2' ");
  const found: { id: string; at: number }[] = [];
  /* names first, longest first, each taken out once found ("ciudad de méxico" before "méxico") */
  const byLength = Object.entries(w.names).sort((a, b) => b[1].length - a[1].length);
  const tokenHit = (forms: string[]) => {
    const toks = t.trim().split(' ');
    for (let i = 0; i < toks.length; i++) for (const f of forms) {
      const parts = f.split(' ');
      const last = toks[i + parts.length - 1];
      if (last === undefined) continue;
      const lead = parts.slice(0, -1).every((p, j) => toks[i + j] === p);
      /* the last word may carry a case ending the pack makes (\u0424\u0440\u0430\u043d\u0446\u0438\u0438, \u09ab\u09cd\u09b0\u09be\u09a8\u09cd\u09b8\u09c7\u09b0) */
      if (lead && (last === parts[parts.length - 1] || lemmas(last).includes(parts[parts.length - 1]) ||
        (lang === 'bn' && last.startsWith(parts[parts.length - 1]) && last.length - parts[parts.length - 1].length <= 3))) return { i, n: parts.length };
    }
    return null;
  };
  for (const [id, native] of byLength) {
    const f = fold(native);
    if (!spaced) {
      const at = t.indexOf(f);
      if (at >= 0) { found.push({ id, at }); t = t.slice(0, at) + ' '.repeat(f.length) + t.slice(at + f.length); }
      continue;
    }
    const hit = tokenHit([f, ...(lang === 'fr' || lang === 'es' || lang === 'pt' ? [] : [])]);
    if (hit) {
      const toks = t.trim().split(' ');
      found.push({ id, at: hit.i });
      toks.splice(hit.i, hit.n, ...Array(hit.n).fill('\u0001'));
      t = ' ' + toks.join(' ') + ' ';
    }
  }
  found.sort((a, b) => a.at - b.at);
  const has = (forms: string[]) => forms.some(f => spaced ? !!tokenHit([fold(f)]) : t.includes(fold(f)));
  const kinds = Object.entries(w.kinds).filter(([k, [word]]) => k !== 'capital' && has([word])).map(([k]) => k);
  void pack;
  return { names: found.map(f => f.id), kinds, where: has(w.ask.where), what: has(w.ask.what), capital: has([...w.ask.capital, w.kinds.capital[0]]),
    place: has(w.ask.in), question: /[?\uff1f\u061f]/u.test(text) || has(w.ask.where) || has(w.ask.what) };
}

/** The English question the other stages understand, or null when the shape is not one of these. */
function question(r: Read): string | null {
  const shown = (id: string) => id.replace(/-/g, ' ');
  const [a, b] = r.names;
  if (r.names.length === 1 && r.capital && !CAPITALS.has(a)) return `what is the capital of ${shown(a)}`;
  if (r.names.length === 2 && r.capital) {
    const city = CAPITALS.has(a) ? a : b, country = city === a ? b : a;
    return CAPITALS.has(city) && !CAPITALS.has(country) ? `is ${shown(city)} the capital of ${shown(country)}` : null;
  }
  if (r.names.length === 1 && r.where) return `where is ${shown(a)}`;
  if (r.names.length === 1 && r.kinds.length === 1) return `is ${shown(a)} a ${r.kinds[0]}`;
  if (r.names.length === 2 && CONTINENTS.has(b) && !CONTINENTS.has(a) && (r.place || r.where)) return `is ${shown(a)} in ${shown(b)}`;
  return null;
}

/** A name as a noun phrase in the language, or undefined when the word list has no word for it. */
function name(w: Words, id: string, pack: AnyPack, gender: (s: string) => 'm' | 'f' | 'n' | undefined): NounPhrase | undefined {
  const native = w.names[id];
  if (!native) return undefined;
  const g = gender(native);
  return { word: native, kind: 'name', number: 'sg', ...(g ? { gender: g } : {}) };
  void pack;
}

/** The answer's fact as a clause in the language, or null when a word is missing. */
function clauseOf(w: Words, a: Atom, negative: boolean, pack: AnyPack, gender: (s: string) => 'm' | 'f' | 'n' | undefined): Clause | null {
  const base = { polarity: negative ? 'negative' : 'positive', modality: 'asserted', act: 'state', tense: 'present' } as const;
  const [x, y] = a.args;
  const sx = name(w, x, pack, gender);
  if (!sx) return null;
  if (a.relation === 'capital-of') {
    const owner = name(w, y, pack, gender), cap = w.kinds.capital;
    return owner && cap ? { ...base, predicate: { lemma: cap[0], kind: 'noun', gender: cap[1], of: owner }, args: { subject: sx } } : null;
  }
  if (a.relation === 'located-in') {
    const place = name(w, y, pack, gender);
    return place ? { ...base, predicate: { lemma: '', kind: 'place' }, args: { subject: sx, location: place } } : null;
  }
  if (a.relation === 'member') {
    const k = w.kinds[y];
    return k ? { ...base, predicate: { lemma: k[0], kind: 'noun', gender: k[1] }, args: { subject: sx } } : null;
  }
  return null;
}

export const stage: Stage = {
  id: 'language',
  async answer({ text, src }) {
    const lang = await languageOf(text);
    if (!lang || !WORDS[lang]) return null;
    const [{ PACKS, generate, joinClauses }, E, w] = await Promise.all([import('../developmental/grammar.ts'), import('../developmental/grammar-engine.ts'),
      WORDS[lang]().then(m => m.default as Words)]);
    const pack = PACKS[lang];
    if (!pack || !E.isPack2(pack)) return null;
    const lemmas = (t: string) => E.lemmatize2(pack, t).map(l => l.lemma);
    const r = read(lang, w, pack, text, lemmas);
    const q = question(r);
    if (!q) {
      /* a question in the language that it cannot read is never guessed at: the old reply says plainly, in English,
         that Ask doesn't speak it yet and where a translation goes (`cannot` in the word list is for hosts) */
      if (r.question) src.why?.push(`Read as ${pack.name}, but not as a question MindBot knows how to answer yet.`);
      return null;
    }
    const G = await import('../general.ts');
    const hit = await G.askGeneral(q);
    if (!hit) {
      /* not in the packages: the reasoning stage may work it out, said in English with a note */
      const R = await import('../reason.ts');
      const why = R.reasonGeneric(q, await G.background());
      if (!why?.sources?.length) return null;
      src.why?.push(`Read as ${pack.name} ("${q}"); worked out with general rules, said in English.`);
      return { kind: 'answer', text: `${w.inEnglish} ${why.text}`, cites: why.sources.map(t => cite(t)), from: 'files', fixed: [], state: 'verified', checks: [{ label: 'Worked out step by step', ok: true }] } as Reply;
    }
    const gender = (s: string) => E.genderOf(pack, s, true);
    const yesNo = !/^(?:what|where)\b/.test(q);
    const lead = yesNo ? `${hit.negative ? w.no : w.yes}. ` : '';
    const main = clauseOf(w, hit.atom, hit.negative, pack, gender);
    let sentence: string | null = null;
    if (main) {
      /* "where is Japan?": what kind of place it is joins the answer, as one sentence with one subject
         ("Japón es un país y está en Asia"), when the packages say so */
      if (hit.atom.relation === 'located-in' && !yesNo) {
        const kind = await G.askGeneral(`is ${hit.atom.args[0].replace(/-/g, ' ')} a country`);
        const first = kind && !kind.negative && kind.package.id === hit.package.id ? clauseOf(w, kind.atom, false, pack, gender) : null;
        if (first) sentence = joinClauses(pack, first, main, { conj: w.and, drop: true });
      }
      if (!sentence) { const g = generate(pack, main); sentence = 'error' in g ? null : g.sentence; }
    }
    if (sentence) sentence = withArticles(lang, w, sentence, hit.atom.args);
    const credit = `${w.source}: ${hit.package.title} (MindBot).`;
    const body = sentence ? `${lead}${sentence} ${credit}` : `${w.inEnglish} ${hit.text}`;
    src.why?.push(`Read as ${pack.name} ("${q}"); answered from MindBot's built-in knowledge (${hit.package.title})${sentence ? ` and said in ${pack.name}` : ', said in English'}.`);
    return { kind: 'answer', text: body, cites: [cite(hit.package.title, hit.package.id)], from: 'files', fixed: [], state: 'verified', checks: [{ label: 'From MindBot\'s built-in knowledge', ok: true }] } as Reply;
  },
};
