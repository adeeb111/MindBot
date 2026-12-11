import { describe, expect, it } from "vitest";
import { abduce, analogy, bayes, causalStatus, classify, combineReports, compare, conditionKind, counterfactual, deduce, induce, intervalRelation, isCircular, partOf, tenseOf, type Rule } from "../src/developmental/reasoning";
import { Genesis } from "../src/developmental/genesis";
import { validateMeaning, type Meaning } from "../src/developmental/mir";
import { assess } from "../src/developmental/truth";
import { MindBotV2, type Fact, type Snapshot } from "../src/developmental/v2";

const A = (relation: string, ...args: string[]) => ({ relation, args });
function memoryStore() {
  let saved: Snapshot | null = null;
  return { load: async () => (saved ? structuredClone(saved) : null), save: async (s: Snapshot) => { saved = structuredClone(s); } };
}

describe("Genesis reasoning", () => {
  const rules: Rule[] = [
    { id: "birds-fly", if: [A("bird", "?x")], then: A("flies", "?x"), unless: [A("penguin", "?x")] },
    { id: "penguins-are-birds", if: [A("penguin", "?x")], then: A("bird", "?x") },
    { id: "fliers-travel", if: [A("flies", "?x")], then: A("travels", "?x") },
  ];
  it("deduces with proofs and withdraws conclusions an exception blocks", () => {
    const r = deduce([A("bird", "tweety"), A("penguin", "pingu")], rules);
    expect(r.proofs.has("flies(tweety)")).toBe(true);
    expect(r.proofs.get("travels(tweety)")!.rule).toBe("fliers-travel");
    expect(r.proofs.has("flies(pingu)")).toBe(false);
    expect(r.proofs.has("travels(pingu)")).toBe(false);
    expect(r.blocked.map(b => b.because)).toEqual([A("penguin", "pingu")]);
  });
  it("circular rules prove nothing new, and a circular proof is detected", () => {
    const loop: Rule[] = [{ id: "a", if: [A("p", "?x")], then: A("q", "?x") }, { id: "b", if: [A("q", "?x")], then: A("p", "?x") }];
    expect(deduce([], loop).proofs.size).toBe(0);
    const p = { fact: A("p", "z"), from: [{ fact: A("q", "z"), from: [{ fact: A("p", "z"), from: [] }] }] };
    expect(isCircular(p)).toBe(true);
  });
  it("induces rules from examples and rejects overgeneralizations", () => {
    const ex = ["a", "b", "c", "d"].map(e => ({ entity: e, properties: ["swan", "white"] }));
    ex.push({ entity: "e", properties: ["swan", "black"] });
    const rules = induce(ex, { maxExceptionShare: 0.1 });
    const swanWhite = rules.find(r => r.if === "swan" && r.then === "white")!;
    expect(swanWhite.state).toBe("rejected");
    expect(swanWhite.exceptions).toEqual(["e"]);
    expect(induce(ex, { maxExceptionShare: 0.25 }).find(r => r.if === "swan" && r.then === "white")!.state).toBe("candidate");
  });
  it("abduces explanations as hypotheses, fewest assumptions first", () => {
    const why: Rule[] = [{ id: "rain", if: [A("rained", "?d")], then: A("wet", "?d") }, { id: "sprinkler", if: [A("sprinkler-on", "?d"), A("summer", "?d")], then: A("wet", "?d") }];
    const out = abduce(A("wet", "lawn"), [A("summer", "lawn")], why);
    expect(out.map(o => [o.rule, o.assume.length])).toEqual([["rain", 1], ["sprinkler", 1]]);
    expect(out.every(o => o.state === "hypothesis")).toBe(true);
  });
  it("maps analogies by structure and proposes candidates", () => {
    const solar = [A("attracts", "sun", "planet"), A("orbits", "planet", "sun"), A("hotter", "sun", "planet")];
    const atom = [A("attracts", "nucleus", "electron"), A("orbits", "electron", "nucleus")];
    const r = analogy(solar, atom);
    expect(r.mapping).toEqual({ sun: "nucleus", planet: "electron" });
    expect(r.candidates).toEqual([{ fact: A("hotter", "nucleus", "electron"), state: "candidate" }]);
  });
  it("evaluates counterfactuals without changing anything", () => {
    const facts = [A("bird", "tweety")];
    expect(counterfactual(facts, rules, { add: [A("penguin", "tweety")] }, A("flies", "tweety"))).toMatchObject({ actual: true, supposed: false, changes: true });
    expect(facts).toEqual([A("bird", "tweety")]);
  });
  it("tells necessary from sufficient conditions", () => {
    const oxygenFire = [{ condition: true, outcome: true }, { condition: true, outcome: false }, { condition: false, outcome: false }, { condition: true, outcome: true }];
    expect(conditionKind(oxygenFire).kind).toBe("necessary");
    expect(conditionKind([{ condition: true, outcome: true }]).kind).toBe("untested");
  });
  it("closes part-whole, compares and classifies", () => {
    expect(partOf([["wheel", "car"], ["car", "fleet"], ["fleet", "car"]], "wheel")).toEqual(["car", "fleet"]);
    expect(compare(["a", "b", "c"], ["b", "c", "d"]).similarity).toBe(0.5);
    expect(classify(["feathers", "beak", "flies"], { bird: ["feathers", "beak"], fish: ["fins", "scales"] })).toMatchObject({ state: "classified", class: "bird" });
    expect(classify(["x"], { a: ["y"] }).state).toBe("abstain");
  });
  it("does not call a correlation a cause", () => {
    const ice = Array.from({ length: 5 }, (_, i) => ({ cause: true, effect: true, causeTime: i, effectTime: i, others: ["summer"] }));
    expect(causalStatus(ice)).toMatchObject({ status: "correlation", possibleConfounders: ["summer"] });
    const switchLight = [{ cause: true, effect: true, intervened: true }, { cause: false, effect: false, intervened: true }, { cause: true, effect: true, intervened: true }];
    expect(causalStatus(switchLight).status).toBe("causal");
  });
  it("relates intervals and tense", () => {
    expect(intervalRelation({ start: 1, end: 3 }, { start: 3, end: 5 })).toBe("meets");
    expect(intervalRelation({ start: 2, end: 3 }, { start: 1, end: 5 })).toBe("during");
    expect(tenseOf({ start: 1, end: 2 }, 5)).toBe("past");
  });
  it("updates probabilities and counts repeated origins once", () => {
    expect(bayes(0.5, 0.9, 0.1)).toBeCloseTo(0.9);
    const once = combineReports(0.5, [{ origin: "wire", supports: true, reliability: 0.8 }]);
    const repeated = combineReports(0.5, [1, 2, 3].map(() => ({ origin: "wire", supports: true, reliability: 0.8 })));
    expect(repeated.probability).toBeCloseTo(once.probability);
    expect(repeated.ignoredRepeats).toBe(2);
  });
});

