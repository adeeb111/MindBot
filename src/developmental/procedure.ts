import { identifier, list, validateAtom, type Atom } from "./mir.ts";
import type { EvidenceRef, Fact } from "./v2.ts";

type Transition = { id: string; before: string; after: string; action: string; ref: EvidenceRef };
export function learnProcedure(facts: readonly Fact[], scope: string, initial: Atom[], goal: Atom) {
  if (!identifier(scope) || !list(initial, 16) || !initial.length) throw Error("Invalid procedure inputs");
  validateAtom(goal);
  initial.forEach(validateAtom);
  if (goal.args.length !== 1) return null;
  const entity = goal.args[0];
  const encode = (atom: Atom) => JSON.stringify([atom.relation,atom.args]);
  const positive = new Map<string, Fact>(), negative = new Set<string>();
  const examples = new Map<string, Transition[]>(), rejected = new Set<string>();
  for (const fact of facts) {
    if (fact.provenance?.scope !== scope) continue;
    const key = encode(fact.atom);
    if (fact.negative) negative.add(key); else positive.set(key,fact);
    if (fact.atom.relation !== "demonstrated-transition" || fact.atom.args.length !== 4) continue;
    const [id,before,action,after] = fact.atom.args;
    const signature = JSON.stringify([before,action,after]);
    if (fact.negative) { rejected.add(signature); continue; }
    const rows = examples.get(signature) ?? [];
    rows.push({id,before,action,after,ref:{source:fact.source,revision:fact.revision,id:fact.id}});
    examples.set(signature,rows);
  }
  const rules = [...examples].filter(([key,rows]) => !rejected.has(key) && new Set(rows.map(r => r.id)).size >= 3)
    .map(([,rows]) => ({before:rows[0].before, after:rows[0].after, action:rows[0].action, evidence:rows.map(r => r.ref)}));
  const queue: {state:string; steps:typeof rules; premise:EvidenceRef}[] = [];
  const seen = new Set<string>();
  for (const atom of initial) {
    const key = encode(atom), fact = positive.get(key);
    if (!fact || negative.has(key) || atom.args.length !== 1 || atom.args[0] !== entity) continue;
    seen.add(atom.relation);
    queue.push({state:atom.relation,steps:[],premise:{id:fact.id,source:fact.source,revision:fact.revision}});
  }
  let budget = 4096;
  for (const current of queue) {
    if (current.state === goal.relation) return {entity,scope,premise:current.premise,steps:current.steps};
    if (current.steps.length === 8) continue;
    for (const rule of rules) {
      if (--budget < 0) return null;
      if (rule.before !== current.state || seen.has(rule.after) || negative.has(encode({relation:rule.after,args:[entity]}))) continue;
      seen.add(rule.after);
      queue.push({state:rule.after,steps:[...current.steps,rule],premise:current.premise});
    }
  }
  return null;
}
