/* Study passes in a worker (src/worker.ts): a pass runs in a Node worker thread made for it and terminated after it,
   so the heap it built goes with the thread. Measured the way tests/memory-modes.test.ts measures (separate plain
   Node processes importing one esbuild bundle; RssAnon over a Node process that never imported MindBot; medians of
   three runs after forced garbage collection). The same pass in the app's thread (isolate: false) is measured beside
   it: both must give the very same reports. Numbers: docs/PERFORMANCE.md, "Study in a worker". */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { it, expect, beforeAll, afterAll } from 'vitest';
import { BUDGET_MB } from '../src/index';

const MB = 1048576;
const child = fileURLToPath(new URL('./budget/worker-child.mjs', import.meta.url));
let dir = '';
type Run = { step: string; own: number; peak: number; heap: number; anon: boolean; ms?: number; mode?: string; reports?: unknown[] };
const med = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
function measure(step: string) {
  const runs: Run[] = [];
  for (let i = 0; i < 3; i++) runs.push(JSON.parse(execFileSync(process.execPath, ['--expose-gc', child, step, dir], { encoding: 'utf8', timeout: 120000 }).trim().split('\n').pop()!));
  return { own: med(runs.map(r => r.own)), peak: med(runs.map(r => r.peak)), heap: med(runs.map(r => r.heap)), ms: med(runs.map(r => r.ms ?? 0)), anon: runs[0].anon, last: runs[2] };
}

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'mindbot-worker-'));
  await build({ entryPoints: [fileURLToPath(new URL('../src/index.ts', import.meta.url))], bundle: true, splitting: true, format: 'esm', platform: 'node', outdir: dir, logLevel: 'error' });
}, 60000);
afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });

it('a study pass in a worker gives the same reports and leaves the heap where it was before any use', () => {
  const base = measure('baseline'), fresh = measure('fresh');
  const learning = measure('learning-worker'), learningHere = measure('learning-thread');
  const deep = measure('deep-worker'), deepHere = measure('deep-thread');
  const mb = (n: number) => (n / MB).toFixed(1);
  console.log(`Study in a worker (own over Node alone): before use +${mb(fresh.own - base.own)} MB (heap ${mb(fresh.heap)}); ` +
    `learning highest +${mb(learning.peak - base.own)}, after +${mb(learning.own - base.own)} (heap ${mb(learning.heap)}), ${learning.ms} ms, in-thread after +${mb(learningHere.own - base.own)} (heap ${mb(learningHere.heap)}), ${learningHere.ms} ms; ` +
    `deep highest +${mb(deep.peak - base.own)}, after +${mb(deep.own - base.own)} (heap ${mb(deep.heap)}), ${deep.ms} ms, in-thread after +${mb(deepHere.own - base.own)} (heap ${mb(deepHere.heap)}), ${deepHere.ms} ms`);
  /* the same study, wherever it ran */
  expect(learning.last.reports!.length).toBe(4);
  expect(learning.last.reports).toEqual(learningHere.last.reports);
  expect(deep.last.reports!.length).toBe(16);
  expect(deep.last.reports).toEqual(deepHere.last.reports);
  expect([learning.last.mode, deep.last.mode]).toEqual(['dormant', 'dormant']);
  /* the heap is back within a megabyte and a half of before any use (in-thread it keeps about 5 MB more) */
  expect(learning.heap - fresh.heap).toBeLessThan(1.5 * MB);
  expect(deep.heap - fresh.heap).toBeLessThan(1.5 * MB);
  expect(learning.heap).toBeLessThan(learningHere.heap - 2 * MB);
  if (!base.anon) return;
  expect(learning.peak - base.own).toBeLessThan(BUDGET_MB.learning * MB);
  expect(deep.peak - base.own).toBeLessThan(BUDGET_MB['deep-study'] * MB);
  /* private memory after the pass: the C allocator keeps some of what the worker's thread freed (docs/PERFORMANCE.md),
     and how much varies from run to run (10 to 22 MB after learning), so these bounds are loose: below what an
     in-thread pass left before (23.8 MB after learning, 24.4 to 31.7 MB after deep study) */
  expect(learning.own - base.own).toBeLessThan(24 * MB);
  expect(deep.own - base.own).toBeLessThan(30 * MB);
}, 600000);
