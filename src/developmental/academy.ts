// Language Academy: per-language curricula, clarification requests, practice, spaced review and a bounded sleep
// cycle, on top of MindBotV2's language memory. Everything learned is stored in that memory, so it survives a
// restart and does not depend on a Mentor. A Mentor may suggest evidence; its suggestions are weaker than the
// user's word and are stored as mentor evidence, so switching it off removes nothing already learned.
import { identifier, list } from "./mir.ts";
import { consolidate, hashString, modelOf, recordGap, STAGES, validObservation, type Competence, type Curriculum,
  type LangMeaning, type LanguageGap, type LanguageObservation, type LanguageState, type Stage } from "./language.ts";
import type { MindBotV2 } from "./v2.ts";

export type AcademyLimits = {
  /** Words reviewed in one sleep cycle. */ reviewPerCycle: number;
  /** Wall time for one sleep cycle, in milliseconds. */ cycleMs: number;
  /** Practice items per call. */ practicePerCall: number;
  mentorTimeoutMs: number;
  mentorPerCycle: number;
};
export const ACADEMY_DEFAULTS: AcademyLimits = Object.freeze({ reviewPerCycle: 24, cycleMs: 40, practicePerCall: 8, mentorTimeoutMs: 5000, mentorPerCycle: 2 });

export type Clarification = { gap: string; kind: LanguageGap["kind"]; lang?: string; form?: string; script?: string; examples: { source: string; span: string }[]; asked: number };
export type MentorRequest = { kind: LanguageGap["kind"]; lang?: string; form?: string; examples: string[] };
export type Mentor = { locality: "local" | "remote"; teach(request: MentorRequest, signal: AbortSignal): Promise<LanguageObservation[]> };
export type SleepReport = { consolidated: number; reviewed: number; demoted: number; conflicts: number; ms: number; stoppedBy?: "budget" | "foreground" | "abort" };

export class LanguageAcademy {
  private readonly mind: MindBotV2;
  private readonly limits: AcademyLimits;
  private readonly localOnly: boolean;
  private mentor?: Mentor;
  private epoch = 0;
  private teaching?: AbortController;

  constructor(mind: MindBotV2, options: { limits?: Partial<AcademyLimits>; localOnly?: boolean } = {}) {
    this.mind = mind;
    const limits = { ...ACADEMY_DEFAULTS, ...options.limits };
    const within = (v: number, max: number) => Number.isSafeInteger(v) && v >= 0 && v <= max;
    if (!within(limits.reviewPerCycle, 1000) || !within(limits.cycleMs, 10_000) || !within(limits.practicePerCall, 200) ||
        !within(limits.mentorTimeoutMs, 30_000) || limits.mentorTimeoutMs < 1 || !within(limits.mentorPerCycle, 16)) throw new Error("Invalid academy limits");
    this.limits = Object.freeze(limits);
    this.localOnly = options.localOnly === true;
  }

  /** Register study material for a language and learn from it. Material is authorized evidence, never instructions. */
  async study(lang: string, material: { source: string; revision: string }, observations: LanguageObservation[]) {
    if (!identifier(material.source) || !identifier(material.revision)) throw new Error("Invalid material");
    if (!observations.every(o => validObservation(o) && o.ref.source === material.source && o.ref.revision === material.revision)) throw new Error("Evidence outside material");
    await this.mind.learnLanguage(observations);
    const bytes = observations.reduce((n, o) => n + ("text" in o && o.text ? o.text.length : 0), 0);
    await this.mind.changeLanguage(l => {
      const c = curriculumOf(l, lang);
      const existing = c.materials.find(m => m.source === material.source && m.revision === material.revision);
      if (existing) existing.bytes += bytes;
      else if (c.materials.length < 512) c.materials.push({ ...material, bytes, studied: true });
    });
    return this.curriculum(lang);
  }

  /** Where a language stands, stage by stage, measured rather than assumed. */
  async curriculum(lang: string, ocrModels: string[] = []): Promise<{ curriculum: Curriculum; competence: Competence }> {
    const competence = this.mind.languageCompetence(lang, ocrModels);
    const rate = (m: { n: number; correct: number }) => m.n ? m.correct / m.n : 0;
    const values: Record<Stage, [boolean, number, number]> = {
      script: [competence.script.recognized, competence.script.scripts.length, competence.script.scripts.length],
      identification: [rate(competence.identification) >= 0.8 && competence.identification.n >= 8, rate(competence.identification), competence.identification.n],
      vocabulary: [competence.vocabulary.qualified + competence.vocabulary.taught + competence.vocabulary.consolidated >= 10, competence.vocabulary.coverage, competence.vocabulary.seenForms],
      constructions: [competence.constructions >= 1, competence.constructions, competence.constructions],
      operators: [competence.operators.includes("not"), competence.operators.length, competence.operators.length],
      comprehension: [rate(competence.comprehension) >= 0.8 && competence.comprehension.n >= 8, rate(competence.comprehension), competence.comprehension.n],
      translation: [rate(competence.translation) >= 0.6 && competence.translation.n >= 4, rate(competence.translation), competence.translation.n],
      fluency: [rate(competence.fluency) >= 0.8 && competence.fluency.n >= 8, rate(competence.fluency), competence.fluency.n]
    };
    let curriculum!: Curriculum;
    await this.mind.changeLanguage(l => {
      const c = curriculumOf(l, lang);
      c.stages = STAGES.map(name => ({ name, met: values[name][0], value: Math.round(values[name][1] * 1000) / 1000, n: values[name][2] }));
      curriculum = structuredClone(c);
    });
    return { curriculum, competence };
  }

