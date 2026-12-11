/* Restraint: MindBot knows its place. It is a side feature in every app, never the main one, so indexing the person's
   files is done gently and rarely:
   - after a full index it waits (7 days by default) before it looks for new or changed files; a manual re-index asked
     by the host (the person said "check my files") is the only thing that skips the wait;
   - each pass and each day has a cap on files and bytes;
   - work runs in short slices that yield to the app, rests between slices so it uses a small share of the CPU, and
     stops when its memory budget is used; the next pass resumes from a saved cursor;
   - it backs off fully while the host says it is busy, or while a turn is being answered;
   - it never opens a file that is only a cloud placeholder, so it never makes a sync client download anything;
   - it never throws into the host: an error is recorded and indexing pauses until the host resumes it.
   Background passes are off unless the host turns them on. Browser-safe: it imports nothing from Node.
   Node hosts list and read granted folders with node-files.ts. */
import { localIn, onSpace, type Kept } from "../space.ts";
import { mayStudy, type ResourceSample, type ResourcePolicy } from "./resources.ts";

export type IndexPolicy = {
  /** Days to wait after a full index before looking for new or changed files. */
  cooldownDays: number;
  maxFilesPerPass: number;
  maxBytesPerPass: number;
  maxFilesPerDay: number;
  maxBytesPerDay: number;
  /** A larger file is skipped. */
  maxFileBytes: number;
  /** At most this many entries are listed in one pass; the rest wait for the next full index. */
  maxEntries: number;
  /** Work runs this long, then yields and rests. */
  sliceMs: number;
  /** Heap growth allowed during one pass, in MB. Past it the pass stops and resumes later. */
  maxHeapGrowthMB: number;
  /** The share of time indexing may work, 0..1. It rests between slices to keep to it. */
  maxDutyCycle: number;
};

export const DEFAULT_INDEX_POLICY: Readonly<IndexPolicy> = Object.freeze({
  cooldownDays: 7,
  maxFilesPerPass: 200,
  maxBytesPerPass: 32 * 1048576,
  maxFilesPerDay: 1000,
  maxBytesPerDay: 128 * 1048576,
  maxFileBytes: 8 * 1048576,
  maxEntries: 20000,
  sliceMs: 20,
  maxHeapGrowthMB: 64,
  maxDutyCycle: 0.15,
});

/** One file the host offers. local must be true (or the host's isLocal must say so) for it to be read. */
export type IndexEntry = {
  path: string;
  size?: number;
  modified?: number;
  /** true: its data is on this device. false or absent: it is not read. */
  local?: boolean;
  /** The host knows it lives elsewhere (a cloud file, a network share). */
  remote?: boolean;
  /** Why the lister judged it not local, when it did. */
  why?: SkipReason;
};
export type IndexContent = Uint8Array | string;
export type IndexJob = {
  /** The files to consider. Listing only: nothing is opened here. */
  list(): Iterable<IndexEntry> | AsyncIterable<IndexEntry> | Promise<Iterable<IndexEntry>>;
  read(entry: IndexEntry): Promise<IndexContent>;
  /** What to do with a file's content (turn it into text units, learn from it). */
  take(entry: IndexEntry, content: IndexContent): void | Promise<void>;
};
export type SkipReason = "remote" | "host-remote" | "placeholder" | "not-local" | "unsure" | "symlink" | "too-big" | "error";
export type IndexStatus = "done" | "partial" | "cooling" | "off" | "busy" | "paused" | "running" | "daily-cap";
export type StopReason = "files" | "bytes" | "day-files" | "day-bytes" | "memory" | "busy" | "device" | "error";
export type IndexReport = {
  status: IndexStatus;
  /** One plain line for the person or the host's log. */
  message: string;
  /** While cooling down: when it may look for new files again (ms since 1970). */
  until?: number;
  files: number;
  bytes: number;
  /** Up to 100 skipped files with the reason; skippedCount counts them all. */
  skipped: { path: string; reason: SkipReason }[];
  skippedCount: number;
  stoppedBy?: StopReason;
  /** For a device stop: the reason mayStudy gave. For an error: what failed. */
  detail?: string;
  /** Time spent working and resting in this pass, ms. */
  workMs: number;
  restMs: number;
};
export type IndexInfo = {
  lastFull: number | null;
  until: number | null;
  inPass: boolean;
  paused: string | null;
  today: { files: number; bytes: number };
};

