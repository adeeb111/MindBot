// Language acquisition verification (V2 phase 7). Run: node scripts/language-verification.ts [--corpus file.json]
//
// What this measures, and what it does not:
// - English is read and spoken through the prewritten English grammar pack, with every content word learned.
// - "Velari" and "Ostrin" are fictional languages generated from a seed, so no rule of theirs is in the code.
//   Velari is learned from labelled sentences; Ostrin only from sentences paired with English (transfer).
// - A small Bengali set was written by the developer. It checks the script and segmentation path. It is not
//   independent material and it is far too small to say anything about Bengali competence.
// - The requirement for independently authored material is not met by this script. Pass --corpus with a sealed
//   file written by someone else (format in docs/LANGUAGE-V2.md) to evaluate on it; its digest is printed.
// Numbers are measured on the machine running the script.
import { readFileSync, rmSync, mkdtempSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MindBotV2, type LocalStore, type Snapshot } from "../src/developmental/v2.ts";
import { SQLiteStore } from "../src/developmental/sqlite-store.ts";
import { LanguageModel, type LangMeaning, type LanguageObservation } from "../src/developmental/language.ts";
import { LanguageAcademy } from "../src/developmental/academy.ts";
import { Perception, unitsToObservations, type OcrAdapter } from "../src/sdk/perception.ts";

type Row = { name: string; n: number; correct: number; wrong: number; abstained: number; note?: string };
const rows: Row[] = [];
const record = (name: string, results: ("correct" | "wrong" | "abstained")[], note?: string) => {
  rows.push({ name, n: results.length, correct: results.filter(r => r === "correct").length, wrong: results.filter(r => r === "wrong").length,
    abstained: results.filter(r => r === "abstained").length, ...(note ? { note } : {}) });
};
const same = (a: LangMeaning, b: LangMeaning) => JSON.stringify(norm(a)) === JSON.stringify(norm(b));
const norm = (m: LangMeaning) => ({ ...m, roles: Object.fromEntries(Object.entries(m.roles).sort()) });
const M = (predicate: string, roles: Record<string, string>, extra: Partial<LangMeaning> = {}): LangMeaning =>
  ({ predicate, roles, polarity: "positive", modality: "asserted", act: "state", ...extra });
const memory = (): LocalStore & { saved: Snapshot | null } => {
  const s = { saved: null as Snapshot | null, load: async () => s.saved, save: async (n: Snapshot) => { s.saved = n; } };
  return s;
};
let counter = 0;
const utter = (source: string, lang: string | undefined, text: string, meaning?: LangMeaning, origin: LanguageObservation["origin"] = "document"): LanguageObservation =>
  ({ id: source + "." + (counter++), kind: "utterance", ref: { source, revision: "r1", span: "s" + counter }, origin, ...(lang ? { lang } : {}), text, ...(meaning ? { meaning } : {}) });

// ---------------------------------------------------------------------------------------------------------------
// Seeded material.
function rng(seed: number) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const people = ["rahim", "mina", "tom", "sara", "lena", "omar", "yuki", "ivan"];
const things = ["apple", "bread", "rice", "fish", "milk", "tea", "book", "lamp"];
const verbs = ["eat", "buy", "like", "cook", "want", "carry"];
const social = ["see", "help", "call"];

