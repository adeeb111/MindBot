import { describe, expect, it } from "vitest";
import { applyRule, checkRule, compileRules, type CompileFact } from "../src/developmental/compiler";
import { Library, readProse } from "../src/developmental/paragraphs";
import { due, level, newCard, retention, review, type Card, type ReviewLog } from "../src/developmental/spaced";
import { DEFAULT_POLICY, mayStudy, priorities } from "../src/developmental/resources";
import { Cortex } from "../src/developmental/cortex";
import { sampleNode } from "../src/developmental/node-resources";
import { sleep } from "../src/developmental/sleep";
import { MindBotV2, type Snapshot } from "../src/developmental/v2";

const f = (relation: string, ...args: string[]): CompileFact => ({ atom: { relation, args } });
const no = (relation: string, ...args: string[]): CompileFact => ({ atom: { relation, args }, negative: true });

describe("Cognitive Compiler", () => {
  it("finds an inverse rule and a two-step rule, as data", () => {
    const facts: CompileFact[] = [];
    for (const [p, c] of [["ann", "ben"], ["ben", "cal"], ["cal", "dee"], ["dee", "eve"]]) facts.push(f("parent", p, c), f("child", c, p));
    for (const [p, g] of [["ann", "cal"], ["ben", "dee"], ["cal", "eve"]]) facts.push(f("grandparent", p, g));
    const rules = compileRules(facts);
    const inverse = rules.find(r => r.shape === "inverse" && r.rule.premises[0].relation === "parent" && r.rule.conclusion.relation === "child");
    expect(inverse?.support).toBe(4);
    const chain = rules.find(r => r.shape === "chain" && r.rule.conclusion.relation === "grandparent");
    expect(chain?.rule.premises.map(p => p.relation)).toEqual(["parent", "parent"]);
    expect(JSON.parse(JSON.stringify(chain!.rule))).toEqual(chain!.rule);
  });
  it("learns an exception from counterexamples and respects it when applying", () => {
    const facts: CompileFact[] = [];
    for (const b of ["robin", "crow", "eagle", "sparrow", "owl"]) facts.push(f("member", b, "bird"), f("flies", b));
    facts.push(f("member", "penguin", "bird"), no("flies", "penguin"), f("flightless", "penguin"));
    facts.push(f("member", "kiwi", "bird"), f("flightless", "kiwi"), f("member", "finch", "bird"));
    const rule = compileRules(facts).find(r => r.rule.premises[0].relation === "member" && r.rule.conclusion.relation === "flies");
    expect(rule?.rule.exceptions).toEqual([{ relation: "flightless", args: ["$0"] }]);
    const drawn = applyRule(rule!.rule, facts).map(a => a.args[0]);
    expect(drawn).toEqual(["finch"]);
  });
  it("rejects a rule that too many cases contradict and checks a rule on held-out facts", () => {
    const facts: CompileFact[] = [];
    for (const x of ["a", "b", "c"]) facts.push(f("red", x), f("round", x));
    for (const x of ["d", "e", "g"]) facts.push(f("red", x), no("round", x));
    expect(compileRules(facts).find(r => r.rule.premises[0].relation === "red" && r.rule.conclusion.relation === "round")).toBeUndefined();
    const rule = { premises: [{ relation: "parent", args: ["$0", "$1"] }], conclusion: { relation: "child", args: ["$1", "$0"] }, exceptions: [] };
    const check = checkRule(rule, [f("parent", "x", "y"), f("parent", "y", "z")], [f("child", "y", "x"), no("child", "z", "y")]);
    expect(check).toEqual({ right: 1, wrong: 1, open: 0, precision: 0.5 });
  });
});

describe("Scholar on ordinary paragraphs", () => {
  it("reads several shapes, skips hedged and unreadable sentences, and handles plurals", () => {
    const read = readProse({ id: "d1", revision: "1", text: "Whales are mammals. A dolphin is a kind of whale. Bats may carry disease. Paris is located in France. The heart is part of the circulatory system. Spiders have eight legs. It was a cold night. A penguin is not a fish." });
    const got = read.claims.map(c => `${c.negative ? "not " : ""}${c.subject} ${c.relation} ${c.object}`);
    expect(got).toEqual(["whale is-a mammal", "dolphin is-a whale", "paris located-in france", "heart part-of circulatory system", "spider has eight legs", "not penguin is-a fish"]);
    expect(read.skipped.map(s => s.why).sort()).toEqual(["hedged", "no-shape"]);
  });
  it("counts each document once and keeps disagreement visible", () => {
    const lib = new Library();
    lib.add({ id: "a", revision: "1", text: "A tomato is a fruit. A tomato is a fruit." });
    lib.add({ id: "b", revision: "1", text: "A tomato is a fruit." });
    lib.add({ id: "c", revision: "1", text: "A tomato is not a fruit." });
    const tomato = lib.about("tomato")[0];
    expect(tomato).toMatchObject({ state: "disputed", for: ["a", "b"], against: ["c"] });
    lib.forget("c");
    expect(lib.about("tomato")[0].state).toBe("supported");
  });
});

