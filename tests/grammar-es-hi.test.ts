import { describe, expect, it } from "vitest";
import { PACKS, generate, lemmatize, readClause, type Clause, type NounPhrase } from "../src/developmental/grammar.ts";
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
const read = (lang: string, s: string) => readClause(PACKS[lang], tokenize(s).map(t => t.key), /[?]$/.test(s));

const sara = N("Sara", "name"), juan = N("Juan", "name");
const mass = { mass: true };
const spanish: [Clause, string][] = [
  [C("comer", "verb", { agent: sara, theme: N("pan", "noun", "sg", mass) }), "Sara come pan."],
  [C("comprar", "verb", { agent: juan, theme: N("manzana") }), "Juan compra una manzana."],
  [C("vivir", "verb", { agent: N("gatos", "noun", "pl"), location: N("ciudad") }), "Los gatos viven en una ciudad."],
  [C("hablar", "verb", { agent: pr("self"), companion: juan }), "Yo hablo con Juan."],
  [C("hablar", "verb", { agent: sara, topic: N("problema") }), "Sara habla sobre un problema."],
  [C("cortar", "verb", { agent: sara, theme: N("pan", "noun", "sg", mass), instrument: N("cuchillo") }), "Sara corta pan con un cuchillo."],
  [C("comprar", "verb", { agent: sara, theme: N("flor"), beneficiary: pr("listener") }), "Sara compra una flor para ti."],
  [C("venir", "verb", { agent: juan, source: N("Madrid", "name") }), "Juan viene de Madrid."],
  [C("dar", "verb", { agent: sara, theme: N("libro"), recipient: juan }), "Sara da un libro a Juan."],
  [C("alto", "adjective", { agent: sara }), "Sara es alta."],
  [C("alto", "adjective", { agent: N("árboles", "noun", "pl") }), "Los árboles son altos."],
  [C("feliz", "adjective", { agent: N("mujeres", "noun", "pl", { lemma: "mujer" }) }), "Las mujeres son felices."],
  [C("maestro", "noun", { agent: juan }), "Juan es un maestro."],
  [C("comer", "verb", { agent: sara, theme: N("pescado", "noun", "sg", mass) }, { polarity: "negative" }), "Sara no come pescado."],
  [C("leer", "verb", { agent: pr("listener"), theme: N("libro") }, { modality: "possible" }), "Tú puedes leer un libro."],
  [C("leer", "verb", { agent: juan, theme: N("libro") }, { tense: "past" }), "Juan leyó un libro."],
  [C("buscar", "verb", { agent: pr("self"), theme: N("llave") }, { tense: "past" }), "Yo busqué una llave."],
  [C("hacer", "verb", { agent: N("niños", "noun", "pl"), theme: N("pastel") }, { tense: "future" }), "Los niños harán un pastel."],
  [C("tener", "verb", { agent: pr("self"), theme: N("perro") }, { tense: "future", polarity: "negative" }), "Yo no tendré un perro."],
  [C("comer", "verb", { agent: sara, theme: N("arroz", "noun", "sg", mass) }, { act: "ask" }), "¿Sara come arroz?"],
  [C("ver", "verb", { agent: sara, theme: pr("self") }), "Sara me ve."],
  [C("ver", "verb", { agent: juan, theme: pr("listener") }, { tense: "past", polarity: "negative" }), "Juan no te vio."],
  [C("ver", "verb", { agent: pr("self"), theme: juan }, { tense: "past" }), "Yo vi a Juan."],
  [C("dar", "verb", { agent: juan, theme: N("leche", "noun", "sg", mass), recipient: pr("self") }, { act: "ask" }), "¿Juan me da leche?"],
  [C("ir", "verb", { agent: pr("listener"), companion: pr("self") }, { tense: "past" }), "Tú fuiste conmigo."],
  [C("bueno", "adjective", { agent: N("leche", "noun", "sg", mass) }, { tense: "past" }), "La leche era buena."],
  [C("canción", "noun", { agent: N("ciudad") }, { modality: "possible", act: "ask" }), "¿Una ciudad puede ser una canción?"],
  [C("dormir", "verb", { agent: juan }, { tense: "past" }), "Juan durmió."],
  [C("pedir", "verb", { agent: pr("listener"), theme: N("café", "noun", "sg", mass) }), "Tú pides café."],
  [C("poner", "verb", { agent: sara, theme: N("lápiz"), location: N("mesa") }, { tense: "past" }), "Sara puso un lápiz en una mesa."],
  [C("salir", "verb", { agent: N("trenes", "noun", "pl", { lemma: "tren" }) }, { tense: "future" }), "Los trenes saldrán."],
  [C("rojo", "adjective", { agent: N("luz") }, { tense: "future", polarity: "negative" }), "Una luz no será roja."],
  [C("decir", "verb", { agent: juan, theme: N("verdad") }, { modality: "possible", tense: "past" }), "Juan pudo decir una verdad."],
  [C("construir", "verb", { agent: N("hombres", "noun", "pl"), theme: N("casa") }, { tense: "past" }), "Los hombres construyeron una casa."],
];

