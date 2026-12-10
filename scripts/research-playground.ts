import { createInterface } from "node:readline";
import { stdin, stdout } from "node:process";
import { Genesis, type Atom, type Lesson, type EvidenceRef, type CandidateProof } from "../src/developmental/v2.ts";
import { openResearchRuntime, type Extraction, type Document } from "../src/developmental/node-runtime.ts";

const [database, namespace = "research"] = process.argv.slice(2);
if (!database) throw new Error("Usage: npm run research -- DATABASE [NAMESPACE]");

const runtime = await openResearchRuntime({ database, namespace });
const { engine } = runtime;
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
        "genesis",
        'study-book {"source":"book","revision":"1","curriculum":"demo","text":"nirel is a member of vela."}',
        'study {"source":"book","revision":"1","text":"submitted material","claims":[{"id":"1","atom":{"relation":"owns","args":["a","tool"]},"negative":false}]}',
        'practice {"lesson":{"id":"example","positive":true,"before":{"relation":"owns","args":["a","tool"]},"after":{"relation":"has","args":["a"]}},"dependencies":[]}',
        'ask {"relation":"owns","args":["a","tool"]}',
        'explain {"relation":"owns","args":["a","tool"]}',
        "verify JSON candidate proof",
        "inspect",
        "restart",
        "forget JSON source ID",
        "quit"
      ];
    case "genesis":
      return { version: Genesis.version, primitives: Genesis.primitives };
    case "study": {
      const { source, revision, text: material, claims } =
        payload<{ source: string; revision: string; text: string; claims: Extraction[] }>(text);
      return { reported: await runtime.ingest({ source, revision, text: material }, () => claims) };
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
    case "verify":
      return { valid: engine.verifyCandidate(payload<CandidateProof>(text)) };
    case "inspect":
      return { memory: engine.exportSnapshot(), candidates: engine.candidates(), nextGap: engine.nextGap() };
    case "restart":
      await engine.open();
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
