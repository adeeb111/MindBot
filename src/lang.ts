// Ask in your language. Ask speaks English; it can read your files in any script, but understanding a language needs
// more than its letters. So Ask's own words are one file anyone can translate: Ask writes it to a folder on this PC
// (Documents\PDFBrick\Ask languages), you (or any AI tool) translate it and save it there, and Ask speaks it from then
// on. A translated line keeps its {addr} and {v} places, or Ask keeps the English for that line: a translation cannot
// break an answer. Facts, numbers and quotes from your files are never translated: they stay as the files have them.
import { local, onSpace } from './space';
import { SAY } from './talk';
import { MOMENT_LINES } from './voice';

/** Ask's own fixed words (the replies said whole; lines with a {v} or {addr} keep them). */
export const ASK_WORDS = [
  'Hi. Ask me about your files, or tell me what to do with them.', 'I couldn\'t find that in your files.',
  'No folders are indexed yet. Add the folders with your files, then ask again.', 'No file in your indexed folders fits that.',
  'Checking your folders for new or changed files. Unchanged ones are skipped, so it is quick. Ask away in the meantime.',
  'Got it. Facts only from now on. Say "you can talk again" to change it.', 'Good to be back. Small talk is on again.',
  'Done, I\'ve forgotten that.', 'I didn\'t have that, so there\'s nothing to forget.',
];

export interface Pack { code: string; language: string; lines: Record<string, string> }
const KEY = 'ask.lang';
let packs = new Map<string, Pack>(), current = (() => { try { return local.getItem(KEY) ?? ''; } catch { return ''; } })();

/** Every English line Ask says, once each. */
export function englishLines(): string[] {
  return [...new Set([...ASK_WORDS, ...Object.values(SAY).flat(), ...Object.values(MOMENT_LINES).flat()])];
}
/** The file to translate: what it is, how to translate it, and every line (English = English, to be replaced). */
export function template(): string {
  return JSON.stringify({
    language: 'English', code: 'en',
    how: 'Translate every value (the text after the colon) into your language, and set "language" (its name) and "code" (its two letters, such as bn, ar, fr). Keep {addr} and {v} exactly as they are. Save the file in this folder under a new name, such as bn.json.',
    lines: Object.fromEntries(englishLines().map(l => [l, l])),
  }, null, 2);
}

const places = (s: string) => (s.match(/\{(addr|v)\}/g) ?? []).sort().join(',');
/** A translation read and checked: a line is used only when it keeps the same {addr} and {v} places, is not empty and
 *  is not far longer than the English; any other line stays English. Null when the file is not a translation. */
export function readPack(name: string, text: string): Pack | null {
  let j: { language?: unknown; code?: unknown; lines?: unknown };
  try { j = JSON.parse(text); } catch { return null; }
  const code = String(j.code || name.replace(/\.json$/i, '')).toLowerCase().trim();
  if (!/^[a-z]{2,3}(-[a-z0-9]{2,8})?$/.test(code) || code === 'en' || !j.lines || typeof j.lines !== 'object') return null;
  const lines: Record<string, string> = {};
  for (const [en, tr] of Object.entries(j.lines as Record<string, unknown>)) {
    if (typeof tr !== 'string' || !tr.trim() || tr === en || tr.length > en.length * 4 + 40) continue;
    if (places(en) !== places(tr) || /<[a-z/!]/i.test(tr)) continue;
    lines[en] = tr.trim();
  }
  return Object.keys(lines).length ? { code, language: String(j.language || code), lines } : null;
}

/** The translations in the folder, read again (the desktop app writes the English file there each time). */
export async function loadPacks(read: (template: string) => Promise<{ dir: string; files: [string, string][] }>): Promise<{ dir: string; packs: Pack[] }> {
  const { dir, files } = await read(template());
  packs = new Map(files.map(([n, t]) => readPack(n, t)).filter((p): p is Pack => !!p).map(p => [p.code, p]));
  read_ = true;
  return { dir, packs: [...packs.values()] };
}
let read_ = false;
onSpace(() => { packs = new Map(); read_ = false; try { current = local.getItem(KEY) ?? ''; } catch { current = ''; } });
/** True once the folder has been read this session. */
export const packsRead = () => read_;
/** Uses a translation already read (tests, and the web app's own). */
export const usePack = (p: Pack) => { packs.set(p.code, p); };

/** Ask's language now ('' is English). */
export const language = () => (packs.has(current) ? current : '');
export function setLanguage(code: string) { current = code; try { local.setItem(KEY, code); } catch { /* for this session */ } }
/** A line of Ask's in its language now: the translation when there is one, else the English. */
export const tr = (en: string) => packs.get(language())?.lines[en] ?? en;
/** The name of a language Ask has. */
export const nameOf = (code: string) => packs.get(code)?.language ?? code;
export const has = (code: string) => packs.has(code);

/* the language of a message, by its letters: only the scripts that say which language they are (each name in its own
   letters, written as \u escapes: a source file with one letter past Latin-1 is kept in memory at two bytes a letter) */
const SCRIPTS: [RegExp, string, string][] = [
  [/[\u0980-\u09ff]/u, 'bn', '\u09ac\u09be\u0982\u09b2\u09be'], [/[\u0600-\u06ff]/u, 'ar', '\u0627\u0644\u0639\u0631\u0628\u064a\u0629'], [/[\u0900-\u097f]/u, 'hi', '\u0939\u093f\u0928\u094d\u0926\u0940'],
  [/[\u3040-\u30ff]/u, 'ja', '\u65e5\u672c\u8a9e'], [/[\uac00-\ud7af]/u, 'ko', '\ud55c\uad6d\uc5b4'], [/[\u4e00-\u9fff]/u, 'zh', '\u4e2d\u6587'],
  [/[\u0400-\u04ff]/u, 'ru', '\u0440\u0443\u0441\u0441\u043a\u0438\u0439'], [/[\u0590-\u05ff]/u, 'he', '\u05e2\u05d1\u05e8\u05d9\u05ea'], [/[\u0e00-\u0e7f]/u, 'th', '\u0e44\u0e17\u0e22'],
  [/[\u0b80-\u0bff]/u, 'ta', '\u0ba4\u0bae\u0bbf\u0bb4\u0bcd'], [/[\u0370-\u03ff]/u, 'el', '\u0395\u03bb\u03bb\u03b7\u03bd\u03b9\u03ba\u03ac'], [/[\u0a00-\u0a7f]/u, 'pa', '\u0a2a\u0a70\u0a1c\u0a3e\u0a2c\u0a40'],
];
/** The language a message is written in, when its letters say so (most of its letters in that script). */
export function scriptOf(text: string): { code: string; name: string } | null {
  /* (every script here is outside ASCII, so a message all in ASCII is none of them) */
  if (!NON_ASCII.test(text)) return null;
  /* one pass over the letters, counting each script */
  const counts = new Array<number>(SCRIPTS.length).fill(0);
  let letters = 0;
  for (const c of text) {
    if (!LETTER.test(c)) continue;
    letters++;
    if (c.charCodeAt(0) < 128) continue;
    for (let i = 0; i < SCRIPTS.length; i++) if (SCRIPTS[i][0].test(c)) { counts[i]++; break; }
  }
  if (letters < 3) return null;
  for (let i = 0; i < SCRIPTS.length; i++) if (counts[i] / letters >= 0.5) return { code: SCRIPTS[i][1], name: SCRIPTS[i][2] };
  return null;
}
const NON_ASCII = /[^\x00-\x7f]/, LETTER = /\p{L}/u;
