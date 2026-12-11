/* Measures MindBot V2 on this machine: time, memory and per-call latency for the common jobs, the ten grammar packs
   and the general-knowledge answer in Ask.
   Run: npm run benchmark   (to imitate a small laptop: taskset -c 0,1 node --max-old-space-size=1024 scripts/benchmark.ts) */
import { readFileSync } from "node:fs";
import { availableParallelism, cpus, totalmem } from "node:os";
import { MindBot, type EducationPackage } from "../src/sdk/mind.ts";
import type { LanguageObservation } from "../src/developmental/language.ts";
import { PACKS, generate, readClause, type Clause, type NounPhrase } from "../src/developmental/grammar.ts";
import { tokenize } from "../src/developmental/script.ts";

const now = () => performance.now();
const mb = (n: number) => Math.round(n / 1048576);
const pct = (xs: number[], p: number) => { const s = [...xs].sort((a, b) => a - b); return +s[Math.min(s.length - 1, Math.floor(p * s.length))].toFixed(3); };
const rows: Record<string, unknown> = {};
globalThis.gc?.();
const startHeap = process.memoryUsage().heapUsed;
const cpu0 = process.cpuUsage();

let t = now();
const mind = await MindBot.open(MindBot.memoryStore());
const manifest = JSON.parse(readFileSync(new URL("../education/manifest.json", import.meta.url), "utf8"));
const pkgs = manifest.packages.map((r: { file: string }) => ({ package: JSON.parse(readFileSync(new URL("../education/" + r.file, import.meta.url), "utf8")) as EducationPackage }));
const pinned = new Map<string, string>(manifest.packages.map((r: { id: string; digest: string }) => [r.id, r.digest]));
await MindBot.packages.installAll(mind, pkgs, p => ({ pinnedDigest: pinned.get(p.id)! }));
rows.installFoundations = { packages: pkgs.length, ms: +(now() - t).toFixed(1), facts: mind.exportSnapshot().facts.length,
  lessons: pkgs.reduce((n: number, p: { package: EducationPackage }) => n + (p.package.language?.length ?? 0), 0),
  installed: MindBot.packages.installed(mind).map(p => p.id).sort() };
/* The English lessons alone, on a fresh mind (Ask leaves this package out). */
{
  const fresh = await MindBot.open(MindBot.memoryStore());
  const english = pkgs.find((p: { package: EducationPackage }) => p.package.id === "foundations-english");
  t = now();
  if (english) await MindBot.packages.install(fresh, english, { pinnedDigest: pinned.get("foundations-english")! });
  rows.installEnglishLessonsAlone = english ? { lessons: english.package.language?.length ?? 0, ms: +(now() - t).toFixed(1) } : { missing: true };
}

const facts = mind.exportSnapshot().facts.map(f => f.atom);
const lat: number[] = [];
for (let i = 0; i < 2000; i++) { const a = facts[i % facts.length]; const s = now(); mind.query(a); lat.push(now() - s); }
rows.query = { calls: lat.length, p50ms: pct(lat, 0.5), p95ms: pct(lat, 0.95), maxms: pct(lat, 1) };

const talk = new MindBot.conversation.Conversation(mind, { phrases: [{ kind: "noun", phrase: "capital of", relation: "capital-of" }], names: {} });
const tl: number[] = [];
for (let i = 0; i < 300; i++) { const s = now(); talk.turn(i % 2 ? "Is Ottawa the capital of Canada?" : "What about Tokyo?"); tl.push(now() - s); }
rows.conversationTurn = { calls: tl.length, p50ms: pct(tl, 0.5), p95ms: pct(tl, 0.95) };

const people = ["Tom", "Sara", "Mina", "Rahim", "Lee", "Ana"], foods = ["rice", "bread", "fish", "milk", "tea", "soup"];
const obs: LanguageObservation[] = [];
let n = 0;
for (const p of people) for (const f of foods) for (const [verb, v] of [["eats", "v-eat"], ["buys", "v-buy"], ["wants", "v-want"]] as const) {
  obs.push({ id: "o" + n, kind: "utterance", ref: { source: "lessons", revision: "1", span: "s" + n++ }, origin: "document", lang: "en", text: `${p} ${verb} ${f}.`,
    meaning: { predicate: v, roles: { agent: "p-" + p.toLowerCase(), theme: "t-" + f }, polarity: "positive", modality: "asserted", act: "state" } });
}
t = now();
await mind.learnLanguage(obs);
rows.learnLanguage = { observations: obs.length, ms: +(now() - t).toFixed(1) };
t = now();
const night = await MindBot.study.sleep(mind);
rows.sleep = { ms: +(now() - t).toFixed(1), steps: night.steps, lexemesAdded: night.benefit.lexemes };

const doc = Array.from({ length: 5000 }, (_, i) => `<h2>Part ${i}</h2><p>Item ${i} is a part of the system.</p>`).join("");
t = now();
const units = MindBot.perception.readFormat({ source: "big", revision: "1", format: "html", text: doc }, { maxUnits: 20000 }).units;
rows.readHtml = { bytes: doc.length, units: units.length, ms: +(now() - t).toFixed(1) };

const lib = new MindBot.scholar.Library();
t = now();
for (let i = 0; i < 50; i++) lib.add({ id: "d" + i, revision: "1", text: Array.from({ length: 200 }, (_, j) => `Thing ${j} is a kind of item. Widgets are tools.`).join(" ") });
rows.scholar = { documents: 50, sentences: 50 * 400, ms: +(now() - t).toFixed(1), findings: lib.findings().length };

