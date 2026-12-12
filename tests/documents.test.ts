// @vitest-environment happy-dom
// Documents and money (PDFBrick's part): the words, from education/foundations-documents.json, and the maths, from
// src/documents.ts, worked out exactly.
import { it, expect, beforeEach } from 'vitest';
import { taxAnswer, dueAnswer, dateOf } from '../src/documents';
import { sync, forgetFiles } from '../src/store';
import { respond } from '../src/chat';

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); forgetFiles(); });
const NOW = new Date(2026, 11, 12, 10);
const doc = (path: string, lines: string[], modified = 1) => ({ path, name: path.split('/').pop()!, modified, units: lines.map((text, k) => ({ where: `Line ${k + 1}`, text })) });
const ask = async (q: string, docs: unknown[] = []) => ((await respond(q, { docs: async () => docs, attached: [], model: false, now: NOW } as never)) as { text?: string }).text ?? '';

it('the words of everyday documents, from the package', async () => {
  expect(await ask('what does deductible mean')).toMatch(/^Deductible means what you pay yourself before insurance pays\./);
  expect(await ask('what does HST stand for')).toMatch(/^HST stands for harmonized sales tax\./);
  expect(await ask('what does YTD stand for?')).toMatch(/year to date/);
  expect(await ask('is a lease a contract')).toMatch(/^Yes\. Every lease is a contract\./);
  expect(await ask('what is a receipt used for')).toMatch(/proving a payment/);
  expect(await ask('what is the opposite of gross')).toMatch(/net/);
  expect(await ask('define prorated')).toMatch(/charged only for the part of the period used/);
  expect(await ask('explain arrears')).toMatch(/late and still owed/);
  expect(await ask('what does deductible mean')).toMatch(/Everyday documents, money words and what they mean/);
});

it('tax on a price, and out of a total, to the cent', () => {
  expect(taxAnswer('what is 13% HST on $200')).toBe('$26.00 tax (13% of $200.00), so $226.00 in all.');
  expect(taxAnswer('$80 plus 5% GST')).toBe('$4.00 tax (5% of $80.00), so $84.00 in all.');
  expect(taxAnswer('add 15% VAT to $19.99')).toBe('$3.00 tax (15% of $19.99), so $22.99 in all.');
  expect(taxAnswer('$226 including 13% tax, how much before tax?')).toBe('$200.00 before tax; $26.00 of the $226.00 is the 13% tax.');
  expect(taxAnswer('what is $113 before 13% HST')).toBe('$100.00 before tax; $13.00 of the $113.00 is the 13% tax.');
  /* a named tax with no rate is asked about, never assumed */
  expect(taxAnswer('what is the HST on $200')).toMatch(/^What rate\?/);
  expect(taxAnswer('what is 13 times 7')).toBeNull();
});

it('dates as files write them', () => {
  expect(dateOf('2026-12-15')?.getDate()).toBe(15);
  expect(dateOf('Due date: December 15, 2026')?.getMonth()).toBe(11);
  expect(dateOf('15 Dec 2026')?.getFullYear()).toBe(2026);
  expect(dateOf('soon')).toBeNull();
});

it('when a bill is due, counted from today; paid only when a file says so', async () => {
  const acme = doc('/f/acme-invoice.txt', ['Invoice from Acme Ltd', 'Amount due: $1,200.00', 'Due date: 2026-12-08']);
  const bolt = doc('/f/bolt-invoice.txt', ['Invoice from Bolt Inc', 'Amount due: $450.00', 'Due date: December 15, 2026']);
  const paid = doc('/f/globex-invoice.txt', ['Invoice from Globex Inc', 'Due date: 2026-12-01', 'Balance due: $0.00']);
  sync([acme, bolt, paid]);
  expect(dueAnswer('is the Acme invoice overdue?', NOW)?.text).toBe('Overdue by 4 days: it was due on Tuesday, December 8, 2026. Nothing in your files shows it was paid.');
  expect(dueAnswer('when is the Bolt bill due', NOW)?.text).toBe('Due in 3 days, on Tuesday, December 15, 2026. Nothing in your files shows it was paid.');
  expect(dueAnswer('is the Globex invoice overdue', NOW)?.text).toMatch(/shows it paid \("Balance due: \$0\.00"\)/);
  expect(dueAnswer('is the Zeta invoice overdue', NOW)).toBeNull();
  /* through the chat, with where the due date came from */
  expect(await ask('is the Acme invoice overdue?', [acme, bolt])).toMatch(/^Overdue by 4 days/);
});
