import { factMeaning, meaningKey } from "./evidence.ts";
import type { EvidenceRef, Fact } from "./v2.ts";
import type { Meaning, Proposition, Value } from "./mir.ts";

type Record = EvidenceRef & {meaning:Meaning};
type Statement = Extract<Proposition,{kind:"statement"}>;
const ref = ({id,source,revision}:EvidenceRef) => ({id,source,revision});
const isFrame = (p:Proposition): p is Extract<Proposition,{roles:unknown}> =>
  p.kind === "event" || p.kind === "action" || p.kind === "relation";

export function inferMeaning(question:Statement, records:readonly Record[], facts:readonly Fact[]) {
  if (question.modality !== "reported" || question.polarity !== "positive" || !isFrame(question.content)) return null;
  const target = question.content;
  const positives = new Map<string,EvidenceRef>(), negatives = new Set<string>();
  const laws: {content:Proposition;evidence:EvidenceRef}[] = [];
  function add(meaning:Meaning,evidence:EvidenceRef) {
    const p = meaning.proposition;
    if (p.kind !== "statement" || p.scope !== question.scope || p.modality !== "reported") return;
    const id = meaningKey(p.content);
    if (p.polarity === "negative") negatives.add(id);
    else {
      positives.set(id,ref(evidence));
      if (p.content.kind === "conditional" || p.content.kind === "quantified") laws.push({content:p.content,evidence:ref(evidence)});
    }
  }
  for (const record of records) add(record.meaning,record);
  for (const fact of facts) if ((fact.provenance?.scope ?? fact.source) === question.scope) add(factMeaning(fact),fact);
  if (negatives.has(meaningKey(target))) return null;
  const confirmed = (p:Proposition) => {
    const key = meaningKey(p);
    return !negatives.has(key) && positives.get(key);
  };
  for (const law of laws.slice(0,256)) {
    if (!confirmed(law.content)) continue;
    let body = law.content;
    const domains = new Map<string,string>();
    while (body.kind === "quantified" && body.quantifier === "all" && body.domain.kind === "class") {
      domains.set(body.variable,body.domain.id);
      body = body.body;
    }
    const premise = body.kind === "conditional" ? body.premise : undefined;
    const result = body.kind === "conditional" ? body.conclusion : body;
    if (!isFrame(result) || result.kind !== target.kind || result.name !== target.name || result.roles.length !== target.roles.length) continue;
    const bindings = new Map<string,string>();
    function ground(frame:typeof target):typeof target | null {
      const roles = [];
      for (const role of frame.roles) {
        let value:Value = role.value;
        if (value.kind === "variable") {
          const id = bindings.get(value.name);
          if (!id) return null;
          value = {kind:"entity",id};
        }
        roles.push({name:role.name,value});
      }
      return {...frame,roles};
    }
    for (const role of result.roles) {
      const matched = target.roles.find(r=>r.name===role.name)?.value;
      if (role.value.kind === "variable" && matched?.kind === "entity") bindings.set(role.value.name,matched.id);
    }
    const grounded = ground(result);
    if (!grounded || meaningKey(grounded) !== meaningKey(target)) continue;
    const witnesses = [law.evidence];
    let supported = true;
    for (const [variable,domain] of domains) {
      const id = bindings.get(variable);
      const member = id && confirmed({kind:"relation",name:"member",roles:[
        {name:"arg1",value:{kind:"entity",id}}, {name:"arg2",value:{kind:"entity",id:domain}}
      ]});
      if (!member) {supported=false; break;}
      witnesses.push(member);
    }
    if (!supported) continue;
    if (premise) {
      if (!isFrame(premise)) continue;
      const bound = ground(premise);
      const witness = bound && confirmed(bound);
      if (!witness) continue;
      witnesses.push(witness);
    }
    /* Exceptions ("unless"): a law is blocked when an exception holds; exceptions that are neither known true nor
       known false are returned as assumptions, so the candidate says what it rests on. */
    const assumed: Proposition[] = [];
    let blocked = false;
    for (const exception of body.kind === "conditional" ? body.unless ?? [] : []) {
      const bound = isFrame(exception) ? ground(exception) : null;
      if (!bound) { blocked = true; break; }
      if (confirmed(bound)) { blocked = true; break; }
      if (!negatives.has(meaningKey(bound))) assumed.push(bound);
    }
    if (blocked) continue;
    return {kind:"candidate" as const,witnesses,...(assumed.length ? {assumed} : {})};
  }
  return null;
}
