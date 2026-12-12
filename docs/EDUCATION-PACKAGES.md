# Education packages

An education package teaches MindBot a subject as data: facts, meanings and language lessons. Nothing in a package
is ever run. The code is `src/developmental/package.ts`.

## Format

```json
{
  "format": "mindbot-education", "version": 1,
  "id": "foundations-time", "release": "1.0.0",
  "title": "Days, months, seasons and units of time", "domain": "time",
  "licence": "CC0-1.0",
  "provenance": { "author": "MindBot project", "sources": ["Common knowledge, written for MindBot"] },
  "dependencies": [{ "id": "foundations-maths", "range": "^1.0.0" }],
  "facts": [{ "id": "next-day-monday-tuesday", "atom": { "relation": "next-day", "args": ["monday", "tuesday"] } }],
  "meanings": [],
  "language": []
}
```

- Unknown fields are refused, at every level.
- Licences allowed: CC0-1.0, CC-BY-4.0, CC-BY-SA-4.0, MIT, Apache-2.0, public-domain.
- Limits: 480 facts, 256 meanings, 512 lessons, 32 dependencies.
- Ranges: `1.2.3`, `^1.2.3`, `~1.2.3`, `>=1.2.3`.

## Trust

A package installs only when one of these holds:

1. It is signed with Ed25519 by a key in `trusted` (the signature covers the canonical JSON of the package).
2. Its SHA-256 matches `pinnedDigest`, taken from a manifest you trust.
3. The caller passes `allowUnsigned` (tests and local experiments).

## Install, replace, roll back, remove

```ts
import { installPackage, rollbackPackage, uninstallPackage, installedPackages } from "./src/developmental/package.ts";
await installPackage(mind, { package }, { pinnedDigest });
await rollbackPackage(mind, "foundations-time");
await uninstallPackage(mind, "foundations-time");
```

Each package is one source, `package.<id>`. A new release replaces the old one and the old one goes to the archive,
so `rollbackPackage` can bring it back. A release that would break a package that depends on it is refused, and so
is removing a package that another one needs.

## Foundational set

`education/` holds eight packages, all CC0-1.0. `education/manifest.json` pins their digests. After changing a
package, run `python3 scripts/education-source.py` and then `npm run education:manifest`. The script writes every
package from plain lists. New rows go after the old ones, so older fact ids stay the same.

A fact id is made from the fact's words. So a fix to a fact can change its id. Fixes go out as patch releases,
and the script's header lists what each one changed. The current releases:

- 1.1.2: foundations-maths, foundations-science.
- 1.1.1: foundations-geography, foundations-time, foundations-logic, foundations-common-sense.
- 1.1.0: foundations-computing.
- 1.0.1: foundations-english.
- 1.0.0: foundations-documents (PDFBrick's part), foundations-money (LifeThrift's part).

The seven subject packages hold 2,323 facts in all. Size is the package file on disk:

| Package | Facts | Size | What is in it |
| --- | --- | --- | --- |
| foundations-maths | 416 | 57 KB | Odd, even and prime numbers to 100, times tables to 12, squares and roots to 20, cubes, factorials to 6, fractions and percents, angles, triangles, quadrilaterals, solids, area and volume formulas, metric and imperial units, Roman numerals, order of operations |
| foundations-time | 225 | 33 KB | Days and months in order, numbering, quarters, seasons in both hemispheres, units from milliseconds to millennia, leap years, the 12- and 24-hour clock, solstices and equinoxes |
| foundations-logic | 210 | 35 KB | Truth tables, symbols, equivalences (De Morgan, contrapositive), valid and invalid forms, 21 fallacies and what each does, quantifiers, laws of thought, sets |
| foundations-science | 478 | 74 KB | Planets and the solar system, states of matter, 36 elements, simple compounds, SI units, forces and energy, light, sound, magnets, cells, the body, kinds of animals, rocks, the water cycle, the air |
| foundations-geography | 478 | 69 KB | Continents and oceans, 119 countries with their capital and continent, borders, rivers, mountains, deserts, records, latitude and the compass |
| foundations-computing | 280 | 41 KB | Data units, number bases, character codes, logic gates, hardware, short forms, ports, addresses, OSI layers, data structures, sorting and searching, file formats, security words |
| foundations-documents | 222 | 40 KB | Kinds of everyday documents (financial, legal, identity, insurance, work), what each holds (invoice, receipt, pay stub, lease, policy, statement…), short forms (HST, GST, APR, YTD, CPP, EI, RRSP, NBR…), opposites (gross and net, debit and credit), what each is for, and plain meanings (deductible, prorated, arrears, net 30…). Canada first, Bangladesh where it differs. Written for PDFBrick's Ask |
| foundations-money | 120 | 22 KB | Money words in plain English (compounding, amortization, net worth, ACB, superficial loss, marginal and average rate, deduction and credit, contribution room, lakh and crore), registered accounts, tax slips (T4, T5, T3, T4FHSA…), currencies, short forms (FHSA, ACB, NOA, YMPE, GIC, UPI, MFS…) and kinds of shop. No shop names and no yearly figures: limits and rates are in src/money-rules.json with their year and source. Written for LifeThrift's Ask |
| foundations-common-sense | 236 | 33 KB | Colours, opposites, what things are for, places, parts, materials, animal sounds and young, the senses, everyday counts, how things behave, manners, family words |

