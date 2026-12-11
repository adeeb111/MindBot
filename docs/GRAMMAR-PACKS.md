# Grammar packs

A grammar pack tells MindBot how a language builds a simple sentence. It holds closed-class knowledge only:
verb endings, agreement, the copula, modals, negation, questions, articles, adpositions, cases and the pronouns
for the speaker and the listener. Content words and their meanings are not in a pack. They are learned from
taught sentences.

Packs are plain data. `validPack` checks every pack before use. A pack that fails is not used.

## Two engines

- **English** keeps the first engine (`GrammarPack` in `src/developmental/grammar.ts`). Its output did not change
  when the general engine was added. `tests/grammar-packs.test.ts` checks 672 English sentences against strings
  saved before the change.
- **Every other language** uses the general engine (`engine: 2`, the `Pack2` type in
  `src/developmental/grammar-engine.ts`). Spanish (`grammar-es.ts`) and Hindi (`grammar-hi.ts`) ship now.

`PACKS` in `grammar.ts` lists the packs by language code.

## What the general engine does

**Saying.** `generate(pack, clause)` builds a sentence from a clause: a predicate (verb, adjective or noun), its
roles, tense (present, past, future), polarity, modality (asserted or possible) and act (statement or question).

**Reading.** `readClause(pack, keys, questionMark)` works by synthesis. It finds the possible lemmas of each word,
makes every verb group the pack allows for them, and keeps the one the sentence holds. It then splits the other
words into the subject, the object and the obliques, by word order, adpositions, articles and pronouns. It checks
agreement. It returns a `ClauseShape`, with `mass` on a noun read with a partitive or plural-or-mass article, and
`agreement` with the genders the verb form allows. If no reading leaves every word used, it returns nothing.

**Script gate.** A pack reads a sentence only when the sentence's main script is the pack's script. Hindi does not
read Latin text and Spanish does not read Devanagari.

**Text form.** Pack data must be in Unicode NFC. Output is NFC.

## Features

- Inflection rules: `{ when?, cut?, drop?, add, pre? }`. A rule fits a lemma that ends in `cut` and matches `when`.
  The form is `pre` + the lemma without `cut` (or without its last `drop` letters) + `add`. `add` and `pre` may
  hold one space, for two-word forms. Rules are tried in order; the first that fits wins.
- Lemmas are found by undoing each rule and making the form again. A lemma counts only if the form comes back.
- Agreement keys: person and number (`1sg`, `3pl`), with an optional gender (`3sg.f`). Lookup falls back from the
  full key to shorter keys and then to `other`.
- Verb tables: `present`, `past`, `future`, `present.neg`, `past.neg`, `future.neg`, `infinitive`, `stem`. A
  `.neg` table holds the negative form itself (Hindi नहीं खाता).
- Irregular verbs: lemma → table → key → form.
- Copula tables by tense and tense + `.neg`. An empty form is a zero copula. `byKind` gives other forms for
  adjective or noun predicates.
- Modals for `possible`, and for `future` when there is no future table: a verb from the tables or a fixed word,
  followed by the infinitive, stem or finite form, placed before or after.
- Negation: one word or one per tense, placed before the verb group, before or after the finite verb, after the
  last verb, or around the finite verb (`word` and `after`). Elision applies to it.
- Questions: a particle at the start, the end or after the subject, or intonation only. Optional opening mark
  (Spanish ¿) and a closing mark.
- Word order SVO, SOV or VSO. Obliques before or after the verb. `spaces: false` for languages written without
  spaces.
