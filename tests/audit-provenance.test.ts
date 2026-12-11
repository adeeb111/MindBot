import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { SemanticMemory, type Claim } from "../src/developmental/semantic";
import { openResearchRuntime } from "../src/developmental/node-runtime";

describe("MB-R32: legacy semantic import keeps provenance", () => {
  it("keeps the source span through import and a restart", async () => {
    const memory = new SemanticMemory();
    memory.register({ id: "tom", label: "Tom", kind: "individual" });
    memory.register({ id: "fish", label: "fish", kind: "class" });
    const claim: Claim = {
      id: "c1", state: "reported", parents: [],
      meaning: { subject: "tom", predicate: "eats", object: "fish", scope: "story", time: "unspecified", polarity: "positive", modality: "asserted" },
      source: { id: "doc", revision: "1", span: "page-3" },
    };
    memory.add(claim);
    const [record] = memory.exportSource("doc", "1");
    expect(record.span).toBe("page-3");

    const dir = mkdtempSync(join(tmpdir(), "mindbot-"));
    const options = { database: join(dir, "memory.sqlite"), namespace: "test" };
    let runtime = await openResearchRuntime(options);
    try {
      await runtime.importSemanticSource(memory, "doc", "1");
      runtime.close();
      runtime = await openResearchRuntime(options);
      const found = runtime.engine.inspectMeaning(record.meaning);
      expect(found.state).toBe("positive-support");
      expect(found.support).toEqual([{ id: "c1", source: "doc", revision: "1", span: "page-3" }]);
    } finally {
      runtime.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
