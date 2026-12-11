import { describe, expect, it } from "vitest";
import { PACKS, generate, lemmatize, readClause, validPack, type Clause, type NounPhrase } from "../src/developmental/grammar.ts";
import { tokenize } from "../src/developmental/script.ts";
import { genderOf, isPack2, type Pack2 } from "../src/developmental/grammar-engine.ts";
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
const mass = { mass: true };

const sara = N("Sara", "name"), jean = N("Jean", "name"), paris = N("Paris", "name");
const french: [Clause, string][] = [
  [C("manger", "verb", { agent: sara, theme: N("pain", "noun", "sg", mass) }), "Sara mange du pain."],
  [C("acheter", "verb", { agent: jean, theme: N("pomme") }), "Jean achète une pomme."],
  [C("vivre", "verb", { agent: N("chats", "noun", "pl"), location: N("ville") }), "Les chats vivent dans une ville."],
  [C("parler", "verb", { agent: pr("self"), companion: jean }), "Je parle avec Jean."],
  [C("écrire", "verb", { agent: sara, topic: N("problème") }), "Sara écrit sur un problème."],
  [C("couper", "verb", { agent: sara, theme: N("pain", "noun", "sg", mass), instrument: N("couteau") }), "Sara coupe du pain avec un couteau."],
  [C("acheter", "verb", { agent: sara, theme: N("fleur"), beneficiary: pr("listener") }), "Sara achète une fleur pour toi."],
  [C("venir", "verb", { agent: jean, source: paris }), "Jean vient de Paris."],
  [C("donner", "verb", { agent: sara, theme: N("livre"), recipient: jean }), "Sara donne un livre à Jean."],
  [C("aller", "verb", { agent: jean, goal: paris }), "Jean va à Paris."],
  [C("aller", "verb", { agent: sara, goal: N("école", "noun", "sg", mass) }), "Sara va à l'école."],
  [C("aller", "verb", { agent: jean, goal: N("hôpital", "noun", "sg", mass) }), "Jean va à l'hôpital."],
  [C("donner", "verb", { agent: sara, theme: N("pain", "noun", "sg", mass), recipient: N("enfants", "noun", "pl") }), "Sara donne du pain aux enfants."],
  [C("grand", "adjective", { agent: sara }), "Sara est grande."],
  [C("grand", "adjective", { agent: N("arbres", "noun", "pl") }), "Les arbres sont grands."],
  [C("heureux", "adjective", { agent: N("femmes", "noun", "pl", { lemma: "femme" }) }), "Les femmes sont heureuses."],
  [C("froid", "adjective", { agent: N("eau", "noun", "sg", mass) }), "L'eau est froide."],
  [C("ville", "noun", { agent: paris }), "Paris est une ville."],
  [C("enfant", "noun", { agent: jean }, { polarity: "negative" }), "Jean n'est pas un enfant."],
  [C("manger", "verb", { agent: sara, theme: N("poisson", "noun", "sg", mass) }, { polarity: "negative" }), "Sara ne mange pas de poisson."],
  [C("acheter", "verb", { agent: pr("self"), theme: N("pommes", "noun", "pl", { lemma: "pomme" }) }, { polarity: "negative" }), "Je n'achète pas de pommes."],
  [C("lire", "verb", { agent: pr("listener"), theme: N("livre") }, { modality: "possible" }), "Tu peux lire un livre."],
  [C("lire", "verb", { agent: jean, theme: N("livre") }, { tense: "past" }), "Jean a lu un livre."],
  [C("chercher", "verb", { agent: pr("self"), theme: N("clé") }, { tense: "past" }), "J'ai cherché une clé."],
  [C("jouer", "verb", { agent: sara, location: N("jardin") }, { tense: "past" }), "Sara a joué dans un jardin."],
  [C("faire", "verb", { agent: N("enfants", "noun", "pl"), theme: N("gâteau") }, { tense: "future" }), "Les enfants feront un gâteau."],
  [C("avoir", "verb", { agent: pr("self"), theme: N("chien") }, { tense: "future", polarity: "negative" }), "Je n'aurai pas de chien."],
  [C("vendre", "verb", { agent: sara, theme: N("maison") }, { tense: "future" }), "Sara vendra une maison."],
  [C("manger", "verb", { agent: sara, theme: N("riz", "noun", "sg", mass) }, { act: "ask" }), "Sara mange du riz?"],
  [C("voir", "verb", { agent: sara, theme: pr("self") }), "Sara me voit."],
  [C("voir", "verb", { agent: jean, theme: pr("listener") }, { tense: "past", polarity: "negative" }), "Jean ne t'a pas vu."],
  [C("voir", "verb", { agent: pr("self"), theme: jean }, { tense: "past" }), "J'ai vu Jean."],
  [C("donner", "verb", { agent: jean, theme: N("lait", "noun", "sg", mass), recipient: pr("self") }, { act: "ask" }), "Jean me donne du lait?"],
  [C("aider", "verb", { agent: jean, theme: pr("self") }, { modality: "possible" }), "Jean peut m'aider."],
  [C("voir", "verb", { agent: sara, theme: pr("listener") }, { modality: "possible", polarity: "negative" }), "Sara ne peut pas te voir."],
  [C("aller", "verb", { agent: pr("listener"), companion: pr("self") }, { tense: "past" }), "Tu es allé avec moi."],
  [C("aller", "verb", { agent: sara, goal: paris }, { tense: "past" }), "Sara est allée à Paris."],
  [C("partir", "verb", { agent: N("enfants", "noun", "pl") }, { tense: "past", polarity: "negative" }), "Les enfants ne sont pas partis."],
  [C("bon", "adjective", { agent: N("lait", "noun", "sg", mass) }, { tense: "past" }), "Le lait était bon."],
  [C("grand", "adjective", { agent: sara }, { polarity: "negative" }), "Sara n'est pas grande."],
  [C("heureux", "adjective", { agent: pr("listener") }, { tense: "future" }), "Tu seras heureux."],
  [C("heureux", "adjective", { agent: sara }, { modality: "possible", act: "ask" }), "Sara peut être heureuse?"],
  [C("dormir", "verb", { agent: jean }, { tense: "past" }), "Jean a dormi."],
  [C("boire", "verb", { agent: pr("self"), theme: N("eau", "noun", "sg", mass) }), "Je bois de l'eau."],
  [C("chercher", "verb", { agent: pr("self"), theme: N("argent", "noun", "sg", mass) }), "Je cherche de l'argent."],
  [C("finir", "verb", { agent: N("filles", "noun", "pl", { lemma: "fille" }), theme: N("travail") }), "Les filles finissent un travail."],
  [C("prendre", "verb", { agent: pr("listener"), theme: N("train") }, { tense: "past" }), "Tu as pris un train."],
];

