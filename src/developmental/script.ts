// Genesis-level text primitives: Unicode normalization, script classification and script-aware segmentation.
// These are preprogrammed. They know scripts, not languages: recognizing that text is Bengali script says nothing
// about whether MindBot understands Bengali.

/** Scripts classified by Unicode property. Anything else is reported as "Other". */
export const SCRIPTS = Object.freeze([
  "Latin", "Cyrillic", "Greek", "Armenian", "Georgian", "Hebrew", "Arabic", "Syriac", "Thaana", "Devanagari",
  "Bengali", "Gurmukhi", "Gujarati", "Oriya", "Tamil", "Telugu", "Kannada", "Malayalam", "Sinhala", "Thai", "Lao",
  "Tibetan", "Myanmar", "Khmer", "Ethiopic", "Hangul", "Hiragana", "Katakana", "Han", "Mongolian", "Cherokee",
  "Canadian_Aboriginal"
] as const);
export type Script = typeof SCRIPTS[number] | "Other";

/** Scripts usually written without spaces between words. */
const unspaced = new Set<Script>(["Han", "Hiragana", "Katakana", "Thai", "Lao", "Khmer", "Myanmar", "Tibetan"]);
const patterns = SCRIPTS.map(name => [name, new RegExp(`^\\p{Script=${name}}$`, "u")] as const);
const letter = /[\p{L}\p{N}]/u;
const mark = /\p{M}/u;

export function scriptOf(char: string): Script | "Common" {
  if (mark.test(char) || !letter.test(char)) return "Common";
  for (const [name, pattern] of patterns) if (pattern.test(char)) return name;
  return "Other";
}

/** NFC, control characters removed, whitespace collapsed. Joiners (ZWJ, ZWNJ) are kept: they change meaning in
 *  several scripts. */
export function normalize(text: string): string {
  if (typeof text !== "string") throw new Error("Text expected");
  return text.normalize("NFC").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B\uFEFF]/g, "")
    .replace(/[ \t\r\n\u00A0\u2028\u2029]+/g, " ").trim();
}

/** The form used to compare words: compatibility-normalized and case-folded without a locale. */
export const foldKey = (word: string) => word.normalize("NFKC").toLowerCase();

/** Share of letters in each script, largest first. */
export function detectScripts(text: string): { script: Script; share: number }[] {
  const counts = new Map<Script, number>();
  let total = 0;
  for (const char of normalize(text).slice(0, 4096)) {
    const script = scriptOf(char);
    if (script === "Common") continue;
    counts.set(script, (counts.get(script) ?? 0) + 1);
    total++;
  }
  return [...counts].map(([script, n]) => ({ script, share: n / total }))
    .sort((a, b) => b.share - a.share || a.script.localeCompare(b.script));
}

export type Token = { text: string; key: string; script: Script; start: number; end: number; segmentation: "space" | "dictionary" | "character" };

const segmenters = new Map<string, Intl.Segmenter | null>();
function segmenter(locale: string): Intl.Segmenter | null {
  if (!segmenters.has(locale)) {
    try {
      segmenters.set(locale, typeof Intl.Segmenter === "function" ? new Intl.Segmenter(locale, { granularity: "word" }) : null);
    } catch {
      segmenters.set(locale, null);
    }
  }
  return segmenters.get(locale) ?? null;
}
const localeHint: Partial<Record<Script, string>> = { Thai: "th", Lao: "lo", Khmer: "km", Myanmar: "my", Han: "zh", Hiragana: "ja", Katakana: "ja", Tibetan: "bo" };

/** Words with their script. Spaced scripts split on letters, numbers and combining marks (so Indic vowel signs and
 *  viramas stay inside the word). Unspaced scripts use the platform's word segmenter when it has one; without one,
 *  Han and kana fall back to single characters and other unspaced runs stay whole. */
