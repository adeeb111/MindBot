/* Sleep: an offline pass that turns what MindBot read into lasting knowledge, rehearses it and measures the change.
   It takes a checkpoint first and goes back to it if any step fails, so a bad night never leaves memory half changed. */
import type { MindBotV2 } from "./v2.ts";

export type SleepReport = {
  steps: string[];
  stopped?: string;
  restored: boolean;
  before: Measure;
  after: Measure;
  rehearsal: { matched: number; abstained: number; counterexamples: number };
  benefit: { lexemes: number; facts: number; openGaps: number };
  /** Claims checked by the mentor desk before they were promoted (when a `claims` step was given). */
  claims?: { accepted: number; rejected: number; pending: number };
};
type Measure = { facts: number; lexemes: number; observations: number; openGaps: number; lessons: number };

function measure(mind: MindBotV2): Measure {
  const s = mind.exportSnapshot(), l = mind.languageSnapshot();
  return { facts: s.facts.length, lexemes: l.consolidated.length, observations: l.observations.length,
    openGaps: l.gaps.filter(g => g.status !== "resolved").length, lessons: s.lessons.length };
}

export async function sleep(mind: MindBotV2, options: { maxRehearsals?: number; signal?: AbortSignal; mayContinue?: () => boolean;
  /** Checks learned claims with the mentor desk and promotes the accepted ones (curriculum.ts). It runs inside the
   *  checkpoint, so a failure takes its promotions back too. */
  claims?: () => Promise<{ accepted: number; rejected: number; pending: number }> } = {}): Promise<SleepReport> {
  const before = measure(mind);
  const checkpoint = mind.exportMemory();
  const steps: string[] = [];
  const rehearsal = { matched: 0, abstained: 0, counterexamples: 0 };
  const go = () => !options.signal?.aborted && (options.mayContinue?.() ?? true);
  let stopped: string | undefined, restored = false;
  let claims: SleepReport["claims"];
  try {
    if (go()) { await mind.consolidateLanguage(); steps.push("language"); } else stopped = "before language";
    if (!stopped && go()) { await mind.consolidate(); steps.push("questions"); } else stopped ??= "before questions";
    if (options.claims) { if (!stopped && go()) { claims = await options.claims(); steps.push("claims"); } else stopped ??= "before claims"; }
    for (let i = 0; !stopped && i < (options.maxRehearsals ?? 20); i++) {
      if (!go()) { stopped = "during rehearsal"; break; }
      const r = await mind.rehearse();
      if (!r) break;
      if (r.outcome === "matched") rehearsal.matched++;
      else if (r.outcome === "abstained") rehearsal.abstained++;
      else rehearsal.counterexamples++;
      if (i === 0) steps.push("rehearsal");
    }
  } catch (error) {
    await mind.importMemory(checkpoint);
    restored = true;
    stopped = "failed: " + (error instanceof Error ? error.message : String(error)).slice(0, 120);
  }
  const after = measure(mind);
  return { steps, ...(stopped ? { stopped } : {}), ...(claims && !restored ? { claims } : {}), restored, before, after, rehearsal,
    benefit: { lexemes: after.lexemes - before.lexemes, facts: after.facts - before.facts, openGaps: before.openGaps - after.openGaps } };
}
