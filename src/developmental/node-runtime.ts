import { Cortex } from "./cortex.ts";
import { createHash } from "node:crypto";
import { MindBotV2, type Fact } from "./v2.ts";
import { extractTaxonomy } from "./pipeline.ts";
import { identifier } from "./mir.ts";
import { SQLiteStore } from "./sqlite-store.ts";

export type Document = {
  source: string;
  revision: string;
  text: string;
};

export type Extraction = Pick<Fact, "id" | "atom" | "negative">;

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
  async function ingest(document: Document, extract: (text: string) => readonly Extraction[]) {
    if (!document || !identifier(document.source) || !identifier(document.revision) ||
        typeof document.text !== "string" || Buffer.byteLength(document.text) > 65536) {
      throw new Error("Invalid document or document byte budget");
    }
    const { source, revision, text } = document;
    const claims = extract(text);
    if (!Array.isArray(claims) || claims.length > 512) throw new Error("Extraction budget");
    const digest = createHash("sha256").update(text).digest("hex");
    await engine.replaceSource({ source, revision, digest }, claims.map(({ id, atom, negative }) => ({
      id, atom, negative, source, revision
    })));
    return claims.length;
  }

  return {
    engine,
    cortex: new Cortex(),
    ingest,
    async studyTaxonomy(document: Document, curriculum: string) {
      if (typeof curriculum !== "string" || !/^[a-z0-9-]{1,24}$/.test(curriculum)) {
        throw new Error("Invalid controlled curriculum identity");
      }
      let unresolved = 0;
      const reported = await ingest(document, () => {
        const extraction = extractTaxonomy({
          id: document.source, revision: document.revision, text: document.text
        });
        unresolved = extraction.unresolved;
        return extraction.edges.map(edge => ({
          id: createHash("sha256").update(edge.id).digest("hex"),
          atom: {
            relation: edge.predicate,
            args: [
              curriculum + (edge.predicate === "member" ? ":individual:" : ":class:") + edge.subject,
              curriculum + ":class:" + edge.object
            ]
          },
          negative: edge.negative
        }));
      });
      return { reported, unresolved };
    },
    close() {
      store.close();
    }
  };
}
