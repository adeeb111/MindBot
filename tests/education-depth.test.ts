/* The foundational set at school-level depth, and the English lessons package. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MindBotV2, type Snapshot } from "../src/developmental/v2";
import { installAll, installPackage, installedPackages, packageDigest, satisfies, validatePackage, type EducationPackage } from "../src/developmental/package";
import { validObservation, type LangMeaning } from "../src/developmental/language";

const store = () => { let saved: Snapshot | null = null; return { load: async () => saved && structuredClone(saved), save: async (s: Snapshot) => { saved = structuredClone(s); } }; };
const open = async () => { const m = new MindBotV2(store()); await m.open(); return m; };
const manifest = JSON.parse(readFileSync(new URL("../education/manifest.json", import.meta.url), "utf8")) as
  { packages: { file: string; id: string; release: string; digest: string }[] };
const load = (file: string) => JSON.parse(readFileSync(new URL("../education/" + file, import.meta.url), "utf8")) as EducationPackage;
const packages = manifest.packages.map(r => load(r.file));
const subjects = ["maths", "time", "logic", "science", "geography", "computing", "common-sense"].map(s => "foundations-" + s);
const byId = new Map(packages.map(p => [p.id, p]));
const M = (predicate: string, roles: Record<string, string>, more: Partial<LangMeaning> = {}): LangMeaning =>
  ({ predicate, roles, polarity: "positive", modality: "asserted", act: "state", ...more });
type Lesson = { id: string; kind: string; origin: string; lang?: string; text?: string; meaning?: LangMeaning };
const norm = (m: LangMeaning) => JSON.stringify(Object.fromEntries(Object.entries({ ...m, roles: Object.fromEntries(Object.entries(m.roles).sort()) }).sort()));

describe("foundational set at depth", () => {
  it("pins the foundational packages (and the documents and money packages) whose digests match", async () => {
    expect(manifest.packages.map(r => r.id).sort()).toEqual([...subjects, "foundations-english", "foundations-documents", "foundations-money"].sort());
    for (const [i, row] of manifest.packages.entries()) {
      validatePackage(packages[i]);
      expect(packages[i].id).toBe(row.id);
      expect(packages[i].release).toBe(row.release);
      expect(packages[i].licence).toBe("CC0-1.0");
      expect(await packageDigest(packages[i])).toBe(row.digest);
    }
  });

  it("gives each subject school-level depth within the limit, at release 1.1.0, with dependencies that are met", () => {
    for (const id of subjects) {
      const p = byId.get(id)!;
      expect(satisfies(p.release, "~1.1.0"), p.release).toBe(true);
      expect(p.facts.length).toBeGreaterThanOrEqual(200);
      expect(p.facts.length).toBeLessThan(480);
      for (const d of p.dependencies) expect(satisfies(byId.get(d.id)!.release, d.range)).toBe(true);
    }
  });

  it("has no repeated fact id, no repeated fact and no fact that is both true and false", () => {
    for (const p of packages) {
      const ids = p.facts.map(f => f.id);
      expect(new Set(ids).size).toBe(ids.length);
      const key = (f: EducationPackage["facts"][number]) => f.atom.relation + "\u0001" + f.atom.args.join("\u0001");
      const keys = p.facts.map(key);
      expect(new Set(keys).size).toBe(keys.length);
      const positive = new Set(p.facts.filter(f => !f.negative).map(key));
      expect(p.facts.filter(f => f.negative && positive.has(key(f))).map(f => f.id)).toEqual([]);
    }
  });

  it("installs by pinned digest and answers from every subject", async () => {
    const mind = await open();
    const pinned = new Map(manifest.packages.map(r => [r.id, r.digest]));
    await installAll(mind, packages.map(p => ({ package: p })), p => ({ pinnedDigest: pinned.get(p.id) }));
    expect(installedPackages(mind).map(p => p.id).sort()).toEqual([...pinned.keys()].sort());
    const yes = (relation: string, ...args: string[]) => expect(mind.query({ relation, args }).state, relation + " " + args.join(" ")).toBe("positive-support");
    const no = (relation: string, ...args: string[]) => expect(mind.query({ relation, args }).state, relation + " " + args.join(" ")).toBe("negative-support");
    yes("times", "7", "8", "56"); yes("member", "97", "prime"); no("member", "91", "prime"); yes("sides", "hexagon", "6");
    yes("angle-sum-degrees", "pentagon", "540"); yes("unit-size", "mile", "yard", "1760"); yes("faces", "cube", "6");
    yes("unit-size", "day", "second", "86400"); yes("is-leap-year", "2000"); no("is-leap-year", "1900"); yes("season-month-southern", "summer", "january");
    yes("truth-table", "if-then", "true", "false", "false"); yes("member", "straw-man", "informal-fallacy"); no("member", "denying-the-antecedent", "valid-form");
    yes("atomic-number", "gold", "79"); yes("chemical-symbol", "sodium", "Na"); yes("boils-at-fahrenheit-sea-level", "water", "212");
    no("flies", "ostrich"); yes("member", "spider", "arachnid"); no("member", "spider", "insect");
    yes("capital-of", "lima", "peru"); yes("capital-of", "ottawa", "canada"); yes("located-in", "mongolia", "asia"); yes("flows-into", "danube", "black-sea");
    yes("default-port", "https", "443"); yes("binary-of", "10", "1010"); yes("stands-for", "cpu", "central-processing-unit"); no("loses-contents-when-off", "ssd");
    yes("young-of", "cat", "kitten"); yes("opposite", "full", "empty"); no("alive", "rock");
    expect(mind.query({ relation: "capital-of", args: ["sydney", "australia"] }).state).toBe("unknown");
  });
});

describe("English lessons", () => {
  const english = byId.get("foundations-english")!;
  const lessons = (english.language ?? []) as unknown as Lesson[];
  it("are labelled English utterances under the lesson limit, each a valid observation", () => {
    expect(lessons.length).toBeGreaterThan(300);
    expect(lessons.length).toBeLessThan(512);
    for (const l of lessons) {
      expect(l).toMatchObject({ kind: "utterance", origin: "document", lang: "en" });
      expect(validObservation({ ...l, ref: { source: "check", revision: "check", span: "s" } })).toBe(true);
    }
    const shapes = new Set(lessons.map(l => [l.meaning!.polarity, l.meaning!.modality, l.meaning!.act, l.meaning!.tense ?? "present"].join(" ")));
    for (const s of ["negative asserted state present", "positive possible state present", "positive asserted ask present", "positive asserted state past", "positive asserted state future"])
      expect(shapes.has(s), s).toBe(true);
  });

  it("teach words well enough to read a sentence it never saw and to say a meaning back", async () => {
    const mind = await open();
    await installPackage(mind, { package: english }, { allowUnsigned: true });
    const read = (text: string, meaning: LangMeaning) => {
      const r = mind.read(text, "en");
      expect(r.state, text).toBe("parsed");
      if (r.state === "parsed") expect(norm(r.meaning), text).toBe(norm(meaning));
    };
    /* Neither of these two was taught; every word in them was. */
    read("Sara eats fish.", M("v-eat", { agent: "p-sara", theme: "t-fish" }));
    read("Omar does not drink juice.", M("v-drink", { agent: "p-omar", theme: "t-juice" }, { polarity: "negative" }));
    read("Lena is tall.", M("a-tall", { subject: "p-lena" }));
    read("Mina will give milk to Tom.", M("v-give", { agent: "p-mina", theme: "t-milk", recipient: "p-tom" }, { tense: "future" }));
    read("Does Rahim live in Tokyo?", M("v-live", { agent: "p-rahim", location: "c-tokyo" }, { act: "ask" }));
    read("Omar may not be busy.", M("a-busy", { subject: "p-omar" }, { polarity: "negative", modality: "possible" }));
    read("Lena cooked fish for Omar.", M("v-cook", { agent: "p-lena", theme: "t-fish", beneficiary: "p-omar" }, { tense: "past" }));
    for (const m of [M("v-eat", { agent: "p-sara", theme: "t-fish" }), M("a-happy", { subject: "p-omar" }, { polarity: "negative" }),
                     M("v-give", { agent: "p-tom", theme: "t-bread", recipient: "p-sara" }, { tense: "past" }), M("n-teacher", { subject: "p-mina" }, { act: "ask" })]) {
      const said = mind.say(m, "en");
      expect(said.state, JSON.stringify(m)).toBe("realized");
      if (said.state === "realized") read(said.text, m);
    }
  });

  it("reads every lesson back as its own meaning", async () => {
    const mind = await open();
    await installPackage(mind, { package: english }, { allowUnsigned: true });
    const wrong = lessons.filter(l => {
      if (l.kind !== "utterance" || !l.text || !l.meaning) return true;
      const r = mind.read(l.text, "en");
      return r.state !== "parsed" || norm(r.meaning) !== norm(l.meaning);
    }).map(l => l.id);
    expect(wrong).toEqual([]);
  });
});
