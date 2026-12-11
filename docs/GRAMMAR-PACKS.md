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
  `src/developmental/grammar-engine.ts`). Nine packs use it: Spanish (`grammar-es.ts`), Hindi (`grammar-hi.ts`),
  French (`grammar-fr.ts`), Portuguese (`grammar-pt.ts`), Russian (`grammar-ru.ts`), Arabic (`grammar-ar.ts`),
  Bengali (`grammar-bn.ts`), Urdu (`grammar-ur.ts`) and Mandarin Chinese (`grammar-zh.ts`).

`PACKS` in `grammar.ts` lists the ten packs by language code: `en`, `es`, `hi`, `fr`, `pt`, `ru`, `ar`, `bn`, `ur`,
`zh`. Each pack file starts with a header that lists its own limits. The sections at the end of this file repeat
them.

No pack has been checked by a native speaker yet. The sentences in the tests were checked against grammars and
reference texts only.

## What the general engine does

**Saying.** `generate(pack, clause)` builds a sentence from a clause: a predicate (verb, adjective or noun), its
roles, tense (present, past, future), polarity, modality (asserted or possible) and act (statement or question).

**Reading.** `readClause(pack, keys, questionMark)` works by synthesis. It finds the possible lemmas of each word,
makes every verb group the pack allows for them, and keeps the one the sentence holds. It then splits the other
words into the subject, the object and the obliques, by word order, adpositions, articles and pronouns. It checks
agreement. It returns a `ClauseShape`, with `mass` on a noun read with a partitive or plural-or-mass article, and
`agreement` with the genders the verb form allows. If no reading leaves every word used, it returns nothing.

**Script gate.** A pack reads a sentence only when the sentence's main script is the pack's script. Hindi does not
read Latin text and Spanish does not read Devanagari. Urdu and Arabic share a script, and so do the Latin packs, so
the caller picks the pack by language code.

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
  last verb, or around the finite verb (`word` and `after`). Elision applies to it. With `wrapFirst`, `after` goes
  after the first word of a two-word finite form (French n'ai pas mangé, not n'ai mangé pas).
- Questions: a particle at the start, the end or after the subject, or intonation only. Optional opening mark
  (Spanish ¿) and a closing mark.
- Word order SVO, SOV or VSO. Obliques before or after the verb, or `before-main`: in SVO, just before the main
  verb, after the negation and a modal (Chinese 我不会在家吃饭). `spaces: false` for languages written without
  spaces.
- Roles: `subject`, `object`, `{ prep, case? }`, `{ post, case?, join? }` or `{ case }`. `case` names a noun case
  table. A postposition with `join: true` is written joined to the noun (Bengali -কে). A role marked by case alone
  (Russian dative Пете, Bengali locative ঘরে) has no word of its own; the reader labels it `"*"` + the case name
  (`*dat`), which no real word can be, so a `ClauseShape` oblique with such a `prep` came from the case ending.
- `objectCase` names the case a noun object takes (Russian accusative книгу).
- A marker for objects that are names (Spanish a, Hindi को), before, after or as a suffix.
- Pronouns with subject, object, ergative, clitic and oblique forms, and whole phrases per role (conmigo, मेरे साथ).
- Clitics: object pronouns before the finite verb or as a suffix on it. `withModal: "before-main"` puts them after
  a modal, before the verb that follows (French peut me voir, Portuguese pode me ver). `join` changes a verb ending
  before a suffix clitic (Arabic شكروا + ني → شكروني).
