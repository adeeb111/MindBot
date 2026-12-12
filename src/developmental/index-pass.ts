/* An index pass (restraint.ts), loaded only when one runs, with the checks it makes on each file: is the person
   clicking or typing, did a read take too long, is the content binary or minified. */
import { mayStudy } from "./resources.ts";
import { isPlaceholderName, dayOf, type Indexer, type IndexContent, type IndexEntry, type IndexJob, type IndexReport, type SkipReason, type StopReason } from "./restraint.ts";

function defaultHeap(): number | undefined {
  try {
    const p = (globalThis as { process?: { memoryUsage?: () => { heapUsed: number } } }).process;
    if (p?.memoryUsage) return p.memoryUsage().heapUsed;
    const m = (globalThis.performance as unknown as { memory?: { usedJSHeapSize?: number } } | undefined)?.memory;
    return typeof m?.usedJSHeapSize === "number" ? m.usedJSHeapSize : undefined;
  } catch { return undefined; }
}
const defaultRest = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, Math.max(0, ms)));
const defaultClock = () => (globalThis.performance?.now ? globalThis.performance.now() : Date.now());
const dateOf = (t: number) => new Date(t).toISOString().slice(0, 10);

export /** Downloads, Documents and Desktop: read last (folder-index.ts cuts them first). */
const isLowFolder = (path: string) => /(?:^|[\\/])(?:Downloads|Documents|Desktop)(?:[\\/]|$)/i.test(path);

const TIMEOUT: unique symbol = Symbol("timeout");
/* the person's last click or key press on this page, watched once, passively (a browser host needs no wiring) */
let lastAt: number | undefined;
export const inputAt = () => lastAt;
let watching = false;
export function watchInput() {
  if (watching) return;
  watching = true;
  try {
    const w = globalThis as { addEventListener?: (t: string, f: () => void, o: object) => void };
    if (typeof w.addEventListener !== "function" || typeof (globalThis as { document?: unknown }).document === "undefined") return;
    const mark = () => { lastAt = Date.now(); };
    for (const t of ["pointerdown", "keydown", "wheel", "touchstart"]) w.addEventListener(t, mark, { capture: true, passive: true });
  } catch { /* no input to watch */ }
}

/* file kinds that are text: their bytes are looked at for signs of a binary or minified file. Other kinds (PDF, Office)
   are binary by nature and left to the host's reader. */
const TEXTLIKE = /\.(?:txt|md|markdown|csv|tsv|json|jsonl|xml|html?|css|js|mjs|cjs|ts|tsx|jsx|py|rb|go|rs|java|cs|c|h|cpp|hpp|sh|bat|ps1|ini|cfg|conf|ya?ml|toml|log|sql|svg|tex|rtf)$/i;

/** Why a file's content is not worth reading, or null: binary (a NUL in its first 8 KB) or minified (a very long line).
 *  Looks at text, and at the bytes of text-like files; never at more than the first 1 MB. */
export function unreadable(path: string, content: IndexContent, maxLine: number): "binary" | "minified" | null {
  let head: string;
  if (typeof content === "string") head = content.slice(0, 1048576);
  else {
    if (!TEXTLIKE.test(path) || !content) return null;
    const b = content.subarray(0, 8192);
    for (let i = 0; i < b.length; i++) if (b[i] === 0) return "binary";
    head = new TextDecoder("utf-8", { fatal: false }).decode(content.subarray(0, 1048576));
  }
  if (head.slice(0, 8192).includes("\u0000")) return "binary";
  let run = 0;
  for (let i = 0; i < head.length; i++) {
    const c = head.charCodeAt(i);
    if (c === 10 || c === 13) run = 0;
    else if (++run > maxLine) return "minified";
  }
  return null;
}

/** A promise that settles within ms: past it, "timeout" (the work itself goes on, but nothing waits for it). */
export function within<T>(work: Promise<T>, ms: number): Promise<T | typeof TIMEOUT> {
  let t: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<typeof TIMEOUT>(resolve => { t = setTimeout(() => resolve(TIMEOUT), ms); (t as { unref?: () => void }).unref?.(); });
  work.catch(() => undefined);
  return Promise.race([work, late]).finally(() => clearTimeout(t));
}

