// @vitest-environment happy-dom
// Larger capacity without more memory: 100,000 stated facts kept in pages (developmental/paged-store.ts); a question
// reads one page, and what stays in memory is the index, a few pages and the newest facts for reasoning.
import { it, expect, beforeEach } from 'vitest';
import { createMindBot } from '../src/index';
import * as Kept from '../src/developmental/paged-store';
import { setSpace } from '../src/space';
import { saidFacts, RESIDENT_FACTS } from '../src/said';
import type { Item } from '../src/contracts';

const src = { docs: async () => [], attached: [], model: false } as never;
const say = async (b: ReturnType<typeof createMindBot>, t: string) => ((await b.respond(t, src)) as { text: string }).text;
beforeEach(() => { localStorage.clear(); sessionStorage.clear(); setSpace('mindbot'); Kept.release(); });

/* names without digits, as people are named: Pab, Pac, … */
const name = (i: number) => { let s = ''; do { s = String.fromCharCode(97 + (i % 26)) + s; i = Math.floor(i / 26); } while (i); return `P${s}`; };
const fact = (i: number): Item => ({ id: `said-bulk-${i}`, s: name(i), rel: 'manages', o: name(i + 1), known: 'said', source: { from: 'you', said: `${name(i)} manages ${name(i + 1)}`, at: i }, at: i, confidence: 1 });
const heap = () => { (globalThis as { gc?: () => void }).gc?.(); return process.memoryUsage().heapUsed; };

for (const n of [1_000, 10_000, 100_000]) {
  it(`${n.toLocaleString('en')} facts: answered through respond, little held in memory`, async () => {
    setSpace(`cap${n}`);
    for (let i = 0; i < n; i += 5000) Kept.put('said', Array.from({ length: Math.min(5000, n - i) }, (_, k) => fact(i + k)));
    localStorage.setItem(`cap${n}.mem.v2.migrated`, JSON.stringify({ v: 1, done: true, at: 1, moved: 0, from: 'test' }));
    Kept.release();
    const stored = Object.keys(localStorage).filter(k => k.startsWith(`cap${n}.`)).reduce((b, k) => b + (localStorage.getItem(k)!.length * 2), 0);
    const h0 = heap();
    const bot = createMindBot({ space: `cap${n}` });
    expect(await say(bot, 'my car is a Corolla')).toMatch(/Corolla/);
    expect(await say(bot, 'what car do I have')).toMatch(/Corolla/);
    expect(await say(bot, `who manages ${name(n - 1)}?`)).toContain(name(n - 2));
    setSpace(`cap${n}`);
    expect(Kept.count('said')).toBe(n + 1);
    const view = saidFacts().length, resident = Kept.residentBytes(), h1 = heap();
    expect(view).toBeLessThanOrEqual(RESIDENT_FACTS + 1);
    expect(resident).toBeLessThan(1024 * 1024);
    console.log(`[capacity] ${n} facts: stored ${(stored / 1048576).toFixed(1)} MB, pages ${Kept.pagesOf('said').length}, store resident ${(resident / 1024).toFixed(0)} KB, reasoning view ${view} facts, heap change ${((h1 - h0) / 1048576).toFixed(1)} MB`);
  }, 120_000);
}
