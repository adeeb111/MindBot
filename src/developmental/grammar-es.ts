// Spanish grammar pack (engine 2). Data only; see docs/GRAMMAR-PACKS.md for the format and the limits.
// Lemmas are infinitives (-ar, -er, -ir). Only yo, tú, él/ella and ellos/ellas forms are given: the speaker, the
// listener, and third persons. The copula is ser; estar is not modelled as a copula.
import type { Pack2, Rule, Table } from "./grammar-engine.ts";

/** Endings for -ar, -er and -ir verbs. The -er and -ir rules come first: generation picks a rule by the lemma's
 *  ending either way, and reading then offers comer before comiar for comió. */
const by3 = (ar: string, er: string, ir: string): Rule[] => [{ cut: "er", add: er }, { cut: "ir", add: ir }, { cut: "ar", add: ar }];
const VOWEL = "[aeiouáéó]$";

const present: Table = {
  "1sg": [{ when: "[^gq]uir$", cut: "ir", add: "yo" }, ...by3("o", "o", "o")],
  "2sg": [{ when: "[^gq]uir$", cut: "ir", add: "yes" }, ...by3("as", "es", "es")],
  "3sg": [{ when: "[^gq]uir$", cut: "ir", add: "ye" }, ...by3("a", "e", "e")],
  "3pl": [{ when: "[^gq]uir$", cut: "ir", add: "yen" }, ...by3("an", "en", "en")]
};
/* Preterite. Spelling changes before é (buscar → busqué, llegar → llegué, empezar → empecé); a vowel before -er or
   -uir takes y in the third person (leer → leyó, construir → construyó) and í in leíste. */
const past: Table = {
  "1sg": [{ cut: "car", add: "qué" }, { cut: "gar", add: "gué" }, { cut: "zar", add: "cé" }, ...by3("é", "í", "í")],
  "2sg": [{ when: "[aeo]er$", cut: "er", add: "íste" }, ...by3("aste", "iste", "iste")],
  "3sg": [{ when: "[aeo]er$", cut: "er", add: "yó" }, { when: "[^gq]uir$", cut: "ir", add: "yó" }, ...by3("ó", "ió", "ió")],
  "3pl": [{ when: "[aeo]er$", cut: "er", add: "yeron" }, { when: "[^gq]uir$", cut: "ir", add: "yeron" }, ...by3("aron", "ieron", "ieron")]
};
/* Future and infinitive rules check the lemma's ending, so that reading does not take "compr" as the lemma of compré. */
const INF = "[aeií]r$";
const future: Table = { "1sg": [{ when: INF, add: "é" }], "2sg": [{ when: INF, add: "ás" }], "3sg": [{ when: INF, add: "á" }], "3pl": [{ when: INF, add: "án" }] };

const p4 = (a: string, b: string, c: string, d: string) => ({ "1sg": a, "2sg": b, "3sg": c, "3pl": d });
const futureStem = (stem: string) => p4(stem + "é", stem + "ás", stem + "á", stem + "án");

