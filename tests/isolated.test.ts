import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { IsolatedStop, runIsolated } from "../src/developmental/isolated";

const work = join(import.meta.dirname, "fixtures", "isolated-work.ts");
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));

describe("MB-R36: enforced limits", () => {
  it("returns the result of well-behaved work", async () => {
    expect(await runIsolated<number>(work, "add", [2, 3], { timeoutMs: 5000 })).toBe(5);
  });
  it("kills work that ignores its time limit, so it stops running", async () => {
    const dir = mkdtempSync(join(tmpdir(), "mindbot-iso-"));
    const beat = join(dir, "beat");
    try {
      const err = await runIsolated(work, "spin", [beat], { timeoutMs: 400 }).catch(e => e);
      expect(err).toBeInstanceOf(IsolatedStop);
      expect((err as IsolatedStop).reason).toBe("timeout");
      await wait(150);
      const a = readFileSync(beat, "utf8");
      await wait(200);
      expect(readFileSync(beat, "utf8")).toBe(a);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
  it("kills work on abort", async () => {
    const dir = mkdtempSync(join(tmpdir(), "mindbot-iso-"));
    const stop = new AbortController();
    try {
      setTimeout(() => stop.abort(), 200);
      const err = await runIsolated(work, "spin", [join(dir, "beat")], { timeoutMs: 10000, signal: stop.signal }).catch(e => e);
      expect((err as IsolatedStop).reason).toBe("aborted");
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
  it("ends work that goes over its memory cap", async () => {
    const err = await runIsolated(work, "hog", [], { timeoutMs: 20000, memoryMB: 32 }).catch(e => e);
    expect(err).toBeInstanceOf(IsolatedStop);
    expect((err as IsolatedStop).reason).toBe("memory-limit");
  }, 30000);
});

describe("MB-R36: isolated extraction in the research runtime", () => {
  it("learns from an isolated extractor and learns nothing when it is killed", async () => {
    const { openResearchRuntime } = await import("../src/developmental/node-runtime");
    const dir = mkdtempSync(join(tmpdir(), "mindbot-iso-"));
    const runtime = await openResearchRuntime({ database: join(dir, "m.sqlite"), namespace: "iso" });
    try {
      await runtime.ingestIsolated({ source: "good", revision: "1", text: "ana owns lamp\n" }, { module: work, name: "extractOwns" }, { timeoutMs: 5000 });
      expect(runtime.engine.query({ relation: "owns", args: ["ana", "lamp"] }).state).toBe("positive-support");
      const err = await runtime.ingestIsolated({ source: "bad", revision: "1", text: "x owns y\n" }, { module: work, name: "extractForever" }, { timeoutMs: 300 }).catch(e => e);
      expect((err as IsolatedStop).reason).toBe("timeout");
      expect(runtime.engine.query({ relation: "owns", args: ["x", "y"] }).state).toBe("unknown");
    } finally {
      runtime.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
