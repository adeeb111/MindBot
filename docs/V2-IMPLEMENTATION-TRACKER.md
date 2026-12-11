# MindBot V2 implementation tracker

The current state is the last section, "Open problems after the one-runtime round". Version 1.1.0 lives on `main`. It combines Codex's `codex/developmental-runtime` work with the language, perception and chat work from `claude/v2-perception-language`. See "MindBot 1.1 on main" at the end for the current state and Adeeb's priority list. Earlier phase reports below describe historical snapshots. The real vitest suite and independent qualification are still outstanding.

## Use the integrated runtime

In the browser chat, enter `/study help` for the teaching commands. In the Node playground, enter `chat` followed by the same command or question. Each named lesson has a revision. Corrections replace its active observations, and forgetting removes derived practice records as well.

```text
/study teach Field guide | Ada is a member of vela. Ada has the property striped. Bo is a member of vela. Bo has the property striped. Cy is not a member of vela. Cy lacks the property striped. Dee has the property striped.
/study Is Dee a member of vela?
/study correct Field guide | Dee is not a member of vela.
/study Is Dee a member of vela?
/study forget lesson Field guide
```

The reader also accepts controlled curriculum laws with explicit exceptions, trainer-labelled practice transitions, demonstration sequences, and paired question forms. Conditional and universally quantified MIR statements can yield candidate conclusions with supporting evidence in the same scope. Cross-domain rule transfer requires an explicit one-to-one predicate mapping and expected artifact digest. Imported rules enter the candidate store. Curriculum sessions enforce document, input-byte, elapsed-time, process CPU and heap budgets cooperatively. The host supplies the authorized materials.

The offline examination tools now include a read-only frozen learner, an operator-side manifest freezer, and a scorer that requires an independent runner's signature binding the submission to the challenge, frozen implementation and artifact. The freeze manifest includes the evaluator dependency digests. The grader key, runner key and founder release are externally controlled. No signed results have been generated for this implementation.

Manual development checks covered a new entity, reopening SQLite, a source revision and deletion, abstention on an unknown exception, a grounded learned paraphrase and transfer of a demonstrated procedure to a fourth entity. The supported constructions are bounded. These checks leave open-ended acquisition, broader compositional generalization, and independent evaluation unestablished.

## Run the research runtime

Use Node 24 and a database in a private directory created for this experiment. On Node versions with experimental SQLite, the process may print an experimental feature warning.

```sh
npm ci
npm run research -- ./mindbot-research.sqlite research
npm run research:experiment
```

Type `help` in the playground for examples. Use `study-book` to ingest controlled membership and subclass sentences. Query explicit IDs such as `demo:individual:nirel` and `demo:class:vela`. Use separate curriculum IDs for independent vocabularies. Use `study` for assertions from a host extraction adapter, `practice` for labelled examples, `explain` and `verify` for candidate proofs, `restart` to reload durable memory, and `forget` to revoke a source and the lessons that cite it. Keep one database file per trust boundary. Namespace isolation protects ordinary SDK reads and writes within a file. Filesystem access to the file grants access outside that boundary.

## Implementation state

| Phase | Implemented | Outstanding |
| --- | --- | --- |
| 0 | Verified branch, baseline tests, build and comment check. Fixed the unused StudyPipeline semantic-memory field identified by baseline typecheck. | Review all historical audit items against the unified contracts as migration progresses. |
| 1 | Strict tagged MIR validator, explicit identity and unresolved references, unit conversion, dimension-checked addition and closed temporal intervals. Shared atom and field validation in V2. | Migrate semantic, growth, Scholar and other legacy modules to MIR evidence and queries. Implement typed role constraints and logical semantics for the AST. |
| 2 | SQLite atomic snapshots, schema version, checksums, compare-and-swap generations, scoped exports and restart. Managed source revision digests and tombstones. Explicit dependency checks, atomic revocation and four evidence states. | Normalize memory by kind and persist reverse indexes for transitive dependencies. Add immutable revision audit and rollback contracts, origin lineage, credibility and calibration. Snapshots contain direct evidence and lessons. Caller exports, backups and filesystem snapshots need their own deletion controls. The lightweight legacy study method accepts unmanaged observations. |
| 3 | Ed25519 qualification record signing with implementation, evaluator, corpus, artifact and result digests. | Provision separate examiner credentials and protected storage. Implement a separate runner and freeze a corpus authored by an independent party. Founder activation is pending. |
| 4 | Labelled single-premise variable mapping, counterexample rejection, bounded input and deterministic candidate proof rechecking against current evidence and candidates. | Typed range-restricted Horn rules, exception specialization, durable rule witness references, all eight acquisition paths and qualified execution. |
| 5 | Controlled taxonomy document ingestion, separate member and class identities, unresolved counts, bounded Cortex study queue with prerequisites, foreground checks and retry limits. | Persistent curriculum and progress, broader semantic extraction, independent material selection, study-mode orchestration, spaced review and competence evidence. Cortex is host-cooperative and does not enforce process-level resource quotas. |
| 6 | Optional injected teacher function with request deadline, cancellation signal, bounded output and disable fencing. | Provider permissions and accounting, strict local-only host policy, explicit provider adapters and a separately controlled MCP Bridge. No production host is attached. |
| 7 | Explicit structured entities and meaning inputs. | Acquired language constructions, dialogue and preference memory, reference repair, realization and independent meaning preservation tests. |
| 8 | Node SDK and interactive terminal playground, isolated from product entry points. | Browser playground and qualified capabilities, with host-specific policies before integration. |
| 9 | Restart, crash recovery, source deletion, contradiction, stale-writer, namespace, malformed-input, proof and fake-teacher tests. Small fictional-domain development experiment. | Full adversarial matrix, OS-level offline test, paraphrases, procedures, unfamiliar compositions, matched teaching efficiency, independent sealed qualification and production approval. |

## Verification and development experiment

Baseline at the pinned commit had 206 passing tests and 2 skipped. Baseline build and comment check passed. Baseline typecheck failed on the unused `StudyPipeline.memory` field. The branch passes `npm run typecheck`, `npm test`, `npm run build:site`, `npm run check:comments` and `git diff --check`. Latest suite count is 214 passing and 2 skipped.

The experiment uses three synthetic unseen subjects with one rule mapping. All conditions score zero before education. Transfer counts refer to mechanically rechecked **candidate** conclusions.

| Condition | Closed book | Restart | Contradict one premise | Forget curriculum |
| --- | ---: | ---: | ---: | ---: |
| Frozen | 0/3 | 0/3 | 0/3 | 0/3 |
| Retrieval-only | 0/3 | 0/3 | 0/3 | 0/3 |
| Facts-only | 0/3 | 0/3 | 0/3 | 0/3 |
| Independent learner | 3/3 | 3/3 | 2/3 | 0/3 |
| Fake-teacher learner | 3/3 | 3/3 | 2/3 | 0/3 |

