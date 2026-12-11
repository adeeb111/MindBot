/* Builds src/verified-rules.json: the rules the Cognitive Compiler finds in the education packages that hold up
   under closed-world counterexamples, held-out checking and generalization (compiler.ts verifyRules), pinned to the
   packages' digests. Ask's reason stage reads only this small file, so no rule is compiled while answering.
     node scripts/verify-rules.ts           write the file
     node scripts/verify-rules.ts --check   exit 1 when the file is out of date */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { verifyRules, EDUCATION_SCHEMA, type DomainFact } from "../src/developmental/compiler.ts";

/** The rules file for the repository at `root`. */
export function build(root: string) {
  const manifest = JSON.parse(readFileSync(join(root, "education/manifest.json"), "utf8")) as { packages: { id: string; file: string; digest: string; facts: number }[] };
  const rows = manifest.packages.filter(p => p.facts > 0).sort((a, b) => a.id.localeCompare(b.id));
  const facts: DomainFact[] = [];
  for (const r of rows) {
    const p = JSON.parse(readFileSync(join(root, "education", r.file), "utf8")) as { facts?: { atom: { relation: string; args: string[] }; negative?: boolean }[] };
    for (const f of p.facts ?? []) if (!f.atom.relation.startsWith("package-")) facts.push({ atom: f.atom, negative: !!f.negative, domain: r.id });
  }
  const all = verifyRules(facts, { schema: EDUCATION_SCHEMA });
  const round = (n: number | null) => n === null ? null : Math.round(n * 1000) / 1000;
  return {
    about: "Rules found in the education packages and kept only when they hold up (scripts/verify-rules.ts). Only rules with used: true answer in Ask.",
    packages: Object.fromEntries(rows.map(r => [r.id, r.digest])),
    disjoint: EDUCATION_SCHEMA.disjoint,
    found: all.length, kept: all.filter(r => r.kept).length, used: all.filter(r => r.used).length,
    rules: all.filter(r => r.kept).map(r => ({
      rule: r.rule, shape: r.shape, support: r.support, counter: r.counter + r.closedCounter,
      heldOut: { right: r.heldOut.right, wrong: r.heldOut.wrong, precision: round(r.heldOut.precision) },
      generalization: { right: r.generalization.right, wrong: r.generalization.wrong, precision: round(r.generalization.precision), learnedOn: r.generalization.learnedOn },
      used: r.used, why: r.why,
    })),
  };
}
if (process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/verify-rules.ts")) {
  const root = fileURLToPath(new URL("../", import.meta.url)), out = join(root, "src/verified-rules.json");
  const text = JSON.stringify(build(root), null, 1) + "\n";
  if (process.argv.includes("--check")) { if (readFileSync(out, "utf8") !== text) { console.error("src/verified-rules.json is out of date: run node scripts/verify-rules.ts"); process.exit(1); } }
  else { writeFileSync(out, text); console.log("wrote src/verified-rules.json"); }
}
