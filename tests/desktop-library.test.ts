// The desktop app's library (desktop/ui/library.ts) with MindBot's indexer: read once, then only what is new or
// changed; cloud-only files never read; removed files and folders forgotten; the cap holds; answers come from it.
import { describe, expect, it } from 'vitest';
import { Library, memoryShelf, unitsOf, type Listed } from '../desktop/ui/library';
import { createMindBot } from '../src/index';
import { Indexer } from '../src/developmental/restraint';

type Disk = Map<string, { text: string; modified: number; local?: boolean }>;
function app(disk: Disk) {
  const reads: string[] = [];
  const invoke = async <T>(command: string, args?: Record<string, unknown>): Promise<T> => {
    if (command === 'list_files') {
      return [...disk].map(([path, f]): Listed => ({ path, root: path.split('/').slice(0, 2).join('/'), size: f.text.length, modified: f.modified,
        local: f.local !== false, why: f.local === false ? 'placeholder' : null })) as T;
    }
    if (command === 'read_file') {
      const path = String(args?.path);
      reads.push(path);
      const f = disk.get(path);
      if (!f || f.local === false) throw new Error('not on this device');
      return f.text as T;
    }
    throw new Error(command);
  };
  return { invoke, reads };
}
/* a store for the indexer's own state, in memory */
function stateStore() { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, removeItem: (k: string) => { m.delete(k); } }; }

describe('desktop library', () => {
  it('reads once, then only new or changed files, and never a cloud-only one', async () => {
    const disk: Disk = new Map([
      ['/notes/rent.md', { text: '# Flat\n\nThe rent is 1450 dollars a month.', modified: 1 }],
      ['/notes/trip.txt', { text: 'The bus to New York leaves at 9.', modified: 1 }],
      ['/notes/far.txt', { text: 'cloud only', modified: 1, local: false }],
    ]);
    const { invoke, reads } = app(disk);
    const lib = new Library(memoryShelf(), invoke);
    const ix = new Indexer({ namespace: 'desktop-a', store: stateStore(), rest: async () => {} });
    let report = await ix.run(lib.job(), { manual: true });
    await lib.afterPass(report);
    expect(report.status).toBe('done');
    expect(lib.files).toBe(2);
    expect(reads.sort()).toEqual(['/notes/rent.md', '/notes/trip.txt']);
    expect(lib.skipped.placeholder).toBe(1);

    /* nothing changed: nothing is read again */
    reads.length = 0;
    report = await ix.run(lib.job(), { manual: true });
    await lib.afterPass(report);
    expect(reads).toEqual([]);

    /* one changed, one removed, one new */
    disk.set('/notes/trip.txt', { text: 'The bus to New York leaves at 10.', modified: 2 });
    disk.delete('/notes/rent.md');
    disk.set('/notes/new.csv', { text: 'item,price\nchair,40', modified: 2 });
    report = await ix.run(lib.job(), { manual: true });
    await lib.afterPass(report);
    expect(reads.sort()).toEqual(['/notes/new.csv', '/notes/trip.txt']);
    expect(lib.docs().map(d => d.path).sort()).toEqual(['/notes/new.csv', '/notes/trip.txt']);
    expect(lib.docs().find(d => d.path === '/notes/trip.txt')!.units[0].text).toContain('10');
  });

  it('keeps the weekly wait for background passes', async () => {
    const disk: Disk = new Map([['/notes/a.txt', { text: 'alpha', modified: 1 }]]);
    const { invoke, reads } = app(disk);
    const lib = new Library(memoryShelf(), invoke);
    const ix = new Indexer({ namespace: 'desktop-b', store: stateStore(), rest: async () => {}, background: () => true });
    expect((await ix.run(lib.job())).status).toBe('done');
    disk.set('/notes/b.txt', { text: 'beta', modified: 2 });
    reads.length = 0;
    const second = await ix.run(lib.job());
    expect(second.status).toBe('cooling');
    expect(reads).toEqual([]);
  });

  it('forgets a removed folder, survives a reload, and holds its cap', async () => {
    const disk: Disk = new Map([
      ['/work/a.txt', { text: 'a'.repeat(50), modified: 1 }],
      ['/home/b.txt', { text: 'b'.repeat(50), modified: 1 }],
      ['/home/c.txt', { text: 'c'.repeat(50), modified: 1 }],
    ]);
    const { invoke } = app(disk);
    const shelf = memoryShelf();
    const lib = new Library(shelf, invoke, 20000, 130);
    const ix = new Indexer({ namespace: 'desktop-c', store: stateStore(), rest: async () => {} });
    await lib.afterPass(await ix.run(lib.job(), { manual: true }));
    expect(lib.files).toBe(2);
    expect(lib.full).toBe(1);
    const again = new Library(shelf, invoke, 20000, 130);
    await again.load();
    expect(again.files).toBe(2);
    await again.dropRoot('/home');
    expect(again.docs().every(d => !d.path.startsWith('/home/'))).toBe(true);
  });

  it('turns formats into parts with where they are', () => {
    expect(unitsOf('/n/a.md', '# Rent\n\nThe rent is 1450.')).toContainEqual({ where: 'Rent · line 3', text: 'The rent is 1450.' });
    expect(unitsOf('/n/a.csv', 'item,price\nchair,40')[0].text).toBe('item: chair; price: 40');
    expect(unitsOf('/n/a.txt', 'one\n\ntwo').map(u => u.text)).toEqual(['one', 'two']);
  });

  it('answers from what it read, naming the file', async () => {
    const disk: Disk = new Map([['/notes/rent.md', { text: 'The rent is 1450 dollars a month.', modified: 1 }]]);
    const { invoke } = app(disk);
    const lib = new Library(memoryShelf(), invoke);
    const ix = new Indexer({ namespace: 'desktop-d', store: stateStore(), rest: async () => {} });
    await lib.afterPass(await ix.run(lib.job(), { manual: true }));
    const bot = createMindBot({ space: 'desktop-test-answers' });
    const reply = await bot.respond('what is the rent?', { docs: async () => lib.docs(), attached: [], model: false });
    expect(JSON.stringify(reply)).toContain('1450');
    expect(JSON.stringify(reply)).toContain('rent.md');
  });
});
