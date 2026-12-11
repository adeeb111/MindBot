/* The Cognitive Compiler: finds reasoning rules in what MindBot already knows.
   A rule is data (a Clause: premises, a conclusion and exceptions over $0..$7), never code. A rule is kept only when
   enough cases support it and few contradict it; when the cases that contradict it share a property the supporting
   cases lack, that property becomes the rule's exception. Rules found here are candidates: check them on facts that
   were held out, and teach them with MindBotV2.teachClause only after that. */
import { validateClause, type Clause } from "./clauses.ts";
import type { Atom } from "./mir.ts";

export type CompileFact = { atom: Atom; negative?: boolean };
export type CompiledRule = {
  rule: Clause;
  shape: "same" | "inverse" | "chain" | "property";
  support: number;
  counter: number;
  unknown: number;
  /** Counterexamples explained by the exception. */
  excused: number;
};
export type CompileOptions = { minSupport?: number; maxCounterShare?: number; maxRules?: number; maxWork?: number };

const key = (relation: string, args: readonly string[]) => relation + "\u0001" + args.join("\u0001");

class Index {
  readonly pos = new Set<string>();
  readonly neg = new Set<string>();
  readonly binary = new Map<string, [string, string][]>();
  readonly unary = new Map<string, Set<string>>();
  constructor(facts: readonly CompileFact[]) {
    for (const f of facts) {
      const id = key(f.atom.relation, f.atom.args);
      if (f.negative) { this.neg.add(id); continue; }
      this.pos.add(id);
      if (f.atom.args.length === 2) {
        const rows = this.binary.get(f.atom.relation) ?? [];
        rows.push([f.atom.args[0], f.atom.args[1]]);
        this.binary.set(f.atom.relation, rows);
      } else if (f.atom.args.length === 1) {
        const rows = this.unary.get(f.atom.relation) ?? new Set();
        rows.add(f.atom.args[0]);
        this.unary.set(f.atom.relation, rows);
      }
    }
  }
  state(relation: string, args: readonly string[]) {
    const id = key(relation, args);
    return this.pos.has(id) ? "yes" : this.neg.has(id) ? "no" : "unknown";
  }
}

/** Finds a single-entity property shared by every counterexample's subject and by no supporting case's subject. */
function exceptionFor(index: Index, supported: string[], countered: string[]) {
  if (!countered.length) return undefined;
  for (const [relation, members] of [...index.unary].sort((a, b) => a[0].localeCompare(b[0]))) {
    if (countered.every(x => members.has(x)) && !supported.some(x => members.has(x))) return relation;
  }
  return undefined;
}

