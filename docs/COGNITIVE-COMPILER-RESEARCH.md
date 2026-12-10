# Cognitive Compiler research roadmap

Companion to PERSISTENT-DEVELOPMENTAL-INTELLIGENCE.md and RESEARCH-GATES.md. Research proposal, not implemented capability. Existing gates remain binding.

## Objective
Convert optional teacher instruction and independently acquired experience into bounded, reusable, locally executable knowledge and skills. No mandatory LLM, MCP, network or GPU. Independent learning must continue after teacher removal. Never confuse cached answers with acquired competence.

## Architecture
Authorized documents, observations, corrections and optional Mentor output enter a common candidate pipeline:
1. Interpret into typed semantic representations with source spans, scope, modality, time and uncertainty.
2. Extract concepts, contrastive examples, grammar constructions, conditional rules and procedures.
3. Compile to a versioned declarative IR: typed variables, preconditions, conclusions, exceptions, evidence, dependencies and bounded execution cost.
4. Validate syntax, types, permissions, contradictions and resource limits. No arbitrary generated code, shell, network or filesystem access.
5. Challenge with counterexamples and independent held-out tasks; reject unsupported generalizations.
6. Independent examiner qualifies scoped capabilities; founder authorizes activation.
7. Persist atomically in local knowledge store; retain provenance, versions, rollback and dependency invalidation.
8. Execute without teacher; record failures for further independent study.

Candidate and qualified stores must be separate. Teacher responses are untrusted. A teacher cannot authorize its own output, modify the examiner or expand permissions. Disabling the teacher fences in-flight requests and leaves consolidated learning intact. Explicit forgetting revokes dependent claims and rules. Topogram local-only policy remains binding.

## Research leads (verify papers, repositories, licenses and results before reuse)
- LLM4Teach: https://github.com/ZJLAB-AMMI/LLM4Teach — teacher/student transition and learning from environmental feedback.
- LILO: https://github.com/gabegrand/lilo — symbolic program abstraction and reusable skill libraries.
- NesyCD: https://github.com/Xnhyacinth/NesyCD — symbolic knowledge distillation; investigate which capabilities still require a model.
- Soar: https://github.com/SoarGroup/Soar — cognitive architecture and procedural learning.
- Voyager: https://github.com/MineDojo/Voyager — experience-driven skill libraries; do not adopt unrestricted generated-code execution.
- BabyAI: https://github.com/incrementaliser/BabyAI — controlled developmental curricula and generalization.
- Further literature leads: Neuro-Symbolic Skill Induction, FlashScript, SKILL-KD. Bibliographic identities and claims require independent verification before adoption.

Study algorithms and reproduce small experiments before importing dependencies. These are research leads, not verified novelty claims or approved dependencies.

## Milestones
C0: complete R0/R1 typed semantics, identity, provenance and durable transactions.
C1: define strict declarative rule IR and bounded deterministic interpreter; unknown is not false; no implicit closed-world assumptions.
C2: implement compiler for controlled examples and optional structured teacher proposals; retain unsupported input as unresolved, never silently broaden meaning.
C3: implement independent R2 examiner with separate credentials, sealed corpus and immutable artifact digests.
C4: implement provider-neutral Mentor with fake-provider tests, opt-in local adapters, explicit remote authorization and optional scoped MCP Bridge.
C5: qualify rule transfer, then procedural abstraction, contrastive concept induction and grammar acquisition separately. No claim of unrestricted natural language.
C6: test offline restart, provider removal, continued independent learning, source revision/deletion, crash recovery, conflicts, adversarial teacher outputs and resource bounds.
C7: one isolated application pilot before portfolio deployment.

## Worked candidate
IF BGP session is down AND peer IP reachability is confirmed failed, THEN recommend investigating IP connectivity first. This is a diagnostic recommendation, not proof of root cause. Unknown reachability must not satisfy the condition. Test reachable peers, missing measurements, stale observations, contradictory sources and alternate causes. No automatic network changes.

## Qualification
Compare frozen, retrieval-only, facts-only, independent learner and teacher-assisted learner with equal declared resources. Separate open-book and closed-book tasks. Freeze implementation before independent exam authoring. Test novel entities, paraphrases, unseen combinations, counterexamples and corrections. Disconnect all teacher/network access during final transfer tests; restart and retest; then measure additional learning without teacher. Report accuracy, coverage, abstention, false acceptance, retention, transfer, sample efficiency, external calls, latency, memory and regression by slice with sample sizes and uncertainty. Pre-register thresholds; no promotion based on smoke tests or teacher grading alone. Measure assistance reduction only at matched quality and task difficulty.

## Status
No compiler, durable store, provider adapters, MCP or sealed examiner is delivered by this document. Existing StudyPipeline is restricted and in-memory. General-purpose expert-level independent intelligence remains unproven. No production integration or automatic promotion authorized.
