/* Portable education packages.
   A package is data only: facts, meanings and language lessons, with its licence, where it came from and what it
   needs. Every field is checked and unknown fields are refused, and nothing in a package is ever run. A package is
   installed as one source, so replacing it keeps the old release in the archive and rolling back restores it. */
import { identifier, list, validateAtom, validateMeaning, type Atom, type Meaning } from "./mir.ts";
import { validObservation, type LanguageObservation } from "./language.ts";
import type { MindBotV2, Snapshot } from "./v2.ts";

export const PACKAGE_FORMAT = "mindbot-education";
/** Licences a package may carry. Anything else is refused, so nothing with unclear terms gets in. */
export const LICENCES = ["CC0-1.0", "CC-BY-4.0", "CC-BY-SA-4.0", "MIT", "Apache-2.0", "public-domain"] as const;
export type Licence = typeof LICENCES[number];

export type PackageFact = { id: string; atom: Atom; negative?: boolean };
export type PackageMeaning = { id: string; meaning: Meaning };
export type EducationPackage = {
  format: typeof PACKAGE_FORMAT;
  version: 1;
  id: string;
  release: string;
  title: string;
  domain: string;
  licence: Licence;
  provenance: { author: string; sources: string[] };
  dependencies: { id: string; range: string }[];
  facts: PackageFact[];
  meanings?: PackageMeaning[];
  language?: Omit<LanguageObservation, "ref">[];
};
export type SignedPackage = { package: EducationPackage; signature?: { keyId: string; value: string } };
export type InstallOptions = {
  /** Public Ed25519 keys (64 hex characters) by key id. */
  trusted?: Record<string, string>;
  /** The SHA-256 the package must have, as listed in a manifest you trust. */
  pinnedDigest?: string;
  allowUnsigned?: boolean;
};
export type InstalledPackage = { id: string; release: string; revision: string; licence: string; dependencies: { id: string; range: string }[] };

const LIMITS = { facts: 480, meanings: 256, language: 512, dependencies: 32, sources: 32, text: 200 };
const SEMVER = /^(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/;
const RANGE = /^(\^|~|>=)?((0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5}))$/;
const ID = /^[a-z][a-z0-9-]{1,63}$/;

const own = (value: unknown, required: string[], optional: string[] = []): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value) && required.every(k => Object.hasOwn(value, k)) &&
  Object.keys(value).every(k => required.includes(k) || optional.includes(k));
const text = (value: unknown, max = LIMITS.text): value is string =>
  typeof value === "string" && value.length > 0 && value.length <= max && !/[\u0000-\u001f]/.test(value);

