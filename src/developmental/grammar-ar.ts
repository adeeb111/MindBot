// Modern Standard Arabic grammar pack (engine 2). Data only; see docs/GRAMMAR-PACKS.md for the format.
// Text is unvocalised. A verb's lemma is its third person singular masculine past (كتب). Only أنا, أنت (masculine),
// third person singular and third person plural forms are given.
//
// Limits:
// - Word order is SVO (محمد يكتب الرسالة). Verb-initial VSO (يكتب محمد الرسالة) is also standard but is not made,
//   and it is not read.
// - Regular forms are made only for sound three-letter Form I verbs, by prefixes and suffixes on the past stem
//   (كتب → يكتب, كتبت, كتبوا). Hollow, defective and other weak verbs are listed (قال, كان, نام, زار, رأى, مشى; أكل
//   and أخذ for آكل, آخذ). Derived forms (ساعد, اشترى) and four-letter verbs are not made.
// - Common nouns are written and learned with the definite prefix ال (الكتاب); the pack neither adds nor removes it.
//   Names never take it. A noun or adjective predicate is indefinite (محمد طالب). Indefinite arguments and case
//   endings on argument nouns are not modelled.
// - After a copula word or a modal (كان, ليس, لم يكن, سيكون, قد يكون) the predicate takes the accusative (سعيدا,
//   طلابا, سعيدين). Sound masculine plural nouns, whose ending changes with case, are not modelled: plurals are the
//   sound feminine ات (ة → ات) or one of the listed broken plurals.
// - Plural subjects take third person plural verbs, masculine or feminine by the noun. The rule that non-human
//   plurals take feminine singular agreement is not modelled. The dual is not modelled.
// - Negation: present لا, past ما + past (لم + jussive is also standard and is not made), future لن + subjunctive.
//   A negative question is made with هل (هل لا يكتب), which careful usage avoids (ألا يكتب).
// - Possible is قد + present, in the present only. Gender of nouns: ة is feminine, with a list of exceptions.
// - Object pronouns are suffixes on the verb (يعرفني, يعرفك), with the spelling changes وا → و and ى → ا before them.
import type { Pack2, Rule, Table } from "./grammar-engine.ts";

/** A sound three-letter root: no alif, tā' marbūṭa, alif maqṣūra, و or ي. */
const V3 = "^[^ـةىاوي][^ـةىاوي][^ـةىاوي]$";
const keys6 = ["1sg", "2sg", "3sg", "3sg.f", "3pl", "3pl.f"] as const;
/** A table from six prefixes and six suffixes, in the order of `keys6`. */
const table = (pre: readonly string[], add: readonly string[]): Table =>
  Object.fromEntries(keys6.map((k, i) => [k, [{ when: V3, add: add[i], ...(pre[i] ? { pre: pre[i] } : {}) } satisfies Rule]]));
const PRE = ["أ", "ت", "ي", "ت", "ي", "ي"];
const withWord = (w: string) => PRE.map(p => w + " " + p);
const PRESENT_END = ["", "", "", "", "ون", "ن"];
const SUBJUNCTIVE_END = ["", "", "", "", "وا", "ن"];
const PAST_END = ["ت", "ت", "", "ت", "وا", "ن"];

const six = (a: string, b: string, c: string, d: string, e: string, f: string) => ({ "1sg": a, "2sg": b, "3sg": c, "3sg.f": d, "3pl": e, "3pl.f": f });
type Six = ReturnType<typeof six>;
const prefix = (w: string, forms: Partial<Six>) => Object.fromEntries(Object.entries(forms).map(([k, v]) => [k, w + " " + v]));
/** A weak verb from its present and past forms and its third person plural subjunctive. */
const weak = (present: Six, past: Six, subjunctive3pl: string) => ({
  present, "present.neg": prefix("لا", present), past, "past.neg": prefix("ما", past), future: prefix("سوف", present),
  "future.neg": { ...prefix("لن", present), "3pl": "لن " + subjunctive3pl }
});
/** A verb whose first person present is written with madda (آكل). */
const madda = (first: string) => ({ present: { "1sg": first }, "present.neg": { "1sg": "لا " + first }, future: { "1sg": "سوف " + first }, "future.neg": { "1sg": "لن " + first } });

const IRREGULAR: Pack2["irregular"] = {
  كان: weak(six("أكون", "تكون", "يكون", "تكون", "يكونون", "يكن"), six("كنت", "كنت", "كان", "كانت", "كانوا", "كن"), "يكونوا"),
  قال: weak(six("أقول", "تقول", "يقول", "تقول", "يقولون", "يقلن"), six("قلت", "قلت", "قال", "قالت", "قالوا", "قلن"), "يقولوا"),
  نام: weak(six("أنام", "تنام", "ينام", "تنام", "ينامون", "ينمن"), six("نمت", "نمت", "نام", "نامت", "ناموا", "نمن"), "يناموا"),
  زار: weak(six("أزور", "تزور", "يزور", "تزور", "يزورون", "يزرن"), six("زرت", "زرت", "زار", "زارت", "زاروا", "زرن"), "يزوروا"),
  رأى: weak(six("أرى", "ترى", "يرى", "ترى", "يرون", "يرين"), six("رأيت", "رأيت", "رأى", "رأت", "رأوا", "رأين"), "يروا"),
  مشى: weak(six("أمشي", "تمشي", "يمشي", "تمشي", "يمشون", "يمشين"), six("مشيت", "مشيت", "مشى", "مشت", "مشوا", "مشين"), "يمشوا"),
  أكل: madda("آكل"),
  أخذ: madda("آخذ"),
  /* The modal of possibility: قد before the present, قد لا in the negative. */
  قد: { present: six("قد", "قد", "قد", "قد", "قد", "قد"), "present.neg": six("قد لا", "قد لا", "قد لا", "قد لا", "قد لا", "قد لا") }
};

