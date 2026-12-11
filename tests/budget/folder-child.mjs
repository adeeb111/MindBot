/* One measured process for tests/memory-folder.test.ts: a plain Node host that imports MindBot's bundle (argv[4]) and
   answers questions about a synthetic folder (tests/budget/folder-gen.mjs) of argv[3] files, one way (argv[2]):
     baseline     never imports MindBot (the sampler runs, as in every step)
     prep         writes the folder into a folder index on disk (argv[5]: the SQLite file); measures nothing
     index        answers from the folder index on disk (argv[5])
     docs         answers the old way: every file in memory, given through docs()
     study        one study pass (4 slices), for the highest memory while studying
   Prints one line of JSON: private resident memory (RssAnon on Linux, else rss) after the turns with garbage collected
   ("between questions"), its highest while answering (sampled every millisecond by a worker thread, which runs while the
   main thread is busy), heap used, and what was answered. */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { Worker } from 'node:worker_threads';
import { folder, secret, code } from './folder-gen.mjs';
const [step, nArg, bundle, dbPath] = process.argv.slice(2);
const n = Number(nArg);
function memory() { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => { m.set(k, String(v)); }, removeItem: k => { m.delete(k); }, clear: () => m.clear(), key: i => [...m.keys()][i] ?? null, get length() { return m.size; } }; }
globalThis.localStorage ??= memory(); globalThis.sessionStorage ??= memory();
const wait = ms => new Promise(r => setTimeout(r, ms));
const settle = async () => { for (let i = 0; i < 6; i++) { try { globalThis.gc?.({ type: "major", execution: "sync", flavor: "last-resort" }); } catch { globalThis.gc?.(); } await wait(30); } };
const status = () => { try { return readFileSync('/proc/self/status', 'utf8'); } catch { return ''; } };
function own() { const m = /RssAnon:[ \t]+([0-9]+)/.exec(status()); return m ? Number(m[1]) * 1024 : process.memoryUsage().rss; }
/* the sampler: a worker that reads RssAnon every millisecond into shared memory, while `on` is 1 */
const shared = new Int32Array(new SharedArrayBuffer(8));
const sampler = new Worker(`const { workerData } = require('node:worker_threads'); const fs = require('node:fs'); const a = new Int32Array(workerData);
  const read = () => { try { const m = /RssAnon:[ \\t]+([0-9]+)/.exec(fs.readFileSync('/proc/self/status', 'utf8')); return m ? Number(m[1]) : 0; } catch { return 0; } };
  setInterval(() => { if (Atomics.load(a, 0) === 1) { const v = read(); if (v > Atomics.load(a, 1)) Atomics.store(a, 1, v); } }, 1);`, { eval: true, workerData: shared.buffer });
sampler.unref();
await wait(50);
const begin = () => { Atomics.store(shared, 1, 0); Atomics.store(shared, 0, 1); };
const end = () => { Atomics.store(shared, 0, 0); return Atomics.load(shared, 1) * 1024; };
const out = { step, n };
if (step === 'prep') {
  const [{ FolderIndex }, { sqlitePages }] = await Promise.all([import(pathToFileURL(join(bundle, 'folder-index.js')).href), import(pathToFileURL(join(bundle, 'node.js')).href)]);
  const pages = sqlitePages(dbPath), ix = new FolderIndex(pages);
  const t = Date.now();
  await ix.addMany(folder(n));
  pages.close();
  out.ms = Date.now() - t;
  console.log(JSON.stringify(out));
  process.exit(0);
}
const asked = [3, Math.floor(n / 4), Math.floor(n / 2) + 1, Math.floor(n * 3 / 4) + 2, n - 2].filter(i => i >= 0 && i < n);
if (step !== 'baseline') {
  const M = await import(pathToFileURL(join(bundle, 'index.js')).href);
  let src, bot;
  if (step === 'index') {
    const [{ sqlitePages }, { FolderIndex }] = await Promise.all([import(pathToFileURL(join(bundle, 'node.js')).href), import(pathToFileURL(join(bundle, 'folder-index.js')).href)]);
    const ix = new FolderIndex(sqlitePages(dbPath));
    bot = M.createMindBot({ space: 'folder', idleMs: 0, folder: ix, autoStudy: false });
    src = { docs: async () => [], attached: [], model: false };
  } else if (step === 'docs') {
    const docs = folder(n);
    bot = M.createMindBot({ space: 'folder', idleMs: 0, autoStudy: false });
    src = { docs: async () => docs, attached: [], model: false };
  } else {
    bot = M.createMindBot({ space: 'folder', idleMs: 0, autoStudy: false });
  }
  await settle();
  out.before = own();
  begin();
  if (step === 'study') {
    const r = await bot.study({ slices: 4 });
    out.studied = r.filter(x => x.ran).length;
  } else {
    out.found = 0;
    /* a few rounds, so the working set has filled */
    for (let round = 0; round < 2; round++) for (const i of asked) {
      const r = await bot.respond(`what is the ${secret(i)} reference number?`, src);
      if (round === 0 && (r.text ?? '').includes(code(i))) out.found++;
      if (round === 0 && i === asked[0]) out.sample = (r.text ?? '').slice(0, 120);
    }
    await bot.respond('which file mentions the warranty repair for the vehicle?', src);
    await bot.respond('what is the deposit for the lease?', src);
  }
  out.peak = end();
  out.mem = bot.memory?.();
  globalThis.keep = bot;
} else { begin(); await wait(100); out.peak = end(); }
await settle();
out.own = own(); out.peak = Math.max(out.peak, out.own); out.anon = /RssAnon/.test(status()); out.heap = process.memoryUsage().heapUsed;
console.log(JSON.stringify(out));
process.exit(0);
