// Developmental language engine (V2 phase 7). No language is built in: vocabulary, word meanings, constructions,
// negation and uncertainty markers, affixes and language identities are all acquired from authorized observations.
// What is preprogrammed is in script.ts (Unicode scripts and segmentation) and is published in Genesis.primitives.
//
// Learned knowledge is recomputed from evidence on every change, so forgetting a source or correcting a word removes
// exactly what depended on it. Consolidated knowledge (kept after a book is closed) carries its source dependencies.
// Documents are data. Nothing here executes, follows or routes text.
import { identifier, list } from "./mir.ts";
import { detectScripts, foldKey, tokenize, type Script, type Token } from "./script.ts";
import { adpositionOf, closedWords, generate, isPack2, lemmatize, packFor, PACKS, readClause, type AnyPack, type Clause, type NounPhrase } from "./grammar.ts";
import { own as ownEntry } from "./grammar-engine.ts";
import { MeaningChecker } from "./meaning-check.ts";

export type Op = "not" | "possible" | "ask";
export const OPS: readonly Op[] = ["not", "possible", "ask"];
/** A meaning over language-independent concept identities. Roles name what each concept does in the proposition. */
export type LangMeaning = {
  predicate: string;
  roles: Record<string, string>;
  polarity: "positive" | "negative";
  modality: "asserted" | "possible";
  act: "state" | "ask";
  /** Present when it is not the present tense. Facts in V2 are tenseless; tense is kept for reading and saying. */
  tense?: "past" | "future";
};
export type LangRef = { source: string; revision: string; span: string };
export type Origin = "document" | "conversation" | "correction" | "mentor" | "curriculum";
export type LanguageObservation =
  | { id: string; kind: "utterance"; ref: LangRef; origin: Origin; lang?: string; text?: string; meaning?: LangMeaning }
  | { id: string; kind: "aligned"; ref: LangRef; origin: Origin; lang: string; text?: string; pair: { lang: string; text: string } }
  | { id: string; kind: "gloss"; ref: LangRef; origin: Origin; lang: string; form: string; concept: string; negative: boolean };
export type Dep = { source: string; revision: string };
export type Position = "before-pred" | "after-pred" | "initial" | "final" | "free";
export type Consolidated =
  | { kind: "lexeme"; lang: string; form: string; concept: string; deps: Dep[]; box: number; due: number; failures: number }
  | { kind: "construction"; lang: string; parts: string[]; deps: Dep[] }
  | { kind: "operator"; lang: string; form: string; op: Op; position: Position; deps: Dep[] };
export type GapKind = "unknown-word" | "unknown-language" | "unknown-construction" | "ambiguous" | "conflict" | "reinterpretation";
const GAP_KINDS: readonly GapKind[] = ["unknown-word", "unknown-language", "unknown-construction", "ambiguous", "conflict", "reinterpretation"];
export type LanguageGap = {
  id: string; kind: GapKind; lang?: string; form?: string; script?: string; detail?: string;
  refs: LangRef[]; count: number; status: "open" | "asked" | "resolved";
};
export const STAGES = ["script", "identification", "vocabulary", "constructions", "operators", "comprehension", "translation", "fluency"] as const;
export type Stage = typeof STAGES[number];
export type Curriculum = {
  lang: string;
  materials: { source: string; revision: string; bytes: number; studied: boolean }[];
  stages: { name: Stage; met: boolean; value: number; n: number }[];
};
export type Practice = { lang: string; item: string; ok: boolean; tick: number; source?: string };
export type Derivation = {
  source: string; revision: string; fact?: string;
  atom: { relation: string; args: string[] }; negative: boolean; modality: "asserted" | "possible";
  lexemes: string[]; construction: string;
  /** Kept when the sentence was not in the present tense. Only present-tense statements become current facts. */
  tense?: "past" | "future";
};
export type LanguageState = {
  version: 1; clock: number;
  observations: LanguageObservation[]; consolidated: Consolidated[]; gaps: LanguageGap[];
  curricula: Curriculum[]; practice: Practice[]; derivations: Derivation[];
};

export const LIMITS = Object.freeze({
  observations: 6000, consolidated: 20000, gaps: 512, curricula: 64, practice: 2000, derivations: 8192,
  text: 1024, roles: 4, tokens: 48, languages: 64
});

/** Work limits for the learner, so it stays light on a small machine (4 GB RAM, two cores). The model is rebuilt
 *  from evidence after each change; these bound that rebuild. Hosts may lower or raise them within the caps. */
export type LanguageBudget = { modelItems: number; emIterations: number };
export const LANGUAGE_BUDGET_DEFAULTS: LanguageBudget = Object.freeze({ modelItems: 1500, emIterations: 8 });
let budget: LanguageBudget = LANGUAGE_BUDGET_DEFAULTS;
/** Merge and check a budget. Instances keep their own (MindBotV2.configureLanguage); this does not change any. */
export function mergeLanguageBudget(base: LanguageBudget, next: Partial<LanguageBudget>): LanguageBudget {
  const merged = { modelItems: next.modelItems ?? base.modelItems, emIterations: next.emIterations ?? base.emIterations };
  if (!Number.isSafeInteger(merged.modelItems) || merged.modelItems < 50 || merged.modelItems > LIMITS.observations ||
      !Number.isSafeInteger(merged.emIterations) || merged.emIterations < 1 || merged.emIterations > 30) throw new Error("Invalid language budget");
  return Object.freeze(merged);
}
/** The process default, used by instances that set no budget of their own. */
export function configureLanguage(next: Partial<LanguageBudget>) { budget = mergeLanguageBudget(budget, next); }
export const languageBudget = () => budget;

export const emptyLanguageState = (): LanguageState =>
  ({ version: 1, clock: 0, observations: [], consolidated: [], gaps: [], curricula: [], practice: [], derivations: [] });

// ---------------------------------------------------------------------------------------------------------------
// Validation. Snapshots come from storage and are checked before use.

export const langCode = (v: unknown): v is string => typeof v === "string" && /^[a-z][a-z0-9-]{0,23}$/.test(v);
const concept = (v: unknown): v is string => identifier(v) && !v.startsWith("op:");
const text = (v: unknown, max: number = LIMITS.text): v is string => typeof v === "string" && v.length > 0 && v.length <= max;
const own = (v: unknown, required: string[], optional: string[] = []): v is Record<string, unknown> => {
  if (!v || typeof v !== "object" || Array.isArray(v)) return false;
  const proto = Object.getPrototypeOf(v);
  if (proto !== Object.prototype && proto !== null) return false;
  const keys = Object.keys(v);
  return required.every(k => Object.hasOwn(v, k)) && keys.every(k => required.includes(k) || optional.includes(k));
};
const ref = (v: unknown): v is LangRef => own(v, ["source", "revision", "span"]) && identifier(v.source) && identifier(v.revision) && text(v.span, 128);
const dep = (v: unknown): v is Dep => own(v, ["source", "revision"]) && identifier(v.source) && identifier(v.revision);
const origins: Origin[] = ["document", "conversation", "correction", "mentor", "curriculum"];

export function validMeaning(m: unknown): m is LangMeaning {
  if (!own(m, ["predicate", "roles", "polarity", "modality", "act"], ["tense"]) || !concept(m.predicate)) return false;
  if (m.tense !== undefined && m.tense !== "past" && m.tense !== "future") return false;
  if (!own(m.roles, Object.keys(m.roles ?? {}))) return false;
  const roles = Object.entries(m.roles as Record<string, unknown>);
  return roles.length <= LIMITS.roles && roles.every(([name, value]) => /^[a-z][a-z0-9-]{0,31}$/.test(name) && name !== "pred" && concept(value)) &&
    (m.polarity === "positive" || m.polarity === "negative") && (m.modality === "asserted" || m.modality === "possible") &&
    (m.act === "state" || m.act === "ask");
}

export function validObservation(o: unknown): o is LanguageObservation {
  if (!own(o, ["id", "kind", "ref", "origin"], ["lang", "text", "meaning", "pair", "form", "concept", "negative"])) return false;
  if (!identifier(o.id) || !ref(o.ref) || !origins.includes(o.origin as Origin)) return false;
  if (o.kind === "utterance") {
    return own(o, ["id", "kind", "ref", "origin"], ["lang", "text", "meaning"]) &&
      (o.lang === undefined || langCode(o.lang)) && (o.text === undefined || text(o.text)) &&
      (o.meaning === undefined || validMeaning(o.meaning));
  }
  if (o.kind === "aligned") {
    return own(o, ["id", "kind", "ref", "origin", "lang", "pair"], ["text"]) && langCode(o.lang) &&
      (o.text === undefined || text(o.text)) && own(o.pair, ["lang", "text"]) && langCode(o.pair.lang) &&
      o.pair.lang !== o.lang && text(o.pair.text);
  }
  if (o.kind === "gloss") {
    return own(o, ["id", "kind", "ref", "origin", "lang", "form", "concept", "negative"]) && langCode(o.lang) &&
      text(o.form, 128) && tokenize(o.form).length === 1 && concept(o.concept) && typeof o.negative === "boolean";
  }
  return false;
}