describe("Genesis units", () => {
  it("converts compound units and checks dimensions", () => {
    expect(Genesis.convertMeasure({ value: 36, unit: "km/h" }, "m/s").value).toBeCloseTo(10);
    expect(Genesis.convertMeasure({ value: 1, unit: "GB" }, "Mbit").value).toBeCloseTo(8000);
    expect(Genesis.convertMeasure({ value: 2, unit: "kg*m/s^2" }, "N").value).toBe(2);
    expect(() => Genesis.convertMeasure({ value: 1, unit: "m" }, "s")).toThrow(/dimensions/);
    const speed = Genesis.combine({ value: 100, unit: "km" }, "/", { value: 2, unit: "h" });
    expect(Genesis.convertMeasure(speed, "km/h").value).toBe(50);
    expect(Genesis.inventory.innate.length).toBeGreaterThan(10);
  });
});

describe("MIR", () => {
  const rel = (name: string, ...ids: string[]) => ({ kind: "relation" as const, name, roles: ids.map((id, i) => ({ name: "arg" + (i + 1), value: { kind: "entity" as const, id } })) });
  it("represents beliefs, exceptions and time", () => {
    const belief: Meaning = { version: 1, proposition: { kind: "statement", polarity: "positive", modality: "asserted", scope: "s",
      content: { kind: "attitude", attitude: "believes", holder: { kind: "entity", id: "sara" }, content: rel("owns", "tom", "car") } } };
    expect(validateMeaning(belief)).toBe(true);
    const law: Meaning = { version: 1, proposition: { kind: "statement", polarity: "positive", modality: "reported", scope: "s",
      content: { kind: "conditional", premise: rel("bird", "x"), conclusion: rel("flies", "x"), unless: [rel("penguin", "x")] } } };
    expect(validateMeaning(law)).toBe(true);
    const past: Meaning = { version: 1, proposition: { kind: "statement", polarity: "positive", modality: "reported", scope: "s", content: rel("owns", "tom", "car"), time: { kind: "tense", tense: "past" } } };
    expect(validateMeaning(past)).toBe(true);
    expect(validateMeaning({ ...past, proposition: { ...past.proposition, time: { kind: "tense", tense: "someday" } } })).toBe(false);
    expect(validateMeaning({ version: 1, proposition: { kind: "attitude", attitude: "believes", holder: { kind: "class", id: "people" }, content: rel("a", "b") } })).toBe(false);
  });
});

