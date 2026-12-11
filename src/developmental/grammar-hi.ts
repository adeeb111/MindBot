// Hindi grammar pack (engine 2). Data only; see docs/GRAMMAR-PACKS.md for the format and the limits.
// Lemmas are infinitives in -ना (खाना); the stem drops ना (खा). The listener is तुम, which takes plural agreement.
// The speaker and the listener are taken as masculine unless a pack user says otherwise.
import type { Pack2, Rule, Table } from "./grammar-engine.ts";

/** A stem that ends in a vowel (खा, सो, आ) takes या, ई, ए in the past and ऊँ, ओ, ए in the future. */
const V = "[ािीुूृेैोौअआइईउऊएऐओऔ]ना$";
const vc = (vowel: string, consonant: string): Rule[] => [{ when: V, cut: "ना", add: vowel }, { cut: "ना", add: consonant }];
const one = (add: string, pre?: string): Rule[] => [{ cut: "ना", add, ...(pre ? { pre } : {}) }];

/* Agreement keys: person and number, then gender. तुम is 2sg here but agrees as a plural (ते हो, गए). */
const present: Table = {
  "1sg.m": one("ता हूँ"), "1sg.f": one("ती हूँ"), "2sg.m": one("ते हो"), "2sg.f": one("ती हो"),
  "3sg.m": one("ता है"), "3sg.f": one("ती है"), "3pl.m": one("ते हैं"), "3pl.f": one("ती हैं")
};
/* The negative habitual drops the auxiliary: वह नहीं खाता. A feminine plural then shows nasalization (वे नहीं खातीं). */
const presentNeg: Table = {
  "1sg.m": one("ता", "नहीं "), "1sg.f": one("ती", "नहीं "), "2sg.m": one("ते", "नहीं "), "2sg.f": one("तीं", "नहीं "),
  "3sg.m": one("ता", "नहीं "), "3sg.f": one("ती", "नहीं "), "3pl.m": one("ते", "नहीं "), "3pl.f": one("तीं", "नहीं ")
};
const past: Table = {
  "1sg.m": vc("या", "ा"), "3sg.m": vc("या", "ा"), "1sg.f": vc("ई", "ी"), "3sg.f": vc("ई", "ी"),
  "2sg.m": vc("ए", "े"), "3pl.m": vc("ए", "े"), "2sg.f": vc("ईं", "ीं"), "3pl.f": vc("ईं", "ीं")
};
const future: Table = {
  "1sg.m": vc("ऊँगा", "ूँगा"), "1sg.f": vc("ऊँगी", "ूँगी"), "2sg.m": vc("ओगे", "ोगे"), "2sg.f": vc("ओगी", "ोगी"),
  "3sg.m": vc("एगा", "ेगा"), "3sg.f": vc("एगी", "ेगी"), "3pl.m": vc("एंगे", "ेंगे"), "3pl.f": vc("एंगी", "ेंगी")
};

const perfective = (ms: string, fs: string, mp: string, fp: string) =>
  ({ "1sg.m": ms, "3sg.m": ms, "1sg.f": fs, "3sg.f": fs, "2sg.m": mp, "3pl.m": mp, "2sg.f": fp, "3pl.f": fp });
const futureOf = (s1: string, s2: string, s3: string) => ({
  "1sg.m": s1 + "गा", "1sg.f": s1 + "गी", "2sg.m": s2 + "गे", "2sg.f": s2 + "गी", "3sg.m": s3 + "गा", "3sg.f": s3 + "गी", "3pl.m": s3 + "ंगे", "3pl.f": s3 + "ंगी"
});

const IRREGULAR: Pack2["irregular"] = {
  जाना: { past: perfective("गया", "गई", "गए", "गईं") },
  करना: { past: perfective("किया", "की", "किए", "कीं") },
  लेना: { past: perfective("लिया", "ली", "लिए", "लीं"), future: futureOf("लूँ", "लो", "ले") },
  देना: { past: perfective("दिया", "दी", "दिए", "दीं"), future: futureOf("दूँ", "दो", "दे") },
  पीना: { past: perfective("पिया", "पी", "पिए", "पीं") },
  जीना: { past: perfective("जिया", "जी", "जिए", "जीं") },
  होना: { past: perfective("हुआ", "हुई", "हुए", "हुईं"), future: futureOf("हूँ", "हो", "हो") }
};

