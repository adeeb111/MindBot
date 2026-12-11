/* Review by people: the queue a native speaker or subject expert checks, and the import that refuses malformed,
   unsigned, stale or future-dated verdicts. MindBot ships with no reviews recorded. */
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { checkVerdicts, emptyReviews, grammarItems, mergeReviews, packageItems, reviewQueue, reviewedOf, type Verdict } from "../src/developmental/review";
import type { EducationPackage } from "../src/developmental/package";
import { PACKS } from "../src/developmental/grammar";

const manifest = JSON.parse(readFileSync(new URL("../education/manifest.json", import.meta.url), "utf8")) as { packages: { file: string }[] };
const packages = manifest.packages.map(r => JSON.parse(readFileSync(new URL("../education/" + r.file, import.meta.url), "utf8")) as EducationPackage);
const items = [...packageItems(packages, 8), ...grammarItems(PACKS, () => "Je suis.", 6)];
const queue = reviewQueue(items, "2026-12-11");
const lesson = items.find(i => i.id.startsWith("foundations-english:"))!;
const fact = items.find(i => i.kind === "fact")!;
const ok = (over: Partial<Verdict> = {}): Verdict => ({ id: lesson.id, digest: lesson.digest, verdict: "correct", reviewer: "A. Reviewer", role: "native-speaker", date: "2026-12-10", ...over });
const file = (...reviews: unknown[]) => ({ format: "mindbot-reviews", version: 1, reviews });

describe("review queue", () => {
  it("holds English lessons and grammar forms for native speakers and facts for subject experts, each with its meaning", () => {
    expect(lesson.role).toBe("native-speaker");
    expect(lesson.meaning).toMatch(/\(/);
    expect(fact.role).toBe("subject-expert");
    expect(items.filter(i => i.pack.startsWith("grammar-")).length).toBeGreaterThan(20);
    expect(new Set(items.map(i => i.id)).size).toBe(items.length);
  });

  it("ships with zero reviews recorded", () => {
    expect(JSON.parse(readFileSync(new URL("../education/reviews.json", import.meta.url), "utf8"))).toEqual(emptyReviews());
  });
});

describe("importing verdicts", () => {
  it("takes signed, dated verdicts that match the item shown", () => {
    const r = checkVerdicts(queue, file(ok(), ok({ id: fact.id, digest: fact.digest, verdict: "wrong", fix: "the other way round", role: "subject-expert" })), "2026-12-11");
    expect(r.errors).toEqual([]);
    expect(r.accepted).toHaveLength(2);
  });

  it("refuses malformed, unsigned, stale, future-dated, unfixed or wrongly-roled verdicts", () => {
    const bad = [
      ok({ reviewer: "" }), ok({ digest: "0000000000000000" }), ok({ date: "2027-01-01" }), ok({ date: "2026-02-30" }),
      ok({ verdict: "wrong" }), ok({ role: "subject-expert" }), ok({ id: "nope:1" }), { ...ok(), extra: 1 }, ok({ verdict: "maybe" as never }),
    ];
    const r = checkVerdicts(queue, file(...bad), "2026-12-11");
    expect(r.accepted).toEqual([]);
    expect(r.errors).toHaveLength(bad.length);
    expect(checkVerdicts(queue, { reviews: [] }, "2026-12-11").errors).toHaveLength(1);
  });

  it("records the reviewed metadata per item, and a changed item loses its review", () => {
    const kept = mergeReviews(emptyReviews(), [ok()]);
    expect(reviewedOf(kept, items, "foundations-english").get(lesson.id)).toEqual({ correct: 1, wrong: 0, reviewers: ["A. Reviewer"], fixes: [] });
    const changed = items.map(i => i.id === lesson.id ? { ...i, digest: "ffffffffffffffff" } : i);
    expect(reviewedOf(kept, changed, "foundations-english").size).toBe(0);
  });

  it("the import script records good verdicts and refuses a file with none", () => {
    const dir = mkdtempSync(join(tmpdir(), "mindbot-review-"));
    const q = join(dir, "q.json"), kept = join(dir, "reviews.json"), good = join(dir, "good.json"), unsigned = join(dir, "bad.json");
    execFileSync(process.execPath, ["scripts/education-review.ts", "export", "--out", q, "--per-package", "4", "--per-pack", "4"], { stdio: "pipe" });
    const exported = JSON.parse(readFileSync(q, "utf8"));
    const first = exported.items[0];
    writeFileSync(kept, JSON.stringify(emptyReviews()));
    writeFileSync(good, JSON.stringify(file({ id: first.id, digest: first.digest, verdict: "correct", reviewer: "Test Person", role: first.role, date: "2026-01-02" })));
    writeFileSync(unsigned, JSON.stringify(file({ id: first.id, digest: first.digest, verdict: "correct", reviewer: "", role: first.role, date: "2026-01-02" })));
    execFileSync(process.execPath, ["scripts/education-review.ts", "import", good, "--queue", q, "--reviews", kept], { stdio: "pipe" });
    expect(JSON.parse(readFileSync(kept, "utf8")).reviews).toHaveLength(1);
    expect(() => execFileSync(process.execPath, ["scripts/education-review.ts", "import", unsigned, "--queue", q, "--reviews", kept], { stdio: "pipe" })).toThrow();
    expect(JSON.parse(readFileSync(kept, "utf8")).reviews).toHaveLength(1);
  });
});
