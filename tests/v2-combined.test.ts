// @vitest-environment happy-dom
// The Codex runtime (study commands, curriculum, preferences, archives) and the language memory in one engine:
// each keeps working when the other is in use, and forgetting, clearing and reopening cover both.
import { expect, it } from "vitest";
import { createMindBot, type Sources } from "../src/index";
import { MindBotV2, type Snapshot } from "../src/developmental/v2";
import type { LanguageObservation, LangMeaning } from "../src/developmental/language";

function memoryStore() {
  let saved: Snapshot | null = null;
  return { load: async () => (saved ? structuredClone(saved) : null), save: async (s: Snapshot) => { saved = structuredClone(s); } };
}
const sources: Sources = { docs: async () => [], attached: [], model: false };
const M = (predicate: string, agent: string, theme: string): LangMeaning =>
  ({ predicate, roles: { agent, theme }, polarity: "positive", modality: "asserted", act: "state" });
const said = (source: string, i: number, text: string, meaning?: LangMeaning): LanguageObservation =>
  ({ id: source + "." + i, kind: "utterance", ref: { source, revision: "1", span: "s" + i }, origin: "document", lang: "en", text, ...(meaning ? { meaning } : {}) });
const lessons = (source: string) => [
  said(source, 1, "Tom eats rice.", M("v-eat", "p-tom", "t-rice")),
  said(source, 2, "Sara eats bread.", M("v-eat", "p-sara", "t-bread")),
  said(source, 3, "Tom wants bread.", M("v-want", "p-tom", "t-bread")),
  said(source, 4, "Sara wants rice.", M("v-want", "p-sara", "t-rice"))
];

it("teaches, corrects and forgets a lesson through chat while language memory is kept", async () => {
  const engine = new MindBotV2(memoryStore());
  await engine.open();
  await engine.learnLanguage(lessons("words"));
  const bot = createMindBot({ space: "combined", research: { engine, curriculum: "chat" } });
  const taught = await bot.respond("/study teach Field guide | Ada is a member of vela. Bo is a member of vela.", sources);
  expect(taught.kind).toBe("say");
  expect((taught as { text: string }).text).toMatch(/^Recorded \d+ reports/);
  expect((await bot.respond("/study Is Ada a member of vela?", sources)).kind).toBe("answer");
  await bot.respond("/study correct Field guide | Ada is not a member of vela. Bo is a member of vela.", sources);
  expect((await bot.respond("/study Is Ada a member of vela?", sources) as { text: string }).text).toMatch(/not a member/);
  expect(engine.read("Tom eats bread.", "en").state).toBe("parsed");
  await bot.respond("/study forget lesson Field guide", sources);
  expect(engine.exportSnapshot().facts.filter(f => f.source.startsWith("lesson:"))).toHaveLength(0);
  expect(engine.read("Tom eats bread.", "en").state).toBe("parsed");
});

it("keeps preferences and language memory apart, and a reopen restores both", async () => {
  const store = memoryStore();
  const engine = new MindBotV2(store);
  await engine.open();
  await engine.learnLanguage(lessons("words"));
  const bot = createMindBot({ space: "combined-2", research: { engine, curriculum: "chat" } });
  expect((await bot.respond("/study remember my language is English", sources) as { text: string }).text).toBe("Your language is English.");
  const again = new MindBotV2(store);
  await again.open();
  expect(again.preference("chat", "language")).toBe("English");
  expect(again.read("Sara eats rice.", "en").state).toBe("parsed");
  expect(again.ask("Does Tom eat rice?").state).not.toBe("not-understood");
});

it("forgetting a word source drops facts read with its words, and clear removes every kind of memory", async () => {
  const engine = new MindBotV2(memoryStore());
  await engine.open();
  await engine.learnLanguage(lessons("words"));
  await engine.learnLanguage([said("news", 1, "Sara eats rice.")]);
  await engine.closeLanguageSource("news");
  expect(engine.exportSnapshot().facts.some(f => f.source === "news")).toBe(true);
  await engine.forget("words");
  expect(engine.exportSnapshot().facts.some(f => f.source === "news")).toBe(false);
  await engine.setPreference("chat", "tone", "short");
  await engine.clear();
  const snap = engine.exportSnapshot();
  expect(snap.language).toBeUndefined();
  expect(snap.preferences).toBeUndefined();
  expect(snap.facts).toHaveLength(0);
});

it("refuses tampered language memory when it is opened, so later changes cannot fail", async () => {
  const store = memoryStore();
  const engine = new MindBotV2(store);
  await engine.open();
  await engine.learnLanguage(lessons("words"));
  const snap = await store.load() as Snapshot;
  snap.language!.derivations.push({ source: "x", revision: "1", fact: "lang-x", atom: null as never, negative: false, modality: "asserted", lexemes: [], construction: "c" });
  await store.save(snap);
  await expect(new MindBotV2(store).open()).rejects.toThrow();
});
