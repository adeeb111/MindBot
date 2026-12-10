/* MindBot: the conversation, memory, understanding and reasoning.
     const bot = createMindBot({ host, space: 'myapp' });
     const reply = await bot.respond('what is the rent?', { docs, attached: [], model: false });
   Each MindBot has its own host (what the app gives it) and its own namespace (where its memory is kept), so two of
   them on one page never mix. Turns run one at a time, across every MindBot on the page: a message sent while another
   is being answered waits its turn, so "and the deposit?" always follows the answer it refers to. */
import { respond as respondOnce, type Reply, type Sources } from './chat';
import { setHost, type Host } from './host';
import { setSpace, local, session } from './space';
import type { ResearchDialogue } from './developmental/dialogue';
import type { MindBotV2 } from './developmental/v2';

export interface MindBot {
  respond(text: string, src: Sources): Promise<Reply>;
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
  research?: { engine: MindBotV2; curriculum: string };
} = {}): MindBot {
  const host = o.host ?? {}, space = o.space ?? 'mindbot';
  const research = o.research;
  let dialogue: ResearchDialogue | undefined;
  return {
    respond: (text, src) => inTurn(host, space, async () => {
      if (!text.startsWith('/study ') || !research) {
        dialogue?.reset();
        return respondOnce(text, src);
      }
      if (!dialogue) {
        const { ResearchDialogue } = await import('./developmental/dialogue');
        dialogue = new ResearchDialogue(research.engine, research.curriculum);
      }
      const reply = dialogue.answer(text.slice('/study '.length));
      if (!reply) return { kind: 'none', text: 'Ask “Is X a member of Y?” or follow up with “What about Z?”' };
      return {
        kind: 'answer', text: reply.text, from: 'files', fixed: [],
        cites: reply.evidence.map(e => ({
          path: e.source, name: e.source, where: `Revision ${e.revision} · ${e.span ? e.span + ' · ' : ''}${e.negative ? 'negative' : 'positive'} report`
        }))
      };
    }),
    forget: () => inTurn(host, space, async () => {
      await research?.engine.clear();
      dialogue?.reset();
      local.clear();
      session.clear();
      try { indexedDB.deleteDatabase(`${space}-ask`); } catch { /* none */ }
    }),
  };
}

export { respondOnce as respond, type Reply, type Sources };
export { setHost, host, type Host } from './host';
export type { Doc, Passage } from './find';
export type { Item, Source, Frame, Evidence, Gap } from './contracts';
