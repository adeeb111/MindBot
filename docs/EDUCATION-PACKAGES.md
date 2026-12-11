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

`education/` holds seven packages (maths, time, logic, science, geography, computing, common sense; about 350
facts), all CC0-1.0. `education/manifest.json` pins their digests. After changing a package, run
`npm run education:manifest`. `scripts/education-source.py` writes the packages from one list.

Not yet there: English lessons, and enough depth in each subject to pass a school-level exam.
