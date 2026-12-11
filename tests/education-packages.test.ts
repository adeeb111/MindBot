import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MindBotV2, type Snapshot } from "../src/developmental/v2";
import { canonical, installAll, installPackage, installedPackages, packageDigest, rollbackPackage, satisfies, uninstallPackage,
  validatePackage, type EducationPackage, type SignedPackage } from "../src/developmental/package";

const store = () => { let saved: Snapshot | null = null; return { load: async () => saved && structuredClone(saved), save: async (s: Snapshot) => { saved = structuredClone(s); } }; };
const open = async () => { const m = new MindBotV2(store()); await m.open(); return m; };
const base = (over: Partial<EducationPackage> = {}): EducationPackage => ({
  format: "mindbot-education", version: 1, id: "pets", release: "1.0.0", title: "Pets", domain: "animals", licence: "CC0-1.0",
  provenance: { author: "Test", sources: ["Written for the test"] }, dependencies: [],
  facts: [{ id: "cat", atom: { relation: "member", args: ["cat", "pet"] } }], ...over });
const manifest = JSON.parse(readFileSync(new URL("../education/manifest.json", import.meta.url), "utf8"));
const load = (file: string) => JSON.parse(readFileSync(new URL("../education/" + file, import.meta.url), "utf8")) as EducationPackage;

describe("package format", () => {
  it("refuses unknown fields, code-like extras, bad licences and bad versions", () => {
    expect(() => validatePackage(base())).not.toThrow();
    expect(() => validatePackage({ ...base(), run: "process.exit()" })).toThrow(/unexpected/);
    expect(() => validatePackage(base({ licence: "proprietary" as never }))).toThrow(/licence/);
    expect(() => validatePackage(base({ release: "1.0" }))).toThrow(/release/);
    expect(() => validatePackage(base({ facts: [{ id: "x", atom: { relation: "member", args: [] } }] }))).toThrow(/atom/);
    expect(() => validatePackage(base({ facts: [{ id: "x", atom: { relation: "a", args: ["b"] }, extra: 1 } as never] }))).toThrow(/fact fields/);
  });
  it("gives the same digest whatever the key order", async () => {
    const a = base(), b = JSON.parse(canonical(a)) as EducationPackage;
    expect(await packageDigest(b)).toBe(await packageDigest(a));
  });
  it("reads version ranges", () => {
    expect(satisfies("1.4.2", "^1.0.0")).toBe(true);
    expect(satisfies("2.0.0", "^1.0.0")).toBe(false);
    expect(satisfies("1.2.9", "~1.2.0")).toBe(true);
    expect(satisfies("1.3.0", "~1.2.0")).toBe(false);
    expect(satisfies("0.3.1", "^0.3.0")).toBe(true);
    expect(satisfies("0.4.0", "^0.3.0")).toBe(false);
    expect(satisfies("3.0.0", ">=2.1.0")).toBe(true);
  });
});

describe("signatures", () => {
  it("installs a package signed by a trusted key and refuses an unsigned or altered one", async () => {
    const keys = await crypto.subtle.generateKey({ name: "Ed25519" }, true, ["sign", "verify"]) as CryptoKeyPair;
    const raw = Buffer.from(await crypto.subtle.exportKey("raw", keys.publicKey)).toString("hex");
    const pkg = base();
    const value = Buffer.from(await crypto.subtle.sign({ name: "Ed25519" }, keys.privateKey, new TextEncoder().encode(canonical(pkg)))).toString("hex");
    const signed: SignedPackage = { package: pkg, signature: { keyId: "teacher", value } };
    const mind = await open();
    await expect(installPackage(mind, { package: pkg })).rejects.toThrow(/Unsigned/);
    await expect(installPackage(mind, { package: { ...pkg, title: "Changed" }, signature: signed.signature }, { trusted: { teacher: raw } })).rejects.toThrow(/trusted/);
    await expect(installPackage(mind, signed, { trusted: { other: raw } })).rejects.toThrow(/trusted/);
    await installPackage(mind, signed, { trusted: { teacher: raw } });
    expect(mind.query({ relation: "member", args: ["cat", "pet"] }).state).toBe("positive-support");
  });
});

