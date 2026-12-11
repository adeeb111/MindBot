import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { formatOf, parseCsv, readFormat, slideUnits, tableUnits } from "../src/sdk/formats";
import { direction, findIdioms, languageRuns, learnAffixes, segmentWord } from "../src/developmental/langtools";
import { Conversation, type Lexicon } from "../src/developmental/conversation";
import { MindBotV2, type Snapshot } from "../src/developmental/v2";
import { LanguageModel, emptyLanguageState, type LanguageObservation } from "../src/developmental/language";
import { installAll, type EducationPackage } from "../src/developmental/package";

const src = { source: "doc", revision: "1" };

describe("Perception formats", () => {
  it("reads CSV with quotes and picks the delimiter", () => {
    expect(parseCsv('name,city\n"Lee, Ann",Ottawa\nBo,"Say ""hi"""\n')).toEqual([["name", "city"], ["Lee, Ann", "Ottawa"], ["Bo", 'Say "hi"']]);
    expect(parseCsv("a;b\n1;2")).toEqual([["a", "b"], ["1", "2"]]);
    const piece = readFormat({ ...src, format: "csv", text: "country,capital\nCanada,Ottawa\nJapan,Tokyo\n", name: "capitals" });
    expect(piece.units.map(u => u.text)).toEqual(["country: Canada; capital: Ottawa", "country: Japan; capital: Tokyo"]);
    expect(piece.units[0].structure).toEqual({ kind: "row", table: "capitals", row: 2 });
    expect(piece.units[0].trust).toBe("untrusted-data");
  });
  it("reads HTML headings, paragraphs and tables, and drops scripts and styles", () => {
    const html = `<html><head><title>Atlas</title><style>p{color:red}</style><script>alert("x")</script></head><body>
      <h1>Countries</h1><p>Canada is in North America &amp; has ten provinces.</p><!-- hidden -->
      <h2>Capitals</h2><table><tr><th>Country</th><th>Capital</th></tr><tr><td>Canada</td><td>Ottawa</td></tr></table></body></html>`;
    const units = readFormat({ ...src, format: "html", text: html }).units;
    const texts = units.map(u => u.text);
    expect(texts).toContain("Canada is in North America & has ten provinces.");
    expect(texts).toContain("Canada | Ottawa");
    expect(texts.join(" ")).not.toMatch(/alert|color|hidden/);
    expect(units.find(u => u.text === "Capitals")?.structure).toEqual({ kind: "heading", level: 2 });
    expect(units.find(u => u.text === "Canada | Ottawa")?.section).toBe("Countries > Capitals");
  });
  it("reads Markdown, JSON, code comments and logs", () => {
    const md = readFormat({ ...src, format: "markdown", text: "# Guide\n\nFirst line\ncontinues here.\n\n```\ncode here\n```\n\n| a | b |\n|---|---|\n| 1 | 2 |\n" }).units;
    expect(md.map(u => u.text)).toEqual(["Guide", "First line continues here.", "a: 1; b: 2"]);
    const json = readFormat({ ...src, format: "json", text: '{"user":{"name":"Ann","tags":["x","y"]},"n":null}' }).units;
    expect(json.map(u => u.text)).toEqual(["user.name: Ann", "user.tags[0]: x", "user.tags[1]: y"]);
    const code = readFormat({ ...src, format: "code", name: "a.ts", text: '/** Adds two numbers. */\nfunction add(a, b) { return a + b; } // sum\nconst url = "http://x";\n' }).units;
    expect(code.map(u => u.text)).toEqual(["Adds two numbers.", "add", "sum"]);
    const py = readFormat({ ...src, format: "code", name: "m.py", text: 'def area(r):\n    """Area of a circle."""\n    return 3.14 * r * r  # rough\n' }).units;
    expect(py.map(u => u.text)).toEqual(["area", "Area of a circle.", "rough"]);
    const log = readFormat({ ...src, format: "log", text: "2026-12-11T10:00:00Z ERROR disk full\n    at write (fs.js:1)\n[INFO] started\n" }).units;
    expect(log.map(u => [u.text, u.structure])).toEqual([["disk full at write (fs.js:1)", { kind: "log", level: "ERROR", time: "2026-12-11T10:00:00Z" }], ["started", { kind: "log", level: "INFO" }]]);
  });
  it("reads tables and slides the host opened, and large documents in pieces", () => {
    expect(tableUnits(src, { name: "Sheet1", headers: ["Item", "Cost"], rows: [["Pen", "2"], ["", ""]] }).map(u => u.text)).toEqual(["Item: Pen; Cost: 2"]);
    expect(slideUnits(src, [{ title: "Plan", bullets: ["Ship it"], notes: "Say thanks" }]).map(u => u.structure)).toEqual([
      { kind: "slide", slide: 1, part: "title" }, { kind: "slide", slide: 1, part: "bullet" }, { kind: "slide", slide: 1, part: "notes" }]);
    const big = Array.from({ length: 2500 }, (_, i) => `Paragraph ${i}.`).join("\n\n");
    const first = readFormat({ ...src, format: "text", text: big }, { maxUnits: 1000 });
    expect(first.units.length).toBe(1000);
    const last = readFormat({ ...src, format: "text", text: big }, { cursor: 2000, maxUnits: 1000 });
    expect(last.units.length).toBe(500);
    expect(last.cursor).toBeUndefined();
    expect(formatOf("report.HTML")).toBe("html");
    expect(formatOf("main.rs")).toBe("code");
  });
});

