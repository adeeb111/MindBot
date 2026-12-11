/* The facts added in maths 1.1.2, science 1.1.2 and geography 1.1.1, installed by pinned digest, and asked through the
   bot's normal Ask flow. */
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { MindBotV2 } from "../src/developmental/v2";
import { installAll, type EducationPackage } from "../src/developmental/package";
import { createMindBot } from "../src/index";

const manifest = JSON.parse(readFileSync(new URL("../education/manifest.json", import.meta.url), "utf8")) as { packages: { file: string; id: string; digest: string; release: string }[] };
const load = (file: string) => JSON.parse(readFileSync(new URL("../education/" + file, import.meta.url), "utf8")) as EducationPackage;

it("installs the deeper releases and answers from them", async () => {
  const mind = new MindBotV2({ load: async () => null, save: async () => undefined });
  await mind.open();
  const pinned = new Map(manifest.packages.map(r => [r.id, r.digest]));
  await installAll(mind, manifest.packages.map(r => ({ package: load(r.file) })), p => ({ pinnedDigest: pinned.get(p.id) }));
  expect(Object.fromEntries(manifest.packages.map(r => [r.id, r.release]))).toMatchObject({ "foundations-maths": "1.1.2", "foundations-science": "1.1.2", "foundations-geography": "1.1.1" });
  const yes = (relation: string, ...args: string[]) => expect(mind.query({ relation, args }).state, relation + " " + args.join(" ")).toBe("positive-support");
  yes("chemical-symbol", "zinc", "Zn"); yes("atomic-number", "uranium", "92"); yes("atomic-number", "fluorine", "9");
  yes("capital-of", "kuala-lumpur", "malaysia"); yes("located-in", "belize", "north-america"); yes("member", "moldova", "country");
  yes("squared", "17", "289"); yes("square-root", "400", "20"); yes("cubed", "12", "1728"); yes("factorial", "5", "120");
  expect(mind.query({ relation: "atomic-number", args: ["zinc", "31"] }).state).not.toBe("positive-support");
});

it("Ask answers the new capitals and elements from MindBot's built-in knowledge", async () => {
  const bot = createMindBot({ space: "deeper" });
  const src = { docs: [], attached: [], model: false } as never;
  const say = async (q: string) => JSON.stringify(await bot.respond(q, src));
  expect(await say("What is the capital of Malaysia?")).toMatch(/Kuala Lumpur/);
  expect(await say("What is the capital of Belarus?")).toMatch(/Minsk/);
  expect(await say("What is the chemical symbol of zinc?")).toMatch(/Zn/);
});
