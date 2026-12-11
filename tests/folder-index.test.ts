// The folder index on disk (src/folder-index.ts): add, remove, has and list by source; and its search finds what the
// search over every file in memory finds (find.ts retrieve), while loading only a few files.
import { it, expect, describe, afterAll } from 'vitest';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { FolderIndex, memoryPages } from '../src/folder-index';
import { sqlitePages } from '../src/node';
import { retrieve, type Doc } from '../src/find';
// @ts-expect-error a plain JS fixture
import { folder, secret, code } from './budget/folder-gen.mjs';

const docs = folder(300, 7) as Doc[];
const line = (ps: { path: string; where: string; score: number }[]) => ps.map(p => `${p.path}|${p.where}|${p.score.toFixed(6)}`).join('\n');
const tmp = mkdtempSync(join(tmpdir(), 'mindbot-folder-'));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

describe('folder index', () => {
  it('adds, lists, has and removes by source', async () => {
    const ix = new FolderIndex(memoryPages());
    await ix.addMany(docs.slice(0, 20));
    expect((await ix.list()).length).toBe(20);
    expect(await ix.has(docs[3].path)).toBe(true);
    expect(await ix.remove(docs[3].path)).toBe(true);
    expect(await ix.has(docs[3].path)).toBe(false);
    expect(await ix.remove(docs[3].path)).toBe(false);
    expect((await ix.list()).length).toBe(19);
    /* replacing a file: its old words go */
    await ix.add({ ...docs[4], units: [{ where: 'Line 1', text: 'Only a pelican now.' }] });
    const [d] = await ix.docs([docs[4].path]);
    expect(d.units).toEqual([{ where: 'Line 1', text: 'Only a pelican now.' }]);
    expect((await ix.search(`${secret(4)} reference`)).filter(p => p.path === docs[4].path && p.where !== 'File name')).toEqual([]);
    expect((await ix.search('pelican'))[0]?.path).toBe(docs[4].path);
  });

  it('finds what the search over every file finds, loading few files', async () => {
    const ix = new FolderIndex(memoryPages());
    await ix.addMany(docs);
    for (const q of ['what is the deposit for the lease?', 'Acme invoice payment total', 'warranty repair for the vehicle', `what is the ${secret(17)} reference number?`, `${secret(251)}`, 'electricity bill heating', 'parkng permit', 'when does the subscription end?']) {
      const want = retrieve(docs, q, 6, null, null), got = await ix.search(q, 6);
      expect(line(got), q).toBe(line(want));
      expect(got.fixed).toEqual(want.fixed);
      const { docs: few } = await ix.around(q);
      expect(few.length).toBeLessThanOrEqual(48);
    }
    expect((await ix.search(`what is the ${secret(17)} reference number?`))[0].text).toContain(code(17));
    /* a removed file is no longer found, and what is left still scores as the search over what is left */
    await ix.remove(docs[17].path);
    const rest = docs.filter(d => d.path !== docs[17].path);
    for (const q of [`${secret(17)}`, 'warranty repair for the vehicle']) expect(line(await ix.search(q)), q).toBe(line(retrieve(rest, q, 6, null, null)));
  });

  it('keeps its pages in SQLite, and opens them again', async () => {
    const pages = sqlitePages(join(tmp, 'f.db'));
    const ix = new FolderIndex(pages);
    await ix.addMany(docs.slice(0, 120));
    pages.close();
    const again = new FolderIndex(sqlitePages(join(tmp, 'f.db')));
    expect((await again.list()).length).toBe(120);
    const got = await again.search(`${secret(99)} number`);
    expect(got[0].path).toBe(docs[99].path);
    expect(line(got)).toBe(line(retrieve(docs.slice(0, 120), `${secret(99)} number`, 6, null, null)));
  });
});
