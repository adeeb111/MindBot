/* Indexing never freezes the app (from Topogram Ask): a stuck read is given up, binary and minified files are passed
   over, it waits while the person clicks or types, and it keeps to a reading speed. */
import { it, expect } from 'vitest';
import { unreadable } from '../src/developmental/index-pass';
import { Indexer, DEFAULT_INDEX_POLICY, type IndexEntry, type IndexJob, type IndexerOptions } from '../src/developmental/restraint';

const T0 = Date.UTC(2026, 11, 11, 9);
let n = 0;
function make(o: Partial<IndexerOptions> = {}) {
  const kept = new Map<string, string>();
  const rests: number[] = [];
  const ix = new Indexer({
    namespace: 'pace' + n++, now: () => T0, rest: async ms => { rests.push(ms); }, heapBytes: () => 0, lastInput: () => undefined,
    store: { getItem: k => kept.get(k) ?? null, setItem: (k, v) => { kept.set(k, v); }, removeItem: k => { kept.delete(k); } },
    ...o,
  });
  return { ix, rests };
}
const entry = (path: string): IndexEntry => ({ path, size: 10, local: true });

it('a read that never ends is given up after the timeout, and the pass goes on', async () => {
  const { ix } = make({ policy: { readTimeoutMs: 30 } });
  const took: string[] = [];
  const j: IndexJob = {
    list: () => [entry('/g/a.txt'), entry('/g/b.txt')],
    read: e => e.path.endsWith('a.txt') ? new Promise(() => undefined) : Promise.resolve('fine words'),
    take: e => { took.push(e.path); },
  };
  const r = await ix.run(j, { manual: true });
  expect(r.status).toBe('done');
  expect(r.skipped).toEqual([{ path: '/g/a.txt', reason: 'timeout' }]);
  expect(took).toEqual(['/g/b.txt']);
});

it('binary and minified files are passed over; PDFs are left to the host reader', async () => {
  const { ix } = make();
  const took: string[] = [];
  const contents: Record<string, string | Uint8Array> = {
    '/g/a.txt': 'plain words\non lines',
    '/g/b.txt': 'MZ\u0000\u0000binary',
    '/g/c.js': 'x'.repeat(DEFAULT_INDEX_POLICY.maxLineChars + 1),
    '/g/d.log': new Uint8Array([104, 105, 0, 1, 2]),
    '/g/e.pdf': new Uint8Array([37, 80, 68, 70, 0, 1]),
  };
  const j: IndexJob = { list: () => Object.keys(contents).map(entry), read: async e => contents[e.path], take: e => { took.push(e.path); } };
  const r = await ix.run(j, { manual: true });
  expect(took).toEqual(['/g/a.txt', '/g/e.pdf']);
  expect(r.skipped.map(s => s.reason)).toEqual(['binary', 'minified', 'binary']);
});

it('it waits while the person is clicking or typing', async () => {
  const { ix } = make({ lastInput: () => T0 - 500 });
  const j: IndexJob = { list: () => [entry('/g/a.txt')], read: async () => 'words', take: () => undefined };
  const r = await ix.run(j, { manual: true });
  expect(r.status).toBe('partial');
  expect(r.stoppedBy).toBe('input');
  expect(r.files).toBe(0);
});

it('it rests after a file to keep to the reading speed', async () => {
  const { ix, rests } = make({ policy: { maxBytesPerSecond: 1000 } });
  const j: IndexJob = { list: () => [entry('/g/a.txt')], read: async () => 'w'.repeat(2000), take: () => undefined };
  await ix.run(j, { manual: true });
  expect(Math.max(...rests)).toBeGreaterThanOrEqual(1900);
});

it('the checks look at little: unreadable is null for ordinary text', () => {
  expect(unreadable('/g/x.md', '# Title\n\nSome words.', 5000)).toBeNull();
  expect(unreadable('/g/x.docx', new Uint8Array([0, 0, 0]), 5000)).toBeNull();
});
