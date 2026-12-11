// Portuguese grammar pack (engine 2), Brazilian standard written forms. Data only; see docs/GRAMMAR-PACKS.md for
// the format. Lemmas are infinitives (-ar, -er, -ir, and pôr). Only eu, você, ele/ela and eles/elas forms are
// given. The listener is você, which takes third person singular forms. The copula is ser.
//
// Limits:
// - No tu, nós or vocês. Estar is an ordinary verb, not a copula, so "Sara está cansada" is not read or said.
// - The past is the pretérito perfeito; the imperfect is used only for the copula (era, eram).
// - The future is the simple future (comerá). The spoken ir + infinitive future (vai comer) is not modelled.
// - Clitics: me and te go before the verb, and after a modal before the infinitive (pode me ver), as in Brazil.
//   Te is used with você (Eu te vejo), as Brazilians write in everyday text; formal o, a and lhe are not modelled.
// - About 40 irregular and stem-changing verbs are listed. Spelling changes (conheço, protejo, fiquei, cheguei,
//   comecei) and -air, -uir verbs (cai, saiu, inclui) are rules; another irregular verb gets regular forms.
// - Contractions are made with the definite article only (no, na, do, da, ao, à, nos, aos ...). Em um and de um
//   stay apart (em uma casa), as in careful Brazilian writing.
// - A sentence that starts with the article a is read as article + noun (A água é boa), never as the preposition a.
// - Noun gender comes from endings (-a, -ção, -dade, -agem are feminine) and an exception list. It can be wrong
//   for nouns not on the list, mostly feminine nouns in -e and -ão.
// - Unstressed final -s nouns (lápis, ônibus) are found by a written accent; a word without one gets -es.
// - Adjectives: -o → -a, -ês → -esa, bom → boa; other adjectives do not change for gender.
import type { Pack2, Rule, Table } from "./grammar-engine.ts";

/** Endings for -ar, -er and -ir verbs. The -er and -ir rules come first, as in the Spanish pack. */
const by3 = (ar: string, er: string, ir: string): Rule[] => [{ cut: "er", add: er }, { cut: "ir", add: ir }, { cut: "ar", add: ar }];
/* A vowel before -ir (sair, cair, incluir, but not seguir) keeps its own syllable: cai, saí, incluíram. */
const VIR = "([^gq]u|a)ir$";

const present: Table = {
  "1sg": [{ cut: "cer", add: "ço" }, { cut: "ger", add: "jo" }, { cut: "gir", add: "jo" }, { when: "air$", cut: "ir", add: "io" }, ...by3("o", "o", "o")],
  "3sg": [{ when: VIR, cut: "ir", add: "i" }, ...by3("a", "e", "e")],
  "3pl": by3("am", "em", "em")
};
/* Pretérito perfeito. Spelling changes before e: ficar → fiquei, chegar → cheguei, começar → comecei. */
const past: Table = {
  "1sg": [{ cut: "car", add: "quei" }, { cut: "gar", add: "guei" }, { cut: "çar", add: "cei" }, { when: VIR, cut: "ir", add: "í" }, ...by3("ei", "i", "i")],
  "3sg": by3("ou", "eu", "iu"),
  "3pl": [{ when: VIR, cut: "ir", add: "íram" }, ...by3("aram", "eram", "iram")]
};
const INF = "[aei]r$";
const future: Table = { "1sg": [{ when: INF, add: "ei" }], "3sg": [{ when: INF, add: "á" }], "3pl": [{ when: INF, add: "ão" }] };

const p3 = (a: string, b: string, c: string) => ({ "1sg": a, "3sg": b, "3pl": c });
const futureStem = (stem: string) => p3(stem + "ei", stem + "á", stem + "ão");

