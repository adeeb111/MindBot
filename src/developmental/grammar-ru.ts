// Russian grammar pack (engine 2). Data only; see docs/GRAMMAR-PACKS.md for the format.
// Lemmas are infinitives (читать, говорить). Only я, ты, third person singular and third person plural forms are
// given. The speaker and the listener are taken as masculine (я читал) unless a pack user says otherwise.
//
// Limits:
// - Aspect is not modelled. Future is буду + infinitive and possible future is смогу + infinitive for every verb, so
//   a perfective verb (купить) gets a wrong future (буду купить). Reflexive verbs in -ся are not modelled.
// - Present forms come from rules by infinitive ending: -ать/-ять and -овать are first conjugation, -ить and -еть
//   second conjugation, with the usual consonant change in the first person (хожу, люблю, вижу, чищу). Verbs that
//   do not fit (first-conjugation -еть like уметь, second-conjugation -ать like держать, -ти and -чь verbs, and the
//   common irregulars) are listed. A verb not on the list gets the rule forms, which can be wrong. A form in -ит or
//   -ят is read first as an -ить verb (любит → любить), so an unlisted -еть verb learned from such a form (видит)
//   can be given the wrong infinitive.
// - ё is written where the ending is stressed in the listed verbs (пьёт, даёт). Forms spelled with е are not read.
//   Rule forms always write е (вернешь for вернёшь).
// - Noun gender: -а/-я feminine, -о/-е neuter, -ь masculine except -сть and a sibilant + ь, which are feminine, and
//   a list of exceptions; other nouns ending in a consonant are masculine. Names in -а/-я are feminine unless listed
//   (Петя, Саша, Никита are masculine).
// - Animacy is not inferred: a masculine noun's accusative is its nominative (стол), except for a listed set of
//   animate nouns (кота, брата, врача). Masculine names take the animate accusative (Ивана, Игоря).
// - Fleeting vowels (отец → отца, день → дня, девочка → девочек) are only right for listed nouns. The spelling after
//   ж ш ч щ ц follows one choice: instrumental -ом and -ей (ножом, Машей), so unstressed мужем and stressed свечой
//   come out wrong. The second locative (в лесу) and the dash in present noun-predicate sentences (Иван — врач) are
//   not made; with a pronoun subject (Я врач) no dash is needed.
// - Goal (в + accusative) and location (в + prepositional) share в. Both are said right, but a reader that maps an
//   adposition to a role takes the first, location.
// - With no object, a lone bare noun after the verb is read as the object even when its case is dative or
//   instrumental. With an object, the case decides (даёт книгу Пете).
// - во, со before some consonant clusters (во Франции, со стола) are not made; об before a vowel is.
import type { Pack2, Rule, Table } from "./grammar-engine.ts";

const C = "[бвгджзклмнпрстфхцчшщ]$";
/** One rule list per person: 1sg, 2sg, 3sg, 3pl. */
type Four = [Rule[], Rule[], Rule[], Rule[]];
const four = (when: string | undefined, cut: string, adds: [string, string, string, string]): Four =>
  adds.map(add => [{ ...(when ? { when } : {}), cut, add }]) as Four;
const join = (...parts: Four[]): Table => ({
  "1sg": parts.flatMap(p => p[0]), "2sg": parts.flatMap(p => p[1]), "3sg": parts.flatMap(p => p[2]), "3pl": parts.flatMap(p => p[3])
});

/* Second conjugation: the first person changes д→ж, т→ч, с→ш, з→ж, ст→щ, зд→зж, and a labial adds л; after ж ш ч щ
   the endings are у and ат. */