export function validateLanguageState(s: unknown): asserts s is LanguageState {
  const bad = (what: string) => { throw new Error("Invalid language memory: " + what); };
  if (!own(s, ["version", "clock", "observations", "consolidated", "gaps", "curricula", "practice", "derivations"]) || s.version !== 1 ||
      !Number.isSafeInteger(s.clock) || (s.clock as number) < 0) bad("header");
  const st = s as unknown as LanguageState;
  if (!list(st.observations, LIMITS.observations) || !st.observations.every(validObservation)) bad("observations");
  if (new Set(st.observations.map(o => o.id)).size !== st.observations.length) bad("duplicate observation");
  if (!list(st.consolidated, LIMITS.consolidated) || !st.consolidated.every(c => {
    if (!own(c, ["kind", "lang", "deps"], ["form", "concept", "box", "due", "failures", "parts", "op", "position"]) || !langCode(c.lang) ||
        !list(c.deps, 32) || !c.deps.length || !c.deps.every(dep)) return false;
    if (c.kind === "lexeme") return text(c.form, 128) && concept(c.concept) && [c.box, c.due, c.failures].every(n => Number.isSafeInteger(n) && (n as number) >= 0);
    if (c.kind === "construction") return list(c.parts, LIMITS.tokens) && c.parts.length > 0 && c.parts.every(p => text(p, 130));
    if (c.kind === "operator") return text(c.form, 128) && OPS.includes(c.op as Op) && ["before-pred", "after-pred", "initial", "final", "free"].includes(c.position as string);
    return false;
  })) bad("consolidated");
  if (!list(st.gaps, LIMITS.gaps) || !st.gaps.every(g => own(g, ["id", "kind", "refs", "count", "status"], ["lang", "form", "script", "detail"]) &&
      identifier(g.id) && list(g.refs, 8) && g.refs.every(ref) && Number.isSafeInteger(g.count) && (g.count as number) >= 1 &&
      ["open", "asked", "resolved"].includes(g.status as string) && (g.lang === undefined || langCode(g.lang)) &&
      GAP_KINDS.includes(g.kind as GapKind) && (g.script === undefined || text(g.script, 32)) &&
      (g.form === undefined || text(g.form, 128)) && (g.detail === undefined || text(g.detail, 256)))) bad("gaps");
  const count = (n: unknown) => Number.isSafeInteger(n) && (n as number) >= 0;
  if (!list(st.curricula, LIMITS.curricula) || !st.curricula.every(c => own(c, ["lang", "materials", "stages"]) && langCode(c.lang) &&
      list(c.materials, 512) && c.materials.every(m => own(m, ["source", "revision", "bytes", "studied"]) && identifier(m.source) &&
        identifier(m.revision) && count(m.bytes) && typeof m.studied === "boolean") &&
      list(c.stages, STAGES.length) && c.stages.every(g => own(g, ["name", "met", "value", "n"]) && STAGES.includes(g.name as Stage) &&
        typeof g.met === "boolean" && typeof g.value === "number" && Number.isFinite(g.value) && count(g.n)))) bad("curricula");
  if (!list(st.practice, LIMITS.practice) || !st.practice.every(p => own(p, ["lang", "item", "ok", "tick"], ["source"]) && langCode(p.lang) &&
      text(p.item, 256) && typeof p.ok === "boolean" && Number.isSafeInteger(p.tick))) bad("practice");
  if (!list(st.derivations, LIMITS.derivations) || !st.derivations.every(d => own(d, ["source", "revision", "atom", "negative", "modality", "lexemes", "construction"], ["fact", "tense"]) &&
      (d.tense === undefined || d.tense === "past" || d.tense === "future") &&
      identifier(d.source) && identifier(d.revision) && (d.fact === undefined || identifier(d.fact)) &&
      own(d.atom, ["relation", "args"]) && concept(d.atom.relation) && list(d.atom.args, 4) && d.atom.args.length > 0 &&
      d.atom.args.every(concept) && typeof d.negative === "boolean" && (d.modality === "asserted" || d.modality === "possible") &&
      list(d.lexemes, 16) && d.lexemes.every(w => text(w, 260)) && text(d.construction, 512))) bad("derivations");
  const facts = st.derivations.flatMap(d => d.fact === undefined ? [] : [d.fact]);
  if (new Set(facts).size !== facts.length) bad("duplicate derivation");
}

// ---------------------------------------------------------------------------------------------------------------
// The derived model: everything learned, recomputed from evidence.

type Kind = "predicate" | "entity";
export type Sense = { concept: string; score: number; support: number; status: "candidate" | "qualified" | "taught" | "consolidated"; via: "alignment" | "gloss" | "consolidated" | "mentor" };
type Template = { lang: string; parts: string[]; support: number; roles: string[]; key: string; ops: Op[] };
type Item = { lang: string; keys: string[]; meaning: LangMeaning; weight: number; ref: LangRef; derived: boolean; id: string };
type Affix = { form: string; stems: number; op?: Op };

export class LanguageModel {
  readonly langs = new Set<string>();
  readonly scripts = new Map<string, Map<Script, number>>();
  readonly spacing = new Map<string, boolean>();
  readonly profiles = new Map<string, { grams: Map<string, number>; total: number }>();
  readonly lexicon = new Map<string, Map<string, { count: number; sources: Set<string> }>>();
  readonly senses = new Map<string, Map<string, Sense[]>>();
  readonly contexts = new Map<string, Map<string, number>>();
  readonly functionWords = new Map<string, Set<string>>();
  readonly operators = new Map<string, Map<string, Op>>();
  readonly positions = new Map<string, Map<Op, { words: string[]; position: Position }>>();
  readonly slotForms = new Map<string, Map<string, number>>();
  readonly surfaces = new Map<string, Template[]>();
  readonly kinds = new Map<string, Set<Kind>>();
  readonly templates = new Map<string, Template[]>();
  readonly suffixes = new Map<string, Affix[]>();
  readonly prefixes = new Map<string, Affix[]>();
  readonly conflicts: { lang: string; form: string; taught: string; aligned: string }[] = [];
  /** Surface spelling of a word as written (names keep their capitals), and whether it is written as a name. */
  readonly display = new Map<string, Map<string, { surface: string; capitalized: number; seen: number; lower: number }>>();
  /** Nouns seen without an article in the singular (mass nouns such as rice), learned per language. */
  readonly bare = new Map<string, Map<string, { bare: number; article: number }>>();
  /** Grammar facts learned about content words by reading labelled sentences with a grammar pack. */
  readonly predClass = new Map<string, Map<string, "verb" | "adjective" | "noun">>();
  readonly frames = new Map<string, Map<string, { subject?: string; object?: string }>>();
  /** In a script without capitals, how often a word was marked as a name (right before an engine 2 pack's
   *  name-object or ergative marker) or used as a bare object, per language. */
  readonly nameUse = new Map<string, Map<string, { name: number; noun: number }>>();
  /** Genders of nouns and names learned from verb agreement under an engine 2 pack, per language. */
  readonly genderUse = new Map<string, Map<string, Map<"m" | "f" | "n", number>>>();
  readonly items: Item[] = [];
  readonly derivedLabels: number;

  private readonly budget: LanguageBudget;
  private readonly evidence: { observations: LanguageObservation[]; consolidated: Consolidated[] };
  private checker?: MeaningChecker;

  constructor(state: LanguageState, options: { exclude?: ReadonlySet<string>; consolidated?: boolean; budget?: LanguageBudget } = {}) {
    this.budget = options.budget ?? budget;
    const observations = state.observations.filter(o => !options.exclude?.has(o.id));
    const useConsolidated = options.consolidated !== false;
    this.evidence = { observations, consolidated: useConsolidated ? state.consolidated : [] };
    // Language identities, scripts and spacing come from every text whose language is labelled.
    const texts: { lang: string; text: string; ref: LangRef }[] = [];
    for (const o of observations) {
      if (o.kind === "utterance" && o.lang && o.text) texts.push({ lang: o.lang, text: o.text, ref: o.ref });
      if (o.kind === "aligned") {
        if (o.text) texts.push({ lang: o.lang, text: o.text, ref: o.ref });
        texts.push({ lang: o.pair.lang, text: o.pair.text, ref: o.ref });
      }
      if (o.kind === "gloss") this.langs.add(o.lang);
    }
    for (const t of texts) this.observeText(t.lang, t.text, t.ref.source);
    if (useConsolidated) for (const c of state.consolidated) this.langs.add(c.lang);

    const glosses = observations.filter((o): o is Extract<LanguageObservation, { kind: "gloss" }> => o.kind === "gloss");
    const labelled = observations.flatMap(o => o.kind === "utterance" && o.lang && o.text && o.meaning
      ? [{ lang: o.lang, keys: keysOf(o.text), meaning: o.meaning, weight: o.origin === "mentor" ? 0.5 : 1, ref: o.ref, derived: false, id: o.id }] : []);
    // The newest labelled evidence, per language, up to the budget; older evidence is kept in memory and in
    // consolidated knowledge but does not take part in each rebuild.
    const perLang = new Map<string, number>();
    for (const item of [...labelled].reverse()) {
      const n = perLang.get(item.lang) ?? 0;
      if (n >= this.budget.modelItems) continue;
      perLang.set(item.lang, n + 1);
      this.items.push(item);
    }
    this.items.reverse();
    const consolidated = useConsolidated ? state.consolidated : [];
    this.learn(glosses, consolidated);

    // Translations: when one side is understood, its meaning becomes a weaker, derived label for the other side.
    let derived = 0;
    const aligned = observations.filter((o): o is Extract<LanguageObservation, { kind: "aligned" }> => o.kind === "aligned" && !!o.text);
    if (aligned.length) {
      /* Translations share the per-language budget with labelled text, newest first, so a large aligned corpus does
         not grow every rebuild. */
      for (const o of [...aligned].reverse()) {
        const n = perLang.get(o.lang) ?? 0;
        if (n >= this.budget.modelItems) continue;
        const read = this.parse(o.pair.text, { lang: o.pair.lang, record: false });
        if (read.state !== "parsed" || read.lang !== o.pair.lang) continue;
        this.items.push({ lang: o.lang, keys: keysOf(o.text!), meaning: read.meaning, weight: 0.5, ref: o.ref, derived: true, id: o.id });
        perLang.set(o.lang, n + 1);
        derived++;
      }
      if (derived) this.learn(glosses, consolidated);
    }
    this.derivedLabels = derived;
  }

  private observeText(lang: string, value: string, source: string) {
    this.langs.add(lang);
    const tokens = tokenize(value, LIMITS.tokens);
    const scripts = this.scripts.get(lang) ?? new Map<Script, number>();
    for (const t of tokens) scripts.set(t.script, (scripts.get(t.script) ?? 0) + 1);
    this.scripts.set(lang, scripts);
    if (tokens.length > 1) {
      const gaps = tokens.slice(1).filter((t, i) => t.start > tokens[i].end).length;
      this.spacing.set(lang, (this.spacing.get(lang) ?? true) && gaps >= (tokens.length - 1) / 2);
    }
    const profile = this.profiles.get(lang) ?? { grams: new Map<string, number>(), total: 0 };
    for (const g of grams(tokens)) { profile.grams.set(g, (profile.grams.get(g) ?? 0) + 1); profile.total++; }
    this.profiles.set(lang, profile);
    const words = this.lexicon.get(lang) ?? new Map();
    const shown = this.display.get(lang) ?? new Map<string, { surface: string; capitalized: number; seen: number; lower: number }>();
    tokens.forEach((t, i) => {
      const d = shown.get(t.key) ?? { surface: t.text, capitalized: 0, seen: 0, lower: 0 };
      const capital = t.text.charAt(0) !== t.key.charAt(0);
      if (!capital) d.lower++;
      // Capitals at the start of a sentence say nothing on their own; they count only while the word is never
      // seen in lower case.
      if (i > 0 || tokens.length === 1) { d.seen++; if (capital) { d.capitalized++; d.surface = t.text; } }
      else if (capital && !d.seen) d.surface = t.text;
      if (shown.size < 8192 || shown.has(t.key)) shown.set(t.key, d);
    });
    this.display.set(lang, shown);
    for (const t of tokens) {
      const entry = words.get(t.key) ?? { count: 0, sources: new Set<string>() };
      entry.count++; entry.sources.add(source);
      if (words.size < 8192 || words.has(t.key)) words.set(t.key, entry);
    }
    this.lexicon.set(lang, words);
  }

