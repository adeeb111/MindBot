// The desktop app on MindBot's folder index (desktop/ui/folder.ts, desktop/ui/library.ts use({ folder, life })):
// the library feeds what the indexer reads into the folder index and keeps only the list of files; a changed file
// replaces its text, a file or folder that goes is forgotten by MindBot too, a folder added again is learned again;
// answers come from files across a library far bigger than the folder index's working set; a misspelling is
// corrected and a question whose words are in no file uses the files of the question before; text kept the older way
// (IndexedDB, idbShelf) moves into the folder index once, without reading the folders again.
import { describe, expect, it } from 'vitest';
import { Library, idbShelf, memoryShelf, type Listed, type Listing } from '../desktop/ui/library';
import { DesktopFolder } from '../desktop/ui/folder';
import { createMindBot, type MindBot } from '../src/index';
import { idbPages, memoryPages } from '../src/folder-index';
import { fakeIndexedDB } from './fake-indexeddb';

type Disk = Map<string, { text: string; modified: number }>;
const rootOf = (p: string) => p.split('/').slice(0, 2).join('/');
/** The app's Rust side, over a disk in memory: lists every folder in full, reads what is asked. */
function app(disk: Disk, reads: string[] = []) {
  return async <T>(command: string, args?: Record<string, unknown>): Promise<T> => {
    if (command === 'list_files') {
      const files = [...disk].map(([path, f]): Listed => ({ path, root: rootOf(path), size: f.text.length, modified: f.modified, local: true, why: null }));
      return { files, complete: true, incomplete: [] } satisfies Listing as T;
    }
    if (command === 'read_file') { const path = String(args?.path); reads.push(path); const f = disk.get(path); if (!f) throw new Error('gone'); return f.text as T; }
    throw new Error(command);
  };
}
/* indexing without the rests between slices, and room for a big library in one pass */
const POLICY = { maxDutyCycle: 1, maxFilesPerPass: 2000, maxFilesPerDay: 100000, maxBytesPerDay: 1024 * 1048576, maxBytesPerPass: 512 * 1048576 };
let n = 0;
function setup(disk: Disk, o: { cacheBytes?: number; reads?: string[] } = {}) {
  const pages = memoryPages();
  const folder = new DesktopFolder(pages, { cacheBytes: o.cacheBytes });
  const shelf = memoryShelf();
  const lib = new Library(shelf, app(disk, o.reads), 20000, 50_000_000);
  lib.use({ folder });
  const bot = createMindBot({ space: `desktop-folder-${n++}-${Math.random().toString(36).slice(2)}`, folder, indexing: POLICY, autoStudy: false });
  lib.use({ life: bot });
  const pass = async () => { const r = await bot.index(lib.job(), { manual: true }); await lib.afterPass(r); return r; };
  const ask = async (q: string) => JSON.stringify(await bot.respond(q, { docs: () => lib.docsFor(q), attached: [], model: false }));
  return { pages, folder, shelf, lib, bot, pass, ask };
}

