// French grammar pack (engine 2). Data only; see docs/GRAMMAR-PACKS.md for the format.
// Lemmas are infinitives (-er, -ir, -re). Only je, tu, il/elle and ils/elles forms are given: the speaker, the
// listener, and third persons. The past is the passé composé (avoir or être + participle). The copula is être.
//
// Limits:
// - No nous or vous. The listener is tu. The speaker and the listener are taken as masculine (je suis allé).
// - Every -ir verb not on the irregular list is taken as a second-group verb (finir: finis, finit, finissent).
//   Regular -re forms are given only for -andre, -endre, -ondre, -erdre and -ordre verbs (vendre, perdre); another
//   -re verb not on the list has no present or past.
// - Stem changes: -érer, -éter, -éder (préfère) and -oyer, -uyer (nettoie) are rules; acheter, appeler, jeter,
//   lever, mener and a few more are listed. A verb with another stem change gets regular forms.
// - Only the listed être verbs take être in the past; their participle agrees with the subject. A participle does
//   not agree with an object clitic before it (Sara m'a vu, even from a woman speaker).
// - Questions are intonation only, written as in Quebec with no space before ? (Tu manges du pain?).
// - In a negative clause, an object's un, une, du, de la, des become de (pas de pain). The reader takes de + a bare
//   noun after a negative verb as that object, so "Jean ne vient pas de Paris" is read with Paris as the object.
//   Source de + definite article (du lait, des villes) is read as a partitive object.
// - A plural noun predicate has no article (Les chats sont animaux, where French needs des animaux).
// - Mute and aspirate h are not told apart: every h counts as a vowel for elision (l'homme, but also l'héros).
// - Noun gender comes from endings (-tion, -sion, -té, -ette, -elle, -ure, -ance, -ence, -ée, and also -ion, -ie,
//   -ille, -ine, -aine, -ise, -ière are feminine; the rest masculine) and an exception list of about 170 nouns. On a
//   sample of 104 common nouns not on the list, 15 came out wrong, all feminine nouns in -e (réponse, banque).
//   Names in -a and some feminine name endings are feminine.
// - Adjectives: +e, -eux → -euse, -if → -ive, -er → -ère, -el → -elle, -en → -enne, -on → -onne; beau, blanc,
//   gentil and other irregular adjectives are not handled.
import type { Pack2, Rule, Table } from "./grammar-engine.ts";

/* Regular -re verbs. Others (prendre, mettre, lire ...) are irregular. */
const RE = "(andre|endre|ondre|erdre|ordre)$";
const by3 = (er: string, ir: string, re: string): Rule[] => [{ cut: "er", add: er }, { cut: "ir", add: ir }, { when: RE, cut: "re", add: re }];
/* -érer, -éter, -éder change é to è before a silent ending; -oyer and -uyer change y to i. */
const grave = (e: string): Rule[] => [{ cut: "érer", add: "èr" + e }, { cut: "éter", add: "èt" + e }, { cut: "éder", add: "èd" + e },
  { when: "[ou]yer$", cut: "yer", add: "i" + e }];

const present: Table = {
  "1sg": [...grave("e"), ...by3("e", "is", "s")],
  "2sg": [...grave("es"), ...by3("es", "is", "s")],
  "3sg": [...grave("e"), ...by3("e", "it", "")],
  "3pl": [...grave("ent"), ...by3("ent", "issent", "ent")]
};
/* Passé composé: avoir + participle, as one two-word form. */
const pc = (aux: string): Rule[] => [{ cut: "er", pre: aux + " ", add: "é" }, { cut: "ir", pre: aux + " ", add: "i" }, { when: RE, cut: "re", pre: aux + " ", add: "u" }];
const past: Table = { "1sg": pc("ai"), "2sg": pc("as"), "3sg": pc("a"), "3pl": pc("ont") };
/* Future: -er and -ir verbs add the endings to the infinitive; -re verbs drop the e. */
const fut = (e: string): Rule[] => [{ when: "[ou]yer$", cut: "yer", add: "ier" + e }, { when: "[ei]r$", add: e }, { when: "re$", cut: "e", add: e }];
const future: Table = { "1sg": fut("ai"), "2sg": fut("as"), "3sg": fut("a"), "3pl": fut("ont") };

