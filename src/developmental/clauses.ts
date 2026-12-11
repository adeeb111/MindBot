import { fields, identifier, list, validateAtom, type Atom } from "./mir.ts";
import type { EvidenceRef, Fact } from "./v2.ts";

export type Clause = { premises: Atom[]; conclusion: Atom; exceptions: Atom[] };
const variable = (value: unknown) => typeof value === "string" && /^\$[0-7]$/.test(value);
const identity = (atom: Atom) => JSON.stringify([atom.relation, atom.args]);

export function validateClause(rule: Clause): void {
  if (!fields(rule, "premises", "conclusion", "exceptions") || !list(rule.premises, 4) ||
      !rule.premises.length || !list(rule.exceptions, 4)) throw Error("Invalid clause");
  const bound = new Set<string>();
  for (const pattern of [...rule.premises, rule.conclusion, ...rule.exceptions]) {
    if (!fields(pattern, "relation", "args") || !identifier(pattern.relation) ||
        !list(pattern.args, 4) || !pattern.args.length ||
        !pattern.args.every(value => identifier(value) || variable(value))) throw Error("Invalid clause pattern");
  }
  for (const premise of rule.premises) for (const value of premise.args) if (variable(value)) bound.add(value);
  for (const output of [rule.conclusion, ...rule.exceptions]) {
    if (output.args.some(value => variable(value) && !bound.has(value))) throw Error("Unbound clause variable");
  }
}

export function deriveClause(rule: Clause, goal: Atom, facts: readonly Fact[], budget = 4096) {
  validateClause(rule);
  validateAtom(goal);
  const positives = new Set<string>(), negatives = new Set<string>();
  const byRelation = new Map<string, Fact[]>();
  for (const fact of facts) {
    const id = identity(fact.atom);
    if (fact.negative) negatives.add(id);
    else {
      positives.add(id);
      const rows = byRelation.get(fact.atom.relation) ?? [];
      rows.push(fact);
      byRelation.set(fact.atom.relation, rows);
    }
  }
  if (negatives.has(identity(goal))) return null;
  function bind(pattern: Atom, value: Atom, prior: Map<string, string>) {
    if (pattern.relation !== value.relation || pattern.args.length !== value.args.length) return null;
    const next = new Map(prior);
    for (const [i, arg] of pattern.args.entries()) {
      if (!variable(arg)) { if (arg !== value.args[i]) return null; }
      else if (next.has(arg) && next.get(arg) !== value.args[i]) return null;
      else next.set(arg, value.args[i]);
    }
    return next;
  }
  const initial = bind(rule.conclusion, goal, new Map());
  if (!initial) return null;
  function search(index: number, bindings: Map<string, string>, evidence: EvidenceRef[]): EvidenceRef[] | null {
    if (index === rule.premises.length) {
      for (const pattern of rule.exceptions) {
        const atom = { relation: pattern.relation, args: pattern.args.map(arg => bindings.get(arg) ?? arg) };
        const id = identity(atom);
        if (positives.has(id) || !negatives.has(id)) return null;
        const witness = facts.find(f => f.negative && identity(f.atom) === id)!;
        evidence.push({ source: witness.source, revision: witness.revision, id: witness.id });
      }
      return evidence;
    }
    const pattern = rule.premises[index];
    for (const fact of byRelation.get(pattern.relation) ?? []) {
      if (--budget < 0) return null;
      if (negatives.has(identity(fact.atom))) continue;
      const next = bind(pattern, fact.atom, bindings);
      if (!next) continue;
      const result = search(index + 1, next, [...evidence, { source: fact.source, revision: fact.revision, id: fact.id }]);
      if (result) return result;
    }
    return null;
  }
  return search(0, initial, []);
}
export type ClauseExample = { premises: Atom[]; conclusion: Atom; positive: boolean };

export function induceClause(examples: ClauseExample[]): Clause | null {
  if (!list(examples, 32)) throw Error("Induction budget");
  for (const example of examples) {
    if (!fields(example, "premises", "conclusion", "positive") || typeof example.positive !== "boolean" ||
        !list(example.premises, 4) || !example.premises.length) throw Error("Invalid training example");
    example.premises.forEach(validateAtom);
    validateAtom(example.conclusion);
  }
  const positive = examples.filter(example => example.positive);
  if (new Set(positive.map(example => JSON.stringify(example.premises.map(identity)))).size < 3) return null;
  const rows = positive.map(example => [...example.premises, example.conclusion]);
  const first = rows[0];
  if (rows.some(row => row.length !== first.length || row.some((a, i) =>
    a.relation !== first[i].relation || a.args.length !== first[i].args.length))) return null;
  const variables = new Map<string, string>();
  const patterns = first.map((atom, i) => ({ relation: atom.relation, args: atom.args.map((value, j) => {
    const column = rows.map(row => row[i].args[j]);
    if (column.every(entry => entry === value)) return value;
    const key = JSON.stringify(column);
    if (!variables.has(key)) variables.set(key, "$" + variables.size);
    return variables.get(key)!;
  }) }));
  if (!variables.size || variables.size > 8) return null;
  const rule = { conclusion: patterns.pop()!, premises: patterns, exceptions: [] };
  try { validateClause(rule); } catch { return null; }
  for (const example of examples) {
    const facts = example.premises.map((atom, index) => ({
      id: String(index), source: "example", revision: "1", atom, negative: false
    }));
    if (Boolean(deriveClause(rule, example.conclusion, facts)) !== example.positive) return null;
  }
  return rule;
}