Both learner conditions use the same three labelled examples. The fake teacher delivers them in one call. The retrieval baseline models removal of its curriculum payload and checks closed-book transfer only. This harness uses in-process reopen. The crash test separately kills an external writer in an uncommitted SQLite transaction and reopens the database. The network namespace check returned `Operation not permitted` in the executor. The experiment disables Mentor before evaluation and makes zero network calls through the supplied adapters. OS-level disconnection remains unverified.

One run took 1.44–3.66 ms per condition and 1.91–10.59 ms of process CPU accounting, with end-of-condition RSS of 68.46–70.56 MB in the shared Node process. Each SQLite file occupied 12,288 bytes. These are sample measurements including setup and writes, without warmup or standalone per-query profiling. They do not establish a production resource budget. The developers authored and can inspect the test cases. No independent qualification or PES rating was issued.

## Resume here

Migrate the managed source ingestion and four-state report paths to a single MIR evidence record with source span, observation time, lineage and extraction status. Add persisted reverse dependencies and revision-bound rule witnesses before expanding the compiler. Provision the examiner independently before running qualification. Keep the existing research and production entry points separate while migrating.

## V1 integration follow-up

The repository's V1 SDK supports an explicit `createMindBot({ host, space, research: { engine, curriculum } })` option. Pass an opened V2 engine dedicated to that host and user. `/study Is Nirel a member of Vela?` queries that engine. `/study What about Arin?` follows up in the same conversation. Ordinary messages continue through the V1 engine. Calling `forget()` on this opt-in wrapper clears both its V1 and attached V2 memory. The ordinary V1 path still uses its existing storage and response behavior.

The site build includes `research.html`, linked from MindBot Chat. Open a named instance and paste a controlled source to study it. The browser uses IndexedDB with generation-checked writes. For corrections, submit the same source ID with a new revision. The playground keeps structured reports and study history across reopen, and displays hypotheses separately. Serve `dist` over localhost or HTTPS for Web Crypto and IndexedDB.

The compiler now searches bounded single-slot guards against contrastive examples. The runtime can also expose an undisputed multi-hop taxonomy hypothesis and recheck its source revisions. Shared controlled-text ingestion preserves line spans in both the Node and browser adapters. Candidate reasoning does not contribute additional reported facts.

The local stdio bridge exposes one read tool for the selected database namespace and startup snapshot. It accepts MCP protocol version 2025-06-18 and must be launched with explicit opt-in. Launch the Node command directly when configuring a client so npm's banner does not enter the protocol stream.

```sh
node scripts/research-mcp.ts --enable-local-read ./mindbot-research.sqlite research
```

The combined suite passed 218 tests with 2 skipped. The static site build, typecheck and comment check passed. The stdio handshake, tool listing and evidence query passed against SQLite. An isolated IndexedDB emulator smoke test passed reopen, stale-writer and namespace checks. The executor's Chromium launcher had no Chromium executable, so live-browser UI execution was not verified.

Still open under the original mandate: unify legacy engines on semantic memory, broaden acquisition and qualified execution, add provider permissions and accounting, complete the independent examiner runner and protected corpus, and qualify the combined system. The integration is opt-in and has not been deployed.

The hosted chat now opens the default browser research instance and uses V2 for recognized plain-English questions when V1 has no answer. Study a source in the playground's default `research` instance, return to MindBot Chat and ask its membership question directly. The main chat refreshes V2 storage before use so source revisions and forgetting take effect across tabs. Named playground instances remain isolated. V1's normal answer and action paths retain priority. Plain-English V2 routing is currently limited to controlled taxonomy questions and follow-ups.

The public site now has one MindBot chat. Its existing Files picker supplies the authorized source text for both the V1 reader and V2's bounded taxonomy ingestion. The former playground URL redirects to chat. The playground source and terminal research tools remain available for developer testing.

## Implementation continuation from f6f65c6

The Node and browser runtime share revision-bound MIR records, source-origin grouping, an archive of up to 128 displaced revisions, explicit rollback into a new revision, curriculum records, scoped preferences, and spaced practice history. Forgetting a source purges its archived facts and meanings. The Node host can supply authorized documents to studyNext. The queue and extracted claims advance in one store transaction. tick performs a cooperative turn with elapsed-time, heap and CPU admission checks. Its sleep mode selects work. It does not perform autonomous consolidation.

The compiler can induce multi-premise clauses from aligned labelled examples with up to eight shared variables. Negative examples reject overgeneralizations. The bounded join interpreter requires explicit negative evidence for exceptions. Clause proofs identify the stored rule and source revisions. Multi-step transfer and goal planning use the single-premise compiler. The two compilation paths still need a common qualification and activation contract. The review scheduler grades previously labelled exercises and retains per-lesson progress.

The SDK supports scoped question templates supplied by an extraction adapter, subclass questions and preference editing through explicit study chat commands. For example, use "/study remember my language is English" followed by "/study what is my language?". Provider selection supports relation allowlists, cancellation, call ceilings and cost reservations supplied by the host. The compatibility teacher callback remains available to trusted embedding code.

An independent operator can run scripts/examiner.ts with a frozen manifest, sealed exact-answer corpus, submission, private key and destination report. The scorer checks the corpus and evaluator digests, grades the submitted answers and signs aggregate results. The operator must establish the implementation and artifact identity, protect the execution accounts and bind the submission to the frozen learner. Independent exam content and activation approval are outstanding.

Next implementation work includes unifying the legacy semantic stores, persisting evidence indexes, broader acquisition of concepts and procedures, language realization and meaning validation, persistent autonomous consolidation, provider and host policy enforcement, and qualification-driven capability activation. Continue auditing MR-01 through MB-R30. The full suite and qualification experiments were deferred by request.

## Runtime integration on codex/developmental-runtime

SQLite schema version 2 builds a reverse dependency index from existing snapshots and maintains it in the transaction that writes the snapshot. The Node runtime exposes dependents(source, revision, evidence). Sleep mode consolidates outstanding unanswered questions, drops answered items and uses the highest-ranked remaining gap when selecting study material.

The shared runtime can query scoped MIR statements and ordinary atom evidence through inspectMeaning, respecting modality, polarity and named roles. Controlled Scholar definitions and uses-relations enter managed durable memory from the ordinary document ingestion path. The chat can query them. Concept descriptions compare explicitly labelled members and nonmembers. The language compiler aligns grounded question-example facts and can render a question if it parses back into its input atom. The procedure compiler combines supported demonstrated-transition examples into bounded offline candidate plans with source references.

Node hosts may supply pinned independent examiner and founder public keys, implementation and evaluator digests, and a protected current-release registry. qualifiedQuery checks both signatures, the artifact, instance and domain on each request, and rechecks the proof against current scoped evidence. Removing a release from the host registry withdraws authorization. No release or examination result has been issued.