- Ergative past: with an object, the subject takes the ergative word and the verb agrees with the object.
- Articles by gender and number: indefinite, definite and partitive. `plural` says what a plural or mass noun takes
  as subject, object and oblique. `predicate` says whether a noun predicate takes the indefinite article.
  Contractions (a el → al) and elision (le → l'). `elideFirst: true` applies elision before contractions (French
  de l'eau, not du eau). `articles.negative` is the word that replaces an object's indefinite or partitive article
  in a negative clause (French pas de pain).
- `beforeVowel`: a word said in another form before a vowel, still as its own word (Russian о → об).
- `particles`: fixed words that a verb table puts beside the verb (Arabic سوف). They are never read as the main verb.
- Noun plurals by gender, noun cases by number and gender, irregular nouns, and noun gender by ending with a list of
  exceptions and separate rules for names (`gender.names`). With `nouns.names: true`, names take case forms too
  (Russian Пете, Ивана; Bengali রামের); keys `name.sg.m` and `name.sg` are tried first.
- Adjective agreement for copular predicates, by number and gender.
- `copula.marked`: the case an adjective or noun complement takes when a copula word or a modal is said (Arabic
  accusative سعيدا after كان, Russian instrumental врачом after был).

- `place`: how "X is in Y" is said, when it is not the usual copula and location role. `lemma` and `forms` give
  another copula (Spanish and Portuguese estar). `role` gives another way to mark the place (French en). A clause
  with predicate kind `place` takes its place from the `location` argument (Francia está en Europa, 法国不在亚洲).
- `genitive`: how a noun takes an owner ("the capital of France"). `prep` goes before the owner (de), `post` after it
  (Chinese 的, Hindi का/की/के by the gender and number of the head), `case` names the owner's case table (Russian
  genitive Франции), `before` puts the owner before the head (法国的首都), and `bare` leaves the head without a
  definite article (Arabic construct عاصمة فرنسا).
- Noun predicates take `gender` (Sara es una maestra), `definite`, and `of`, an owner said with the pack's
  `genitive`. A pack without `genitive` refuses a predicate with an owner. A pronoun owner is refused.
- `joinClauses(pack, first, second, { conj, drop?, subject?, comma? })` in `grammar.ts` says two clauses as one
  sentence. `drop` leaves out the second subject when it is the first one's (Sara es una maestra y está en Madrid).
  `subject` puts other words in its place ("Japan is in Asia, and its capital is Tokyo."). `comma` writes a comma
  before the joining word. Both clauses come from `generate`, so a clause the pack cannot say gives null.

Not done: a locative copula for people ("I am at home"), tense on word modals, clauses joined by because, so or
when, relative clauses, and reading a suffix clitic or a suffix name marker beyond a simple ending match. Joined
clauses are said, never read. The first engine's `setMorphology` adapters do not apply to engine 2 packs.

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
| `roles` | Meaning role → `subject`, `object`, `{ prep, case? }`, `{ post, case?, join? }` or `{ case }`. |
| `defaults` | Which roles are subject and object by default. |
| `obliques` | Optional. `before-verb`, `after-verb` or `before-main`. |
| `gender` | `rules` by ending, optional `names` rules, optional `words` exceptions, and a `default`. |
| `verbs` | Tables by name, each agreement key → rules. |
| `irregular` | Lemma → table → key → form. |
| `copula` | Optional `lemma`, `forms` by tense, optional `byKind`, optional `marked` (case of the complement). |
| `modals` | `possible` and optional `future`: `{ verb? or word?, follows, place }`. |
| `negation` | `word` (or one per tense), `place`, optional `after`, optional `wrapFirst`. |
| `question` | `strategy`, optional `particle` and `place`, optional `open`, and `mark`. |
| `articles` | Optional: `indefinite`, `definite`, `partitive`, `plural`, `predicate`, `negative`. |
| `contractions`, `elision` | Optional word joins. |
| `elideFirst` | Optional. `true`: elision before contractions. |
| `nouns` | `plural` rules by gender, optional `cases`, `irregular`, `pluralGuess`, `names`. |
| `objectCase` | Optional. The case table a noun object takes. |
| `beforeVowel` | Optional. Word → its form before a vowel. |
| `place` | Optional `{ lemma?, forms?, role? }`: the copula and the marking for "X is in Y". |
| `genitive` | Optional `{ prep?, post?, case?, before?, bare? }`: how a noun takes an owner. |
| `particles` | Optional. Up to 8 fixed words beside the verb, never read as the main verb. |
| `adjective` | Optional agreement rules by number and gender. |
| `nameObject` | Optional `{ word, place }`. |
| `ergative` | Optional `{ word, case? }`. |
| `clitics` | Optional `{ place, roles, withModal?, join? }`. |
| `pronouns` | `self` and `listener`, each with `subject`, `object`, `person`, `number`, and the optional forms above. |

Limits: a pack is at most 256 KB as JSON. Rule patterns allow letters, marks, anchors, classes, groups,
alternation, and `*`, `+`, `?` only after a letter or a class. Words are at most 32 characters.

