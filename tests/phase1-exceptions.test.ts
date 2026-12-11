import { describe, expect, it } from "vitest";
import type { Meaning, Proposition } from "../src/developmental/mir";
import { MindBotV2, type Snapshot } from "../src/developmental/v2";
import type { LangMeaning, LanguageObservation } from "../src/developmental/language";

function memoryStore() {
  let saved: Snapshot | null = null;
  return { load: async () => (saved ? structuredClone(saved) : null), save: async (s: Snapshot) => { saved = structuredClone(s); } };
}
const v = (name: string) => ({ kind: "variable" as const, name });
const e = (id: string) => ({ kind: "entity" as const, id });
const rel = (name: string, value: ReturnType<typeof v> | ReturnType<typeof e>): Proposition => ({ kind: "relation", name, roles: [{ name: "arg1", value }] });
const law: Meaning = { version: 1, proposition: { kind: "statement", polarity: "positive", modality: "reported", scope: "zoo",
  content: { kind: "quantified", quantifier: "all", variable: "x", domain: { kind: "class", id: "animal" },
    body: { kind: "conditional", premise: rel("bird", v("x")), conclusion: rel("flies", v("x")), unless: [rel("penguin", v("x"))] } } } };
const ask = (id: string): Meaning => ({ version: 1, proposition: { kind: "statement", polarity: "positive", modality: "reported", scope: "zoo", content: rel("flies", e(id)) } });
const fact = (id: string, relation: string, ...args: string[]) => ({ id, source: "zoo", revision: "1", atom: { relation, args }, negative: false });

describe("MIR exceptions in inference", () => {
  it("a law with an exception is blocked when the exception holds and says what it assumes otherwise", async () => {
    const mind = new MindBotV2(memoryStore());
    await mind.open();
    await mind.replaceSource({ source: "zoo", revision: "1", digest: "a".repeat(64) }, [
      fact("m1", "member", "tweety", "animal"), fact("b1", "bird", "tweety"),
      fact("m2", "member", "pingu", "animal"), fact("b2", "bird", "pingu"), fact("p2", "penguin", "pingu")
    ], [{ id: "law", source: "zoo", revision: "1", meaning: law }]);
    const tweety = mind.explainMeaning(ask("tweety")).candidate;
    expect(tweety?.kind).toBe("candidate");
    expect(tweety && "assumed" in tweety ? tweety.assumed : []).toEqual([rel("penguin", e("tweety"))]);
    expect(mind.explainMeaning(ask("pingu")).candidate).toBeNull();
  });
});

describe("Tense kept in language-derived knowledge", () => {
  const M = (predicate: string, agent: string, theme: string): LangMeaning => ({ predicate, roles: { agent, theme }, polarity: "positive", modality: "asserted", act: "state" });
  let n = 0;
  const said = (source: string, value: string, meaning?: LangMeaning): LanguageObservation =>
    ({ id: source + "." + (n++), kind: "utterance", ref: { source, revision: "r1", span: "s" + n }, origin: "document", lang: "en", text: value, ...(meaning ? { meaning } : {}) });
  it("a past statement is in history, not in what is true now", async () => {
    const lessons: LanguageObservation[] = [];
    for (const [name, p] of [["Tom", "p-tom"], ["Sara", "p-sara"], ["Mina", "p-mina"]]) for (const [food, t] of [["rice", "t-rice"], ["bread", "t-bread"], ["fish", "t-fish"]])
      for (const [verb, v] of [["eats", "v-eat"], ["buys", "v-buy"]]) lessons.push(said("words", `${name} ${verb} ${food}.`, M(v, p, t)));
    const mind = new MindBotV2(memoryStore());
    await mind.open();
    await mind.learnLanguage([...lessons, said("news", "Tom ate fish.")]);
    const history = mind.queryHistory({ relation: "v-eat", args: ["p-tom", "t-fish"] });
    expect(history.map((h) => h.tense)).toEqual(["past"]);
    expect(mind.query({ relation: "v-eat", args: ["p-tom", "t-fish"] }).state).toBe("unknown");
  });
});