/** Checks a package and throws with the first problem found. */
export function validatePackage(value: unknown): asserts value is EducationPackage {
  const fail = (why: string): never => { throw new Error("Invalid package: " + why); };
  if (!own(value, ["format", "version", "id", "release", "title", "domain", "licence", "provenance", "dependencies", "facts"], ["meanings", "language"])) fail("unexpected or missing fields");
  const p = value as Record<string, unknown>;
  if (p.format !== PACKAGE_FORMAT || p.version !== 1) fail("unknown format");
  if (typeof p.id !== "string" || !ID.test(p.id)) fail("id");
  if (typeof p.release !== "string" || !SEMVER.test(p.release)) fail("release must be major.minor.patch");
  if (!text(p.title) || typeof p.domain !== "string" || !ID.test(p.domain)) fail("title or domain");
  if (!LICENCES.includes(p.licence as Licence)) fail("licence not allowed");
  const prov = p.provenance;
  if (!own(prov, ["author", "sources"]) || !text(prov.author) || !list(prov.sources, LIMITS.sources) || !prov.sources.every(s => text(s))) fail("provenance");
  if (!list(p.dependencies, LIMITS.dependencies)) fail("dependencies");
  const deps = new Set<string>();
  for (const d of p.dependencies as unknown[]) {
    if (!own(d, ["id", "range"]) || typeof d.id !== "string" || !ID.test(d.id) || typeof d.range !== "string" || !RANGE.test(d.range) ||
        d.id === p.id || deps.has(d.id)) fail("dependency");
    deps.add((d as { id: string }).id);
  }
  if (!list(p.facts, LIMITS.facts)) fail("too many facts");
  const ids = new Set<string>();
  /* Ids starting "meta-" are kept for the facts that record the package itself. */
  const uniqueId = (id: unknown) => { if (!identifier(id) || id.length > 64 || id.startsWith("meta-") || ids.has(id)) fail("item id"); ids.add(id as string); };
  for (const f of p.facts as unknown[]) {
    if (!own(f, ["id", "atom"], ["negative"])) fail("fact fields");
    const row = f as Record<string, unknown>;
    uniqueId(row.id);
    try { validateAtom(row.atom); } catch { fail("fact atom " + String(row.id)); }
    if (row.negative !== undefined && typeof row.negative !== "boolean") fail("fact polarity");
  }
  if (p.meanings !== undefined) {
    if (!list(p.meanings, LIMITS.meanings)) fail("too many meanings");
    for (const m of p.meanings as unknown[]) {
      if (!own(m, ["id", "meaning"])) fail("meaning fields");
      uniqueId((m as Record<string, unknown>).id);
      if (!validateMeaning((m as Record<string, unknown>).meaning)) fail("meaning " + String((m as Record<string, unknown>).id));
    }
  }
  if (p.language !== undefined) {
    if (!list(p.language, LIMITS.language)) fail("too many lessons");
    for (const o of p.language as unknown[]) {
      if (!o || typeof o !== "object" || Object.hasOwn(o, "ref")) fail("lesson fields");
      uniqueId((o as Record<string, unknown>).id);
      if (!validObservation({ ...(o as object), ref: { source: "check", revision: "check", span: "s" } })) fail("lesson " + String((o as Record<string, unknown>).id));
    }
  }
}

/** JSON with keys in a fixed order, so the same package always has the same digest. Like JSON, it leaves out keys
 *  whose value is undefined, so a package has the same digest before and after a trip through JSON. */
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return "[" + value.map(v => v === undefined ? "null" : canonical(v)).join(",") + "]";
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    return "{" + Object.keys(record).filter(k => record[k] !== undefined).sort().map(k => JSON.stringify(k) + ":" + canonical(record[k])).join(",") + "}";
  }
  return JSON.stringify(value);
}
const hex = (bytes: ArrayBuffer) => [...new Uint8Array(bytes)].map(b => b.toString(16).padStart(2, "0")).join("");
const unhex = (value: string) => Uint8Array.from(value.match(/../g)!.map(b => parseInt(b, 16)));

export async function packageDigest(pkg: EducationPackage): Promise<string> {
  return hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical(pkg))));
}

export async function verifyPackageSignature(signed: SignedPackage, trusted: Record<string, string>): Promise<boolean> {
  const sig = signed.signature;
  if (!sig || !Object.hasOwn(trusted, sig.keyId) || !/^[a-f0-9]{128}$/.test(sig.value) || !/^[a-f0-9]{64}$/.test(trusted[sig.keyId])) return false;
  try {
    const key = await crypto.subtle.importKey("raw", unhex(trusted[sig.keyId]), { name: "Ed25519" }, false, ["verify"]);
    return await crypto.subtle.verify({ name: "Ed25519" }, key, unhex(sig.value), new TextEncoder().encode(canonical(signed.package)));
  } catch { return false; }
}

const parse = (v: string) => v.split(".").map(Number) as [number, number, number];
const cmp = (a: string, b: string) => { const x = parse(a), y = parse(b); return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]; };
/** Exact "1.2.3", caret "^1.2.3" (same major), tilde "~1.2.3" (same minor) or ">=1.2.3". */
export function satisfies(release: string, range: string): boolean {
  const m = RANGE.exec(range);
  if (!m || !SEMVER.test(release)) return false;
  const [op, base] = [m[1] ?? "", m[2]];
  const [r, b] = [parse(release), parse(base)];
  if (op === "") return cmp(release, base) === 0;
  if (op === ">=") return cmp(release, base) >= 0;
  if (cmp(release, base) < 0) return false;
  if (op === "~") return r[0] === b[0] && r[1] === b[1];
  return b[0] === 0 ? r[0] === 0 && r[1] === b[1] : r[0] === b[0];
}

