// @vitest-environment happy-dom
// The same reasoning rules (rules.ts) on other relations than "manages": parts of things, and links between them.
import { it, expect, beforeEach } from 'vitest';
import { path, reach, total } from '../src/rules';
import { respond } from '../src/chat';

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });
const ask = async (q: string) => ((await respond(q, { docs: async () => [], attached: [], model: false } as never)) as { text?: string }).text ?? '';

it('the rules on their own', () => {
  expect(path([['A', 'B'], ['B', 'C']], 'A', 'C')).toEqual(['A', 'B', 'C']);
  expect(path([['A', 'B'], ['B', 'C']], 'C', 'A')).toBeNull();
  expect(reach([['A', 'B'], ['B', 'C']], 'C', 'A')).toEqual(['C', 'B', 'A']);
  expect(path([['A', 'B'], ['B', 'A']], 'A', 'Z')).toBeNull();
  expect(total([{ v: 1.1, unit: '$' }, { v: 2.2, unit: '$' }])).toEqual({ v: 3.3, unit: '$' });
  expect(total([{ v: 1, unit: '$' }, { v: 2, unit: '€' }])).toBeNull();
});

it('parts of things, told and asked', async () => {
  expect(await ask('Router A is part of Rack B')).toMatch(/Router A is part of Rack B/);
  await ask('Rack B is part of Site Ottawa');
  expect(await ask('is Router A part of Site Ottawa?')).toBe('Yes, through Rack B: Router A is part of Rack B, and Rack B is part of Site Ottawa.');
  expect(await ask('is Site Ottawa part of Router A?')).toBe("Not that you've told me.");
});

it('links that go both ways', async () => {
  await ask('Router A connects to Router B'); await ask('Router C connects to Router B');
  expect(await ask('can Router A reach Router C?')).toBe('Yes, through Router B: Router A → Router B → Router C.');
  expect(await ask('can Router A reach Router D?')).toBe("Not through any link you've told me.");
});
