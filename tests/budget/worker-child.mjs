/* One measured process for tests/memory-worker.test.ts: a plain Node host that imports MindBot's bundle (argv[3]) and
   runs one study pass (argv[2]: learning or deep, then -worker or -thread), or nothing ("baseline" never imports
   MindBot; "fresh" only creates it). Prints one line of JSON: private resident memory (RssAnon on Linux, else rss)
   after the pass and at its highest during it, heap used, the mode afterwards, and the reports the pass gave. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const step = process.argv[2], bundle = process.argv[3];
function memory() { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => { m.set(k, String(v)); }, removeItem: k => { m.delete(k); }, clear: () => m.clear(), key: i => [...m.keys()][i] ?? null, get length() { return m.size; } }; }
globalThis.localStorage ??= memory(); globalThis.sessionStorage ??= memory();
const wait = ms => new Promise(r => setTimeout(r, ms));
const settle = async () => { for (let i = 0; i < 6; i++) { globalThis.gc?.(); await wait(30); } };
function own() {
  try { const s = readFileSync('/proc/self/status', 'utf8'); const m = /RssAnon:[ \t]+([0-9]+)/.exec(s); if (m) return Number(m[1]) * 1024; } catch { /* not Linux */ }
  return process.memoryUsage().rss;
}
let peak = 0;
const sample = () => { const o = own(); if (o > peak) peak = o; };
const out = { step };
if (step !== 'baseline') {
  const M = await import(pathToFileURL(join(bundle, 'index.js')).href);
  const bot = M.createMindBot({ space: 'worker', idleMs: 400, isolate: !step.endsWith('-thread') });
  const timer = setInterval(sample, 2);
  if (step !== 'fresh') {
    const t0 = Date.now();
    const r = await bot.study(step.startsWith('deep') ? { slices: 16, deep: true } : { slices: 4 });
    out.ms = Date.now() - t0;
    out.reports = r;
    out.mode = bot.mode().mode;
  }
  clearInterval(timer);
  globalThis.keep = bot;
}
await settle();
out.own = own(); out.peak = Math.max(peak, out.own); out.anon = /RssAnon/.test((() => { try { return readFileSync('/proc/self/status', 'utf8'); } catch { return ''; } })()); out.heap = process.memoryUsage().heapUsed;
console.log(JSON.stringify(out));
