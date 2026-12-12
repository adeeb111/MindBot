/* The curriculum: what MindBot studies while the app is idle, built from the education packages it comes with.

     education/*.json ──▶ buildCurriculum() ──▶ Cortex queue (ordered by prerequisites)
                                                  │ one item per idle slice (studySlice)
            english lessons ──▶ LanguageAcademy.study ──▶ the bot's language memory
            package facts   ──▶ what the local education teacher may vouch for
                                                  │
                         spaced review (spaced.ts) of studied items, when due
                                                  │
           sleep (sleep.ts): consolidate words, then the mentor desk checks learned claims;
           accepted claims are promoted into memory, pending ones stay out of it, rejected ones are dropped

   Each package is cut into small items (16 lessons or 48 facts), each item needs the one before it, and the first
   item of a package needs the last item of every package it depends on. A slice studies at most one item, reviews a
   few due cards and checks a few claims, then lets everything go: nothing here stays in memory between slices.
   Progress is kept through space.ts under the MindBot's namespace (key "curriculum.v1"). */
import { Cortex, type CurriculumItem, type CurriculumRecord } from "./cortex.ts";
import { newCard, review, due, level, type Card, type ReviewLog } from "./spaced.ts";
import { MentorDesk, educationTeacher, factsSay, type Claim, type Teacher } from "./mentor.ts";
import { validatePackage, type EducationPackage, type PackageFact } from "./package.ts";
import type { LanguageObservation } from "./language.ts";
import type { Atom } from "./mir.ts";
import type { MindBotV2, Fact } from "./v2.ts";
import type { Kept } from "../space.ts";

export /** English first: it feeds the language memory every other subject is read with. */
const PRIORITIES = { english: 1 };
export const LESSONS_PER_ITEM = 16;
export const FACTS_PER_ITEM = 48;
const KEY = "curriculum.v1";
const DAY = 86_400_000;
const MAX_LOGS = 400, MAX_PENDING = 256, MAX_ACCEPTED = 512, MAX_REJECTED = 64;

export type CurriculumPart = { pkg: string; release: string; domain: string; kind: "lessons" | "facts"; from: number; to: number };
/** A claim read in a document or said in conversation, waiting for the mentor desk. */
export type LearnedClaim = { atom: Atom; negative: boolean; source: string; at: number; tries: number };
export type CurriculumState = {
  v: 1;
  cortex: CurriculumRecord[];
  cards: Card[];
  logs: ReviewLog[];
  pending: LearnedClaim[];
  accepted: LearnedClaim[];
  rejected: { claim: LearnedClaim; why: string }[];
};
export type SliceReport = {
  ran: boolean;
  /** why nothing (or not everything) ran: busy, resources:<reason>, done, stopped */
  waited?: string;
  studied?: string;
  reviewed: number;
  sleep?: { steps: string[]; stopped?: string; restored: boolean; lexemes: number; claims?: { accepted: number; rejected: number; pending: number } };
};
export type CurriculumProgress = {
  items: number; studied: number; next: string | null; due: number;
  domains: Record<string, { level: number; mastered: number; total: number }>;
  /** English words the language memory has kept (consolidated lexemes) */
  words: number;
  claims: { pending: number; accepted: number; rejected: number };
};

const fresh = (): CurriculumState => ({ v: 1, cortex: [], cards: [], logs: [], pending: [], accepted: [], rejected: [] });

/** Packages in dependency order (a package after everything it depends on), then by id. */
function ordered(packages: readonly EducationPackage[]): EducationPackage[] {
  const byId = new Map(packages.map(p => [p.id, p])), out: EducationPackage[] = [], seen = new Set<string>();
  const visit = (p: EducationPackage, path: Set<string>) => {
    if (seen.has(p.id) || path.has(p.id)) return;
    path.add(p.id);
    for (const d of p.dependencies) { const q = byId.get(d.id); if (q) visit(q, path); }
    seen.add(p.id); out.push(p);
  };
  for (const p of [...packages].sort((a, b) => a.id.localeCompare(b.id))) visit(p, new Set());
  return out;
}