  /** Word meanings by cross-situational alignment (IBM Model 1 over concepts, with an empty word for markers that
   *  have no word), then constructions, operator positions and affixes. */
  private learn(glosses: Extract<LanguageObservation, { kind: "gloss" }>[], consolidated: Consolidated[]) {
    for (const map of [this.senses, this.contexts, this.functionWords, this.operators, this.positions, this.kinds, this.templates, this.surfaces, this.slotForms, this.suffixes, this.prefixes]) map.clear();
    this.conflicts.length = 0;
    const word = (lang: string, key: string) => lang + "\u0001" + key;
    const conceptsOf = (m: LangMeaning) => [m.predicate, ...Object.values(m.roles),
      ...(m.polarity === "negative" ? ["op:not"] : []), ...(m.modality === "possible" ? ["op:possible"] : []), ...(m.act === "ask" ? ["op:ask"] : [])];
    const kindsRef = this.kinds;
    const m = (c: string) => { let k = kindsRef.get(c); if (!k) { k = new Set(); kindsRef.set(c, k); } return k; };
    for (const item of this.items) {
      m(item.meaning.predicate).add("predicate");
      for (const v of Object.values(item.meaning.roles)) m(v).add("entity");
    }

    // Taught meanings (the user's word) and rejections. The latest gloss for a form and concept wins.
    const taught = new Map<string, Map<string, { negative: boolean; origin: Origin }>>();
    for (const g of glosses) {
      const k = word(g.lang, foldKey(g.form));
      const entry = taught.get(k) ?? new Map();
      entry.set(g.concept, { negative: g.negative, origin: g.origin });
      taught.set(k, entry);
      this.langs.add(g.lang);
      if (!g.negative && !kindsRef.has(g.concept)) m(g.concept);
    }
    const rejected = (w: string, c: string) => taught.get(w)?.get(c)?.negative === true;
    // A grammar pack's closed-class words (articles, auxiliaries, negation, pronouns, prepositions) carry grammar,
    // not content, so they are not aligned to concepts. The pack reads them instead.
    const closed = (lang: string, key: string) => closedClass(lang).has(key);

    // EM.
    const t = new Map<string, Map<string, number>>();
    const nul = "\u0000null";
    // Each item's aligned words and concepts are worked out once, not on every EM pass; the index lists the items
    // each word appears in, for the support counts below.
    const prepared = this.items.map(item => ({ item, words: [...new Set(item.keys.filter(k => !closed(item.lang, k)).map(k => word(item.lang, k))), nul], concepts: conceptsOf(item.meaning) }));
    const itemsWith = new Map<string, Item[]>();
    for (const p of prepared) for (const w of p.words) { const list = itemsWith.get(w); if (list) list.push(p.item); else itemsWith.set(w, [p.item]); }
    for (const { words, concepts } of prepared) {
      for (const w of words) {
        const row = t.get(w) ?? new Map<string, number>();
        for (const c of concepts) if (!rejected(w, c)) row.set(c, 1);
        t.set(w, row);
      }
    }
    for (const row of t.values()) { const z = [...row.values()].reduce((a, b) => a + b, 0) || 1; for (const [c, v] of row) row.set(c, v / z); }
    for (let iteration = 0; iteration < this.budget.emIterations && this.items.length; iteration++) {
      const counts = new Map<string, Map<string, number>>();
      for (const { item, words, concepts } of prepared) {
        const rows = words.map(w => t.get(w));
        for (const c of concepts) {
          let z = 0;
          for (const row of rows) z += row?.get(c) ?? 0;
          if (!z) continue;
          for (let i = 0; i < words.length; i++) {
            const p = (rows[i]?.get(c) ?? 0) / z;
            if (!p) continue;
            const row = counts.get(words[i]) ?? new Map<string, number>();
            row.set(c, (row.get(c) ?? 0) + p * item.weight);
            counts.set(words[i], row);
          }
        }
      }
      // A taught meaning is strong prior evidence; a mentor's suggestion is weaker.
      for (const [w, entry] of taught) for (const [c, g] of entry) {
        if (g.negative) continue;
        const row = counts.get(w) ?? new Map<string, number>();
        row.set(c, (row.get(c) ?? 0) + (g.origin === "mentor" ? 1 : 3));
        counts.set(w, row);
      }
      t.clear();
      for (const [w, row] of counts) {
        const z = [...row.values()].reduce((a, b) => a + b, 0) || 1;
        t.set(w, new Map([...row].map(([c, v]) => [c, v / z])));
      }
    }

    // Senses: a meaning for a word needs a clear share of its alignment and support from separate utterances.
    for (const [w, row] of t) {
      if (w === nul) continue;
      const [lang, key] = w.split("\u0001");
      const present = itemsWith.get(w) ?? [];
      const presentConcepts = present.map(i => conceptsOf(i.meaning));
      const ranked = [...row].sort((a, b) => b[1] - a[1]);
      const out: Sense[] = [];
      for (const [c, score] of ranked) {
        if (rejected(w, c)) continue;
        const support = presentConcepts.filter(cs => cs.includes(c)).length;
        const g = taught.get(w)?.get(c);
        if (g && !g.negative) {
          out.push({ concept: c, score, support, status: g.origin === "mentor" ? "candidate" : "taught", via: g.origin === "mentor" ? "mentor" : "gloss" });
          continue;
        }
        const first = out.length === 0;
        if ((first && score >= 0.5 && support >= 2) || (first && score >= 0.9 && support >= 1) || (!first && score >= 0.3 && support >= 2)) {
          out.push({ concept: c, score, support, status: score >= 0.7 && support >= 3 ? "qualified" : "candidate", via: "alignment" });
        }
      }
      if (out.length) {
        const byLang = this.senses.get(lang) ?? new Map<string, Sense[]>();
        byLang.set(key, out.slice(0, 4));
        this.senses.set(lang, byLang);
      }
    }
    // Taught words that never appeared in a labelled sentence.
    for (const [w, entry] of taught) {
      const [lang, key] = w.split("\u0001");
      const byLang = this.senses.get(lang) ?? new Map<string, Sense[]>();
      const have = byLang.get(key) ?? [];
      for (const [c, g] of entry) if (!g.negative && !have.some(s => s.concept === c)) {
        have.push({ concept: c, score: 1, support: 0, status: g.origin === "mentor" ? "candidate" : "taught", via: g.origin === "mentor" ? "mentor" : "gloss" });
      }
      // A correction moves the taught meaning to the front.
      have.sort((a, b) => Number(b.status === "taught") - Number(a.status === "taught") || b.score - a.score);
      if (have.length) { byLang.set(key, have); this.senses.set(lang, byLang); }
      const best = [...(t.get(w) ?? new Map<string, number>())].sort((a, b) => b[1] - a[1])[0];
      const firstTaught = have.find(s => s.status === "taught");
      if (firstTaught && best && best[0] !== firstTaught.concept && !best[0].startsWith("op:") && best[1] >= 0.7 &&
          this.items.filter(i => i.lang === lang && i.keys.includes(key) && conceptsOf(i.meaning).includes(best[0])).length >= 3) {
        this.conflicts.push({ lang, form: key, taught: firstTaught.concept, aligned: best[0] });
      }
    }
    // Consolidated lexemes survive a closed book.
    for (const c of consolidated) {
      if (c.kind !== "lexeme") continue;
      const byLang = this.senses.get(c.lang) ?? new Map<string, Sense[]>();
      const have = byLang.get(c.form) ?? [];
      if (!have.some(s => s.concept === c.concept) && !rejected(word(c.lang, c.form), c.concept)) {
        have.push({ concept: c.concept, score: 0.8, support: c.deps.length, status: "consolidated", via: "consolidated" });
        byLang.set(c.form, have); this.senses.set(c.lang, byLang);
        if (!kindsRef.has(c.concept)) m(c.concept).add("entity");
      }
    }
    // Operators (negation, uncertainty, question markers) are words aligned to an op concept.
    for (const [lang, words] of this.senses) for (const [key, list] of words) {
      const top = list[0];
      if (top && top.concept.startsWith("op:")) {
        const ops = this.operators.get(lang) ?? new Map<string, Op>();
        ops.set(key, top.concept.slice(3) as Op);
        this.operators.set(lang, ops);
        words.set(key, list.filter(s => !s.concept.startsWith("op:")));
      }
    }
    for (const c of consolidated) if (c.kind === "operator") {
      const ops = this.operators.get(c.lang) ?? new Map<string, Op>();
      if (!ops.has(c.form)) ops.set(c.form, c.op);
      this.operators.set(c.lang, ops);
    }
    // Function words: frequent in labelled sentences, with no meaning of their own.
    const itemsPerKey = new Map<string, number>();
    for (const item of this.items) for (const key of new Set(item.keys)) {
      const k = item.lang + "\u0001" + key;
      itemsPerKey.set(k, (itemsPerKey.get(k) ?? 0) + 1);
    }
    for (const item of this.items) for (const key of item.keys) {
      const senses = this.senses.get(item.lang)?.get(key);
      if ((senses && senses.length) || this.operators.get(item.lang)?.has(key)) continue;
      const seen = itemsPerKey.get(item.lang + "\u0001" + key) ?? 0;
      if (seen >= 2) {
        const set = this.functionWords.get(item.lang) ?? new Set<string>();
        set.add(key); this.functionWords.set(item.lang, set);
      }
    }
    this.learnAffixes();
    this.learnConstructions(consolidated);
    this.learnGrammarUse();
  }

  /** With a grammar pack, read the labelled sentences to learn each predicate's word class (verb, adjective or
   *  noun) and which role its subject and object take. */
  private learnGrammarUse() {
    this.predClass.clear(); this.frames.clear(); this.bare.clear(); this.nameUse.clear(); this.genderUse.clear();
    const votes = new Map<string, Map<string, number>>();
    for (const item of this.items) {
      const pack = packFor(item.lang, item.keys.join(" "));
      if (!pack) continue;
      const shape = readClause(pack, item.keys, item.meaning.act === "ask");
      if (isPack2(pack) && (pack.nameObject || pack.ergative)) {
        const uses = this.nameUse.get(item.lang) ?? new Map<string, { name: number; noun: number }>();
        const use = (w: string) => { let u = uses.get(w); if (!u) { u = { name: 0, noun: 0 }; uses.set(w, u); } return u; };
        const markers = new Set([pack.ergative?.word, pack.nameObject?.place === "after" ? pack.nameObject.word : undefined].filter(Boolean));
        item.keys.forEach((k, i) => { if (caseless(k) && markers.has(item.keys[i + 1])) use(k).name++; });
        const o = shape?.object;
        if (o && !o.pronoun && caseless(o.word) && !markers.has(item.keys[item.keys.indexOf(o.word) + 1])) use(o.word).noun++;
        this.nameUse.set(item.lang, uses);
      }
      if (!shape?.predicate || shape.leftover.length) continue;
      const agreed = shape.agreement && shape.agreement.genders.length === 1 ? (shape.agreement.with === "subject" ? shape.subject : shape.object) : undefined;
      if (agreed && !agreed.pronoun) {
        const byLang = this.genderUse.get(item.lang) ?? new Map<string, Map<"m" | "f" | "n", number>>();
        const g = byLang.get(agreed.word) ?? new Map<"m" | "f" | "n", number>();
        const gender = shape.agreement!.genders[0];
        g.set(gender, (g.get(gender) ?? 0) + 1); byLang.set(agreed.word, g); this.genderUse.set(item.lang, byLang);
      }
      const cls = shape.predicate.kind === "verb" ? "verb" : shape.predicate.article ? "noun" : "adjective";
      const k = item.lang + "\u0001" + item.meaning.predicate;
      const v = votes.get(k) ?? new Map<string, number>();
      v.set(cls, (v.get(cls) ?? 0) + 1); votes.set(k, v);
      const frame = this.frames.get(item.lang) ?? new Map<string, { subject?: string; object?: string }>();
      const f = frame.get(item.meaning.predicate) ?? {};
      for (const [role, value] of Object.entries(item.meaning.roles)) {
        const said = (w?: { word: string; pronoun?: string }) => !!w && (w.pronoun === value || this.lookup(item.lang, w.word).includes(value));
        if (said(shape.subject)) f.subject ??= role;
        if (said(shape.object)) f.object ??= role;
      }
      frame.set(item.meaning.predicate, f); this.frames.set(item.lang, frame);
      for (const w of [shape.subject, shape.object, ...shape.obliques.map(o => ({ word: o.word, article: o.article ?? false, mass: o.mass, pronoun: o.pronoun }))]) {
        if (!w || ("pronoun" in w && w.pronoun)) continue;
        const usage = this.bare.get(item.lang) ?? new Map<string, { bare: number; article: number }>();
        const u = usage.get(w.word) ?? { bare: 0, article: 0 };
        /* A mass or partitive article (engine 2 packs) counts as bare: the noun is used as a mass noun. */
        if (w.article && !w.mass) u.article++; else u.bare++;
        usage.set(w.word, u); this.bare.set(item.lang, usage);
      }
    }
    for (const [k, v] of votes) {
      const [lang, c] = k.split("\u0001");
      const best = [...v].sort((a, b) => b[1] - a[1])[0][0] as "verb" | "adjective" | "noun";
      const byLang = this.predClass.get(lang) ?? new Map(); byLang.set(c, best); this.predClass.set(lang, byLang);
    }
  }

