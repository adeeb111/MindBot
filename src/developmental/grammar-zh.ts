// Mandarin Chinese grammar pack (engine 2), simplified characters. Data only; see docs/GRAMMAR-PACKS.md for the
// format. Chinese has no inflection, no articles and no plural marking on nouns, and is written without spaces.
// Obliques are prepositional phrases before the main verb, after the negation and a modal (我不会在家吃饭).
//
// Limits:
// - The copula depends on the predicate: 是 for nouns, 很 for adjectives (他很高兴); the negative is 不是 or 不 + the
//   adjective (他不高兴). Chinese adjectives act like verbs, so "他不高兴" is read as a negative verb clause.
// - The past is 了 after the verb (吃了); its negative is 没 + the verb, without 了. Sentence-final 了, 过 and 着 are
//   not modelled. Adjective and noun predicates have no past: saying one gives an error.
// - The future is 会 + the verb, possible is 可能 + the verb; both are present only (no past or future of possible).
//   The negative of possible is 不可能 (cannot be), not 可能不 (may not).
// - 们 marks plural people only and is not modelled; a plural noun is said like a singular one.
// - Measure words (一本书) and demonstratives are not modelled; a bare noun is said.
// - 到 for a goal and 关于 for a topic before the verb sound stiff with some verbs (关于 is more natural at the start
//   of the sentence or with 说/谈).
// - Reading needs words as a segmenter gives them. Closed-class words joined to a neighbour (我没, 在家, 吃了) are split
//   off; content words the segmenter splits apart (or the one-character fallback without Intl.Segmenter) are not
//   joined again, and a content word that starts or ends with a closed-class character (会议, 现在) can be misread.
import type { Pack2 } from "./grammar-engine.ts";

export const CHINESE: Pack2 = Object.freeze({
  engine: 2,
  code: "zh",
  name: "中文",
  script: "Han",
  order: "SVO",
  spaces: false,
  stop: "。",
  vowels: "",
  roles: {
    agent: "subject", subject: "subject", experiencer: "subject", possessor: "subject",
    theme: "object", object: "object", patient: "object", possessed: "object",
    location: { prep: "在" }, instrument: { prep: "用" }, companion: { prep: "跟" }, source: { prep: "从" },
    recipient: { prep: "给" }, beneficiary: { prep: "为" }, goal: { prep: "到" }, topic: { prep: "关于" }
  },
  defaults: { subject: "agent", object: "theme" },
  obliques: "before-main",
  gender: { rules: [], default: "n" },
  verbs: {
    present: { other: [{ add: "" }] },
    /* 了 is a word of its own after the verb, so a segmenter may give 吃了 or 吃 + 了. */
    past: { other: [{ add: " 了" }] },
    "past.neg": { other: [{ pre: "没 ", add: "" }] }
  },
  irregular: {},
  copula: {
    lemma: "是",
    forms: { present: "是", "present.neg": "不 是" },
    byKind: {
      adjective: { present: "很", "present.neg": "不" },
      noun: { present: "是", "present.neg": "不 是" }
    }
  },
  /* 法国在欧洲, 法国不在亚洲; 法国的首都 */
  place: { forms: { present: "", "present.neg": "不" } },
  genitive: { post: "的", before: true },
  modals: {
    possible: { word: "可能", follows: "finite", place: "before" },
    future: { word: "会", follows: "finite", place: "before" }
  },
  /* 没 negates the past (its own table, 没 + verb); 不 the rest. */
  negation: { word: { present: "不", past: "没", future: "不" }, place: "before-verb" },
  question: { strategy: "particle", particle: "吗", place: "end", mark: "？" },
  nouns: { plural: { other: [{ add: "" }] } },
  pronouns: {
    self: { subject: "我", object: "我", oblique: "我", person: 1, number: "sg" },
    listener: { subject: "你", object: "你", oblique: "你", person: 2, number: "sg" }
  }
} satisfies Pack2);
