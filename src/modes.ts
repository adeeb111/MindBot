/* MindBot's operating modes. Ask is a side feature in every app, so what MindBot holds in memory follows what it is
   doing, and each mode has a budget for MindBot's own added memory (over the app without it):

     dormant ──turn──▶ normal ──quiet spell (idle.ts)──▶ dormant
        │                                                  ▲
        └──bot.study() / bot.index(), only when idle──▶ learning (64 MB) / deep study (128 MB) ──done──┘

     dormant     5 MB   waiting: nothing built to answer is kept
     normal     30 MB   a conversation: the active turn, the knowledge it needs, the reasoning it does
     learning   64 MB   a study slice or an index pass (document learning, rule discovery)
     deep study 128 MB  a longer study the app asks for (study({ deep: true })): more slices and consolidation

   Learning and deep study start only when no turn is running or waiting and the host is not busy (the caller checks
   with mayLearn; restraint.ts and resources.ts say when the app may study at all). They never run in the background
   during a conversation. When a mode ends, what it loaded is let go: leaving normal (the quiet spell) and leaving
   learning or deep study both run idle.ts's releases (general knowledge, word tables, the scholar's library, the
   verified rules), then each handler registered for that mode, and MindBot is dormant again. Where the host has
   exposed the garbage collector (Node's --expose-gc), MindBot also asks it for a memory-reducing collection, so the
   pages a mode used go back to the system; otherwise the JavaScript engine keeps them reserved and reuses them for
   what comes next. Budgets are targets that tests/memory-modes.test.ts measures, not limits enforced at run time. */
import { onIdle, release } from './idle.ts';

export type Mode = 'dormant' | 'normal' | 'learning' | 'deep-study';
/** Each mode's budget for MindBot's own added memory, in megabytes. */
export const BUDGET_MB: Readonly<Record<Mode, number>> = Object.freeze({ dormant: 5, normal: 30, learning: 64, 'deep-study': 128 });
/** The current mode, its budget, and since when (milliseconds since the epoch). */
export interface ModeInfo { mode: Mode; budgetMb: number; since: number }

let current: Mode = 'dormant';
let since = Date.now();
const leaving: Record<Mode, (() => void)[]> = { dormant: [], normal: [], learning: [], 'deep-study': [] };

/** A module that loads something only one mode needs registers how to let it go when that mode ends. */
export const onLeave = (mode: Mode, release: () => void) => { leaving[mode].push(release); };

/** Where MindBot is now (read-only). */
export const modeInfo = (): ModeInfo => ({ mode: current, budgetMb: BUDGET_MB[current], since });

function set(next: Mode) {
  if (next === current) return;
  const prev = current;
  current = next; since = Date.now();
  for (const r of leaving[prev]) { try { r(); } catch { /* the rest still go */ } }
}

/** Asks the host's garbage collector, when the host exposed one, for a collection that gives memory back. */
function reclaim() {
  const gc = (globalThis as { gc?: (o?: unknown) => unknown }).gc;
  if (typeof gc !== 'function') return;
  try { gc({ type: 'major', execution: 'sync', flavor: 'last-resort' }); } catch { try { gc(); } catch { /* not ours to insist */ } }
}

/* the quiet spell (idle.ts) ends normal: everything built to answer is let go (the collection waits until every
   module registered with onIdle has let its things go) */
onIdle(() => { if (current === 'normal') { set('dormant'); queueMicrotask(reclaim); } });

/** A turn starts: normal. (A learning pass outside the turn line steps back on its own; normal is the stricter.) */
export function beginTurn() { set('normal'); }

/** Whether learning may start now: no turn running or waiting, and the host not busy. */
export const mayLearn = (turns: number, busy: boolean) => turns === 0 && !busy;

/** Starts learning (or deep study) and returns how to end it, or null when it may not start now. Ending it lets go of
 *  everything it loaded and leaves MindBot dormant. */
export function beginLearning(deep: boolean, turns: number, busy: boolean): (() => void) | null {
  if (turns > 0 || busy || current === 'learning' || current === 'deep-study') return null;
  set(deep ? 'deep-study' : 'learning');
  let ended = false;
  return () => {
    if (ended) return;
    ended = true;
    /* a turn took over meanwhile (an index pass runs outside the turn line): the conversation keeps what is loaded
       until its own quiet spell */
    if (current !== 'learning' && current !== 'deep-study') return;
    /* the releases of a quiet spell (onIdle sees learning, so it does not change the mode itself) */
    release();
    set('dormant');
    reclaim();
  };
}

/** Tests: back to dormant, without releasing anything. */
export function resetMode() { current = 'dormant'; since = Date.now(); }
