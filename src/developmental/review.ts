/* Review by people: what only a native speaker or a subject expert can check.

     packages + grammar packs ──▶ reviewQueue() ──▶ review-queue.json ──▶ a person marks each item
                                                                           correct, or wrong with a fix,
                                                                           and signs with name, role and date
     education/reviews.json ◀── mergeReviews() ◀── checkVerdicts() (rejects malformed, unsigned or stale verdicts)

   Every item carries a digest of what was shown, so a review counts only for the exact sentence, form or fact the
   person saw: when a package changes that item, its old review no longer applies. Reviews are kept beside the
   packages (education/reviews.json), not inside them, so a review never changes a package's pinned digest.
   Nothing here makes up a review: the file ships empty, and only an import of a person's signed verdicts adds one. */
import type { EducationPackage } from "./package.ts";

export const QUEUE_FORMAT = "mindbot-review-queue";
export const REVIEWS_FORMAT = "mindbot-reviews";
export type ReviewRole = "native-speaker" | "subject-expert";
export type QueueItem = {
  /** "<pack or package>:<item>" */
  id: string;
  digest: string;
  kind: "sentence" | "form" | "fact";
  pack: string;
  lang?: string;
  /** what the person reads and judges */
  text: string;
  /** what it is meant to say */
  meaning: string;
  role: ReviewRole;
};
export type ReviewQueue = { format: typeof QUEUE_FORMAT; version: 1; created: string; items: QueueItem[] };
export type Verdict = { id: string; digest: string; verdict: "correct" | "wrong"; fix?: string; reviewer: string; role: ReviewRole; date: string };
export type ReviewFile = { format: typeof REVIEWS_FORMAT; version: 1; reviews: Verdict[] };

export const emptyReviews = (): ReviewFile => ({ format: REVIEWS_FORMAT, version: 1, reviews: [] });

/** A short digest of what was shown (FNV-1a, 64 bits as two 32-bit halves): enough to tell an edited item from the
 *  one reviewed. */
export function itemDigest(parts: readonly unknown[]): string {
  const text = JSON.stringify(parts);
  let a = 0x811c9dc5, b = 0x01000193 ^ text.length;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 0x01000193) >>> 0;
    b = Math.imul(b ^ c, 0x5bd1e995) >>> 0;
  }
  return a.toString(16).padStart(8, "0") + b.toString(16).padStart(8, "0");
}

const plainMeaning = (m: { predicate: string; roles: Record<string, string>; polarity?: string; act?: string; modality?: string }) =>
  `${m.predicate}(${Object.entries(m.roles).map(([r, v]) => `${r}: ${v}`).join(", ")})` +
  (m.polarity === "negative" ? ", negative" : "") + (m.act && m.act !== "state" ? `, ${m.act}` : "") + (m.modality && m.modality !== "asserted" ? `, ${m.modality}` : "");

/** Items from the education packages: English lessons for native speakers, facts for subject experts. */
export function packageItems(packages: readonly EducationPackage[], perPackage = Infinity): QueueItem[] {
  const out: QueueItem[] = [];
  for (const p of packages) {
    let n = 0;
    for (const o of (p.language ?? []) as { id: string; lang?: string; text?: string; meaning?: Parameters<typeof plainMeaning>[0] }[]) {
      if (n >= perPackage || !o.text || !o.meaning) continue;
      const meaning = plainMeaning(o.meaning);
      out.push({ id: `${p.id}:${o.id}`, digest: itemDigest([o.text, o.meaning]), kind: "sentence", pack: p.id, ...(o.lang ? { lang: o.lang } : {}), text: o.text, meaning, role: "native-speaker" });
      n++;
    }
    n = 0;
    for (const f of p.facts) {
      if (n++ >= perPackage) break;
      const text = `${f.negative ? "not " : ""}${f.atom.relation}(${f.atom.args.join(", ")})`;
      out.push({ id: `${p.id}:${f.id}`, digest: itemDigest([f.atom, !!f.negative]), kind: "fact", pack: p.id, text, meaning: `${p.title}: ${text}`, role: "subject-expert" });
    }
  }
  return out;
}

type Pack2Like = { engine?: number; code?: string; name?: string; irregular?: Record<string, Record<string, Record<string, string>>> };
/** Items from the grammar packs: irregular verb forms as the pack writes them, for native speakers of that language,
 *  and sentences the pack builds from them (speaker as subject), with what each is meant to say. */
export function grammarItems(packs: Readonly<Record<string, unknown>>, generate: (lang: string, verb: string, tense: string, negative: boolean) => string | null, perPack = 24): QueueItem[] {
  const out: QueueItem[] = [];
  for (const [lang, raw] of Object.entries(packs)) {
    const pack = raw as Pack2Like;
    if (pack.engine !== 2 || !pack.irregular) continue;
    const id = `grammar-${lang}`;
    let n = 0;
    for (const [verb, tables] of Object.entries(pack.irregular)) {
      let forms1 = 0;
      for (const [table, forms] of Object.entries(tables)) for (const [agree, form] of Object.entries(forms)) {
        /* a few forms of each verb, so the sample reaches more verbs and their sentences */
        if (n >= perPack || forms1++ >= 4) break;
        out.push({ id: `${id}:form.${verb}.${table}.${agree}`, digest: itemDigest([verb, table, agree, form]), kind: "form", pack: id, lang, text: form,
          meaning: `${verb}, ${table}, ${agree}`, role: "native-speaker" });
        n++;
      }
      for (const [tense, negative] of [["present", false], ["past", true]] as const) {
        if (n >= perPack) break;
        const sentence = generate(lang, verb, tense, negative);
        if (!sentence) continue;
        out.push({ id: `${id}:sentence.${verb}.${tense}${negative ? ".neg" : ""}`, digest: itemDigest([verb, tense, negative, sentence]), kind: "sentence", pack: id, lang, text: sentence,
          meaning: `speaker + ${verb}, ${tense}${negative ? ", negative" : ""}`, role: "native-speaker" });
        n++;
      }
      if (n >= perPack) break;
    }
  }
  return out;
}

