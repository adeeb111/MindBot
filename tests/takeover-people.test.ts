// @vitest-environment happy-dom
// Fourth round of the December 2026 takeover: your own age, the people you name ("my wife is Priya") and what you
// tell about them, comparisons with you, shares off and on ("20% off 50"), and "that's wrong".
import { it, expect, beforeEach } from 'vitest';
import { respond } from '../src/chat';
import { formulaOf, calculate } from '../src/calc';
import { letGo } from '../src/space';
import { textOf } from './convo/convo';

const now = new Date(2026, 11, 12, 10, 0);
async function talk(turns: string[]): Promise<string[]> {
  const out: string[] = [];
  let prev: string | undefined, last: string | undefined;
  for (const say of turns) {
    const r = await respond(say, { docs: async () => [], attached: [], model: false, prev, lastKind: last, why: [], now });
    out.push(r.kind === 'calc' ? String((r as { result: unknown }).result) : textOf(r)); prev = say; last = r.kind;
  }
  return out;
}
beforeEach(() => { localStorage.clear(); sessionStorage.clear(); letGo(); });

it('your own age is kept, asked back and compared with someone else\'s', async () => {
  const r = await talk(["I'm 36", 'how old am I?', 'Priya is 34', 'who is older, me or Priya?', 'am I older than Priya?', 'is Priya older than me?', 'Omar is 40', 'who is the youngest?', 'I just turned 37', 'how old am I?', 'my age is 38', 'how old am I?']);
  expect(r[0]).toBe("Got it, I'll remember that. You're 36.");
  expect(r[1]).toBe("You're 36.");
  expect(r[3]).toBe('You are older: you are 36 and Priya is 34.');
  expect(r[4]).toBe('Yes: you are 36 and Priya is 34.');
  expect(r[5]).toBe('No: Priya is 34 and you are 36.');
  expect(r[7]).toBe('Priya is the youngest: Priya is 34, you are 36, Omar is 40.');
  expect(r[9]).toBe("You're 37.");
  expect(r[11]).toBe("You're 38.");
});

it('"I\'m 5 minutes late" is not an age', async () => {
  const [late, age] = await talk(["I'm 5 minutes late", 'how old am I?']);
  expect(late).not.toMatch(/You're 5/);
  expect(age).toBe("You haven't told me how old you are.");
});

it('"my wife is Priya" is asked to keep, and then what you tell of "my wife" is about Priya', async () => {
  const r = await talk(['my wife is Priya', 'yes', 'who is my wife?', 'where does my wife work?', 'my wife works at Shopify', 'where does my wife work?', 'my wife is a doctor', 'what does my wife do?', 'how old is my wife?']);
  expect(r[0]).toBe('Priya, nice. Want me to remember that? (yes or no)');
  expect(r[2]).toBe('Your wife is Priya.');
  expect(r[3]).toBe("You haven't told me where Priya works.");
  expect(r[4]).toBe('Got it: Priya works at Shopify.');
  expect(r[5]).toBe('Priya works at Shopify.');
  expect(r[6]).toBe('Got it. Priya is a doctor.');
  expect(r[7]).toBe('Priya is a doctor.');
  expect(r[8]).toMatch(/^You haven't told me (?:Priya's age|that about Priya)\.$/);
});

it('"my dad is Fine" is how he is, not his name', async () => {
  const [fine] = await talk(['my dad is Fine']);
  expect(fine).not.toMatch(/Fine, nice/);
});

it('shares off and on are worked out the way people mean them', () => {
  const v = (q: string) => { const f = formulaOf(q); return f ? calculate(f) : null; };
  expect(v("what's 20% off 50 dollars")).toBe('40');
  expect(v('50 minus 20%')).toBe('40');
  expect(v('100 plus 13%')).toBe('113');
  expect(v('add 13% tax to 100')).toBe('113');
  expect(v('what is 15% tip on 80')).toBe('12');
  expect(v("what's 20 percent of 50")).toBe('10');
  expect(v('5 - 2')).toBe('3');
});

it('"that\'s wrong" is taken as a correction, not as something to remember', async () => {
  const r = await talk(['what is the capital of Australia?', "that's wrong", "you're wrong"]);
  for (const x of r.slice(1)) {
    expect(x).not.toMatch(/remember/);
    expect(x).toMatch(/Sorry|My mistake/);
  }
});
