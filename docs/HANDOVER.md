> Historical specification. [Architecture V2](ARCHITECTURE-V2.md) governs developmental research; [Codex handover](CODEX-HANDOVER.md) governs new implementation. Existing production safety constraints remain binding.

# Handover: Phases 6 to 9

Phases 0 to 5 were done on 9 December 2026 (commits 3d436c8 to 87d153d). Then came the fixes from the GPT and
Grok architecture reviews (4576759) and the first part of Phase 6 (English). This file is for the session that
does the rest. Read CLAUDE.md first; its rules hold.

## Where it stands

| | Start (Phase 0) | After Phase 5 |
|---|---|---|
| Conversation Academy, open | 20/52 | 52/52 |
| Conversation Academy, sealed | 14/52 | 46/52 |
| Ask Academy (files), sealed | 106/200 | 106/200 (unchanged, as it should be) |
| Tests | 164 | 166 |

```
message ─▶ guardrails ─▶ about itself / what it can do (taught.ts)
        ─▶ taught answers ─▶ what you said (said.ts: keep, recall, forget, secrets refused)
        ─▶ people and numbers (reason.ts: relations, family, ages, word problems, days until,
           amounts in files, paid vs billed) ─▶ the source of the last answer ─▶ "it" ─▶ the clock
        ─▶ talk, moves, intent (talk.ts, moves.ts, intent.ts) ─▶ sums (calc.ts, follow-ons)
        ─▶ your files (find, knowledge, facts, ontology)
        ─▶ nothing found: "you haven't told me …" / "I don't know that" / "I don't know Kevin"
```

### What each phase added
- **Phase 0:** `src/contracts.ts` (Item, Source, Frame, Evidence, Gap) and `tests/convo` (the Conversation
  Academy).
- **Phase 1:** talk. Its own name and abilities come through `Host.about` and `Host.help`. Tiredness gets a kind
  reply, praise is read widely, and small talk is no longer about files.
- **Phase 2:** `src/said.ts`. Facts you state are kept as Items, the newest one wins, and they can be forgotten.
  Secrets, health and money said in passing are never kept.
- **Phase 3:** context. Who-manages-whom follow-ups, sums that go on from the last one, "it", "where did that come
  from?" and the clock.
- **Phase 4:** `src/reason.ts`. Management chains (direct or not), family, ages, word problems, days until a date,
  and sums and comparisons of amounts in files.
- **Phase 5:** checking. It says when you haven't told it something, a bill is not a payment, it says when it
  doesn't know, it doesn't know people never mentioned, secrets are refused, and statements get an honest "Okay".

## Phases 6 to 9

### Phase 6: its own sentences (English done; the rest to do)

**Done: `src/compose.ts`.**
- **Plan → realize → check.** The plans are facts (joined, with the verb agreeing), unknown, chain and amounts.
- **Brief or full.** "I prefer short answers" (kept by said.ts) makes answers brief. "Not known" stays in full.
- **Check.** `keeps()` makes sure the sentence holds every name and value, keeps a "no" a no and never turns a yes
  into a no, and keeps the sums' numbers. A sentence that fails is never shown; the plain facts are shown instead.
- **Where it's used.** said.ts (facts about you, what's kept), reason.ts (who manages, teams, chains) and the amounts
  in files.
- **Tests.** `tests/compose.test.ts`.

**To do.**
- **More answers through compose:** the file answers in chat.ts (sum, ranked, compare), family and ages in
  reason.ts, and talk where it states a fact.
- **Other languages:** a realize per language (fr, es, ar, bn, zh), written in that language's grammar, never as a
  translation of English shapes. The plans stay the same.
- **A wider check:** units and currencies, dates and their order, paid vs billed in sentences that name both.
- **Done when:** every answer built from facts goes through compose, and the sealed sets don't fall.