const second = (v: "и" | "е"): Four => {
  const e = v + "ть";
  return [
    [{ cut: "ст" + e, add: "щу" }, { cut: "зд" + e, add: "зжу" }, { cut: "д" + e, add: "жу" }, { cut: "т" + e, add: "чу" }, { cut: "с" + e, add: "шу" },
      { cut: "з" + e, add: "жу" }, { when: "[бпвфм]" + e + "$", cut: e, add: "лю" }, { when: "[жшчщ]" + e + "$", cut: e, add: "у" }, { cut: e, add: "ю" }],
    [{ cut: e, add: "ишь" }], [{ cut: e, add: "ит" }],
    [{ when: "[жшчщ]" + e + "$", cut: e, add: "ат" }, { cut: e, add: "ят" }]
  ];
};
const present = join(
  four(undefined, "овать", ["ую", "уешь", "ует", "уют"]),
  four("[цжшчщ]евать$", "евать", ["ую", "уешь", "ует", "уют"]),
  four(undefined, "евать", ["юю", "юешь", "юет", "юют"]),
  four("(да|ста|зна)вать$", "вать", ["ю", "ёшь", "ёт", "ют"]),
  four("нуть$", "уть", ["у", "ешь", "ет", "ут"]),
  four(undefined, "ыть", ["ою", "оешь", "оет", "оют"]),
  four("[ая]ть$", "ть", ["ю", "ешь", "ет", "ют"]),
  second("и"), second("е")
);
/* Past: the infinitive without ть, then л, ла, ло, ли by gender and number. */
const PAST = "[аяеиуы]ть$";
const past: Table = {
  "1sg.f": [{ when: PAST, cut: "ть", add: "ла" }], "2sg.f": [{ when: PAST, cut: "ть", add: "ла" }], "3sg.f": [{ when: PAST, cut: "ть", add: "ла" }],
  "3sg.n": [{ when: PAST, cut: "ть", add: "ло" }], "3pl": [{ when: PAST, cut: "ть", add: "ли" }], other: [{ when: PAST, cut: "ть", add: "л" }]
};

const p4 = (a: string, b: string, c: string, d: string) => ({ "1sg": a, "2sg": b, "3sg": c, "3pl": d });
const pst = (m: string, f: string, n: string, pl: string) => ({ other: m, "1sg.f": f, "2sg.f": f, "3sg.f": f, "3sg.n": n, "3pl": pl });

const IRREGULAR: Pack2["irregular"] = {
  быть: { present: p4("буду", "будешь", "будет", "будут"), past: pst("был", "была", "было", "были") },
  мочь: { present: p4("могу", "можешь", "может", "могут"), past: pst("мог", "могла", "могло", "могли"), future: p4("смогу", "сможешь", "сможет", "смогут") },
  есть: { present: p4("ем", "ешь", "ест", "едят"), past: pst("ел", "ела", "ело", "ели") },
  пить: { present: p4("пью", "пьёшь", "пьёт", "пьют") },
  бить: { present: p4("бью", "бьёшь", "бьёт", "бьют") },
  лить: { present: p4("лью", "льёшь", "льёт", "льют") },
  шить: { present: p4("шью", "шьёшь", "шьёт", "шьют") },
  жить: { present: p4("живу", "живёшь", "живёт", "живут") },
  идти: { present: p4("иду", "идёшь", "идёт", "идут"), past: pst("шёл", "шла", "шло", "шли") },
  нести: { present: p4("несу", "несёшь", "несёт", "несут"), past: pst("нёс", "несла", "несло", "несли") },
  везти: { present: p4("везу", "везёшь", "везёт", "везут"), past: pst("вёз", "везла", "везло", "везли") },
  писать: { present: p4("пишу", "пишешь", "пишет", "пишут") },
  резать: { present: p4("режу", "режешь", "режет", "режут") },
  сказать: { present: p4("скажу", "скажешь", "скажет", "скажут") },
  искать: { present: p4("ищу", "ищешь", "ищет", "ищут") },
  плакать: { present: p4("плачу", "плачешь", "плачет", "плачут") },
  спать: { present: p4("сплю", "спишь", "спит", "спят") },
  хотеть: { present: p4("хочу", "хочешь", "хочет", "хотят") },
  дать: { present: p4("дам", "дашь", "даст", "дадут") },
  брать: { present: p4("беру", "берёшь", "берёт", "берут") },
  взять: { present: p4("возьму", "возьмёшь", "возьмёт", "возьмут") },
  звать: { present: p4("зову", "зовёшь", "зовёт", "зовут") },
  ждать: { present: p4("жду", "ждёшь", "ждёт", "ждут") },
  ехать: { present: p4("еду", "едешь", "едет", "едут") },
  петь: { present: p4("пою", "поёшь", "поёт", "поют") },
  начать: { present: p4("начну", "начнёшь", "начнёт", "начнут") },
  понять: { present: p4("пойму", "поймёшь", "поймёт", "поймут") },
  бежать: { present: p4("бегу", "бежишь", "бежит", "бегут") },
  /* Second conjugation in -ать and -ять. */
  держать: { present: p4("держу", "держишь", "держит", "держат") },
  слышать: { present: p4("слышу", "слышишь", "слышит", "слышат") },
  лежать: { present: p4("лежу", "лежишь", "лежит", "лежат") },
  кричать: { present: p4("кричу", "кричишь", "кричит", "кричат") },
  молчать: { present: p4("молчу", "молчишь", "молчит", "молчат") },
  дышать: { present: p4("дышу", "дышишь", "дышит", "дышат") },
  стоять: { present: p4("стою", "стоишь", "стоит", "стоят") },
  /* First conjugation in -еть. */
  уметь: { present: p4("умею", "умеешь", "умеет", "умеют") },
  иметь: { present: p4("имею", "имеешь", "имеет", "имеют") },
  болеть: { present: p4("болею", "болеешь", "болеет", "болеют") },
  успеть: { present: p4("успею", "успеешь", "успеет", "успеют") },
  жалеть: { present: p4("жалею", "жалеешь", "жалеет", "жалеют") },
  греть: { present: p4("грею", "греешь", "греет", "греют") }
};

