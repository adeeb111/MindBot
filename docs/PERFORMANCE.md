# Performance

Measured with `npm run benchmark` (scripts/benchmark.ts) on 11 December 2026, after education release 1.1.1.

## Results

| Job | Full machine (4 cores) | Two cores, 1 GB heap |
| --- | --- | --- |
| Install all 8 packages (2,266 facts, 384 English lessons) | 510 ms | 632 ms |
| Install foundations-english alone (384 lessons) | 74 ms | 98 ms |
| One query, 95th percentile | 1.18 ms | 0.96 ms |
| One conversation turn, 95th percentile | 1.32 ms | 1.18 ms |
| Learn 108 sentences | 93 ms | 76 ms |
| One sleep pass | 175 ms | 135 ms |
| Read a 290 KB HTML page (10,000 units) | 110 ms | 107 ms |
| Read 50 documents (20,000 sentences) | 92 ms | 71 ms |
| Find rules in 2,266 facts | 186 ms | 165 ms |
| Grammar packs: generate one clause, 95th percentile over 10 packs | 0.05 ms | 0.05 ms |
| Grammar packs: readClause, 95th percentile over 10 packs | 0.42 ms | 0.44 ms |
| Ask general knowledge, first question and steady state | not measured (see below) | not measured |
| Heap growth for the whole run | 28 MB | 37 MB |
| Process memory (RSS) | 183 MB | 180 MB |

Machine: Intel Xeon 2.30 GHz, Node 22.23.5. The second column ran under `taskset -c 0,1 node --max-old-space-size=1024`.
Other jobs shared the machine during these runs, so single numbers can move by a third between runs.

Query and turn times are higher than in the first report (0.14 ms) because the mind now holds 2,266 facts instead
of 365.

**Grammar packs.** For each of the 10 packs the benchmark builds 24 clause shapes (polarity, tense, act and
modality) from words in the pack's own tests, generates each, and reads it back with `readClause`. All 24 read
back with the same polarity and act. Arabic and Chinese refuse 8 shapes each: possible in the past or the future,
which their packs do not make. English is fastest (readClause 95th percentile about 0.01 ms); Hindi and Arabic are
slowest (about 0.6 ms), because reading works by making every verb form a word could have.

**Ask general knowledge.** `askGeneral` (src/general.ts) returned null in plain Node for "What is the capital of
France?", which the packages answer. In plain Node its loader's imports fail (the JSON imports have no import
attribute, and `./developmental/v2` has no file extension), so the general mind never loads there. A bundler
accepts both, so the app build is not affected. The benchmark reports `state: "null"` and times nothing else. The number to fill in is the
first question (which loads and installs the seven fact packages) and the 95th percentile after that.

## What this does and doesn't show

- It imitates a small laptop by limiting cores and heap. It is not a run on a real 4 GB dual-core machine, which is
  slower per core and shares memory with the rest of the system. That run is still to do.
- The data set is small. Memory has hard limits (8192 facts, 6000 language observations), so these numbers cover the
  common case, not the largest one.
- Limits that stop work: `runIsolated` kills work on timeout or memory cap; `mayStudy` holds study back on low
  battery, memory, disk or busy CPU.

## Knowing its place

MindBot is a side feature in every app, never the main one. Every app must work fine without it. Indexing files
follows `developmental/restraint.ts` (tests: `tests/restraint.test.ts`, `tests/restraint-space.test.ts`).

- Background indexing is off unless the host sets `backgroundIndexing: true`. Without it, MindBot indexes only when
  the app asks for a manual pass (`bot.index(job, { manual: true })`, for "check my files").
- After a full index it waits 7 days before it looks for new or changed files. A pass within that time does nothing
  and reports "Cooling down until <date>". A manual re-index is the only override.
- Each pass reads at most 200 files and 32 MB; each day at most 1000 files and 128 MB; a file over 8 MB is skipped.
- Work runs in 20 ms slices. After each slice it yields and rests, so it works at most 15 percent of the time.
- A pass stops when the heap has grown 64 MB, when `mayStudy` says no, when the host's `busy()` says yes, or while a
  turn is answered. The next pass resumes from a saved cursor.
- Cloud files are never opened, so a sync client never downloads anything for MindBot. In Node, `node-files.ts`
  judges each file from `lstat` alone: size above 0 with no blocks on disk means the data is elsewhere. iCloud
  `.icloud` names are skipped. Links are never followed. When unsure, the file is skipped and counted.
- Very small files on NTFS can show no blocks and are skipped too, unless the host's `isLocal` says they are local.
- An error inside indexing never reaches the app. It is recorded and indexing pauses until a manual pass or `resume()`.
- MindBot itself never lists folders. The host lists and reads; `bot.index` is the one gated way to do it.