describe("Language tools", () => {
  it("finds writing direction and splits mixed text into language runs", () => {
    expect(direction("مرحبا بالعالم")).toBe("rtl");
    expect(direction("שלום עולם")).toBe("rtl");
    expect(direction("hello world")).toBe("ltr");
    expect(direction("hello مرحبا")).toBe("mixed");
    const runs = languageRuns("I said আমি ভাত খাই today");
    expect(runs.map(r => r.script)).toEqual(["Latin", "Bengali", "Latin"]);
  });
  it("identifies transliterated text when it was taught in that script", () => {
    const state = emptyLanguageState();
    const say = (id: string, lang: string, text: string): LanguageObservation => ({ id, kind: "utterance", ref: { source: "t", revision: "1", span: id }, origin: "document", lang, text });
    state.observations.push(say("b1", "bn", "ami bhat khai"), say("b2", "bn", "tumi bhat khao"), say("b3", "bn", "ami jol khai"),
      say("e1", "en", "I eat rice"), say("e2", "en", "you eat rice"), say("e3", "en", "I drink water"));
    const model = new LanguageModel(state);
    expect(model.identify("ami bhat khai").lang).toBe("bn");
    expect(model.identify("you eat rice").lang).toBe("en");
  });
  it("learns word endings from the words it saw and splits words with them", () => {
    const words = ["walk", "walked", "walking", "walks", "talk", "talked", "talking", "talks", "jump", "jumped", "jumping", "jumps", "play", "played", "plays"];
    const affixes = learnAffixes(words);
    expect(affixes.suffixes.map(s => s.affix)).toEqual(expect.arrayContaining(["ed", "s", "ing"]));
    expect(segmentWord("jumping", affixes, new Set(words))).toEqual({ prefix: "", stem: "jump", suffix: "ing" });
  });
  it("finds an idiom whose meaning its words don't carry", () => {
    const words = new Map([["tom", ["p-tom"]], ["sara", ["p-sara"]], ["kicked", ["kick"]], ["bucket", ["bucket"]], ["last", ["last"]], ["year", ["year"]]]);
    const idioms = findIdioms([{ text: "Tom kicked the bucket", concepts: ["p-tom", "die"] }, { text: "Sara kicked the bucket last year", concepts: ["p-sara", "die"] }], words);
    expect(idioms).toEqual([{ phrase: "kicked the bucket", concept: "die", examples: 2 }]);
  });
});

describe("Conversation over V2 knowledge", () => {
  const store = () => { let saved: Snapshot | null = null; return { load: async () => saved && structuredClone(saved), save: async (s: Snapshot) => { saved = structuredClone(s); } }; };
  const lexicon: Lexicon = {
    phrases: [{ kind: "noun", phrase: "capital of", relation: "capital-of" }, { kind: "noun", phrase: "member of", relation: "member" }, { kind: "verb", phrase: "fly", third: "flies", relation: "flies" }],
    names: { "georgia": ["georgia-country", "georgia-state"], "washington": ["washington-dc", "washington-state"] }
  };
  async function mind() {
    const m = new MindBotV2(store());
    await m.open();
    const manifest = JSON.parse(readFileSync(new URL("../education/manifest.json", import.meta.url), "utf8"));
    const pkgs = manifest.packages.map((r: { file: string }) => ({ package: JSON.parse(readFileSync(new URL("../education/" + r.file, import.meta.url), "utf8")) as EducationPackage }));
    const pinned = new Map(manifest.packages.map((r: { id: string; digest: string }) => [r.id, r.digest]));
    await installAll(m, pkgs, p => ({ pinnedDigest: pinned.get(p.id) as string }));
    return m;
  }
  it("answers, follows up, resolves it, and checks each answer", async () => {
    const talk = new Conversation(await mind(), lexicon);
    expect(talk.turn("Hello").intent).toBe("greeting");
    expect(talk.turn("Is Ottawa the capital of Canada?").text).toBe("Yes, Ottawa is the capital of Canada.");
    expect(talk.turn("What about Toronto?").text).toBe("I don't know whether Toronto is the capital of Canada.");
    expect(talk.turn("What is the capital of Japan?").text).toBe("The capital of Japan is Tokyo.");
    expect(talk.turn("Does a penguin fly?").text).toBe("No, Penguin does not fly.");
    expect(talk.turn("What about an eagle?").text).toBe("Yes, Eagle flies.");
    expect(talk.turn("Is it a bird?").text).toBe("Yes, Eagle is a bird.");
  });
  it("asks which one is meant, then answers with the choice", async () => {
    const talk = new Conversation(await mind(), lexicon);
    const ask = talk.turn("Is Washington the capital of United States?");
    expect(ask).toMatchObject({ intent: "clarify", options: ["washington-dc", "washington-state"] });
    expect(talk.turn("Washington Dc").text).toBe("Yes, Washington Dc is the capital of United States.");
  });
  it("does not store what it is told and says when it can't read a turn", async () => {
    const m = await mind();
    const talk = new Conversation(m, lexicon);
    const said = talk.turn("Toronto is the capital of Canada.");
    expect(said).toMatchObject({ intent: "statement", atom: { relation: "capital-of", args: ["toronto", "canada"] } });
    expect(m.query({ relation: "capital-of", args: ["toronto", "canada"] }).state).toBe("unknown");
    expect(talk.turn("Why is the sky blue?").intent).toBe("unknown");
  });
});
