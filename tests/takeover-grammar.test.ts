// @vitest-environment happy-dom
// Proofreading (src/proofread.ts, src/tidy.ts): what it catches, what it leaves alone, how it answers in chat, and
// MindBot's own wording, which must have no sure mistake anywhere in its source.
import { it, expect, beforeEach } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { proofread, proofreadReply, whichIsRight, tidy } from '../src/proofread';
import { tidyOwn } from '../src/tidy';
import { compose } from '../src/compose';
import { respond } from '../src/chat';

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });
const say = async (t: string) => { const r = await respond(t, { docs: async () => [], attached: [], model: false, why: [] } as never); return (r as { text?: string }).text ?? ''; };

it('catches spelling, grammar and punctuation, and fixes them', () => {
  const cases: [string, string][] = [
    ['i could of gone yesterday but i dont have a umbrella.', "I could have gone yesterday but I don't have an umbrella."],
    ['Their is alot of people here.', 'There are a lot of people here.'],
    ['He dont know what your talking about.', "He doesn't know what you're talking about."],
    ['She have a apple and a orange.', 'She has an apple and an orange.'],
    ['They was late becuase of teh rain.', 'They were late because of the rain.'],
    ['This is more better then that one.', 'This is better than that one.'],
    ['I didnt went to the store.', "I didn't go to the store."],
    ['Its a nice day , isnt it?', "It's a nice day, isn't it?"],
    ['You was right,i should of listened.', 'You were right, I should have listened.'],
    ['Does he goes to school?', 'Does he go to school?'],
    ['I is happy.', 'I am happy.'], ['We has finished.', 'We have finished.'], ['There is many reasons.', 'There are many reasons.'],
    ["Between you and I, it's fine.", "Between you and me, it's fine."], ['I have went there twice.', 'I have gone there twice.'],
    ['He wants to loose weight.', 'He wants to lose weight.'], ['I run everyday.', 'I run every day.'], ['The the dog barked.', 'The dog barked.'],
    ['I recieved your mesage tommorow.', 'I received your message tomorrow.'], ["The company lost it's own way.", 'The company lost its own way.'],
    ['Your welcome!', "You're welcome!"], ['an university degree', 'A university degree'], ['a hour later', 'An hour later'],
    ['She want more time.', 'She wants more time.'], ["I didn't do nothing.", "I didn't do anything."], ['Less people came.', 'Fewer people came.'],
  ];
  for (const [bad, good] of cases) expect(proofread(bad).fixed, bad).toBe(good);
});

it('leaves correct English, code, links and file names alone', () => {
  for (const s of [
    "I could have gone yesterday, but I don't have an umbrella.", 'There are a lot of people here.', 'Part I is short.', 'What matters to you is clear.',
    'Does he have a car?', 'Let it go.', 'I had had enough.', 'I knew that that was wrong.', 'Plan A is fine.',
    'A user and an hour and a European and a one-way ticket and an MBA.', 'Open report.pdf and C:\\Users\\me\\a.txt now.',
    'Visit https://example.com/a..b today.', 'Use `a apple` in code.', 'Wait... what?', 'iPhone users like it.', 'e.g. this one.',
    'It was better then, but worse now.', 'Did it work?', 'You can saw the wood.', 'Thank you is not enough.', 'I suggest that he go home.',
    'The 2 files are 1,024 bytes.', 'An NDA and a URL and an HRESULT.', "I'm here; I've seen it.", 'What is inside a .docx file?',
    'Unknown scripts running in it are worth a look.', "He, she and it take a verb with -s.", "What's it like out there?", '3 apples left (5 − 2).',
    'Want me to remember that? (yes or no)',
  ]) expect(proofread(s).issues.filter(i => i.kind !== 'flow').map(i => `${i.said} → ${i.fix}`), s).toEqual([]);
});

it('says what reads better without forcing it', () => {
  const p = proofread('In order to win, we must make a decision at this point in time. The report was written by Sam.');
  expect(p.issues.filter(i => i.kind !== 'flow')).toEqual([]);
  expect(p.issues.map(i => i.fix)).toEqual(expect.arrayContaining(['To ', 'decide ', 'now']));
  expect(p.issues.some(i => /^Passive/.test(i.why))).toBe(true);
  const better = proofreadReply('In order to win the match we basically need to make a decision at this point in time and we really need to train every single day because the other team is very strong and they have been practicing for a long time.', 'better');
  expect(better).toMatch(/^To win the match/);
  expect(better).toMatch(/split in two/);
});

