import { createPublicKey, createPrivateKey, sign } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { verifyExamination } from "../src/developmental/examiner-record.ts";
import { releaseMessage } from "../src/developmental/qualification.ts";

const [reportPath, examinerPath, founderPath, levelText, expectedInstance, expectedDomain, expectedArtifact, output] = process.argv.slice(2);
if (!output) throw Error("Usage: approve-release REPORT EXAMINER-PUBLIC-KEY FOUNDER-PRIVATE-KEY LEVEL INSTANCE DOMAIN ARTIFACT NEW-RELEASE");
const level = Number(levelText);
if (!Number.isInteger(level) || level < 1 || level > 7) throw Error("Invalid competence level");
const {record, signature} = JSON.parse(readFileSync(reportPath,"utf8"));
const examiner = createPublicKey(readFileSync(examinerPath));
const founder = createPrivateKey(readFileSync(founderPath));
if (founder.asymmetricKeyType !== "ed25519" || createPublicKey(founder).equals(examiner) ||
    !verifyExamination(record,signature,examiner) || record.outcome !== "pass" ||
    record.instance !== expectedInstance || record.domain !== expectedDomain || record.artifact !== expectedArtifact) {
  throw Error("Examiner report does not match requested release");
}
const founderSignature = sign(null,releaseMessage(record,signature,level),founder).toString("hex");
writeFileSync(output, JSON.stringify({examination:record,examinerSignature:signature,founderSignature,level})+"\n",
  {flag:"wx", mode:0o600});
