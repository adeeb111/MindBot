// @vitest-environment happy-dom
/* Entity identity through the normal Ask conversation (src/entity-talk.ts, developmental/entities.ts,
   developmental/scope-time.ts): clear merges said so, ambiguity asked, merges undone exactly, identity evidence that
   disagrees blocking a merge, facts with dates, and scope read into parts. */
import { it, expect, beforeEach } from 'vitest';
import { createMindBot } from '../src/index';
import * as Kept from '../src/developmental/paged-store';
import { setSpace } from '../src/space';
import * as E from '../src/developmental/entities';
import * as W from '../src/developmental/scope-time';
import { load } from '../src/entity-talk';

const now = new Date(2026, 11, 11);
const src = { docs: async () => [], attached: [], model: false, now } as never;
const say = async (b: ReturnType<typeof createMindBot>, t: string) => ((await b.respond(t, src)) as { text: string }).text;
beforeEach(() => { localStorage.clear(); sessionStorage.clear(); setSpace('mindbot'); Kept.release(); });

it('Rogers and Rogers Inc. are taken as one when clear, said so, and read through the merge', async () => {
  const bot = createMindBot();
  expect(await say(bot, 'remember Rogers is my ISP')).toMatch(/(?:ISP|internet provider) is Rogers/);
  expect(await say(bot, 'what is my ISP?')).toMatch(/Rogers/);
  const told = await say(bot, 'Rogers Inc. raised prices in 2025');
  expect(told).toMatch(/Rogers Inc\. raised prices in 2025/);
  expect(told).toMatch(/I took Rogers Inc\. to be Rogers \(your ISP\): the same name without "Inc\."/);
  expect(await say(bot, 'did Rogers raise prices?')).toMatch(/^Yes: Rogers Inc\. raised prices in 2025 \(as Rogers Inc\.; I took them to be the same/);
  expect(await say(bot, 'what do you know about Rogers?')).toMatch(/Rogers is your ISP\. Rogers Inc\. raised prices in 2025/);
  const book = load();
  expect(book.merges).toHaveLength(1);
  expect(book.merges[0]).toMatchObject({ by: 'resolver', evidence: ['the same name without "Inc."'] });
});

it('forgetting that two names are the same restores each with exactly its own facts', async () => {
  const bot = createMindBot();
  await say(bot, 'remember Rogers is my ISP');
  await say(bot, 'Rogers Inc. raised prices in 2025');
  const before = load();
  const factsBefore = JSON.stringify(before.facts), entitiesBefore = JSON.stringify(before.entities);
  expect(await say(bot, 'forget that Rogers and Rogers Inc. are the same')).toMatch(/apart again, each with its own facts/);
  const after = load();
  expect(JSON.stringify(after.facts)).toBe(factsBefore);
  expect(JSON.stringify(after.entities)).toBe(entitiesBefore);
  expect(after.merges[0].undone).toBeTruthy();
  expect(await say(bot, 'did Rogers raise prices?')).toMatch(/I don't know\. You haven't told me that Rogers raised prices/);
  expect(await say(bot, 'did Rogers Inc. raise prices?')).toMatch(/^Yes: Rogers Inc\. raised prices in 2025\.$/);
  expect(await say(bot, 'what is my ISP?')).toMatch(/Rogers/);
  /* kept apart from now on: the same clear evidence no longer merges them */
  expect(await say(bot, 'Rogers Inc. raised prices in 2026')).not.toMatch(/I took/);
  expect(load().merges.filter(m => !m.undone)).toHaveLength(0);
  /* and stating that they are one joins them again */
  expect(await say(bot, 'Rogers and Rogers Inc. are the same company')).toMatch(/are the same/);
  expect(await say(bot, 'did Rogers raise prices in 2026?')).toMatch(/^Yes/);
});

it('a name that fits two known things is asked about, and the answer is recorded', async () => {
  const bot = createMindBot();
  await say(bot, 'remember Rogers Communications is my ISP');
  await say(bot, 'remember Rogers Sugar is a sugar company');
  const q = await say(bot, 'Rogers raised prices in 2025');
  expect(q).toBe('Do you mean Rogers Communications (your ISP) or Rogers Sugar (a sugar company)?');
  expect(load().facts).toHaveLength(0);
  expect(await say(bot, 'the ISP')).toMatch(/Got it: Rogers is Rogers Communications \(your ISP\)\. Got it: Rogers raised prices in 2025\./);
  expect(load().merges[0]).toMatchObject({ by: 'you', said: 'the ISP', evidence: ['you said so'] });
  expect(await say(bot, 'did Rogers Communications raise prices?')).toMatch(/^Yes: Rogers raised prices in 2025 \(as Rogers; you said they are the same\)/);
  expect(await say(bot, 'did Rogers Sugar raise prices?')).toMatch(/I don't know/);
});

it('"neither" keeps a different entity, apart from the candidates', async () => {
  const bot = createMindBot();
  await say(bot, 'remember Rogers Communications is my ISP');
  await say(bot, 'remember Rogers Sugar is a sugar company');
  expect(await say(bot, 'Rogers lowered fees in 2024')).toMatch(/^Do you mean/);
  expect(await say(bot, 'neither')).toMatch(/Rogers is a different one, kept apart from Rogers Communications and Rogers Sugar/);
  expect(load().merges).toHaveLength(0);
  expect(load().distinct).toHaveLength(2);
  /* next time "Rogers" is that one, without asking */
  expect(await say(bot, 'did Rogers lower fees?')).toMatch(/^Yes: Rogers lowered fees in 2024\.$/);
});

it('a question about an ambiguous name asks which, then answers', async () => {
  const bot = createMindBot();
  await say(bot, 'remember Rogers Communications is my ISP');
  await say(bot, 'remember Rogers Sugar is a sugar company');
  await say(bot, 'Rogers Sugar raised prices in 2024');
  expect(await say(bot, 'did Rogers raise prices?')).toMatch(/^Do you mean Rogers Communications \(your ISP\) or Rogers Sugar/);
  expect(await say(bot, 'sugar')).toMatch(/^Yes: Rogers Sugar raised prices in 2024/);
});

it('identity evidence that disagrees blocks a merge and says why', async () => {
  const bot = createMindBot();
  await say(bot, 'Sam Carter is from Canada');
  await say(bot, 'Samuel Carter is from Brazil');
  const r = await say(bot, 'Sam Carter and Samuel Carter are the same person');
  expect(r).toMatch(/I can't take Sam Carter and Samuel Carter to be the same: Sam Carter is from Canada but Samuel Carter is from Brazil/);
  expect(load().merges).toHaveLength(0);
  /* and a mention the resolver would have taken as one is kept apart, with the reason */
  await say(bot, 'Alex Smith was born in 1980');
  const b = await say(bot, 'A. Smith was born in 1975');
  expect(b).toMatch(/I kept A\. Smith apart from Alex Smith: A\. Smith was born in 1975 but Alex Smith was born in 1980/);
  expect(load().merges).toHaveLength(0);
});

it('a fact with dates answers in the tense today gives it', async () => {
  const bot = createMindBot();
  expect(await say(bot, 'Sam worked at Acme from 2019 to 2022')).toMatch(/Sam worked at Acme from 2019 to 2022/);
  expect(await say(bot, 'does Sam work at Acme?')).toBe('Not now, as far as I know: Sam worked at Acme from 2019 to 2022.');
  await say(bot, 'Sam has worked at Initech since March 2023');
  expect(await say(bot, 'does Sam work at Initech?')).toBe('Yes: Sam has worked at Initech since March 2023.');
  expect(await say(bot, 'where does Sam work?')).toMatch(/Sam worked at Acme from 2019 to 2022\. Sam has worked at Initech since March 2023/);
  expect(await say(bot, 'does Sam work at Globex?')).toMatch(/^Not that I know of/);
  const f = load().facts[0];
  expect(f).toMatchObject({ rel: 'works at', o: 'Acme', interval: { from: '2019-01-01', to: '2022-12-31' }, when: 'from 2019 to 2022', scoped: { org: 'Acme' }, scope: 'org:Acme' });
});

it('scope is read into parts, through the conversation and from older strings', async () => {
  const bot = createMindBot();
  await say(bot, 'Priya worked at Acme in Ottawa from 2019 to 2021');
  const f = load().facts[0];
  expect(f.scoped).toEqual({ org: 'Acme', place: 'Ottawa' });
  expect(f.scope).toBe('org:Acme;place:Ottawa');
  expect(await say(bot, 'does Priya work at Acme?')).toBe('Not now, as far as I know: Priya worked at Acme in Ottawa from 2019 to 2021.');
  expect(W.parseScope(f.scope)).toEqual({ org: 'Acme', place: 'Ottawa' });
  /* an older scope string keeps its meaning, and comes back unchanged */
  expect(W.parseScope('pdfbrick')).toEqual({ text: 'pdfbrick' });
  expect(W.scopeString(W.parseScope('pdfbrick'))).toBe('pdfbrick');
  expect(W.parseScope('org: Acme; project: Atlas; misc')).toEqual({ org: 'Acme', project: 'Atlas', text: 'misc' });
  expect(W.parseScope('the Atlas project at Acme in Ottawa')).toEqual({ project: 'Atlas', org: 'Acme', place: 'Ottawa' });
  expect(W.parseScope({ org: 'Acme', place: 42 } as never)).toEqual({ org: 'Acme' });
});

it('intervals are validated and parsed from plain words', () => {
  expect(W.parseInterval('from 2019 to 2022')?.interval).toEqual({ from: '2019-01-01', to: '2022-12-31' });
  expect(W.parseInterval('since March 2020')?.interval).toEqual({ from: '2020-03-01' });
  expect(W.parseInterval('until 2 March 2021')?.interval).toEqual({ to: '2021-03-02' });
  expect(W.parseInterval('in February 2024')?.interval).toEqual({ from: '2024-02-01', to: '2024-02-29' });
  expect(W.parseInterval('from 2022 to 2019')).toBeNull();
  expect(W.validInterval({ from: '2023-02-30' })).toBe(false);
  expect(W.validInterval({})).toBe(false);
  expect(W.intervalOf('2025')).toEqual({ from: '2025-01-01', to: '2025-12-31' });
  expect(W.intervalOf('last spring')).toBeNull();
  expect(W.intervalWords({ from: '2020-03-01' })).toBe('since March 2020');
});

it('the resolver scores names with reasons and never merges on a guess', () => {
  expect(E.score('Rogers Inc.', 'Rogers')).toEqual({ score: 0.85, reason: 'the same name without "Inc."' });
  expect(E.score('rogers', 'Rogers').reason).toBe('the same name, written differently');
  expect(E.score("Rogers's", 'Rogers').score).toBe(0.95);
  expect(E.score('Société Générale', 'Societe Generale').score).toBe(0.95);
  expect(E.score('IBM', 'International Business Machines').score).toBe(0.55);
  expect(E.score('Rogers', 'Rogers Communications').score).toBe(0.6);
  expect(E.score('Rogers Communications', 'Rogers').score).toBe(0.6);
  expect(E.score('Rogers Sugar', 'Rogers').score).toBe(0);
  const book = E.emptyBook();
  const a = E.addEntity(book, 'Rogers Communications'), b = E.addEntity(book, 'Rogers Sugar');
  const r = E.resolve(book, 'Rogers');
  expect(r.state).toBe('ambiguous');
  expect(r.candidates.map(c => c.name).sort()).toEqual(['Rogers Communications', 'Rogers Sugar']);
  /* one likely candidate is still asked about */
  const one = E.emptyBook(); E.addEntity(one, 'Rogers Communications');
  expect(E.resolve(one, 'Rogers').state).toBe('ambiguous');
  /* a merge chain is undone exactly, and the records stay */
  const c = E.addEntity(book, 'Rogers');
  E.merge(book, c.id, a.id, { by: 'you', said: 'x', evidence: ['you said so'] });
  const d = E.addEntity(book, 'RCI');
  E.merge(book, d.id, c.id, { by: 'you', said: 'y', evidence: ['you said so'] });
  expect(E.groupOf(book, d.id)).toContain(a.id);
  E.unmerge(book, d.id, a.id, 'z');
  expect(E.groupOf(book, d.id)).not.toContain(a.id);
  expect(book.merges).toHaveLength(2);
  expect(E.groupOf(book, b.id)).toEqual([b.id]);
});
