// @vitest-environment happy-dom
// The knowledge lifecycle (src/lifecycle.ts): tombstones that keep a forgotten document from coming back, journalled
// forgets that finish after a failure, one ledger of sources the research engine reads through, retraction when a
// document changes, revoking a folder from every store, vocabulary forgotten per document, background indexing fed
// to scholar in a study pass, disclosure of a document read only in part, and a research engine that fails to start.
import { it, expect, beforeEach, vi } from 'vitest';
import { createMindBot } from '../src/index';
import { MindBotV2, type Snapshot } from '../src/developmental/v2';
import * as Kept from '../src/developmental/paged-store';
import { setSpace, localIn } from '../src/space';
import { fileItems, filePaths } from '../src/store';
import { saveKnow, know } from '../src/knowledge';
import { saveGraph, graph } from '../src/graph';
import { learnVocab, vocab, useVocab } from '../src/vocab';
import { taughtBy, vocabSources } from '../src/vocab-from';
import { docIds } from '../src/stages/scholar';
import { learnedPaths } from '../src/stages/scholar-learned';
import { claimSources } from '../src/developmental/curriculum';
import type { Doc } from '../src/find';
import type { IndexEntry } from '../src/developmental/restraint';

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); setSpace('mindbot'); Kept.release(); useVocab({ acronyms: {}, near: {}, files: 0, at: 0 }); });

const doc = (path: string, text: string, modified = 1): Doc => ({ path, name: path.split('/').pop()!, modified, units: text.split('\n').map((t, i) => ({ where: `line ${i + 1}`, text: t })) });
const LEASE = doc('docs/lease.txt', 'Amount due: $1,200.00\nA quokka is a marsupial.');
const src = (docs: Doc[]) => ({ docs: async () => docs, attached: [], model: false }) as never;
const say = async (b: ReturnType<typeof createMindBot>, t: string, docs: Doc[] = []) => ((await b.respond(t, src(docs))) as { text: string }).text;
async function engine(o: { fail?: { on: boolean } } = {}, ...paths: string[]) {
  let saved: Snapshot | null = null;
  const e = new MindBotV2({ load: async () => saved, save: async (s: Snapshot) => { if (o.fail?.on) throw new Error('disk full'); saved = structuredClone(s); } });
  await e.open();
  for (const p of paths) await e.replaceSource({ source: p, revision: 'r1', digest: 'a'.repeat(64) }, [{ id: 'f-' + p, source: p, revision: 'r1', atom: { relation: 'member', args: ['quokka', 'marsupial'] }, negative: false }]);
  return e;
}

it('1: a forgotten document offered again by the host is not learned again; relearn() brings it back', async () => {
  const bot = createMindBot({ space: 'lc1' });
  expect(await say(bot, 'what is the amount due?', [LEASE])).toMatch(/1,200/);
  await bot.forgetSource(LEASE.path);
  /* the host still lists it, unchanged and then changed: refused both times */
  expect(await say(bot, 'what is the amount due?', [LEASE])).not.toMatch(/1,200/);
  expect(filePaths()).not.toContain(LEASE.path);
  const edited = doc(LEASE.path, 'Amount due: $1,300.00', 2);
  expect(await say(bot, 'what is the amount due?', [edited])).not.toMatch(/1,300/);
  expect(bot.sources().find(s => s.path === LEASE.path)?.state).toBe('forgotten');
  /* the explicit way back */
  expect(await bot.relearn(LEASE.path)).toBe(1);
  expect(await say(bot, 'what is the amount due?', [LEASE])).toMatch(/1,200/);
  /* the tombstone outlives the MindBot: a new one on the same namespace refuses it too */
  await bot.forgetSource(LEASE.path);
  expect(await say(createMindBot({ space: 'lc1' }), 'what is the amount due?', [LEASE])).not.toMatch(/1,200/);
});

it('1: with relearnChanged, only a changed content comes back; the same content never does', async () => {
  const bot = createMindBot({ space: 'lc1b', lifecycle: { relearnChanged: true } });
  expect(await say(bot, 'what is the amount due?', [LEASE])).toMatch(/1,200/);
  await bot.forgetSource(LEASE.path);
  expect(await say(bot, 'what is the amount due?', [LEASE])).not.toMatch(/1,200/);
  expect(await say(bot, 'what is the amount due?', [doc(LEASE.path, 'Amount due: $1,300.00', 2)])).toMatch(/1,300/);
});

