/* One measured process for tests/memory-modes.test.ts: a plain Node host that imports MindBot's bundle (argv[3]) and
   runs one mode (argv[2]). Prints one line of JSON: MindBot's mode, private resident memory (RssAnon on Linux, else
   rss) now and at its highest during the mode, heap used, and what it answered. "baseline" never imports MindBot. */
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
  /* the host is never busy; asking it is also where the highest memory during a study pass is sampled */
  const host = { busy: () => { sample(); return false; } };
  const bot = M.createMindBot({ host, space: 'modes', idleMs: step === 'normal' ? 300000 : 400 });
  const timer = setInterval(sample, 2);
  out.modes = [bot.mode().mode];
  if (step === 'normal' || step === 'dormant-after') {
    const none = { docs: async () => [], attached: [], model: false };
    const docs = { docs: async () => [{ path: '/notes/zoo.txt', name: 'zoo.txt', modified: 1, units: [{ where: 'line 1', text: 'A quokka is a marsupial. The quokka lives on Rottnest Island. Quokkas eat leaves and grass.' }] }], attached: [], model: false };
    const ask = async (q, src = none) => { const r = await bot.respond(q, src); sample(); return r.text ?? ''; };
    for (const q of ['hello', 'hi there', 'what is 2 + 2', 'what is 17 * 23', 'what day is it today', 'remember my name is Sam', 'what is my name', 'thanks', 'how are you', 'good morning', 'bye']) await ask(q);
    out.general = await ask('what is the capital of France?');
    for (const q of ['what is the capital of Japan?', 'how many days are in February?', 'what does CPU stand for?', 'what is the largest planet?']) await ask(q);
    out.reason = await ask('is Ottawa in North America?');
    out.spanish = await ask('¿Cuál es la capital de Francia?');
    out.files = await ask('what is a quokka?', docs);
    out.modes.push(bot.mode().mode);
    if (step === 'dormant-after') { await wait(1500); out.modes.push(bot.mode().mode); }
  }
  if (step === 'learning' || step === 'deep-study') {
    const r = await bot.study(step === 'learning' ? { slices: 4 } : { slices: 16, deep: true });
    out.studied = r.filter(x => x.ran).length;
    out.modes.push(bot.mode().mode);
  }
  clearInterval(timer);
  globalThis.keep = bot;
}
await settle();
out.own = own(); out.peak = Math.max(peak, out.own); out.anon = /RssAnon/.test((() => { try { return readFileSync('/proc/self/status', 'utf8'); } catch { return ''; } })()); out.heap = process.memoryUsage().heapUsed;
console.log(JSON.stringify(out));
