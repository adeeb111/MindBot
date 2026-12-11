import { describe, expect, it } from "vitest";
import { PACKS, generate, lemmatize, packFor, readClause, validPack, type Clause, type NounPhrase } from "../src/developmental/grammar.ts";
import { tokenize } from "../src/developmental/script.ts";
import { LanguageModel, emptyLanguageState, type LangMeaning, type LanguageObservation } from "../src/developmental/language.ts";
import { MeaningChecker } from "../src/developmental/meaning-check.ts";

/* Bengali (bn), Urdu (ur) and Mandarin Chinese (zh) packs for the general grammar engine. */

const nfc = (s: string) => s.normalize("NFC");
const N = (word: string, kind: NounPhrase["kind"] = "noun", number: NounPhrase["number"] = "sg", extra: Partial<NounPhrase> = {}): NounPhrase =>
  ({ word: nfc(word), kind, number, ...extra, ...(extra.lemma ? { lemma: nfc(extra.lemma) } : {}) });
const pr = (c: string): NounPhrase => ({ word: c, kind: "pronoun", number: "sg", pronoun: c });
const C = (lemma: string, kind: Clause["predicate"]["kind"], args: Record<string, NounPhrase>, f: Partial<Clause> = {}): Clause =>
  ({ predicate: { lemma: nfc(lemma), kind }, args, polarity: "positive", modality: "asserted", act: "state", tense: "present", ...f });
const say = (lang: string, c: Clause) => { const g = generate(PACKS[lang], c); return "error" in g ? "ERROR " + g.error : g.sentence; };
const read = (lang: string, s: string) => readClause(PACKS[lang], tokenize(s).map(t => t.key), /[?؟？]$/u.test(s));

const ram = N("রাম", "name"), sita = N("সীতা", "name");
const bengali: [Clause, string][] = [
  [C("খা", "verb", { agent: ram, theme: N("ভাত") }), "রাম ভাত খায়।"],
  [C("পড়", "verb", { agent: sita, theme: N("বই") }), "সীতা বই পড়ে।"],
  [C("যা", "verb", { agent: ram, goal: N("বাজার") }), "রাম বাজারে যায়।"],
  [C("থাক", "verb", { agent: ram, location: N("ঘর") }), "রাম ঘরে থাকে।"],
  [C("কাট", "verb", { agent: ram, theme: N("আম"), instrument: N("ছুরি") }), "রাম ছুরি দিয়ে আম কাটে।"],
  [C("আস", "verb", { agent: sita, source: N("ঢাকা", "name") }), "সীতা ঢাকা থেকে আসে।"],
  [C("যা", "verb", { agent: ram, companion: sita }), "রাম সীতার সাথে যায়।"],
  [C("আন", "verb", { agent: sita, theme: N("বই"), beneficiary: pr("listener") }), "সীতা তোমার জন্য বই আনে।"],
  [C("বল", "verb", { agent: pr("self"), topic: N("বই") }), "আমি বই সম্পর্কে বলি।"],
  [C("দে", "verb", { agent: ram, theme: N("বই"), recipient: sita }), "রাম সীতাকে বই দেয়।"],
  [C("দেখ", "verb", { agent: ram, theme: sita }), "রাম সীতাকে দেখে।"],
  [C("দেখ", "verb", { agent: ram, theme: pr("self") }), "রাম আমাকে দেখে।"],
  [C("ভালো", "adjective", { agent: ram }), "রাম ভালো।"],
  [C("শিক্ষক", "noun", { agent: sita }), "সীতা শিক্ষক।"],
  [C("খা", "verb", { agent: ram, theme: N("ভাত") }, { polarity: "negative" }), "রাম ভাত খায় না।"],
  [C("পড়", "verb", { agent: sita, theme: N("বই") }, { modality: "possible" }), "সীতা বই পড়তে পারে।"],
  [C("খা", "verb", { agent: ram, theme: N("ভাত") }, { tense: "past" }), "রাম ভাত খেল।"],
  [C("পড়", "verb", { agent: pr("self"), theme: N("বই") }, { tense: "past" }), "আমি বই পড়লাম।"],
  [C("যা", "verb", { agent: sita, goal: N("বাজার") }, { tense: "past" }), "সীতা বাজারে গেল।"],
  [C("খা", "verb", { agent: ram, theme: N("ভাত") }, { tense: "past", polarity: "negative" }), "রাম ভাত খায়নি।"],
  [C("লেখ", "verb", { agent: pr("self"), theme: N("চিঠি") }, { tense: "future" }), "আমি চিঠি লিখব।"],
  [C("খা", "verb", { agent: sita, theme: N("ভাত") }, { tense: "future", polarity: "negative" }), "সীতা ভাত খাবে না।"],
  [C("খা", "verb", { agent: ram, theme: N("ভাত") }, { act: "ask" }), "রাম কি ভাত খায়?"],
  [C("দেখ", "verb", { agent: pr("listener"), theme: pr("self") }, { tense: "past", act: "ask" }), "তুমি কি আমাকে দেখলে?"],
  [C("ভালো", "adjective", { agent: N("আমগুলো", "noun", "pl", { lemma: "আম" }) }), "আমগুলো ভালো।"],
  [C("ভালো", "adjective", { agent: ram }, { polarity: "negative" }), "রাম ভালো নয়।"],
  [C("শিক্ষক", "noun", { agent: sita }, { tense: "past" }), "সীতা শিক্ষক ছিল।"],
  [C("শিক্ষক", "noun", { agent: ram }, { tense: "future" }), "রাম শিক্ষক হবে।"],
  [C("যা", "verb", { agent: pr("listener"), companion: pr("self") }, { tense: "past" }), "তুমি আমার সাথে গেলে।"],
  [C("পড়", "verb", { agent: ram, theme: N("বইগুলো", "noun", "pl", { lemma: "বই" }) }, { tense: "past" }), "রাম বইগুলো পড়ল।"],
  [C("দে", "verb", { agent: pr("self"), theme: N("চিঠি"), recipient: pr("listener") }, { tense: "past" }), "আমি তোমাকে চিঠি দিলাম।"],
  [C("রাঁধ", "verb", { agent: sita, theme: N("ভাত"), beneficiary: ram }), "সীতা রামের জন্য ভাত রাঁধে।"],
  [C("খা", "verb", { agent: pr("listener"), theme: N("ভাত") }, { modality: "possible", act: "ask" }), "তুমি কি ভাত খেতে পারো?"],
  [C("থাক", "verb", { agent: pr("self"), location: N("কলকাতা", "name") }), "আমি কলকাতায় থাকি।"],
  [C("থাক", "verb", { agent: sita, location: N("বাড়ি") }), "সীতা বাড়িতে থাকে।"],
  [C("পড়", "verb", { agent: ram, theme: N("বই") }, { modality: "possible", tense: "past", polarity: "negative" }), "রাম বই পড়তে পারেনি।"],
  [C("নে", "verb", { agent: pr("self"), theme: N("বই"), source: pr("listener") }, { tense: "past" }), "আমি তোমার কাছ থেকে বই নিলাম।"],
  [C("খা", "verb", { agent: ram, theme: N("ভাত") }, { modality: "possible", polarity: "negative" }), "রাম ভাত খেতে পারে না।"],
  [C("দে", "verb", { agent: ram, theme: N("বই"), recipient: N("শিক্ষক") }), "রাম শিক্ষককে বই দেয়।"],
];