Countries whose capital or continent is argued over are left out on purpose (for example Israel, Taiwan, Kosovo,
Bolivia, the Netherlands, South Africa, Sri Lanka and Russia's capital). So are product and company names, apart
from four operating systems kept from release 1.0.0.

foundations-english is 124 KB on disk. The eight files together are about 466 KB.

## Conventions

These hold in every package. `tests/education-consistency.test.ts` checks them.

- Slugs are lower case words joined by hyphens (`new-zealand`). Numbers are written as numbers. A few values are
  kept as written: element symbols (`Na`), Roman numerals, ASCII characters, logic symbols, fractions (`1/2`), clock
  times, IP addresses and the steps of an argument form (`if-p-then-q;p;so-q`).
- One slug names one thing. The element mercury is `mercury-element`; the key on a keyboard is `keyboard-key`.
- A relation has the same number of arguments everywhere. No fact appears twice, and no fact is both true and
  false, across all packages.
- Argument order: `capital-of(capital, country)`, `located-in(thing, place)`, `member(item, class)`,
  `subclass(narrower, wider)`, `part-of(part, whole)`, `unit-size(unit, smaller unit, how many)` (one of the first
  is that many of the second), `stands-for(short form, long form)`, `young-of(animal, its young)`,
  `means(word, meaning)`, `states(law, what it says)`, `next-day(day, the day after)`,
  `previous-day(day, the day before)`.
- Each country has one capital and one continent. Functional relations (atomic number, days in a month, default
  port and others) have one answer each. `subclass` has no loop.
- Every pair of formulas listed as equivalent agrees on all four rows of its truth table, and the test knows what
  each formula slug means. This is how the De Morgan slug clash in release 1.1.0 was found.

## Use in Ask

`src/general.ts` answers from the seven subject packages (not foundations-english) the first time a turn needs
general knowledge. It reads `src/general-index.json` (about 89 KB on disk, about 1 MB in memory), the facts a V2
mind holds once the pinned packages are installed, made at build time and checked against the manifest's digests.
Only when the index does not match the pins are the packages installed into a V2 mind instead. After a quiet spell
(`idle.ts`) the index is let go and read again on the next question. It answers only what a package settles and
names the package in the answer.

`src/verified-rules.json` holds the rules the Cognitive Compiler finds in the packages that survive counterexamples,
held-out facts and other subjects (`node scripts/verify-rules.ts`, `--check` to test it is current). It is pinned to
the package digests too: when a package changes, no rule is trusted until the file is rebuilt. Of 37 rules found,
11 are kept and 1 is used, and that one (a kind of a kind) is already a hand rule, so it adds no answers yet.

foundations-english (release 1.0.1) has no facts. It holds 384 English lessons: sentences with their meanings,
built from 6 names, 14 verbs, 20 things, 5 cities, 11 qualities and 6 jobs. They cover statements with an object,
the roles marked by to, in, with, from, for and about, "is" with a quality or a job, "not", "may", questions, and
the past and future. Every word comes up in several sentences, so the learner can work out what it means. After
installing it, MindBot reads new sentences made from these words and says meanings back in English.

The lessons teach words, not facts about the people in them. One name can live in two cities in two lessons.

Not yet there: enough depth in each subject to pass a school-level exam. The English lessons do not yet cover
"me" and "you" after a preposition, plurals, or more than one clause. No subject expert has reviewed the facts;
they were checked by hand, relation by relation, and by the consistency test.

## The curriculum, the mentor desk and review by people

- **Curriculum** (`src/developmental/curriculum.ts`): every installed package becomes Cortex items (16 English lessons
  or 48 facts each, 74 items in all), each needing the one before it, a package after the packages it depends on.
  `bot.study()` studies one item per idle slice (English lessons go into the language memory through the
  LanguageAcademy), reviews due items with spaced review, then sleeps (consolidation, then the mentor desk).
  It waits while a turn is waiting, while `host.busy()` is true, or when a device sample fails `mayStudy`.
  `bot.curriculum()` reports items studied, what is next, what is due, levels per subject and English words kept.
- **Mentor desk before promotion**: `bot.claim({ atom, negative?, source })` queues a claim read in a document or said
  in conversation. In sleep, the local education teacher (the facts of studied items) and any teachers the host gave
  vote; a claim is promoted into memory only when `mentor.agreement` teachers agree (default 1), rejected when a
  package denies it, and otherwise stays pending, outside memory, so it is never answered as fact. A remote teacher
  is never asked unless `createMindBot({ mentor: { allowRemote: true } })`.
- **Review by people**: `npm run review:export` writes a queue (English lessons and grammar-pack forms and sentences
  for native speakers, facts for subject experts), each with its meaning and a digest. `npm run review:import --
  verdicts.json` takes signed verdicts (correct, or wrong with a fix; reviewer, role, date) and records them in
  `education/reviews.json`; malformed, unsigned, stale or future-dated verdicts are refused. A review counts only
  while the item's digest is unchanged. **No reviews are recorded yet**: the file ships empty. Reviews need people:
  native speakers for the lessons and packs, subject experts for the facts.

```sh
npm run review:export -- --out review-queue.json
npm run review:import -- verdicts.json --queue review-queue.json
```
