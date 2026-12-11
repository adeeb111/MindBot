// @vitest-environment happy-dom
// One memory: what Ask kept the old way (memory.ts parts) moves into the paged store (developmental/migrate.ts,
// paged-store.ts), lazily, idempotently, leaving the old keys in place; the normal Ask conversation then reads and
// writes through it, and forget removes from both.
import { it, expect, beforeEach, vi } from 'vitest';
import { createMindBot } from '../src/index';
import * as Kept from '../src/developmental/paged-store';
import { MARKER, step } from '../src/developmental/migrate';
import { setSpace } from '../src/space';
import { saidFacts } from '../src/said';

const src = { docs: async () => [], attached: [], model: false } as never;
const say = async (b: ReturnType<typeof createMindBot>, t: string) => ((await b.respond(t, src)) as { text: string }).text;
beforeEach(() => { localStorage.clear(); sessionStorage.clear(); setSpace('mindbot'); Kept.release(); });

/* what PDFBrick's Ask kept before this release, under its old keys */
function legacyPdfbrick() {
  const at = Date.UTC(2026, 10, 2);
  const said = [
    { id: 'said-1', s: 'you', rel: 'car', o: 'Corolla', known: 'said', source: { from: 'you', said: 'my car is a Corolla', at }, at, confidence: 1 },
    { id: 'said-2', s: 'Router A', rel: 'part of', o: 'Rack B', known: 'said', source: { from: 'you', said: 'Router A is part of Rack B', at }, at: at + 1, confidence: 1 },
    { id: 'said-3', s: 'Rack B', rel: 'part of', o: 'Row C', known: 'said', source: { from: 'you', said: 'Rack B is part of Row C', at }, at: at + 2, confidence: 1 },
  ];
  localStorage.setItem('pdfbrick.agent.said', JSON.stringify(said));
  localStorage.setItem('pdfbrick.agent.answers', JSON.stringify([{ q: 'who made this', a: 'Adeeb built it', at }]));
  localStorage.setItem('pdfbrick.agent.life', JSON.stringify([{ q: 'name', a: 'Adeeb', at }, { q: `fact ${at}`, a: 'my sister is Rima', at }]));
  localStorage.setItem('pdfbrick.agent.glossary', JSON.stringify([{ term: 'PO', means: 'purchase order' }]));
  localStorage.setItem('pdfbrick.agent.pins', JSON.stringify([{ q: 'rent?', text: 'The rent is $1,600.', cites: [], at }]));
  localStorage.setItem('pdfbrick.agent.chat', JSON.stringify([{ who: 'me', text: 'hello' }]));
  return { said, at };
}
const keys = () => Object.keys(localStorage).sort();
const snapshot = () => JSON.stringify(keys().map(k => [k, k.endsWith('migrated') ? '' : localStorage.getItem(k)]));

it('PDFBrick\'s old memory moves into the one store and Ask answers from it through respond', async () => {
  const { at } = legacyPdfbrick();
  const bot = createMindBot({ space: 'pdfbrick' });
  expect(await say(bot, 'what car do I have')).toMatch(/Corolla/);
  const m = JSON.parse(localStorage.getItem(`pdfbrick.${MARKER}`)!);
  expect(m.done).toBe(true);
  /* every part kept, with where it came from */
  expect(Kept.count('said')).toBe(4);
  expect(Kept.count('answers')).toBe(1);
  expect(Kept.count('life')).toBe(2);
  expect(Kept.count('glossary')).toBe(1);
  expect(Kept.count('pins')).toBe(1);
  const sister = Kept.find('said', 'you', 'sister')[0];
  expect(sister).toMatchObject({ o: 'Rima', known: 'said', source: { from: 'you', said: 'my sister is Rima', at } });
  /* the old keys are left in place (reversible) */
  expect(JSON.parse(localStorage.getItem('pdfbrick.agent.said')!)).toHaveLength(3);
  expect(localStorage.getItem('pdfbrick.agent.chat')).toBeTruthy();
  /* the normal conversation reads it: a person from a kept note, a taught answer, and reasoning over stated facts */
  expect(await say(bot, 'who is my sister?')).toMatch(/Rima/);
  expect(await say(bot, 'who made this')).toMatch(/Adeeb built it/);
  expect(await say(bot, 'is Router A part of Row C?')).toMatch(/Yes, through Rack B/);
  expect(saidFacts().some(f => f.rel === 'sister' && f.o === 'Rima')).toBe(true);
});

