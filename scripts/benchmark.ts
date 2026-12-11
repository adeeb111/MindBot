/* Measures MindBot V2 on this machine: time, memory and per-call latency for the common jobs.
   Run: node scripts/benchmark.ts   (to imitate a small laptop: taskset -c 0,1 node --max-old-space-size=1024 scripts/benchmark.ts) */
import { readFileSync } from "node:fs";
import { availableParallelism, cpus, totalmem } from "node:os";
import { MindBot, type EducationPackage } from "../src/sdk/mind.ts";
import type { LanguageObservation } from "../src/developmental/language.ts";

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
rows.installFoundations = { ms: +(now() - t).toFixed(1), facts: mind.exportSnapshot().facts.length };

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

const cpu = process.cpuUsage(cpu0);
globalThis.gc?.();
rows.totals = { heapGrowthMB: mb(process.memoryUsage().heapUsed - startHeap), rssMB: mb(process.memoryUsage().rss), cpuUserMs: Math.round(cpu.user / 1000), cpuSystemMs: Math.round(cpu.system / 1000) };
rows.machine = { node: process.version, cores: availableParallelism(), cpu: cpus()[0]?.model, memoryMB: mb(totalmem()), heapLimitMB: mb((await import("node:v8")).getHeapStatistics().heap_size_limit) };
console.log(JSON.stringify(rows, null, 1));
