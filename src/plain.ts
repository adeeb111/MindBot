// How people type, read as what they mean, before Ask reads a message: chat words ("u", "pls", "thx"), left-out
// apostrophes ("dont", "im"), stretched letters ("sooo", "pleeease"), common misspellings ("recieve"), joined words
// ("fedup"), spelled-out letters ("B-G-P") and one-letter slips ("thnaks", "chek") become plain words. A slip is fixed
// only when one word is clearly meant: a wrong fix is worse than none. What is technical is never touched: numbers,
// amounts, dates, file names, paths, addresses, invoice numbers, words in CAPITALS, quoted text, and the words your own
// files use. Only the words that change are replaced; the rest stays as typed. Word tables: THIRD-PARTY-NOTICES.md.

import { onIdle } from './idle';

interface Words {
  freq: string; common: string[]; core: string[]; common_names: string[]; chat: Record<string, string>; typed_contractions: Record<string, string>;
  contractions: Record<string, string>; misspellings: Record<string, string>; urgent_misspellings: Record<string, string>; joined_words: Record<string, string>;
  laughter: string[]; us_spellings: Record<string, string>; doubled_not_a_slip: string[]; real_words: string[];
}
interface Lookup { has(w: string): boolean }
interface Tables { known: Lookup; rank: { get(w: string): number | undefined }; names: Set<string>; fix: Map<string, string>; phrases: [RegExp, string][]; keep: Set<string> }
/* maths and unit words that look like slips of common ones ("sqrt" is not "sort") */
const MATHS = ['sqrt', 'cbrt', 'sin', 'cos', 'tan', 'log', 'ln', 'avg', 'mph', 'kph', 'kmh', 'lbs', 'tbsp', 'tsp', 'kelvin', 'celsius', 'fahrenheit'];

/* chat words that are also a letter or an ordinary word with a sense of their own: kept as typed ("plan b", "vitamin
   c", "cos" the lettuce); "u", "ur" and "r" are always "you", "your" and "are" in a message to Ask */
/* everyday chat spellings the tables do not have */
const MORE: Record<string, string> = {
  youre: "you're", theyre: "they're", ure: "you're", whos: "who's", hows: "how's", wheres: "where's", thats: "that's", theres: "there's",
  hw: 'how', gud: 'good', gd: 'good', mrng: 'morning', mornin: 'morning', morn: 'morning', nite: 'night', gm: 'good morning', gn: 'good night',
  helo: 'hello', hii: 'hi', hiii: 'hi', heyy: 'hey', heyyy: 'hey', tnx: 'thanks', thnx: 'thanks', tnks: 'thanks', thanx: 'thanks', thnks: 'thanks', tq: 'thank you',
  wat: 'what', wht: 'what', wats: "what's", whts: "what's", bcz: 'because', bcoz: 'because', coz: 'because', becoz: 'because', chek: 'check', chk: 'check',
  pls: 'please', plz: 'please', plss: 'please', pleas: 'please', olease: 'please', msg: 'message', pic: 'picture', doc: 'document', docs: 'documents',
  gr8: 'great', l8r: 'later', b4: 'before', '2day': 'today', '2nite': 'tonight', '2moro': 'tomorrow', '2mrw': 'tomorrow', w8: 'wait', np: 'no problem', nvm: 'never mind',
  ok: 'ok', okk: 'ok', okkk: 'ok', kk: 'ok', yup: 'yes', yep: 'yes', ty: 'thank you',
};
const KEPT = new Set('y n k b c d v x ar av sed prob cause cos tho owt wif wtf pressie pressies prezzie prezzies prezzy'.split(' '));