/** Broken plurals, with and without ال, and their accusative as a predicate (طلابا). */
const BROKEN: [string, string][] = [["كتاب", "كتب"], ["ولد", "أولاد"], ["بيت", "بيوت"], ["قلم", "أقلام"], ["رجل", "رجال"], ["طالب", "طلاب"],
  ["بنت", "بنات"], ["امرأة", "نساء"], ["أم", "أمهات"], ["درس", "دروس"], ["باب", "أبواب"]];
const NOUNS: Record<string, Record<string, string>> = Object.fromEntries(BROKEN.flatMap(([sg, pl]) => [
  [sg, { plural: pl, ...(/(ات|ء)$/.test(pl) ? {} : { "accn.pl": pl + "ا" }) }],
  ["ال" + sg, { plural: "ال" + pl }]
]));

export const ARABIC: Pack2 = Object.freeze({
  engine: 2,
  code: "ar",
  name: "العربية",
  script: "Arabic",
  order: "SVO",
  vowels: "",
  roles: {
    agent: "subject", subject: "subject", experiencer: "subject", possessor: "subject",
    theme: "object", object: "object", patient: "object", possessed: "object",
    recipient: { prep: "إلى" }, goal: { prep: "إلى" }, location: { prep: "في" }, source: { prep: "من" }, companion: { prep: "مع" },
    topic: { prep: "عن" }, beneficiary: { prep: "من أجل" }, instrument: { prep: "باستخدام" }
  },
  defaults: { subject: "agent", object: "theme" },
  gender: {
    rules: [{ when: "ة$", gender: "f" }],
    words: {
      مريم: "f", زينب: "f", هند: "f", سعاد: "f", بنت: "f", البنت: "f", أم: "f", الأم: "f", شمس: "f", الشمس: "f", أرض: "f", الأرض: "f",
      حمزة: "m", أسامة: "m", طلحة: "m", معاوية: "m"
    },
    default: "m"
  },
  verbs: {
    present: table(PRE, PRESENT_END), "present.neg": table(withWord("لا"), PRESENT_END),
    past: table(["", "", "", "", "", ""], PAST_END), "past.neg": table(PRE.map(() => "ما "), PAST_END),
    future: table(withWord("سوف"), PRESENT_END), "future.neg": table(withWord("لن"), SUBJUNCTIVE_END)
  },
  irregular: IRREGULAR,
  copula: {
    lemma: "كان",
    forms: {
      present: "",
      "present.neg": six("لست", "لست", "ليس", "ليست", "ليسوا", "لسن"),
      past: six("كنت", "كنت", "كان", "كانت", "كانوا", "كن"),
      "past.neg": six("لم أكن", "لم تكن", "لم يكن", "لم تكن", "لم يكونوا", "لم يكن"),
      future: six("سأكون", "ستكون", "سيكون", "ستكون", "سيكونون", "سيكن"),
      "future.neg": six("لن أكون", "لن تكون", "لن يكون", "لن تكون", "لن يكونوا", "لن يكن")
    },
    marked: { adjective: "acc", noun: "accn" }
  },
  /* the construct state: the owned noun takes no article (عاصمة فرنسا) */
  genitive: { bare: true },
  modals: { possible: { verb: "قد", follows: "finite", place: "before" } },
  negation: { word: { present: "لا", past: "ما", future: "لن" }, place: "before-verb" },
  particles: ["سوف"],
  question: { strategy: "particle", particle: "هل", place: "start", mark: "؟" },
  nouns: {
    plural: { other: [{ cut: "ة", add: "ات" }, { add: "ات" }] },
    cases: {
      /* The accusative of a predicate adjective, agreement included (سعيدا, سعيدة, سعيدين, سعيدات). */
      acc: { "sg.f": [{ add: "ة" }], "pl.m": [{ add: "ين" }], "pl.f": [{ add: "ات" }], sg: [{ add: "ا" }] },
      /* The accusative of a predicate noun: ا after a masculine singular (طالبا); broken plurals are listed. */
      accn: { "sg.m": [{ when: "[اىء]$", add: "" }, { add: "ا" }] }
    },
    irregular: NOUNS,
    pluralGuess: "ات$"
  },
  adjective: { "sg.f": [{ add: "ة" }], "pl.m": [{ add: "ون" }], "pl.f": [{ add: "ات" }] },
  clitics: { place: "suffix", roles: ["object"], join: { وا: "و", ى: "ا", أى: "آ" } },
  pronouns: {
    self: { subject: "أنا", object: "إياي", person: 1, number: "sg", clitic: "ني",
      phrases: { companion: "معي", recipient: "إلي", goal: "إلي", topic: "عني", source: "مني", beneficiary: "من أجلي" } },
    listener: { subject: "أنت", object: "إياك", person: 2, number: "sg", clitic: "ك",
      phrases: { companion: "معك", recipient: "إليك", goal: "إليك", topic: "عنك", source: "منك", beneficiary: "من أجلك" } }
  }
} satisfies Pack2);
