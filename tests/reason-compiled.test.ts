// @vitest-environment happy-dom
/* Honest rule induction (compiler.ts verifyRules) and compiled rules in normal Ask (stages/reason.ts): a rule is kept
   only when closed-world counterexamples don't sink it and it holds on held-out facts, and used only when it also
   holds on a domain it was not found in. Answers say they were worked out, show the rule and cite the facts. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, afterEach, describe, expect, it } from 'vitest';
import { verifyRules, EDUCATION_SCHEMA, ClosedWorld, type DomainFact } from '../src/developmental/compiler';
import { createMindBot } from '../src/index';
import { useRules } from '../src/stages/reason';
import { build } from '../scripts/verify-rules';

const f = (domain: string, relation: string, ...args: string[]): DomainFact => ({ atom: { relation, args }, domain });
const no = (domain: string, relation: string, ...args: string[]): DomainFact => ({ atom: { relation, args }, domain, negative: true });
const named = (r: { rule: { premises: { relation: string }[]; conclusion: { relation: string } } }) => `${r.rule.premises.map(p => p.relation).join('+')}->${r.rule.conclusion.relation}`;

/** A three-level containment in a domain, with every step and every closure stated. */
function tree(domain: string, rel: string, top: string, mids: number, leaves: number): DomainFact[] {
  const out: DomainFact[] = [];
  for (let m = 0; m < mids; m++) {
    const mid = `${domain}-${top}-m${m}`;
    out.push(f(domain, rel, mid, top));
    for (let l = 0; l < leaves; l++) { const leaf = `${mid}-l${l}`; out.push(f(domain, rel, leaf, mid), f(domain, rel, leaf, top)); }
  }
  return out;
}

describe('closed-world counterexamples', () => {
  it('denies only what the schema makes safe to close', () => {
    const cw = new ClosedWorld([f('', 'capital-of', 'paris', 'france'), f('', 'member', '2', 'even'), f('', 'member', 'jan', 'long-month')], { functional: ['capital-of'], disjoint: [['even', 'odd']], complete: ['long-month'] });
    expect(cw.judge({ relation: 'capital-of', args: ['paris', 'spain'] }).state).toBe('no');
    expect(cw.judge({ relation: 'member', args: ['2', 'odd'] }).state).toBe('no');
    expect(cw.judge({ relation: 'member', args: ['feb', 'long-month'] }).state).toBe('no');
    /* not closed: unknown, never no */
    expect(cw.judge({ relation: 'located-in', args: ['paris', 'europe'] }).state).toBe('unknown');
    expect(cw.judge({ relation: 'member', args: ['3', 'prime'] }).state).toBe('unknown');
  });
});

describe('known-good rules are kept and used', () => {
  it('transitivity of located-in and part-of, and subclass inheritance, hold out and generalize', () => {
    const facts = [
      ...tree('geo', 'located-in', 'europe', 3, 3), ...tree('office', 'located-in', 'campus', 3, 3),
      ...tree('car', 'part-of', 'car', 3, 3), ...tree('body', 'part-of', 'body', 3, 3),
    ];
    for (const [d, sub, sup, ms] of [['zoo', 'mammal', 'animal', ['dog', 'cat', 'cow', 'horse', 'lion']], ['maths', 'square', 'shape', ['s1', 's2', 's3', 's4', 's5']]] as const) {
      facts.push(f(d, 'subclass', sub, sup));
      for (const m of ms) facts.push(f(d, 'member', m, sub), f(d, 'member', m, sup));
    }
    const v = verifyRules(facts);
    for (const want of ['located-in+located-in->located-in', 'part-of+part-of->part-of', 'member+subclass->member']) {
      const r = v.find(x => named(x) === want);
      expect(r, want).toBeDefined();
      expect(r!.kept, `${want}: ${r!.why}`).toBe(true);
      expect(r!.used, `${want}: ${r!.why}`).toBe(true);
      expect(r!.heldOut.precision).toBe(1);
      expect(r!.generalization.precision).toBe(1);
      expect(r!.generalization.learnedOn.length).toBeGreaterThan(0);
    }
  });
});