/** The curriculum items for a set of packages, with what each item covers. */
export function buildCurriculum(packages: readonly EducationPackage[]): { items: CurriculumItem[]; parts: Map<string, CurriculumPart> } {
  const items: CurriculumItem[] = [], parts = new Map<string, CurriculumPart>(), last = new Map<string, string>();
  for (const p of ordered(packages)) {
    const chunks: [CurriculumPart["kind"], number, number][] = [];
    const lessons = p.language?.length ?? 0;
    for (let i = 0; i < lessons; i += LESSONS_PER_ITEM) chunks.push(["lessons", i, Math.min(lessons, i + LESSONS_PER_ITEM)]);
    for (let i = 0; i < p.facts.length; i += FACTS_PER_ITEM) chunks.push(["facts", i, Math.min(p.facts.length, i + FACTS_PER_ITEM)]);
    let before: string | undefined;
    chunks.forEach(([kind, from, to], n) => {
      const id = `${p.id}.${n + 1}`;
      const prerequisites = before ? [before] : p.dependencies.map(d => last.get(d.id)).filter((x): x is string => !!x).slice(0, 16);
      const bytes = kind === "lessons" ? p.language!.slice(from, to).reduce((s, o) => s + JSON.stringify(o).length, 0)
        : p.facts.slice(from, to).reduce((s, f) => s + JSON.stringify(f).length, 0);
      items.push({ id, topics: [p.domain, kind], prerequisites, expectedBytes: Math.max(1, Math.min(65536, bytes)) });
      parts.set(id, { pkg: p.id, release: p.release, domain: p.domain, kind, from, to });
      before = id;
    });
    if (before) last.set(p.id, before);
  }
  return { items: items.slice(0, 128), parts };
}

/** The facts of every studied facts item: what the education teacher may vouch for. */
export function studiedFacts(state: CurriculumState, packages: readonly EducationPackage[]): PackageFact[] {
  const { parts } = buildCurriculum(packages), byId = new Map(packages.map(p => [p.id, p]));
  return state.cortex.filter(r => r.studied).flatMap(r => {
    const part = parts.get(r.item.id);
    return part?.kind === "facts" ? byId.get(part.pkg)!.facts.slice(part.from, part.to) : [];
  });
}

/** Reads the kept progress; anything unreadable starts again from nothing (progress, never knowledge, is lost). */
export function readState(kept: Pick<Kept, "getItem">): CurriculumState {
  try {
    const raw = kept.getItem(KEY);
    if (!raw) return fresh();
    const s = JSON.parse(raw) as CurriculumState;
    if (s?.v !== 1 || !Array.isArray(s.cortex) || !Array.isArray(s.cards) || !Array.isArray(s.logs) || !Array.isArray(s.pending) ||
        !Array.isArray(s.accepted) || !Array.isArray(s.rejected)) return fresh();
    return s;
  } catch { return fresh(); }
}
export function writeState(kept: Pick<Kept, "setItem">, s: CurriculumState) {
  s.logs = s.logs.slice(-MAX_LOGS); s.pending = s.pending.slice(-MAX_PENDING);
  s.accepted = s.accepted.slice(-MAX_ACCEPTED); s.rejected = s.rejected.slice(-MAX_REJECTED);
  kept.setItem(KEY, JSON.stringify(s));
}

/** A cortex holding the curriculum, with the kept progress applied (items that no longer exist are dropped). */
function cortexOf(state: CurriculumState, items: CurriculumItem[]): Cortex {
  const cortex = new Cortex(), kept = new Map(state.cortex.map(r => [r.item.id, r]));
  cortex.restore(items.map(item => {
    const r = kept.get(item.id);
    return { item, attempts: Math.min(3, r?.attempts ?? 0), studied: !!r?.studied && (r?.attempts ?? 0) > 0 };
  }));
  return cortex;
}

const knownConcepts = (mind: MindBotV2, lang: string) => {
  const out = new Set<string>();
  for (const senses of mind.languageModel().senses.get(lang)?.values() ?? []) if (senses[0]) out.add(senses[0].concept);
  return out;
};
type Lesson = Omit<LanguageObservation, "ref"> & { meaning?: { predicate: string; roles: Record<string, string> } };
const conceptsOf = (o: Lesson) => o.meaning ? [o.meaning.predicate, ...Object.values(o.meaning.roles)] : [];

/** Lessons of a part as language observations of the bot's own memory. */
function observations(p: EducationPackage, part: CurriculumPart): LanguageObservation[] {
  const source = `education.${p.id}`;
  return p.language!.slice(part.from, part.to).map((o, i) =>
    ({ ...structuredClone(o), id: `${source}.${p.release}.${o.id}`, ref: { source, revision: p.release, span: "l" + (part.from + i) } }) as LanguageObservation);
}

/** Grades one studied item by what memory holds now: lessons by how many of their words are known, facts by whether
 *  anything learned since contradicts them. */