const IRREGULAR: Pack2["irregular"] = {
  ser: { present: p3("sou", "é", "são"), past: p3("fui", "foi", "foram") },
  estar: { present: p3("estou", "está", "estão"), past: p3("estive", "esteve", "estiveram") },
  ir: { present: p3("vou", "vai", "vão"), past: p3("fui", "foi", "foram") },
  ter: { present: p3("tenho", "tem", "têm"), past: p3("tive", "teve", "tiveram") },
  fazer: { present: p3("faço", "faz", "fazem"), past: p3("fiz", "fez", "fizeram"), future: futureStem("far") },
  poder: { present: p3("posso", "pode", "podem"), past: p3("pude", "pôde", "puderam") },
  dizer: { present: p3("digo", "diz", "dizem"), past: p3("disse", "disse", "disseram"), future: futureStem("dir") },
  trazer: { present: p3("trago", "traz", "trazem"), past: p3("trouxe", "trouxe", "trouxeram"), future: futureStem("trar") },
  ver: { present: p3("vejo", "vê", "veem"), past: p3("vi", "viu", "viram") },
  dar: { present: p3("dou", "dá", "dão"), past: p3("dei", "deu", "deram") },
  saber: { present: p3("sei", "sabe", "sabem"), past: p3("soube", "soube", "souberam") },
  querer: { present: p3("quero", "quer", "querem"), past: p3("quis", "quis", "quiseram") },
  vir: { present: p3("venho", "vem", "vêm"), past: p3("vim", "veio", "vieram") },
  pôr: { present: p3("ponho", "põe", "põem"), past: p3("pus", "pôs", "puseram"), future: futureStem("por") },
  ler: { present: p3("leio", "lê", "leem"), past: p3("li", "leu", "leram") },
  crer: { present: p3("creio", "crê", "creem"), past: p3("cri", "creu", "creram") },
  rir: { present: p3("rio", "ri", "riem") },
  ouvir: { present: p3("ouço", "ouve", "ouvem") },
  pedir: { present: p3("peço", "pede", "pedem") },
  perder: { present: p3("perco", "perde", "perdem") },
  dormir: { present: p3("durmo", "dorme", "dormem") },
  subir: { present: p3("subo", "sobe", "sobem") },
  fugir: { present: p3("fujo", "foge", "fogem") },
  sentir: { present: p3("sinto", "sente", "sentem") },
  preferir: { present: p3("prefiro", "prefere", "preferem") },
  servir: { present: p3("sirvo", "serve", "servem") },
  vestir: { present: p3("visto", "veste", "vestem") },
  repetir: { present: p3("repito", "repete", "repetem") },
  seguir: { present: p3("sigo", "segue", "seguem") },
  conseguir: { present: p3("consigo", "consegue", "conseguem") },
  construir: { present: p3("construo", "constrói", "constroem") }
};

/* Plurals. An accent before an unstressed -el or -il gives -eis (fácil → fáceis, possível → possíveis); a stressed
   -el gives -éis (papel → papéis). Unstressed -s nouns with an earlier accent do not change (lápis, ônibus). */
const plural: Rule[] = [
  { cut: "ão", add: "ões" },
  { when: "[áéíóúâêô][^aeiouáéíóúâêôã]*el$", cut: "el", add: "eis" }, { when: "[áéíóúâêô][^aeiouáéíóúâêôã]*il$", cut: "il", add: "eis" },
  { cut: "al", add: "ais" }, { cut: "el", add: "éis" }, { cut: "ol", add: "óis" }, { cut: "ul", add: "uis" }, { cut: "il", add: "is" },
  { cut: "m", add: "ns" }, { when: "[aeiouáéíóúâêôã]$", add: "s" }, { when: "[áéíóúâêô][^aeiouáéíóúâêôã]*[aeiou]s$", add: "" },
  { cut: "ês", add: "eses" }, { cut: "ás", add: "ases" }, { when: "[rzs]$", add: "es" }, { add: "s" }
];

