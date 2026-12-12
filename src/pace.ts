/* Pace: MindBot is a side feature, so it must never be why the app hangs, and must never wear the disk.

   The hang watchdog. While MindBot is doing something (a turn, an index pass, a study slice), a light heartbeat ticks
   every 250 ms. A tick that comes 3 s or more late means the app's thread was held that long; the host is told once
   per hold, with what MindBot was doing then, so it can write a line to its hang.log. Nothing ticks while MindBot is
   idle, so it costs nothing then. In a browser the heartbeat cannot run during a hold: the late tick after it tells.

   Batched writes are batched.ts: a store that has flush() is flushed at the end of each turn (index.ts). */

export interface Hang { lateMs: number; doing: string; at: number }

const TICK = 250, HOLD = 3000;
let report: ((h: Hang) => void) | undefined;
const doing: string[] = [];
let timer: ReturnType<typeof setInterval> | undefined;
let last = 0, held = false;
const now = () => (globalThis.performance?.now ? globalThis.performance.now() : Date.now());

/** Where a hold is told (the host's onHang); undefined stops telling. */
export function onHang(f: ((h: Hang) => void) | undefined) { report = f; }

function tick() {
  const t = now(), late = t - last - TICK;
  last = t;
  if (late >= HOLD - TICK && !held) {
    held = true;
    try { report?.({ lateMs: Math.round(late + TICK), doing: doing.at(-1) ?? 'nothing', at: Date.now() }); } catch { /* the host's log failed: nothing more */ }
  } else if (late < HOLD - TICK) held = false;
}

/** MindBot starts something that may take a while: watched until the returned end() is called. Never throws. */
export function busy(what: string): () => void {
  doing.push(what.slice(0, 200));
  if (timer === undefined && report) {
    last = now(); held = false;
    timer = setInterval(tick, TICK);
    (timer as { unref?: () => void }).unref?.();
  }
  let ended = false;
  return () => {
    if (ended) return;
    ended = true;
    const i = doing.lastIndexOf(what.slice(0, 200));
    if (i >= 0) doing.splice(i, 1);
    if (!doing.length && timer !== undefined) { tick(); clearInterval(timer); timer = undefined; }
  };
}
/** What MindBot is doing now, for the host's hang log ("answering", "indexing C:\…"). */
export const doingNow = () => doing.at(-1) ?? 'nothing';