/* Masculine nouns in -ा change; other masculine nouns do not. Feminine nouns in -ी take -ियाँ, others -ें or -एँ. */
const plural: Table = {
  m: [{ cut: "ा", add: "े" }, { add: "" }],
  f: [{ cut: "िया", add: "ियाँ" }, { cut: "ी", add: "ियाँ" }, { cut: "ि", add: "ियाँ" }, { cut: "ू", add: "ुएँ" }, { when: "[ाुँ]$", add: "एँ" }, { add: "ें" }]
};
/* The oblique case, before a postposition or ने. */
const oblique: Table = {
  "sg.m": [{ cut: "ा", add: "े" }, { add: "" }],
  "sg.f": [{ add: "" }],
  "pl.m": [{ cut: "ा", add: "ों" }, { cut: "ी", add: "ियों" }, { cut: "ू", add: "ुओं" }, { add: "ों" }],
  "pl.f": [{ cut: "िया", add: "ियों" }, { cut: "ी", add: "ियों" }, { cut: "ि", add: "ियों" }, { cut: "ू", add: "ुओं" }, { when: "[ाुँ]$", add: "ओं" }, { add: "ों" }]
};
const kin = (w: string) => ({ plural: w, "obl.sg": w, "obl.pl": w + "ओं" });

export const HINDI: Pack2 = Object.freeze({
  engine: 2,
  code: "hi",
  name: "हिन्दी",
  script: "Devanagari",
  order: "SOV",
  stop: "।",
  vowels: "",
  roles: {
    agent: "subject", subject: "subject", experiencer: "subject", possessor: "subject",
    theme: "object", object: "object", patient: "object", possessed: "object",
    recipient: { post: "को", case: "obl" }, location: { post: "में", case: "obl" }, source: { post: "से", case: "obl" },
    instrument: { post: "से", case: "obl" }, companion: { post: "के साथ", case: "obl" }, beneficiary: { post: "के लिए", case: "obl" },
    topic: { post: "के बारे में", case: "obl" }
  },
  defaults: { subject: "agent", object: "theme" },
  gender: {
    rules: [{ when: "ी$", gender: "f" }],
    /* Names in -ा or -ी are taken as feminine (सीता, गीता, प्रिया, लक्ष्मी). */
    names: [{ when: "[ाी]$", gender: "f" }],
    words: {
      पानी: "m", आदमी: "m", हाथी: "m", मोती: "m", घी: "m", दही: "m", भाई: "m", माली: "m", धोबी: "m",
      किताब: "f", बात: "f", रात: "f", चीज़: "f", सड़क: "f", भाषा: "f", दुकान: "f", कलम: "f", मेज़: "f", आँख: "f", गाय: "f",
      चाय: "f", हवा: "f", दवा: "f", माँ: "f", बहन: "f", सुबह: "f", शाम: "f", दीवार: "f", आग: "f", कार: "f", बस: "f",
      चिड़िया: "f", गुड़िया: "f", सरकार: "f", जगह: "f", आवाज़: "f", ख़बर: "f", उम्र: "f", भूख: "f", प्यास: "f"
    },
    default: "m"
  },
  verbs: { present, "present.neg": presentNeg, past, future, stem: { other: [{ cut: "ना", add: "" }] }, infinitive: { other: [{ when: "ना$", add: "" }] } },
  irregular: IRREGULAR,
  copula: {
    lemma: "होना",
    forms: {
      present: { "1sg": "हूँ", "2sg": "हो", "3sg": "है", "3pl": "हैं" },
      past: perfective("था", "थी", "थे", "थीं"),
      future: futureOf("हूँ", "हो", "हो")
    }
  },
  /* the owner comes first, with का, की or के by the gender and number of what is owned: फ़्रांस की राजधानी */
  genitive: { post: { m: "का", f: "की", pl: "के" }, case: "obl", before: true },
  modals: { possible: { verb: "सकना", follows: "stem", place: "after" } },
  negation: { word: "नहीं", place: "before-verb" },
  question: { strategy: "particle", particle: "क्या", place: "start", mark: "?" },
  nouns: {
    plural, cases: { obl: oblique },
    irregular: { पिता: kin("पिता"), राजा: kin("राजा"), चाचा: kin("चाचा"), दादा: kin("दादा"), नाना: kin("नाना"), मामा: kin("मामा") },
    pluralGuess: "(ियाँ|ें|एँ)$"
  },
  adjective: {
    "sg.f": [{ cut: "ा", add: "ी" }, { add: "" }],
    "pl.m": [{ cut: "ा", add: "े" }, { add: "" }],
    "pl.f": [{ cut: "ा", add: "ी" }, { add: "" }],
    other: [{ add: "" }]
  },
  nameObject: { word: "को", place: "after" },
  ergative: { word: "ने", case: "obl" },
  pronouns: {
    self: {
      subject: "मैं", object: "मुझे", ergative: "मैंने", person: 1, number: "sg",
      phrases: { recipient: "मुझे", companion: "मेरे साथ", beneficiary: "मेरे लिए", topic: "मेरे बारे में", source: "मुझसे", instrument: "मुझसे", location: "मुझमें" }
    },
    listener: {
      subject: "तुम", object: "तुम्हें", ergative: "तुमने", person: 2, number: "sg", agreeNumber: "pl",
      phrases: { recipient: "तुम्हें", companion: "तुम्हारे साथ", beneficiary: "तुम्हारे लिए", topic: "तुम्हारे बारे में", source: "तुमसे", instrument: "तुमसे", location: "तुममें" }
    }
  }
} satisfies Pack2);