export const PORTUGUESE: Pack2 = Object.freeze({
  engine: 2,
  code: "pt",
  name: "Português",
  script: "Latin",
  order: "SVO",
  vowels: "",
  roles: {
    agent: "subject", subject: "subject", experiencer: "subject", possessor: "subject",
    theme: "object", object: "object", patient: "object", possessed: "object",
    recipient: { prep: "para" }, goal: { prep: "a" }, location: { prep: "em" }, instrument: { prep: "com" },
    source: { prep: "de" }, companion: { prep: "com" }, beneficiary: { prep: "para" }, topic: { prep: "sobre" }
  },
  defaults: { subject: "agent", object: "theme" },
  gender: {
    rules: [{ when: "(ção|dade|agem)$", gender: "f" }, { when: "a$", gender: "f" }],
    words: {
      dia: "m", mapa: "m", problema: "m", sistema: "m", tema: "m", idioma: "m", programa: "m", planeta: "m", clima: "m", sofá: "m",
      cinema: "m", poema: "m", drama: "m", esquema: "m", pijama: "m",
      mão: "f", foto: "f", moto: "f", tribo: "f", flor: "f", mulher: "f", colher: "f", cor: "f", dor: "f", luz: "f", voz: "f",
      vez: "f", paz: "f", noite: "f", tarde: "f", gente: "f", chave: "f", árvore: "f", parede: "f", rede: "f", carne: "f",
      ponte: "f", fome: "f", morte: "f", sorte: "f", parte: "f", febre: "f", neve: "f", nuvem: "f", ordem: "f", pele: "f",
      frase: "f", classe: "f", fase: "f", base: "f", fonte: "f", mente: "f", torre: "f", lei: "f", sede: "f", mãe: "f",
      maçã: "f", irmã: "f", lã: "f", manhã: "f", avó: "f", televisão: "f", razão: "f", opinião: "f", região: "f", religião: "f",
      pressão: "f", decisão: "f", visão: "f", ocasião: "f", prisão: "f", mansão: "f", solidão: "f"
    },
    default: "m"
  },
  verbs: { present, past, future, infinitive: { other: [{ when: "([aei]r|ôr)$", add: "" }] } },
  irregular: IRREGULAR,
  copula: { lemma: "ser", forms: { present: p3("sou", "é", "são"), past: p3("era", "era", "eram"), future: p3("serei", "será", "serão") } },
  /* a place or a state takes estar, not ser */
  place: { lemma: "estar", forms: { present: p3("estou", "está", "estão"), past: p3("estava", "estava", "estavam"), future: p3("estarei", "estará", "estarão") } },
  genitive: { prep: "de" },
  modals: { possible: { verb: "poder", follows: "infinitive", place: "before" } },
  negation: { word: "não", place: "before-finite" },
  question: { strategy: "intonation", mark: "?" },
  articles: {
    indefinite: { "sg.m": "um", "sg.f": "uma" },
    definite: { "sg.m": "o", "sg.f": "a", "pl.m": "os", "pl.f": "as" },
    plural: { subject: "definite", object: "bare", oblique: "definite" },
    predicate: true
  },
  contractions: {
    "em o": "no", "em a": "na", "em os": "nos", "em as": "nas", "de o": "do", "de a": "da", "de os": "dos", "de as": "das",
    "a o": "ao", "a a": "à", "a os": "aos", "a as": "às"
  },
  nouns: {
    plural: { other: plural },
    irregular: {
      pão: { plural: "pães" }, cão: { plural: "cães" }, alemão: { plural: "alemães" }, capitão: { plural: "capitães" },
      mão: { plural: "mãos" }, irmão: { plural: "irmãos" }, cidadão: { plural: "cidadãos" }, chão: { plural: "chãos" },
      órgão: { plural: "órgãos" }, órfão: { plural: "órfãos" }, país: { plural: "países" }, mal: { plural: "males" }
    },
    pluralGuess: "s$"
  },
  adjective: {
    "sg.f": [{ cut: "om", add: "oa" }, { cut: "ês", add: "esa" }, { cut: "o", add: "a" }, { add: "" }],
    "pl.m": plural,
    "pl.f": [{ cut: "om", add: "oas" }, { cut: "ês", add: "esas" }, { cut: "o", add: "as" }, ...plural],
    other: [{ add: "" }]
  },
  clitics: { place: "before-finite", roles: ["object", "recipient"], withModal: "before-main" },
  pronouns: {
    self: { subject: "eu", object: "me", person: 1, number: "sg", clitic: "me", oblique: "mim", phrases: { companion: "comigo", instrument: "comigo", beneficiary: "para mim" } },
    listener: { subject: "você", object: "te", person: 3, number: "sg", clitic: "te", oblique: "você", phrases: { companion: "com você", instrument: "com você", beneficiary: "para você" } }
  }
} satisfies Pack2);
