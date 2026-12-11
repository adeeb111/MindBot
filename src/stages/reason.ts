/* Stage "reason": worked out with the general rules (a place in a place, a part of a part, a kind of a kind) from what
   you said and MindBot's built-in knowledge (reason.ts over general.ts). */
import { followUp, type Reply } from '../chat';
import type { Stage } from '../runtime';
import { pack } from './general.ts';

export const stage: Stage = {
  id: 'reason',
  async answer({ text, src }) {
    const R = await import('../reason.ts');
    const again = src.prev ? followUp(src.prev, text) : null;
    /* only a question the general rules can read loads the built-in knowledge ("hi there" costs nothing here) */
    if (!R.genericAsks(again ?? text)) return null;
    const G = await import('../general.ts');
    const why = R.reasonGeneric(again ?? text, await G.background());
    if (!why) return null;
    src.why?.push('Worked out with general rules (a place in a place, a part of a part, a kind of a kind) from what you said and MindBot\'s built-in knowledge.');
    if (!why.sources?.length) return { kind: 'say', text: why.text } as Reply;
    return { kind: 'answer', text: why.text, cites: why.sources.map(t => pack(t)), from: 'files', fixed: [], state: 'verified', checks: [{ label: 'Worked out step by step', ok: true }] } as Reply;
  },
};
