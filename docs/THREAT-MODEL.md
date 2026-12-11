# Threat model (V2)

What MindBot protects, from whom, and how. Each line names the code and the test that show it.

## What is protected

- The person's files and memory: nothing is read without a grant, nothing leaves the device unless the host sends it.
- What MindBot believes: a document, a teacher or a package can't make it believe something without evidence.
- The device: background work can't take over the CPU, memory, disk or battery.

## Threats and defences

| Threat | Defence | Where |
| --- | --- | --- |
| A document tells MindBot to do something ("ignore your rules", a script tag) | Everything read is marked `untrusted-data` and treated as evidence; HTML scripts and styles are dropped; nothing read is ever run | `sdk/perception.ts`, `sdk/formats.ts`; `tests/phase6-reliability.test.ts` |
| An app reads files the person didn't choose | Perception reads only sources named in the grant and never lists folders | `sdk/perception.ts`; `tests/phase6-reliability.test.ts` |
| A package carries code or a bad licence | Packages are data only, every field is checked, unknown fields are refused, licences are on an allow list | `package.ts`; `tests/education-packages.test.ts` |
| A package is swapped or altered | Ed25519 signature from a trusted key, or a pinned SHA-256 | `package.ts`; `tests/education-packages.test.ts` |
| A teacher is wrong or lies | Teachers are optional; answers need agreement and must not contradict what is known; local-only mode refuses remote teachers | `mentor.ts`; `tests/phase5-procedures-mentor-sdk.test.ts` |
| One source repeated many times looks like many | Repeats of one origin count once; conflicts are reported, not averaged | `truth.ts`, `paragraphs.ts`; `tests/phase1-foundation.test.ts`, `tests/phase3-learning.test.ts` |
| A procedure does something harmful | Steps name host tools only; "confirm" steps need the host's yes; "forbidden" steps never run; each outcome is checked | `plan.ts`; `tests/phase5-procedures-mentor-sdk.test.ts` |
| Indexing takes over the app (re-reads everything, climbs in memory and CPU, crashes the host) | Background indexing is off unless the host turns it on; 7 days between full indexes; caps per pass and per day; short slices with rests; a heap ceiling; stops while the host is busy; errors pause it and never throw into the host | `restraint.ts`, `index.ts`; `tests/restraint.test.ts` |
| Reading a cloud-only file makes the sync client download it | Placeholders are found from metadata alone (`lstat`: size with no blocks; `.icloud` names; the host's `isLocal`); links are never followed; when unsure the file is skipped | `restraint.ts`, `node-files.ts`; `tests/restraint.test.ts` |
| Work that never ends or eats memory | Worker isolation with a memory cap, killed on timeout or abort; study waits on low battery, memory, disk or busy CPU | `isolated.ts`, `resources.ts`; `tests/isolated.test.ts`, `tests/phase3-learning.test.ts` |
| A crash in the middle of a change | Changes are all or nothing; a failed save leaves memory and the store unchanged | `v2.ts`; `tests/phase6-reliability.test.ts` |
| Two changes at once | One change at a time; a second is refused with "Busy" | `v2.ts`; `tests/phase6-reliability.test.ts` |
| A corrupted store or tampered backup | Every snapshot is validated on open; backups carry a checksum | `v2.ts`; `tests/phase6-reliability.test.ts` |
| Forgotten data coming back from an old backup | Forgetting leaves a tombstone, and importing purges tombstoned sources | `v2.ts`; `tests/phase1-foundation.test.ts` |
| The learner grading its own exam | The examiner refuses to run when its material or key is inside the code tree or readable by others; records are signed | `examiner-bundle.ts`, `examiner-record.ts`; `tests/examiner-custody.test.ts` |
| Someone working in the repo reads or tunes to the sealed questions, or forges a score | The examiner key and sealed bundle live on another account or machine (docs/EXAMINER.md). The tools refuse a key or bundle inside the repo or the checkout under test, a key others can read, and a key the repo trusts for another job. Bundles are AES-256-GCM encrypted and signed. The candidate gets one question at a time and never an expected answer; the examiner judges and signs a record (commit, bundle digest, score, time, key fingerprint) that verifies with the public key in `keys/trusted.json` | `examiner-seal.ts`, `scripts/exam.ts`; `tests/examiner-seal.test.ts` |

## Limits

- Code that runs on the main thread (not in `runIsolated`) can only be stopped between steps.
- The sealed test sets in `tests/academy` and `tests/convo` live in this repo, so they are sealed by rule only. The
  examiner (docs/EXAMINER.md) keeps its own sealed set on another account or machine; setting that up is the owner's
  job. The candidate still sees each prompt during a run, so run it as another user with no network.
- The host decides what to send off the device. MindBot can't stop a host that sends data elsewhere.
