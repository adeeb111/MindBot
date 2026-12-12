# Working on MindBot

MindBot is the engine behind Ask (see README.md and docs/THEORY.md). It began as PDFBrick's `src/agent`, exported at
PDFBrick commit ebdbfe4 (9 December 2026), and goes back into PDFBrick when it is ready.

## The host boundary
- `src/` holds MindBot only: conversation, memory, understanding, reasoning, answers.
- Anything only an app has (its own description, tools, workflows, file formats, spreadsheet engine, model files)
  comes through `Host` in `src/host.ts`. The stand-ins `app-knows.ts`, `agent.ts`, `understand.ts`, `book-ask.ts`,
  `packs.ts`, `hidden.ts` and `calc.ts` only call the host.
- Never import an app's code into `src/`.

## Tests
- `tests/`: MindBot on its own. `npm test` must pass.
- `tests/needs-pdfbrick/`: tests of PDFBrick's side (workflows, packs, Learn cards, the chat screen). They are kept
  to run again inside PDFBrick. They are not run here and not type-checked here.
- `tests/academy/`: the Ask Academy.
  - **Open set:** 200/200, except safety. Safety needs the host's workflows, so it scores 20 only inside PDFBrick.
  - **Sealed set (seed 9001):** 106/200 here, 126/200 inside PDFBrick.
  - **Never study the sealed set** or tune anything to it. Its floor may rise, never fall.
- `tests/convo/`: the Conversation Academy: whole conversations in five kinds (talk, memory, context, reasoning,
  checking), the kinds Phases 1 to 5 build.
  - **Open set:** failures are listed to work on. Its per-kind floors may rise, never fall.
  - **Sealed set (seed 7331, other wordings):** only run and scored. Never look at what failed, never tune to it.
    It started at 14/52 and was 46/52 after Phase 5.
- `tests/learning/`: the Learning Exam: is MindBot learning? Each lesson is taught in conversation, then asked in
  other words before teaching, after it, and after a restart. Counted: what was learned and kept, inferences never
  stated, corrections that win, and "I don't know" for what was not taught.
  - **Open set:** failures are listed to work on. Per-channel floors may rise, never fall.
  - **Sealed set (seed 5501, other wordings):** only run and scored. Never look at what failed, never tune to it.
    It started at 14/38 (open set 20/38); after the recall path, 23/38 (open 33/38); after lessons, 25/38 (open 38/38); after reading with WordNet, 27/38; after clauses and conditions, 28/38.
- `tests/zero-code/`: the zero-code exam: invented subjects taught in plain sentences, with no code for any of them.
  - **Open set** (exam.ts): written before the engine, frozen; subjects are added, never edited to pass. 29 asks at
    first (4/29 before lessons); five subjects added before their code (time, tried, likeness, skills, knowing what it
    knows): 33/45, then 45/45.
  - **Development exam** (development-exam.json, development.test.ts): written by an agent that never read the code,
    then studied. 4/45 at first, 33/45 after reading with WordNet. Others can be run with `ZERO_CODE_DEV=path`.
  - **Second development exam** (development-exam-2.json): written blind by a fresh agent after the first was studied.
    17/57 at first, 29/57 after clauses, pronouns, conditions, "most", corrections by substitution.
  - **Held-out exam** (external.test.ts, `ZERO_CODE_EXAM=path`): written the same way, kept outside the repo, only run
    and scored, never read. 4/36 at first, 15/36 after reading with WordNet, 14/36 after the second development round
    (not studied: a fall there is reported, not tuned away).
  - A fix that names a subject's words is not a fix.
- **Honest limit:** sealed sets kept in this repo can be read by any agent working here. They protect against
  tuning only because the rule says so. A truly sealed set has to live outside the repo (Phase 9).
- The chat page's header shows both sealed scores ("Talk" and "Files") against the start (site/baseline.json).
- Don't overwrite an existing test file; add a new one.

## Instances and storage
- Apps use `createMindBot({ host, space })` (src/index.ts). Each has its own host and its own namespace for
  everything it keeps.
- Turns run one at a time, across all instances.
- All storage goes through `src/space.ts` (`local`, `session`). Never touch `localStorage` or `sessionStorage`
  directly in `src/`.
- A module that holds memory between turns registers `onSpace(reset)`.
- PDFBrick uses `space: 'pdfbrick'`, which keeps its old keys.

## Shapes
`src/contracts.ts` holds what everything known is made of (Item, Source, Frame, Evidence, Gap). New memory and
reasoning code reads and writes these.

## What was told, and checks on every reply
- A question about what you told MindBot that no step answered goes to `src/recall.ts`: read once into a frame, looked
  up in every store of told knowledge (said.ts, entity-talk.ts, taught.ts, memory.ts glossary). A new store of told
  knowledge must be reachable from there, or what it keeps is only found in the words its own patterns expect.
- Anything taught in plain sentences that no other step took (rules about kinds, causes, what to do, steps,
  preferences) is read by its grammar in `src/lessons.ts` into MIR atoms and rules, and answered with `deduce`, with a
  proof and how it is known (told, worked out, possible, contradicted, not known). Never add words for one subject there.
- lessons.ts also keeps what held once and doesn't now (`was`), what was tried and how it went (`tried`), what is like
  what (`likes`: answered only as "possibly"), what to do before a task, if a step fails and how to tell it worked
  (advice `k`), and what it could not answer (`gaps`), for "how well do you know X". Every kept thing has where it came
  from (`src`: you, or the teachers who agreed), and what was replaced or forgotten goes to `history`.
- `checked()` in `src/chat.ts` holds for every reply, whichever step made it. Add a rule there for a kind of mistake
  (like "no folders" for a question not about files) rather than patching the one wording that showed it.

## Comments: never `//` after code
A `// note` at the end of a line of code is a trap: code added later to the end of that line becomes part of the
note. A note on its own line is fine. After code, write `/* note */`.

## Before committing
`npm run typecheck`, `npm test`, `npm run check:comments`.
