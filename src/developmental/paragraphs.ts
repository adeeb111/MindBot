/* Scholar for ordinary paragraphs: reads plain English prose, sentence by sentence, and keeps what it can read
   safely. It knows a small set of sentence shapes and leaves every other sentence alone, so a sentence it can't read
   never becomes a wrong fact. Across documents it counts how many independent documents say each thing and keeps
   claims that disagree apart instead of picking one. */
import { sentences } from "./script.ts";

export type ProseClaim = { subject: string; relation: "is-a" | "has" | "uses" | "part-of" | "located-in" | "defined-as"; object: string; negative: boolean; doc: string; revision: string; sentence: number; /** which part of the document (a page, a line) the sentence is in, when it was read part by part */ unit?: number };
export type Skipped = { sentence: number; why: "hedged" | "too-long" | "no-shape" | "question" };

const STOP = new Set(["it", "this", "that", "they", "he", "she", "we", "you", "there", "which", "what", "who", "these", "those", "some", "many", "most", "all", "each", "every", "one"]);
const HEDGE = /\b(may|might|could|probably|possibly|perhaps|likely|seems|appears|reportedly|allegedly|sometimes|often|usually|rarely)\b/i;

function phrase(raw: string): string | undefined {
  const t = raw.trim().toLowerCase().replace(/^(the|a|an)\s+/, "").replace(/\s+/g, " ");
  if (!/^[a-z][a-z0-9-]*(?: [a-z][a-z0-9-]*){0,4}$/.test(t)) return undefined;
  if (t.split(" ").some(w => STOP.has(w))) return undefined;
  return t;
}
/** Plural to singular for regular English nouns; leaves words it isn't sure about as they are. */
function singular(word: string): string {
  const parts = word.split(" "), last = parts.pop()!;
  let one = last;
  if (/[^aeiou]ies$/.test(last)) one = last.slice(0, -3) + "y";
  else if (/(ch|sh|ss|x|z)es$/.test(last)) one = last.slice(0, -2);
  else if (/[^su]s$/.test(last)) one = last.slice(0, -1);
  return [...parts, one].join(" ");
}

/** A name as a claim keeps it: lower case, no leading article, at most five plain words; undefined when it isn't
    one (a pronoun, a number, punctuation). The singular too, for "whales" against "whale". */
export function nounPhrase(raw: string): string[] {
  const p = phrase(raw);
  if (!p) return [];
  const one = singular(p);
  return one === p ? [p] : [p, one];
}

const SHAPES: { re: RegExp; relation: ProseClaim["relation"]; plural?: boolean }[] = [
  { re: /^(.+?) (is|are) (not )?(?:a kind of|a type of|a sort of|kinds of|types of) (.+)$/i, relation: "is-a" },
  { re: /^(.+?) (is) (not )?(?:a|an) (.+)$/i, relation: "is-a" },
  { re: /^(.+?) (are) (not )?(.+)$/i, relation: "is-a", plural: true },
  { re: /^(.+?) (is|are) (not )?(?:part of|a part of) (.+)$/i, relation: "part-of" },
  { re: /^(.+?) (is|are) (not )?(?:located in|found in|in) (.+)$/i, relation: "located-in" },
  { re: /^(.+?) (has|have) (no )?(.+)$/i, relation: "has" },
  { re: /^(.+?) (uses|use) (.+)$/i, relation: "uses" },
  { re: /^(.+?) (means|refers to) (.+)$/i, relation: "defined-as" },
  /* 8 to 10: more shapes, each as plain as the ones above */
  { re: /^(.+?) (is|are) (not )?defined as (.+)$/i, relation: "defined-as" },
  { re: /^(.+?) (stands for|stand for) (.+)$/i, relation: "defined-as" },
  { re: /^(.+?) (contains|contain) (.+)$/i, relation: "has" },
];

/** The sentence a claim came from, by its number, as readProse counted them. */
export function sentenceAt(text: string, n: number): string | undefined { return sentences(text, 4096)[n]?.trim(); }

