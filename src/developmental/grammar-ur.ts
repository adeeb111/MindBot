// Urdu grammar pack (engine 2). Data only; see docs/GRAMMAR-PACKS.md for the format. Urdu shares Hindi's grammar, so
// this pack follows grammar-hi.ts, in Urdu script and Urdu spelling. Lemmas are infinitives in -نا (کھانا); the stem
// drops نا (کھا). The listener is تم, which takes plural agreement. The speaker and the listener are taken as
// masculine unless a pack user says otherwise.
//
// Limits:
// - Only میں and تم are given for the speaker and the listener. آپ is not modelled.
// - Two-word forms are written apart, as in most Urdu text: کھاؤں گا, میں نے, تم نے. Joined spellings (کھاؤنگا) are
//   not read.
// - Stems that end in ی (پی from پینا) take the consonant endings in the future (پیوں گا, پیے گا); پینا and جینا
//   have their own past forms. Other stems in ی get regular forms that may be wrong.
// - Noun gender comes from endings and an exception list. Masculine nouns in -ہ (کمرہ) change like those in -ا
//   (کمرے); Arabic and Persian loans in -ہ that do not change are not listed. Names in -ا or -ہ are taken as
//   feminine until verb agreement in taught sentences says otherwise.
// - The negative present drops ہے (احمد مچھلی نہیں کھاتا). The negative of possible is "کھا نہیں سکتا".
// - "میں" is both the pronoun and the postposition for location; it is read as the postposition only after a noun.
//   "کیا" is both the question word and the past of کرنا; it is read as the question word only at the start.
// - Locative copula sentences (میں گھر میں ہوں) are not read.
import type { Pack2, Rule, Table } from "./grammar-engine.ts";

/** NFC for every string in the pack (Urdu letters with hamza compose: ئ, ؤ, آ). */
const nfc = <T>(v: T): T => (typeof v === "string" ? v.normalize("NFC") : Array.isArray(v) ? v.map(nfc) :
  v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k.normalize("NFC"), nfc(x)])) : v) as T;

/** A stem that ends in a vowel letter (کھا، آ، سو) takes یا، ئی، ئے in the past and ؤں، ؤ، ئے in the future. */
const V = "[اآو]نا$";
const vc = (vowel: string, consonant: string): Rule[] => [{ when: V, cut: "نا", add: vowel }, { cut: "نا", add: consonant }];
const one = (add: string, pre?: string): Rule[] => [{ cut: "نا", add, ...(pre ? { pre } : {}) }];

/* Agreement keys: person and number, then gender. تم is 2sg here but agrees as a plural (تے ہو، گئے). */
const present: Table = {
  "1sg.m": one("تا ہوں"), "1sg.f": one("تی ہوں"), "2sg.m": one("تے ہو"), "2sg.f": one("تی ہو"),
  "3sg.m": one("تا ہے"), "3sg.f": one("تی ہے"), "3pl.m": one("تے ہیں"), "3pl.f": one("تی ہیں")
};
/* The negative habitual drops the auxiliary: وہ نہیں کھاتا. A feminine plural then shows nasalization (وہ نہیں کھاتیں). */
const presentNeg: Table = {
  "1sg.m": one("تا", "نہیں "), "1sg.f": one("تی", "نہیں "), "2sg.m": one("تے", "نہیں "), "2sg.f": one("تیں", "نہیں "),
  "3sg.m": one("تا", "نہیں "), "3sg.f": one("تی", "نہیں "), "3pl.m": one("تے", "نہیں "), "3pl.f": one("تیں", "نہیں ")
};
const past: Table = {
  "1sg.m": vc("یا", "ا"), "3sg.m": vc("یا", "ا"), "1sg.f": vc("ئی", "ی"), "3sg.f": vc("ئی", "ی"),
  "2sg.m": vc("ئے", "ے"), "3pl.m": vc("ئے", "ے"), "2sg.f": vc("ئیں", "یں"), "3pl.f": vc("ئیں", "یں")
};
const future: Table = {
  "1sg.m": vc("ؤں گا", "وں گا"), "1sg.f": vc("ؤں گی", "وں گی"), "2sg.m": vc("ؤ گے", "و گے"), "2sg.f": vc("ؤ گی", "و گی"),
  "3sg.m": vc("ئے گا", "ے گا"), "3sg.f": vc("ئے گی", "ے گی"), "3pl.m": vc("ئیں گے", "یں گے"), "3pl.f": vc("ئیں گی", "یں گی")
};

const perfective = (ms: string, fs: string, mp: string, fp: string) =>
  ({ "1sg.m": ms, "3sg.m": ms, "1sg.f": fs, "3sg.f": fs, "2sg.m": mp, "3pl.m": mp, "2sg.f": fp, "3pl.f": fp });
/** Future forms from the first-person, second-person, third-singular and third-plural stems: لوں گا، لو گے، لے گا، لیں گے. */
const futureOf = (s1: string, s2: string, s3: string, s3pl: string) => ({
  "1sg.m": s1 + " گا", "1sg.f": s1 + " گی", "2sg.m": s2 + " گے", "2sg.f": s2 + " گی",
  "3sg.m": s3 + " گا", "3sg.f": s3 + " گی", "3pl.m": s3pl + " گے", "3pl.f": s3pl + " گی"
});

const IRREGULAR: Pack2["irregular"] = {
  جانا: { past: perfective("گیا", "گئی", "گئے", "گئیں") },
  کرنا: { past: perfective("کیا", "کی", "کیے", "کیں") },
  لینا: { past: perfective("لیا", "لی", "لیے", "لیں"), future: futureOf("لوں", "لو", "لے", "لیں"), stem: { other: "لے" } },
  دینا: { past: perfective("دیا", "دی", "دیے", "دیں"), future: futureOf("دوں", "دو", "دے", "دیں"), stem: { other: "دے" } },
  پینا: { past: perfective("پیا", "پی", "پیے", "پیں") },
  جینا: { past: perfective("جیا", "جی", "جیے", "جیں") },
  ہونا: { past: perfective("ہوا", "ہوئی", "ہوئے", "ہوئیں"), future: futureOf("ہوں", "ہو", "ہو", "ہوں") }
};