type State = {
  v: 1;
  lastFull: number | null;
  /** The last path finished in the pass under way; null when no pass is under way. */
  cursor: string | null;
  inPass: boolean;
  day: string;
  dayFiles: number;
  dayBytes: number;
  paused: string | null;
};

export type IndexerOptions = {
  /** The namespace its state is kept under (the MindBot's space). */
  namespace: string;
  policy?: Partial<IndexPolicy>;
  /** Background passes run only while this says true. Off by default. */
  background?: () => boolean;
  /** The host is busy (a long job, the person typing): stop and resume later. */
  busy?: () => boolean;
  /** The host's own check that a file's data is on this device (true), or not (false), or unknown (undefined). */
  isLocal?: (path: string) => boolean | undefined;
  /** Device samples for mayStudy (resources.ts); a pass waits when it says no. */
  sample?: () => ResourceSample;
  resourcePolicy?: ResourcePolicy;
  /* For tests and unusual hosts: */
  store?: Pick<Kept, "getItem" | "setItem" | "removeItem">;
  now?: () => number;
  clock?: () => number;
  heapBytes?: () => number | undefined;
  /** Yields to the app for ms milliseconds (0: just a tick). */
  rest?: (ms: number) => Promise<void>;
};

const KEY = "index.state";
const DAY = 86400000;
const fresh = (day: string): State => ({ v: 1, lastFull: null, cursor: null, inPass: false, day, dayFiles: 0, dayBytes: 0, paused: null });
const dayOf = (t: number) => new Date(t).toISOString().slice(0, 10);
const dateOf = (t: number) => new Date(t).toISOString().slice(0, 10);

/* Where localStorage is missing (Node), state is kept here, per namespace, for the life of the process. */
const memory = new Map<string, string>();
/* The state last read, for the current namespace only; let go when the namespace changes. */
let cached: { ns: string; state: State } | undefined;
onSpace(() => { cached = undefined; });
/* One pass at a time per namespace, across every indexer on the page. */
const running = new Set<string>();

function defaultStore(ns: string): Pick<Kept, "getItem" | "setItem" | "removeItem"> {
  const kept = localIn(ns);
  const mem = (k: string) => ns + "." + k;
  return {
    getItem: k => { try { return kept.getItem(k); } catch { return memory.get(mem(k)) ?? null; } },
    setItem: (k, v) => { try { kept.setItem(k, v); } catch { memory.set(mem(k), v); } },
    removeItem: k => { try { kept.removeItem(k); } catch { /* none */ } memory.delete(mem(k)); },
  };
}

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

/** A cloud placeholder by its name: iCloud keeps a file that is not downloaded as ".name.icloud". */
export function isPlaceholderName(path: string): boolean {
  return path.split(/[\\/]/).some(part => /\.icloud$/i.test(part));
}

const count = (n: unknown) => (typeof n === "number" && Number.isFinite(n) && n >= 0 ? n : 0);
/** Kept state as read back, each part checked: a damaged value never lifts a cap or the wait. A full index dated in
 *  the future (the clock was wrong then) counts as done now, so the wait is never longer than the cooldown. */
function sane(raw: Partial<State>, now: number): State {
  const s = fresh(typeof raw.day === "string" ? raw.day : dayOf(now));
  const last = typeof raw.lastFull === "number" && Number.isFinite(raw.lastFull) ? raw.lastFull : null;
  s.lastFull = last !== null && last > now ? now : last;
  s.cursor = typeof raw.cursor === "string" ? raw.cursor : null;
  s.inPass = raw.inPass === true;
  s.dayFiles = count(raw.dayFiles);
  s.dayBytes = count(raw.dayBytes);
  s.paused = typeof raw.paused === "string" ? raw.paused.slice(0, 200) : null;
  return s;
}

const valid = (p: IndexPolicy) => Object.values(p).every(n => typeof n === "number" && Number.isFinite(n) && n >= 0) &&
  p.maxDutyCycle > 0 && p.maxDutyCycle <= 1 && p.sliceMs > 0;

export class Indexer {
  readonly policy: IndexPolicy;
  private readonly o: IndexerOptions;
  private readonly store: Pick<Kept, "getItem" | "setItem" | "removeItem">;
  private readonly ns: string;