it('2: a failed delete leaves the forget journalled; the source stays refused and the next turn finishes it', async () => {
  const fail = { on: false };
  const mind = await engine({ fail }, LEASE.path);
  const bot = createMindBot({ space: 'lc2', research: { engine: mind, curriculum: 'chat' } });
  expect(await say(bot, 'what is the amount due?', [LEASE])).toMatch(/1,200/);
  fail.on = true;
  const f = await bot.forgetSource(LEASE.path);
  expect(f.failed).toEqual(['engine']);
  expect(f.files).toBe(true);
  expect(mind.holds(LEASE.path)).toBe(true);
  expect(bot.sources().find(s => s.path === LEASE.path)).toMatchObject({ state: 'forgotten', pending: ['engine'] });
  /* still failing: the turn retries, the document is not learned meanwhile */
  expect(await say(bot, 'what is the amount due?', [LEASE])).not.toMatch(/1,200/);
  expect(bot.status().sources.pending).toBe(1);
  /* the store works again: the next turn finishes the forget */
  fail.on = false;
  expect(await say(bot, 'what is the amount due?', [LEASE])).not.toMatch(/1,200/);
  expect(mind.holds(LEASE.path)).toBe(false);
  expect(bot.sources().find(s => s.path === LEASE.path)?.pending).toBeUndefined();
  expect(bot.status().sources.pending).toBe(0);
});

it('3: one ledger of sources: the engine reads tombstones through it, its own moved in once, and a forgotten source the app studies again does not come back', async () => {
  const mind = await engine({}, 'docs/old.txt', 'docs/kept.txt');
  await mind.forget('docs/old.txt');
  const bot = createMindBot({ space: 'lc3', research: { engine: mind, curriculum: 'chat', conversation: true } });
  await say(bot, '/study what is a quokka?');
  /* the engine's own tombstone moved into the ledger */
  expect(bot.sources().find(s => s.path === 'docs/old.txt')?.state).toBe('forgotten');
  /* a tombstone written only to the ledger is seen by the engine */
  await bot.forgetFolder('docs/gone');
  expect(mind.forgotten('docs/gone/a.txt')).toBe(false);
  await bot.forgetSource('docs/kept.txt');
  expect(mind.forgotten('docs/kept.txt')).toBe(true);
  /* the app studies it again behind MindBot's back (a refresh): retracted on the next research turn */
  const again = createMindBot({ space: 'lc3', research: { engine: mind, curriculum: 'chat', conversation: true, refresh: async () => {
    await mind.replaceSource({ source: 'docs/kept.txt', revision: 'r9', digest: 'b'.repeat(64) }, [{ id: 'f-k9', source: 'docs/kept.txt', revision: 'r9', atom: { relation: 'member', args: ['quokka', 'marsupial'] }, negative: false }]);
  } } });
  await say(again, '/study what is a quokka?');
  expect(mind.holds('docs/kept.txt')).toBe(false);
});

it('4: a changed document has what was learned from its old version taken back from every store', async () => {
  const mind = await engine({}, LEASE.path);
  const bot = createMindBot({ space: 'lc4', research: { engine: mind, curriculum: 'chat' } });
  expect(await say(bot, 'what is the amount due?', [LEASE])).toMatch(/1,200/);
  saveKnow({ at: 1, facts: [{ path: LEASE.path, name: 'lease.txt', where: 'l1', s: 'rent', p: 'is', o: '$1,600' }], defs: {}, names: {}, near: {}, quotes: [], books: [] });
  saveGraph({ at: 1, companies: { acme: { name: 'Acme', docs: [LEASE.path] } }, pays: [], versions: [], life: {} });
  await bot.claim({ atom: { relation: 'member', args: ['quokka', 'marsupial'] }, source: LEASE.path });
  const hash = bot.sources().find(s => s.path === LEASE.path)!.hash;
  /* same date, other words: the content hash notices */
  const changed = doc(LEASE.path, 'Amount due: $1,450.00', 1);
  expect(await say(bot, 'what is the amount due?', [changed])).toMatch(/1,450/);
  expect(bot.sources().find(s => s.path === LEASE.path)!.hash).not.toBe(hash);
  expect(know()!.facts).toEqual([]);
  expect(graph()!.companies).toEqual({});
  expect(mind.holds(LEASE.path)).toBe(false);
  expect(mind.forgotten(LEASE.path)).toBe(false);
  expect(claimSources(localIn('lc4'))).not.toContain(LEASE.path);
  expect(fileItems().map(f => f.o)).toEqual(['$1,450.00']);
});

