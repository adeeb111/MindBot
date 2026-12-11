# Performance

Measured with `npm run benchmark` (scripts/benchmark.ts) on 11 December 2026, after the review fixes and education
release 1.1.1. The run was held to 2 cores and 4 GB of memory by a Linux cgroup, to imitate a small laptop.

## Results

| Job | 2 cores, 4 GB limit |
| --- | --- |
| Install all 8 packages (2,266 facts, 384 English lessons) | 437 ms |
| Install foundations-english alone (384 lessons) | 79 ms |
| One query, 95th percentile | 0.002 ms |
| One conversation turn, 95th percentile | 0.012 ms |
| Ask general knowledge, first question (loads and installs 7 fact packages) | 78 ms |
| Ask general knowledge, 95th percentile after that | 0.06 ms |
| Learn 108 sentences | 53 ms |
| One sleep pass | 115 ms |
| Read a 290 KB HTML page (10,000 units) | 74 ms |
| Read 50 documents (20,000 sentences) | 47 ms |
| Find rules in 2,266 facts (44 rules) | 80 ms |
| Grammar packs: generate one clause, 95th percentile over 10 packs | 0.02 ms |
| Grammar packs: readClause, 95th percentile over 10 packs | 0.15 ms |
| Heap growth for the whole run | 49 MB |
| Process memory (RSS) | 180 MB |
| Highest memory use the cgroup saw | 147 MB |

Machine: Intel Xeon 2.30 GHz, Node 22.23.5. Other jobs shared the machine, so single numbers can move by a third
between runs.

Queries got about 500 times faster in the review: query and assess now share one fact index, rebuilt only when
memory changes. Finding rules used to return 0 rules because the first search used up the whole work budget; it now
returns 44. Many of those rules are weak, because the packages hold almost no negative facts to count against them.

**Grammar packs.** For each of the 10 packs the benchmark builds 24 clause shapes (polarity, tense, act and
modality) from words in the pack's own tests, generates each, and reads it back with `readClause`. All 24 read
back with the same polarity and act. Arabic and Chinese refuse 8 shapes each: possible in the past or the future,
which their packs do not make.

**Ask general knowledge.** The first question costs about 80 ms here (a cold plain-Node start adds about 125 ms to
compile the TypeScript) and about 5 MB. After that an answer takes well under a millisecond. Messages are read only
up to 4,000 characters, so a very long message cannot hold up a turn.

## What this does and doesn't show

- It imitates a small laptop by limiting cores and memory. It is not a run on a real 4 GB dual-core machine, which is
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