The research console accepts concept, meaning-query, procedure, phrase, artifact and consolidate. Development coverage remains partial. Specifically, the procedure vocabulary currently uses unary state transitions. Learned language handles one or two arguments in repeated multiword question forms. Legacy stores are only partly migrated, role-preserving realization still needs an independent meaning verifier, and separate exam authorship, release custody and sealed qualification are external work.

The Node SDK also exposes connectTeacher for explicitly selected JSON teacher endpoints and connectLocalResources for a host-provided MCP resource transport. Teacher origins, relation scope, cost and request counts must be authorized. The resource adapter permits listed text resources and returns extracted material to the normal revision-managed study path. Argument matching in learned language supports bounded multiword phrases and abstains on multiple distinct parses. The offline founder command scripts/approve-release.ts verifies a signed pass report, requested artifact, instance and domain before issuing a release file. The protected operator controls its distribution and withdrawal.

Scope-specific identity resolution groups explicit same-entity links, returns ambiguous labels and exposes contradicting identity evidence. Corrections and removal of source facts change subsequent lookups. Source records may include an authority identifier and extraction confidence. assessSource evaluates those estimates against supplied labelled cases with coverage, Brier score and reliability bins. The engine can reconstruct Growth language and dialogue experience from current scoped evidence. The Node scheduler forwards cancellation to the document loader, checks permission to commit after extraction and records failed study attempts. These integrations retain bounded vocabularies and depend on host-provided labels, policies and materials.

Validation on this branch includes TypeScript compilation, a static site build, the repository comment check and opening the Node playground against SQLite. Full regression testing and independent qualification remain deferred. The next outstanding engineering items include migration of the remaining legacy semantic callers, semantic-role validation for generation, and generalization and review across more complex curricula.

The Node SDK can import a reported revision from legacy SemanticMemory into managed MIR evidence. Transfer, tool-use and causal statements have a constrained English realization with a separate grammar check for scope, polarity, modality, semantic roles, quantities and units. Unsupported meanings return structured evidence without a generated sentence. The learner remains experimental. Complex open-ended acquisition, migration of every historical caller, and independent qualification are incomplete.

## MindBot 1.1 on main

`main` now holds Codex's six unmerged commits from `codex/developmental-runtime` plus the work from `claude/v2-perception-language`. `research/developmental-learning` was already merged through PR 1. The package version is 1.1.0. No tag or release was made.

### Added in this round

