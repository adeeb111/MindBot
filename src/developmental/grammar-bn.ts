// Bengali grammar pack (engine 2), standard colloquial Bengali in Bengali script. Data only; see
// docs/GRAMMAR-PACKS.md for the format. Lemmas are verb roots (কর, পড়, খা, যা). Bengali has no articles and no
// grammatical gender, and its verbs agree in person only (সে করে, তারা করে).
//
// Limits:
// - The pack reads Bengali script only. Romanised Bengali ("ami bhat khai") is left to the learned constructions.
// - Only আমি and তুমি are given for the speaker and the listener. আপনি and তুই are not modelled.
// - Simple tenses only: present simple, simple past (করলাম), future (করব). The present perfect (করেছি), which is
//   more common than the simple past in speech, is not modelled. The past negative is the present + নি (করিনি).
// - Roots in -া take ই/ও/য় in the present and drop া before -েলাম and -েতে (খেলাম, খেতে); চা, গা and other roots
//   that keep া (চাইলাম) need listing (চা is listed). Roots whose vowel rises (লেখ → লিখি, শোন → শুনি) need listing;
//   লেখ and শোন are listed. দে, নে, শো, হ, যা and আস have their own forms.
// - The copula is zero in the present (রাম ভালো), নই/নও/নয় in the negative, ছিল in the past and হব/হবে in the future.
//   An adjective in -ো can read as a তুমি verb form (তুমি ভালো).
// - The plural is -গুলো (বইগুলো), which also makes the noun definite. -রা for people is not modelled.
// - Location and goal are both the locative (ঘরে, বাড়িতে, ঢাকায়); a locative is read as the location. A bare noun
//   that ends like a locative (পেঁপে) is read as one when it is not the first word. Common-noun objects are bare; -কে
//   is put on names, pronouns and the recipient only. Any noun that ends in -কে is read as marked with -কে (ব্যাংকে,
//   the locative of ব্যাংক, is read as ব্যাং + কে).
// - The topic takes সম্পর্কে after the bare noun (বই সম্পর্কে) and after the genitive for pronouns (আমার সম্পর্কে).
// - Genitive and locative of nouns that end in a vowel letter take -য়ের and -তে (বইয়ের, বইতে); মা and other irregular
//   genitives are not listed.
import type { Pack2, Rule, Table } from "./grammar-engine.ts";

/** NFC for every string in the pack (য়, ড় and ঢ় decompose to a letter + nukta in NFC). */
const nfc = <T>(v: T): T => (typeof v === "string" ? v.normalize("NFC") : Array.isArray(v) ? v.map(nfc) :
  v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k.normalize("NFC"), nfc(x)])) : v) as T;

/** A root that ends in a consonant (with its nukta: পড়). */
const C = "[কখগঘঙচছজঝঞটঠডঢণতথদধনপফবভমযরলশষসহৎ]়?$";
/** Endings for roots in -া and for roots in a consonant. */
const ac = (vowel: string, consonant: string): Rule[] => [{ when: "া$", add: vowel }, { when: C, add: consonant }];
/** Roots in -া drop it before an ending that starts with ে (খা → খেলাম). */
const cutA = (vowel: string, consonant: string): Rule[] => [{ cut: "া", add: vowel }, { when: C, add: consonant }];
const person = (s1: Rule[], s2: Rule[], s3: Rule[]): Table => ({ "1sg": s1, "2sg": s2, "3sg": s3, "3pl": s3 });
const forms = (f1: string, f2: string, f3: string) => ({ "1sg": f1, "2sg": f2, "3sg": f3, "3pl": f3 });

const present = person(ac("ই", "ি"), ac("ও", "ো"), ac("য়", "ে"));
const pastNeg = person(ac("ইনি", "িনি"), ac("ওনি", "োনি"), ac("য়নি", "েনি"));
const past = person(cutA("েলাম", "লাম"), cutA("েলে", "লে"), cutA("েল", "ল"));
const future = person(ac("ব", "ব"), ac("বে", "বে"), ac("বে", "বে"));

