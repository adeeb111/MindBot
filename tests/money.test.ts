// @vitest-environment happy-dom
// Money (LifeThrift's part): the words, from education/foundations-money.json; amounts, dates and kinds of question,
// read by src/money.ts; the person's own money answered only by the app (Host.money); yearly limits with a source.
// Every amount and name here is made up.
import { it, expect, beforeEach, afterEach } from 'vitest';
import { amountsIn, amountOf, periodOf, moneyQuestion, moneyWords, ruleAnswer } from '../src/money';
import { setHost, type MoneyQuestion } from '../src/host';
import { forgetFiles } from '../src/store';
import { respond } from '../src/chat';

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); forgetFiles(); setHost({}); });
afterEach(() => setHost({}));
const NOW = new Date(2026, 11, 12, 10);
const ask = async (q: string) => ((await respond(q, { docs: async () => [], attached: [], model: false, now: NOW } as never)) as { text?: string }).text ?? '';
const ymd = (d?: Date) => d && `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

it('money words, from the package', async () => {
  expect(await ask('what does compounding mean')).toMatch(/earning interest on earlier interest/);
  expect(await ask('what does FHSA stand for')).toMatch(/first home savings account/i);
  expect(await ask('what does ACB stand for')).toMatch(/adjusted cost base/i);
  expect(await ask('define superficial loss')).toMatch(/bought back within 30 days/);
  expect(await ask('what does lakh mean')).toMatch(/one hundred thousand/);
  expect(await ask('what is the opposite of a tax deduction')).toMatch(/tax credit/);
  expect(await ask('is a tax-free savings account a registered account')).toMatch(/^Yes/);
});

it('amounts as people write them, in hundredths', () => {
  expect(amountOf('$1,250.50')).toEqual({ minor: 125050, currency: '$', said: '$1,250.50' });
  expect(amountOf('Tk 10k')?.minor).toBe(1_000_000);
  expect(amountOf('Tk 10k')?.currency).toBe('BDT');
  expect(amountOf('৳1,50,000')).toMatchObject({ minor: 15_000_000, currency: 'BDT' });
  expect(amountOf('1.5 lakh taka')).toMatchObject({ minor: 15_000_000, currency: 'BDT' });
  expect(amountOf('₹2 crore')).toMatchObject({ minor: 2_000_000_000, currency: 'INR' });
  expect(amountOf('CAD 40')).toMatchObject({ minor: 4000, currency: 'CAD' });
  expect(amountOf('US$ 19.99')).toMatchObject({ minor: 1999, currency: 'USD' });
  expect(amountOf('25 euros')).toMatchObject({ minor: 2500, currency: 'EUR' });
  expect(amountOf('a 3k budget')).toMatchObject({ minor: 300_000, currency: null });
  /* a bare number is not money */
  expect(amountsIn('I went 3 times in 2026')).toEqual([]);
  expect(amountsIn('$20 and $5.25').map(a => a.minor)).toEqual([2000, 525]);
});

it('stretches of time, on the device clock', () => {
  const p = (s: string) => { const r = periodOf(s, NOW); return r && [ymd(r.from), ymd(r.to), r.said]; };
  expect(p('last month')).toEqual(['2026-11-01', '2026-12-01', 'last month']);
  expect(p('this month')).toEqual(['2026-12-01', '2026-12-13', 'this month']);
  expect(p('this year')).toEqual(['2026-01-01', '2026-12-13', 'this year']);
  expect(p('last year')).toEqual(['2025-01-01', '2026-01-01', 'last year']);
  expect(p('since January')).toEqual(['2026-01-01', '2026-12-13', 'since January']);
  expect(p('in March')).toEqual(['2026-03-01', '2026-04-01', 'in March']);
  expect(p('in March 2025')).toEqual(['2025-03-01', '2025-04-01', 'in March 2025']);
  expect(p('past 30 days')).toEqual(['2026-11-13', '2026-12-13', 'the past 30 days']);
  expect(p('yesterday')).toEqual(['2026-12-11', '2026-12-12', 'yesterday']);
  expect(p('last week')?.[2]).toBe('last week');
  expect(p('in 2025')).toEqual(['2025-01-01', '2026-01-01', 'in 2025']);
  /* "may" the word is not May the month */
  expect(periodOf('I may spend less', NOW)).toBeNull();
  /* a month later than now, with no year, is last year's */
  expect(periodOf('since November', new Date(2026, 0, 10))?.from.getFullYear()).toBe(2025);
});

it('what kind of money question, and its parts', () => {
  const q = (s: string) => moneyQuestion(s, NOW);
  expect(q('how much did I spend on coffee last month?')).toMatchObject({ kind: 'spend', about: 'coffee', when: 'last month' });
  expect(q('how much did we spend at the grocery store this year')).toMatchObject({ kind: 'spend', about: 'grocery store', when: 'this year' });
  expect(q('can I afford a $1,200 laptop?')).toMatchObject({ kind: 'afford', amount: { minor: 120000, currency: '$' } });
  expect(q('what bills are due this week for me?')?.kind).toBe('due');
  expect(q('did I get my refund from the airline?')?.kind).toBe('refund');
  expect(q('am I on track for my car goal?')?.kind).toBe('goal');
  expect(q('how much did I send home in 2025')).toMatchObject({ kind: 'sent-home', when: 'in 2025' });
  /* not the person's own money: left for the general answers */
  expect(q('what does compounding mean')).toBeNull();
  expect(q('how much do people spend on coffee')).toBeNull();
});

it('the answer first, then why, then what to check', () => {
  expect(moneyWords({ answer: '$84.20 on coffee last month.', why: ['12 visits', 'up $10 on October'], check: '1 payment isn\'t sorted yet.' }))
    .toBe('$84.20 on coffee last month.\n· 12 visits\n· up $10 on October\n1 payment isn\'t sorted yet.');
  expect(moneyWords({ answer: 'Yes.', why: ['a', 'b', 'c', 'd'] }).split('\n')).toHaveLength(4);
});

it('your own money is the app\'s to answer, never guessed', async () => {
  /* no money part in the app: not taken */
  expect(await ask('how much did I spend on coffee last month?')).not.toMatch(/\$\d/);
  let got: MoneyQuestion | undefined;
  setHost({ money: async q => { got = q; return { answer: '$84.20 on coffee last month.', why: ['12 visits'] }; } });
  expect(await ask('how much did I spend on coffee last month?')).toBe('$84.20 on coffee last month.\n· 12 visits');
  expect(got).toMatchObject({ kind: 'spend', about: 'coffee', when: 'last month' });
  expect(ymd(got?.from)).toBe('2026-11-01');
  /* the app can't say: nothing is made up */
  setHost({ money: async () => null });
  expect(await ask('how much did I spend on coffee last month?')).not.toMatch(/\$\d/);
  setHost({ money: async () => { throw new Error('locked'); } });
  expect(await ask('how much did I spend on coffee last month?')).not.toMatch(/\$\d/);
});

it('yearly limits with their year and source, and none for a year not listed', async () => {
  expect(await ruleAnswer('what is the TFSA limit for 2026', NOW)).toMatch(/^\$7,000 a year .* for 2026\.\n· CRA.*checked 2026-12-02\.\nLimits change/s);
  expect(await ruleAnswer('RRSP max 2025', NOW)).toMatch(/^\$32,490 at most/);
  expect(await ruleAnswer('what is the FHSA annual limit', NOW)).toMatch(/^\$8,000 a year, \$40,000 in a lifetime/);
  expect(await ruleAnswer('TFSA limit 2031', NOW)).toMatch(/I don't have the TFSA dollar limit for 2031.*I don't guess/);
  /* no year said: this year on the device clock */
  expect(await ruleAnswer('what is the TFSA limit?', NOW)).toMatch(/for 2026/);
  /* room left is the person's own: not a published figure */
  expect(await ruleAnswer('how much TFSA room do I have left', NOW)).toBeNull();
  expect(await ruleAnswer('what does TFSA stand for', NOW)).toBeNull();
  expect(await ask('what is the TFSA limit for 2027')).toMatch(/^\$7,500/);
});