describe('known-bad rules are rejected', () => {
  it('"borders + located-in -> located-in" falls to counterexamples once a country has one continent', () => {
    const facts: DomainFact[] = [];
    const where: Record<string, string> = { france: 'europe', spain: 'europe', germany: 'europe', italy: 'europe', portugal: 'europe', poland: 'europe', morocco: 'africa', algeria: 'africa', brazil: 'south-america', guyana: 'south-america', russia: 'europe', china: 'asia', mongolia: 'asia', egypt: 'africa', israel: 'asia' };
    for (const [c, k] of Object.entries(where)) facts.push(f('geo', 'located-in', c, k));
    for (const [a, b] of [['france', 'germany'], ['france', 'italy'], ['spain', 'portugal'], ['germany', 'poland'], ['spain', 'france'], ['morocco', 'algeria'], ['china', 'mongolia'], ['brazil', 'guyana'],
      ['spain', 'morocco'], ['france', 'brazil'], ['russia', 'china'], ['egypt', 'israel']]) facts.push(f('geo', 'borders', a, b));
    const r = verifyRules(facts, { schema: { functional: ['located-in'] } }).find(x => named(x) === 'borders+located-in->located-in');
    expect(r?.kept).toBe(false);
    expect(r!.closedCounter).toBeGreaterThanOrEqual(4);
    expect(r!.counterexamples[0].why).toMatch(/one value/);
  });
  it('a rule that only fits the facts it came from is kept at most, never used', () => {
    /* found in one domain, with nothing else to check it on */
    const facts: DomainFact[] = [];
    for (const x of ['a', 'b', 'c', 'd', 'e', 'g', 'h']) facts.push(f('one', 'shiny', x), f('one', 'round', x));
    facts.push(f('two', 'heavy', 'z1'), f('two', 'heavy', 'z2'));
    const r = verifyRules(facts).find(x => named(x) === 'shiny->round');
    expect(r?.used).toBe(false);
    /* found in one domain, contradicted in another */
    facts.push(...['p', 'q', 'r', 's'].flatMap(x => [f('two', 'shiny', x), no('two', 'round', x)]), f('two', 'shiny', 't'), f('two', 'round', 't'));
    const r2 = verifyRules(facts).find(x => named(x) === 'shiny->round');
    expect(r2 === undefined || !r2.used).toBe(true);
  });
  it('on the education packages: the month and moon rules fall to counterexamples, one-subject rules are not used', () => {
    const manifest = JSON.parse(readFileSync(join(process.cwd(), 'education/manifest.json'), 'utf8')) as { packages: { id: string; file: string; facts: number }[] };
    const facts: DomainFact[] = [];
    for (const p of manifest.packages.filter(x => x.facts > 0)) for (const x of JSON.parse(readFileSync(join(process.cwd(), 'education', p.file), 'utf8')).facts ?? []) facts.push({ atom: x.atom, negative: !!x.negative, domain: p.id });
    const v = verifyRules(facts, { schema: EDUCATION_SCHEMA });
    const by = (n: string) => v.filter(x => named(x) === n);
    expect(by('next-month+member->member')[0].kept).toBe(false);
    expect(by('moon-count+binary-of->moon-count')[0]?.kept ?? false).toBe(false);
    expect(by('next-month+in-quarter->in-quarter')[0].kept).toBe(false);
    expect(by('borders+member->member')[0].used).toBe(false);
    expect(by('borders+located-in->located-in')[0].used).toBe(false);
    expect(by('subclass+subclass->subclass')[0].used).toBe(true);
    expect(v.filter(x => x.used).every(x => x.heldOut.precision! >= 0.9 && x.generalization.precision! >= 0.9)).toBe(true);
  }, 30000);
});

it('src/verified-rules.json is what scripts/verify-rules.ts builds from the pinned packages', () => {
  expect(JSON.parse(readFileSync(join(process.cwd(), 'src/verified-rules.json'), 'utf8'))).toEqual(JSON.parse(JSON.stringify(build(process.cwd()))));
}, 30000);

