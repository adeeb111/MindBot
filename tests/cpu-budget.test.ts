// MindBot runs inside every app as a side feature, often on modest laptops, so a turn must cost little CPU and a
// quiet MindBot must cost none. Measured in separate plain Node processes, the way an app runs it (one esbuild bundle
// of src/index.ts, split), by CPU time (process.cpuUsage: user + system), not the wall clock, so a busy test machine
// slows the run without failing it. Each figure is the best of two runs. The limits are about ten times what a turn
// costs on a 2-core cloud machine: they catch a regression (a regex compiled every turn, a word list read every turn,
// a timer left running), not a slower computer. Numbers: docs/PERFORMANCE.md, "CPU".
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { it, expect, beforeAll, afterAll } from 'vitest';

const child = fileURLToPath(new URL('./budget/cpu-child.mjs', import.meta.url));
let dir = '';
type Turns = { coldCpu: number; firstTurnCpu: number; first: Record<string, number>; p50: Record<string, number>; p95: Record<string, number>; text: Record<string, string> };
type Idle = { idleCpu: number; liveHandles: string[]; timers: number };
const run = <T>(step: string, arg: string): T => JSON.parse(execFileSync(process.execPath, [child, step, dir, arg], { encoding: 'utf8', timeout: 120000 }).trim().split('\n').pop()!) as T;
/* the lower of two runs, figure by figure: a figure only a loaded machine reaches once is not MindBot's */
const best = (a: Record<string, number>, b: Record<string, number>) => Object.fromEntries(Object.keys(a).map(k => [k, Math.min(a[k], b[k])]));

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'mindbot-cpu-'));
  await build({ entryPoints: [fileURLToPath(new URL('../src/index.ts', import.meta.url))], bundle: true, splitting: true, format: 'esm', platform: 'node', outdir: dir, logLevel: 'error' });
}, 60000);
afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });

it('answers each kind of turn within its CPU budget, cold and steady', () => {
  const a = run<Turns>('turns', '40'), b = run<Turns>('turns', '40');
  const p95 = best(a.p95, b.p95), first = best(a.first, b.first), cold = Math.min(a.coldCpu, b.coldCpu);
  console.log(`CPU: cold start ${cold.toFixed(0)} ms; first turn ${JSON.stringify(first)}; steady p95 ${JSON.stringify(p95)}`);
  /* it really answered each kind */
  expect(a.text.general).toMatch(/^Paris is the capital of France/);
  expect(a.text.date).toMatch(/^It's /);
  expect(a.text.files).toMatch(/quokka/i);
  /* import, createMindBot and the first turn (which loads the chat modules and the word tables) */
  expect(cold).toBeLessThan(1000);
  /* the first general question reads a small index; the first files question reads three small notes */
  expect(first.general).toBeLessThan(400);
  expect(first.files).toBeLessThan(400);
  for (const k of ['greeting', 'sum', 'date', 'remember', 'reasoned', 'spanish']) expect(first[k], k).toBeLessThan(400);
  /* steady state: an ordinary turn costs about a millisecond, a general or reasoned one a few */
  for (const k of ['greeting', 'sum', 'date', 'remember']) expect(p95[k], k).toBeLessThan(15);
  for (const k of ['general', 'reasoned', 'spanish', 'files']) expect(p95[k], k).toBeLessThan(30);
  /* a 4,000-character message is read only so far, so it cannot hold up a turn */
  expect(p95.long).toBeLessThan(60);
}, 240000);

it('does no work while quiet: no CPU, no timer left running', () => {
  const i = run<Idle>('idle', '3000');
  console.log(`CPU while quiet for 3 s: ${i.idleCpu} ms; live handles: ${JSON.stringify(i.liveHandles)}; timers: ${i.timers}`);
  expect(i.idleCpu).toBeLessThan(50);
  /* every timer MindBot sets is unref'd or cleared: none keeps the process alive */
  expect(i.liveHandles).toEqual([]);
}, 120000);
