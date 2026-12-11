/* MindBot: the conversation, memory, understanding and reasoning.
     const bot = createMindBot({ host, space: 'myapp' });
     const reply = await bot.respond('what is the rent?', { docs, attached: [], model: false });
   Each MindBot has its own host (what the app gives it) and its own namespace (where its memory is kept), so two of
   them on one page never mix. Turns run one at a time, across every MindBot on the page: a message sent while another
   is being answered waits its turn, so "and the deposit?" always follows the answer it refers to. */
import { respond as respondOnce, type Reply, type Sources } from './chat';
import { setHost, type Host } from './host';
import { setSpace, local, session } from './space';
import { nextSteps, rate } from './style';
import type { ResearchDialogue } from './developmental/dialogue';
import type { MindBotV2 } from './developmental/v2';

export interface MindBot {
  respond(text: string, src: Sources): Promise<Reply>;
  /** your thumbs up (true) or down (false) on a reply it gave, by the reply's text */
  feedback(reply: string, up: boolean): Promise<void>;
  /** forgets everything this MindBot kept (its namespace only) */
  forget(): Promise<void>;
}

/* one turn at a time, for every MindBot on the page */
let line: Promise<unknown> = Promise.resolve();
function inTurn<T>(host: Host, space: string, work: () => Promise<T>): Promise<T> {
  const turn = line.then(() => { setHost(host); setSpace(space); return work(); });
  line = turn.catch(() => undefined);
  return turn;
}

export function createMindBot(o: {
  host?: Host;
  space?: string;
  research?: { engine: MindBotV2; curriculum: string; conversation?: boolean; refresh?: () => Promise<void>; prepare?: () => Promise<void>; sourceName?: (id: string) => string };
} = {}): MindBot {
  const host = o.host ?? {}, space = o.space ?? 'mindbot';
  const research = o.research;
  let dialogue: ResearchDialogue | undefined;
  return {
    respond: (text, src) => inTurn(host, space, async () => withNext(text, await answer(text, src))),
    feedback: (reply, up) => inTurn(host, space, async () => { rate(reply, up); }),
    forget: () => inTurn(host, space, async () => {
      await research?.refresh?.();
      await research?.engine.clear();
      dialogue?.reset();
      local.clear();
      session.clear();
      try { indexedDB.deleteDatabase(`${space}-ask`); } catch { /* none */ }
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
    if (!dialogue) {
      const { ResearchDialogue } = await import('./developmental/dialogue');
      dialogue = new ResearchDialogue(research.engine, research.curriculum);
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
      const message = await handleStudyCommand(research.engine, research.curriculum, request);
      if (message !== undefined) { dialogue.reset(); return { kind: 'say', text: message }; }
      const setting = /^remember my ([a-z][a-z -]{0,39}) is (.{1,128})$/i.exec(request);
      const recall = /^what is my ([a-z][a-z -]{0,39})\?$/i.exec(request);
      const remove = /^forget my ([a-z][a-z -]{0,39})$/i.exec(request);
      const name = (setting ?? recall ?? remove)?.[1].trim().toLowerCase();
      if (name) {
        dialogue.reset();
        const scope = research.curriculum;
        if (setting || remove) await research.engine.setPreference(scope, name, setting ? setting[2] : null);
        const value = research.engine.preference(scope, name);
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