let tables: Tables | null = null;
/* the tables are let go after a quiet spell (idle.ts) and read again on the next message */
onIdle(() => { tables = null; slips.clear(); slipsOf = undefined; keptOf = undefined; });
/** The word tables, read once (about 300 KB, loaded only when Ask first reads a message). */
export async function loadPlain(): Promise<void> {
  if (tables) return;
  const w = (await import('./plain-words.json', { with: { type: 'json' } })).default as unknown as Words;
  usePlainWords(w);
}
/** Builds the tables from the word lists (tests pass them in directly). */
export function usePlainWords(w: Words) {
  const ranked = rankedWords(w.freq);
  const rank = { get: (x: string) => { const i = ranked(x); return i < 0 ? undefined : i; } };
  const more = new Set([...w.common, ...w.core, ...w.laughter, ...w.real_words, ...w.doubled_not_a_slip, ...Object.values(w.contractions).map(x => x.replace(/'/g, ''))]);
  const known: Lookup = { has: x => more.has(x) || ranked(x) >= 0 };
  const fix = new Map<string, string>(), phrases: [RegExp, string][] = [];
  const add = (from: string, to: string) => {
    if (from.includes(' ')) phrases.push([new RegExp(`(^|[^\\p{L}])${from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=$|[^\\p{L}])`, 'giu'), `$1${to}`]);
    else fix.set(from, to);
  };
  for (const [a, b] of Object.entries(w.misspellings)) add(a, b);
  for (const [a, b] of Object.entries(w.urgent_misspellings)) add(a, b);
  for (const [a, b] of Object.entries(w.joined_words)) add(a, b);
  for (const [a, b] of Object.entries(w.typed_contractions)) add(a, w.contractions[b] ?? b);
  for (const [a, b] of Object.entries(w.contractions)) if (a !== b) add(a, b);
  for (const [a, b] of Object.entries(w.chat)) if (!KEPT.has(a) && !known.has(a)) add(a, b);
  for (const a of ['u', 'ur', 'r', 'pls', 'plz', 'thx', 'ty']) if (w.chat[a]) fix.set(a, w.chat[a]);
  for (const [a, b] of Object.entries(MORE)) if (a !== b) fix.set(a, b);
  tables = { known, rank, names: new Set(w.common_names.map(n => n.toLowerCase())), fix, phrases, keep: new Set(MATHS) };
}
/** The 30,000 words of the frequency list, by rank, without a string or a map entry for each: the list stays one
 *  string, and a hash table of typed arrays points into it (about 0.4 MB instead of about 9 MB of a process's own
 *  memory for a Map and a Set of 30,000 strings). Returns the word's rank (the last place it has), or -1. */
function rankedWords(list: string): (w: string) => number {
  let most = 1;
  for (let at = list.indexOf(' '); at >= 0; at = list.indexOf(' ', at + 1)) most++;
  const span = new Int32Array(2 * most);
  let n = 0;
  for (let at = 0; at <= list.length;) {
    const end = list.indexOf(' ', at);
    const e = end < 0 ? list.length : end;
    if (e > at) { span[2 * n] = at; span[2 * n + 1] = e; n++; }
    at = e + 1;
  }
  let size = 1;
  while (size < n * 2) size *= 2;
  const slots = new Int32Array(size).fill(-1);
  const hashOf = (s: string, from: number, to: number) => { let h = 2166136261; for (let i = from; i < to; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };
  const same = (i: number, s: string, from: number, to: number) => span[2 * i + 1] - span[2 * i] === to - from && list.startsWith(from === 0 && to === s.length ? s : s.slice(from, to), span[2 * i]);
  for (let i = 0; i < n; i++) {
    const a = span[2 * i], b = span[2 * i + 1];
    let k = hashOf(list, a, b) & (size - 1);
    /* a word listed twice keeps its last place, as a Map would */
    while (slots[k] >= 0 && !same(slots[k], list.slice(a, b), 0, b - a)) k = (k + 1) & (size - 1);
    slots[k] = i;
  }
  return (w: string) => {
    let k = hashOf(w, 0, w.length) & (size - 1);
    while (slots[k] >= 0) { if (same(slots[k], w, 0, w.length)) return slots[k]; k = (k + 1) & (size - 1); }
    return -1;
  };
}

/** Words your files use ("Topogram", "SAR-Hmc", a company's name): never "fixed". */
export function keepWords(words: Iterable<string>) { if (tables) for (const x of words) tables.keep.add(x.toLowerCase()); }
/* the tables and the word source last kept by keepWordsOf */
let keptOf: { t: Tables; from: object } | undefined;
/** keepWords for a word source that does not change (the vocabulary): its words are kept once for each loading of the
 *  tables, not on every turn. */
export function keepWordsOf(from: object, words: () => Iterable<string>) {
  if (!tables || (keptOf?.t === tables && keptOf.from === from)) return;
  keepWords(words());
  keptOf = { t: tables, from };
}

const ABC = 'abcdefghijklmnopqrstuvwxyz';
/** The known words one edit away: a letter dropped, added, changed, or two swapped. */
function oneEdit(w: string, known: Lookup): string[] {
  const out = new Set<string>();
  for (let i = 0; i <= w.length; i++) {
    if (i < w.length) out.add(w.slice(0, i) + w.slice(i + 1));
    if (i < w.length - 1) out.add(w.slice(0, i) + w[i + 1] + w[i] + w.slice(i + 2));
    for (const c of ABC) { out.add(w.slice(0, i) + c + w.slice(i)); if (i < w.length) out.add(w.slice(0, i) + c + w.slice(i + 1)); }
  }
  out.delete(w);
  return [...out].filter(x => known.has(x));
}

/** The word meant by a slip, when one is clearly meant: the only known word one edit away, or the far more common one. */
function slip(w: string, t: Tables): string | null {
  if (w.length < 4 || t.known.has(w) || t.names.has(w) || t.keep.has(w)) return null;
  /* (the neighbours of a word are worked out once for each loading of the tables: a small, bounded memo) */
  if (slipsOf !== t) { slips.clear(); slipsOf = t; }
  const memo = slips.get(w);
  if (memo !== undefined) return memo;
  if (slips.size >= 256) slips.clear();
  const r = slipOnce(w, t);
  slips.set(w, r);
  return r;
}
const slips = new Map<string, string | null>();
let slipsOf: Tables | undefined;
function slipOnce(w: string, t: Tables): string | null {
  const c = oneEdit(w, t.known).sort((a, b) => (t.rank.get(a) ?? 1e6) - (t.rank.get(b) ?? 1e6));
  if (!c.length) return null;
  if (c.length === 1) return c[0];
  /* (a short word has many neighbours: fixed only when just one word fits) */
  if (w.length < 5) return null;
  const r0 = t.rank.get(c[0]) ?? 1e6, r1 = t.rank.get(c[1]) ?? 1e6;
  return r0 < 3000 && r1 > r0 * 20 ? c[0] : null;
}

/** "pleeease" -> "please", "sooo" -> "so": the letters run on, cut to two and then to one, whichever is a word. */
function unstretch(w: string, t: Tables): string | null {
  if (!/(\p{L})\1\1/u.test(w)) return null;
  const two = w.replace(/(\p{L})\1{2,}/gu, '$1$1'), one = w.replace(/(\p{L})\1{2,}/gu, '$1');
  return t.known.has(two) ? two : t.known.has(one) ? one : slip(one, t) ?? one;
}

const TECH = /[\d_@\\/:#$\u20ac£¥\u20b9\u09f3%=<>{}[\]|~^&*+]|\.\p{L}/u;

export interface Plain { text: string; changes: [string, string][] }
/** The message in plain words; what changed, word by word. Before the tables are loaded, the message as typed. */
export function plain(text: string): Plain {
  const t = tables;
  if (!t) return { text, changes: [] };
  const changes: [string, string][] = [];
  /* quoted text and `code` stay exactly as typed */
  const held: string[] = [];
  let s = text.replace(/`[^`]*`|"[^"]*"|\u201c[^\u201d]*\u201d/g, m => `\u0000${held.push(m) - 1}\u0000`);
  /* "B-G-P", "b.g.p": letters spelled out are one word, in capitals (not "e.g." or "i.e.") */
  s = s.replace(/(?<![\p{L}\p{N}])((?:\p{L}[-.]){2,}\p{L})(?![\p{L}\p{N}])\.?/gu, (m, x: string) => {
    if (/^(e\.g|i\.e|a\.m|p\.m)$/i.test(x)) return m;
    const to = x.replace(/[-.]/g, '').toUpperCase(); changes.push([m, to]); return to;
  });
  /* phrases first ("chest pane" -> "chest pain") */
  for (const [rx, to] of t.phrases) s = s.replace(rx, (m, pre: string) => { const r = m.replace(rx, to); if (r !== m) changes.push([m.slice(pre.length), r.slice(pre.length)]); return r; });
  s = s.replace(/[\p{L}\p{N}][\p{L}\p{N}'\u2019._@\\/:#-]*/gu, (tok, at: number) => {
    /* ("gr8", "b4", "2day": chat words with a digit in them) */
    const chatNum = /^[a-z]*\d[a-z]*$/i.test(tok) && t.fix.get(tok.toLowerCase());
    if (chatNum) { changes.push([tok, chatNum]); return chatNum; }
    /* (only words in Latin letters: another script is read as written) */
    if (/[^\p{Script=Latin}\d'\u2019._@\\/:#-]/u.test(tok)) return tok;
    if (TECH.test(tok) || (tok.length > 1 && tok === tok.toUpperCase() && /\p{Lu}/u.test(tok))) return tok;
    /* a capital inside the message is a name ("Acme", "Rogers"): kept, unless it opens the message */
    if (/^\p{Lu}/u.test(tok) && at > 0 && !/[.!?]\s*$/.test(s.slice(0, at))) return tok;
    const w = tok.toLowerCase().replace(/\u2019/g, "'"), bare = w.replace(/'/g, '');
    if (t.keep.has(w) || t.keep.has(bare)) return tok;
    /* a word with its ending after an apostrophe ("you're", "they've", "Anna's") is written as meant: without the
       apostrophe it may look like a slip of another word ("youre" is one letter from "your") */
    if (/^[a-z]+'(?:re|ve|ll|d|s|m|t)$/.test(w) && !t.fix.has(w)) return tok;
    let to = t.fix.get(w) ?? t.fix.get(bare) ?? null;
    /* a dropped g ("runnin", "workin'", "freezin"): the word with its g, when that is a word and this is not */
    if (!to && !t.known.has(bare) && /^[a-z]{2,}in$/.test(bare) && t.known.has(bare + 'g')) to = bare + 'g';
    if (!to && !t.known.has(bare)) to = unstretch(bare, t) ?? slip(bare, t);
    if (!to || to === w) return tok;
    const cased = /^\p{Lu}/u.test(tok) ? to[0].toUpperCase() + to.slice(1) : to;
    changes.push([tok, cased]);
    return cased;
  });
  /* punctuation as meant: "??" is "?", "!!!" is "!", "..." a pause, a dash between words a comma */
  s = s.replace(/([?!])[?!]+/g, '$1').replace(/\.{3,}|\u2026/g, '.').replace(/(\p{L})\s+[\u2013\u2014-]{1,2}\s+(?=\p{L})/gu, '$1, ').replace(/\s+([,.!?])/g, '$1');
  s = s.replace(/\u0000(\d+)\u0000/g, (_, i: string) => held[+i]);
  return { text: s, changes };
}

/* how a question starts, and the chatter around one */
const OPENS = /^(?:how|what|why|when|where|who|which|whose|is\s+there|are\s+there|any\s+(?:idea|ideas|tips?|way)|(?:can|could|would|should|do|does|did|will|is|are)\s+(?:i|you|we|it|they|there|my|this|that)\b)/i;
const CHATTER = /\b(?:i\s+was\s+(?:thinking|wondering)|honestly|anyway[s]?|so\s+yeah|basically|i\s+(?:dont|don't|do\s+not)\s+know|kind\s+of|sort\s+of|lately|um+|uh+|like,|you\s+know|whatever|long\s+story)\b/i;
/** The real question inside a long, rambling message ("so yeah I was thinking… anyway how do I make my laptop
 *  faster"): its last part that is asked, when the rest is chatter. null when the message is short, is one question, or
 *  says something before it that is not chatter (a lesson, a fact: those are read whole). */
export function askedIn(text: string): string | null {
  const words = text.trim().split(/\s+/);
  if (words.length < 14) return null;
  const parts = text.split(/[.!?;]+\s*|,\s*(?=(?:so|anyway|anyways|but|and|basically)\b)|\s+(?=(?:anyway|anyways|so\s+yeah|basically)\b)/i).map(p => p.replace(/^(?:and|but|so|anyway[s]?|basically|so\s+yeah)\b[,\s]*/i, '').trim()).filter(Boolean);
  for (let i = parts.length - 1; i > 0; i--) {
    const p = parts[i];
    if (!OPENS.test(p) || p.split(/\s+/).length < 3) continue;
    const before = parts.slice(0, i).join(' ');
    if (!CHATTER.test(before) && before.split(/\s+/).length < 20) return null;
    return p.replace(/[,\s]+$/, '') + (/\?$/.test(p) ? '' : '?');
  }
  return null;
}
