import { createHash, createPrivateKey } from "node:crypto";
import { readFileSync, statSync, writeFileSync } from "node:fs";
import { signExamination, type Examination } from "../src/developmental/examiner-record.ts";
import { fields, identifier } from "../src/developmental/mir.ts";

const [manifestPath, corpusPath, submissionPath, keyPath, outputPath] = process.argv.slice(2);
if (!outputPath) throw Error("Usage: examiner MANIFEST SEALED-CORPUS SUBMISSION PRIVATE-KEY NEW-REPORT");

function read(path: string | URL, limit: number): Buffer {
  const stat = statSync(path);
  if (!stat.isFile() || stat.size > limit) throw Error("Invalid examiner input size");
  const data = readFileSync(path);
  if (data.length > limit) throw Error("Examiner input exceeds budget");
  return data;
}

const digest = (data: Buffer | string) => createHash("sha256").update(data).digest("hex");
const manifest = JSON.parse(read(manifestPath, 8192).toString());
if (!fields(manifest, "instance", "domain", "implementation", "artifact", "corpus", "evaluator") ||
    !identifier(manifest.instance) || !identifier(manifest.domain) ||
    ![manifest.implementation, manifest.artifact, manifest.corpus, manifest.evaluator].every(
      value => typeof value === "string" && /^[a-f0-9]{64}$/.test(value))) throw Error("Invalid frozen manifest");

const corpus = read(corpusPath, 1048576);
const evaluator = digest(read(new URL(import.meta.url), 65536));
if (digest(corpus) !== manifest.corpus || evaluator !== manifest.evaluator) throw Error("Manifest digest mismatch");

function answers(bytes: Buffer): Map<string, string> {
  const data: unknown = JSON.parse(bytes.toString());
  if (!Array.isArray(data) || !data.length || data.length > 4096) throw Error("Invalid answer set");
  const indexed = new Map<string, string>();
  for (const row of data) {
    if (!fields(row, "id", "answer") || !identifier(row.id) || indexed.has(row.id) ||
        typeof row.answer !== "string" || row.answer.length > 1024) throw Error("Invalid answer");
    indexed.set(row.id, row.answer);
  }
  return indexed;
}

const expected = answers(corpus);
const submission = read(submissionPath, 1048576);
const actual = answers(submission);
if ([...actual.keys()].some(id => !expected.has(id))) throw Error("Unknown submitted item");
const correct = [...expected].filter(([id, answer]) => actual.get(id) === answer).length;
const summary = { submission: digest(submission), total: expected.size, answered: actual.size, correct };
const record: Examination = {
  version: 1, instance: manifest.instance, domain: manifest.domain, evaluator,
  implementation: String(manifest.implementation), artifact: String(manifest.artifact), corpus: digest(corpus),
  results: digest(JSON.stringify(summary)), outcome: correct === expected.size ? "pass" : "fail"
};
const signature = signExamination(record, createPrivateKey(read(keyPath, 8192)));
writeFileSync(outputPath, JSON.stringify({ record, summary, signature }) + "\n", { flag: "wx", mode: 0o600 });