const IRREGULAR: Pack2["irregular"] = {
  ser: { present: p4("soy", "eres", "es", "son"), past: p4("fui", "fuiste", "fue", "fueron") },
  estar: { present: p4("estoy", "estás", "está", "están"), past: p4("estuve", "estuviste", "estuvo", "estuvieron") },
  ir: { present: p4("voy", "vas", "va", "van"), past: p4("fui", "fuiste", "fue", "fueron") },
  tener: { present: p4("tengo", "tienes", "tiene", "tienen"), past: p4("tuve", "tuviste", "tuvo", "tuvieron"), future: futureStem("tendr") },
  hacer: { present: p4("hago", "haces", "hace", "hacen"), past: p4("hice", "hiciste", "hizo", "hicieron"), future: futureStem("har") },
  poder: { present: p4("puedo", "puedes", "puede", "pueden"), past: p4("pude", "pudiste", "pudo", "pudieron"), future: futureStem("podr") },
  decir: { present: p4("digo", "dices", "dice", "dicen"), past: p4("dije", "dijiste", "dijo", "dijeron"), future: futureStem("dir") },
  ver: { present: p4("veo", "ves", "ve", "ven"), past: p4("vi", "viste", "vio", "vieron") },
  dar: { present: p4("doy", "das", "da", "dan"), past: p4("di", "diste", "dio", "dieron") },
  saber: { present: p4("sé", "sabes", "sabe", "saben"), past: p4("supe", "supiste", "supo", "supieron"), future: futureStem("sabr") },
  querer: { present: p4("quiero", "quieres", "quiere", "quieren"), past: p4("quise", "quisiste", "quiso", "quisieron"), future: futureStem("querr") },
  venir: { present: p4("vengo", "vienes", "viene", "vienen"), past: p4("vine", "viniste", "vino", "vinieron"), future: futureStem("vendr") },
  poner: { present: p4("pongo", "pones", "pone", "ponen"), past: p4("puse", "pusiste", "puso", "pusieron"), future: futureStem("pondr") },
  salir: { present: p4("salgo", "sales", "sale", "salen"), future: futureStem("saldr") },
  leer: { past: p4("leí", "leíste", "leyó", "leyeron") },
  traer: { present: p4("traigo", "traes", "trae", "traen"), past: p4("traje", "trajiste", "trajo", "trajeron") },
  conocer: { present: { "1sg": "conozco" } },
  oír: { present: p4("oigo", "oyes", "oye", "oyen"), past: p4("oí", "oíste", "oyó", "oyeron"), future: futureStem("oir") },
  /* Stem-changing verbs: the stem vowel changes in the present (and -ir verbs in the third-person preterite). */
  pensar: { present: p4("pienso", "piensas", "piensa", "piensan") },
  cerrar: { present: p4("cierro", "cierras", "cierra", "cierran") },
  empezar: { present: p4("empiezo", "empiezas", "empieza", "empiezan") },
  entender: { present: p4("entiendo", "entiendes", "entiende", "entienden") },
  perder: { present: p4("pierdo", "pierdes", "pierde", "pierden") },
  contar: { present: p4("cuento", "cuentas", "cuenta", "cuentan") },
  encontrar: { present: p4("encuentro", "encuentras", "encuentra", "encuentran") },
  mostrar: { present: p4("muestro", "muestras", "muestra", "muestran") },
  volver: { present: p4("vuelvo", "vuelves", "vuelve", "vuelven") },
  jugar: { present: p4("juego", "juegas", "juega", "juegan") },
  dormir: { present: p4("duermo", "duermes", "duerme", "duermen"), past: { "3sg": "durmió", "3pl": "durmieron" } },
  pedir: { present: p4("pido", "pides", "pide", "piden"), past: { "3sg": "pidió", "3pl": "pidieron" } },
  servir: { present: p4("sirvo", "sirves", "sirve", "sirven"), past: { "3sg": "sirvió", "3pl": "sirvieron" } },
  repetir: { present: p4("repito", "repites", "repite", "repiten"), past: { "3sg": "repitió", "3pl": "repitieron" } },
  seguir: { present: p4("sigo", "sigues", "sigue", "siguen"), past: { "3sg": "siguió", "3pl": "siguieron" } },
  sentir: { present: p4("siento", "sientes", "siente", "sienten"), past: { "3sg": "sintió", "3pl": "sintieron" } },
  preferir: { present: p4("prefiero", "prefieres", "prefiere", "prefieren"), past: { "3sg": "prefirió", "3pl": "prefirieron" } }
};

/* Nouns of two or more syllables in an unstressed vowel + s do not change (el lunes, los lunes). A written accent on
   the last syllable falls away in the plural (canción → canciones). */
const plural: Rule[] = [{ when: VOWEL, add: "s" }, { when: "[aeiou][^aeiouáéíóú]*[aeiou]s$", add: "" }, { cut: "ión", add: "iones" },
  { cut: "ón", add: "ones" }, { cut: "án", add: "anes" }, { cut: "és", add: "eses" }, { cut: "ín", add: "ines" }, { cut: "ús", add: "uses" },
  { cut: "z", add: "ces" }, { add: "es" }];