const joao = N("João", "name"), lisboa = N("Lisboa", "name");
const portuguese: [Clause, string][] = [
  [C("comer", "verb", { agent: sara, theme: N("pão", "noun", "sg", mass) }), "Sara come pão."],
  [C("comprar", "verb", { agent: joao, theme: N("maçã") }), "João compra uma maçã."],
  [C("morar", "verb", { agent: N("gatos", "noun", "pl"), location: N("cidade") }), "Os gatos moram em uma cidade."],
  [C("morar", "verb", { agent: sara, location: N("cidade", "noun", "sg", mass) }), "Sara mora na cidade."],
  [C("falar", "verb", { agent: pr("self"), companion: joao }), "Eu falo com João."],
  [C("falar", "verb", { agent: sara, topic: N("problema") }), "Sara fala sobre um problema."],
  [C("cortar", "verb", { agent: sara, theme: N("pão", "noun", "sg", mass), instrument: N("faca") }), "Sara corta pão com uma faca."],
  [C("comprar", "verb", { agent: sara, theme: N("flor"), beneficiary: pr("listener") }), "Sara compra uma flor para você."],
  [C("vir", "verb", { agent: joao, source: lisboa }), "João vem de Lisboa."],
  [C("vir", "verb", { agent: joao, source: N("mercado", "noun", "sg", mass) }), "João vem do mercado."],
  [C("dar", "verb", { agent: sara, theme: N("livro"), recipient: joao }), "Sara dá um livro para João."],
  [C("ir", "verb", { agent: joao, goal: lisboa }), "João vai a Lisboa."],
  [C("ir", "verb", { agent: sara, goal: N("praia", "noun", "sg", mass) }), "Sara vai à praia."],
  [C("ir", "verb", { agent: sara, goal: N("mercado", "noun", "sg", mass) }), "Sara vai ao mercado."],
  [C("alto", "adjective", { agent: sara }), "Sara é alta."],
  [C("alto", "adjective", { agent: N("árvores", "noun", "pl", { lemma: "árvore" }) }), "As árvores são altas."],
  [C("feliz", "adjective", { agent: N("mulheres", "noun", "pl", { lemma: "mulher" }) }), "As mulheres são felizes."],
  [C("branco", "adjective", { agent: N("papéis", "noun", "pl", { lemma: "papel" }) }), "Os papéis são brancos."],
  [C("amarelo", "adjective", { agent: N("limões", "noun", "pl", { lemma: "limão" }) }), "Os limões são amarelos."],
  [C("bom", "adjective", { agent: N("água", "noun", "sg", mass) }), "A água é boa."],
  [C("cidade", "noun", { agent: lisboa }), "Lisboa é uma cidade."],
  [C("comer", "verb", { agent: sara, theme: N("peixe", "noun", "sg", mass) }, { polarity: "negative" }), "Sara não come peixe."],
  [C("ler", "verb", { agent: pr("listener"), theme: N("livro") }, { modality: "possible" }), "Você pode ler um livro."],
  [C("ler", "verb", { agent: joao, theme: N("livro") }, { tense: "past" }), "João leu um livro."],
  [C("buscar", "verb", { agent: pr("self"), theme: N("chave") }, { tense: "past" }), "Eu busquei uma chave."],
  [C("chegar", "verb", { agent: pr("self") }, { tense: "past" }), "Eu cheguei."],
  [C("fazer", "verb", { agent: N("meninos", "noun", "pl"), theme: N("bolo") }, { tense: "future" }), "Os meninos farão um bolo."],
  [C("ter", "verb", { agent: pr("self"), theme: N("cachorro") }, { tense: "future", polarity: "negative" }), "Eu não terei um cachorro."],
  [C("comer", "verb", { agent: sara, theme: N("arroz", "noun", "sg", mass) }, { act: "ask" }), "Sara come arroz?"],
  [C("ver", "verb", { agent: sara, theme: pr("self") }), "Sara me vê."],
  [C("ver", "verb", { agent: joao, theme: pr("listener") }, { tense: "past", polarity: "negative" }), "João não te viu."],
  [C("ver", "verb", { agent: pr("self"), theme: joao }, { tense: "past" }), "Eu vi João."],
  [C("dar", "verb", { agent: joao, theme: N("leite", "noun", "sg", mass), recipient: pr("self") }, { act: "ask" }), "João me dá leite?"],
  [C("ver", "verb", { agent: sara, theme: pr("self") }, { modality: "possible", polarity: "negative" }), "Sara não pode me ver."],
  [C("ir", "verb", { agent: pr("listener"), companion: pr("self") }, { tense: "past" }), "Você foi comigo."],
  [C("bom", "adjective", { agent: N("leite", "noun", "sg", mass) }, { tense: "past" }), "O leite era bom."],
  [C("vermelho", "adjective", { agent: N("luz") }, { tense: "future", polarity: "negative" }), "Uma luz não será vermelha."],
  [C("feliz", "adjective", { agent: pr("listener") }, { modality: "possible" }), "Você pode ser feliz."],
  [C("dormir", "verb", { agent: joao }, { tense: "past" }), "João dormiu."],
  [C("cair", "verb", { agent: sara }, { tense: "past" }), "Sara caiu."],
  [C("sair", "verb", { agent: N("trens", "noun", "pl", { lemma: "trem" }) }, { tense: "future" }), "Os trens sairão."],
  [C("dizer", "verb", { agent: joao, theme: N("verdade") }, { modality: "possible", tense: "past" }), "João pôde dizer uma verdade."],
  [C("conhecer", "verb", { agent: pr("self"), theme: joao }), "Eu conheço João."],
  [C("comprar", "verb", { agent: sara, theme: N("pães", "noun", "pl", { lemma: "pão" }) }), "Sara compra pães."],
  [C("começar", "verb", { agent: pr("self"), theme: N("livro") }, { tense: "past" }), "Eu comecei um livro."],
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

/* Every subject with every set of other roles, in every tense, polarity, modality and act; then copular clauses. */
function grid(lang: string, verbs: string[], subjects: NounPhrase[], others: Record<string, NounPhrase>[], copular: [string, "adjective" | "noun"][]) {
  let n = 0;
  for (const verb of verbs) for (const agent of subjects) for (const rest of others) for (const tense of ["present", "past", "future"] as const)
    for (const polarity of ["positive", "negative"] as const) for (const modality of ["asserted", "possible"] as const)
      for (const act of ["state", "ask"] as const) {
        if (rest.theme?.pronoun && agent.pronoun === "self") continue;
        roundTrip(lang, C(verb, "verb", { agent, ...rest }, { tense, polarity, modality, act })); n++;
      }
  for (const agent of subjects) for (const [lemma, kind] of copular)
    for (const tense of ["present", "past", "future"] as const) for (const polarity of ["positive", "negative"] as const)
      for (const modality of ["asserted", "possible"] as const) {
        roundTrip(lang, C(lemma, kind, { agent }, { tense, polarity, modality })); n++;
      }
  return n;
}

describe("French pack", () => {
  it("is a valid engine 2 pack", () => { expect(isPack2(PACKS.fr)).toBe(true); expect(validPack(PACKS.fr)).toBe(true); });
  it("says hand-checked sentences", () => {
    expect(french.length).toBeGreaterThanOrEqual(30);
    for (const [c, want] of french) expect(say("fr", c)).toBe(nfc(want));
  });
  it("reads back what it says", () => { for (const [c] of french) roundTrip("fr", c); });
  it("reads back a grid of clauses", () => {
    const n = grid("fr", ["acheter", "vendre"], [sara, pr("self"), pr("listener"), N("chats", "noun", "pl"), N("table")],
      [{}, { theme: N("livre") }, { theme: jean }, { theme: pr("self") }, { location: N("maison") },
        { theme: N("pain", "noun", "sg", mass), recipient: N("chat") }, { theme: N("pommes", "noun", "pl", { lemma: "pomme" }), beneficiary: pr("listener") }],
      [["grand", "adjective"], ["heureux", "adjective"], ["professeur", "noun"]]);
    expect(n).toBeGreaterThan(400);
  });
  it("reads the passé composé with être and a clitic", () => {
    for (const s of ["Sara est allée à Paris.", "Les enfants ne sont pas partis.", "Jean ne m'a pas vu.", "Tu n'as pas pu me voir."]) {
      const shape = read("fr", nfc(s));
      expect(shape?.leftover, s).toEqual([]);
      expect(shape?.tense, s).toBe("past");
    }
  });
  it("finds verbs, plurals and adjectives by lemma", () => {
    expect(lemmatize(PACKS.fr, "mangé").some(l => l.lemma === "manger")).toBe(true);
    expect(lemmatize(PACKS.fr, "pris").some(l => l.lemma === "prendre")).toBe(true);
    expect(lemmatize(PACKS.fr, "finissent").some(l => l.lemma === "finir")).toBe(true);
    expect(lemmatize(PACKS.fr, "préfère").some(l => l.lemma === "préférer")).toBe(true);
    expect(lemmatize(PACKS.fr, "chevaux").some(l => l.lemma === "cheval")).toBe(true);
    expect(lemmatize(PACKS.fr, "gâteaux").some(l => l.lemma === "gâteau")).toBe(true);
    expect(lemmatize(PACKS.fr, "heureuses").some(l => l.lemma === "heureux")).toBe(true);
  });
  it("gives nouns a gender by ending and exception", () => {
    const g = (w: string) => genderOf(PACKS.fr as Pack2, nfc(w));
    expect(["nation", "liberté", "chaussette", "voiture", "chance", "idée", "maison", "eau"].map(g)).toEqual(Array(8).fill("f"));
    expect(["livre", "chat", "été", "musée", "gâteau"].map(g)).toEqual(Array(5).fill("m"));
  });
});

describe("Portuguese pack", () => {
  it("is a valid engine 2 pack", () => { expect(isPack2(PACKS.pt)).toBe(true); expect(validPack(PACKS.pt)).toBe(true); });
  it("says hand-checked sentences", () => {
    expect(portuguese.length).toBeGreaterThanOrEqual(30);
    for (const [c, want] of portuguese) expect(say("pt", c)).toBe(nfc(want));
  });
  it("reads back what it says", () => { for (const [c] of portuguese) roundTrip("pt", c); });
  it("reads back a grid of clauses", () => {
    const n = grid("pt", ["comprar", "vender"], [sara, pr("self"), pr("listener"), N("gatos", "noun", "pl"), N("mesa")],
      [{}, { theme: N("livro") }, { theme: joao }, { theme: pr("self") }, { location: N("casa") },
        { theme: N("pão", "noun", "sg", mass), recipient: N("gato") }, { theme: N("flores", "noun", "pl", { lemma: "flor" }), beneficiary: pr("listener") }],
      [["alto", "adjective"], ["feliz", "adjective"], ["professor", "noun"]]);
    expect(n).toBeGreaterThan(400);
  });
  it("finds verbs, plurals and adjectives by lemma", () => {
    expect(lemmatize(PACKS.pt, "comeu").some(l => l.lemma === "comer")).toBe(true);
    expect(lemmatize(PACKS.pt, "fiquei").some(l => l.lemma === "ficar")).toBe(true);
    expect(lemmatize(PACKS.pt, "trouxe").some(l => l.lemma === "trazer")).toBe(true);
    expect(lemmatize(PACKS.pt, "canções").some(l => l.lemma === "canção")).toBe(true);
    expect(lemmatize(PACKS.pt, "homens").some(l => l.lemma === "homem")).toBe(true);
    expect(lemmatize(PACKS.pt, "hotéis").some(l => l.lemma === "hotel")).toBe(true);
    expect(lemmatize(PACKS.pt, "fáceis").some(l => l.lemma === "fácil")).toBe(true);
    expect(lemmatize(PACKS.pt, "altas").some(l => l.lemma === "alto")).toBe(true);
  });
  it("only reads its own script", () => {
    expect(read("pt", nfc("राम रोटी खाता है।"))).toBeUndefined();
    expect(read("fr", nfc("राम रोटी खाता है।"))).toBeUndefined();
  });
});

let id = 0;
const M = (predicate: string, roles: Record<string, string>, more: Partial<LangMeaning> = {}): LangMeaning =>
  ({ predicate, roles, polarity: "positive", modality: "asserted", act: "state", ...more });
const utter = (lang: string, text: string, meaning: LangMeaning): LanguageObservation =>
  ({ id: "r" + (id++), kind: "utterance", ref: { source: "s", revision: "1", span: "y" + id }, origin: "document", lang, text: nfc(text), meaning });

function taught(lang: string, people: [string, string][], foods: [string, string][], verbs: [string, string][], make: (p: string, v: string, f: string) => string) {
  const out: LanguageObservation[] = [];
  for (const [pw, p] of people) for (const [vw, v] of verbs) for (const [fw, f] of foods) {
    if (p === people[people.length - 1][1] && f === foods[foods.length - 1][1]) continue;
    out.push(utter(lang, make(pw, vw, fw), M(v, { agent: p, theme: f })));
  }
  return out;
}
const frenchTaught = () => taught("fr", [["Sara", "p-sara"], ["Jean", "p-jean"], ["Anne", "p-anne"], ["Pierre", "p-pierre"]],
  [["pain", "t-bread"], ["lait", "t-milk"], ["riz", "t-rice"], ["poisson", "t-fish"]],
  [["mange", "v-eat"], ["achète", "v-buy"], ["veut", "v-want"]], (p, v, f) => `${p} ${v} du ${f}.`);
const portugueseTaught = () => taught("pt", [["Sara", "p-sara"], ["João", "p-joao"], ["Ana", "p-ana"], ["Pedro", "p-pedro"]],
  [["pão", "t-bread"], ["leite", "t-milk"], ["arroz", "t-rice"], ["peixe", "t-fish"]],
  [["come", "v-eat"], ["compra", "v-buy"], ["quer", "v-want"]], (p, v, f) => `${p} ${v} ${f}.`);

describe("language model with the French and Portuguese packs", () => {
  const model = (obs: LanguageObservation[]) => { const s = emptyLanguageState(); s.observations.push(...obs); return new LanguageModel(s); };
  it("parses new French sentences with the pack", () => {
    const m = model(frenchTaught());
    const p = m.parse("Pierre a mangé du poisson?", { lang: "fr" });
    if (p.state !== "parsed") throw new Error("not parsed: " + p.state);
    expect(p.meaning).toMatchObject({ predicate: "v-eat", roles: { agent: "p-pierre", theme: "t-fish" }, act: "ask", tense: "past" });
    const q = m.parse("Pierre n'achète pas de poisson.", { lang: "fr" });
    if (q.state !== "parsed") throw new Error("not parsed: " + q.state);
    expect(q.meaning).toMatchObject({ predicate: "v-buy", roles: { agent: "p-pierre", theme: "t-fish" }, polarity: "negative" });
    const r = m.parse("Anne peut acheter du riz.", { lang: "fr" });
    if (r.state !== "parsed") throw new Error("not parsed: " + r.state);
    expect(r.meaning).toMatchObject({ predicate: "v-buy", roles: { agent: "p-anne", theme: "t-rice" }, modality: "possible" });
  });
  it("realizes new French meanings that pass the meaning check", () => {
    const obs = frenchTaught();
    const m = model(obs), check = new MeaningChecker(obs);
    const cases: [LangMeaning, string][] = [
      [M("v-eat", { agent: "p-pierre", theme: "t-fish" }, { tense: "past" }), "Pierre a mangé du poisson."],
      [M("v-buy", { agent: "p-anne", theme: "t-rice" }, { polarity: "negative", act: "ask" }), "Anne n'achète pas de riz?"],
      [M("v-want", { agent: "self", theme: "t-milk" }, { tense: "future" }), "Je voudrai du lait."],
      [M("v-eat", { agent: "p-jean", theme: "t-bread" }, { modality: "possible" }), "Jean peut manger du pain."],
    ];
    for (const [meaning, want] of cases) {
      const r = m.realize(meaning, "fr");
      expect(r.state === "realized" ? r.text : r.state).toBe(want);
      expect(check.check("fr", want, meaning)).toEqual({ ok: true });
    }
  });
  it("parses new Portuguese sentences with the pack", () => {
    const m = model(portugueseTaught());
    const p = m.parse("Pedro comeu peixe?", { lang: "pt" });
    if (p.state !== "parsed") throw new Error("not parsed: " + p.state);
    expect(p.meaning).toMatchObject({ predicate: "v-eat", roles: { agent: "p-pedro", theme: "t-fish" }, act: "ask", tense: "past" });
    const q = m.parse("Pedro não compra peixe.", { lang: "pt" });
    if (q.state !== "parsed") throw new Error("not parsed: " + q.state);
    expect(q.meaning).toMatchObject({ predicate: "v-buy", polarity: "negative" });
    const r = m.parse("Ana pode comprar arroz.", { lang: "pt" });
    if (r.state !== "parsed") throw new Error("not parsed: " + r.state);
    expect(r.meaning).toMatchObject({ predicate: "v-buy", roles: { agent: "p-ana", theme: "t-rice" }, modality: "possible" });
  });
  it("realizes new Portuguese meanings that pass the meaning check", () => {
    const obs = portugueseTaught();
    const m = model(obs), check = new MeaningChecker(obs);
    const cases: [LangMeaning, string][] = [
      [M("v-eat", { agent: "p-pedro", theme: "t-fish" }, { tense: "past" }), "Pedro comeu peixe."],
      [M("v-buy", { agent: "p-ana", theme: "t-rice" }, { polarity: "negative", act: "ask" }), "Ana não compra arroz?"],
      [M("v-buy", { agent: "self", theme: "t-milk" }, { tense: "future" }), "Eu comprarei leite."],
      [M("v-eat", { agent: "p-joao", theme: "t-bread" }, { modality: "possible" }), "João pode comer pão."],
    ];
    for (const [meaning, want] of cases) {
      const r = m.realize(meaning, "pt");
      expect(r.state === "realized" ? r.text : r.state).toBe(nfc(want));
      expect(check.check("pt", nfc(want), meaning)).toEqual({ ok: true });
    }
    expect(check.check("pt", "Peixe comeu Pedro.", M("v-eat", { agent: "p-pedro", theme: "t-fish" }, { tense: "past" })).ok).toBe(false);
  });
});
