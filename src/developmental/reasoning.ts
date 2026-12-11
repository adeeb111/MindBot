// Genesis reasoning mechanisms (workstream 1). These are ways of thinking, not answers: every function works on
// facts and rules it is given, is bounded, and labels what it returns as proven, candidate or hypothesis. Nothing
// here writes to memory; callers decide what to keep.
import type { Atom } from "./mir.ts";

const LIMITS = Object.freeze({ facts: 4096, rules: 512, depth: 12, steps: 20000, examples: 2048 });
const keyOf = (a: Atom) => a.relation + "(" + a.args.join(",") + ")";
const isVar = (s: string) => s.startsWith("?");

export type Rule = {
  id: string;
  if: Atom[];
  then: Atom;
  /** Exceptions: the rule does not apply when any of these holds for the same bindings. */
  unless?: Atom[];
};
export type Proof = { fact: Atom; rule?: string; from: Proof[]; given?: true };

type Bindings = Record<string, string>;
function unify(pattern: Atom, fact: Atom, b: Bindings): Bindings | null {
  if (pattern.relation !== fact.relation || pattern.args.length !== fact.args.length) return null;
  const out = { ...b };
  for (let i = 0; i < pattern.args.length; i++) {
    const p = pattern.args[i], f = fact.args[i];
    if (isVar(p)) {
      if (out[p] === undefined) out[p] = f;
      else if (out[p] !== f) return null;
    } else if (p !== f) return null;
  }
  return out;
}
const bind = (a: Atom, b: Bindings): Atom => ({ relation: a.relation, args: a.args.map(x => isVar(x) ? b[x] ?? x : x) });
const ground = (a: Atom) => a.args.every(x => !isVar(x));

function checkInput(facts: Atom[], rules: Rule[]) {
  if (facts.length > LIMITS.facts || rules.length > LIMITS.rules) throw Error("Reasoning budget exceeded");
  for (const r of rules) {
    const vars = new Set(r.if.flatMap(a => a.args.filter(isVar)));
    if (r.then.args.some(x => isVar(x) && !vars.has(x))) throw Error("Rule " + r.id + " concludes an unbound variable");
  }
}

/** Forward chaining with exceptions. Returns every derived fact with its proof. A fact is never used to prove
 *  itself, so circular rules derive nothing new. Exceptions are checked against what is known at the end
 *  (defeasible: a later fact can block an earlier conclusion, and the conclusion is then withdrawn, with anything
 *  built on it). A withdrawn conclusion that another rule, or the same rule from other facts, still reaches is kept. */
export function deduce(facts: Atom[], rules: Rule[]): { proofs: Map<string, Proof>; blocked: { fact: Atom; rule: string; because: Atom }[]; complete: boolean } {
  checkInput(facts, rules);
  /* A blocked use of a rule: the rule's position and the facts it was applied to. */
  const banned = new Set<string>();
  const blockedBy = new Map<string, { fact: Atom; rule: string; because: Atom }>();
  let complete = true;
  for (let pass = 0; ; pass++) {
    const proofs = new Map<string, Proof>();
    const uses = new Map<Proof, { rule: number; b: Bindings; use: string }>();
    for (const f of facts) proofs.set(keyOf(f), { fact: f, from: [], given: true });
    let steps = 0;
    for (let round = 0; round < LIMITS.depth; round++) {
      let added = false;
      rules.forEach((rule, r) => {
        let partial: { b: Bindings; from: Proof[] }[] = [{ b: {}, from: [] }];
        for (const premise of rule.if) {
          const next: typeof partial = [];
          for (const p of partial) for (const proof of proofs.values()) {
            if (++steps > LIMITS.steps) { complete = false; break; }
            const b = unify(premise, proof.fact, p.b);
            if (b) next.push({ b, from: [...p.from, proof] });
          }
          partial = next;
        }
        for (const p of partial) {
          const fact = bind(rule.then, p.b);
          if (!ground(fact) || proofs.has(keyOf(fact))) continue;
          const use = r + "|" + p.from.map(f => keyOf(f.fact)).join("|");
          if (banned.has(use)) continue;
          const proof: Proof = { fact, rule: rule.id, from: p.from };
          proofs.set(keyOf(fact), proof);
          uses.set(proof, { rule: r, b: p.b, use });
          added = true;
        }
      });
      if (!added) break;
      if (round === LIMITS.depth - 1) complete = false;
    }
    /* Exceptions: a use of a rule whose exception holds is banned, and the facts are chained again without it. */
    let more = false;
    for (const [proof, u] of uses) {
      const exception = (rules[u.rule].unless ?? []).map(x => bind(x, u.b)).find(x => proofs.has(keyOf(x)));
      if (!exception) continue;
      banned.add(u.use);
      blockedBy.set(u.use, { fact: proof.fact, rule: proof.rule!, because: exception });
      more = true;
    }
    if (!more || pass >= 16) {
      if (more) {
        /* Out of passes: withdraw what the last bans hit, and anything built on it, and say the answer is partial. */
        complete = false;
        for (const [proof, u] of uses) if (banned.has(u.use)) proofs.delete(keyOf(proof.fact));
        for (let changed = true; changed;) {
          changed = false;
          for (const [k, proof] of proofs) if (proof.from.some(f => proofs.get(keyOf(f.fact)) !== f)) { proofs.delete(k); changed = true; }
        }
      }
      const blocked = [...blockedBy.values()].filter(x => !proofs.has(keyOf(x.fact)));
      return { proofs, blocked, complete };
    }
  }
}