  /** Concepts a word can mean in one language, through its inflected forms under the language's grammar pack. */
  lookup(lang: string, key: string): string[] {
    const senses = this.senses.get(lang);
    const direct = senses?.get(key)?.map(s => s.concept) ?? [];
    if (direct.length) return direct;
    const pack = packFor(lang, key);
    const out = new Set<string>();
    if (pack && senses) {
      for (const { lemma } of lemmatize(pack, key)) for (const s of senses.get(lemma) ?? []) out.add(s.concept);
      /* Short words match through a shared lemma only under an engine 2 pack, whose forms (a Hindi stem like खा) can be
         two characters long; English keeps its guard against short words. */
      if (!out.size) for (const [form, list] of senses) if (lemmatize(pack, form).some(l => l.lemma === key || ((key.length > 2 || isPack2(pack)) && lemmatize(pack, key).some(k => k.lemma === l.lemma)))) for (const s of list) out.add(s.concept);
    }
    if (!out.size) for (const a of this.analyse(key, [lang], lang)) if (a.concept) out.add(a.concept);
    return [...out];
  }

  private learnAffixes() {
    for (const [lang, words] of this.lexicon) {
      const forms = [...words.keys()];
      const set = new Set(forms);
      for (const [side, out] of [["suffix", this.suffixes], ["prefix", this.prefixes]] as const) {
        const stems = new Map<string, Set<string>>();
        for (const form of forms) {
          const g = graphemes(form);
          if (g.length < 3) continue;
          for (let n = 1; n <= Math.min(3, g.length - 2); n++) {
            const affix = side === "suffix" ? g.slice(-n).join("") : g.slice(0, n).join("");
            const stem = side === "suffix" ? g.slice(0, -n).join("") : g.slice(n).join("");
            if (!set.has(stem)) continue;
            const s = stems.get(affix) ?? new Set<string>(); s.add(stem); stems.set(affix, s);
          }
        }
        const affixes: Affix[] = [];
        for (const [form, s] of stems) {
          if (s.size < 3) continue;
          // An affix that marks negation, uncertainty or a question in the labelled sentences carries that operator.
          const marked = this.items.filter(i => i.lang === lang && i.keys.some(k => k !== form && (side === "suffix" ? k.endsWith(form) : k.startsWith(form)) && s.has(side === "suffix" ? k.slice(0, -form.length) : k.slice(form.length))));
          let op: Op | undefined;
          for (const candidate of OPS) {
            const hits = marked.filter(i => hasOp(i.meaning, candidate)).length;
            if (marked.length >= 3 && hits / marked.length >= 0.8) op = candidate;
          }
          affixes.push({ form, stems: s.size, ...(op ? { op } : {}) });
        }
        affixes.sort((a, b) => b.form.length - a.form.length || b.stems - a.stems);
        out.set(lang, affixes.slice(0, 64));
      }
    }
  }

  private learnConstructions(consolidated: Consolidated[]) {
    const support = new Map<string, Template>();
    const surfaces = new Map<string, Template>();
    const phrases = new Map<string, Map<string, number>>();
    for (const item of this.items) {
      const parts: string[] = [];
      const surface: string[] = [];
      const used = new Set<string>();
      let pred = -1, ok = true;
      const opAt: { op: Op; index: number }[] = [];
      const fillers: { slot: string; key: string }[] = [];
      const roleOf = new Map<string, string[]>();
      for (const [role, value] of Object.entries(item.meaning.roles)) roleOf.set(value, [...(roleOf.get(value) ?? []), role]);
      item.keys.forEach((key, index) => {
        if (!ok) return;
        const analysis = this.analyse(key, [item.lang], item.lang);
        const op = analysis.find(a => a.op && !a.concept && hasOp(item.meaning, a.op));
        if (op?.op) { opAt.push({ op: op.op, index }); surface.push("~" + key); return; }
        const sense = analysis.find(a => a.concept && (a.concept === item.meaning.predicate || roleOf.has(a.concept)));
        if (sense?.concept) {
          if (sense.concept === item.meaning.predicate && !used.has("pred")) {
            parts.push("{PRED}"); surface.push("{PRED}"); used.add("pred"); pred = index;
            fillers.push({ slot: "PRED", key }); return;
          }
          const roles = roleOf.get(sense.concept) ?? [];
          if (roles.length !== 1 || used.has(roles[0])) { ok = false; return; }
          parts.push("{" + roles[0] + "}"); surface.push("{" + roles[0] + "}"); used.add(roles[0]);
          fillers.push({ slot: roles[0], key }); return;
        }
        if (this.functionWords.get(item.lang)?.has(key)) { parts.push("=" + key); surface.push("=" + key); return; }
        ok = false;
      });
      const roles = Object.keys(item.meaning.roles).sort();
      if (!ok || pred < 0 || !roles.every(r => used.has(r))) continue;
      const ops = OPS.filter(o => hasOp(item.meaning, o));
      const opsKey = ops.join("+");
      // Which form of a word each slot takes in this kind of sentence (bare, or with a learned affix).
      for (const f of fillers) {
        const k = item.lang + "\u0001" + opsKey + "\u0001" + f.slot;
        const counts = this.slotForms.get(k) ?? new Map<string, number>();
        const label = this.formLabel(item.lang, f.key);
        counts.set(label, (counts.get(label) ?? 0) + 1);
        this.slotForms.set(k, counts);
      }
      // Marker phrases: the words that carry one operator, and where they stand relative to the predicate.
      for (const op of ops) {
        const at = opAt.filter(o => o.op === op).map(o => o.index);
        if (!at.length) continue;
        const contiguous = at.every((v, i) => i === 0 || v === at[i - 1] + 1);
        const first = at[0], last = at[at.length - 1];
        const position: Position = !contiguous ? "free" : last === pred - 1 ? "before-pred" : first === pred + 1 ? "after-pred" :
          first === 0 ? "initial" : last === item.keys.length - 1 ? "final" : "free";
        const phrase = at.map(i => item.keys[i]).join(" ");
        const k = item.lang + "\u0001" + op;
        const counts = phrases.get(k) ?? new Map<string, number>();
        const label = phrase + "\u0001" + position;
        counts.set(label, (counts.get(label) ?? 0) + 1);
        phrases.set(k, counts);
      }
      const key = item.lang + "\u0001" + JSON.stringify(parts);
      const entry = support.get(key) ?? { lang: item.lang, parts, support: 0, roles, key, ops: [] };
      entry.support++;
      support.set(key, entry);
      const skey = item.lang + "\u0001" + opsKey + "\u0001" + JSON.stringify(surface);
      const sentry = surfaces.get(skey) ?? { lang: item.lang, parts: surface, support: 0, roles, key: skey, ops };
      sentry.support++;
      surfaces.set(skey, sentry);
    }
    for (const c of consolidated) if (c.kind === "construction") {
      const key = c.lang + "\u0001" + JSON.stringify(c.parts);
      if (!support.has(key)) support.set(key, { lang: c.lang, parts: c.parts, support: 2, roles: c.parts.filter(p => p.startsWith("{") && p !== "{PRED}").map(p => p.slice(1, -1)).sort(), key, ops: [] });
    }
    for (const [map, out] of [[support, this.templates], [surfaces, this.surfaces]] as const) {
      for (const template of map.values()) {
        if (template.support < 2) continue;
        const list = out.get(template.lang) ?? [];
        list.push(template); out.set(template.lang, list);
      }
      for (const list of out.values()) list.sort((a, b) => b.support - a.support || a.key.localeCompare(b.key));
    }
    for (const [key, counts] of phrases) {
      const [lang, op] = key.split("\u0001");
      const [best, n] = [...counts].sort((a, b) => b[1] - a[1])[0];
      if (n < 2) continue;
      const [phrase, position] = best.split("\u0001");
      const byLang = this.positions.get(lang) ?? new Map<Op, { words: string[]; position: Position }>();
      byLang.set(op as Op, { words: phrase.split(" "), position: position as Position });
      this.positions.set(lang, byLang);
    }
    for (const c of consolidated) if (c.kind === "operator") {
      const byLang = this.positions.get(c.lang) ?? new Map<Op, { words: string[]; position: Position }>();
      if (!byLang.has(c.op)) byLang.set(c.op, { words: c.form.split(" "), position: c.position });
      this.positions.set(c.lang, byLang);
    }
    // Sense contexts, for telling the senses of an ambiguous word apart.
    for (const item of this.items) {
      const all = [item.meaning.predicate, ...Object.values(item.meaning.roles)];
      for (const c of all) {
        const ctx = this.contexts.get(c) ?? new Map<string, number>();
        for (const other of all) if (other !== c) ctx.set(other, (ctx.get(other) ?? 0) + 1);
        this.contexts.set(c, ctx);
      }
    }
  }

  /** "" for a bare form whose affixed form is known, "-x" / "x-" for a known stem plus an affix, "?" otherwise. */
  formLabel(lang: string, key: string): string {
    const words = this.lexicon.get(lang);
    if (!words) return "?";
    for (const a of this.suffixes.get(lang) ?? []) if (key.length > a.form.length && key.endsWith(a.form) && words.has(key.slice(0, -a.form.length))) return "-" + a.form;
    for (const a of this.prefixes.get(lang) ?? []) if (key.length > a.form.length && key.startsWith(a.form) && words.has(key.slice(a.form.length))) return a.form + "-";
    for (const a of this.suffixes.get(lang) ?? []) if (words.has(key + a.form)) return "";
    for (const a of this.prefixes.get(lang) ?? []) if (words.has(a.form + key)) return "";
    return "?";
  }

