// @vitest-environment happy-dom
// Two MindBots on one page keep their memories apart, and quick messages are answered in the order sent.
import { it, expect, beforeEach } from 'vitest';
import { createMindBot } from '../src/index';

const src = { docs: async () => [], attached: [], model: false } as never;
beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });

it('each MindBot has its own memory and its own name for itself', async () => {
  const a = createMindBot({ space: 'one', host: { about: 'I am One.' } }), b = createMindBot({ space: 'two', host: { about: 'I am Two.' } });
  await a.respond('my car is a Corolla', src);
  expect((await b.respond('what car do I have', src) as { text: string }).text).toMatch(/haven't told me/);
  expect((await a.respond('what car do I have', src) as { text: string }).text).toMatch(/Corolla/);
  expect((await a.respond('who are you', src) as { text: string }).text).toBe('I am One.');
  expect((await b.respond('who are you', src) as { text: string }).text).toBe('I am Two.');
  expect(Object.keys(localStorage).some(k => k.startsWith('one.'))).toBe(true);
  expect(Object.keys(localStorage).some(k => k.startsWith('two.agent.said'))).toBe(false);
});

it('messages sent together are answered one at a time, in order', async () => {
  const bot = createMindBot({ space: 'q' });
  const order: string[] = [];
  const [x, y] = await Promise.all([
    bot.respond('my car is a Civic', src).then(r => { order.push('tell'); return r; }),
    bot.respond('what car do I have', src).then(r => { order.push('ask'); return r; }),
  ]);
  expect(order).toEqual(['tell', 'ask']);
  expect((x as { text: string }).text).toMatch(/Civic/);
  expect((y as { text: string }).text).toMatch(/Civic/);
});

it('forget clears only its own namespace', async () => {
  const a = createMindBot({ space: 'keep' }), b = createMindBot({ space: 'wipe' });
  await a.respond('my car is a Corolla', src);
  await b.respond('my car is a Civic', src);
  await b.forget();
  expect((await a.respond('what car do I have', src) as { text: string }).text).toMatch(/Corolla/);
  expect((await b.respond('what car do I have', src) as { text: string }).text).toMatch(/haven't told me/);
});