export function readProse(doc: { id: string; revision: string; text: string }): { claims: ProseClaim[]; skipped: Skipped[] } {
  if (!doc.id || !doc.revision || doc.text.length > 262144) throw new Error("Invalid document");
  const claims: ProseClaim[] = [], skipped: Skipped[] = [];
  sentences(doc.text, 4096).forEach((raw, i) => {
    const sentence = raw.replace(/[.!]+$/, "").trim();
    if (raw.endsWith("?")) { skipped.push({ sentence: i, why: "question" }); return; }
    if (sentence.length > 160) { skipped.push({ sentence: i, why: "too-long" }); return; }
    if (HEDGE.test(sentence)) { skipped.push({ sentence: i, why: "hedged" }); return; }
    /* A part-of or located-in shape is more specific than plain "is a", so try those first. */
    const order = [SHAPES[8], SHAPES[0], SHAPES[3], SHAPES[4], SHAPES[1], SHAPES[2], SHAPES[5], SHAPES[6], SHAPES[7], SHAPES[9], SHAPES[10]];
    for (const shape of order) {
      const m = shape.re.exec(sentence);
      if (!m) continue;
      const negated = m.length === 5 ? !!m[3] : false;
      const left = phrase(m[1]), right = phrase(m.length === 5 ? m[4] : m[3]);
      if (!left || !right || left === right) continue;
      if (shape.relation === "is-a" && shape.plural && /^(?:a|an|the)\b/i.test(m[4])) continue;
      const plural = m[2] === "are" || m[2] === "have" || m[2] === "use" || m[2] === "contain" || m[2] === "stand for";
      const subject = plural ? singular(left) : left;
      const object = shape.plural || (plural && shape.relation === "is-a") ? singular(right) : right;
      claims.push({ subject, relation: shape.relation, object, negative: negated, doc: doc.id, revision: doc.revision, sentence: i });
      return;
    }
    skipped.push({ sentence: i, why: "no-shape" });
  });
  return { claims, skipped };
}

export type Finding = { subject: string; relation: ProseClaim["relation"]; object: string; state: "supported" | "denied" | "disputed"; for: string[]; against: string[] };

/** Many documents. Each document counts once per claim, however many times it repeats it. */
export class Library {
  private docs = new Map<string, { revision: string; claims: ProseClaim[] }>();
  add(doc: { id: string; revision: string; text: string }) {
    if (this.docs.size >= 256 && !this.docs.has(doc.id)) throw new Error("Library budget exceeded");
    const read = readProse(doc);
    this.docs.set(doc.id, { revision: doc.revision, claims: read.claims });
    return { claims: read.claims.length, skipped: read.skipped.length };
  }
  /** Claims already read (readProse, part by part), kept for the document as it is at this revision. */
  keep(id: string, revision: string, claims: ProseClaim[]) {
    if (this.docs.size >= 256 && !this.docs.has(id)) throw new Error("Library budget exceeded");
    this.docs.set(id, { revision, claims });
  }
  /** The revision kept for a document, or undefined when it isn't kept. */
  revisionOf(id: string) { return this.docs.get(id)?.revision; }
  ids() { return [...this.docs.keys()]; }
  /** The claims kept for one document. */
  claimsOf(id: string): readonly ProseClaim[] { return this.docs.get(id)?.claims ?? []; }
  /** How many claims are kept, across all documents. */
  get size() { let n = 0; for (const d of this.docs.values()) n += d.claims.length; return n; }
  forget(id: string) { return this.docs.delete(id); }
  findings(minDocuments = 1): Finding[] {
    const rows = new Map<string, Finding>();
    for (const [id, d] of this.docs) for (const c of d.claims) {
      const k = [c.subject, c.relation, c.object].join("\u0001");
      const row = rows.get(k) ?? { subject: c.subject, relation: c.relation, object: c.object, state: "supported", for: [], against: [] };
      const side = c.negative ? row.against : row.for;
      if (!side.includes(id)) side.push(id);
      rows.set(k, row);
    }
    return [...rows.values()].map(r => ({ ...r, state: (r.for.length && r.against.length ? "disputed" : r.for.length ? "supported" : "denied") as Finding["state"] }))
      .filter(r => r.for.length + r.against.length >= minDocuments).sort((a, b) => (b.for.length + b.against.length) - (a.for.length + a.against.length) || a.subject.localeCompare(b.subject));
  }
  about(subject: string) { const s = subject.trim().toLowerCase(); return this.findings().filter(f => f.subject === s || f.object === s); }
}
