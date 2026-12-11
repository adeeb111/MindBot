/* The slim general-knowledge index, made by installing the pinned packages into a V2 mind (general.ts indexOf). */
import { readFileSync } from "node:fs";
import { MindBotV2 } from "../src/developmental/v2.ts";
import { installAll, type EducationPackage } from "../src/developmental/package.ts";
import { indexOf, pinnedRows, type GeneralIndex } from "../src/general.ts";

export async function buildIndex(): Promise<GeneralIndex> {
  const rows = await pinnedRows();
  const manifest = JSON.parse(readFileSync(new URL("../education/manifest.json", import.meta.url), "utf8")) as { packages: { id: string; file: string }[] };
  const file = new Map(manifest.packages.map(p => [p.id, p.file]));
  const pkgs = rows.map(r => ({ package: JSON.parse(readFileSync(new URL("../education/" + file.get(r.id), import.meta.url), "utf8")) as EducationPackage }));
  const mind = new MindBotV2({ load: async () => null, save: async () => undefined });
  await mind.open();
  await installAll(mind, pkgs, p => ({ pinnedDigest: rows.find(r => r.id === p.id)!.digest }));
  return indexOf(mind, pkgs, Object.fromEntries(rows.map(r => [r.id, r.digest])));
}
