/* Mentor desk: optional teachers MindBot can ask when it doesn't know something.
   Every teacher is optional and has a cost and a budget. In local-only mode a remote teacher is refused outright and
   nothing falls back to one. A teacher's answer is never taken as fact: it is checked against what MindBot already
   knows, and it is accepted only when enough independent teachers agree and no known fact says otherwise. */
import type { Atom } from "./mir.ts";

export type Claim = { atom: Atom; negative: boolean };
export type Teacher = {
  id: string;
  location: "local" | "remote";
  costPerQuestion: number;
  ask: (question: Atom, signal: AbortSignal) => Promise<Claim[]>;
};
export type DeskPolicy = { localOnly: boolean; maxCost: number; agreement: number; timeoutMs: number };
export type Verdict = { claim: Claim; status: "accepted" | "rejected" | "pending"; teachers: string[]; why: string };
type Known = (atom: Atom) => "positive-support" | "negative-support" | "unknown" | string;

const key = (c: Claim) => JSON.stringify([c.atom.relation, c.atom.args, c.negative]);

export class MentorDesk {
  private teachers = new Map<string, Teacher>();
  private spent = 0;
  private ledger: { teacher: string; cost: number; question: string; ok: boolean }[] = [];
  private readonly policy: DeskPolicy;
  constructor(policy: DeskPolicy) {
    this.policy = policy;
    if (!(policy.agreement >= 1) || !(policy.maxCost >= 0) || !(policy.timeoutMs > 0)) throw new Error("Invalid mentor policy");
  }
  add(teacher: Teacher) {
    if (this.policy.localOnly && teacher.location !== "local") throw new Error("Local-only mode refuses remote teachers");
    if (!/^[a-z0-9-]{1,40}$/.test(teacher.id) || this.teachers.has(teacher.id) || !(teacher.costPerQuestion >= 0)) throw new Error("Invalid teacher");
    this.teachers.set(teacher.id, teacher);
  }
  costs() { return { spent: this.spent, remaining: this.policy.maxCost - this.spent, ledger: this.ledger.map(r => ({ ...r })) }; }

  /** Asks the teachers that the budget allows, checks every answer, and says which claims were accepted. */
  async consult(question: Atom, known: Known, signal?: AbortSignal): Promise<Verdict[]> {
    const votes = new Map<string, { claim: Claim; teachers: Set<string> }>();
    for (const t of [...this.teachers.values()].sort((a, b) => a.costPerQuestion - b.costPerQuestion || a.id.localeCompare(b.id))) {
      if (signal?.aborted) break;
      if (this.policy.localOnly && t.location !== "local") continue;
      if (this.spent + t.costPerQuestion > this.policy.maxCost) continue;
      this.spent += t.costPerQuestion;
      const controller = new AbortController();
      const stop = () => controller.abort();
      signal?.addEventListener("abort", stop, { once: true });
      const timer = setTimeout(stop, this.policy.timeoutMs);
      let ok = false;
      try {
        const answer = await Promise.race([t.ask(structuredClone(question), controller.signal),
          new Promise<never>((_, reject) => controller.signal.addEventListener("abort", () => reject(new Error("timed out")), { once: true }))]);
        if (Array.isArray(answer)) for (const claim of answer.slice(0, 16)) {
          if (!claim || !claim.atom || typeof claim.negative !== "boolean") continue;
          const row = votes.get(key(claim)) ?? { claim: structuredClone(claim), teachers: new Set() };
          row.teachers.add(t.id); votes.set(key(claim), row);
        }
        ok = true;
      } catch { /* a teacher that fails or runs out of time gives nothing */ }
      finally { clearTimeout(timer); signal?.removeEventListener("abort", stop); }
      this.ledger.push({ teacher: t.id, cost: t.costPerQuestion, question: question.relation, ok });
    }
    const verdicts: Verdict[] = [];
    for (const { claim, teachers } of votes.values()) {
      const opposite = votes.get(key({ ...claim, negative: !claim.negative }));
      const state = known(claim.atom);
      const contradicted = claim.negative ? state === "positive-support" : state === "negative-support";
      const status = contradicted ? "rejected" : opposite && opposite.teachers.size >= teachers.size ? "rejected"
        : teachers.size >= this.policy.agreement ? "accepted" : "pending";
      const why = contradicted ? "contradicts what is already known" : status === "rejected" ? "teachers disagree"
        : status === "accepted" ? `${teachers.size} teachers agree` : `needs ${this.policy.agreement} teachers to agree`;
      verdicts.push({ claim, status, teachers: [...teachers].sort(), why });
    }
    return verdicts;
  }
}

/* ------------------------------------------------------------------------------------------------ local teachers */

/** Relations with one answer for a given first argument (capital-of is keyed by its country, the second). */
const ONE_ANSWER = new Set(["chemical-symbol", "atomic-number", "days-in-month", "month-number", "iso-weekday-number",
  "orbit-order-from-sun", "squared", "cubed", "sides", "moon-count", "capital-of"]);
const keyed = (a: Atom) => a.relation === "capital-of" ? a.args[1] : a.args[0];
type Row = { atom: Atom; negative?: boolean };

/** What a set of package facts says about a claim: the same fact, the same fact denied, another answer to a
 *  one-answer relation, or nothing. */
export function factsSay(facts: readonly Row[], claim: Claim): "agree" | "deny" | "unknown" {
  const same = (a: Atom) => a.relation === claim.atom.relation && a.args.length === claim.atom.args.length && a.args.every((x, i) => x === claim.atom.args[i]);
  for (const f of facts) if (same(f.atom)) return !!f.negative === claim.negative ? "agree" : "deny";
  if (!claim.negative && ONE_ANSWER.has(claim.atom.relation) && facts.some(f => !f.negative && f.atom.relation === claim.atom.relation &&
      f.atom.args.length === claim.atom.args.length && keyed(f.atom) === keyed(claim.atom))) return "deny";
  return "unknown";
}

/** A local teacher made of education package facts (the chunks the curriculum has studied). It answers with the
 *  package's own fact when it has one, its denial when it denies it, and nothing when it does not know: it never
 *  guesses. Free and on this device. */
export function educationTeacher(facts: () => Promise<readonly Row[]>): Teacher {
  return {
    id: "education", location: "local", costPerQuestion: 0,
    ask: async question => {
      const rows = await facts();
      const asked = { atom: question, negative: false };
      const say = factsSay(rows, asked);
      if (say === "agree") return [asked];
      if (say === "deny") return [{ atom: question, negative: true }];
      return [];
    },
  };
}