/* Nouns. Rules go by the ending of the nominative singular; keys with ".f" hold the feminine -ь class (ночь). */
const plural: Rule[] = [{ when: "[кгхжшчщ]а$", cut: "а", add: "и" }, { cut: "а", add: "ы" }, { cut: "я", add: "и" }, { cut: "ь", add: "и" },
  { cut: "й", add: "и" }, { cut: "о", add: "а" }, { cut: "е", add: "я" }, { when: "[кгхжшчщ]$", add: "и" }, { when: C, add: "ы" }];
/** Plural dative, instrumental and prepositional: -ам, -ами, -ах after a hard stem, -ям, -ями, -ях after a soft one. */
const pluralCase = (hard: string, soft: string): Rule[] => [{ when: "[жшчщ]ь$", cut: "ь", add: hard }, { cut: "ь", add: soft }, { cut: "й", add: soft },
  { cut: "я", add: soft }, { cut: "е", add: soft }, { cut: "а", add: hard }, { cut: "о", add: hard }, { when: C, add: hard }];
const cases: Record<string, Table> = {
  acc: {
    "name.sg.m": [{ cut: "ь", add: "я" }, { cut: "й", add: "я" }, { when: C, add: "а" }],
    sg: [{ cut: "а", add: "у" }, { cut: "я", add: "ю" }]
  },
  gen: {
    "sg.f": [{ cut: "ь", add: "и" }],
    sg: [{ when: "[кгхжшчщ]а$", cut: "а", add: "и" }, { cut: "а", add: "ы" }, { cut: "я", add: "и" }, { cut: "ь", add: "я" }, { cut: "й", add: "я" },
      { cut: "о", add: "а" }, { cut: "е", add: "я" }, { when: C, add: "а" }],
    pl: [{ when: "[жшчщ]$", add: "ей" }, { cut: "ь", add: "ей" }, { cut: "й", add: "ев" }, { when: C, add: "ов" }, { cut: "ия", add: "ий" }, { cut: "ие", add: "ий" },
      { cut: "е", add: "ей" }, { cut: "я", add: "ь" }, { cut: "а", add: "" }, { cut: "о", add: "" }]
  },
  dat: {
    "sg.f": [{ cut: "ь", add: "и" }],
    sg: [{ cut: "ия", add: "ии" }, { cut: "а", add: "е" }, { cut: "я", add: "е" }, { cut: "ь", add: "ю" }, { cut: "й", add: "ю" }, { cut: "о", add: "у" },
      { cut: "е", add: "ю" }, { when: C, add: "у" }],
    pl: pluralCase("ам", "ям")
  },
  ins: {
    "sg.f": [{ cut: "ь", add: "ью" }],
    sg: [{ when: "[жшчщц]а$", cut: "а", add: "ей" }, { cut: "а", add: "ой" }, { cut: "я", add: "ей" }, { cut: "ь", add: "ем" }, { cut: "й", add: "ем" },
      { cut: "о", add: "ом" }, { cut: "е", add: "ем" }, { when: C, add: "ом" }],
    pl: pluralCase("ами", "ями")
  },
  prp: {
    "sg.f": [{ cut: "ь", add: "и" }],
    sg: [{ cut: "ия", add: "ии" }, { cut: "ие", add: "ии" }, { cut: "ий", add: "ии" }, { cut: "а", add: "е" }, { cut: "я", add: "е" }, { cut: "ь", add: "е" },
      { cut: "й", add: "е" }, { cut: "о", add: "е" }, { cut: "е", add: "е" }, { when: C, add: "е" }],
    pl: pluralCase("ах", "ях")
  },
  /* The instrumental of an adjective, from its masculine long form, after был, будет and быть (была доброй). */
  ains: {
    "sg.f": [{ when: "[жшчщ]ий$", cut: "ий", add: "ей" }, { when: "[кгх]ий$", cut: "ий", add: "ой" }, { cut: "ий", add: "ей" }, { cut: "ый", add: "ой" }, { cut: "ой", add: "ой" }],
    sg: [{ cut: "ый", add: "ым" }, { when: "[кгхжшчщ]ой$", cut: "ой", add: "им" }, { cut: "ой", add: "ым" }, { cut: "ий", add: "им" }],
    pl: [{ cut: "ый", add: "ыми" }, { when: "[кгхжшчщ]ой$", cut: "ой", add: "ими" }, { cut: "ой", add: "ыми" }, { cut: "ий", add: "ими" }]
  }
};