const ahmad = N("احمد", "name"), fatima = N("فاطمہ", "name");
const urdu: [Clause, string][] = [
  [C("کھانا", "verb", { agent: ahmad, theme: N("روٹی", "noun", "sg", { mass: true }) }), "احمد روٹی کھاتا ہے۔"],
  [C("کھانا", "verb", { agent: fatima, theme: N("سیب") }), "فاطمہ سیب کھاتی ہے۔"],
  [C("پڑھنا", "verb", { agent: pr("self"), theme: N("کتاب") }), "میں کتاب پڑھتا ہوں۔"],
  [C("پڑھنا", "verb", { agent: pr("listener"), theme: N("اخبار") }), "تم اخبار پڑھتے ہو۔"],
  [C("جانا", "verb", { agent: N("لڑکے", "noun", "pl", { lemma: "لڑکا" }), companion: N("لڑکی") }), "لڑکے لڑکی کے ساتھ جاتے ہیں۔"],
  [C("رہنا", "verb", { agent: ahmad, location: N("کمرہ") }), "احمد کمرے میں رہتا ہے۔"],
  [C("آنا", "verb", { agent: fatima, source: N("لاہور", "name") }), "فاطمہ لاہور سے آتی ہے۔"],
  [C("کاٹنا", "verb", { agent: ahmad, theme: N("سیب"), instrument: N("چاقو") }), "احمد چاقو سے سیب کاٹتا ہے۔"],
  [C("لانا", "verb", { agent: fatima, theme: N("چائے"), beneficiary: pr("listener") }), "فاطمہ تمہارے لیے چائے لاتی ہے۔"],
  [C("بولنا", "verb", { agent: pr("self"), topic: N("زبان") }), "میں زبان کے بارے میں بولتا ہوں۔"],
  [C("دینا", "verb", { agent: ahmad, theme: N("کتاب"), recipient: fatima }), "احمد فاطمہ کو کتاب دیتا ہے۔"],
  [C("دیکھنا", "verb", { agent: ahmad, theme: fatima }), "احمد فاطمہ کو دیکھتا ہے۔"],
  [C("اچھا", "adjective", { agent: ahmad }), "احمد اچھا ہے۔"],
  [C("اچھا", "adjective", { agent: fatima }), "فاطمہ اچھی ہے۔"],
  [C("اچھا", "adjective", { agent: pr("listener") }), "تم اچھے ہو۔"],
  [C("خوبصورت", "adjective", { agent: N("لڑکیاں", "noun", "pl", { lemma: "لڑکی" }) }), "لڑکیاں خوبصورت ہیں۔"],
  [C("استاد", "noun", { agent: ahmad }), "احمد استاد ہے۔"],
  [C("کھانا", "verb", { agent: ahmad, theme: N("مچھلی") }, { polarity: "negative" }), "احمد مچھلی نہیں کھاتا۔"],
  [C("کھانا", "verb", { agent: N("لڑکیاں", "noun", "pl", { lemma: "لڑکی" }), theme: N("چاول") }, { polarity: "negative" }), "لڑکیاں چاول نہیں کھاتیں۔"],
  [C("پڑھنا", "verb", { agent: fatima, theme: N("کتاب") }, { modality: "possible" }), "فاطمہ کتاب پڑھ سکتی ہے۔"],
  [C("کھانا", "verb", { agent: ahmad, theme: N("روٹی") }, { tense: "past" }), "احمد نے روٹی کھائی۔"],
  [C("کھانا", "verb", { agent: ahmad, theme: N("آم") }, { tense: "past" }), "احمد نے آم کھایا۔"],
  [C("پڑھنا", "verb", { agent: fatima, theme: N("کتابیں", "noun", "pl", { lemma: "کتاب" }) }, { tense: "past" }), "فاطمہ نے کتابیں پڑھیں۔"],
  [C("رہنا", "verb", { agent: fatima, location: N("گھر") }), "فاطمہ گھر میں رہتی ہے۔"],
  [C("جانا", "verb", { agent: pr("self") }, { tense: "future" }), "میں جاؤں گا۔"],
  [C("پڑھنا", "verb", { agent: fatima }, { tense: "future" }), "فاطمہ پڑھے گی۔"],
  [C("کھانا", "verb", { agent: ahmad, theme: N("روٹی") }, { act: "ask" }), "کیا احمد روٹی کھاتا ہے؟"],
  [C("دیکھنا", "verb", { agent: pr("self"), theme: fatima }, { tense: "past" }), "میں نے فاطمہ کو دیکھا۔"],
  [C("دیکھنا", "verb", { agent: ahmad, theme: pr("listener") }, { tense: "past", polarity: "negative" }), "احمد نے تمہیں نہیں دیکھا۔"],
  [C("دینا", "verb", { agent: ahmad, theme: N("پانی", "noun", "sg", { mass: true }), recipient: pr("self") }), "احمد مجھے پانی دیتا ہے۔"],
  [C("جانا", "verb", { agent: pr("listener"), companion: pr("self") }, { tense: "past" }), "تم میرے ساتھ گئے۔"],
  [C("کرنا", "verb", { agent: N("لڑکا"), theme: N("کام") }, { tense: "past" }), "لڑکے نے کام کیا۔"],
  [C("اچھا", "adjective", { agent: fatima }, { tense: "past", polarity: "negative" }), "فاطمہ اچھی نہیں تھی۔"],
  [C("اچھا", "adjective", { agent: ahmad }, { tense: "future" }), "احمد اچھا ہو گا۔"],
  [C("کھانا", "verb", { agent: pr("listener"), theme: N("سیب") }, { modality: "possible", act: "ask" }), "کیا تم سیب کھا سکتے ہو؟"],
  [C("لینا", "verb", { agent: pr("self"), theme: N("کتاب") }, { tense: "future" }), "میں کتاب لوں گا۔"],
  [C("پڑھنا", "verb", { agent: pr("listener"), theme: N("کتاب") }, { tense: "past" }), "تم نے کتاب پڑھی۔"],
  [C("رہنا", "verb", { agent: ahmad, location: N("کمرہ") }, { tense: "future", polarity: "negative" }), "احمد کمرے میں نہیں رہے گا۔"],
  [C("کرنا", "verb", { agent: ahmad, theme: N("بات"), source: pr("self") }), "احمد مجھ سے بات کرتا ہے۔"],
  [C("کرنا", "verb", { agent: ahmad, theme: N("کام") }, { tense: "past", act: "ask" }), "کیا احمد نے کام کیا؟"],
];

