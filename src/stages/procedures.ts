/* Stage "procedures": "how do I export a report?" or "what are the steps to export a report?" answered with the steps
   of one of the app's own procedures (host.procedures, developmental/plan.ts). The procedure is checked first, then
   planned from where it starts to its goal, so the steps told are ones that reach it: a step the app forbids is never
   told, and one that needs the person's approval says so. Nothing is run from chat: the answer only tells the steps,
   and names the procedure it came from. */
import type { Cite, Reply } from '../chat';
import type { Stage } from '../runtime';
import { host, type HowTo } from '../host.ts';

const MAX_PROCEDURES = 64;
/* words that say nothing about which procedure is meant */
const QUIET = new Set('a an the to of for in on at by with and or my your this that it its i me we you do does can could should would will is are be how what which steps step way ways go about'.split(' '));
const words = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, ' ').split(/\s+/).filter(w => w && !QUIET.has(w)).map(w => w.replace(/(?:ing|es|s)$/, '') || w);

/** The goal asked for in "how do I …?", "how to …", "what are the steps to …?", "walk me through …"; null otherwise. */
export function goalOf(text: string): string | null {
  const t = text.trim().replace(/[?.!\s]+$/, '');
  const m = /^(?:so |and |ok |okay |please )?(?:how (?:do|can|could|should|would) (?:i|we|you|one)|how to|what (?:are|is) the steps? (?:to|for)|steps (?:to|for)|walk me through(?: how to)?|show me how to|tell me how to)\s+(.{3,160})$/i.exec(t);
  return m ? m[1] : null;
}

/** The procedure whose title best fits the goal: most of its words asked for, and more than any other. */
export function pick(goal: string, list: HowTo[]): HowTo | null {
  const want = new Set(words(goal));
  if (!want.size) return null;
  let best: HowTo | null = null, bestScore = 0;
  for (const h of list.slice(0, MAX_PROCEDURES)) {
    if (!h || typeof h.title !== 'string') continue;
    const have = [...new Set(words(h.title))];
    if (!have.length) continue;
    const shared = have.filter(w => want.has(w)).length;
    /* every word of the title, or all but one of a long one, and at least half of what was asked */
    const score = shared / have.length;
    if (shared < Math.max(1, have.length - (have.length > 3 ? 1 : 0)) || shared * 2 < want.size) continue;
    if (score > bestScore) { best = h; bestScore = score; }
  }
  return best;
}

export const stage: Stage = {
  id: 'procedures',
  async answer({ text, src }) {
    const list = (() => { try { return host().procedures?.(); } catch { return undefined; } })();
    if (!Array.isArray(list) || !list.length) return null;
    const goal = goalOf(text);
    if (!goal) return null;
    const how = pick(goal, list);
    if (!how) return null;
    const P = await import('../developmental/plan.ts');
    let proc: import('../developmental/plan').Procedure;
    try { const check: (p: unknown) => asserts p is import('../developmental/plan').Procedure = P.validateProcedure; check(how.procedure); proc = how.procedure; } catch { return null; }
    const end = how.goal?.length ? how.goal : proc.steps[proc.steps.length - 1].effects;
    const route = P.plan(proc, new Set(Array.isArray(how.start) ? how.start : []), end);
    if (!route) {
      src.why?.push(`The app's procedure "${how.title}" was found, but no allowed route reaches its goal from where it starts.`);
      return null;
    }
    const byId = new Map(proc.steps.map(s => [s.id, s]));
    const steps = route.map(id => {
      const s = byId.get(id)!, label = typeof how.labels?.[id] === 'string' && how.labels[id].trim() ? how.labels[id].trim() : `Use ${s.tool.replace(/-/g, ' ')}`;
      return s.authorization === 'confirm' ? `${label} (asks you first)` : label;
    });
    src.why?.push(`Planned from the app's procedure "${how.title}" (${proc.id}): ${route.length} step${route.length === 1 ? '' : 's'} that reach its goal. Nothing was run.`);
    const cite: Cite = { path: `procedure:${proc.id}`, name: how.title, where: 'the app\'s procedures' };
    if (!steps.length) return { kind: 'answer', text: `Nothing to do: "${how.title}" is already done from where it starts.`, cites: [cite], from: 'files', fixed: [], state: 'verified' } as Reply;
    return { kind: 'steps', text: `To ${how.title}:`, steps, shown: steps.length, cites: [cite] } as Reply;
  },
};
