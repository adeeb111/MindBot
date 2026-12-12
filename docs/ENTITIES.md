# Entities: which thing a name means

Code: `src/developmental/entities.ts` (resolver, merges), `src/developmental/scope-time.ts` (scope and time; import its readers from there, they are not re-exported from
`src/index.ts`),
`src/entity-talk.ts` (the Ask conversation). Tests: `tests/entities.test.ts`.

## Resolution
A mention is scored against every known entity group, with a reason:

| Evidence | Score |
|---|---|
| exact name | 1.00 |
| same name ignoring case, accents, punctuation, possessive | 0.95 |
| same name without a legal suffix (Inc., Ltd., Corp., ...) or "the" | 0.85 |
| an initial of the same name ("S. Carter" / "Sam Carter") | 0.60 |
| a shorter form, or a descriptor added ("Rogers" / "Rogers Communications") | 0.60 |
| initials ("IBM" / "International Business Machines") | 0.55 |

Resolved only when the best is at least 0.80 and no rival is within 0.15 (a rival recorded as different does not
count). Otherwise ambiguous, with up to three candidates, and Ask asks one short question. Below 0.50: a new entity.

## Merges
A merge is a record: `by` (you or the resolver), what was said, when, the evidence. Entities and facts are never
rewritten; a merge only links them, and questions read through the merges that stand. Unmerging marks the records on
the path undone and records the pair as different, so each entity has exactly its own facts again and the resolver
does not join them again. Different `born`, `birthplace` or `country` values block a merge, and the reply says why.

## Scope and time
`Item.scoped` (`{ org?, place?, project?, text? }`) and `Item.interval` (`{ from?, to? }`, ISO dates, open ends allowed,
validated) sit beside the older `scope` and `when` strings, which stay. `parseScope` reads an older string (what it
cannot read stays as `text`, so "pdfbrick" comes back unchanged from `scopeString`); `intervalOf` reads an older
`when` when it is a date.

## Limits
- Facts with dates come from a few sentence shapes: works at, lives in, and past-tense events (raised, bought, ...).
- `country` is "is from X", so "from Ottawa" and "from Canada" disagree.
- The said.ts facts about you and the V2 engine's `same-entity` facts are not yet read through this book.
- Kept under `entities.v1` in the namespace: at most 1000 entities, 3000 facts, 1000 merges.
