/* Stage "reason": worked out with general rules from what you said and MindBot's built-in knowledge (reason.ts over
   general.ts). Two kinds of rule:
     hand rules      a place in a place, a part of a part, a kind of a kind (reason.ts GENERIC)
     compiled rules  found in the packages by the Cognitive Compiler and kept only when they held up on facts held
                     out and on subjects they were not found in (src/verified-rules.json, built by
                     scripts/verify-rules.ts and pinned to the packages' digests; a rule that only fits the facts it
                     came from is never used)
   "Is every X a Y?" is answered with a counterexample when one is known. Every answer says it was worked out, shows
   the rule and cites the packages its facts came from. */
import { followUp, type Reply } from '../chat';
import type { Stage } from '../runtime';
import { pack } from './general.ts';
import type { CompiledRule } from '../reason';
import { onIdle } from '../idle.ts';

interface RuleFile { packages: Record<string, string>; disjoint: [string, string][]; rules: CompiledRule[] }
let book: Promise<RuleFile | null> | undefined;
let override: RuleFile | null | undefined;
/* read again after a quiet spell (the file is a few kilobytes; what it builds is let go with general knowledge) */
onIdle(() => { book = undefined; });
/** The verified rules, read once; with no rules when the packages are not the ones they were verified on. */
function rules(): Promise<RuleFile | null> {
  if (override !== undefined) return Promise.resolve(override);
  return book ??= (async () => {
    try {
      const [file, manifest] = await Promise.all([import('../verified-rules.json', { with: { type: 'json' } }), import('../../education/manifest.json', { with: { type: 'json' } })]);
      const f = file.default as unknown as RuleFile, pins = (manifest.default as unknown as { packages: { id: string; digest: string }[] }).packages;
      /* a package changed since the rules were checked: none of them is trusted */
      for (const [id, digest] of Object.entries(f.packages)) if (pins.find(p => p.id === id)?.digest !== digest) return { ...f, rules: [] };
      return f;
    } catch { return null; }
  })();
}
/** Tests: answer with these verified rules instead of the file (undefined goes back to the file). */
export function useRules(file: { packages?: Record<string, string>; disjoint?: [string, string][]; rules: CompiledRule[] } | undefined) {
  override = file ? { packages: {}, disjoint: [], ...file } : undefined;
}

export const stage: Stage = {
  id: 'reason',
  async answer({ text, src }) {
    const R = await import('../reason.ts');
    const again = src.prev ? followUp(src.prev, text) : null;
    const asked = again ?? text;
    /* only a question the general rules can read loads the built-in knowledge ("hi there" costs nothing here) */
    const counter = /^\s*(?:(?:is|are)\s+(?:every|each|all)\b|is\s+there\s+(?:a|an|any)\b.+\bthat\s+is\s+not\b)/i.test(asked);
    if (!counter && !R.genericAsks(asked)) return null;
    const [G, book] = await Promise.all([import('../general.ts'), rules()]);
    const known = await G.background();
    const why = (counter ? R.counterOf(asked, known, book?.disjoint ?? []) : null) ?? R.reasonGeneric(asked, known, R.usable(book?.rules ?? []));
    if (!why) return null;
    const ruled = why.rules?.length ? ` Rule${why.rules.length > 1 ? 's' : ''} used: ${why.rules.join('; ')}.` : '';
    src.why?.push(`Worked out with general rules from what you said and MindBot's built-in knowledge.${ruled}`);
    if (!why.sources?.length) return { kind: 'say', text: why.text } as Reply;
    return {
      kind: 'answer', text: why.text, cites: why.sources.map(t => pack(t)), from: 'files', fixed: [], state: why.truth === 'said' ? 'verified' : 'inferred',
      checks: [{ label: 'Worked out step by step', ok: true }, ...(why.rules ?? []).map(r => ({ label: `Rule: ${r}`, ok: true }))],
    } as Reply;
  },
};
