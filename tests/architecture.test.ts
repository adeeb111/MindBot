// @vitest-environment happy-dom
// The architectural flaws found in the GPT and Grok reviews (9 December 2026), each pinned down.
import { it, expect, beforeEach } from 'vitest';
import { respond } from '../src/chat';
import { sameQuestion } from '../src/taught';
import { calculate } from '../src/calc';
import { saidFacts } from '../src/said';

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });
const lease = { path: '/f/lease.txt', name: 'lease.txt', modified: 1, units: [{ where: 'Line 1', text: 'The monthly rent is $1,600.' }] };
const ask = async (q: string, docs: unknown[] = [], prev?: string) => respond(q, { docs: async () => docs, attached: [], model: false, prev } as never) as Promise<{ kind: string; text?: string; lead?: string }>;

it('MB-01: a taught answer never overrides what the files say', async () => {
  await ask('when I ask "what is the rent", say $500', [lease]);
  const r = await ask('what is the rent', [lease]);
  expect(r.text).toMatch(/1,600/);
  expect(r.text).not.toMatch(/\$500/);
  expect(r.lead).toMatch(/files say/);
  /* with no file that answers it, the taught answer stands */
  expect((await ask('what is the rent', [])).text).toBe('$500');
});

it('MB-02: questions close in words but not in meaning are not the same question', () => {
  expect(sameQuestion('is John allowed to see this document', 'is John not allowed to see this document')).toBe(false);
  expect(sameQuestion('does John manage Sarah', 'does Sarah manage John')).toBe(false);
  expect(sameQuestion('what was the bill in 2025', 'what was the bill in 2026')).toBe(false);
  expect(sameQuestion("what's the rent", 'what is the rent?')).toBe(true);
});

it('MB-07: a sign binds looser than a power; bad input is refused, not guessed', () => {
  expect(calculate('=-2^2')).toBe('-4');
  expect(calculate('=(-2)^2')).toBe('4');
  expect(calculate('=3*-2')).toBe('-6');
  expect(calculate('=2^-1')).toBe('0.5');
  expect(calculate('=SQRT(1,2)')).toBeNull();
  expect(calculate('=SUM()')).toBeNull();
  expect(calculate(`=${'('.repeat(60)}1${')'.repeat(60)}`)).toBeNull();
  expect(calculate(`=${'1+'.repeat(200)}1`)).toBeNull();
});

it('truth maintenance: a fact taken back takes its conclusions with it', async () => {
  await ask('John manages Sarah'); await ask('Sarah manages David');
  expect((await ask('is John above David?')).text).toMatch(/^Yes/);
  await ask('Sarah no longer manages David');
  expect((await ask('is John above David?')).text).not.toMatch(/^Yes/);
  expect((await ask('who manages David?')).text).toMatch(/haven't told me/);
  await ask("John doesn't manage Sarah");
  expect((await ask('does John manage Sarah?')).text).toMatch(/^No: you told me/);
  expect(saidFacts().filter(f => f.rel === 'manages' && !f.negated)).toHaveLength(0);
});

it('secrets are refused and never stored', async () => {
  expect((await ask('my password is hunter2')).text).toMatch(/don't keep passwords/);
  expect(JSON.stringify(localStorage)).not.toMatch(/hunter2/);
});