function grade(mind: MindBotV2, p: EducationPackage, part: CurriculumPart): 0 | 1 | 2 {
  if (part.kind === "lessons") {
    const lessons = (p.language!.slice(part.from, part.to) as Lesson[]).filter(o => o.meaning);
    const known = knownConcepts(mind, "en"), all = lessons.flatMap(conceptsOf);
    if (!all.length) return 2;
    const share = all.filter(c => known.has(c)).length / all.length;
    return share >= 0.9 ? 2 : share >= 0.5 ? 1 : 0;
  }
  for (const f of p.facts.slice(part.from, part.to)) {
    const state = mind.query(f.atom).state;
    if (f.negative ? state === "positive-support" : state === "negative-support") return 0;
  }
  return 2;
}

export type SliceOptions = {
  mind: MindBotV2;
  packages: () => Promise<EducationPackage[]>;
  kept: Pick<Kept, "getItem" | "setItem">;
  /** true while nothing else wants the foreground; checked between steps */
  idle: () => boolean;
  now?: number;
  /** extra teachers the host supplies; a remote one only when `allowRemote` */
  teachers?: Teacher[];
  allowRemote?: boolean;
  /** how many teachers must agree before a claim is promoted (default 1: the education teacher) */
  agreement?: number;
  /** claims checked per slice (default 8) */
  claimsPerSlice?: number;
  reviewsPerSlice?: number;
};

/** One idle slice: study the next item, review due cards, then sleep (consolidate, check claims). Never throws. */
export async function studySlice(o: SliceOptions): Promise<SliceReport> {
  const report: SliceReport = { ran: false, reviewed: 0 };
  if (!o.idle()) return { ...report, waited: "busy" };
  const now = o.now ?? Date.now();
  const packages = await o.packages();
  const byId = new Map(packages.map(p => [p.id, p]));
  const { items, parts } = buildCurriculum(packages);
  const state = readState(o.kept);
  const cortex = cortexOf(state, items);
  report.ran = true;
  let language = false;
  /* 1. the next item, if prerequisites allow */
  const { LanguageAcademy } = await import("./academy.ts");
  const academy = new LanguageAcademy(o.mind, { localOnly: !o.allowRemote });
  const done = await cortex.studyOne(null, { maxBytes: 65536, foregroundIdle: o.idle, priorities: PRIORITIES }, async item => {
    const part = parts.get(item.id)!, p = byId.get(part.pkg)!;
    if (part.kind === "facts") return { reported: part.to - part.from, unresolved: 0 };
    const known = new Set(o.mind.languageSnapshot().observations.map(x => x.id));
    const obs = observations(p, part).filter(x => !known.has(x.id));
    if (obs.length) await academy.study("en", { source: `education.${p.id}`, revision: p.release }, obs);
    language = true;
    return { reported: part.to - part.from, unresolved: 0 };
  });
  if (done?.reported) {
    report.studied = done.item;
    const part = parts.get(done.item)!;
    if (!state.cards.some(c => c.item === done.item)) state.cards.push({ ...newCard(done.item, part.domain, now), due: now + DAY });
  }
  /* 2. spaced review of what is due */
  for (const card of due(state.cards, now, o.reviewsPerSlice ?? 4)) {
    if (!o.idle()) { report.waited = "stopped"; break; }
    const part = parts.get(card.item);
    if (!part) continue;
    if (part.kind === "lessons") language = true;
    const quality = grade(o.mind, byId.get(part.pkg)!, part);
    const r = review(card, quality, now);
    state.cards[state.cards.indexOf(card)] = r.card;
    state.logs.push(r.log);
    report.reviewed++;
  }
  /* 3. sleep: consolidate what was read, then check learned claims before promoting them */
  let staged: Pick<CurriculumState, "pending" | "accepted" | "rejected"> | undefined;
  const hasClaims = state.pending.length > 0;
  if ((language || hasClaims) && o.idle()) {
    const { sleep } = await import("./sleep.ts");
    const before = o.mind.languageSnapshot().consolidated.length;
    const night = await sleep(o.mind, {
      maxRehearsals: 4, mayContinue: o.idle,
      ...(hasClaims ? { claims: async () => { staged = await checkClaims(o, state, packages); return { accepted: staged.accepted.length - state.accepted.length, rejected: staged.rejected.length - state.rejected.length, pending: staged.pending.length }; } } : {}),
    });
    if (night.restored) staged = undefined;
    else if (language) await academy.sleep({ foregroundIdle: o.idle });
    report.sleep = { steps: night.steps, ...(night.stopped ? { stopped: night.stopped } : {}), restored: night.restored, lexemes: o.mind.languageSnapshot().consolidated.length - before, ...(night.claims ? { claims: night.claims } : {}) };
  }
  if (staged) Object.assign(state, staged);
  state.cortex = cortex.snapshot();
  try { writeState(o.kept, state); } catch { /* progress not kept; memory is */ }
  if (!report.studied && !report.reviewed && !hasClaims && !cortex.next(null, 65536)) report.waited ??= "done";
  return report;
}