describe("Truth maintenance", () => {
  const now = Date.UTC(2026, 11, 11);
  it("counts repeats once, abstains on thin evidence and settles conflicts only by ranked authority", () => {
    const one = assess([{ id: "1", source: "a", negative: false, origin: "wire", confidence: 0.8, observedAt: now }], { now });
    expect(one.state).toBe("uncertain");
    const two = assess([{ id: "1", source: "a", negative: false, origin: "wire", confidence: 0.8, observedAt: now },
      { id: "2", source: "b", negative: false, origin: "lab", confidence: 0.8, observedAt: now }], { now });
    expect(two.state).toBe("positive");
    const repeated = assess([1, 2, 3, 4].map(i => ({ id: String(i), source: "s" + i, negative: false, origin: "wire", confidence: 0.8, observedAt: now })), { now });
    expect(repeated.state).toBe("uncertain");
    expect(repeated.ignoredRepeats).toBe(3);
    const clash = [{ id: "1", source: "a", negative: false, origin: "x", authority: "vendor" }, { id: "2", source: "b", negative: true, origin: "y", authority: "forum" }];
    expect(assess(clash, { now }).state).toBe("conflicting");
    expect(assess(clash, { now, authorityOrder: ["vendor", "forum"] }).state).toBe("positive");
  });
  it("old evidence counts less", () => {
    const fresh = assess([{ id: "1", source: "a", negative: false, confidence: 0.95, observedAt: now }], { now });
    const old = assess([{ id: "1", source: "a", negative: false, confidence: 0.95, observedAt: now - 3 * 365 * 86400000 }], { now });
    expect(old.probability).toBeLessThan(fresh.probability);
  });
});

describe("Cognitive memory", () => {
  const fact = (id: string, source: string, ...args: string[]): Fact => ({ id, source, revision: "1", atom: A("owns", ...args), negative: false });
  it("forgotten sources do not come back from an older backup", async () => {
    const mind = new MindBotV2(memoryStore());
    await mind.open();
    await mind.study([fact("f1", "diary", "tom", "car"), fact("f2", "manual", "sara", "bike")]);
    const backup = mind.exportMemory();
    await mind.forget("diary");
    const { dropped } = await mind.importMemory(backup);
    expect(dropped).toEqual(["diary"]);
    expect(mind.query(A("owns", "tom", "car")).state).toBe("unknown");
    expect(mind.query(A("owns", "sara", "bike")).state).toBe("positive-support");
  });
  it("refuses a damaged backup", async () => {
    const mind = new MindBotV2(memoryStore());
    await mind.open();
    await mind.study([fact("f1", "a", "x", "y")]);
    const backup = mind.exportMemory();
    backup.snapshot.facts[0].atom.args[0] = "z";
    await expect(mind.importMemory(backup)).rejects.toThrow(/damaged/);
  });
  it("bounded forgetting removes whole sources, oldest first, and keeps protected ones", async () => {
    const mind = new MindBotV2(memoryStore());
    await mind.open();
    await mind.study([fact("a1", "old", "a", "b"), fact("a2", "old", "c", "d")]);
    await mind.study([fact("b1", "core", "e", "f")]);
    await mind.study([fact("c1", "new", "g", "h")]);
    expect(await mind.retain({ maxFacts: 1, keep: ["core"] })).toEqual(["old", "new"]);
    expect(mind.query(A("owns", "e", "f")).state).toBe("positive-support");
  });
  it("a contradiction does not change unrelated knowledge", async () => {
    const mind = new MindBotV2(memoryStore());
    await mind.open();
    await mind.study([fact("p", "a", "tom", "car"), { ...fact("n", "b", "tom", "car"), negative: true }, fact("q", "c", "sara", "bike")]);
    expect(mind.query(A("owns", "tom", "car")).state).toBe("conflicting");
    expect(mind.query(A("owns", "sara", "bike")).state).toBe("positive-support");
    expect(mind.assess(A("owns", "tom", "car")).state).toBe("conflicting");
  });
});
