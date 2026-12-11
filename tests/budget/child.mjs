/* One measured process for tests/memory-budget.test.ts: a plain Node host that imports MindBot's bundle (argv[3]) only
   for the steps that need it, so "baseline" is Node alone. Prints one line of JSON: private resident memory (RssAnon on
   Linux, else rss), heap used, and times. */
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
const out = { step };
const src = { docs: async () => [], attached: [], model: false };
if (step !== 'baseline') {
  let t = performance.now();
  const M = await import(pathToFileURL(join(bundle, 'index.js')).href);
  out.importMs = +(performance.now() - t).toFixed(1);
  const bot = M.createMindBot({ space: 'budget', idleMs: step === 'idle' ? 400 : 300000 });
  const ask = async q => { const s = performance.now(); const r = await bot.respond(q, src); return [r, performance.now() - s]; };
  if (step !== 'import') {
    const turns = ['hello', 'hi there', 'what is 2 + 2', 'what is 17 * 23', 'what day is it today', 'what is the date', 'remember my name is Sam', 'what is my name', 'thanks', 'how are you', 'what is 100 / 4', 'good morning', 'what time is it', 'remember my city is Ottawa', 'what is my city', 'what is 3 + 4 * 2', 'bye', 'hello again', 'what is 12 - 5', 'thank you'];
    const tt = [];
    for (const q of turns) tt.push((await ask(q))[1]);
    out.ordinaryMs = { first: +tt[0].toFixed(1), median: +[...tt].sort((a, b) => a - b)[10].toFixed(2) };
    if (step !== 'turns') {
      const [r, first] = await ask('what is the capital of France?');
      out.firstGeneralMs = +first.toFixed(1);
      out.general = r.text;
      const st = [];
      for (const q of ['what is the capital of Japan?', 'how many days are in February?', 'what does CPU stand for?', 'is 9 a prime number?', 'what is the largest planet?', 'how many moons does Mars have?']) st.push((await ask(q))[1]);
      out.steadyGeneralMs = +[...st].sort((a, b) => a - b)[3].toFixed(2);
      const [why] = await ask('is Ottawa in North America?');
      out.reason = why.text.slice(0, 40);
      if (step === 'idle') await wait(1500);
    }
  }
  globalThis.keep = bot;
}
await settle();
out.own = own(); out.anon = /RssAnon/.test((() => { try { return readFileSync('/proc/self/status', 'utf8'); } catch { return ''; } })()); out.heap = process.memoryUsage().heapUsed; out.rss = process.memoryUsage().rss;
console.log(JSON.stringify(out));
