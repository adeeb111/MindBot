/* Review R3: bugs found in the V2 core, each with the case that showed it. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { compileRules } from "../src/developmental/compiler";
import { deduce } from "../src/developmental/reasoning";
import { assess } from "../src/developmental/truth";
import { canonical, installAll, installPackage, packageDigest, rollbackPackage, uninstallPackage, validatePackage, type EducationPackage } from "../src/developmental/package";
import { MindBotV2, type Snapshot } from "../src/developmental/v2";
import { runIsolated, IsolatedStop } from "../src/developmental/isolated";
import { join } from "node:path";

const memory = () => { let saved: Snapshot | null = null; return { load: async () => saved, save: async (s: Snapshot) => { saved = s; } }; };
const pkg = (id: string, release: string, extra: Partial<EducationPackage> = {}): EducationPackage => ({
  format: "mindbot-education", version: 1, id, release, title: id, domain: "test", licence: "CC0-1.0",
  provenance: { author: "test", sources: ["here"] }, dependencies: [],
  facts: [{ id: "f1", atom: { relation: "knows", args: [id, release.replace(/\./g, "-")] } }], ...extra
});

describe("compiler", () => {
  it("finds rules in the eight education packages within the default budget", async () => {
    const manifest = JSON.parse(readFileSync(new URL("../education/manifest.json", import.meta.url), "utf8"));
    const pkgs = manifest.packages.map((r: { file: string }) => ({ package: JSON.parse(readFileSync(new URL("../education/" + r.file, import.meta.url), "utf8")) }));
    const pinned = new Map<string, string>(manifest.packages.map((r: { id: string; digest: string }) => [r.id, r.digest]));
    const mind = new MindBotV2(memory());
    await mind.open();
    await installAll(mind, pkgs, p => ({ pinnedDigest: pinned.get(p.id)! }));
    const facts = mind.exportSnapshot().facts.map(f => ({ atom: f.atom, negative: f.negative }));
    expect(facts.length).toBeGreaterThan(2000);
    const rules = compileRules(facts);
    expect(rules.length).toBeGreaterThan(0);
    expect(rules.some(r => r.rule.premises.map(p => p.relation).join() === "member,subclass" && r.rule.conclusion.relation === "member")).toBe(true);
  }, 30000);
  it("never keeps a rule with no supporting case", () => {
    const facts = [{ atom: { relation: "p", args: ["a", "b"] } }, { atom: { relation: "q", args: ["c", "d"] } }];
    expect(compileRules(facts, { minSupport: 0 })).toEqual([]);
    expect(compileRules(facts, { minSupport: Number.NaN })).toEqual([]);
  });
  it("stops at its work budget instead of building every chain", () => {
    const facts = Array.from({ length: 400 }, (_, i) => ({ atom: { relation: i % 2 ? "p" : "q", args: ["hub", "n" + i] } }))
      .concat(Array.from({ length: 400 }, (_, i) => ({ atom: { relation: "p", args: ["n" + i, "hub"] } })));
    const t = performance.now();
    compileRules(facts, { maxWork: 1000 });
    expect(performance.now() - t).toBeLessThan(500);
  });
});

describe("deduce", () => {
  const facts = [{ relation: "a", args: ["t"] }, { relation: "b", args: ["t"] }, { relation: "e", args: ["t"] }];
  it("keeps a conclusion that another rule still reaches when one route is blocked", () => {
    const rules = [
      { id: "A", if: [{ relation: "a", args: ["?x"] }], then: { relation: "c", args: ["?x"] }, unless: [{ relation: "e", args: ["?x"] }] },
      { id: "B", if: [{ relation: "b", args: ["?x"] }], then: { relation: "c", args: ["?x"] } },
      { id: "D", if: [{ relation: "c", args: ["?x"] }], then: { relation: "d", args: ["?x"] } }];
    const r = deduce(facts, rules);
    expect([...r.proofs.keys()]).toEqual(expect.arrayContaining(["c(t)", "d(t)"]));
    expect(r.proofs.get("c(t)")!.rule).toBe("B");
    expect(r.blocked).toEqual([]);
  });
  it("checks each rule's own exceptions when two rules share an id", () => {
    const rules = [
      { id: "same", if: [{ relation: "a", args: ["?x"] }], then: { relation: "c", args: ["?x"] } },
      { id: "same", if: [{ relation: "b", args: ["?x"] }], then: { relation: "f", args: ["?x"] }, unless: [{ relation: "e", args: ["?x"] }] }];
    const r = deduce(facts, rules);
    expect(r.proofs.has("f(t)")).toBe(false);
    expect(r.proofs.has("c(t)")).toBe(true);
    expect(r.blocked.map(b => b.fact.relation)).toEqual(["f"]);
  });
  it("withdraws what was built on a blocked conclusion", () => {
    const rules = [
      { id: "A", if: [{ relation: "a", args: ["?x"] }], then: { relation: "c", args: ["?x"] }, unless: [{ relation: "e", args: ["?x"] }] },
      { id: "D", if: [{ relation: "c", args: ["?x"] }], then: { relation: "d", args: ["?x"] } }];
    const r = deduce(facts, rules);
    expect(r.proofs.has("c(t)") || r.proofs.has("d(t)")).toBe(false);
    expect(r.complete).toBe(true);
  });
});

describe("truth", () => {
  it("treats a confidence or time that is not a number as absent", () => {
    const a = assess([{ id: "1", source: "s", negative: false, confidence: Number.NaN, observedAt: Number.NaN }], { now: 0 });
    expect(Number.isFinite(a.probability)).toBe(true);
    expect(a.probability).toBeCloseTo(assess([{ id: "1", source: "s", negative: false }], { now: 0 }).probability);
    expect(() => assess([], { now: Number.NaN })).toThrow();
  });
});

describe("packages", () => {
  it("refuses item ids that would collide with the package's own metadata", () => {
    expect(() => validatePackage(pkg("alpha", "1.0.0", { facts: [{ id: "meta-release", atom: { relation: "x", args: ["y"] } }] }))).toThrow(/item id/);
  });
  it("gives a package the same digest before and after a trip through JSON", async () => {
    const p = pkg("alpha", "1.0.0", { facts: [{ id: "f1", atom: { relation: "x", args: ["y"] }, negative: undefined }] });
    expect(await packageDigest(p)).toBe(await packageDigest(JSON.parse(JSON.stringify(p))));
    expect(canonical({ b: 1, a: [undefined] })).toBe('{"a":[null],"b":1}');
  });
  it("refuses a rollback whose older release would miss its own dependency", async () => {
    const mind = new MindBotV2(memory());
    await mind.open();
    await installPackage(mind, { package: pkg("base", "1.0.0") }, { allowUnsigned: true });
    await installPackage(mind, { package: pkg("top", "1.0.0", { dependencies: [{ id: "base", range: "^1.0.0" }] }) }, { allowUnsigned: true });
    await installPackage(mind, { package: pkg("top", "2.0.0") }, { allowUnsigned: true });
    await uninstallPackage(mind, "base");
    await expect(rollbackPackage(mind, "top")).rejects.toThrow(/Missing dependency base/);
  });
  it("checks every package in installAll before installing any", async () => {
    const mind = new MindBotV2(memory());
    await mind.open();
    await expect(installAll(mind, [{ package: pkg("alpha", "1.0.0") }, { package: pkg("alpha", "1.0.1") }], () => ({ allowUnsigned: true }))).rejects.toThrow(/twice/);
    await expect(installAll(mind, [{ package: pkg("alpha", "1.0.0") }, { package: {} as EducationPackage }], () => ({ allowUnsigned: true }))).rejects.toThrow(/Invalid package/);
    expect(mind.exportSnapshot().facts).toEqual([]);
  });
});

describe("memory import", () => {
  it("keeps a forgotten source forgotten even when the backup holds it only in the archive", async () => {
    const mind = new MindBotV2(memory());
    await mind.open();
    const digest = (c: string) => c.repeat(64);
    await mind.replaceSource({ source: "doc", revision: "1", digest: digest("a") }, [{ id: "f", source: "doc", revision: "1", atom: { relation: "x", args: ["y"] }, negative: false }]);
    await mind.replaceSource({ source: "doc", revision: "2", digest: digest("b") }, []);
    const backup = mind.exportMemory();
    expect(backup.snapshot.archive?.length).toBe(1);
    await mind.forget("doc");
    await mind.importMemory(backup);
    expect(mind.exportSnapshot().archive ?? []).toEqual([]);
    await expect(mind.restoreRevision("doc", "1", "3")).rejects.toThrow(/unavailable/);
  });
});

describe("isolated work", () => {
  it("ends work over its memory cap quickly, even when it allocates large arrays", async () => {
    const t = Date.now();
    const err = await runIsolated(join(import.meta.dirname, "fixtures", "isolated-work.ts"), "hog", [], { timeoutMs: 20000, memoryMB: 32 }).catch(e => e);
    expect((err as IsolatedStop).reason).toBe("memory-limit");
    expect(Date.now() - t).toBeLessThan(5000);
  }, 30000);
});
