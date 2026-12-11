// The general grammar engine (engine 2). English keeps its own first engine in grammar.ts, unchanged. Every other
// language is a pack of plain data in the shape `Pack2` below, read by the code in this file. A pack holds closed-
// class knowledge only (inflection rules, agreement, copula, modals, negation, questions, articles, adpositions,
// cases, pronouns for the speaker and the listener). Content words and their meanings are learned.
//
// Generation builds a clause from its parts. Reading works by synthesis: the reader makes every verb form a learned
// word could have under the pack, finds the one the sentence holds, and sorts the other words into the subject,
// the object and the obliques by word order and adpositions. See docs/GRAMMAR-PACKS.md.
import { detectScripts, SCRIPTS, type Script } from "./script.ts";
import type { Clause, ClauseShape, NounPhrase } from "./grammar.ts";

/** One inflection rule. It fits a base form that ends in `cut` (when given) and matches `when` (when given). The
 *  result is `pre` + the base without `cut` (or without its last `drop` characters) + `add`. `add` and `pre` may
 *  hold one space, for forms of two words (Hindi खाता है, नहीं खाता). `add` may also start with a space, for a word
 *  after the verb and nothing joined to it (Chinese 吃 了). */
export type Rule = { when?: string; cut?: string; drop?: number; add: string; pre?: string };
/** Agreement key to rules. Keys: person and number ("1sg", "3pl") with an optional gender (".m", ".f", ".n") for
 *  verbs; number and gender ("sg.f", "pl", "m") for nouns and adjectives; "other" for everything else. */
export type Table = Record<string, Rule[]>;
/** One word, or a word per agreement key. An empty string means no word (zero copula). */
export type Forms = string | Record<string, string>;
export type Gender = "m" | "f" | "n";
export type Tense = "present" | "past" | "future";
/** A role is the subject, the object, an adposition before or after the noun (with an optional noun case), a
 *  postposition joined to the noun (`join`, Bengali -কে), or a noun case alone (Bengali locative ঘরে). */
export type Role2 = "subject" | "object" | { prep: string; case?: string } | { post: string; case?: string; join?: boolean } | { case: string };
export type Pronoun2 = {
  subject: string; object: string; person: 1 | 2 | 3; number: "sg" | "pl";
  /** Default masculine. */
  gender?: Gender;
  /** Number for adjectives when it differs from the verb's (Hindi तुम takes plural adjectives). */
  agreeNumber?: "sg" | "pl";
  /** The subject form in the ergative past (Hindi मैंने). */
  ergative?: string;
  /** The object form placed by `clitics` (Spanish me, Arabic ـني as a suffix). */
  clitic?: string;
  /** The form after an adposition (Spanish mí). */
  oblique?: string;
  /** Whole phrases for a role, used in place of adposition + pronoun (Spanish conmigo, Hindi मेरे साथ). */
  phrases?: Record<string, string>;
};
export type Modal2 = { verb?: string; word?: Forms; follows: "infinitive" | "stem" | "finite"; place: "before" | "after" };
export type ArticleUse = "bare" | "definite" | "partitive";
export type Pack2 = {
  engine: 2;
  code: string;
  name: string;
  /** The script the language is written in. A sentence is read with the pack only when its letters are in it. */
  script: Script;
  order: "SVO" | "SOV" | "VSO";
  /** False: words are joined with no space (Chinese). */
  spaces?: boolean;
  /** What ends a statement. Default ".". */
  stop?: string;
  /** Letters that count as vowels for elision. */
  vowels: string;
  roles: Record<string, Role2>;
  defaults: { subject: string; object: string };
  /** Where obliques go. Default: after the verb, or before it in SOV. before-main (SVO): just before the main verb,
   *  after the negation and a modal before it (Chinese 我不会在家吃饭). */
  obliques?: "before-verb" | "after-verb" | "before-main";
  /** Gender of a noun by its ending. `names` (optional) is used for names before `rules`; `words` lists exceptions. */
  gender: { rules: { when: string; gender: Gender }[]; names?: { when: string; gender: Gender }[]; words?: Record<string, Gender>; default: Gender };
  /** Verb tables by name: present, past, future, present.neg, past.neg, future.neg, infinitive, stem. A ".neg"
   *  table holds the negation itself. */
  verbs: Record<string, Table>;
  /** Irregular verbs: lemma → table name → agreement key → form. */
  irregular: Record<string, Record<string, Record<string, string>>>;
  /** Copula forms by tense, and by tense + ".neg". `lemma` is the copula verb that follows a modal. `byKind` gives
   *  other copula forms for adjective or noun predicates (Chinese 很, 是). */
  copula: { lemma?: string; forms: Record<string, Forms>; byKind?: { adjective?: Record<string, Forms>; noun?: Record<string, Forms> } };
  /** Possible (can, may) and, when the pack has no future table, future. A modal is a verb inflected by the tables
   *  or a fixed word, followed by the main verb's infinitive, stem or finite form, before or after it. */
  modals: { possible: Modal2; future?: Modal2 };
  /** before-verb: before the whole verb group; before-finite and after-finite: next to the finite verb (and its
   *  clitics); after-verb: after the last verb word; around: `word` before and `after` after the finite verb. */
  negation: { word: string | { present?: string; past?: string; future?: string }; place: "before-verb" | "before-finite" | "after-finite" | "after-verb" | "around"; after?: string };
  question: { strategy: "particle" | "intonation"; particle?: string; place?: "start" | "end" | "after-subject"; open?: string; mark: string };
  /** Indefinite article for singular count nouns; `plural` says what a plural or mass noun takes in each position. */
  articles?: { indefinite?: Forms; definite?: Forms; partitive?: Forms; plural?: { subject?: ArticleUse; object?: ArticleUse; oblique?: ArticleUse }; predicate?: boolean };
  /** Two words written as one ("a el" → "al"). */
  contractions?: Record<string, string>;
  /** A word shortened before a vowel and joined to the next word ("le" → "l'"). */
  elision?: Record<string, string>;
  nouns: {
    /** Plural rules by gender ("m", "f", "other"). */
    plural: Table;
    /** Case rules by case name, keyed by number and gender; a case form includes number. */
    cases?: Record<string, Table>;
    /** Irregular nouns: lemma → "plural" or case + "." + number ("obl.sg") → form. */
    irregular?: Record<string, Record<string, string>>;
    /** A learned word whose ending matches this is taken as plural when a plural rule could have made it. */
    pluralGuess?: string;
    /** Names take case endings too (Bengali রামের, ঢাকায়). Default: a name keeps its form. */
    caseNames?: boolean;
  };
  /** Adjective agreement for copular predicates, keyed by number and gender. */
  adjective?: Table;
  /** A marker for objects that are names (Spanish personal a, Hindi को, Bengali -কে). */
  nameObject?: { word: string; place: "before" | "after" | "suffix" };
  /** Ergative past (Hindi, Urdu): in the past with an object, the subject takes this word and the verb agrees with
   *  the object (third person singular masculine when the object is marked). */
  ergative?: { word: string; case?: string };
  /** Object pronouns as clitics: before the finite verb, or as a suffix on it. `roles` may name "object". */
  clitics?: { place: "before-finite" | "suffix"; roles: string[] };
  pronouns: Record<string, Pronoun2>;
};

export const isPack2 = (p: unknown): p is Pack2 => !!p && typeof p === "object" && (p as { engine?: unknown }).engine === 2;

// ---------------------------------------------------------------------------------------------------------------
// Validation: packs are data, so their size and patterns are bounded.

