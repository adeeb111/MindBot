import { describe, expect, it } from "vitest";
import { PACKS, generate, lemmatize, packFor, readClause, validPack, type Clause, type NounPhrase } from "../src/developmental/grammar.ts";
import { tokenize } from "../src/developmental/script.ts";
import { LanguageModel, emptyLanguageState, type LangMeaning, type LanguageObservation } from "../src/developmental/language.ts";
import { MeaningChecker } from "../src/developmental/meaning-check.ts";

const nfc = (s: string) => s.normalize("NFC");
const N = (word: string, kind: NounPhrase["kind"] = "noun", number: NounPhrase["number"] = "sg", extra: Partial<NounPhrase> = {}): NounPhrase =>
  ({ word: nfc(word), kind, number, ...extra, ...(extra.lemma ? { lemma: nfc(extra.lemma) } : {}) });
const pr = (c: string): NounPhrase => ({ word: c, kind: "pronoun", number: "sg", pronoun: c });
const C = (lemma: string, kind: Clause["predicate"]["kind"], args: Record<string, NounPhrase>, f: Partial<Clause> = {}): Clause =>
  ({ predicate: { lemma: nfc(lemma), kind }, args, polarity: "positive", modality: "asserted", act: "state", tense: "present", ...f });
const say = (lang: string, c: Clause) => { const g = generate(PACKS[lang], c); return "error" in g ? "ERROR " + g.error : g.sentence; };
const read = (lang: string, s: string) => readClause(PACKS[lang], tokenize(s).map(t => t.key), /[?؟]$/.test(s));
const pl = (word: string, lemma: string) => N(word, "noun", "pl", { lemma });

