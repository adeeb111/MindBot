import { describe, expect, it } from "vitest";
import { MeaningChecker } from "../src/developmental/meaning-check";
import { LanguageModel, type LangMeaning, type LanguageObservation, type LanguageState } from "../src/developmental/language";

let n = 0;
const M = (predicate: string, roles: Record<string, string>, more: Partial<LangMeaning> = {}): LangMeaning =>
  ({ predicate, roles, polarity: "positive", modality: "asserted", act: "state", ...more });
const say = (lang: string, text: string, meaning: LangMeaning): LanguageObservation =>
  ({ id: "u" + (n++), kind: "utterance", ref: { source: "s", revision: "1", span: "x" + n }, origin: "document", lang, text, meaning });

const zz = [
  say("zz", "tomo kema fisha", M("eat", { agent: "tom", theme: "fish" })),
  say("zz", "sara kema rica", M("eat", { agent: "sara", theme: "rice" })),
  say("zz", "tomo bina rica", M("buy", { agent: "tom", theme: "rice" })),
  say("zz", "sara na bina fisha", M("buy", { agent: "sara", theme: "fish" }, { polarity: "negative" })),
];

describe("MB-R33: generated sentences are checked without the learned model", () => {
  it("accepts a sentence whose words and order are backed by taught sentences", () => {
    const check = new MeaningChecker(zz);
    expect(check.check("zz", "sara kema fisha", M("eat", { agent: "sara", theme: "fish" }))).toEqual({ ok: true });
    expect(check.check("zz", "tomo na kema rica", M("eat", { agent: "tom", theme: "rice" }, { polarity: "negative" }))).toEqual({ ok: true });
  });
  it("rejects swapped roles, a missing marker and an extra meaning", () => {
    const check = new MeaningChecker(zz);
    const bad = (text: string, m: LangMeaning) => { const r = check.check("zz", text, m); expect(r.ok).toBe(false); return r.ok ? [] : r.problems; };
    expect(bad("fisha kema sara", M("eat", { agent: "sara", theme: "fish" })).join(" ")).toMatch(/order/);
    expect(bad("sara kema fisha", M("eat", { agent: "sara", theme: "fish" }, { polarity: "negative" })).join(" ")).toMatch(/negative/);
    expect(bad("sara bina fisha", M("eat", { agent: "sara", theme: "fish" })).join(" ")).toMatch(/not intended|eat/);
  });
  it("checks English with the grammar pack and raw evidence", () => {
    const en = [say("en", "Tom eats fish.", M("eat", { agent: "tom", theme: "fish" })), say("en", "Sara eats rice.", M("eat", { agent: "sara", theme: "rice" })),
      say("en", "Tom buys rice.", M("buy", { agent: "tom", theme: "rice" })), say("en", "Sara buys fish.", M("buy", { agent: "sara", theme: "fish" }))];
    const check = new MeaningChecker(en);
    expect(check.check("en", "Sara ate fish.", M("eat", { agent: "sara", theme: "fish" }, { tense: "past" }))).toEqual({ ok: true });
    expect(new MeaningChecker(en.slice(0, 1)).check("en", "Tom eats fish.", M("eat", { agent: "tom", theme: "fish" })).ok).toBe(false);
    expect(check.check("en", "Fish eats Sara.", M("eat", { agent: "sara", theme: "fish" })).ok).toBe(false);
    expect(check.check("en", "Sara does not eat fish.", M("eat", { agent: "sara", theme: "fish" })).ok).toBe(false);
  });
  it("a refused gloss removes the evidence", () => {
    const refuse: LanguageObservation = { id: "g1", kind: "gloss", ref: { source: "s", revision: "1", span: "g" }, origin: "correction", lang: "zz", form: "rica", concept: "rice", negative: true };
    const plus: LanguageObservation = { id: "g2", kind: "gloss", ref: { source: "s", revision: "1", span: "h" }, origin: "correction", lang: "zz", form: "rica", concept: "rice", negative: false };
    expect(new MeaningChecker([plus, refuse]).conceptsFor("zz", "rica").has("rice")).toBe(false);
  });
  it("the model's realize still works and runs the check", () => {
    const state: LanguageState = { version: 1, clock: 0, observations: [...zz,
      say("zz", "tomo kema rica", M("eat", { agent: "tom", theme: "rice" })), say("zz", "sara bina rica", M("buy", { agent: "sara", theme: "rice" }))],
      consolidated: [], gaps: [], curricula: [], practice: [], derivations: [] };
    const out = new LanguageModel(state).realize(M("eat", { agent: "sara", theme: "fish" }), "zz");
    expect(out.state === "realized" ? out.text : out.state).toBe("sara kema fisha");
  });
});