- **Language learning** (`src/developmental/language.ts`, `script.ts`). Learns word meanings, word order and function words from example sentences in any script. Segments spaced and unspaced scripts. Keeps closed-book conclusions after a source is closed and drops them when a word they rest on is forgotten. Memory is validated on open, so a tampered snapshot is rejected.
- **Grammar packs** (`grammar.ts`, `grammar-engine.ts`). Data, not code: verb forms, plurals, articles and agreement, so learned words form sentences. English, Spanish and Hindi ship. English keeps its first engine; Spanish and Hindi use the general engine (engine 2), which reads by synthesis and is built to take Chinese, Arabic, French, Bengali, Portuguese, Russian and Urdu as data only. Those seven packs are not written yet. See docs/GRAMMAR-PACKS.md.
- **Language Academy** (`academy.ts`). Sleep review consolidates and demotes learned items within a time budget and can be stopped. An optional Mentor can answer gaps; it is off by default and weighted below the user's own text.
- **Perception SDK** (`src/sdk/perception.ts`, `tesseract-ocr.ts`). OCR and document reading sit outside the core as a host adapter. Page, pixel, pass and time budgets are hard limits. A slow OCR language list returns empty after 2 s instead of hanging. PDFBrick ships 21 OCR languages, not the 37 the spec assumed.
- **Chat page**. Short bubbles, Seen under the newest message only, typing dots, jump to latest, the last 2000 messages kept and paged, thumbs up or down that change which reply styles are used. File reads share one 4 s limit and the reply says when files were skipped.
- **Tests and checks**. `tests/language-v2.test.ts` (9), `tests/v2-combined.test.ts` (4, covering Codex's `/study` lessons and preferences together with language memory, reopen, forgetting and tampering), and `scripts/language-verification.ts`.
- **Logo**. A new mind logo, picked by Adeeb from three options: a brain seen from above, the left half drawn as folds and the right half as linked nodes, in the existing palette. It replaces the speech-bubble logo in `site/logo.svg`.

### Fixed in review

Two review passes found 16 problems, all fixed. Highlights: forgetting a source left closed-book facts behind; a stale language model cache; sleep took 2.5 s (now under 20 ms); one rebuild took 6.3 s for 1500 long sentences (now 1.4 s); a word cache could grow by about 700 MB (now capped); OCR line grouping was quadratic; a plural subject got a singular noun; the chat showed a stale chip after reload, thanked twice for one dislike and could wait 8 s on hung files (now 4 s with a plain message).

Codex's schema 2 triggers failed on any memory body that was not valid JSON, which broke the crash-recovery test. Schema 3 skips such bodies in the dependency view. A schema 2 database upgrades on open and keeps its dependency index.

### Check of the combined result

After `npm ci` (with Adeeb's yes), the real checks on 1.1 all pass: `npm run typecheck`, `npm test` (232 passed, 2 skipped, 41 files), `npm run build:site` and `npm run check:comments`.

| Check | 1.1 |
| --- | ---: |
| Tests | 232 passed, 2 skipped |
| Research experiment (closed book, restart, contradict, forget) | 3, 3, 2, 0 for both learners; 0 for the three baselines |
| Language verification answers | all correct, 0 wrong |
| Ask Academy open and sealed sets | 180/200 and 106/200, same as before 1.1 |

The Ask Academy scores 0/20 on its safety group (requests like combining files and adding a watermark) on both old main and 1.1. That needs PDFBrick's file tools, as the handover notes. Timings were taken on a 4-core Xeon, not a 4 GB dual-core machine. The language verification data is synthetic. The chat page has not been opened in a real browser.

### Adeeb's remaining priorities

| # | Priority | Status |
| --- | --- | --- |
| 1 | Complete V2 architecture | Partly. Core, education, SDK and app layers are separated and merged. Legacy semantic stores are only partly migrated. |
| 2 | Foundational English education and linguistic resources | Partly. English grammar pack and examples-based learning work. No large lexicon ships; NextKB was checked (CC BY 4.0, needs attribution) and is too big for a 4 GB machine. |
| 3 | Multilingual learning mechanisms | Partly. Any script can be learned from examples and aligned translations. Grammar packs for all 10 languages (English, Spanish, Hindi, French, Portuguese, Russian, Arabic, Bengali, Urdu, Chinese). No native speaker has checked them. |
| 4 | PDFBrick OCR and document extraction | Partly. The SDK adapter and budgets are done. It has not been run inside PDFBrick. |
| 5 | Portable education packages | Done in code. Package format with signatures, pinned digests, dependencies and rollback; eight foundational packages ship. No format for sharing learned memory yet. |
| 6 | Stabilize the shared SDK | Partly. Perception and research APIs are in place. No versioned API contract yet. |
| 7 | Independent learning and generalization experiments | Partly. The research experiment and language verification pass. Data is synthetic and the examiner is not independent yet. |
| 8 | Regression, security and performance testing | Partly. Real test suite, typecheck, site build, two reviews and timings done. Browser run and low-end hardware run are still needed. |

### Next

Open the site build in a real browser. Have native speakers check the grammar packs. Run the perception adapter inside PDFBrick.

## Audit findings MB-R31 to MB-R42 (11 December 2026)

Checked against the source on main after 1.1.0. Each closed finding has a test in `tests/audit-fixes.test.ts` or `tests/audit-provenance.test.ts`.

| Finding | Status | Evidence |
| --- | --- | --- |
| MB-R31 Correction on failed extraction | Closed, was already safe | A correction with unreadable text replies "could not extract" and the lesson's facts stay. Test added. |
| MB-R32 Legacy semantic import loses provenance | Fixed | `exportSource` now keeps the claim's source span; meaning records accept an optional `span`; evidence from `inspectMeaning` returns it. Reported legacy claims have no parents (the legacy store forbids it) and no confidence field, so the span was the only part lost. Legacy time stays an unresolved label, which is honest: the legacy store keeps time as free text. |
| MB-R33 Meaning verification coupled to generation | Fixed (d5a3d53) | `realize` now checks every sentence with `MeaningChecker` (`meaning-check.ts`), which is built from the raw evidence, not from the generator's model. With a grammar pack it reads the sentence with `readClause`; without one it uses marker words and word-to-concept links found by cross-situational elimination. A sentence that fails returns `failed-check`. `tests/meaning-check.test.ts`. |
| MB-R34 Examiner execution identity and custody | Fixed in code (8b842e4); external custody tooling added | `scripts/examiner.ts` refuses to run when the corpus or key is inside the code tree or the key file is readable by others (`custodyProblems`). `scripts/exam.ts` (keygen, seal, run, verify; `examiner-seal.ts`) keeps the key and an encrypted, signed bundle outside the repo and the checkout under test, asks the candidate one question at a time without expected answers, and signs a record that verifies with the public key in `keys/trusted.json` (`tests/examiner-seal.test.ts`). Making the key and running exams on the second account or machine is the owner's job: docs/EXAMINER.md. |
| MB-R35 Full regression suite deferred | Closed | `npm ci` and the real suite: 241 passed, 2 skipped. Typecheck, comment check and site build pass. |
| MB-R36 Cooperative resource limits | Fixed (6afe2d8) | `runIsolated` (`isolated.ts`) runs work in a worker thread with a memory cap and kills it on timeout or abort; `NodeRuntime.ingestIsolated` runs a host extractor that way. `tests/isolated.test.ts` shows a killed worker stops using CPU. Code that runs on the main thread is still cooperative. |
| MB-R37 Tense lost in language facts | Fixed | Derivations keep `tense`. Past and future statements stay as readings and never become current facts. |
| MB-R38 Mixed PDF pages skip OCR | Fixed | A page with a good text layer and picture regions (2% of the page or more) keeps the text layer and adds OCR text found inside the pictures. |
| MB-R39 OCR keeps working after timeout | Fixed for the pipeline | A stopped call that has not finished marks OCR busy; new pages report "ocr-busy" until it finishes. The Tesseract adapter checks the signal before it starts. Stopping the work itself is MB-R36. |
| MB-R40 Shared language budget | Fixed | Each `MindBotV2` has its own language budget (`configureLanguage`); the model cache is keyed by budget. The process default is unchanged. |
| MB-R41 Silent truncation of long text | Fixed | Long lines are split at spaces with nothing cut, and `unitsToObservations` reports low-confidence, too-long and over-limit counts. |
| MB-R42 Main merged without full regression | Closed | Same evidence as MB-R35. Ask Academy open 180/200 and sealed 106/200, Conversation Academy open 52/52 and sealed 46/52, all unchanged from before the merge. |

Earlier V1 and V2 audit findings have not been re-checked one by one in this round.

## Backlog: 20 workstreams

Adeeb's full checklist (11 December 2026). Each phase below should be its own task. P0 is foundational, P1 essential, P2 advanced.

| # | Workstream | Status | Priority |
| --- | --- | --- | --- |
| 1 | Genesis: innate reasoning (abduction, analogy, counterfactuals, time, space, units, probability, part-whole, causation vs correlation) | Done in code, Phase 1 (`reasoning.ts`, `genesis.ts` v2 units) | P0 |
| 2 | MIR: universal meaning (nested propositions, tense, events, quantifiers, beliefs, multi-entity relations, independent validation) | Done in code, Phase 1 (attitudes, exceptions, time on statements) | P0 |
| 3 | Foundational education (English, maths, logic, science, geography, time, common sense, computing), compact and license-checked | Partial: 7 CC0 subject packages (2,323 facts; releases 1.1.0 to 1.1.2 after a fact review and a deeper round) and foundations-english (384 lessons, 1.0.1), pinned in `education/`. `tests/education-consistency.test.ts` checks slugs, argument order, contradictions and logic equivalences. Ask answers from the seven fact packages. Not yet enough depth to pass a school-level exam, and no subject expert has reviewed the facts | P1 |
| 4 | Universal language acquisition (identification, morphology, idioms, no-space scripts, RTL, mixed and transliterated text, packs for 10 languages) | Partial: Phase 4 added `langtools.ts` (direction, language runs in mixed text, learned affixes, idioms) and a test that transliterated text is identified once taught. Grammar packs exist for all 10 languages: English on the first engine, and Spanish, Hindi, French, Portuguese, Russian, Arabic, Bengali, Urdu and Chinese on the general engine (docs/GRAMMAR-PACKS.md lists each one's limits). No native speaker has checked any pack. Ask's language stage uses the nine engine 2 packs for capital and place questions | P1 |
| 5 | Perception (PDFBrick OCR in place, tables, headings, spreadsheets, slides, HTML/JSON/CSV, code, logs, large documents) | Done in code, Phase 4 (`sdk/formats.ts`: CSV, JSON, HTML, Markdown, code comments and names, logs, host-opened tables and slides, reading in pieces). Opening xlsx/pptx files stays the host's job | P1 |
| 6 | Scholar: learning from ordinary paragraphs across documents | Done in code, Phase 3 (`paragraphs.ts`: eight English sentence shapes, plurals, negation, hedges skipped, cross-document counts and disputes). Other languages and complex sentences are not read | P1 |
| 7 | Cognitive Compiler: learning reasoning rules, exceptions, multi-step patterns, as declarative data only | Done in code, Phase 3 (`compiler.ts`: same, inverse, property and two-step rules with learned exceptions, held-out check) | P0 |
| 8 | Cognitive memory: working, semantic, episodic, procedural, social, metacognitive, linguistic, with forgetting and backup | Partial: Phase 1 added checksummed export/import, forget tombstones, retention by size | P0 |
| 9 | Truth maintenance: source independence, freshness, calibration, circularity, abstention | Done in code, Phase 1 (`truth.ts`, `isCircular`) | P0 |
| 10 | Academy: curricula, practice, spaced review, retention, levels L1 to L7 per domain | Partial: Phase 3 added `spaced.ts` (review schedule, retention, L1 to L7). Now wired to the education packages through `curriculum.ts` and `bot.study()` | P1 |
| 11 | Cortex: study queue, priorities, CPU/RAM/disk/battery budgets, resume after restart | Done in code, Phase 3 (`resources.ts`, `node-resources.ts`, priorities and budget gate in `Cortex`). Battery comes from the host | P1 |
| 12 | Sleep and consolidation: episodic to semantic, rehearsal, checkpoints, measured benefit | Done in code, Phase 3 (`sleep.ts`: checkpoint, consolidate, rehearse, restore on failure, before/after measure) | P1 |
| 13 | Conversation: intent, references, follow-ups, clarification, composed answers checked against meaning | Partial: Phase 4 added `conversation.ts` for V2 (intents, "it", "what about", which-one questions, answers read back before sending). English question shapes only; the V1 chat keeps its own conversation | P1 |
| 14 | Procedures and planning: learned procedures, branches, authorization, outcome checks | Done in code, Phase 5 (`plan.ts`: procedures as data, planning, branches, confirm/forbidden steps, outcome checks; `procedure.ts` still learns chains from demonstrations) | P1 |
| 15 | Mentor: optional teachers, cost tracking, verification, local-only mode with no fallback | Done in code, Phase 5 (`mentor.ts`: budgets and ledger, agreement between teachers, contradiction check, local-only refuses remote teachers) | P1 |
| 16 | Portable education packages: format, signatures, dependencies, rollback, no code | Done in code, Phase 2 (`package.ts`, `docs/EDUCATION-PACKAGES.md`) | P1 |
| 17 | Shared SDK: stable versioned API, cancellation, host tools, examples, product integration | Partial: Phase 5 added `sdk/mind.ts` (version 2.0.0, frozen surface guarded by a test), `docs/SDK.md` and a working example. Putting it inside PDFBrick and the other apps is still to do in those repos | P0 |
| 18 | Security, privacy, reliability: threat model, source authorization, isolation, crash and concurrency tests | Done in code, Phase 6 (`docs/THREAT-MODEL.md`, `tests/phase6-reliability.test.ts`: failed saves, corrupted store, tampered backup, one change at a time, grants, untrusted input) | P0 |
| 19 | Performance: measured memory, CPU, latency, 4 GB dual-core run, limits that stop work | Partial: `npm run benchmark` and `docs/PERFORMANCE.md` (also run on two cores with a 1 GB heap) now cover installing all 8 packages, the 10 grammar packs and Ask's general knowledge (which does not load in plain Node, so it is reported, not timed). The restraint policy (`restraint.ts`) limits indexing to a side feature's share. A run on real 4 GB dual-core hardware is still to do | P0 |
| 20 | Independent examiner: frozen versions, independent material, external custody, baselines, signed releases | Infrastructure in code: frozen exams, signed records and releases, custody check (R34), external-custody commands (`scripts/exam.ts`, docs/EXAMINER.md). Independent material and the second account or machine are the owner's to set up | P0 |

Roadmap: Phase 1 foundation (1, 2, 8, 9, migration, regressions). Phase 2 education (3, 16). Phase 3 acquired intelligence (6, 7, 10, 11, 12). Phase 4 perception and communication (4, 5, 13). Phase 5 reuse (14, 15, 17). Phase 6 qualification (18, 19, 20). Not planned: mandatory LLMs, GPU inference, unrestricted computer control, self-modifying code, mandatory cloud, voice cloning, emotional simulation, massive pretrained bundles.

## "Finish all" round (11 December 2026)

Audit findings R33, R34 and R36 fixed (d5a3d53, 8b842e4, 6afe2d8), then the six phases, each pushed after a full
run: Phase 1 b362596, Phase 2 e3a9668, Phase 3 733573f, Phase 4 fa53756, Phase 5 bdfa6eb, Phase 6 (this commit).
After it: 54 test files, 319 tests pass. Ask Academy open 180/200 (safety needs the host), sealed 106/200;
Conversation Academy open 52/52, sealed 46/52. All unchanged.

Still open, and why (updated after the grammar, education, Ask and examiner work that followed):
- Grammar packs: all 10 are written, each with its limits in docs/GRAMMAR-PACKS.md. None has been checked by a
  native speaker. Ask does not use them yet.
- Foundational education: seven subject packages at school-level depth and 384 English lessons. Facts were reviewed
  by hand and are guarded by a consistency test. Still not enough to pass a school-level exam, and no subject expert
  has reviewed them.
- Ask uses the seven fact packages and the generic rules in reason.ts. The conversation, compiler, scholar,
  procedures, mentor and grammar modules are in the SDK but not wired into Ask or the chat page, so the Academy
  scores don't use them.
- Ask's general knowledge does not load in plain Node (its JSON imports need an import attribute). The site bundle
  is not affected. The benchmark reports it as not measured until this is fixed.
- A run on real 4 GB dual-core hardware; product integration in PDFBrick and the other apps.
- Sealed exams outside the repo. The custody commands exist (scripts/exam.ts, docs/EXAMINER.md), but the sealed
  sets in tests/academy and tests/convo still live in this repo, and the key and the second account or machine are
  the owner's to set up. None of this can be done from this repo.

## Wired into Ask (11 December 2026, branch work/integrate)

Now used by the ordinary Ask turn (chat.respond), only when the old path has nothing ("none") and every file
arrived:
- **Built-in knowledge** (src/general.ts). The seven education packages that hold facts are installed, pinned to
  education/manifest.json, into one read-only MindBotV2 kept in memory, built on first use (about 0.25 s once, about
  6 MB), never at import. A strict reader driven by a table of wordings answers capitals, located-in, borders, days in
  a month, stands-for, chemical symbols and formulas, atomic numbers, moons, young and sounds of animals, opposites,
  next and previous day or month, default ports, sides, used-for, "is X a Y" (member and subclass) and superlatives
  ("the largest planet"). It answers only on positive-support, or negative-support for a yes or no, names the
  package, and follows on ("and Japan?"). "Where did that come from?" names the package. Files always win.
- **General rules** (src/reason.ts reasonGeneric, on developmental/reasoning.ts deduce): a place in a place, a capital
  is in its country, a part of a part, a member of a kind of a kind, where you live or come from. Over what you said
  (in reasonOf, before files) and the packages (after files). Only proofs that take a rule, denials block, bounded to
  240 linked facts and deduce's step budget.
- **SpaceStore** (developmental/space-store.ts): a V2 snapshot in localStorage through space.ts, one writer per key,
  the default store of createMindBot's research option when no engine is given. No migration, no dual writes.

Measured: Ask Academy open 180, sealed 106; Conversation Academy open 52/52, sealed 46/52; all unchanged (the
academies ask almost nothing a package answers). New open benchmark tests/knowledge: 49/49 (8/49 before). Chat turn
p95 about 2.3 ms (2.0 before). Site bundle +238 KB (the package data).

Not wired yet: the English lessons package (language only), the compiler, scholar, conversation, procedures,
mentor and grammar modules, and package answers when files give only a "closest" match.

## Open problems after the one-runtime round (11 December 2026)

The owner's eight open problems, as the code stands after the merge of work/stages, work/reason, work/memory,
work/lang and work/academy. "Done" means done in code and covered by tests here. None of it has run inside PDFBrick
or on a low-end PC.

| Problem | Done now | Still not done |
| --- | --- | --- |
| Unified runtime | `src/runtime.ts`: when the old chat path has nothing, the stages scholar, procedures, language, general and reason are tried in order, each loaded on first use. A stage that fails is skipped. Host hooks `busy()`, `isLocal()`, `backgroundIndexing` and `procedures()`. | The conversation module (`conversation.ts`) and the compiler as a live learner are not stages. Procedures are planned and told, never run. The background indexer does not feed scholar yet: scholar reads only the documents a turn is given. |
| Language | Grammar engine: `place` (estar, en, 在), `genitive` (de, Russian genitive, का/की, 的, Arabic construct), gender, definiteness and owner on noun predicates, and `joinClauses`. Ask answers capital and place questions in the nine other languages, in that language. English answers can join two facts ("Japan is in Asia, and its capital is Tokyo."). | No native speaker has checked any pack; that needs people. No clauses joined by because, so or when, and no relative clauses. Joined clauses are said, never read. Only four question shapes and 38 names per language. Known rough spots per language are in docs/GRAMMAR-PACKS.md. |
| Education | 2,323 facts in seven packages (maths 1.1.2, science 1.1.2, geography 1.1.1), consistency test, slim `general-index.json` pinned to the package digests. | Not deep enough for a school-level exam. No subject expert has reviewed a fact; that needs people. |
| Learning | Scholar in Ask learns from any document a turn is given, once per revision, forgets removed documents, shows disagreements, and learns nothing from hidden text or text aimed at AI tools. | Only eight English sentence shapes (`paragraphs.ts`). Other languages and complex sentences are not read. Not fed by the background indexer. Claims scholar reads are not queued to the mentor desk; only `bot.claim()` queues one. |
| Academy | `bot.study()`, `bot.curriculum()`, `bot.claim()`, `createMindBot({ mentor })`. The curriculum is built from all eight packages, 384 English lessons included, with spaced review, sleep and a mentor desk with local teachers. Review hooks `npm run review:export` and `review:import`. | Zero reviews recorded: `education/reviews.json` ships empty. The host has to call `study()` when idle; nothing schedules it. |
| Memory | `paged-store.ts` and `migrate.ts`: said, answers, life, glossary and pins in one paged store of contract Items with provenance. Migration is lazy, idempotent and keeps the old keys. Tested to 100,000 facts with under 1 MB of the store resident. `idleMs` and `idle.ts` let go of built tables after a quiet spell; `tests/memory-budget.test.ts` keeps MindBot's own memory under 30 MB while answering. | The V2 engine's snapshot (`v2.ts`, `space-store.ts`) keeps its old limits beside the paged store. Browser localStorage limits mean a large memory needs a host store. Working state (used, thread, flows, lessons) stays in its old keys. |
| Reasoning | `reasonGeneric` with hand rules, and `counterOf` for "is every X a Y?" with a counterexample. `scripts/verify-rules.ts` builds `src/verified-rules.json`: rules kept only after closed-world counterexamples, held-out precision and generalization to other subjects, pinned to package digests. | Compiled rules add no new answers yet on the real packages: of 37 found, 11 are kept and 1 is used, and that one (a kind of a kind) is already a hand rule. Generalization is checked only across these seven packages. |
| Conversation | Joined two-fact answers in English and the nine other languages. Follow-ups like "and Japan?" in the general stage. | Original, coherent answers of more than two clauses are not built. The conversation module is not in Ask. |

## Unify round: one forget, Growth on MIR evidence, examiner dry run (11 December 2026, branch work/unify)

An outside review said (1) V1 and V2 still coexist and Lab, Growth and Scholar are not on the MIR contract, (7) there
are two storage paths and forget is not uniform, and (2) there is no independent sealed qualification. Checked against
the code:

| Claim | Found | Now |
| --- | --- | --- |
| (1) V2 is opt-in; the chat routes only taxonomy questions to it | Partly out of date. Every Ask turn reaches `runtime.ts` (scholar, procedures, language, general, reason) when the old path has nothing. The V2 engine itself (MIR snapshot) is still used in the chat only with `createMindBot({ research })`. | Unchanged: making the engine the default would change answers. |
| (1) Growth and Lab not on MIR | Partly. `v2.experience(scope)` already builds Growth (and the Lab inside it) from MIR facts alone, but its proofs were journal numbers that pointed nowhere. Neither is reached by `respond`. | Each experience keeps the MIR fact it came from; `growth.evidence(proof)` returns those references (also through a snapshot); forgetting a source in the engine removes its part of the view (`tests/growth-mir.test.ts`). Growth keeps nothing of its own in production. |
| (1) Scholar not on MIR | True. `paragraphs.ts` keeps `ProseClaim`s in RAM, one revision per document, let go when idle. | Unchanged. Moving it into the engine would make every turn open the engine and would change answers; it now forgets per document with everything else. |
| (7) Two storage paths | True, and more than two: memory.ts budget parts (used, thread, flows, lessons stay there as working state; said, answers, life, glossary, pins also in the paged store), the paged store, the V2 snapshot (space-store or SQLite), IndexedDB caches built from files (knowledge.ts, graph.ts, vocab.ts), file facts in RAM (store.ts), the scholar library in RAM, curriculum progress and claims (`curriculum.v1`), the indexing record. | Still separate stores; forgetting is now one path over all of them (below). |
| (7) Forget not uniform | True. `bot.forget` cleared the keys but not what modules held in memory (file facts, knowledge and graph caches, ranking votes) until the namespace changed. "Forget my files" called only the host's `forgetFiles`: nothing in MindBot was forgotten, and `Indexer.forget` (documented for it) was never called. No way to forget one document from MindBot's stores. Claims read in a document outlived it. "Forget what I told you about Sam" was not understood. | `src/forget.ts`: `forgetSource` (file facts, scholar, knowledge, graph, V2 facts, meanings, language evidence with a tombstone, claims and the accepted set written again), `forgetFiles` (each document, then every file cache, word meanings and the indexing record), `forgetEverything` (all keys, session, IndexedDB, the engine, and `space.ts letGo()` for what modules hold in memory), `forgetAbout` (stated facts naming someone, and their notes). Each step runs even when another fails; nothing throws into the host; idempotent. Wired into `bot.forget`, the new `bot.forgetSource(path)`, and `respond` ("forget my files" with or without the host's folders; "forget what I told you about Sam / my car"). `tests/forget-unified.test.ts`. |
| (2) No independent sealed qualification | True. | Dry run of keygen, seal, run, verify with a throwaway key and demo questions under `/tmp` (deleted, not committed): record verified, a changed record failed, a key inside the repo was refused. Not qualification. docs/EXAMINER.md lists what only the owner can do on a second machine. No independent sealed result exists. |

Also fixed: the mentor desk wrote its accepted claims as revision `r<count>`, so once the accepted set stayed at its cap
(512), or shrank and grew back, the engine refused the write ("Source revision already used") and no claim could be
promoted again. Revisions now carry the content digest and never repeat (`curriculum.ts promoteAccepted`). An open
IndexedDB connection no longer holds up the database delete in a forget (`askdb.ts`).

SDK additions (additive): `MindBot.forgetSource(path): Promise<Forgotten>`, type `Forgotten`; `MindBotV2.holds`,
`forgotten`, `revisionsOf`; `Growth.observe(event, ref?)`, `Growth.evidence(ids)`, type `ExperienceRef`;
`forgetFile` (store.ts), `forgetDoc`/`forgetDocs` (stages/scholar.ts), `forgetKnowFrom`, `forgetGraphFrom`,
`forgetVocab`, `forgetClaimsFrom` (curriculum.ts), `letGo` (space.ts).

Still not done, and why:
- One store. The paged store (what you said) and the V2 snapshot (what the engine studied) are still two. Stated facts
  reach the engine only through `research.conversation`. Merging needs the engine on every turn, against the 30 MB
  answering budget.
- knowledge.ts and graph.ts keep their own shapes (`Fact3`, `Graph`), built by the host; they are not contract Items.
- Word meanings learned from files (vocab.ts) are learned across all files together: one document can't be taken out
  on its own, only all of them ("forget my files").
- A document forgotten with `forgetSource` while the app still offers it is read again on the next turn that is given
  it. The host should stop offering it (or call it when the document is removed).
- Scholar, Lab and Growth are not on MIR as stores (above). Lab and Growth are not reached by Ask.
- Qualification needs the owner's second machine or account, a key made there, and questions written by someone
  outside this repository (docs/EXAMINER.md).

Measured after this round: Ask Academy open 180, sealed 106; Conversation Academy open 52/52, sealed 45/52 (45 before this
round); all unchanged.

## Desktop app (11 December 2026, branch claude/desktop-app)

`desktop/`: MindBot on its own as a Tauri 2 app, to test it on Adeeb's PC and files. Chat, teaching and likes only.
- The chat screen moved from `site/main.ts` into `site/chat-view.ts`, shared by the chat page and the app.
- `desktop/files-core` (Rust) lists and reads only folders picked in the app's folder dialog. Online-only files
  (Windows Cloud Files attributes, macOS dataless flag, Linux blocks) are never opened; links are not followed.
- `desktop/ui/library.ts` keeps what was read in IndexedDB (about 2.5 million characters, about 8 MB, at most; budget 30 MB) and offers the indexer only
  new or changed files, so the weekly look reads little. `bot.index()` (restraint.ts) does the pacing.
- Checked on Linux under Xvfb: reads a test folder once, skips a link and a sparse file, answers "what is the rent?"
  with the file named, keeps the chat and the index across restarts, "Check now" rereads nothing unchanged.
- Engine gaps it found at once: "and the deposit?" and "when does the bus leave?" get no answer from files that say
  "The deposit is two months of rent" and "The bus to New York leaves at 9" (same with the chat page's line units).
- Scale (Node, 2000 files, 120k parts): first question about 1 s while the index builds, then 0.1 to 0.4 s.
- Not done: a Windows build (needs Windows or CI, and Adeeb's go-ahead), PDF and Office files, a run on 4 GB hardware.

## Knowledge lifecycle round (11 December 2026, branch work/life)

Nine review findings on how knowledge is learned, changed and forgotten. New: `src/lifecycle.ts` (rules, hashes, cuts) and
`src/ledger.ts` (the ledger of sources, loaded on first need); `src/vocab-from.ts` and `src/stages/scholar-learned.ts`
(loaded only for a forget or a study pass). Tests: `tests/lifecycle.test.ts` (one test per finding, each failing before this round).

| Finding | Now |
| --- | --- |
| 1 (HIGH) forgetting reversed when the host offers the document again | A persisted tombstone per source (path and content hash) in the ledger. Every turn's documents pass `admit`: a forgotten one is left out, unchanged or changed. Only `bot.relearn(path or folder)` brings it back, or a changed content when the app sets `lifecycle: { relearnChanged: true }` (off by default). Same content is always refused. `bot.forget()` (everything) clears the ledger with the namespace. |
| 2 (HIGH, MB-D08) failed deletions let documents reappear | `forgetSource` is journalled: tombstone and the list of stores to reach written first, each store ticked off when reached. A failed store stays listed; `finishForgets` retries before every turn (and so at start-up), and the tombstone refuses the document meanwhile. An engine the app configured that fails to open now counts as a failed store instead of "nothing to reach". |
| 3 (HIGH) V1 and V2 keep separate knowledge stores | Partly. The ledger is now the one store of record for source state (live, hash, forgotten, pending, read extent) for both paths: `MindBotV2.useLedger` makes `forgotten()` read through it and `forget()` write to it; the engine's own tombstone list is moved into the ledger once (`Ledger.migrate`) and stays only as the copy a backup carries; `importMemory` drops sources the ledger forgot. A source the app studies again behind MindBot's back (a refresh) is retracted on the next research turn. **Still two stores of facts:** file facts (`store.ts`, contract Items rebuilt from the documents each turn) and the engine's MIR facts (snapshot). Merging them needs the engine on every turn (against the 30 MB answering budget); `migrate.ts` was not extended. knowledge.ts and graph.ts keep their own shapes. |
| 4 (HIGH, MB-D01) stale knowledge after a document changes | The ledger keeps each source's content hash (two FNV-1a passes, cached per path by version, date and length). A changed hash retracts the old version from every store (file facts, scholar and its kept claims, knowledge, graph, word meanings, engine facts with the new `MindBotV2.retract` that leaves no tombstone, claims) before the turn learns the new one. Only documents given to a turn are checked; the background indexer only refuses forgotten files (its raw bytes don't hash like the host's text). |
| 5 (HIGH, MB-D02) removing a folder does not revoke from every store | `bot.forgetFolder(folder)`: the folder is tombstoned (new files under it refused until `relearn(folder)`), `sourcesUnder` lists its sources from every store that can list them (ledger, file facts, scholar in memory and kept, knowledge, graph, word meanings, engine, claims), each is forgotten journalled, and documents waiting for study under it are dropped. The test checks every store empty for the folder and the other folder untouched. |
| 6 (MEDIUM) vocabulary can't be forgotten per document | `Vocab.from`: the documents each acronym and word came from, as base-36 indexes into a path list, `*` for more than 16. `forgetVocabFrom(path)` removes words only that document taught, and those words from other words' neighbours. Word meanings learned by an older version (no provenance) all go on a single-document forget, to be safe. |
| 7 (MEDIUM) background indexing does not feed Scholar | What `bot.index` takes is queued (at most 24 documents, about 512 thousand characters; text from `host.textUnits` or the string read). `bot.study()` learns the queue first, on the turn line, only when idle, inside the learning pass (`learnQueued`), and keeps the claims under the namespace (`scholar.learned`, about 400 KB at most); a turn given the same revision takes them without reading. It runs in the app's thread before the worker pass, not in the worker (the queue lives in this thread). The queue is in memory: lost on restart. |
| 8 (MEDIUM, MB-D07) partial processing not disclosed | Scholar notes a cut (`MAX_DOC_CHARS`, 262,144 characters) with `noteCut`; the ledger keeps n of m. An answer citing a cut document adds "I read only the first N of M characters of …"; a file too big for the indexer is recorded as not read (0 of M bytes). `bot.sources()` and `bot.status().sources.cut` show both. File search reads whole documents, so it needs no line. |
| 9 (MEDIUM, MB-D09) V2 init failure silently falls back | The failure is recorded, `console.warn` once, shown in `bot.status().advanced` (`configured`, `on`, `error`, `at`), and the chat says "The advanced part (the research engine) is off: it could not start (…)" for `/study` and when asked ("is the advanced part on?"). |

SDK additions (additive): `MindBot.relearn`, `forgetFolder`, `sources`, `status`; option `lifecycle`; types `Status`,
`SourceStatus`, `SourceState`; `Forgotten.vocab`; `MindBotV2.useLedger`, `retract`, `sources`; `forgetSource(path,
reach, { tombstone, only })`, `finishForgets`, `forgetFolder`, `sourcesUnder`, `STORES`, `Reach.ledger`,
`Reach.queued` (forget.ts); `filePaths` (store.ts); `docIds` (stages/scholar.ts); `learnedPaths`, `forgetLearned`, `learnQueued`
(stages/scholar-learned.ts); `Vocab.from`, `keepVocab` (vocab.ts); `taughtBy`, `vocabSources`, `forgetVocabFrom`
(vocab-from.ts); `claimSources`
(curriculum.ts); `src/lifecycle.ts`.

Still not done: one store of facts (finding 3, above); change detection for files only the background indexer sees;
the study queue does not survive a restart; the ledger, in localStorage without a host store, holds about 60 bytes a
source (20,000 sources is about 1.2 MB of localStorage). The idle-heap check of `tests/memory-budget.test.ts` passes
with about 8 KB to spare (main had about 47 KB): forgetting, the ledger and the new scholar and vocabulary parts are
loaded only when needed to keep it there.

Measured after this round: Ask Academy open 180, sealed 106; Conversation Academy open 52/52, sealed 45/52; 590 tests
pass (2 skipped).

## One store of facts (11 December 2026, branch work/facts)

The finding "V1 and V2 still maintain separate knowledge stores" (finding 3 of the lifecycle round, left partly done).
The last round said merging needs the engine on every turn; it does not: the store of record is a table both engines
read, and the basic engine reads it without the engine.

| Part | Now |
| --- | --- |
| Store of record | `src/fact-table.ts` `FactTable`: one table of contract Items, each row with `src` (its source) and `engine` (`v1` file facts, `v2` research-engine facts, the engine's own fact kept whole in `v2`, order of learning in `n`). Kept under the namespace of the app's store (sqlite file in Node, localStorage in the browser) in 256 pages per engine, by source: a source is one page. An index with a generation that moves on every write, marked dirty during a write and rebuilt from the pages if a write was cut off. Nothing held in memory but what a call reads. |
| V1 file facts (`store.ts`) | Written to the table (only files new or changed in version, and files gone). What it holds in memory is a view, built again when the table's generation moved. Without a store (plain Node), the view is the session's copy, as before. |
| V2 facts (`v2.ts` snapshot) | `developmental/fact-store.ts` `FactTableStore` wraps the engine's store: `save` writes the snapshot without facts, then the facts to the table (only sources that changed); `load` reads them back in order. MindBot's own engine is made with it; an engine the app made gets it through the new `MindBotV2.useFacts(wrap)` on first use. Archived revisions stay in the snapshot (not facts held now). |
| V1 reads V2 | Stage `learned` (last in `runtime.ts`, loaded only when the table's index has v2 pages): "what is the R of S?" and "what is S's R?" answered from v2 rows, cited to the source. The engine module is not imported (tested with a mock that counts imports). |
| V2 reads V1 | `FactTableStore.load` adds file facts as a view (ids `v1-…`, at most 2,048, MIR's leading `$` written `\$`); `save` never writes them. |
| Migration | `FactTableStore.adopt`: a snapshot that still holds facts has them written to the table once, marker `facts.v2.moved`; idempotent (by fact id); the next save leaves them out of the snapshot. V1 file facts had no old store to move (they were rebuilt from documents in memory each turn). |
| Forget | New store `facts` in `forget.ts` `STORES`, after `engine`: every row of the source from both engines, whether or not the engine could be opened; journalled like the others. `forgetFile` and `forgetFiles` write the table; `sourcesUnder` lists the table's sources (so `forgetFolder` reaches them); stale-on-change retracts through the same steps. |

Nothing writes a fact twice: the snapshot holds none, the file-fact map is a view. Tests: `tests/fact-table.test.ts`
(answered on a plain turn, engine not imported), `tests/fact-table-engines.test.ts` (round trip in order, file facts
seen by the engine and not written back, migration once, forget across both engines, the snapshot and the table).

SDK additions (additive): `MindBotV2.useFacts(wrap)`; `src/fact-table.ts` (`FactTable`, `FactRow`, `fromV2`,
`v1AsV2`); `src/developmental/fact-store.ts` (`FactTableStore`); `Forgotten.facts`; stage id `learned`.

Still not done: knowledge.ts and graph.ts keep their own shapes (`Fact3`, `Graph`), caches built from files, not rows of
the table; scholar's claims (`paragraphs.ts`) are not rows either; stated facts stay in the paged store (one store for
what you said). The engine sees file facts as they were when it was opened. An engine the app made keeps its old
copy of the facts in its own store until its next save. The plain-turn answer reads only "what is the R of S" shapes.

Measured after this round: Ask Academy open 180, sealed 106; Conversation Academy open 52/52, sealed 45/52 (unchanged).

