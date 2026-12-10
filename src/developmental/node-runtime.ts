import { Cortex } from "./cortex.ts";
import { createHash } from "node:crypto";
import { MindBotV2 } from "./v2.ts";
import { studyDocument, studyTaxonomy, type Document, type Extraction } from "./study.ts";
import { SQLiteStore } from "./sqlite-store.ts";

export type { Document, Extraction } from "./study.ts";

export type RuntimeOptions = {
  database: string;
  namespace: string;
};

/** Explicit-input SDK entry point for the Node research runtime. */
export async function openResearchRuntime(options: RuntimeOptions) {
  const store = new SQLiteStore(options.database, options.namespace);
  const engine = new MindBotV2(store);
  try {
    await engine.open();
  } catch (error) {
    store.close();
    throw error;
  }
  const digest = (text: string) => createHash("sha256").update(text).digest("hex");
  return {
    engine,
    cortex: new Cortex(),
    ingest: (document: Document, extract: (text: string) => readonly Extraction[]) =>
      studyDocument(engine, document, digest, extract),
    studyTaxonomy: (document: Document, curriculum: string) =>
      studyTaxonomy(engine, document, curriculum, digest),
    close() {
      store.close();
    }
  };
}
