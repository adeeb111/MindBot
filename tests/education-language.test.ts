import { describe, expect, it } from "vitest";
import { MindBotV2, type Snapshot } from "../src/developmental/v2";
import { installPackage, uninstallPackage, validatePackage, type EducationPackage } from "../src/developmental/package";

const store = () => { let saved: Snapshot | null = null; return { load: async () => saved && structuredClone(saved), save: async (s: Snapshot) => { saved = structuredClone(s); } }; };
const lesson = (id: string, text: string, agent: string, theme: string) => ({ id, kind: "utterance" as const, origin: "document" as const, lang: "en", text,
  meaning: { predicate: "v-eat", roles: { agent, theme }, polarity: "positive" as const, modality: "asserted" as const, act: "state" as const } });

describe("language lessons in a package", () => {
  it("teaches words through a package and takes them away when it is removed", async () => {
    const lessons: ReturnType<typeof lesson>[] = [];
    for (const [name, p] of [["Tom", "p-tom"], ["Sara", "p-sara"], ["Mina", "p-mina"]]) for (const [food, t] of [["rice", "t-rice"], ["bread", "t-bread"], ["fish", "t-fish"]])
      lessons.push(lesson(`${p}-${t}`, `${name} eats ${food}.`, p, t));
    const pkg: EducationPackage = { format: "mindbot-education", version: 1, id: "eating-words", release: "1.0.0", title: "Eating", domain: "english",
      licence: "CC0-1.0", provenance: { author: "Test", sources: ["Written for the test"] }, dependencies: [], facts: [], language: lessons };
    validatePackage(pkg);
    expect(() => validatePackage({ ...pkg, language: [{ ...lessons[0], ref: { source: "x", revision: "y", span: "z" } }] })).toThrow(/lesson/);
    const mind = new MindBotV2(store());
    await mind.open();
    await installPackage(mind, { package: pkg }, { allowUnsigned: true });
    expect(mind.languageSnapshot().observations.length).toBe(lessons.length);
    await uninstallPackage(mind, "eating-words");
    expect(mind.languageSnapshot().observations.length).toBe(0);
  });
});