/** The mentor desk on the pending claims: accepted ones are promoted into memory as facts, rejected ones dropped,
 *  the rest stay pending (and are never answered as fact, because they are not in memory). */
async function checkClaims(o: SliceOptions, state: CurriculumState, packages: EducationPackage[]) {
  const facts = studiedFacts(state, packages);
  const desk = new MentorDesk({ localOnly: !o.allowRemote, maxCost: 100, agreement: Math.max(1, o.agreement ?? 1), timeoutMs: 2000 });
  desk.add(educationTeacher(async () => facts));
  /* a remote teacher only when the host allowed it; otherwise it is left out, never asked */
  for (const t of o.teachers ?? []) if (t.location === "local" || o.allowRemote) desk.add(t);
  const pending: LearnedClaim[] = [], accepted = [...state.accepted], rejected = [...state.rejected];
  const key = (c: Claim) => JSON.stringify([c.atom.relation, c.atom.args, c.negative]);
  const promote: LearnedClaim[] = [];
  for (const [i, claim] of state.pending.entries()) {
    if (i >= (o.claimsPerSlice ?? 8) || !o.idle()) { pending.push(claim); continue; }
    const mine: Claim = { atom: claim.atom, negative: claim.negative };
    const known = (atom: Atom) => {
      const said = factsSay(facts, { atom, negative: false });
      return said === "agree" ? "positive-support" : said === "deny" ? "negative-support" : o.mind.query(atom).state;
    };
    const verdicts = await desk.consult(claim.atom, known);
    const same = verdicts.find(v => key(v.claim) === key(mine));
    const opposite = verdicts.find(v => key(v.claim) === key({ ...mine, negative: !mine.negative }));
    const state1 = known(claim.atom);
    const contradicted = mine.negative ? state1 === "positive-support" : state1 === "negative-support";
    if (contradicted || opposite?.status === "accepted" || same?.status === "rejected") rejected.push({ claim, why: same?.why ?? "a teacher says otherwise" });
    else if (same?.status === "accepted") { accepted.push(claim); promote.push(claim); }
    else pending.push({ ...claim, tries: claim.tries + 1 });
  }
  if (promote.length) await promoteAccepted(o.mind, accepted);
  return { pending, accepted, rejected };
}

/** The accepted claims as the one source "mentor-accepted" in the research engine, replacing what it held. Each
 *  write is a new revision (the count and the content's digest; a set seen before gets a further mark), so a set that
 *  shrank and grew again, or stays at the cap, never reuses a revision the engine already has. */