it('answers in chat when asked, and only then', async () => {
  expect(await say('check my grammar: i could of gone')).toMatch(/I could have gone/);
  expect(await say('Proofread this:\nThey was late becuase of teh rain.')).toMatch(/They were late because of the rain\./);
  expect(await say('check the spelling: I recieved it')).toMatch(/received/);
  expect(await say('check my grammar: I could have gone.')).toMatch(/^No mistakes found/);
  expect(await say('make this read better: In order to win, we must make a decision at this point in time.')).toMatch(/^To win, we must decide now\./);
  expect(await say("is it 'a university' or 'an university'?")).toMatch(/^"a university"/);
  expect(await say('check my grammar')).toMatch(/^Send the text after it/);
  /* about grammar, or about files: not text to check */
  expect(await say('what is grammar?')).not.toMatch(/No mistakes|fix/);
  expect(await say('check the spelling in report.pdf')).not.toMatch(/No mistakes|^Send the text/);
  expect(await say('is it a cat or a dog?')).not.toMatch(/^"/);
});

it('which of two is right: only when one is and the other is not', () => {
  expect(whichIsRight('a hour', 'an hour')).toMatch(/^"an hour"/);
  expect(whichIsRight('could of', 'could have')).toMatch(/^"could have"/);
  expect(whichIsRight('a cat', 'a dog')).toBeNull();
});

it('MindBot tidies its own sentences, never what it quotes', () => {
  expect(tidyOwn('you drive a Audi  now')).toBe('You drive an Audi now');
  expect(tidyOwn('It says "a apple" here.')).toBe('It says "a apple" here.');
  expect(tidyOwn('Open a.txt and an MBA form.')).toBe('Open a.txt and an MBA form.');
  expect(tidy('Your bike is a  Trek. it is "teh file" here.')).toBe('Your bike is a Trek. It is "teh file" here.');
  expect(compose({ say: 'facts', facts: [{ s: 'you', rel: 'bike', o: 'Trek' }] } as never, 'full')).toBe('Your bike is a Trek.');
  expect(compose({ say: 'facts', facts: [{ s: 'you', rel: 'phone', o: 'iPhone 15' }] } as never, 'full')).toBe('Your phone is an iPhone 15.');
  expect(compose({ say: 'facts', facts: [{ s: 'you', rel: 'car', o: 'Uber' }] } as never, 'full')).toBe('You drive an Uber.');
});

it('every sentence MindBot can say from its source has no sure mistake', () => {
  const files = (d: string): string[] => readdirSync(d).flatMap(f => { const p = join(d, f); return statSync(p).isDirectory() ? files(p) : /\.ts$/.test(f) ? [p] : []; });
  const found: string[] = [];
  let n = 0;
  for (const f of [...files('src'), ...files('site'), ...files('desktop/ui')]) {
    /* the checker's own examples are mistakes on purpose */
    if (/proofread\.ts$/.test(f)) continue;
    const src = readFileSync(f, 'utf8');
    for (const m of src.matchAll(/(['"`])((?:\\.|(?!\1)[^\\\n])*)\1/g)) {
      let t = m[2];
      if (m[1] === '`') t = t.replace(/\$\{(?:[^{}]|\{[^{}]*\})*\}/g, '\u00a7');
      t = t.replace(/\\'/g, "'").replace(/\\"/g, '"').replace(/\\n/g, '\n');
      /* a sentence a person reads: a capital to start, three words or more, nothing that looks like code */
      if (t.split(/\s+/).length < 3 || !/^\p{Lu}/u.test(t) || /[{}<>=;]|=>|\\[dswb]|\(\?|\|\|/.test(t)) continue;
      n++;
      for (const i of proofread(t, true).issues) if (i.sure && i.kind !== 'flow' && !i.said.includes('\u00a7')) found.push(`${f}: ${t.slice(0, 80)} · ${i.said} → ${i.fix}`);
    }
  }
  expect(n).toBeGreaterThan(1000);
  expect(found).toEqual([]);
});