export function reviewQueue(items: QueueItem[], created: string): ReviewQueue {
  return { format: QUEUE_FORMAT, version: 1, created, items };
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const own = (v: unknown, keys: string[], optional: string[] = []): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v) && keys.every(k => Object.hasOwn(v, k)) &&
  Object.keys(v).every(k => keys.includes(k) || optional.includes(k));

/** Checks a reviewer's file of verdicts against the queue it answers. A verdict is taken only when it names an item
 *  of the queue with the same digest, says correct or wrong, gives a fix when wrong, is signed with a name and a role
 *  and carries a real date not in the future. Everything else is listed in `errors` and taken nowhere. */
export function checkVerdicts(queue: ReviewQueue, file: unknown, today: string): { accepted: Verdict[]; errors: string[] } {
  const errors: string[] = [], accepted: Verdict[] = [];
  if (!own(file, ["format", "version", "reviews"]) || file.format !== REVIEWS_FORMAT || file.version !== 1 || !Array.isArray(file.reviews))
    return { accepted, errors: ["not a review file (format mindbot-reviews, version 1, reviews: [...])"] };
  if (file.reviews.length > 5000) return { accepted, errors: ["too many reviews in one file (5,000 at most)"] };
  const items = new Map(queue.items.map(i => [i.id, i]));
  const seen = new Set<string>();
  file.reviews.forEach((r: unknown, n: number) => {
    const at = `review ${n + 1}`;
    if (!own(r, ["id", "digest", "verdict", "reviewer", "role", "date"], ["fix"])) return errors.push(`${at}: unexpected or missing fields`);
    const item = typeof r.id === "string" ? items.get(r.id) : undefined;
    if (!item) return errors.push(`${at}: no such item in the queue`);
    if (r.digest !== item.digest) return errors.push(`${at}: the item changed since it was exported (digest)`);
    if (r.verdict !== "correct" && r.verdict !== "wrong") return errors.push(`${at}: verdict must be correct or wrong`);
    if (r.verdict === "wrong" && (typeof r.fix !== "string" || !r.fix.trim() || r.fix.length > 500)) return errors.push(`${at}: a wrong verdict needs a fix (500 characters at most)`);
    if (r.verdict === "correct" && r.fix !== undefined) return errors.push(`${at}: a correct verdict takes no fix`);
    if (typeof r.reviewer !== "string" || r.reviewer.trim().length < 2 || r.reviewer.length > 80) return errors.push(`${at}: unsigned (reviewer name missing)`);
    if (r.role !== "native-speaker" && r.role !== "subject-expert") return errors.push(`${at}: role must be native-speaker or subject-expert`);
    if (r.role !== item.role) return errors.push(`${at}: this item needs a ${item.role}`);
    if (typeof r.date !== "string" || !DATE.test(r.date) || Number.isNaN(Date.parse(r.date + "T00:00:00Z")) || new Date(r.date + "T00:00:00Z").toISOString().slice(0, 10) !== r.date || r.date > today)
      return errors.push(`${at}: date must be a real YYYY-MM-DD, not in the future`);
    const key = `${r.id}\u0000${r.reviewer.trim()}`;
    if (seen.has(key)) return errors.push(`${at}: the same reviewer twice for one item`);
    seen.add(key);
    accepted.push({ id: r.id as string, digest: r.digest as string, verdict: r.verdict, ...(r.verdict === "wrong" ? { fix: (r.fix as string).trim() } : {}),
      reviewer: r.reviewer.trim(), role: r.role, date: r.date });
    return accepted.length;
  });
  return { accepted, errors };
}

/** Adds verdicts to the kept reviews: a reviewer's newer verdict on the same item replaces their older one. */
export function mergeReviews(kept: ReviewFile, add: readonly Verdict[]): ReviewFile {
  const key = (v: Verdict) => `${v.id}\u0000${v.reviewer}`;
  const byKey = new Map(kept.reviews.map(v => [key(v), v]));
  for (const v of add) byKey.set(key(v), v);
  return { format: REVIEWS_FORMAT, version: 1, reviews: [...byKey.values()].sort((a, b) => a.id.localeCompare(b.id) || a.reviewer.localeCompare(b.reviewer)) };
}

/** The `reviewed` metadata for one package's items: only reviews whose digest matches the item as it is now. */
export function reviewedOf(reviews: ReviewFile, items: readonly QueueItem[], pack: string): Map<string, { correct: number; wrong: number; reviewers: string[]; fixes: string[] }> {
  const current = new Map(items.filter(i => i.pack === pack).map(i => [i.id, i.digest]));
  const out = new Map<string, { correct: number; wrong: number; reviewers: string[]; fixes: string[] }>();
  for (const v of reviews.reviews) {
    if (current.get(v.id) !== v.digest) continue;
    const row = out.get(v.id) ?? { correct: 0, wrong: 0, reviewers: [], fixes: [] };
    if (v.verdict === "correct") row.correct++; else { row.wrong++; row.fixes.push(v.fix!); }
    row.reviewers.push(v.reviewer);
    out.set(v.id, row);
  }
  return out;
}
