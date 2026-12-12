// @vitest-environment happy-dom
/* Folders the way Topogram Ask keeps them: Downloads, Documents and Desktop are read last and cut first when space runs
   out; a look every 4 h reads only files that changed; "forget Downloads" lets one folder go by its name. */
import { it, expect, beforeEach } from 'vitest';
import { FolderIndex, memoryPages, isLowFolder } from '../src/folder-index';
import { Indexer, type IndexEntry, type IndexJob } from '../src/developmental/restraint';
import { folderNamed } from '../src/forget';
import { createMindBot } from '../src/index';
import { setSpace } from '../src/space';
import type { Doc } from '../src/find';

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); setSpace('mindbot'); });
const T0 = Date.UTC(2026, 11, 11, 9);
const doc = (path: string, text: string, modified: number): Doc => ({ path, name: path.split('/').pop()!, modified, units: [{ where: 'line 1', text }] });

it('Downloads, Documents and Desktop are the low-priority folders', () => {
  expect(isLowFolder('C:\\Users\\a\\Downloads\\x.txt')).toBe(true);
  expect(isLowFolder('/home/a/Desktop/x.txt')).toBe(true);
  expect(isLowFolder('/home/a/work/x.txt')).toBe(false);
  expect(isLowFolder('/home/a/work/Downloadsy/x.txt')).toBe(false);
});

it('over its space, the folder index cuts low-priority folders first, then the oldest, and does not read them again', async () => {
  const ix = new FolderIndex(memoryPages(), { maxWords: 30 });
  const words = 'alpha beta gamma delta epsilon zeta eta theta iota kappa';
  await ix.add(doc('/h/work/old.txt', words, 1));
  await ix.add(doc('/h/Downloads/new.txt', words, 9));
  await ix.add(doc('/h/work/mid.txt', words, 5));
  await ix.add(doc('/h/work/newest.txt', words, 10));
  const kept = await ix.list();
  expect(kept).not.toContain('/h/Downloads/new.txt');
  expect(kept).not.toContain('/h/work/old.txt');
  expect(kept).toContain('/h/work/newest.txt');
  expect((await ix.cut()).sort()).toEqual(['/h/Downloads/new.txt', '/h/work/old.txt']);
  expect(await ix.same('/h/Downloads/new.txt', 9)).toBe(true);
  expect(await ix.same('/h/Downloads/new.txt', 11)).toBe(false);
  expect(await ix.same('/h/work/newest.txt', 10)).toBe(true);
});

function indexer(at: { t: number }) {
  const kept = new Map<string, string>();
  return new Indexer({
    namespace: 'fp' + Math.random(), now: () => at.t, rest: async () => undefined, heapBytes: () => 0, lastInput: () => undefined, background: () => true,
    store: { getItem: k => kept.get(k) ?? null, setItem: (k, v) => { kept.set(k, v); }, removeItem: k => { kept.delete(k); } },
  });
}

it('low-priority folders are read after every other', async () => {
  const at = { t: T0 }, ix = indexer(at), took: string[] = [];
  const entries: IndexEntry[] = ['/h/Downloads/a.txt', '/h/b.txt', '/h/Desktop/c.txt', '/h/z.txt'].map(path => ({ path, size: 3, local: true }));
  await ix.run({ list: () => entries, read: async () => 'abc', take: e => { took.push(e.path); } }, { manual: true });
  expect(took).toEqual(['/h/b.txt', '/h/z.txt', '/h/Desktop/c.txt', '/h/Downloads/a.txt']);
});

it('with a way to tell unchanged files, it looks again after 4 h and reads only what changed', async () => {
  const at = { t: T0 }, ix = indexer(at), seen = new Map<string, number>(), read: string[] = [];
  const entries: IndexEntry[] = [{ path: '/h/a.txt', size: 3, modified: 1, local: true }, { path: '/h/b.txt', size: 3, modified: 1, local: true }];
  const j: IndexJob = {
    list: () => entries, read: async e => { read.push(e.path); return 'abc'; }, take: e => { seen.set(e.path, e.modified!); },
    unchanged: e => seen.get(e.path) === e.modified,
  };
  await ix.run(j, { manual: true });
  expect(read).toEqual(['/h/a.txt', '/h/b.txt']);
  entries[1] = { ...entries[1], modified: 2 };
  at.t = T0 + 3 * 3600000;
  expect((await ix.run(j)).status).toBe('cooling');
  at.t = T0 + 4 * 3600000 + 1;
  read.length = 0;
  const r = await ix.run(j);
  expect(r.status).toBe('done');
  expect(read).toEqual(['/h/b.txt']);
  expect(r.same).toBe(1);
});

it('"forget Downloads" names one folder; other forgets are left alone', () => {
  const folders = ['C:\\Users\\a\\Downloads', 'C:\\Users\\a\\Documents\\Work', 'D:\\Work'];
  expect(folderNamed('forget Downloads', folders)).toEqual({ folder: 'C:\\Users\\a\\Downloads' });
  expect(folderNamed('please stop reading my downloads folder.', folders)).toEqual({ folder: 'C:\\Users\\a\\Downloads' });
  expect(folderNamed('forget Work', folders)).toEqual({ which: ['C:\\Users\\a\\Documents\\Work', 'D:\\Work'] });
  expect(folderNamed('forget that my city is Ottawa', folders)).toBeNull();
});

it('in a conversation, the app lets the folder go and MindBot forgets what it read from it', async () => {
  const dropped: string[] = [];
  const folder = new FolderIndex(memoryPages());
  const bot = createMindBot({ space: 'fp-chat', folder, autoStudy: false, host: { dropFolder: f => { dropped.push(f); } } });
  await folder.add(doc('/h/Downloads/lease.txt', 'Amount due: $1,200.00', 1));
  const src = { docs: async () => [], attached: [], model: false, folders: () => ['/h/Downloads', '/h/Work'] } as never;
  const r = await bot.respond('forget Downloads', src) as { text: string };
  expect(r.text).toMatch(/stopped reading \/h\/Downloads/);
  expect(dropped).toEqual(['/h/Downloads']);
  expect(await folder.list()).toEqual([]);
});
