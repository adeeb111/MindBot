/* What the background indexer's documents taught scholar, learned in a study pass and kept under the namespace
   (scholar.ts reads it in a turn); loaded only for a study pass, a forget or a listing. */
import type { Doc } from '../find';
import type { Kept } from '../space.ts';
import { LEARNED, readLearned, readDoc, revision, NEW_DOCS_PER_TURN, type Learned } from './scholar.ts';

const MAX_LEARNED_CHARS = 400_000;
const writeLearned = (kept: Pick<Kept, 'setItem'>, l: Learned) => {
  let raw = JSON.stringify(l);
  /* past its room the oldest documents go first */
  const keys = Object.keys(l);
  while (raw.length > MAX_LEARNED_CHARS && keys.length) { delete l[keys.shift()!]; raw = JSON.stringify(l); }
  try { kept.setItem(LEARNED, raw); } catch { /* not kept */ }
};
/** Documents whose claims were learned in the background and kept. */
export const learnedPaths = (kept: Pick<Kept, 'getItem'>): string[] => Object.keys(readLearned(kept));
/** Forgets what the background learned from one document (forget.ts). Whether it had any. */
export function forgetLearned(kept: Pick<Kept, 'getItem' | 'setItem'>, path: string): boolean {
  const l = readLearned(kept);
  if (!(path in l)) return false;
  delete l[path];
  writeLearned(kept, l);
  return true;
}
/** Reads documents the background indexer took (a study pass, never a turn): their claims are kept so a later turn
 *  needs no reading. Nothing from a document aimed at AI tools. How many documents were read. */
export async function learnQueued(kept: Pick<Kept, 'getItem' | 'setItem'>, docs: Doc[], idle: () => boolean = () => true): Promise<number> {
  if (!docs.length) return 0;
  const [P, Hd] = await Promise.all([import('../developmental/paragraphs.ts'), import('../hidden.ts')]);
  const l = readLearned(kept);
  let n = 0;
  for (const d of docs.slice(0, NEW_DOCS_PER_TURN)) {
    if (!idle()) break;
    const rev = revision(d);
    if (l[d.path]?.rev === rev) continue;
    delete l[d.path];
    n++;
    if (d.units.some(u => Hd.aimedAtAI(u.text))) continue;
    const { claims } = readDoc(P, d, rev);
    l[d.path] = { rev, claims };
  }
  writeLearned(kept, l);
  return n;
}