const xm = N("小明", "name"), xh = N("丽丽", "name");
const chinese: [Clause, string][] = [
  [C("吃", "verb", { agent: xm, theme: N("米饭") }), "小明吃米饭。"],
  [C("看", "verb", { agent: pr("self"), theme: N("报纸") }), "我看报纸。"],
  [C("喝", "verb", { agent: pr("listener"), theme: N("咖啡") }), "你喝咖啡。"],
  [C("吃", "verb", { agent: xm, theme: N("米饭"), location: N("家") }), "小明在家吃米饭。"],
  [C("切", "verb", { agent: xh, theme: N("面包"), instrument: N("刀") }), "丽丽用刀切面包。"],
  [C("去", "verb", { agent: pr("self"), theme: N("商店"), companion: xm }), "我跟小明去商店。"],
  [C("来", "verb", { agent: xh, source: N("北京", "name") }), "丽丽从北京来。"],
  [C("寄", "verb", { agent: xm, theme: N("书"), recipient: xh }), "小明给丽丽寄书。"],
  [C("买", "verb", { agent: xm, theme: N("花"), beneficiary: pr("listener") }), "小明为你买花。"],
  [C("去", "verb", { agent: xm, goal: N("学校") }), "小明到学校去。"],
  [C("高兴", "adjective", { agent: xm }), "小明很高兴。"],
  [C("老师", "noun", { agent: xm }), "小明是老师。"],
  [C("吃", "verb", { agent: xm, theme: N("鱼") }, { polarity: "negative" }), "小明不吃鱼。"],
  [C("老师", "noun", { agent: xm }, { polarity: "negative" }), "小明不是老师。"],
  [C("高兴", "adjective", { agent: xh }, { polarity: "negative" }), "丽丽不高兴。"],
  [C("喜欢", "verb", { agent: pr("listener"), theme: N("咖啡") }, { modality: "possible" }), "你可能喜欢咖啡。"],
  [C("吃", "verb", { agent: xm, theme: N("苹果") }, { tense: "past" }), "小明吃了苹果。"],
  [C("看", "verb", { agent: pr("self"), theme: N("报纸") }, { tense: "past", polarity: "negative" }), "我没看报纸。"],
  [C("来", "verb", { agent: xh }, { tense: "future" }), "丽丽会来。"],
  [C("去", "verb", { agent: pr("self"), theme: N("商店") }, { tense: "future", polarity: "negative" }), "我不会去商店。"],
  [C("吃", "verb", { agent: pr("listener"), theme: N("米饭") }, { act: "ask" }), "你吃米饭吗？"],
  [C("看", "verb", { agent: xm, theme: pr("self") }), "小明看我。"],
  [C("看", "verb", { agent: pr("self"), theme: pr("listener") }), "我看你。"],
  [C("老师", "noun", { agent: xm }, { tense: "future" }), "小明会是老师。"],
  [C("吃", "verb", { agent: xh, theme: N("米饭"), location: N("家") }, { tense: "past", polarity: "negative" }), "丽丽没在家吃米饭。"],
  [C("去", "verb", { agent: pr("listener"), companion: pr("self") }, { tense: "future", act: "ask" }), "你会跟我去吗？"],
  [C("吃", "verb", { agent: N("猫", "noun", "pl"), theme: N("鱼") }), "猫吃鱼。"],
  [C("买", "verb", { agent: xm, theme: N("苹果"), location: N("商店") }, { tense: "past" }), "小明在商店买了苹果。"],
  [C("高兴", "adjective", { agent: pr("listener") }, { act: "ask" }), "你很高兴吗？"],
  [C("高兴", "adjective", { agent: pr("self") }, { tense: "future" }), "我会很高兴。"],
  [C("看", "verb", { agent: xh, theme: xm }, { tense: "past", act: "ask" }), "丽丽看了小明吗？"],
];