export function compileRules(facts: readonly CompileFact[], options: CompileOptions = {}): CompiledRule[] {
  /* A rule needs at least one supporting case; a count that is not a number falls back to the default. */
  const count = (value: number | undefined, fallback: number, least: number) => Number.isFinite(value) ? Math.max(least, Math.floor(value!)) : fallback;
  const minSupport = count(options.minSupport, 3, 1), maxShare = options.maxCounterShare ?? 0.25;
  const maxRules = count(options.maxRules, 64, 0);
  let work = count(options.maxWork, 200000, 0);
  const index = new Index(facts);
  const found: CompiledRule[] = [];
  const binary = [...index.binary.keys()].sort(), unary = [...index.unary.keys()].sort();
  /* Work is counted in fact lookups. Once it runs out, every later search stops too. */
  const spend = (n: number) => { work -= n; return work >= 0; };
  /* Which binary relations hold for each ordered pair, and each relation's rows by subject. Built once, so a
     candidate conclusion is judged only when enough cases could support it, instead of trying every relation. */
  const pairs = new Map<string, Set<string>>();
  const bySubject = new Map<string, Map<string, string[]>>();
  for (const [relation, rows] of index.binary) {
    const subjects = new Map<string, string[]>();
    for (const [a, b] of rows) {
      const k = a + "\u0001" + b;
      const set = pairs.get(k) ?? new Set<string>();
      set.add(relation);
      pairs.set(k, set);
      const list = subjects.get(a) ?? [];
      list.push(b);
      subjects.set(a, list);
    }
    bySubject.set(relation, subjects);
  }
  /* An upper bound on each relation's support over the cases: how many cases it holds for. */
  const holding = (cases: readonly { args: string[] }[]) => {
    const counts = new Map<string, number>();
    for (const c of cases) for (const r of pairs.get(c.args[0] + "\u0001" + c.args[1]) ?? []) counts.set(r, (counts.get(r) ?? 0) + 1);
    return counts;
  };
  const enough = (counts: Map<string, number>, relation: string) => (counts.get(relation) ?? 0) >= minSupport;

  const judge = (rule: Clause, shape: CompiledRule["shape"], cases: { subject: string; args: string[] }[]) => {
    let support = 0, unknown = 0;
    const supported: string[] = [], countered: string[] = [];
    for (const c of cases) {
      const s = index.state(rule.conclusion.relation, c.args);
      if (s === "yes") { support++; supported.push(c.subject); }
      else if (s === "no") countered.push(c.subject);
      else unknown++;
    }
    if (support < minSupport) return;
    const exception = exceptionFor(index, supported, countered);
    const remaining = exception ? 0 : countered.length;
    if (remaining / (support + remaining) > maxShare) return;
    const clause: Clause = { ...rule, exceptions: exception ? [{ relation: exception, args: ["$0"] }] : [] };
    validateClause(clause);
    found.push({ rule: clause, shape, support, counter: countered.length, unknown, excused: exception ? countered.length : 0 });
  };
  const done = () => found.sort((a, b) => b.support - a.support || a.counter - b.counter || JSON.stringify(a.rule).localeCompare(JSON.stringify(b.rule))).slice(0, maxRules);

  /* Same direction and inverse: p($0,$1) -> q($0,$1) and p($0,$1) -> q($1,$0). */
  for (const p of binary) {
    const rows = index.binary.get(p)!;
    if (!spend(rows.length * 2)) return done();
    const same = rows.map(([a, b]) => ({ subject: a, args: [a, b] }));
    const inverse = rows.filter(([a, b]) => a !== b).map(([a, b]) => ({ subject: a, args: [b, a] }));
    const sameCounts = holding(same), inverseCounts = holding(inverse);
    for (const q of binary) {
      if (p !== q && enough(sameCounts, q)) {
        if (!spend(same.length)) return done();
        judge({ premises: [{ relation: p, args: ["$0", "$1"] }], conclusion: { relation: q, args: ["$0", "$1"] }, exceptions: [] }, "same", same);
      }
      if (enough(inverseCounts, q)) {
        if (!spend(inverse.length)) return done();
        judge({ premises: [{ relation: p, args: ["$0", "$1"] }], conclusion: { relation: q, args: ["$1", "$0"] }, exceptions: [] }, "inverse", inverse);
      }
    }
  }
  /* Property: p($0) -> q($0), and class membership: member($0,C) -> q($0). */
  for (const p of unary) for (const q of unary) {
    if (p === q) continue;
    if (!spend(index.unary.get(p)!.size)) return done();
    judge({ premises: [{ relation: p, args: ["$0"] }], conclusion: { relation: q, args: ["$0"] }, exceptions: [] },
      "property", [...index.unary.get(p)!].map(x => ({ subject: x, args: [x] })));
  }
  for (const p of binary) {
    const byObject = new Map<string, string[]>();
    for (const [a, b] of index.binary.get(p)!) {
      const list = byObject.get(b) ?? [];
      list.push(a);
      byObject.set(b, list);
    }
    for (const [object, subjects] of byObject) {
      if (subjects.length < minSupport) continue;
      for (const q of unary) {
        if (!spend(subjects.length)) return done();
        judge({ premises: [{ relation: p, args: ["$0", object] }], conclusion: { relation: q, args: ["$0"] }, exceptions: [] },
          "property", subjects.map(x => ({ subject: x, args: [x] })));
      }
    }
  }
  /* Two steps: p($0,$1) and q($1,$2) -> r($0,$2). */
  for (const p of binary) for (const q of binary) {
    const second = bySubject.get(q)!;
    const cases: { subject: string; args: string[] }[] = [];
    for (const [a, b] of index.binary.get(p)!) {
      const next = second.get(b);
      if (!next) continue;
      if (!spend(next.length)) return done();
      for (const c of next) if (a !== c) cases.push({ subject: a, args: [a, c] });
    }
    if (cases.length < minSupport) continue;
    const counts = holding(cases);
    for (const r of binary) {
      /* transitivity (p = q = r) is judged like any other chain */
      if (!enough(counts, r)) continue;
      if (!spend(cases.length)) return done();
      judge({ premises: [{ relation: p, args: ["$0", "$1"] }, { relation: q, args: ["$1", "$2"] }], conclusion: { relation: r, args: ["$0", "$2"] }, exceptions: [] },
        "chain", cases);
    }
  }
  return done();
}

