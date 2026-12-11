/* Procedures and planning.
   A procedure is data: steps that name a host tool, what must hold before each step, what it should change, and
   branches that pick the next step from what is observed. MindBot never runs code of its own here. It plans a route
   to a goal, asks the host before any step that needs permission, calls the host's tool, and then checks that the step
   did what it should. A step whose outcome doesn't match stops the run. */

export type Cond = { fact: string; holds: boolean };
export type Step = {
  id: string;
  tool: string;
  /** "none": runs as planned. "confirm": the host must approve this run of it. "forbidden": never runs. */
  authorization: "none" | "confirm" | "forbidden";
  pre: Cond[];
  effects: Cond[];
  /** After the step, the first branch whose conditions hold picks the next step ("end" finishes the run); none
      means go on in order. */
  branches?: { when: Cond[]; next: string }[];
};
export type Procedure = { id: string; version: 1; steps: Step[] };
export type Hooks = {
  /** Asked before a "confirm" step. A missing hook means no. */
  authorize?: (step: Step) => Promise<boolean>;
  /** The host's tool. MindBot passes only the tool name and the step id. */
  run: (tool: string, step: string, signal?: AbortSignal) => Promise<void>;
  /** What is true now, read from the world after a step. */
  observe: () => Promise<Set<string>>;
};
export type RunLog = { step: string; outcome: "done" | "declined" | "forbidden" | "precondition" | "unexpected" | "aborted" | "failed"; detail?: string };

const ID = /^[a-z][a-z0-9-]{0,63}$/;
const cond = (c: unknown): c is Cond => !!c && typeof c === "object" && Object.keys(c).length === 2 && typeof (c as Cond).fact === "string" && ID.test((c as Cond).fact) && typeof (c as Cond).holds === "boolean";

export function validateProcedure(p: unknown): asserts p is Procedure {
  const fail = (why: string): never => { throw new Error("Invalid procedure: " + why); };
  if (!p || typeof p !== "object") fail("not an object");
  const proc = p as Procedure;
  if (proc.version !== 1 || !ID.test(proc.id) || !Array.isArray(proc.steps) || !proc.steps.length || proc.steps.length > 64) fail("shape");
  const ids = new Set<string>();
  for (const s of proc.steps) {
    const keys = Object.keys(s).sort().join(",");
    if (!["authorization,effects,id,pre,tool", "authorization,branches,effects,id,pre,tool"].includes(keys)) fail("step fields");
    if (!ID.test(s.id) || ids.has(s.id) || !ID.test(s.tool) || !["none", "confirm", "forbidden"].includes(s.authorization)) fail("step " + s.id);
    if (!Array.isArray(s.pre) || !s.pre.every(cond) || !Array.isArray(s.effects) || !s.effects.every(cond) || s.pre.length > 16 || s.effects.length > 16) fail("conditions " + s.id);
    ids.add(s.id);
  }
  for (const s of proc.steps) for (const b of s.branches ?? []) if (!Array.isArray(b.when) || !b.when.every(cond) || !(ids.has(b.next) || b.next === "end")) fail("branch " + s.id);
}

const holds = (state: Set<string>, cs: Cond[]) => cs.every(c => state.has(c.fact) === c.holds);
const apply = (state: Set<string>, cs: Cond[]) => { const next = new Set(state); for (const c of cs) c.holds ? next.add(c.fact) : next.delete(c.fact); return next; };

/** Shortest list of steps that reaches the goal from the start, using each step's preconditions and effects.
    Forbidden steps are never planned. Returns null when there is no route within the budget. */
export function plan(proc: Procedure, start: Set<string>, goal: Cond[], maxDepth = 12, budget = 20000): string[] | null {
  validateProcedure(proc);
  const key = (s: Set<string>) => [...s].sort().join("|");
  const queue: { state: Set<string>; path: string[] }[] = [{ state: start, path: [] }];
  const seen = new Set([key(start)]);
  for (let i = 0; i < queue.length; i++) {
    const { state, path } = queue[i];
    if (holds(state, goal)) return path;
    if (path.length >= maxDepth) continue;
    for (const s of proc.steps) {
      if (--budget < 0) return null;
      if (s.authorization === "forbidden" || !holds(state, s.pre)) continue;
      const next = apply(state, s.effects), k = key(next);
      if (seen.has(k)) continue;
      seen.add(k);
      queue.push({ state: next, path: [...path, s.id] });
    }
  }
  return null;
}

/** Runs a procedure from its first step, following branches, until it ends, a step fails its check, or it is stopped. */
export async function execute(proc: Procedure, hooks: Hooks, options: { from?: string; maxSteps?: number; signal?: AbortSignal } = {}): Promise<{ log: RunLog[]; finished: boolean }> {
  validateProcedure(proc);
  const log: RunLog[] = [];
  const byId = new Map(proc.steps.map((s, i) => [s.id, i]));
  let index = options.from ? byId.get(options.from) ?? -1 : 0;
  if (index < 0) throw new Error("Unknown starting step");
  for (let count = 0; index < proc.steps.length; count++) {
    if (count >= (options.maxSteps ?? 64)) { log.push({ step: proc.steps[index].id, outcome: "failed", detail: "step limit" }); return { log, finished: false }; }
    const step = proc.steps[index];
    if (options.signal?.aborted) { log.push({ step: step.id, outcome: "aborted" }); return { log, finished: false }; }
    if (step.authorization === "forbidden") { log.push({ step: step.id, outcome: "forbidden" }); return { log, finished: false }; }
    const before = await hooks.observe();
    if (!holds(before, step.pre)) { log.push({ step: step.id, outcome: "precondition" }); return { log, finished: false }; }
    if (step.authorization === "confirm" && !(await hooks.authorize?.(step))) { log.push({ step: step.id, outcome: "declined" }); return { log, finished: false }; }
    try { await hooks.run(step.tool, step.id, options.signal); }
    catch (error) { log.push({ step: step.id, outcome: "failed", detail: (error instanceof Error ? error.message : String(error)).slice(0, 200) }); return { log, finished: false }; }
    const after = await hooks.observe();
    if (!holds(after, step.effects)) { log.push({ step: step.id, outcome: "unexpected", detail: step.effects.filter(c => after.has(c.fact) !== c.holds).map(c => c.fact).join(", ") }); return { log, finished: false }; }
    log.push({ step: step.id, outcome: "done" });
    const branch = step.branches?.find(b => holds(after, b.when));
    if (branch?.next === "end") return { log, finished: true };
    index = branch ? byId.get(branch.next)! : index + 1;
  }
  return { log, finished: true };
}