## Spanish limits

- Only yo, tú, third person singular and third person plural forms. No vosotros or usted.
- The copula is ser. Estar is used only for a place (Francia está en Europa), not for states (está cansada).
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

## English limits (first engine)

- Fixed output: the first engine's sentences must stay byte for byte as saved in `tests/fixtures/grammar-en-before.json`.
- Only I, you and third person forms. Do-support for negatives and questions, may for possible, will for future.
- No continuous or perfect tenses, no relative clauses, one clause per sentence.

## French limits

- No nous or vous. The listener is tu. The speaker and the listener are taken as masculine (je suis allé).
- The past is the passé composé. Only listed être verbs take être; their participle agrees with the subject. A
  participle does not agree with an object clitic before it.
- Every -ir verb not on the irregular list is taken as a second-group verb (finit). Regular -re forms exist only
  for -andre, -endre, -ondre, -erdre and -ordre verbs; another -re verb not on the list has no present or past.
- Questions are intonation only, written as in Quebec with no space before ?.
- In a negative clause an object's un, une, du, de la, des become de. The reader takes de + a bare noun after a
  negative verb as the object, so "Jean ne vient pas de Paris" is read with Paris as the object.
- A plural noun predicate has no article (Les chats sont animaux, where French needs des animaux).
- Every h counts as a vowel for elision (l'homme, but also l'héros).
- Noun gender comes from endings and about 170 exceptions. On 104 common nouns not on the list, 15 came out wrong.
- Irregular adjectives (beau, blanc, gentil) are not handled.

## Portuguese limits

- Brazilian written forms. No tu, nós or vocês. The listener is você.
- Estar is used only for a place (Sara está em Lisboa). For states it is an ordinary verb, so "Sara está cansada"
  is not read or said.
- The future is the simple future (comerá). Vai comer is not modelled. The imperfect is used only for the copula.
- Me and te go before the verb, and after a modal before the infinitive (pode me ver). O, a and lhe are not made.
- About 40 irregular verbs are listed. Another irregular verb gets regular forms.
- Contractions only with the definite article. Em uma and de um stay apart.
- A sentence that starts with a is read as article + noun, never as the preposition.
- Noun gender can be wrong for nouns not on the list, mostly feminine nouns in -e and -ão.

## Russian limits

- No aspect. Future is буду + infinitive for every verb, so a perfective verb gets a wrong future (буду купить).
  Reflexive verbs in -ся are not modelled.
- Present forms come from infinitive endings plus a list. An unlisted verb that does not fit the rules gets wrong
  forms. A form in -ит or -ят is read first as an -ить verb.
- ё is written in the listed stressed endings; forms spelled with е are not read there. Rule forms always write е.
- Animacy is not inferred: only listed nouns and masculine names take the animate accusative.
- Fleeting vowels are right only for listed nouns. The second locative (в лесу) and the dash in Иван — врач are
  not made.
- Goal and location share в; a reader that maps an adposition to a role takes location.
- With no object, a lone bare noun after the verb is read as the object, whatever its case.
- во and со before consonant clusters are not made; об before a vowel is.

## Arabic limits

- Modern Standard Arabic, unvocalised. SVO only; VSO is neither made nor read.
- Regular forms only for sound three-letter Form I verbs. Weak verbs are listed. Derived forms (ساعد, اشترى) and
  four-letter verbs are not made.
- Common nouns are learned with ال; the pack neither adds nor removes it. No case endings on argument nouns, no
  dual, no sound masculine plurals, and no feminine singular agreement for non-human plurals.
- Negation: لا, ما + past, لن + subjunctive. لم + jussive is not made. A negative question uses هل لا, which
  careful usage avoids.
- Possible is قد + present, present only. So 8 of the 24 benchmark shapes (possible in the past and future) are
  refused, by design.

## Bengali limits

- Bengali script only. Romanised Bengali is left to learned constructions.
- Only আমি and তুমি. আপনি and তুই are not modelled.
- Simple tenses only. The present perfect (করেছি), common in speech, is not modelled.
- Roots that keep া or raise their vowel need listing; a few are listed.
- The plural is -গুলো, which also makes the noun definite. -রা for people is not modelled.
- Location and goal are both the locative, read as location. A bare noun that ends like a locative can be read as
  one. Any noun that ends in -কে is read as marked with -কে (ব্যাংকে is read as ব্যাং + কে).
