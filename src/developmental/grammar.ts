// Grammar packs: prewritten grammar for a language, kept as plain data so a new language plugs in without code.
// A pack holds closed-class knowledge only: word order, agreement, inflection rules, auxiliaries, negation,
// questions, articles, pronouns for the speaker and the listener, and the prepositions that mark roles.
// It holds no content vocabulary. Nouns, verbs, adjectives and names, with their meanings, are learned; the pack
// lets MindBot inflect and arrange them, the way a child applies grammar to words it has picked up.
//
// English is the first pack. Other languages are added as data in the same shape (see docs/LANGUAGE-V2.md).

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

export const PACKS: Readonly<Record<string, GrammarPack>> = Object.freeze({ en: ENGLISH });

export function validPack(p: unknown): p is GrammarPack {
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
  const irregular = pack.irregular.verbs[lemma]?.[form];
  return irregular ?? apply(pack.morphology[form], lemma);
}
export function pluralOf(pack: GrammarPack, lemma: string) {
  const fromAdapter = adapters.get(pack.code)?.plural(lemma);
  if (safeWord(fromAdapter)) return fromAdapter.toLowerCase();
  return pack.irregular.nouns[lemma] ?? apply(pack.morphology.plural, lemma);
}

/** Every way a surface form could come from a base form under this pack, most specific first. */
export function lemmatize(pack: GrammarPack, form: string): { lemma: string; form: "base" | "thirdSingular" | "past" | "plural" }[] {
  const out: ReturnType<typeof lemmatize> = [];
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

export type NounPhrase = { word: string; kind: "name" | "noun" | "pronoun"; number: "sg" | "pl"; pronoun?: string; mass?: boolean };
export type Clause = {
  predicate: { lemma: string; kind: "verb" | "adjective" | "noun" };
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
  if (np.kind === "pronoun" && np.pronoun) return { person: pack.pronouns[np.pronoun].person, number: pack.pronouns[np.pronoun].number };
  return { person: 3, number: np.number };
}

/** Arrange and inflect a clause under a pack. Returns the words, or why it cannot. */
export function generate(pack: GrammarPack, clause: Clause): { words: string[]; sentence: string } | { error: string } {
  const subjectRole = Object.keys(clause.args).find(r => pack.roles[r] === "subject");
  const objectRole = Object.keys(clause.args).find(r => pack.roles[r] === "object");
  const others = Object.keys(clause.args).filter(r => r !== subjectRole && r !== objectRole);
  for (const r of others) if (typeof pack.roles[r] !== "object") return { error: "no way to say role " + r };
  if (!subjectRole) return { error: "no subject" };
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
    /* A noun complement agrees in number with the subject: "a cat" for one, "cats" for more than one. */
    const complement = p.kind !== "noun" ? [p.lemma] : agree.number === "pl" ? [pluralOf(pack, p.lemma)] : [article(pack, p.lemma), p.lemma];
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
export type ClauseShape = {
  subject?: { word: string; article: boolean; pronoun?: string };
  predicate?: { word: string; kind: "verb" | "adjective-or-noun"; article: boolean };
  object?: { word: string; article: boolean };
  obliques: { prep: string; word: string }[];
  polarity: "positive" | "negative";
  modality: "asserted" | "possible";
  act: "state" | "ask";
  tense: "present" | "past" | "future";
  verbForm?: "base" | "thirdSingular" | "past";
  leftover: string[];
};
export function readClause(pack: GrammarPack, keys: string[], questionMark: boolean): ClauseShape | undefined {
  const words = [...keys];
  const out: ClauseShape = { obliques: [], polarity: "positive", modality: "asserted", act: questionMark ? "ask" : "state", tense: "present", leftover: [] };
  const copulas = new Set([...Object.values(pack.copula.present), ...Object.values(pack.copula.past)]);
  const supports = new Set([...Object.values(pack.support.present), ...Object.values(pack.support.past)]);
  const modals = new Set([pack.modals.possible, pack.modals.future]);
  const auxKind = (w: string) => copulas.has(w) ? "copula" : supports.has(w) ? "support" : modals.has(w) ? "modal" : undefined;
  const pronounOf = (w: string) => Object.entries(pack.pronouns).find(([, p]) => p.subject === w || p.object === w)?.[0];
  const isArticle = (w: string) => w === pack.articles.indefinite || w === pack.articles.beforeVowel || w === pack.articles.definite;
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
    const prep = new Set(Object.values(pack.roles).flatMap(r => typeof r === "object" ? [r.prep] : []));
    if (words.length && !prep.has(words[0])) out.object = takeNoun();
  }
  const prep = new Set(Object.values(pack.roles).flatMap(r => typeof r === "object" ? [r.prep] : []));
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
