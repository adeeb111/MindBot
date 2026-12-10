# Handover: Phases 6 to 9

Phases 0 to 5 were done on 9 December 2026 (commits 3d436c8 to the Phase 5 commit). This file is for the session that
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

### Phase 6: its own sentences
- Answers are still fixed lines or file quotes. Build content plan → sentence plan → realization (docs/THEORY.md
  section 8), using the internal meaning format, not jsRealB's.
- Start with the answers reason.ts and said.ts already make. They hold structured facts, so they are the easiest to
  plan.
- Add both meaning checks (THEORY section 10). A sentence must keep the subject, relation, object, negation, units,
  direction and paid-vs-billed of its facts.
- Languages: the five of PDFBrick's UI. Wording rules go per language; never translate English sentence shapes.
- **Done when:** new Conversation Academy kinds (for example "wording": the same facts said briefly or in full,
  numbers kept) pass on the open set. The sealed sets don't fall.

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

## Rules that matter most
- **The sealed sets are only scored.** Never read what failed and never tune to them. If the sealed sets fall while
  the open sets rise, it was fitted to the open sets.
- **Never invent.** Every number or name in an answer is in a fact, or worked out from facts by a named rule.
- **Kept apart:** what files say, what you said, what it concluded, how you like answers.
- **A taught answer never overrides** the app's own knowledge, a file's fact or a safety rule.
- **Push after each phase** so the chat page's header (Talk and Files) shows the change.
