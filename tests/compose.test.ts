// @vitest-environment happy-dom
// Phase 6: answers built from facts (plan → words → check), briefly or in full, never losing what they mean.
import { it, expect, beforeEach } from 'vitest';
import { realize, keeps, compose } from '../src/compose';
import { respond } from '../src/chat';

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });
const ask = async (q: string, docs: unknown[] = []) => ((await respond(q, { docs: async () => docs, attached: [], model: false } as never)) as { text?: string }).text ?? '';

it('the same facts, in full or briefly', () => {
  const car = { say: 'facts' as const, facts: [{ s: 'you', rel: 'car', o: 'Corolla' }] };
  expect(realize(car, 'full')).toBe('You drive a Corolla.');
  expect(realize(car, 'short')).toBe('A Corolla.');
  const job = { say: 'facts' as const, facts: [{ s: 'you', rel: 'job', o: 'engineer' }] };
  expect(realize(job, 'full')).toBe("You're an engineer.");
  const sum = { say: 'amounts' as const, op: 'sum' as const, a: { label: 'rent', v: 1600 }, b: { label: 'deposit', v: 800 }, unit: '$' };
  expect(realize(sum, 'full')).toBe('$2,400: the rent is $1,600 and the deposit is $800.');
  expect(realize(sum, 'short')).toBe('$2,400.');
});

it('several facts joined, the verb agreeing', () => {
  expect(realize({ say: 'facts', facts: [{ s: 'Sarah', rel: 'manages', o: 'David' }, { s: 'Omar', rel: 'manages', o: 'David' }] }, 'full')).toBe('Sarah and Omar manage David.');
  expect(realize({ say: 'facts', facts: [{ s: 'John', rel: 'manages', o: 'Sarah' }, { s: 'John', rel: 'manages', o: 'Lena' }, { s: 'John', rel: 'manages', o: 'Diego' }] }, 'full')).toBe('John manages Sarah, Lena and Diego.');
  expect(realize({ say: 'facts', facts: [{ s: 'John', rel: 'manages', o: 'David', neg: true }] }, 'full')).toBe("John doesn't manage David.");
});

it('the check catches a sentence that lost its meaning', () => {
  const p = { say: 'facts' as const, facts: [{ s: 'John', rel: 'manages', o: 'David', neg: true }] };
  expect(keeps(p, "John doesn't manage David.")).toBe(true);
  expect(keeps(p, 'John manages David.')).toBe(false);
  const q = { say: 'facts' as const, facts: [{ s: 'John', rel: 'manages', o: 'David' }] };
  expect(keeps(q, "John doesn't manage David.")).toBe(false);
  expect(keeps(q, 'John manages Sarah.')).toBe(false);
  const sum = { say: 'amounts' as const, op: 'sum' as const, a: { label: 'rent', v: 1600 }, b: { label: 'deposit', v: 800 }, unit: '$' };
  expect(keeps(sum, '$2,400.')).toBe(true);
  expect(keeps(sum, '$2,300.')).toBe(false);
  expect(compose(p, 'full')).toBe("John doesn't manage David.");
});

it('"I prefer short answers" changes how it answers, not what', async () => {
  await ask('my car is a Corolla');
  await ask('John manages Sarah'); await ask('Sarah manages David');
  expect(await ask('what car do I have')).toBe('You drive a Corolla.');
  expect(await ask('is John above David?')).toBe('Yes, through Sarah: John manages Sarah, and Sarah manages David.');
  await ask('i prefer short answers');
  expect(await ask('what car do I have')).toBe('A Corolla.');
  expect(await ask('is John above David?')).toBe('Yes, through Sarah.');
  expect(await ask('who manages David?')).toBe('Sarah.');
  const lease = { path: '/f/lease.txt', name: 'lease.txt', modified: 1, units: [{ where: 'Line 1', text: 'The monthly rent is $1,600.' }, { where: 'Line 2', text: 'The security deposit is $800.' }] };
  expect(await ask('what is the rent plus the deposit', [lease])).toBe('$2,400.');
  /* not knowing stays said in full: a short "no" would hide what is missing */
  expect(await ask('what colour is my car')).toBe("You haven't told me what colour your car is.");
});
