import { createHash } from "node:crypto";
import { readFileSync, realpathSync, statSync } from "node:fs";
import { resolve, sep } from "node:path";

export function evaluatorDigest() {
  const files = ["../../scripts/examiner.ts", "./examiner-bundle.ts", "./examiner-record.ts", "./mir.ts"];
  const hash = createHash("sha256");
  for (const path of files) {
    const bytes = readFileSync(new URL(path,import.meta.url));
    hash.update(JSON.stringify([path,bytes.length])).update(bytes);
  }
  return hash.digest("hex");
}

export const hashBytes = (bytes:Buffer|string) => createHash("sha256").update(bytes).digest("hex");
export function submissionMessage(instance:string,domain:string,implementation:string,artifact:string,
    challenge:string,submission:string) {
  return Buffer.from(JSON.stringify(["MindBot examiner submission v1",instance,domain,implementation,artifact,challenge,submission]));
}

/** Custody rules for an examination (MB-R34). The sealed corpus and the examiner's signing key must not sit inside
 *  the code tree the learner is built from, and the key must be readable by its owner only. Returns the problems;
 *  an empty list means the check passed. Code can check where files are, not who controls the machine: running the
 *  examiner in a separate account or machine is still the operator's job. */
export function custodyProblems(paths: { corpus: string; key: string }, codeRoot: string,
    stat: (path: string) => { mode: number } = p => statSync(p)): string[] {
  const problems: string[] = [];
  const root = resolve(codeRoot) + sep;
  for (const [name, path] of Object.entries(paths)) {
    let real = resolve(path);
    try { real = realpathSync(path); } catch { /* checked by the caller's read */ }
    if ((real + sep).startsWith(root) || real === resolve(codeRoot)) problems.push(name + " is inside the code tree");
  }
  if (process.platform !== "win32" && (stat(paths.key).mode & 0o077) !== 0) problems.push("key is readable by other users");
  return problems;
}
