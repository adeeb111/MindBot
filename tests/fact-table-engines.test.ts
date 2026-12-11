// @vitest-environment happy-dom
// One store of record for facts (src/fact-table.ts), for both engines: the research engine keeps its facts in the
// table, not its snapshot (developmental/fact-store.ts), and sees the basic engine's file facts; facts kept the old
// way are moved in once; forgetting a source takes every fact from it out of both engines and the table.
import { it, expect, beforeEach } from 'vitest';
import { createMindBot } from '../src/index';
import { MindBotV2, type Snapshot, type Fact } from '../src/developmental/v2';
import { FactTableStore } from '../src/developmental/fact-store';
import { FactTable, V2_MOVED } from '../src/fact-table';
import { localIn, setSpace } from '../src/space';
import { fileItems } from '../src/store';
import type { Doc } from '../src/find';

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); setSpace('mindbot'); });
const doc = (path: string, text: string, modified = 1): Doc => ({ path, name: path.split('/').pop()!, modified, units: text.split('\n').map((t, i) => ({ where: `line ${i + 1}`, text: t })) });
const LEASE = doc('docs/lease.txt', 'Amount due: $1,200.00\nThe deposit is $800.');
const src = (docs: Doc[]) => ({ docs: async () => docs, attached: [], model: false }) as never;
const say = async (b: ReturnType<typeof createMindBot>, t: string, docs: Doc[] = []) => ((await b.respond(t, src(docs))) as { text: string }).text;
const memory = (first: Snapshot | null = null) => { const box = { saved: first }; return { box, store: { load: async () => box.saved && structuredClone(box.saved), save: async (s: Snapshot) => { box.saved = structuredClone(s); } } }; };
const fact = (id: string, source: string, relation: string, args: string[]): Fact => ({ id, source, revision: 'r1', atom: { relation, args }, negative: false });
const rev = (source: string) => ({ source, revision: 'r1', digest: 'a'.repeat(64) });

it('the engine keeps its facts in the table, not its snapshot, and gets them back exactly, in order', async () => {
  const m = memory(), kept = localIn('fe1');
  const mind = new MindBotV2(new FactTableStore(m.store, kept));
  await mind.open();
  await mind.replaceSource(rev('notes/a.txt'), [fact('a1', 'notes/a.txt', 'capital', ['zorbland', 'zed']), fact('a2', 'notes/a.txt', 'member', ['quokka', 'marsupial'])]);
  await mind.replaceSource(rev('notes/b.txt'), [fact('b1', 'notes/b.txt', 'colour', ['sky', 'blue'])]);
  expect(m.box.saved!.facts).toEqual([]);
  const table = new FactTable(kept);
  expect(table.count('v2')).toBe(3);
  expect(table.ofSource('notes/a.txt').map(r => [r.s, r.rel, r.o, r.engine])).toEqual([['zorbland', 'capital', 'zed', 'v2'], ['quokka', 'member', 'marsupial', 'v2']]);
  const again = new MindBotV2(new FactTableStore(m.store, kept, { fileFacts: false }));
  await again.open();
  expect(again.exportSnapshot().facts.map(f => f.id)).toEqual(['a1', 'a2', 'b1']);
  /* and a plain turn answers what it learned, from the table */
  expect(await say(createMindBot({ space: 'fe1' }), 'what is the capital of zorbland?')).toBe('The capital of zorbland is zed.');
});

it("the basic engine's file facts are visible to the research engine, as a view it never writes back", async () => {
  const bot = createMindBot({ space: 'fe2' });
  expect(await say(bot, 'what is the amount due?', [LEASE])).toMatch(/1,200/);
  const kept = localIn('fe2'), table = new FactTable(kept);
  expect(table.ofSource(LEASE.path, 'v1').map(r => r.rel)).toEqual(expect.arrayContaining(['amount due', 'deposit']));
  const m = memory(), mind = new MindBotV2(new FactTableStore(m.store, kept));
  await mind.open();
  expect(mind.holds(LEASE.path)).toBe(true);
  const seen = mind.exportSnapshot().facts.find(f => f.atom.relation === 'amount due');
  expect(seen).toMatchObject({ source: LEASE.path, atom: { args: ['lease', '\\$1,200.00'] } });
  expect(seen!.id.startsWith('v1-')).toBe(true);
  /* a save of the engine writes none of them as its own */
  await mind.replaceSource(rev('notes/c.txt'), [fact('c1', 'notes/c.txt', 'colour', ['grass', 'green'])]);
  expect(table.count('v2')).toBe(1);
  expect(m.box.saved!.facts).toEqual([]);
});

