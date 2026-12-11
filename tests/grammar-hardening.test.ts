import { describe, expect, it } from "vitest";
import { ENGLISH, PACKS, generate, lemmatize, pluralOf, readClause, validPack, type Clause, type NounPhrase } from "../src/developmental/grammar.ts";
import { genderOf, isPack2, validPack2, type Pack2 } from "../src/developmental/grammar-engine.ts";

/* Packs are data from outside and words are learned, so neither may reach Object.prototype, throw, or hang. */
const clause = (predicate: Clause["predicate"], args: Record<string, NounPhrase>): Clause =>
  ({ predicate, args, polarity: "positive", modality: "asserted", act: "state", tense: "present" });
const name = (word: string): NounPhrase => ({ word, kind: "name", number: "sg" });
const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v));

describe("grammar packs from outside", () => {
  it("refuses patterns with more than two repeats, which can backtrack for minutes", () => {
    const es = copy(PACKS.es) as Pack2;
    const rules = (when: string) => ({ ...es, gender: { ...es.gender, rules: [{ when, gender: "m" as const }, ...es.gender.rules] } });
    expect(validPack(rules("a*a*a*a*a*a*a*a*a*a*a*a*b"))).toBe(false);
    expect(validPack(rules("[aeiou]*[^aeiou]*[aeiou]*s$"))).toBe(false);
    expect(validPack(rules("[aeiou][^aeiou]*[aeiou]s$"))).toBe(true);
    expect(validPack(rules("a*b+$"))).toBe(true);
  });
  it("refuses a malformed pack without throwing", () => {
    const es = copy(PACKS.es) as Record<string, unknown>;
    const gender = es.gender as Record<string, unknown>;
    for (const bad of [{ ...es, gender: { ...gender, rules: [null] } }, { ...es, nameObject: null }, { ...es, articles: null },
      { ...es, clitics: null }, { ...es, ergative: null }, { ...es, gender: { ...gender, names: [null] } }]) {
      expect(() => validPack(bad)).not.toThrow();
      expect(validPack(bad)).toBe(false);
    }
    const en = copy(ENGLISH) as unknown as Record<string, Record<string, unknown>>;
    for (const bad of [{ ...en, morphology: { ...en.morphology, past: [null] } }, { ...en, morphology: null }, { ...en, articles: null }]) {
      expect(() => validPack(bad)).not.toThrow();
      expect(validPack(bad)).toBe(false);
    }
    const getter = { ...copy(PACKS.es), get name(): string { throw new Error("no"); } };
    expect(validPack2(getter)).toBe(false);
  });
  it("every pack still passes", () => {
    for (const [code, pack] of Object.entries(PACKS)) expect(validPack(pack), code).toBe(true);
  });
});

describe("learned words named like Object's own properties", () => {
  it("a role named __proto__ is not a role", () => {
    const args = Object.fromEntries([["agent", name("Sara")], ["__proto__", name("Juan")]]) as Record<string, NounPhrase>;
    for (const [code, pack] of Object.entries(PACKS)) {
      const g = generate(pack, clause({ lemma: "go", kind: "verb" }, args));
      expect(g, code).toEqual({ error: "no way to say role __proto__" });
    }
  });
  it("a pronoun concept named toString or constructor is not a pronoun", () => {
    for (const [code, pack] of Object.entries(PACKS)) for (const concept of ["toString", "constructor", "__proto__"]) {
      const g = generate(pack, clause({ lemma: "x", kind: "noun" }, { agent: { word: concept, kind: "pronoun", number: "sg", pronoun: concept } }));
      expect(g, code + " " + concept).toEqual({ error: "no pronoun " + concept });
    }
  });
  it("a noun or verb named constructor is inflected by the rules", () => {
    expect(pluralOf(ENGLISH, "constructor")).toBe("constructors");
    const pl: NounPhrase = { word: "cats", kind: "noun", number: "pl" };
    expect(generate(ENGLISH, clause({ lemma: "constructor", kind: "noun" }, { agent: pl }))).toMatchObject({ sentence: "Cats are constructors." });
    for (const [code, pack] of Object.entries(PACKS)) {
      if (isPack2(pack)) expect(["m", "f", "n"], code).toContain(genderOf(pack, "constructor"));
      const g = generate(pack, clause({ lemma: "hasOwnProperty", kind: "adjective" }, { agent: { word: "constructor", kind: "noun", number: "sg" } }));
      if (!("error" in g)) expect(g.sentence, code).not.toMatch(/function|native code|undefined/);
      for (const w of ["constructor", "__proto__", "toString"]) expect(lemmatize(pack, w).at(-1), code + " " + w).toEqual({ lemma: w, form: "base" });
    }
  });
});

describe("reading hostile input", () => {
  it("reads long, empty and mixed input without throwing", () => {
    const inputs: string[][] = [[], [""], ["a".repeat(5000)], Array(60).fill("de"), ["‏", "‍"], ["__proto__", "constructor"], ["小明", "eats", "खाता", "يكتب"]];
    for (const [code, pack] of Object.entries(PACKS)) for (const keys of inputs) for (const q of [false, true]) {
      expect(() => readClause(pack, keys, q), code + " " + keys.join(" ").slice(0, 20)).not.toThrow();
    }
  });
  it("finds every irregular verb form a pack lists", () => {
    for (const [code, pack] of Object.entries(PACKS)) {
      if (!isPack2(pack)) continue;
      for (const [lemma, tables] of Object.entries(pack.irregular)) for (const [table, keys] of Object.entries(tables)) for (const [key, form] of Object.entries(keys)) {
        const found = lemmatize(pack, form.split(" ")[0]);
        expect(found.some(f => f.lemma === lemma && f.form === table && f.agree === key), `${code} ${form}`).toBe(true);
      }
    }
  });
});
