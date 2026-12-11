import { validateAtom, type Atom } from "./mir.ts";
import type { EvidenceRef, Fact } from "./v2.ts";

export type TaxonomyProof = { conclusion: Atom; steps: EvidenceRef[] };
const key = (a: Atom) => JSON.stringify([a.relation, a.args]);

/** Find one bounded membership or subclass path through undisputed reports. */
export function taxonomyProof(question: Atom, facts: readonly Fact[]): TaxonomyProof | undefined {
  validateAtom(question);
  if (!["member", "subclass"].includes(question.relation) || question.args.length !== 2 ||
      question.args[0] === question.args[1]) return undefined;

  const negative = new Set<string>();
  const outgoing = new Map<string, Fact[]>();
  for (const fact of facts) {
    const { atom } = fact;
    if (atom.args.length !== 2 || !["member", "subclass"].includes(atom.relation)) continue;
    if (fact.negative) {
      negative.add(key(atom));
    } else {
      const index = JSON.stringify([atom.relation, atom.args[0]]);
      const edges = outgoing.get(index) ?? [];
      edges.push(fact);
      outgoing.set(index, edges);
    }
  }
  if (negative.has(key(question))) return undefined;

  const [subject, goal] = question.args;
  const queue = [{ subject, relation: question.relation, steps: [] as EvidenceRef[] }];
  const seen = new Set<string>([JSON.stringify([question.relation, subject])]);
  let budget = 4096;
  for (const current of queue) {
    if (current.steps.length >= 16) continue;
    for (const fact of outgoing.get(JSON.stringify([current.relation, current.subject])) ?? []) {
      if (--budget < 0) return undefined;
      if (negative.has(key(fact.atom))) continue;
      const target = fact.atom.args[1];
      if (negative.has(key({ relation: question.relation, args: [subject, target] }))) continue;
      const steps = [...current.steps, { id: fact.id, source: fact.source, revision: fact.revision }];
      if (target === subject) continue;
      if (target === goal) return { conclusion: structuredClone(question), steps };
      const next = JSON.stringify(["subclass", target]);
      if (seen.has(next)) continue;
      seen.add(next);
      queue.push({ subject: target, relation: "subclass", steps });
    }
  }
  return undefined;
}

export function verifyTaxonomyProof(proof: TaxonomyProof, facts: readonly Fact[]): boolean {
  try {
    const { conclusion, steps } = proof;
    validateAtom(conclusion);
    if (!["member", "subclass"].includes(conclusion.relation) || conclusion.args.length !== 2 ||
        !Array.isArray(steps) || steps.length < 1 || steps.length > 16) return false;
    const [subject, goal] = conclusion.args;
    const negatives = new Set(facts.filter(f => f.negative).map(f => key(f.atom)));
    const indexed = new Map(facts.map(f => [JSON.stringify([f.source, f.revision, f.id]), f]));
    let current = subject;
    let relation = conclusion.relation;
    const visited = new Set([subject]);
    for (const ref of steps) {
      const fact = indexed.get(JSON.stringify([ref.source, ref.revision, ref.id]));
      if (!fact || fact.negative || fact.atom.relation !== relation || fact.atom.args.length !== 2 ||
          fact.atom.args[0] !== current || negatives.has(key(fact.atom))) return false;
      current = fact.atom.args[1];
      if (visited.has(current) || negatives.has(key({ relation: conclusion.relation, args: [subject, current] }))) return false;
      visited.add(current);
      relation = "subclass";
    }
    return current === goal;
  } catch {
    return false;
  }
}
