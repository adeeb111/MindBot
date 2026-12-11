// Independent check of a generated sentence (audit MB-R33).
//
// The generator chooses words with the learned language model and reads its own sentence back with the same model.
// That only shows the model agrees with itself. This module checks the sentence again without the learned model: it
// uses the raw observations (what was actually taught or read), consolidated lexemes (kept after repeated review) and
// the grammar pack's own clause reader. It shares no code with the generator or the model's parser, so a fault in
// either cannot also pass this check.
import { tokenize } from "./script.ts";
import { adpositionOf, isPack2, lemmatize, packFor, pronounOf, readClause, type AnyPack } from "./grammar.ts";
import { own } from "./grammar-engine.ts";
import type { Consolidated, LangMeaning, LanguageObservation } from "./language.ts";

export type SentenceCheck = { ok: true } | { ok: false; problems: string[] };
type Feature = "negative" | "possible" | "ask" | "past" | "future";
const FEATURES: readonly Feature[] = ["negative", "possible", "ask", "past", "future"];
type Utterance = { keys: string[]; meaning: LangMeaning };

const has = (m: LangMeaning, f: Feature) =>
  f === "negative" ? m.polarity === "negative" : f === "possible" ? m.modality === "possible" :
  f === "ask" ? m.act === "ask" : m.tense === f;
const conceptsOf = (m: LangMeaning) => new Set([m.predicate, ...Object.values(m.roles)]);
const QUESTION = /[?؟？]\s*$/u;

export class MeaningChecker {
  private readonly utterances = new Map<string, Utterance[]>();
  private readonly glosses = new Map<string, Map<string, Set<string>>>();
  private readonly memo = new Map<string, Set<string>>();

  constructor(observations: readonly LanguageObservation[], consolidated: readonly Consolidated[] = []) {
    const add = (lang: string, form: string, concept: string) => {
      const forms = this.glosses.get(lang) ?? new Map<string, Set<string>>();
      this.glosses.set(lang, forms);
      const set = forms.get(form) ?? new Set<string>();
      forms.set(form, set);
      set.add(concept);
    };
    const refused = new Set<string>();
    for (const o of observations) {
      if (o.kind === "utterance" && o.lang && o.text && o.meaning) {
        const list = this.utterances.get(o.lang) ?? [];
        this.utterances.set(o.lang, list);
        list.push({ keys: tokenize(o.text).map(t => t.key), meaning: o.meaning });
      }
      if (o.kind === "gloss") {
        const form = tokenize(o.form)[0]?.key;
        if (!form) continue;
        if (o.negative) refused.add(o.lang + "\u0001" + form + "\u0001" + o.concept);
        else add(o.lang, form, o.concept);
      }
    }
    for (const c of consolidated) if (c.kind === "lexeme") {
      const form = tokenize(c.form)[0]?.key;
      if (form) add(c.lang, form, c.concept);
    }
    for (const key of refused) {
      const [lang, form, concept] = key.split("\u0001");
      this.glosses.get(lang)?.get(form)?.delete(concept);
    }
    /* A translation pair teaches the other side's meaning when one side can be read here with its grammar pack and
       raw evidence only, whether or not the other side has a pack. */
    const derived: [string, Utterance][] = [];
    for (const o of observations) {
      if (o.kind !== "aligned" || !o.text) continue;
      const sides: [string, string, string, string][] = [[o.pair.lang, o.pair.text, o.lang, o.text], [o.lang, o.text, o.pair.lang, o.pair.text]];
      for (const [known, knownText, other, otherText] of sides) {
        if (!packFor(known, knownText)) continue;
        const meaning = this.readWithPack(known, knownText);
        if (!meaning) continue;
        derived.push([other, { keys: tokenize(otherText).map(t => t.key), meaning }]);
        break;
      }
    }
    for (const [lang, u] of derived) {
      const list = this.utterances.get(lang) ?? [];
      this.utterances.set(lang, list);
      list.push(u);
    }
    this.memo.clear();
    this.links.clear();
  }