const TABLE_NAMES = new Set(["present", "past", "future", "present.neg", "past.neg", "future.neg", "infinitive", "stem"]);
const TENSES: readonly Tense[] = ["present", "past", "future"];
const isNfc = (s: string) => s === s.normalize("NFC");
const text = (v: unknown, max = 32, spaces = 0): v is string => typeof v === "string" && v.length <= max && isNfc(v) &&
  /^[\p{L}\p{M}\p{N}' ‌‍]*$/u.test(v) && v.split(" ").length - 1 <= spaces && !/^ | $/.test(v);
const word = (v: unknown, spaces = 0) => text(v, 32, spaces) && (v as string).length > 0;
const keyOk = (k: string) => /^[a-z0-9.]{1,12}$/.test(k);
/** Rule patterns are data, so they are kept to anchors, classes, alternations and simple repeats (*, +, ? after a
 *  letter or a class, never after a group), and are only tested on words of up to 64 characters. */
function safePattern(pattern: string) {
  if (pattern.length > 64 || !/^[\p{L}\p{M}()|[\]^$*+?]*$/u.test(pattern) || /\)[*+?]|[*+?]{2}|^[*+?]|[(|][*+?]/u.test(pattern)) return false;
  try { new RegExp(pattern, "u"); return true; } catch { return false; }
}
const addOk = (a: unknown) => typeof a === "string" && (a.startsWith(" ") ? word(a.slice(1)) : text(a, 24, 1));
const ruleOk = (r: Rule) => !!r && typeof r === "object" && addOk(r.add) &&
  (r.when === undefined || (typeof r.when === "string" && safePattern(r.when))) && (r.cut === undefined || word(r.cut)) &&
  (r.drop === undefined || (Number.isSafeInteger(r.drop) && r.drop >= 0 && r.drop <= 8)) && (r.pre === undefined || (typeof r.pre === "string" && text(r.pre.replace(/ $/, ""), 24, 1))) &&
  Object.keys(r).every(k => ["when", "cut", "drop", "add", "pre"].includes(k));
const tableOk = (t: unknown) => !!t && typeof t === "object" && Object.keys(t).length <= 24 &&
  Object.entries(t as Table).every(([k, rules]) => keyOk(k) && Array.isArray(rules) && rules.length <= 32 && rules.every(ruleOk));
const formsOk = (f: unknown, spaces = 1) => typeof f === "string" ? f === "" || word(f, spaces) :
  !!f && typeof f === "object" && Object.keys(f).length <= 24 && Object.entries(f as Record<string, string>).every(([k, v]) => keyOk(k) && (v === "" || word(v, spaces)));
const record = (r: unknown, max: number) => !!r && typeof r === "object" && !Array.isArray(r) && Object.keys(r).length <= max;
const genderOk = (g: unknown) => g === "m" || g === "f" || g === "n";
const modalOk = (m: Modal2 | undefined) => !!m && (m.verb === undefined || word(m.verb)) && (m.word === undefined || formsOk(m.word)) &&
  (m.verb !== undefined || m.word !== undefined) && ["infinitive", "stem", "finite"].includes(m.follows) && ["before", "after"].includes(m.place);

export function validPack2(p: unknown): p is Pack2 {
  if (!isPack2(p)) return false;
  const g = p;
  try { if (JSON.stringify(g).length > 262144) return false; } catch { return false; }
  const adps: string[] = [];
  const rolesOk = record(g.roles, 32) && Object.entries(g.roles).every(([r, v]) => keyOk(r.toLowerCase()) && (v === "subject" || v === "object" ||
    (!!v && typeof v === "object" && (("prep" in v && word(v.prep, 2) && (adps.push(v.prep), true)) ||
      ("post" in v && word(v.post, v.join ? 0 : 2) && (v.join === undefined || typeof v.join === "boolean") && (adps.push(v.post), true)) ||
      (!("prep" in v) && !("post" in v) && typeof v.case === "string")) &&
      (v.case === undefined || !!g.nouns?.cases?.[v.case]))));
  const pronounsOk = record(g.pronouns, 4) && Object.values(g.pronouns).every(pr => !!pr && word(pr.subject) && word(pr.object) &&
    [1, 2, 3].includes(pr.person) && ["sg", "pl"].includes(pr.number) && (pr.gender === undefined || genderOk(pr.gender)) &&
    (pr.agreeNumber === undefined || ["sg", "pl"].includes(pr.agreeNumber)) &&
    [pr.ergative, pr.clitic, pr.oblique].every(x => x === undefined || word(x)) &&
    (pr.phrases === undefined || (record(pr.phrases, 16) && Object.values(pr.phrases).every(x => word(x, 3)))));
  const verbsOk = record(g.verbs, 8) && Object.entries(g.verbs).every(([n, t]) => TABLE_NAMES.has(n) && tableOk(t));
  const irregularOk = record(g.irregular, 512) && Object.values(g.irregular).every(t => record(t, 8) &&
    Object.entries(t).every(([n, keys]) => TABLE_NAMES.has(n) && record(keys, 24) && Object.entries(keys).every(([k, f]) => keyOk(k) && word(f, 2))));
  const copulaOk = !!g.copula && (g.copula.lemma === undefined || word(g.copula.lemma)) && record(g.copula.forms, 8) &&
    Object.entries(g.copula.forms).every(([n, f]) => /^(present|past|future)(\.neg)?$/.test(n) && formsOk(f)) &&
    (g.copula.byKind === undefined || Object.values(g.copula.byKind).every(t => record(t, 8) && Object.entries(t!).every(([n, f]) => /^(present|past|future)(\.neg)?$/.test(n) && formsOk(f))));
  const neg = g.negation;
  const negOk = !!neg && (typeof neg.word === "string" ? word(neg.word) : record(neg.word, 3) && Object.entries(neg.word).every(([k, v]) => TENSES.includes(k as Tense) && word(v))) &&
    ["before-verb", "before-finite", "after-finite", "after-verb", "around"].includes(neg.place) && (neg.after === undefined || word(neg.after)) &&
    (neg.place !== "around" || neg.after !== undefined);
  const q = g.question;
  const questionOk = !!q && ["particle", "intonation"].includes(q.strategy) && (q.particle === undefined || word(q.particle)) &&
    (q.strategy !== "particle" || (q.particle !== undefined && ["start", "end", "after-subject"].includes(q.place ?? ""))) &&
    (q.open === undefined || (typeof q.open === "string" && q.open.length <= 2)) && typeof q.mark === "string" && q.mark.length >= 1 && q.mark.length <= 2;
  const a = g.articles;
  const articlesOk = a === undefined || ([a.indefinite, a.definite, a.partitive].every(f => f === undefined || formsOk(f, 0)) &&
    (a.plural === undefined || Object.entries(a.plural).every(([k, v]) => ["subject", "object", "oblique"].includes(k) && ["bare", "definite", "partitive"].includes(v as string))));
  const pairs = (r: unknown, spaces: number) => r === undefined || (record(r, 32) && Object.entries(r as Record<string, string>).every(([k, v]) => word(k, spaces) && word(v)));
  const n = g.nouns;
  const nounsOk = !!n && tableOk(n.plural) && (n.cases === undefined || (record(n.cases, 8) && Object.values(n.cases).every(tableOk))) &&
    (n.irregular === undefined || (record(n.irregular, 512) && Object.values(n.irregular).every(f => record(f, 16) && Object.values(f).every(x => word(x))))) &&
    (n.pluralGuess === undefined || safePattern(n.pluralGuess)) && (n.caseNames === undefined || typeof n.caseNames === "boolean");
  const gen = g.gender;
  const genderTableOk = !!gen && genderOk(gen.default) && Array.isArray(gen.rules) && gen.rules.length <= 32 &&
    gen.rules.every(r => safePattern(r.when) && genderOk(r.gender)) && (gen.names === undefined || (Array.isArray(gen.names) && gen.names.length <= 32 &&
      gen.names.every(r => safePattern(r.when) && genderOk(r.gender)))) && (gen.words === undefined || (record(gen.words, 512) && Object.entries(gen.words).every(([k, v]) => word(k) && genderOk(v))));
  return word(g.code) && word(g.name) && (SCRIPTS as readonly string[]).includes(g.script) && ["SVO", "SOV", "VSO"].includes(g.order) &&
    (g.spaces === undefined || typeof g.spaces === "boolean") && (g.stop === undefined || (typeof g.stop === "string" && g.stop.length <= 2)) &&
    typeof g.vowels === "string" && g.vowels.length <= 32 && rolesOk && record(g.defaults, 2) && typeof g.defaults.subject === "string" && typeof g.defaults.object === "string" &&
    (g.obliques === undefined || ["before-verb", "after-verb", "before-main"].includes(g.obliques)) && genderTableOk && verbsOk && irregularOk && copulaOk &&
    modalOk(g.modals?.possible) && (g.modals.future === undefined || modalOk(g.modals.future)) && (g.modals.future !== undefined || !!g.verbs.future) &&
    negOk && questionOk && articlesOk && pairs(g.contractions, 1) && pairs(g.elision, 0) && nounsOk &&
    (g.adjective === undefined || tableOk(g.adjective)) && (g.nameObject === undefined || (word(g.nameObject.word) && ["before", "after", "suffix"].includes(g.nameObject.place))) &&
    (g.ergative === undefined || (word(g.ergative.word) && (g.ergative.case === undefined || !!n.cases?.[g.ergative.case]))) &&
    (g.clitics === undefined || (["before-finite", "suffix"].includes(g.clitics.place) && Array.isArray(g.clitics.roles) && g.clitics.roles.length <= 8 && g.clitics.roles.every(r => typeof r === "string"))) &&
    pronounsOk && adps.length <= 32;
}

// ---------------------------------------------------------------------------------------------------------------
// Rules and tables.

const regex = new Map<string, RegExp>();
const fits = (pattern: string | undefined, value: string) => {
  if (!pattern) return true;
  if (value.length > 64) return false;
  let r = regex.get(pattern);
  if (!r) { r = new RegExp(pattern, "u"); regex.set(pattern, r); }
  return r.test(value);
};
function applyRules(rules: readonly Rule[] | undefined, base: string): string | undefined {
  for (const r of rules ?? []) {
    if (r.cut !== undefined && !base.endsWith(r.cut)) continue;
    if (!fits(r.when, base)) continue;
    const cut = r.cut !== undefined ? r.cut.length : r.drop ?? 0;
    if (cut >= base.length && cut > 0) continue;
    return ((r.pre ?? "") + base.slice(0, base.length - cut) + r.add).normalize("NFC");
  }
  return undefined;
}
function tableForm(table: Table | undefined, keys: readonly string[], base: string): string | undefined {
  if (!table) return undefined;
  for (const k of keys) {
    const out = applyRules(table[k], base);
    if (out !== undefined) return out;
  }
  return undefined;
}
function pick(forms: Forms | undefined, keys: readonly string[]): string | undefined {
  if (forms === undefined || typeof forms === "string") return forms;
  for (const k of keys) if (k in forms) return forms[k];
  return undefined;
}

export type Agree = { person: 1 | 2 | 3; number: "sg" | "pl"; gender: Gender; adjNumber: "sg" | "pl" };
export const verbKeys = (a: Agree) => [`${a.person}${a.number}.${a.gender}`, `${a.person}${a.number}`, "other"];
const nounKeys = (number: "sg" | "pl", gender: Gender) => [`${number}.${gender}`, number, gender, "other"];

export function genderOf(pack: Pack2, value: string, name = false): Gender {
  const w = value.toLowerCase();
  const listed = pack.gender.words?.[w];
  if (listed) return listed;
  for (const r of [...(name ? pack.gender.names ?? [] : []), ...pack.gender.rules]) if (fits(r.when, w)) return r.gender;
  return pack.gender.default;
}
export function verbForm(pack: Pack2, lemma: string, table: string, keys: readonly string[]): string | undefined {
  const irregular = pick(pack.irregular[lemma]?.[table], keys);
  return irregular ?? tableForm(pack.verbs[table], keys, lemma);
}
/** The finite form for a tense; with a negative clause, the ".neg" table when the pack has one. */
function finite(pack: Pack2, lemma: string, tense: Tense, negative: boolean, keys: readonly string[]) {
  if (negative && pack.verbs[tense + ".neg"]) {
    const f = verbForm(pack, lemma, tense + ".neg", keys);
    if (f !== undefined) return { text: f, neg: true };
  }
  const f = verbForm(pack, lemma, tense, keys);
  return f === undefined ? undefined : { text: f, neg: false };
}
function modalFinite(pack: Pack2, m: Modal2, tense: Tense, negative: boolean, keys: readonly string[]) {
  if (m.verb) return finite(pack, m.verb, tense, negative, keys);
  if (tense !== "present") return undefined;
  const w = pick(m.word, keys);
  return w ? { text: w, neg: false } : undefined;
}
export function pluralOf2(pack: Pack2, lemma: string, gender = genderOf(pack, lemma)): string {
  const irregular = pack.nouns.irregular?.[lemma]?.plural;
  if (irregular) return irregular;
  return tableForm(pack.nouns.plural, nounKeys("pl", gender), lemma) ?? lemma;
}
function caseForm(pack: Pack2, lemma: string, kase: string, number: "sg" | "pl", gender = genderOf(pack, lemma)): string {
  const irregular = pack.nouns.irregular?.[lemma]?.[kase + "." + number];
  if (irregular) return irregular;
  return tableForm(pack.nouns.cases?.[kase], nounKeys(number, gender), lemma) ?? (number === "pl" ? pluralOf2(pack, lemma, gender) : lemma);
}
function adjForm(pack: Pack2, lemma: string, number: "sg" | "pl", gender: Gender): string {
  return tableForm(pack.adjective, nounKeys(number, gender), lemma) ?? lemma;
}

// ---------------------------------------------------------------------------------------------------------------
// Lemmatizing: undo any rule, then keep the candidate only if applying the rules again gives the same form.

export type Lemma2 = { lemma: string; form: string; agree?: string };
/** Forms that are verb forms (not base, plural, case or adjective forms). */
export const isVerbLabel = (form: string) => form !== "base" && form !== "plural" && form !== "adjective" && !form.startsWith("case.");
const lemmaCache = new WeakMap<Pack2, Map<string, Lemma2[]>>();
const spaces = (s: string | undefined) => s ? s.split(" ").length - 1 : 0;
function undo(r: Rule, token: string): string | undefined {
  const preTail = (r.pre ?? "").split(" ").pop() ?? "";
  const addHead = r.add.split(" ")[0];
  if (!token.startsWith(preTail) || !token.endsWith(addHead)) return undefined;
  const stem = token.slice(preTail.length, token.length - addHead.length);
  if (!stem) return undefined;
  if (r.cut === undefined && r.drop) return undefined;
  return (stem + (r.cut ?? "")).normalize("NFC");
}
const keyNumber = (k: string): "sg" | "pl" | undefined => k.startsWith("pl") ? "pl" : k.startsWith("sg") ? "sg" : undefined;
const keyGender = (k: string): Gender | undefined => { const g = k.split(".").pop(); return g === "m" || g === "f" || g === "n" ? g : undefined; };

export function lemmatize2(pack: Pack2, token: string): readonly Lemma2[] {
  let cache = lemmaCache.get(pack);
  if (!cache) { cache = new Map(); lemmaCache.set(pack, cache); }
  const hit = cache.get(token);
  if (hit) return hit;
  const out: Lemma2[] = [];
  const add = (lemma: string, form: string, agree?: string) => {
    if (!out.some(o => o.lemma === lemma && o.form === form && o.agree === agree)) out.push({ lemma, form, ...(agree ? { agree } : {}) });
  };
  for (const [lemma, tables] of Object.entries(pack.irregular)) for (const [t, keys] of Object.entries(tables)) for (const [k, f] of Object.entries(keys)) {
    if (f === token || f.split(" ")[0] === token) add(lemma, t, k);
  }
  for (const [t, table] of Object.entries(pack.verbs)) for (const [k, rules] of Object.entries(table)) for (const r of rules) {
    const lemma = undo(r, token);
    if (!lemma) continue;
    const again = verbForm(pack, lemma, t, [k]);
    if (again !== undefined && again.split(" ")[spaces(r.pre)] === token) add(lemma, t, k);
  }
  for (const [lemma, forms] of Object.entries(pack.nouns.irregular ?? {})) for (const [label, f] of Object.entries(forms)) {
    if (f !== token || f === lemma) continue;
    if (label === "plural") add(lemma, "plural");
    else { const [c, num] = label.split("."); add(lemma, "case." + c, num); }
  }
  for (const rules of Object.values(pack.nouns.plural)) for (const r of rules) {
    const lemma = undo(r, token);
    if (lemma && lemma !== token && pluralOf2(pack, lemma) === token) add(lemma, "plural");
  }
  for (const [c, table] of Object.entries(pack.nouns.cases ?? {})) for (const [k, rules] of Object.entries(table)) for (const r of rules) {
    const lemma = undo(r, token);
    if (!lemma) continue;
    for (const num of keyNumber(k) ? [keyNumber(k)!] : ["sg", "pl"] as const) {
      if (lemma === token && num === "sg") continue;
      if (caseForm(pack, lemma, c, num) === token) add(lemma, "case." + c, num);
    }
  }
  for (const [k, rules] of Object.entries(pack.adjective ?? {})) for (const r of rules) {
    const lemma = undo(r, token);
    if (!lemma || lemma === token) continue;
    const num = keyNumber(k) ?? "sg", g = keyGender(k) ?? "m";
    if (adjForm(pack, lemma, num, g) === token) add(lemma, "adjective", k);
  }
  add(token, "base");
  if (cache.size >= 8192) cache.clear();
  cache.set(token, out);
  return out;
}

const looksPlural = (pack: Pack2, w: string) => lemmatize2(pack, w).some(o => o.form === "plural" && o.lemma !== w);
/** The singular base of a noun phrase's word. */
function nounBase(pack: Pack2, np: NounPhrase): string {
  if (np.lemma) return np.lemma;
  if (np.kind === "noun" && np.number === "pl") return lemmatize2(pack, np.word).find(o => o.form === "plural")?.lemma ?? np.word;
  return np.word;
}
function agreementOf(pack: Pack2, np?: NounPhrase): Agree {
  if (!np) return { person: 3, number: "sg", gender: pack.gender.default, adjNumber: "sg" };
  const pr = np.kind === "pronoun" && np.pronoun ? pack.pronouns[np.pronoun] : undefined;
  if (pr) return { person: pr.person, number: pr.number, gender: pr.gender ?? "m", adjNumber: pr.agreeNumber ?? pr.number };
  return { person: 3, number: np.number, gender: np.gender ?? genderOf(pack, nounBase(pack, np), np.kind === "name"), adjNumber: np.number };
}
/** A role's adposition; for a role marked by a case alone, "-" and the case name (no word starts with "-"). */
const adpOf = (r: Role2 | undefined) => r && typeof r === "object" ? ("prep" in r ? r.prep : "post" in r ? r.post : "-" + r.case) : undefined;
export const roleAdposition = adpOf;

// ---------------------------------------------------------------------------------------------------------------
// The verb group, shared by generation and reading.

export type Features = { tense: Tense; polarity: "positive" | "negative"; modality: "asserted" | "possible" };
const P_SLOT = "\u0001P", C_SLOT = "\u0001C";
type Built = { words: string[]; main?: string } | { error: string };

function negationWord(pack: Pack2, tense: Tense) {
  const w = pack.negation.word;
  return typeof w === "string" ? w : w[tense] ?? w.present;
}

function buildVerb(pack: Pack2, pred: { lemma: string; kind: "verb" | "adjective" | "noun" }, f: Features, keys: readonly string[],
  complement: string[], clitics: string[]): Built {
  const negative = f.polarity === "negative";
  let before: string[] = [], fin: string[] = [], after: string[] = [], usedNeg = false, main: string | undefined;
  const C = pred.kind === "verb" ? [] : complement;
  if (pred.kind === "verb") {
    const byModal = f.tense === "future" && !pack.verbs.future;
    if (f.modality === "possible" || byModal) {
      const m = f.modality === "possible" ? pack.modals.possible : pack.modals.future;
      if (!m) return { error: "no future" };
      if (f.modality === "possible" && byModal && !m.verb) return { error: "no future with a possible modal" };
      const mf = modalFinite(pack, m, f.modality === "possible" ? f.tense : "present", negative, keys);
      if (!mf) return { error: "no modal form for " + f.tense };
      const mainForm = m.follows === "finite" ? finite(pack, pred.lemma, "present", false, keys)?.text : verbForm(pack, pred.lemma, m.follows, ["other"]);
      if (mainForm === undefined) return { error: "no " + m.follows + " for " + pred.lemma };
      usedNeg = mf.neg;
      main = mainForm.split(" ")[0];
      if (m.place === "before") { fin = mf.text.split(" "); after = mainForm.split(" "); }
      else { before = mainForm.split(" "); fin = mf.text.split(" "); }
    } else {
      const ff = finite(pack, pred.lemma, f.tense, negative, keys);
      if (!ff) return { error: "no " + f.tense + " form for " + pred.lemma };
      fin = ff.text.split(" ");
      usedNeg = ff.neg;
      const negWord = negationWord(pack, f.tense);
      main = fin.find(w => w !== negWord && w !== pack.negation.after) ?? fin[0];
    }
  } else {
    const forms = pack.copula.byKind?.[pred.kind] ?? pack.copula.forms;
    const byModal = f.tense === "future" && forms.future === undefined;
    if (f.modality === "possible" || byModal) {
      const m = f.modality === "possible" ? pack.modals.possible : pack.modals.future;
      if (!m || !pack.copula.lemma) return { error: "no copula verb after a modal" };
      if (f.modality === "possible" && byModal && !m.verb) return { error: "no future with a possible modal" };
      const mf = modalFinite(pack, m, f.modality === "possible" ? f.tense : "present", negative, keys);
      if (!mf) return { error: "no modal form for " + f.tense };
      const cop = m.follows === "finite" ? pick(forms.present, keys) : verbForm(pack, pack.copula.lemma, m.follows, ["other"]);
      if (cop === undefined) return { error: "no copula form after a modal" };
      usedNeg = mf.neg;
      const cw = cop === "" ? [] : cop.split(" ");
      if (m.place === "before") { fin = mf.text.split(" "); after = cw; } else { before = cw; fin = mf.text.split(" "); }
    } else {
      const negForms = negative ? forms[f.tense + ".neg"] : undefined;
      const w = negForms !== undefined ? pick(negForms, keys) : pick(forms[f.tense], keys);
      if (w === undefined) return { error: "no copula for " + f.tense };
      usedNeg = negForms !== undefined;
      fin = w === "" ? [] : w.split(" ");
    }
  }
  let core: string[];
  if (clitics.length && pack.clitics?.place === "suffix" && fin.length) core = [...fin.slice(0, -1), fin[fin.length - 1] + clitics.join("")];
  else core = [...clitics, ...fin];
  const neg = negative && !usedNeg ? negationWord(pack, f.tense) : undefined;
  let verb: string[];
  if (!neg) verb = [...before, ...core, ...after];
  else if (!before.length && !core.length && !after.length) verb = [neg, ...(pack.negation.place === "around" && pack.negation.after ? [pack.negation.after] : [])];
  else switch (pack.negation.place) {
    case "before-verb": verb = [neg, ...before, ...core, ...after]; break;
    case "before-finite": verb = [...before, neg, ...core, ...after]; break;
    case "after-finite": verb = [...before, ...core, neg, ...after]; break;
    case "after-verb": verb = [...before, ...core, ...after, neg]; break;
    default: verb = [...before, neg, ...core, pack.negation.after ?? "", ...after].filter(Boolean);
  }
  if (!C.length) return { words: verb, ...(main ? { main } : {}) };
  /* With no copula word, a negation sits before the complement, or after it for after-* places. */
  if (!fin.length && !before.length && !after.length && neg) {
    const late = pack.negation.place === "after-finite" || pack.negation.place === "after-verb";
    return { words: late ? [...C, ...verb] : [...verb, ...C] };
  }
  return { words: pack.order === "SOV" ? [...C, ...verb] : [...verb, ...C] };
}

// ---------------------------------------------------------------------------------------------------------------
// Generation.

function article(pack: Pack2, kind: "indefinite" | "definite" | "partitive", number: "sg" | "pl", gender: Gender) {
  const w = pick(pack.articles?.[kind], nounKeys(number, gender));
  return w ? [w] : [];
}

export function generate2(pack: Pack2, clause: Clause): { words: string[]; sentence: string } | { error: string } {
  const args = clause.args;
  const subjectRole = Object.keys(args).find(r => pack.roles[r] === "subject");
  const objectRole = Object.keys(args).find(r => pack.roles[r] === "object");
  const others = Object.keys(args).filter(r => r !== subjectRole && r !== objectRole);
  for (const r of others) if (typeof pack.roles[r] !== "object") return { error: "no way to say role " + r };
  if (!subjectRole) return { error: "no subject" };
  for (const np of Object.values(args)) if (np.kind === "pronoun" && (!np.pronoun || !pack.pronouns[np.pronoun])) return { error: "no pronoun " + np.pronoun };
  const subj = args[subjectRole], obj = objectRole ? args[objectRole] : undefined;
  const p = clause.predicate;
  const sAgr = agreementOf(pack, subj);
  const ergative = !!pack.ergative && clause.tense === "past" && !!obj && p.kind === "verb" && clause.modality === "asserted";
  const marked = (np: NounPhrase) => np.kind === "pronoun" || (np.kind === "name" && !!pack.nameObject);
  const vAgr = ergative && obj ? (marked(obj) ? { person: 3, number: "sg", gender: pack.gender.default, adjNumber: "sg" } as Agree : agreementOf(pack, obj)) : sAgr;

  const cliticRoles = new Set(pack.clitics?.roles ?? []);
  const isClitic = (role: string, np: NounPhrase) => np.kind === "pronoun" && !!pack.pronouns[np.pronoun!]?.clitic &&
    (cliticRoles.has(role) || (role === objectRole && cliticRoles.has("object")));
  const clitics = [...others, ...(objectRole ? [objectRole] : [])].filter(r => isClitic(r, args[r])).map(r => pack.pronouns[args[r].pronoun!].clitic!);
  if (clitics.length > 1) return { error: "two clitic pronouns" };

  const noun = (np: NounPhrase, position: "subject" | "object" | "oblique", kase?: string): string[] => {
    if (np.kind === "name") return kase && pack.nouns.caseNames && pack.nouns.cases?.[kase] ? [caseForm(pack, np.word, kase, "sg", np.gender ?? genderOf(pack, np.word, true))] : [np.word];
    const base = nounBase(pack, np);
    const g = np.gender ?? genderOf(pack, base);
    const form = kase && pack.nouns.cases?.[kase] ? caseForm(pack, base, kase, np.number, g) :
      np.number === "pl" ? (np.lemma || base !== np.word ? pluralOf2(pack, base, g) : np.word) : base;
    let art: string[] = [];
    if (pack.articles) {
      if (np.number === "sg" && !np.mass) art = article(pack, "indefinite", "sg", g);
      else {
        const use = pack.articles.plural?.[position] ?? "bare";
        if (use !== "bare") art = article(pack, use, np.number, g);
      }
    }
    return [...art, form];
  };
  const pronoun = (np: NounPhrase) => pack.pronouns[np.pronoun!];

  let subject: string[];
  if (subj.kind === "pronoun") {
    const pr = pronoun(subj);
    subject = ergative ? (pr.ergative ? [pr.ergative] : [pr.subject, pack.ergative!.word]) : [pr.subject];
  } else subject = ergative ? [...noun(subj, "subject", pack.ergative!.case), pack.ergative!.word] : noun(subj, "subject");

  let object: string[] = [];
  if (obj && objectRole && !isClitic(objectRole, obj)) {
    if (obj.kind === "pronoun") object = [pronoun(obj).object];
    else if (obj.kind === "name" && pack.nameObject) {
      const m = pack.nameObject;
      object = m.place === "before" ? [m.word, obj.word] : m.place === "after" ? [obj.word, m.word] : [obj.word + m.word];
    } else object = noun(obj, "object");
  }
  const obliques: string[] = [];
  for (const r of others) {
    const np = args[r];
    if (isClitic(r, np)) continue;
    const spec = pack.roles[r] as { prep?: string; post?: string; case?: string; join?: boolean };
    if (np.kind === "pronoun") {
      const pr = pronoun(np);
      const phrase = pr.phrases?.[r];
      if (phrase) { obliques.push(...phrase.split(" ")); continue; }
      if (!pr.oblique || (!spec.prep && !spec.post)) return { error: "no form of " + np.pronoun + " for role " + r };
      if (spec.prep) obliques.push(...spec.prep.split(" "), pr.oblique);
      else if (spec.join) obliques.push((pr.oblique + spec.post).normalize("NFC"));
      else obliques.push(pr.oblique, ...spec.post!.split(" "));
      continue;
    }
    const words = noun(np, "oblique", spec.case);
    if (spec.prep) obliques.push(...spec.prep.split(" "), ...words);
    else if (spec.post && spec.join) obliques.push(...words.slice(0, -1), (words[words.length - 1] + spec.post).normalize("NFC"));
    else if (spec.post) obliques.push(...words, ...spec.post.split(" "));
    else obliques.push(...words);
  }

  let complement: string[] = [];
  if (p.kind === "adjective") complement = [adjForm(pack, p.lemma, sAgr.adjNumber, sAgr.gender)];
  else if (p.kind === "noun") {
    const g = genderOf(pack, p.lemma);
    complement = sAgr.number === "pl" ? [pluralOf2(pack, p.lemma)] : [...(pack.articles?.predicate !== false ? article(pack, "indefinite", "sg", g) : []), p.lemma];
  }
  const f: Features = { tense: clause.tense, polarity: clause.polarity, modality: clause.modality };
  const built = buildVerb(pack, p, f, verbKeys(vAgr), complement, clitics);
  if ("error" in built) return built;
  let V = built.words;
  const place = pack.obliques ?? (pack.order === "SOV" ? "before-verb" : "after-verb");
  const before = place !== "after-verb";
  if (place === "before-main" && built.main && V.indexOf(built.main) > 0) {
    const at = V.indexOf(built.main);
    V = [...V.slice(0, at), ...obliques.splice(0), ...V.slice(at)];
  }
  let words: string[];
  if (pack.order === "SOV") words = [...subject, ...obliques, ...object, ...V];
  else if (pack.order === "VSO") words = before ? [...obliques, ...V, ...subject, ...object] : [...V, ...subject, ...object, ...obliques];
  else words = before ? [...subject, ...obliques, ...V, ...object] : [...subject, ...V, ...object, ...obliques];
  const q = pack.question;
  if (clause.act === "ask" && q.strategy === "particle" && q.particle) {
    if (q.place === "start") words = [q.particle, ...words];
    else if (q.place === "end") words = [...words, q.particle];
    else {
      const at = words.indexOf(subject[subject.length - 1]) + 1;
      words = [...words.slice(0, at), q.particle, ...words.slice(at)];
    }
  }
  words = contract(pack, words);
  const joined = words.join(pack.spaces === false ? "" : " ");
  const capital = joined.charAt(0).toLocaleUpperCase() + joined.slice(1);
  const sentence = clause.act === "ask" ? (q.open ?? "") + capital + q.mark : capital + (pack.stop ?? ".");
  return { words, sentence };
}

function contract(pack: Pack2, input: string[]): string[] {
  const words = [...input];
  if (pack.contractions) for (let i = 0; i + 1 < words.length; i++) {
    const joined = pack.contractions[words[i] + " " + words[i + 1]];
    if (joined) words.splice(i, 2, joined);
  }
  if (pack.elision) for (let i = 0; i + 1 < words.length; i++) {
    const short = pack.elision[words[i]];
    if (short && pack.vowels.includes(words[i + 1].charAt(0).toLowerCase())) words.splice(i, 2, short + words[i + 1]);
  }
  return words;
}

// ---------------------------------------------------------------------------------------------------------------
// Closed-class words and the reader's lexicon.

type PronounUse = "subject" | "object" | "ergative" | "oblique" | "clitic";
type Lex = {
  closed: Set<string>;
  pronouns: Map<string, { concept: string; uses: Set<PronounUse> }>;
  phrases: { words: string[]; concept: string; role: string }[];
  preps: { words: string[]; adp: string }[];
  posts: { words: string[]; adp: string; erg?: boolean }[];
  articles: Map<string, "indefinite" | "definite" | "partitive">;
  clitics: Map<string, string>;
  reserved: Set<string>;
  copula: { words: string[]; f: Features; agrees: Agree[]; zero: boolean }[];
  /** Endings written on the noun that mark it: joined postpositions and a suffix name marker, longest first. */
  suffixes: string[];
  /** Roles marked by a noun case alone, with their adposition label. */
  caseRoles: { kase: string; adp: string }[];
  /** The closed-class words, longest first, for splitting text written without spaces. */
  byLength: string[];
};
const lexCache = new WeakMap<Pack2, Lex>();

function agreements(pack: Pack2): Agree[] {
  const genders = new Set<Gender>(["m", "f", pack.gender.default, ...pack.gender.rules.map(r => r.gender)]);
  const out: Agree[] = [];
  for (const person of [1, 2, 3] as const) for (const number of ["sg", "pl"] as const) for (const gender of genders) out.push({ person, number, gender, adjNumber: number });
  return out;
}
const FEATURES: Features[] = TENSES.flatMap(tense => (["positive", "negative"] as const).flatMap(polarity =>
  (["asserted", "possible"] as const).map(modality => ({ tense, polarity, modality }))));

function lexicon(pack: Pack2): Lex {
  const ready = lexCache.get(pack);
  if (ready) return ready;
  const closed = new Set<string>();
  const words = (s: string | undefined) => { for (const w of (s ?? "").split(" ")) if (w) closed.add(w); };
  const forms = (f: Forms | undefined) => { if (typeof f === "string") words(f); else if (f) for (const v of Object.values(f)) words(v); };
  for (const f of Object.values(pack.copula.forms)) forms(f);
  for (const t of Object.values(pack.copula.byKind ?? {})) for (const f of Object.values(t ?? {})) forms(f);
  const agrees = agreements(pack);
  const reserved = new Set<string>();
  if (pack.copula.lemma) reserved.add(pack.copula.lemma);
  for (const m of [pack.modals.possible, pack.modals.future]) {
    if (!m) continue;
    forms(m.word);
    if (m.verb) {
      reserved.add(m.verb);
      for (const t of Object.keys(pack.verbs)) for (const a of agrees) words(verbForm(pack, m.verb, t, verbKeys(a)));
    }
  }
  for (const table of Object.values(pack.verbs)) for (const rules of Object.values(table)) for (const r of rules) {
    for (const w of (r.pre ?? "").split(" ").slice(0, -1)) words(w);
    for (const w of r.add.split(" ").slice(1)) words(w);
  }
  const neg = pack.negation.word;
  if (typeof neg === "string") words(neg); else for (const v of Object.values(neg)) words(v);
  words(pack.negation.after);
  words(pack.question.particle);
  const articles = new Map<string, "indefinite" | "definite" | "partitive">();
  for (const kind of ["indefinite", "definite", "partitive"] as const) {
    const f = pack.articles?.[kind];
    for (const w of typeof f === "string" ? [f] : Object.values(f ?? {})) if (w) { articles.set(w, kind); closed.add(w); }
  }
  for (const [pair, joined] of Object.entries(pack.contractions ?? {})) { words(pair); words(joined); }
  for (const [full, short] of Object.entries(pack.elision ?? {})) { words(full); words(short); }
  const pronouns = new Map<string, { concept: string; uses: Set<PronounUse> }>();
  const phrases: Lex["phrases"] = [];
  const clitics = new Map<string, string>();
  for (const [concept, pr] of Object.entries(pack.pronouns)) {
    const put = (w: string | undefined, use: PronounUse) => {
      if (!w) return;
      closed.add(w);
      const e = pronouns.get(w) ?? { concept, uses: new Set<PronounUse>() };
      e.uses.add(use);
      pronouns.set(w, e);
    };
    put(pr.subject, "subject"); put(pr.object, "object"); put(pr.ergative, "ergative"); put(pr.oblique, "oblique");
    if (pr.clitic) { clitics.set(pr.clitic, concept); closed.add(pr.clitic); }
    for (const [role, ph] of Object.entries(pr.phrases ?? {})) { words(ph); phrases.push({ words: ph.split(" "), concept, role }); }
  }
  const preps: Lex["preps"] = [], posts: Lex["posts"] = [], suffixes = new Set<string>(), caseRoles: Lex["caseRoles"] = [];
  for (const r of Object.values(pack.roles)) if (typeof r === "object") {
    if ("prep" in r) preps.push({ words: r.prep.split(" "), adp: r.prep });
    else if ("post" in r) { if (r.join) suffixes.add(r.post); else posts.push({ words: r.post.split(" "), adp: r.post }); }
    else { caseRoles.push({ kase: r.case, adp: adpOf(r)! }); continue; }
    words(adpOf(r));
  }
  if (pack.nameObject) {
    words(pack.nameObject.word);
    if (pack.nameObject.place === "before") preps.push({ words: [pack.nameObject.word], adp: pack.nameObject.word });
    if (pack.nameObject.place === "after") posts.push({ words: [pack.nameObject.word], adp: pack.nameObject.word });
    if (pack.nameObject.place === "suffix") suffixes.add(pack.nameObject.word);
  }
  if (pack.ergative) { words(pack.ergative.word); posts.push({ words: pack.ergative.word.split(" "), adp: pack.ergative.word, erg: true }); }
  const longest = <T extends { words: string[] }>(a: T, b: T) => b.words.length - a.words.length;
  phrases.sort(longest); preps.sort(longest); posts.sort(longest);
  closed.delete("");
  const lex: Lex = { closed, pronouns, phrases, preps, posts, articles, clitics, reserved, copula: [],
    suffixes: [...suffixes].sort((a, b) => b.length - a.length), caseRoles, byLength: [...closed].sort((a, b) => b.length - a.length) };
  /* Copula patterns do not depend on a learned word, so they are made once. */
  const seen = new Map<string, Lex["copula"][number]>();
  for (const kind of ["adjective", "noun"] as const) for (const f of FEATURES) for (const a of agrees) {
    const b = buildVerb(pack, { lemma: "", kind }, f, verbKeys(a), [P_SLOT], []);
    if ("error" in b) continue;
    const k = b.words.join(" ") + "|" + JSON.stringify(f);
    const have = seen.get(k);
    const negs = new Set([negationWord(pack, f.tense), pack.negation.after]);
    if (have) have.agrees.push(a); else seen.set(k, { words: b.words, f, agrees: [a], zero: b.words.every(w => w === P_SLOT || negs.has(w)) });
  }
  lex.copula = [...seen.values()];
  lexCache.set(pack, lex);
  return lex;
}

/** Every closed-class word of a pack, for the learner to leave out of word alignment. */
export function closedWords2(pack: Pack2): Set<string> { return lexicon(pack).closed; }
/** The pronoun concept a word stands for under a pack, in any of its forms. */
export function pronounOf2(pack: Pack2, w: string): string | undefined { return lexicon(pack).pronouns.get(w)?.concept ?? lexicon(pack).clitics.get(w); }
/** Whether a text is written in the pack's script (its most common script). */
export function inScript(pack: Pack2, value: string): boolean { return detectScripts(value)[0]?.script === pack.script; }

// ---------------------------------------------------------------------------------------------------------------
// Reading.

const verbPatterns = new WeakMap<Pack2, Map<string, { words: string[]; main?: string; f: Features; agrees: Agree[] }[]>>();
function patternsFor(pack: Pack2, lemma: string) {
  let cache = verbPatterns.get(pack);
  if (!cache) { cache = new Map(); verbPatterns.set(pack, cache); }
  const hit = cache.get(lemma);
  if (hit) return hit;
  const seen = new Map<string, { words: string[]; main?: string; f: Features; agrees: Agree[] }>();
  const slot = pack.clitics?.place === "before-finite" ? [C_SLOT] : [];
  for (const f of FEATURES) for (const a of agreements(pack)) {
    const b = buildVerb(pack, { lemma, kind: "verb" }, f, verbKeys(a), [], slot);
    if ("error" in b) continue;
    const k = b.words.join(" ") + "|" + JSON.stringify(f);
    const have = seen.get(k);
    if (have) have.agrees.push(a); else seen.set(k, { words: b.words, ...(b.main ? { main: b.main } : {}), f, agrees: [a] });
  }
  const out = [...seen.values()];
  if (cache.size >= 2048) cache.clear();
  cache.set(lemma, out);
  return out;
}

type Pred = { word: string; article?: "indefinite" | "definite" | "partitive" };
type Hit = { start: number; end: number; clitics: string[]; pred?: Pred; main?: number; gap?: [number, number] };
/** Every way a pattern matches the tokens from `start`: clitic slots take up to two clitics, the predicate slot an
 *  optional article and one content word, and with suffix clitics a word may end in a clitic. With obliques before
 *  the main verb, words that start with a preposition may stand just before it (`gap`). */
function matchAt(pack: Pack2, lex: Lex, pattern: string[], toks: string[], start: number, main?: string): Hit[] {
  const out: Hit[] = [];
  let gap: [number, number] | undefined;
  const walk = (pi: number, ti: number, clitics: string[], pred: Pred | undefined, mainAt: number | undefined) => {
    if (out.length > 16) return;
    if (pi === pattern.length) { out.push({ start, end: ti, clitics, ...(pred ? { pred } : {}), ...(mainAt !== undefined ? { main: mainAt } : {}), ...(gap ? { gap } : {}) }); return; }
    const p = pattern[pi];
    if (p === C_SLOT) {
      walk(pi + 1, ti, clitics, pred, mainAt);
      if (ti < toks.length && lex.clitics.has(toks[ti])) {
        walk(pi + 1, ti + 1, [...clitics, toks[ti]], pred, mainAt);
        if (ti + 1 < toks.length && lex.clitics.has(toks[ti + 1])) walk(pi + 1, ti + 2, [...clitics, toks[ti], toks[ti + 1]], pred, mainAt);
      }
      return;
    }
    if (p === P_SLOT) {
      const art = lex.articles.get(toks[ti]);
      if (art && ti + 1 < toks.length && !lex.closed.has(toks[ti + 1])) walk(pi + 1, ti + 2, clitics, { word: toks[ti + 1], article: art }, mainAt);
      if (ti < toks.length && !lex.closed.has(toks[ti])) walk(pi + 1, ti + 1, clitics, { word: toks[ti] }, mainAt);
      return;
    }
    if (ti >= toks.length) return;
    const t = toks[ti];
    const isMain = main !== undefined && p === main && mainAt === undefined;
    if (isMain && pi > 0 && !gap && pack.obliques === "before-main" && lex.preps.some(x => x.words[0] === t)) {
      for (let g = ti + 1; g < toks.length; g++) if (toks[g] === p) { gap = [ti, g]; walk(pi + 1, g + 1, clitics, pred, g); gap = undefined; }
    }
    if (t === p) { walk(pi + 1, ti + 1, clitics, pred, isMain ? ti : mainAt); return; }
    if (pack.clitics?.place === "suffix" && t.startsWith(p)) {
      const rest = t.slice(p.length);
      if (lex.clitics.has(rest)) walk(pi + 1, ti + 1, [...clitics, rest], pred, isMain ? ti : mainAt);
    }
  };
  walk(0, start, [], undefined, undefined);
  return out;
}

type Chunk =
  | { t: "np"; word: string; article?: "indefinite" | "definite" | "partitive"; adp?: string; erg?: boolean; zone: string; size: number;
      /** The adposition label of a role marked by a case alone, when the word may be that case form. */
      alt?: string }
  | { t: "pron"; word: string; concept: string; uses: Set<PronounUse>; adp?: string; zone: string; size: number }
  | { t: "phrase"; word: string; concept: string; role: string; zone: string; size: number };

function chunks(pack: Pack2, lex: Lex, toks: string[], zone: string): { list: Chunk[]; leftover: string[] } {
  const list: Chunk[] = [], leftover: string[] = [];
  const at = (i: number, w: string[]) => w.every((x, j) => toks[i + j] === x);
  let i = 0;
  while (i < toks.length) {
    const ph = lex.phrases.find(p => at(i, p.words));
    if (ph) { list.push({ t: "phrase", word: ph.words.join(" "), concept: ph.concept, role: ph.role, zone, size: ph.words.length }); i += ph.words.length; continue; }
    const pr = lex.preps.find(p => at(i, p.words));
    if (pr) {
      const j = i + pr.words.length;
      const pron = lex.pronouns.get(toks[j]);
      if (pron && j < toks.length) { list.push({ t: "pron", word: toks[j], concept: pron.concept, uses: pron.uses, adp: pr.adp, zone, size: j + 1 - i }); i = j + 1; continue; }
      const art = lex.articles.get(toks[j]);
      const k = art ? j + 1 : j;
      if (k < toks.length && !lex.closed.has(toks[k])) {
        list.push({ t: "np", word: toks[k], ...(art ? { article: art } : {}), adp: pr.adp, zone, size: k + 1 - i });
        i = k + 1; continue;
      }
      leftover.push(toks[i]); i++; continue;
    }
    const pron = lex.pronouns.get(toks[i]);
    /* A pronoun followed by the ergative word written apart (Urdu میں نے) is the ergative subject. */
    const erg = pron ? lex.posts.find(p => p.erg && at(i + 1, p.words)) : undefined;
    if (pron && erg) { list.push({ t: "pron", word: toks[i], concept: pron.concept, uses: new Set<PronounUse>(["ergative"]), zone, size: 1 + erg.words.length }); i += 1 + erg.words.length; continue; }
    if (pron) { list.push({ t: "pron", word: toks[i], concept: pron.concept, uses: pron.uses, zone, size: 1 }); i++; continue; }
    const art = lex.articles.get(toks[i]);
    const k = art ? i + 1 : i;
    if (k < toks.length && !lex.closed.has(toks[k])) {
      let w = toks[k], adp: string | undefined, erg = false, j = k + 1, alt: string | undefined;
      const post = lex.posts.find(p => at(j, p.words));
      const suffix = post ? undefined : lex.suffixes.find(s => w.endsWith(s) && w.length > s.length);
      if (post) { adp = post.adp; erg = !!post.erg; j += post.words.length; }
      else if (suffix) { w = w.slice(0, -suffix.length); adp = suffix; }
      else if (lex.caseRoles.length) {
        const forms = lemmatize2(pack, w).filter(o => o.lemma !== w && o.form.startsWith("case."));
        alt = lex.caseRoles.find(c => forms.some(o => o.form === "case." + c.kase))?.adp;
      }
      list.push({ t: "np", word: w, ...(art ? { article: art } : {}), ...(adp ? { adp } : {}), ...(erg ? { erg } : {}), ...(alt ? { alt } : {}), zone, size: j - i });
      i = j; continue;
    }
    leftover.push(toks[i]); i++;
  }
  return { list, leftover };
}

/** Split elided words ("l'eau" → "le eau") and undo contractions ("al" → "a el"). */
function expand(pack: Pack2, keys: string[]): string[] {
  const back = new Map(Object.entries(pack.contractions ?? {}).map(([pair, joined]) => [joined, pair.split(" ")]));
  const out: string[] = [];
  for (const raw of keys) {
    const k = raw.replace(/’/g, "'");
    const el = Object.entries(pack.elision ?? {}).find(([, short]) => short.endsWith("'") && k.startsWith(short) && k.length > short.length);
    if (el) { out.push(el[0], k.slice(el[1].length)); continue; }
    const pair = back.get(k);
    if (pair) out.push(...pair); else out.push(k);
  }
  return out;
}

type Shaped = { shape: ClauseShape; cost: number; rank: number };

const bits = (n: number) => n.toString(2).replace(/0/g, "").length;

export function readClause2(pack: Pack2, keys: string[], questionMark: boolean): ClauseShape | undefined {
  const lex = lexicon(pack);
  const toks = expand(pack, keys);
  if (pack.spaces !== false) return readTokens(pack, lex, toks, questionMark)?.shape;
  /* Text written without spaces comes from a word segmenter, which may join a closed-class word to its neighbour
     (我没, 吃了, 在家) or keep it apart. Each such token is read whole and with its closed-class words split off. The
     reading with the fewest words left over wins, then the one that splits more. */
  const split = toks.map(t => peel(lex, t));
  const open = split.flatMap((parts, i) => parts.length > 1 ? [i] : []);
  const each = open.length <= 6;
  let best: (Shaped & { lemma: number; n: number }) | undefined;
  for (let mask = 0; mask < (each ? 1 << open.length : 2); mask++) {
    const on = (i: number) => each ? ((mask >> open.indexOf(i)) & 1) === 1 : mask === 1;
    const variant = split.flatMap((parts, i) => parts.length > 1 && on(i) ? parts : [toks[i]]);
    const read = readTokens(pack, lex, variant, questionMark);
    const n = each ? bits(mask) : mask * open.length;
    if (read && (!best || read.cost < best.cost || (read.cost === best.cost && (n > best.n || (n === best.n && (read.rank > best.rank ||
      (read.rank === best.rank && read.lemma < best.lemma))))))) best = { ...read, n };
  }
  return best?.shape;
}

/** A token with the closed-class words at its start and end split off (我没 → 我 没, 吃了 → 吃 了). */
function peel(lex: Lex, token: string): string[] {
  const head: string[] = [], tail: string[] = [];
  let rest = token;
  const step = (front: boolean) => {
    if (lex.closed.has(rest)) return false;
    const w = lex.byLength.find(c => c.length < rest.length && (front ? rest.startsWith(c) : rest.endsWith(c)));
    if (!w) return false;
    if (front) { head.push(w); rest = rest.slice(w.length); } else { tail.unshift(w); rest = rest.slice(0, rest.length - w.length); }
    return true;
  };
  let n = 0;
  while (n < 8 && step(true)) n++;
  while (n < 16 && step(false)) n++;
  return [...head, rest, ...tail];
}

function readTokens(pack: Pack2, lex: Lex, input: string[], questionMark: boolean): (Shaped & { lemma: number }) | undefined {
  let toks = input;
  let act: "state" | "ask" = questionMark ? "ask" : "state";
  const q = pack.question;
  if (q.strategy === "particle" && q.particle) {
    const at = q.place === "start" ? (toks[0] === q.particle ? 0 : -1) : q.place === "end" ? (toks[toks.length - 1] === q.particle ? toks.length - 1 : -1) : toks.indexOf(q.particle);
    if (at >= 0) { toks = [...toks.slice(0, at), ...toks.slice(at + 1)]; act = "ask"; }
  }
  if (!toks.length || toks.length > 40) return undefined;
  const hits: { hit: Hit; f: Features; agrees: Agree[]; verbal: boolean; zero: boolean; lemma: string }[] = [];
  const lemmas = new Set<string>();
  for (const t of toks) {
    /* A closed-class word may still be an irregular verb form (Urdu کیا: the question word, and the past of کرنا). */
    const closed = lex.closed.has(t);
    for (const c of lemmatize2(pack, t)) {
      if (!isVerbLabel(c.form) || lex.reserved.has(c.lemma)) continue;
      if (!closed || (c.lemma !== t && pack.irregular[c.lemma]?.[c.form] !== undefined)) lemmas.add(c.lemma);
    }
    if (lemmas.size > 24) break;
  }
  for (const lemma of lemmas) for (const pat of patternsFor(pack, lemma)) for (let s = 0; s < toks.length; s++) {
    for (const hit of matchAt(pack, lex, pat.words, toks, s, pat.main)) if (hit.main !== undefined) hits.push({ hit, f: pat.f, agrees: pat.agrees, verbal: true, zero: false, lemma });
  }
  for (const pat of lex.copula) for (let s = 0; s < toks.length; s++) {
    for (const hit of matchAt(pack, lex, pat.words, toks, s)) if (hit.pred) hits.push({ hit, f: pat.f, agrees: pat.agrees, verbal: false, zero: pat.zero, lemma: "" });
  }
  /* The best reading leaves the fewest words over; then a verb beats a copula, and a copula beats none; then the
     shorter lemma wins, because its ending explains more of the word (खाएगी: खाना + एगी, not खाएगना + ी). */
  let best: (Shaped & { lemma: number }) | undefined;
  for (const h of hits) {
    const read = analyse(pack, lex, toks, h, act);
    if (!read) continue;
    const lemma = h.lemma.length;
    if (!best || read.cost < best.cost || (read.cost === best.cost && (read.rank > best.rank || (read.rank === best.rank && lemma < best.lemma)))) best = { ...read, lemma };
  }
  return best;
}

type Found = { hit: Hit; f: Features; agrees: Agree[]; verbal: boolean; zero: boolean };
function analyse(pack: Pack2, lex: Lex, toks: string[], h: Found, act: "state" | "ask"): Shaped | undefined {
  const { hit } = h;
  const left = chunks(pack, lex, toks.slice(0, hit.start), "before");
  const mid = hit.gap ? chunks(pack, lex, toks.slice(hit.gap[0], hit.gap[1]), "before") : { list: [], leftover: [] };
  const right = chunks(pack, lex, toks.slice(hit.end), "after");
  const leftover = [...left.leftover, ...mid.leftover, ...right.leftover];
  const all = [...left.list, ...mid.list, ...right.list];
  /* A word that may be the case form of a role marked by a case alone (Bengali ঘরে, locative of ঘর) is read both
     bare and in that role, except the first word, which may be the subject (VSO aside). The reading with the fewest
     words left over wins, then the one with more such roles. */
  const alts = all.filter((c, i) => c.t === "np" && !!c.alt && (i > 0 || pack.order === "VSO")).slice(0, 4);
  let best: (Shaped & { n: number }) | undefined;
  for (let mask = 0; mask < 1 << alts.length; mask++) {
    const list = all.map(c => { const i = alts.indexOf(c); return i >= 0 && ((mask >> i) & 1) && c.t === "np" ? { ...c, adp: c.alt } : c; });
    const read = assign(pack, lex, toks, h, act, list, [...leftover]);
    const n = bits(mask);
    if (read && (!best || read.cost < best.cost || (read.cost === best.cost && n > best.n))) best = { ...read, n };
  }
  return best && { shape: best.shape, cost: best.cost, rank: best.rank };
}

function assign(pack: Pack2, lex: Lex, toks: string[], h: Found, act: "state" | "ask", all: Chunk[], leftover: string[]): Shaped | undefined {
  const { hit } = h;
  const subjectZone = pack.order === "VSO" ? "after" : "before";
  const objectZone = pack.order === "SVO" || pack.order === "VSO" ? "after" : "before";
  const obliqueBefore = (pack.obliques ?? (pack.order === "SOV" ? "before-verb" : "after-verb")) !== "after-verb";
  const obliqueZone = pack.order === "SOV" ? "before" : pack.order === "VSO" ? "after" : obliqueBefore ? "before" : "after";
  const used = new Set<Chunk>();
  const take = (c: Chunk | undefined) => { if (c) used.add(c); return c; };
  const free = (c: Chunk) => !used.has(c);
  const subject = take(all.find(c => free(c) && ((c.t === "np" && c.erg) || (c.t === "pron" && !c.adp && c.uses.has("ergative") && !c.uses.has("subject"))))) ??
    take(all.find(c => free(c) && c.t === "pron" && !c.adp && c.uses.has("subject") && c.zone === subjectZone)) ??
    take(all.find(c => free(c) && c.t === "np" && !c.adp && c.zone === subjectZone));
  const ergative = !!subject && ((subject.t === "np" && !!subject.erg) || (subject.t === "pron" && subject.uses.has("ergative") && !subject.uses.has("subject")));
  let object: Chunk | { t: "clitic"; word: string; concept: string } | undefined =
    take(all.find(c => free(c) && c.t === "pron" && !c.adp && c.uses.has("object") && c.zone === objectZone)) ??
    take(all.find(c => free(c) && c.t === "np" && !c.adp && c.zone === objectZone));
  /* A one-word phrase that is also the object form (Hindi मुझे) is the object when there is no other. */
  if (!object) object = take(all.find(c => free(c) && c.t === "phrase" && !!lex.pronouns.get(c.word)?.uses.has("object") && c.zone === objectZone));
  const marker = pack.nameObject?.word;
  if (!object && marker) object = take(all.find(c => free(c) && (c.t === "np" || c.t === "pron") && c.adp === marker && c.zone === objectZone));
  const shape: ClauseShape = { obliques: [], polarity: h.f.polarity, modality: h.f.modality, act, tense: h.f.tense, leftover };
  const roleAdp = (role: string) => adpOf(pack.roles[role]);
  const cliticRoles = (pack.clitics?.roles ?? []).filter(r => r !== "object" && pack.roles[r] !== "object");
  const clitics = [...hit.clitics];
  if (!object && clitics.length) { const w = clitics.pop()!; object = { t: "clitic", word: w, concept: lex.clitics.get(w)! }; }
  for (const w of clitics) {
    const role = cliticRoles.find(r => !shape.obliques.some(o => o.prep === roleAdp(r)));
    if (!role) { leftover.push(w); continue; }
    shape.obliques.push({ prep: roleAdp(role)!, word: w, pronoun: lex.clitics.get(w)! });
  }
  const articleOf = (c: Extract<Chunk, { t: "np" }>, position: "subject" | "object" | "oblique") => {
    if (!c.article) return { article: false };
    if (c.article === "indefinite") return { article: true };
    if (c.article === (pack.articles?.plural?.[position] ?? "bare")) return looksPlural(pack, c.word) ? { article: false } : { article: false, mass: true };
    return { article: true };
  };
  for (const c of all) {
    if (!free(c)) continue;
    if (c.t === "phrase") {
      const adp = roleAdp(c.role);
      if (adp) { used.add(c); shape.obliques.push({ prep: adp, word: pack.pronouns[c.concept].subject, pronoun: c.concept }); continue; }
    }
    if ((c.t === "np" || c.t === "pron") && c.adp && !(c.t === "np" && c.erg) && c.zone === obliqueZone) {
      used.add(c);
      if (c.t === "pron") shape.obliques.push({ prep: c.adp, word: c.word, pronoun: c.concept });
      else shape.obliques.push({ prep: c.adp, word: c.word, ...articleOf(c, "oblique") });
    }
  }
  for (const c of all) if (free(c)) leftover.push(...c.word.split(" "));
  if (!subject) return undefined;
  shape.subject = subject.t === "np" ? { word: subject.word, ...articleOf(subject, "subject") } : { word: subject.word, article: false, pronoun: subject.concept };
  if (object) shape.object = object.t === "np" ? { word: object.word, ...articleOf(object, "object") } : { word: object.word, article: false, pronoun: object.concept };
  if (h.verbal) shape.predicate = { word: toks[hit.main!], kind: "verb", article: false };
  else shape.predicate = { word: hit.pred!.word, kind: "adjective-or-noun", article: hit.pred!.article === "indefinite" };
  /* Agreement: the verb agrees with the subject, or in the ergative past with the object. */
  if (ergative && !(h.verbal && h.f.tense === "past" && h.f.modality === "asserted" && object)) return undefined;
  const controller = ergative ? object : subject;
  const options = (c: typeof object): { person: number; number: string }[] => {
    if (!c || c.t === "clitic" || c.t === "phrase" || (c.t !== "pron" && c.adp && !c.erg) || (c.t === "pron" && ergative && c !== subject)) return [{ person: 3, number: "sg" }];
    if (c.t === "pron") { const pr = pack.pronouns[c.concept]; return [{ person: pr.person, number: pr.number }]; }
    return looksPlural(pack, c.word) || (pack.nouns.pluralGuess && fits(pack.nouns.pluralGuess, c.word)) ? [{ person: 3, number: "sg" }, { person: 3, number: "pl" }] : [{ person: 3, number: "sg" }];
  };
  const opts = options(controller);
  const allowed = h.agrees.filter(a => opts.some(o => a.person === o.person && a.number === o.number));
  if (!allowed.length) return undefined;
  if (h.verbal && controller && controller.t === "np" && (!controller.adp || controller.erg)) {
    shape.agreement = { with: ergative ? "object" : "subject", genders: [...new Set(allowed.map(a => a.gender))].sort() };
  }
  const cost = leftover.length;
  const rank = h.verbal ? 2 : h.zero ? 0 : 1;
  return { shape, cost, rank };
}
