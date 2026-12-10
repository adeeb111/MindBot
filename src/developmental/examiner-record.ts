import { sign, verify, type KeyObject } from "node:crypto";
import { fields, identifier } from "./mir.ts";

export type Examination = {
  version: 1;
  instance: string;
  domain: string;
  implementation: string;
  evaluator: string;
  corpus: string;
  artifact: string;
  results: string;
  outcome: "pass" | "fail";
};

const hashes = ["implementation", "evaluator", "corpus", "artifact", "results"] as const;

function encode(record: Examination): Buffer {
  if (!fields(record, "version", "instance", "domain", ...hashes, "outcome") ||
      record.version !== 1 || !identifier(record.instance) || !identifier(record.domain) ||
      (record.outcome !== "pass" && record.outcome !== "fail") ||
      !hashes.every(key => typeof record[key] === "string" && /^[a-f0-9]{64}$/.test(record[key]))) {
    throw new Error("Invalid examiner record");
  }
  return Buffer.from(JSON.stringify([
    "MindBot examination record v1", record.instance, record.domain,
    ...hashes.map(key => record[key]), record.outcome
  ]));
}

/** Call only in the examiner's account. Keep its signing key outside the learner account. */
export function signExamination(record: Examination, privateKey: KeyObject): string {
  if (privateKey.type !== "private" || privateKey.asymmetricKeyType !== "ed25519") {
    throw new Error("Expected an Ed25519 examiner signing key");
  }
  return sign(null, encode(record), privateKey).toString("hex");
}

export function verifyExamination(record: Examination, signature: string, publicKey: KeyObject): boolean {
  if (publicKey.type !== "public" || publicKey.asymmetricKeyType !== "ed25519" ||
      typeof signature !== "string" || !/^[a-f0-9]{128}$/.test(signature)) return false;
  try {
    return verify(null, encode(record), publicKey, Buffer.from(signature, "hex"));
  } catch {
    return false;
  }
}
