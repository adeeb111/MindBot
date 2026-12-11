// @vitest-environment happy-dom
// General knowledge, open set: everyday questions answered from the education packages MindBot comes with
// (education/*.json), through the ordinary Ask turn (chat.respond), with no files. Scored and printed like the
// academies; the score may not fall below its floor, and the floor may rise, never fall.
//
// These questions were written from the package data (the facts in education/*.json) BEFORE the question reader in
// src/general.ts was written, so they test what people ask, not the reader's own patterns. Don't reword them to fit
// the reader; add new ones instead.
//
// "known": the reply must answer from a package and match. "unknown": nothing in the packages settles it, so the
// reply must not claim package knowledge (it falls through to the old reply).
import { it, expect } from 'vitest';
const { respond } = await import('../../src/chat');

const KNOWN: [string, RegExp][] = [
  ['What is the capital of France?', /Paris/],
  ["what's the capital of Japan", /Tokyo/],
  ['What is the capital city of Bangladesh?', /Dhaka/],
  ['What is the capital of Australia?', /Canberra/],
  ['Is Ottawa the capital of Canada?', /^Yes/],
  ['How many days are in April?', /\b30\b/],
  ['how many days in february', /\b28\b/],
  ['What does CPU stand for?', /central processing unit/i],
  ['what does DNS stand for', /domain name system/i],
  ['Is 7 a prime number?', /^Yes/],
  ['Is 9 a prime number?', /^No/],
  ['Is 4 prime?', /^No/],
  ['is 13 an odd number', /^Yes/],
  ['Is Mars a planet?', /^Yes/],
  ['Is Pluto a planet?', /^No/],
  ['Is Asia a continent?', /^Yes/],
  ['Is a whale a fish?', /^No/],
  ['Is a whale a mammal?', /^Yes/],
  ['What is the chemical symbol for gold?', /\bAu\b/],
  ['What is the atomic number of carbon?', /\b6\b/],
  ['What is the chemical formula of water?', /H2O/i],
  ['How many moons does Mars have?', /\b(?:2|two)\b/i],
  ['What is the largest planet?', /Jupiter/],
  ['What is the largest ocean?', /Pacific/],
  ['What is the smallest planet?', /Mercury/],
  ['What is a baby dog called?', /puppy/i],
  ['What sound does a cow make?', /moo/i],
  ['What is the opposite of hot?', /cold/i],
  ['What month comes after March?', /April/],
  ['What day comes after Friday?', /Saturday/],
  ['What port does SSH use?', /\b22\b/],
  ['How many sides does a hexagon have?', /\b(?:6|six)\b/i],
  ['Which continent is Brazil in?', /South America/],
  ['Is Kenya in Africa?', /^Yes/],
  ['Does France border Spain?', /^Yes/],
  ['Is a square a rectangle?', /^Yes/],
  ['What is a hammer used for?', /nails/i],
  ['Is Paris in Europe?', /^Yes/],
  ['Is Ottawa in North America?', /^Yes/],
  ['Is a square a polygon?', /^Yes/],
  ['Is a whale an animal?', /^Yes/],
];
const UNKNOWN = [
  'What is the capital of Atlantis?',
  'What does XYZQ stand for?',
  'Is 1000003 a prime number?',
  'How many moons does Neptune have?',
  'Is Paris the capital of Germany?',
  'What sound does a giraffe make?',
  'Who is the president of France?',
  'Is a whale a planet?',
];
const FLOOR = 49;
const FROM = /built-in knowledge/i;

it('General knowledge: open set', async () => {
  const src = { why: [], docs: async () => [], attached: [], model: false } as never;
  const failed: string[] = [];
  let known = 0, unknown = 0;
  for (const [q, want] of KNOWN) {
    localStorage.clear(); sessionStorage.clear();
    const r = await respond(q, src) as { text?: string };
    const text = r.text ?? JSON.stringify(r);
    if (want.test(text) && FROM.test(text)) known++; else failed.push(`known: ${q} → ${text}`);
  }
  for (const q of UNKNOWN) {
    localStorage.clear(); sessionStorage.clear();
    const r = await respond(q, src) as { text?: string };
    const text = r.text ?? JSON.stringify(r);
    if (!FROM.test(text)) unknown++; else failed.push(`unknown: ${q} → ${text}`);
  }
  const total = known + unknown;
  process.stderr.write(`\nGeneral knowledge (open)\n  known      ${known}/${KNOWN.length}\n  unknown    ${unknown}/${UNKNOWN.length}\n  total ${total}/${KNOWN.length + UNKNOWN.length}\n`);
  for (const f of failed) process.stderr.write(`  × ${f}\n`);
  expect(total).toBeGreaterThanOrEqual(FLOOR);
}, 120_000);
