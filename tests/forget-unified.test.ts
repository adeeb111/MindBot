// @vitest-environment happy-dom
// One way to forget (src/forget.ts), reaching every store, through the normal Ask flow: bot.forgetSource for one
// document, "forget my files" and "forget what I told you about …" through respond, and bot.forget for everything,
// including what modules held in memory (which used to outlive a forget).
import { it, expect, beforeEach } from 'vitest';
import { createMindBot } from '../src/index';
import { MindBotV2, type Snapshot } from '../src/developmental/v2';
import * as Kept from '../src/developmental/paged-store';
import { setSpace } from '../src/space';
import { fileItems } from '../src/store';
import { saidFacts } from '../src/said';
import { saveKnow, know } from '../src/knowledge';
import { vocab, useVocab } from '../src/vocab';
import { saveGraph, graph } from '../src/graph';
import type { Doc } from '../src/find';

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); setSpace('mindbot'); Kept.release(); });

const LEASE: Doc = { path: 'docs/lease.txt', name: 'lease.txt', modified: 1, units: [{ where: 'line 1', text: 'Amount due: $1,200.00' }, { where: 'line 2', text: 'A quokka is a marsupial.' }] } as Doc;
const OTHER: Doc = { path: 'docs/other.txt', name: 'other.txt', modified: 1, units: [{ where: 'line 1', text: 'Deposit: $500.00' }] } as Doc;
const sources = (docs: Doc[], forgetFiles?: () => Promise<number>) => ({ docs: async () => docs, attached: [], model: false, ...(forgetFiles ? { forgetFiles } : {}) }) as never;
const say = async (b: ReturnType<typeof createMindBot>, t: string, src = sources([])) => ((await b.respond(t, src)) as { text: string }).text;
async function engineWith(...paths: string[]) {
  let saved: Snapshot | null = null;
  const engine = new MindBotV2({ load: async () => saved, save: async (s: Snapshot) => { saved = structuredClone(s); } });
  await engine.open();
  for (const p of paths) await engine.replaceSource({ source: p, revision: 'r1', digest: 'a'.repeat(64) }, [{ id: 'f-' + p, source: p, revision: 'r1', atom: { relation: 'member', args: ['quokka', 'marsupial'] }, negative: false }]);
  return engine;
}

it('forgetSource takes one document out of every store, and only that one; twice changes nothing', async () => {
  const engine = await engineWith(LEASE.path, OTHER.path);
  const bot = createMindBot({ space: 'fu1', research: { engine, curriculum: 'chat' } });
  expect(await say(bot, 'what is the amount due?', sources([LEASE, OTHER]))).toMatch(/1,200/);
  expect(await say(bot, 'what is a quokka?', sources([LEASE, OTHER]))).toMatch(/marsupial/i);
  expect(fileItems().some(f => f.source.from === 'file' && f.source.path === LEASE.path)).toBe(true);
  expect(await bot.claim({ atom: { relation: 'member', args: ['quokka', 'marsupial'] }, source: LEASE.path })).toBe(true);
  saveKnow({ at: 1, facts: [{ path: LEASE.path, name: 'lease.txt', where: 'l1', s: 'rent', p: 'is', o: '$1,600' }, { path: OTHER.path, name: 'other.txt', where: 'l1', s: 'deposit', p: 'is', o: '$500' }], defs: {}, names: { Acme: { n: 2, files: [LEASE.path, OTHER.path] } }, near: {}, quotes: [], books: [] });
  saveGraph({ at: 1, companies: { acme: { name: 'Acme', docs: [LEASE.path] } }, pays: [[OTHER.path, LEASE.path]], versions: [], life: {} });

  const f = await bot.forgetSource(LEASE.path);
  expect(f).toMatchObject({ files: true, scholar: true, knowledge: true, graph: true, engine: true, claims: 1, failed: [] });
  /* every store: file facts, what was learned across files, how they connect, the engine (tombstoned), claims */
  expect(fileItems().some(x => x.source.from === 'file' && x.source.path === LEASE.path)).toBe(false);
  expect(fileItems().some(x => x.source.from === 'file' && x.source.path === OTHER.path)).toBe(true);
  expect(know()!.facts.map(x => x.path)).toEqual([OTHER.path]);
  expect(know()!.names.Acme.files).toEqual([OTHER.path]);
  expect(graph()!.companies).toEqual({});
  expect(graph()!.pays).toEqual([]);
  expect(engine.holds(LEASE.path)).toBe(false);
  expect(engine.forgotten(LEASE.path)).toBe(true);
  expect(engine.holds(OTHER.path)).toBe(true);
  expect((await bot.curriculum()).claims.pending).toBe(0);

  /* idempotent: nothing left to forget, and the tombstone is kept once */
  const again = await bot.forgetSource(LEASE.path);
  expect(again).toMatchObject({ files: false, scholar: false, knowledge: false, graph: false, engine: false, claims: 0, failed: [] });
  expect(engine.exportSnapshot().forgotten!.filter(x => x === LEASE.path)).toHaveLength(1);
});

