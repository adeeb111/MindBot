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
   what comes next. Budgets are measured by tests/memory-modes.test.ts and enforced at run time by each MindBot's memory governor
   (Governor below): it keeps an estimate of MindBot's own memory and, past the mode's ceiling, sheds what can be built
   again and refuses to start a heavier mode.

   Each MindBot (createMindBot) has its own ModeState: its mode, its quiet spell and its study are its own, so two
   MindBots in different modes do not interfere. What modules share (general knowledge, word tables) is let go only
   when every MindBot is dormant. The functions below without a ModeState (modeInfo, beginTurn, beginLearning) act on
   one shared state, as before, for code that has no MindBot of its own. */
import { onIdle, release } from './idle.ts';

export type Mode = 'dormant' | 'normal' | 'learning' | 'deep-study';
/** Each mode's budget for MindBot's own added memory, in megabytes. */
export const BUDGET_MB: Readonly<Record<Mode, number>> = Object.freeze({ dormant: 5, normal: 30, learning: 64, 'deep-study': 128 });
/** The current mode, its budget, and since when (milliseconds since the epoch). */
export interface ModeInfo { mode: Mode; budgetMb: number; since: number }

const leaving: Record<Mode, (() => void)[]> = { dormant: [], normal: [], learning: [], 'deep-study': [] };
/** A module that loads something only one mode needs registers how to let it go when that mode ends (in any MindBot). */
export const onLeave = (mode: Mode, release: () => void) => { leaving[mode].push(release); };

/** Asks the host's garbage collector, when the host exposed one, for a collection that gives memory back. */
export function reclaim() {
  const gc = (globalThis as { gc?: (o?: unknown) => unknown }).gc;
  if (typeof gc !== 'function') return;
  try { gc({ type: 'major', execution: 'sync', flavor: 'last-resort' }); } catch { try { gc(); } catch { /* not ours to insist */ } }
}

/* every ModeState there is (one per MindBot, and the shared one) */
const states = new Set<ModeState>();
/** Whether every MindBot is dormant (what modules share may then be let go). */
export const allDormant = () => { for (const s of states) if (s.mode !== 'dormant') return false; return true; };

/** One MindBot's mode. */
export class ModeState {
  mode: Mode = 'dormant';
  since = Date.now();
  /** the ceilings the governor holds this MindBot to, by mode (megabytes) */
  budgets: Record<Mode, number>;
  constructor(budgets?: Partial<Record<Mode, number>>) { this.budgets = { ...BUDGET_MB, ...budgets }; states.add(this); }
  info(): ModeInfo { return { mode: this.mode, budgetMb: this.budgets[this.mode], since: this.since }; }
  set(next: Mode) {
    if (next === this.mode) return;
    const prev = this.mode;
    this.mode = next; this.since = Date.now();
    for (const r of leaving[prev]) { try { r(); } catch { /* the rest still go */ } }
  }
  /** A turn starts: normal. (A learning pass outside the turn line steps back on its own; normal is the stricter.) */
  beginTurn() { this.set('normal'); }
  /** This MindBot's quiet spell ended: dormant, and when every MindBot is, what modules share is let go. */
  quiet() {
    if (this.mode !== 'normal') return;
    this.set('dormant');
    if (allDormant()) { release(); queueMicrotask(reclaim); }
  }
  /** Starts learning (or deep study) and returns how to end it, or null when it may not start now. */
  beginLearning(deep: boolean, turns: number, busy: boolean): (() => void) | null {
    if (turns > 0 || busy || this.mode === 'learning' || this.mode === 'deep-study') return null;
    this.set(deep ? 'deep-study' : 'learning');
    let ended = false;
    return () => {
      if (ended) return;
      ended = true;
      /* a turn took over meanwhile (an index pass runs outside the turn line): the conversation keeps what is loaded
         until its own quiet spell */
      if (this.mode !== 'learning' && this.mode !== 'deep-study') return;
      this.set('dormant');
      /* what the pass loaded is shared with other MindBots: let go when none of them is answering */
      if (allDormant()) release();
      reclaim();
    };
  }
  /** Tests: back to dormant, without releasing anything. */
  reset() { this.mode = 'dormant'; this.since = Date.now(); }
  /** A MindBot let go for good (no longer counted). */
  close() { states.delete(this); }
}