it('5: removing a folder revokes its knowledge from every store, and new files under it stay out until relearn', async () => {
  const A1 = doc('/f/a/x.txt', 'Amount due: $1,200.00\nA quokka is a marsupial.'), A2 = doc('/f/a/y.txt', 'Deposit: $500.00\nPO (Purchase Order) numbers matter.'), B = doc('/f/b/z.txt', 'Fee: $7.00\nA wombat is a marsupial.');
  const mind = await engine({}, A1.path, B.path);
  const bot = createMindBot({ space: 'lc5', research: { engine: mind, curriculum: 'chat' } });
  const all = [A1, A2, B];
  expect(await say(bot, 'what is the amount due?', all)).toMatch(/1,200/);
  expect(await say(bot, 'what is a quokka?', all)).toMatch(/marsupial/);
  saveKnow({ at: 1, facts: [{ path: A1.path, name: 'x.txt', where: 'l1', s: 'rent', p: 'is', o: '$1' }, { path: B.path, name: 'z.txt', where: 'l1', s: 'fee', p: 'is', o: '$7' }], defs: {}, names: { Acme: { n: 2, files: [A2.path, B.path] } }, near: {}, quotes: [], books: [A2.path] });
  saveGraph({ at: 1, companies: { acme: { name: 'Acme', docs: [A1.path, B.path] } }, pays: [[A1.path, A2.path]], versions: [], life: { [A2.path]: { stage: 'paid', steps: [{ path: A2.path, stage: 'paid' }] } } } as never);
  await learnVocab(all);
  await bot.claim({ atom: { relation: 'member', args: ['quokka', 'marsupial'] }, source: A1.path });
  /* a document taken by the background indexer, waiting for study */
  await bot.index({ list: () => [{ path: '/f/a/w.txt', size: 30, local: true } as IndexEntry], read: async () => 'A koala is a marsupial.', take: () => undefined }, { manual: true });
  expect(bot.status().sources.queued).toBe(1);

  expect(await bot.forgetFolder('/f/a')).toBeGreaterThanOrEqual(2);
  const inA = (ps: Iterable<string>) => [...ps].filter(p => p.startsWith('/f/a/'));
  expect(inA(filePaths())).toEqual([]);
  expect(inA(docIds())).toEqual([]);
  expect(inA(learnedPaths(localIn('lc5')))).toEqual([]);
  expect(inA(know()!.facts.map(f => f.path))).toEqual([]);
  expect(inA(know()!.books)).toEqual([]);
  expect(know()!.names.Acme.files).toEqual([B.path]);
  expect(graph()!.companies.acme.docs).toEqual([B.path]);
  expect(graph()!.pays).toEqual([]);
  expect(graph()!.life).toEqual({});
  expect(inA(vocabSources())).toEqual([]);
  expect(vocab().acronyms.po).toBeUndefined();
  expect(inA(mind.sources())).toEqual([]);
  expect(inA(claimSources(localIn('lc5')))).toEqual([]);
  expect(bot.status().sources.queued).toBe(0);
  expect(bot.sources().filter(s => s.path.startsWith('/f/a/') && s.state === 'live')).toEqual([]);
  /* the other folder is untouched */
  expect(filePaths()).toContain(B.path);
  expect(mind.holds(B.path)).toBe(true);
  /* a new file under the removed folder is refused; the folder added again on purpose is learned */
  const A3 = doc('/f/a/new.txt', 'Total: $42.00');
  expect(await say(bot, 'what is the total?', [A3, B])).not.toMatch(/42/);
  expect(await bot.relearn('/f/a')).toBeGreaterThan(0);
  expect(await say(bot, 'what is the total?', [A3, B])).toMatch(/42/);
});

it('6: forgetting one document takes out only the words it alone taught', async () => {
  const filler = (w: string) => Array.from({ length: 12 }, (_, i) => `${w} item${i} note${i % 5} ledger`).join(' ');
  const A = doc('/v/a.txt', `Send the PO (Purchase Order) today.\n${filler('quartz granite')}\nTEC (Technical Escalation Centre) handles it.`);
  const B = doc('/v/b.txt', `TEC (Technical Escalation Centre) again.\n${filler('marble basalt')}`);
  setSpace('lc6');
  await learnVocab([A, B]);
  expect(vocab().acronyms.po).toBe('purchase order');
  expect(vocab().acronyms.tec).toBe('technical escalation centre');
  expect(taughtBy('po')).toEqual([A.path]);
  expect(taughtBy('tec')).toEqual([A.path, B.path]);
  const bot = createMindBot({ space: 'lc6' });
  const f = await bot.forgetSource(A.path);
  expect(f.vocab).toBe(true);
  expect(vocab().acronyms.po).toBeUndefined();
  expect(vocab().acronyms.tec).toBe('technical escalation centre');
  expect(taughtBy('tec')).toEqual([B.path]);
  /* words only A used are gone from the neighbours; words B taught too stay */
  const words = Object.keys(vocab().near);
  expect(words.some(w => w.startsWith('quartz') || w.startsWith('granit'))).toBe(false);
  expect(Object.values(vocab().near).flat().some(([w]) => w.startsWith('quartz'))).toBe(false);
});