/* Does a read word stand for the noun phrase that was said? */
const same = (lang: string, word: string | undefined, np: NounPhrase, pronoun?: string) => {
  if (np.kind === "pronoun") return pronoun === np.pronoun;
  if (!word) return false;
  const want = (np.lemma ?? np.word).toLocaleLowerCase();
  return word === np.word.toLocaleLowerCase() || word === want || lemmatize(PACKS[lang], word).some(l => l.lemma === want);
};

function roundTrip(lang: string, c: Clause) {
  const s = say(lang, c);
  expect(s, JSON.stringify(c)).not.toMatch(/^ERROR/);
  const shape = read(lang, s);
  expect(shape, s).toBeDefined();
  if (!shape) return;
  expect(shape.leftover, s).toEqual([]);
  expect([shape.polarity, shape.modality, shape.act, shape.tense], s).toEqual([c.polarity, c.modality, c.act, c.tense]);
  expect(same(lang, shape.subject?.word, c.args.agent, shape.subject?.pronoun), s + " subject").toBe(true);
  const pred = shape.predicate?.word ?? "";
  if (c.predicate.kind === "verb") expect(lemmatize(PACKS[lang], pred).some(l => l.lemma === c.predicate.lemma), s + " verb").toBe(true);
  else expect(pred === c.predicate.lemma || lemmatize(PACKS[lang], pred).some(l => l.lemma === c.predicate.lemma), s + " predicate").toBe(true);
  if (c.args.theme) expect(same(lang, shape.object?.word, c.args.theme, shape.object?.pronoun), s + " object").toBe(true);
  else expect(shape.object, s).toBeUndefined();
  const obliques = Object.keys(c.args).filter(r => r !== "agent" && r !== "theme");
  expect(shape.obliques.length, s).toBe(obliques.length);
  for (const r of obliques) expect(shape.obliques.some(o => same(lang, o.word, c.args[r], o.pronoun)), s + " " + r).toBe(true);
}