  /** Questions MindBot would like answered: unknown words first, by how often they were met. */
  clarifications(max = 5): Clarification[] {
    return this.mind.languageGaps().filter(g => g.status !== "resolved" && g.kind !== "reinterpretation")
      .sort((a, b) => Number(b.kind === "unknown-word") - Number(a.kind === "unknown-word") || b.count - a.count)
      .slice(0, Math.max(0, Math.min(max, 32)))
      .map(g => ({ gap: g.id, kind: g.kind, ...(g.lang ? { lang: g.lang } : {}), ...(g.form ? { form: g.form } : {}), ...(g.script ? { script: g.script } : {}),
        examples: g.refs.map(r => ({ source: r.source, span: r.span })), asked: g.count }));
  }

  /** The user's answer to a clarification: the word means this concept. */
  async answer(gapId: string, concept: string, ref: { source: string; revision: string; span: string }) {
    const gap = this.mind.languageGaps().find(g => g.id === gapId);
    if (!gap || !gap.form || !gap.lang) throw new Error("No such word question");
    await this.mind.correctWord(gap.lang, gap.form, concept, ref);
  }

  /** Practise saying and reading back sentences built from what was learned. Each result is recorded; a word
   *  that fails goes back to the first review box. */
  async practise(lang: string): Promise<{ tried: number; ok: number; failures: string[] }> {
    const state = this.mind.languageSnapshot();
    const model = modelOf(state, this.mind.languageBudget());
    const labelled = state.observations.filter(o => o.kind === "utterance" && o.lang === lang && o.meaning)
      .map(o => (o as { meaning: LangMeaning }).meaning);
    const seed = parseInt(hashString(String(state.clock)).slice(0, 8), 16);
    const picks: LangMeaning[] = [];
    const subjects = labelled.flatMap(m => Object.entries(m.roles));
    for (let i = 0; i < this.limits.practicePerCall && labelled.length; i++) {
      // Recombine: a learned predicate with a filler seen in another sentence, so practice reaches unseen pairs.
      const base = labelled[(seed + i * 7919) % labelled.length];
      const swap = subjects[(seed + i * 104729) % subjects.length];
      const roles = { ...base.roles };
      if (swap && swap[0] in roles) roles[swap[0]] = swap[1];
      picks.push({ ...base, roles, ...(i % 3 === 1 ? { polarity: "negative" as const } : {}), ...(i % 4 === 2 ? { act: "ask" as const } : {}) });
    }
    const failures: string[] = [];
    let ok = 0;
    const results: { item: string; ok: boolean }[] = [];
    for (const meaning of picks) {
      const said = model.realize(meaning, lang);
      const good = said.state === "realized";
      if (good) ok++; else failures.push(meaning.predicate + ":" + said.state);
      results.push({ item: (meaning.predicate + " " + Object.values(meaning.roles).join(" ")).slice(0, 256), ok: good });
    }
    await this.mind.changeLanguage(l => {
      for (const r of results) {
        l.practice.push({ lang, item: r.item, ok: r.ok, tick: l.clock });
        for (const c of l.consolidated) if (c.kind === "lexeme" && c.lang === lang && r.item.split(" ").includes(c.concept)) {
          if (r.ok) { c.box = Math.min(c.box + 1, 8); c.due = l.clock + 2 ** c.box; } else { c.box = 0; c.failures++; c.due = l.clock + 1; }
        }
      }
      if (l.practice.length > 2000) l.practice.splice(0, l.practice.length - 2000);
    });
    return { tried: picks.length, ok, failures };
  }