it('running the migration twice changes nothing', async () => {
  legacyPdfbrick();
  const bot = createMindBot({ space: 'pdfbrick' });
  await say(bot, 'what car do I have');
  const before = snapshot();
  setSpace('pdfbrick');
  localStorage.setItem(`pdfbrick.${MARKER}`, JSON.stringify({ ...JSON.parse(localStorage.getItem(`pdfbrick.${MARKER}`)!), done: false }));
  expect(step()).toBe(true);
  expect(step()).toBe(true);
  expect(snapshot()).toBe(before);
  expect(Kept.count('said')).toBe(4);
});

it('what you tell it and teach it goes to the one store; forget takes it from both', async () => {
  const bot = createMindBot({ space: 'one' });
  expect(await say(bot, 'remember my sister is Rima')).toMatch(/remember/);
  expect(await say(bot, 'who is my sister?')).toMatch(/Your sister is Rima/);
  expect(await say(bot, 'my car is a Civic')).toMatch(/Civic/);
  expect(await say(bot, 'when I ask who fixed the printer, say Sam did')).toMatch(/Sam did/);
  setSpace('one');
  expect(Kept.find('said', 'you', 'car').map(x => x.o)).toEqual(['Civic']);
  expect(JSON.parse(localStorage.getItem('one.agent.said')!).map((x: { o: string }) => x.o)).toEqual(['Civic']);
  expect(Kept.count('answers')).toBe(1);
  expect(await say(bot, 'forget my car')).toMatch(/forgotten/);
  setSpace('one');
  expect(Kept.find('said', 'you', 'car')).toEqual([]);
  expect(JSON.parse(localStorage.getItem('one.agent.said')!)).toEqual([]);
  expect(await say(bot, 'what car do I have')).toMatch(/haven't told me/);
  /* a person kept from a note: forgotten with its note */
  expect(await say(bot, 'forget my sister')).toMatch(/forgotten/);
  setSpace('one');
  expect(Kept.find('said', 'you', 'sister')).toEqual([]);
  expect(JSON.parse(localStorage.getItem('one.agent.life') ?? '[]').some((c: { a: string }) => /Rima/.test(c.a))).toBe(false);
  expect(Kept.count('life')).toBe(0);
  expect(await say(bot, 'who is my sister?')).not.toMatch(/Rima/);
});

it('a migration cut off halfway leaves a consistent store, and the next use finishes it', async () => {
  const at = Date.UTC(2026, 10, 2);
  const said = Array.from({ length: 400 }, (_, i) => ({ id: `said-${i}`, s: `Person ${i}`, rel: 'manages', o: `Person ${i + 1}`, known: 'said', source: { from: 'you', said: `Person ${i} manages Person ${i + 1}`, at }, at: at + i, confidence: 1 }));
  localStorage.setItem('crash.agent.said', JSON.stringify(said));
  setSpace('crash');
  /* the store fails on the fifth write: mid-way through the first step */
  const real = localStorage.setItem.bind(localStorage);
  let writes = 0;
  const spy = vi.spyOn(localStorage, 'setItem').mockImplementation((k: string, v: string) => { if (k.startsWith('crash.mem') && ++writes === 5) throw new Error('quota'); real(k, v); });
  try { expect(() => step(256)).toThrow(); } finally { spy.mockRestore(); }
  expect(writes).toBeGreaterThanOrEqual(5);
  /* opened again: what is there is whole, counted right, and nothing is in twice */
  Kept.release();
  const seen = new Set<string>(); let n = 0;
  Kept.scan('said', x => { n++; seen.add(x.id); });
  expect(seen.size).toBe(n);
  expect(Kept.count('said')).toBe(n);
  /* the next uses finish the move */
  const bot = createMindBot({ space: 'crash' });
  await say(bot, 'does Person 1 manage Person 2?');
  await say(bot, 'hello');
  setSpace('crash');
  expect(JSON.parse(localStorage.getItem(`crash.${MARKER}`)!).done).toBe(true);
  expect(Kept.count('said')).toBe(400);
});

it('MindBot.forget clears the one store with everything else', async () => {
  const bot = createMindBot({ space: 'wipe' });
  await say(bot, 'my car is a Civic');
  await bot.forget();
  expect(await say(bot, 'what car do I have')).toMatch(/haven't told me/);
  expect(keys().filter(k => k.startsWith('wipe.mem.v2.page'))).toEqual([]);
});
