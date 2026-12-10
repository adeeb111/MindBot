// @vitest-environment happy-dom
// One store for what files say (store.ts): precise facts with their evidence, names resolved, kept in step with the
// files, and disagreements shown rather than settled.
import { it, expect, beforeEach } from 'vitest';
import { entityOf, sameEntity, sync, factsFor, conflictsFor, rejected, forgetFiles, fileItems } from '../src/store';
import { respond } from '../src/chat';

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); forgetFiles(); });
const doc = (path: string, lines: string[], modified = 1) => ({ path, name: path.split('/').pop()!, modified, units: lines.map((text, k) => ({ where: `Line ${k + 1}`, text })) });

it('names: one company under several names, and a person is never the company', () => {
  expect(sameEntity('Rogers', 'Rogers Communications Inc.')).not.toBe('different');
  expect(sameEntity('Rogers Inc.', 'Rogers')).toBe('same');
  expect(sameEntity('Rogers Internet', 'Rogers Communications')).toBe('related');
  expect(sameEntity('Mr. Rogers', 'Rogers')).toBe('different');
  expect(entityOf('Dr. Lena Park').kind).toBe('person');
  expect(sameEntity('Acme Ltd', 'Bolt Inc')).toBe('different');
});

it('facts from a file: label and value, its line kept as evidence, who it is about', () => {
  sync([doc('/f/invoice.txt', ['Invoice from Acme Ltd', 'Amount due: $1,200.00', 'Due date: 2026-12-15', 'The late fee is $25.'])]);
  const due = factsFor('amount due')[0];
  expect(due).toMatchObject({ s: 'Acme Ltd', rel: 'amount due', o: '$1,200.00', known: 'file', evidence: 'Amount due: $1,200.00' });
  expect(due.source).toMatchObject({ from: 'file', path: '/f/invoice.txt', where: 'Line 2' });
  expect(factsFor('due date')[0].o).toBe('2026-12-15');
  expect(factsFor('late fee')[0].o).toBe('$25');
});

it('a line it cannot read for sure is not guessed at, and says why', () => {
  sync([doc('/f/mixed.txt', ['Subtotal and tax: $100.00 and $13.00'])]);
  expect(factsFor('subtotal')).toHaveLength(0);
  expect(rejected().at(-1)).toMatchObject({ file: 'mixed.txt', why: 'two amounts on one line' });
});

it('a changed file is read again and a removed one takes its facts with it', () => {
  sync([doc('/f/lease.txt', ['Rent: $1,600'], 1)]);
  expect(factsFor('rent')[0].o).toBe('$1,600');
  sync([doc('/f/lease.txt', ['Rent: $1,700'], 2)]);
  expect(factsFor('rent').map(f => f.o)).toEqual(['$1,700']);
  sync([]);
  expect(fileItems()).toHaveLength(0);
});

it('files that disagree are both kept, and shown, newer first', async () => {
  const docs = [doc('/f/lease.txt', ['Rent: $1,600'], 1), doc('/f/move-in checklist.txt', ['Rent: $1,650'], 2)];
  sync(docs);
  expect(conflictsFor('rent')?.gap).toBe('conflict');
  const r = await respond('how much is the rent?', { docs: async () => docs, attached: [], model: false } as never) as { text: string };
  expect(r.text).toBe('Your files disagree: move-in checklist.txt says $1,650, and lease.txt says $1,600. move-in checklist.txt is the newer file.');
});

it('versions of one file are not a disagreement: the newest speaks for it', () => {
  sync([doc('/f/Roof quote v1.txt', ['Roof quote: $8,000'], 1), doc('/f/Roof quote v2 FINAL.txt', ['Roof quote: $9,500'], 2)]);
  expect(conflictsFor('roof quote')).toBeNull();
});
