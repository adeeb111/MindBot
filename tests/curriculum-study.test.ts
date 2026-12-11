// @vitest-environment happy-dom
/* The curriculum through the bot's public entry points (createMindBot → study, curriculum, claim): English lessons
   from foundations-english reach the language memory in prerequisite order, studied items come back for spaced review,
   sleep consolidates, and the mentor desk checks claims before they are promoted. */
import { it, expect, beforeEach } from 'vitest';
import { createMindBot } from '../src/index';
import { MindBotV2 } from '../src/developmental/v2';
import { setSpace } from '../src/space';
import { buildCurriculum, educationPackages } from '../src/developmental/curriculum';

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); setSpace('mindbot'); });
const memoryMind = async () => { const m = new MindBotV2({ load: async () => null, save: async () => undefined }); await m.open(); return m; };

it('builds the curriculum from every package, English lessons in order, dependencies first', async () => {
  const packages = await educationPackages();
  expect(packages.map(p => p.id)).toContain('foundations-english');
  const { items, parts } = buildCurriculum(packages);
  const english = items.filter(i => parts.get(i.id)!.pkg === 'foundations-english');
  expect(english).toHaveLength(24);
  expect(english.reduce((n, i) => n + parts.get(i.id)!.to - parts.get(i.id)!.from, 0)).toBe(384);
  english.slice(1).forEach((item, n) => expect(item.prerequisites).toEqual([english[n].id]));
  /* science depends on maths: its first item needs maths's last */
  const maths = items.filter(i => parts.get(i.id)!.pkg === 'foundations-maths');
  expect(items.find(i => i.id === 'foundations-science.1')!.prerequisites).toEqual([maths.at(-1)!.id]);
  expect(items.length).toBeLessThanOrEqual(128);
});

it('after idle study the language memory knows the lesson words, and progress says so', async () => {
  const engine = await memoryMind();
  const bot = createMindBot({ space: 'curr1', research: { engine, curriculum: 'english' } });
  const start = await bot.curriculum();
  expect(start.studied).toBe(0);
  expect(start.words).toBe(0);
  const reports = await bot.study({ slices: 4 });
  expect(reports.filter(r => r.studied?.startsWith('foundations-english'))).toHaveLength(4);
  expect(reports.some(r => r.sleep?.steps.includes('language'))).toBe(true);
  const known = new Set([...engine.languageModel().senses.get('en')!.keys()]);
  for (const w of ['tom', 'rice', 'bread', 'eat']) expect(known.has(w), w).toBe(true);
  const after = await bot.curriculum();
  expect(after.studied).toBe(4);
  expect(after.words).toBeGreaterThan(10);
  expect(after.next).toBe('foundations-english.5');
});

it('studied items come back for spaced review when due', async () => {
  const engine = await memoryMind();
  const bot = createMindBot({ space: 'curr2', research: { engine, curriculum: 'english' } });
  const now = Date.UTC(2026, 11, 1);
  await bot.study({ slices: 1, now });
  expect((await bot.curriculum({ now })).due).toBe(0);
  const later = now + 2 * 86_400_000;
  expect((await bot.curriculum({ now: later })).due).toBe(1);
  const [r] = await bot.study({ slices: 1, now: later });
  expect(r.reviewed).toBe(1);
  expect((await bot.curriculum({ now: later })).due).toBe(0);
  expect((await bot.curriculum({ now: later })).domains.english.level).toBeGreaterThanOrEqual(1);
});

it('waits while the host is busy, a turn is waiting or the device says no', async () => {
  let busy = true;
  const bot = createMindBot({ space: 'curr3', host: { busy: () => busy }, research: { engine: await memoryMind(), curriculum: 'x' } });
  expect((await bot.study())[0].waited).toBe('busy');
  busy = false;
  expect((await bot.study({ sample: { battery: { level: 0.1, charging: false } } }))[0].waited).toBe('resources:battery');
  const turn = bot.respond('hello', { docs: [], attached: [], model: false } as never);
  const r = await bot.study();
  await turn;
  expect(r[0].ran).toBe(false);
  expect((await bot.curriculum()).studied).toBe(0);
});

it('the mentor desk checks claims: a package agrees → promoted, a package denies → rejected, unknown → pending and never known', async () => {
  const engine = await memoryMind();
  const bot = createMindBot({ space: 'curr4', research: { engine, curriculum: 'geo' } });
  /* study until the geography items holding capitals are studied */
  for (let i = 0; i < 12 && (await bot.curriculum()).next; i++) await bot.study({ slices: 8 });
  const ottawa = { relation: 'capital-of', args: ['ottawa', 'canada'] };
  const sydney = { relation: 'capital-of', args: ['sydney', 'australia'] };
  const zorbia = { relation: 'member', args: ['zorbia', 'country'] };
  expect(await bot.claim({ atom: ottawa, source: 'doc-a' })).toBe(true);
  expect(await bot.claim({ atom: sydney, source: 'doc-a' })).toBe(true);
  expect(await bot.claim({ atom: zorbia, source: 'chat' })).toBe(true);
  expect(await bot.claim({ atom: zorbia, source: 'chat' })).toBe(false);
  expect(await bot.claim({ atom: { relation: 'Bad Relation', args: [] }, source: '' } as never)).toBe(false);
  expect(engine.query(ottawa).state).toBe('unknown');
  const [r] = await bot.study({ slices: 1 });
  expect(r.sleep?.steps).toContain('claims');
  expect(r.sleep?.claims).toEqual({ accepted: 1, rejected: 1, pending: 1 });
  expect(engine.query(ottawa).state).toBe('positive-support');
  expect(engine.query(sydney).state).toBe('unknown');
  expect(engine.query(zorbia).state).toBe('unknown');
  expect((await bot.curriculum()).claims).toEqual({ pending: 1, accepted: 1, rejected: 1 });
});

it('never asks a remote teacher unless the host allows it, and needs more teachers when the threshold says so', async () => {
  const engine = await memoryMind();
  let asked = 0;
  const remote = { id: 'remote-a', location: 'remote' as const, costPerQuestion: 1, ask: async () => { asked++; return []; } };
  const one = createMindBot({ space: 'curr5', research: { engine, curriculum: 'geo' }, mentor: { teachers: [remote] } });
  for (let i = 0; i < 12 && (await one.curriculum()).next; i++) await one.study({ slices: 8 });
  await one.claim({ atom: { relation: 'capital-of', args: ['paris', 'france'] }, source: 'doc-b' });
  await one.study();
  expect(asked).toBe(0);
  expect((await one.curriculum()).claims).toMatchObject({ pending: 0, accepted: 1 });
  /* two teachers must agree, and only the education teacher knows: the claim waits, outside memory */
  const two = createMindBot({ space: 'curr5', research: { engine, curriculum: 'geo' }, mentor: { agreement: 2 } });
  const tokyo = { relation: 'capital-of', args: ['tokyo', 'japan'] };
  await two.claim({ atom: tokyo, source: 'doc-c' });
  const [r] = await two.study();
  expect(r.sleep?.claims).toEqual({ accepted: 0, rejected: 0, pending: 1 });
  expect(engine.query(tokyo).state).toBe('unknown');
  /* a second local teacher that agrees makes two */
  const atlas = { id: 'atlas', location: 'local' as const, costPerQuestion: 0, ask: async (q: { relation: string; args: string[] }) => [{ atom: q, negative: false }] };
  const both = createMindBot({ space: 'curr5', research: { engine, curriculum: 'geo' }, mentor: { agreement: 2, teachers: [atlas] } });
  await both.study();
  expect(engine.query(tokyo).state).toBe('positive-support');
});
