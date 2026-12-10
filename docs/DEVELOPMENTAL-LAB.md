# Developmental intelligence laboratory

Goal: acquire reusable language and reasoning abilities from experience without mandatory LLMs. Keep the existing production engine separate.

## Experiment 1
Explicitly labelled subject/relation/object examples induce slot constructions. Three distinct pairs permit a candidate to interpret single-token slots. This is a heuristic eligibility threshold, not evidence of accuracy. Conflicting interpretations abstain; negative feedback quarantines matching constructions. Memory is instance-local, bounded and volatile. No host access, file scanning, automatic learning or production integration. English-oriented punctuation and negation filters are incomplete; do not use results as verified facts.

## Research sequence
1. Construction induction: measure held-out transfer and false acceptance, including negation, modality, tense, entity identity and compound clauses.
2. Concept formation: typed associations with provenance and reversible updates; never conflate similarity with identity.
3. Dialogue policy: incremental prediction of conversational acts from context and explicit feedback, not token generation.
4. Curiosity: ask only useful, consent-respecting questions; learn from answers with scoped authority.
5. Reflection: classify failures, propose candidate changes, evaluate on independent data and rollback regressions.
6. Composition: generate from verified meaning plans using validated constructions; preserve semantic roles and uncertainty.
7. Persistent learning: transactional versioned state, deletion, budgets and isolated namespaces before host integration.

## Qualification
Compare frozen and learning instances with equal initial state, held-out independently authored examples, precision/recall/abstention, correction transfer, retention and CPU/RAM measurements. Tests in this branch are developer smoke tests, not sealed qualification. Do not promote learned constructions solely because of frequency or test success. Keep security, permissions and verifier outside the learning layer. No automatic source modification. No PES score increase without independent evidence.