const sourceOf = (id: string) => "package." + id;
/** The revision whose facts are in memory now. The revision list keeps every revision ever used. */
function currentRevision(snap: Snapshot, source: string) {
  const live = snap.facts.find(f => f.source === source)?.revision;
  return live === undefined ? undefined : snap.revisions?.find(r => r.source === source && r.revision === live);
}

/** Packages installed in this mind, read from their own metadata facts. */
export function installedPackages(mind: MindBotV2): InstalledPackage[] {
  return installedIn(mind.exportSnapshot());
}
function installedIn(snap: Snapshot): InstalledPackage[] {
  const out = new Map<string, InstalledPackage>();
  for (const f of snap.facts) {
    if (!f.source.startsWith("package.") || f.negative) continue;
    const [id] = f.atom.args;
    if (sourceOf(id) !== f.source) continue;
    const row = out.get(id) ?? { id, release: "", revision: f.revision, licence: "", dependencies: [] };
    if (f.atom.relation === "package-release") row.release = f.atom.args[1];
    if (f.atom.relation === "package-licence") row.licence = f.atom.args[1];
    if (f.atom.relation === "package-depends") row.dependencies.push({ id: f.atom.args[1], range: f.atom.args[2] });
    out.set(id, row);
  }
  return [...out.values()].filter(p => p.release).sort((a, b) => a.id.localeCompare(b.id));
}

function freeRevision(snap: Snapshot, source: string, wanted: string) {
  const used = new Set([...(snap.revisions ?? []), ...(snap.archive ?? []).map(a => a.revision)]
    .filter(r => r.source === source).map(r => r.revision));
  if (!used.has(wanted)) return wanted;
  for (let n = 2; n < 1000; n++) if (!used.has(wanted + "~" + n)) return wanted + "~" + n;
  throw new Error("Too many revisions of one package");
}

/** Installs or replaces a package. The package must be signed by a trusted key or match a pinned digest. */
export async function installPackage(mind: MindBotV2, signed: SignedPackage, options: InstallOptions = {}) {
  if (!own(signed, ["package"], ["signature"])) throw new Error("Invalid package envelope");
  validatePackage(signed.package);
  const pkg = signed.package;
  const digest = await packageDigest(pkg);
  if (options.pinnedDigest !== undefined && options.pinnedDigest !== digest) throw new Error("Package digest does not match the pinned digest");
  if (signed.signature !== undefined) {
    if (!(await verifyPackageSignature(signed, options.trusted ?? {}))) throw new Error("Package signature is not from a trusted key");
  } else if (options.pinnedDigest === undefined && !options.allowUnsigned) throw new Error("Unsigned package");
  const snap = mind.exportSnapshot();
  const installed = new Map(installedIn(snap).map(p => [p.id, p]));
  for (const d of pkg.dependencies) {
    const have = installed.get(d.id);
    if (!have || !satisfies(have.release, d.range)) throw new Error(`Missing dependency ${d.id} ${d.range}`);
  }
  for (const other of installed.values()) for (const d of other.dependencies) {
    if (d.id === pkg.id && !satisfies(pkg.release, d.range)) throw new Error(`${other.id} needs ${pkg.id} ${d.range}`);
  }
  const source = sourceOf(pkg.id);
  const current = currentRevision(snap, source);
  if (current?.digest === digest) return { id: pkg.id, release: pkg.release, digest, revision: current.revision, changed: false };
  const revision = freeRevision(snap, source, pkg.release);
  const meta: PackageFact[] = [
    { id: "meta-release", atom: { relation: "package-release", args: [pkg.id, pkg.release] } },
    { id: "meta-licence", atom: { relation: "package-licence", args: [pkg.id, pkg.licence] } },
    ...pkg.dependencies.map((d, i) => ({ id: "meta-depends-" + i, atom: { relation: "package-depends", args: [pkg.id, d.id, d.range] } }))
  ];
  const facts = [...meta, ...pkg.facts].map(f => ({ id: `${source}.${f.id}`, source, revision, atom: structuredClone(f.atom), negative: f.negative ?? false }));
  const meanings = (pkg.meanings ?? []).map(m => ({ id: `${source}.${m.id}`, source, revision, meaning: structuredClone(m.meaning) }));
  await mind.replaceSource({ source, revision, digest }, facts, meanings);
  if (pkg.language?.length) {
    await mind.learnLanguage(pkg.language.map((o, i) => ({ ...structuredClone(o), id: `${source}.${revision}.${o.id}`, ref: { source, revision, span: "l" + i } }) as LanguageObservation));
  }
  return { id: pkg.id, release: pkg.release, digest, revision, previous: current?.revision, changed: true };
}

