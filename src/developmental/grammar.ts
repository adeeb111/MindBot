// Grammar packs: prewritten grammar for a language, kept as plain data so a new language plugs in without code.
// A pack holds closed-class knowledge only: word order, agreement, inflection rules, auxiliaries, negation,
// questions, articles, pronouns for the speaker and the listener, and the prepositions that mark roles.
// It holds no content vocabulary. Nouns, verbs, adjectives and names, with their meanings, are learned; the pack
// lets MindBot inflect and arrange them, the way a child applies grammar to words it has picked up.
//
// English is the first pack and keeps its own engine here. Other languages are packs for the general engine in
// grammar-engine.ts (`engine: 2`), added as data (see docs/GRAMMAR-PACKS.md).
import { closedWords2, generate2, inScript, isPack2, lemmatize2, own, pronounOf2, readClause2, roleAdposition, validPack2, type Pack2 } from "./grammar-engine.ts";
import { SPANISH } from "./grammar-es.ts";
import { HINDI } from "./grammar-hi.ts";
import { FRENCH } from "./grammar-fr.ts";
import { PORTUGUESE } from "./grammar-pt.ts";
import { RUSSIAN } from "./grammar-ru.ts";
import { ARABIC } from "./grammar-ar.ts";
import { BENGALI } from "./grammar-bn.ts";
import { URDU } from "./grammar-ur.ts";
import { CHINESE } from "./grammar-zh.ts";

/** One inflection rule: when the base form matches `when`, drop `drop` characters from its end and add `add`. */
export type Inflect = { when: string; drop: number; add: string };
export type GrammarPack = {
  code: string;
  name: string;
  order: "SVO" | "SOV" | "VSO";
  /** How each semantic role is said: as the subject, the object, or with a preposition. */
  roles: Record<string, "subject" | "object" | { prep: string }>;
  /** Roles read back from the subject and object position when a predicate has no learned role frame. */
  defaults: { subject: string; object: string };
  copula: { present: Record<string, string>; past: Record<string, string> };
  support: { present: Record<string, string>; past: Record<string, string> };
  modals: { possible: string; future: string };
  negation: string;
  question: { strategy: "aux-inversion" | "particle"; particle?: string; mark: string };
  articles: { indefinite: string; beforeVowel?: string; definite: string };
  /** Words for the speaker and the listener, by grammatical position. Concept ids are fixed: self, listener. */
  pronouns: Record<string, { subject: string; object: string; person: 1 | 2 | 3; number: "sg" | "pl" }>;
  morphology: { thirdSingular: Inflect[]; past: Inflect[]; plural: Inflect[] };
  irregular: { verbs: Record<string, { thirdSingular?: string; past?: string }>; nouns: Record<string, string> };
  vowels: string;
};

const ENGLISH_VERBS: Record<string, { thirdSingular?: string; past?: string }> = {
  be: { thirdSingular: "is", past: "was" }, have: { thirdSingular: "has", past: "had" }, do: { thirdSingular: "does", past: "did" },
  go: { thirdSingular: "goes", past: "went" }, say: { past: "said" }, make: { past: "made" }, get: { past: "got" },
  know: { past: "knew" }, take: { past: "took" }, see: { past: "saw" }, come: { past: "came" }, think: { past: "thought" },
  give: { past: "gave" }, find: { past: "found" }, tell: { past: "told" }, eat: { past: "ate" }, buy: { past: "bought" },
  write: { past: "wrote" }, read: { past: "read" }, run: { past: "ran" }, drink: { past: "drank" }, teach: { past: "taught" },
  bring: { past: "brought" }, sell: { past: "sold" }, speak: { past: "spoke" }, meet: { past: "met" }, leave: { past: "left" },
  keep: { past: "kept" }, begin: { past: "began" }, hold: { past: "held" }, stand: { past: "stood" }, sit: { past: "sat" },
  learn: { past: "learned" }, feel: { past: "felt" }, put: { past: "put" }, pay: { past: "paid" }, send: { past: "sent" },
  build: { past: "built" }, fall: { past: "fell" }, catch: { past: "caught" }, choose: { past: "chose" }, sing: { past: "sang" },
  swim: { past: "swam" }, sleep: { past: "slept" }, win: { past: "won" }, lose: { past: "lost" }, understand: { past: "understood" }
};

