import { extractStudyClaim } from "./scholar.ts";
import { extractTaxonomy } from "./pipeline.ts";
import { identifier, type Meaning } from "./mir.ts";
import type { Fact, MindBotV2 } from "./v2.ts";

export type Document = { authority?: string; extractionConfidence?: number; curriculumItem?: string; origin?: string; scope?: string; source: string; revision: string; text: string };
export type Extraction = Pick<Fact, "id" | "atom" | "negative" | "span"> | { id: string; meaning: Meaning };
type Digest = (text: string) => string | Promise<string>;

function checkDocument(document: Document) {
  if (!document || !identifier(document.source) || !identifier(document.revision) ||
      typeof document.text !== "string" || document.text.length > 65536 ||
      new TextEncoder().encode(document.text).byteLength > 65536) {
    throw new Error("Invalid document or document byte budget");
  }
}

export async function studyDocument(
  engine: MindBotV2,
  document: Document,
  hash: Digest,
  extract: (text: string) => readonly Extraction[] | Promise<readonly Extraction[]>,
  canCommit: () => boolean = () => true
) {
  checkDocument(document);
  const { source, revision, text } = document;
  const origin = document.origin ?? source;
  const scope = document.scope ?? source;
  if (!identifier(origin) || !identifier(scope)) throw Error("Invalid source provenance");
  const observedAt = Date.now();
  const claims = await extract(text);
  if (!Array.isArray(claims) || claims.length > 512) throw new Error("Extraction budget");
  const digest = await hash(text);
  const facts: Fact[] = [];
  const meanings: { id: string; source: string; revision: string; meaning: Meaning }[] = [];
  for (const claim of claims) {
    if ("meaning" in claim) {
      meanings.push({ id: claim.id, source, revision, meaning: claim.meaning });
    } else {
      const { id, atom, negative, span } = claim;
      facts.push({ id, atom, negative, source, revision, provenance: { origin, scope, observedAt, ...(document.authority === undefined ? {} : {authority:document.authority}),
        ...(document.extractionConfidence === undefined ? {} : {extractionConfidence:document.extractionConfidence}), extraction: "adapter" },
        ...(span === undefined ? {} : { span }) });
    }
  }
  if (!canCommit()) throw Error("Study turn interrupted");
  await engine.replaceSource({ source, revision, digest }, facts, meanings, document.curriculumItem);
  return claims.length;
}

export async function studyTaxonomy(engine: MindBotV2, document: Document, curriculum: string, hash: Digest, canCommit?: () => boolean) {
  if (typeof curriculum !== "string" || !/^[a-z0-9-]{1,24}$/.test(curriculum)) {
    throw new Error("Invalid controlled curriculum identity");
  }
  let unresolved = 0;
  const reported = await studyDocument(engine, { ...document, scope: document.scope ?? curriculum }, hash, async text => {
    const extraction = extractTaxonomy({ id: document.source, revision: document.revision, text });
    unresolved = extraction.unresolved;
    const taxonomy: Pick<Fact, "id" | "atom" | "negative" | "span">[] = await Promise.all(extraction.edges.map(async edge => ({
      id: await hash(edge.id),
      span: "Line " + edge.source.span,
      atom: {
        relation: edge.predicate,
        args: [
          curriculum + (edge.predicate === "member" ? ":individual:" : ":class:") + edge.subject,
          curriculum + ":class:" + edge.object
        ]
      },
      negative: edge.negative
    })));
    const consumed = new Set(extraction.edges.map(edge => Number(edge.source.span)));
    const lines = text.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      if (consumed.has(i + 1)) continue;
      const claim = extractStudyClaim(lines[i], { id: document.source, revision: document.revision, line: i + 1 });
      if (!claim) continue;
      const relation = claim.relation === "is-a" ? "member" : claim.relation;
      taxonomy.push({
        id: await hash(JSON.stringify([document.source, document.revision, i])),
        span: "Line " + (i + 1), negative: false,
        atom: { relation, args: [
          curriculum + ":individual:" + claim.subject,
          curriculum + (relation === "member" ? ":class:" : ":term:") + claim.object
        ] }
      });
      unresolved--;
    }
    return taxonomy;
  }, canCommit);
  return { reported, unresolved };
}