const masha = N("Маша", "name"), ivan = N("Иван", "name"), petya = N("Петя", "name"), anna = N("Анна", "name");
const russian: [Clause, string][] = [
  [C("читать", "verb", { agent: masha, theme: N("книга") }), "Маша читает книгу."],
  [C("писать", "verb", { agent: ivan, theme: N("письмо") }), "Иван пишет письмо."],
  [C("давать", "verb", { agent: masha, theme: N("книга"), recipient: petya }), "Маша даёт книгу Пете."],
  [C("давать", "verb", { agent: N("учитель"), theme: pl("книги", "книга"), recipient: pl("ученики", "ученик") }), "Учитель даёт книги ученикам."],
  [C("резать", "verb", { agent: ivan, theme: N("хлеб"), instrument: N("нож") }), "Иван режет хлеб ножом."],
  [C("писать", "verb", { agent: ivan, theme: N("письмо"), instrument: N("ручка") }), "Иван пишет письмо ручкой."],
  [C("жить", "verb", { agent: ivan, location: N("город") }), "Иван живёт в городе."],
  [C("жить", "verb", { agent: pl("студенты", "студент"), location: N("общежитие") }), "Студенты живут в общежитии."],
  [C("писать", "verb", { agent: pr("self"), location: N("тетрадь") }), "Я пишу в тетради."],
  [C("идти", "verb", { agent: masha, goal: N("школа") }), "Маша идёт в школу."],
  [C("ходить", "verb", { agent: pr("self"), goal: N("парк") }), "Я хожу в парк."],
  [C("говорить", "verb", { agent: pr("self"), topic: ivan }), "Я говорю об Иване."],
  [C("говорить", "verb", { agent: masha, topic: N("книга") }), "Маша говорит о книге."],
  [C("гулять", "verb", { agent: masha, companion: ivan }), "Маша гуляет с Иваном."],
  [C("говорить", "verb", { agent: pr("self"), companion: petya }), "Я говорю с Петей."],
  [C("работать", "verb", { agent: pr("self"), companion: pr("listener") }), "Я работаю с тобой."],
  [C("получать", "verb", { agent: masha, theme: N("письмо"), source: N("брат") }), "Маша получает письмо от брата."],
  [C("покупать", "verb", { agent: ivan, theme: pl("цветы", "цветок"), beneficiary: N("мама") }), "Иван покупает цветы для мамы."],
  [C("покупать", "verb", { agent: ivan, theme: N("подарок"), beneficiary: pr("listener") }), "Иван покупает подарок для тебя."],
  [C("готовить", "verb", { agent: N("мама"), theme: N("суп"), beneficiary: pl("дети", "ребёнок") }), "Мама готовит суп для детей."],
  [C("давать", "verb", { agent: ivan, theme: N("яблоко"), recipient: pr("self") }), "Иван даёт яблоко мне."],
  [C("добрый", "adjective", { agent: masha }), "Маша добрая."],
  [C("весёлый", "adjective", { agent: pl("девочки", "девочка") }), "Девочки весёлые."],
  [C("добрый", "adjective", { agent: masha }, { tense: "past" }), "Маша была доброй."],
  [C("открытый", "adjective", { agent: N("окно") }, { tense: "past" }), "Окно было открытым."],
  [C("большой", "adjective", { agent: N("дом") }, { tense: "future" }), "Дом будет большим."],
  [C("врач", "noun", { agent: pr("self") }), "Я врач."],
  [C("врач", "noun", { agent: pr("self") }, { polarity: "negative" }), "Я не врач."],
  [C("врач", "noun", { agent: ivan }, { tense: "past" }), "Иван был врачом."],
  [C("учитель", "noun", { agent: pr("listener") }, { tense: "past" }), "Ты был учителем."],
  [C("врач", "noun", { agent: masha }, { tense: "future" }), "Маша будет врачом."],
  [C("видеть", "verb", { agent: masha, theme: ivan }, { tense: "past", polarity: "negative" }), "Маша не видела Ивана."],
  [C("любить", "verb", { agent: pr("listener"), theme: masha }, { act: "ask" }), "Ты любишь Машу?"],
  [C("любить", "verb", { agent: pr("self"), theme: pl("кошки", "кошка") }), "Я люблю кошек."],
  [C("видеть", "verb", { agent: ivan, theme: pr("listener") }), "Иван видит тебя."],
  [C("видеть", "verb", { agent: masha, theme: pr("self") }), "Маша видит меня."],
  [C("читать", "verb", { agent: pr("listener"), theme: N("газета") }, { modality: "possible", act: "ask" }), "Ты можешь читать газету?"],
  [C("петь", "verb", { agent: anna }, { modality: "possible" }), "Анна может петь."],
  [C("спать", "verb", { agent: masha }, { modality: "possible", polarity: "negative" }), "Маша не может спать."],
  [C("читать", "verb", { agent: pr("listener"), theme: N("книга") }, { modality: "possible", tense: "future" }), "Ты сможешь читать книгу."],
  [C("читать", "verb", { agent: masha, theme: N("книга") }, { tense: "past", act: "ask" }), "Маша читала книгу?"],
  [C("есть", "verb", { agent: N("кот"), theme: N("рыба") }, { tense: "past" }), "Кот ел рыбу."],
  [C("пить", "verb", { agent: N("девочка"), theme: N("молоко") }), "Девочка пьёт молоко."],
  [C("учить", "verb", { agent: pl("дети", "ребёнок"), theme: pl("слова", "слово") }), "Дети учат слова."],
  [C("писать", "verb", { agent: masha, theme: N("письмо") }, { tense: "future" }), "Маша будет писать письмо."],
  [C("спать", "verb", { agent: pl("мальчики", "мальчик") }, { tense: "future", polarity: "negative" }), "Мальчики не будут спать."],
  [C("идти", "verb", { agent: masha }, { tense: "past" }), "Маша шла."],
  [C("идти", "verb", { agent: pr("self") }, { tense: "past" }), "Я шёл."],
];

