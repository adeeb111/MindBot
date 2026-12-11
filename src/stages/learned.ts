/* Stage "learned": what the research engine learned (v2.ts), answered on a plain turn without starting it. Its facts
   are rows of the one fact table (fact-table.ts, engine 'v2'), so this reads the table a page at a time and never
   imports the engine. Tried last: only when nothing else answered.
     "what is the favourite colour of Zorbo?"   zorbo · favourite-colour · teal   →  "The favourite colour of zorbo is teal."
   A fact the engine holds as not true is said as not true. Every answer cites the source the engine learned it from. */
import type { Reply } from '../chat';
import type { Stage } from '../runtime';
import { local } from '../space';
import { FactTable, words, type FactRow } from '../fact-table';

const ASK = /^\s*(?:what(?:'s|\s+is|\s+was|\s+are)|tell\s+me|do\s+you\s+know)\s+(?:the\s+|my\s+|our\s+)?(.{2,80}?)\s*\??\s*$/i;

/** The learned facts that answer "what is the <rel> of <s>?" (or "what is <s>'s <rel>?"), best first. */
export function learnedAnswer(text: string, table = new FactTable(local)): { rows: FactRow[]; rel: string; about?: string } | null {
  const m = ASK.exec(text.replace(/[’`]/g, '\''));
  if (!m || !table.count('v2')) return null;
  const asked = m[1].trim();
  let rel = asked, about: string | undefined;
  const of = /^(.+?)\s+of\s+(.+)$/i.exec(asked), own = /^(.+?)'s\s+(.+)$/i.exec(asked);
  if (of) [rel, about] = [of[1], of[2]]; else if (own) [about, rel] = [own[1], own[2]];
  if (!words(rel).length) return null;
  const rows = table.find('v2', rel, about).filter(r => r.o);
  return rows.length ? { rows: rows.sort((a, b) => b.confidence - a.confidence || b.at - a.at), rel, about } : null;
}

const plain = (s: string) => s.replace(/[-_]+/g, ' ').trim();

export const stage: Stage = {
  id: 'learned',
  async answer({ text, src }) {
    const got = learnedAnswer(text);
    if (!got) return null;
    const r = got.rows[0], rel = plain(r.rel);
    src.why?.push('From what the research engine learned, read from the fact table without starting the engine.');
    return {
      kind: 'answer', text: `The ${rel} of ${r.s} ${r.negated ? 'is not' : 'is'} ${r.o}.`,
      cites: [{ path: r.src, name: r.src, where: r.source.from === 'file' ? r.source.where : '' }],
      from: 'files', fixed: [], state: 'verified', checks: [{ label: 'From what the research engine learned', ok: true }],
    } as Reply;
  },
};