/** Every way a rule's premises match the facts: the conclusion each match gives, and whether an exception blocks it.
 *  Bounded: at most `limit` partial matches are kept at each premise. */
function matches(rule: Clause, index: Index, limit = 10000): { conclusion: Atom; blocked: boolean }[] {
  const rows = (pattern: Atom) => pattern.args.length === 2 ? (index.binary.get(pattern.relation) ?? []) : [...(index.unary.get(pattern.relation) ?? [])].map(x => [x]);
  const extend = (pattern: Atom, row: string[], bound: Map<string, string>) => {
    const next = new Map(bound);
    for (let i = 0; i < pattern.args.length; i++) {
      const arg = pattern.args[i];
      if (arg.startsWith("$")) { if (next.has(arg) && next.get(arg) !== row[i]) return null; next.set(arg, row[i]); }
      else if (arg !== row[i]) return null;
    }
    return next;
  };
  let bindings = [new Map<string, string>()];
  for (const premise of rule.premises) {
    const next: Map<string, string>[] = [];
    for (const b of bindings) for (const row of rows(premise)) {
      const e = extend(premise, row as string[], b);
      if (e && next.length < limit) next.push(e);
    }
    bindings = next;
  }
  const fill = (a: Atom, b: Map<string, string>) => ({ relation: a.relation, args: a.args.map(x => b.get(x) ?? x) });
  return bindings.map(b => ({ conclusion: fill(rule.conclusion, b), blocked: rule.exceptions.some(e => index.state(e.relation, fill(e, b).args) === "yes") }));
}

/** Applies a rule to facts and returns the new conclusions it draws (one step, exceptions respected). */
export function applyRule(rule: Clause, facts: readonly CompileFact[]): Atom[] {
  validateClause(rule);
  const index = new Index(facts);
  const out = new Map<string, Atom>();
  for (const m of matches(rule, index)) {
    const c = m.conclusion;
    if (!m.blocked && index.state(c.relation, c.args) === "unknown") out.set(key(c.relation, c.args), c);
  }
  return [...out.values()];
}

/** How a rule does on facts it was not compiled from: how many of its conclusions they confirm or deny. */
export function checkRule(rule: Clause, known: readonly CompileFact[], heldOut: readonly CompileFact[]) {
  const truth = new Index(heldOut);
  let right = 0, wrong = 0, open = 0;
  for (const a of applyRule(rule, known)) {
    const s = truth.state(a.relation, a.args);
    if (s === "yes") right++; else if (s === "no") wrong++; else open++;
  }
  return { right, wrong, open, precision: right + wrong ? right / (right + wrong) : null };
}

/* ---------------------------------------------------------------------------------------- honest rule induction
   compileRules only counts what the facts say, and the education packages state almost no negatives, so a rule that
   nothing contradicts is not yet a rule that holds. verifyRules makes a rule earn its place:

     facts ──▶ closed world (counterexamples that are safe to assume)
           ──▶ held out    (k folds: found without a fold's facts, then checked on them)
           ──▶ generalizes (found in one domain, checked on the others it never saw)

   Counterexamples come only from what is safe to close:
     functional  a relation with one value per subject (capital-of): r(x,y) and r(x,z) can't both hold
     disjoint    classes with no member in common (even, odd): a member of one is not a member of the other
     complete    a class whose members are all listed (month-with-31-days): anything else is not a member
     kinds       when every known subject (or object) of a relation is of one kind, a thing known not to be of that
                 kind can't be its subject (or object)
   A rule is kept only when it passes held-out checking with enough support and precision, and used only when it
   also generalizes to a domain it was not found in. Each rule is reported with its numbers and why. */

