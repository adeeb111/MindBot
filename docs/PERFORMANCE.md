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

## Side-feature budget

Ask is a side feature in every app, so MindBot must cost far less than the app. The budget: at most **30 MB of its
own** while it answers, and about **5 MB once a quiet spell** has let its things go. `tests/memory-budget.test.ts`
checks it on every run.

How it is measured: separate plain Node processes, each importing one esbuild bundle of `src/index.ts` (split, so
what is not used is not loaded), the way an app ships it. The baseline is a Node process that never imported
MindBot. "Its own" is private resident memory (`RssAnon`). Whole RSS also counts pages of Node's binary and ICU data
that a turn first touches: those are shared with every process and an app has touched most of them already. The
figures are medians of three runs after forced garbage collection, on 11 December 2026 (Node 22.23.5, 4 cores).

| Step (added over Node alone) | Before: own / heap / RSS | After: own / heap / RSS |
| --- | --- | --- |
| Import `src/index.ts` only | 3.3 / 0.9 / 3.8 MB | 3.4 / 1.0 / 3.9 MB |
| `createMindBot` + 20 ordinary turns (greetings, sums, dates, "remember my name is…") | 49.8 / 12.1 / 63.2 MB | 21.8 / 6.9 / 33.2 MB |
| + general knowledge (7 questions) and one reasoned question | 52.4 / 13.0 / 66.2 MB | 26.4 / 9.0 / 38.4 MB |
| After a quiet spell (5 minutes by default; 0.4 s in the test) | 53.9 / 13.0 / 67.7 MB (nothing let go) | 24.7 / 5.2 / 36.7 MB |

Time: an ordinary turn takes about 1 ms (the very first, which loads the chat modules, about 130 ms). The first
general-knowledge question now takes about 15 to 30 ms through the whole turn, against about 130 ms when it installed
seven packages into a V2 mind.

What changed:

- **"hi there" built the whole general mind.** The reason stage loaded MindBot's built-in knowledge for every turn
  the old way could not answer, before it looked whether the turn was a question it could reason about. It now asks
  `genericAsks` first. That alone was about 28 MB.
- **A slim index instead of a V2 install.** `src/general-index.json` (88 KB) holds the facts a V2 mind holds once the
  pinned packages are installed, one line each, with the digests they came from. General knowledge reads it and
  builds two small maps that share the same fact objects. It costs about 2 MB of RSS instead of about 23 MB (the V2 engine,
  ten grammar packs, seven package files, and the snapshot copied for the index). It is used only while its digests
  match `education/manifest.json`; otherwise the packages are installed as before. `tests/general-index.test.ts`
  checks that it is what installing the packages gives, fact for fact and report for report. After changing a
  package: `npm run education:manifest`, then `npm run education:general-index`.
- **Let go after a quiet spell.** `src/idle.ts`: after 5 minutes with no turn (`createMindBot({ idleMs })`, 0 keeps
  everything), general knowledge and the word tables are dropped and built again on the next turn. The timer is
  unref'd, so it never keeps a process alive.

What stays after a quiet spell (about 5 MB of heap): the code of the modules a turn loaded, and the two data modules
(word tables and the slim index), which a module system keeps once imported. Private memory stays higher than the
heap (about 9 MB after V8 shrinks its young generation, some 10 s later; about 25 MB right after) because V8 and the
C allocator keep pages they have freed for reuse. The app reuses those pages; they are not returned to the system
at once.

Not in this budget: the research engine (`createMindBot({ research })`), Scholar, the compiler and the HTML readers.
They are opt-in and load only when used. `npm run benchmark` above runs all of them in one process, which is why it
shows 180 MB.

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
