/* MindBot never hangs the app unnoticed and never churns the disk (pace.ts, from Topogram Ask). */
import { it, expect, vi, afterEach } from 'vitest';
import { busy, onHang, doingNow, type Hang } from '../src/pace';
import { batched } from '../src/batched';
import { createMindBot } from '../src/index';

afterEach(() => { onHang(undefined); vi.useRealTimers(); });

function mem() {
  const m = new Map<string, string>();
  const writes: string[] = [];
  return { m, writes, store: { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { writes.push(k); m.set(k, v); }, removeItem: (k: string) => { writes.push('-' + k); m.delete(k); }, keys: (p: string) => [...m.keys()].filter(k => k.startsWith(p)) } };
}

it('a hold of 3 s or more while MindBot works is told once, with what it was doing', async () => {
  const told: Hang[] = [];
  onHang(h => told.push(h));
  const end = busy('indexing');
  expect(doingNow()).toBe('indexing');
  const until = Date.now() + 3300;
  while (Date.now() < until) { /* the thread is held */ }
  await new Promise(r => setTimeout(r, 300));
  end();
  expect(told.length).toBe(1);
  expect(told[0].doing).toBe('indexing');
  expect(told[0].lateMs).toBeGreaterThanOrEqual(3000);
  expect(doingNow()).toBe('nothing');
});

it('no heartbeat runs while MindBot is idle, or when no host listens', async () => {
  vi.useFakeTimers();
  onHang(() => undefined);
  expect(vi.getTimerCount()).toBe(0);
  const end = busy('answering');
  expect(vi.getTimerCount()).toBe(1);
  end();
  expect(vi.getTimerCount()).toBe(0);
  onHang(undefined);
  busy('answering')();
  expect(vi.getTimerCount()).toBe(0);
});

it('batched writes: reads see them at once; the store gets one batch after 10 s', () => {
  vi.useFakeTimers();
  const { store, writes, m } = mem();
  const b = batched(store);
  b.setItem('a', '1'); b.setItem('a', '2'); b.setItem('b', '1'); b.removeItem('b');
  expect(b.getItem('a')).toBe('2');
  expect(b.getItem('b')).toBeNull();
  expect(b.keys('')).toEqual(['a']);
  expect(writes).toEqual([]);
  vi.advanceTimersByTime(10_000);
  expect(writes).toEqual(['a', '-b']);
  expect(m.get('a')).toBe('2');
});

it('what a turn kept is in the store when its reply comes back', async () => {
  const { store: plain, m } = mem();
  const store = batched(plain);
  const bot = createMindBot({ space: 'pace-turn', store, idleMs: 0, autoStudy: false });
  await bot.respond('remember my city is Ottawa', { docs: async () => [], attached: [], model: false });
  expect([...m.values()].some(v => /Ottawa/.test(v))).toBe(true);
});