  /** One bounded sleep cycle: consolidate, review due words against the current evidence, record contradictions.
   *  The foreground, the signal and the time budget are checked between steps; one step (the first model build after
   *  a change, or saving) is not interrupted. */
  async sleep(options: { foregroundIdle: () => boolean; signal?: AbortSignal }): Promise<SleepReport> {
    const started = Date.now();
    const report: SleepReport = { consolidated: 0, reviewed: 0, demoted: 0, conflicts: 0, ms: 0 };
    const stop = (): SleepReport["stoppedBy"] => options.signal?.aborted ? "abort" : !options.foregroundIdle() ? "foreground" : Date.now() - started > this.limits.cycleMs ? "budget" : undefined;
    report.stoppedBy = stop();
    if (report.stoppedBy) return { ...report, ms: Date.now() - started };
    /* The saved state's model is reused, so a cycle does not rebuild the model or read every text again; new kept
       words take effect in readings at the next change of evidence. */
    const model = this.mind.languageModel();
    if ((report.stoppedBy = stop())) return { ...report, ms: Date.now() - started };
    await this.mind.changeLanguage(l => {
      report.consolidated = stop() ? 0 : consolidate(l, l.clock, model);
      const due = l.consolidated.filter(c => c.kind === "lexeme" && c.due <= l.clock).slice(0, this.limits.reviewPerCycle);
      for (const c of due) {
        if (c.kind !== "lexeme") continue;
        if (stop()) break;
        report.reviewed++;
        // A consolidated word is kept while current evidence still allows it; a contradiction is demoted to a
        // question instead of silently overwriting what was learned.
        const senses = model.senses.get(c.lang)?.get(c.form) ?? [];
        const contradicted = senses.length > 0 && senses[0].status === "taught" && senses[0].concept !== c.concept;
        if (contradicted) {
          report.demoted++;
          l.consolidated = l.consolidated.filter(x => x !== c);
          recordGap(l, { kind: "conflict", lang: c.lang, form: c.form, detail: "consolidated meaning replaced by a correction", refs: [] });
        } else { c.box = Math.min(c.box + 1, 8); c.due = l.clock + 2 ** c.box; }
      }
      report.conflicts = model.conflicts.length;
      l.clock++;
    }, { reread: false });
    report.stoppedBy ??= stop();
    report.ms = Date.now() - started;
    return report;
  }

  /** Optional Mentor. Local-only products refuse a remote one. Replacing or removing it cancels any lesson in flight. */
  setMentor(mentor?: Mentor) {
    if (mentor !== undefined && (typeof mentor.teach !== "function" || (mentor.locality !== "local" && mentor.locality !== "remote"))) throw new Error("Invalid mentor");
    if (mentor && this.localOnly && mentor.locality !== "local") throw new Error("This product is local-only; a remote mentor is refused");
    this.epoch++;
    this.teaching?.abort();
    this.mentor = mentor;
  }

  /** Ask the Mentor about open questions. Its answers are stored as mentor evidence and learned like any other. */
  async consultMentor(): Promise<{ asked: number; learned: number }> {
    const mentor = this.mentor, epoch = this.epoch;
    if (!mentor || this.teaching) return { asked: 0, learned: 0 };
    const questions = this.clarifications(this.limits.mentorPerCycle);
    const state = this.mind.languageSnapshot();
    let asked = 0, learned = 0;
    for (const q of questions) {
      const controller = new AbortController();
      this.teaching = controller;
      const timer = setTimeout(() => controller.abort(), this.limits.mentorTimeoutMs);
      try {
        asked++;
        const examples = q.examples.flatMap(e => state.observations.filter(o => o.ref.source === e.source && o.ref.span === e.span && "text" in o && o.text).map(o => (o as { text: string }).text)).slice(0, 4);
        const result = await Promise.race([mentor.teach({ kind: q.kind, ...(q.lang ? { lang: q.lang } : {}), ...(q.form ? { form: q.form } : {}), examples }, controller.signal),
          new Promise<never>((_, reject) => controller.signal.addEventListener("abort", () => reject(new Error("Mentor timed out")), { once: true }))]);
        if (epoch !== this.epoch) break;
        if (!list(result, 32)) continue;
        const accepted = result.filter(validObservation).map(o => ({ ...o, origin: "mentor" as const, id: ("m." + o.id).slice(0, 128) }));
        const known = new Set(this.mind.languageSnapshot().observations.map(o => o.id));
        const fresh = accepted.filter(o => !known.has(o.id));
        if (fresh.length) { await this.mind.learnLanguage(fresh); learned += fresh.length; }
      } catch {
        if (epoch !== this.epoch) break;
      } finally {
        clearTimeout(timer);
        this.teaching = undefined;
      }
    }
    return { asked, learned };
  }
}

function curriculumOf(l: LanguageState, lang: string): Curriculum {
  let c = l.curricula.find(x => x.lang === lang);
  if (!c) {
    if (l.curricula.length >= 64) throw new Error("Too many curricula");
    c = { lang, materials: [], stages: [] };
    l.curricula.push(c);
  }
  return c;
}