/** True when a proof uses its own conclusion somewhere below it. deduce never builds one; this checks proofs that
 *  come from elsewhere (a teacher, an imported package). */
export function isCircular(proof: Proof): boolean {
  const walk = (p: Proof, above: Set<string>): boolean => {
    const k = keyOf(p.fact);
    if (above.has(k)) return true;
    const next = new Set(above).add(k);
    return p.from.some(child => walk(child, next));
  };
  return walk(proof, new Set());
}

/** Induction: from examples of a single-variable property, propose "if A(x) then B(x)" for each pair of observed
 *  relations, keeping only rules that every positive case supports and listing exceptions. A rule with fewer than
 *  minSupport cases, or more exceptions than maxExceptionShare allows, is rejected as an overgeneralization. */
export function induce(examples: { entity: string; properties: string[] }[], options: { minSupport?: number; maxExceptionShare?: number } = {}) {
  if (examples.length > LIMITS.examples) throw Error("Induction budget exceeded");
  const minSupport = options.minSupport ?? 3, maxShare = options.maxExceptionShare ?? 0.2;
  const has = new Map<string, Set<string>>();
  for (const e of examples) for (const p of e.properties) {
    const set = has.get(p) ?? new Set<string>();
    has.set(p, set);
    set.add(e.entity);
  }
  const rules: { if: string; then: string; support: number; exceptions: string[]; state: "candidate" | "rejected"; reason?: string }[] = [];
  for (const [a, withA] of has) for (const [b, withB] of has) {
    if (a === b) continue;
    const support = [...withA].filter(x => withB.has(x));
    if (!support.length) continue;
    const exceptions = [...withA].filter(x => !withB.has(x)).sort();
    const share = exceptions.length / withA.size;
    const reason = support.length < minSupport ? "too few cases" : share > maxShare ? "too many exceptions" : undefined;
    rules.push({ if: a, then: b, support: support.length, exceptions, state: reason ? "rejected" : "candidate", ...(reason ? { reason } : {}) });
  }
  return rules.sort((x, y) => y.support - x.support || x.if.localeCompare(y.if) || x.then.localeCompare(y.then));
}

/** Abduction: explanations for an observation, as sets of assumptions that would let a rule conclude it.
 *  Explanations with fewer assumptions come first. They are hypotheses, never facts. */
export function abduce(observation: Atom, facts: Atom[], rules: Rule[]): { rule: string; assume: Atom[]; known: Atom[]; state: "hypothesis" }[] {
  checkInput(facts, rules);
  const known = new Set(facts.map(keyOf));
  const out: { rule: string; assume: Atom[]; known: Atom[]; state: "hypothesis" }[] = [];
  for (const rule of rules) {
    const b = unify(rule.then, observation, {});
    if (!b) continue;
    const premises = rule.if.map(p => bind(p, b));
    if (premises.some(p => !ground(p))) continue;
    const assume = premises.filter(p => !known.has(keyOf(p)));
    if (!assume.length) continue;
    out.push({ rule: rule.id, assume, known: premises.filter(p => known.has(keyOf(p))), state: "hypothesis" });
  }
  return out.sort((x, y) => x.assume.length - y.assume.length || x.rule.localeCompare(y.rule));
}

