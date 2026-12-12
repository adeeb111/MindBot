// MindBot in plain Node with no storage at all (no localStorage, no store given): every turn still answers. Reading
// storage never throws (space.ts); a turn that failed would say "Something went wrong".
import { it, expect } from 'vitest';
import { createMindBot } from '../src/index';

it('answers without any storage, whatever is asked', async () => {
  expect(typeof (globalThis as { localStorage?: unknown }).localStorage).toBe('undefined');
  const bot = createMindBot({ space: 'nostore' });
  const src = { docs: async () => [], attached: [], model: false } as never;
  for (const q of ['hello', 'what is my name?', 'where does Mia live?', 'what does PO mean?', 'what is the capital of France?', 'check my grammar: i could of gone', 'what is 2 + 2']) {
    const r = await bot.respond(q, src);
    expect(JSON.stringify(r), q).not.toMatch(/Something went wrong/);
  }
}, 60_000);
