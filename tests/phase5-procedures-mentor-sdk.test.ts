import { describe, expect, it } from "vitest";
import { execute, plan, validateProcedure, type Procedure } from "../src/developmental/plan";
import { MentorDesk, type Teacher } from "../src/developmental/mentor";
import { MindBot, SDK_VERSION } from "../src/sdk/mind";
import { quickstart } from "../examples/sdk-quickstart";

const send: Procedure = { id: "send-report", version: 1, steps: [
  { id: "export", tool: "export-pdf", authorization: "none", pre: [{ fact: "report-open", holds: true }], effects: [{ fact: "pdf-ready", holds: true }] },
  { id: "check-size", tool: "measure", authorization: "none", pre: [{ fact: "pdf-ready", holds: true }], effects: [],
    branches: [{ when: [{ fact: "pdf-large", holds: true }], next: "compress" }, { when: [{ fact: "pdf-large", holds: false }], next: "email" }] },
  { id: "compress", tool: "compress-pdf", authorization: "none", pre: [{ fact: "pdf-ready", holds: true }], effects: [{ fact: "pdf-large", holds: false }],
    branches: [{ when: [], next: "email" }] },
  { id: "email", tool: "send-mail", authorization: "confirm", pre: [{ fact: "pdf-ready", holds: true }, { fact: "pdf-large", holds: false }], effects: [{ fact: "report-sent", holds: true }],
    branches: [{ when: [], next: "end" }] },
  { id: "wipe", tool: "delete-all", authorization: "forbidden", pre: [], effects: [{ fact: "report-open", holds: false }] },
] };

function world(start: string[], effects: Record<string, (s: Set<string>) => void>) {
  const state = new Set(start);
  const ran: string[] = [];
  return { state, ran, hooks: (approve: boolean) => ({
    authorize: async () => approve,
    run: async (tool: string) => { ran.push(tool); effects[tool]?.(state); },
    observe: async () => new Set(state),
  }) };
}

describe("Procedures and planning", () => {
  it("validates procedures as data and plans a route that avoids forbidden steps", () => {
    expect(() => validateProcedure({ ...send, steps: [{ ...send.steps[0], code: "rm -rf" }] })).toThrow(/step fields/);
    expect(plan(send, new Set(["report-open", "pdf-large"]), [{ fact: "report-sent", holds: true }])).toEqual(["export", "compress", "email"]);
    expect(plan(send, new Set(), [{ fact: "report-open", holds: false }, { fact: "report-sent", holds: true }])).toBeNull();
  });
  it("follows branches, asks before a confirm step and checks each outcome", async () => {
    const w = world(["report-open", "pdf-large"], { "export-pdf": s => s.add("pdf-ready"), "compress-pdf": s => s.delete("pdf-large"), "send-mail": s => s.add("report-sent") });
    const done = await execute(send, w.hooks(true));
    expect(done.finished).toBe(true);
    expect(w.ran).toEqual(["export-pdf", "measure", "compress-pdf", "send-mail"]);
    const declined = world(["report-open"], { "export-pdf": s => s.add("pdf-ready") });
    const d = await execute(send, declined.hooks(false));
    expect(d.log.at(-1)).toEqual({ step: "email", outcome: "declined" });
    expect(declined.ran).not.toContain("send-mail");
  });
  it("stops when a step does not do what it should, and never runs a forbidden step", async () => {
    const broken = world(["report-open"], {});
    const r = await execute(send, broken.hooks(true));
    expect(r.log).toEqual([{ step: "export", outcome: "unexpected", detail: "pdf-ready" }]);
    const f = world([], {});
    expect((await execute(send, f.hooks(true), { from: "wipe" })).log).toEqual([{ step: "wipe", outcome: "forbidden" }]);
    expect(f.ran).toEqual([]);
  });
});