/** Analogy by structure: find the entity mapping from a source domain to a target that preserves the most
 *  relations, then carry over the source relations the target lacks as candidates. */
export function analogy(source: Atom[], target: Atom[], options: { maxEntities?: number } = {}) {
  const max = options.maxEntities ?? 6;
  const entities = (facts: Atom[]) => [...new Set(facts.flatMap(f => f.args))];
  const se = entities(source), te = entities(target);
  if (se.length > max || te.length > max) throw Error("Analogy budget exceeded");
  const targetKeys = new Set(target.map(keyOf));
  let best: { map: Record<string, string>; kept: number } = { map: {}, kept: -1 };
  const search = (i: number, map: Record<string, string>, used: Set<string>) => {
    if (i === se.length) {
      const kept = source.filter(f => f.args.every(a => map[a]) && targetKeys.has(keyOf({ relation: f.relation, args: f.args.map(a => map[a]) }))).length;
      if (kept > best.kept) best = { map: { ...map }, kept };
      return;
    }
    for (const t of te) if (!used.has(t)) { map[se[i]] = t; used.add(t); search(i + 1, map, used); used.delete(t); delete map[se[i]]; }
    search(i + 1, map, used);
  };
  search(0, {}, new Set());
  const candidates = source.filter(f => f.args.every(a => best.map[a]))
    .map(f => ({ relation: f.relation, args: f.args.map(a => best.map[a]) }))
    .filter(f => !targetKeys.has(keyOf(f)));
  return { mapping: best.map, shared: Math.max(0, best.kept), candidates: candidates.map(fact => ({ fact, state: "candidate" as const })) };
}

/** Counterfactual: what would follow if some facts were added or removed. Memory is not touched. */
export function counterfactual(facts: Atom[], rules: Rule[], change: { add?: Atom[]; remove?: Atom[] }, question: Atom) {
  const removed = new Set((change.remove ?? []).map(keyOf));
  const actual = deduce(facts, rules).proofs.has(keyOf(question));
  const supposed = deduce([...facts.filter(f => !removed.has(keyOf(f))), ...(change.add ?? [])], rules).proofs.has(keyOf(question));
  return { actual, supposed, changes: actual !== supposed, state: "hypothetical" as const };
}

/** Whether a condition is necessary, sufficient, both or neither for an outcome, judged from observed cases.
 *  With no counterexample but fewer than minCases cases, the answer is "untested". */
export function conditionKind(cases: { condition: boolean; outcome: boolean }[], minCases = 3) {
  const withCondition = cases.filter(c => c.condition), withOutcome = cases.filter(c => c.outcome);
  const sufficient = withCondition.length > 0 && withCondition.every(c => c.outcome);
  const necessary = withOutcome.length > 0 && withOutcome.every(c => c.condition);
  const kind = necessary && sufficient ? "necessary-and-sufficient" : necessary ? "necessary" : sufficient ? "sufficient" : "neither";
  return { kind: cases.length < minCases && kind !== "neither" ? "untested" as const : kind, cases: cases.length };
}

/** Part-whole: everything a thing is part of, through any number of steps, with no cycles. */
export function partOf(parts: [part: string, whole: string][], thing: string): string[] {
  const up = new Map<string, string[]>();
  for (const [p, w] of parts) up.set(p, [...(up.get(p) ?? []), w]);
  const out: string[] = [], seen = new Set([thing]);
  const queue = [thing];
  while (queue.length && out.length < 1024) {
    for (const w of up.get(queue.shift()!) ?? []) if (!seen.has(w)) { seen.add(w); out.push(w); queue.push(w); }
  }
  return out;
}

/** Similarity of two things by shared properties (Jaccard), and the differences both ways. */
export function compare(a: string[], b: string[]) {
  const A = new Set(a), B = new Set(b);
  const shared = [...A].filter(x => B.has(x));
  const union = new Set([...A, ...B]).size;
  return { similarity: union ? shared.length / union : 0, shared, onlyFirst: [...A].filter(x => !B.has(x)), onlySecond: [...B].filter(x => !A.has(x)) };
}

/** Classification by nearest prototype; abstains when two classes tie or nothing is shared. */
export function classify(properties: string[], prototypes: Record<string, string[]>) {
  const scored = Object.entries(prototypes).map(([name, p]) => ({ name, score: compare(properties, p).similarity })).sort((x, y) => y.score - x.score);
  if (!scored.length || scored[0].score === 0 || (scored[1] && scored[1].score === scored[0].score)) return { state: "abstain" as const, scored };
  return { state: "classified" as const, class: scored[0].name, scored };
}