  /** Read a sentence in a pack language with the pack's clause reader and raw word evidence only. Returns nothing
   *  unless every word has exactly one evidenced concept. */
  readWithPack(lang: string, text: string): LangMeaning | undefined {
    const pack = packFor(lang, text);
    if (!pack) return undefined;
    const shape = readClause(pack, tokenize(text).map(t => t.key), QUESTION.test(text));
    if (!shape?.predicate || !shape.subject || shape.leftover.length) return undefined;
    const one = (word: string) => { const c = [...this.conceptsFor(lang, word)]; return c.length === 1 ? c[0] : undefined; };
    const predicate = one(shape.predicate.word);
    if (!predicate) return undefined;
    /* Role names for subject and object come from taught sentences with the same predicate, else the pack. */
    const frame = (this.utterances.get(lang) ?? []).find(u => u.meaning.predicate === predicate)?.meaning.roles ?? {};
    const named = (place: "subject" | "object") => Object.keys(frame).find(r => own(pack.roles, r) === place) ?? pack.defaults[place];
    const roles: Record<string, string> = {};
    const subject = one(shape.subject.word);
    if (!subject) return undefined;
    roles[named("subject")] = subject;
    if (shape.object) {
      const object = one(shape.object.word);
      if (!object) return undefined;
      roles[named("object")] = object;
    }
    for (const o of shape.obliques) {
      const role = Object.entries(pack.roles).find(([r, v]) => adpositionOf(v) === o.prep && !(r in roles))?.[0];
      const c = one(o.word);
      if (!role || !c) return undefined;
      roles[role] = c;
    }
    return { predicate, roles, polarity: shape.polarity, modality: shape.modality, act: shape.act,
      ...(shape.tense !== "present" ? { tense: shape.tense } : {}) };
  }

  /** One form for a word: with a grammar pack, its first lemma ("eats" and "ate" become "eat"). */
  private norm(lang: string, key: string): string {
    const pack = packFor(lang, key);
    return pack ? lemmatize(pack, key)[0]?.lemma ?? key : key;
  }

  private readonly links = new Map<string, Map<string, Set<string>>>();
  /** Word-to-concept links from taught sentences alone. A word and a concept are linked when the word is in every
   *  sentence that holds the concept and the concept in every sentence that holds the word, and one of the two is
   *  then the only candidate left. Linked pairs are taken out and the rest are tried again. A single sentence
   *  links nothing, because every word in it fits every concept. */
  private linksOf(lang: string): Map<string, Set<string>> {
    const ready = this.links.get(lang);
    if (ready) return ready;
    const out = new Map<string, Set<string>>();
    this.links.set(lang, out);
    const taught = (this.utterances.get(lang) ?? []).map(u => ({ words: new Set(u.keys.map(k => this.norm(lang, k))), concepts: conceptsOf(u.meaning) }));
    const wordsFor = new Map<string, Set<string>>(), conceptsFor = new Map<string, Set<string>>();
    const meet = <K>(map: Map<K, Set<string>>, key: K, here: Set<string>) => {
      const was = map.get(key);
      map.set(key, was ? new Set([...was].filter(x => here.has(x))) : new Set(here));
    };
    for (const u of taught) {
      for (const c of u.concepts) meet(wordsFor, c, u.words);
      for (const w of u.words) meet(conceptsFor, w, u.concepts);
    }
    const takenWords = new Set<string>(), takenConcepts = new Set<string>();
    for (let round = 0; round < 8; round++) {
      let changed = false;
      for (const [c, words] of wordsFor) {
        if (takenConcepts.has(c)) continue;
        const left = [...words].filter(w => !takenWords.has(w) && conceptsFor.get(w)?.has(c));
        const pick = left.length === 1 ? left[0] :
          left.filter(w => [...conceptsFor.get(w)!].filter(x => !takenConcepts.has(x)).length === 1);
        const chosen = typeof pick === "string" ? pick : pick.length === 1 ? pick[0] : undefined;
        if (!chosen) continue;
        out.set(chosen, new Set([...(out.get(chosen) ?? []), c]));
        takenWords.add(chosen);
        takenConcepts.add(c);
        changed = true;
      }
      if (!changed) break;
    }
    return out;
  }

  /** The concepts that raw evidence ties to a word: a gloss, a consolidated lexeme, a pack pronoun or a link from
   *  taught sentences. */
  conceptsFor(lang: string, key: string): Set<string> {
    const id = lang + "\u0001" + key;
    const cached = this.memo.get(id);
    if (cached) return cached;
    const out = new Set<string>();
    this.memo.set(id, out);
    const pack = packFor(lang, key);
    const forms = pack ? [key, ...lemmatize(pack, key).map(l => l.lemma)] : [key];
    for (const f of forms) for (const c of this.glosses.get(lang)?.get(f) ?? []) out.add(c);
    const pronoun = pack ? pronounOf(pack, key) : undefined;
    if (pronoun) out.add(pronoun);
    /* Under an engine 2 pack a form may have several lemmas (comió: comer, comiar), so links are looked up by each. */
    const linked = pack && isPack2(pack) ? [this.norm(lang, key), ...lemmatize(pack, key).map(l => l.lemma)] : [this.norm(lang, key)];
    for (const k of new Set(linked)) for (const c of this.linksOf(lang).get(k) ?? []) out.add(c);
    return out;
  }

  /** Words that appeared only in taught sentences with a feature, never in ones without it. */
  private markers(lang: string, f: Feature): Set<string> {
    const list = this.utterances.get(lang) ?? [];
    const withIt = new Set(list.filter(u => has(u.meaning, f)).flatMap(u => u.keys));
    for (const u of list) if (!has(u.meaning, f)) for (const k of u.keys) withIt.delete(k);
    return withIt;
  }

