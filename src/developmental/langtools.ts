/* Language tools that work for any language: writing direction, splitting mixed text into language runs, learning
   word endings and beginnings (morphology) from the words seen, and finding idioms (phrases whose meaning is not the
   meaning of their words). None of these know a particular language; morphology and idioms are learned from what
   MindBot was taught. */
import { tokenize, type Script } from "./script.ts";

const RTL = /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}\p{Script=Nko}\p{Script=Adlam}\p{Script=Mandaic}\p{Script=Samaritan}]/u;
const STRONG = /[\p{L}]/u;

/** Writing direction from the letters: right-to-left, left-to-right, or mixed when both are a real share. */
export function direction(text: string): "rtl" | "ltr" | "mixed" | "none" {
  let rtl = 0, ltr = 0;
  for (const c of text) if (STRONG.test(c)) { if (RTL.test(c)) rtl++; else ltr++; }
  if (!rtl && !ltr) return "none";
  const share = rtl / (rtl + ltr);
  return share >= 0.8 ? "rtl" : share <= 0.2 ? "ltr" : "mixed";
}

type Identifier = { identify(text: string): { state: string; lang?: string; confidence: number } };
export type Run = { text: string; start: number; end: number; script: Script; lang?: string; direction: "rtl" | "ltr" | "none" };

/** Splits text where the script changes, then names each run's language with the learned model. Adjacent runs in the
    same language are joined; punctuation and numbers stay with the run before them. */
export function languageRuns(text: string, model?: Identifier): Run[] {
  const tokens = tokenize(text, 4096);
  const runs: Run[] = [];
  for (const t of tokens) {
    const last = runs[runs.length - 1];
    if (last && last.script === t.script) { last.end = t.end; last.text = text.slice(last.start, last.end); continue; }
    runs.push({ text: t.text, start: t.start, end: t.end, script: t.script, direction: RTL.test(t.text) ? "rtl" : STRONG.test(t.text) ? "ltr" : "none" });
  }
  if (model) for (const r of runs) { const id = model.identify(r.text); if (id.state !== "unknown" && id.lang) r.lang = id.lang; }
  const merged: Run[] = [];
  for (const r of runs) {
    const last = merged[merged.length - 1];
    if (last && r.lang && last.lang === r.lang) { last.end = r.end; last.text = text.slice(last.start, last.end); }
    else merged.push({ ...r });
  }
  return merged;
}

export type Affixes = { suffixes: { affix: string; stems: number }[]; prefixes: { affix: string; stems: number }[] };

/** Learns endings and beginnings: an affix counts when at least minStems different stems appear both with it and
    without it (or with another learned affix). Works on any script, since it compares letters only. */
export function learnAffixes(words: Iterable<string>, options: { minStem?: number; minStems?: number; maxAffix?: number } = {}): Affixes {
  const minStem = options.minStem ?? 3, minStems = options.minStems ?? 3, maxAffix = options.maxAffix ?? 4;
  const vocab = new Set<string>();
  for (const w of words) { const k = w.normalize("NFC").toLocaleLowerCase(); if ([...k].length >= minStem) vocab.add(k); }
  const count = (side: "suffix" | "prefix") => {
    const stemsBy = new Map<string, Set<string>>();
    for (const w of vocab) {
      const chars = [...w];
      for (let n = 1; n <= maxAffix && chars.length - n >= minStem; n++) {
        const stem = side === "suffix" ? chars.slice(0, -n).join("") : chars.slice(n).join("");
        const affix = side === "suffix" ? chars.slice(-n).join("") : chars.slice(0, n).join("");
        if (!vocab.has(stem)) continue;
        const set = stemsBy.get(affix) ?? new Set();
        set.add(stem); stemsBy.set(affix, set);
      }
    }
    return [...stemsBy].filter(([, s]) => s.size >= minStems).map(([affix, s]) => ({ affix, stems: s.size }))
      .sort((a, b) => b.stems - a.stems || a.affix.localeCompare(b.affix));
  };
  return { suffixes: count("suffix"), prefixes: count("prefix") };
}

/** Splits a word into prefix, stem and suffix using learned affixes; the stem must be a known word when known is given. */
export function segmentWord(word: string, affixes: Affixes, known?: Set<string>) {
  const w = word.normalize("NFC").toLocaleLowerCase();
  for (const s of affixes.suffixes) if (w.endsWith(s.affix)) {
    const stem = w.slice(0, -s.affix.length);
    if (!known || known.has(stem)) return { prefix: "", stem, suffix: s.affix };
  }
  for (const p of affixes.prefixes) if (w.startsWith(p.affix)) {
    const stem = w.slice(p.affix.length);
    if (!known || known.has(stem)) return { prefix: p.affix, stem, suffix: "" };
  }
  return { prefix: "", stem: w, suffix: "" };
}

export type Gloss = { text: string; concepts: string[] };

/** Phrases of two to four words that come with a concept none of their words carry on their own, in at least
    minExamples examples. wordConcepts gives what each single word was taught to mean. */
export function findIdioms(glosses: readonly Gloss[], wordConcepts: ReadonlyMap<string, readonly string[]>, minExamples = 2) {
  const seen = new Map<string, { phrase: string; concept: string; n: number }>();
  for (const g of glosses) {
    const words = tokenize(g.text, 64).map(t => t.key);
    const explained = new Set(words.flatMap(w => wordConcepts.get(w) ?? []));
    const unexplained = g.concepts.filter(c => !explained.has(c));
    if (!unexplained.length) continue;
    const phrases = new Set<string>();
    for (let n = 2; n <= 4; n++) for (let i = 0; i + n <= words.length; i++) phrases.add(words.slice(i, i + n).join(" "));
    for (const p of phrases) for (const c of unexplained) {
      const k = p + "\u0001" + c;
      const row = seen.get(k) ?? { phrase: p, concept: c, n: 0 };
      row.n++; seen.set(k, row);
    }
  }
  /* Keep the longest phrase for each concept among those that appear in every example of that concept. */
  const total = new Map<string, number>();
  for (const g of glosses) for (const c of new Set(g.concepts)) total.set(c, (total.get(c) ?? 0) + 1);
  const best = new Map<string, { phrase: string; concept: string; n: number }>();
  for (const r of seen.values()) {
    if (r.n < minExamples || r.n < (total.get(r.concept) ?? 0)) continue;
    const prior = best.get(r.concept);
    if (!prior || r.phrase.split(" ").length > prior.phrase.split(" ").length) best.set(r.concept, r);
  }
  return [...best.values()].map(r => ({ phrase: r.phrase, concept: r.concept, examples: r.n })).sort((a, b) => a.concept.localeCompare(b.concept));
}