export type RuleSchema = {
  functional?: readonly string[];
  disjoint?: readonly (readonly [string, string])[];
  complete?: readonly string[];
};
/** What is safe to close in MindBot's education packages. */
export const EDUCATION_SCHEMA: RuleSchema = Object.freeze({
  functional: ["capital-of", "chemical-symbol", "atomic-number", "month-number", "next-month", "previous-month", "next-day", "previous-day",
    "days-in-month", "square-root", "squared", "cubed", "binary-of", "hexadecimal-of", "iso-weekday-number", "osi-layer-number",
    "orbit-order-from-sun", "roman-numeral-value", "number-name-value", "ascii-code", "moon-count", "state-at-room-temperature", "in-quarter"],
  disjoint: [["even", "odd"], ["metal", "non-metal"], ["mammal", "fish"], ["mammal", "bird"], ["mammal", "insect"], ["mammal", "reptile"],
    ["bird", "fish"], ["bird", "reptile"], ["insect", "arachnid"], ["country", "continent"], ["country", "ocean"], ["continent", "ocean"],
    ["valid-form", "invalid-form"], ["formal-fallacy", "informal-fallacy"], ["input-device", "operating-system"], ["hardware", "software"],
    ["month", "day-of-week"], ["planet", "star"], ["planet", "dwarf-planet"], ["electrical-insulator", "electrical-conductor"],
    ["rational-number", "irrational-number"], ["month-with-31-days", "month-with-30-days"], ["herbivore", "carnivore"]],
  complete: ["planet", "continent", "ocean", "month", "day-of-week", "weekday", "weekend-day", "month-with-31-days", "month-with-30-days",
    "season", "quarter-of-year", "moon-phase", "rocky-planet", "gas-giant", "ice-giant", "primary-colour-of-light", "primary-colour-of-paint"],
});

type State = "yes" | "no" | "unknown";
/** Facts read under the closed-world assumptions of a schema: yes, no (with why) or unknown. */
export class ClosedWorld {
  readonly index: Index;
  private readonly functional: Set<string>;
  private readonly disjoint = new Map<string, Set<string>>();
  private readonly complete: Set<string>;
  private readonly classes = new Map<string, Set<string>>();
  private readonly kinds = new Map<string, [string | undefined, string | undefined]>();
  constructor(facts: readonly CompileFact[], schema: RuleSchema = {}, minKind = 3) {
    this.index = new Index(facts);
    this.functional = new Set(schema.functional ?? []);
    this.complete = new Set(schema.complete ?? []);
    for (const [a, b] of schema.disjoint ?? []) {
      (this.disjoint.get(a) ?? this.disjoint.set(a, new Set()).get(a)!).add(b);
      (this.disjoint.get(b) ?? this.disjoint.set(b, new Set()).get(b)!).add(a);
    }
    /* the classes of each thing, up the subclass links (bounded) */
    const up = new Map<string, string[]>();
    for (const [c, d] of this.index.binary.get("subclass") ?? []) (up.get(c) ?? up.set(c, []).get(c)!).push(d);
    for (const [x, c] of this.index.binary.get("member") ?? []) {
      const set = this.classes.get(x) ?? new Set<string>();
      const todo = [c];
      while (todo.length && set.size < 64) { const k = todo.pop()!; if (set.has(k)) continue; set.add(k); todo.push(...(up.get(k) ?? [])); }
      this.classes.set(x, set);
    }
    /* the one kind every known subject (and object) of a relation shares, when there is one */
    for (const [relation, rows] of this.index.binary) {
      if (relation === "member" || relation === "subclass") continue;
      const shared = (pick: 0 | 1) => {
        const things = [...new Set(rows.map(r => r[pick]))];
        if (things.length < minKind) return undefined;
        let common: Set<string> | undefined;
        for (const t of things) { const c = this.classes.get(t); if (!c) return undefined; common = common ? new Set([...common].filter(k => c.has(k))) : new Set(c); if (!common.size) return undefined; }
        return [...common!].sort()[0];
      };
      this.kinds.set(relation, [shared(0), shared(1)]);
    }
  }
  private memberNo(x: string, c: string): string | undefined {
    if (this.index.state("member", [x, c]) === "no") return "stated";
    const mine = this.classes.get(x);
    if (mine?.has(c)) return undefined;
    for (const k of mine ?? []) if (this.disjoint.get(k)?.has(c)) return `${k} and ${c} share no members`;
    if (this.complete.has(c)) return `every ${c} is listed`;
    return undefined;
  }
  /** The state of an atom, and why it is no when it is. */
  judge(a: Atom): { state: State; why?: string } {
    const s = this.index.state(a.relation, a.args);
    if (s === "yes") return { state: "yes" };
    if (s === "no") return { state: "no", why: "stated" };
    if (a.relation === "member" && a.args.length === 2) {
      /* yes only when stated: a class reached through subclass links would make the subclass rule check itself */
      const why = this.memberNo(a.args[0], a.args[1]);
      return why ? { state: "no", why } : { state: "unknown" };
    }
    if (a.args.length === 2 && this.functional.has(a.relation)) {
      const other = (this.index.binary.get(a.relation) ?? []).find(r => r[0] === a.args[0] && r[1] !== a.args[1]);
      if (other) return { state: "no", why: `${a.relation} has one value, and it is ${other[1]}` };
    }
    const kind = this.kinds.get(a.relation);
    if (kind) for (const i of [0, 1] as const) {
      const k = kind[i];
      if (k && this.memberNo(a.args[i], k)) return { state: "no", why: `every ${i ? "object" : "subject"} of ${a.relation} is a ${k}, and ${a.args[i]} is not` };
    }
    return { state: "unknown" };
  }
}