  constructor(options: IndexerOptions) {
    const policy = { ...DEFAULT_INDEX_POLICY, ...(options.policy ?? {}) };
    this.policy = valid(policy) ? policy : { ...DEFAULT_INDEX_POLICY };
    this.o = options;
    this.ns = options.namespace.replace(/[^\w.-]/g, "") || "mindbot";
    this.store = options.store ?? defaultStore(this.ns);
  }

  private now() { try { return this.o.now?.() ?? Date.now(); } catch { return Date.now(); } }

  private load(): State {
    if (cached?.ns === this.ns && !this.o.store) return { ...cached.state };
    let state: State | undefined;
    try {
      const raw = JSON.parse(this.store.getItem(KEY) ?? "null") as State | null;
      if (raw && raw.v === 1) state = sane(raw, this.now());
    } catch { /* unreadable: start over */ }
    state ??= fresh(dayOf(this.now()));
    if (!this.o.store) cached = { ns: this.ns, state: { ...state } };
    return state;
  }

  private save(state: State) {
    if (!this.o.store) cached = { ns: this.ns, state: { ...state } };
    try { this.store.setItem(KEY, JSON.stringify(state)); } catch { /* kept in memory for now */ }
  }

  private until(state: State): number | null {
    return state.lastFull === null ? null : state.lastFull + this.policy.cooldownDays * DAY;
  }

  /** Where indexing stands, for the host's settings page or "is my index ready". */
  info(): IndexInfo {
    const s = this.load(), today = s.day === dayOf(this.now());
    return { lastFull: s.lastFull, until: s.inPass ? null : this.until(s), inPass: s.inPass, paused: s.paused,
      today: { files: today ? s.dayFiles : 0, bytes: today ? s.dayBytes : 0 } };
  }

  /** Lets indexing run again after an error paused it. */
  resume() { const s = this.load(); s.paused = null; this.save(s); }
  /** Stops indexing until resume() or a manual re-index. */
  pause(why = "paused by the host") { const s = this.load(); s.paused = why.slice(0, 200); this.save(s); }
  /** Forgets everything indexing kept (when the person says "forget my files"). */
  forget() {
    try { this.store.removeItem(KEY); } catch { /* none */ }
    memory.delete(this.ns + "." + KEY);
    if (cached?.ns === this.ns) cached = undefined;
  }

  /** One index pass. Never throws: every outcome is a report. manual: the host asked for it now (skips the cooldown
   *  and runs even when background passes are off). */
  async run(job: IndexJob, options: { manual?: boolean } = {}): Promise<IndexReport> {
    const report: IndexReport = { status: "done", message: "", files: 0, bytes: 0, skipped: [], skippedCount: 0, workMs: 0, restMs: 0 };
    if (running.has(this.ns)) return { ...report, status: "running", message: "Indexing is already running." };
    running.add(this.ns);
    try {
      return await this.pass(job, options.manual === true, report);
    } catch (error) {
      /* Anything unexpected: record it and pause. The host never sees a throw from here. */
      const detail = (error instanceof Error ? error.message : String(error)).slice(0, 200);
      try { const s = this.load(); s.paused = detail; this.save(s); } catch { /* nothing more to do */ }
      return { ...report, status: "paused", stoppedBy: "error", detail, message: "Indexing paused after an error: " + detail };
    } finally {
      running.delete(this.ns);
    }
  }

  private ask<T>(f: (() => T) | undefined, fallback: T, onError: T): T {
    if (!f) return fallback;
    try { return f(); } catch { return onError; }
  }

