// @vitest-environment happy-dom
// Third round of the December 2026 takeover: what the chat page showed wrong when it was opened in a real browser,
// and file questions it could not answer there.
import { it, expect, beforeEach } from 'vitest';
import { respond, type Reply } from '../src/chat';
import { letGo } from '../src/space';
import { setHost, host } from '../src/host';
import { money, shown } from '../site/chat-view';
import type { Doc } from '../src/find';

const now = new Date(2026, 11, 12, 10, 0);
const doc = (name: string, lines: string[]): Doc => ({ path: `/f/${name}`, name, modified: 1, units: lines.map((text, k) => ({ where: `Line ${k + 1}`, text })) });
const files = [
  doc('acme-invoice.txt', ['Invoice INV-204', 'From: Acme Supplies', 'To: Sam Lee', 'Invoice date: 2026-11-02', 'Due date: 2026-12-02', 'Total: $1,240.00']),
  doc('lease.txt', ['Lease agreement', 'Landlord: Maria Gomez', 'Tenant: Sam Lee', 'Rent: $1,850 per month', 'Start: 2026-01-01']),
];
const ask = (q: string, docs: Doc[] = files) => respond(q, { docs: async () => docs, attached: [], model: false, why: [], now });
beforeEach(() => { localStorage.clear(); sessionStorage.clear(); letGo(); });

it('amounts are written the way people write them, counts as counts and due dates as dates', () => {
  expect(money('$', 1240)).toBe('$1,240.00');
  expect(money('CAD', 1240.5)).toBe('1,240.50 CAD');
  expect(money('$', -5)).toBe('-$5.00');
  expect(money('', 3)).toBe('3');
  expect(money('date', new Date(2026, 11, 2).getTime())).toBe('December 2, 2026');
  const sum = { kind: 'sum', totals: [['$', 1240]], rows: [{ path: '/f/a', name: 'a.txt', where: 'Line 1', amount: '$1,240.00' }], without: [], twice: [] } as unknown as Reply;
  expect(shown(sum).text).toBe('Total: $1,240.00');
});

it('"when is the Acme invoice due?" is answered from the due date the bill gives', async () => {
  const r = await ask('when is the acme invoice due?');
  expect(r.kind).toBe('answer');
  expect((r as { text: string }).text).toBe('Due date: 2026-12-02');
  expect((r as { cites: { where: string }[] }).cites[0].where).toBe('Line 5');
});

it('"what files do I have?" lists every file by name', async () => {
  for (const q of ['what files do I have?', 'list my files', 'how many files do I have?']) {
    const r = await ask(q);
    expect(r.kind, q).toBe('files');
    expect((r as { text: string }).text).toBe('You have 2 files.');
    expect((r as { files: { name: string }[] }).files.map(f => f.name)).toEqual(['acme-invoice.txt', 'lease.txt']);
  }
});

it('a reply never sends you to a Memory screen the app does not have, nor names another app', async () => {
  const was = host();
  try {
    setHost({ ...was, memory: undefined });
    const r = await ask('remind me every day at 9am to stretch');
    const list = await ask('what reminders do I have?');
    expect(JSON.stringify([r, list])).not.toMatch(/in Memory/);
    const why: string[] = [];
    await respond('I live in Ottawa', { docs: async () => [], attached: [], model: false, why, now });
    expect(why.join(' ')).not.toMatch(/\bAsk\b|in Memory/);
    setHost({ ...was, memory: 'Memory' });
    expect((await ask('what reminders do I have?') as { text: string }).text).toMatch(/You can remove any of them in Memory\.$/);
  } finally { setHost(was); }
});