  /** What a word can be in the given languages: a concept, an operator, a function word, or a word related to a
   *  known one by a learned affix (stem plus affix, or the bare form of a known affixed word). */
  analyse(key: string, langs: string[], prefer?: string): { lang: string; concept?: string; op?: Op; fn?: boolean; via: "lexicon" | "morphology"; status?: Sense["status"] }[] {
    const out: ReturnType<LanguageModel["analyse"]> = [];
    const order = prefer ? [prefer, ...langs.filter(l => l !== prefer)] : langs;
    for (const lang of order) {
      const op = this.operators.get(lang)?.get(key);
      if (op) out.push({ lang, op, via: "lexicon" });
      for (const s of this.senses.get(lang)?.get(key) ?? []) out.push({ lang, concept: s.concept, via: "lexicon", status: s.status });
      if (this.functionWords.get(lang)?.has(key)) out.push({ lang, fn: true, via: "lexicon" });
    }
    if (out.length) return out;
    for (const lang of order) {
      const senses = this.senses.get(lang);
      if (!senses) continue;
      for (const [side, affixes] of [["suffix", this.suffixes.get(lang) ?? []], ["prefix", this.prefixes.get(lang) ?? []]] as const) {
        for (const affix of affixes) {
          const stem = side === "suffix" ? (key.length > affix.form.length && key.endsWith(affix.form) ? key.slice(0, -affix.form.length) : "") : (key.length > affix.form.length && key.startsWith(affix.form) ? key.slice(affix.form.length) : "");
          if (stem) for (const s of senses.get(stem) ?? []) out.push({ lang, concept: s.concept, via: "morphology", status: s.status, ...(affix.op ? { op: affix.op } : {}) });
          if (affix.op) continue;
          const whole = side === "suffix" ? key + affix.form : affix.form + key;
          for (const s of senses.get(whole) ?? []) out.push({ lang, concept: s.concept, via: "morphology", status: s.status });
        }
      }
      if (out.length) return dedupe(out);
    }
    return out;
  }


  identify(value: string): { state: "identified" | "uncertain" | "unknown"; lang?: string; confidence: number; script?: Script; candidates: { lang: string; score: number }[] } {
    const tokens = tokenize(value, LIMITS.tokens);
    const script = detectScripts(value)[0]?.script;
    if (!tokens.length || !script) return { state: "unknown", confidence: 0, candidates: [] };
    const scored: { lang: string; score: number }[] = [];
    for (const [lang, profile] of this.profiles) {
      const scripts = this.scripts.get(lang);
      if (!scripts?.has(script)) continue;
      const g = grams(tokens);
      const vocabulary = this.profiles.get(lang)!.grams.size + 1;
      let logp = 0;
      for (const gram of g) logp += Math.log(((profile.grams.get(gram) ?? 0) + 1) / (profile.total + vocabulary));
      const known = tokens.filter(t => this.lexicon.get(lang)?.has(t.key)).length / tokens.length;
      scored.push({ lang, score: logp / Math.max(1, g.length) + 2 * known });
    }
    scored.sort((a, b) => b.score - a.score);
    if (!scored.length) return { state: "unknown", confidence: 0, script, candidates: [] };
    const best = scored[0], next = scored[1];
    const known = tokens.filter(t => this.lexicon.get(best.lang)?.has(t.key)).length / tokens.length;
    const margin = next ? best.score - next.score : 1;
    const confidence = Math.max(0, Math.min(1, 0.5 * known + 0.5 * Math.tanh(margin * 2)));
    const state = known >= 0.5 && (!next || margin > 0.15) ? "identified" : known > 0 || margin > 0.5 ? "uncertain" : "unknown";
    return { state, lang: state === "unknown" ? undefined : best.lang, confidence, script, candidates: scored.slice(0, 4) };
  }

  /** Read one sentence into a meaning, or say why not. Constructions decide roles; words may come from any acquired
   *  language (mixed-language sentences); markers of negation, uncertainty and questions are applied wherever they
   *  are. Unknown words are reported, never guessed. */
  parse(value: string, options: { lang?: string; record?: boolean } = {}): ParseResult {
    const tokens = tokenize(value, LIMITS.tokens);
    if (!tokens.length) return { state: "empty" };
    const id = this.identify(value);
    const prefer = options.lang ?? id.lang;
    if (prefer && packFor(prefer, value)) {
      const read = this.packParse(value, tokens, prefer, id);
      if (read) return read;
    }
    const langs = [...this.langs];
    const analysed = tokens.map(t => ({ token: t, options: this.analyse(t.key, langs, prefer) }));
    const unknown = analysed.filter(a => !a.options.length).map(a => a.token.text);
    const ops = new Set<Op>();
    const residual: { token: Token; options: ReturnType<LanguageModel["analyse"]> }[] = [];
    for (const a of analysed) {
      const opOnly = a.options.length > 0 && a.options.every(o => o.op && !o.concept);
      if (opOnly) { ops.add(a.options[0].op!); continue; }
      for (const o of a.options) if (o.op && o.concept) ops.add(o.op);
      residual.push(a);
    }
    const tokensOut = analysed.map(a => ({ text: a.token.text, script: a.token.script, lang: a.options[0]?.lang, via: a.options[0]?.via }));
    if (!this.templates.size) return { state: "no-construction", unknown, tokens: tokensOut, identified: id };
    const order = [...this.templates.keys()].sort((a, b) => Number(b === prefer) - Number(a === prefer));
    const readings: { meaning: LangMeaning; template: Template; lexemes: string[]; unresolved: string[] }[] = [];
    let ambiguousWord: string | undefined;
    for (const lang of order) for (const template of this.templates.get(lang)!) {
      if (template.parts.length !== residual.length) continue;
      const roles: Record<string, string> = {};
      const lexemes: string[] = [];
      const unresolved: string[] = [];
      let predicate: string | undefined, ok = true;
      const choices: { part: string; key: string; options: string[] }[] = [];
      template.parts.forEach((part, i) => {
        if (!ok) return;
        const r = residual[i];
        if (part.startsWith("=")) { if (r.token.key !== part.slice(1)) ok = false; return; }
        const want: Kind = part === "{PRED}" ? "predicate" : "entity";
        const candidates = [...new Set(r.options.filter(o => o.concept && this.kinds.get(o.concept)?.has(want)).map(o => o.concept!))];
        if (!candidates.length) {
          if (!r.options.length && want === "entity") { unresolved.push(r.token.text); roles[part.slice(1, -1)] = "?" + r.token.text; return; }
          ok = false; return;
        }
        choices.push({ part, key: r.token.key, options: candidates });
      });
      if (!ok) continue;
      const fixed = choices.filter(c => c.options.length === 1).map(c => c.options[0]);
      for (const c of choices) {
        let pick = c.options[0];
        if (c.options.length > 1) {
          const scores = c.options.map(o => [...fixed].reduce((n, f) => n + (this.contexts.get(o)?.get(f) ?? 0), 0));
          const top = Math.max(...scores);
          const winners = c.options.filter((_, i) => scores[i] === top);
          if (winners.length > 1) { ambiguousWord = c.key; ok = false; break; }
          pick = winners[0];
        }
        lexemes.push(c.key + "=" + pick);
        if (c.part === "{PRED}") predicate = pick; else roles[c.part.slice(1, -1)] = pick;
      }
      if (!ok || !predicate) continue;
      readings.push({
        meaning: { predicate, roles, polarity: ops.has("not") ? "negative" : "positive", modality: ops.has("possible") ? "possible" : "asserted", act: ops.has("ask") ? "ask" : "state" },
        template, lexemes, unresolved
      });
    }
    const complete = readings.filter(r => !r.unresolved.length);
    const distinct = new Map<string, (typeof complete)[number]>();
    for (const r of complete) {
      const k = JSON.stringify(sorted(r.meaning));
      const have = distinct.get(k);
      if (!have || have.template.support < r.template.support) distinct.set(k, r);
    }
    // Competing readings from rare word orders (noise, or a minority pattern) give way to one whose construction
    // was seen at least three times as often.
    if (distinct.size > 1) {
      const ranked = [...distinct.values()].sort((a, b) => b.template.support - a.template.support);
      if (ranked[0].template.support >= 3 * ranked[1].template.support) { distinct.clear(); distinct.set("best", ranked[0]); }
    }
    if (distinct.size === 1 && !unknown.length) {
      const r = [...distinct.values()][0];
      return { state: "parsed", meaning: r.meaning, lang: r.template.lang, construction: r.template.key, lexemes: r.lexemes, tokens: tokensOut, identified: id };
    }
    if (distinct.size > 1) return { state: "ambiguous", options: [...distinct.values()].map(r => r.meaning), tokens: tokensOut, identified: id };
    if (ambiguousWord) return { state: "ambiguous-word", form: ambiguousWord, tokens: tokensOut, identified: id };
    if (unknown.length) {
      const partial = readings.find(r => r.unresolved.length);
      return { state: "unknown-words", unknown, ...(partial ? { partial: partial.meaning } : {}), tokens: tokensOut, identified: id };
    }
    return { state: "no-construction", unknown, tokens: tokensOut, identified: id };
  }

  /** Read a sentence with the language's grammar pack. Returns undefined when the pack's clause shapes do not fit,
   *  so the learned constructions get their turn. */
  private packParse(value: string, tokens: Token[], lang: string, id: ReturnType<LanguageModel["identify"]>): ParseResult | undefined {
    const pack = PACKS[lang];
    const keys = tokens.map(t => t.key);
    const shape = readClause(pack, keys, /[?\u061F\uFF1F]\s*$/u.test(value));
    if (!shape?.predicate || shape.leftover.length) return undefined;
    const tokensOut = tokens.map(t => ({ text: t.text, script: t.script, lang, via: "grammar" }));
    const unknown: string[] = [];
    const mixed: string[] = [];
    const conceptOf = (w: { word: string; pronoun?: string } | undefined, kind: Kind) => {
      if (!w) return undefined;
      if (w.pronoun) return w.pronoun;
      let found = this.lookup(lang, w.word).filter(c => this.kinds.get(c)?.has(kind) || (kind === "entity" && !this.kinds.get(c)?.size));
      // A word from another acquired language may fill a slot (mixed-language sentences).
      if (!found.length) {
        for (const other of this.langs) if (other !== lang) found.push(...this.lookup(other, w.word).filter(c => this.kinds.get(c)?.has(kind)));
        found = [...new Set(found)];
        if (found.length) mixed.push(w.word);
      }
      if (!found.length) { unknown.push(w.word); return undefined; }
      return found;
    };
    const pred = conceptOf(shape.predicate, "predicate");
    const subject = conceptOf(shape.subject, "entity");
    const object = conceptOf(shape.object, "entity");
    const obliques = shape.obliques.map(o => ({ prep: o.prep, concepts: conceptOf({ word: o.word, ...(o.pronoun ? { pronoun: o.pronoun } : {}) }, "entity") }));
    if (unknown.length) return { state: "unknown-words", unknown, tokens: tokensOut, identified: id };
    const one = (v: string | string[] | undefined) => typeof v === "string" ? [v] : v ?? [];
    const preds = one(pred);
    if (!preds.length) return undefined;
    const readings: LangMeaning[] = [];
    for (const p of preds.slice(0, 4)) {
      const frame = this.frames.get(lang)?.get(p) ?? {};
      for (const sc of one(subject).slice(0, 4)) for (const oc of (object ? one(object) : [undefined]).slice(0, 4)) {
        const roles: Record<string, string> = { [frame.subject ?? pack.defaults.subject]: sc };
        if (oc) roles[frame.object ?? pack.defaults.object] = oc;
        let ok = Object.keys(roles).length === (oc ? 2 : 1);
        for (const o of obliques) {
          const role = Object.entries(pack.roles).find(([r, v]) => adpositionOf(v) === o.prep && !(r in roles))?.[0];
          const c = one(o.concepts);
          if (!role || c.length !== 1) { ok = false; break; }
          roles[role] = c[0];
        }
        if (!ok || Object.keys(roles).length > LIMITS.roles) continue;
        readings.push({ predicate: p, roles, polarity: shape.polarity, modality: shape.modality, act: shape.act,
          ...(shape.tense !== "present" ? { tense: shape.tense } : {}) });
      }
    }
    // Several readings: prefer the senses that occurred together in what was learned.
    const score = (m: LangMeaning) => { const all = conceptsIn(m); return all.reduce((n, c) => n + all.reduce((k, d) => k + (c !== d ? this.contexts.get(c)?.get(d) ?? 0 : 0), 0), 0); };
    const ranked = [...new Map(readings.map(r => [JSON.stringify(sorted(r)), r])).values()].map(r => ({ r, n: score(r) })).sort((a, b) => b.n - a.n);
    if (!ranked.length) return undefined;
    if (ranked.length > 1 && ranked[0].n === ranked[1].n) return { state: "ambiguous", options: ranked.slice(0, 4).map(x => x.r), tokens: tokensOut, identified: id };
    const meaning = ranked[0].r;
    const lexemes = [shape.subject, shape.predicate, shape.object, ...shape.obliques].filter((w): w is NonNullable<typeof w> => !!w).map(w => w.word).slice(0, 16);
    return { state: "parsed", meaning, lang, construction: lang + "\u0001grammar", lexemes, tokens: tokensOut, identified: id };
  }

