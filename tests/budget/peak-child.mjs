/* One measured process for tests/memory-peak.test.ts: the highest private resident memory (RssAnon) while MindBot
   answers an ordinary conversation, and while it studies, sampled every millisecond by a worker thread (which keeps
   sampling while the main thread is busy inside a turn; the worker itself is there in every step, the baseline
   included). argv[2]: baseline | normal | learning | deep-study; argv[3]: the bundle. Prints one line of JSON. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';
const [step, bundle] = process.argv.slice(2);
function memory() { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => { m.set(k, String(v)); }, removeItem: k => { m.delete(k); }, clear: () => m.clear(), key: i => [...m.keys()][i] ?? null, get length() { return m.size; } }; }
globalThis.localStorage ??= memory(); globalThis.sessionStorage ??= memory();
const wait = ms => new Promise(r => setTimeout(r, ms));
const settle = async () => { for (let i = 0; i < 6; i++) { try { globalThis.gc?.({ type: 'major', execution: 'sync', flavor: 'last-resort' }); } catch { globalThis.gc?.(); } await wait(30); } };
const status = () => { try { return readFileSync('/proc/self/status', 'utf8'); } catch { return ''; } };
const own = () => { const m = /RssAnon:[ \t]+([0-9]+)/.exec(status()); return m ? Number(m[1]) * 1024 : process.memoryUsage().rss; };
const shared = new Int32Array(new SharedArrayBuffer(8));
const sampler = new Worker(`const { workerData } = require('node:worker_threads'); const fs = require('node:fs'); const a = new Int32Array(workerData);
  setInterval(() => { if (Atomics.load(a, 0) === 1) { let v = 0; try { const m = /RssAnon:[ \\t]+([0-9]+)/.exec(fs.readFileSync('/proc/self/status', 'utf8')); v = m ? Number(m[1]) : 0; } catch {} if (v > Atomics.load(a, 1)) Atomics.store(a, 1, v); } }, 1);`, { eval: true, workerData: shared.buffer });
sampler.unref();
await wait(50);
await settle();
const out = { step };
Atomics.store(shared, 1, 0); Atomics.store(shared, 0, 1);
if (step !== 'baseline') {
  const M = await import(pathToFileURL(join(bundle, 'index.js')).href);
  const bot = M.createMindBot({ space: 'peak', idleMs: 0, autoStudy: false });
  if (step === 'normal') {
    const none = { docs: async () => [], attached: [], model: false };
    const docs = { docs: async () => [{ path: '/notes/zoo.txt', name: 'zoo.txt', modified: 1, units: [{ where: 'line 1', text: 'A quokka is a marsupial. The quokka lives on Rottnest Island. Quokkas eat leaves and grass.' }] }], attached: [], model: false };
    for (const q of ['hello', 'what is 17 * 23', 'what day is it today', 'remember my name is Sam', 'what is my name', 'how are you']) await bot.respond(q, none);
    out.general = (await bot.respond('what is the capital of France?', none)).text;
    out.reason = (await bot.respond('is Ottawa in North America?', none)).text;
    out.files = (await bot.respond('what is a quokka?', docs)).text;
  } else {
    const r = await bot.study(step === 'learning' ? { slices: 4 } : { slices: 16, deep: true });
    out.studied = r.filter(x => x.ran).length;
  }
  out.mem = bot.memory();
  globalThis.keep = bot;
} else await wait(200);
Atomics.store(shared, 0, 0);
out.peak = Atomics.load(shared, 1) * 1024;
await settle();
out.own = own(); out.peak = Math.max(out.peak, out.own); out.anon = /RssAnon/.test(status()); out.heap = process.memoryUsage().heapUsed;
console.log(JSON.stringify(out));
process.exit(0);
