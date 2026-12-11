/* Review by people (src/developmental/review.ts).
     npm run review:export [-- --out review-queue.json --per-package 64 --per-pack 24]
       writes the items a person can check: English lessons and grammar-pack forms and sentences (native speakers),
       education facts (subject experts), each with what it is meant to say and a digest of what was shown.
     npm run review:import -- verdicts.json [--queue review-queue.json] [--reviews education/reviews.json]
       checks a reviewer's signed verdicts against the queue and adds the good ones to education/reviews.json.
       Malformed, unsigned, stale or future-dated verdicts are refused and listed; the file is left unchanged when
       none is good. */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { PACKS, generate } from "../src/developmental/grammar.ts";
import type { EducationPackage } from "../src/developmental/package.ts";
import { checkVerdicts, emptyReviews, grammarItems, mergeReviews, packageItems, reviewQueue, REVIEWS_FORMAT, type ReviewFile, type ReviewQueue } from "../src/developmental/review.ts";

const root = new URL("../", import.meta.url);
const args = process.argv.slice(2);
const opt = (name: string, fallback: string) => { const i = args.indexOf("--" + name); return i >= 0 && args[i + 1] ? args[i + 1] : fallback; };
const today = new Date().toISOString().slice(0, 10);

function packages(): EducationPackage[] {
  const manifest = JSON.parse(readFileSync(new URL("education/manifest.json", root), "utf8")) as { packages: { file: string }[] };
  return manifest.packages.map(r => JSON.parse(readFileSync(new URL("education/" + r.file, root), "utf8")) as EducationPackage);
}
function sentence(lang: string, verb: string, tense: string, negative: boolean): string | null {
  const g = generate(PACKS[lang], { predicate: { lemma: verb, kind: "verb" }, args: { agent: { word: "self", kind: "pronoun", number: "sg", pronoun: "self" } },
    polarity: negative ? "negative" : "positive", modality: "asserted", act: "state", tense } as Parameters<typeof generate>[1]);
  return "error" in g ? null : g.sentence;
}
function queue(): ReviewQueue {
  const perPackage = Number(opt("per-package", "Infinity")), perPack = Number(opt("per-pack", "24"));
  return reviewQueue([...packageItems(packages(), perPackage), ...grammarItems(PACKS, sentence, perPack)], today);
}

const [command, file] = args;
if (command === "export") {
  const out = opt("out", "review-queue.json"), q = queue();
  writeFileSync(out, JSON.stringify(q, null, 1) + "\n");
  const by = (k: string) => q.items.filter(i => i.role === k).length;
  console.log(`Wrote ${q.items.length} items to ${out}: ${by("native-speaker")} for native speakers, ${by("subject-expert")} for subject experts.`);
  console.log(`A reviewer returns { "format": "${REVIEWS_FORMAT}", "version": 1, "reviews": [ { "id", "digest", "verdict": "correct" | "wrong", "fix" (when wrong), "reviewer", "role", "date": "YYYY-MM-DD" } ] }.`);
} else if (command === "import" && file && !file.startsWith("--")) {
  const qPath = opt("queue", "");
  /* the queue the reviewer answered; by default the items as they are now, so a verdict on a changed item is stale */
  const q = qPath ? JSON.parse(readFileSync(qPath, "utf8")) as ReviewQueue : queue();
  const keptPath = opt("reviews", "") || new URL("education/reviews.json", root);
  const kept = existsSync(keptPath) ? JSON.parse(readFileSync(keptPath, "utf8")) as ReviewFile : emptyReviews();
  const current = queue();
  const { accepted, errors } = checkVerdicts(q, JSON.parse(readFileSync(file, "utf8")), today);
  /* a verdict also has to match the items as they are now */
  const now = new Map(current.items.map(i => [i.id, i.digest]));
  const fresh = accepted.filter(v => now.get(v.id) === v.digest);
  if (fresh.length < accepted.length) errors.push(`${accepted.length - fresh.length} verdicts are for items that changed since; not recorded`);
  for (const e of errors.slice(0, 40)) console.log("refused: " + e);
  if (errors.length > 40) console.log(`… and ${errors.length - 40} more`);
  if (fresh.length) writeFileSync(keptPath, JSON.stringify(mergeReviews(kept, fresh), null, 1) + "\n");
  console.log(`Recorded ${fresh.length} verdicts; refused ${errors.length}.`);
  process.exitCode = errors.length && !fresh.length ? 1 : 0;
} else {
  console.log("Use: npm run review:export [-- --out file]  or  npm run review:import -- verdicts.json [--queue file]");
  process.exitCode = 2;
}
