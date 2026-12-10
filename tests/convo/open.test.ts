// @vitest-environment happy-dom
// Conversation Academy, open set (convo.ts): failures are listed, so they can be worked on. Each kind's floor may rise,
// never fall.
import { it, expect } from 'vitest';
import { cases, run, KINDS } from './convo';

const FLOOR: Record<string, number> = { talk: 12, memory: 10, context: 10, reasoning: 10, checking: 10 };

it('Conversation Academy: open set', async () => {
  const { score, total, failed } = await run(cases(1, 'A'));
  process.stderr.write(`\nConversation Academy (open)\n${KINDS.map(k => `  ${k.padEnd(10)} ${score[k]}/${total[k]}`).join('\n')}\n  total ${Object.values(score).reduce((a, b) => a + b, 0)}/${Object.values(total).reduce((a, b) => a + b, 0)}\n`);
  for (const f of failed) process.stderr.write(`  × ${f.kind} · ${f.name}: "${f.said}" → ${f.got}\n`);
  for (const k of KINDS) expect(score[k], k).toBeGreaterThanOrEqual(FLOOR[k]);
}, 120_000);
