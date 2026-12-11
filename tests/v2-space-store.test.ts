// @vitest-environment happy-dom
// A V2 mind kept through space.ts (developmental/space-store.ts): under the namespace, one writer at a time, and the
// default store of createMindBot's research option when no engine is given.
import { it, expect, beforeEach } from 'vitest';
import { MindBotV2 } from '../src/developmental/v2';
import { SpaceStore, SPACE_STORE_BYTES } from '../src/developmental/space-store';
import { setSpace } from '../src/space';
import { createMindBot } from '../src/index';

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); setSpace('mindbot'); });
const fact = (id: string, a: string, b: string) => ({ id, source: 'notes', revision: '1', atom: { relation: 'member', args: [a, b] }, negative: false });

it('keeps the snapshot under the current namespace and reads it back', async () => {
  const mind = new MindBotV2(new SpaceStore());
  await mind.open();
  await mind.study([fact('f1', 'mars', 'planet')]);
  expect(Object.keys(localStorage)).toEqual(['mindbot.research.v2']);
  const again = new MindBotV2(new SpaceStore());
  await again.open();
  expect(again.query({ relation: 'member', args: ['mars', 'planet'] }).state).toBe('positive-support');
  /* another namespace keeps its own (empty) memory */
  setSpace('elsewhere');
  const other = new MindBotV2(new SpaceStore());
  await other.open();
  expect(other.exportSnapshot().facts).toHaveLength(0);
});

it('one writer: a stale store refuses to save, and a namespace change means loading again first', async () => {
  const a = new SpaceStore(), b = new SpaceStore();
  const empty = { version: 1 as const, facts: [], lessons: [] };
  await a.load(); await b.load();
  await a.save(empty);
  await expect(b.save(empty)).rejects.toThrow(/Stale/);
  setSpace('moved');
  await expect(a.save(empty)).rejects.toThrow(/Load the memory/);
  await a.load();
  await a.save(empty);
  expect(localStorage.getItem('moved.research.v2')).toMatch(/"generation":1/);
  a.close(); b.close();
});

it('refuses a snapshot bigger than its budget, and a bad record', async () => {
  const s = new SpaceStore({ space: 'budget' });
  await s.load();
  const big = { version: 1 as const, facts: [fact('x'.repeat(10), 'y'.repeat(SPACE_STORE_BYTES), 'z')], lessons: [] };
  await expect(s.save(big)).rejects.toThrow(/budget/);
  localStorage.setItem('budget.research.v2', '{"generation":0}');
  await expect(s.load()).rejects.toThrow(/Invalid/);
});

it('is the research engine when none is given, and forget clears it and keeps it usable', async () => {
  const bot = createMindBot({ space: 'ss-test', research: { curriculum: 'chat' } });
  const r = await bot.respond('/study remember my colour is blue', { docs: async () => [], attached: [], model: false } as never);
  expect((r as { text: string }).text).toMatch(/blue/);
  expect(localStorage.getItem('ss-test.research.v2')).toMatch(/blue/);
  await bot.forget();
  expect(localStorage.getItem('ss-test.research.v2') ?? '').not.toMatch(/blue/);
  const r2 = await bot.respond('/study remember my colour is green', { docs: async () => [], attached: [], model: false } as never);
  expect((r2 as { text: string }).text).toMatch(/green/);
  expect(localStorage.getItem('ss-test.research.v2')).toMatch(/green/);
});