async function promoteAccepted(mind: MindBotV2, accepted: LearnedClaim[]) {
  const all = accepted.slice(-MAX_ACCEPTED);
  if (!all.length) { await mind.forget("mentor-accepted"); return; }
  const bytes = new TextEncoder().encode(JSON.stringify(all.map(c => [c.atom, c.negative, c.source])));
  const digest = [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map(b => b.toString(16).padStart(2, "0")).join("");
  const used = new Set(mind.revisionsOf("mentor-accepted"));
  let revision = "r" + all.length + "." + digest.slice(0, 12);
  for (let n = 2; used.has(revision); n++) revision = "r" + all.length + "." + digest.slice(0, 12) + "." + n;
  const facts1: Fact[] = all.map((c, n) => ({ id: `mentor.${n}`, source: "mentor-accepted", revision, atom: c.atom, negative: c.negative,
    provenance: { origin: c.source, scope: "mentor-accepted", observedAt: c.at, extraction: "manual" } }));
  await mind.replaceSource({ source: "mentor-accepted", revision, digest }, facts1);
}

/** Forgets every claim that came from `source` (a document forgotten, forget.ts): waiting, accepted or refused. When
 *  an accepted one went and `mind` is given, the claims the engine treats as accepted are written again without it.
 *  How many claims went. */
export async function forgetClaimsFrom(kept: Pick<Kept, "getItem" | "setItem">, source: string, mind?: MindBotV2): Promise<number> {
  const state = readState(kept);
  const pending = state.pending.filter(c => c.source !== source), accepted = state.accepted.filter(c => c.source !== source);
  const rejected = state.rejected.filter(r => r.claim.source !== source);
  const gone = state.pending.length - pending.length + state.accepted.length - accepted.length + state.rejected.length - rejected.length;
  if (!gone) return 0;
  writeState(kept, { ...state, pending, accepted, rejected });
  if (mind && accepted.length !== state.accepted.length) await promoteAccepted(mind, accepted);
  return gone;
}

/** Every source a queued, accepted or rejected claim was read in. */
export function claimSources(kept: Pick<Kept, "getItem" | "setItem">): string[] {
  const state = readState(kept);
  return [...new Set([...state.pending.map(c => c.source), ...state.accepted.map(c => c.source), ...state.rejected.map(r => r.claim.source)])];
}

/** Queues a claim read in a document or said in conversation for the mentor desk. Returns false when it is malformed
 *  or already queued. */
export function queueClaim(kept: Pick<Kept, "getItem" | "setItem">, claim: { atom: Atom; negative?: boolean; source: string }, now = Date.now()): boolean {
  const a = claim?.atom;
  if (!a || typeof a.relation !== "string" || !/^[a-z0-9-]{1,64}$/.test(a.relation) || !Array.isArray(a.args) || a.args.length < 1 || a.args.length > 4 ||
      !a.args.every(x => typeof x === "string" && x.length > 0 && x.length <= 128) || typeof claim.source !== "string" || !claim.source || claim.source.length > 128) return false;
  const state = readState(kept);
  const k = JSON.stringify([a.relation, a.args, !!claim.negative]);
  if ([...state.pending, ...state.accepted].some(c => JSON.stringify([c.atom.relation, c.atom.args, c.negative]) === k)) return false;
  state.pending.push({ atom: { relation: a.relation, args: [...a.args] }, negative: !!claim.negative, source: claim.source, at: now, tries: 0 });
  writeState(kept, state);
  return true;
}

/** Where the curriculum stands. `mind` (optional) adds how many words the language memory has kept. */
export async function progress(kept: Pick<Kept, "getItem">, packages: EducationPackage[], mind?: MindBotV2, now = Date.now()): Promise<CurriculumProgress> {
  const state = readState(kept), { items, parts } = buildCurriculum(packages), cortex = cortexOf(state, items);
  const studied = cortex.snapshot().filter(r => r.studied).length;
  const domains: CurriculumProgress["domains"] = {};
  for (const d of new Set([...parts.values()].map(p => p.domain))) domains[d] = level(state.cards, state.logs, d);
  const words = mind ? mind.languageSnapshot().consolidated.filter(c => c.kind === "lexeme" && c.lang === "en").length : 0;
  return { items: items.length, studied, next: cortex.next(null, 65536, PRIORITIES)?.id ?? null, due: due(state.cards, now, 1000).length, domains, words,
    claims: { pending: state.pending.length, accepted: state.accepted.length, rejected: state.rejected.length } };
}


/* the packages, read only when a slice or a progress view needs them (esbuild bundles each, as general.ts does) */
const FILES: Record<string, () => Promise<{ default: unknown }>> = {
  "foundations-common-sense": () => import("../../education/foundations-common-sense.json", { with: { type: "json" } }),
  "foundations-computing": () => import("../../education/foundations-computing.json", { with: { type: "json" } }),
  "foundations-documents": () => import("../../education/foundations-documents.json", { with: { type: "json" } }),
  "foundations-english": () => import("../../education/foundations-english.json", { with: { type: "json" } }),
  "foundations-geography": () => import("../../education/foundations-geography.json", { with: { type: "json" } }),
  "foundations-logic": () => import("../../education/foundations-logic.json", { with: { type: "json" } }),
  "foundations-money": () => import("../../education/foundations-money.json", { with: { type: "json" } }),
  "foundations-maths": () => import("../../education/foundations-maths.json", { with: { type: "json" } }),
  "foundations-science": () => import("../../education/foundations-science.json", { with: { type: "json" } }),
  "foundations-time": () => import("../../education/foundations-time.json", { with: { type: "json" } }),
};

/** The education packages MindBot comes with, checked; a package that fails to load or check is left out. */
export async function educationPackages(): Promise<EducationPackage[]> {
  const out = await Promise.all(Object.values(FILES).map(async load => {
    try { const p = (await load()).default; validatePackage(p); return p as EducationPackage; } catch { return null; }
  }));
  return out.filter((p): p is EducationPackage => p !== null);
}
