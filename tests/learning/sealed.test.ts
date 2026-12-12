// @vitest-environment happy-dom
// The Learning Exam, sealed set: other names, values and wordings of the same lessons. Only run and scored: never
// change MindBot to pass one of these, and never look at what failed. If this falls while the open set rises, MindBot
// was fitted to the open set.
import { it, expect, vi } from 'vitest';
import { lessons, run, type Respond } from './learning';

/* kept after restart, in total: the first run's score, before any change was made for it; it may rise, never fall */
/* 14 at the start */
const FLOOR = 28;

const load = async (): Promise<Respond> => { vi.resetModules(); const C = await import('../../src/chat'); return t => C.respond(t, { docs: async () => [], attached: [], model: false, why: [] } as never); };
const fresh = async () => { localStorage.clear(); sessionStorage.clear(); return load(); };
const restart = async () => { sessionStorage.clear(); return load(); };

it('Learning Exam: sealed set', async () => {
  const s = await run(lessons(5501, 'B'), fresh, restart);
  /* the scores only: what failed is not shown */
  process.stderr.write(`\nLearning Exam (sealed)\n  total kept ${s.kept}/${s.total}\n`);
  expect(s.kept).toBeGreaterThanOrEqual(FLOOR);
}, 300_000);