/* Masculine nouns in -ا or -ہ change; other masculine nouns do not. Feminine nouns in -ی take -یاں, others -یں. */
const plural: Table = {
  m: [{ cut: "ا", add: "ے" }, { cut: "ہ", add: "ے" }, { add: "" }],
  f: [{ cut: "یا", add: "یاں" }, { cut: "ی", add: "یاں" }, { when: "[او]$", add: "ئیں" }, { add: "یں" }]
};
/* The oblique case, before a postposition or نے. */
const oblique: Table = {
  "sg.m": [{ cut: "ا", add: "ے" }, { cut: "ہ", add: "ے" }, { add: "" }],
  "sg.f": [{ add: "" }],
  "pl.m": [{ cut: "ا", add: "وں" }, { cut: "ہ", add: "وں" }, { cut: "ی", add: "یوں" }, { add: "وں" }],
  "pl.f": [{ cut: "یا", add: "یوں" }, { cut: "ی", add: "یوں" }, { when: "[او]$", add: "ؤں" }, { add: "وں" }]
};
const kin = (w: string) => ({ plural: w, "obl.sg": w, "obl.pl": w + "ؤں" });

export const URDU: Pack2 = Object.freeze(nfc({
  engine: 2,
  code: "ur",
  name: "اردو",
  script: "Arabic",
  order: "SOV",
  stop: "۔",
  vowels: "",
  roles: {
    agent: "subject", subject: "subject", experiencer: "subject", possessor: "subject",
    theme: "object", object: "object", patient: "object", possessed: "object",
    recipient: { post: "کو", case: "obl" }, location: { post: "میں", case: "obl" }, source: { post: "سے", case: "obl" },
    instrument: { post: "سے", case: "obl" }, companion: { post: "کے ساتھ", case: "obl" }, beneficiary: { post: "کے لیے", case: "obl" },
    topic: { post: "کے بارے میں", case: "obl" }
  },
  defaults: { subject: "agent", object: "theme" },
  gender: {
    rules: [{ when: "ی$", gender: "f" }],
    /* Names in -ا or -ہ are taken as feminine (فاطمہ، عائشہ، ثنا). */
    names: [{ when: "[اہ]$", gender: "f" }],
    words: {
      پانی: "m", آدمی: "m", ہاتھی: "m", موتی: "m", گھی: "m", دہی: "m", بھائی: "m", مالی: "m", دھوبی: "m", علی: "m", حمزہ: "m",
      کتاب: "f", بات: "f", رات: "f", چیز: "f", سڑک: "f", زبان: "f", دکان: "f", میز: "f", آنکھ: "f", گائے: "f",
      چائے: "f", ہوا: "f", دوا: "f", ماں: "f", بہن: "f", صبح: "f", شام: "f", دیوار: "f", آگ: "f", بس: "f",
      چڑیا: "f", گڑیا: "f", حکومت: "f", جگہ: "f", آواز: "f", خبر: "f", عمر: "f", بھوک: "f", پیاس: "f", کرسی: "f"
    },
    default: "m"
  },
  verbs: { present, "present.neg": presentNeg, past, future, stem: { other: [{ cut: "نا", add: "" }] }, infinitive: { other: [{ when: "نا$", add: "" }] } },
  irregular: IRREGULAR,
  copula: {
    lemma: "ہونا",
    forms: {
      present: { "1sg": "ہوں", "2sg": "ہو", "3sg": "ہے", "3pl": "ہیں" },
      past: perfective("تھا", "تھی", "تھے", "تھیں"),
      future: futureOf("ہوں", "ہو", "ہو", "ہوں")
    }
  },
  genitive: { post: { m: "کا", f: "کی", pl: "کے" }, case: "obl", before: true },
  modals: { possible: { verb: "سکنا", follows: "stem", place: "after" } },
  negation: { word: "نہیں", place: "before-verb" },
  question: { strategy: "particle", particle: "کیا", place: "start", mark: "؟" },
  nouns: {
    plural, cases: { obl: oblique },
    irregular: { ابا: kin("ابا"), راجا: kin("راجا"), چچا: kin("چچا"), دادا: kin("دادا"), نانا: kin("نانا") },
    pluralGuess: "(یاں|یں|ئیں)$"
  },
  adjective: {
    "sg.f": [{ cut: "ا", add: "ی" }, { add: "" }],
    "pl.m": [{ cut: "ا", add: "ے" }, { add: "" }],
    "pl.f": [{ cut: "ا", add: "ی" }, { add: "" }],
    other: [{ add: "" }]
  },
  nameObject: { word: "کو", place: "after" },
  ergative: { word: "نے", case: "obl" },
  pronouns: {
    self: {
      subject: "میں", object: "مجھے", person: 1, number: "sg",
      phrases: { recipient: "مجھے", companion: "میرے ساتھ", beneficiary: "میرے لیے", topic: "میرے بارے میں", source: "مجھ سے", instrument: "مجھ سے", location: "مجھ میں" }
    },
    listener: {
      subject: "تم", object: "تمہیں", person: 2, number: "sg", agreeNumber: "pl",
      phrases: { recipient: "تمہیں", companion: "تمہارے ساتھ", beneficiary: "تمہارے لیے", topic: "تمہارے بارے میں", source: "تم سے", instrument: "تم سے", location: "تم میں" }
    }
  }
} satisfies Pack2));
