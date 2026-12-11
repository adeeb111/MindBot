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

The seven subject packages are at release 1.1.0, with about 2,250 facts in all:

| Package | Facts | What is in it |
| --- | --- | --- |
| foundations-maths | 393 | Odd, even and prime numbers to 100, times tables to 12, squares, roots, cubes, fractions and percents, angles, triangles, quadrilaterals, solids, area and volume formulas, metric and imperial units, Roman numerals, order of operations |
| foundations-time | 225 | Days and months in order, numbering, quarters, seasons in both hemispheres, units from milliseconds to millennia, leap years, the 12- and 24-hour clock, solstices and equinoxes |
| foundations-logic | 210 | Truth tables, symbols, equivalences (De Morgan, contrapositive), valid and invalid forms, 21 fallacies and what each does, quantifiers, laws of thought, sets |
| foundations-science | 450 | Planets and the solar system, states of matter, 22 elements, simple compounds, SI units, forces and energy, light, sound, magnets, cells, the body, kinds of animals, rocks, the water cycle, the air |
| foundations-geography | 454 | Continents and oceans, 111 countries with their capital and continent, borders, rivers, mountains, deserts, records, latitude and the compass |
| foundations-computing | 280 | Data units, number bases, character codes, logic gates, hardware, short forms, ports, addresses, OSI layers, data structures, sorting and searching, file formats, security words |
| foundations-common-sense | 236 | Colours, opposites, what things are for, places, parts, materials, animal sounds and young, the senses, everyday counts, how things behave, manners, family words |

Countries whose capital or continent is argued over are left out on purpose. So are product and company names.

foundations-english (release 1.0.0) has no facts. It holds 384 English lessons: sentences with their meanings,
built from 6 names, 14 verbs, 20 things, 5 cities, 11 qualities and 6 jobs. They cover statements with an object,
the roles marked by to, in, with, from, for and about, "is" with a quality or a job, "not", "may", questions, and
the past and future. Every word comes up in several sentences, so the learner can work out what it means. After
installing it, MindBot reads new sentences made from these words and says meanings back in English.

Not yet there: enough depth in each subject to pass a school-level exam. The English lessons do not yet cover
"me" and "you" after a preposition, plurals, or more than one clause.
