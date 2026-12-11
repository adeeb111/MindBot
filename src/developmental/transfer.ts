import { fields, identifier, validateAtom, type Atom } from "./mir.ts";
import { validateClause, type Clause } from "./clauses.ts";
import type { EvidenceRef, MindBotV2 } from "./v2.ts";

type Transfer = { version:1; rule:Clause; sourceDomain:string };
type Hash = (value:string) => string | Promise<string>;

function portable(rule: Clause) {
  validateClause(rule);
  if ([...rule.premises,rule.conclusion,...rule.exceptions].some(atom =>
    atom.args.some(arg=>!/^\$[0-7]$/.test(arg)))) throw Error("Transfer requires an abstract rule with variable arguments");
}

export async function exportRule(engine:MindBotV2,reference:EvidenceRef,hash:Hash) {
  const artifact = engine.clauseArtifact(reference);
  if (!artifact) throw Error("Current clause evidence required");
  portable(artifact.clause);
  const transfer:Transfer = {version:1,sourceDomain:artifact.domain,rule:artifact.clause};
  return { transfer, digest: await hash(JSON.stringify(transfer)) };
}

export async function importRule(engine:MindBotV2, transfer:Transfer, expectedDigest:string,
  target:{source:string;revision:string;domain:string;relations:Record<string,string>}, hash:Hash) {
  if (!fields(transfer,"version","sourceDomain","rule") || transfer.version !== 1 || !identifier(transfer.sourceDomain) ||
      !/^[0-9a-f]{64}$/.test(expectedDigest) || await hash(JSON.stringify(transfer)) !== expectedDigest ||
      !fields(target,"source","revision","domain","relations") || ![target.source,target.revision,target.domain].every(identifier)) {
    throw Error("Invalid transfer or digest");
  }
  portable(transfer.rule);
  const predicates = [...new Set([...transfer.rule.premises,transfer.rule.conclusion,...transfer.rule.exceptions].map(atom=>atom.relation))];
  if (!fields(target.relations,...predicates) || !Object.values(target.relations).every(identifier) ||
      new Set(Object.values(target.relations)).size !== predicates.length) throw Error("Incomplete or ambiguous domain mapping");
  const mapped = (pattern:Atom) => ({relation:target.relations[pattern.relation],args:[...pattern.args]});
  const clause = {premises:transfer.rule.premises.map(mapped),conclusion:mapped(transfer.rule.conclusion),
    exceptions:transfer.rule.exceptions.map(mapped)};
  validateClause(clause);
  const digest = await hash(JSON.stringify([expectedDigest,target.domain,clause]));
  const {source,revision} = target;
  const id = await hash(JSON.stringify([source,revision,digest]));
  const atom = {relation:"transferred-rule",args:[digest]};
  validateAtom(atom);
  const reference = {source,revision,id};
  await engine.replaceSource({source,revision,digest},[{...reference,atom,negative:false,
    provenance:{origin:expectedDigest,scope:target.domain,extraction:"manual",observedAt:Date.now()}}],[],undefined,
    [{...reference,clause}]);
  return reference;
}
