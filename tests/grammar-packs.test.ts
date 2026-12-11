import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { ENGLISH, PACKS, generate, lemmatize, readClause, validPack, type Clause, type NounPhrase } from "../src/developmental/grammar.ts";
import { validPack2 } from "../src/developmental/grammar-engine.ts";

/* English output captured before the general engine was added. The grid below must give the same strings. */
const before = JSON.parse(readFileSync(new URL("./fixtures/grammar-en-before.json", import.meta.url), "utf8")) as {
  out: (string | { error: string })[]; lem: [string, unknown][]; reads: [string, unknown][] };

const nps: Record<string, NounPhrase> = {
  sara: { word: "Sara", kind: "name", number: "sg" },
  apple: { word: "apple", kind: "noun", number: "sg" },
  egg: { word: "egg", kind: "noun", number: "sg" },
  cats: { word: "cats", kind: "noun", number: "pl" },
  milk: { word: "milk", kind: "noun", number: "sg", mass: true },
  me: { word: "self", kind: "pronoun", number: "sg", pronoun: "self" },
  you: { word: "listener", kind: "pronoun", number: "sg", pronoun: "listener" },
};
const preds: Clause["predicate"][] = [{ lemma: "eat", kind: "verb" }, { lemma: "carry", kind: "verb" }, { lemma: "go", kind: "verb" },
  { lemma: "happy", kind: "adjective" }, { lemma: "teacher", kind: "noun" }];
const argsets: Record<string, NounPhrase>[] = [
  { agent: nps.sara, theme: nps.apple }, { agent: nps.me, theme: nps.egg }, { agent: nps.cats, theme: nps.milk },
  { agent: nps.you, theme: nps.cats, recipient: nps.sara }, { agent: nps.sara }, { agent: nps.cats }, { agent: nps.me, location: nps.egg },
  { agent: nps.sara, theme: nps.you, instrument: nps.milk, topic: nps.cats },
];

describe("grammar packs", () => {
  it("every pack passes validPack", () => {
    for (const [code, pack] of Object.entries(PACKS)) expect(validPack(pack), code).toBe(true);
    expect(validPack2(PACKS.es)).toBe(true);
    expect(validPack2(PACKS.hi)).toBe(true);
  });
  it("rejects broken engine 2 packs", () => {
    const es = JSON.parse(JSON.stringify(PACKS.es));
    expect(validPack({ ...es, order: "OSV" })).toBe(false);
    expect(validPack({ ...es, verbs: { ...es.verbs, present: { rules: [{ when: "(a+)+$", add: "x" }] } } })).toBe(false);
    expect(validPack({ ...es, code: "" })).toBe(false);
    const big = { ...es, irregular: Object.fromEntries(Array.from({ length: 4000 }, (_, i) => ["v" + i, { present: { "3.sg": "x".repeat(60) } }])) };
    expect(validPack(big)).toBe(false);
  });
  it("English output is byte-identical to before the general engine", () => {
    let i = 0;
    for (const predicate of preds) for (const args of argsets) {
      if (predicate.kind !== "verb" && Object.keys(args).length > 1) continue;
      for (const tense of ["present", "past", "future"] as const) for (const polarity of ["positive", "negative"] as const)
        for (const modality of ["asserted", "possible"] as const) for (const act of ["state", "ask"] as const) {
          const g = generate(ENGLISH, { predicate, args, polarity, modality, act, tense });
          expect("error" in g ? g : g.sentence).toEqual(before.out[i++]);
        }
    }
    expect(i).toBe(before.out.length);
    for (const [w, lem] of before.lem) expect(lemmatize(ENGLISH, w)).toEqual(lem);
    for (const [s, shape] of before.reads) expect(readClause(ENGLISH, s.split(" "), false)).toEqual(shape);
  });
  it("English keeps a few known sentences", () => {
    const c = (args: Record<string, NounPhrase>, more: Partial<Clause> = {}): Clause =>
      ({ predicate: { lemma: "eat", kind: "verb" }, args, polarity: "positive", modality: "asserted", act: "state", tense: "present", ...more });
    const say = (cl: Clause) => { const g = generate(ENGLISH, cl); return "error" in g ? g.error : g.sentence; };
    expect(say(c({ agent: nps.sara, theme: nps.apple }))).toBe("Sara eats an apple.");
    expect(say(c({ agent: nps.sara, theme: nps.apple }, { act: "ask" }))).toBe("Does Sara eat an apple?");
    expect(say(c({ agent: nps.me, theme: nps.milk }, { tense: "past", polarity: "negative" }))).toBe("I did not eat milk.");
  });
});
