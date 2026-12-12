// @vitest-environment happy-dom
// The Learning Exam, open set (learning.ts): what MindBot learned in conversation and still knows after a restart,
// asked in words other than it was taught. Failures are listed, so they can be worked on. Each floor may rise, never
// fall.
import { it, expect, vi } from 'vitest';
import { lessons, run, report, CHANNELS, type Respond } from './learning';

/* kept after restart, per channel: the first run's scores; they may rise, never fall */
/* 20/38 kept at the start */
const FLOOR: Record<string, number> = { you: 5, people: 5, family: 4, places: 5, dates: 3, answers: 3, words: 2, definitions: 2, kinds: 2, causes: 2, likes: 2, corrections: 3 };

const load = async (): Promise<Respond> => { vi.resetModules(); const C = await import('../../src/chat'); return t => C.respond(t, { docs: async () => [], attached: [], model: false, why: [] } as never); };
const fresh = async () => { localStorage.clear(); sessionStorage.clear(); return load(); };
const restart = async () => { sessionStorage.clear(); return load(); };

it('Learning Exam: open set', async () => {
  const s = await run(lessons(1, 'A'), fresh, restart);
  process.stderr.write(report('Learning Exam (open)', s));
  for (const r of s.results.filter(r => !r.kept)) process.stderr.write(`  × ${r.channel} · ${r.probe.sort}: "${r.probe.q}" → ${r.knewBefore ? '(knew before) ' : ''}${(r.learned ? r.restart : r.after).slice(0, 110)}\n`);
  for (const c of CHANNELS) expect(s.byChannel[c].kept, c).toBeGreaterThanOrEqual(FLOOR[c]);
}, 300_000);
