// @vitest-environment happy-dom
// The language stage through the ordinary Ask turn (chat.respond): a question in one of the grammar packs is read,
// answered from MindBot's built-in knowledge, and said back in that language by the grammar engine, with its source.
import { beforeEach, expect, it } from 'vitest';
import { generate, joinClauses, PACKS, type Clause } from '../src/developmental/grammar.ts';
import { validPack2, type Pack2 } from '../src/developmental/grammar-engine.ts';

const { respond } = await import('../src/chat');
const src = () => ({ why: [] as string[], docs: async () => [], attached: [], model: false }) as never;
const ask = async (q: string) => ((await respond(q, src())) as { text: string; cites?: { name: string }[] });
beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });

it('answers capital and place questions in Spanish, French, Hindi, Russian and Chinese, with the source', async () => {
  const cases: [string, RegExp][] = [
    ['¿Cuál es la capital de Japón?', /^Tokio es la capital de Japón\. Fuente: Continents/],
    ['¿Es España un país?', /^Sí\. España es un país\./],
    ['¿Dónde está Francia?', /^Francia es un país y está en Europa\./],
    ['Quelle est la capitale de la France ?', /^Paris est la capitale de la France\. Source:/],
    ['फ़्रांस की राजधानी क्या है?', /^पेरिस फ़्रांस की राजधानी है। स्रोत:/],
    ['भारत कहाँ है?', /^भारत देश है और एशिया में है।/],
    ['Какая столица Франции?', /^Париж столица Франции\. Источник:/],
    ['法国的首都是什么？', /^巴黎是法国的首都。/],
    ['日本在哪里？', /^日本是国家，在亚洲。/],
    ['Qual é a capital do Brasil?', /^Brasília é a capital do Brasil\./],
    ['বাংলাদেশের রাজধানী কী?', /^ঢাকা বাংলাদেশের রাজধানী।/],
  ];
  for (const [q, want] of cases) {
    localStorage.clear(); sessionStorage.clear();
    const r = await ask(q);
    expect(r.text, q).toMatch(want);
    expect(r.cites?.[0]?.name, q).toBe('Continents, oceans, countries and capitals');
  }
});

it('says plainly when it cannot read a question, and leaves statements and English alone', async () => {
  expect(JSON.stringify(await ask('¿Cómo se llama tu perro?'))).not.toMatch(/Fuente|built-in knowledge/);
  expect((await ask('What is the capital of France?')).text).toMatch(/^Paris is the capital of France\. From MindBot's built-in knowledge/);
  expect((await ask('Paris es bonita')).text).not.toMatch(/Fuente|entiendo/);
});

it('joins two facts into one English sentence for "where is"', async () => {
  expect((await ask('Where is Japan?')).text).toBe("Japan is in Asia, and its capital is Tokyo. From MindBot's built-in knowledge: Continents, oceans, countries and capitals.");
});

it('grammar: estar for a place, a gendered and owned noun predicate, and joined clauses', () => {
  const base = { polarity: 'positive', modality: 'asserted', act: 'state', tense: 'present' } as const;
  const nm = (word: string) => ({ word, kind: 'name' as const, number: 'sg' as const });
  const say = (l: string, c: Clause) => { const g = generate(PACKS[l], c); return 'error' in g ? g.error : g.sentence; };
  expect(say('es', { ...base, predicate: { lemma: '', kind: 'place' }, args: { subject: nm('Sara'), location: nm('Madrid') } })).toBe('Sara está en Madrid.');
  expect(say('pt', { ...base, predicate: { lemma: '', kind: 'place' }, args: { subject: nm('Sara'), location: nm('Lisboa') } })).toBe('Sara está em Lisboa.');
  expect(say('es', { ...base, predicate: { lemma: 'maestra', kind: 'noun', gender: 'f' }, args: { subject: nm('Sara') } })).toBe('Sara es una maestra.');
  expect(say('fr', { ...base, predicate: { lemma: 'maîtresse', kind: 'noun', gender: 'f' }, args: { subject: nm('Sara') } })).toBe('Sara est une maîtresse.');
  expect(say('zh', { ...base, polarity: 'negative', predicate: { lemma: '', kind: 'place' }, args: { subject: nm('法国'), location: nm('亚洲') } })).toBe('法国不在亚洲。');
  expect(say('hi', { ...base, predicate: { lemma: 'राजधानी', kind: 'noun', gender: 'f', of: nm('भारत') }, args: { subject: nm('दिल्ली') } })).toBe('दिल्ली भारत की राजधानी है।');
  expect(say('en', { ...base, predicate: { lemma: 'capital', kind: 'noun', of: nm('France') }, args: { subject: nm('Paris') } })).toBe('Paris is the capital of France.');
  const happy: Clause = { ...base, predicate: { lemma: 'happy', kind: 'adjective' }, args: { subject: { word: 'self', kind: 'pronoun', number: 'sg', pronoun: 'self' } } };
  const tired: Clause = { ...happy, polarity: 'negative', predicate: { lemma: 'tired', kind: 'adjective' } };
  expect(joinClauses(PACKS.en, happy, tired, { conj: 'but', comma: true })).toBe('I am happy, but I am not tired.');
  const es1: Clause = { ...base, predicate: { lemma: 'maestra', kind: 'noun', gender: 'f' }, args: { subject: nm('Sara') } };
  const es2: Clause = { ...base, predicate: { lemma: '', kind: 'place' }, args: { subject: nm('Sara'), location: nm('Madrid') } };
  expect(joinClauses(PACKS.es, es1, es2, { conj: 'y', drop: true })).toBe('Sara es una maestra y está en Madrid.');
  expect(joinClauses(PACKS.es, es1, es2, { conj: 'pero', drop: true })).toBe('Sara es una maestra pero está en Madrid.');
  /* a place or genitive spec that is malformed is refused */
  expect(validPack2({ ...(PACKS.es as Pack2), genitive: { prep: 'de', case: 'nope' } })).toBe(false);
  expect(validPack2({ ...(PACKS.es as Pack2), place: { forms: { sometimes: 'x' } } })).toBe(false);
  for (const l of ['es', 'fr', 'pt', 'ru', 'hi', 'zh', 'ar', 'bn', 'ur']) expect(validPack2(PACKS[l]), l).toBe(true);
});
