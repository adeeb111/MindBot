/* MindBot: the conversation, memory, understanding and reasoning.
     const bot = createMindBot({ host, space: 'myapp' });
     const reply = await bot.respond('what is the rent?', { docs, attached: [], model: false });
   Each MindBot has its own host (what the app gives it) and its own namespace (where its memory is kept), so two of
   them on one page never mix. Turns run one at a time, across every MindBot on the page: a message sent while another
   is being answered waits its turn, so "and the deposit?" always follows the answer it refers to. */
import { respond as respondOnce, type Reply, type Sources } from './chat';
import { setHost, type Host } from './host';
import { setSpace, setStore, type KeptStore } from './space';
import { setQuiet, quietMs, release, Quiet } from './idle';
import { ModeState, Governor, type Mode, type ModeInfo, type MemoryInfo } from './modes';
import { ramUsed, freeRam, capRam } from './find';
import type { FolderIndex } from './folder-index.ts';
import { nextSteps, rate } from './style';
import type { ResearchDialogue } from './developmental/dialogue';
import type { MindBotV2 } from './developmental/v2';
import { Indexer, DEFAULT_INDEX_POLICY, type IndexJob, type IndexEntry, type IndexReport, type IndexInfo, type IndexPolicy } from './developmental/restraint';
import { mayStudy, type ResourceSample } from './developmental/resources';
import type { SliceReport, CurriculumProgress } from './developmental/curriculum';
import type { Teacher } from './developmental/mentor';
import type { Atom } from './developmental/mir';
import { localIn } from './space';
import type { Forgotten, Reach } from './forget';
/* forgetting is loaded when it is first needed (a forget, a changed document, a forget left under way) */
const F = () => import('./forget.ts');
import { hashText, takeCuts, cutLine, LEDGER_KEY, type SourceStatus } from './lifecycle';
import type { Ledger } from './ledger';
import type { Doc } from './find';

/** Where MindBot stands (bot.status()): whether the advanced part (the research engine) is on, and why not, and its
 *  sources (lifecycle.ts). */
export interface Status {
  advanced: { configured: boolean; on: boolean | null; error?: string; at?: number };
  sources: { live: number; forgotten: number; pending: number; cut: number; queued: number };
}

export interface MindBot {
  respond(text: string, src: Sources): Promise<Reply>;
  /** your thumbs up (true) or down (false) on a reply it gave, by the reply's text */
  feedback(reply: string, up: boolean): Promise<void>;
  /** Takes back what one reply kept (its `undo`: a name, a rule, a remembered line, a "when I ask, say"), putting back
   *  what was there before. False when the reply kept nothing. Never throws. */
  undo(reply: Reply): Promise<boolean>;
  /** forgets everything this MindBot kept (its namespace only): every key, the research engine, IndexedDB, and what
   *  it holds in memory (forget.ts forgetEverything) */
  forget(): Promise<void>;
  /** Forgets one document from every store that learned from it: file facts, the scholar's reading, what was learned
   *  across files, the research engine (with a tombstone) and claims read in it (forget.ts forgetSource). For a
   *  document removed or replaced in the app. Never throws; idempotent. */
  forgetSource(path: string): Promise<Forgotten>;
  /** Takes back what was learned from one document, from every store (as forgetSource does), without a tombstone: for
   *  a document the app no longer has, or replaced with a new version, which may be learned again when offered. A
   *  folder index given to createMindBot does this itself for a file it replaces or removes. Never throws. */
  retract(path: string): Promise<Forgotten>;
  /** One gentle index pass over the files the app offers (developmental/restraint.ts). Never throws. Background
   *  passes run only when host.backgroundIndexing is true, and not within the cooldown after a full index; manual
   *  (the person asked, "check my files") skips both. */
  index(job: IndexJob, o?: { manual?: boolean }): Promise<IndexReport>;
  /** Where indexing stands: the last full index, when it may look again, today's use, a pause. */
  indexing(): IndexInfo;
  /** Idle study of the curriculum built from the education packages (developmental/curriculum.ts): each slice studies
   *  one item (English lessons into the language memory, or package facts), reviews due items (spaced), then sleeps
   *  (consolidates words; the mentor desk checks queued claims). Call it when the app is idle. It waits, doing
   *  nothing, while a turn is waiting, when host.busy() says so, or when `sample` fails mayStudy (resources.ts).
   *  At most 8 slices a call (32 with `deep`, which runs as deep study, modes.ts). Never throws. */
  study(o?: { slices?: number; sample?: ResourceSample; now?: number; deep?: boolean }): Promise<SliceReport[]>;
  /** Where the curriculum stands: items studied, what is next, what is due, levels per subject, words kept, claims. */
  curriculum(o?: { now?: number }): Promise<CurriculumProgress>;
  /** A claim read in a document or said in conversation, queued for the mentor desk. It is never answered as fact
   *  until enough teachers agree (checked in study's sleep); false when malformed or already queued. */
  claim(c: { atom: Atom; negative?: boolean; source: string }): Promise<boolean>;
  /** Lets a forgotten document, or a forgotten folder and every document under it, be learned again (lifecycle.ts):
   *  the explicit way back after forgetSource, forgetFolder or "forget my files", for when the person adds it again.
   *  Forgets still under way are finished first. How many tombstones were lifted. Never throws. */
  relearn(pathOrFolder: string): Promise<number>;
  /** Revokes a folder the app removed: every document under it is forgotten from every store (index, file facts,
   *  scholar, what was learned across files, word meanings, the research engine, claims, documents waiting for
   *  study), journalled, and the folder tombstoned until relearn(folder). How many documents went. Never throws. */
  forgetFolder(folder: string): Promise<number>;
  /** Every source in the ledger (lifecycle.ts): live or forgotten, a forget still under way, and how much of it was
   *  read when a cap cut it ("read the first N of M"). Read-only. */
  sources(): SourceStatus[];
  /** Whether the advanced part is on (and why not), and counts of sources. Read-only. */
  status(): Status;
  /** The operating mode MindBot is in (modes.ts: dormant, normal, learning, deep-study) and that mode's budget for
   *  its own added memory, in megabytes. Read-only. */
  mode(): ModeInfo;
  /** This MindBot's memory governor (modes.ts Governor): its estimate of MindBot's own memory against the current
   *  mode's ceiling, and what it shed the last time it went over. Read-only. */
  memory(): MemoryInfo;
  /** The machine it runs on (os/env.ts): OS, CPUs, memory in all and free, its own memory, battery, and how short
   *  the machine is ('ok', 'tight', 'critical'). When short, MindBot holds back by itself: after each turn it lets go
   *  of what it can build again, and background study waits. Null when nothing can be seen. */
  machine(): Promise<(import('./os/env').Machine & { pressure: 'ok' | 'tight' | 'critical' }) | null>;
  /** What it keeps, for an app's Memory screen (my-mind.ts): the facts you told it with when, taught answers, your
   *  words, each kept part against its budget, and the facts as a map. Real data only. Never throws. */
  mind(): Promise<import('./my-mind').Mind>;
  /** Forgets or corrects one thing kept, the same way a message would. False when it is not kept. Never throws. */
  change(c: import('./my-mind').MindChange): Promise<boolean>;
}