const p4 = (a: string, b: string, c: string, d: string) => ({ "1sg": a, "2sg": b, "3sg": c, "3pl": d });
const futureStem = (stem: string) => p4(stem + "ai", stem + "as", stem + "a", stem + "ont");
const avoir = (participle: string) => p4("ai " + participle, "as " + participle, "a " + participle, "ont " + participle);
/* Verbs whose passé composé takes être: the participle agrees with the subject. */
const etre = (participle: string) => ({
  "1sg": "suis " + participle, "2sg": "es " + participle, "3sg": "est " + participle, "3pl": "sont " + participle + "s",
  "1sg.f": "suis " + participle + "e", "2sg.f": "es " + participle + "e", "3sg.f": "est " + participle + "e", "3pl.f": "sont " + participle + "es"
});

const IRREGULAR: Pack2["irregular"] = {
  être: { present: p4("suis", "es", "est", "sont"), past: avoir("été"), future: futureStem("ser") },
  avoir: { present: p4("ai", "as", "a", "ont"), past: avoir("eu"), future: futureStem("aur") },
  aller: { present: p4("vais", "vas", "va", "vont"), past: etre("allé"), future: futureStem("ir") },
  faire: { present: p4("fais", "fais", "fait", "font"), past: avoir("fait"), future: futureStem("fer") },
  pouvoir: { present: p4("peux", "peux", "peut", "peuvent"), past: avoir("pu"), future: futureStem("pourr") },
  vouloir: { present: p4("veux", "veux", "veut", "veulent"), past: avoir("voulu"), future: futureStem("voudr") },
  voir: { present: p4("vois", "vois", "voit", "voient"), past: avoir("vu"), future: futureStem("verr") },
  prendre: { present: p4("prends", "prends", "prend", "prennent"), past: avoir("pris") },
  comprendre: { present: p4("comprends", "comprends", "comprend", "comprennent"), past: avoir("compris") },
  apprendre: { present: p4("apprends", "apprends", "apprend", "apprennent"), past: avoir("appris") },
  boire: { present: p4("bois", "bois", "boit", "boivent"), past: avoir("bu") },
  lire: { present: p4("lis", "lis", "lit", "lisent"), past: avoir("lu") },
  écrire: { present: p4("écris", "écris", "écrit", "écrivent"), past: avoir("écrit") },
  dire: { present: p4("dis", "dis", "dit", "disent"), past: avoir("dit") },
  venir: { present: p4("viens", "viens", "vient", "viennent"), past: etre("venu"), future: futureStem("viendr") },
  devenir: { present: p4("deviens", "deviens", "devient", "deviennent"), past: etre("devenu"), future: futureStem("deviendr") },
  tenir: { present: p4("tiens", "tiens", "tient", "tiennent"), past: avoir("tenu"), future: futureStem("tiendr") },
  savoir: { present: p4("sais", "sais", "sait", "savent"), past: avoir("su"), future: futureStem("saur") },
  devoir: { present: p4("dois", "dois", "doit", "doivent"), past: avoir("dû"), future: futureStem("devr") },
  recevoir: { present: p4("reçois", "reçois", "reçoit", "reçoivent"), past: avoir("reçu"), future: futureStem("recevr") },
  mettre: { present: p4("mets", "mets", "met", "mettent"), past: avoir("mis") },
  dormir: { present: p4("dors", "dors", "dort", "dorment") },
  partir: { present: p4("pars", "pars", "part", "partent"), past: etre("parti") },
  sortir: { present: p4("sors", "sors", "sort", "sortent"), past: etre("sorti") },
  sentir: { present: p4("sens", "sens", "sent", "sentent") },
  servir: { present: p4("sers", "sers", "sert", "servent") },
  courir: { present: p4("cours", "cours", "court", "courent"), past: avoir("couru"), future: futureStem("courr") },
  ouvrir: { present: p4("ouvre", "ouvres", "ouvre", "ouvrent"), past: avoir("ouvert") },
  offrir: { present: p4("offre", "offres", "offre", "offrent"), past: avoir("offert") },
  connaître: { present: p4("connais", "connais", "connaît", "connaissent"), past: avoir("connu") },
  croire: { present: p4("crois", "crois", "croit", "croient"), past: avoir("cru") },
  vivre: { present: p4("vis", "vis", "vit", "vivent"), past: avoir("vécu") },
  conduire: { present: p4("conduis", "conduis", "conduit", "conduisent"), past: avoir("conduit") },
  envoyer: { future: futureStem("enverr") },
  /* -er verbs with a stem change before a silent ending. */
  acheter: { present: p4("achète", "achètes", "achète", "achètent"), future: futureStem("achèter") },
  lever: { present: p4("lève", "lèves", "lève", "lèvent"), future: futureStem("lèver") },
  mener: { present: p4("mène", "mènes", "mène", "mènent"), future: futureStem("mèner") },
  amener: { present: p4("amène", "amènes", "amène", "amènent"), future: futureStem("amèner") },
  appeler: { present: p4("appelle", "appelles", "appelle", "appellent"), future: futureStem("appeller") },
  jeter: { present: p4("jette", "jettes", "jette", "jettent"), future: futureStem("jetter") },
  /* -er verbs whose passé composé takes être. */
  arriver: { past: etre("arrivé") }, entrer: { past: etre("entré") }, rester: { past: etre("resté") },
  tomber: { past: etre("tombé") }, monter: { past: etre("monté") }, retourner: { past: etre("retourné") }
};

