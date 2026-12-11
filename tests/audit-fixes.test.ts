// @vitest-environment happy-dom
// Fixes for audit findings MB-R31 and MB-R37 to MB-R41: OCR inside pictures on pages with a good text layer, no new OCR job
// while an adapter that ignored a stop is still working, no silent truncation, and a language budget per instance.
import { describe, expect, it } from "vitest";
import { createMindBot, type Sources } from "../src/index";
import { Perception, unitsToObservations, type OcrAdapter, type OcrWord, type Unit } from "../src/sdk/perception";
import { MindBotV2, type Snapshot } from "../src/developmental/v2";
import { LANGUAGE_BUDGET_DEFAULTS, languageBudget, type LangMeaning, type LanguageObservation } from "../src/developmental/language";

const grant = { product: "pdfbrick", sources: ["doc", "other"], purpose: "test" };
const budget = { maxPages: 5, maxPixels: 1e9, deadlineMs: 5000 };
const image = { width: 600, height: 800, render: async () => null };
const text = "Mina buys milk. Rahim eats bread. Tom wants fish. Sara buys rice. Mina wants bread today. Tom eats rice on Monday.";
const word = (t: string, x: number, y: number): OcrWord => ({ text: t, confidence: 95, box: { x, y, w: 40, h: 12 } });