### Phase 7: the app layer
- Fill `Host` for PDFBrick (src/mindbot-host.ts there):
  - about and help;
  - app knowledge;
  - workflows (understand, propose, labelOf);
  - findTools;
  - textUnits;
  - books;
  - calculate (Sheets' engine);
  - hiddenPages;
  - meaningFile.
- Copy a tagged MindBot into PDFBrick as `src/mindbot/`, not as a dependency (PDFBrick builds offline).
- Run `tests/needs-pdfbrick` there. The Ask Academy sealed set must reach 126/200 again inside PDFBrick, because
  its safety kind needs the workflows.
- PDFBrick's own `src/agent` was frozen to bug fixes since the export. Bring those fixes across first.

### Phase 8: learning from the PC
- learner.ts (still in PDFBrick) runs every 4 hours. Make it work on changed files only, by fingerprint.
- Derived facts carry their source. When a file is deleted or changed, what was learned from it goes or is updated.
- Facts from files become Items with `known: 'file'`. Keep them apart from `said` facts. When the two disagree,
  show both (a Gap of kind conflict).
- Budget: idle CPU about 0, learning yields to the user.

### Phase 9: independent qualification
- Someone who has not seen the code writes new sealed conversations and documents, using the proof kit in THEORY
  section 14: 100 unseen documents, 50 taught facts, 200 turns, 50 reasoning problems, contradictions.
- Score it. It must not be tuned to pass.

## Architecture fixed after the reviews (4576759)
- **createMindBot.** Each instance has its own host and namespace, and turns run one at a time. All storage goes
  through `src/space.ts`.
- **Authority.** A taught answer never overrides a file.
- **Same question.** Two questions are never treated as the same if their negation, numbers or names differ.
- **Sums.** Fixed: -2^2 = -4, plus limits on length and nesting.
- **Truth maintenance.** "No longer" and "doesn't" replace the fact they contradict. Conclusions are recomputed each
  time, and a said "no" is stored as one.
- **Retention.** `Host.keepConversation`.
- **Page files.** Known by their content, not their name.
- **No PDFBrick** in MindBot's own words.

### Done after that (3c2c9ff and the rules commit)
- **One store for file facts.** `src/store.ts` reads facts from files as Items (known "file") and keeps each line
  as evidence.
  - **Precision first:** it reads only "label: value" lines and "the X is Y" sentences. What it rejects is logged
    with why (`rejected()`).
  - **Kept in step with files:** a changed file is read again, a removed one takes its facts with it, and the store
    resets on a namespace change.
  - **Names resolved:** "Rogers Inc." is Rogers, "Rogers Internet" and "Rogers Communications" are related, and
    "Mr. Rogers" is a person.
  - **Disagreements shown:** files that disagree are both shown, newest first. Versions of one file are not a
    disagreement.
  - Sums and comparisons of amounts in files read from it.
- **Reusable rules.** `src/rules.ts` has path (chains through a relation), reach (links both ways) and total (one
  unit only). They work for "manages", "is part of" ("is Router A part of Site Ottawa?") and "connects to" ("can
  Router A reach Router C?").
- **How sure each answer is.** Reasoned answers record it (`Truth`: said, inferred, false, unknown) in "how it got
  this".

### Still open from the reviews
- **The older file readers.** knowledge.ts, facts.ts, graph.ts and ontology.ts still build their own shapes for the
  answers they give (sums of invoices, rankings, notices). Move their output onto store.ts Items, one reader at a
  time. Keep the Ask Academy sealed set from falling while doing it.
- **Store on disk.** The store lives only while the app is open and is rebuilt from the files. Keep it in IndexedDB
  through askdb.ts, keyed by file and version, so start-up doesn't re-read everything (Phase 8).
- **Learning from corrections.** Sort each correction as understanding, knowledge, reasoning or wording. Keep it
  scoped, and promote it to a rule only after checking it on unrelated cases (GPT E).
- **Truth on every answer.** File answers don't say yet whether they were stated or inferred; only reasoned answers
  do.
- **A sealed set outside the repo** (Phase 9).

## Rules that matter most
- **The sealed sets are only scored.** Never read what failed and never tune to them. If the sealed sets fall while
  the open sets rise, it was fitted to the open sets.
- **Never invent.** Every number or name in an answer is in a fact, or worked out from facts by a named rule.
- **Kept apart:** what files say, what you said, what it concluded, how you like answers.
- **A taught answer never overrides** the app's own knowledge, a file's fact or a safety rule.
- **Push after each phase** so the chat page's header (Talk and Files) shows the change.