export type DomainFact = CompileFact & { domain?: string };
export type VerifyOptions = CompileOptions & {
  schema?: RuleSchema;
  /** Held-out folds (default 3). */
  folds?: number;
  /** Least share of judged conclusions that must hold, held out and on other domains (default 0.9). */
  minPrecision?: number;
  /** Least number of held-out (and other-domain) conclusions that must be confirmed (default 2). */
  minHeldOut?: number;
};
export type VerifiedRule = CompiledRule & {
  /** premises and conclusion, without exceptions */
  id: string;
  /** Conclusions the closed world denies, with why (first few), and how many there are. */
  counterexamples: { atom: Atom; why: string }[];
  closedCounter: number;
  heldOut: { right: number; wrong: number; folds: number; precision: number | null };
  generalization: { right: number; wrong: number; precision: number | null; learnedOn: string[]; testedOn: string[] };
  kept: boolean;
  used: boolean;
  why: string;
};

const ruleId = (r: Clause) => JSON.stringify([r.premises, r.conclusion]);
/** A short fixed hash, so the held-out split is the same on every run. */
const hash = (s: string) => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0; };

/** How a rule's conclusions fare against the truth: over its matches in `facts`, each conclusion that is not in
 *  `facts` already (only new ones, when `fresh`) is judged by the closed world. */
function score(rule: Clause, facts: readonly CompileFact[], truth: ClosedWorld, fresh: boolean, counter?: { atom: Atom; why: string }[]) {
  const index = new Index(facts);
  let right = 0, wrong = 0, open = 0;
  const seen = new Set<string>();
  for (const m of matches(rule, index)) {
    if (m.blocked) continue;
    const c = m.conclusion, k = key(c.relation, c.args);
    if (seen.has(k) || (fresh && index.state(c.relation, c.args) !== "unknown")) continue;
    seen.add(k);
    const j = truth.judge(c);
    if (j.state === "yes") right++;
    else if (j.state === "no") { wrong++; counter?.push({ atom: c, why: j.why ?? "" }); }
    else open++;
  }
  return { right, wrong, open };
}

/** Finds rules (compileRules) and keeps only those that hold up: closed-world counterexamples, held-out checking and
 *  generalization to unseen domains, as described above. Every rule found is returned, kept or not, with why. */