it('7: what the background indexer reads is learned by scholar in a study pass, never in the index pass', async () => {
  const bot = createMindBot({ space: 'lc7' });
  const entries: IndexEntry[] = [{ path: '/g/zoo.txt', size: 40, local: true, modified: 5 }];
  const report = await bot.index({ list: () => entries, read: async () => 'Kanata is located in Ottawa.\n\nOttawa is in Ontario.', take: () => undefined }, { manual: true });
  expect(report.status).toBe('done');
  expect(bot.status().sources.queued).toBe(1);
  expect(learnedPaths(localIn('lc7'))).toEqual([]);
  await bot.study({ slices: 1 });
  expect(bot.status().sources.queued).toBe(0);
  expect(learnedPaths(localIn('lc7'))).toEqual(['/g/zoo.txt']);
  /* a turn given the same document answers from what was learned */
  const zoo: Doc = { path: '/g/zoo.txt', name: 'zoo.txt', modified: 5, units: [{ where: 'Part 1', text: 'Kanata is located in Ottawa.' }, { where: 'Part 2', text: 'Ottawa is in Ontario.' }] };
  expect(await say(bot, 'is kanata in ontario?', [zoo])).toMatch(/worked out/);
  /* forgetting it forgets what the study pass kept */
  await bot.forgetSource('/g/zoo.txt');
  expect(learnedPaths(localIn('lc7'))).toEqual([]);
});

it('8: an answer from a document read only in part says how much was read; sources() says it too', async () => {
  const big = doc('/d/big.txt', 'Kanata is located in Ottawa.\nOttawa is in Ontario.\n' + Array.from({ length: 12000 }, (_, i) => `Line ${i} of padding text for the cap.`).join('\n'));
  const total = big.units.reduce((n, u) => n + u.text.length, 0);
  const bot = createMindBot({ space: 'lc8' });
  const text = await say(bot, 'is kanata in ontario?', [big]);
  expect(text).toMatch(/worked out/);
  expect(text).toContain(`I read only the first 262,144 of ${total.toLocaleString('en-US')} characters of big.txt`);
  expect(bot.sources().find(s => s.path === big.path)?.read).toEqual({ n: 262144, m: total, unit: 'characters' });
  expect(bot.status().sources.cut).toBe(1);
  /* a file too big to open in the background is recorded as not read */
  await bot.index({ list: () => [{ path: '/d/huge.bin', size: 9 * 1048576, local: true } as IndexEntry], read: async () => '', take: () => undefined }, { manual: true });
  expect(bot.sources().find(s => s.path === '/d/huge.bin')?.read).toEqual({ n: 0, m: 9 * 1048576, unit: 'bytes' });
});

it('9: a research engine that fails to start is recorded, warned once, shown in status and said in the chat', async () => {
  localStorage.setItem('lc9.research.v2', '{"broken":true}');
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  const bot = createMindBot({ space: 'lc9', research: { curriculum: 'chat', conversation: true } });
  expect(bot.status().advanced).toEqual({ configured: true, on: null });
  const r = await say(bot, '/study is a quokka a marsupial?');
  expect(r).toMatch(/advanced part .*is off: it could not start \(Invalid research memory record\)/);
  await say(bot, 'what is a zorblax?');
  expect(bot.status().advanced).toMatchObject({ configured: true, on: false, error: 'Invalid research memory record' });
  expect(warn.mock.calls.filter(c => String(c[0]).includes('advanced part')).length).toBe(1);
  expect(await say(bot, 'is the advanced part on?')).toMatch(/is off: it could not start/);
  /* an app without the advanced part says so */
  expect(await say(createMindBot({ space: 'lc9b' }), 'is the advanced part on?')).toMatch(/not turned on in this app/);
  warn.mockRestore();
});