- Irregular genitives (মা) are not listed.

## Urdu limits

- Follows the Hindi pack in Urdu script. Only میں and تم; آپ is not modelled.
- Two-word forms are written apart (کھاؤں گا, میں نے). Joined spellings are not read.
- Stems in ی other than پینا and جینا may get wrong forms.
- Masculine nouns in -ہ change like those in -ا; loans in -ہ that do not change are not listed. Names in -ا or -ہ
  are feminine until agreement says otherwise.
- "میں" is read as the postposition only after a noun, "کیا" as the question word only at the start.
- Locative copula sentences are not read.

## Chinese limits

- Simplified characters, no spaces. No inflection, articles or plural marking.
- 是 for noun predicates, 很 for adjectives. "他不高兴" is read as a negative verb clause.
- The past is 了 after the verb; its negative is 没 without 了. Adjective and noun predicates have no past: saying one
  gives an error. Possible and future are present only. So 8 of the 24 benchmark shapes are refused, by design.
- Measure words, demonstratives and 们 are not modelled.
- Reading needs words as a segmenter gives them. Content words split apart are not joined again, and a content word
  that starts or ends with a closed-class character (会议, 现在) can be misread.

## Use in Ask

The language stage (`src/stages/language.ts`) uses the nine engine 2 packs inside Ask. It reads four question
shapes: the capital of a country, where a place is, whether X is a Y, and whether X is in Y. A small word list per
language (`src/stages/words/<code>.json`, 38 names and 4 kinds each) turns names into the education packages' ids.
The answer comes from the general or reason stage and is said back in the question's language, with its source in
that language. A word missing from the list gives the English answer with a note. A question it cannot read keeps
the old reply. Nothing else in a pack is used by Ask yet.

Rough spots a native speaker should check first (some are pinned as they are in `tests/language-stage.test.ts`):

- Spanish: names are said bare, so a country that needs an article loses it (la capital de Reino Unido, for del
  Reino Unido).
- French: the owner takes no article and no contraction (la capitale de France, for de la France; de Le Caire, for
  du Caire). Every place takes en, which is right for feminine countries and continents (en Europe) and wrong for
  masculine or plural countries (au Japon, aux États-Unis) and cities (à Paris).
- Portuguese: no contraction with a country's article (a capital de Brasil, where Portuguese writes do Brasil).
  Em is used for every place.
- Russian: no dash in a noun sentence (Париж столица Франции, usually written Париж — столица Франции). Names
  outside the word list keep their form in the genitive.
- Hindi and Urdu: a noun predicate has no एक / ایک (भारत देश है). का, की, के follow the head's gender as the pack
  guesses it.
- Chinese: joined clauses use a comma with no conjunction (日本是国家，在亚洲); a speaker should say whether this
  reads well.
- Arabic: the construct is made with no case endings and no check of definiteness on the owner. Not covered by a
  test sentence in Ask.
- Bengali: the genitive is a case ending (বাংলাদেশের). Place sentences and their negative with নেই are not covered by
  a test sentence in Ask.

## How to add a language

1. Copy the pack closest to the new language as a start: `grammar-es.ts` or `grammar-fr.ts` (SVO, articles,
   clitics), `grammar-hi.ts` or `grammar-ur.ts` (SOV, cases, ergative), `grammar-ru.ts` (cases, no articles),
   `grammar-ar.ts` (suffix clitics, marked complements), `grammar-bn.ts` (joined postpositions, no gender) or
   `grammar-zh.ts` (no spaces, no inflection).
2. Fill the fields above with data. Put lemmas in their dictionary form. Give every rule a `cut` or a `when`, so a
   word that is not a verb cannot be read as one.
3. Add the pack to `PACKS` in `grammar.ts`.
4. Add a new test file with at least 25 hand-checked sentences, a round trip over a grid of clauses, and a
   taught-sentences test like `tests/grammar-es-hi.test.ts`. Do not edit existing test files.
5. Have a speaker check the sentences. Write the language's limits in this file.
