// MindBot's four operating modes (src/modes.ts) and what each costs of its own memory, measured the way
// tests/memory-budget.test.ts measures (separate plain Node processes importing one esbuild bundle; private resident
// memory, RssAnon, over a Node process that never imported MindBot; medians of three runs after forced garbage
// collection). Budgets: dormant 5 MB, normal 30 MB, learning 64 MB, deep study 128 MB. Learning never starts during a
// turn or while the host is busy. With a store from src/node.ts, what MindBot keeps is on disk, not in RAM.
// Numbers: docs/PERFORMANCE.md.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { it, expect, beforeAll, afterAll, describe } from 'vitest';
import { createMindBot, BUDGET_MB } from '../src/index';
import { sqliteStorage } from '../src/node';

/* storage as a plain Node host gives it (no browser here, so node:sqlite can be loaded) */
function memory(): Storage { const m = new Map<string, string>(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => { m.set(k, String(v)); }, removeItem: k => { m.delete(k); }, clear: () => m.clear(), key: i => [...m.keys()][i] ?? null, get length() { return m.size; } } as Storage; }
const g = globalThis as { localStorage?: Storage; sessionStorage?: Storage };
g.localStorage ??= memory(); g.sessionStorage ??= memory();
const MB = 1048576, NOISE = 1 * MB;
const child = fileURLToPath(new URL('./budget/modes-child.mjs', import.meta.url));
let dir = '';
type Run = { step: string; modes?: string[]; own: number; peak: number; heap: number; anon: boolean; general?: string; reason?: string; spanish?: string; files?: string; studied?: number };
const med = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
function measure(step: string) {
  const runs: Run[] = [];
  for (let i = 0; i < 3; i++) runs.push(JSON.parse(execFileSync(process.execPath, ['--expose-gc', child, step, dir], { encoding: 'utf8', timeout: 120000 }).trim().split('\n').pop()!));
  return { own: med(runs.map(r => r.own)), peak: med(runs.map(r => r.peak)), heap: med(runs.map(r => r.heap)), anon: runs[0].anon, last: runs[2] };
}

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'mindbot-modes-'));
  await build({ entryPoints: [fileURLToPath(new URL('../src/index.ts', import.meta.url))], bundle: true, splitting: true, format: 'esm', platform: 'node', outdir: dir, logLevel: 'error' });
}, 60000);
afterAll(() => { if (dir) rmSync(dir, { recursive: true, force: true }); });

describe('memory per mode', () => {
  it('stays within each mode\'s budget and gives memory back when a mode ends', () => {
    const base = measure('baseline'), fresh = measure('dormant-fresh'), normal = measure('normal'), after = measure('dormant-after');
    const learning = measure('learning'), deep = measure('deep-study');
    const mb = (n: number) => (n / MB).toFixed(1);
    const over = (r: { own: number }) => r.own - base.own;
    console.log(`MindBot's own memory per mode: dormant (before a turn) +${mb(over(fresh))} MB; normal +${mb(over(normal))} MB (highest +${mb(normal.peak - base.own)}); ` +
      `dormant after a quiet spell +${mb(over(after))} MB (heap +${mb(after.heap - base.heap)}); learning highest +${mb(learning.peak - base.own)}, after +${mb(over(learning))} MB; ` +
      `deep study highest +${mb(deep.peak - base.own)}, after +${mb(over(deep))} MB`);
    /* each mode answered or studied for real */
    expect(fresh.last.modes).toEqual(['dormant']);
    expect(normal.last.modes).toEqual(['dormant', 'normal']);
    expect(normal.last.general).toMatch(/^Paris is the capital of France/);
    expect(normal.last.reason).toMatch(/^Yes\. Ottawa is in North America/);
    expect(normal.last.spanish).toMatch(/^París es la capital de Francia/);
    expect(normal.last.files).toMatch(/zoo\.txt says .A quokka is a marsupial/);
    expect(after.last.modes).toEqual(['dormant', 'normal', 'dormant']);
    expect(learning.last.studied).toBeGreaterThan(0);
    expect(learning.last.modes).toEqual(['dormant', 'dormant']);
    expect(deep.last.studied).toBeGreaterThan(learning.last.studied!);
    expect(deep.last.modes).toEqual(['dormant', 'dormant']);
    if (!base.anon) return;
    expect(over(fresh)).toBeLessThan(BUDGET_MB.dormant * MB + NOISE);
    expect(normal.peak - base.own).toBeLessThan(BUDGET_MB.normal * MB + NOISE);
    expect(learning.peak - base.own).toBeLessThan(BUDGET_MB.learning * MB + NOISE);
    expect(deep.peak - base.own).toBeLessThan(BUDGET_MB['deep-study'] * MB + NOISE);
    /* when a mode ends its memory goes back: what a conversation built, after a quiet spell; what a study pass used,
       when it ends. What stays after a conversation is the code of the modules it loaded, which a JavaScript engine
       cannot unload; after a study pass, the C library keeps some of the memory V8's compiler used, freed but not yet
       given back to the system (docs/PERFORMANCE.md). The heap itself is back near where a conversation leaves it. */
    expect(over(after)).toBeLessThan(over(normal) - 4 * MB);
    expect(after.heap - base.heap).toBeLessThan(8 * MB);
    expect(learning.heap - base.heap).toBeLessThan(8 * MB);
    expect(over(learning)).toBeLessThan(learning.peak - base.own);
    expect(deep.heap - base.heap).toBeLessThan(8 * MB);
    expect(over(deep)).toBeLessThan(deep.peak - base.own - 20 * MB);
  }, 600000);
});