export const ENGLISH: GrammarPack = Object.freeze({
  code: "en",
  name: "English",
  order: "SVO",
  roles: {
    agent: "subject", subject: "subject", experiencer: "subject", possessor: "subject",
    theme: "object", object: "object", patient: "object", possessed: "object",
    recipient: { prep: "to" }, goal: { prep: "to" }, location: { prep: "in" }, instrument: { prep: "with" },
    source: { prep: "from" }, companion: { prep: "with" }, beneficiary: { prep: "for" }, topic: { prep: "about" }
  },
  defaults: { subject: "agent", object: "theme" },
  copula: { present: { "1sg": "am", "3sg": "is", other: "are" }, past: { "1sg": "was", "3sg": "was", other: "were" } },
  support: { present: { "3sg": "does", other: "do" }, past: { other: "did" } },
  modals: { possible: "may", future: "will" },
  negation: "not",
  question: { strategy: "aux-inversion", mark: "?" },
  articles: { indefinite: "a", beforeVowel: "an", definite: "the" },
  pronouns: {
    self: { subject: "i", object: "me", person: 1, number: "sg" },
    listener: { subject: "you", object: "you", person: 2, number: "sg" }
  },
  morphology: {
    thirdSingular: [{ when: "(s|x|z|ch|sh|o)$", drop: 0, add: "es" }, { when: "[^aeiou]y$", drop: 1, add: "ies" }, { when: "", drop: 0, add: "s" }],
    past: [{ when: "e$", drop: 0, add: "d" }, { when: "[^aeiou]y$", drop: 1, add: "ied" }, { when: "", drop: 0, add: "ed" }],
    plural: [{ when: "(s|x|z|ch|sh)$", drop: 0, add: "es" }, { when: "[^aeiou]y$", drop: 1, add: "ies" }, { when: "", drop: 0, add: "s" }]
  },
  irregular: {
    verbs: ENGLISH_VERBS,
    nouns: { child: "children", person: "people", man: "men", woman: "women", mouse: "mice", foot: "feet", tooth: "teeth", fish: "fish", sheep: "sheep" }
  },
  vowels: "aeiou"
} satisfies GrammarPack);

/** Any pack: English's own shape, or a pack for the general engine. */
export type AnyPack = GrammarPack | Pack2;
export const PACKS: Readonly<Record<string, AnyPack>> = Object.freeze({ en: ENGLISH, es: SPANISH, hi: HINDI, fr: FRENCH, pt: PORTUGUESE, ru: RUSSIAN, ar: ARABIC,
  bn: BENGALI, ur: URDU, zh: CHINESE });
export { isPack2 };

/** The pack for a language, when a text is written in the pack's script. English declares no script. */
export function packFor(lang: string, value: string): AnyPack | undefined {
  const pack = PACKS[lang];
  if (!pack) return undefined;
  return !isPack2(pack) || inScript(pack, value) ? pack : undefined;
}

export function validPack(p: unknown): p is AnyPack {
  if (isPack2(p)) return validPack2(p);
  try { return validPack1(p); } catch { return false; }
}
function validPack1(p: unknown): p is GrammarPack {
  if (!p || typeof p !== "object") return false;
  const g = p as GrammarPack;
  const word = (v: unknown) => typeof v === "string" && v.length > 0 && v.length <= 32;
  const rules = (r: unknown) => Array.isArray(r) && r.length <= 32 && r.every(x => x && typeof x.when === "string" && x.when.length <= 64 &&
    Number.isSafeInteger(x.drop) && x.drop >= 0 && x.drop <= 8 && typeof x.add === "string" && x.add.length <= 16 && safePattern(x.when));
  return word(g.code) && word(g.name) && ["SVO", "SOV", "VSO"].includes(g.order) && !!g.roles && typeof g.roles === "object" &&
    word(g.negation) && word(g.modals?.possible) && word(g.modals?.future) && rules(g.morphology?.thirdSingular) &&
    rules(g.morphology?.past) && rules(g.morphology?.plural) && word(g.articles?.indefinite) && word(g.articles?.definite);
}
/** Rule patterns are data from a pack, so they are kept to simple anchored classes and alternations. */
function safePattern(pattern: string) {
  if (!/^[\p{L}\p{M}()|[\]^$]*$/u.test(pattern)) return false;
  try { new RegExp(pattern, "u"); return true; } catch { return false; }
}

