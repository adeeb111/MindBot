// @vitest-environment happy-dom
// Bugs found by talking to MindBot as a new user would (December 2026 takeover): each conversation here failed before.
import { it, expect, beforeEach } from 'vitest';
import { respond, gibberish } from '../src/chat';
import { letGo } from '../src/space';
import { textOf } from './convo/convo';
import type { Doc } from '../src/find';

const now = new Date(2026, 11, 12, 10, 0);
const doc = (name: string, lines: string[]): Doc => ({ path: `/f/${name}`, name, modified: 1, units: lines.map((text, k) => ({ where: `Line ${k + 1}`, text })) });
async function talk(turns: string[], docs: Doc[] = []): Promise<string[]> {
  const out: string[] = [];
  let prev: string | undefined, last: string | undefined;
  for (const say of turns) {
    const r = await respond(say, { docs: async () => docs, attached: [], model: false, prev, lastKind: last, why: [], now });
    out.push(textOf(r)); prev = say; last = r.kind;
  }
  return out;
}
beforeEach(() => { localStorage.clear(); sessionStorage.clear(); letGo(); });

it('a move replaces where you live, and "forget where I live" forgets it', async () => {
  const r = await talk(['I live in Ottawa', 'actually I moved to Toronto', 'where do I live?', 'forget where I live', 'where do I live?', 'forget where I live']);
  expect(r[2]).toMatch(/Toronto/);
  expect(r[3]).toMatch(/forgotten/);
  expect(r[4]).toMatch(/haven't told me where you live/);
  expect(r[5]).toMatch(/nothing to forget/);
});

it('something of someone by name is kept, asked back and forgotten; "my sister" is read as her name', async () => {
  const r = await talk(['my sister is called Anna', 'yes', 'Anna is 31', 'how old is my sister?', "Anna's birthday is March 3", "when is Anna's birthday?", "forget Anna's birthday", "when is Anna's birthday?", 'what did I tell you?']);
  expect(r[3]).toBe('Anna is 31.');
  expect(r[5]).toBe("Anna's birthday is March 3.");
  expect(r[7]).toMatch(/haven't told me Anna's birthday/);
  expect(r[8]).not.toMatch(/·\s*Anna\s*·|You told me: My/);
});

it('says a favourite colour whole, and its own name', async () => {
  const r = await talk(['my favourite colour is blue', "what's my favourite colour?", "what's your name?"]);
  expect(r[1]).toBe('Your favourite colour is blue.');
  expect(r[2]).toMatch(/MindBot/);
});

it('"forget everything" asks first, then forgets what you told it', async () => {
  const r = await talk(['my name is Priya', 'my car is a Honda', 'forget everything', 'yes, forget everything', 'what car do I have?', "what's my name?"]);
  expect(r[2]).toMatch(/can't be undone/);
  expect(r[3]).toMatch(/forgotten everything/);
  expect(r[4]).not.toMatch(/Honda/);
  expect(r[5]).not.toMatch(/Priya/);
  /* anything else in between cancels it */
  localStorage.clear(); sessionStorage.clear(); letGo();
  const s = await talk(['my car is a Honda', 'forget everything', 'what is 2+2', 'yes', 'what car do I have?']);
  expect(s[4]).toMatch(/Honda/);
});

it('reasons over who is older or taller, and refuses an order that turns round', async () => {
  const r = await talk(['Sam is older than Kim', 'Kim is older than Lee', 'who is the oldest?', 'is Lee older than Sam?', 'is Sam older than Lee?', 'who is the youngest', 'Lee is older than Sam']);
  expect(r[2]).toMatch(/^Sam is the oldest/);
  expect(r[3]).toMatch(/^No/);
  expect(r[4]).toMatch(/^Yes, through Kim/);
  expect(r[5]).toMatch(/^Lee is the youngest/);
  expect(r[6]).toMatch(/doesn't fit/);
  localStorage.clear(); letGo();
  expect((await talk(['Ann is 40', 'Bo is 30', 'who is the oldest?']))[2]).toMatch(/^Ann is the oldest/);
});

it('works sums typed in words, roots and units without a spreadsheet engine', async () => {
  const r = await talk(['sqrt of 144', 'what is three plus four', 'how much is 20 dollars plus 15 dollars', 'convert 10 km to miles', 'how many cm in an inch', 'convert 5 kg to miles', '5 cubed']);
  expect(r.slice(0, 5)).toEqual(['12', '7', '35', '6.213711922', '2.54']);
  expect(r[5]).toMatch(/couldn't work that sum out/);
  expect(r[6]).toBe('125');
});

it('answers dates from the clock', async () => {
  const r = await talk(["what's the date tomorrow?", 'what day was yesterday?', 'what day of the week was 2026-01-01?', 'what day is Christmas', 'what date was 3 weeks ago']);
  expect(r[0]).toBe('Tomorrow is Sunday, December 13, 2026.');
  expect(r[1]).toBe('Yesterday was Friday, December 11, 2026.');
  expect(r[2]).toBe('January 1, 2026 was a Thursday.');
  expect(r[3]).toMatch(/December 25, 2026 will be a Friday/);
  expect(r[4]).toMatch(/November 21, 2026/);
});

it('a question is not small talk, a feeling is met kindly, a mashed key is not a statement', async () => {
  const r = await talk(['what is the boiling point of water?', "i'm feeling sad today", 'i hate my job', 'asdfghjkl', 'I have 5 apples and eat 2. how many are left?']);
  expect(r[0]).not.toMatch(/water nearby/);
  expect(r[1]).toMatch(/sorry|hard/i);
  expect(r[2]).toMatch(/sorry|hard/i);
  expect(r[3]).toMatch(/didn't catch/);
  expect(r[4]).toMatch(/^3 apples left/);
  expect(['hmm', 'ok', 'lol', 'gm', 'idk', 'I'].map(gibberish)).toEqual([false, false, false, false, false, false]);
});

it('follows "and of Germany?" and answers a labelled line in a file', async () => {
  const r = await talk(['what is the capital of France?', 'and of Germany?', 'what about Japan?']);
  expect(r[1]).toMatch(/Berlin/);
  expect(r[2]).toMatch(/Tokyo/);
  const lease = [doc('lease.txt', ['Lease for 12 Elm Street', 'Monthly rent: $1,850', 'Landlord: Mark Chen', 'Tenant: Jo Park'])];
  const f = await talk(['who is the landlord?', 'who is the tenant?'], lease);
  expect(f[0]).toMatch(/Mark Chen/);
  expect(f[1]).toMatch(/Jo Park/);
});
