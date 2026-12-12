// The safe fixes MindBot makes to its own sentences before saying them: "a" or "an" by how the next word sounds, a
// word said twice, two spaces, a small letter to start. Small on purpose: it runs on every sentence compose.ts builds,
// with words you gave it ("an Uber", "a Trek"). The full checker is proofread.ts, loaded only when asked.

/** "a" or "an", by how the next word sounds ("an hour", "a university"). Null when it can't tell: a number, one
 *  letter, or capitals that may be said letter by letter or as a word ("an MBA", "a NASA"). */
export function article(next: string): 'a' | 'an' | null {
  const w = next.toLowerCase();
  if (next.length < 2 || /^\d/.test(next) || next === next.toUpperCase()) return null;
  if (/^(?:hour|honest|honou?r|heir)/.test(w)) return 'an';
  if (/^(?:uber|ubuntu|umami|uzi)/.test(w)) return 'an';
  if (/^(?:uni(?![nm])|u[stlrkbg][aeiouy]|eu|ewe|one(?:$|-|self|time|way|off)|once)/.test(w)) return 'a';
  if (/^x-/.test(w)) return 'an';
  return /^[aeiou]/.test(w) ? 'an' : 'a';
}

/** The text with code, links, e-mail addresses, paths and file names (and with `quotes`, what is in quotes) replaced
 *  by a filler of the same length, so positions still point at the same place in the text as written. */
export function mask(text: string, quotes: boolean): string {
  const fill = (m: string) => m.replace(/[^\n]/g, '§');
  let t = text
    .replace(/```[\s\S]*?```|`[^`\n]*`/g, fill)
    .replace(/\b(?:https?:\/\/|www\.)\S+/gi, fill)
    .replace(/\b[\w.+-]+@[\w-]+\.[\w.-]+\b/g, fill)
    .replace(/(?:[A-Za-z]:)?[\w.~-]*[\\/][\w.~\\/-]+/g, fill)
    .replace(/\b[\w-]+\.(?:[a-z]{2,4}\d?|[A-Z]{2,4})\b(?!\s*[A-Z][a-z])/g, m => /^(?:e\.g|i\.e|etc|vs|mr|mrs|ms|dr|st|no)\b/i.test(m) ? m : fill(m));
  t = t.replace(/(?<![\w\u00a7])\.[a-z]{2,4}\d?\b/g, fill);
  if (quotes) t = t.replace(/"[^"\n]*"|\u201c[^\u201d\n]*\u201d/g, fill);
  return t;
}

/** MindBot's own sentence with the safe fixes made. What it quotes is left exactly as it is. */
export function tidyOwn(text: string): string {
  if (!text || text.length > 2000) return text;
  const t = mask(text, true), edits: [number, number, string][] = [];
  /* characters past ASCII are written as \u escapes: esbuild keeps a regex as written, and one character past Latin-1
     makes V8 keep the whole chunk's source at two bytes a character */
  for (const m of t.matchAll(/(?<![A-Za-z'\u2019-])(a|an)\s+([A-Za-z][\w'\u2019-]*)/g)) {
    const want = article(m[2]);
    if (want && want !== m[1] && !/^h/i.test(m[2])) edits.push([m.index!, m[1].length, want]);
  }
  for (const m of t.matchAll(/\b([A-Za-z']{2,})\s+\1\b/g)) if (!/^(?:had|that)$/i.test(m[1])) edits.push([m.index!, m[0].length, m[1]]);
  for (const m of t.matchAll(/(?<=\S) {2,}(?=\S)/g)) edits.push([m.index!, m[0].length, ' ']);
  if (/^[a-z]/.test(t) && !/^[a-z]+[A-Z]/.test(t)) edits.push([0, 1, text[0].toUpperCase()]);
  if (!edits.length) return text;
  let out = '', at = 0;
  for (const [i, n, r] of edits.sort((a, b) => a[0] - b[0])) { if (i < at) continue; out += text.slice(at, i) + r; at = i + n; }
  return out + text.slice(at);
}