const regex = new Map<string, RegExp>();
const test = (pattern: string, value: string) => {
  let r = regex.get(pattern);
  if (!r) { r = new RegExp(pattern, "u"); regex.set(pattern, r); }
  return r.test(value);
};
function apply(rules: Inflect[], base: string) {
  const rule = rules.find(r => r.when === "" || test(r.when, base));
  return rule ? base.slice(0, base.length - rule.drop) + rule.add : base;
}

export type Agreement = { person: 1 | 2 | 3; number: "sg" | "pl" };
const slot = (table: Record<string, string>, a: Agreement) => table[a.person + a.number] ?? table.other;

/** A host may back a pack's word forms with a fuller offline library (for English, for example, compromise's
 *  conjugation, MIT licensed). The pack's own rules are the fallback, so nothing here requires the library. */
export type Morphology = {
  verb(lemma: string, form: "thirdSingular" | "past"): string | undefined;
  plural(lemma: string): string | undefined;
  lemmas(form: string): { lemma: string; form: "base" | "thirdSingular" | "past" | "plural" }[];
};
const adapters = new Map<string, Morphology>();
export function setMorphology(code: string, morphology?: Morphology) {
  if (morphology === undefined) { adapters.delete(code); return; }
  if (typeof morphology.verb !== "function" || typeof morphology.plural !== "function" || typeof morphology.lemmas !== "function") throw new Error("Invalid morphology adapter");
  adapters.set(code, morphology);
}
const safeWord = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 64 && /^[\p{L}\p{M}'-]+$/u.test(v);

export function inflectVerb(pack: GrammarPack, lemma: string, form: "base" | "thirdSingular" | "past") {
  if (form === "base") return lemma;
  const fromAdapter = adapters.get(pack.code)?.verb(lemma, form);
  if (safeWord(fromAdapter)) return fromAdapter.toLowerCase();
  const irregular = own(own(pack.irregular.verbs, lemma), form);
  return irregular ?? apply(pack.morphology[form], lemma);
}
export function pluralOf(pack: GrammarPack, lemma: string) {
  const fromAdapter = adapters.get(pack.code)?.plural(lemma);
  if (safeWord(fromAdapter)) return fromAdapter.toLowerCase();
  return own(pack.irregular.nouns, lemma) ?? apply(pack.morphology.plural, lemma);
}

/** Every way a surface form could come from a base form under this pack, most specific first. English labels are
 *  base, thirdSingular, past and plural; engine 2 packs label a form by its table (present, past, future, stem,
 *  infinitive, a ".neg" table), plural, case.<name> or adjective, with the agreement key. */
export function lemmatize(pack: GrammarPack, form: string): { lemma: string; form: "base" | "thirdSingular" | "past" | "plural" }[];
export function lemmatize(pack: AnyPack, form: string): readonly { lemma: string; form: string; agree?: string }[];
export function lemmatize(pack: AnyPack, form: string): readonly { lemma: string; form: string; agree?: string }[] {
  if (isPack2(pack)) return lemmatize2(pack, form);
  return lemmatize1(pack, form);
}
function lemmatize1(pack: GrammarPack, form: string): { lemma: string; form: "base" | "thirdSingular" | "past" | "plural" }[] {
  const out: { lemma: string; form: "base" | "thirdSingular" | "past" | "plural" }[] = [];
  const adapter = adapters.get(pack.code);
  if (adapter) {
    const found = adapter.lemmas(form);
    if (Array.isArray(found)) for (const f of found.slice(0, 8)) if (f && safeWord(f.lemma) && ["base", "thirdSingular", "past", "plural"].includes(f.form)) out.push({ lemma: f.lemma.toLowerCase(), form: f.form });
  }
  for (const [lemma, forms] of Object.entries(pack.irregular.verbs)) {
    if (forms.past === form) out.push({ lemma, form: "past" });
    if (forms.thirdSingular === form) out.push({ lemma, form: "thirdSingular" });
  }
  for (const [lemma, plural] of Object.entries(pack.irregular.nouns)) if (plural === form && plural !== lemma) out.push({ lemma, form: "plural" });
  for (const kind of ["thirdSingular", "past", "plural"] as const) {
    for (const rule of pack.morphology[kind]) {
      if (!form.endsWith(rule.add) || form.length <= rule.add.length) continue;
      const stem = form.slice(0, form.length - rule.add.length);
      // Undo the rule, then check that applying it again gives the same form.
      for (const tail of rule.drop ? ["y", "e", ""] : [""]) {
        const lemma = stem + tail;
        const again = kind === "plural" ? pluralOf(pack, lemma) : inflectVerb(pack, lemma, kind);
        if (again === form && !out.some(o => o.lemma === lemma && o.form === kind)) out.push({ lemma, form: kind });
      }
    }
  }
  out.push({ lemma: form, form: "base" });
  return out;
}

// ---------------------------------------------------------------------------------------------------------------
// A clause, independent of language, built from learned words.

/** `word` is the word as known (a plural noun may already be plural). `lemma`, when given, is its singular base,
 *  which engine 2 packs inflect for number and case. */
export type NounPhrase = { word: string; kind: "name" | "noun" | "pronoun"; number: "sg" | "pl"; pronoun?: string; mass?: boolean; lemma?: string;
  /** A gender learned from agreement, used by engine 2 packs in place of their gender rules. */
  gender?: "m" | "f" | "n" };
export type Clause = {
  /** kind "place": "X is in Y", the copula for a place (Spanish estar) with the `location` argument as its
   *  complement. A noun predicate may give its `gender` (una maestra), be `definite` (la capital) and have an owner
   *  `of` (the capital of France), said with the pack's genitive. */
  predicate: { lemma: string; kind: "verb" | "adjective" | "noun" | "place"; gender?: "m" | "f" | "n"; definite?: boolean; of?: NounPhrase };
  args: Record<string, NounPhrase>;
  polarity: "positive" | "negative";
  modality: "asserted" | "possible";
  act: "state" | "ask";
  tense: "present" | "past" | "future";
};

function article(pack: GrammarPack, word: string) {
  return pack.articles.beforeVowel && pack.vowels.includes(word[0] ?? "") ? pack.articles.beforeVowel : pack.articles.indefinite;
}

function agreement(pack: GrammarPack, np?: NounPhrase): Agreement {
  if (!np) return { person: 3, number: "sg" };
  const pr = np.kind === "pronoun" && np.pronoun ? own(pack.pronouns, np.pronoun) : undefined;
  if (pr) return { person: pr.person, number: pr.number };
  return { person: 3, number: np.number };
}

/** Arrange and inflect a clause under a pack. Returns the words, or why it cannot. */
export function generate(pack: AnyPack, clause: Clause): { words: string[]; sentence: string } | { error: string } {
  if (isPack2(pack)) return generate2(pack, clause);
  const subjectRole = Object.keys(clause.args).find(r => own(pack.roles, r) === "subject");
  const objectRole = Object.keys(clause.args).find(r => own(pack.roles, r) === "object");
  const others = Object.keys(clause.args).filter(r => r !== subjectRole && r !== objectRole);
  for (const r of others) if (typeof own(pack.roles, r) !== "object") return { error: "no way to say role " + r };
  if (!subjectRole) return { error: "no subject" };
  for (const a of Object.values(clause.args)) if (a.kind === "pronoun" && a.pronoun && !own(pack.pronouns, a.pronoun)) return { error: "no pronoun " + a.pronoun };
  const np = (role: string, position: "subject" | "object") => {
    const a = clause.args[role];
    if (a.kind === "pronoun" && a.pronoun) return [pack.pronouns[a.pronoun][position]];
    if (a.kind === "name" || a.number === "pl" || a.mass) return [a.word];
    return [article(pack, a.word), a.word];
  };
  const agree = agreement(pack, clause.args[subjectRole]);
  const subject = np(subjectRole, "subject");
  const rest = [...(objectRole ? np(objectRole, "object") : []),
    ...others.flatMap(r => [(pack.roles[r] as { prep: string }).prep, ...np(r, "object")])];
  const not = clause.polarity === "negative" ? [pack.negation] : [];
  const p = clause.predicate;
  let aux: string | undefined, main: string[];
  if (p.kind === "verb") {
    if (clause.modality === "possible") { aux = pack.modals.possible; main = [p.lemma]; }
    else if (clause.tense === "future") { aux = pack.modals.future; main = [p.lemma]; }
    else if (clause.polarity === "negative" || clause.act === "ask") {
      aux = slot(clause.tense === "past" ? pack.support.past : pack.support.present, agree); main = [p.lemma];
    } else main = [inflectVerb(pack, p.lemma, clause.tense === "past" ? "past" : agree.person === 3 && agree.number === "sg" ? "thirdSingular" : "base")];
  } else {
    /* A noun complement agrees in number with the subject: "a cat" for one, "cats" for more than one. A place takes
       its location argument as the complement ("France is in Europe"). */
    const owner = p.kind === "noun" && p.of ? ["of", ...(p.of.kind === "pronoun" ? [] : [p.of.word])] : [];
    if (p.of && p.of.kind === "pronoun") return { error: "no owner pronoun" };
    const complement = p.kind === "place" ? [] : p.kind !== "noun" ? [p.lemma] : agree.number === "pl" ? [...(p.definite || p.of ? [pack.articles.definite] : []), pluralOf(pack, p.lemma), ...owner]
      : [p.definite || p.of ? pack.articles.definite : article(pack, p.lemma), p.lemma, ...owner];
    if (p.kind === "place" && !clause.args.location) return { error: "no place" };
    const be = slot(clause.tense === "past" ? pack.copula.past : pack.copula.present, agree);
    if (clause.modality === "possible") { aux = pack.modals.possible; main = ["be", ...complement]; }
    else if (clause.tense === "future") { aux = pack.modals.future; main = ["be", ...complement]; }
    else { aux = be; main = complement; }
  }
  let words: string[];
  if (clause.act === "ask" && pack.question.strategy === "aux-inversion" && aux) words = [aux, ...subject, ...not, ...main, ...rest];
  else words = [...subject, ...(aux ? [aux] : []), ...not, ...main, ...rest];
  if (clause.act === "ask" && pack.question.strategy === "particle" && pack.question.particle) words = [pack.question.particle, ...words];
  const text = words.join(" ");
  const sentence = text.charAt(0).toLocaleUpperCase() + text.slice(1) + (clause.act === "ask" ? pack.question.mark : ".");
  return { words, sentence };
}

/** Read a clause shape under a pack. Content words are left as surface forms; the caller maps them to meanings. */
/** `mass` (engine 2) marks a noun read with a partitive article, or with the article a pack gives plural and mass
 *  nouns in that position. An oblique's `prep` is its adposition, before or after the noun. */
export type ClauseShape = {
  subject?: { word: string; article: boolean; pronoun?: string; mass?: boolean };
  predicate?: { word: string; kind: "verb" | "adjective-or-noun"; article: boolean };
  object?: { word: string; article: boolean; pronoun?: string; mass?: boolean };
  obliques: { prep: string; word: string; pronoun?: string; article?: boolean; mass?: boolean }[];
  polarity: "positive" | "negative";
  modality: "asserted" | "possible";
  act: "state" | "ask";
  tense: "present" | "past" | "future";
  verbForm?: "base" | "thirdSingular" | "past";
  /** Engine 2: the genders the verb's form allows for the noun it agrees with (the subject, or the object in the
   *  ergative past). One gender is evidence of the noun's gender. */
  agreement?: { with: "subject" | "object"; genders: ("m" | "f" | "n")[] };
  leftover: string[];
};
export function readClause(pack: AnyPack, keys: string[], questionMark: boolean): ClauseShape | undefined {
  if (isPack2(pack)) return readClause2(pack, keys, questionMark);
  const words = [...keys];
  const out: ClauseShape = { obliques: [], polarity: "positive", modality: "asserted", act: questionMark ? "ask" : "state", tense: "present", leftover: [] };
  const copulas = new Set([...Object.values(pack.copula.present), ...Object.values(pack.copula.past)]);
  const supports = new Set([...Object.values(pack.support.present), ...Object.values(pack.support.past)]);
  const modals = new Set([pack.modals.possible, pack.modals.future]);
  const auxKind = (w: string) => copulas.has(w) ? "copula" : supports.has(w) ? "support" : modals.has(w) ? "modal" : undefined;
  const pronounOf = (w: string) => Object.entries(pack.pronouns).find(([, p]) => p.subject === w || p.object === w)?.[0];
  const isArticle = (w: string) => w === pack.articles.indefinite || w === pack.articles.beforeVowel || w === pack.articles.definite;
  const prep = new Set(Object.values(pack.roles).flatMap(r => typeof r === "object" ? [r.prep] : []));
  let aux: string | undefined;
  const setAux = (w: string) => {
    aux = w;
    if (w === pack.modals.possible) out.modality = "possible";
    if (w === pack.modals.future) out.tense = "future";
    if (Object.values(pack.copula.past).includes(w) || Object.values(pack.support.past).includes(w)) out.tense = "past";
  };
  if (words.length && auxKind(words[0])) { setAux(words.shift()!); out.act = "ask"; }
  const takeNoun = () => {
    const a = words.length && isArticle(words[0]) ? (words.shift(), true) : false;
    const w = words.shift();
    if (!w) return undefined;
    const p = pronounOf(w);
    return { word: w, article: a, ...(p ? { pronoun: p } : {}) };
  };
  out.subject = takeNoun();
  if (!out.subject) return undefined;
  if (!aux && words.length && auxKind(words[0])) setAux(words.shift()!);
  if (words[0] === pack.negation) { words.shift(); out.polarity = "negative"; }
  if (words[0] === "be" && aux && auxKind(aux) === "modal") { words.shift(); aux = "be-copula"; }
  const copular = aux === "be-copula" || (aux !== undefined && auxKind(aux) === "copula");
  if (copular) {
    const a = words.length && isArticle(words[0]) ? (words.shift(), true) : false;
    const w = words.shift();
    if (!w) return undefined;
    out.predicate = { word: w, kind: "adjective-or-noun", article: a };
  } else {
    const w = words.shift();
    if (!w) return undefined;
    out.predicate = { word: w, kind: "verb", article: false };
    if (!aux) {
      const forms = lemmatize(pack, w).filter(f => f.form !== "plural");
      if (forms.some(f => f.form === "past")) out.tense = "past";
      out.verbForm = forms[0]?.form === "plural" ? "base" : forms[0]?.form as ClauseShape["verbForm"];
    }
    if (words.length && !prep.has(words[0])) out.object = takeNoun();
  }
  while (words.length) {
    const w = words.shift()!;
    if (prep.has(w)) {
      const n = takeNoun();
      if (!n) return undefined;
      out.obliques.push({ prep: w, word: n.word });
    } else out.leftover.push(w);
  }
  return out;
}

/** The closed-class words of a pack: grammar, not content. */
export function closedWords(p: AnyPack): Set<string> {
  if (isPack2(p)) return closedWords2(p);
  const set = new Set<string>();
  for (const table of [p.copula.present, p.copula.past, p.support.present, p.support.past]) for (const w of Object.values(table)) set.add(w);
  for (const w of [p.modals.possible, p.modals.future, p.negation, p.articles.indefinite, p.articles.definite, p.articles.beforeVowel, p.question.particle, "be"]) if (w) set.add(w);
  for (const pr of Object.values(p.pronouns)) { set.add(pr.subject); set.add(pr.object); }
  for (const r of Object.values(p.roles)) if (typeof r === "object") set.add(r.prep);
  return set;
}

/** The pronoun concept a word is a form of, under a pack. */
export function pronounOf(p: AnyPack, w: string): string | undefined {
  if (isPack2(p)) return pronounOf2(p, w);
  return Object.entries(p.pronouns).find(([, pr]) => pr.subject === w || pr.object === w)?.[0];
}

/** The adposition that marks a role, before or after the noun; none for subject and object. A role marked by case
 *  alone (engine 2) has the label "*" + its case. */
export function adpositionOf(spec: AnyPack["roles"][string] | undefined): string | undefined {
  if (!spec || typeof spec !== "object") return undefined;
  return "prep" in spec ? spec.prep : roleAdposition(spec);
}

/** Two clauses said as one sentence: "Japón es un país y está en Asia", "Japan is in Asia, and its capital is
 *  Tokyo". `conj` is the joining word (y, and, but, 而, و). `drop`: the second clause leaves out its subject when it
 *  is the first clause's (Spanish, Hindi, Chinese, French with a shared verb phrase); `subject` puts other words in
 *  place of the second clause's subject ("it", "its capital"). `comma` writes a comma before the joining word. The
 *  words come from `generate`, so a clause the pack cannot say gives null, never a guess. In English the pronoun I
 *  is written with a capital (the engine itself keeps the lower case its fixture pins). */
export function joinClauses(pack: AnyPack, first: Clause, second: Clause, how: { conj: string; drop?: boolean; subject?: string; comma?: boolean }): string | null {
  try {
    if (!how.conj || how.conj.length > 16) return null;
    const a = generate(pack, first);
    const subjectRole = (c: Clause) => Object.keys(c.args).find(r => (isPack2(pack) ? own(pack.roles, r) : own(pack.roles, r)) === "subject");
    const r2 = subjectRole(second);
    if (!r2) return null;
    const shared = how.drop ? second.args[r2] : undefined;
    const c2 = how.subject ? { ...second, args: { ...second.args, [r2]: { word: how.subject, kind: "name" as const, number: "sg" as const } } } : second;
    const b = generate(pack, c2);
    if ("error" in a || "error" in b) return null;
    let rest = [...b.words];
    if (shared) {
      /* the subject's words, as the second clause said them, are left out once */
      const said = shared.kind === "pronoun" ? [] : shared.word.split(" ");
      const at = rest.findIndex((_, i) => said.length > 0 && said.every((w, j) => rest[i + j] === w));
      if (at < 0) return null;
      rest.splice(at, said.length);
      if (!rest.length) return null;
    }
    const spaced = !(isPack2(pack) && pack.spaces === false);
    const stop = isPack2(pack) ? pack.stop ?? "." : ".";
    let head = a.words.join(spaced ? " " : "");
    if (how.comma) head += isPack2(pack) && pack.code === "zh" ? "，" : ",";
    /* Arabic و is written joined to the word after it */
    const tail = how.conj === "و" ? "و" + rest.join(" ") : (spaced && !/^[，、]$/.test(how.conj) ? how.conj + " " : how.conj) + rest.join(spaced ? " " : "");
    let text = head + (spaced ? " " : "") + tail;
    if (!isPack2(pack)) text = text.replace(/(^|\s)i(?=\s|$)/g, "$1I");
    return text.charAt(0).toLocaleUpperCase() + text.slice(1) + stop;
  } catch { return null; }
}