  check(lang: string, text: string, intended: LangMeaning): SentenceCheck {
    const keys = tokenize(text).map(t => t.key);
    if (!keys.length) return { ok: false, problems: ["empty sentence"] };
    const pack = packFor(lang, text);
    return pack ? this.checkWithPack(pack, lang, text, keys, intended) : this.checkFromEvidence(lang, text, keys, intended);
  }

  private checkWithPack(pack: AnyPack, lang: string, text: string, keys: string[], m: LangMeaning): SentenceCheck {
    const problems: string[] = [];
    const shape = readClause(pack, keys, QUESTION.test(text));
    if (!shape?.predicate || !shape.subject) return { ok: false, problems: ["the grammar cannot read the sentence"] };
    if (shape.leftover.length) problems.push("words the grammar cannot place: " + shape.leftover.join(" "));
    if (shape.polarity !== m.polarity) problems.push("polarity differs");
    if (shape.modality !== m.modality) problems.push("modality differs");
    if (shape.act !== m.act) problems.push("statement or question differs");
    if (shape.tense !== (m.tense ?? "present")) problems.push("tense differs");
    if (!this.conceptsFor(lang, shape.predicate.word).has(m.predicate)) problems.push("no evidence that '" + shape.predicate.word + "' means " + m.predicate);
    const slots: { place: string; word: string }[] = [{ place: "subject", word: shape.subject.word }];
    if (shape.object) slots.push({ place: "object", word: shape.object.word });
    for (const o of shape.obliques) slots.push({ place: "prep:" + o.prep, word: o.word });
    if (slots.length !== Object.keys(m.roles).length) problems.push("the sentence has " + slots.length + " participants, the meaning " + Object.keys(m.roles).length);
    const used = new Set<number>();
    for (const [role, concept] of Object.entries(m.roles)) {
      const how = own(pack.roles, role);
      const place = how === "subject" || how === "object" ? how : how ? "prep:" + adpositionOf(how) : undefined;
      const i = slots.findIndex((s, n) => !used.has(n) && (place === undefined ? !s.place.startsWith("prep:") : s.place === place) &&
        this.conceptsFor(lang, s.word).has(concept));
      if (i < 0) { problems.push("no word for " + role + " " + concept + " in the right place"); continue; }
      used.add(i);
    }
    return problems.length ? { ok: false, problems } : { ok: true };
  }

  private checkFromEvidence(lang: string, text: string, keys: string[], m: LangMeaning): SentenceCheck {
    const problems: string[] = [];
    const taught = this.utterances.get(lang) ?? [];
    if (!taught.length) return { ok: false, problems: ["no taught sentences in " + lang + " to check against"] };
    const markerWords = new Set<string>();
    for (const f of FEATURES) {
      const words = this.markers(lang, f);
      for (const w of words) markerWords.add(w);
      const present = keys.some(k => words.has(k)) || (f === "ask" && QUESTION.test(text));
      if (has(m, f) && !present) problems.push("no evidenced marker for " + f);
      if (!has(m, f) && keys.some(k => words.has(k))) problems.push("a marker for " + f + " is present but not meant");
    }
    const wanted = conceptsOf(m);
    const positionOf = new Map<string, number>();
    keys.forEach((k, i) => {
      if (markerWords.has(k)) return;
      const means = this.conceptsFor(lang, k);
      const hits = [...means].filter(c => wanted.has(c));
      for (const c of hits) if (!positionOf.has(c)) positionOf.set(c, i);
      if (!hits.length && means.size) problems.push("'" + k + "' carries a meaning that was not intended");
    });
    for (const c of wanted) if (!positionOf.has(c)) problems.push("no evidenced word for " + c);
    /* Who did what to whom: the order of the participants must match an order seen in a taught sentence with the
       same roles. */
    const roles = Object.keys(m.roles).sort();
    if (roles.length > 1 && roles.every(r => positionOf.has(m.roles[r]))) {
      const order = (pos: (r: string) => number) => [...roles].sort((a, b) => pos(a) - pos(b)).join(" ");
      const mine = order(r => positionOf.get(m.roles[r])!);
      const seen = new Set<string>();
      for (const u of taught) {
        if (Object.keys(u.meaning.roles).sort().join(" ") !== roles.join(" ")) continue;
        const pos = (r: string) => u.keys.findIndex(k => this.conceptsFor(lang, k).has(u.meaning.roles[r]));
        if (roles.every(r => pos(r) >= 0)) seen.add(order(pos));
      }
      if (!seen.has(mine)) problems.push("participant order " + mine + " was never seen with these roles");
    }
    return problems.length ? { ok: false, problems } : { ok: true };
  }
}