/** An animate masculine noun: its accusative is its genitive (кота, котов). */
const anim = (sg: string, pl: string) => ({ "acc.sg": sg, "acc.pl": pl });
const NOUNS: Record<string, Record<string, string>> = {
  кот: anim("кота", "котов"), мальчик: anim("мальчика", "мальчиков"), врач: anim("врача", "врачей"), студент: anim("студента", "студентов"),
  ученик: anim("ученика", "учеников"), пёс: { ...anim("пса", "псов"), "gen.sg": "пса", "dat.sg": "псу", "ins.sg": "псом", "prp.sg": "псе", plural: "псы" },
  учитель: { ...anim("учителя", "учителей"), plural: "учителя", "gen.pl": "учителей" },
  брат: { ...anim("брата", "братьев"), plural: "братья", "gen.pl": "братьев", "dat.pl": "братьям", "ins.pl": "братьями", "prp.pl": "братьях" },
  друг: { ...anim("друга", "друзей"), plural: "друзья", "gen.pl": "друзей", "dat.pl": "друзьям", "ins.pl": "друзьями", "prp.pl": "друзьях" },
  сын: { ...anim("сына", "сыновей"), plural: "сыновья", "gen.pl": "сыновей", "dat.pl": "сыновьям", "ins.pl": "сыновьями", "prp.pl": "сыновьях" },
  человек: { ...anim("человека", "людей"), plural: "люди", "gen.pl": "людей", "dat.pl": "людям", "ins.pl": "людьми", "prp.pl": "людях" },
  отец: { ...anim("отца", "отцов"), "gen.sg": "отца", "dat.sg": "отцу", "ins.sg": "отцом", "prp.sg": "отце", plural: "отцы", "gen.pl": "отцов", "dat.pl": "отцам", "ins.pl": "отцами", "prp.pl": "отцах" },
  ребёнок: { ...anim("ребёнка", "детей"), "gen.sg": "ребёнка", "dat.sg": "ребёнку", "ins.sg": "ребёнком", "prp.sg": "ребёнке", plural: "дети", "gen.pl": "детей", "dat.pl": "детям", "ins.pl": "детьми", "prp.pl": "детях" },
  мать: { "gen.sg": "матери", "dat.sg": "матери", "ins.sg": "матерью", "prp.sg": "матери", plural: "матери", "acc.pl": "матерей", "gen.pl": "матерей", "dat.pl": "матерям", "ins.pl": "матерями", "prp.pl": "матерях" },
  дочь: { "gen.sg": "дочери", "dat.sg": "дочери", "ins.sg": "дочерью", "prp.sg": "дочери", plural: "дочери", "acc.pl": "дочерей", "gen.pl": "дочерей", "dat.pl": "дочерям", "ins.pl": "дочерьми", "prp.pl": "дочерях" },
  сестра: { plural: "сёстры", "acc.pl": "сестёр", "gen.pl": "сестёр", "dat.pl": "сёстрам", "ins.pl": "сёстрами", "prp.pl": "сёстрах" },
  девочка: { "acc.pl": "девочек", "gen.pl": "девочек" }, кошка: { "acc.pl": "кошек", "gen.pl": "кошек" }, женщина: { "acc.pl": "женщин" },
  мама: { "acc.pl": "мам" }, собака: { "acc.pl": "собак" }, девушка: { "acc.pl": "девушек", "gen.pl": "девушек" },
  день: { "gen.sg": "дня", "dat.sg": "дню", "ins.sg": "днём", "prp.sg": "дне", plural: "дни", "gen.pl": "дней", "dat.pl": "дням", "ins.pl": "днями", "prp.pl": "днях" },
  имя: { "gen.sg": "имени", "dat.sg": "имени", "ins.sg": "именем", "prp.sg": "имени", plural: "имена", "gen.pl": "имён", "dat.pl": "именам", "ins.pl": "именами", "prp.pl": "именах" },
  время: { "gen.sg": "времени", "dat.sg": "времени", "ins.sg": "временем", "prp.sg": "времени", plural: "времена", "gen.pl": "времён", "dat.pl": "временам", "ins.pl": "временами", "prp.pl": "временах" },
  кофе: { "acc.sg": "кофе", "gen.sg": "кофе", "dat.sg": "кофе", "ins.sg": "кофе", "prp.sg": "кофе", plural: "кофе" },
  цветок: { "gen.sg": "цветка", "dat.sg": "цветку", "ins.sg": "цветком", "prp.sg": "цветке", plural: "цветы", "gen.pl": "цветов", "dat.pl": "цветам", "ins.pl": "цветами", "prp.pl": "цветах" },
  подарок: { "gen.sg": "подарка", "dat.sg": "подарку", "ins.sg": "подарком", "prp.sg": "подарке", plural: "подарки", "gen.pl": "подарков", "dat.pl": "подаркам", "ins.pl": "подарками", "prp.pl": "подарках" },
  дом: { plural: "дома" }, город: { plural: "города" }, глаз: { plural: "глаза" }, лес: { plural: "леса" }, поезд: { plural: "поезда" },
  окно: { "gen.pl": "окон" }, письмо: { "gen.pl": "писем" }, ручка: { "gen.pl": "ручек" }, ложка: { "gen.pl": "ложек" }
};