const mo = N("محمد", "name"), fa = N("فاطمة", "name"), ali = N("علي", "name");
const tullab = pl("الطلاب", "الطالب"), talibat = pl("الطالبات", "الطالبة"), awlad = pl("الأولاد", "الولد"), rijal = pl("الرجال", "الرجل");
const letter = N("الرسالة"), lesson = N("الدرس");
const arabic: [Clause, string][] = [
  [C("كتب", "verb", { agent: mo, theme: letter }), "محمد يكتب الرسالة."],
  [C("كتب", "verb", { agent: fa, theme: letter }), "فاطمة تكتب الرسالة."],
  [C("كتب", "verb", { agent: mo, theme: letter }, { tense: "past" }), "محمد كتب الرسالة."],
  [C("كتب", "verb", { agent: fa, theme: letter }, { tense: "past" }), "فاطمة كتبت الرسالة."],
  [C("كتب", "verb", { agent: pr("listener"), theme: letter }), "أنت تكتب الرسالة."],
  [C("كتب", "verb", { agent: pr("self"), theme: letter }, { tense: "past" }), "أنا كتبت الرسالة."],
  [C("كتب", "verb", { agent: tullab, theme: lesson }), "الطلاب يكتبون الدرس."],
  [C("كتب", "verb", { agent: talibat, theme: lesson }), "الطالبات يكتبن الدرس."],
  [C("كتب", "verb", { agent: tullab, theme: lesson }, { tense: "future", polarity: "negative" }), "الطلاب لن يكتبوا الدرس."],
  [C("كتب", "verb", { agent: mo, theme: letter }, { tense: "future" }), "محمد سوف يكتب الرسالة."],
  [C("كتب", "verb", { agent: mo, theme: letter }, { polarity: "negative" }), "محمد لا يكتب الرسالة."],
  [C("كتب", "verb", { agent: mo, theme: letter }, { tense: "past", polarity: "negative" }), "محمد ما كتب الرسالة."],
  [C("كتب", "verb", { agent: mo, theme: letter }, { modality: "possible" }), "محمد قد يكتب الرسالة."],
  [C("كتب", "verb", { agent: mo, theme: letter }, { act: "ask" }), "هل محمد يكتب الرسالة؟"],
  [C("كتب", "verb", { agent: tullab, theme: lesson }, { tense: "past", act: "ask" }), "هل الطلاب كتبوا الدرس؟"],
  [C("كتب", "verb", { agent: mo, theme: letter, recipient: fa }), "محمد يكتب الرسالة إلى فاطمة."],
  [C("كتب", "verb", { agent: mo, theme: letter, instrument: N("القلم") }), "محمد يكتب الرسالة باستخدام القلم."],
  [C("عرف", "verb", { agent: mo, theme: pr("self") }), "محمد يعرفني."],
  [C("عرف", "verb", { agent: fa, theme: pr("listener") }), "فاطمة تعرفك."],
  [C("شكر", "verb", { agent: awlad, theme: pr("listener") }, { tense: "past" }), "الأولاد شكروك."],
  [C("رأى", "verb", { agent: mo, theme: pr("self") }), "محمد يراني."],
  [C("رأى", "verb", { agent: mo, theme: pr("self") }, { tense: "past" }), "محمد رآني."],
  [C("سعيد", "adjective", { agent: mo }), "محمد سعيد."],
  [C("سعيد", "adjective", { agent: fa }), "فاطمة سعيدة."],
  [C("سعيد", "adjective", { agent: fa }, { tense: "past" }), "فاطمة كانت سعيدة."],
  [C("سعيد", "adjective", { agent: mo }, { tense: "past" }), "محمد كان سعيدا."],
  [C("سعيد", "adjective", { agent: mo }, { tense: "past", polarity: "negative" }), "محمد لم يكن سعيدا."],
  [C("سعيد", "adjective", { agent: mo }, { tense: "future", polarity: "negative" }), "محمد لن يكون سعيدا."],
  [C("سعيد", "adjective", { agent: pr("self") }, { polarity: "negative" }), "أنا لست سعيدا."],
  [C("سعيد", "adjective", { agent: pr("listener") }, { act: "ask" }), "هل أنت سعيد؟"],
  [C("مشغول", "adjective", { agent: talibat }, { tense: "future" }), "الطالبات سيكن مشغولات."],
  [C("سعيد", "adjective", { agent: mo }, { modality: "possible" }), "محمد قد يكون سعيدا."],
  [C("طالب", "noun", { agent: mo }), "محمد طالب."],
  [C("طالب", "noun", { agent: awlad }, { tense: "past" }), "الأولاد كانوا طلابا."],
  [C("ذهب", "verb", { agent: mo, goal: N("المدرسة") }), "محمد يذهب إلى المدرسة."],
  [C("جلس", "verb", { agent: mo, location: N("البيت") }), "محمد يجلس في البيت."],
  [C("جلس", "verb", { agent: fa, companion: pr("listener") }), "فاطمة تجلس معك."],
  [C("سمع", "verb", { agent: mo, topic: N("الحادث") }), "محمد يسمع عن الحادث."],
  [C("طبخ", "verb", { agent: fa, theme: N("الطعام"), beneficiary: awlad }), "فاطمة تطبخ الطعام من أجل الأولاد."],
  [C("خرج", "verb", { agent: ali, source: N("البيت") }, { tense: "past" }), "علي خرج من البيت."],
  [C("أكل", "verb", { agent: pr("self"), theme: N("الخبز") }), "أنا آكل الخبز."],
  [C("قال", "verb", { agent: rijal, theme: N("الحقيقة") }, { tense: "future", polarity: "negative" }), "الرجال لن يقولوا الحقيقة."],
  [C("نام", "verb", { agent: mo, location: N("البيت") }, { tense: "past" }), "محمد نام في البيت."],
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
const POLARITY = ["positive", "negative"] as const;

describe("Russian pack", () => {
  it("is a valid pack", () => { expect(validPack(PACKS.ru)).toBe(true); });
  it("says hand-checked sentences", () => {
    expect(russian.length).toBeGreaterThanOrEqual(30);
    for (const [c, want] of russian) expect(say("ru", c)).toBe(nfc(want));
  });
  it("reads back what it says", () => { for (const [c] of russian) roundTrip("ru", c); });
  it("reads the role of a bare case and of a preposition", () => {
    const give = read("ru", "Маша даёт книгу Пете.");
    expect(give?.object?.word).toBe("книгу");
    expect(give?.obliques).toEqual([{ prep: "*dat", word: "пете", article: false }]);
    expect(read("ru", "Иван режет хлеб ножом.")?.obliques[0]?.prep).toBe("*ins");
    expect(read("ru", "Я говорю об Иване.")?.obliques[0]).toMatchObject({ prep: "о", word: "иване" });
    expect(read("ru", "Маша видела Ивана.")?.agreement).toEqual({ with: "subject", genders: ["f"] });
  });
  it("finds lemmas of verbs, nouns, cases and adjectives", () => {
    const has = (w: string, lemma: string) => lemmatize(PACKS.ru, nfc(w)).some(l => l.lemma === nfc(lemma));
    for (const [w, l] of [["читаю", "читать"], ["говорят", "говорить"], ["хожу", "ходить"], ["люблю", "любить"], ["вижу", "видеть"], ["учат", "учить"],
      ["рисую", "рисовать"], ["даёт", "давать"], ["шла", "идти"], ["пьют", "пить"], ["ела", "есть"], ["писала", "писать"], ["книгу", "книга"], ["книги", "книга"],
      ["ножом", "нож"], ["Пете", "Петя"], ["Ивана", "Иван"], ["ночи", "ночь"], ["городе", "город"], ["добрая", "добрый"], ["доброй", "добрый"],
      ["хорошее", "хороший"], ["большие", "большой"], ["синяя", "синий"], ["детей", "ребёнок"]] as const) expect(has(w, l), w).toBe(true);
  });
  it("reads back a grid of clauses", () => {
    const subjects = [masha, pr("self"), pr("listener"), pl("кошки", "кошка"), N("окно")];
    const others: Record<string, NounPhrase>[] = [{}, { theme: N("книга") }, { theme: ivan }, { theme: pr("self") }, { location: N("город") },
      { theme: N("хлеб"), recipient: N("брат") }, { theme: N("письмо"), instrument: N("ручка") }, { companion: anna }, { topic: N("окно") }];
    let n = 0;
    for (const agent of subjects) for (const rest of others) for (const tense of TENSES) for (const polarity of POLARITY)
      for (const modality of ["asserted", "possible"] as const) for (const act of ["state", "ask"] as const) {
        if (rest.theme?.pronoun && agent.pronoun === "self") continue;
        roundTrip("ru", C("покупать", "verb", { agent, ...rest }, { tense, polarity, modality, act })); n++;
      }
    for (const agent of subjects) for (const [lemma, kind] of [["добрый", "adjective"], ["хороший", "adjective"], ["врач", "noun"]] as const)
      for (const tense of TENSES) for (const polarity of POLARITY) for (const modality of ["asserted", "possible"] as const) {
        roundTrip("ru", C(lemma, kind, { agent }, { tense, polarity, modality })); n++;
      }
    expect(n).toBeGreaterThan(400);
  });
});

describe("Arabic pack", () => {
  it("is a valid pack", () => { expect(validPack(PACKS.ar)).toBe(true); });
  it("says hand-checked sentences", () => {
    expect(arabic.length).toBeGreaterThanOrEqual(30);
    for (const [c, want] of arabic) expect(say("ar", c)).toBe(nfc(want));
  });
  it("reads back what it says", () => { for (const [c] of arabic) roundTrip("ar", c); });
  it("reads object suffixes and the accusative predicate", () => {
    expect(read("ar", "الأولاد لن يشكروني.")).toMatchObject({ object: { pronoun: "self" }, polarity: "negative", tense: "future", leftover: [] });
    expect(read("ar", "محمد قد لا يعرفك.")).toMatchObject({ object: { pronoun: "listener" }, modality: "possible", polarity: "negative" });
    expect(read("ar", "محمد ليس سعيدا.")).toMatchObject({ predicate: { word: "سعيدا" }, polarity: "negative" });
    expect(read("ar", "الطالبات كتبن الدرس.")?.agreement).toEqual({ with: "subject", genders: ["f"] });
  });
  it("finds lemmas of verbs, plurals and adjectives", () => {
    const has = (w: string, lemma: string) => lemmatize(PACKS.ar, nfc(w)).some(l => l.lemma === nfc(lemma));
    for (const [w, l] of [["يكتب", "كتب"], ["كتبوا", "كتب"], ["يكتبن", "كتب"], ["يقول", "قال"], ["رأت", "رأى"], ["آكل", "أكل"], ["الطلاب", "الطالب"],
      ["الطالبات", "الطالبة"], ["سعيدة", "سعيد"], ["سعيدين", "سعيد"], ["مشغولون", "مشغول"]] as const) expect(has(w, l), w).toBe(true);
  });
  it("reads back a grid of clauses", () => {
    const subjects = [mo, pr("self"), pr("listener"), talibat, tullab];
    const others: Record<string, NounPhrase>[] = [{}, { theme: letter }, { theme: fa }, { theme: pr("self") }, { location: N("البيت") },
      { theme: letter, recipient: N("الولد") }, { theme: lesson, instrument: N("القلم") }, { companion: ali }, { topic: N("الحادث") }];
    let n = 0;
    for (const agent of subjects) for (const rest of others) for (const tense of TENSES) for (const polarity of POLARITY)
      for (const modality of ["asserted", "possible"] as const) for (const act of ["state", "ask"] as const) {
        if (rest.theme?.pronoun && agent.pronoun === "self") continue;
        if (modality === "possible" && tense !== "present") continue;
        roundTrip("ar", C("كتب", "verb", { agent, ...rest }, { tense, polarity, modality, act })); n++;
      }
    for (const agent of subjects) for (const [lemma, kind] of [["سعيد", "adjective"], ["مشغول", "adjective"], ["طالب", "noun"]] as const)
      for (const tense of TENSES) for (const polarity of POLARITY) for (const modality of ["asserted", "possible"] as const) {
        if (modality === "possible" && tense !== "present") continue;
        roundTrip("ar", C(lemma, kind, { agent }, { tense, polarity, modality })); n++;
      }
    expect(n).toBeGreaterThan(400);
  });
  it("only reads its own script", () => {
    expect(packFor("ar", "Маша читает книгу.")).toBeUndefined();
    expect(packFor("ru", nfc("محمد يكتب الرسالة."))).toBeUndefined();
    expect(packFor("ru", "Sara come pan.")).toBeUndefined();
    expect(packFor("ru", "Маша читает книгу.")).toBe(PACKS.ru);
    expect(packFor("ar", nfc("محمد يكتب الرسالة."))).toBe(PACKS.ar);
  });
});

let id = 0;
const M = (predicate: string, roles: Record<string, string>, more: Partial<LangMeaning> = {}): LangMeaning =>
  ({ predicate, roles, polarity: "positive", modality: "asserted", act: "state", ...more });
const utter = (lang: string, text: string, meaning: LangMeaning): LanguageObservation =>
  ({ id: "ra" + (id++), kind: "utterance", ref: { source: "s", revision: "1", span: "x" + id }, origin: "document", lang, text: nfc(text), meaning });

function taught(lang: string, people: [string, string][], foods: [string, string][], verbs: [string, string][], make: (p: string, v: string, f: string) => string) {
  const out: LanguageObservation[] = [];
  for (const [pw, p] of people) for (const [vw, v] of verbs) for (const [fw, f] of foods) {
    if (p === people[people.length - 1][1] && f === foods[foods.length - 1][1]) continue;
    out.push(utter(lang, make(pw, vw, fw), M(v, { agent: p, theme: f })));
  }
  return out;
}
const russianTaught = () => taught("ru", [["Маша", "p-masha"], ["Иван", "p-ivan"], ["Анна", "p-anna"], ["Пётр", "p-petr"]],
  [["хлеб", "t-bread"], ["молоко", "t-milk"], ["суп", "t-soup"], ["рыбу", "t-fish"]],
  [["ест", "v-eat"], ["покупает", "v-buy"], ["любит", "v-love"]], (p, v, f) => `${p} ${v} ${f}.`);
const female = new Set(["فاطمة", "سارة"]);
const arabicTaught = () => taught("ar", [["محمد", "p-mohammed"], ["فاطمة", "p-fatima"], ["علي", "p-ali"], ["سارة", "p-sara"]],
  [["الخبز", "t-bread"], ["الحليب", "t-milk"], ["الأرز", "t-rice"], ["السمك", "t-fish"]],
  [["يأكل", "v-eat"], ["يطبخ", "v-cook"], ["يحمل", "v-carry"]], (p, v, f) => `${p} ${female.has(p) ? "ت" + v.slice(1) : v} ${f}.`);

describe("language model with the Russian and Arabic packs", () => {
  const model = (obs: LanguageObservation[]) => { const s = emptyLanguageState(); s.observations.push(...obs); return new LanguageModel(s); };
  it("parses new Russian sentences with the pack", () => {
    const m = model(russianTaught());
    const p = m.parse("Пётр ел рыбу?", { lang: "ru" });
    if (p.state !== "parsed") throw new Error("not parsed: " + p.state);
    expect(p.meaning).toMatchObject({ predicate: "v-eat", roles: { agent: "p-petr", theme: "t-fish" }, act: "ask", tense: "past" });
    const q = m.parse("Пётр не покупает рыбу.", { lang: "ru" });
    if (q.state !== "parsed") throw new Error("not parsed: " + q.state);
    expect(q.meaning).toMatchObject({ predicate: "v-buy", polarity: "negative" });
    const r = m.parse("Анна может есть суп.", { lang: "ru" });
    if (r.state !== "parsed") throw new Error("not parsed: " + r.state);
    expect(r.meaning).toMatchObject({ predicate: "v-eat", roles: { agent: "p-anna", theme: "t-soup" }, modality: "possible" });
  });
  it("realizes new Russian meanings that pass the meaning check", () => {
    const obs = russianTaught();
    const m = model(obs), check = new MeaningChecker(obs);
    const cases: [LangMeaning, string][] = [
      [M("v-eat", { agent: "p-petr", theme: "t-fish" }, { tense: "past" }), "Пётр ел рыбу."],
      [M("v-buy", { agent: "p-masha", theme: "t-bread" }, { tense: "past" }), "Маша покупала хлеб."],
      [M("v-buy", { agent: "p-anna", theme: "t-soup" }, { polarity: "negative", act: "ask" }), "Анна не покупает суп?"],
      [M("v-love", { agent: "self", theme: "t-milk" }, { tense: "future" }), "Я буду любить молоко."],
      [M("v-eat", { agent: "p-ivan", theme: "t-bread" }, { modality: "possible" }), "Иван может есть хлеб."],
    ];
    for (const [meaning, want] of cases) {
      const r = m.realize(meaning, "ru");
      expect(r.state === "realized" ? r.text : r.state).toBe(nfc(want));
      expect(check.check("ru", nfc(want), meaning)).toEqual({ ok: true });
    }
  });
  it("parses new Arabic sentences with the pack", () => {
    const m = model(arabicTaught());
    const p = m.parse(nfc("هل سارة أكلت السمك؟"), { lang: "ar" });
    if (p.state !== "parsed") throw new Error("not parsed: " + p.state);
    expect(p.meaning).toMatchObject({ predicate: "v-eat", roles: { agent: "p-sara", theme: "t-fish" }, act: "ask", tense: "past" });
    const q = m.parse(nfc("علي لا يطبخ الأرز."), { lang: "ar" });
    if (q.state !== "parsed") throw new Error("not parsed: " + q.state);
    expect(q.meaning).toMatchObject({ predicate: "v-cook", roles: { agent: "p-ali", theme: "t-rice" }, polarity: "negative" });
    const r = m.parse(nfc("فاطمة قد تأكل الخبز."), { lang: "ar" });
    if (r.state !== "parsed") throw new Error("not parsed: " + r.state);
    expect(r.meaning).toMatchObject({ predicate: "v-eat", roles: { agent: "p-fatima", theme: "t-bread" }, modality: "possible" });
  });
  it("realizes new Arabic meanings that pass the meaning check, with genders learned from use", () => {
    const obs = arabicTaught();
    const m = model(obs), check = new MeaningChecker(obs);
    const cases: [LangMeaning, string][] = [
      [M("v-eat", { agent: "p-ali", theme: "t-fish" }, { tense: "past" }), "علي أكل السمك."],
      [M("v-eat", { agent: "p-sara", theme: "t-fish" }, { tense: "past" }), "سارة أكلت السمك."],
      [M("v-cook", { agent: "p-sara", theme: "t-rice" }, { act: "ask" }), "هل سارة تطبخ الأرز؟"],
      [M("v-carry", { agent: "self", theme: "t-milk" }, { tense: "future" }), "أنا سوف أحمل الحليب."],
      [M("v-eat", { agent: "p-mohammed", theme: "t-bread" }, { modality: "possible" }), "محمد قد يأكل الخبز."],
    ];
    for (const [meaning, want] of cases) {
      const r = m.realize(meaning, "ar");
      expect(r.state === "realized" ? r.text : r.state).toBe(nfc(want));
      expect(check.check("ar", nfc(want), meaning)).toEqual({ ok: true });
    }
  });
});
