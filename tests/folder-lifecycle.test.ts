// @vitest-environment happy-dom
// Documents that reach MindBot through its folder index (createMindBot({ folder })) go through the same knowledge
// lifecycle as any other source: a changed file has what was learned from its old version taken back, a forgotten
// file leaves the folder index and is refused there until relearn. And two MindBots with the same file paths in
// different namespaces never see each other's documents, facts or tombstones.
import { it, expect, beforeEach } from 'vitest';
import { createMindBot } from '../src/index';
import { FolderIndex, memoryPages } from '../src/folder-index';
import { setSpace, localIn } from '../src/space';
import { FactTable } from '../src/fact-table';
import type { Doc } from '../src/find';

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); setSpace('mindbot'); });

const doc = (path: string, text: string): Doc => ({ path, name: path.split('/').pop()!, units: text.split('\n').map((t, i) => ({ where: `line ${i + 1}`, text: t })) });
const none = { docs: async () => [], attached: [], model: false } as never;
const say = async (b: ReturnType<typeof createMindBot>, t: string) => ((await b.respond(t, none)) as { text: string }).text;
const rows = (space: string, path: string) => new FactTable(localIn(space)).ofSource(path).length;

it('a changed file in the folder index takes back what was learned from its old version', async () => {
  const folder = new FolderIndex(memoryPages());
  const bot = createMindBot({ space: 'fl1', folder, autoStudy: false });
  await folder.add(doc('docs/lease.txt', 'Amount due: $1,200.00\nThe landlord is Quokka Homes.'));
  expect(await say(bot, 'what is the amount due?')).toMatch(/1,200/);
  await folder.add(doc('docs/lease.txt', 'Amount due: $1,450.00\nThe landlord is Quokka Homes.'));
  const t = await say(bot, 'what is the amount due?');
  expect(t).toMatch(/1,450/);
  expect(t).not.toMatch(/1,200/);
  expect(JSON.stringify(new FactTable(localIn('fl1')).ofSource('docs/lease.txt'))).not.toMatch(/1,200/);
  expect(bot.sources().find(s => s.path === 'docs/lease.txt')?.state).toBe('live');
});

it('a forgotten file leaves the folder index and is refused there until relearn', async () => {
  const folder = new FolderIndex(memoryPages());
  const bot = createMindBot({ space: 'fl2', folder, autoStudy: false });
  const lease = doc('docs/lease.txt', 'Amount due: $1,200.00');
  await folder.add(lease);
  expect(await say(bot, 'what is the amount due?')).toMatch(/1,200/);
  await bot.forgetSource('docs/lease.txt');
  expect(await folder.has('docs/lease.txt')).toBe(false);
  expect(rows('fl2', 'docs/lease.txt')).toBe(0);
  await folder.add(lease);
  expect(await folder.has('docs/lease.txt')).toBe(false);
  await folder.addMany([doc('docs/lease.txt', 'Amount due: $1,300.00')]);
  expect(await folder.has('docs/lease.txt')).toBe(false);
  expect(await say(bot, 'what is the amount due?')).not.toMatch(/1,[23]00/);
  expect(await bot.relearn('docs/lease.txt')).toBe(1);
  await folder.add(lease);
  expect(await folder.has('docs/lease.txt')).toBe(true);
  expect(await say(bot, 'what is the amount due?')).toMatch(/1,200/);
});

it('a forgotten folder is refused by the folder index too', async () => {
  const folder = new FolderIndex(memoryPages());
  const bot = createMindBot({ space: 'fl3', folder, autoStudy: false });
  await folder.add(doc('work/a.txt', 'Amount due: $10.00'));
  expect(await bot.forgetFolder('work')).toBeGreaterThan(0);
  expect(await folder.has('work/a.txt')).toBe(false);
  await folder.add(doc('work/b.txt', 'Amount due: $20.00'));
  expect(await folder.has('work/b.txt')).toBe(false);
  await bot.relearn('work');
  await folder.add(doc('work/b.txt', 'Amount due: $20.00'));
  expect(await folder.has('work/b.txt')).toBe(true);
});