describe("dependencies, replacement and rollback", () => {
  it("needs dependencies first, keeps dependents satisfied, and rolls back to the earlier release", async () => {
    const mind = await open();
    const pets = base(), care = base({ id: "pet-care", title: "Care", dependencies: [{ id: "pets", range: "^1.0.0" }],
      facts: [{ id: "feed", atom: { relation: "needs", args: ["cat", "food"] } }] });
    await expect(installPackage(mind, { package: care }, { allowUnsigned: true })).rejects.toThrow(/Missing dependency pets/);
    await installPackage(mind, { package: pets }, { allowUnsigned: true });
    await installPackage(mind, { package: care }, { allowUnsigned: true });
    await expect(installPackage(mind, { package: base({ release: "2.0.0" }) }, { allowUnsigned: true })).rejects.toThrow(/pet-care needs pets/);
    const v11 = base({ release: "1.1.0", facts: [{ id: "dog", atom: { relation: "member", args: ["dog", "pet"] } }] });
    await installPackage(mind, { package: v11 }, { allowUnsigned: true });
    expect(mind.query({ relation: "member", args: ["dog", "pet"] }).state).toBe("positive-support");
    expect(mind.query({ relation: "member", args: ["cat", "pet"] }).state).toBe("unknown");
    const back = await rollbackPackage(mind, "pets");
    expect(back.release).toBe("1.0.0");
    expect(mind.query({ relation: "member", args: ["cat", "pet"] }).state).toBe("positive-support");
    expect(mind.query({ relation: "member", args: ["dog", "pet"] }).state).toBe("unknown");
    expect(installedPackages(mind).find(p => p.id === "pets")?.release).toBe("1.0.0");
    await expect(uninstallPackage(mind, "pets")).rejects.toThrow(/Needed by pet-care/);
    await uninstallPackage(mind, "pet-care");
    await uninstallPackage(mind, "pets");
    expect(installedPackages(mind)).toEqual([]);
    expect(mind.query({ relation: "member", args: ["cat", "pet"] }).state).toBe("unknown");
  });
  it("installing the same release twice changes nothing", async () => {
    const mind = await open();
    await installPackage(mind, { package: base() }, { allowUnsigned: true });
    expect((await installPackage(mind, { package: base() }, { allowUnsigned: true })).changed).toBe(false);
  });
});

describe("foundational education", () => {
  it("every package is valid, uses an allowed licence and matches its pinned digest", async () => {
    expect(manifest.packages.length).toBeGreaterThanOrEqual(7);
    for (const row of manifest.packages) {
      const pkg = load(row.file);
      validatePackage(pkg);
      expect(pkg.licence).toBe("CC0-1.0");
      expect(await packageDigest(pkg)).toBe(row.digest);
    }
  });
  it("installs in dependency order by pinned digest and answers from it", async () => {
    const mind = await open();
    const pinned = new Map(manifest.packages.map((r: { id: string; digest: string }) => [r.id, r.digest]));
    const all = manifest.packages.map((r: { file: string }) => ({ package: load(r.file) })).reverse();
    await installAll(mind, all, p => ({ pinnedDigest: pinned.get(p.id) as string }));
    expect(installedPackages(mind).length).toBe(manifest.packages.length);
    expect(mind.query({ relation: "capital-of", args: ["ottawa", "canada"] }).state).toBe("positive-support");
    expect(mind.query({ relation: "next-day", args: ["sunday", "monday"] }).state).toBe("positive-support");
    expect(mind.query({ relation: "flies", args: ["penguin"] }).state).toBe("negative-support");
    expect(mind.query({ relation: "member", args: ["9", "prime"] }).state).toBe("negative-support");
    expect(mind.query({ relation: "member", args: ["13", "prime"] }).state).toBe("positive-support");
    expect(mind.query({ relation: "capital-of", args: ["toronto", "canada"] }).state).toBe("unknown");
  });
  it("refuses a package whose contents differ from the pinned digest", async () => {
    const mind = await open();
    const row = manifest.packages[0];
    const pkg = load(row.file);
    pkg.facts[0] = { id: pkg.facts[0].id, atom: { relation: "member", args: ["fake", "thing"] } };
    await expect(installPackage(mind, { package: pkg }, { pinnedDigest: row.digest })).rejects.toThrow(/pinned/);
  });
});
