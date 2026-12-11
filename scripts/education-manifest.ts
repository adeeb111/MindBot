/* Checks every package in education/ and writes education/manifest.json with each package's SHA-256, so an app
   can install them by pinned digest without a signing key. reviews.json (review.ts) is not a package and is left out.
   Run: node scripts/education-manifest.ts */
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { packageDigest, validatePackage, type EducationPackage } from "../src/developmental/package.ts";

const dir = new URL("../education/", import.meta.url);
const rows = [];
for (const name of readdirSync(dir).filter(n => n.endsWith(".json") && n !== "manifest.json" && n !== "reviews.json").sort()) {
  const pkg = JSON.parse(readFileSync(new URL(name, dir), "utf8")) as EducationPackage;
  validatePackage(pkg);
  rows.push({ file: name, id: pkg.id, release: pkg.release, licence: pkg.licence, facts: pkg.facts.length, lessons: pkg.language?.length ?? 0, digest: await packageDigest(pkg) });
}
writeFileSync(new URL("manifest.json", dir), JSON.stringify({ format: "mindbot-education-manifest", version: 1, packages: rows }, null, 1) + "\n");
console.log(rows.map(r => `${r.id} ${r.release} ${r.facts} facts, ${r.lessons} lessons`).join("\n"));