- Roles: `subject`, `object`, `{ prep, case? }` or `{ post, case? }`. `case` names a noun case table.
- A marker for objects that are names (Spanish a, Hindi को), before, after or as a suffix.
- Pronouns with subject, object, ergative, clitic and oblique forms, and whole phrases per role (conmigo, मेरे साथ).
- Ergative past: with an object, the subject takes the ergative word and the verb agrees with the object.
- Articles by gender and number: indefinite, definite and partitive. `plural` says what a plural or mass noun takes
  as subject, object and oblique. `predicate` says whether a noun predicate takes the indefinite article.
  Contractions (a el → al) and elision (le → l').
- Noun plurals by gender, noun cases by number and gender, irregular nouns, and noun gender by ending with a list of
  exceptions and separate rules for names.
- Adjective agreement for copular predicates, by number and gender.

Not done: a locative copula ("I am at home"), tense on word modals, more than one clause, relative clauses, and
reading a suffix clitic or a suffix name marker beyond a simple ending match. The first engine's `setMorphology`
adapters do not apply to engine 2 packs.

## The data a pack needs

| Field | What it holds |
| --- | --- |
| `engine` | Always `2`. |
| `code`, `name` | Language code (`es`) and name. |
| `script` | The script name from `script.ts` (`Latin`, `Devanagari`, `Han`, `Arabic`, `Bengali`, `Cyrillic`). |
| `order` | `SVO`, `SOV` or `VSO`. |
| `spaces` | Optional. `false` when words are not separated. |
| `stop` | Optional. What ends a statement. Default `.`. |
| `vowels` | Letters that count as vowels, for elision. |
| `roles` | Meaning role → `subject`, `object`, `{ prep, case? }` or `{ post, case? }`. |
| `defaults` | Which roles are subject and object by default. |
| `obliques` | Optional. `before-verb` or `after-verb`. |
| `gender` | `rules` by ending, optional `names` rules, optional `words` exceptions, and a `default`. |
| `verbs` | Tables by name, each agreement key → rules. |
| `irregular` | Lemma → table → key → form. |
| `copula` | Optional `lemma`, `forms` by tense, optional `byKind`. |
| `modals` | `possible` and optional `future`: `{ verb? or word?, follows, place }`. |
| `negation` | `word` (or one per tense), `place`, optional `after`. |
| `question` | `strategy`, optional `particle` and `place`, optional `open`, and `mark`. |
| `articles` | Optional: `indefinite`, `definite`, `partitive`, `plural`, `predicate`. |
| `contractions`, `elision` | Optional word joins. |
| `nouns` | `plural` rules by gender, optional `cases`, `irregular`, `pluralGuess`. |
| `adjective` | Optional agreement rules by number and gender. |
| `nameObject` | Optional `{ word, place }`. |
| `ergative` | Optional `{ word, case? }`. |
| `clitics` | Optional `{ place, roles }`. |
| `pronouns` | `self` and `listener`, each with `subject`, `object`, `person`, `number`, and the optional forms above. |

Limits: a pack is at most 256 KB as JSON. Rule patterns allow letters, marks, anchors, classes, groups,
alternation, and `*`, `+`, `?` only after a letter or a class. Words are at most 32 characters.

## Spanish limits

- Only yo, tú, third person singular and third person plural forms. No vosotros or usted.
- The copula is ser. Estar is not modelled.
- About 38 irregular and stem-changing verbs are listed. A stem-changing verb not on the list gets regular forms.
- A learned form like vive could be vivir or viver. The reader tries -er before -ir, so future and infinitive forms
  of a new -ir verb can come out wrong until a form with its own ending is taught.
- "a" before a name is read as the object marker, so "va a Madrid" is read with Madrid as an object.
- Feminine nouns that take el (el agua) are not handled. A noun predicate does not change gender to match.
- Noun gender comes from endings and an exception list. It can be wrong for nouns that are not on the list.

## Hindi limits

- Only मैं and तुम are given for the speaker and the listener. आप is not modelled. Both default to masculine.
- Noun gender comes from endings and an exception list, and is often wrong for nouns that end in a consonant.
  Names need evidence: a name's gender is learned from verb agreement in taught sentences. When noun and name
  readings give different sentences and there is no evidence, the model refuses to say it.
- The negative present drops है (राम मछली नहीं खाता). The negative of possible is "खा नहीं सकता".
- The feminine तुम forms are less tested than the masculine ones.
- Locative copula sentences (मैं घर में हूँ) are not read.
- Spellings follow one standard (खाएंगे, not खाएँगे). Both appear in real text; only one is read.

## How to add a language

1. Copy `grammar-es.ts` (SVO, articles, clitics) or `grammar-hi.ts` (SOV, cases, ergative) as a start.
2. Fill the fields above with data. Put lemmas in their dictionary form. Give every rule a `cut` or a `when`, so a
   word that is not a verb cannot be read as one.
3. Add the pack to `PACKS` in `grammar.ts`.
4. Add a new test file with at least 25 hand-checked sentences, a round trip over a grid of clauses, and a
   taught-sentences test like `tests/grammar-es-hi.test.ts`. Do not edit existing test files.
5. Have a speaker check the sentences. Write the language's limits in this file.
