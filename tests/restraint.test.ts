/* MindBot knows its place: indexing is gentle, rare, never reads cloud placeholders and never throws into the host. */
import { it, expect, vi, afterEach } from 'vitest';
import { mkdtempSync, writeFileSync, truncateSync, symlinkSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Indexer, isPlaceholderName, DEFAULT_INDEX_POLICY, type IndexEntry, type IndexJob, type IndexerOptions } from '../src/developmental/restraint';
import { statIsLocal, walkGranted, nodeIndexJob } from '../src/developmental/node-files';
import { createMindBot } from '../src/index';

const DAY = 86400000;
const T0 = Date.UTC(2026, 11, 11, 9);
let n = 0;
const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });

/** An indexer with its own store, a fake clock and no real resting. */
function make(o: Partial<IndexerOptions> & { at?: { t: number } } = {}) {
  const kept = new Map<string, string>(), at = o.at ?? { t: T0 };
  const ix = new Indexer({
    namespace: 'test' + n++, now: () => at.t, rest: async () => undefined, heapBytes: () => 0,
    store: { getItem: k => kept.get(k) ?? null, setItem: (k, v) => { kept.set(k, v); }, removeItem: k => { kept.delete(k); } },
    ...o,
  });
  return { ix, at, kept };
}
const files = (k: number, extra: Partial<IndexEntry> = {}): IndexEntry[] =>
  Array.from({ length: k }, (_, i) => ({ path: `/g/f${i}.txt`, size: 10, local: true, ...extra }));
function job(entries: IndexEntry[], take: (e: IndexEntry) => void = () => undefined) {
  const read = vi.fn(async (_e: IndexEntry) => '0123456789');
  const took: string[] = [];
  const j: IndexJob = { list: () => entries, read, take: e => { took.push(e.path); take(e); } };
  return { j, read, took };
}

it('defaults: 7 days between full indexes, small caps, small memory and CPU share', () => {
  expect(DEFAULT_INDEX_POLICY.cooldownDays).toBe(7);
  expect(DEFAULT_INDEX_POLICY.maxHeapGrowthMB).toBeLessThanOrEqual(64);
  expect(DEFAULT_INDEX_POLICY.maxDutyCycle).toBeGreaterThanOrEqual(0.1);
  expect(DEFAULT_INDEX_POLICY.maxDutyCycle).toBeLessThanOrEqual(0.2);
});

it('background indexing is off unless the host turns it on; a manual pass still runs', async () => {
  const { ix } = make();
  const { j, read } = job(files(3));
  expect((await ix.run(j)).status).toBe('off');
  expect(read).not.toHaveBeenCalled();
  const r = await ix.run(j, { manual: true });
  expect(r.status).toBe('done');
  expect(r.files).toBe(3);
});

it('after a full index, a second pass within 7 days only reports the cooldown; a manual re-index overrides it', async () => {
  const { ix, at } = make({ background: () => true });
  const first = job(files(3));
  expect((await ix.run(first.j)).status).toBe('done');
  at.t = T0 + 6 * DAY;
  const second = job(files(5));
  const r = await ix.run(second.j);
  expect(r.status).toBe('cooling');
  expect(r.message).toBe('Cooling down until 2026-12-18.');
  expect(r.until).toBe(T0 + 7 * DAY);
  expect(second.read).not.toHaveBeenCalled();
  expect(ix.info().until).toBe(T0 + 7 * DAY);
  /* manual: the only override */
  const manual = await ix.run(second.j, { manual: true });
  expect(manual.status).toBe('done');
  expect(manual.files).toBe(5);
  /* and the cooldown starts again from the manual pass */
  at.t = T0 + 12 * DAY;
  expect((await ix.run(second.j)).status).toBe('cooling');
  at.t = T0 + 13 * DAY + 1;
  expect((await ix.run(second.j)).status).toBe('done');
});

it('placeholders are skipped without being read: .icloud names, remote entries, unsure entries, host says remote', async () => {
  const { ix } = make({ isLocal: p => (p.includes('share') ? false : undefined) });
  const entries: IndexEntry[] = [
    { path: '/g/.report.pdf.icloud', size: 0, local: true },
    { path: '/g/cloud.docx', size: 5000, remote: true },
    { path: '/g/maybe.txt', size: 50 },
    { path: '/g/share/notes.txt', size: 50, local: true },
    { path: '/g/ok.txt', size: 50, local: true },
  ];
  const { j, read } = job(entries);
  const r = await ix.run(j, { manual: true });
  expect(r.files).toBe(1);
  expect(read).toHaveBeenCalledTimes(1);
  expect(read.mock.calls[0][0].path).toBe('/g/ok.txt');
  expect(Object.fromEntries(r.skipped.map(s => [s.path, s.reason]))).toEqual({
    '/g/.report.pdf.icloud': 'placeholder', '/g/cloud.docx': 'remote', '/g/maybe.txt': 'unsure', '/g/share/notes.txt': 'host-remote',
  });
  expect(isPlaceholderName('C:\\Users\\a\\.Budget.xlsx.icloud')).toBe(true);
  expect(isPlaceholderName('/home/a/budget.xlsx')).toBe(false);
});