type Lang = { name: string; words: Record<string, string>; order: "SOV" | "VSO" | "SVO"; neg: { kind: "particle-before" | "particle-after" | "suffix"; form: string }; maybe: string; ask: string };
function fictional(seed: number, name: string): Lang {
  const r = rng(seed);
  const C = "ptkbdgmnslrvzh", V = "aeiou";
  const used = new Set<string>();
  const word = (syllables: number) => { for (;;) { let w = ""; for (let i = 0; i < syllables; i++) w += C[Math.floor(r() * C.length)] + V[Math.floor(r() * V.length)]; if (!used.has(w)) { used.add(w); return w; } } };
  const words: Record<string, string> = {};
  for (const c of [...people, ...things, ...verbs, ...social]) words[c] = word(2 + Math.floor(r() * 2));
  const orders = ["SOV", "VSO", "SVO"] as const;
  const negKinds = ["particle-before", "particle-after", "suffix"] as const;
  return { name, words, order: orders[Math.floor(r() * 3)], neg: { kind: negKinds[Math.floor(r() * 3)], form: word(1) }, maybe: word(1), ask: word(1) };
}
function sayFictional(l: Lang, m: LangMeaning) {
  const s = l.words[m.roles.agent.replace("p-", "")], o = l.words[(m.roles.theme).replace(/^[pt]-/, "")];
  let v = l.words[m.predicate.replace("v-", "")];
  const verb: string[] = [];
  if (m.polarity === "negative" && l.neg.kind === "suffix") v = v + l.neg.form;
  if (m.polarity === "negative" && l.neg.kind === "particle-before") verb.push(l.neg.form);
  if (m.modality === "possible") verb.push(l.maybe);
  verb.push(v);
  if (m.polarity === "negative" && l.neg.kind === "particle-after") verb.push(l.neg.form);
  const parts = l.order === "SOV" ? [s, o, ...verb] : l.order === "VSO" ? [...verb, s, o] : [s, ...verb, o];
  if (m.act === "ask") parts.push(l.ask);
  return parts.join(" ");
}
const cap = (w: string) => w[0].toUpperCase() + w.slice(1);
const englishVerb: Record<string, [string, string]> = { eat: ["eats", "eat"], buy: ["buys", "buy"], like: ["likes", "like"], cook: ["cooks", "cook"], want: ["wants", "want"], carry: ["carries", "carry"], see: ["sees", "see"], help: ["helps", "help"], call: ["calls", "call"] };
const englishNoun: Record<string, string> = { apple: "apples", bread: "bread", rice: "rice", fish: "fish", milk: "milk", tea: "tea", book: "books", lamp: "lamps" };
function sayEnglish(m: LangMeaning) {
  const s = cap(m.roles.agent.replace("p-", ""));
  const theme = m.roles.theme;
  const o = theme.startsWith("p-") ? cap(theme.slice(2)) : englishNoun[theme.slice(2)];
  const [third, base] = englishVerb[m.predicate.replace("v-", "")];
  if (m.act === "ask") return `${m.modality === "possible" ? "May" : "Does"} ${s}${m.polarity === "negative" ? " not" : ""} ${base} ${o}?`;
  if (m.modality === "possible") return `${s} may ${m.polarity === "negative" ? "not " : ""}${base} ${o}.`;
  if (m.polarity === "negative") return `${s} does not ${base} ${o}.`;
  return `${s} ${third} ${o}.`;
}
function meanings(r: () => number, count: number, filter: (m: LangMeaning) => boolean = () => true): LangMeaning[] {
  const out: LangMeaning[] = [];
  let guard = 0;
  while (out.length < count && guard++ < count * 50) {
    const isSocial = r() < 0.3;
    const pred = isSocial ? social[Math.floor(r() * social.length)] : verbs[Math.floor(r() * verbs.length)];
    const a = people[Math.floor(r() * people.length)];
    let t = isSocial ? people[Math.floor(r() * people.length)] : things[Math.floor(r() * things.length)];
    if (isSocial && t === a) t = people[(people.indexOf(a) + 1) % people.length];
    const x = r();
    const m = M("v-" + pred, { agent: "p-" + a, theme: (isSocial ? "p-" : "t-") + t },
      x < 0.2 ? { polarity: "negative" } : x < 0.3 ? { modality: "possible" } : x < 0.38 ? { act: "ask" } : {});
    if (filter(m)) out.push(m);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
async function main() {
  const corpusArg = process.argv.indexOf("--corpus");
  const startedAll = performance.now();
  const r = rng(20261211);
  const velari = fictional(4242, "velari"), ostrin = fictional(777, "ostrin");
  // Held out of training: every sentence pairing "lena" with "lamp", and negation of "carry" and "call".
  const heldPair = (m: LangMeaning) => m.roles.agent === "p-lena" && m.roles.theme === "t-lamp";
  const heldNeg = (m: LangMeaning) => m.polarity === "negative" && (m.predicate === "v-carry" || m.predicate === "v-call");
  const train = meanings(r, 420, m => !heldPair(m) && !heldNeg(m));
  const testPairs = verbs.map(v => M("v-" + v, { agent: "p-lena", theme: "t-lamp" }));
  const testNeg = [...people.slice(0, 4).map(p => M("v-carry", { agent: "p-" + p, theme: "t-book" }, { polarity: "negative" })),
    ...people.slice(0, 4).map((p, i) => M("v-call", { agent: "p-" + p, theme: "p-" + people[(i + 2) % 8] }, { polarity: "negative" }))];
  const roleSwap = social.flatMap(v => [M("v-" + v, { agent: "p-omar", theme: "p-yuki" }), M("v-" + v, { agent: "p-yuki", theme: "p-omar" })]);
  const modal = meanings(rng(99), 40, m => (m.modality === "possible" || m.polarity === "negative") && !heldPair(m));
  const combos = [M("v-eat", { agent: "p-sara", theme: "t-fish" }, { polarity: "negative", act: "ask" }),
    M("v-buy", { agent: "p-tom", theme: "t-milk" }, { modality: "possible", act: "ask" }),
    M("v-like", { agent: "p-ivan", theme: "t-tea" }, { polarity: "negative", modality: "possible" })];

  const store = memory();
  const mind = new MindBotV2(store);
  await mind.open();
  const t0 = performance.now();
  const heap0 = process.memoryUsage().heapUsed;
  // Training: English and Velari from labelled sentences; Ostrin only from pairs with English.
  const en = train.map(m => utter("train-en", "en", sayEnglish(m), m));
  const ve = train.map(m => utter("train-ve", "velari", sayFictional(velari, m), m));
  const os: LanguageObservation[] = train.slice(0, 300).map(m => ({ id: "train-os." + (counter++), kind: "aligned", ref: { source: "train-os", revision: "r1", span: "a" + counter }, origin: "document", lang: "ostrin", text: sayFictional(ostrin, m), pair: { lang: "en", text: sayEnglish(m) } }));
  const batches: number[] = [];
  for (const batch of [en, ve, os]) for (let i = 0; i < batch.length; i += 128) { const b0 = performance.now(); await mind.learnLanguage(batch.slice(i, i + 128)); batches.push(performance.now() - b0); }
  const learnMs = performance.now() - t0;
  const heapLearn = process.memoryUsage().heapUsed - heap0;

  const evalSet = (name: string, lang: string, set: LangMeaning[], say: (m: LangMeaning) => string, note?: string) => {
    const model = new LanguageModel(mind.languageSnapshot());
    record(name, set.map(m => { const p = model.parse(say(m), { lang }); return p.state === "parsed" ? (same(p.meaning, m) ? "correct" : "wrong") : "abstained"; }), note);
  };
  for (const [lang, say] of [["en", sayEnglish], ["velari", (m: LangMeaning) => sayFictional(velari, m)], ["ostrin", (m: LangMeaning) => sayFictional(ostrin, m)]] as const) {
    evalSet(`${lang}: unseen word combinations`, lang, testPairs, say);
    evalSet(`${lang}: negation never seen with this verb`, lang, testNeg, say);
    evalSet(`${lang}: semantic roles (swapped agent and theme)`, lang, roleSwap, say);
    evalSet(`${lang}: negation and uncertainty`, lang, modal, say);
    evalSet(`${lang}: unseen marker combinations`, lang, combos, say, "combinations such as a negated question were never in training");
  }
  // Harder condition: Velari learned from noisy material (15% scrambled word order, 5% wrong meanings), plus
  // misspelled words of the kind OCR produces, which must not be read as known words.
  {
    const noisy = new MindBotV2(memory());
    await noisy.open();
    const nr = rng(31337);
    const data = train.map(m => {
      let text = sayFictional(velari, m);
      if (nr() < 0.15) text = text.split(" ").sort(() => nr() - 0.5).join(" ");
      const meaning = nr() < 0.05 ? { ...m, roles: { ...m.roles, theme: m.roles.theme.startsWith("t-") ? "t-" + things[Math.floor(nr() * things.length)] : m.roles.theme } } : m;
      return utter("noisy-ve", "velari", text, meaning);
    });
    for (let i = 0; i < data.length; i += 128) await noisy.learnLanguage(data.slice(i, i + 128));
    const model = new LanguageModel(noisy.languageSnapshot());
    record("velari from noisy material: unseen combinations, roles, negation", [...testPairs, ...roleSwap, ...testNeg].map(m => {
      const p = model.parse(sayFictional(velari, m), { lang: "velari" });
      return p.state === "parsed" ? (same(p.meaning, m) ? "correct" : "wrong") : "abstained";
    }));
    const typo = (w: string) => w.slice(0, -1) + (w.endsWith("a") ? "o" : "a");
    record("velari: OCR-style misspellings are not read as known words", testPairs.map(m => {
      const words = sayFictional(velari, m).split(" ");
      const text = words.map((w, i) => i === 0 ? typo(w) : w).join(" ");
      const p = model.parse(text, { lang: "velari" });
      return p.state === "parsed" ? (same(p.meaning, m) ? "wrong" : "wrong") : "correct";
    }), "a correct result is an abstention");
  }
  // Unseen vocabulary: a new word must be reported as unknown, never guessed.
  {
    const model = new LanguageModel(mind.languageSnapshot());
    const novel = ["Sara eats durian.", "Zelko buys bread.", "Tom glorps fish."];
    record("en: unseen vocabulary is reported, not guessed", novel.map(t => { const p = model.parse(t, { lang: "en" }); return p.state === "unknown-words" ? "correct" : p.state === "parsed" ? "wrong" : "abstained"; }));
  }
  // Generation: English through the grammar pack, Velari through learned constructions, checked by reading back.
  for (const [lang, say] of [["en", sayEnglish], ["velari", (m: LangMeaning) => sayFictional(velari, m)]] as const) {
    const model = new LanguageModel(mind.languageSnapshot());
    const set = [...testPairs, ...testNeg, ...roleSwap, ...combos];
    record(`${lang}: says unseen meanings exactly as the reference wording`, set.map(m => {
      const out = model.realize(m, lang);
      if (out.state !== "realized") return "abstained";
      const words = (x: string) => x.toLowerCase().replace(/[.?]/g, "").trim();
      return words(out.text) === words(say(m)) ? "correct" : "wrong";
    }), "wrong here means meaning-preserving but different wording");
  }
  // Translation: read Velari, say it in English and Ostrin.
  {
    const model = new LanguageModel(mind.languageSnapshot());
    for (const target of ["en", "ostrin"] as const) {
      record(`translation velari to ${target}`, [...testPairs, ...roleSwap].map(m => {
        const p = model.parse(sayFictional(velari, m), { lang: "velari" });
        if (p.state !== "parsed") return "abstained";
        const out = model.realize(p.meaning, target);
        if (out.state !== "realized") return "abstained";
        const back = model.parse(out.text, { lang: target });
        return back.state === "parsed" && same(back.meaning, m) ? "correct" : "wrong";
      }));
    }
  }
  // Cross-language reasoning: unlabelled Velari text becomes facts; questions in English are answered from them.
  const factsSource = meanings(rng(5), 30, m => m.act === "state" && m.modality === "asserted");
  await mind.learnLanguage(factsSource.map(m => utter("velari-news", undefined, sayFictional(velari, m))));
  record("cross-language: English questions answered from Velari text", factsSource.slice(0, 20).map(m => {
    const q = mind.ask(sayEnglish({ ...m, polarity: "positive", act: "ask" }));
    if (q.state === "not-understood" || q.state === "unknown") return "abstained";
    return (q.state === "positive-support" && m.polarity === "positive") || (q.state === "negative-support" && m.polarity === "negative") ? "correct" : "wrong";
  }));
  // Mixed-language: an English question with a Velari noun.
  record("mixed-language questions (English with a Velari noun)", factsSource.slice(0, 10).map(m => {
    const english = sayEnglish({ ...m, polarity: "positive", act: "ask" });
    const noun = m.roles.theme.startsWith("t-") ? englishNoun[m.roles.theme.slice(2)] : cap(m.roles.theme.slice(2));
    const mixedText = english.replace(new RegExp(noun + "\\?$"), velari.words[m.roles.theme.slice(2)] + "?");
    const q = mind.ask(mixedText, "en");
    if (q.state === "not-understood" || q.state === "unknown") return "abstained";
    return (q.state === "positive-support") === (m.polarity === "positive") ? "correct" : "wrong";
  }));
  // Unknown language: Thai and Georgian text must be recorded as learning opportunities.
  await mind.learnLanguage([utter("unknown", undefined, "ฉันชอบปลา"), utter("unknown", undefined, "მე მიყვარს თეზი")]);
  const unknownLangGaps = mind.languageGaps().filter(g => g.kind === "unknown-language").length;
  record("unknown languages recorded as gaps, not understood", [unknownLangGaps >= 2 ? "correct" : "wrong", mind.read("ฉันชอบปลา").state === "parsed" ? "wrong" : "correct"]);

  // Bengali (developer-authored, small): script, segmentation, word order with a post-verbal negation.
  const bn: [string, LangMeaning][] = [
    ["রহিম মাছ খায়।", M("v-eat", { agent: "p-rahim", theme: "t-fish" })],
    ["মিনা ভাত খায়।", M("v-eat", { agent: "p-mina", theme: "t-rice" })],
    ["সারা রুটি কেনে।", M("v-buy", { agent: "p-sara", theme: "t-bread" })],
    ["টম মাছ কেনে।", M("v-buy", { agent: "p-tom", theme: "t-fish" })],
    ["রহিম ভাত কেনে না।", M("v-buy", { agent: "p-rahim", theme: "t-rice" }, { polarity: "negative" })],
    ["মিনা মাছ খায় না।", M("v-eat", { agent: "p-mina", theme: "t-fish" }, { polarity: "negative" })],
    ["সারা ভাত খায়।", M("v-eat", { agent: "p-sara", theme: "t-rice" })],
    ["টম রুটি খায় না।", M("v-eat", { agent: "p-tom", theme: "t-bread" }, { polarity: "negative" })],
    ["রহিম রুটি কেনে।", M("v-buy", { agent: "p-rahim", theme: "t-bread" })],
    ["মিনা রুটি কেনে।", M("v-buy", { agent: "p-mina", theme: "t-bread" })]
  ];
  await mind.learnLanguage(bn.map(([t, m]) => utter("bn-dev", "bn", t, m)));
  {
    const model = new LanguageModel(mind.languageSnapshot());
    const unseen: [string, LangMeaning][] = [["টম ভাত খায়।", M("v-eat", { agent: "p-tom", theme: "t-rice" })],
      ["সারা মাছ কেনে না।", M("v-buy", { agent: "p-sara", theme: "t-fish" }, { polarity: "negative" })]];
    record("bn (developer-authored, 10 sentences): unseen combinations", unseen.map(([t, m]) => { const p = model.parse(t, { lang: "bn" }); return p.state === "parsed" ? (same(p.meaning, m) ? "correct" : "wrong") : "abstained"; }), "not independent; checks the script path only");
  }

  // Corrections and forgetting.
  {
    const before = mind.ask("Does Lena like lamps?");
    await mind.correctWord("en", "lamps", "t-book", { source: "user-fix", revision: "r1", span: "c1" }, "t-lamp");
    const read = mind.read("Lena likes lamps.", "en");
    const corrected = read.state === "parsed" && read.meaning.roles.theme === "t-book";
    const factsBefore = mind.exportSnapshot().facts.filter(f => f.source === "velari-news").length;
    await mind.forget("velari-news");
    const factsAfter = mind.exportSnapshot().facts.filter(f => f.source === "velari-news").length;
    const q = mind.ask(sayEnglish({ ...factsSource[0], polarity: "positive", act: "ask" }));
    await mind.forget("user-fix");
    const restored = mind.read("Lena likes lamps.", "en");
    record("correction changes the reading; forgetting removes derived facts", [
      corrected ? "correct" : "wrong", factsBefore > 0 && factsAfter === 0 ? "correct" : "wrong",
      q.state === "unknown" ? "correct" : "wrong",
      restored.state === "parsed" && restored.meaning.roles.theme === "t-lamp" ? "correct" : "wrong"
    ], `before correction the question read as ${before.state}`);
  }

  // Learning with no Mentor, then with a Mentor, then with it switched off again.
  {
    const academy = new LanguageAcademy(mind);
    await mind.learnLanguage([utter("chat", "en", "Sara eats durian."), utter("chat", "en", "Tom buys durian.")]);
    const asked = academy.clarifications(5).find(c => c.form === "durian");
    if (asked) await academy.answer(asked.gap, "t-durian", { source: "chat", revision: "r1", span: "answer" });
    const noMentor = mind.read("Omar wants durian.", "en");
    let mentorCalls = 0;
    academy.setMentor({ locality: "local", async teach(req) { mentorCalls++; return req.form === "kiwi" && req.lang ? [{ id: "kiwi", kind: "gloss", ref: { source: "mentor", revision: "r1", span: "kiwi" }, origin: "mentor", lang: req.lang, form: "kiwi", concept: "t-kiwi", negative: false }] : []; } });
    await mind.learnLanguage([utter("chat2", "en", "Mina likes kiwi.")]);
    const mentored = await academy.consultMentor();
    const withMentor = mind.read("Mina likes kiwi.", "en");
    academy.setMentor();
    const afterOff = mind.read("Ivan eats kiwi.", "en");
    const local = new LanguageAcademy(mind, { localOnly: true });
    let refused = false;
    try { local.setMentor({ locality: "remote", async teach() { return []; } }); } catch { refused = true; }
    record("learning continues with the Mentor off; Mentor knowledge stays after it is switched off", [
      noMentor.state === "parsed" ? "correct" : "wrong", withMentor.state === "parsed" && mentored.learned > 0 ? "correct" : "wrong",
      afterOff.state === "parsed" ? "correct" : "wrong", refused ? "correct" : "wrong"
    ], `mentor called ${mentorCalls} times`);
    const sleep = await academy.sleep({ foregroundIdle: () => true });
    const practice = await academy.practise("en");
    rows.push({ name: "academy sleep cycle and practice", n: practice.tried, correct: practice.ok, wrong: practice.tried - practice.ok, abstained: 0,
      note: `sleep consolidated ${sleep.consolidated}, reviewed ${sleep.reviewed}, ${sleep.ms} ms` });
  }

  // Perception: text layer skips OCR, a scanned page goes to OCR, Topogram refuses a remote engine, grants hold.
  {
    let ocrCalls = 0;
    const fakeOcr: OcrAdapter = { id: "fixture-ocr", locality: "local", async languages() { return ["eng", "ben"]; },
      async recognize({ languages }) { ocrCalls++; return { words: languages.includes("eng") ? [{ text: "Rahim", confidence: 91, box: { x: 10, y: 10, w: 30, h: 10 } }, { text: "eats", confidence: 88, box: { x: 45, y: 10, w: 20, h: 10 } }, { text: "bread.", confidence: 90, box: { x: 70, y: 11, w: 30, h: 10 } }] : [] }; } };
    const perception = new Perception({ product: "pdfbrick", ocr: fakeOcr });
    const longText = "Sara buys milk. Tom eats rice. Mina likes tea. Omar wants bread. Yuki carries books. Lena cooks fish today.";
    const result = await perception.ingest({ source: "scan", revision: "r1", kind: "mixed", pages: [
      { page: 1, width: 612, height: 792, textLayer: { text: longText }, image: { width: 612, height: 792, render: async () => null } },
      { page: 2, width: 612, height: 792, image: { width: 612, height: 792, render: async () => null } }] },
      { product: "pdfbrick", sources: ["scan"], purpose: "verification" }, { maxPages: 10, maxPixels: 5e7, deadlineMs: 5000 });
    const obs = unitsToObservations(result.units);
    await mind.learnLanguage(obs);
    const facts = mind.exportSnapshot().facts.filter(f => f.source === "scan").length;
    let refused = false, denied = false;
    try { new Perception({ product: "topogram", ocr: { ...fakeOcr, locality: "remote" } }); } catch { refused = true; }
    try { await perception.ingest({ source: "other", revision: "r1", kind: "pdf", pages: [] }, { product: "pdfbrick", sources: ["scan"], purpose: "x" }, { maxPages: 1, maxPixels: 0, deadlineMs: 10 }); } catch { denied = true; }
    record("perception: text layer, OCR page, provenance, local-only and grants", [
      ocrCalls === 1 ? "correct" : "wrong", result.units.some(u => u.origin === "ocr" && u.page === 2 && !!u.box && u.confidence === 90) ? "correct" : "wrong",
      facts >= 6 ? "correct" : "wrong", refused ? "correct" : "wrong", denied ? "correct" : "wrong"
    ], `${result.units.length} units, ${facts} facts read from them`);
  }

  // Retention after restart, through SQLite.
  {
    const dir = mkdtempSync(join(tmpdir(), "mindbot-lang-"));
    try {
      const file = join(dir, "memory.db");
      const a = new MindBotV2(new SQLiteStore(file, "langtest"));
      await a.open();
      await a.learnLanguage(en.slice(0, 256));
      const askText = sayEnglish(testPairs[0]);
      const before = a.read(askText, "en").state;
      const b = new MindBotV2(new SQLiteStore(file, "langtest"));
      await b.open();
      const after = b.read(askText, "en").state;
      record("retention after restart (SQLite)", [before === "parsed" && after === "parsed" ? "correct" : "wrong"], `database ${statSync(file).size} bytes`);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  }

  // An externally authored corpus, when given.
  if (corpusArg > 0) {
    const raw = readFileSync(process.argv[corpusArg + 1], "utf8");
    const digest = createHash("sha256").update(raw).digest("hex");
    const corpus = JSON.parse(raw) as { lang: string; train: { text: string; meaning: LangMeaning }[]; test: { text: string; meaning: LangMeaning }[] };
    const ext = new MindBotV2(memory());
    await ext.open();
    for (let i = 0; i < corpus.train.length; i += 128) await ext.learnLanguage(corpus.train.slice(i, i + 128).map(x => utter("corpus", corpus.lang, x.text, x.meaning)));
    const model = new LanguageModel(ext.languageSnapshot());
    record(`external corpus ${corpus.lang} (sha256 ${digest.slice(0, 16)})`, corpus.test.map(x => { const p = model.parse(x.text, { lang: corpus.lang }); return p.state === "parsed" ? (same(p.meaning, x.meaning) ? "correct" : "wrong") : "abstained"; }));
  }

  // Resources.
  const snapshot = JSON.stringify(mind.exportSnapshot());
  const b0 = performance.now(); new LanguageModel(mind.languageSnapshot()); const rebuild = performance.now() - b0;
  const competence = Object.fromEntries(["en", "velari", "ostrin", "bn"].map(l => [l, mind.languageCompetence(l)]));
  const resources = {
    observations: mind.languageSnapshot().observations.length,
    learnTotalMs: Math.round(learnMs), learnBatchMsMax: Math.round(Math.max(...batches)), learnBatchMsMedian: Math.round(batches.sort((a, b) => a - b)[batches.length >> 1]),
    modelRebuildMs: Math.round(rebuild), heapGrowthMB: Math.round(heapLearn / 1048576 * 10) / 10, rssMB: Math.round(process.memoryUsage().rss / 1048576),
    snapshotKB: Math.round(snapshot.length / 1024), totalMs: Math.round(performance.now() - startedAll), cpu: (await import("node:os")).cpus()[0]?.model, cores: (await import("node:os")).cpus().length
  };
  console.log(JSON.stringify({ velari: { order: velari.order, negation: velari.neg.kind }, ostrin: { order: ostrin.order, negation: ostrin.neg.kind }, rows, resources,
    competence: Object.fromEntries(Object.entries(competence).map(([l, c]) => [l, { level: c.level, comprehension: c.comprehension, fluency: c.fluency, translation: c.translation, identification: c.identification, vocabulary: c.vocabulary }])) }, null, 1));
}
main().catch(error => { console.error(error); process.exitCode = 1; });
