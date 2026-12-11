// @vitest-environment happy-dom
// One store of record for facts (src/fact-table.ts): a fact the research engine learned is a row of the table, and a
// plain turn answers it from the table without the research engine's module ever being imported.
import { it, expect, beforeEach, vi } from 'vitest';

const loads = vi.hoisted(() => ({ v2: 0 }));
vi.mock('../src/developmental/v2', async (orig) => { loads.v2++; return await orig(); });

import { createMindBot } from '../src/index';
import { FactTable } from '../src/fact-table';
import { localIn, setSpace } from '../src/space';

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); setSpace('mindbot'); });
const src = () => ({ docs: async () => [], attached: [], model: false }) as never;
const say = async (b: ReturnType<typeof createMindBot>, t: string) => ((await b.respond(t, src())) as { text: string }).text;

it('a fact the research engine learned is answered on a plain turn, and the engine is never imported', async () => {
  /* what the engine's save writes (developmental/fact-store.ts): its own fact, whole, as a row of engine v2 */
  new FactTable(localIn('ft1')).setV2([{ id: 'c1', source: 'notes/zorbo.txt', revision: 'r1', atom: { relation: 'favourite-colour', args: ['zorbo', 'teal'] }, negative: false }]);
  const bot = createMindBot({ space: 'ft1' });
  expect(await say(bot, 'what is the favourite colour of zorbo?')).toBe('The favourite colour of zorbo is teal.');
  expect(await say(bot, "what is zorbo's favourite colour?")).toMatch(/teal/);
  expect(loads.v2).toBe(0);
  /* nothing in the table for another namespace */
  expect(await say(createMindBot({ space: 'ft1b' }), 'what is the favourite colour of zorbo?')).not.toMatch(/teal/);
  expect(loads.v2).toBe(0);
});