it('facts kept in the old snapshot are moved into the table once; running it again changes nothing', async () => {
  const old: Snapshot = { version: 1, lessons: [], facts: [fact('o1', 'notes/old.txt', 'colour', ['sea', 'green']), fact('o2', 'notes/old.txt', 'colour', ['sun', 'yellow'])] };
  const m = memory(old), kept = localIn('fe3'), table = new FactTable(kept);
  const mind = new MindBotV2(new FactTableStore(m.store, kept, { fileFacts: false }));
  await mind.open();
  expect(kept.getItem(V2_MOVED)).not.toBeNull();
  expect(table.v2Facts().map(f => f.id)).toEqual(['o1', 'o2']);
  expect(mind.exportSnapshot().facts.map(f => f.id)).toEqual(['o1', 'o2']);
  /* opened again before any save (the snapshot still holds them): no second copy */
  const twice = new MindBotV2(new FactTableStore(m.store, kept, { fileFacts: false }));
  await twice.open();
  expect(table.count('v2')).toBe(2);
  expect(twice.exportSnapshot().facts).toHaveLength(2);
  /* the next save leaves them out of the snapshot: kept once, in the table */
  await twice.replaceSource(rev('notes/new.txt'), [fact('n1', 'notes/new.txt', 'colour', ['leaf', 'green'])]);
  expect(m.box.saved!.facts).toEqual([]);
  expect(table.v2Facts().map(f => f.id)).toEqual(['o1', 'o2', 'n1']);
  /* an engine the app made and opened on its own store is moved in when MindBot first uses it */
  const app = memory(old), given = new MindBotV2(app.store);
  await given.open();
  const bot = createMindBot({ space: 'fe3b', research: { engine: given, curriculum: 'chat' } });
  await bot.forgetSource('notes/none.txt');
  expect(new FactTable(localIn('fe3b')).v2Facts().map(f => f.id)).toEqual(['o1', 'o2']);
});

it('forgetting a source leaves no fact from it anywhere: file facts, the engine, its snapshot and the table', async () => {
  const app = memory(), mind = new MindBotV2(app.store);
  await mind.open();
  await mind.replaceSource(rev(LEASE.path), [fact('l1', LEASE.path, 'landlord', ['lease', 'pat'])]);
  await mind.replaceSource(rev('notes/keep.txt'), [fact('k1', 'notes/keep.txt', 'colour', ['sky', 'blue'])]);
  const bot = createMindBot({ space: 'fe4', research: { engine: mind, curriculum: 'chat' } });
  expect(await say(bot, 'what is the amount due?', [LEASE])).toMatch(/1,200/);
  const table = new FactTable(localIn('fe4'));
  await bot.forgetSource('notes/nothing.txt');
  expect(table.ofSource(LEASE.path).map(r => r.engine).sort()).toEqual(['v1', 'v1', 'v2']);
  const f = await bot.forgetSource(LEASE.path);
  expect(f.failed).toEqual([]);
  expect(table.ofSource(LEASE.path)).toEqual([]);
  expect(table.sources()).toEqual(['notes/keep.txt']);
  expect(mind.holds(LEASE.path)).toBe(false);
  expect(fileItems().some(x => x.src === LEASE.path)).toBe(false);
  expect(app.box.saved!.facts.some(x => x.source === LEASE.path)).toBe(false);
  expect(await say(bot, 'what is the landlord of lease?', [LEASE])).not.toMatch(/pat/);
  /* a plain bot in the same namespace, with no engine: nothing either */
  expect(await say(createMindBot({ space: 'fe4' }), 'what is the landlord of lease?')).not.toMatch(/pat/);
});
