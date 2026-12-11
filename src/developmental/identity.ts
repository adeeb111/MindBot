import type { Fact, EvidenceRef } from "./v2.ts";
import { identifier } from "./mir.ts";

export function resolveIdentity(facts: readonly Fact[], scope: string, label: string) {
  if (!identifier(scope) || !identifier(label)) throw Error("Invalid identity lookup");
  const links = new Map<string, {next:string;ref:EvidenceRef}[]>();
  const distinct: [string,string][] = [];
  const positive = new Map<string,EvidenceRef[]>(), excluded = new Set<string>();
  for (const fact of facts) {
    if (fact.provenance?.scope !== scope || fact.atom.args.length !== 2) continue;
    const [a,b] = fact.atom.args;
    const ref = {id:fact.id,source:fact.source,revision:fact.revision};
    if (fact.atom.relation === "label" && b === label) {
      if (fact.negative) excluded.add(a);
      else { const refs = positive.get(a) ?? []; refs.push(ref); positive.set(a,refs); }
    }
    if (fact.atom.relation !== "same-entity") continue;
    if (fact.negative) { distinct.push([a,b]); continue; }
    for (const [from,next] of [[a,b],[b,a]]) {
      const list = links.get(from) ?? [];
      list.push({next,ref});
      links.set(from,list);
    }
  }
  const examined = new Set<string>();
  const groups: {entities:string[]; evidence:EvidenceRef[]}[] = [];
  let conflict = false;
  for (const entity of positive.keys()) {
    if (examined.has(entity)) continue;
    const group = new Set([entity]), queue = [entity], evidence: EvidenceRef[] = [];
    for (const current of queue) {
      examined.add(current);
      if (excluded.has(current)) conflict = true;
      evidence.push(...positive.get(current) ?? []);
      for (const edge of links.get(current) ?? []) {
        if (group.has(edge.next)) continue;
        evidence.push(edge.ref);
        group.add(edge.next); queue.push(edge.next);
      }
    }
    if (distinct.some(([a,b]) => group.has(a) && group.has(b))) conflict = true;
    groups.push({entities:[...group].sort(),evidence});
  }
  return { state: conflict ? "conflicting" : groups.length > 1 ? "ambiguous" : groups.length ? "resolved" : "unresolved", groups };
}