describe("MB-R38: mixed pages", () => {
  it("keeps the text layer and reads text inside pictures with OCR", async () => {
    let calls = 0;
    const ocr: OcrAdapter = { id: "fixture", locality: "local", languages: async () => ["eng"],
      recognize: async () => { calls++; return { words: [word("Mina", 10, 10), word("buys", 60, 10), word("APPROVED", 50, 450), word("stamp", 100, 450)] }; } };
    const perception = new Perception({ product: "pdfbrick", ocr });
    const page = { page: 1, width: 600, height: 800, textLayer: { text }, image, images: [{ x: 0, y: 400, w: 300, h: 200 }] };
    const result = await perception.ingest({ source: "doc", revision: "r1", kind: "pdf", pages: [page] }, grant, budget);
    expect(calls).toBe(1);
    const fromOcr = result.units.filter(u => u.origin === "ocr");
    expect(fromOcr.map(u => u.text)).toEqual(["APPROVED stamp"]);
    expect(result.units.some(u => u.origin === "text-layer")).toBe(true);
    const ids = unitsToObservations(result.units).map(o => o.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("does not run OCR when the pictures are too small to matter", async () => {
    let calls = 0;
    const ocr: OcrAdapter = { id: "fixture", locality: "local", languages: async () => ["eng"], recognize: async () => { calls++; return { words: [] }; } };
    const perception = new Perception({ product: "pdfbrick", ocr });
    const page = { page: 1, width: 600, height: 800, textLayer: { text }, image, images: [{ x: 0, y: 0, w: 10, h: 10 }] };
    await perception.ingest({ source: "doc", revision: "r1", kind: "pdf", pages: [page] }, grant, budget);
    expect(calls).toBe(0);
  });
});

describe("MB-R39: an adapter that ignores a stop", () => {
  it("is not given more work until it finishes", async () => {
    let calls = 0;
    let finish = () => {};
    const ocr: OcrAdapter = { id: "slow", locality: "local", languages: async () => ["eng"],
      recognize: () => { calls++; return new Promise(resolve => { finish = () => resolve({ words: [] }); }); } };
    const perception = new Perception({ product: "pdfbrick", ocr });
    await perception.ocrLanguages();
    const first = await perception.ingest({ source: "doc", revision: "r1", kind: "image", pages: [{ page: 1, width: 600, height: 800, image }] }, grant, { ...budget, deadlineMs: 30 });
    expect(first.skipped.map(s => s.reason)).toContain("aborted");
    expect(perception.ocrBusy).toBe(true);
    const second = await perception.ingest({ source: "other", revision: "r1", kind: "image", pages: [{ page: 1, width: 600, height: 800, image }] }, grant, budget);
    expect(second.skipped.map(s => s.reason)).toEqual(["ocr-busy"]);
    expect(calls).toBe(1);
    finish();
    await new Promise(resolve => setTimeout(resolve, 10));
    expect(perception.ocrBusy).toBe(false);
  });
});

describe("MB-R41: no silent truncation", () => {
  it("splits a long text line instead of cutting it", async () => {
    const long = Array.from({ length: 2000 }, (_, i) => "word" + i).join(" ");
    const perception = new Perception({ product: "pdfbrick" });
    const result = await perception.ingest({ source: "doc", revision: "r1", kind: "document", pages: [{ page: 1, width: 600, height: 800, textLayer: { text: long } }] }, grant, budget);
    expect(result.units.length).toBeGreaterThan(1);
    expect(result.units.every(u => u.text.length <= 4096)).toBe(true);
    expect(result.units.map(u => u.text).join(" ")).toBe(long);
  });

  it("reports what it leaves out when turning units into evidence", () => {
    const unit = (line: number, value: string, origin: Unit["origin"] = "text-layer", confidence?: number): Unit =>
      ({ source: "doc", revision: "r1", page: 1, line, text: value, origin, extractor: "x", scripts: ["Latin"], trust: "untrusted-data", ...(confidence === undefined ? {} : { confidence }) });
    const report = { lowConfidence: 0, tooLong: 0, overMax: 0 };
    const out = unitsToObservations([unit(0, "Tom eats rice. Sara eats bread."), unit(1, "x".repeat(1100) + "."), unit(2, "Blurry text.", "ocr", 20)], { max: 1, report });
    expect(out).toHaveLength(1);
    expect(report).toEqual({ lowConfidence: 1, tooLong: 1, overMax: 1 });
  });
});

describe("MB-R40: language budget per instance", () => {
  const store = () => { let saved: Snapshot | null = null; return { load: async () => saved, save: async (s: Snapshot) => { saved = structuredClone(s); } }; };
  it("lets one instance change its budget without changing another's or the default", async () => {
    const a = new MindBotV2(store()), b = new MindBotV2(store());
    await a.open(); await b.open();
    a.configureLanguage({ modelItems: 60 });
    expect(a.languageBudget().modelItems).toBe(60);
    expect(b.languageBudget().modelItems).toBe(LANGUAGE_BUDGET_DEFAULTS.modelItems);
    expect(languageBudget().modelItems).toBe(LANGUAGE_BUDGET_DEFAULTS.modelItems);
    expect(() => a.configureLanguage({ modelItems: 1 })).toThrow();
    expect(a.languageModel()).not.toBe(b.languageModel());
  });
});

describe("MB-R37: tense in facts read from text", () => {
  const store = () => { let saved: Snapshot | null = null; return { load: async () => saved, save: async (s: Snapshot) => { saved = structuredClone(s); } }; };
  const M = (predicate: string, agent: string, theme: string): LangMeaning => ({ predicate, roles: { agent, theme }, polarity: "positive", modality: "asserted", act: "state" });
  let n = 0;
  const said = (source: string, value: string, meaning?: LangMeaning): LanguageObservation =>
    ({ id: source + "." + (n++), kind: "utterance", ref: { source, revision: "r1", span: "s" + n }, origin: "document", lang: "en", text: value, ...(meaning ? { meaning } : {}) });
  it("keeps the past tense and does not turn a past statement into a current fact", async () => {
    const lessons: LanguageObservation[] = [];
    for (const [name, p] of [["Tom", "p-tom"], ["Sara", "p-sara"], ["Mina", "p-mina"]]) for (const [food, t] of [["rice", "t-rice"], ["bread", "t-bread"], ["fish", "t-fish"]])
      for (const [verb, v] of [["eats", "v-eat"], ["buys", "v-buy"]]) lessons.push(said("words", `${name} ${verb} ${food}.`, M(v, p, t)));
    const mind = new MindBotV2(store());
    await mind.open();
    await mind.learnLanguage([...lessons, said("news", "Tom ate fish."), said("news", "Sara buys rice.")]);
    const news = mind.languageSnapshot().derivations.filter(d => d.source === "news");
    expect(news.find(d => d.atom.args.includes("p-tom"))?.tense).toBe("past");
    expect(news.find(d => d.atom.args.includes("p-sara"))?.tense).toBeUndefined();
    const facts = mind.exportSnapshot().facts.filter(f => f.source === "news");
    expect(facts.map(f => f.atom.args[0])).toEqual(["p-sara"]);
  });
});

describe("MB-R31: a correction that cannot be read", () => {
  it("keeps the lesson's current knowledge", async () => {
    let saved: Snapshot | null = null;
    const engine = new MindBotV2({ load: async () => saved, save: async (s: Snapshot) => { saved = structuredClone(s); } });
    await engine.open();
    const bot = createMindBot({ space: "audit-r31", research: { engine, curriculum: "chat" } });
    const sources: Sources = { docs: async () => [], attached: [], model: false };
    await bot.respond("/study teach Field guide | Ada is a member of vela. Bo is a member of vela.", sources);
    const before = engine.exportSnapshot().facts.filter(f => f.source === "lesson:chat:field guide").length;
    expect(before).toBeGreaterThan(0);
    const reply = await bot.respond("/study correct Field guide | zzkq wplm vrrt.", sources);
    expect(JSON.stringify(reply)).toMatch(/could not extract/i);
    expect(engine.exportSnapshot().facts.filter(f => f.source === "lesson:chat:field guide").length).toBe(before);
  });
});
