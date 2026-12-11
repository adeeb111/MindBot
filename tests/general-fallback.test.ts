// General knowledge when the slim index does not match the pinned packages: the packages are installed into a V2
// mind, as before, and answers are the same. And after a quiet spell (idle.ts) it is let go and built again.
import { it, expect, vi } from 'vitest';

it('a stale index falls back to installing the packages, with the same answers', async () => {
  vi.resetModules();
  vi.doMock('../src/general-index.json', () => ({ default: { format: 'mindbot-general-index', version: 1, digests: { stale: 'x' }, titles: [], facts: '' } }));
  const G = await import('../src/general');
  expect((await G.askGeneral('What is the capital of France?'))?.text).toBe('Paris is the capital of France. From MindBot\'s built-in knowledge: Continents, oceans, countries and capitals.');
  expect((await G.askGeneral('is 9 a prime number?'))?.text).toMatch(/^No\. 9 is not a prime number\./);
  vi.doUnmock('../src/general-index.json');
});

it('a quiet spell lets general knowledge go; the next question builds it again', async () => {
  vi.resetModules();
  const [G, I] = await Promise.all([import('../src/general'), import('../src/idle')]);
  expect((await G.askGeneral('what is the capital of Japan?'))?.text).toMatch(/^Tokyo is the capital of Japan/);
  expect(G.generalBuilt()).toBe(true);
  I.release();
  expect(G.generalBuilt()).toBe(false);
  expect((await G.askGeneral('what is the capital of Japan?'))?.text).toMatch(/^Tokyo is the capital of Japan/);
  I.setQuiet(20);
  await G.askGeneral('what is the capital of Japan?');
  await new Promise(r => setTimeout(r, 60));
  expect(G.generalBuilt()).toBe(false);
  I.setQuiet(5 * 60_000);
});
