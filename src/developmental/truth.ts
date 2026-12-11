// Truth maintenance over reported facts (workstream 9). Says what is believed, how strongly and why, and abstains
// when the evidence does not settle it. Repeats of one origin count once; old evidence counts less; a conflict is
// resolved by authority only when the caller ranks the authorities, otherwise it stays a conflict.
import { combineReports } from "./reasoning.ts";

export type Report = { id: string; source: string; negative: boolean; origin?: string; authority?: string; observedAt?: number; confidence?: number };
export type AssessOptions = {
  now?: number;
  /** Evidence loses half its weight every this many days (default one year). */
  halfLifeDays?: number;
  /** Probability needed to answer yes or no (default 0.85, so one ordinary source is not enough); between the two
   *  thresholds the answer is uncertain. */
  threshold?: number;
  prior?: number;
  /** Authorities from most to least trusted, for settling conflicts. */
  authorityOrder?: readonly string[];
};
export type Assessment = {
  state: "positive" | "negative" | "conflicting" | "uncertain" | "unknown";
  probability: number;
  independent: number;
  ignoredRepeats: number;
  reasons: string[];
  support: string[];
  opposition: string[];
};

const DAY = 86400000;

export function assess(reports: readonly Report[], options: AssessOptions = {}): Assessment {
  const now = options.now ?? Date.now(), half = options.halfLifeDays ?? 365, threshold = options.threshold ?? 0.85, prior = options.prior ?? 0.5;
  if (!(threshold > 0.5 && threshold < 1) || !(half > 0) || !(prior > 0 && prior < 1) || !Number.isFinite(now)) throw Error("Invalid assessment options");
  const support = reports.filter(r => !r.negative).map(r => r.id), opposition = reports.filter(r => r.negative).map(r => r.id);
  if (!reports.length) return { state: "unknown", probability: prior, independent: 0, ignoredRepeats: 0, reasons: ["no evidence"], support, opposition };
  const reasons: string[] = [];
  const weighted = reports.map(r => {
    /* A confidence or time that is not a finite number is treated as absent, so it cannot turn the answer into NaN. */
    const base = Math.min(0.99, Math.max(0.51, Number.isFinite(r.confidence) ? r.confidence! : 0.8));
    const age = Number.isFinite(r.observedAt) ? Math.max(0, now - r.observedAt!) / DAY : 0;
    return { origin: r.origin ?? r.source, supports: !r.negative, reliability: 0.5 + (base - 0.5) * 2 ** (-age / half), age };
  });
  const combined = combineReports(prior, weighted);
  if (combined.ignoredRepeats) reasons.push(combined.ignoredRepeats + " report" + (combined.ignoredRepeats > 1 ? "s" : "") + " repeated an origin already counted");
  const oldest = Math.max(...weighted.map(w => w.age));
  if (oldest > half) reasons.push("some evidence is older than " + Math.round(half) + " days and counts less");
  const origins = (neg: boolean) => new Set(reports.filter(r => r.negative === neg).map(r => r.origin ?? r.source));
  const pro = origins(false), con = origins(true);
  if (pro.size && con.size) {
    const rank = (neg: boolean) => Math.min(...reports.filter(r => r.negative === neg).map(r => {
      const i = r.authority ? (options.authorityOrder ?? []).indexOf(r.authority) : -1;
      return i < 0 ? Infinity : i;
    }));
    const p = rank(false), n = rank(true);
    if (p !== n && Number.isFinite(Math.min(p, n))) {
      const winner = p < n ? "positive" : "negative";
      reasons.push("sources disagree; the more trusted authority (" + options.authorityOrder![Math.min(p, n)] + ") decides");
      return { state: winner, probability: combined.probability, independent: combined.independent, ignoredRepeats: combined.ignoredRepeats, reasons, support, opposition };
    }
    reasons.push(pro.size + " source" + (pro.size > 1 ? "s" : "") + " say yes and " + con.size + " say no, with no authority to settle it");
    return { state: "conflicting", probability: combined.probability, independent: combined.independent, ignoredRepeats: combined.ignoredRepeats, reasons, support, opposition };
  }
  const p = combined.probability;
  const state = p >= threshold ? "positive" : p <= 1 - threshold ? "negative" : "uncertain";
  reasons.push(combined.independent + " independent source" + (combined.independent > 1 ? "s" : "") + (state === "uncertain" ? ", not enough to be sure" : ""));
  return { state, probability: p, independent: combined.independent, ignoredRepeats: combined.ignoredRepeats, reasons, support, opposition };
}