const TENSES = ["present", "past", "future"] as const;
const POLARITIES = ["positive", "negative"] as const;
const MODALITIES = ["asserted", "possible"] as const;
const ACTS = ["state", "ask"] as const;

describe("grammar packs for Bengali, Urdu and Chinese", () => {
  it("pass validation", () => {
    for (const lang of ["bn", "ur", "zh"]) expect(validPack(PACKS[lang]), lang).toBe(true);
  });
});

describe("Bengali pack", () => {
  it("says hand-checked sentences", () => {
    expect(bengali.length).toBeGreaterThanOrEqual(25);
    for (const [c, want] of bengali) expect(say("bn", c)).toBe(nfc(want));
  });
  it("reads back what it says", () => { for (const [c] of bengali) roundTrip("bn", c); });
  it("reads back a grid of clauses", () => {
    const subjects = [ram, pr("self"), pr("listener"), N("ছেলে"), N("আমগুলো", "noun", "pl", { lemma: "আম" })];
    const others: Record<string, NounPhrase>[] = [{}, { theme: N("বই") }, { theme: sita }, { theme: pr("self") }, { location: N("ঘর") },
      { theme: N("ভাত"), recipient: N("শিক্ষক") }, { companion: sita }, { source: N("ঢাকা", "name") }, { theme: N("আম"), instrument: N("ছুরি") }];
    const verb = (r: Record<string, NounPhrase>) => r.recipient ? "দে" : r.instrument ? "কাট" : r.theme ? "দেখ" : r.location ? "থাক" : r.source ? "আস" : "যা";
    let n = 0;
    for (const agent of subjects) for (const rest of others) for (const tense of TENSES) for (const polarity of POLARITIES)
      for (const modality of MODALITIES) for (const act of ACTS) { roundTrip("bn", C(verb(rest), "verb", { agent, ...rest }, { tense, polarity, modality, act })); n++; }
    for (const agent of subjects) for (const [lemma, kind] of [["ভালো", "adjective"], ["শিক্ষক", "noun"]] as const)
      for (const tense of TENSES) for (const polarity of POLARITIES) { roundTrip("bn", C(lemma, kind, { agent }, { tense, polarity })); n++; }
    expect(n).toBeGreaterThan(300);
  });
  it("reads a locative as a location, and a first word that looks like one as the subject", () => {
    expect(read("bn", nfc("ছেলে ঘরে থাকে।"))).toMatchObject({ subject: { word: nfc("ছেলে") }, obliques: [{ prep: "-loc", word: nfc("ঘরে") }], leftover: [] });
    expect(read("bn", nfc("ছেলে ভাত খায়।"))).toMatchObject({ subject: { word: nfc("ছেলে") }, object: { word: nfc("ভাত") }, obliques: [] });
  });
  it("only reads its own script, and keeps romanised Bengali away from the pack", () => {
    expect(packFor("bn", "ami bhat khai")).toBeUndefined();
    expect(packFor("bn", nfc("রাম ভাত খায়।"))).toBe(PACKS.bn);
    expect(read("bn", nfc("राम रोटी खाता है।"))?.leftover.length ?? 1).toBeGreaterThan(0);
  });
});