/** One index pass of ix (restraint.ts Indexer.run, which catches what it throws). */
export async function pass(ix: Indexer, job: IndexJob, manual: boolean, report: IndexReport): Promise<IndexReport> {
  if (!ix.o.lastInput) watchInput();
  const p = ix.policy, now = ix.now();
  const state = ix.load();
  const today = dayOf(now);
  if (state.day !== today) { state.day = today; state.dayFiles = 0; state.dayBytes = 0; }

  if (!manual && !ix.ask(ix.o.background, false, false)) return { ...report, status: "off", message: "Background indexing is off." };
  if (!manual && state.paused) return { ...report, status: "paused", detail: state.paused, message: "Indexing is paused: " + state.paused };
  /* A busy hook that fails counts as busy: when unsure, MindBot steps back. */
  const busy = () => ix.ask(ix.o.busy, false, true);
  /* the person clicked or typed just now */
  const typing = () => ix.now() - ((ix.o.lastInput ? ix.ask(ix.o.lastInput, 0, 0) : inputAt()) ?? 0) < p.inputQuietMs;
  if (busy()) return { ...report, status: "busy", message: "The app is busy; indexing waits." };
  const device = () => {
    if (!ix.o.sample) return null;
    const d = ix.ask(() => mayStudy(ix.o.sample!(), ix.o.resourcePolicy), { ok: false, reason: "invalid" } as const, { ok: false, reason: "invalid" } as const);
    return d.ok ? null : d.reason;
  };
  const held = device();
  if (held) return { ...report, status: "busy", stoppedBy: "device", detail: held, message: "Indexing waits (" + held + ")." };
  const until = job.unchanged && state.lastFull !== null ? state.lastFull + p.recheckHours * 3600000 : ix.until(state);
  if (!manual && !state.inPass && until !== null && now < until) {
    return { ...report, status: "cooling", until, message: "Cooling down until " + dateOf(until) + "." };
  }
  if (state.dayFiles >= p.maxFilesPerDay || state.dayBytes >= p.maxBytesPerDay) {
    return { ...report, status: "daily-cap", stoppedBy: state.dayFiles >= p.maxFilesPerDay ? "day-files" : "day-bytes", message: "Today's indexing limit is used; it goes on tomorrow." };
  }
  if (manual) state.paused = null;
  if (!state.inPass) { state.inPass = true; state.cursor = null; }
  ix.save(state);

  const clock = () => ix.ask(ix.o.clock, defaultClock(), defaultClock());
  const heap = () => ix.ask(ix.o.heapBytes ?? defaultHeap, undefined, undefined);
  const restFor = ix.o.rest ?? defaultRest;
  const startHeap = heap();
  let sliceStart = clock();
  /* Ends a slice when it is used up: yields, then rests long enough to keep to the duty cycle. */
  const slice = async (force = false) => {
    const worked = clock() - sliceStart;
    if (!force && worked < p.sliceMs) return;
    report.workMs += Math.max(0, worked);
    const rest = Math.max(0, worked) * (1 - p.maxDutyCycle) / p.maxDutyCycle;
    const before = clock();
    await restFor(rest);
    report.restMs += Math.max(rest, clock() - before);
    sliceStart = clock();
  };
  const skip = (path: string, reason: SkipReason) => {
    report.skippedCount++;
    if (report.skipped.length < 100) report.skipped.push({ path: path.slice(0, 1024), reason });
  };
  const stop = (by: StopReason, detail?: string): IndexReport => {
    report.workMs += Math.max(0, clock() - sliceStart);
    ix.save(state);
    return { ...report, status: "partial", stoppedBy: by, ...(detail ? { detail } : {}),
      message: "Indexed " + report.files + " files; the rest waits for the next pass (" + by + ")." };
  };

  /* Listing: bounded, in slices, nothing opened. Sorted so the cursor means the same thing next time. */
  const entries: IndexEntry[] = [];
  let truncated = false;
  try {
    const listed = await job.list();
    for await (const e of listed as AsyncIterable<IndexEntry>) {
      if (!e || typeof e.path !== "string" || !e.path) continue;
      if (entries.length >= p.maxEntries) { truncated = true; break; }
      entries.push(e);
      await slice();
      if (busy()) return stop("busy");
    }
  } catch (error) {
    const detail = "listing failed: " + (error instanceof Error ? error.message : String(error)).slice(0, 160);
    state.paused = detail;
    return { ...stop("error", detail), status: "paused", message: "Indexing paused: " + detail };
  }
  /* low-priority folders last; the cursor keeps the same order next time */
  const low = (path: string) => { try { return (ix.o.low ?? isLowFolder)(path); } catch { return false; } };
  const key = (path: string) => (low(path) ? "1" : "0") + path;
  const keyed = entries.map(e => [key(e.path), e] as const).sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  entries.length = 0;
  for (const [, e] of keyed) entries.push(e);
  const at = state.cursor === null ? "" : key(state.cursor);
  const from = state.cursor === null ? 0 : keyed.findIndex(([k]) => k > at);

  for (let i = from < 0 ? entries.length : from; i < entries.length; i++) {
    const e = entries[i];
    await slice();
    if (busy()) return stop("busy");
    if (typing()) return stop("input");
    const d = device();
    if (d) return stop("device", d);
    const h = heap();
    if (startHeap !== undefined && h !== undefined && h - startHeap > p.maxHeapGrowthMB * 1048576) return stop("memory");
    const size = typeof e.size === "number" && Number.isFinite(e.size) && e.size >= 0 ? e.size : undefined;
    /* files that are never opened are passed over first: they cost nothing and use no cap */
    const why = notLocal(ix, e);
    if (why) { skip(e.path, why); state.cursor = e.path; continue; }
    if (size !== undefined && size > p.maxFileBytes) { skip(e.path, "too-big"); state.cursor = e.path; continue; }
    /* kept as it is now: not read again */
    let kept = false;
    try { kept = job.unchanged ? (await job.unchanged(e)) === true : false; } catch { kept = false; }
    if (kept) { report.same = (report.same ?? 0) + 1; state.cursor = e.path; continue; }
    if (report.files >= p.maxFilesPerPass) return stop("files");
    if (state.dayFiles >= p.maxFilesPerDay) return stop("day-files");
    /* (bytes already read count even when the listing gave no sizes) */
    if (report.bytes >= p.maxBytesPerPass || (size !== undefined && report.files > 0 && report.bytes + size > p.maxBytesPerPass)) return stop("bytes");
    if (state.dayBytes >= p.maxBytesPerDay || (size !== undefined && report.files > 0 && state.dayBytes + size > p.maxBytesPerDay)) return stop("day-bytes");
    try {
      const began = clock();
      const got = await within(Promise.resolve().then(() => job.read(e)), p.readTimeoutMs);
      if (got === TIMEOUT) { skip(e.path, "timeout"); state.cursor = e.path; continue; }
      const content = got as IndexContent;
      const n = typeof content === "string" ? content.length : content?.byteLength ?? 0;
      const bad = n > p.maxFileBytes ? null : unreadable(e.path, content, p.maxLineChars);
      if (n > p.maxFileBytes) skip(e.path, "too-big");
      else if (bad) skip(e.path, bad);
      else {
        await job.take(e, content);
        report.files++; report.bytes += n;
        state.dayFiles++; state.dayBytes += n;
        /* keep to the reading speed */
        const owed = n / p.maxBytesPerSecond * 1000 - Math.max(0, clock() - began);
        if (owed > 1) { const t0 = clock(); await restFor(owed); report.restMs += Math.max(owed, clock() - t0); sliceStart = clock(); }
      }
    } catch (error) {
      /* The file is passed over, so a resume does not hit it again, and indexing pauses. */
      const detail = e.path.slice(0, 120) + ": " + (error instanceof Error ? error.message : String(error)).slice(0, 120);
      skip(e.path, "error");
      state.cursor = e.path;
      state.paused = detail;
      return { ...stop("error", detail), status: "paused", message: "Indexing paused after an error in " + detail };
    }
    state.cursor = e.path;
  }
  await slice(true);
  state.inPass = false;
  state.cursor = null;
  state.lastFull = ix.now();
  ix.save(state);
  const next = job.unchanged ? state.lastFull! + p.recheckHours * 3600000 : ix.until(state)!;
  return { ...report, status: "done",
    message: "Indexed " + report.files + " files" + (report.skippedCount ? ", skipped " + report.skippedCount : "") +
      (truncated ? " (listing cut at " + p.maxEntries + ")" : "") + ". Next look for new files after " + dateOf(next) + "." };
}

/** Why a file must not be opened, or null when it is safe to read. Detection uses only what was listed and the
 *  host's own check: nothing here opens the file. */
function notLocal(ix: Indexer, e: IndexEntry): SkipReason | null {
  if (e.remote) return "remote";
  if (isPlaceholderName(e.path)) return "placeholder";
  if (e.why === "symlink") return "symlink";
  const said = ix.ask(ix.o.isLocal ? () => ix.o.isLocal!(e.path) : undefined, undefined, false);
  if (said === true) return null;
  if (said === false) return "host-remote";
  if (e.local === true) return null;
  return e.why ?? (e.local === false ? "not-local" : "unsure");
}
