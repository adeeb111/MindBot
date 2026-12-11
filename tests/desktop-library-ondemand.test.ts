// The desktop library (desktop/ui/library.ts): text kept on the shelf and read only when a question needs it, at most
// a small cache in memory; cached files dropped only from folders the app listed in full.
import { describe, expect, it } from 'vitest';
import { CACHE_CHARS, Library, keysOf, memoryShelf, under, type Listed, type Listing } from '../desktop/ui/library';
import { Indexer } from '../src/developmental/restraint';

function stateStore() { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); }, removeItem: (k: string) => { m.delete(k); } }; }
type Disk = Map<string, string>;
const listedOf = (disk: Disk, root: (p: string) => string): Listed[] => [...disk].map(([path, text]) => ({ path, root: root(path), size: text.length, modified: 1, local: true, why: null }));

/** An app whose listing answer can be swapped between passes. */
function app(disk: Disk, answer: () => Listing | Listed[] | Error) {
  const invoke = async <T>(command: string, args?: Record<string, unknown>): Promise<T> => {
    if (command === 'list_files') { const a = answer(); if (a instanceof Error) throw a; return a as T; }
    if (command === 'read_file') { const t = disk.get(String(args?.path)); if (t === undefined) throw new Error('gone'); return t as T; }
    throw new Error(command);
  };
  return invoke;
}

describe('desktop library: read on demand', () => {
  it('loads only the index at start, and reads a text when a question needs it', async () => {
    const disk: Disk = new Map();
    for (let i = 0; i < 400; i++) disk.set(`/notes/n${i}.txt`, `Note number ${i} about the topic ${i % 2 ? 'garden' : 'kitchen'}.\n${'filler words here '.repeat(20)}`);
    disk.set('/notes/rent.md', 'The rent is 1450 dollars a month.');
    const root = () => '/notes';
    const shelf = memoryShelf();
    const first = new Library(shelf, app(disk, () => ({ files: listedOf(disk, root), complete: true, incomplete: [] })), 20000, 10_000_000, 20_000);
    const ix = new Indexer({ namespace: 'desktop-ondemand', store: stateStore(), rest: async () => {} });
    /* a pass reads a few hundred files at most; the rest come in the next passes */
    for (let k = 0; k < 6 && first.files < 401; k++) await first.afterPass(await ix.run(first.job(), { manual: true }));
    expect(first.files).toBe(401);
    /* while reading, memory never held more than the cache's size (and one file) */
    expect(first.held).toBeLessThanOrEqual(20_000 + 500);

    /* a new start: the index only, no text read */
    shelf.reads = 0;
    const lib = new Library(shelf, app(disk, () => []), 20000, 10_000_000, 20_000);
    await lib.load();
    expect(lib.files).toBe(401);
    expect(lib.held).toBe(0);
    expect(lib.docs()).toEqual([]);
    expect(shelf.reads).toBe(0);
    /* the index is small: far less than the text it stands for */
    const textChars = [...disk.values()].reduce((n, t) => n + t.length, 0);
    expect(lib.bytes).toBeLessThan(textChars);

    /* a question reads only files that fit it, within the cache */
    const docs = await lib.docsFor('what is the rent?');
    expect(docs.map(d => d.path)).toContain('/notes/rent.md');
    expect(docs.length).toBeLessThan(401);
    expect(shelf.reads).toBe(docs.length);
    expect(lib.held).toBeLessThanOrEqual(20_000);
    expect(docs.find(d => d.path === '/notes/rent.md')!.units[0].text).toContain('1450');

    /* many questions later, memory is still bounded */
    for (const q of ['garden', 'kitchen', 'note number 7', 'topic 12', 'filler']) await lib.docsFor(q);
    expect(lib.held).toBeLessThanOrEqual(20_000);
  });

  it('reads a small library whole, and one file on its own', async () => {
    const shelf = memoryShelf();
    const disk: Disk = new Map([['/a/x.txt', 'alpha'], ['/a/y.txt', 'beta']]);
    const lib = new Library(shelf, app(disk, () => ({ files: listedOf(disk, () => '/a'), complete: true })));
    const ix = new Indexer({ namespace: 'desktop-small', store: stateStore(), rest: async () => {} });
    await lib.afterPass(await ix.run(lib.job(), { manual: true }));
    const again = new Library(shelf, app(disk, () => []));
    await again.load();
    expect((await again.docsFor('anything at all')).length).toBe(2);
    const fresh = new Library(shelf, app(disk, () => []));
    await fresh.load();
    expect((await fresh.textOf('/a/y.txt'))?.[0].text).toBe('beta');
    expect(fresh.held).toBeGreaterThan(0);
    expect(CACHE_CHARS).toBeGreaterThan(0);
  });

  it('finds words through their keys', () => {
    const keys = keysOf('lease.md', [{ where: 'Line 1', text: 'The rental agreement' }]);
    expect(keys.length).toBeGreaterThanOrEqual(32);
    expect(keys.length).toBeLessThanOrEqual(4096);
  });
});

describe('desktop library: incomplete listings', () => {
  async function kept() {
    const disk: Disk = new Map([['/home/a.txt', 'a'], ['/home/sub/b.txt', 'b'], ['/usb/c.txt', 'c']]);
    const root = (p: string) => (p.startsWith('/usb') ? '/usb' : '/home');
    let answer: () => Listing | Listed[] | Error = () => ({ files: listedOf(disk, root), complete: true, incomplete: [] });
    const lib = new Library(memoryShelf(), app(disk, () => answer()));
    const ix = new Indexer({ namespace: `desktop-incomplete-${Math.random()}`, store: stateStore(), rest: async () => {} });
    const pass = async () => lib.afterPass(await ix.run(lib.job(), { manual: true }));
    await pass();
    expect(lib.files).toBe(3);
    return { lib, pass, set: (a: () => Listing | Listed[] | Error) => { answer = a; } };
  }

  it('keeps files in folders not listed in full, and drops what is gone from whole folders', async () => {
    const { lib, pass, set } = await kept();
    /* the USB folder is unplugged and /home/sub could not be read; /home/a.txt was deleted */
    set(() => ({ files: [], complete: false, incomplete: ['/usb', '/home/sub'] }));
    await pass();
    expect(lib.list().map(m => m.path).sort()).toEqual(['/home/sub/b.txt', '/usb/c.txt']);
  });

  it('drops nothing when the listing fails or does not say where it stopped', async () => {
    const { lib, pass, set } = await kept();
    set(() => new Error('the folder is offline'));
    await pass();
    expect(lib.files).toBe(3);
    set(() => ({ files: [], complete: false }));
    await pass();
    expect(lib.files).toBe(3);
  });

  it('still takes the older bare list', async () => {
    const { lib, pass, set } = await kept();
    set(() => [{ path: '/home/a.txt', root: '/home', size: 1, modified: 1, local: true }]);
    await pass();
    expect(lib.list().map(m => m.path)).toEqual(['/home/a.txt']);
  });

  it('tells which paths are in a folder', () => {
    expect(under('/home/sub/b.txt', ['/home/sub'])).toBe(true);
    expect(under('C:\\Users\\me\\notes\\a.txt', ['C:\\Users\\me\\notes\\'])).toBe(true);
    expect(under('/home/subway.txt', ['/home/sub'])).toBe(false);
  });
});