const IRREGULAR: Pack2["irregular"] = {
  যা: { past: forms("গেলাম", "গেলে", "গেল") },
  আস: { past: forms("এলাম", "এলে", "এল") },
  দে: {
    present: forms("দিই", "দাও", "দেয়"), past: forms("দিলাম", "দিলে", "দিল"), "past.neg": forms("দিইনি", "দাওনি", "দেয়নি"),
    future: forms("দেব", "দেবে", "দেবে"), infinitive: { other: "দিতে" }
  },
  নে: {
    present: forms("নিই", "নাও", "নেয়"), past: forms("নিলাম", "নিলে", "নিল"), "past.neg": forms("নিইনি", "নাওনি", "নেয়নি"),
    future: forms("নেব", "নেবে", "নেবে"), infinitive: { other: "নিতে" }
  },
  শো: {
    present: forms("শুই", "শোও", "শোয়"), past: forms("শুলাম", "শুলে", "শুল"), "past.neg": forms("শুইনি", "শোওনি", "শোয়নি"),
    future: forms("শোব", "শোবে", "শোবে"), infinitive: { other: "শুতে" }
  },
  হ: { present: forms("হই", "হও", "হয়"), "past.neg": forms("হইনি", "হওনি", "হয়নি") },
  চা: { past: forms("চাইলাম", "চাইলে", "চাইল"), future: forms("চাইব", "চাইবে", "চাইবে"), infinitive: { other: "চাইতে" } },
  লেখ: {
    present: forms("লিখি", "লেখো", "লেখে"), past: forms("লিখলাম", "লিখলে", "লিখল"), "past.neg": forms("লিখিনি", "লেখোনি", "লেখেনি"),
    future: forms("লিখব", "লিখবে", "লিখবে"), infinitive: { other: "লিখতে" }
  },
  শোন: {
    present: forms("শুনি", "শোনো", "শোনে"), past: forms("শুনলাম", "শুনলে", "শুনল"), "past.neg": forms("শুনিনি", "শোনোনি", "শোনেনি"),
    future: forms("শুনব", "শুনবে", "শুনবে"), infinitive: { other: "শুনতে" }
  }
};

/* Locative: -য় after া, -তে after another vowel, -এ (ে) after a consonant. Genitive: -র after a vowel sign, -য়ের after a
   vowel letter, -এর (ের) after a consonant. */
const locative: Table = {
  sg: [{ when: "া$", add: "য়" }, { when: "[িীুূেোইউএও]$", add: "তে" }, { when: C, add: "ে" }, { add: "তে" }],
  pl: [{ add: "গুলোতে" }]
};
const genitive: Table = {
  sg: [{ when: "[ািীুূেো]$", add: "র" }, { when: "[আইউএও]$", add: "য়ের" }, { when: C, add: "ের" }, { add: "র" }],
  pl: [{ add: "গুলোর" }]
};

export const BENGALI: Pack2 = Object.freeze(nfc({
  engine: 2,
  code: "bn",
  name: "বাংলা",
  script: "Bengali",
  order: "SOV",
  stop: "।",
  vowels: "",
  roles: {
    agent: "subject", subject: "subject", experiencer: "subject", possessor: "subject",
    theme: "object", object: "object", patient: "object", possessed: "object",
    location: { case: "loc" }, goal: { case: "loc" }, recipient: { post: "কে", join: true },
    instrument: { post: "দিয়ে" }, source: { post: "থেকে" }, companion: { post: "সাথে", case: "gen" },
    beneficiary: { post: "জন্য", case: "gen" }, topic: { post: "সম্পর্কে" }
  },
  defaults: { subject: "agent", object: "theme" },
  gender: { rules: [], default: "n" },
  verbs: {
    present, past, "past.neg": pastNeg, future,
    infinitive: { other: [{ cut: "া", add: "েতে" }, { when: C, add: "তে" }] }
  },
  irregular: IRREGULAR,
  copula: {
    lemma: "হ",
    forms: {
      present: "", "present.neg": forms("নই", "নও", "নয়"),
      past: forms("ছিলাম", "ছিলে", "ছিল"), future: forms("হব", "হবে", "হবে")
    }
  },
  /* a place is denied with নেই: ফ্রান্স এশিয়ায় নেই */
  place: { forms: { present: "", "present.neg": "নেই" } },
  genitive: { case: "gen", before: true },
  modals: { possible: { verb: "পার", follows: "infinitive", place: "after" } },
  negation: { word: "না", place: "after-verb" },
  question: { strategy: "particle", particle: "কি", place: "after-subject", mark: "?" },
  nouns: { plural: { other: [{ add: "গুলো" }] }, cases: { loc: locative, gen: genitive }, pluralGuess: "গুলো$", names: true },
  nameObject: { word: "কে", place: "suffix" },
  pronouns: {
    self: {
      subject: "আমি", object: "আমাকে", person: 1, number: "sg",
      phrases: { recipient: "আমাকে", companion: "আমার সাথে", beneficiary: "আমার জন্য", topic: "আমার সম্পর্কে", source: "আমার কাছ থেকে" }
    },
    listener: {
      subject: "তুমি", object: "তোমাকে", person: 2, number: "sg",
      phrases: { recipient: "তোমাকে", companion: "তোমার সাথে", beneficiary: "তোমার জন্য", topic: "তোমার সম্পর্কে", source: "তোমার কাছ থেকে" }
    }
  }
} satisfies Pack2));