describe("Urdu pack", () => {
  it("says hand-checked sentences, ergative past included", () => {
    expect(urdu.length).toBeGreaterThanOrEqual(25);
    for (const [c, want] of urdu) expect(say("ur", c)).toBe(nfc(want));
  });
  it("reads back what it says", () => { for (const [c] of urdu) roundTrip("ur", c); });
  it("reads back a grid of clauses", () => {
    const subjects = [ahmad, pr("self"), pr("listener"), N("لڑکے", "noun", "pl", { lemma: "لڑکا" }), N("لڑکی")];
    const others: Record<string, NounPhrase>[] = [{}, { theme: N("کتاب") }, { theme: fatima }, { theme: N("آم") }, { location: N("کمرہ") },
      { theme: N("پانی", "noun", "sg", { mass: true }), recipient: N("لڑکا") }, { companion: fatima }, { source: N("لاہور", "name") }];
    const verb = (r: Record<string, NounPhrase>) => r.theme || r.recipient ? "دینا" : r.location ? "رہنا" : r.source ? "آنا" : "جانا";
    let n = 0;
    for (const agent of subjects) for (const rest of others) for (const tense of TENSES) for (const polarity of POLARITIES)
      for (const modality of MODALITIES) for (const act of ACTS) { roundTrip("ur", C(verb(rest), "verb", { agent, ...rest }, { tense, polarity, modality, act })); n++; }
    for (const agent of subjects) for (const [lemma, kind] of [["اچھا", "adjective"], ["استاد", "noun"]] as const)
      for (const tense of TENSES) for (const polarity of POLARITIES) { roundTrip("ur", C(lemma, kind, { agent }, { tense, polarity })); n++; }
    expect(n).toBeGreaterThan(300);
  });
  it("reads میں as the speaker and as the location, and کیا as the question word and the past of کرنا", () => {
    expect(read("ur", nfc("میں کمرے میں رہتا ہوں۔"))).toMatchObject({ subject: { pronoun: "self" }, obliques: [{ prep: "میں", word: nfc("کمرے") }], leftover: [] });
    expect(read("ur", nfc("کیا میں نے کام کیا؟"))).toMatchObject({ act: "ask", tense: "past", subject: { pronoun: "self" }, object: { word: nfc("کام") }, leftover: [] });
  });
  it("only reads its own script", () => {
    expect(packFor("ur", nfc("राम रोटी खाता है।"))).toBeUndefined();
    expect(packFor("hi", nfc("احمد روٹی کھاتا ہے۔"))).toBeUndefined();
  });
});

describe("Chinese pack", () => {
  it("says hand-checked sentences", () => {
    expect(chinese.length).toBeGreaterThanOrEqual(25);
    for (const [c, want] of chinese) expect(say("zh", c)).toBe(nfc(want));
  });
  it("reads back what it says", () => { for (const [c] of chinese) roundTrip("zh", c); });
  it("reads back a grid of clauses", () => {
    const subjects = [xm, pr("self"), pr("listener"), N("猫", "noun", "pl"), N("老师")];
    const others: Record<string, NounPhrase>[] = [{}, { theme: N("报纸") }, { theme: xh }, { theme: pr("self") }, { location: N("家") },
      { theme: N("书"), recipient: xh }, { companion: xh }, { source: N("北京", "name") }, { theme: N("面包"), instrument: N("刀") },
      { goal: N("学校") }, { theme: N("花"), beneficiary: pr("listener") }, { topic: N("历史") }];
    const verb = (r: Record<string, NounPhrase>) => r.recipient ? "寄" : r.instrument ? "切" : r.beneficiary ? "买" : r.theme ? "看" :
      r.location ? "吃" : r.topic ? "说话" : r.companion || r.goal ? "去" : "来";
    let n = 0;
    for (const agent of subjects) for (const rest of others) for (const tense of TENSES) for (const polarity of POLARITIES)
      for (const modality of MODALITIES) for (const act of ACTS) {
        const c = C(verb(rest), "verb", { agent, ...rest }, { tense, polarity, modality, act });
        if (modality === "possible" && tense !== "present") { expect(say("zh", c)).toMatch(/^ERROR/); continue; }
        roundTrip("zh", c); n++;
      }
    for (const agent of subjects) for (const [lemma, kind] of [["高兴", "adjective"], ["老师", "noun"]] as const)
      for (const tense of TENSES) for (const polarity of POLARITIES) for (const act of ACTS) {
        const c = C(lemma, kind, { agent }, { tense, polarity, act });
        if (tense === "past") { expect(say("zh", c)).toMatch(/^ERROR/); continue; }
        roundTrip("zh", c); n++;
      }
    expect(n).toBeGreaterThan(300);
  });
  it("reads 了 and 没 whether the segmenter joins them to a word or not", () => {
    for (const keys of [["小明", "吃了", "苹果"], ["小明", "吃", "了", "苹果"]]) {
      expect(readClause(PACKS.zh, keys, false)).toMatchObject({ subject: { word: "小明" }, predicate: { word: "吃" }, object: { word: "苹果" }, tense: "past", leftover: [] });
    }
    for (const keys of [["我没", "吃", "苹果"], ["我", "没", "吃", "苹果"], ["我", "没吃", "苹果"]]) {
      expect(readClause(PACKS.zh, keys, false)).toMatchObject({ subject: { pronoun: "self" }, predicate: { word: "吃" }, tense: "past", polarity: "negative", leftover: [] });
    }
    expect(readClause(PACKS.zh, ["小明", "在家", "吃", "米饭"], false)).toMatchObject({ obliques: [{ prep: "在", word: "家" }], object: { word: "米饭" } });
  });
  it("puts obliques after the negation and modals", () => {
    expect(say("zh", C("吃", "verb", { agent: pr("self"), theme: N("米饭"), location: N("家") }, { tense: "future", polarity: "negative" }))).toBe("我不会在家吃米饭。");
  });
  it("only reads its own script", () => {
    expect(packFor("zh", "Sara come pan.")).toBeUndefined();
    expect(packFor("zh", "小明吃米饭。")).toBe(PACKS.zh);
  });
});

