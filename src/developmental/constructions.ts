import type { Atom, Fact, EvidenceRef } from "./v2.ts";

type Construction = { template: string; relation: string; evidence: EvidenceRef[] };
const slots = ["{first}", "{second}"];

export function learnConstructions(facts: readonly Fact[], scope: string): Construction[] {
  const groups = new Map<string, { template: string; relation: string; examples: Map<string, EvidenceRef>; excluded: boolean }>();
  for (const fact of facts) {
    if (fact.provenance?.scope !== scope || fact.atom.relation !== "question-example") continue;
    const [text, relation, ...args] = fact.atom.args;
    if (!args.length || args.length > slots.length || new Set(args).size !== args.length ||
        !args.every(arg => /^[a-z][a-z0-9:-]{0,79}$/.test(arg))) continue;
    const words = text.toLowerCase().trim().replace(/\?$/, "").split(/\s+/);
    if (words.length > 32 || !words.every(word => /^[a-z][a-z0-9:-]*$/.test(word)) ||
        !args.every(arg => words.includes(arg))) continue;
    const template = words.map(word => slots[args.indexOf(word)] ?? word).join(" ");
    if (template.length > 128 || !words.some(word => !args.includes(word))) continue;
    const key = JSON.stringify([template,relation]);
    const group = groups.get(key) ?? {template,relation,examples:new Map<string,EvidenceRef>(),excluded:false};
    if (fact.negative) group.excluded = true;
    else group.examples.set(JSON.stringify(args), { source: fact.source, revision: fact.revision, id: fact.id });
    groups.set(key,group);
  }
  return [...groups.values()].filter(group => !group.excluded && group.examples.size >= 3)
    .map(group => ({ template: group.template, relation: group.relation, evidence: [...group.examples.values()] }));
}

export function renderQuestion(template: string, meaning: Atom): string {
  return template.split(" ").map(word => {
    const slot = slots.indexOf(word);
    return slot < 0 ? word : meaning.args[slot] ?? "";
  }).join(" ") + "?";
}
