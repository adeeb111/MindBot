// @vitest-environment happy-dom
// Recall (src/recall.ts) and the end-of-turn check (chat.ts checked()): what you told MindBot, asked in other words,
// from every store; honest when it wasn't told; never "no folders" for a question that was not about files.
import { it, expect, beforeEach } from 'vitest';
import { respond } from '../src/chat';

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });
const now = new Date(2026, 11, 12, 10, 0);
const say = async (t: string) => { const r = await respond(t, { docs: async () => [], attached: [], model: false, why: [], now } as never); return (r as { text?: string }).text ?? ''; };

it('things about you, asked any way, and nothing claimed that was not said', async () => {
  await say('my phone is a Pixel');
  for (const q of ['what phone do I have?', 'what kind of phone is mine?', 'which phone do I use?']) expect(await say(q), q).toMatch(/Pixel/);
  expect(await say('what colour is my phone?')).not.toMatch(/Pixel/);
});

it('people and places, by year and now, yes or no', async () => {
  await say('Omar lives in Lisbon'); await say('Omar works at Globex');
  expect(await say('which city is Omar in?')).toMatch(/Lisbon/);
  expect(await say('where is Omar?')).toMatch(/Lisbon/);
  expect(await say('who does Omar work for?')).toMatch(/Globex/);
  await say('Sam worked at Acme from 2015 to 2018'); await say('Sam works at Initech');
  expect(await say('where did Sam work in 2016?')).toMatch(/Acme/);
  expect(await say('where did Sam work in 2016?')).not.toMatch(/Initech/);
  expect(await say('where does Sam work now?')).toMatch(/Initech/);
  expect(await say('where does Sam work now?')).not.toMatch(/Acme/);
  expect(await say('did Sam work at Acme in 2020?')).toMatch(/^No\b.*2015 to 2018/);
  expect(await say('did Sam work at Acme in 2016?')).toMatch(/^Yes\b/);
});

it('family and managers, pointing at the person asked about', async () => {
  await say("John is Sarah's father"); await say("Sarah is David's mother");
  expect(await say("who are David's parents?")).toMatch(/Sarah/);
  expect(await say("who is David's father?")).toMatch(/haven't told me/);
});

it('words and taught answers, asked in other words', async () => {
  await say('ETA means estimated time of arrival');
  expect(await say('what does ETA stand for?')).toMatch(/estimated time of arrival/);
  expect(await say('what is ETA short for?')).toMatch(/estimated time of arrival/);
  await say('when I ask where the spare key is, say it is under the blue pot');
  expect(await say('where can I find the spare key?')).toMatch(/blue pot/);
  expect(await say('wheres the spare key')).toMatch(/blue pot/);
  /* a question sharing one word is not the taught one */
  expect(await say('where is the car key?')).not.toMatch(/blue pot/);
});

it('a correction replaces; a new home moves the old one into the past', async () => {
  await say('Priya lives in Lisbon'); await say('no wait, Priya lives in Porto');
  expect(await say('where does Priya live?')).toMatch(/Porto/);
  expect(await say('where does Priya live?')).not.toMatch(/Lisbon/);
  await say('Lena lives in Denver'); await say('Lena lives in Austin');
  expect(await say('where does Lena live?')).toMatch(/lives in Austin/);
  expect(await say('where does Lena live?')).not.toMatch(/lives in Denver/);
});

it('never "no folders" for a question about you or your people; still for one about files', async () => {
  await say('Mia lives in Ottawa');
  for (const q of ['where did Mia work in 2019?', 'what bike do I ride?', 'wheres my spare key']) expect(await say(q), q).not.toMatch(/No folders/);
  expect(await say("what's the total of my invoices?")).toMatch(/No folders|files/);
});
