/* One measured process for tests/cpu-budget.test.ts: a plain Node host that imports MindBot's bundle (argv[3]) and
   measures CPU time (process.cpuUsage, user + system, so a loaded machine slows the wall clock but not the count).
   Steps (argv[2]):
     turns  cold start (import + createMindBot + first turn), the first turn of each kind, then steady-state p50/p95
            per kind over `argv[4]` rounds (default 40)
     idle   after a few turns, CPU used over `argv[4]` ms of quiet (default 3000), and the handles left active
     study  CPU of one study slice
   Prints one line of JSON. */
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const step = process.argv[2], bundle = process.argv[3], arg = Number(process.argv[4] || 0);
function memory() { const m = new Map(); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => { m.set(k, String(v)); }, removeItem: k => { m.delete(k); }, clear: () => m.clear(), key: i => [...m.keys()][i] ?? null, get length() { return m.size; } }; }
globalThis.localStorage ??= memory(); globalThis.sessionStorage ??= memory();
const wait = ms => new Promise(r => setTimeout(r, ms));
const cpu = () => { const u = process.cpuUsage(); return (u.user + u.system) / 1000; };
const ms = n => +n.toFixed(2);
const pct = (xs, p) => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(s.length * p))]; };
const none = { docs: async () => [], attached: [], model: false };
const files = { docs: async () => [
  { path: '/notes/zoo.txt', name: 'zoo.txt', modified: 1, units: [{ where: 'line 1', text: 'A quokka is a marsupial. The quokka lives on Rottnest Island. Quokkas eat leaves and grass.' }] },
  { path: '/notes/lease.txt', name: 'lease.txt', modified: 1, units: [{ where: 'line 1', text: 'The monthly rent is $1,850. The deposit is $900. The lease ends on 31 August 2027.' }] },
  { path: '/notes/trip.txt', name: 'trip.txt', modified: 1, units: [{ where: 'line 1', text: 'The bus to New York leaves Ottawa at 8 am. The hotel is in Queens. Check-in is at 3 pm.' }] },
], attached: [], model: false };
const long = ('I have been thinking about how to organise the notes for the project, and whether the old plan still makes sense now that the team has changed. ').repeat(30).slice(0, 4000);
const KINDS = {
  greeting: [['hello'], ['good morning'], ['hi there']],
  sum: [['what is 17 * 23'], ['what is 2 + 2'], ['what is 100 / 4']],
  date: [['what day is it today'], ['what is the date']],
  remember: [['remember my name is Sam'], ['remember my city is Ottawa']],
  general: [['what is the capital of France?'], ['what is the largest planet?'], ['what does CPU stand for?']],
  reasoned: [['is Ottawa in North America?']],
  spanish: [['¿Cuál es la capital de Francia?']],
  files: [['what is a quokka?', files], ['what is the rent?', files]],
  long: [[long]],
};
const out = { step };
let t0 = cpu(), w0 = performance.now();
const M = await import(pathToFileURL(join(bundle, 'index.js')).href);
out.importCpu = ms(cpu() - t0);
const bot = M.createMindBot({ space: 'cpu', idleMs: step === 'idle' ? 400 : 300000 });
const ask = async (q, src = none) => { const c = cpu(); const r = await bot.respond(q, src); return [cpu() - c, r]; };
if (step === 'turns') {
  const [first] = await ask('hello');
  out.coldCpu = ms(cpu() - t0); out.coldWall = ms(performance.now() - w0); out.firstTurnCpu = ms(first);
  out.first = {}; out.p50 = {}; out.p95 = {}; out.text = {};
  for (const [k, qs] of Object.entries(KINDS)) { const [c, r] = await ask(...qs[0]); out.first[k] = ms(c); out.text[k] = String(r.text ?? '').slice(0, 50); }
  const rounds = arg || 40, per = {};
  for (let i = 0; i < rounds; i++) for (const [k, qs] of Object.entries(KINDS)) (per[k] ??= []).push((await ask(...qs[i % qs.length]))[0]);
  for (const [k, xs] of Object.entries(per)) { out.p50[k] = ms(pct(xs, 0.5)); out.p95[k] = ms(pct(xs, 0.95)); }
}
if (step === 'idle') {
  for (const q of ['hello', 'what is 2 + 2', 'remember my name is Sam', 'what is the capital of France?', 'is Ottawa in North America?']) await ask(q);
  await ask('what is a quokka?', files);
  await wait(1000);
  const c = cpu();
  await wait(arg || 3000);
  out.idleCpu = ms(cpu() - c);
  /* handles left that would keep the process alive: none should be MindBot's (the wait above has ended) */
  const live = process._getActiveHandles().filter(h => typeof h.hasRef !== 'function' || h.hasRef()).map(h => h.constructor?.name ?? '?').filter(n => !/^(WriteStream|ReadStream|Socket|Pipe|TTY)/.test(n));
  out.liveHandles = live;
  out.timers = process.getActiveResourcesInfo().filter(n => n === 'Timeout').length;
}
if (step === 'study') {
  const c = cpu();
  const r = await bot.study({ slices: 1 });
  out.studyCpu = ms(cpu() - c); out.slices = r.length;
}
console.log(JSON.stringify(out));
