import { handleStudyCommand } from "../src/developmental/commands.ts";
import { ResearchDialogue } from "../src/developmental/dialogue.ts";
import type { Meaning } from "../src/developmental/mir.ts";
import type { CurriculumItem } from "../src/developmental/cortex.ts";
import { createInterface } from "node:readline";
import { stdin, stdout } from "node:process";
import { Genesis, type Atom, type Lesson, type EvidenceRef, type CandidateProof } from "../src/developmental/v2.ts";
import { openResearchRuntime, type Extraction, type Document } from "../src/developmental/node-runtime.ts";

const [database, namespace = "research"] = process.argv.slice(2);
if (!database) throw new Error("Usage: npm run research -- DATABASE [NAMESPACE]");

const runtime = await openResearchRuntime({ database, namespace });
const { engine } = runtime;
const dialogue = new ResearchDialogue(engine,"chat");
const terminal = createInterface({ input: stdin, output: stdout, terminal: stdout.isTTY });
console.log("MindBot research playground. Type help to see commands.");

function payload<T>(text: string): T {
  return JSON.parse(text) as T;
}

async function execute(line: string): Promise<unknown> {
  const [command, ...parts] = line.trim().split(" ");
  const text = parts.join(" ");
  switch (command) {
    case "help":
      return [
        "chat QUESTION or teach NAME | TEXT",
        "genesis",
        "spatial JSON with left and right positions",
        "phrase JSON with atom and scope",
        "reflect-dialogue JSON with context and scope",
        "identity JSON with label and scope",
        "concept JSON with category and scope",
        "consolidate",
        "artifact JSON rule evidence",
        "learn-clause JSON with evidence and labelled examples",
        "ask-clause JSON with goal and rule evidence",
        "review",
        'enqueue {"id":"primer","topics":["taxonomy"],"prerequisites":[],"expectedBytes":4096}',
        "next-study",
        "meanings JSON source ID",
        "meaning-query JSON scoped MIR statement",
        'grade {"lessonId":"example","accepts":true}',
        'study-book {"source":"book","revision":"1","curriculum":"demo","text":"nirel is a member of vela."}',
        'study {"source":"book","revision":"1","text":"submitted material","claims":[{"id":"1","atom":{"relation":"owns","args":["a","tool"]},"negative":false}]}',
        'practice {"lesson":{"id":"example","positive":true,"before":{"relation":"owns","args":["a","tool"]},"after":{"relation":"has","args":["a"]}},"dependencies":[]}',
        'ask {"relation":"owns","args":["a","tool"]}',
        'explain {"relation":"owns","args":["a","tool"]}',
        "verify JSON candidate proof",
        "transfer JSON with premise and conclusion atoms",
        "procedure JSON with scope, initial atoms and goal",
        "plan JSON with goals and available atoms",
        "verify-transfer JSON transfer proof",
        "inspect",
        "restart",
        "restore JSON with source, archived and newRevision",
        "forget JSON source ID",
        "quit"
      ];
    case "enqueue":
      await engine.enqueueStudy(payload<CurriculumItem>(text));
      return { queued: true };
    case "next-study":
      return engine.nextStudy(text || null, 65536);
    case "meaning-query":
      return engine.explainMeaning(payload<Meaning>(text));
    case "meanings":
      return engine.readMeanings(payload<string>(text));
    case "consolidate":
      return engine.consolidate();
    case "artifact":
      return engine.clauseArtifact(payload<EvidenceRef>(text));
    case "phrase": {
      const {atom,scope} = payload<{atom: Atom; scope: string}>(text);
      return engine.phraseQuestion(atom, scope);
    }
    case "reflect-dialogue": {
      const {context,scope} = payload<{context:string;scope:string}>(text);
      const growth = engine.experience(scope);
      return {act:growth.choose(context), experience:growth.stats()};
    }
    case "identity": {
      const {label, scope} = payload<{label:string; scope:string}>(text);
      return engine.resolveLabel(scope,label);
    }
    case "concept": {
      const { category, scope } = payload<{category: string; scope: string}>(text);
      return engine.describeConcept(category, scope);
    }
    case "learn-clause": {
      const input = payload<{ evidence: EvidenceRef; examples: Parameters<typeof engine.learnClause>[1] }>(text);
      return engine.learnClause(input.evidence, input.examples);
    }
    case "ask-clause": {
      const input = payload<{ goal: Atom; rule: EvidenceRef }>(text);
      return engine.explainClause(input.goal, input.rule);
    }
    case "review":
      return engine.nextExercise();
    case "grade": {
      const answer = payload<{ lessonId: string; accepts: boolean }>(text);
      return engine.gradeExercise(answer.lessonId, answer.accepts);
    }
    case "spatial": {
      const points = payload<{ left: Parameters<typeof Genesis.spatialRelation>[0]; right: Parameters<typeof Genesis.spatialRelation>[1] }>(text);
      return Genesis.spatialRelation(points.left, points.right);
    }
    case "chat": {
      const result = await handleStudyCommand(engine,"chat",text);
      if (result !== undefined) { dialogue.reset(); return result; }
      return dialogue.answer(text) ?? "Unrecognized question";
    }
    case "genesis":
      return { version: Genesis.version, primitives: Genesis.primitives };
    case "study": {
      const { claims, ...document } =
        payload<Document & { claims: Extraction[] }>(text);
      return { reported: await runtime.ingest(document, () => claims) };
    }
    case "study-book": {
      const { curriculum, ...document } = payload<Document & { curriculum: string }>(text);
      return runtime.studyTaxonomy(document, curriculum);
    }
    case "practice": {
      const { lesson, dependencies } = payload<{ lesson: Lesson; dependencies?: EvidenceRef[] }>(text);
      await engine.practice(lesson, dependencies);
      return { candidates: engine.candidates() };
    }
    case "ask":
      return engine.query(payload<Atom>(text));
    case "explain":
      return engine.explainCandidates(payload<Atom>(text));
    case "procedure": {
      const {scope, initial, goal} = payload<{scope: string; initial: Atom[]; goal: Atom}>(text);
      return engine.composeProcedure(scope, initial, goal);
    }
    case "plan": {
      const { goals, available } = payload<{ goals: Atom[]; available: Atom[] }>(text);
      return engine.planProcedure(goals, available);
    }
    case "transfer": {
      const { premise, conclusion } = payload<{ premise: Atom; conclusion: Atom }>(text);
      return engine.explainTransfer(premise, conclusion);
    }
    case "verify-transfer":
      return { valid: engine.verifyTransfer(payload<Parameters<typeof engine.verifyTransfer>[0]>(text)) };
    case "verify":
      return { valid: engine.verifyCandidate(payload<CandidateProof>(text)) };
    case "inspect":
      return { memory: engine.exportSnapshot(), candidates: engine.candidates(), nextGap: engine.nextGap() };
    case "restore": {
      const {source, archived, newRevision} = payload<{source: string; archived: string; newRevision: string}>(text);
      await engine.restoreRevision(source, archived, newRevision);
      return { revision: newRevision };
    }
    case "restart":
      await engine.open();
      dialogue.reset();
      return { reopened: true };
    case "forget":
      await engine.forget(payload<string>(text));
      return { forgotten: true };
    default:
      throw new Error("Unknown command");
  }
}

try {
  for await (const line of terminal) {
    if (line.trim() === "quit") break;
    if (!line.trim()) continue;
    try {
      console.log(JSON.stringify(await execute(line)));
    } catch (error) {
      console.error(error instanceof Error ? error.message : String(error));
    }
  }
} finally {
  terminal.close();
  runtime.close();
}
