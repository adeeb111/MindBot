// Builds src/lexicon.json from WordNet 3.0 (Princeton; the npm package wordnet-db) for the 30,000 most frequent English
// words (src/plain-words.json "freq"): which can be verbs, adjectives or adverbs (anything else is read as a noun), and
// for verbs and adjectives, the words that share one of its two most common senses. lessons.ts uses it to find the verb
// in a sentence it has never seen and to match a question asked in other words ("bloom" for "flower"). It is general
// English, never any subject's words.
//
//   npm pack wordnet-db@3.1.14 && tar xzf wordnet-db-3.1.14.tgz
//   node scripts/build-lexicon.mjs path/to/package/dict
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dict = process.argv[2];
if (!dict) throw Error('usage: node scripts/build-lexicon.mjs <wordnet dict folder>');
const freq = JSON.parse(readFileSync(new URL('../src/plain-words.json', import.meta.url), 'utf8')).freq.split(' ');
const top = new Set(freq.filter(w => /^[a-z]+$/.test(w)));
const POS = { n: 'noun', v: 'verb', a: 'adj', r: 'adv' };
const out = { n: [], v: [], a: [], r: [] };
const groups = new Set();
for (const [p, name] of Object.entries(POS)) {
  const index = new Map();
  for (const line of readFileSync(join(dict, `index.${name}`), 'utf8').split('\n')) {
    if (!line || line.startsWith(' ')) continue;
    const f = line.split(' ');
    const lemma = f[0];
    if (!top.has(lemma)) continue;
    const ptrs = Number(f[3]);
    const senses = Number(f[2]);
    const offsets = f.slice(4 + ptrs + 2, 4 + ptrs + 2 + senses);
    index.set(lemma, offsets);
  }
  out[p] = [...index.keys()].sort((a, b) => freq.indexOf(a) - freq.indexOf(b));
  const data = readFileSync(join(dict, `data.${name}`), 'latin1');
  const at = off => { const i = Number(off); return data.slice(i, data.indexOf('\n', i)); };
  for (const [, offs] of index) {
    for (const off of offs.slice(0, 2)) {
      const f = at(off).split(' ');
      const n = parseInt(f[3], 16);
      const words = [];
      for (let k = 0; k < n; k++) words.push(f[4 + k * 2].toLowerCase().replace(/\(.*\)$/, ''));
      const g = [...new Set(words.filter(w => top.has(w)))].sort();
      if (g.length >= 2 && (p === 'v' || p === 'a')) groups.add(`${p}:${g.join(' ')}`);
    }
  }
}
const json = {
  _source: 'Parts of speech and common senses from WordNet 3.0 (Princeton University, via the npm package wordnet-db, built by scripts/build-lexicon.mjs) for the 30,000 most frequent words in src/plain-words.json. WordNet 3.0 Copyright 2006 by Princeton University. All rights reserved. See THIRD-PARTY-NOTICES.md.',
  v: out.v.join(' '), a: out.a.join(' '), r: out.r.join(' '),
  syn: [...groups].sort(),
};
writeFileSync(new URL('../src/lexicon.json', import.meta.url), JSON.stringify(json));
console.log(`verbs ${out.v.length}, adjectives ${out.a.length}, adverbs ${out.r.length}, sense groups ${groups.size}`);