/* Most nouns add -s; -eau and -eu add -x; -al becomes -aux; -s, -x and -z do not change. */
const plural: Rule[] = [{ when: "[sxz]$", add: "" }, { cut: "eau", add: "eaux" }, { cut: "eu", add: "eux" }, { cut: "al", add: "aux" }, { add: "s" }];

export const FRENCH: Pack2 = Object.freeze({
  engine: 2,
  code: "fr",
  name: "Français",
  script: "Latin",
  order: "SVO",
  vowels: "aeiouhàâéèêëîïôûùœ",
  roles: {
    agent: "subject", subject: "subject", experiencer: "subject", possessor: "subject",
    theme: "object", object: "object", patient: "object", possessed: "object",
    recipient: { prep: "à" }, goal: { prep: "à" }, location: { prep: "dans" }, instrument: { prep: "avec" },
    source: { prep: "de" }, companion: { prep: "avec" }, beneficiary: { prep: "pour" }, topic: { prep: "sur" }
  },
  defaults: { subject: "agent", object: "theme" },
  gender: {
    rules: [{ when: "(tion|sion|té|ette|elle|ure|ance|ence|ée)$", gender: "f" }, { when: "(ion|ie|ille|eille|[^o]ine|aine|ise|ière)$", gender: "f" }],
    /* Names in -a, and common feminine name endings (Marie, Claire, Anne, Hélène, Céline, Louise, Isabelle). */
    names: [{ when: "(a|ie|ire|anne|enne|ène|[^o]ine|ise|lice|trice|elle|ette|ude)$", gender: "f" }],
    words: {
      été: "m", côté: "m", comité: "m", pâté: "m", musée: "m", lycée: "m", trophée: "m", silence: "m", squelette: "m", murmure: "m", traité: "m",
      avion: "m", camion: "m", million: "m", lion: "m", champion: "m", génie: "m", parapluie: "m", incendie: "m", magazine: "m",
      domaine: "m", cimetière: "m", gorille: "m",
      maison: "f", eau: "f", peau: "f", mer: "f", fleur: "f", main: "f", nuit: "f", clé: "f", ville: "f", pomme: "f", table: "f",
      porte: "f", femme: "f", fille: "f", mère: "f", sœur: "f", tante: "f", école: "f", chambre: "f", cuisine: "f", plage: "f",
      page: "f", image: "f", langue: "f", lettre: "f", chose: "f", vie: "f", faim: "f", soif: "f", terre: "f", lune: "f",
      route: "f", rue: "f", forêt: "f", tête: "f", bouche: "f", jambe: "f", chaise: "f", boîte: "f", robe: "f", chemise: "f",
      souris: "f", pluie: "f", neige: "f", viande: "f", salade: "f", soupe: "f", banane: "f", orange: "f", glace: "f", bière: "f",
      farine: "f", crème: "f", tasse: "f", assiette: "f", cuillère: "f", poire: "f", carotte: "f", tomate: "f", pizza: "f",
      semaine: "f", heure: "f", minute: "f", famille: "f", fois: "f", voix: "f", croix: "f", noix: "f", paix: "f", loi: "f",
      peur: "f", couleur: "f", chaleur: "f", valeur: "f", odeur: "f", douleur: "f", erreur: "f", fin: "f", raison: "f",
      leçon: "f", chanson: "f", façon: "f", boisson: "f", prison: "f", saison: "f", photo: "f", radio: "f", moto: "f", auto: "f",
      dent: "f", mort: "f", part: "f", histoire: "f", mémoire: "f", victoire: "f", fête: "f", bête: "f", planète: "f", île: "f",
      ligne: "f", montagne: "f", campagne: "f", guerre: "f", pierre: "f", affaire: "f", classe: "f", place: "f", face: "f",
      musique: "f", boutique: "f", église: "f", valise: "f", personne: "f", reine: "f", fourmi: "f", voiture: "f", amie: "f",
      gare: "f", course: "f", idée: "f", année: "f", journée: "f", soirée: "f", matinée: "f", entrée: "f", cour: "f",
      vache: "f", poule: "f", chèvre: "f", abeille: "f", mouche: "f", baleine: "f", girafe: "f", tortue: "f",
      lampe: "f", fenêtre: "f", carte: "f", feuille: "f", herbe: "f", rose: "f", plante: "f", étoile: "f", province: "f",
      jupe: "f", veste: "f", chaussure: "f", bague: "f", montre: "f", clef: "f", télé: "f"
    },
    default: "m"
  },
  verbs: { present, past, future, infinitive: { other: [{ when: "(er|ir|re)$", add: "" }] } },
  irregular: IRREGULAR,
  copula: { lemma: "être", forms: { present: p4("suis", "es", "est", "sont"), past: p4("étais", "étais", "était", "étaient"), future: futureStem("ser") } },
  /* a country or a continent is "en": la France est en Europe */
  place: { role: { prep: "en" } },
  genitive: { prep: "de" },
  modals: { possible: { verb: "pouvoir", follows: "infinitive", place: "before" } },
  negation: { word: "ne", place: "around", after: "pas", wrapFirst: true },
  question: { strategy: "intonation", mark: "?" },
  articles: {
    indefinite: { "sg.m": "un", "sg.f": "une" },
    definite: { "sg.m": "le", "sg.f": "la", pl: "les" },
    partitive: { "sg.m": "de le", "sg.f": "de la", pl: "de les" },
    plural: { subject: "definite", object: "partitive", oblique: "definite" },
    predicate: true,
    negative: "de"
  },
  contractions: { "de le": "du", "de les": "des", "à le": "au", "à les": "aux" },
  elision: { le: "l'", la: "l'", de: "d'", ne: "n'", je: "j'", me: "m'", te: "t'" },
  elideFirst: true,
  nouns: {
    plural: { other: plural },
    irregular: { œil: { plural: "yeux" }, ciel: { plural: "cieux" }, travail: { plural: "travaux" }, bal: { plural: "bals" },
      festival: { plural: "festivals" }, carnaval: { plural: "carnavals" }, pneu: { plural: "pneus" }, bleu: { plural: "bleus" } },
    pluralGuess: "[sx]$"
  },
  adjective: {
    "sg.f": [{ cut: "eux", add: "euse" }, { cut: "if", add: "ive" }, { cut: "er", add: "ère" }, { cut: "el", add: "elle" }, { cut: "en", add: "enne" },
      { cut: "on", add: "onne" }, { when: "e$", add: "" }, { add: "e" }],
    "pl.m": [{ when: "[sx]$", add: "" }, { cut: "eau", add: "eaux" }, { cut: "al", add: "aux" }, { add: "s" }],
    "pl.f": [{ cut: "eux", add: "euses" }, { cut: "if", add: "ives" }, { cut: "er", add: "ères" }, { cut: "el", add: "elles" }, { cut: "en", add: "ennes" },
      { cut: "on", add: "onnes" }, { when: "e$", add: "s" }, { add: "es" }],
    other: [{ add: "" }]
  },
  clitics: { place: "before-finite", roles: ["object", "recipient"], withModal: "before-main" },
  pronouns: {
    self: { subject: "je", object: "me", person: 1, number: "sg", clitic: "me", oblique: "moi", phrases: { companion: "avec moi", instrument: "avec moi", beneficiary: "pour moi" } },
    listener: { subject: "tu", object: "te", person: 2, number: "sg", clitic: "te", oblique: "toi", phrases: { companion: "avec toi", instrument: "avec toi", beneficiary: "pour toi" } }
  }
} satisfies Pack2);
