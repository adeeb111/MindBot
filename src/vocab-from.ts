/* Word meanings traced to the documents that taught them (vocab.ts Vocab.from), loaded only to take one document out
   or to ask where a word came from. */
import { vocab, loadVocab, forgetVocab, keepVocab, type Vocab } from './vocab';

const unpack = (s: string | undefined): number[] | '*' => s === '*' ? '*' : (s ?? '').split('.').filter(Boolean).map(x => parseInt(x, 36));
/** The documents (paths) a learned word came from, '*' for many, [] when it can't be traced. */
export function taughtBy(word: string): string[] | '*' {
  const learned = vocab(), f = learned.from;
  if (!f) return [];
  const k = word.toLowerCase(), ids = unpack(f.acr[k] ?? f.near[k]);
  return ids === '*' ? '*' : ids.map(i => f.src[i]).filter(Boolean);
}
/** Every document path the learned words came from. */
export const vocabSources = (): string[] => (vocab().from?.src ?? []).filter(Boolean);
/** Takes out the words only one document taught (forget.ts): an acronym spelled out only there, a word only it used,
 *  and that word from other words' neighbours. A word another document also taught stays. Word meanings learned by an
 *  older version, which can't be traced to a document, all go (they are learned again from the files left). Whether
 *  anything went. */
export async function forgetVocabFrom(path: string): Promise<boolean> {
  await loadVocab();
  const learned = vocab();
  if (!learned.at) return false;
  const f = learned.from;
  if (!f) { forgetVocab(); return true; }
  const i = f.src.indexOf(path);
  if (i < 0) return false;
  const drop = (rec: Record<string, string>, k: string): boolean => {
    const ids = unpack(rec[k]);
    if (ids === '*') return false;
    const left = ids.filter(x => x !== i);
    if (left.length === ids.length) return false;
    if (left.length) { rec[k] = left.map(x => x.toString(36)).join('.'); return false; }
    delete rec[k];
    return true;
  };
  const acronyms = { ...learned.acronyms }, near: Vocab['near'] = {}, acr = { ...f.acr }, nearFrom = { ...f.near }, gone = new Set<string>();
  for (const k of Object.keys(acronyms)) if (drop(acr, k)) delete acronyms[k];
  for (const w of Object.keys(nearFrom)) if (drop(nearFrom, w)) gone.add(w);
  for (const [w, l] of Object.entries(learned.near)) {
    if (gone.has(w)) continue;
    const kept = l.filter(([b]) => !gone.has(b));
    if (kept.length) near[w] = kept;
  }
  const src = [...f.src];
  src[i] = '';
  keepVocab({ ...learned, acronyms, near, from: { src, acr, near: nearFrom } });
  return true;
}

