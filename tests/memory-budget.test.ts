// MindBot is a side feature inside every app, so it must cost little: at most 30 MB of its own while it answers
// ordinary turns and general knowledge, and about 5 MB once a quiet spell has let its things go (idle.ts). Measured
// in separate plain Node processes, the way an app runs it (one esbuild bundle, split so what is not used is not
// loaded), against a Node process that never imported MindBot. "Its own" is private resident memory (RssAnon): the
// pages of Node's own binary and ICU data that a turn touches are shared with every process and are not counted.
// Each figure is the median of three runs, after forced garbage collection. Numbers: docs/PERFORMANCE.md.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { it, expect, beforeAll, afterAll } from 'vitest';

const MB = 1048576;
const LIMIT = { import: 5 * MB, answering: 30 * MB, idleHeap: 5 * MB, noise: 1 * MB };
const child = fileURLToPath(new URL('./budget/child.mjs', import.meta.url));
let dir = '';
type Run = { step: string; own: number; anon: boolean; heap: number; rss: number; firstGeneralMs?: number; general?: string };
const med = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
function measure(step: string) {
  const runs: Run[] = [];
  for (let i = 0; i < 3; i++) runs.push(JSON.parse(execFileSync(process.execPath, ['--expose-gc', child, step, dir], { encoding: 'utf8', timeout: 60000 }).trim().split('\n').pop()!));
  return { own: med(runs.map(r => r.own)), heap: med(runs.map(r => r.heap)), anon: runs[0].anon, last: runs[2] };
}

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'mindbot-budget-'));
  await build({ entryPoints: [fileURLToPath(new URL('../src/index.ts', import.meta.url))], bundle: true, splitting: true, format: 'esm', platform: 'node', outdir: dir, logLevel: 'error' });
}, 60000);
afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });

it('stays within its side-feature budget: importing, answering, and after a quiet spell', () => {
  const base = measure('baseline'), imported = measure('import'), answering = measure('general'), idle = measure('idle');
  const mb = (n: number) => (n / MB).toFixed(1);
  console.log(`MindBot's own memory over Node alone: import +${mb(imported.own - base.own)} MB, answering +${mb(answering.own - base.own)} MB (heap +${mb(answering.heap - base.heap)}), after a quiet spell heap +${mb(idle.heap - base.heap)} MB; first general question ${answering.last.firstGeneralMs} ms`);
  /* it really answered from general knowledge */
  expect(answering.last.general).toMatch(/^Paris is the capital of France/);
  if (base.anon) {
    expect(imported.own - base.own).toBeLessThan(LIMIT.import + LIMIT.noise);
    expect(answering.own - base.own).toBeLessThan(LIMIT.answering + LIMIT.noise);
  }
  expect(idle.heap - base.heap).toBeLessThan(LIMIT.idleHeap + LIMIT.noise);
  /* the first general question reads a small index; it does not install packages */
  expect(answering.last.firstGeneralMs!).toBeLessThan(500);
}, 240000);