it('a file with size but no blocks is not local, judged from metadata alone', () => {
  const s = (size: number, blocks: number | undefined, file = true, link = false) => ({ size, blocks, isFile: () => file, isSymbolicLink: () => link });
  expect(statIsLocal(s(4096, 0))).toBe(false);
  expect(statIsLocal(s(4096, 8))).toBe(true);
  expect(statIsLocal(s(0, 0))).toBe(true);
  expect(statIsLocal(s(4096, undefined))).toBeUndefined();
  expect(statIsLocal(s(10, 8, true, true))).toBe(false);
});

it('on disk: a sparse (placeholder-like) file and a link out of the folder are never read', async () => {
  const root = mkdtempSync(join(tmpdir(), 'restraint-')), outside = mkdtempSync(join(tmpdir(), 'outside-'));
  dirs.push(root, outside);
  writeFileSync(join(root, 'real.txt'), 'the rent is $1,600');
  writeFileSync(join(root, 'hollow.pdf'), '');
  truncateSync(join(root, 'hollow.pdf'), 200000);
  writeFileSync(join(root, '.photo.jpg.icloud'), 'stub');
  writeFileSync(join(outside, 'secret.txt'), 'not granted');
  symlinkSync(join(outside, 'secret.txt'), join(root, 'link.txt'));
  symlinkSync(outside, join(root, 'linkdir'));
  mkdirSync(join(root, 'sub'));
  writeFileSync(join(root, 'sub', 'b.txt'), 'deposit $800');

  const listed: IndexEntry[] = [];
  for await (const e of walkGranted([root])) listed.push(e);
  expect(listed.map(e => e.path).some(p => p.includes('secret'))).toBe(false);

  const took: string[] = [];
  const inner = nodeIndexJob([root], e => { took.push(e.path); });
  const read = vi.fn(inner.read);
  const { ix } = make();
  const r = await ix.run({ ...inner, read }, { manual: true });
  expect(r.status).toBe('done');
  const readPaths = read.mock.calls.map(c => c[0].path);
  expect(readPaths.sort()).toEqual([join(root, 'real.txt'), join(root, 'sub', 'b.txt')]);
  expect(took).toHaveLength(2);
  const why = Object.fromEntries(r.skipped.map(s => [s.path.slice(root.length + 1), s.reason]));
  expect(why['hollow.pdf']).toBe('not-local');
  expect(why['.photo.jpg.icloud']).toBe('placeholder');
  expect(why['link.txt']).toBe('symlink');
  expect(why['linkdir']).toBe('symlink');
});

it('a pass stops at its file cap and the next resumes from the saved cursor', async () => {
  const { ix } = make({ background: () => true, policy: { maxFilesPerPass: 2 } });
  const all = files(5);
  const { j, took } = job(all);
  const a = await ix.run(j, { manual: true });
  expect([a.status, a.stoppedBy, a.files]).toEqual(['partial', 'files', 2]);
  expect(ix.info().inPass).toBe(true);
  /* a pass under way is not a full index: no cooldown yet */
  const b = await ix.run(j);
  expect([b.status, b.files]).toEqual(['partial', 2]);
  const c = await ix.run(j);
  expect([c.status, c.files]).toEqual(['done', 1]);
  expect(took).toEqual(all.map(e => e.path));
});

it('bytes per pass and files per day are capped', async () => {
  const { ix, at } = make({ background: () => true, policy: { maxBytesPerPass: 25, maxFilesPerDay: 3 } });
  const { j } = job(files(6));
  const a = await ix.run(j, { manual: true });
  expect([a.stoppedBy, a.files]).toEqual(['bytes', 2]);
  const b = await ix.run(j);
  expect([b.stoppedBy, b.files]).toEqual(['day-files', 1]);
  expect((await ix.run(j)).status).toBe('daily-cap');
  at.t += DAY;
  expect((await ix.run(j)).files).toBe(2);
});