it('bot.retract takes back what was learned from a file without refusing it later', async () => {
  const folder = new FolderIndex(memoryPages());
  const bot = createMindBot({ space: 'fl4', folder, autoStudy: false });
  await folder.add(doc('docs/bill.txt', 'Amount due: $77.00'));
  expect(await say(bot, 'what is the amount due?')).toMatch(/77/);
  await folder.remove('docs/bill.txt');
  await bot.retract('docs/bill.txt');
  expect(rows('fl4', 'docs/bill.txt')).toBe(0);
  expect(await say(bot, 'what is the amount due?')).not.toMatch(/77/);
  await folder.add(doc('docs/bill.txt', 'Amount due: $77.00'));
  expect(await folder.has('docs/bill.txt')).toBe(true);
});

it('two MindBots with the same paths in different namespaces never see each other\'s documents or tombstones', async () => {
  const fa = new FolderIndex(memoryPages()), fb = new FolderIndex(memoryPages());
  const a = createMindBot({ space: 'twinA', folder: fa, autoStudy: false }), b = createMindBot({ space: 'twinB', folder: fb, autoStudy: false });
  await fa.add(doc('docs/lease.txt', 'Amount due: $1,111.00'));
  await fb.add(doc('docs/lease.txt', 'Amount due: $2,222.00'));
  const ta = await say(a, 'what is the amount due?'), tb = await say(b, 'what is the amount due?');
  expect(ta).toMatch(/1,111/); expect(ta).not.toMatch(/2,222/);
  expect(tb).toMatch(/2,222/); expect(tb).not.toMatch(/1,111/);
  expect(await say(a, 'what is the amount due?')).not.toMatch(/2,222/);
  await a.forgetSource('docs/lease.txt');
  expect(await fb.has('docs/lease.txt')).toBe(true);
  expect(b.sources().find(s => s.path === 'docs/lease.txt')?.state).toBe('live');
  expect(rows('twinB', 'docs/lease.txt')).toBeGreaterThan(0);
  expect(await say(b, 'what is the amount due?')).toMatch(/2,222/);
  await fb.add(doc('docs/lease.txt', 'Amount due: $3,333.00'));
  expect(await say(b, 'what is the amount due?')).toMatch(/3,333/);
  expect(await fa.has('docs/lease.txt')).toBe(false);
});

it('the same paths given as documents to two MindBots stay apart too', async () => {
  const a = createMindBot({ space: 'docA', autoStudy: false }), b = createMindBot({ space: 'docB', autoStudy: false });
  const with_ = (d: Doc) => ({ docs: async () => [d], attached: [], model: false }) as never;
  const ask = async (bot: ReturnType<typeof createMindBot>, d: Doc) => ((await bot.respond('what is the amount due?', with_(d))) as { text: string }).text;
  expect(await ask(a, doc('x/bill.txt', 'Amount due: $5,555.00'))).toMatch(/5,555/);
  expect(await ask(b, doc('x/bill.txt', 'Amount due: $6,666.00'))).toMatch(/6,666/);
  expect(await ask(a, doc('x/bill.txt', 'Amount due: $5,555.00'))).not.toMatch(/6,666/);
});

it('two MindBots with one namespace name but their own stores keep apart what they hold in memory', async () => {
  const kept = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, removeItem: (k: string) => { m.delete(k); }, keys: (p: string) => [...m.keys()].filter(k => k.startsWith(p)) }; };
  const a = createMindBot({ space: 'same', store: kept(), autoStudy: false }), b = createMindBot({ space: 'same', store: kept(), autoStudy: false });
  await a.respond('my car is a Corolla', none);
  expect(await say(b, 'what car do I have')).not.toMatch(/Corolla/);
  expect(await say(a, 'what car do I have')).toMatch(/Corolla/);
});
