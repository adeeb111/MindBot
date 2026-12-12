// @vitest-environment happy-dom
// Second round of the December 2026 takeover: questions about files, follow-ups and other languages that failed before.
import { it, expect, beforeEach } from 'vitest';
import { respond } from '../src/chat';
import { letGo } from '../src/space';
import { textOf } from './convo/convo';
import type { Doc } from '../src/find';

const now = new Date(2026, 11, 12, 10, 0);
const doc = (name: string, lines: string[]): Doc => ({ path: `/f/${name}`, name, modified: 1, units: lines.map((text, k) => ({ where: `Line ${k + 1}`, text })) });
const files = [
  doc('invoice-acme.txt', ['Invoice from Acme Ltd', 'Invoice date: 2026-11-02', 'Amount due: $1,200.00', 'Due date: 2026-12-15']),
  doc('invoice-bolt.txt', ['Invoice from Bolt Inc', 'Invoice date: 2026-11-20', 'Amount due: $450.00', 'Due date: 2026-12-20']),
  doc('receipt-acme.txt', ['Receipt', 'Paid to Acme Ltd', 'Amount paid: $1,200.00', 'Date: 2026-12-01']),
  doc('notes.txt', ['Kanata is in Ottawa.', 'The office opens at 9 am.']),
];
async function talk(turns: string[], docs: Doc[] = files): Promise<string[]> {
  const out: string[] = [];
  let prev: string | undefined, last: string | undefined;
  for (const say of turns) {
    const r = await respond(say, { docs: async () => docs, attached: [], model: false, prev, lastKind: last, why: [], now });
    out.push(r.kind === 'summary' ? (r as { lines: { text: string }[] }).lines.map(l => l.text).join(' | ') : r.kind === 'files' ? (r as { files: { name: string }[] }).files.map(f => f.name).join(', ') : textOf(r)); prev = say; last = r.kind;
  }
  return out;
}
beforeEach(() => { localStorage.clear(); sessionStorage.clear(); letGo(); });

it('a payment is shown by the line that says it, and what is owed leaves out a bill a receipt paid', async () => {
  const [paid, owe] = await talk(['did I pay Acme?', 'how much do I owe in total?']);
  expect(paid).toBe('Yes: receipt-acme.txt says "Paid to Acme Ltd" and "Amount paid: $1,200.00".');
  expect(owe).toMatch(/Not counting invoice-acme\.txt/);
  expect(owe).toMatch(/Total 450\.00/);
  expect(owe).not.toMatch(/1,650/);
});

it('a value on another line of the right file answers; bills by due date; two invoices compared', async () => {
  const r = await talk(['when is the Bolt invoice due?', 'which invoice is due first?', 'which is bigger, the Acme invoice or the Bolt invoice?', 'what is the Acme invoice plus the Bolt invoice?']);
  expect(r[0]).toBe('Due date: 2026-12-20');
  expect(r[1]).toMatch(/^Due first: invoice-acme\.txt on December 15, 2026/);
  expect(r[2]).toMatch(/^The Acme invoice: the Acme invoice is \$1,200 and the Bolt invoice is \$450\./);
  expect(r[3]).toMatch(/^\$1,650/);
});

it('summarizes a file named with its extension, answers "where is" a place, and says what a file says for a yes or no', async () => {
  const r = await talk(['summarize invoice-bolt.txt', 'where is Kanata?', 'is Kanata in Toronto?', 'where is the Bolt invoice?']);
  expect(r[0]).toMatch(/Invoice from Bolt Inc/);
  expect(r[1]).toBe('Kanata is in Ottawa.');
  expect(r[2]).toBe('Your files don\'t say that. notes.txt says: "Kanata is in Ottawa."');
  expect(r[3]).toBe('invoice-bolt.txt');
});

it('reads contractions, insults, "can you help me?", reminders and a birthday set as a wish', async () => {
  const r = await talk(["you're useless", 'can you help me?', 'your welcome', 'remind me every day at 9am to drink water', 'what reminders do I have?', 'on Oct 22 wish me happy birthday', 'when is my birthday?'], []);
  expect(r[0]).not.toMatch(/remember/);
  expect(r[1]).toMatch(/I can chat/);
  expect(r[2]).not.toMatch(/remember/);
  expect(r[3]).not.toMatch(/PDFBrick/);
  expect(r[4]).toMatch(/every day at 09:00: drink water/);
  expect(r[6]).toMatch(/October 22/);
});

it('"are you sure?" checks the whole way again, and says so plainly when there is still no answer', async () => {
  const r = await talk(['what is 2+2', 'are you sure?', "what's the capital of Wakanda?", 'are you sure?'], []);
  expect(r[1]).toBe('I checked again: 4');
  expect(r[3]).toBe("I checked again. I still can't answer that.");
});

it('French and Portuguese say countries with their articles', async () => {
  const r = await talk(["quelle est la capitale de l'Allemagne?", 'où se trouve le Japon?', 'où sont les États-Unis?', 'qual é a capital do Japão?', 'onde fica a França?'], []);
  expect(r[0]).toMatch(/^Berlin est la capitale de l'Allemagne\./);
  expect(r[1]).toMatch(/^Le Japon est un pays/);
  expect(r[2]).toMatch(/^Les États-Unis sont un pays/);
  expect(r[3]).toMatch(/^Tóquio é a capital do Japão\./);
  expect(r[4]).toMatch(/^A França é um país e está na Europa\./);
});
