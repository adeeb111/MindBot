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
      const steps = [...current.steps, { id: fact.id, source: fact.source, revision: fact.revision }];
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
    const current = taxonomyProof(proof.conclusion, facts);
    if (!current || !Array.isArray(proof.steps) || current.steps.length !== proof.steps.length) return false;
    return current.steps.every((step, index) => {
      const submitted = proof.steps[index];
      return submitted && step.id === submitted.id && step.source === submitted.source && step.revision === submitted.revision;
    });
  } catch {
    return false;
  }
}
