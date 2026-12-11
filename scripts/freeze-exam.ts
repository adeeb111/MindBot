import { createPublicKey } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { evaluatorDigest, hashBytes } from "../src/developmental/examiner-bundle.ts";
import { identifier } from "../src/developmental/mir.ts";

const [instance, domain, buildPath, artifactPath, questionsPath, answersPath, runnerPublicPath, output] = process.argv.slice(2);
if (!output || !identifier(instance) || !identifier(domain)) throw Error(
  "Usage: freeze-exam INSTANCE DOMAIN FROZEN-BUILD ARTIFACT QUESTIONS SEALED-ANSWERS RUNNER-PUBLIC-KEY NEW-MANIFEST");
const runner = createPublicKey(readFileSync(runnerPublicPath));
if (runner.asymmetricKeyType !== "ed25519") throw Error("Expected runner Ed25519 public key");
const hashFile = (path:string) => hashBytes(readFileSync(path));
const manifest = {version:2,instance,domain,implementation:hashFile(buildPath),artifact:hashFile(artifactPath),
  corpus:hashFile(answersPath),evaluator:evaluatorDigest(),challenge:hashFile(questionsPath),
  runner:runner.export({format:"pem",type:"spki"}).toString()};
writeFileSync(output,JSON.stringify(manifest)+"\n",{flag:"wx",mode:0o600});
