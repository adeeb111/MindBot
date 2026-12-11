import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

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