export const SPANISH: Pack2 = Object.freeze({
  engine: 2,
  code: "es",
  name: "Español",
  script: "Latin",
  order: "SVO",
  vowels: "aeiouáéíóú",
  roles: {
    agent: "subject", subject: "subject", experiencer: "subject", possessor: "subject",
    theme: "object", object: "object", patient: "object", possessed: "object",
    recipient: { prep: "a" }, goal: { prep: "a" }, location: { prep: "en" }, instrument: { prep: "con" },
    source: { prep: "de" }, companion: { prep: "con" }, beneficiary: { prep: "para" }, topic: { prep: "sobre" }
  },
  defaults: { subject: "agent", object: "theme" },
  gender: {
    rules: [{ when: "(ción|sión|dad|tad|tud)$", gender: "f" }, { when: "a$", gender: "f" }],
    /* Common exceptions: masculine nouns in -a, and feminine nouns in -o, -e or a consonant. */
    words: {
      día: "m", mapa: "m", problema: "m", sistema: "m", tema: "m", idioma: "m", programa: "m", planeta: "m", clima: "m", sofá: "m",
      mano: "f", foto: "f", moto: "f", radio: "f", leche: "f", noche: "f", gente: "f", llave: "f", nube: "f", clase: "f", calle: "f",
      carne: "f", fuente: "f", muerte: "f", parte: "f", suerte: "f", tarde: "f", sangre: "f", mente: "f", torre: "f", nieve: "f",
      flor: "f", mujer: "f", piel: "f", sal: "f", miel: "f", luz: "f", voz: "f", vez: "f", paz: "f", red: "f", pared: "f", sed: "f",
      imagen: "f", razón: "f", ley: "f", nariz: "f", cruz: "f", cárcel: "f"
    },
    default: "m"
  },
  verbs: { present, past, future, infinitive: { other: [{ when: INF, add: "" }] } },
  irregular: IRREGULAR,
  copula: { lemma: "ser", forms: { present: p4("soy", "eres", "es", "son"), past: p4("era", "eras", "era", "eran"), future: p4("seré", "serás", "será", "serán") } },
  /* a place takes estar, not ser: Francia está en Europa */
  place: { lemma: "estar", forms: { present: p4("estoy", "estás", "está", "están"), past: p4("estaba", "estabas", "estaba", "estaban"), future: p4("estaré", "estarás", "estará", "estarán") } },
  genitive: { prep: "de" },
  modals: { possible: { verb: "poder", follows: "infinitive", place: "before" } },
  negation: { word: "no", place: "before-finite" },
  question: { strategy: "intonation", open: "¿", mark: "?" },
  articles: {
    indefinite: { "sg.m": "un", "sg.f": "una" },
    definite: { "sg.m": "el", "sg.f": "la", "pl.m": "los", "pl.f": "las" },
    plural: { subject: "definite", object: "bare", oblique: "bare" },
    predicate: true
  },
  contractions: { "a el": "al", "de el": "del" },
  nouns: { plural: { other: plural }, irregular: { joven: { plural: "jóvenes" }, examen: { plural: "exámenes" } }, pluralGuess: "s$" },
  adjective: {
    "sg.f": [{ cut: "o", add: "a" }, { add: "" }],
    "pl.m": [{ when: VOWEL, add: "s" }, { cut: "z", add: "ces" }, { add: "es" }],
    "pl.f": [{ cut: "o", add: "as" }, { when: VOWEL, add: "s" }, { cut: "z", add: "ces" }, { add: "es" }],
    other: [{ add: "" }]
  },
  nameObject: { word: "a", place: "before" },
  clitics: { place: "before-finite", roles: ["object", "recipient"] },
  pronouns: {
    self: { subject: "yo", object: "me", person: 1, number: "sg", clitic: "me", oblique: "mí", phrases: { companion: "conmigo", instrument: "conmigo", beneficiary: "para mí" } },
    listener: { subject: "tú", object: "te", person: 2, number: "sg", clitic: "te", oblique: "ti", phrases: { companion: "contigo", instrument: "contigo", beneficiary: "para ti" } }
  }
} satisfies Pack2);
