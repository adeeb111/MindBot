import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { fields, identifier, list, validateAtom } from "../src/developmental/mir.ts";
import { MindBotV2, type Atom, type EvidenceRef, type Snapshot } from "../src/developmental/v2.ts";

const [database,namespace,questionsPath,artifactPath] = process.argv.slice(2);
if (!database || !identifier(namespace) || !questionsPath) throw Error("Usage: frozen-learner DATABASE NAMESPACE PUBLIC-QUESTIONS");
const db = new DatabaseSync(database,{readOnly:true});
try {
  const row = db.prepare("SELECT body,digest FROM cognitive_memory WHERE namespace=?").get(namespace);
  if (!row || typeof row.body !== "string" || Buffer.byteLength(row.body) > 16777216 ||
      createHash("sha256").update(row.body).digest("hex") !== row.digest) throw Error("Invalid frozen memory");
  const state:Snapshot = JSON.parse(row.body);
  const engine = new MindBotV2({load:async()=>state,save:async()=>{throw Error("Frozen learner");}});
  await engine.open();
  let artifact: {reference:EvidenceRef; domain:string} | undefined;
  if (artifactPath) {
    const raw = readFileSync(artifactPath);
    if (raw.length > 65536) throw Error("Frozen artifact budget");
    const proposed = JSON.parse(raw.toString());
    const live = engine.clauseArtifact(proposed.reference);
    if (!live || JSON.stringify(live) !== raw.toString()) throw Error("Frozen artifact differs from memory");
    artifact = live;
  }
  const bytes = readFileSync(questionsPath);
  if (bytes.length > 1048576) throw Error("Public question budget");
  const questions: unknown = JSON.parse(bytes.toString());
  if (!list(questions,4096) || !questions.length) throw Error("Invalid public questions");
  const ids = new Set<string>();
  const answers = questions.map(row => {
    if ((!fields(row,"id","query") && !fields(row,"id","query","mode")) || !identifier(row.id) || ids.has(row.id)) throw Error("Invalid question identity");
    ids.add(row.id);
    validateAtom(row.query);
    const question:Atom = row.query;
    if ("mode" in row) {
      if (row.mode !== "clause" || !artifact) throw Error("Unsupported question mode or missing frozen artifact");
      const proof = engine.explainClause(question,artifact.reference,artifact.domain);
      return {id:row.id,answer:proof ? "candidate" : "unknown"};
    }
    const report = engine.inspectReport(question);
    const answer = report.state === "unknown" && engine.explainTaxonomy(question) ? "candidate" : report.state;
    return {id:row.id,answer};
  });
  process.stdout.write(JSON.stringify(answers)+"\n");
} finally { db.close(); }