let id = 0;
const M = (predicate: string, roles: Record<string, string>, more: Partial<LangMeaning> = {}): LangMeaning =>
  ({ predicate, roles, polarity: "positive", modality: "asserted", act: "state", ...more });
const utter = (lang: string, text: string, meaning: LangMeaning): LanguageObservation =>
  ({ id: "t" + (id++), kind: "utterance", ref: { source: "s", revision: "1", span: "y" + id }, origin: "document", lang, text: nfc(text), meaning });

function taught(lang: string, people: [string, string][], foods: [string, string][], verbs: [string, string][], make: (p: string, v: string, f: string) => string) {
  const out: LanguageObservation[] = [];
  for (const [pw, p] of people) for (const [vw, v] of verbs) for (const [fw, f] of foods) {
    if (p === people[people.length - 1][1] && f === foods[foods.length - 1][1]) continue;
    out.push(utter(lang, make(pw, vw, fw), M(v, { agent: p, theme: f })));
  }
  return out;
}
const model = (obs: LanguageObservation[]) => { const s = emptyLanguageState(); s.observations.push(...obs); return new LanguageModel(s); };
function parsed(m: LanguageModel, text: string, lang: string) {
  const p = m.parse(nfc(text), { lang });
  if (p.state !== "parsed") throw new Error(text + ": " + p.state);
  return p.meaning;
}
function realizes(lang: string, obs: LanguageObservation[], cases: [LangMeaning, string][]) {
  const m = model(obs), check = new MeaningChecker(obs);
  for (const [meaning, want] of cases) {
    const r = m.realize(meaning, lang);
    expect(r.state === "realized" ? r.text : r.state).toBe(nfc(want));
    expect(check.check(lang, nfc(want), meaning)).toEqual({ ok: true });
  }
}

const bengaliTaught = () => taught("bn", [["রাম", "p-ram"], ["সীতা", "p-sita"], ["রিনা", "p-rina"], ["করিম", "p-karim"]],
  [["ভাত", "t-rice"], ["মাছ", "t-fish"], ["আম", "t-mango"], ["রুটি", "t-bread"]],
  [["খায়", "v-eat"], ["চায়", "v-want"], ["দেখে", "v-see"]], (p, v, f) => `${p} ${f} ${v}।`);
const female = new Set(["فاطمہ", "عائشہ"]);
const urduTaught = () => taught("ur", [["احمد", "p-ahmad"], ["فاطمہ", "p-fatima"], ["علی", "p-ali"], ["عائشہ", "p-aisha"]],
  [["روٹی", "t-bread"], ["دودھ", "t-milk"], ["چاول", "t-rice"], ["مچھلی", "t-fish"]],
  [["کھاتا", "v-eat"], ["خریدتا", "v-buy"], ["چاہتا", "v-want"]], (p, v, f) => `${p} ${f} ${female.has(p) ? v.replace(/تا$/, "تی") : v} ہے۔`);
const chineseTaught = () => taught("zh", [["小明", "p-xiaoming"], ["丽丽", "p-lili"], ["大卫", "p-david"], ["玛丽", "p-mary"]],
  [["米饭", "t-rice"], ["面包", "t-bread"], ["苹果", "t-apple"], ["鱼", "t-fish"]],
  [["吃", "v-eat"], ["买", "v-buy"], ["要", "v-want"]], (p, v, f) => `${p}${v}${f}。`);