describe("Academy spaced review and levels", () => {
  it("spaces reviews out, brings forgotten items back, and measures retention", () => {
    const DAY = 86_400_000;
    let card = newCard("capital-canada", "geography", 0);
    const logs: ReviewLog[] = [];
    let now = 0;
    for (let i = 0; i < 4; i++) { const r = review(card, 2, now); logs.push(r.log); card = r.card; now = card.due; }
    expect(card.interval).toBeGreaterThan(5);
    const lapse = review(card, 0, now);
    expect(lapse.card.interval).toBe(1);
    expect(lapse.card.due).toBe(now + DAY);
    logs.push(lapse.log);
    const r = retention(logs, 1).geography;
    expect(r.asked).toBe(4);
    expect(r.kept).toBe(3);
    expect(due([card, newCard("x", "geography", now + 10 * DAY)], now).map(c => c.item)).toEqual(["capital-canada"]);
  });
  it("gives levels from mastery and retention", () => {
    const cards: Card[] = Array.from({ length: 10 }, (_, i) => ({ ...newCard("i" + i, "maths", 0), reviews: 3, streak: i < 5 ? 3 : 1 }));
    expect(level(cards, [], "maths").level).toBe(3);
    const all = cards.map(c => ({ ...c, streak: 3 }));
    const kept: ReviewLog[] = all.map(c => ({ item: c.item, domain: "maths", at: 0, elapsedDays: 40, correct: true }));
    expect(level(all, kept, "maths").level).toBe(6);
    expect(level(all, kept, "maths", { right: 19, asked: 20 }).level).toBe(7);
    expect(level(all, [], "history").level).toBe(0);
  });
});

describe("Cortex budgets and priorities", () => {
  it("waits on low battery, busy CPU or low memory, and studies the highest priority first", async () => {
    expect(mayStudy({ battery: { level: 0.1, charging: false } })).toEqual({ ok: false, reason: "battery" });
    expect(mayStudy({ battery: { level: 0.1, charging: true }, freeMemoryMB: 2048, cpuLoad: 0.2 })).toEqual({ ok: true });
    expect(mayStudy({ cpuLoad: 0.95 })).toEqual({ ok: false, reason: "cpu" });
    expect(mayStudy({ freeMemoryMB: 100 })).toEqual({ ok: false, reason: "memory" });
    expect(mayStudy({ freeMemoryMB: Number.NaN })).toEqual({ ok: false, reason: "invalid" });
    expect(DEFAULT_POLICY.minFreeMemoryMB).toBe(512);
    const s = sampleNode();
    expect(typeof s.freeMemoryMB).toBe("number");
    const cortex = new Cortex();
    for (const [id, topic] of [["a", "maths"], ["b", "geography"], ["c", "science"]]) cortex.enqueue({ id, topics: [topic], prerequisites: [], expectedBytes: 100 });
    const rank = priorities({ gaps: { geography: 2 }, recent: ["science"], topics: ["maths", "geography", "science"] });
    expect(cortex.next(null, 1000, rank)?.id).toBe("b");
    const waits: string[] = [];
    const none = await cortex.studyOne(null, { maxBytes: 1000, foregroundIdle: () => true, resources: () => ({ ok: false, reason: "battery" }), onWait: r => waits.push(r) },
      async () => ({ reported: 1, unresolved: 0 }));
    expect(none).toBeUndefined();
    expect(waits).toEqual(["battery"]);
    const done = await cortex.studyOne(null, { maxBytes: 1000, foregroundIdle: () => true, priorities: rank }, async () => ({ reported: 1, unresolved: 0 }));
    expect(done?.item).toBe("b");
    const resumed = new Cortex();
    resumed.restore(cortex.snapshot());
    expect(resumed.next(null, 1000, rank)?.id).toBe("c");
  });
});

describe("Sleep", () => {
  const store = () => { let saved: Snapshot | null = null; return { load: async () => saved && structuredClone(saved), save: async (s: Snapshot) => { saved = structuredClone(s); } }; };
  it("consolidates language, reports the measured change, and stops when asked", async () => {
    const mind = new MindBotV2(store());
    await mind.open();
    const M = (agent: string, theme: string) => ({ predicate: "v-eat", roles: { agent, theme }, polarity: "positive" as const, modality: "asserted" as const, act: "state" as const });
    let n = 0;
    const obs = [];
    for (const [name, p] of [["Tom", "p-tom"], ["Sara", "p-sara"], ["Mina", "p-mina"]]) for (const [food, t] of [["rice", "t-rice"], ["bread", "t-bread"], ["fish", "t-fish"]])
      obs.push({ id: "s" + n, kind: "utterance" as const, ref: { source: "lessons", revision: "1", span: "s" + n++ }, origin: "document" as const, lang: "en", text: `${name} eats ${food}.`, meaning: M(p, t) });
    await mind.learnLanguage(obs);
    const report = await sleep(mind);
    expect(report.restored).toBe(false);
    expect(report.steps).toContain("language");
    expect(report.after.lexemes).toBeGreaterThanOrEqual(report.before.lexemes);
    expect(report.benefit.lexemes).toBe(report.after.lexemes - report.before.lexemes);
    const ac = new AbortController(); ac.abort();
    const stopped = await sleep(mind, { signal: ac.signal });
    expect(stopped.stopped).toBe("before language");
    expect(stopped.steps).toEqual([]);
  });
});
