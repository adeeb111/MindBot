/* A short tour of the MindBot V2 SDK. Run: node examples/sdk-quickstart.ts */
import { readFileSync } from "node:fs";
import { MindBot, type EducationPackage } from "../src/sdk/mind.ts";

export async function quickstart() {
  /* 1. Open a mind on a store. An app passes its own store; this one keeps everything in memory. */
  const mind = await MindBot.open(MindBot.memoryStore());

  /* 2. Install the foundational packages by their pinned digests. */
  const manifest = JSON.parse(readFileSync(new URL("../education/manifest.json", import.meta.url), "utf8"));
  const packages = manifest.packages.map((row: { file: string }) =>
    ({ package: JSON.parse(readFileSync(new URL("../education/" + row.file, import.meta.url), "utf8")) as EducationPackage }));
  const pinned = new Map<string, string>(manifest.packages.map((row: { id: string; digest: string }) => [row.id, row.digest]));
  await MindBot.packages.installAll(mind, packages, p => ({ pinnedDigest: pinned.get(p.id)! }));

  /* 3. Ask in plain English. */
  const talk = new MindBot.conversation.Conversation(mind, {
    phrases: [{ kind: "noun", phrase: "capital of", relation: "capital-of" }], names: {} });
  const answer = talk.turn("Is Ottawa the capital of Canada?").text;

  /* 4. Read a document the user opened and see what it says. */
  const units = MindBot.perception.readFormat({ source: "notes", revision: "1", format: "markdown", text: "# Trip\n\nThe train leaves at 9." }).units;

  /* 5. Convert a measure with dimension checks. */
  const speed = MindBot.units.convert({ value: 36, unit: "km/h" }, "m/s");

  return { answer, units: units.map(u => u.text), speed: speed.value };
}

if (import.meta.url === `file://${process.argv[1]}`) console.log(await quickstart());
