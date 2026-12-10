import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { generateKeyPairSync } from "node:crypto";
import { describe, expect, it } from "vitest";
import { validateMeaning, type Meaning } from "../src/developmental/mir";
import { openResearchRuntime } from "../src/developmental/node-runtime";
import { signExamination, verifyExamination, type Examination } from "../src/developmental/examiner-record";

const owns = (who: string) => ({ relation: "owns", args: [who, "tool"] });
const has = (who: string) => ({ relation: "has", args: [who] });

describe("durable research runtime", () => {
  it("retains and invalidates offline candidate transfer with revision-bound premises", async () => {
    const dir = mkdtempSync(join(tmpdir(), "mindbot-"));
    const options = { database: join(dir, "memory.sqlite"), namespace: "test" };
    let runtime = await openResearchRuntime(options);
    try {
      await runtime.ingest({ source: "book", revision: "1", text: "A fictional document." }, () =>
        ["a", "b", "c", "unseen"].map(id => ({ id, atom: owns(id), negative: false }))
      );
      for (const id of ["a", "b", "c"]) {
        await runtime.engine.practice(
          { id, positive: true, before: owns(id), after: has(id) },
          [{ id, source: "book", revision: "1" }]
        );
      }
      runtime.close();
      runtime = await openResearchRuntime(options);
      const [proof] = runtime.engine.explainCandidates(owns("unseen"));
      expect(proof.conclusion).toEqual(has("unseen"));
      expect(runtime.engine.verifyCandidate(proof)).toBe(true);
      expect(runtime.engine.query(has("unseen")).state).toBe("unknown");
      expect(runtime.engine.verifyCandidate({ ...proof, conclusion: has("other") })).toBe(false);
      await runtime.engine.study([{ id: "conflict", source: "observer", revision: "1", atom: owns("unseen"), negative: true }]);
      expect(runtime.engine.query(owns("unseen")).state).toBe("conflicting");
      expect(runtime.engine.verifyCandidate(proof)).toBe(false);
      await runtime.engine.forget("observer");
      expect(runtime.engine.verifyCandidate(proof)).toBe(true);
      await runtime.engine.forget("book");
      expect(runtime.engine.verifyCandidate(proof)).toBe(false);
      expect(runtime.engine.candidates()).toEqual([]);
      await expect(runtime.ingest({ source: "book", revision: "1", text: "Old revision" }, () => [])).rejects.toThrow(/already used/);
    } finally {
      runtime.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("isolates namespaces and rejects stale transactional writes", async () => {
    const dir = mkdtempSync(join(tmpdir(), "mindbot-"));
    const database = join(dir, "memory.sqlite");
    const one = await openResearchRuntime({ database, namespace: "first" });
    const stale = await openResearchRuntime({ database, namespace: "first" });
    const other = await openResearchRuntime({ database, namespace: "second" });
    try {
      const fact = { id: "a", source: "book", revision: "1", atom: owns("a"), negative: false };
      await one.engine.study([fact]);
      await expect(stale.engine.study([{ ...fact, id: "b" }])).rejects.toThrow(/Stale/);
      expect(other.engine.query(owns("a")).state).toBe("unknown");
      await stale.engine.open();
      expect(stale.engine.query(owns("a")).state).toBe("positive-support");
      expect(() => stale.engine.query({ relation: "owns", args: Array(2) })).toThrow(/Invalid atom/);
    } finally {
      one.close();
      stale.close();
      other.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

it("validates role uniqueness, nesting and bound variables", () => {
  const meaning = {
    version: 1,
    proposition: {
      kind: "quantified", quantifier: "all", variable: "x", domain: { kind: "class", id: "k" },
      body: { kind: "relation", name: "near", roles: [
        { name: "subject", value: { kind: "variable", name: "x" } },
        { name: "object", value: { kind: "unresolved", label: "the station" } }
      ] }
    }
  } satisfies Meaning;
  expect(validateMeaning(meaning)).toBe(true);
  const body = meaning.proposition.body;
  expect(validateMeaning({ version: 1, proposition: body })).toBe(false);
  const cyclic = { kind: "statement", polarity: "positive", modality: "possible", scope: "study", content: {} };
  cyclic.content = cyclic;
  expect(validateMeaning({ version: 1, proposition: cyclic })).toBe(false);
});

it("binds all qualification digests to the examiner's signature", () => {
  const { privateKey, publicKey } = generateKeyPairSync("ed25519");
  const sha = "a".repeat(64);
  const record: Examination = {
    version: 1, instance: "lab", domain: "fiction", implementation: sha, evaluator: sha,
    corpus: sha, artifact: sha, results: sha, outcome: "pass"
  };
  const signature = signExamination(record, privateKey);
  expect(verifyExamination(record, signature, publicKey)).toBe(true);
  expect(verifyExamination({ ...record, corpus: "b".repeat(64) }, signature, publicKey)).toBe(false);
});

it("fences late teacher results and aborts a request at its deadline", async () => {
  const dir = mkdtempSync(join(tmpdir(), "mindbot-"));
  const runtime = await openResearchRuntime({ database: join(dir, "memory.sqlite"), namespace: "test" });
  try {
    const { engine } = runtime;
    let signal: AbortSignal | undefined;
    engine.setMentor(async (_, pending) => {
      signal = pending;
      return new Promise(() => {});
    });
    await expect(engine.requestLesson(owns("a"), 10)).rejects.toThrow(/timed out/);
    expect(signal?.aborted).toBe(true);
    const request = engine.requestLesson(owns("a"));
    await Promise.resolve();
    engine.setMentor();
    await expect(request).resolves.toEqual([]);
    expect(signal?.aborted).toBe(true);
    expect(engine.exportSnapshot().lessons).toEqual([]);
  } finally {
    runtime.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

it("studies controlled text without merging classes and individuals", async () => {
  const dir = mkdtempSync(join(tmpdir(), "mindbot-"));
  const runtime = await openResearchRuntime({ database: join(dir, "memory.sqlite"), namespace: "test" });
  try {
    const result = await runtime.studyTaxonomy({
      source: "book", revision: "1",
      text: "nirel is a member of vela.\nnirel is not a subclass of vela.\nnirel may be a subclass of vela."
    }, "oruvi");
    expect(result).toEqual({ reported: 2, unresolved: 1 });
    expect(runtime.engine.query({ relation: "member", args: ["oruvi:individual:nirel", "oruvi:class:vela"] }).state)
      .toBe("positive-support");
    expect(runtime.engine.query({ relation: "subclass", args: ["oruvi:class:nirel", "oruvi:class:vela"] }).state)
      .toBe("negative-support");
    expect(runtime.engine.exportSnapshot().revisions?.[0].digest).toMatch(/^[a-f0-9]{64}$/);
  } finally {
    runtime.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

it("recovers the committed snapshot after a writer dies before commit", async () => {
  const dir = mkdtempSync(join(tmpdir(), "mindbot-"));
  const database = join(dir, "memory.sqlite");
  const options = { database, namespace: "test" };
  try {
    const initial = await openResearchRuntime(options);
    try {
      await initial.engine.study([{ id: "a", source: "book", revision: "1", atom: owns("a"), negative: false }]);
    } finally {
      initial.close();
    }
    const child = spawnSync(process.execPath, ["--input-type=module", "-e", `
      import { DatabaseSync } from "node:sqlite";
      const db = new DatabaseSync(process.argv[1]);
      db.exec("PRAGMA cache_size=4; BEGIN IMMEDIATE");
      db.prepare("UPDATE cognitive_memory SET body=? WHERE namespace='test'").run("x".repeat(1024 * 1024));
      process.kill(process.pid, "SIGKILL");
    `, database], { timeout: 5000 });
    expect(child.signal).toBe("SIGKILL");
    const recovered = await openResearchRuntime(options);
    try {
      expect(recovered.engine.query(owns("a")).state).toBe("positive-support");
    } finally {
      recovered.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

it("prioritizes foreground activity, prerequisites and repeated study failures", async () => {
  const dir = mkdtempSync(join(tmpdir(), "mindbot-"));
  const runtime = await openResearchRuntime({ database: join(dir, "memory.sqlite"), namespace: "test" });
  try {
    const { cortex } = runtime;
    cortex.enqueue({ id: "advanced", topics: ["vela"], prerequisites: ["basic"], expectedBytes: 10 });
    cortex.enqueue({ id: "basic", topics: [], prerequisites: [], expectedBytes: 20 });
    const options = { maxBytes: 30, foregroundIdle: () => false };
    const skipped = await cortex.studyOne("vela", options, async () => {
      throw new Error("Foreground work was interrupted");
    });
    expect(skipped).toBeUndefined();
    expect(cortex.next("vela", 10)).toBeUndefined();
    options.foregroundIdle = () => true;
    expect((await cortex.studyOne("vela", options, async () => ({ reported: 1, unresolved: 0 })))?.item)
      .toBe("basic");
    for (let index = 0; index < 3; index++) {
      expect((await cortex.studyOne("vela", options, async () => ({ reported: 0, unresolved: 1 })))?.item)
        .toBe("advanced");
    }
    expect(cortex.next("vela", 30)).toBeUndefined();
  } finally {
    runtime.close();
    rmSync(dir, { recursive: true, force: true });
  }
});
