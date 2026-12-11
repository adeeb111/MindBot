/* What MindBot lets go after a quiet spell. Ask is a side feature in every app, so what it builds to answer (general
   knowledge, word tables) is kept only while it is used: after `quiet` milliseconds with no turn (5 minutes unless
   the app sets another, 0 for never), each module that registered with `onIdle` lets its things go, and builds them
   again the next time a turn needs them. The timer never keeps a process alive (unref in Node). */
const releases: (() => void)[] = [];
let quiet = 5 * 60_000;
let timer: ReturnType<typeof setTimeout> | undefined;

/** A module that builds something big registers how to let it go. */
export const onIdle = (release: () => void) => { releases.push(release); };

/** Lets everything registered go now (idle timer; tests; memory pressure). Never throws. */
export function release() {
  if (timer !== undefined) { clearTimeout(timer); timer = undefined; }
  for (const r of releases) { try { r(); } catch { /* the rest still go */ } }
}

/** A turn, or something a turn uses: the quiet spell starts again from now. */
export function touch() {
  if (timer !== undefined) clearTimeout(timer);
  timer = undefined;
  if (!(quiet > 0) || !Number.isFinite(quiet)) return;
  timer = setTimeout(release, quiet);
  (timer as { unref?: () => void }).unref?.();
}

/** How long a quiet spell is, in milliseconds (0: never let go). */
export function setQuiet(ms: number) {
  quiet = Number.isFinite(ms) && ms >= 0 ? ms : 5 * 60_000;
  if (timer !== undefined) touch();
}
export const quietMs = () => quiet;
