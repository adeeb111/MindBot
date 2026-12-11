import type { Atom, Meaning, Proposition } from "./mir.ts";
import type { Fact } from "./v2.ts";

export function atomContent(atom: Atom): Proposition {
  return {kind: "relation", name: atom.relation, roles: atom.args.map((id, i) => ({
    name: "arg" + (i + 1), value: {kind: "entity", id}
  }))};
}

export function factMeaning(fact: Fact): Meaning {
  return { version: 1, proposition: {
    kind: "statement", modality: "reported", polarity: fact.negative ? "negative" : "positive",
    scope: fact.provenance?.scope ?? fact.source, content: atomContent(fact.atom)
  }};
}

export function meaningKey(proposition: Proposition): string {
  const canonical = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(canonical);
    if (!value || typeof value !== "object") return value;
    const entries = Object.entries(value).sort(([a],[b]) => a < b ? -1 : a > b ? 1 : 0);
    return Object.fromEntries(entries.map(([key, child]) => [key,
      key === "roles" && Array.isArray(child) ? [...child].sort((a,b) =>
        a.name < b.name ? -1 : a.name > b.name ? 1 : 0).map(canonical) : canonical(child)]));
  };
  return JSON.stringify(canonical(proposition));
}
