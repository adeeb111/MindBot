// @vitest-environment happy-dom
/* How people type (from Topogram Ask): dropped g's, the question inside a rambling message, questions without their
   "?", a machine that keeps freezing, and words you swap in winning over the words your files use. */
import { it, expect, beforeEach } from 'vitest';
import { loadPlain, plain, askedIn } from '../src/plain';
import { reply } from '../src/talk';
import { teaching } from '../src/memory';
import { createMindBot } from '../src/index';

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });

it('a dropped g is read with its g, only when that makes a word and the typed one is not', async () => {
  await loadPlain();
  expect(plain('its not workin and keeps freezin').text).toBe('its not working and keeps freezing');
  expect(plain('how do i get the printer runnin again').text).toMatch(/running again/);
  for (const w of ['I live in Berlin', 'the cabin and the robin', 'begin again']) expect(plain(w).changes).toEqual([]);
});

it('the real question inside a rambling message; a short or plain one is left whole', () => {
  expect(askedIn('so yeah i was thinking about stuff and my laptop is kind of slow lately and honestly i dont know, anyway how do i make my laptop faster')).toBe('how do i make my laptop faster?');
  expect(askedIn('how do i make my laptop faster')).toBeNull();
  expect(askedIn('Krells are mammals that live in caves and eat moss in the summer months. Do krells eat moss in winter too?')).toBeNull();
});

it('a machine that keeps freezing is not the weather', () => {
  expect(reply('my laptop keeps freezing')).toBeNull();
  expect(reply('the screen is freezing up')).toBeNull();
  expect(reply('it is freezing today')?.key).toBe('weather_cold');
});

it('a word swap can be said many ways', () => {
  for (const s of ['When I say PO I mean purchase order', 'when i say PO, i mean purchase order', 'PO is my word for purchase order', 'PO is what I call purchase order'])
    expect(teaching(s)).toEqual({ term: 'PO', means: 'purchase order' });
});

it('your word for something comes before what a file says; a question is never kept as a fact', async () => {
  const doc = { path: '/d/orders.txt', name: 'orders.txt', units: [{ where: 'p1', text: 'PO means Post Office here.' }] };
  const src = { docs: async () => [doc], attached: [], model: false } as never;
  const bot = createMindBot({ space: 'plain-talk', autoStudy: false });
  await bot.respond('When I say PO I mean purchase order', src);
  expect((await bot.respond('what does PO mean?', src) as { text: string }).text).toMatch(/purchase order: you told me/);
  const r = await bot.respond('how do i get the printer runnin again', src) as { text?: string };
  expect(r.text ?? '').not.toMatch(/^Got it/);
});
