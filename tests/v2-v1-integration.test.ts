// @vitest-environment happy-dom
import { expect, it } from "vitest";
import { createMindBot, type Sources } from "../src/index";
import { MindBotV2, type Fact, type Snapshot } from "../src/developmental/v2";
import { createResearchBridge } from "../src/developmental/bridge";

async function engine() {
  let saved: Snapshot | null = null;
  const instance = new MindBotV2({
    load: async () => saved,
    save: async snapshot => { saved = snapshot; }
  });
  await instance.open();
  return instance;
}

const sources: Sources = { docs: async () => [], attached: [], model: false };
const member = { relation: "member", args: ["test:individual:nirel", "test:class:vela"] };
const evidence: Fact = { id: "n1", source: "lesson", revision: "1", negative: false, atom: member };

it("shares opt-in research evidence through V1 without changing ordinary conversation", async () => {
  const memory = await engine();
  const bot = createMindBot({ space: "integration", research: { engine: memory, curriculum: "test" } });
  const vanilla = createMindBot({ space: "vanilla-integration" });
  await memory.study([evidence]);
  expect((await bot.respond("hello", sources)).kind).toBe((await vanilla.respond("hello", sources)).kind);
  expect(await bot.respond("/study Is Nirel a member of Vela?", sources)).toMatchObject({
    kind: "answer", text: "The study sources report that nirel is a member of vela.",
    cites: [{ path: "lesson" }]
  });
  expect(await bot.respond("/study What about Daran?", sources)).toMatchObject({
    text: "I have no report about whether nirel is a member of daran."
  });
  await bot.forget();
  expect(memory.inspectReport(member).state).toBe("unknown");
});

it("checks a multi-step taxonomy hypothesis without adding it to reported evidence", async () => {
  const memory = await engine();
  const conclusion = { relation: "member", args: ["test:individual:nirel", "test:class:arin"] };
  const subclass: Fact = {
    id: "n2", source: "other", revision: "1", negative: false,
    atom: { relation: "subclass", args: ["test:class:vela", "test:class:arin"] }
  };
  await memory.study([evidence, subclass]);
  const proof = memory.explainTaxonomy(conclusion);
  expect(proof?.steps).toHaveLength(2);
  expect(memory.verifyTaxonomy(proof!)).toBe(true);
  expect(memory.inspectReport(conclusion).state).toBe("unknown");
  await memory.study([{ ...subclass, id: "opposed", negative: true }]);
  expect(memory.verifyTaxonomy(proof!)).toBe(false);
});

it("requires opt-in and protocol initialization for the stdio query bridge", async () => {
  const memory = await engine();
  await memory.study([evidence]);
  const list = { jsonrpc: "2.0", id: 2, method: "tools/list" };
  expect(createResearchBridge(memory)(list)).toMatchObject({ error: { code: -32000 } });
  const bridge = createResearchBridge(memory, true);
  expect(bridge(list)).toMatchObject({ error: { code: -32002 } });
  bridge({ jsonrpc: "2.0", id: 1, method: "initialize" });
  bridge({ jsonrpc: "2.0", method: "notifications/initialized" });
  expect(bridge(list)).toMatchObject({ result: { tools: [{ name: "mindbot_query" }] } });
  const call = (name: string, args: unknown) => bridge({
    jsonrpc: "2.0", id: 3, method: "tools/call", params: { name, arguments: args }
  });
  expect(call("mindbot_query", member)).toMatchObject({
    result: { content: [{ text: expect.stringContaining("positive-support") }] }
  });
  expect(call("mindbot_forget", member)).toMatchObject({ error: { code: -32602 } });
  call("mindbot_query", { ...member, args: ["x"] });
  expect(memory.nextGap()).toBeNull();
});

it("specializes a learned rule against a contrast and rejects a broadened proof", async () => {
  const memory = await engine();
  const premise = (item: string, who: string) => ({ relation: "owns", args: [who, item] });
  const conclusion = (who: string) => ({ relation: "eligible", args: [who] });
  for (const id of ["a", "b", "c"]) {
    await memory.practice({ id, positive: true, before: premise("seal", id), after: conclusion(id) });
  }
  await memory.practice({ id: "contrast", positive: false, before: premise("tag", "d"), after: conclusion("d") });
  const atom = premise("seal", "unseen");
  await memory.study([{ id: "unseen", source: "observed", revision: "1", atom, negative: false }]);
  const [proof] = memory.explainCandidates(atom);
  expect(proof.rule.when).toEqual({ slot: 1, equals: "seal" });
  expect(memory.verifyCandidate(proof)).toBe(true);
  expect(memory.verifyCandidate({
    ...proof, rule: { premise: proof.rule.premise, conclusion: proof.rule.conclusion }
  })).toBe(false);
  expect(memory.preview(premise("tag", "unseen"))).toEqual([]);
});

it("answers from research in ordinary chat when V1 has no answer", async () => {
  const memory = await engine();
  await memory.study([evidence]);
  const bot = createMindBot({
    space: "plain-research", research: { engine: memory, curriculum: "test", conversation: true }
  });
  expect(await bot.respond("Is Nirel a member of Vela?", sources)).toMatchObject({
    text: "The study sources report that nirel is a member of vela."
  });
  expect(await bot.respond("What about Daran?", sources)).toMatchObject({
    text: "I have no report about whether nirel is a member of daran."
  });
  expect((await bot.respond("hello", sources)).kind).toBe("say");
});
