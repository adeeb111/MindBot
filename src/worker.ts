/* Learning in a worker, so its memory can be given back. A study pass (curriculum slices, sleep consolidation, rule
   work, the mentor desk) builds a V2 mind and compiles a lot of code; in the app's own thread V8 and the C allocator
   keep what it used, freed but not returned. Run in a Node worker thread created for the pass and terminated after it,
   that thread's heap, code and compiler zones go when it ends.

     main thread                                worker (made for one pass)
     study() ──▶ beginLearning ──▶ new Worker ──▶ import the bundle again ──▶ workerMain: slices ──┐
       ▲  store reads and writes, "still idle?" ◀── one small synchronous message each ◀────────────┤
       └── the reports (a few numbers each) ◀───────────────────────────────────────────── done ◀───┘
                                     terminate ──▶ dormant

   Nothing is copied ahead: every read and write of what MindBot keeps goes to the main thread's own store (the app's
   store, or localStorage) as it happens, through a MessageChannel the worker waits on with Atomics.wait. The worker
   asks the main thread whether it is still idle, so a turn that arrives makes the pass step back as it does in-thread.

   Used only where it can be: Node (process.getBuiltinModule, Node 22.3 and later) running MindBot from built
   JavaScript (the bundle an app ships; src/*.ts cannot be loaded by Node's own loader), no research engine, and no
   host teachers (both are objects with functions that cannot cross threads). Everywhere else, including the browser
   build, study runs in the app's thread as before. Answers are the same either way. */
import type { KeptStore } from './space.ts';
import type { SliceReport } from './developmental/curriculum.ts';
import type { ResourceLimits } from 'node:worker_threads';

type WT = typeof import('node:worker_threads');
type Backing = Storage | KeptStore;
/** What a study pass in a worker needs: plain data only. */
export interface StudyJob { space: string; slices: number; deep: boolean; now?: number; allowRemote: boolean; agreement?: number }
type Request = { op: 'get' | 'set' | 'remove' | 'keys' | 'idle'; k?: string; v?: string };

/** Node's worker_threads, without an import a browser bundler would follow. */
function threads(): WT | undefined {
  try {
    const p = (globalThis as { process?: { getBuiltinModule?: (id: string) => unknown; versions?: { node?: string } } }).process;
    if (!p?.versions?.node || typeof p.getBuiltinModule !== 'function') return undefined;
    return p.getBuiltinModule('node:worker_threads') as WT;
  } catch { return undefined; }
}

/** The module URL a worker can load to reach workerMain (this module, built: its own chunk of the bundle, so the
 *  worker loads only what study needs), or null when study must stay in this thread: not Node, or MindBot running
 *  from TypeScript sources. */
export function workerEntry(): string | null {
  let entry: string;
  try { entry = import.meta.url; } catch { return null; }
  if (!entry || !/^file:.*\.m?js$/i.test(entry)) return null;
  const wt = threads();
  return wt && typeof wt.Worker === 'function' && typeof wt.receiveMessageOnPort === 'function' ? entry : null;
}

const keysOf = (b: Backing, prefix: string) => typeof (b as KeptStore).keys === 'function' ? (b as KeptStore).keys(prefix) : Object.keys(b).filter(x => x.startsWith(prefix));

/** Runs one study pass in a new worker and terminates it. Store calls and "still idle?" are answered here, from the
 *  main thread's own store. Throws when the worker could not run (the caller then studies in-thread). */
export async function studyInWorker(o: { entry: string; job: StudyJob; store: () => Backing; idle: () => boolean; limits?: ResourceLimits }): Promise<SliceReport[]> {
  const wt = threads()!;
  const flag = new Int32Array(new SharedArrayBuffer(4));
  const { port1, port2 } = new wt.MessageChannel();
  const answer = (r: Request): unknown => {
    if (r.op === 'idle') return o.idle();
    const b = o.store();
    if (r.op === 'get') return b.getItem(r.k!);
    if (r.op === 'set') { b.setItem(r.k!, r.v!); return null; }
    if (r.op === 'remove') { b.removeItem(r.k!); return null; }
    return keysOf(b, r.k!);
  };
  port1.on('message', (r: Request) => {
    let out: { ok: unknown } | { error: string };
    try { out = { ok: answer(r) }; } catch (e) { out = { error: String((e as Error)?.message ?? e) }; }
    port1.postMessage(out);
    Atomics.store(flag, 0, 1);
    Atomics.notify(flag, 0);
  });
  const code = "const t=require('node:worker_threads');import(t.workerData.entry).then(m=>m.workerMain()).catch(e=>t.parentPort.postMessage({fatal:String(e&&e.stack||e)}));";
  const worker = new wt.Worker(code, { eval: true, workerData: { entry: o.entry, job: o.job, flag: flag.buffer, port: port2 }, transferList: [port2], resourceLimits: o.limits, stdout: false, stderr: false });
  try {
    return await new Promise<SliceReport[]>((resolve, reject) => {
      worker.once('message', (m: { reports?: SliceReport[]; fatal?: string }) => m.reports ? resolve(m.reports) : reject(new Error(m.fatal ?? 'study worker failed')));
      worker.once('error', reject);
      worker.once('exit', c => reject(new Error('study worker exited ' + c)));
    });
  } finally {
    port1.close();
    await worker.terminate().catch(() => undefined);
  }
}

/** Inside the worker: studies the slices the main thread asked for, keeping everything in the main thread's store,
 *  and posts the reports back. The worker imports this module and calls it. */
export async function workerMain(): Promise<void> {
  const wt = threads()!;
  const { job, flag: buffer, port } = wt.workerData as { job: StudyJob; flag: SharedArrayBuffer; port: import('node:worker_threads').MessagePort };
  const flag = new Int32Array(buffer);
  const call = (r: Request): unknown => {
    Atomics.store(flag, 0, 0);
    port.postMessage(r);
    Atomics.wait(flag, 0, 0);
    const m = wt.receiveMessageOnPort(port)?.message as { ok?: unknown; error?: string } | undefined;
    if (!m || m.error !== undefined) throw new Error(m?.error ?? 'store unavailable');
    return m.ok;
  };
  const store: KeptStore = {
    getItem: k => call({ op: 'get', k }) as string | null,
    setItem: (k, v) => { call({ op: 'set', k, v: String(v) }); },
    removeItem: k => { call({ op: 'remove', k }); },
    keys: prefix => call({ op: 'keys', k: prefix }) as string[],
  };
  const idle = () => call({ op: 'idle' }) === true;
  const [{ setSpace, setStore, localIn }, C, { MindBotV2 }, { SpaceStore }] = await Promise.all([
    import('./space.ts'), import('./developmental/curriculum.ts'), import('./developmental/v2.ts'), import('./developmental/space-store.ts')]);
  setStore(store); setSpace(job.space);
  const kept = localIn(job.space, store);
  const reports: SliceReport[] = [];
  for (let i = 0; i < job.slices; i++) {
    if (!idle()) { reports.push({ ran: false, reviewed: 0, waited: 'busy' }); break; }
    let r: SliceReport;
    /* a mind opened for each slice and let go after, as in-thread study does without a research engine */
    try {
      const mind = new MindBotV2(new SpaceStore({ space: job.space, store }));
      await mind.open();
      r = await C.studySlice({ mind, packages: C.educationPackages, kept, idle, now: job.now, allowRemote: job.allowRemote, agreement: job.agreement });
    } catch { r = { ran: false, reviewed: 0, waited: 'failed' }; }
    reports.push(r);
    if (!r.ran || r.waited) break;
  }
  wt.parentPort!.postMessage({ reports });
}
