/* MindBot: the conversation, memory, understanding and reasoning.
     const bot = createMindBot({ host, space: 'myapp' });
     const reply = await bot.respond('what is the rent?', { docs, attached: [], model: false });
   Each MindBot has its own host (what the app gives it) and its own namespace (where its memory is kept), so two of
   them on one page never mix. Turns run one at a time, across every MindBot on the page: a message sent while another
   is being answered waits its turn, so "and the deposit?" always follows the answer it refers to. */
import { respond as respondOnce, type Reply, type Sources } from './chat';
import { setHost, type Host } from './host';
import { setSpace, setStore, type KeptStore } from './space';
import { touch, setQuiet } from './idle';
import { beginTurn, beginLearning, modeInfo, type ModeInfo } from './modes';
import { nextSteps, rate } from './style';
import type { ResearchDialogue } from './developmental/dialogue';
import type { MindBotV2 } from './developmental/v2';
import { Indexer, type IndexJob, type IndexReport, type IndexInfo, type IndexPolicy } from './developmental/restraint';
import { mayStudy, type ResourceSample } from './developmental/resources';
import type { SliceReport, CurriculumProgress } from './developmental/curriculum';
import type { Teacher } from './developmental/mentor';
import type { Atom } from './developmental/mir';
import { localIn } from './space';
import { forgetEverything, forgetFiles as forgetFilesHere, forgetSource as forgetOne, type Forgotten, type Reach } from './forget';

export interface MindBot {
  respond(text: string, src: Sources): Promise<Reply>;
  /** your thumbs up (true) or down (false) on a reply it gave, by the reply's text */
  feedback(reply: string, up: boolean): Promise<void>;
  /** forgets everything this MindBot kept (its namespace only): every key, the research engine, IndexedDB, and what
   *  it holds in memory (forget.ts forgetEverything) */
  forget(): Promise<void>;
  /** Forgets one document from every store that learned from it: file facts, the scholar's reading, what was learned
   *  across files, the research engine (with a tombstone) and claims read in it (forget.ts forgetSource). For a
   *  document removed or replaced in the app. Never throws; idempotent. */
  forgetSource(path: string): Promise<Forgotten>;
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
  /** The operating mode MindBot is in (modes.ts: dormant, normal, learning, deep-study) and that mode's budget for
   *  its own added memory, in megabytes. Read-only. */
  mode(): ModeInfo;
}

