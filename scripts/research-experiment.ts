import { mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openResearchRuntime } from "../src/developmental/node-runtime.ts";
import type { Lesson } from "../src/developmental/v2.ts";

// Developer-authored demonstration. The runtime is never given the test outcomes.
const modes = ["frozen", "retrieval", "facts", "independent", "teacher-assisted"] as const;
const premise = (name: string) => ({ relation: "has-oruvi-seal", args: [name] });
const conclusion = (name: string) => ({ relation: "can-enter-vela", args: [name] });
const examples = ["vessi", "ravu", "temo"].map((name): Lesson => ({
  id: name, positive: true, before: premise(name), after: conclusion(name)
}));
const unseen = ["nirel", "sava", "orrin"];
const directory = mkdtempSync(join(tmpdir(), "mindbot-experiment-"));
const results = [];

try {
  for (const mode of modes) {
    const initialCpu = process.cpuUsage();
    const started = performance.now();
    const database = join(directory, mode + ".sqlite");
    const options = { database, namespace: "oruvi" };
    let runtime = await openResearchRuntime(options);
    let teacherCalls = 0;
    let retrieval: string | undefined;
    try {
      const score = () => ({
        transferred: unseen.filter(name =>
          runtime.engine.explainCandidates(premise(name)).some(proof =>
            proof.conclusion.relation === conclusion(name).relation &&
            proof.conclusion.args[0] === name && runtime.engine.verifyCandidate(proof)
          )
        ).length,
        reportedConclusions: unseen.filter(name =>
          runtime.engine.query(conclusion(name)).state === "positive-support"
        ).length,
        retrievalAvailable: retrieval !== undefined
      });
      const before = score();
      if (mode === "retrieval") retrieval = examples.map(example => example.id).join("\n");
      if (mode !== "frozen" && mode !== "retrieval") {
        await runtime.engine.study(examples.flatMap(example => [
          { id: example.id + "-premise", source: "curriculum", revision: "1", atom: example.before, negative: false },
          { id: example.id + "-conclusion", source: "curriculum", revision: "1", atom: example.after, negative: false }
        ]));
      }
      if (mode === "independent" || mode === "teacher-assisted") {
        let learning = examples;
        if (mode === "teacher-assisted") {
          runtime.engine.setMentor(async () => {
            teacherCalls++;
            return examples;
          });
          learning = await runtime.engine.requestLesson(premise("training"));
        }
        for (const lesson of learning) {
          await runtime.engine.practice(lesson, [
            { id: lesson.id + "-premise", source: "curriculum", revision: "1" },
            { id: lesson.id + "-conclusion", source: "curriculum", revision: "1" }
          ]);
        }
      }
      runtime.engine.setMentor();
      retrieval = undefined;
      await runtime.engine.study(unseen.map(id => ({
        id, source: "observations", revision: "1", atom: premise(id), negative: false
      })));
      const closedBook = score();
      runtime.close();
      runtime = await openResearchRuntime(options);
      const restarted = score();
      await runtime.engine.study([{
        id: "contradiction", source: "correction", revision: "1", atom: premise(unseen[0]), negative: true
      }]);
      const contradicted = score();
      await runtime.engine.forget("curriculum");
      const forgotten = score();
      results.push({
        mode, before, closedBook, restarted, contradicted, forgotten, teacherCalls,
        elapsedMs: Number((performance.now() - started).toFixed(2)),
        cpuMicroseconds: process.cpuUsage(initialCpu),
        processRssBytes: process.memoryUsage.rss(),
        databaseBytes: statSync(database).size
      });
    } finally {
      runtime.close();
    }
  }
  console.log(JSON.stringify({ tests: unseen.length, qualification: false, results }, null, 2));
} finally {
  rmSync(directory, { recursive: true, force: true });
}