export function tokenize(text: string, maxTokens = 256): Token[] {
  const source = normalize(text);
  const out: Token[] = [];
  const word = /[\p{L}\p{N}\p{M}]+(?:['\u2019\-·\u200C\u200D][\p{L}\p{N}\p{M}]+)*/gu;
  for (const match of source.matchAll(word)) {
    if (out.length >= maxTokens) break;
    const runs = mergeUnspaced(splitRuns(match[0], match.index ?? 0));
    for (const run of runs) {
      if (out.length >= maxTokens) break;
      if (!unspaced.has(run.script)) {
        out.push({ text: run.text, key: foldKey(run.text), script: run.script, start: run.start, end: run.end, segmentation: "space" });
        continue;
      }
      const seg = segmenter(run.locale ?? localeHint[run.script] ?? "und");
      if (seg) {
        for (const piece of seg.segment(run.text)) {
          if (!piece.isWordLike || out.length >= maxTokens) continue;
          const start = run.start + piece.index;
          out.push({ text: piece.segment, key: foldKey(piece.segment), script: run.script, start, end: start + piece.segment.length, segmentation: "dictionary" });
        }
      } else if (run.script === "Han" || run.script === "Hiragana" || run.script === "Katakana") {
        let offset = 0;
        for (const char of run.text) {
          if (out.length >= maxTokens) break;
          out.push({ text: char, key: foldKey(char), script: run.script, start: run.start + offset, end: run.start + offset + char.length, segmentation: "character" });
          offset += char.length;
        }
      } else {
        out.push({ text: run.text, key: foldKey(run.text), script: run.script, start: run.start, end: run.end, segmentation: "character" });
      }
    }
  }
  return out;
}

/** A word made of two scripts (a Latin brand inside Bengali text) is split where the script changes. Marks and
 *  digits join the run before them. */
function splitRuns(text: string, offset: number) {
  const runs: { text: string; script: Script; start: number; end: number }[] = [];
  let index = 0;
  for (const char of text) {
    const found = scriptOf(char);
    const last = runs[runs.length - 1];
    if (found === "Common" || (last && last.script === found)) {
      if (last) { last.text += char; last.end += char.length; }
      else runs.push({ text: char, script: "Other", start: offset + index, end: offset + index + char.length });
    } else if (last && last.script === "Other" && /^[\p{N}\p{M}]+$/u.test(last.text)) {
      last.text += char; last.end += char.length; last.script = found;
    } else {
      runs.push({ text: char, script: found, start: offset + index, end: offset + index + char.length });
    }
    index += char.length;
  }
  return runs;
}

/** Japanese mixes Han and kana inside one word, so neighbouring unspaced runs are segmented together. Joiners left
 *  at a run's edge (the hyphen in "PDFBrick-\u09A4\u09C7") are dropped. */
function mergeUnspaced(runs: { text: string; script: Script; start: number; end: number }[]) {
  const out: { text: string; script: Script; start: number; end: number; locale?: string }[] = [];
  for (const run of runs) {
    const trimmed = run.text.replace(/^['\u2019\-\u00B7\u200C\u200D]+/u, "");
    const start = run.start + (run.text.length - trimmed.length);
    const text = trimmed.replace(/['\u2019\-\u00B7\u200C\u200D]+$/u, "");
    if (!text) continue;
    const last = out[out.length - 1];
    if (last && unspaced.has(last.script) && unspaced.has(run.script) && last.end === start &&
        ["Han", "Hiragana", "Katakana"].includes(last.script) && ["Han", "Hiragana", "Katakana"].includes(run.script)) {
      last.text += text; last.end = start + text.length;
      if (run.script !== "Han") last.locale = "ja";
      continue;
    }
    out.push({ text, script: run.script, start, end: start + text.length, ...(run.script === "Hiragana" || run.script === "Katakana" ? { locale: "ja" } : {}) });
  }
  return out;
}

/** Whether a script is normally written with spaces between words, which decides how a sentence is joined back. */
export const spaced = (script: Script) => !unspaced.has(script);

/** Sentences, split on the full stops and question marks of several scripts. */
export function sentences(text: string, max = 512): string[] {
  return normalize(text).split(/(?<=[.!?\u0964\u0965\u3002\uFF01\uFF1F\u061F\u06D4\u1362\u104B])\s+|(?<=[\u3002\uFF01\uFF1F])/u)
    .map(s => s.trim()).filter(Boolean).slice(0, max);
}