describe('in normal Ask', () => {
  beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });
  afterEach(() => useRules(undefined));
  const src = (why: string[] = []) => ({ why, docs: async () => [], attached: [], model: false } as never);
  type R = { kind: string; text: string; state?: string; cites?: { name: string }[]; checks?: { label: string }[] };

  it('"is every X a Y?" is answered with a counterexample, inferred, with the rule and the package', async () => {
    const bot = createMindBot({ space: 'reason-compiled-a' });
    const a = await bot.respond('is every mammal a fish?', src()) as R;
    expect(a.text).toBe('No. A whale is a mammal, but it is not a fish. One counterexample is enough: not every mammal is a fish.');
    expect(a.state).toBe('inferred');
    expect(a.cites?.map(c => c.name)).toEqual(['Planets, matter and living things']);
    expect(a.checks?.some(c => /^Rule: one mammal that is not a fish/.test(c.label))).toBe(true);
    const b = await bot.respond('is every prime odd?', src()) as R;
    expect(b.text).toMatch(/^No\. 2 is a prime number, but 2 is also an even number, and nothing is both an even number and an odd number\./);
    const c = await bot.respond('is there a mammal that is not a fish?', src()) as R;
    expect(c.text).toMatch(/^Yes\. A whale is a mammal, but it is not a fish\./);
    const d = await bot.respond('are all arachnids insects?', src()) as R;
    expect(d.text).toMatch(/^No\. A spider is an arachnid/);
    /* yes only with a proof; nothing known either way gives no answer from this stage */
    expect((await bot.respond('is every square a polygon?', src()) as R).text).toMatch(/^Yes\. Every square is a polygon: every square is a rectangle/);
    expect((await bot.respond('is every month a planet?', src()) as R).text).not.toMatch(/^(?:Yes|No)\b/);
  });

  it('a reasoned answer says it was worked out and shows its rule', async () => {
    const bot = createMindBot({ space: 'reason-compiled-b' });
    const why: string[] = [];
    const r = await bot.respond('is Ottawa in North America?', src(why)) as R;
    expect(r.state).toBe('inferred');
    expect(r.checks?.map(c => c.label)).toContain('Rule: a capital is in its country');
    expect(why.join(' ')).toMatch(/Rules? used: .*a capital is in its country/);
  });

  it('a verified compiled rule answers in Ask, with its numbers; one that did not generalize never does', async () => {
    const rule = { premises: [{ relation: 'part-of', args: ['$0', '$1'] }, { relation: 'located-in', args: ['$1', '$2'] }], conclusion: { relation: 'located-in', args: ['$0', '$2'] }, exceptions: [] };
    const stats = { support: 9, counter: 0, heldOut: { right: 6, wrong: 0, precision: 1 }, generalization: { right: 4, wrong: 0, precision: 1 } };
    const bot = createMindBot({ space: 'reason-compiled-c' });
    const told = await bot.respond('The Louvre is part of Paris', src()) as R;
    expect(told.text).toMatch(/Louvre/);
    useRules({ rules: [{ rule, ...stats, used: false }] });
    expect((await bot.respond('is the Louvre in France?', src()) as R).text).not.toMatch(/^Yes/);
    useRules({ rules: [{ rule, ...stats, used: true }] });
    const r = await bot.respond('is the Louvre in France?', src()) as R;
    expect(r.text).toMatch(/^Yes\. The Louvre is in France: .*Louvre is part of Paris.*Paris is the capital of France/);
    expect(r.state).toBe('inferred');
    const label = r.checks?.map(c => c.label).find(l => /found in MindBot's built-in knowledge/.test(l));
    expect(label).toMatch(/^Rule: if a is part of b, and b is in c, then a is in c: a rule found in MindBot's built-in knowledge, with 9 supporting cases, confirmed on 6 held-out facts \(100%\) and 4 in other subjects \(100%\)$/);
  });
});