describe('desktop on the folder index', () => {
  it('adds, changes and removes files, and keeps text once, in the folder index', async () => {
    const disk: Disk = new Map([
      ['/notes/rent.md', { text: 'The rent is 1450 dollars a month.', modified: 1 }],
      ['/notes/trip.txt', { text: 'The bus to New York leaves at 9.', modified: 1 }],
    ]);
    const { folder, shelf, lib, pass, ask, bot } = setup(disk);
    await pass();
    expect(lib.files).toBe(2);
    expect((await folder.list()).sort()).toEqual(['/notes/rent.md', '/notes/trip.txt']);
    /* the text is in the folder index only: none beside the list, none in the library's memory */
    expect(shelf.texts()).toBe(0);
    expect(lib.held).toBe(0);
    expect(await lib.docsFor('what is the rent?')).toEqual([]);
    expect(lib.list().every(m => m.keys.length === 0)).toBe(true);
    let reply = await ask('what is the rent?');
    expect(reply).toContain('1450');
    expect(reply).toContain('rent.md');

    /* changed on disk: read again, and the folder index has the new text only */
    disk.set('/notes/rent.md', { text: 'The rent is 1600 dollars a month.', modified: 2 });
    await pass();
    expect(lib.files).toBe(2);
    reply = await ask('what is the rent?');
    expect(reply).toContain('1600');
    expect(reply).not.toContain('1450');
    expect((await lib.textOf('/notes/rent.md'))?.[0].text).toContain('1600');

    /* deleted on disk: gone from the list, the folder index, and MindBot (forgotten, not learned again) */
    disk.delete('/notes/trip.txt');
    await pass();
    expect(lib.files).toBe(1);
    expect(await folder.has('/notes/trip.txt')).toBe(false);
    expect(bot.sources().find(s => s.path === '/notes/trip.txt')?.state).toBe('forgotten');
    expect(await ask('when does the bus to New York leave?')).not.toContain('leaves at 9');
  });

  it('forgets a removed folder, refuses it while removed, and learns it again when added again', async () => {
    const disk: Disk = new Map([
      ['/home/rent.md', { text: 'The rent is 1450 dollars a month.', modified: 1 }],
      ['/tax/return.txt', { text: 'The tax refund was 812 dollars.', modified: 1 }],
    ]);
    const { folder, lib, pass, ask, bot } = setup(disk);
    await pass();
    expect(await ask('how much was the tax refund?')).toContain('812');

    /* the person removes /tax (the app's listing would no longer offer it; here it still does, to show the refusal) */
    await lib.dropRoot('/tax');
    expect(lib.list().map(m => m.path)).toEqual(['/home/rent.md']);
    expect(await folder.list()).toEqual(['/home/rent.md']);
    expect(await ask('how much was the tax refund?')).not.toContain('812');
    await pass();
    expect(await folder.has('/tax/return.txt')).toBe(false);
    expect(bot.sources().find(s => s.path === '/tax/return.txt')?.state).toBe('forgotten');

    /* added again: learned again */
    await lib.addedRoot('/tax');
    await pass();
    expect(await folder.has('/tax/return.txt')).toBe(true);
    expect(await ask('how much was the tax refund?')).toContain('812');
  });

  it('answers from files across a library far bigger than the working set, and its memory stays bounded', async () => {
    const disk: Disk = new Map();
    const filler = (i: number) => Array.from({ length: 40 }, (_, k) => `Line ${k} of note ${i} talks about ${['gardens', 'kitchens', 'bicycles', 'weather'][(i + k) % 4]} and plans.`).join('\n');
    const N = 300;
    for (let i = 0; i < N; i++) disk.set(`/lib/n${String(i).padStart(3, '0')}.txt`, { text: `${filler(i)}\nThe zq${String(i).padStart(3, '0')}vex reference number is K${7000 + i}.`, modified: 1 });
    const total = [...disk.values()].reduce((s, f) => s + f.text.length, 0);
    const cacheBytes = 256 * 1024;
    const { folder, lib, pass, ask, bot } = setup(disk, { cacheBytes });
    for (let k = 0; k < 4 && lib.files < N; k++) await pass();
    expect(lib.files).toBe(N);
    /* the library is several times the folder index's working set */
    expect(total * 2).toBeGreaterThan(cacheBytes * 4);
    for (const i of [0, 75, 150, 225, 299]) {
      const id = String(i).padStart(3, '0');
      expect(await ask(`what is the zq${id}vex reference number?`)).toContain(`K${7000 + i}`);
      expect(folder.workingBytes()).toBeLessThanOrEqual(cacheBytes + 64 * 1024);
    }
    /* the library itself holds only the list of files; MindBot's own estimate counts the folder index */
    expect(lib.bytes).toBeLessThan(total / 4);
    expect(bot.memory().estimateMB).toBeGreaterThan(0);
  }, 120000);

  it('corrects a misspelling across the whole library, and answers a question with no matching words from the files used last', async () => {
    const disk: Disk = new Map();
    for (let i = 0; i < 120; i++) disk.set(`/lib/n${i}.txt`, { text: `Note ${i} is about ${['gardens', 'kitchens', 'bicycles'][i % 3]} and the weekly plans for item ${i}.`, modified: 1 });
    disk.set('/lib/landlord.txt', { text: 'The landlord is Priyanka Okafor. The deposit was 2900 dollars.', modified: 1 });
    const { folder, lib, pass, ask } = setup(disk);
    for (let k = 0; k < 3 && lib.files < 121; k++) await pass();
    expect(lib.files).toBe(121);
    /* a misspelling: the folder index corrects it against its own word list, so the file is found among all of them */
    const found = await folder.around('how much was the depposit?');
    expect(found.docs.map(d => d.path)).toContain('/lib/landlord.txt');
    expect(await ask('how much was the depposit?')).toContain('2900');
    /* no word of the question is in any file: the files the question before used, not none */
    const none = await folder.around('and what about zxqv?');
    expect(none.docs.map(d => d.path)).toContain('/lib/landlord.txt');
    expect(none.docs.length).toBeLessThanOrEqual(12);
    /* a fresh index with no question before has nothing to fall back on */
    const fresh = new DesktopFolder(memoryPages());
    expect((await fresh.around('zxqv')).docs).toEqual([]);
  }, 60000);

  it('moves text kept the older way (IndexedDB) into the folder index once, without reading the folders again', async () => {
    const dbs = fakeIndexedDB();
    const disk: Disk = new Map([
      ['/old/rent.md', { text: 'The rent is 1450 dollars a month.', modified: 1 }],
      ['/old/trip.txt', { text: 'The bus to New York leaves at 9.', modified: 1 }],
    ]);
    /* the older app: text beside the list, in IndexedDB */
    const old = new Library(idbShelf('mig-files'), app(disk));
    const oldBot: MindBot = createMindBot({ space: `desktop-folder-old-${Math.random().toString(36).slice(2)}`, indexing: POLICY, autoStudy: false });
    await old.afterPass(await oldBot.index(old.job(), { manual: true }));
    expect(old.files).toBe(2);
    expect(dbs.dbs.get('mig-files')!.stores.get('text')!.rows.size).toBe(2);

    /* the new app starts: the same IndexedDB, now with a folder index */
    const reads: string[] = [];
    const folder = new DesktopFolder(idbPages('mig-folder'));
    const lib = new Library(idbShelf('mig-files'), app(disk, reads));
    lib.use({ folder });
    await lib.load();
    expect(lib.files).toBe(2);
    expect((await folder.list()).sort()).toEqual(['/old/rent.md', '/old/trip.txt']);
    /* the text left the list's store; the list stayed */
    expect(dbs.dbs.get('mig-files')!.stores.get('text')!.rows.size).toBe(0);
    expect(dbs.dbs.get('mig-files')!.stores.get('meta')!.rows.size).toBe(2);
    const bot = createMindBot({ space: `desktop-folder-new-${Math.random().toString(36).slice(2)}`, folder, indexing: POLICY, autoStudy: false });
    lib.use({ life: bot });
    expect(JSON.stringify(await bot.respond('what is the rent?', { docs: () => lib.docsFor(''), attached: [], model: false }))).toContain('1450');
    /* the next pass reads nothing: every file was already kept */
    await lib.afterPass(await bot.index(lib.job(), { manual: true }));
    expect(reads).toEqual([]);

    /* another start: nothing to move, the folder index kept on disk */
    const again = new Library(idbShelf('mig-files'), app(disk));
    const folder2 = new DesktopFolder(idbPages('mig-folder'));
    again.use({ folder: folder2 });
    await again.load();
    expect(again.files).toBe(2);
    expect((await folder2.docs(['/old/trip.txt']))[0].units[0].text).toContain('leaves at 9');
  }, 60000);
});