/** Causation versus correlation. Things that only happened together are a correlation. A cause needs an
 *  intervention (the cause was changed on purpose and the effect followed) or, failing that, the cause always came
 *  first and no other recorded factor was present every time. */
export function causalStatus(records: { cause: boolean; effect: boolean; intervened?: boolean; causeTime?: number; effectTime?: number; others?: string[] }[]) {
  const together = records.filter(r => r.cause && r.effect).length;
  if (!together) return { status: "no-association" as const, together };
  const interventions = records.filter(r => r.intervened);
  if (interventions.length >= 2) {
    const followed = interventions.filter(r => r.cause && r.effect).length;
    const withoutCause = interventions.filter(r => !r.cause);
    if (followed === interventions.filter(r => r.cause).length && withoutCause.length && withoutCause.every(r => !r.effect)) return { status: "causal" as const, together, basis: "intervention" };
  }
  const both = records.filter(r => r.cause && r.effect);
  const ordered = both.every(r => r.causeTime !== undefined && r.effectTime !== undefined && r.causeTime < r.effectTime);
  const common = both.map(r => new Set(r.others ?? [])).reduce<Set<string> | undefined>((acc, s) => acc ? new Set([...acc].filter(x => s.has(x))) : s, undefined);
  if (ordered && both.length >= 3 && (!common || common.size === 0)) return { status: "candidate-cause" as const, together, basis: "order without a shared factor" };
  return { status: "correlation" as const, together, ...(common && common.size ? { possibleConfounders: [...common] } : {}) };
}

/** A statement's footing: observed (seen in a source), inferred (derived by a rule) or assumed (supposed without
 *  evidence). Only observed and inferred statements may be used as premises for answers. */
export type Footing = "observed" | "inferred" | "assumed";
export const usableAsPremise = (f: Footing) => f !== "assumed";

/** Allen's interval relations between two closed intervals. */
export function intervalRelation(a: { start: number; end: number }, b: { start: number; end: number }) {
  for (const i of [a, b]) if (!Number.isFinite(i.start) || !Number.isFinite(i.end) || i.start > i.end) throw Error("Invalid interval");
  if (a.end < b.start) return "before";
  if (b.end < a.start) return "after";
  if (a.start === b.start && a.end === b.end) return "equals";
  if (a.end === b.start) return "meets";
  if (b.end === a.start) return "met-by";
  if (a.start === b.start) return a.end < b.end ? "starts" : "started-by";
  if (a.end === b.end) return a.start > b.start ? "finishes" : "finished-by";
  if (a.start > b.start && a.end < b.end) return "during";
  if (b.start > a.start && b.end < a.end) return "contains";
  return a.start < b.start ? "overlaps" : "overlapped-by";
}

/** Whether an event's time is past, present or future relative to now. */
export function tenseOf(event: { start: number; end: number }, now: number): "past" | "present" | "future" {
  return event.end < now ? "past" : event.start > now ? "future" : "present";
}

/** Bayes' rule for one piece of evidence. */
export function bayes(prior: number, likelihoodIfTrue: number, likelihoodIfFalse: number) {
  for (const p of [prior, likelihoodIfTrue, likelihoodIfFalse]) if (!(p >= 0 && p <= 1)) throw Error("Probability out of range");
  const evidence = likelihoodIfTrue * prior + likelihoodIfFalse * (1 - prior);
  return evidence === 0 ? prior : likelihoodIfTrue * prior / evidence;
}

/** Combine reports for a claim. Reports that share an origin count once (repeating a source adds nothing), and
 *  each independent origin updates the belief by its reliability. */
export function combineReports(prior: number, reports: { origin: string; supports: boolean; reliability: number }[]) {
  const byOrigin = new Map<string, { supports: boolean; reliability: number }>();
  for (const r of reports) {
    const was = byOrigin.get(r.origin);
    if (!was || r.reliability > was.reliability) byOrigin.set(r.origin, { supports: r.supports, reliability: r.reliability });
  }
  let p = prior;
  for (const r of byOrigin.values()) p = r.supports ? bayes(p, r.reliability, 1 - r.reliability) : bayes(p, 1 - r.reliability, r.reliability);
  return { probability: p, independent: byOrigin.size, ignoredRepeats: reports.length - byOrigin.size };
}
