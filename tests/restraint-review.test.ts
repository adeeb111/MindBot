/* Restraint, second look: caps that hold when the listing gives no sizes, files that are never opened use no cap,
   damaged state never lifts a cap or the wait, and the Node reader stays inside the granted folders. */
import { it, expect, afterEach } from 'vitest';
import { mkdtempSync, writeFileSync, mkdirSync, rmSync, symlinkSync, renameSync, appendFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Indexer, type IndexEntry, type IndexJob, type IndexerOptions } from '../src/developmental/restraint';
import { readLocal, walkGranted } from '../src/developmental/node-files';

const DAY = 86400000;
const T0 = Date.UTC(2026, 11, 11, 9);
let n = 0;
const dirs: string[] = [];
afterEach(() => { for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true }); });

function make(o: Partial<IndexerOptions> & { kept?: Map<string, string> } = {}) {
  const kept = o.kept ?? new Map<string, string>();
  const ix = new Indexer({
    namespace: 'review' + n++, now: () => T0, rest: async () => undefined, heapBytes: () => 0,
    store: { getItem: k => kept.get(k) ?? null, setItem: (k, v) => { kept.set(k, v); }, removeItem: k => { kept.delete(k); } },
    ...o,
  });
  return { ix, kept };
}
const job = (entries: IndexEntry[], content = 'x'.repeat(100)): IndexJob & { took: string[] } => {
  const took: string[] = [];
  return { took, list: () => entries, read: async () => content, take: e => { took.push(e.path); } };
};

it('the byte caps hold when the listing gives no sizes', async () => {
  const { ix } = make({ policy: { maxBytesPerPass: 250 } });
  const j = job(Array.from({ length: 10 }, (_, i) => ({ path: `/g/f${i}`, local: true })));
  const r = await ix.run(j, { manual: true });
  expect(r.status).toBe('partial');
  expect(r.stoppedBy).toBe('bytes');
  expect(r.files).toBe(3);
  const { ix: day } = make({ policy: { maxBytesPerDay: 150 } });
  const d = await day.run(job(Array.from({ length: 10 }, (_, i) => ({ path: `/g/f${i}`, local: true }))), { manual: true });
  expect([d.stoppedBy, d.files]).toEqual(['day-bytes', 2]);
});

it('files that are never opened use no cap and do not stop the pass', async () => {
  const { ix } = make({ policy: { maxBytesPerPass: 150 } });
  const entries: IndexEntry[] = [
    { path: '/g/a', size: 100, local: true },
    { path: '/g/b-cloud', size: 1e9, remote: true },
    { path: '/g/c.icloud', size: 1e9, local: false },
  ];
  const j = job(entries);
  const r = await ix.run(j, { manual: true });
  expect(r.status).toBe('done');
  expect(j.took).toEqual(['/g/a']);
  expect(r.skipped.map(s => s.reason)).toEqual(['remote', 'placeholder']);
});

it('damaged kept state never lifts a cap', async () => {
  const kept = new Map([['index.state', JSON.stringify({ v: 1, day: new Date(T0).toISOString().slice(0, 10), dayFiles: 'lots', dayBytes: {}, cursor: 7, inPass: 'yes', lastFull: null, paused: null })]]);
  const { ix } = make({ kept, policy: { maxFilesPerDay: 3 } });
  const j = job(Array.from({ length: 10 }, (_, i) => ({ path: `/g/f${i}`, size: 1, local: true })));
  const r = await ix.run(j, { manual: true });
  expect(r.files).toBe(3);
  expect(r.stoppedBy).toBe('day-files');
  expect(ix.info().today.files).toBe(3);
});

it('a full index dated in the future waits no longer than the cooldown', async () => {
  const kept = new Map([['index.state', JSON.stringify({ v: 1, day: '2026-12-11', dayFiles: 0, dayBytes: 0, cursor: null, inPass: false, lastFull: T0 + 365 * DAY, paused: null })]]);
  const { ix } = make({ kept, background: () => true });
  const r = await ix.run(job([{ path: '/g/a', size: 1, local: true }]));
  expect(r.status).toBe('cooling');
  expect(r.until).toBe(T0 + 7 * DAY);
});

it('the Node reader refuses a folder swapped for a link since the listing, and a file that grew', async () => {
  const root = mkdtempSync(join(tmpdir(), 'mb-r2-')), away = mkdtempSync(join(tmpdir(), 'mb-r2-away-'));
  dirs.push(root, away);
  mkdirSync(join(root, 'sub'));
  writeFileSync(join(root, 'sub', 'a.txt'), 'inside');
  writeFileSync(join(away, 'a.txt'), 'secret outside');
  expect(new TextDecoder().decode(await readLocal(join(root, 'sub', 'a.txt'), { roots: [root], maxBytes: 1000 }))).toBe('inside');
  renameSync(join(root, 'sub'), join(root, 'old'));
  symlinkSync(away, join(root, 'sub'));
  await expect(readLocal(join(root, 'sub', 'a.txt'), { roots: [root], maxBytes: 1000 })).rejects.toThrow(/outside/);
  /* a file that grows between the check and the read is not read past what was checked */
  const p = join(root, 'old', 'a.txt');
  let grown = false;
  const stat = async () => { const s = { size: 6, blocks: 8, isFile: () => true, isSymbolicLink: () => false }; if (!grown) { appendFileSync(p, 'x'.repeat(5000)); grown = true; } return s; };
  await expect(readLocal(p, { roots: [root], maxBytes: 1000, stat })).rejects.toThrow(/too big|changed/);
});

it('a folder granted twice is listed once', async () => {
  const root = mkdtempSync(join(tmpdir(), 'mb-r2-'));
  dirs.push(root);
  writeFileSync(join(root, 'a.txt'), 'a');
  const seen: string[] = [];
  for await (const e of walkGranted([root, root + '/', join(root, '.')])) seen.push(e.path);
  expect(seen.length).toBe(1);
});
