import { describe, expect, it } from "vitest";
import { normalize, sentences, tokenize, detectScripts } from "../src/developmental/script.ts";
import { MindBotV2, type Snapshot } from "../src/developmental/v2.ts";
import { LanguageModel, emptyLanguageState, validateLanguageState, type LangMeaning, type LanguageObservation } from "../src/developmental/language.ts";
import { ENGLISH, generate, lemmatize } from "../src/developmental/grammar.ts";
import { LanguageAcademy } from "../src/developmental/academy.ts";
import { Perception, reliableTextLayer, unitsToObservations, type OcrAdapter } from "../src/sdk/perception.ts";

const store = () => {
  let saved: Snapshot | null = null;
  return { load: async () => saved, save: async (s: Snapshot) => { saved = s; } };
};
const M = (predicate: string, agent: string, theme: string, extra: Partial<LangMeaning> = {}): LangMeaning =>
  ({ predicate, roles: { agent, theme }, polarity: "positive", modality: "asserted", act: "state", ...extra });
let n = 0;
const utter = (source: string, lang: string | undefined, text: string, meaning?: LangMeaning): LanguageObservation =>
  ({ id: source + "." + (n++), kind: "utterance", ref: { source, revision: "r1", span: "s" + n }, origin: "document", ...(lang ? { lang } : {}), text, ...(meaning ? { meaning } : {}) });

const people = [["Rahim", "p-rahim"], ["Mina", "p-mina"], ["Tom", "p-tom"], ["Sara", "p-sara"]] as const;
const foods = [["rice", "t-rice"], ["bread", "t-bread"], ["milk", "t-milk"], ["fish", "t-fish"]] as const;
const verbs = [["eats", "eat", "v-eat"], ["buys", "buy", "v-buy"], ["wants", "want", "v-want"]] as const;
function english(): LanguageObservation[] {
  const out: LanguageObservation[] = [];
  let i = 0;
  for (const [name, p] of people) for (const [third, base, v] of verbs) for (const [food, t] of foods) {
    if (name === "Sara" && food === "fish") continue;
    out.push(utter("en", "en", `${name} ${third} ${food}.`, M(v, p, t)));
    if (i++ % 3 === 0) out.push(utter("en", "en", `${name} does not ${base} ${food}.`, M(v, p, t, { polarity: "negative" })));
  }
  return out;
}

describe("script layer", () => {
  it("segments spaced and unspaced scripts without splitting combining marks", () => {
    expect(tokenize("রহিম একজন শিক্ষক।").map(t => t.text)).toEqual(["রহিম", "একজন", "শিক্ষক"]);
    expect(tokenize("我喜欢学习中文").length).toBeGreaterThan(1);
    expect(detectScripts("Hello there مرحبا").map(d => d.script)).toEqual(["Latin", "Arabic"]);
    expect(sentences("One. Two? কি। 三。")).toHaveLength(4);
    expect(normalize("a​b  c")).toBe("ab c");
  });
});

describe("language acquisition", () => {
  it("learns words from labelled English and reads unseen combinations through the grammar pack", async () => {
    const mind = new MindBotV2(store());
    await mind.open();
    await mind.learnLanguage(english());
    const read = mind.read("Sara does not eat fish.", "en");
    expect(read.state).toBe("parsed");
    if (read.state === "parsed") expect(read.meaning).toEqual(M("v-eat", "p-sara", "t-fish", { polarity: "negative" }));
    expect(mind.read("Does Tom want milk?", "en").state).toBe("parsed");
    expect(mind.read("Sara eats durian.", "en").state).toBe("unknown-words");
    const said = mind.say(M("v-buy", "p-sara", "t-fish", { act: "ask" }), "en");
    expect(said.state === "realized" && said.text).toBe("Does Sara buy fish?");
  });

  it("records unknown languages as gaps instead of understanding them", async () => {
    const mind = new MindBotV2(store());
    await mind.open();
    await mind.learnLanguage([...english(), utter("x", undefined, "მე მიყვარს")]);
    expect(mind.languageGaps().some(g => g.kind === "unknown-language")).toBe(true);
    expect(mind.exportSnapshot().facts.some(f => f.source === "x")).toBe(false);
  });

  it("turns unlabelled statements into facts, applies corrections and forgets by source", async () => {
    const mind = new MindBotV2(store());
    await mind.open();
    await mind.learnLanguage(english());
    await mind.learnLanguage([utter("news", undefined, "Mina buys fish."), utter("news", undefined, "Tom does not want rice.")]);
    expect(mind.ask("Does Mina buy fish?").state).toBe("positive-support");
    expect(mind.ask("Does Tom want rice?").state).toBe("negative-support");
    await mind.correctWord("en", "fish", "t-tuna", { source: "fix", revision: "r1", span: "c" }, "t-fish");
    const read = mind.read("Mina buys fish.", "en");
    expect(read.state === "parsed" && read.meaning.roles.theme).toBe("t-tuna");
    await mind.forget("fix");
    await mind.forget("news");
    expect(mind.ask("Does Mina buy fish?").state).toBe("unknown");
  });

  it("learns a word order and a negation marker it was never given rules for", () => {
    const s = emptyLanguageState();
    const w: Record<string, string> = { "p-a": "kala", "p-b": "romi", "t-x": "bupe", "t-y": "sino", "v-e": "tavu", "v-f": "megi" };
    let i = 0;
    for (const a of ["p-a", "p-b"]) for (const v of ["v-e", "v-f"]) for (const t of ["t-x", "t-y"]) {
      s.observations.push({ id: "f" + i, kind: "utterance", ref: { source: "f", revision: "r1", span: "s" + i }, origin: "document", lang: "zz", text: `${w[a]} ${w[t]} ${w[v]}`, meaning: M(v, a, t) });
      s.observations.push({ id: "g" + i++, kind: "utterance", ref: { source: "f", revision: "r1", span: "n" + i }, origin: "document", lang: "zz", text: `${w[a]} ${w[t]} no ${w[v]}`, meaning: M(v, a, t, { polarity: "negative" }) });
    }
    validateLanguageState(s);
    const model = new LanguageModel(s);
    const read = model.parse("romi sino no tavu", { lang: "zz" });
    expect(read.state === "parsed" && read.meaning).toEqual(M("v-e", "p-b", "t-y", { polarity: "negative" }));
  });

  it("rejects tampered language memory", async () => {
    const saved = { version: 1, facts: [], lessons: [], language: { ...emptyLanguageState(), observations: [{ id: "x", kind: "utterance", ref: { source: "s", revision: "r", span: "1" }, origin: "anything" }] } };
    const mind = new MindBotV2({ load: async () => saved as unknown as Snapshot, save: async () => undefined });
    await expect(mind.open()).rejects.toThrow();
  });
});

