// Growth (and the Lab inside it) as a view over the research engine's MIR evidence: v2.experience builds it from facts
// alone, every proof points back to the facts it stands on, and forgetting a source takes its part of the view away.
import { it, expect } from 'vitest';
import { MindBotV2, type Snapshot, type Fact } from '../src/developmental/v2';
import { Growth } from '../src/developmental/growth';

const scope = 'chat';
const example = (n: number, source: string, text: string, rel: string, s: string, o: string): Fact => ({ id: `ex-${source}-${n}`, source, revision: 'r1',
  atom: { relation: 'language-example', args: [text, rel, s, o] }, negative: false,
  provenance: { origin: source, scope, observedAt: 1, extraction: 'manual' } } as Fact);

it('experience reads only MIR facts, and its proofs resolve to their evidence', async () => {
  let saved: Snapshot | null = null;
  const mind = new MindBotV2({ load: async () => saved, save: async (s: Snapshot) => { saved = structuredClone(s); } });
  await mind.open();
  await mind.replaceSource({ source: 'a', revision: 'r1', digest: 'a'.repeat(64) }, [example(1, 'a', 'A links B', 'links', 'A', 'B')]);
  await mind.replaceSource({ source: 'b', revision: 'r1', digest: 'b'.repeat(64) }, [example(1, 'b', 'B links C', 'links', 'B', 'C')]);
  const g = mind.experience(scope);
  const path = g.path('A', 'links', 'C');
  expect(path?.kind).toBe('observed-relation-chain');
  expect(g.evidence(path!.proof)).toEqual([{ source: 'a', revision: 'r1', id: 'ex-a-1' }, { source: 'b', revision: 'r1', id: 'ex-b-1' }]);
  /* the references survive a snapshot */
  expect(Growth.restore(g.snapshot()).evidence(path!.proof)).toHaveLength(2);
  /* forgetting a source in the engine takes its part of the view away: nothing is kept in Growth itself */
  await mind.forget('b');
  expect(mind.experience(scope).path('A', 'links', 'C')).toBeUndefined();
  /* a malformed reference is refused, not journalled */
  expect(new Growth().observe({ kind: 'reject', text: 'x' }, { source: '', revision: 'r', id: 'i' })).toBeUndefined();
});
