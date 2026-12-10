// @vitest-environment happy-dom
// Conversation Academy, sealed set: other names, numbers and wordings of the same conversations. Only run and scored:
// never change MindBot to pass one of these, and never look at what failed. If this falls while the open set rises,
// MindBot was fitted to the open set.
import { it, expect } from 'vitest';
import { cases, run, KINDS } from './convo';

/* the score when the set was first run, before any change was made for it; it may rise, never fall */
/* 14 at the start (Phase 0); 46 after Phase 5 */
const FLOOR = 46;

it('Conversation Academy: sealed set', async () => {
  const { score, total } = await run(cases(7331, 'B'));
  const sum = Object.values(score).reduce((a, b) => a + b, 0);
  process.stderr.write(`\nConversation Academy (sealed)\n${KINDS.map(k => `  ${k.padEnd(10)} ${score[k]}/${total[k]}`).join('\n')}\n  total ${sum}/${Object.values(total).reduce((a, b) => a + b, 0)}\n`);
  expect(sum).toBeGreaterThanOrEqual(FLOOR);
}, 120_000);