it('forgetSource never throws into the host, whatever it is given', async () => {
  const bot = createMindBot({ space: 'fu2' });
  for (const p of ['', 'x'.repeat(5000), '$odd', 'docs/never-seen.txt']) {
    const f = await bot.forgetSource(p);
    expect(f.failed).toEqual([]);
    expect(f.files || f.scholar || f.engine).toBe(false);
  }
});

it('"forget my files" through respond reaches every store, with or without the app letting its folders go', async () => {
  const engine = await engineWith(LEASE.path);
  const bot = createMindBot({ space: 'fu3', research: { engine, curriculum: 'chat' } });
  expect(await say(bot, 'what is the amount due?', sources([LEASE]))).toMatch(/1,200/);
  useVocab({ acronyms: { PO: 'purchase order' }, near: {}, files: 1, at: 1 });
  let let_go = 0;
  const reply = await say(bot, 'forget my files', sources([LEASE], async () => { let_go++; return 1; }));
  expect(let_go).toBe(1);
  expect(reply).toMatch(/forgotten what I read/);
  expect(fileItems()).toEqual([]);
  expect(engine.holds(LEASE.path)).toBe(false);
  expect(engine.forgotten(LEASE.path)).toBe(true);
  expect(vocab().at).toBe(0);

  /* an app without folders: MindBot still forgets what it learned from the files it was given */
  const plain = createMindBot({ space: 'fu3b' });
  expect(await say(plain, 'what is the amount due?', sources([LEASE]))).toMatch(/1,200/);
  expect(await say(plain, 'forget my files', sources([LEASE]))).toMatch(/forgotten what I read/);
  expect(fileItems()).toEqual([]);
  expect(await say(plain, 'forget my files', sources([]))).toMatch(/nothing to forget/);
});

it('"forget what I told you about …" through respond, from the one store and the old part', async () => {
  const bot = createMindBot({ space: 'fu4' });
  await say(bot, 'Sam manages David');
  await say(bot, 'my car is a Corolla');
  expect(saidFacts().some(x => x.s === 'Sam')).toBe(true);
  expect(await say(bot, 'forget what I told you about Sam')).toMatch(/forgotten what you told me about Sam/);
  expect(saidFacts().some(x => x.s === 'Sam' || x.o === 'Sam')).toBe(false);
  expect(JSON.parse(localStorage.getItem('fu4.agent.said') ?? '[]').some((x: { s: string }) => x.s === 'Sam')).toBe(false);
  expect(await say(bot, "forget everything I've told you about my car")).toMatch(/forgotten what you told me about my car/);
  expect(await say(bot, 'what car do I have')).not.toMatch(/Corolla/);
  expect(await say(bot, 'forget what I told you about Zed')).toMatch(/nothing to forget/);
});

it('bot.forget lets go of what modules held in memory too, not only the keys', async () => {
  const bot = createMindBot({ space: 'fu5' });
  expect(await say(bot, 'what is the amount due?', sources([LEASE]))).toMatch(/1,200/);
  saveKnow({ at: 1, facts: [], defs: {}, names: {}, near: {}, quotes: [], books: [] });
  expect(fileItems().length).toBeGreaterThan(0);
  expect(know()).not.toBeNull();
  await bot.forget();
  expect(fileItems()).toEqual([]);
  expect(know()).toBeNull();
  expect(Object.keys(localStorage).filter(k => k.startsWith('fu5.'))).toEqual([]);
  /* and again, with nothing left: no throw */
  await bot.forget();
});