describe("English grammar pack", () => {
  it("inflects and arranges learned words", () => {
    expect(lemmatize(ENGLISH, "carries")[0]).toEqual({ lemma: "carry", form: "thirdSingular" });
    expect(lemmatize(ENGLISH, "bought")[0]).toEqual({ lemma: "buy", form: "past" });
    const out = generate(ENGLISH, { predicate: { lemma: "eat", kind: "verb" }, args: { agent: { word: "Sara", kind: "name", number: "sg" }, theme: { word: "apple", kind: "noun", number: "sg" } }, polarity: "negative", modality: "possible", act: "state", tense: "present" });
    expect("sentence" in out && out.sentence).toBe("Sara may not eat an apple.");
  });
});

describe("Language Academy", () => {
  it("keeps learning without a Mentor and refuses a remote Mentor when local-only", async () => {
    const mind = new MindBotV2(store());
    await mind.open();
    await mind.learnLanguage([...english(), utter("chat", "en", "Rahim eats durian.")]);
    const academy = new LanguageAcademy(mind, { localOnly: true });
    expect(() => academy.setMentor({ locality: "remote", teach: async () => [] })).toThrow();
    const question = academy.clarifications().find(c => c.form === "durian");
    expect(question).toBeDefined();
    await academy.answer(question!.gap, "t-durian", { source: "chat", revision: "r1", span: "a" });
    expect(mind.read("Mina wants durian.", "en").state).toBe("parsed");
    const report = await academy.sleep({ foregroundIdle: () => false });
    expect(report.stoppedBy).toBe("foreground");
  });
});

describe("perception", () => {
  const ocr = (calls: { n: number }, locality: "local" | "remote" = "local"): OcrAdapter => ({ id: "fixture", locality,
    languages: async () => ["eng"], recognize: async () => { calls.n++; return { words: [{ text: "Tom", confidence: 95, box: { x: 1, y: 1, w: 5, h: 2 } }, { text: "eats", confidence: 92, box: { x: 7, y: 1, w: 5, h: 2 } }, { text: "rice.", confidence: 90, box: { x: 13, y: 1, w: 5, h: 2 } }] }; } });
  it("skips OCR on a reliable text layer, keeps provenance and enforces grants and local-only", async () => {
    const calls = { n: 0 };
    const perception = new Perception({ product: "pdfbrick", ocr: ocr(calls) });
    const text = "Mina buys milk. Rahim eats bread. Tom wants fish. Sara buys rice. Mina wants bread today. Tom eats rice on Monday.";
    expect(reliableTextLayer(text)).toBe(true);
    const image = { width: 600, height: 800, render: async () => null };
    const result = await perception.ingest({ source: "doc", revision: "r1", kind: "mixed", pages: [{ page: 1, width: 600, height: 800, textLayer: { text }, image }, { page: 2, width: 600, height: 800, image }] },
      { product: "pdfbrick", sources: ["doc"], purpose: "test" }, { maxPages: 5, maxPixels: 1e8, deadlineMs: 5000 });
    expect(calls.n).toBe(1);
    expect(result.units.find(u => u.page === 2)).toMatchObject({ origin: "ocr", confidence: 92, trust: "untrusted-data" });
    expect(unitsToObservations(result.units).length).toBe(7);
    await expect(perception.ingest({ source: "other", revision: "r1", kind: "pdf", pages: [] }, { product: "pdfbrick", sources: ["doc"], purpose: "x" }, { maxPages: 1, maxPixels: 0, deadlineMs: 10 })).rejects.toThrow();
    expect(() => new Perception({ product: "topogram", ocr: ocr(calls, "remote") })).toThrow();
  });
});