/* what a turn says when something inside it failed */
const FAILED = 'Something went wrong while answering that. Try again, or ask it another way.';
/* one turn at a time, for every MindBot on the page */
let line: Promise<unknown> = Promise.resolve();
/* turns being answered or waiting: indexing steps back while there are any */
let turns = 0;
function inTurn<T>(host: Host, space: string, store: KeptStore | undefined, work: () => Promise<T>): Promise<T> {
  turns++;
  beginTurn();
  const turn = line.then(() => { setHost(host); setStore(store); setSpace(space); return work(); }).finally(() => { turns--; touch(); });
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
   *  go and built again when next needed (idle.ts). 5 minutes unless set; 0 keeps it. One setting for the page. */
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
} = {}): MindBot {
  if (o.idleMs !== undefined) setQuiet(o.idleMs);
  const host = o.host ?? {}, space = o.space ?? 'mindbot';
  const research = o.research;
  let dialogue: ResearchDialogue | undefined;
  /* the engine given, or one kept under this MindBot's namespace, made and opened the first time it is needed */
  let made: Promise<MindBotV2> | undefined;
  const engine = (): Promise<MindBotV2> => research?.engine ? Promise.resolve(research.engine) : made ??= (async () => {
    const [{ MindBotV2 }, { SpaceStore }] = await Promise.all([import('./developmental/v2'), import('./developmental/space-store')]);
    const mind = new MindBotV2(new SpaceStore({ space, store: o.store }));
    await mind.open();
    return mind;
  })().catch(error => { made = undefined; throw error; });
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
    const job = line.then(work);
    line = job.catch(() => undefined);
    return job;
  };
  /* the memory study uses: the research engine when there is one, otherwise one made for the call and let go after */
  const withMind = async <T>(work: (mind: MindBotV2) => Promise<T>): Promise<T> => {
    const mind = await engine();
    try { return await work(mind); } finally { if (!research) made = undefined; }
  };
  return {
    study: async so => {
      const out: SliceReport[] = [];
      const deep = so?.deep === true;
      let end: (() => void) | undefined;
      const slices = Math.max(1, Math.min(deep ? 32 : 8, Math.floor(so?.slices ?? 1)));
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
          end ??= beginLearning(deep, turns, hostBusy()) ?? undefined;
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
            end ??= beginLearning(deep, turns, hostBusy()) ?? undefined;
            const C = await import('./developmental/curriculum.ts');
            return await withMind(mind => C.studySlice({ mind, packages: C.educationPackages, kept, idle, now: so?.now,
              teachers: o.mentor?.teachers, allowRemote: o.mentor?.allowRemote === true, agreement: o.mentor?.agreement }));
          } catch { return { ran: false, reviewed: 0, waited: 'failed' } as SliceReport; }
        });
        out.push(r);
        if (!r.ran || r.waited) break;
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
      const end = beginLearning(false, turns, hostBusy());
      try { return await indexing().run(job, io); } finally { end?.(); }
    },
    mode: () => modeInfo(),
    indexing: () => indexing().info(),
    /* MindBot is a side feature: whatever goes wrong inside a turn, the host gets a reply, never a throw */
    respond: (text, src) => inTurn(host, space, o.store, async () => {
      try { return withNext(text, await answer(text, src)); } catch { return { kind: 'none', text: FAILED } as Reply; }
    }),
    feedback: (reply, up) => inTurn(host, space, o.store, async () => { try { rate(reply, up); } catch { /* not kept */ } }),
    /* each part is forgotten even when another part fails (a research refresh that throws, no storage in Node) */
    forget: () => inTurn(host, space, o.store, async () => {
      await forgetEverything({
        space, indexing,
        before: [() => research?.refresh?.(), async () => { if (research?.engine || made) await (await engine()).clear(); }, () => dialogue?.reset()],
        /* (a made engine keeps its memory in the namespace just cleared: it reads it again, empty, so it may save) */
        after: [async () => { if (made && !research?.engine) await made.then(m => m.open()).catch(() => undefined); }],
      });
    }),
    forgetSource: path => inTurn(host, space, o.store, async () => {
      try { return await forgetOne(path, reach()); } catch { return { files: false, scholar: false, knowledge: false, graph: false, engine: false, claims: 0, failed: ['forget'] }; }
    }),
  };
  /* what forgetting a document reaches that only this MindBot knows (forget.ts): its engine, opened for the call and
     let go after when the app gave none; where its curriculum is kept; its indexing record */
  function reach(): Reach {
    return {
      kept, indexing,
      engine: async () => {
        try { const mind = await engine(); if (!research) made = undefined; return mind; } catch { return null; }
      },
    };
  }
  async function answer(text: string, src: Sources): Promise<Reply> {
    const explicit = text.startsWith('/study ');
    /* "forget my files": the app lets its folders go, and MindBot forgets what it learned from every file it was
       given, in every store (forget.ts) */
    const given = src.forgetFiles;
    src = { ...src, forgetFiles: async () => {
      /* (the documents are listed before the app lets its folders go, while it still offers them) */
      const paths = (await src.docs().catch(() => [])).map(d => d.path).filter(p => !p.startsWith('pack:'));
      const n = given ? await given() : 0;
      const here = await forgetFilesHere(paths, reach()).catch(() => 0);
      return n || here;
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
    try { mind = await engine(); } catch (error) { if (original) return original; throw error; }
    if (!dialogue) {
      const { ResearchDialogue } = await import('./developmental/dialogue');
      dialogue = new ResearchDialogue(mind, research.curriculum);
    }
    try {
      await research.refresh?.();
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
export type { KeptStore } from './space';
export type { Forgotten } from './forget';
export { setHost, host, type Host } from './host';
export type { Doc, Passage } from './find';
export type { Item, Source, Frame, Evidence, Gap, Scope, Interval } from './contracts';
export { parseScope, scopeString, parseInterval, validInterval, intervalOf } from './developmental/scope-time.ts';
export { DEFAULT_INDEX_POLICY, isPlaceholderName, type IndexJob, type IndexEntry, type IndexReport, type IndexInfo, type IndexPolicy } from './developmental/restraint';
