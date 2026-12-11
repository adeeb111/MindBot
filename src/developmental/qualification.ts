import { createHash, verify, type KeyObject } from "node:crypto";
import { verifyExamination, type Examination } from "./examiner-record.ts";
import type { EvidenceRef, MindBotV2 } from "./v2.ts";
import type { Atom } from "./mir.ts";

export type Release = {
  examination: Examination;
  examinerSignature: string;
  founderSignature: string;
  level: number;
};

export type ReleasePolicy = {
  examiner: KeyObject;
  founder: KeyObject;
  implementation: string;
  evaluator: string;
  current: (domain: string, artifact: string) => Release | undefined;
};

export function releaseMessage(record: Examination, examinerSignature: string, level: number) {
  return Buffer.from(JSON.stringify(["MindBot capability activation v1", record.instance, record.domain,
    record.implementation, record.evaluator, record.corpus, record.artifact, record.results, record.outcome,
    examinerSignature, level]));
}

export function openQualification(engine: MindBotV2, namespace: string, policy: ReleasePolicy) {
  const { examiner, founder, implementation, evaluator, current } = policy;
  if ([examiner, founder].some(k => k.type !== "public" || k.asymmetricKeyType !== "ed25519") ||
      examiner.equals(founder) || typeof current !== "function" ||
      ![implementation,evaluator].every(id => /^[a-f0-9]{64}$/.test(id))) throw Error("Invalid qualification policy");

  return (domain: string, goal: Atom, reference: EvidenceRef) => {
    const artifact = engine.clauseArtifact(reference);
    if (!artifact || artifact.domain !== domain) return null;
    const digest = createHash("sha256").update(JSON.stringify(artifact)).digest("hex");
    const release = current(domain, digest);
    if (!release) return null;
    const { examination, examinerSignature, founderSignature, level } = release;
    if (!Number.isInteger(level) || level < 1 || level > 7 || examination.instance !== namespace ||
        examination.domain !== domain || examination.outcome !== "pass" || examination.artifact !== digest ||
        examination.implementation !== implementation || examination.evaluator !== evaluator ||
        !verifyExamination(examination, examinerSignature, examiner) || !/^[a-f0-9]{128}$/.test(founderSignature) ||
        !verify(null, releaseMessage(examination, examinerSignature, level), founder, Buffer.from(founderSignature,"hex"))) return null;
    const proof = engine.explainClause(goal, reference, domain);
    return proof && { proof, artifact: digest, domain, level, results: examination.results };
  };
}