it('a busy host pauses work: nothing starts, and a pass under way stops and resumes later', async () => {
  let busy = true;
  const { ix } = make({ background: () => true, busy: () => busy });
  const { j, read, took } = job(files(4), e => { if (e.path.endsWith('f1.txt')) busy = true; });
  expect((await ix.run(j, { manual: true })).status).toBe('busy');
  expect(read).not.toHaveBeenCalled();
  busy = false;
  const r = await ix.run(j);
  expect([r.status, r.stoppedBy, r.files]).toEqual(['partial', 'busy', 2]);
  busy = false;
  expect((await ix.run(j)).status).toBe('done');
  expect(took).toEqual(files(4).map(e => e.path));
  /* a busy hook that throws counts as busy, and nothing escapes */
  const thrower = make({ background: () => true, busy: () => { throw new Error('hook broke'); } });
  expect((await thrower.ix.run(job(files(1)).j, { manual: true })).status).toBe('busy');
});

it('a thrown error inside indexing never escapes: it is recorded and indexing pauses', async () => {
  const { ix } = make({ background: () => true });
  const { j, took } = job(files(4), e => { if (e.path.endsWith('f1.txt')) throw new Error('bad file'); });
  const r = await ix.run(j, { manual: true });
  expect(r.status).toBe('paused');
  expect(r.detail).toMatch(/bad file/);
  expect(ix.info().paused).toMatch(/bad file/);
  expect((await ix.run(j)).status).toBe('paused');
  /* a manual re-index (or resume) goes on past the bad file */
  const again = await ix.run(j, { manual: true });
  expect(again.status).toBe('done');
  expect(took).toEqual(['/g/f0.txt', '/g/f1.txt', '/g/f2.txt', '/g/f3.txt']);

  const lister = make();
  const broken: IndexJob = { list: () => { throw new Error('drive gone'); }, read: async () => '', take: () => undefined };
  await expect(lister.ix.run(broken, { manual: true })).resolves.toMatchObject({ status: 'paused' });
  const reader = make();
  const badRead: IndexJob = { list: () => files(1), read: async () => { throw new Error('locked'); }, take: () => undefined };
  await expect(reader.ix.run(badRead, { manual: true })).resolves.toMatchObject({ status: 'paused', stoppedBy: 'error' });
});

it('the memory ceiling stops a pass, and it resumes later', async () => {
  let heap = 100 * 1048576;
  const { ix } = make({ heapBytes: () => heap });
  const { j } = job(files(5), () => { heap += 40 * 1048576; });
  const r = await ix.run(j, { manual: true });
  expect([r.status, r.stoppedBy, r.files]).toEqual(['partial', 'memory', 2]);
  heap = 100 * 1048576;
  const { j: j2 } = job(files(5));
  expect((await ix.run(j2, { manual: true })).files).toBe(3);
});

it('work runs in slices and rests between them, keeping to the duty cycle', async () => {
  let clock = 0;
  const rests: number[] = [];
  const { ix } = make({
    clock: () => clock, rest: async ms => { rests.push(ms); clock += ms; },
    policy: { sliceMs: 20, maxDutyCycle: 0.15 },
  });
  const { j } = job(files(30), () => { clock += 5; });
  const r = await ix.run(j, { manual: true });
  expect(r.status).toBe('done');
  expect(rests.length).toBeGreaterThan(5);
  expect(r.workMs / (r.workMs + r.restMs)).toBeLessThanOrEqual(0.151);
});

it('the device budget (mayStudy) holds indexing back', async () => {
  const { ix } = make({ sample: () => ({ freeMemoryMB: 100 }) });
  const r = await ix.run(job(files(2)).j, { manual: true });
  expect([r.status, r.stoppedBy, r.detail]).toEqual(['busy', 'device', 'memory']);
});

it('createMindBot: off by default, steps back while the host is busy, reports the cooldown after a full index', async () => {
  let busy = false;
  const host = { busy: () => busy, backgroundIndexing: false };
  const bot = createMindBot({ host, space: 'restraint-bot-' + n++ });
  const { j, read } = job(files(2));
  expect((await bot.index(j)).status).toBe('off');
  busy = true;
  expect((await bot.index(j, { manual: true })).status).toBe('busy');
  busy = false;
  expect((await bot.index(j, { manual: true })).status).toBe('done');
  host.backgroundIndexing = true;
  const r = await bot.index(j);
  expect(r.status).toBe('cooling');
  expect(r.message).toMatch(/^Cooling down until \d{4}-\d{2}-\d{2}\.$/);
  expect(read).toHaveBeenCalledTimes(2);
  expect(bot.indexing().lastFull).not.toBeNull();
  /* a host hook that throws never breaks the app */
  const bad = createMindBot({ host: { busy: () => { throw new Error('x'); } }, space: 'restraint-bad-' + n++ });
  await expect(bad.index(j, { manual: true })).resolves.toMatchObject({ status: 'busy' });
});
