// @vitest-environment happy-dom
// The general rules in reason.ts (reasonGeneric, on developmental/reasoning.ts deduce): a place in a place, a part of
// a part, a kind of a kind, over what you said and the background facts given. Only proofs, only with at least one
// rule, denials block, and the search stays bounded.
import { it, expect, beforeEach } from 'vitest';
import { reasonGeneric, reasonOf } from '../src/reason';
import type { Background } from '../src/general';
const { respond } = await import('../src/chat');

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });
const fact = (relation: string, a: string, b: string, from = 'Test pack', negative = false) => ({ atom: { relation, args: [a, b] }, from, cap: false, ...(negative ? { negative } : {}) });
const tell = (q: string) => respond(q, { why: [], docs: async () => [], attached: [], model: false } as never);

it('a member of a kind is a member of every kind above it, with each step shown', () => {
  const bg: Background = [fact('member', 'rex', 'dog'), fact('subclass', 'dog', 'mammal'), fact('subclass', 'mammal', 'animal')];
  const r = reasonGeneric('Is Rex an animal?', bg);
  expect(r?.text).toBe('Yes. Rex is an animal: Rex is a dog, and every dog is a mammal, and every mammal is an animal. Worked out from MindBot\'s built-in knowledge: Test pack.');
  expect(r?.truth).toBe('inferred');
  expect(r?.sources).toEqual(['Test pack']);
  expect(reasonGeneric('is a dog a kind of animal', bg)?.text).toMatch(/^Yes\. Every dog is an animal: every dog is a mammal, and every mammal is an animal/);
});

it('a place in a place, and a part of a part', () => {
  const bg: Background = [fact('capital-of', 'ottawa', 'canada', 'Geo'), fact('located-in', 'canada', 'north-america', 'Geo'), fact('part-of', 'wheel', 'car'), fact('part-of', 'spoke', 'wheel')];
  expect(reasonGeneric('is Ottawa in North America?', bg)?.text).toMatch(/^Yes\. Ottawa is in North America: Ottawa is the capital of Canada, and Canada is in North America\. Worked out from MindBot's built-in knowledge: Geo\.$/);
  expect(reasonGeneric('is a spoke part of a car', bg)?.text).toMatch(/^Yes\. Spoke is part of car: spoke is part of wheel, and wheel is part of car/);
});

it('only a proof that takes a rule: a stated fact, an unproven one, or one a denial blocks gives nothing', () => {
  const bg: Background = [fact('member', 'whale', 'mammal'), fact('subclass', 'mammal', 'animal'), fact('member', 'tux', 'penguin'), fact('subclass', 'penguin', 'flier'), fact('member', 'tux', 'flier', 'Test pack', true)];
  expect(reasonGeneric('is a whale a mammal?', bg)).toBeNull();
  expect(reasonGeneric('is a whale a fish?', bg)).toBeNull();
  expect(reasonGeneric('is Tux a flier?', bg)).toBeNull();
  expect(reasonGeneric('what is a whale?', bg)).toBeNull();
  expect(reasonGeneric('is a whale an animal?', [])).toBeNull();
});

it('what you said counts: "I live in Kanata" and Kanata is in Ottawa', async () => {
  await tell('I live in Kanata');
  const bg: Background = [fact('located-in', 'kanata', 'ottawa', 'Geo'), fact('capital-of', 'ottawa', 'canada', 'Geo')];
  expect(reasonGeneric('do I live in Canada?', bg)?.text).toBe('Yes. You live in Canada: you live in Kanata, and Kanata is in Ottawa, and Ottawa is the capital of Canada. Worked out from what you told me and MindBot\'s built-in knowledge: Geo.');
  /* parts you stated, with no background at all (reasonOf, before any file is read) */
  await tell('Switch 4 is part of Rack B');
  await tell('Rack B is part of Room 3');
  expect(reasonGeneric('is switch 4 part of room 3?')?.text).toMatch(/^Yes\. Switch 4 is part of Room 3: Switch 4 is part of Rack B, and Rack B is part of Room 3\. Worked out from what you told me\.$/);
  /* (the rule for stated parts in reasonOf still comes first) */
  expect(reasonOf('is Switch 4 part of Room 3?')?.text).toMatch(/^Yes, through Rack B/);
});

it('stays bounded on a long chain and a wide fan, and never throws', () => {
  const chain: Background = Array.from({ length: 3000 }, (_, i) => fact('located-in', `p${i}`, `p${i + 1}`));
  const wide: Background = Array.from({ length: 3000 }, (_, i) => fact('member', 'x', `k${i}`));
  const t = performance.now();
  expect(reasonGeneric('is p0 in p2999?', chain)).toBeNull();
  expect(reasonGeneric('is p0 in p3?', chain)?.text).toMatch(/^Yes/);
  expect(() => reasonGeneric('is x a k5?', wide)).not.toThrow();
  expect(reasonGeneric('', chain)).toBeNull();
  expect(performance.now() - t).toBeLessThan(2000);
});