  /** Say a meaning with the language's grammar pack from learned words, then read it back. */
  private packRealize(meaning: LangMeaning, lang: string, pack: AnyPack): RealizeResult {
    const wordFor = (c: string, kind: Kind) => {
      if (kind === "entity" && ownEntry(pack.pronouns, c)) return c;
      const options: { key: string; s: Sense }[] = [];
      for (const [key, list] of this.senses.get(lang) ?? []) for (const s of list) if (s.concept === c && (this.kinds.get(c)?.has(kind) || (kind === "entity" && !this.kinds.get(c)?.size))) options.push({ key, s });
      const rank = (s: Sense) => ({ taught: 3, qualified: 2, consolidated: 2, candidate: 1 })[s.status];
      options.sort((a, b) => rank(b.s) - rank(a.s) || b.s.support - a.s.support || a.key.localeCompare(b.key));
      return options[0]?.key;
    };
    const missing = [meaning.predicate, ...Object.values(meaning.roles)].filter((c, i) => !wordFor(c, i === 0 ? "predicate" : "entity"));
    if (missing.length) return { state: "missing-words", concepts: [...new Set(missing)] };
    const known = this.lexicon.get(lang);
    const v2 = isPack2(pack);
    /* Engine 2 packs label verb forms by table (present, past, stem ...); English by thirdSingular and past. */
    const verbLabel = (f: string) => v2 ? !["base", "plural", "adjective"].includes(f) && !f.startsWith("case.") : f === "thirdSingular" || f === "past";
    const lemmaOf = (form: string) => {
      const options = lemmatize(pack, form);
      return options.find(o => o.form !== "plural" && o.lemma !== form && (known?.has(o.lemma) || verbLabel(o.form)))?.lemma ?? form;
    };
    /* An adjective is said in its base form and agrees with the subject (engine 2): alta → alto. */
    const adjectiveOf = (form: string) => {
      const options = lemmatize(pack, form).filter(o => o.form === "adjective" && o.lemma !== form);
      return (options.find(o => known?.has(o.lemma)) ?? options[0])?.lemma ?? form;
    };
    /* In a script without capitals, a word is a name or a noun only by how it was used; `guess` decides the rest. */
    const status = (key: string) => {
      const u = v2 && caseless(key) ? this.nameUse.get(lang)?.get(key) : undefined;
      return !u || u.name === u.noun ? undefined : u.name > u.noun;
    };
    let guess = false;
    const np = (c: string): NounPhrase => {
      { const pr = ownEntry(pack.pronouns, c); if (pr) return { word: c, kind: "pronoun", number: pr.number, pronoun: c }; }
      const key = wordFor(c, "entity")!;
      const d = this.display.get(lang)?.get(key);
      const name = (!!d && (d.seen > 0 ? d.capitalized / d.seen >= 0.8 : d.lower === 0 && d.surface !== key)) || (status(key) ?? (v2 && caseless(key) && guess));
      let plural: boolean, lemma: string | undefined;
      if (isPack2(pack)) {
        /* A plural whose singular was seen, or whose ending the pack takes as plural; an oblique or other case form
           whose base form was seen is said from that base. */
        const options = lemmatize(pack, key);
        const pl = options.find(o => o.form === "plural" && o.lemma !== key && (known?.has(o.lemma) || (!!pack.nouns.pluralGuess && new RegExp(pack.nouns.pluralGuess, "u").test(key))));
        const cased = options.find(o => o.form.startsWith("case.") && o.lemma !== key && known?.has(o.lemma));
        plural = !name && (!!pl || cased?.agree === "pl");
        lemma = name ? undefined : pl?.lemma ?? cased?.lemma;
      } else plural = !name && lemmatize(pack, key).some(o => o.form === "plural" && (known?.has(o.lemma) || pack.irregular.nouns[o.lemma] === key || (/s$/.test(key) && !/(ss|us|is)$/.test(key))));
      const usage = this.bare.get(lang)?.get(key);
      const mass = !name && !plural && !!usage && usage.bare > usage.article;
      const genders = [...(this.genderUse.get(lang)?.get(key) ?? [])].sort((a, b) => b[1] - a[1]);
      const gender = genders.length && (genders.length === 1 || genders[0][1] > genders[1][1]) ? genders[0][0] : undefined;
      return { word: name ? d?.surface ?? key : key, kind: name ? "name" : "noun", number: plural ? "pl" : "sg", ...(mass ? { mass: true } : {}), ...(lemma ? { lemma } : {}), ...(gender ? { gender } : {}) };
    };
    const kind = this.predClass.get(lang)?.get(meaning.predicate) ?? "verb";
    const predWord = wordFor(meaning.predicate, "predicate")!;
    const clause: Clause = {
      predicate: { lemma: kind === "verb" ? lemmaOf(predWord) : kind === "adjective" && v2 ? adjectiveOf(predWord) : predWord, kind },
      args: Object.fromEntries(Object.entries(meaning.roles).map(([r, c]) => [r, np(c)])),
      polarity: meaning.polarity, modality: meaning.modality, act: meaning.act, tense: meaning.tense ?? "present"
    };
    const out = generate(pack, clause);
    if ("error" in out) return { state: "no-construction" };
    if (v2 && Object.values(meaning.roles).some(c => !ownEntry(pack.pronouns, c) && caseless(wordFor(c, "entity")!) && status(wordFor(c, "entity")!) === undefined)) {
      /* Some word could be a name or a noun and nothing learned says which. Say the sentence only when both readings
         give the same words (a name takes no case ending and may take a marker; a noun may not). */
      guess = true;
      const other = generate(pack, { ...clause, args: Object.fromEntries(Object.entries(meaning.roles).map(([r, c]) => [r, np(c)])) });
      if ("error" in other || other.sentence !== out.sentence) return { state: "no-construction" };
    }
    const back = this.parse(out.sentence, { lang, record: false });
    if (back.state === "parsed" && JSON.stringify(sorted(back.meaning)) === JSON.stringify(sorted(meaning))) {
      return { state: "realized", text: out.sentence, construction: lang + "\u0001grammar", seenWithTheseMarkers: true };
    }
    return { state: "failed-check" };
  }

  /** Say a meaning in an acquired language, then read it back: the wording is used only if it means the same.
   *  Word order and markers come from constructions seen with the same markers when there is one; otherwise the
   *  learned marker phrase is placed where it was seen. Word forms follow what each slot took in such sentences. */
  realize(meaning: LangMeaning, lang: string): RealizeResult {
    const said = this.compose(meaning, lang);
    if (said.state !== "realized") return said;
    /* The read-back above uses this model, so it only shows the model agrees with itself. The sentence is used only
       when an independent check from raw evidence and the grammar pack also finds the intended meaning (MB-R33). */
    this.checker ??= new MeaningChecker(this.evidence.observations, this.evidence.consolidated);
    const check = this.checker.check(lang, said.text, meaning);
    return check.ok ? said : { state: "failed-check", problems: check.problems };
  }

