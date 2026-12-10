/* MindBot: the conversation, memory, understanding and reasoning.
     const bot = createMindBot({ host, space: 'myapp' });
     const reply = await bot.respond('what is the rent?', { docs, attached: [], model: false });
   Each MindBot has its own host (what the app gives it) and its own namespace (where its memory is kept), so two of
   them on one page never mix. Turns run one at a time, across every MindBot on the page: a message sent while another
   is being answered waits its turn, so "and the deposit?" always follows the answer it refers to. */
import { respond as respondOnce, type Reply, type Sources } from './chat';
import { setHost, type Host } from './host';
import { setSpace, local, session } from './space';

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

export function createMindBot(o: { host?: Host; space?: string } = {}): MindBot {
  const host = o.host ?? {}, space = o.space ?? 'mindbot';
  return {
    respond: (text, src) => inTurn(host, space, () => respondOnce(text, src)),
    forget: () => inTurn(host, space, async () => { local.clear(); session.clear(); try { indexedDB.deleteDatabase(`${space}-ask`); } catch { /* none */ } }),
  };
}

export { respondOnce as respond, type Reply, type Sources };
export { setHost, host, type Host } from './host';
export type { Doc, Passage } from './find';
export type { Item, Source, Frame, Evidence, Gap } from './contracts';
