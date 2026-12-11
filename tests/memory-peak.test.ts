// The highest memory, not only what is left after garbage collection: tests/memory-budget.test.ts and
// tests/memory-modes.test.ts measure after a forced collection (and sample on the main thread, which cannot sample
// inside a turn). Here a worker thread samples private resident memory (RssAnon) every millisecond while MindBot
// answers an ordinary conversation and while it studies, and the highest figure must stay within each mode's budget:
// normal 30 MB, learning 64 MB, deep study 128 MB (over a Node process that never imported MindBot, with the same
// sampler). Numbers: docs/PERFORMANCE.md.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { it, expect, beforeAll, afterAll } from 'vitest';
import { BUDGET_MB } from '../src/modes';

const MB = 1048576, NOISE = 1 * MB;
const child = fileURLToPath(new URL('./budget/peak-child.mjs', import.meta.url));
let dir = '';
type Run = { step: string; own: number; peak: number; anon: boolean; general?: string; reason?: string; files?: string; studied?: number };
const med = (xs: Run[]) => ({ ...xs[0], peak: [...xs].sort((a, b) => a.peak - b.peak)[Math.floor(xs.length / 2)].peak, own: [...xs].sort((a, b) => a.own - b.own)[Math.floor(xs.length / 2)].own, last: xs[xs.length - 1] });
const measure = (step: string) => med(Array.from({ length: 3 }, () => JSON.parse(execFileSync(process.execPath, ['--expose-gc', '--no-warnings', child, step, dir], { encoding: 'utf8', timeout: 180000 }).trim().split('\n').pop()!) as Run));

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'mindbot-peak-'));
  await build({ entryPoints: [fileURLToPath(new URL('../src/index.ts', import.meta.url))], bundle: true, splitting: true, format: 'esm', platform: 'node', outdir: dir, logLevel: 'error' });
}, 60000);
afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });

it('stays within each mode\'s budget at its highest, answering and studying', () => {
  const base = measure('baseline'), normal = measure('normal'), learning = measure('learning'), deep = measure('deep-study');
  const mb = (n: number) => (n / MB).toFixed(1), high = (r: Run) => r.peak - base.own;
  console.log(`Highest own memory (sampled every ms): answering +${mb(high(normal))} MB, a study pass +${mb(high(learning))} MB, deep study +${mb(high(deep))} MB`);
  expect(normal.last.general).toMatch(/^Paris is the capital of France/);
  expect(normal.last.files).toMatch(/quokka is a marsupial/i);
  expect(learning.last.studied).toBeGreaterThan(0);
  expect(deep.last.studied).toBeGreaterThan(learning.last.studied!);
  if (!base.anon) return;
  expect(high(normal)).toBeLessThan(BUDGET_MB.normal * MB + NOISE);
  expect(high(learning)).toBeLessThan(BUDGET_MB.learning * MB + NOISE);
  expect(high(deep)).toBeLessThan(BUDGET_MB['deep-study'] * MB + NOISE);
}, 600000);
