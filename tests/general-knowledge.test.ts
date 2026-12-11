// @vitest-environment happy-dom
// MindBot's built-in knowledge in the ordinary Ask turn (src/general.ts, hooked into chat.respond): questions the
// education packages answer, with the package named; questions they don't answer keep the old reply; files win; and
// nothing is loaded until a turn needs it.
import { it, expect, beforeEach } from 'vitest';
import { generalBuilt } from '../src/general';
const { respond } = await import('../src/chat');

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });
type R = { kind: string; text?: string; cites?: { name: string; path: string }[] };
const ask = (q: string, docs: unknown[] = [], prev?: string) => respond(q, { why: [], docs: async () => docs, attached: [], model: false, prev } as never) as Promise<R>;

it('importing the chat, and turns the old path answers, never build the general mind', async () => {
  expect(generalBuilt()).toBe(false);
  await ask('hi');
  await ask('John manages Sarah');
  await ask('who manages Sarah?');
  expect(generalBuilt()).toBe(false);
});

it('answers from the packages, naming the package', async () => {
  const r = await ask('What is the capital of France?');
  expect(r.kind).toBe('answer');
  expect(r.text).toMatch(/^Paris is the capital of France\. From MindBot's built-in knowledge: Continents, oceans, countries and capitals\.$/);
  expect(r.cites?.[0].name).toBe('Continents, oceans, countries and capitals');
  expect(generalBuilt()).toBe(true);
  expect((await ask('Is 9 a prime number?')).text).toMatch(/^No\. 9 is not a prime number\. From MindBot's built-in knowledge: Numbers, shapes and measures/);
  expect((await ask('is 7 a prime number')).text).toMatch(/^Yes\. 7 is a prime number/);
  expect((await ask('how many days in february?')).text).toMatch(/^February has 28 days \(29 in a leap year\)/);
  expect((await ask('What does CPU stand for?')).text).toMatch(/^CPU stands for central processing unit/);
});

it('what the packages do not settle keeps the old reply', async () => {
  const old = "I don't know that. I only know what you tell me and what's in the files you add.";
  expect((await ask('What is the capital of Atlantis?')).text).toBe(old);
  expect((await ask('Is Paris the capital of Germany?')).text).toBe(old);
  expect((await ask('Is a whale a planet?')).text).toBe(old);
  /* a statement is never answered from a package */
  expect((await ask('Paris is the capital of France')).text).not.toMatch(/built-in knowledge/);
});

it('files you added win over the packages', async () => {
  const notes = { path: '/d/atlas.txt', name: 'atlas.txt', modified: 1, units: [{ where: 'Line 1', text: 'The capital of France is Lyon in this story.' }] };
  const r = await ask('what is the capital of France?', [notes]);
  expect(r.text ?? '').not.toMatch(/built-in knowledge/);
  expect(JSON.stringify(r)).toMatch(/atlas\.txt/);
});

it('"where did that come from?" names the package; "and Japan?" follows on', async () => {
  const first = await ask('What is the capital of France?');
  expect(first.text).toMatch(/Paris/);
  expect((await ask('where did that come from?', [], 'What is the capital of France?')).text).toBe("From Continents, oceans, countries and capitals (MindBot's built-in knowledge).");
  await ask('What is the capital of France?');
  expect((await ask('and Japan?', [], 'What is the capital of France?')).text).toMatch(/^Tokyo is the capital of Japan/);
  expect((await ask('what about Kenya?', [], 'and Japan?')).text).toMatch(/^Nairobi is the capital of Kenya/);
});

it('works things out with the general rules, from the packages and from what you said', async () => {
  expect((await ask('Is Paris in Europe?')).text).toBe("Yes. Paris is in Europe: Paris is the capital of France, and France is in Europe. Worked out from MindBot's built-in knowledge: Continents, oceans, countries and capitals.");
  expect((await ask('Is a whale an animal?')).text).toMatch(/^Yes\. A whale is an animal: a whale is a mammal, and every mammal is an animal\./);
  await ask('I live in Ottawa');
  expect((await ask('Do I live in North America?')).text).toMatch(/^Yes\. You live in North America: you live in Ottawa, and Ottawa is the capital of Canada, and Canada is in North America\. Worked out from what you told me and MindBot's built-in knowledge/);
});
