// @vitest-environment happy-dom
// MindBot's built-in knowledge, second look: long text stays cheap, names read well as typed, follow-ups work with
// nothing kept for the conversation, a package's denial blocks a worked-out place, and a turn never throws into the
// host.
import { it, expect, beforeEach } from 'vitest';
import { askGeneral } from '../src/general';
import { reasonGeneric } from '../src/reason';
import { createMindBot } from '../src/index';

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });
const strip = (s?: string) => s?.replace(/ From MindBot's built-in knowledge:.*$/, '');

it('a long follow-up or question is never read, and costs no time', async () => {
  await askGeneral('what is the capital of France?');
  const t = performance.now();
  expect(await askGeneral('and Japan' + ' '.repeat(20000) + 'z', { rel: 'capital-of', find: 0 })).toBeNull();
  expect(await askGeneral('what is the capital of ' + 'France '.repeat(50000))).toBeNull();
  expect(performance.now() - t).toBeLessThan(200);
});

it('names read well whatever way they were typed', async () => {
  expect(strip((await askGeneral('what day comes before monday'))?.text)).toBe('Sunday comes before Monday.');
  expect(strip((await askGeneral('what is the capital of the united states'))?.text)).toBe('Washington DC is the capital of the United States.');
  expect(strip((await askGeneral('are whales mammals?'))?.text)).toBe('Yes. A whale is a mammal.');
  expect(strip((await askGeneral('what port does https use'))?.text)).toBe('HTTPS uses port 443 by default.');
  const f = await askGeneral('what is the capital of France?');
  expect(strip((await askGeneral('and the United Kingdom?', f?.asked))?.text)).toBe('London is the capital of the United Kingdom.');
});

it('"and Japan?" works from the question before when nothing was kept for the conversation', async () => {
  const bot = createMindBot({ space: 'review-a' });
  const src = (prev?: string) => ({ why: [], docs: async () => [], attached: [], model: false, prev } as never);
  const r = await bot.respond('and Japan?', src('what is the capital of France?')) as { text: string };
  expect(strip(r.text)).toBe('Tokyo is the capital of Japan.');
  /* and a different MindBot never reads this one's kept question */
  const other = createMindBot({ space: 'review-b' });
  await bot.respond('what is the capital of France?', src());
  const o = await other.respond('and Japan?', src('what is the rent?')) as { text: string };
  expect(o.text).not.toMatch(/Tokyo/);
});

it("a package's denial blocks a place worked out through it", () => {
  const k = (relation: string, args: string[], negative = false) => ({ atom: { relation, args }, from: 'Test pack', cap: true, ...(negative ? { negative } : {}) });
  const base = [k('capital-of', ['paris', 'france']), k('located-in', ['france', 'asia'])];
  expect(reasonGeneric('is Paris in Asia?', base)?.text).toMatch(/^Yes\. Paris is in Asia/);
  expect(reasonGeneric('is Paris in Asia?', [...base, k('located-in', ['paris', 'asia'], true)])).toBeNull();
  expect(reasonGeneric('is Paris in France?', [k('capital-of', ['paris', 'france']), k('located-in', ['paris', 'france'], true)])).toBeNull();
  const parts = [k('part-of', ['a', 'b']), k('part-of', ['b', 'c'])];
  expect(reasonGeneric('is a part of c?', parts)?.text).toMatch(/^Yes/);
  expect(reasonGeneric('is a part of c?', [...parts, k('part-of', ['a', 'c'], true)])).toBeNull();
});

it('a turn never throws into the host, and forget always finishes', async () => {
  const bot = createMindBot({ space: 'review-c', research: { curriculum: 'x', conversation: true, refresh: async () => { throw new Error('refresh failed'); } } });
  const broken = { why: [], docs: async () => [{ name: 'a', path: 'a' }], attached: [], model: false } as never;
  const r = await bot.respond('what is the rent?', broken);
  expect(r.kind).toBe('none');
  localStorage.setItem('review-c.something', '1');
  await expect(bot.forget()).resolves.toBeUndefined();
  expect(localStorage.getItem('review-c.something')).toBeNull();
});

it('a very long message costs a bounded time (patterns that cost the square of the length see 4,000 characters)', async () => {
  const bot = createMindBot({ space: 'review-d' });
  const src = { why: [] as string[], docs: async () => [], attached: [], model: false, prev: 'what is the capital of France?' } as never;
  const t = performance.now();
  await bot.respond('and ' + ' '.repeat(200000) + 'x', src);
  await bot.respond('?'.repeat(200000) + 'x', src);
  expect(performance.now() - t).toBeLessThan(5000);
  expect((src as { why: string[] }).why.join(' ')).toMatch(/only its first 4,000 characters/);
});