describe('when learning may run', () => {
  const none = { docs: async () => [], attached: [], model: false };
  it('never while the host is busy', async () => {
    const bot = createMindBot({ host: { busy: () => true }, space: 'modes-busy', idleMs: 0 });
    const r = await bot.study({ slices: 2 });
    expect(r).toEqual([{ ran: false, reviewed: 0, waited: 'busy' }]);
    expect(bot.mode().mode).not.toMatch(/learning|deep-study/);
  });
  it('never during a turn: a study asked for while a turn runs waits, and the mode stays normal', async () => {
    const bot = createMindBot({ space: 'modes-turn', idleMs: 0 });
    const turn = bot.respond('hello', none);
    const study = bot.study({ slices: 1, deep: true });
    const during = bot.mode();
    await turn;
    expect(await study).toEqual([{ ran: false, reviewed: 0, waited: 'busy' }]);
    expect(during).toMatchObject({ mode: 'normal', budgetMb: 30 });
  });
  it('a study pass started when idle runs as learning, then lets go and is dormant again', async () => {
    const bot = createMindBot({ space: 'modes-idle', idleMs: 0 });
    const seen: string[] = [];
    const host = { busy: () => { seen.push(bot2.mode().mode); return false; } };
    const bot2 = createMindBot({ host, space: 'modes-idle2', idleMs: 0 });
    const r = await bot2.study({ slices: 1 });
    expect(r[0].ran).toBe(true);
    expect(seen).toContain('learning');
    expect(bot2.mode()).toMatchObject({ mode: 'dormant', budgetMb: 5 });
    void bot;
  });
});

describe('long-term memory on disk (Node hosts)', () => {
  it('keeps what you told it in the SQLite file the app gave, not in RAM, and reads it back in a new MindBot', async () => {
    const at = mkdtempSync(join(tmpdir(), 'mindbot-store-'));
    try {
      localStorage.clear();
      const store = sqliteStorage(join(at, 'mind.db'));
      const none = { docs: async () => [], attached: [], model: false };
      const one = createMindBot({ space: 'modes-disk', store, idleMs: 0 });
      await one.respond('remember my city is Ottawa', none);
      expect(store.keys('modes-disk.').length).toBeGreaterThan(0);
      expect(Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)!).filter(k => k.startsWith('modes-disk.'))).toEqual([]);
      expect(store.keys('modes-disk.').some(k => /Ottawa/.test(store.getItem(k) ?? ''))).toBe(true);
      store.close();
      /* another MindBot's turn in between, so nothing of the first is still held in memory */
      await createMindBot({ space: 'modes-other', idleMs: 0 }).respond('hello', none);
      const again = sqliteStorage(join(at, 'mind.db'));
      const two = createMindBot({ space: 'modes-disk', store: again, idleMs: 0 });
      expect(JSON.stringify(await two.respond('what is my city', none))).toMatch(/Ottawa/);
      again.close();
    } finally { rmSync(at, { recursive: true, force: true }); }
  });
});