  private compose(meaning: LangMeaning, lang: string): RealizeResult {
    if (!validMeaning(meaning)) return { state: "invalid" };
    const pack = PACKS[lang];
    /* An engine 2 pack is used only for a language learned in the pack's script (not romanised text). */
    const script = [...(this.scripts.get(lang) ?? [])].sort((a, b) => b[1] - a[1])[0]?.[0];
    if (pack && (!isPack2(pack) || script === pack.script)) {
      const said = this.packRealize(meaning, lang, pack);
      if (said.state === "realized" || said.state === "missing-words") return said;
    }
    const roles = Object.keys(meaning.roles).sort();
    const needed: Op[] = OPS.filter(o => hasOp(meaning, o));
    const opsKey = needed.join("+");
    const fits = (t: Template) => JSON.stringify(t.roles) === JSON.stringify(roles);
    const templates = (this.templates.get(lang) ?? []).filter(fits);
    const exact = (this.surfaces.get(lang) ?? []).filter(t => fits(t) && t.ops.join("+") === opsKey);
    if (!templates.length && !exact.length) return { state: "no-construction" };
    const candidates = (c: string, kind: Kind) => {
      if (!this.kinds.get(c)?.has(kind)) return [];
      const options: { key: string; s: Sense }[] = [];
      for (const [key, list] of this.senses.get(lang) ?? []) for (const s of list) if (s.concept === c) options.push({ key, s });
      const rank = (s: Sense) => ({ taught: 3, qualified: 2, consolidated: 2, candidate: 1 })[s.status];
      options.sort((a, b) => rank(b.s) - rank(a.s) || b.s.support - a.s.support || a.key.localeCompare(b.key));
      return options.map(o => o.key);
    };
    const missing = [meaning.predicate, ...Object.values(meaning.roles)].filter((c, i) => !candidates(c, i === 0 ? "predicate" : "entity").length);
    if (missing.length) return { state: "missing-words", concepts: [...new Set(missing)] };
    const formFor = (c: string, slot: string) => {
      const words = candidates(c, slot === "PRED" ? "predicate" : "entity");
      const top = (key: string) => { const st = this.slotForms.get(lang + "\u0001" + key + "\u0001" + slot); return st ? [...st].sort((a, b) => b[1] - a[1])[0][0] : undefined; };
      // An unseen combination of markers uses the form its markers agree on, if they do.
      const singles = needed.map(op => top(op)).filter(v => v !== undefined);
      const want = top(opsKey) ?? (singles.length && singles.every(v => v === singles[0]) ? singles[0] : needed.length ? undefined : top(""));
      if (want === undefined || want === "?") return words[0];
      const direct = words.find(w => this.formLabel(lang, w) === want);
      if (direct) return direct;
      // Derive the needed form from a known one with the learned affix; the read-back check decides if it holds.
      for (const w of words) {
        const label = this.formLabel(lang, w);
        const bare = label.startsWith("-") ? w.slice(0, -(label.length - 1)) : label.endsWith("-") ? w.slice(label.length - 1) : label === "" ? w : undefined;
        if (bare === undefined) continue;
        if (want === "") return bare;
        if (want.startsWith("-")) return bare + want.slice(1);
        if (want.endsWith("-")) return want.slice(0, -1) + bare;
      }
      return words[0];
    };
    const fill = (t: Template) => t.parts.flatMap(p => p.startsWith("~") || p.startsWith("=") ? [p.slice(1)] : p === "{PRED}" ? [formFor(meaning.predicate, "PRED")] : [formFor(meaning.roles[p.slice(1, -1)], p.slice(1, -1))]);
    const attempts: { words: string[]; key: string }[] = exact.map(t => ({ words: fill(t), key: t.key }));
    for (const t of templates) {
      let words = fill(t);
      let predAt = t.parts.indexOf("{PRED}");
      let ok = true;
      for (const op of needed) {
        const marker = this.positions.get(lang)?.get(op);
        const affixCarries = (this.slotForms.get(lang + "\u0001" + op + "\u0001PRED")?.size ?? 0) > 0 && !marker;
        if (affixCarries) continue;
        if (!marker || marker.position === "free") { ok = false; break; }
        const at = marker.position === "before-pred" ? predAt : marker.position === "after-pred" ? predAt + 1 : marker.position === "initial" ? 0 : words.length;
        words = [...words.slice(0, at), ...marker.words, ...words.slice(at)];
        if (at <= predAt) predAt += marker.words.length;
      }
      if (ok) attempts.push({ words, key: t.key });
    }
    if (!attempts.length) return { state: "no-operator", op: needed.find(op => !this.positions.get(lang)?.has(op)) ?? needed[0] };
    for (const a of attempts) {
      const sentence = a.words.join(this.spacing.get(lang) === false ? "" : " ");
      const back = this.parse(sentence, { lang, record: false });
      if (back.state === "parsed" && JSON.stringify(sorted(back.meaning)) === JSON.stringify(sorted(meaning))) {
        return { state: "realized", text: sentence, construction: a.key, seenWithTheseMarkers: exact.some(t => t.key === a.key) };
      }
    }
    return { state: "failed-check" };
  }
}


export type ParseResult =
  | { state: "empty" }
  | { state: "parsed"; meaning: LangMeaning; lang: string; construction: string; lexemes: string[]; tokens: TokenView[]; identified: ReturnType<LanguageModel["identify"]> }
  | { state: "ambiguous"; options: LangMeaning[]; tokens: TokenView[]; identified: ReturnType<LanguageModel["identify"]> }
  | { state: "ambiguous-word"; form: string; tokens: TokenView[]; identified: ReturnType<LanguageModel["identify"]> }
  | { state: "unknown-words"; unknown: string[]; partial?: LangMeaning; tokens: TokenView[]; identified: ReturnType<LanguageModel["identify"]> }
  | { state: "no-construction"; unknown: string[]; tokens: TokenView[]; identified: ReturnType<LanguageModel["identify"]> };
type TokenView = { text: string; script: Script; lang?: string; via?: string };
export type RealizeResult =
  | { state: "realized"; text: string; construction: string; seenWithTheseMarkers: boolean }
  | { state: "invalid" | "no-construction" }
  | { state: "failed-check"; problems?: string[] }
  | { state: "missing-words"; concepts: string[] }
  | { state: "no-operator"; op: Op };

/** A word in a script without capital letters (Devanagari, Arabic, Han). */
const caseless = (w: string) => w.toLowerCase() === w.toUpperCase();
const closedCache = new Map<string, Set<string>>();
/** The closed-class words of a language's grammar pack, or none when it has no pack. */
export function closedClass(lang: string): Set<string> {
  let set = closedCache.get(lang);
  if (set) return set;
  const p = PACKS[lang];
  set = p ? new Set(closedWords(p)) : new Set<string>();
  closedCache.set(lang, set);
  return set;
}
const hasOp = (m: LangMeaning, op: Op) => op === "not" ? m.polarity === "negative" : op === "possible" ? m.modality === "possible" : m.act === "ask";
const sorted = (m: LangMeaning) => ({ ...m, roles: Object.fromEntries(Object.entries(m.roles).sort()) });
const dedupe = <T>(items: T[]) => [...new Map(items.map(i => [JSON.stringify(i), i])).values()];
const keysOf = (value: string) => tokenize(value, LIMITS.tokens).map(t => t.key);
/* A word's character n-grams. Only the first 48 characters of a word count. Words of up to 24 characters are cached,
   4096 of them in the order first seen (about 10 MB at the very most), because the same words come back in every
   rebuild; longer words are rare and computed each time. */
const gramCache = new Map<string, string[]>();
function wordGrams(word: string): string[] {
  const key = word.length > 48 ? word.slice(0, 48) : word;
  let out = gramCache.get(key);
  if (out) return out;
  const g = ["^", ...graphemes(key), "$"];
  out = [];
  for (let n = 1; n <= 3; n++) for (let i = 0; i + n <= g.length; i++) out.push(g.slice(i, i + n).join(""));
  if (key.length > 24) return out;
  if (gramCache.size >= 4096) gramCache.delete(gramCache.keys().next().value!);
  gramCache.set(key, out);
  return out;
}
function grams(tokens: Token[]) {
  const out: string[] = [];
  for (const t of tokens) { for (const g of wordGrams(t.key)) out.push(g); if (out.length >= 2048) break; }
  return out.slice(0, 2048);
}
let graphemeSegmenter: Intl.Segmenter | null | undefined;
export function graphemes(value: string): string[] {
  if (graphemeSegmenter === undefined) {
    try { graphemeSegmenter = typeof Intl.Segmenter === "function" ? new Intl.Segmenter("und", { granularity: "grapheme" }) : null; }
    catch { graphemeSegmenter = null; }
  }
  /* Basic and extended Latin up to U+02FF has no combining marks, so each code point is a grapheme there. */
  if (!/[^\u0000-\u02ff]/.test(value)) return [...value];
  return graphemeSegmenter ? [...graphemeSegmenter.segment(value)].map(s => s.segment) : [...value];
}

type Cached = { model: LanguageModel; budget: LanguageBudget; observations: unknown[]; observed: number; consolidated: unknown[]; kept: number };
const cache = new WeakMap<LanguageState, Cached>();
/** The model for a state. The model reads only the observations and consolidated lists, and every change either
 *  replaces a list or adds to it, so a cached model is reused only while both lists are the same and as long. */
export function modelOf(state: LanguageState, use: LanguageBudget = budget): LanguageModel {
  const hit = cache.get(state);
  if (hit && hit.budget === use && hit.observations === state.observations && hit.observed === state.observations.length &&
      hit.consolidated === state.consolidated && hit.kept === state.consolidated.length) return hit.model;
  const model = new LanguageModel(state, { budget: use });
  cache.set(state, { model, budget: use, observations: state.observations, observed: state.observations.length, consolidated: state.consolidated, kept: state.consolidated.length });
  return model;
}

// ---------------------------------------------------------------------------------------------------------------
// Changes to the state. Each returns nothing and edits the copy it is given (MindBotV2.change keeps it atomic).

/** Remove a source and everything that depended on it, including consolidated words and constructions. */
export function forgetLanguageSource(s: LanguageState, source: string) {
  s.observations = s.observations.filter(o => o.ref.source !== source);
  s.consolidated = s.consolidated.flatMap(c => {
    const deps = c.deps.filter(d => d.source !== source);
    if (deps.length === c.deps.length) return [c];
    // Learned knowledge needed two supports; with one left it goes back to evidence that must be studied again.
    return deps.length >= 2 ? [{ ...c, deps }] : [];
  });
  s.gaps = s.gaps.flatMap(g => {
    const refs = g.refs.filter(r => r.source !== source);
    return refs.length ? [{ ...g, refs }] : [];
  });
  s.practice = s.practice.filter(p => p.source !== source);
  s.derivations = s.derivations.filter(d => d.source !== source);
  for (const c of s.curricula) c.materials = c.materials.filter(m => m.source !== source);
}

/** Detach a source's raw text. What was consolidated from it stays; unconsolidated evidence from it is dropped. */
export function closeLanguageBook(s: LanguageState, source: string) {
  s.observations = s.observations.filter(o => o.ref.source !== source || o.kind === "gloss");
}

export function recordGap(s: LanguageState, gap: Omit<LanguageGap, "id" | "count" | "status">) {
  const key = JSON.stringify([gap.kind, gap.lang ?? "", gap.form ?? "", gap.script ?? ""]);
  const existing = s.gaps.find(g => JSON.stringify([g.kind, g.lang ?? "", g.form ?? "", g.script ?? ""]) === key);
  if (existing) {
    existing.count = Math.min(1_000_000, existing.count + 1);
    for (const r of gap.refs) if (existing.refs.length < 8 && !existing.refs.some(x => JSON.stringify(x) === JSON.stringify(r))) existing.refs.push(r);
    if (existing.status === "resolved") existing.status = "open";
    return existing;
  }
  if (s.gaps.length >= LIMITS.gaps) {
    const drop = s.gaps.findIndex(g => g.status === "resolved");
    if (drop < 0) return undefined;
    s.gaps.splice(drop, 1);
  }
  const made: LanguageGap = { ...gap, refs: gap.refs.slice(0, 8), id: "gap-" + hashString(key), count: 1, status: "open" };
  s.gaps.push(made);
  return made;
}

export function hashString(value: string) {
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < value.length; i++) { const c = value.charCodeAt(i); h1 = Math.imul(h1 ^ c, 16777619); h2 = Math.imul(h2 ^ c, 2246822519); }
  return (h1 >>> 0).toString(16).padStart(8, "0") + (h2 >>> 0).toString(16).padStart(8, "0");
}

// ---------------------------------------------------------------------------------------------------------------
// Competence: each capability measured separately, on held-out evidence, never inferred from another.

export type Measure = { n: number; correct: number; wrong: number; abstained: number };
export type Competence = {
  lang: string;
  script: { scripts: string[]; recognized: boolean };
  ocr: { available: boolean; models: string[] };
  identification: Measure;
  vocabulary: { taught: number; qualified: number; candidate: number; consolidated: number; seenForms: number; coverage: number };
  comprehension: Measure;
  translation: Measure;
  fluency: Measure & { meaningPreservedOtherWording: number };
  constructions: number;
  operators: Op[];
  affixes: string[];
  level: "none" | "recognition" | "vocabulary" | "comprehension" | "communication";
};

