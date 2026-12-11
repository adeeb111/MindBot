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
      if ((r === p && r === q) || !enough(counts, r)) continue;
      if (!spend(cases.length)) return done();
      judge({ premises: [{ relation: p, args: ["$0", "$1"] }, { relation: q, args: ["$1", "$2"] }], conclusion: { relation: r, args: ["$0", "$2"] }, exceptions: [] },
        "chain", cases);
    }
  }
  return done();
}

/** Applies a rule to facts and returns the new conclusions it draws (one step, exceptions respected). */
export function applyRule(rule: Clause, facts: readonly CompileFact[]): Atom[] {
  validateClause(rule);
  const index = new Index(facts);
  const out = new Map<string, Atom>();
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
      if (e && next.length < 10000) next.push(e);
    }
    bindings = next;
  }
  const fill = (a: Atom, b: Map<string, string>) => ({ relation: a.relation, args: a.args.map(x => b.get(x) ?? x) });
  for (const b of bindings) {
    if (rule.exceptions.some(e => index.state(e.relation, fill(e, b).args) === "yes")) continue;
    const c = fill(rule.conclusion, b);
    if (index.state(c.relation, c.args) === "unknown") out.set(key(c.relation, c.args), c);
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