describe("language model with the Bengali, Urdu and Chinese packs", () => {
  it("parses new Bengali sentences with the pack", () => {
    const m = model(bengaliTaught());
    expect(parsed(m, "করিম কি রুটি খেল?", "bn")).toMatchObject({ predicate: "v-eat", roles: { agent: "p-karim", theme: "t-bread" }, act: "ask", tense: "past" });
    expect(parsed(m, "রিনা মাছ খেতে পারে।", "bn")).toMatchObject({ predicate: "v-eat", roles: { agent: "p-rina", theme: "t-fish" }, modality: "possible" });
    expect(parsed(m, "সীতা আম চায় না।", "bn")).toMatchObject({ predicate: "v-want", polarity: "negative" });
  });
  it("realizes new Bengali meanings that pass the meaning check", () => {
    realizes("bn", bengaliTaught(), [
      [M("v-eat", { agent: "p-karim", theme: "t-bread" }, { tense: "past" }), "করিম রুটি খেল।"],
      [M("v-want", { agent: "p-rina", theme: "t-fish" }, { polarity: "negative", act: "ask" }), "রিনা কি মাছ চায় না?"],
      [M("v-eat", { agent: "self", theme: "t-rice" }, { tense: "future" }), "আমি ভাত খাব।"],
      [M("v-see", { agent: "p-sita", theme: "t-mango" }, { modality: "possible" }), "সীতা আম দেখতে পারে।"],
    ]);
  });
  it("parses new Urdu sentences with the pack", () => {
    const m = model(urduTaught());
    expect(parsed(m, "کیا عائشہ نے مچھلی کھائی؟", "ur")).toMatchObject({ predicate: "v-eat", roles: { agent: "p-aisha", theme: "t-fish" }, act: "ask", tense: "past" });
    expect(parsed(m, "علی چاول کھا سکتا ہے۔", "ur")).toMatchObject({ predicate: "v-eat", roles: { agent: "p-ali", theme: "t-rice" }, modality: "possible" });
    expect(parsed(m, "عائشہ مچھلی نہیں خریدتی۔", "ur")).toMatchObject({ predicate: "v-buy", polarity: "negative" });
  });
  it("realizes new Urdu meanings that pass the meaning check, with genders learned from use", () => {
    realizes("ur", urduTaught(), [
      [M("v-eat", { agent: "p-aisha", theme: "t-fish" }, { tense: "past" }), "عائشہ نے مچھلی کھائی۔"],
      [M("v-buy", { agent: "p-ali", theme: "t-rice" }, { polarity: "negative", act: "ask" }), "کیا علی چاول نہیں خریدتا؟"],
      [M("v-want", { agent: "self", theme: "t-milk" }, { tense: "future" }), "میں دودھ چاہوں گا۔"],
      [M("v-eat", { agent: "p-fatima", theme: "t-bread" }, { modality: "possible" }), "فاطمہ روٹی کھا سکتی ہے۔"],
    ]);
  });
  it("parses new Chinese sentences with the pack", () => {
    const m = model(chineseTaught());
    expect(parsed(m, "玛丽吃了鱼吗？", "zh")).toMatchObject({ predicate: "v-eat", roles: { agent: "p-mary", theme: "t-fish" }, act: "ask", tense: "past" });
    expect(parsed(m, "大卫不买苹果。", "zh")).toMatchObject({ predicate: "v-buy", roles: { agent: "p-david", theme: "t-apple" }, polarity: "negative" });
    expect(parsed(m, "玛丽可能要鱼。", "zh")).toMatchObject({ predicate: "v-want", roles: { agent: "p-mary", theme: "t-fish" }, modality: "possible" });
  });
  it("realizes new Chinese meanings that pass the meaning check", () => {
    realizes("zh", chineseTaught(), [
      [M("v-eat", { agent: "p-mary", theme: "t-fish" }, { tense: "past" }), "玛丽吃了鱼。"],
      [M("v-buy", { agent: "p-david", theme: "t-apple" }, { polarity: "negative", act: "ask" }), "大卫不买苹果吗？"],
      [M("v-eat", { agent: "self", theme: "t-rice" }, { tense: "future" }), "我会吃米饭。"],
      [M("v-eat", { agent: "p-xiaoming", theme: "t-bread" }, { modality: "possible" }), "小明可能吃面包。"],
    ]);
  });
  it("leaves romanised Bengali to the learned constructions, as before the pack", () => {
    const people = [["ram", "p-ram"], ["sita", "p-sita"], ["rina", "p-rina"], ["karim", "p-karim"]];
    const foods = [["bhat", "t-rice"], ["jol", "t-water"], ["mach", "t-fish"], ["ruti", "t-bread"]];
    const verbs = [["khay", "v-eat"], ["kene", "v-buy"], ["chay", "v-want"]];
    const obs: LanguageObservation[] = [];
    for (const [pw, p] of people) for (const [vw, v] of verbs) for (const [fw, f] of foods) {
      if (p === "p-karim" && f === "t-bread") continue;
      obs.push(utter("bn", `${pw} ${fw} ${vw}`, M(v, { agent: p, theme: f })));
    }
    const m = model(obs);
    const construction = "bn\u0001[\"{agent}\",\"{theme}\",\"{PRED}\"]";
    expect(m.identify("karim ruti khay").lang).toBe("bn");
    for (const [text, meaning] of [["karim ruti khay", M("v-eat", { agent: "p-karim", theme: "t-bread" })], ["sita mach kene", M("v-buy", { agent: "p-sita", theme: "t-fish" })],
      ["rina jol chay", M("v-want", { agent: "p-rina", theme: "t-water" })]] as const) {
      const p = m.parse(text, { lang: "bn" });
      expect(p.state === "parsed" ? [p.meaning, p.construction] : p.state).toEqual([meaning, construction]);
    }
    const r = m.realize(M("v-eat", { agent: "p-karim", theme: "t-bread" }), "bn");
    expect(r.state === "realized" ? r.text : r.state).toBe("karim ruti khay");
  });
});