  private async pass(job: IndexJob, manual: boolean, report: IndexReport): Promise<IndexReport> {
    const p = this.policy, now = this.now();
    const state = this.load();
    const today = dayOf(now);
    if (state.day !== today) { state.day = today; state.dayFiles = 0; state.dayBytes = 0; }

    if (!manual && !this.ask(this.o.background, false, false)) return { ...report, status: "off", message: "Background indexing is off." };
    if (!manual && state.paused) return { ...report, status: "paused", detail: state.paused, message: "Indexing is paused: " + state.paused };
    /* A busy hook that fails counts as busy: when unsure, MindBot steps back. */
    const busy = () => this.ask(this.o.busy, false, true);
    if (busy()) return { ...report, status: "busy", message: "The app is busy; indexing waits." };
    const device = () => {
      if (!this.o.sample) return null;
      const d = this.ask(() => mayStudy(this.o.sample!(), this.o.resourcePolicy), { ok: false, reason: "invalid" } as const, { ok: false, reason: "invalid" } as const);
      return d.ok ? null : d.reason;
    };
    const held = device();
    if (held) return { ...report, status: "busy", stoppedBy: "device", detail: held, message: "Indexing waits (" + held + ")." };
    const until = this.until(state);
    if (!manual && !state.inPass && until !== null && now < until) {
      return { ...report, status: "cooling", until, message: "Cooling down until " + dateOf(until) + "." };
    }
    if (state.dayFiles >= p.maxFilesPerDay || state.dayBytes >= p.maxBytesPerDay) {
      return { ...report, status: "daily-cap", stoppedBy: state.dayFiles >= p.maxFilesPerDay ? "day-files" : "day-bytes", message: "Today's indexing limit is used; it goes on tomorrow." };
    }
    if (manual) state.paused = null;
    if (!state.inPass) { state.inPass = true; state.cursor = null; }
    this.save(state);

    const clock = () => this.ask(this.o.clock, defaultClock(), defaultClock());
    const heap = () => this.ask(this.o.heapBytes ?? defaultHeap, undefined, undefined);
    const restFor = this.o.rest ?? defaultRest;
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
      this.save(state);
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
    entries.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
    const from = state.cursor === null ? 0 : entries.findIndex(e => e.path > state.cursor!);

    for (let i = from < 0 ? entries.length : from; i < entries.length; i++) {
      const e = entries[i];
      await slice();
      if (busy()) return stop("busy");
      const d = device();
      if (d) return stop("device", d);
      const h = heap();
      if (startHeap !== undefined && h !== undefined && h - startHeap > p.maxHeapGrowthMB * 1048576) return stop("memory");
      const size = typeof e.size === "number" && Number.isFinite(e.size) && e.size >= 0 ? e.size : undefined;
      /* files that are never opened are passed over first: they cost nothing and use no cap */
      const why = this.notLocal(e);
      if (why) { skip(e.path, why); state.cursor = e.path; continue; }
      if (size !== undefined && size > p.maxFileBytes) { skip(e.path, "too-big"); state.cursor = e.path; continue; }
      if (report.files >= p.maxFilesPerPass) return stop("files");
      if (state.dayFiles >= p.maxFilesPerDay) return stop("day-files");
      /* (bytes already read count even when the listing gave no sizes) */
      if (report.bytes >= p.maxBytesPerPass || (size !== undefined && report.files > 0 && report.bytes + size > p.maxBytesPerPass)) return stop("bytes");
      if (state.dayBytes >= p.maxBytesPerDay || (size !== undefined && report.files > 0 && state.dayBytes + size > p.maxBytesPerDay)) return stop("day-bytes");
      try {
        const content = await job.read(e);
        const n = typeof content === "string" ? content.length : content?.byteLength ?? 0;
        if (n > p.maxFileBytes) skip(e.path, "too-big");
        else {
          await job.take(e, content);
          report.files++; report.bytes += n;
          state.dayFiles++; state.dayBytes += n;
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
    state.lastFull = this.now();
    this.save(state);
    const next = this.until(state)!;
    return { ...report, status: "done",
      message: "Indexed " + report.files + " files" + (report.skippedCount ? ", skipped " + report.skippedCount : "") +
        (truncated ? " (listing cut at " + p.maxEntries + ")" : "") + ". Next look for new files after " + dateOf(next) + "." };
  }

  /** Why a file must not be opened, or null when it is safe to read. Detection uses only what was listed and the
   *  host's own check: nothing here opens the file. */
  private notLocal(e: IndexEntry): SkipReason | null {
    if (e.remote) return "remote";
    if (isPlaceholderName(e.path)) return "placeholder";
    if (e.why === "symlink") return "symlink";
    const said = this.ask(this.o.isLocal ? () => this.o.isLocal!(e.path) : undefined, undefined, false);
    if (said === true) return null;
    if (said === false) return "host-remote";
    if (e.local === true) return null;
    return e.why ?? (e.local === false ? "not-local" : "unsure");
  }
}
