// @vitest-environment happy-dom
/* Indexing keeps its last full index and cursor through space.ts, under the MindBot's own namespace. */
import { it, expect, beforeEach } from 'vitest';
import { Indexer, type IndexEntry, type IndexJob } from '../src/developmental/restraint';
import { setSpace } from '../src/space';
import { createMindBot } from '../src/index';

beforeEach(() => { localStorage.clear(); });
const entries: IndexEntry[] = Array.from({ length: 3 }, (_, i) => ({ path: `/g/f${i}.txt`, size: 4, local: true }));
const job: IndexJob = { list: () => entries, read: async () => 'text', take: () => undefined };

it('state is kept under the namespace, survives a new indexer, and another namespace is not touched', async () => {
  const quiet = { rest: async () => undefined, heapBytes: () => 0 };
  const a = new Indexer({ namespace: 'appa', policy: { maxFilesPerPass: 2 }, ...quiet });
  expect((await a.run(job, { manual: true })).status).toBe('partial');
  const kept = JSON.parse(localStorage.getItem('appa.index.state')!);
  expect(kept.cursor).toBe('/g/f1.txt');
  /* another MindBot sets its namespace in between: the state stays where it was */
  setSpace('appb');
  const again = new Indexer({ namespace: 'appa', policy: { maxFilesPerPass: 2 }, background: () => true, ...quiet });
  const r = await again.run(job);
  expect([r.status, r.files]).toEqual(['done', 1]);
  expect(JSON.parse(localStorage.getItem('appa.index.state')!).lastFull).toBeTypeOf('number');
  expect(localStorage.getItem('appb.index.state')).toBeNull();
  expect((await again.run(job)).status).toBe('cooling');
});

it('forget lets go of the index state too', async () => {
  const bot = createMindBot({ space: 'appc' });
  expect((await bot.index(job, { manual: true })).status).toBe('done');
  expect(localStorage.getItem('appc.index.state')).not.toBeNull();
  await bot.forget();
  expect(localStorage.getItem('appc.index.state')).toBeNull();
  expect(bot.indexing().lastFull).toBeNull();
});
