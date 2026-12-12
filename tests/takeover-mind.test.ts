// @vitest-environment happy-dom
/* Seventh round of the December 2026 takeover: what MindBot keeps, for an app's Memory screen (src/my-mind.ts,
   bot.mind() and bot.change()), and the shell around the chat (site/mind-view.ts). Real data only: what is shown is
   what was told, and a change made there is the same as one made by a message. */
import { it, expect, beforeEach } from 'vitest';
import { createMindBot } from '../src/index';
import { mapOf } from '../src/my-mind';
import { letGo } from '../src/space';
import { faceSvg, factLine, chatHooks, type Shell } from '../site/mind-view';
import { textOf } from './convo/convo';

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); letGo(); });
const src = () => ({ docs: async () => [], attached: [], model: false, why: [] as string[] });

it('shows what was told, and a correction or a forget there is what MindBot then answers from', async () => {
  const bot = createMindBot({ space: 'mind-test' });
  for (const t of ['call me Adeeb', 'my car is a Corolla', 'Mia is 29', 'when I ask what is my wifi, say it is HomeNet', 'remember my gym is on Bank Street']) await bot.respond(t, src());
  const m = await bot.mind();
  expect(m.facts.map(factLine)).toEqual(['You drive a Corolla', 'Mia is 29']);
  expect(m.taught).toEqual([expect.objectContaining({ q: 'what is my wifi', a: 'it is HomeNet' })]);
  expect(m.notes.map(n => n.label)).toEqual(expect.arrayContaining(['Calls you Adeeb', 'My gym is on Bank Street']));
  expect(m.notes.every(n => n.at > 0)).toBe(true);
  expect(m.parts.find(p => p.part === 'said')!.count).toBeGreaterThan(0);

  const car = m.facts.find(f => f.rel === 'car')!;
  expect(await bot.change({ correctFact: { id: car.id, o: 'Civic' } })).toBe(true);
  expect(textOf(await bot.respond('what car do I have', src()))).toMatch(/Civic/);
  const civic = (await bot.mind()).facts.find(f => f.rel === 'car')!;
  expect(await bot.change({ forgetFact: civic.id })).toBe(true);
  expect(textOf(await bot.respond('what car do I have', src()))).not.toMatch(/Civic|Corolla/);
  expect(await bot.change({ forgetTaught: 'what is my wifi' })).toBe(true);
  expect(await bot.change({ forgetNote: 'name' })).toBe(true);
  const after = await bot.mind();
  expect(after.taught).toEqual([]);
  expect(after.notes.map(n => n.label)).not.toContain('Calls you Adeeb');
  /* what is not kept: false, nothing changed */
  expect(await bot.change({ forgetFact: 'no-such-id' })).toBe(false);
  expect(await bot.change({ correctFact: { id: 'no-such-id', o: 'x' } })).toBe(false);
});

it('draws the map from the facts and from "My sister is Mia" notes: people are people, things are things', () => {
  const f = (s: string, rel: string, o: string) => ({ id: `${s}-${rel}`, s, rel, o, at: 1 });
  const map = mapOf([f('you', 'car', 'Corolla'), f('Mia', 'age', '29'), f('John', 'manages', 'Sarah')], [{ label: 'My sister is Mia' }, { label: 'My gym is on Bank Street' }]);
  const kind = (id: string) => map.nodes.find(n => n.id === id)?.kind;
  expect(kind('you')).toBe('you');
  expect(kind('corolla')).toBe('thing');
  expect(kind('mia')).toBe('person');
  expect(kind('sarah')).toBe('person');
  expect(map.links).toContainEqual(expect.objectContaining({ from: 'you', to: 'mia', label: 'sister' }));
  /* a note that is not about a person is not drawn as one */
  expect(map.nodes.some(n => n.id.includes('bank'))).toBe(false);
});

it('has four faces, each drawn differently, and says a fact in MindBot\'s own words when it has them', () => {
  const faces = (['resting', 'listening', 'thinking', 'learning'] as const).map(faceSvg);
  expect(new Set(faces).size).toBe(4);
  expect(faces[3]).toContain('plus');
  expect(factLine({ s: 'you', rel: 'car', o: 'Civic' })).toBe('Your car: Civic');
  expect(factLine({ s: 'John', rel: 'manages', o: 'David', negated: true, label: 'John doesn\'t manage David' })).toBe('John doesn\'t manage David');
});

it('offers chips that do real things: teach an unknown answer, see or change a taught one', () => {
  const q = document.createElement('textarea');
  const opened: string[] = [], faces: string[] = [];
  const shell: Shell = { face: f => faces.push(f), open: p => opened.push(p) };
  const h = chatHooks(() => shell, q);
  const none = h.chipsFor({ me: 'what is the flurb index', reply: { kind: 'none', text: 'I don\'t know that.' }, why: [], ms: 0 });
  expect(none.map(c => c.label)).toEqual(['Teach me this']);
  none[0].run();
  expect(q.value).toBe('when I ask "what is the flurb index", say ');
  const lesson = h.chipsFor({ me: 'what is my wifi', reply: { kind: 'say', text: 'it is HomeNet' }, why: [], ms: 0, lesson: true });
  expect(lesson.map(c => c.label)).toEqual(['See in Memory', 'Change this answer']);
  lesson[0].run();
  expect(opened).toEqual(['mind']);
  expect(h.chipsFor({ me: 'hi', reply: { kind: 'say', text: 'Hi!' }, why: [], ms: 0 })).toEqual([]);
  h.onBusy(true); h.onBusy(false);
  h.afterTurn({ me: 'my car is a Civic', reply: { kind: 'say', text: 'Got it.', undo: { q: 'fact car' } }, why: [], ms: 0 });
  expect(faces).toEqual(['thinking', 'resting', 'learning']);
});