/** Goes back to the release installed before the current one. */
export async function rollbackPackage(mind: MindBotV2, id: string) {
  const source = sourceOf(id);
  const snap = mind.exportSnapshot();
  const current = currentRevision(snap, source);
  const previous = [...(snap.archive ?? [])].reverse().find(a => a.revision.source === source && a.revision.revision !== current?.revision);
  if (!current || !previous) throw new Error("No earlier release to go back to");
  const release = previous.facts.find(f => f.atom.relation === "package-release")?.atom.args[1];
  if (!release) throw new Error("Archived release has no metadata");
  const installed = installedIn(snap);
  for (const other of installed) for (const d of other.dependencies) {
    if (d.id === id && !satisfies(release, d.range)) throw new Error(`${other.id} needs ${id} ${d.range}`);
  }
  /* The older release must also find what it needed itself. */
  for (const f of previous.facts) {
    if (f.atom.relation !== "package-depends" || f.negative) continue;
    const [, need, range] = f.atom.args;
    const have = installed.find(p => p.id === need);
    if (!have || !satisfies(have.release, range)) throw new Error(`Missing dependency ${need} ${range}`);
  }
  const revision = freeRevision(snap, source, release);
  await mind.restoreRevision(source, previous.revision.revision, revision);
  return { id, release, revision };
}

/** Removes a package and everything it taught. Refused while another installed package needs it. */
export async function uninstallPackage(mind: MindBotV2, id: string) {
  const needed = installedPackages(mind).filter(p => p.dependencies.some(d => d.id === id)).map(p => p.id);
  if (needed.length) throw new Error(`Needed by ${needed.join(", ")}`);
  await mind.forget(sourceOf(id));
}

/** Installs packages in an order that puts each dependency first. */
export async function installAll(mind: MindBotV2, packages: SignedPackage[], options: (pkg: EducationPackage) => InstallOptions) {
  const byId = new Map<string, SignedPackage>();
  for (const p of packages) {
    if (!own(p, ["package"], ["signature"])) throw new Error("Invalid package envelope");
    validatePackage(p.package);
    if (byId.has(p.package.id)) throw new Error("Package listed twice: " + p.package.id);
    byId.set(p.package.id, p);
  }
  const done = new Set<string>(), visiting = new Set<string>(), order: SignedPackage[] = [];
  const visit = (id: string) => {
    if (done.has(id)) return;
    if (visiting.has(id)) throw new Error("Package dependencies form a cycle at " + id);
    const p = byId.get(id);
    if (!p) return;
    visiting.add(id);
    for (const d of p.package.dependencies) visit(d.id);
    visiting.delete(id); done.add(id); order.push(p);
  };
  for (const id of byId.keys()) visit(id);
  const results = [];
  for (const p of order) results.push(await installPackage(mind, p, options(p.package)));
  return results;
}

