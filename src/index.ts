/* MindBot: the conversation, memory, understanding and reasoning.
     const bot = createMindBot({ host, space: 'myapp' });
     const reply = await bot.respond('what is the rent?', { docs, attached: [], model: false });
   Each MindBot has its own host (what the app gives it) and its own namespace (where its memory is kept), so two of
   them on one page never mix. Turns run one at a time, across every MindBot on the page: a message sent while another
   is being answered waits its turn, so "and the deposit?" always follows the answer it refers to. */
import { respond as respondOnce, type Reply, type Sources } from './chat';
import { setHost, type Host } from './host';
import { setSpace, local, session } from './space';
import { touch, setQuiet } from './idle';
import { nextSteps, rate } from './style';
import type { ResearchDialogue } from './developmental/dialogue';
import type { MindBotV2 } from './developmental/v2';
import { Indexer, type IndexJob, type IndexReport, type IndexInfo, type IndexPolicy } from './developmental/restraint';

export interface MindBot {
  respond(text: string, src: Sources): Promise<Reply>;
  /** your thumbs up (true) or down (false) on a reply it gave, by the reply's text */
  feedback(reply: string, up: boolean): Promise<void>;
  /** forgets everything this MindBot kept (its namespace only) */
  forget(): Promise<void>;
  /** One gentle index pass over the files the app offers (developmental/restraint.ts). Never throws. Background
   *  passes run only when host.backgroundIndexing is true, and not within the cooldown after a full index; manual
   *  (the person asked, "check my files") skips both. */
  index(job: IndexJob, o?: { manual?: boolean }): Promise<IndexReport>;
  /** Where indexing stands: the last full index, when it may look again, today's use, a pause. */
  indexing(): IndexInfo;
}

/* what a turn says when something inside it failed */
const FAILED = 'Something went wrong while answering that. Try again, or ask it another way.';
/* one turn at a time, for every MindBot on the page */
let line: Promise<unknown> = Promise.resolve();
/* turns being answered or waiting: indexing steps back while there are any */
let turns = 0;
function inTurn<T>(host: Host, space: string, work: () => Promise<T>): Promise<T> {
  turns++;
  const turn = line.then(() => { setHost(host); setSpace(space); return work(); }).finally(() => { turns--; touch(); });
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
} = {}): MindBot {
  if (o.idleMs !== undefined) setQuiet(o.idleMs);
  const host = o.host ?? {}, space = o.space ?? 'mindbot';
  const research = o.research;
  let dialogue: ResearchDialogue | undefined;
  /* the engine given, or one kept under this MindBot's namespace, made and opened the first time it is needed */
  let made: Promise<MindBotV2> | undefined;
  const engine = (): Promise<MindBotV2> => research?.engine ? Promise.resolve(research.engine) : made ??= (async () => {
    const [{ MindBotV2 }, { SpaceStore }] = await Promise.all([import('./developmental/v2'), import('./developmental/space-store')]);
    const mind = new MindBotV2(new SpaceStore({ space }));
    await mind.open();
    return mind;
  })().catch(error => { made = undefined; throw error; });
  let indexer: Indexer | undefined;
  const indexing = () => indexer ??= new Indexer({
    namespace: space, policy: o.indexing,
    background: () => host.backgroundIndexing === true,
    busy: () => turns > 0 || host.busy?.() === true,
    isLocal: host.isLocal ? (path: string) => host.isLocal!(path) : undefined,
  });
  return {
    /* indexing runs outside the turn line, so a long pass never holds up an answer; it steps back while turns run */
    index: (job, io) => indexing().run(job, io),
    indexing: () => indexing().info(),
    /* MindBot is a side feature: whatever goes wrong inside a turn, the host gets a reply, never a throw */
    respond: (text, src) => inTurn(host, space, async () => {
      try { return withNext(text, await answer(text, src)); } catch { return { kind: 'none', text: FAILED } as Reply; }
    }),
    feedback: (reply, up) => inTurn(host, space, async () => { try { rate(reply, up); } catch { /* not kept */ } }),
    /* each part is forgotten even when another part fails (a research refresh that throws, no storage in Node) */
    forget: () => inTurn(host, space, async () => {
      const step = async (f: () => unknown) => { try { await f(); } catch { /* the rest still goes */ } };
      await step(() => research?.refresh?.());
      if (research?.engine || made) await step(async () => (await engine()).clear());
      await step(() => dialogue?.reset());
      await step(() => local.clear());
      await step(() => session.clear());
      /* (a made engine keeps its memory in the namespace just cleared: it reads it again, empty, so it may save) */
      if (made && !research?.engine) await made.then(m => m.open()).catch(() => undefined);
      await step(() => indexing().forget());
      await step(() => indexedDB.deleteDatabase(`${space}-ask`));
    }),
  };
  async function answer(text: string, src: Sources): Promise<Reply> {
    const explicit = text.startsWith('/study ');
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
export { setHost, host, type Host } from './host';
export type { Doc, Passage } from './find';
export type { Item, Source, Frame, Evidence, Gap } from './contracts';
export { DEFAULT_INDEX_POLICY, isPlaceholderName, type IndexJob, type IndexEntry, type IndexReport, type IndexInfo, type IndexPolicy } from './developmental/restraint';
