// Memory control per MindBot (src/modes.ts, src/idle.ts, src/index.ts): the runtime governor sheds what can be
// built again when MindBot is over its mode's ceiling and refuses a heavier mode; each MindBot has its own mode,
// quiet spell and study; and study starts on its own when the app has been idle (autoStudy), within the learning
// ceiling, never while the host is busy, and not at all when turned off.
import { it, expect, describe } from 'vitest';
import { createMindBot } from '../src/index';
import { FolderIndex, memoryPages } from '../src/folder-index';
import type { Doc } from '../src/find';
// @ts-expect-error a plain JS fixture
import { folder, secret, code } from './budget/folder-gen.mjs';

function memory(): Storage { const m = new Map<string, string>(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => { m.set(k, String(v)); }, removeItem: k => { m.delete(k); }, clear: () => m.clear(), key: i => [...m.keys()][i] ?? null, get length() { return m.size; } } as Storage; }
const g = globalThis as { localStorage?: Storage; sessionStorage?: Storage };
g.localStorage ??= memory(); g.sessionStorage ??= memory();
const none = { docs: async () => [], attached: [], model: false };
const text = (r: unknown) => (r as { text?: string }).text ?? '';
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));
const docs = folder(120, 3) as Doc[];

describe('the memory governor', () => {
  it('sheds the folder index and the passage caches when over the ceiling, and answers just as well', async () => {
    const ix = new FolderIndex(memoryPages());
    await ix.addMany(docs);
    /* a ceiling far below anything real: every turn ends over it */
    const bot = createMindBot({ space: 'gov-shed', idleMs: 0, autoStudy: false, folder: ix, memory: { budgets: { normal: 0.01 } } });
    const first = await bot.respond(`what is the ${secret(40)} reference number?`, none);
    expect(text(first)).toContain(code(40));
    await wait(20);
    const m = bot.memory();
    expect(m.ceilingMB).toBe(0.01);
    expect(m.sheds).toBeGreaterThan(0);
    expect(m.shed).toContain('folder');
    expect(ix.workingBytes()).toBe(0);
    /* everything shed is built again when needed: the same answer */
    expect(text(await bot.respond(`what is the ${secret(40)} reference number?`, none))).toBe(text(first));
    expect(text(await bot.respond(`what is the ${secret(111)} reference number?`, none))).toContain(code(111));
  });

  it('refuses to start a study pass while what it holds passes the learning ceiling', async () => {
    const bot = createMindBot({ space: 'gov-refuse', idleMs: 0, autoStudy: false, memory: { budgets: { learning: 0.0001 }, heap: true } });
    await bot.respond('hello', none);
    const seen: string[] = [];
    const r = await bot.study({ slices: 2 });
    seen.push(bot.mode().mode);
    expect(r).toEqual([{ ran: false, reviewed: 0, waited: 'memory' }]);
    expect(seen).not.toContain('learning');
    expect(bot.memory().estimateMB).toBeGreaterThan(0);
  });

  it('within its ceilings, nothing is shed', async () => {
    const bot = createMindBot({ space: 'gov-calm', idleMs: 0, autoStudy: false });
    await bot.respond('what is 17 * 23', none);
    await wait(20);
    expect(bot.memory()).toMatchObject({ mode: 'normal', ceilingMB: 30, sheds: 0, shed: [] });
  });
});

describe('each MindBot has its own mode', () => {
  it('two MindBots in different modes do not change each other', async () => {
    const a = createMindBot({ space: 'two-a', idleMs: 0, autoStudy: false });
    const seen: [string, string][] = [];
    const b = createMindBot({ space: 'two-b', idleMs: 0, autoStudy: false, host: { busy: () => { seen.push([a.mode().mode, b.mode().mode]); return false; } } });
    await a.respond('hello', none);
    expect(a.mode().mode).toBe('normal');
    expect(b.mode().mode).toBe('dormant');
    const r = await b.study({ slices: 1 });
    expect(r[0].ran).toBe(true);
    /* while b studied, a stayed in its conversation */
    expect(seen).toContainEqual(['normal', 'learning']);
    expect(a.mode()).toMatchObject({ mode: 'normal', budgetMb: 30 });
    expect(b.mode()).toMatchObject({ mode: 'dormant', budgetMb: 5 });
  });

  it('each has its own quiet spell', async () => {
    const quick = createMindBot({ space: 'quiet-quick', idleMs: 40, autoStudy: false });
    const slow = createMindBot({ space: 'quiet-slow', idleMs: 0, autoStudy: false });
    await quick.respond('hello', none);
    await slow.respond('hello', none);
    await wait(150);
    expect(quick.mode().mode).toBe('dormant');
    expect(slow.mode().mode).toBe('normal');
  });

  it('turns still run one at a time across MindBots', async () => {
    const a = createMindBot({ space: 'line-a', idleMs: 0, autoStudy: false }), b = createMindBot({ space: 'line-b', idleMs: 0, autoStudy: false });
    const order: string[] = [];
    await Promise.all([a.respond('remember my city is Ottawa', none).then(() => order.push('a')), b.respond('hello', none).then(() => order.push('b'))]);
    expect(order).toEqual(['a', 'b']);
  });
});

describe('study on its own when idle', () => {
  it('starts after the quiet spell, in slices, as learning, and is dormant again after', async () => {
    const modes: string[] = [];
    const bot = createMindBot({ space: 'auto-on', idleMs: 30, autoStudy: { afterMs: 20, gapMs: 10 }, host: { busy: () => { modes.push(bot.mode().mode); return false; } } });
    await bot.respond('hello', none);
    for (let i = 0; i < 100 && !modes.includes('learning'); i++) await wait(30);
    expect(modes).toContain('learning');
    /* a turn takes over: no study runs during it */
    modes.length = 0;
    await bot.respond('what is 2 + 2', none);
    expect(modes).not.toContain('learning');
    for (let i = 0; i < 100 && bot.mode().mode !== 'dormant'; i++) await wait(30);
    const p = await bot.curriculum();
    expect(p.studied).toBeGreaterThan(0);
  });

  it('never while the host is busy, and not at all when turned off', async () => {
    let calls = 0;
    const busy = createMindBot({ space: 'auto-busy', idleMs: 20, autoStudy: { afterMs: 10, gapMs: 10 }, host: { busy: () => { calls++; return true; } } });
    const off = createMindBot({ space: 'auto-off', idleMs: 20, autoStudy: false });
    await busy.respond('hello', none);
    await off.respond('hello', none);
    await wait(300);
    expect(busy.mode().mode).not.toMatch(/learning|deep-study/);
    expect((await off.curriculum()).studied).toBe(0);
    expect((await busy.curriculum()).studied).toBe(0);
    expect(calls).toBeGreaterThan(0);
  });
});