/* what a turn says when something inside it failed */
const FAILED = 'Something went wrong while answering that. Try again, or ask it another way.';
/* the hang watchdog, for a host with onHang */
let pace: typeof import('./pace.ts') | undefined;
const busyWith = (what: string) => pace?.busy(what) ?? (() => undefined);
/* one turn at a time, for every MindBot on the page */
let line: Promise<unknown> = Promise.resolve();
/* turns being answered or waiting: indexing steps back while there are any */
let turns = 0;
function inTurn<T>(host: Host, space: string, store: KeptStore | undefined, work: () => Promise<T>, own?: { begin(): void; done(): void }): Promise<T> {
  turns++;
  own?.begin();
  const turn = line.then(() => { setHost(host); setStore(store); setSpace(space); const end = busyWith('answering'); return work().finally(end); }).finally(() => {
    /* what a turn kept is on disk with its reply */
    try { (store as { flush?: () => void } | undefined)?.flush?.(); } catch { /* the next batch */ }
    turns--; own?.done();
  });
  line = turn.catch(() => undefined);
  return turn;
}

export function createMindBot(o: {
  host?: Host;
  space?: string;
  /** The research engine (V2). Without `engine`, one is made on first use, kept in this MindBot's namespace through
   *  space.ts (developmental/space-store.ts). */
  research?: { engine?: MindBotV2; curriculum: string; conversation?: boolean; refresh?: () => Promise<void>; prepare?: () => Promise<void>; sourceName?: (id: string) => string };
  /** limits for indexing (developmental/restraint.ts DEFAULT_INDEX_POLICY: 7 days between full indexes, small caps) */
  indexing?: Partial<IndexPolicy>;
  /** After this many milliseconds with no turn, what MindBot built to answer (general knowledge, word tables) is let
   *  go and built again when next needed (idle.ts). 5 minutes unless set; 0 keeps it. Each MindBot has its own. */
  idleMs?: number;
  /** Teachers for the mentor desk. The education packages are always a local teacher. A remote teacher is refused
   *  unless `allowRemote` is true. `agreement`: teachers that must agree before a claim is promoted (default 1). */
  mentor?: { teachers?: Teacher[]; allowRemote?: boolean; agreement?: number };
  /** Where this MindBot keeps what it keeps until forgotten, instead of the browser's localStorage. For a Node host,
   *  sqliteStorage(path) from src/node.ts keeps it in a SQLite file in a directory the app chose, so long-term memory
   *  is read a page at a time instead of held in RAM. */
  store?: KeptStore;
  /** Study passes (study()) run in a Node worker thread made for the pass and terminated after it, so the memory a
   *  pass used is given back to the system (worker.ts). On unless false; used only where it can be (Node, MindBot
   *  built to JavaScript, no research engine and no host teachers), otherwise study runs in the app's thread.
   *  `limits`: the worker's resource limits (Node's ResourceLimits), e.g. { maxOldGenerationSizeMb: 96 }. */
  isolate?: boolean | { limits?: { maxOldGenerationSizeMb?: number; maxYoungGenerationSizeMb?: number; codeRangeSizeMb?: number; stackSizeMb?: number } };
  /** The knowledge lifecycle (lifecycle.ts). A forgotten document offered again is refused; with `relearnChanged`
   *  true, one whose content changed since it was forgotten is learned again (off unless set: only relearn() brings
   *  a forgotten document back). */
  lifecycle?: { relearnChanged?: boolean };
  /** The folder index on disk (folder-index.ts FolderIndex): questions search it, loading only the files that may
   *  answer, unless a message's Sources give their own `index`. Its working set counts towards this MindBot's memory,
   *  and the governor sheds it first. */
  folder?: FolderIndex;
  /** The memory governor (modes.ts): ceilings by mode in MB (BUDGET_MB unless set), and whether to count the heap
   *  grown since this MindBot was made (Node only; off unless true, since in a host with more than MindBot in it the
   *  heap is not MindBot's alone). */
  memory?: { budgets?: Partial<Record<Mode, number>>; heap?: boolean };
  /** Study on its own while the app is idle: after this MindBot's quiet spell and `afterMs` more (5 minutes unless
   *  set) with no turn, one study slice at a time, `gapMs` apart (5 s), within the learning ceiling, never during a
   *  turn and stepping back as soon as one comes; it stops when a slice has nothing to do, until the next turn. One
   *  unref'd timer at most; no polling. On unless false. */
  autoStudy?: boolean | { afterMs?: number; gapMs?: number };
  /** Hold back when the machine is short of memory or on a low battery (os/env.ts pressure): let go of what can be
   *  built again after each turn, and keep background study waiting. On unless false. */
  frugal?: boolean;
} = {}): MindBot {
  if (o.host?.onHang) void import('./pace.ts').then(m => { pace = m; m.onHang(h => o.host?.onHang?.(h)); }, () => undefined);
  if (o.idleMs !== undefined) setQuiet(o.idleMs);
  /* this MindBot's own mode, quiet spell and memory governor (modes.ts, idle.ts) */
  const modes = new ModeState(o.memory?.budgets);
  const gov = new Governor(modes, { heap: o.memory?.heap === true });
  const folder = o.folder;
  if (folder) gov.add({ name: 'folder', bytes: () => folder.workingBytes(), shed: () => folder.shed() });
  gov.add({ name: 'pieces', bytes: () => { const r = ramUsed(); return r.pieces + r.meaning; }, shed: () => freeRam() });
  /* general knowledge, word tables, the scholar's library, compiled rules: built again when next needed */
  gov.add({ name: 'knowledge', bytes: () => 0, shed: () => release() });
  const auto = o.autoStudy === false ? null : { afterMs: (typeof o.autoStudy === 'object' ? o.autoStudy.afterMs : undefined) ?? 5 * 60_000, gapMs: (typeof o.autoStudy === 'object' ? o.autoStudy.gapMs : undefined) ?? 5_000 };
  let studyTimer: ReturnType<typeof setTimeout> | undefined, autoRunning = false;
  const quiet = new Quiet(o.idleMs ?? quietMs(), () => { modes.quiet(); });
  /* how short the machine was after the last turn (frugal) */
  let short: 'ok' | 'tight' | 'critical' = 'ok';
  const frugal = async () => {
    if (o.frugal === false) return;
    try {
      short = await (await import('./os/pressure')).pressureNow(host);
      if (short !== 'ok') { release(); if (short === 'critical') freeRam(); }
    } catch { short = 'ok'; }
  };
  const stopStudy = () => { if (studyTimer !== undefined) { clearTimeout(studyTimer); studyTimer = undefined; } };
  const scheduleStudy = (ms: number) => {
    if (!auto) return;
    stopStudy();
    studyTimer = setTimeout(() => { studyTimer = undefined; void autoSlice(); }, Math.max(0, ms));
    (studyTimer as { unref?: () => void }).unref?.();
  };
  const own = {
    begin: () => {
      stopStudy();
      modes.beginTurn();
      /* the caches of passages and meaning numbers fit inside the normal ceiling (they are only for speed) */
      const cap = modes.budgets.normal * 1048576;
      capRam(Math.floor(cap * 0.4), Math.floor(cap * 0.2));
    },
    done: () => {
      quiet.touch();
      void gov.check();
      void frugal();
      scheduleStudy((quiet.ms > 0 ? quiet.ms : 0) + (auto?.afterMs ?? 0));
    },
  };
  const host = o.host ?? {}, space = o.space ?? 'mindbot';
  const research = o.research;
  let dialogue: ResearchDialogue | undefined;
  /* the engine given, or one kept under this MindBot's namespace, made and opened the first time it is needed */
  let made: Promise<MindBotV2> | undefined;
  /* the ledger of sources: the store of record for what was learned and what was forgotten (lifecycle.ts) */
  const lifeKept = localIn(space, o.store);
  /* loaded when first needed: a turn given documents, a forget, an index pass, or a ledger already kept */
  let ledgerNow: Ledger | undefined;
  let ledgerP: Promise<Ledger> | undefined;
  const ledgerOf = () => ledgerP ??= import('./ledger.ts').then(m => ledgerNow = new m.Ledger(lifeKept, { relearnChanged: o.lifecycle?.relearnChanged }));
  const kept0 = () => { try { return lifeKept.getItem(LEDGER_KEY) !== null; } catch { return false; } };
  const hasLedger = () => ledgerNow !== undefined || kept0();
  if (hasLedger()) void ledgerOf().catch(() => undefined);
  /* documents the background indexer took, waiting for a study pass to learn them (scholar learnQueued) */
  /* each document's content hash, worked out again only when its version, date or length changed */
  const hashes = new Map<string, { sig: string; hash: string }>();
  const queued: Doc[] = [];
  const queue = { drop: (match: (path: string) => boolean) => { let n = 0; for (let i = queued.length - 1; i >= 0; i--) if (match(queued[i].path)) { queued.splice(i, 1); n++; } return n; } };
  /* why the advanced part (the research engine) could not start, when it could not; said once in the console */
  let v2: { on: boolean | null; error?: string; at?: number } = { on: null };
  const wired = new WeakSet<MindBotV2>();
  const wire = async (mind: MindBotV2) => {
    v2 = { on: true };
    if (wired.has(mind)) return mind;
    wired.add(mind);
    /* its tombstones read through the ledger; its own list moved in once */
    try { const ledger = await ledgerOf(); if (!ledger.migrated()) ledger.migrate(mind.exportSnapshot().forgotten ?? []); mind.useLedger(ledger.view()); } catch { /* it keeps its own list */ }
    /* an engine the app made keeps its facts in the one fact table from now on; what it holds is moved in once */
    if (research?.engine === mind) {
      try {
        const { FactTableStore } = await import('./developmental/fact-store.ts');
        let ft: InstanceType<typeof FactTableStore> | undefined;
        if (mind.useFacts(inner => (ft = new FactTableStore(inner, localIn(space, o.store))))) ft?.adopt(mind.exportSnapshot().facts);
      } catch { /* it keeps its facts in its own store */ }
    }
    return mind;
  };
  const failed = (error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    if (v2.error === undefined) { try { console.warn(`MindBot: the advanced part (research engine) is off: ${message}`); } catch { /* no console */ } }
    v2 = { on: false, error: message, at: Date.now() };
  };
  const engine = (): Promise<MindBotV2> => (research?.engine ? Promise.resolve(research.engine) : made ??= (async () => {
    const [{ MindBotV2 }, { SpaceStore }, { FactTableStore }] = await Promise.all([import('./developmental/v2'), import('./developmental/space-store'), import('./developmental/fact-store.ts')]);
    /* its facts in the one fact table (fact-table.ts), the rest of what it keeps in its snapshot */
    const mind = new MindBotV2(new FactTableStore(new SpaceStore({ space, store: o.store }), localIn(space, o.store)));
    await mind.open();
    return mind;
  })().catch(error => { made = undefined; throw error; })).then(wire, error => { failed(error); throw error; });
  let indexer: Indexer | undefined;
  const indexing = () => indexer ??= new Indexer({
    namespace: space, policy: o.indexing, store: o.store ? localIn(space, o.store) : undefined,
    background: () => host.backgroundIndexing === true,
    busy: () => turns > 0 || host.busy?.() === true,
    isLocal: host.isLocal ? (path: string) => host.isLocal!(path) : undefined,
  });
  /* curriculum work runs on the turn line (so a turn never shares the memory with it) but counts as no turn: it
     steps back the moment a turn is waiting */
  const kept = localIn(space, o.store);
  const idle = () => turns === 0 && host.busy?.() !== true;
  /* a host hook that throws counts as busy: learning never starts on a guess */
  const hostBusy = () => { try { return host.busy?.() === true; } catch { return true; } };
  const onLine = <T>(work: () => Promise<T>): Promise<T> => {
    /* (in this MindBot's own host, store and namespace, as a turn is: what study reads or keeps is its own) */
    const job = line.then(() => { setHost(host); setStore(o.store); setSpace(space); const end = busyWith('studying'); return work().finally(end); });
    line = job.catch(() => undefined);
    return job;
  };
  /* the memory study uses: the research engine when there is one, otherwise one made for the call and let go after */
  const withMind = async <T>(work: (mind: MindBotV2) => Promise<T>): Promise<T> => {
    const mind = await engine();
    try { return await work(mind); } finally { if (!research) made = undefined; }
  };
  /* the folder index goes through the lifecycle (folder-index.ts FolderGate): a file is admitted with its content hash;
     a forgotten one is refused; what was learned from a version replaced or removed is taken back, on the turn line
     (never waited for here, so the folder index never waits on a turn) */
  const retracting = new Set<string>();
  if (folder) folder.useGate({
    admit: async (path, hash) => { try { return (await ledgerOf()).admit(path, hash); } catch { return 'new'; } },
    retract: path => {
      if (retracting.has(path)) return;
      retracting.add(path);
      void inTurn(host, space, o.store, async () => {
        retracting.delete(path);
        try { hashes.delete(path); await (await F()).forgetSource(path, await reach(), { tombstone: false }); } catch { /* taken back at its next change */ }
      }).catch(() => undefined);
    },
  });
  /* what a question reads of the folder index: never a file the ledger refuses (a forget still under way) */
  const refusedNow = (d: Doc) => { try { return !!ledgerNow?.refused(d.path); } catch { return false; } };
  const folderIx = folder && {
    around: async (q: string, ao?: { files?: number }) => { const r = await folder.around(q, ao); const docs = r.docs.filter(d => !refusedNow(d)); return docs.length === r.docs.length ? r : { ...r, docs }; },
    all: async () => (await folder.all()).filter(d => !refusedNow(d)),
  };
  const api: MindBot = {
    study: async so => {
      const out: SliceReport[] = [];
      const deep = so?.deep === true;
      let end: (() => void) | undefined;
      const slices = Math.max(1, Math.min(deep ? 32 : 8, Math.floor(so?.slices ?? 1)));
      /* the governor refuses a heavier mode while what is held already passes its ceiling (after shedding) */
      if (short === 'critical') return [{ ran: false, reviewed: 0, waited: 'memory' }];
      if (!gov.allows(deep ? 'deep-study' : 'learning')) { await gov.check(); if (!gov.allows(deep ? 'deep-study' : 'learning')) return [{ ran: false, reviewed: 0, waited: 'memory' }]; }
      /* what the background indexer read is learned first, in this pass, on the turn line, never during a turn */
      if (queued.length && idle() && (!so?.sample || mayStudy(so.sample).ok)) await onLine(async () => {
        if (!idle()) return;
        end ??= modes.beginLearning(deep, turns, hostBusy()) ?? undefined;
        const ledger = await ledgerOf();
        const docs = queued.splice(0, queued.length).filter(d => !ledger.refused(d.path));
        try { await (await import('./stages/scholar-learned.ts')).learnQueued(kept, docs, idle); } catch { /* read in a turn instead */ }
      });
      /* in a worker made for the pass, where one can be (worker.ts); if it cannot run, in this thread below */
      const W = o.isolate !== false && !research && !o.mentor?.teachers?.length ? await import('./worker.ts').catch(() => null) : null;
      const entry = W?.workerEntry() ?? null;
      if (W && entry) {
        const decision = so?.sample ? mayStudy(so.sample) : { ok: true as const };
        if (!decision.ok) return [{ ran: false, reviewed: 0, waited: 'resources:' + decision.reason }];
        if (!idle()) return [{ ran: false, reviewed: 0, waited: 'busy' }];
        /* a small young generation: fewer pages grown in the worker during the pass (the pass's highest memory falls by
           about a tenth; it runs somewhat slower) */
        const limits = (typeof o.isolate === 'object' ? o.isolate.limits : undefined) ?? { maxYoungGenerationSizeMb: 2 };
        const reports = await onLine(async () => {
          if (!idle()) return [{ ran: false, reviewed: 0, waited: 'busy' }] as SliceReport[];
          end ??= modes.beginLearning(deep, turns, hostBusy()) ?? undefined;
          return await W.studyInWorker({ entry, limits, idle, store: () => o.store ?? (globalThis as { localStorage: Storage }).localStorage,
            job: { space, slices, deep, now: so?.now, allowRemote: o.mentor?.allowRemote === true, agreement: o.mentor?.agreement } }).catch(() => null);
        });
        if (reports) { end?.(); return reports; }
      }
      for (let i = 0; i < slices; i++) {
        const decision = so?.sample ? mayStudy(so.sample) : { ok: true as const };
        if (!decision.ok) { out.push({ ran: false, reviewed: 0, waited: 'resources:' + decision.reason }); break; }
        if (!idle()) { out.push({ ran: false, reviewed: 0, waited: 'busy' }); break; }
        const r = await onLine(async () => {
          try {
            if (!idle()) return { ran: false, reviewed: 0, waited: 'busy' } as SliceReport;
            /* learning (or deep study) starts here, on the turn line with no turn waiting, and ends after the call */
            end ??= modes.beginLearning(deep, turns, hostBusy()) ?? undefined;
            const C = await import('./developmental/curriculum.ts');
            return await withMind(mind => C.studySlice({ mind, packages: C.educationPackages, kept, idle, now: so?.now,
              teachers: o.mentor?.teachers, allowRemote: o.mentor?.allowRemote === true, agreement: o.mentor?.agreement }));
          } catch { return { ran: false, reviewed: 0, waited: 'failed' } as SliceReport; }
        });
        out.push(r);
        if (!r.ran || r.waited) break;
        /* past the learning ceiling after shedding: the pass stops here, the next resumes */
        if ((await gov.check()).length && !gov.allows(deep ? 'deep-study' : 'learning')) { out.push({ ran: false, reviewed: 0, waited: 'memory' }); break; }
      }
      /* what the pass loaded is let go, and MindBot is dormant again */
      end?.();
      return out;
    },
    curriculum: co => onLine(async () => {
      const C = await import('./developmental/curriculum.ts');
      const packages = await C.educationPackages();
      try { return await withMind(mind => C.progress(kept, packages, mind, co?.now)); } catch { return C.progress(kept, packages, undefined, co?.now); }
    }),
    claim: c => onLine(async () => { try { return (await import('./developmental/curriculum.ts')).queueClaim(kept, c); } catch { return false; } }),
    /* indexing runs outside the turn line, so a long pass never holds up an answer; it steps back while turns run */
    index: async (job, io) => {
      /* a pass that starts while nothing else runs is learning; one that starts during a conversation steps back on
         its own (restraint.ts) and changes no mode */
      const end = gov.allows('learning') ? modes.beginLearning(false, turns, hostBusy()) : null;
      const watched = busyWith('indexing');
      try { return await indexing().run(lived(job), io); } finally { end?.(); watched(); }
    },
    mode: () => modes.info(),
    memory: () => gov.info(),
    mind: () => inTurn(host, space, o.store, async () => {
      try { return (await import('./my-mind')).mindNow(); } catch { return { facts: [], taught: [], words: [], notes: [], parts: [], map: { nodes: [], links: [] } }; }
    }),
    change: c => inTurn(host, space, o.store, async () => { try { return (await import('./my-mind')).changeMind(c); } catch { return false; } }, own),
    machine: async () => { const E = await import('./os/env'); const m = await E.machine(host); return m ? { ...m, pressure: E.pressure(m) } : null; },
    sources: () => { try { return ledgerNow?.list() ?? []; } catch { return []; } },
    status: () => {
      const all = (() => { try { return ledgerNow?.list() ?? []; } catch { return []; } })();
      return {
        advanced: { configured: !!research, on: research ? v2.on : null, ...(v2.error ? { error: v2.error, at: v2.at } : {}) },
        sources: { live: all.filter(x => x.state === 'live').length, forgotten: all.filter(x => x.state === 'forgotten').length, pending: all.filter(x => x.pending).length, cut: all.filter(x => x.read).length, queued: queued.length },
      };
    },
    relearn: pathOrFolder => inTurn(host, space, o.store, async () => {
      try { if (typeof pathOrFolder !== 'string' || !pathOrFolder) return 0; await (await F()).finishForgets(await reach()); return (await ledgerOf()).relearn(pathOrFolder); } catch { return 0; }
    }, own),
    forgetFolder: folder => inTurn(host, space, o.store, async () => {
      try { return await (await F()).forgetFolder(folder, await reach()); } catch { return 0; }
    }, own),
    indexing: () => indexing().info(),
    /* MindBot is a side feature: whatever goes wrong inside a turn, the host gets a reply, never a throw */
    respond: (text, src) => inTurn(host, space, o.store, async () => {
      try {
        /* forgets a failure left under way are finished first (lifecycle.ts) */
        if (hasLedger() && (await ledgerOf()).pending().length) await (await F()).finishForgets(await reach());
        const s0 = admitted(src);
        const reply = await answer(text, folderIx && !s0.index ? { ...s0, index: folderIx } : s0);
        return withNext(text, await disclosed(reply));
      } catch { return { kind: 'none', text: FAILED } as Reply; }
    }, own),
    feedback: (reply, up) => inTurn(host, space, o.store, async () => { try { rate(reply, up); } catch { /* not kept */ } }, own),
    undo: reply => inTurn(host, space, o.store, async () => {
      try {
        const u = reply && reply.kind === 'say' ? reply.undo : undefined;
        if (!u?.q) return false;
        const V = await import('./voice.ts');
        return V.lifeSet(u.q, u.prev ? u.prev.a : null, u.prev?.year !== undefined ? { year: u.prev.year } : {});
      } catch { return false; }
    }, own),
    /* each part is forgotten even when another part fails (a research refresh that throws, no storage in Node) */
    forget: () => inTurn(host, space, o.store, async () => {
      await (await F()).forgetEverything({
        space, indexing,
        before: [() => { queued.length = 0; hashes.clear(); }, () => research?.refresh?.(), async () => { if (research?.engine || made) await (await engine()).clear(); }, () => dialogue?.reset()],
        /* (a made engine keeps its memory in the namespace just cleared: it reads it again, empty, so it may save) */
        after: [async () => { if (made && !research?.engine) await made.then(m => m.open()).catch(() => undefined); }],
      });
    }),
    retract: path => inTurn(host, space, o.store, async () => {
      try {
        const ledger = await ledgerOf();
        hashes.delete(path);
        const r = await (await F()).forgetSource(path, await reach(), { tombstone: false });
        ledger.drop(path);
        return r;
      } catch { return { files: false, scholar: false, knowledge: false, graph: false, engine: false, claims: 0, failed: ['retract'] }; }
    }),
    forgetSource: path => inTurn(host, space, o.store, async () => {
      try { return await (await F()).forgetSource(path, await reach()); } catch { return { files: false, scholar: false, knowledge: false, graph: false, engine: false, claims: 0, failed: ['forget'] }; }
    }),
  };
  /* idle study (autoStudy): one slice when the timer fires, if no turn runs or waits, the host is not busy and the
     learning ceiling holds; the next only when that one studied something */
  async function autoSlice() {
    if (!auto || autoRunning || turns > 0 || hostBusy() || short !== 'ok' || !gov.allows('learning')) return;
    autoRunning = true;
    let r: SliceReport[] = [];
    try { r = await api.study({ slices: 1 }); } catch { r = []; } finally { autoRunning = false; }
    if (r[0]?.ran && !r[0].waited && turns === 0) scheduleStudy(auto.gapMs);
  }
  scheduleStudy((quiet.ms > 0 ? quiet.ms : 0) + (auto?.afterMs ?? 0));
  return api;
  /* what forgetting a document reaches that only this MindBot knows (forget.ts): its engine, opened for the call and
     let go after when the app gave none; where its curriculum is kept; its indexing record */
  async function reach(): Promise<Reach> {
    return {
      kept, indexing, ledger: await ledgerOf(), queued: queue, ...(folder ? { folder } : {}),
      /* (an engine the app configured that fails to open throws, so the forget stays pending and is retried) */
      engine: async () => {
        try { const mind = await engine(); if (!research) made = undefined; return mind; } catch (error) { if (research) throw error; return null; }
      },
    };
  }
  function hashOf(d: Doc): string {
    const len = d.units.reduce((n, u) => n + (u?.text?.length ?? 0), 0);
    const sig = d.rev !== undefined || d.modified !== undefined ? `${d.rev ?? ''}:${d.modified ?? ''}:${len}` : '';
    const had = hashes.get(d.path);
    if (sig && had?.sig === sig) return had.hash;
    const hash = hashText(d.units);
    if (hashes.size > 50000) hashes.clear();
    hashes.set(d.path, { sig, hash });
    return hash;
  }
  /* the documents a turn is given, through the ledger: a forgotten one (or one still being forgotten) is left out, a
     changed one has what was learned from its old version taken back first (lifecycle.ts) */
  function admitted(src: Sources): Sources {
    const given = src.docs;
    let got: Promise<Doc[]> | undefined;
    return { ...src, docs: () => got ??= (async () => {
      const docs = await given();
      if (!Array.isArray(docs) || (!docs.length && !hasLedger())) return docs;
      const ledger = await ledgerOf();
      const changed: string[] = [];
      const out = ledger.batch(() => docs.filter(d => {
        if (!d || typeof d.path !== 'string' || !d.path || d.path.startsWith('pack:') || !Array.isArray(d.units)) return true;
        const a = ledger.admit(d.path, hashOf(d));
        if (a === 'changed') changed.push(d.path);
        return a !== 'refused';
      }));
      for (const p of changed) await (await F()).forgetSource(p, await reach(), { tombstone: false }).catch(() => undefined);
      return out;
    })() };
  }
  /* an answer drawn from a document a cap cut short says so: "I read only the first N of M characters of …" */
  async function disclosed(reply: Reply): Promise<Reply> {
    try {
      const cut = takeCuts(space);
      if (!cut.length && !ledgerNow) return reply;
      const ledger = await ledgerOf();
      ledger.batch(() => { for (const [p, n, m] of cut) ledger.markRead(p, n, m); });
      const cites = (reply as { cites?: { path: string; name: string }[] }).cites;
      if (reply.kind !== 'answer' || !cites?.length) return reply;
      const lines = [...new Set(cites.map(c => cutLine(ledger.get(c.path), c.name || c.path)).filter(Boolean))];
      return lines.length ? { ...reply, text: `${(reply as { text: string }).text}\n${lines.join(' ')}` } as Reply : reply;
    } catch { return reply; }
  }
  /* an index job through the ledger: a forgotten file is not taken; a file too big to open is recorded as not read;
     what is taken is queued for a study pass to learn (scholar learnQueued) */
  function lived(job: IndexJob): IndexJob {
    const most = (o.indexing?.maxFileBytes ?? DEFAULT_INDEX_POLICY.maxFileBytes);
    return {
      list: () => (async function* () {
        const l = await job.list();
        const ledger = await ledgerOf();
        for await (const e of l as AsyncIterable<IndexEntry>) {
          if (!e || typeof e.path !== 'string') continue;
          if (ledger.refused(e.path)) continue;
          if (e.size !== undefined && e.size > most) ledger.markRead(e.path, 0, e.size, 'bytes');
          yield e;
        }
      })(),
      read: e => job.read(e),
      /* a file the folder index keeps (or cut for space) at this date is not read again: a look every 4 h is cheap */
      ...(job.unchanged || folder ? { unchanged: async (e: IndexEntry) => (await job.unchanged?.(e)) === true || (!!folder && typeof e.modified === 'number' && await folder.same(e.path, e.modified)) } : {}),
      take: async (e, content) => {
        if ((await ledgerOf()).refused(e.path)) return;
        await job.take(e, content);
        try {
          const name = e.path.split(/[\\/]/).pop() || e.path;
          const units = typeof content === 'string' ? content.split(/\n\s*\n/).map((t, i) => ({ where: `Part ${i + 1}`, text: t.trim() })).filter(u => u.text)
            : (host.textUnits?.(name, content) ?? []);
          if (!units.length) return;
          queued.push({ path: e.path, name, modified: e.modified, units });
          /* at most 24 documents and about 512 thousand characters wait; the oldest go first */
          let chars = queued.reduce((n, d) => n + d.units.reduce((k, u) => k + u.text.length, 0), 0);
          while (queued.length > 24 || (queued.length > 1 && chars > 524288)) { const old = queued.shift()!; chars -= old.units.reduce((k, u) => k + u.text.length, 0); }
        } catch { /* learned in a turn instead */ }
      },
    };
  }
  /* what the chat says about the advanced part: on, not in this app, or off and why (MB-D09) */
  async function advancedLine(): Promise<string> {
    if (!research) return 'The advanced part (the research engine) is not turned on in this app.';
    if (v2.on === null) await engine().catch(() => null);
    return v2.on === false
      ? `The advanced part (the research engine) is off: it could not start (${(v2.error ?? 'unknown error').slice(0, 160)}). I'm answering with the basic engine, from your files and what you tell me.`
      : 'The advanced part (the research engine) is on.';
  }
  async function answer(text: string, src: Sources): Promise<Reply> {
    if (text.length <= 120 && /\b(?:advanced part|research engine|advanced engine)\b/i.test(text) && /\b(?:on|off|working|running|status|why|broken|failed|enabled|disabled)\b/i.test(text)) return { kind: 'say', text: await advancedLine() };
    const explicit = text.startsWith('/study ');
    /* "forget my files": the app lets its folders go, and MindBot forgets what it learned from every file it was
       given, in every store (forget.ts) */
    const given = src.forgetFiles;
    src = { ...src, forgetFiles: async () => {
      /* (the documents are listed before the app lets its folders go, while it still offers them) */
      const paths = [...(await src.docs().catch(() => [])).map(d => d.path), ...(folder ? await folder.list().catch(() => [] as string[]) : [])].filter(p => !p.startsWith('pack:'));
      const n = given ? await given() : 0;
      const here = await (await F()).forgetFiles(paths, await reach()).catch(() => 0);
      return n || here;
    } };
    /* "forget Downloads": the app lets that folder go, and MindBot forgets what was read from it */
    if (src.folders && !src.forgetFolder && host.dropFolder) src = { ...src, forgetFolder: async f => {
      try { await host.dropFolder!(f); } catch { /* still forgotten here */ }
      return (await F()).forgetFolder(f, await reach()).catch(() => 0);
    } };
    if (!research || (!explicit && !research.conversation)) {
      dialogue?.reset();
      return respondOnce(text, src);
    }
    // Keep V1 answers and actions authoritative in the ordinary chat path.
    const original = explicit ? undefined : await respondOnce(text, src);
    if (original && original.kind !== 'none') {
      dialogue?.reset();
      return original;
    }
    let mind: MindBotV2;
    try { mind = await engine(); } catch {
      /* the older engine answers; asked for the advanced part itself, it says that part is off and why */
      if (original && original.kind !== 'none') return original;
      return explicit ? { kind: 'say', text: await advancedLine() } : original ?? { kind: 'say', text: await advancedLine() };
    }
    if (!dialogue) {
      const { ResearchDialogue } = await import('./developmental/dialogue');
      dialogue = new ResearchDialogue(mind, research.curriculum);
    }
    try {
      await research.refresh?.();
      /* what the app studied again from a forgotten source does not come back (lifecycle.ts) */
      const ledger = await ledgerOf();
      for (const x of mind.sources()) if (ledger.refused(x)) await mind.retract(x).catch(() => undefined);
      await research.prepare?.();
    } catch (error) {
      if (original) return original;
      throw error;
    }
    if (explicit) {
      const request = text.slice('/study '.length).trim();
      const { handleStudyCommand } = await import('./developmental/commands');
      const message = await handleStudyCommand(mind, research.curriculum, request);
      if (message !== undefined) { dialogue.reset(); return { kind: 'say', text: message }; }
      const setting = /^remember my ([a-z][a-z -]{0,39}) is (.{1,128})$/i.exec(request);
      const recall = /^what is my ([a-z][a-z -]{0,39})\?$/i.exec(request);
      const remove = /^forget my ([a-z][a-z -]{0,39})$/i.exec(request);
      const name = (setting ?? recall ?? remove)?.[1].trim().toLowerCase();
      if (name) {
        dialogue.reset();
        const scope = research.curriculum;
        if (setting || remove) await mind.setPreference(scope, name, setting ? setting[2] : null);
        const value = mind.preference(scope, name);
        return { kind: 'say', text: remove ? 'I forgot your ' + name + ' preference.' :
          value ? 'Your ' + name + ' is ' + value + '.' : 'I have no saved preference for ' + name + '.' };
      }
    }
    const reply = dialogue.answer(explicit ? text.slice('/study '.length) : text);
    if (!reply) return original ?? { kind: 'none', text: 'Ask “Is X a member of Y?” or follow up with “What about Z?”' };
    return {
      kind: 'answer', text: reply.text, from: 'files', fixed: [],
      cites: reply.evidence.map(e => ({
        path: e.source, name: research.sourceName?.(e.source) ?? e.source, where: `Revision ${e.revision} · ${e.span ? e.span + ' · ' : ''}${e.negative ? 'negative' : 'positive'} report`
      }))
    };
  }
}
/** The reply with its one-tap next steps, when there are any. */
function withNext(text: string, reply: Reply): Reply {
  const next = nextSteps(text, reply as Parameters<typeof nextSteps>[1]);
  return next.length ? { ...reply, next } : reply;
}

export { respondOnce as respond, type Reply, type Sources };
export { BUDGET_MB, type Mode, type ModeInfo } from './modes';
/** What MindBot knows about networks, Windows and Linux, and the machine it runs on (know-how.ts), for any part of
 *  an app to use. Loaded on first call: nothing of it is held until then. */
export const knowHow = () => import('./know-how');
export type { KeptStore } from './space';
export type { Forgotten } from './forget';
export type { SourceStatus, SourceState } from './lifecycle';
export { setHost, host, type Host } from './host';
export type { Doc, Passage } from './find';
export type { Item, Source, Frame, Evidence, Gap, Scope, Interval } from './contracts';
/* scope and time readers (parseScope, parseInterval…): import them from './developmental/scope-time.ts' (not re-exported
   here, so an app that never uses them does not load them) */
export { DEFAULT_INDEX_POLICY, isPlaceholderName, type IndexJob, type IndexEntry, type IndexReport, type IndexInfo, type IndexPolicy } from './developmental/restraint';
export { type MemoryInfo } from './modes';
export type { Mind, MindChange, MindFact, MindNode, MindLink } from './my-mind';
export type { PageStore, FolderStats } from './folder-index.ts';