export function verifyRules(facts: readonly DomainFact[], options: VerifyOptions = {}): VerifiedRule[] {
  const folds = Math.max(2, Math.floor(options.folds ?? 3)), minPrecision = options.minPrecision ?? 0.9, minHeld = Math.max(1, options.minHeldOut ?? 2);
  const maxShare = options.maxCounterShare ?? 0.25;
  const truth = new ClosedWorld(facts, options.schema);
  const all = compileRules(facts, options);
  /* held out: in each fold a share of the positive facts is hidden, rules are found again without them, and a rule
     found there is judged only on the conclusions it draws that the remaining facts don't already give */
  const held = new Map<string, { right: number; wrong: number; folds: number }>();
  for (let f = 0; f < folds; f++) {
    const train = facts.filter(x => x.negative || hash(key(x.atom.relation, x.atom.args)) % folds !== f);
    for (const r of compileRules(train, options)) {
      const s = score(r.rule, train, truth, true), h = held.get(ruleId(r.rule)) ?? { right: 0, wrong: 0, folds: 0 };
      held.set(ruleId(r.rule), { right: h.right + s.right, wrong: h.wrong + s.wrong, folds: h.folds + 1 });
    }
  }
  /* generalization: a rule found in one domain alone (or in all but one) is judged on the domains it was not found in */
  const domains = [...new Set(facts.map(x => x.domain).filter((d): d is string => !!d))].sort();
  const general = new Map<string, { right: number; wrong: number; learnedOn: Set<string>; testedOn: Set<string> }>();
  const learn = (on: string[], rest: string[]) => {
    const inside = new Set(on), train = facts.filter(x => x.domain && inside.has(x.domain)), outside = facts.filter(x => !x.domain || !inside.has(x.domain));
    for (const r of compileRules(train, options)) {
      const s = score(r.rule, outside, truth, false);
      if (!s.right && !s.wrong) continue;
      const g = general.get(ruleId(r.rule)) ?? { right: 0, wrong: 0, learnedOn: new Set(), testedOn: new Set() };
      g.right += s.right; g.wrong += s.wrong; on.forEach(d => g.learnedOn.add(d)); rest.forEach(d => g.testedOn.add(d));
      general.set(ruleId(r.rule), g);
    }
  };
  if (domains.length > 1) for (const d of domains) { learn([d], domains.filter(x => x !== d)); if (domains.length > 2) learn(domains.filter(x => x !== d), [d]); }

  return all.map(r => {
    const id = ruleId(r.rule), counterexamples: { atom: Atom; why: string }[] = [];
    const closed = score(r.rule, facts, truth, true, counterexamples);
    const h = held.get(id) ?? { right: 0, wrong: 0, folds: 0 };
    const hp = h.right + h.wrong ? h.right / (h.right + h.wrong) : null;
    const g = general.get(id);
    const gp = g && g.right + g.wrong ? g.right / (g.right + g.wrong) : null;
    const share = (r.counter - r.excused + closed.wrong) / (r.support + r.counter - r.excused + closed.wrong);
    const why = share > maxShare ? `${closed.wrong + r.counter - r.excused} counterexamples against ${r.support} supporting cases`
      : h.folds === 0 ? "not found again once facts were held out"
      : h.right < minHeld ? `only ${h.right} held-out conclusion${h.right === 1 ? "" : "s"} confirmed (needs ${minHeld})`
      : hp! < minPrecision ? `held-out precision ${Math.round(hp! * 100)}% (needs ${Math.round(minPrecision * 100)}%)`
      : "";
    const gwhy = why ? why : !g ? "not checked on a domain it was not found in"
      : g.right < minHeld ? `only ${g.right} conclusion${g.right === 1 ? "" : "s"} confirmed on other domains (needs ${minHeld})`
      : gp! < minPrecision ? `precision on other domains ${Math.round(gp! * 100)}% (needs ${Math.round(minPrecision * 100)}%)` : "";
    return {
      ...r, id, counterexamples: counterexamples.slice(0, 3), closedCounter: closed.wrong,
      heldOut: { ...h, precision: hp },
      generalization: { right: g?.right ?? 0, wrong: g?.wrong ?? 0, precision: gp, learnedOn: [...(g?.learnedOn ?? [])].sort(), testedOn: [...(g?.testedOn ?? [])].sort() },
      kept: !why, used: !why && !gwhy, why: why || (gwhy ? `kept, not used: ${gwhy}` : "kept and used: holds held out and on other domains"),
    };
  });
}
