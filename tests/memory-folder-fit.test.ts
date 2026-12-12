// What answering from a folder index on disk costs, held to a ceiling (tests/memory-folder.test.ts measures the same
// and compares it with every file in memory). Separate plain Node processes import one esbuild bundle and answer
// questions about synthetic folders of 200 and 1,000 text files (tests/budget/folder-gen.mjs), each asking for a fact
// only one file holds, from the first file to the last. Private resident memory (RssAnon) over a Node process that
// never imported MindBot:
//   between questions: after the turns, garbage collected
//   while answering:   the highest figure during the turns, sampled every millisecond by a worker thread
// The goal is 30 MB while answering and 12 MB between questions. What is held here is what is reached now (see
// docs/PERFORMANCE.md, "Fitting the folder in the budget"): most of what is left is V8's young generation, sized while
// MindBot's modules load, and the optimizing compiler's memory, neither of which MindBot's code controls.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { it, expect, beforeAll, afterAll } from 'vitest';

const MB = 1048576;
/* the CI runner measures about 3 MB more between questions than a local run (16.2 there, 13.6 here), so 18 */
const CEILING = { answering: 40 * MB, between: 18 * MB };
const child = fileURLToPath(new URL('./budget/folder-child.mjs', import.meta.url));
let dir = '';
type Run = { own: number; peak: number; anon: boolean; found?: number; sample?: string };
const run = (step: string, n: number, db = '') => JSON.parse(execFileSync(process.execPath, ['--expose-gc', '--no-warnings', child, step, String(n), dir, db], { encoding: 'utf8', timeout: 180000 }).trim().split('\n').pop()!) as Run;
const med = (xs: Run[], k: 'own' | 'peak') => [...xs].sort((a, b) => a[k] - b[k])[Math.floor(xs.length / 2)][k];

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'mindbot-folder-fit-'));
  await build({ entryPoints: [fileURLToPath(new URL('../src/index.ts', import.meta.url)), fileURLToPath(new URL('../src/node.ts', import.meta.url)), fileURLToPath(new URL('../src/folder-index.ts', import.meta.url))], bundle: true, splitting: true, format: 'esm', platform: 'node', outdir: dir, logLevel: 'error' });
}, 60000);
afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });

it('answers from 200 and 1,000 files on disk within its ceiling, the smaller folder no dearer, and finds every fact', () => {
  const db = (n: number) => join(dir, `fit${n}.db`);
  const runs = (step: string, n: number, d = '') => Array.from({ length: 3 }, () => run(step, n, d));
  const base = runs('baseline', 0), b = med(base, 'own');
  const out: Record<number, { between: number; answering: number; runs: Run[] }> = {};
  for (const n of [200, 1000]) {
    run('prep', n, db(n));
    const rs = runs('index', n, db(n));
    out[n] = { between: med(rs, 'own') - b, answering: med(rs, 'peak') - b, runs: rs };
  }
  const mb = (x: number) => (x / MB).toFixed(1);
  console.log(`Folder on disk, own memory over Node alone, between questions / while answering (highest): 200 files +${mb(out[200].between)} / +${mb(out[200].answering)} MB; 1,000 files +${mb(out[1000].between)} / +${mb(out[1000].answering)} MB (goal 12 / 30)`);
  /* the answers are right, in every run: the fact of a file from anywhere in the set */
  for (const n of [200, 1000]) for (const r of out[n].runs) expect(r.found, `${n} files`).toBe(5);
  expect(out[1000].runs[0].sample).toMatch(/^The zq003vex reference number is K7039/);
  if (!base[0].anon) return;
  for (const n of [200, 1000]) {
    expect(out[n].answering, `${n} files while answering`).toBeLessThan(CEILING.answering);
    expect(out[n].between, `${n} files between questions`).toBeLessThan(CEILING.between);
  }
  /* a smaller folder costs no more than a larger one (the noise of one run aside) */
  expect(out[200].answering).toBeLessThan(out[1000].answering + 4 * MB);
}, 600000);