export const RUSSIAN: Pack2 = Object.freeze({
  engine: 2,
  code: "ru",
  name: "Русский",
  script: "Cyrillic",
  order: "SVO",
  vowels: "аоуэиы",
  roles: {
    agent: "subject", subject: "subject", experiencer: "subject", possessor: "subject",
    theme: "object", object: "object", patient: "object", possessed: "object",
    recipient: { case: "dat" }, instrument: { case: "ins" },
    location: { prep: "в", case: "prp" }, goal: { prep: "в", case: "acc" }, companion: { prep: "с", case: "ins" },
    source: { prep: "от", case: "gen" }, beneficiary: { prep: "для", case: "gen" }, topic: { prep: "о", case: "prp" }
  },
  defaults: { subject: "agent", object: "theme" },
  gender: {
    rules: [{ when: "[ая]$", gender: "f" }, { when: "[оеё]$", gender: "n" }, { when: "(сть|[жшчщ]ь)$", gender: "f" }],
    names: [{ when: "[ая]$", gender: "f" }],
    words: {
      папа: "m", дядя: "m", дедушка: "m", мужчина: "m", юноша: "m", имя: "n", время: "n", кофе: "m", путь: "m", гость: "m", день: "m",
      мать: "f", тетрадь: "f", дверь: "f", лошадь: "f", соль: "f", жизнь: "f", любовь: "f", площадь: "f", кровать: "f", роль: "f", цель: "f",
      осень: "f", болезнь: "f", морковь: "f", обувь: "f", мысль: "f", память: "f", тень: "f", сеть: "f", смерть: "f", боль: "f", пыль: "f",
      мебель: "f", очередь: "f", модель: "f", постель: "f", степь: "f", ткань: "f",
      петя: "m", саша: "m", миша: "m", ваня: "m", коля: "m", дима: "m", никита: "m", илья: "m", лёша: "m", серёжа: "m", паша: "m",
      гоша: "m", витя: "m", костя: "m", гриша: "m", боря: "m", толя: "m", юра: "m", вова: "m", слава: "m", федя: "m", женя: "m"
    },
    default: "m"
  },
  verbs: { present, past, infinitive: { other: [{ when: "(ть|ти|чь)$", add: "" }] } },
  irregular: IRREGULAR,
  copula: {
    lemma: "быть",
    forms: { present: "", past: pst("был", "была", "было", "были"), future: p4("буду", "будешь", "будет", "будут") },
    marked: { adjective: "ains", noun: "ins" }
  },
  genitive: { case: "gen" },
  modals: { possible: { verb: "мочь", follows: "infinitive", place: "before" }, future: { verb: "быть", follows: "infinitive", place: "before" } },
  negation: { word: "не", place: "before-finite" },
  question: { strategy: "intonation", mark: "?" },
  beforeVowel: { о: "об" },
  nouns: { plural: { other: plural }, cases, irregular: NOUNS, pluralGuess: "[ыи]$", names: true },
  objectCase: "acc",
  adjective: {
    "sg.f": [{ when: "[кгхжшчщ]ий$", cut: "ий", add: "ая" }, { cut: "ий", add: "яя" }, { cut: "ый", add: "ая" }, { cut: "ой", add: "ая" }],
    "sg.n": [{ when: "[жшчщ]ий$", cut: "ий", add: "ее" }, { when: "[кгх]ий$", cut: "ий", add: "ое" }, { cut: "ий", add: "ее" }, { cut: "ый", add: "ое" }, { cut: "ой", add: "ое" }],
    pl: [{ cut: "ий", add: "ие" }, { when: "[кгхжшчщ]ой$", cut: "ой", add: "ие" }, { cut: "ой", add: "ые" }, { cut: "ый", add: "ые" }]
  },
  pronouns: {
    self: { subject: "я", object: "меня", person: 1, number: "sg",
      phrases: { recipient: "мне", companion: "со мной", beneficiary: "для меня", source: "от меня", topic: "обо мне" } },
    listener: { subject: "ты", object: "тебя", person: 2, number: "sg",
      phrases: { recipient: "тебе", companion: "с тобой", beneficiary: "для тебя", source: "от тебя", topic: "о тебе" } }
  }
} satisfies Pack2);
