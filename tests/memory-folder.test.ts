// A large folder must not make MindBot's memory grow: with the folder index on disk (src/folder-index.ts, SQLite
// through src/node.ts sqlitePages), a question loads only the few files that may answer it. Measured the way
// tests/memory-budget.test.ts measures (separate plain Node processes importing one esbuild bundle; private resident
// memory, RssAnon, over a Node process that never imported MindBot), on synthetic folders of 200 and 1,000 text files
// of varied sizes (tests/budget/folder-gen.mjs), each with a fact of its own that the questions ask for.
//   between questions: after the turns, garbage collected, what MindBot keeps for the next question
//   while answering:   the highest figure during the turns, sampled every millisecond by a worker thread
// The old way (every file in memory, given through docs()) is measured too, for docs/PERFORMANCE.md; it is not held
// to the budget. Numbers: docs/PERFORMANCE.md.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { it, expect, beforeAll, afterAll } from 'vitest';

const MB = 1048576;
const child = fileURLToPath(new URL('./budget/folder-child.mjs', import.meta.url));
let dir = '';
type Run = { step: string; n: number; own: number; peak: number; heap: number; anon: boolean; found?: number; sample?: string; ms?: number };
const run = (step: string, n: number, db = '') => JSON.parse(execFileSync(process.execPath, ['--expose-gc', '--no-warnings', child, step, String(n), dir, db], { encoding: 'utf8', timeout: 180000 }).trim().split('\n').pop()!) as Run;
const med = (xs: Run[]) => { const by = (k: 'own' | 'peak') => [...xs].sort((a, b) => a[k] - b[k])[Math.floor(xs.length / 2)][k]; return { ...xs[0], own: by('own'), peak: by('peak') }; };
const measure = (step: string, n: number, db = '', times = 3) => med(Array.from({ length: times }, () => run(step, n, db)));

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'mindbot-folder-mem-'));
  await build({ entryPoints: [fileURLToPath(new URL('../src/index.ts', import.meta.url)), fileURLToPath(new URL('../src/node.ts', import.meta.url)), fileURLToPath(new URL('../src/folder-index.ts', import.meta.url))], bundle: true, splitting: true, format: 'esm', platform: 'node', outdir: dir, logLevel: 'error' });
}, 60000);
afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });

it('keeps a 1,000-file folder on disk: inside the budget, close to an empty folder, and finds facts across the set', () => {
  const db = (n: number) => join(dir, `f${n}.db`);
  for (const n of [0, 200, 1000]) run('prep', n, db(n));
  const base = measure('baseline', 0), empty = measure('index', 0, db(0));
  const i200 = measure('index', 200, db(200)), i1000 = measure('index', 1000, db(1000));
  const d200 = run('docs', 200), d1000 = run('docs', 1000);
  const mb = (n: number) => (n / MB).toFixed(1), over = (r: { own: number }) => r.own - base.own, high = (r: { peak: number }) => r.peak - base.own;
  console.log(`Own memory over Node alone, between questions / while answering (highest): empty folder +${mb(over(empty))} / +${mb(high(empty))} MB; ` +
    `200 files on disk +${mb(over(i200))} / +${mb(high(i200))} (all in memory +${mb(over(d200))} / +${mb(high(d200))}); ` +
    `1,000 files on disk +${mb(over(i1000))} / +${mb(high(i1000))} (all in memory +${mb(over(d1000))} / +${mb(high(d1000))})`);
  /* it really answered, from files across the whole set (the first, a quarter, half, three quarters, the last) */
  expect(i200.found).toBe(5);
  expect(i1000.found).toBe(5);
  expect(i1000.sample).toMatch(/^The zq003vex reference number is K7039/);
  if (!base.anon) return;
  /* inside the 30 MB budget, as memory-budget.test.ts measures (after the turns, garbage collected) */
  expect(over(i1000)).toBeLessThan(30 * MB);
  /* a folder five times larger costs little more, and stays near what an empty folder costs */
  expect(over(i1000) - over(empty)).toBeLessThan(15 * MB);
  expect(over(i1000) - over(i200)).toBeLessThan(6 * MB);
  /* the highest figure while answering stays under the learning ceiling and far under the old way */
  expect(high(i1000)).toBeLessThan(64 * MB);
  expect(high(i1000)).toBeLessThan(high(d1000) / 2);
}, 600000);