/** Measured by four-fold cross-validation over labelled utterances, rebuilding the model without each fold.
 *  Consolidated knowledge is left out so nothing from the held-out fold leaks in. */
export function assessCompetence(state: LanguageState, lang: string, ocrModels: string[] = [], options: { folds?: number; maxItems?: number; budget?: LanguageBudget } = {}): Competence {
  const full = modelOf(state, options.budget);
  const folds = options.folds ?? 4;
  const labelled = state.observations.filter(o => o.kind === "utterance" && o.lang === lang && o.text && o.meaning).slice(0, options.maxItems ?? 400) as Extract<LanguageObservation, { kind: "utterance" }>[];
  const others = state.observations.filter(o => o.kind === "utterance" && o.lang && o.lang !== lang && o.text && o.meaning) as Extract<LanguageObservation, { kind: "utterance" }>[];
  const empty = (): Measure => ({ n: 0, correct: 0, wrong: 0, abstained: 0 });
  const comprehension = empty(), translation = empty(), fluency = empty(), identification = empty();
  let preserved = 0;
  const same = (a: LangMeaning, b: LangMeaning) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
  for (let f = 0; f < folds && labelled.length >= folds; f++) {
    const held = labelled.filter(h => parseInt(hashString(h.id).slice(0, 6), 16) % folds === f);
    const model = new LanguageModel(state, { exclude: new Set(held.map(h => h.id)), consolidated: false, budget: options.budget });
    for (const h of held) {
      const read = model.parse(h.text!, { record: false });
      comprehension.n++;
      if (read.state === "parsed") read.lang && same(read.meaning, h.meaning!) ? comprehension.correct++ : comprehension.wrong++;
      else comprehension.abstained++;
      // Fluency counts a held-out sentence as correct only when the wording produced is the one the author wrote.
      // Wording that keeps the meaning but differs is counted separately, as meaning-preserving.
      const said = model.realize(h.meaning!, lang);
      fluency.n++;
      if (said.state === "realized") {
        if (keysOf(said.text).join(" ") === keysOf(h.text!).join(" ")) fluency.correct++;
        else { fluency.wrong++; preserved++; }
      } else fluency.abstained++;
      const id = model.identify(h.text!);
      identification.n++;
      if (id.state === "identified") id.lang === lang ? identification.correct++ : identification.wrong++; else identification.abstained++;
      // Translation: the same meaning said in another acquired language, read here and said there.
      const counterpart = others.find(o => same(o.meaning!, h.meaning!));
      if (counterpart && read.state === "parsed") {
        translation.n++;
        const out = model.realize(read.meaning, counterpart.lang!);
        if (out.state === "realized") {
          const back = model.parse(out.text, { lang: counterpart.lang, record: false });
          back.state === "parsed" && same(back.meaning, h.meaning!) ? translation.correct++ : translation.wrong++;
        } else translation.abstained++;
      } else if (counterpart) { translation.n++; translation.abstained++; }
    }
  }
  const senses = full.senses.get(lang) ?? new Map<string, Sense[]>();
  const statuses = [...senses.values()].flatMap(list => list.map(s => s.status));
  const seen = full.lexicon.get(lang) ?? new Map();
  const occurrences = [...seen.values()].reduce((n, e) => n + e.count, 0);
  const known = [...seen].reduce((n, [k, e]) => n + (senses.has(k) || full.functionWords.get(lang)?.has(k) || full.operators.get(lang)?.has(k) ? e.count : 0), 0);
  const scripts = [...(full.scripts.get(lang)?.keys() ?? [])];
  const rate = (m: Measure) => m.n ? m.correct / m.n : 0;
  const level: Competence["level"] = rate(comprehension) >= 0.8 && rate(fluency) >= 0.8 && comprehension.n >= 8 ? "communication"
    : rate(comprehension) >= 0.5 && comprehension.n >= 8 ? "comprehension" : statuses.length >= 5 ? "vocabulary" : scripts.length ? "recognition" : "none";
  return {
    lang,
    script: { scripts, recognized: scripts.length > 0 && !scripts.includes("Other") },
    ocr: { available: ocrModels.length > 0, models: [...ocrModels] },
    identification, comprehension, translation, fluency: { ...fluency, meaningPreservedOtherWording: preserved },
    vocabulary: {
      taught: statuses.filter(s => s === "taught").length, qualified: statuses.filter(s => s === "qualified").length,
      candidate: statuses.filter(s => s === "candidate").length, consolidated: statuses.filter(s => s === "consolidated").length,
      seenForms: seen.size, coverage: occurrences ? known / occurrences : 0
    },
    constructions: full.templates.get(lang)?.length ?? 0,
    operators: [...new Set(full.operators.get(lang)?.values() ?? [])],
    affixes: [...(full.suffixes.get(lang) ?? []).map(a => "-" + a.form + (a.op ? "(" + a.op + ")" : "")), ...(full.prefixes.get(lang) ?? []).map(a => a.form + "-" + (a.op ? "(" + a.op + ")" : ""))],
    level
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Reading unlabelled text, consolidation and correction.

const conceptsIn = (m: LangMeaning) => [m.predicate, ...Object.values(m.roles)];

/** The proposition an asserted statement makes, over concept identities. Roles are ordered by name. */
export function atomOf(meaning: LangMeaning): { relation: string; args: string[] } | undefined {
  const roles = Object.keys(meaning.roles).sort();
  if (!roles.length || roles.length > 4) return undefined;
  return { relation: meaning.predicate, args: roles.map(r => meaning.roles[r]) };
}

/** Re-read every unlabelled utterance with the current model. Statements that parse become derivations; what does
 *  not parse becomes a learning gap (unknown word, unknown language, unknown construction, ambiguity). Derivations of
 *  sources whose raw text was closed are kept while the words they were read with are still known. */
export function interpretAll(s: LanguageState, use: LanguageBudget = budget) {
  const model = modelOf(s, use);
  const live = new Set(s.observations.filter(o => o.kind === "utterance" && !o.meaning && o.text).map(o => o.ref.source + "\u0001" + o.ref.revision));
  /* A closed-book derivation stays only while every word sense it was read with is still known, so forgetting the
     source that taught a word also removes facts that were read with that word. */
  const known = (lexeme: string) => {
    const at = lexeme.indexOf("=");
    const key = at < 0 ? lexeme : lexeme.slice(0, at), concept = at < 0 ? undefined : lexeme.slice(at + 1);
    for (const words of model.senses.values()) if (words.get(key)?.some(sense => concept === undefined || sense.concept === concept)) return true;
    return false;
  };
  const kept = s.derivations.filter(d => !live.has(d.source + "\u0001" + d.revision) && d.lexemes.every(known));
  const asked = new Set(s.gaps.filter(g => g.status === "asked").map(g => g.id));
  s.gaps = s.gaps.filter(g => g.kind === "reinterpretation");
  const derived: Derivation[] = [];
  for (const o of s.observations) {
    if (o.kind !== "utterance" || o.meaning || !o.text) continue;
    const read = model.parse(o.text, { lang: o.lang, record: false });
    const lang = o.lang ?? (read.state !== "empty" ? read.identified.lang : undefined);
    if (read.state === "parsed") {
      const atom = atomOf(read.meaning);
      if (atom && read.meaning.act === "state" && derived.length + kept.length < LIMITS.derivations) {
        derived.push({ source: o.ref.source, revision: o.ref.revision, fact: "lang-" + hashString(o.id + "\u0001" + o.ref.span), atom,
          negative: read.meaning.polarity === "negative", modality: read.meaning.modality, lexemes: read.lexemes.slice(0, 16), construction: read.construction.slice(0, 512),
          ...(read.meaning.tense ? { tense: read.meaning.tense } : {}) });
      }
      continue;
    }
    if (read.state === "empty") continue;
    const id = read.identified;
    if (id.state === "unknown") recordGap(s, { kind: "unknown-language", ...(id.script ? { script: id.script } : {}), refs: [o.ref] });
    else if (read.state === "unknown-words") for (const w of read.unknown.slice(0, 8)) recordGap(s, { kind: "unknown-word", ...(lang ? { lang } : {}), form: foldKey(w).slice(0, 128), refs: [o.ref] });
    else if (read.state === "ambiguous-word") recordGap(s, { kind: "ambiguous", ...(lang ? { lang } : {}), form: read.form, refs: [o.ref] });
    else if (read.state === "ambiguous") recordGap(s, { kind: "ambiguous", ...(lang ? { lang } : {}), detail: "more than one reading", refs: [o.ref] });
    else recordGap(s, { kind: "unknown-construction", ...(lang ? { lang } : {}), refs: [o.ref] });
  }
  for (const c of model.conflicts) recordGap(s, { kind: "conflict", lang: c.lang, form: c.form, detail: ("taught " + c.taught + ", text suggests " + c.aligned).slice(0, 256), refs: [] as LangRef[] });
  for (const g of s.gaps) if (asked.has(g.id)) g.status = "asked";
  s.derivations = [...kept, ...derived];
}

/** Keep what is qualified, with its sources, so it survives a closed book. Returns how many entries were added.
 *  A caller may pass the model of an identical saved state to skip a rebuild. */
export function consolidate(s: LanguageState, now = s.clock, model: LanguageModel = modelOf(s)): number {
  let added = 0;
  const depsOf = (pred: (i: Item) => boolean) => {
    const seen = new Map<string, Dep>();
    for (const i of model.items) if (!i.derived && pred(i)) seen.set(i.ref.source + "\u0001" + i.ref.revision, { source: i.ref.source, revision: i.ref.revision });
    return [...seen.values()].slice(0, 32);
  };
  const has = (c: Consolidated) => s.consolidated.some(x => x.kind === c.kind && x.lang === c.lang &&
    (c.kind === "lexeme" ? x.kind === "lexeme" && x.form === c.form && x.concept === c.concept :
     c.kind === "construction" ? x.kind === "construction" && JSON.stringify(x.parts) === JSON.stringify(c.parts) :
     x.kind === "operator" && x.op === c.op));
  const push = (c: Consolidated) => { if (c.deps.length && !has(c) && s.consolidated.length < LIMITS.consolidated) { s.consolidated.push(c); added++; } };
  for (const [lang, words] of model.senses) for (const [form, senses] of words) for (const sense of senses) {
    if (sense.status !== "qualified") continue;
    push({ kind: "lexeme", lang, form, concept: sense.concept, deps: depsOf(i => i.lang === lang && i.keys.includes(form) && conceptsIn(i.meaning).includes(sense.concept)), box: 0, due: now + 1, failures: 0 });
  }
  for (const [lang, templates] of model.templates) for (const t of templates) {
    if (t.support < 3) continue;
    push({ kind: "construction", lang, parts: t.parts, deps: depsOf(i => i.lang === lang && i.keys.length === t.parts.length + i.keys.filter(k => model.operators.get(lang)?.has(k)).length) });
  }
  for (const [lang, markers] of model.positions) for (const [op, marker] of markers) {
    push({ kind: "operator", lang, form: marker.words.join(" ").slice(0, 128), op, position: marker.position, deps: depsOf(i => i.lang === lang && hasOp(i.meaning, op)) });
  }
  return added;
}