t = now();
const compiled = MindBot.compiler.compile(facts.map(atom => ({ atom })), { maxWork: 200000 });
rows.compileRules = { facts: facts.length, rules: compiled.length, ms: +(now() - t).toFixed(1) };

/* The grammar packs: generate and readClause in each language, over 24 clause shapes (polarity, tense, act and
   modality) built from words in that pack's own tests. A shape a pack cannot say counts as refused, not timed. */
{
  const nfc = (w: string) => w.normalize("NFC");
  const name = (w: string): NounPhrase => ({ word: nfc(w), kind: "name", number: "sg" });
  const noun = (w: string): NounPhrase => ({ word: nfc(w), kind: "noun", number: "sg" });
  const words: Record<string, [string, string, string]> = {
    en: ["Tom", "eat", "apple"], es: ["Sara", "comer", "manzana"], hi: ["राम", "खाना", "सेब"], fr: ["Jean", "acheter", "pomme"],
    pt: ["João", "comprar", "maçã"], ru: ["Маша", "читать", "книга"], ar: ["محمد", "كتب", "الرسالة"], bn: ["রাম", "খা", "ভাত"],
    ur: ["احمد", "کھانا", "سیب"], zh: ["小明", "吃", "米饭"] };
  const out: Record<string, unknown> = {};
  const allGen: number[] = [], allRead: number[] = [];
  for (const lang of Object.keys(PACKS)) {
    const w = words[lang];
    if (!w) { out[lang] = { missing: "no benchmark words for this pack" }; continue; }
    const clauses: Clause[] = [];
    for (const polarity of ["positive", "negative"] as const) for (const tense of ["present", "past", "future"] as const)
      for (const act of ["state", "ask"] as const) for (const modality of ["asserted", "possible"] as const)
        clauses.push({ predicate: { lemma: nfc(w[1]), kind: "verb" }, args: { agent: name(w[0]), theme: noun(w[2]) }, polarity, modality, act, tense });
    const gen: number[] = [], read: number[] = [];
    let refused = 0, readBack = 0;
    for (let round = 0; round < 20; round++) for (const c of clauses) {
      let s = now();
      const g = generate(PACKS[lang], c);
      const dt = now() - s;
      if ("error" in g) { if (round === 0) refused++; continue; }
      gen.push(dt);
      const keys = tokenize(g.sentence).map(k => k.key);
      s = now();
      const shape = readClause(PACKS[lang], keys, /[?؟？]$/u.test(g.sentence));
      read.push(now() - s);
      if (round === 0 && shape?.predicate && shape.polarity === c.polarity && shape.act === c.act) readBack++;
    }
    allGen.push(...gen); allRead.push(...read);
    out[lang] = { shapes: clauses.length, refused, readBackSame: readBack, generateP50ms: gen.length ? pct(gen, 0.5) : null, generateP95ms: gen.length ? pct(gen, 0.95) : null,
      readP50ms: read.length ? pct(read, 0.5) : null, readP95ms: read.length ? pct(read, 0.95) : null };
  }
  rows.grammarPacks = { packs: Object.keys(PACKS).length, generateP95ms: pct(allGen, 0.95), readP95ms: pct(allRead, 0.95), perPack: out };
}

/* General knowledge in Ask (src/general.ts): the first question builds the general mind (loads and installs the
   seven fact packages), later ones only read it. askGeneral returns null when it has no answer, and also when the
   packages could not be loaded; the benchmark says which, and does not time a failure as if it were an answer. */
{
  const general = await import("../src/general.ts");
  general.dropGeneral();
  t = now();
  const first = await general.askGeneral("What is the capital of France?");
  const firstMs = +(now() - t).toFixed(1);
  if (!first) rows.askGeneral = { state: "null", firstQuestionMs: firstMs,
    note: "askGeneral returned null for a question the packages answer, so the general mind did not load here; nothing else timed" };
  else {
    const questions = ["What is the capital of Japan?", "How many days are in April?", "What does CPU stand for?", "Is 9 a prime number?",
      "What is the chemical symbol for gold?", "How many sides does a hexagon have?", "What is the opposite of hot?", "What month comes after May?",
      "What is a baby cat called?", "What port does HTTPS use?"];
    const steady: number[] = [];
    let nulls = 0;
    for (let i = 0; i < 300; i++) { const s = now(); const a = await general.askGeneral(questions[i % questions.length]); steady.push(now() - s); if (!a) nulls++; }
    rows.askGeneral = { state: "answered", firstQuestionMs: firstMs, firstAnswer: first.text, calls: steady.length, nulls,
      p50ms: pct(steady, 0.5), p95ms: pct(steady, 0.95), maxms: pct(steady, 1) };
  }
}

const cpu = process.cpuUsage(cpu0);
globalThis.gc?.();
rows.totals = { heapGrowthMB: mb(process.memoryUsage().heapUsed - startHeap), rssMB: mb(process.memoryUsage().rss), cpuUserMs: Math.round(cpu.user / 1000), cpuSystemMs: Math.round(cpu.system / 1000) };
rows.machine = { node: process.version, cores: availableParallelism(), cpu: cpus()[0]?.model, memoryMB: mb(totalmem()), heapLimitMB: mb((await import("node:v8")).getHeapStatistics().heap_size_limit) };
console.log(JSON.stringify(rows, null, 1));