const ram = N("राम", "name"), sita = N("सीता", "name");
const hindi: [Clause, string][] = [
  [C("खाना", "verb", { agent: ram, theme: N("रोटी", "noun", "sg", mass) }), "राम रोटी खाता है।"],
  [C("खाना", "verb", { agent: sita, theme: N("सेब") }), "सीता सेब खाती है।"],
  [C("पढ़ना", "verb", { agent: pr("self"), theme: N("किताब") }), "मैं किताब पढ़ता हूँ।"],
  [C("पढ़ना", "verb", { agent: pr("listener"), theme: N("अख़बार") }), "तुम अख़बार पढ़ते हो।"],
  [C("जाना", "verb", { agent: N("लड़के", "noun", "pl"), companion: N("लड़की") }), "लड़के लड़की के साथ जाते हैं।"],
  [C("रहना", "verb", { agent: ram, location: N("कमरा") }), "राम कमरे में रहता है।"],
  [C("आना", "verb", { agent: sita, source: N("दिल्ली", "name") }), "सीता दिल्ली से आती है।"],
  [C("काटना", "verb", { agent: ram, theme: N("सेब"), instrument: N("चाकू") }), "राम चाकू से सेब काटता है।"],
  [C("लाना", "verb", { agent: sita, theme: N("चाय"), beneficiary: pr("listener") }), "सीता तुम्हारे लिए चाय लाती है।"],
  [C("बोलना", "verb", { agent: pr("self"), topic: N("भाषा") }), "मैं भाषा के बारे में बोलता हूँ।"],
  [C("देना", "verb", { agent: ram, theme: N("किताब"), recipient: sita }), "राम सीता को किताब देता है।"],
  [C("देखना", "verb", { agent: ram, theme: sita }), "राम सीता को देखता है।"],
  [C("अच्छा", "adjective", { agent: ram }), "राम अच्छा है।"],
  [C("अच्छा", "adjective", { agent: sita }), "सीता अच्छी है।"],
  [C("अच्छा", "adjective", { agent: pr("listener") }), "तुम अच्छे हो।"],
  [C("सुंदर", "adjective", { agent: N("लड़कियाँ", "noun", "pl") }), "लड़कियाँ सुंदर हैं।"],
  [C("शिक्षक", "noun", { agent: ram }), "राम शिक्षक है।"],
  [C("खाना", "verb", { agent: ram, theme: N("मछली") }, { polarity: "negative" }), "राम मछली नहीं खाता।"],
  [C("खाना", "verb", { agent: N("लड़कियाँ", "noun", "pl"), theme: N("चावल") }, { polarity: "negative" }), "लड़कियाँ चावल नहीं खातीं।"],
  [C("पढ़ना", "verb", { agent: sita, theme: N("किताब") }, { modality: "possible" }), "सीता किताब पढ़ सकती है।"],
  [C("खाना", "verb", { agent: ram, theme: N("रोटी") }, { tense: "past" }), "राम ने रोटी खाई।"],
  [C("खाना", "verb", { agent: ram, theme: N("आम") }, { tense: "past" }), "राम ने आम खाया।"],
  [C("पढ़ना", "verb", { agent: sita, theme: N("किताबें", "noun", "pl", { lemma: "किताब" }) }, { tense: "past" }), "सीता ने किताबें पढ़ीं।"],
  [C("जाना", "verb", { agent: sita, location: N("बाज़ार") }, { tense: "past" }), "सीता बाज़ार में गई।"],
  [C("जाना", "verb", { agent: pr("self") }, { tense: "future" }), "मैं जाऊँगा।"],
  [C("पढ़ना", "verb", { agent: sita }, { tense: "future" }), "सीता पढ़ेगी।"],
  [C("खाना", "verb", { agent: ram, theme: N("रोटी") }, { act: "ask" }), "क्या राम रोटी खाता है?"],
  [C("देखना", "verb", { agent: pr("self"), theme: sita }, { tense: "past" }), "मैंने सीता को देखा।"],
  [C("देखना", "verb", { agent: ram, theme: pr("listener") }, { tense: "past", polarity: "negative" }), "राम ने तुम्हें नहीं देखा।"],
  [C("देना", "verb", { agent: ram, theme: N("पानी", "noun", "sg", mass), recipient: pr("self") }), "राम मुझे पानी देता है।"],
  [C("जाना", "verb", { agent: pr("listener"), companion: pr("self") }, { tense: "past" }), "तुम मेरे साथ गए।"],
  [C("करना", "verb", { agent: N("लड़का"), theme: N("काम") }, { tense: "past" }), "लड़के ने काम किया।"],
  [C("जाना", "verb", { agent: N("लड़का"), beneficiary: N("लड़का") }, { tense: "past" }), "लड़का लड़के के लिए गया।"],
  [C("अच्छा", "adjective", { agent: sita }, { tense: "past", polarity: "negative" }), "सीता अच्छी नहीं थी।"],
  [C("अच्छा", "adjective", { agent: ram }, { tense: "future" }), "राम अच्छा होगा।"],
  [C("खाना", "verb", { agent: pr("listener"), theme: N("सेब") }, { modality: "possible", act: "ask" }), "क्या तुम सेब खा सकते हो?"],
  [C("लेना", "verb", { agent: pr("self"), theme: N("किताब") }, { tense: "future" }), "मैं किताब लूँगा।"],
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

describe("Spanish pack", () => {
  it("says hand-checked sentences", () => {
    expect(spanish.length).toBeGreaterThanOrEqual(25);
    for (const [c, want] of spanish) expect(say("es", c)).toBe(want);
  });
  it("reads back what it says", () => { for (const [c] of spanish) roundTrip("es", c); });
  it("reads back a grid of clauses", () => {
    const subjects = [sara, pr("self"), pr("listener"), N("gatos", "noun", "pl"), N("mesa")];
    const others: Record<string, NounPhrase>[] = [{}, { theme: N("libro") }, { theme: juan }, { theme: pr("self") }, { location: N("casa") },
      { theme: N("pan", "noun", "sg", mass), recipient: N("gato") }];
    let n = 0;
    for (const agent of subjects) for (const rest of others) for (const tense of ["present", "past", "future"] as const)
      for (const polarity of ["positive", "negative"] as const) for (const modality of ["asserted", "possible"] as const)
        for (const act of ["state", "ask"] as const) {
          if (rest.theme?.pronoun && agent.pronoun === "self") continue;
          roundTrip("es", C("comprar", "verb", { agent, ...rest }, { tense, polarity, modality, act })); n++;
        }
    for (const agent of subjects) for (const [lemma, kind] of [["alto", "adjective"], ["maestro", "noun"]] as const)
      for (const tense of ["present", "past", "future"] as const) for (const polarity of ["positive", "negative"] as const) {
        roundTrip("es", C(lemma, kind, { agent }, { tense, polarity })); n++;
      }
    expect(n).toBeGreaterThan(500);
  });
  it("finds verbs, plurals and adjectives by lemma", () => {
    expect(lemmatize(PACKS.es, "comió").some(l => l.lemma === "comer")).toBe(true);
    expect(lemmatize(PACKS.es, "tuvo").some(l => l.lemma === "tener")).toBe(true);
    expect(lemmatize(PACKS.es, "canciones").some(l => l.lemma === "canción")).toBe(true);
    expect(lemmatize(PACKS.es, "altas").some(l => l.lemma === "alto")).toBe(true);
  });
});

describe("Hindi pack", () => {
  it("says hand-checked sentences, ergative past included", () => {
    expect(hindi.length).toBeGreaterThanOrEqual(25);
    for (const [c, want] of hindi) expect(say("hi", c)).toBe(nfc(want));
  });
  it("reads back what it says", () => { for (const [c] of hindi) roundTrip("hi", c); });
  it("reads back a grid of clauses", () => {
    const subjects = [ram, pr("self"), pr("listener"), N("लड़के", "noun", "pl", { lemma: "लड़का" }), N("लड़की")];
    const others: Record<string, NounPhrase>[] = [{}, { theme: N("किताब") }, { theme: sita }, { theme: N("आम") }, { location: N("कमरा") },
      { theme: N("पानी", "noun", "sg", mass), recipient: N("लड़का") }];
    let n = 0;
    for (const agent of subjects) for (const rest of others) for (const tense of ["present", "past", "future"] as const)
      for (const polarity of ["positive", "negative"] as const) for (const modality of ["asserted", "possible"] as const)
        for (const act of ["state", "ask"] as const) {
          roundTrip("hi", C(rest.theme || rest.recipient ? "देना" : "रहना", "verb", { agent, ...rest }, { tense, polarity, modality, act })); n++;
        }
    for (const agent of subjects) for (const [lemma, kind] of [["अच्छा", "adjective"], ["शिक्षक", "noun"]] as const)
      for (const tense of ["present", "past", "future"] as const) for (const polarity of ["positive", "negative"] as const) {
        roundTrip("hi", C(lemma, kind, { agent }, { tense, polarity })); n++;
      }
    expect(n).toBeGreaterThan(500);
  });
  it("only reads its own script", () => {
    expect(read("hi", "Sara come pan.")).toBeUndefined();
    expect(read("es", nfc("राम रोटी खाता है।"))).toBeUndefined();
  });
});

let id = 0;
const M = (predicate: string, roles: Record<string, string>, more: Partial<LangMeaning> = {}): LangMeaning =>
  ({ predicate, roles, polarity: "positive", modality: "asserted", act: "state", ...more });
const utter = (lang: string, text: string, meaning: LangMeaning): LanguageObservation =>
  ({ id: "g" + (id++), kind: "utterance", ref: { source: "s", revision: "1", span: "x" + id }, origin: "document", lang, text: nfc(text), meaning });

function taught(lang: string, people: [string, string][], foods: [string, string][], verbs: [string, string][], make: (p: string, v: string, f: string) => string) {
  const out: LanguageObservation[] = [];
  for (const [pw, p] of people) for (const [vw, v] of verbs) for (const [fw, f] of foods) {
    if (p === people[people.length - 1][1] && f === foods[foods.length - 1][1]) continue;
    out.push(utter(lang, make(pw, vw, fw), M(v, { agent: p, theme: f })));
  }
  return out;
}
const spanishTaught = () => taught("es", [["Sara", "p-sara"], ["Juan", "p-juan"], ["Ana", "p-ana"], ["Pedro", "p-pedro"]],
  [["pan", "t-bread"], ["leche", "t-milk"], ["arroz", "t-rice"], ["pescado", "t-fish"]],
  [["come", "v-eat"], ["compra", "v-buy"], ["quiere", "v-want"]], (p, v, f) => `${p} ${v} ${f}.`);
const female = new Set(["सीता", "गीता"]);
const hindiTaught = () => taught("hi", [["राम", "p-ram"], ["सीता", "p-sita"], ["मोहन", "p-mohan"], ["गीता", "p-gita"]],
  [["रोटी", "t-bread"], ["दूध", "t-milk"], ["चावल", "t-rice"], ["मछली", "t-fish"]],
  [["खाता", "v-eat"], ["खरीदता", "v-buy"], ["चाहता", "v-want"]], (p, v, f) => `${p} ${f} ${female.has(p) ? v.replace(/ता$/, "ती") : v} है।`);

describe("language model with the Spanish and Hindi packs", () => {
  const model = (obs: LanguageObservation[]) => { const s = emptyLanguageState(); s.observations.push(...obs); return new LanguageModel(s); };
  it("parses new Spanish sentences with the pack", () => {
    const m = model(spanishTaught());
    const p = m.parse("¿Pedro comió pescado?", { lang: "es" });
    expect(p.state).toBe("parsed");
    if (p.state === "parsed") expect(p.meaning).toMatchObject({ predicate: "v-eat", roles: { agent: "p-pedro", theme: "t-fish" }, act: "ask", tense: "past" });
    const q = m.parse("Pedro no compra pescado.", { lang: "es" });
    if (q.state !== "parsed") throw new Error("not parsed");
    expect(q.meaning).toMatchObject({ predicate: "v-buy", polarity: "negative" });
    const r = m.parse("Ana puede querer arroz.", { lang: "es" });
    if (r.state !== "parsed") throw new Error("not parsed");
    expect(r.meaning).toMatchObject({ predicate: "v-want", roles: { agent: "p-ana", theme: "t-rice" }, modality: "possible" });
  });
  it("realizes new Spanish meanings that pass the meaning check", () => {
    const obs = spanishTaught();
    const m = model(obs), check = new MeaningChecker(obs);
    const cases: [LangMeaning, string][] = [
      [M("v-eat", { agent: "p-pedro", theme: "t-fish" }, { tense: "past" }), "Pedro comió pescado."],
      [M("v-buy", { agent: "p-ana", theme: "t-rice" }, { polarity: "negative", act: "ask" }), "¿Ana no compra arroz?"],
      [M("v-want", { agent: "self", theme: "t-milk" }, { tense: "future" }), "Yo querré leche."],
      [M("v-eat", { agent: "p-juan", theme: "t-bread" }, { modality: "possible" }), "Juan puede comer pan."],
    ];
    for (const [meaning, want] of cases) {
      const r = m.realize(meaning, "es");
      expect(r.state === "realized" ? r.text : r.state).toBe(want);
      expect(check.check("es", want, meaning)).toEqual({ ok: true });
    }
    expect(check.check("es", "Pescado comió Pedro.", M("v-eat", { agent: "p-pedro", theme: "t-fish" }, { tense: "past" })).ok).toBe(false);
  });
  it("parses new Hindi sentences with the pack", () => {
    const m = model(hindiTaught());
    const p = m.parse(nfc("क्या गीता ने मछली खाई?"), { lang: "hi" });
    if (p.state !== "parsed") throw new Error("not parsed");
    expect(p.meaning).toMatchObject({ predicate: "v-eat", roles: { agent: "p-gita", theme: "t-fish" }, act: "ask", tense: "past" });
    const q = m.parse(nfc("मोहन चावल खा सकता है।"), { lang: "hi" });
    if (q.state !== "parsed") throw new Error("not parsed");
    expect(q.meaning).toMatchObject({ predicate: "v-eat", roles: { agent: "p-mohan", theme: "t-rice" }, modality: "possible" });
    const r = m.parse(nfc("गीता मछली नहीं खरीदती।"), { lang: "hi" });
    if (r.state !== "parsed") throw new Error("not parsed");
    expect(r.meaning).toMatchObject({ predicate: "v-buy", polarity: "negative" });
  });
  it("realizes new Hindi meanings that pass the meaning check, with names and genders learned from use", () => {
    const obs = hindiTaught();
    const m = model(obs), check = new MeaningChecker(obs);
    const cases: [LangMeaning, string][] = [
      [M("v-eat", { agent: "p-gita", theme: "t-fish" }, { tense: "past" }), "गीता ने मछली खाई।"],
      [M("v-buy", { agent: "p-mohan", theme: "t-rice" }, { polarity: "negative", act: "ask" }), "क्या मोहन चावल नहीं खरीदता?"],
      [M("v-want", { agent: "self", theme: "t-milk" }, { tense: "future" }), "मैं दूध चाहूँगा।"],
      [M("v-eat", { agent: "p-sita", theme: "t-bread" }, { modality: "possible" }), "सीता रोटी खा सकती है।"],
    ];
    for (const [meaning, want] of cases) {
      const r = m.realize(meaning, "hi");
      expect(r.state === "realized" ? r.text : r.state).toBe(nfc(want));
      expect(check.check("hi", nfc(want), meaning)).toEqual({ ok: true });
    }
  });
});