describe("Mentor desk", () => {
  const q = { relation: "capital-of", args: ["ottawa", "canada"] };
  const teacher = (id: string, location: "local" | "remote", negative: boolean, cost = 1): Teacher =>
    ({ id, location, costPerQuestion: cost, ask: async () => [{ atom: q, negative }] });
  it("refuses remote teachers in local-only mode, with no fallback", async () => {
    const desk = new MentorDesk({ localOnly: true, maxCost: 10, agreement: 1, timeoutMs: 1000 });
    expect(() => desk.add(teacher("cloud", "remote", false))).toThrow(/Local-only/);
    expect(await desk.consult(q, () => "unknown")).toEqual([]);
  });
  it("needs agreement, rejects contradictions and disagreement, and tracks cost", async () => {
    const desk = new MentorDesk({ localOnly: false, maxCost: 3, agreement: 2, timeoutMs: 1000 });
    desk.add(teacher("a", "local", false)); desk.add(teacher("b", "remote", false)); desk.add(teacher("c", "remote", false, 5));
    const v = await desk.consult(q, () => "unknown");
    expect(v).toEqual([{ claim: { atom: q, negative: false }, status: "accepted", teachers: ["a", "b"], why: "2 teachers agree" }]);
    expect(desk.costs().spent).toBe(2);
    const known = new MentorDesk({ localOnly: false, maxCost: 10, agreement: 1, timeoutMs: 1000 });
    known.add(teacher("a", "local", true));
    expect((await known.consult(q, () => "positive-support"))[0].status).toBe("rejected");
    const split = new MentorDesk({ localOnly: false, maxCost: 10, agreement: 1, timeoutMs: 1000 });
    split.add(teacher("a", "local", true)); split.add(teacher("b", "local", false));
    expect((await split.consult(q, () => "unknown")).map(x => x.status)).toEqual(["rejected", "rejected"]);
  });
  it("gives nothing for a teacher that runs out of time", async () => {
    const desk = new MentorDesk({ localOnly: true, maxCost: 10, agreement: 1, timeoutMs: 20 });
    desk.add({ id: "slow", location: "local", costPerQuestion: 0, ask: () => new Promise(() => {}) });
    expect(await desk.consult(q, () => "unknown")).toEqual([]);
    expect(desk.costs().ledger).toEqual([{ teacher: "slow", cost: 0, question: "capital-of", ok: false }]);
  });
});

describe("SDK", () => {
  it("keeps a stable, versioned surface", () => {
    const names = Object.entries(MindBot).flatMap(([k, v]) => v && typeof v === "object" ? Object.keys(v).map(n => `${k}.${n}`) : [k]).sort();
    expect(SDK_VERSION).toBe("2.0.0");
    expect(names).toEqual([
      "academy.due", "academy.level", "academy.newCard", "academy.retention", "academy.review",
      "compiler.apply", "compiler.check", "compiler.compile", "conversation.Conversation", "language.direction", "language.findIdioms",
      "language.learnAffixes", "language.runs", "language.segmentWord", "memoryStore", "mentor.MentorDesk", "open",
      "packages.digest", "packages.install", "packages.installAll", "packages.installed", "packages.rollback", "packages.uninstall", "packages.validate",
      "perception.Perception", "perception.formatOf", "perception.readFormat", "perception.slideUnits", "perception.tableUnits", "perception.toObservations",
      "procedures.execute", "procedures.plan", "procedures.validate",
      "reasoning.abduce", "reasoning.analogy", "reasoning.bayes", "reasoning.causalStatus", "reasoning.classify", "reasoning.combineReports",
      "reasoning.compare", "reasoning.conditionKind", "reasoning.counterfactual", "reasoning.deduce", "reasoning.induce", "reasoning.intervalRelation",
      "reasoning.isCircular", "reasoning.partOf", "reasoning.tenseOf", "scholar.Library", "scholar.read",
      "study.Cortex", "study.defaultPolicy", "study.mayStudy", "study.priorities", "study.sleep", "truth.assess",
      "units.combine", "units.convert", "units.dimensions", "version"]);
    expect(Object.isFrozen(MindBot) && Object.isFrozen(MindBot.packages)).toBe(true);
  });
  it("opening respects cancellation, and the quickstart example works", async () => {
    const ac = new AbortController(); ac.abort();
    await expect(MindBot.open(MindBot.memoryStore(), { signal: ac.signal })).rejects.toThrow();
    expect(await quickstart()).toEqual({ answer: "Yes, Ottawa is the capital of Canada.", units: ["Trip", "The train leaves at 9."], speed: 10 });
  });
});