const shared = new ModeState();
/* the page-wide quiet spell (idle.ts) ends normal everywhere: what modules share was let go */
onIdle(() => { let any = false; for (const s of states) if (s.mode === 'normal') { s.set('dormant'); any = true; } if (any) queueMicrotask(reclaim); });

/** Where the shared state is now (read-only). */
export const modeInfo = (): ModeInfo => shared.info();
/** A turn starts (shared state). */
export function beginTurn() { shared.beginTurn(); }
/** Whether learning may start now: no turn running or waiting, and the host not busy. */
export const mayLearn = (turns: number, busy: boolean) => turns === 0 && !busy;
/** Starts learning on the shared state (see ModeState.beginLearning). */
export function beginLearning(deep: boolean, turns: number, busy: boolean): (() => void) | null { return shared.beginLearning(deep, turns, busy); }
/** Tests: back to dormant, without releasing anything. */
export function resetMode() { shared.reset(); }

// ---- the memory governor

/** What a governor sees and can let go: sizes in bytes, and how to shed each (cheapest to build again first). */
export interface Sheddable { name: string; bytes(): number; shed(): void | Promise<void> }
/** One MindBot's memory now, against its mode's ceiling. */
export interface MemoryInfo { mode: Mode; estimateMB: number; ceilingMB: number; /** what was shed the last time it went over */ shed: string[]; /** how many times it has shed */ sheds: number; /** in Node: heap grown since this MindBot was made (MB) */ heapMB?: number }

const heapUsed = (): number | undefined => {
  try { const p = (globalThis as { process?: { memoryUsage?: () => { heapUsed: number } } }).process; return p?.memoryUsage ? p.memoryUsage().heapUsed : undefined; } catch { return undefined; }
};

/** Keeps one MindBot under its mode's ceiling: an estimate of its own memory (the sizes of what it holds that it
 *  knows how to size, and in Node the heap grown since it was made, the larger of the two) and, past the ceiling,
 *  sheds in order until it is under (or nothing is left to shed). A heavier mode is refused while over. */
export class Governor {
  private parts: Sheddable[] = [];
  private base = heapUsed();
  private modes: ModeState;
  private o: { heap?: boolean };
  last: string[] = [];
  sheds = 0;
  constructor(modes: ModeState, o: { heap?: boolean } = {}) { this.modes = modes; this.o = o; }
  add(p: Sheddable) { this.parts.push(p); }
  /** The ceiling for a mode (or the current one), in bytes. */
  ceiling(mode: Mode = this.modes.mode) { return this.modes.budgets[mode] * 1048576; }
  private heap() { if (this.o.heap === false) return 0; const h = heapUsed(); return h === undefined || this.base === undefined ? 0 : Math.max(0, h - this.base); }
  estimate() { let n = 0; for (const p of this.parts) { try { n += p.bytes(); } catch { /* not counted */ } } return Math.max(n, this.heap()); }
  /** Whether a mode may start: its ceiling holds what is used already. */
  allows(mode: Mode) { return this.estimate() <= this.ceiling(mode); }
  /** Sheds while over the current mode's ceiling (a dormant MindBot is held to its normal ceiling: it has just
   *  answered or is about to). Returns what was shed. */
  async check(): Promise<string[]> {
    const mode: Mode = this.modes.mode === 'dormant' ? 'normal' : this.modes.mode, cap = this.ceiling(mode);
    if (this.estimate() <= cap) return [];
    const out: string[] = [];
    for (const p of this.parts) {
      if (this.estimate() <= cap) break;
      try { await p.shed(); out.push(p.name); } catch { /* the next */ }
    }
    if (out.length) { this.last = out; this.sheds++; reclaim(); }
    return out;
  }
  info(): MemoryInfo {
    const h = this.heap();
    return { mode: this.modes.mode, estimateMB: Math.round(this.estimate() / 104857.6) / 10, ceilingMB: this.modes.budgets[this.modes.mode], shed: this.last, sheds: this.sheds, ...(this.o.heap === false || this.base === undefined ? {} : { heapMB: Math.round(h / 104857.6) / 10 }) };
  }
}
