/* Writes src/general-index.json: the facts a V2 mind holds once the education packages pinned in
   education/manifest.json are installed, so Ask can answer general knowledge without installing them (general.ts).
   Run after education:manifest: node scripts/general-index.ts. tests/general-index.test.ts checks it is current. */
import { writeFileSync } from "node:fs";
import { buildIndex } from "./general-index-lib.ts";

const ix = await buildIndex();
writeFileSync(new URL("../src/general-index.json", import.meta.url), JSON.stringify(ix) + "\n");
console.log(`${ix.facts.split("\n").length} facts from ${Object.keys(ix.digests).length} packages`);
