import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { custodyProblems } from "../src/developmental/examiner-bundle";

const repo = join(import.meta.dirname, "..");

describe("MB-R34: examiner custody", () => {
  it("passes when the corpus and a private key are outside the code tree", () => {
    const dir = mkdtempSync(join(tmpdir(), "mindbot-exam-"));
    try {
      writeFileSync(join(dir, "corpus.json"), "[]");
      writeFileSync(join(dir, "key.pem"), "k", { mode: 0o600 });
      expect(custodyProblems({ corpus: join(dir, "corpus.json"), key: join(dir, "key.pem") }, repo)).toEqual([]);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
  it("refuses sealed material inside the code tree and a key others can read", () => {
    const problems = custodyProblems({ corpus: join(repo, "tests", "academy", "x.json"), key: join(repo, "k.pem") }, repo, () => ({ mode: 0o644 }));
    expect(problems).toContain("corpus is inside the code tree");
    expect(problems).toContain("key is inside the code tree");
    if (process.platform !== "win32") expect(problems).toContain("key is readable by other users");
  });
});
