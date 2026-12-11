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

## Memory per mode

MindBot runs in one of four modes (`src/modes.ts`; `bot.mode()` says which, with its budget). Each mode has a
budget for MindBot's own added memory, over the app without it:

```
dormant (5 MB) ──turn──▶ normal (30 MB) ──quiet spell──▶ dormant
   └──bot.study() / bot.index(), only when idle──▶ learning (64 MB) / deep study (128 MB, study({ deep: true })) ──done──▶ dormant
```

- **Normal** starts with a turn and ends with the quiet spell (`idle.ts`): general knowledge, word tables, the
  scholar's library and the verified rules are let go.
- **Learning** and **deep study** start only when no turn is running or waiting and the host is not busy (a hook
  that throws counts as busy). A turn that arrives meanwhile waits on the turn line, or makes an index pass step back.
  When the pass ends, everything a quiet spell lets go is let go, and MindBot is dormant again.
- Where the host exposed the garbage collector (Node's `--expose-gc`), leaving a mode also asks it for a
  memory-reducing collection, so V8 gives its grown young generation back. Without it V8 keeps those pages and reuses
  them.
- **Long-term memory on disk.** A Node host can pass `store: sqliteStorage(path)` (`src/node.ts`, `node:sqlite`, a
  path in a directory the app chose; MindBot never picks one). Then what you told it (the paged memory store),
  curriculum progress, index state and the research memory sit in that file, read a page at a time, not in RAM. The
  browser build keeps localStorage; `src/node.ts` is never imported by `src/index.ts`, so `node:sqlite` is not in the
  site bundle.

Measured by `tests/memory-modes.test.ts`, the same way as the side-feature budget (medians of three plain-Node
processes, `RssAnon` over Node alone), 11 December 2026. "Before" is merged main at 8aa9b98.

| Mode (what the process does) | Budget | Before | After |
| --- | --- | --- | --- |
| Dormant: imported, `createMindBot`, no turn yet | 5 MB | 3.4 MB | 3.6 MB |
| Normal: 11 ordinary turns, 5 general questions, one reasoned, one Spanish, one about a file | 30 MB | 34.0 MB (highest 34.6) | 22.8 MB (highest 23.5) |
| Dormant after a quiet spell (0.4 s in the test) | 5 MB | 32.4 MB (heap 7.1) | 12.6 MB (heap 7.1) |
| Learning: `study({ slices: 4 })`, highest during the pass | 64 MB | 44.4 MB | 43.9 MB |
| Learning, after the pass | | 34.4 MB | 23.8 MB (heap 5.6) |
| Deep study: `study({ slices: 16, deep: true })`, highest | 128 MB | 74.2 MB | 77.7 MB |
| Deep study, after the pass | | 65.8 MB | 24.4 MB (heap 6.0) |

The side-feature budget (`tests/memory-budget.test.ts`: 20 ordinary turns, 7 general questions, one reasoned):
answering 34.3 MB before (over its 30 MB limit), 20.8 MB after; heap after a quiet spell 7.1 MB before (over its
5 MB limit), 5.5 MB after.

What the merged stages added, and what was fixed:

- **"hi there" loaded three grammar packs and the grammar engine** (about 5 MB). The language stage read every
  Latin-script message without an English question word as possible Spanish, French or Portuguese. It now loads the
  grammar only when the message has a mark of those languages (¿ ñ é ç …) or a word from their small word lists.
- **The word tables cost about 9 MB**, mostly a Map and a Set of the 30,000-word frequency list (each word its own
  string, and so many long-lived objects at once that V8 doubled its young generation twice). The list now stays one
  string, with a hash table of typed arrays pointing into it (about 0.4 MB). Answers are the same
  (`tests/ask-plain.test.ts`).
- The scholar's library and the verified rules are now let go with the quiet spell too.
- Already gated, and left as they were: the scholar stage reads documents only for a question about a thing in them,
  and the reasoning stage loads general knowledge only for a question its rules can read.

Budgets that do not hold yet, and what they cost:

- **Dormant after use: 12.6 MB, not 5.** About 7 MB is heap: the code and source text of the modules a conversation
  loaded (the chat modules, the grammar engine and all nine packs after a question in another language, the
  paragraph reader after a file question) and the data modules (word tables 0.5 MB, slim index 0.2 MB). An ES module
  cannot be unloaded. The rest is pages V8 and the C allocator keep for reuse. Before any turn, dormant is 3.6 MB.
- **After learning or deep study, about 24 MB stays private** although the heap is back to about 6 MB: V8's
  compiler and parser zones peaked at about 17 MB (`peak_malloced_memory`), and glibc keeps freed memory for reuse
  rather than giving it back. JavaScript cannot ask it to (`malloc_trim` is not exposed). The app's own allocations
  reuse it. The budgets during the passes hold with room.
- **General knowledge** stays an in-memory index (about 2 MB while used, let go when idle). A lookup table on disk
  would save little, for the risk of changing answers.

What would gain most from native code later (from the measurements above):

1. **Study and learning** (`developmental/curriculum.ts`, `v2.ts`, `mentor.ts`): the highest peaks (44 MB, 78 MB in
   deep study) and the memory glibc keeps after them. A native core frees exactly what a pass used.
2. **The grammar engine and its packs** (`grammar-engine.ts`, `grammar-*.ts`): about 3 to 4 MB the first time
   another language is asked, half of it compiled code that stays after use. Splitting `grammar.ts` so only the asked
   pack loads is the next step in TypeScript.
3. **Module code itself**: about 7 MB of heap after a conversation is JavaScript code and its source. One native core
   shared by all six apps would hold it once, outside each app's JavaScript heap.
4. **Word tables and general knowledge** (`plain.ts`, `general.ts`): already compact; a native perfect hash over a
   memory-mapped file would bring them near zero.

## Study in a worker

Study passes (`bot.study()`: curriculum slices, sleep consolidation, rule work, the mentor desk) now run in a Node
worker thread made for the pass and terminated after it (`src/worker.ts`). Every read and write of what MindBot
keeps still goes to the app's store on the main thread, one small synchronous message each (a MessageChannel the
worker waits on with `Atomics.wait`); the worker asks the main thread whether it is still idle, so a turn that
arrives makes the pass step back as before. The reports come back as one small message. The reports are the same as
in-thread (`tests/memory-worker.test.ts` compares them).

It is on by default (`createMindBot({ isolate })`; `false` keeps study in the app's thread; `{ limits }` sets the
worker's Node `ResourceLimits`, default a 2 MB young generation). It is used only where it can be: Node 22.3 or later
(`process.getBuiltinModule`), MindBot built to JavaScript (Node cannot load `src/*.ts` itself), no research engine
and no host teachers (objects with functions cannot cross threads). The browser and desktop builds keep in-thread
study for now: both bundle everything into one `app.js`, and a Web Worker needs its own file in the build. Index
passes (`bot.index()`) stay in-thread: their job reads files through the app's own functions.

Measured by `tests/memory-worker.test.ts` (medians of three plain-Node processes, `RssAnon` over Node alone, 11
December 2026):

| Mode | Before (in-thread) | After (worker) |
| --- | --- | --- |
| Dormant, before any use | 3.6 MB | 3.6 MB (unchanged) |
| Learning (`study({ slices: 4 })`), highest | 43.9 MB | 40 to 53 MB (a second isolate loads the study code again) |
| Learning, after the pass | 23.8 MB (heap 5.6; today 24.7, heap 9.6) | 14.3 MB (heap 5.1, the same as before any use) |
| Deep study (`slices: 16, deep: true`), highest | 77.7 MB | 77 to 94 MB |
| Deep study, after the pass | 24.4 MB (heap 6.0; today 31.7, heap 10.2) | 19.5 MB (heap 5.2) |
| Time, learning / deep pass | 295 / 1727 ms | 420 / 2001 ms |

What terminating the worker gives back, and what it does not:

- **The heap comes back entirely.** After a pass the main heap is where it was before any use (5.1 MB against 4.8).
  In-thread, the code and data of the study modules stay (about 5 MB more heap).
- **Private memory comes back only partly, and varies from run to run (10 to 28 MB after).** The worker's V8 heap
  pages are unmapped with it, but memory it took through `malloc` (the parser's and compilers' zones, which also run
  on Node's shared background threads) lands in glibc arenas that outlive the thread. glibc keeps freed arena memory
  for reuse unless the top of the arena is free; JavaScript cannot call `malloc_trim` or `mallopt`. A 2 MB young
  generation (`resourceLimits`) lowers the pass's highest memory by about a tenth and what stays a little; it makes
  the pass somewhat slower (about 15 percent in deep study). `MALLOC_ARENA_MAX=1` (set by the app at start, never by MindBot) did not help.
- **The cost:** about 0.1 s more for a learning pass and 0.3 s for deep study (a new isolate, and the study code
  loaded again: a sixth to a third more time), and a higher peak during the pass. Both are within the learning budgets, and study runs only when the app is idle.
- **Deterministic return needs a child process.** A process that exits gives back everything. It would need the
  store reads to be asynchronous or copied ahead (a child process cannot wait on shared memory), which is the next
  step.

An answer worker (the heavy stages in a worker terminated after the quiet spell) was considered and not adopted:
a turn calls the app's own functions many times (documents, file readers, host tools), each of which would be a
round trip, the first turn after the quiet spell would pay the worker start and the chat modules again (about
200 ms), and terminating it would give back only part of its private memory, as above.

### What stays after a conversation (heap snapshot, dormant after a quiet spell)

About 7 MB of heap over a fresh Node: 5.8 MB is code (bytecode, scope infos, feedback, 0.55 MB of line-end tables V8
builds for stack traces), 2.8 MB is strings, mostly the source text of the loaded chunks (largest: the word list
0.28 MB, the grammar engine 0.24 MB, the hidden pages 0.19 MB, the slim index 0.08 MB). The data tables are already
packed strings. A minified bundle saves about 0.4 MB of heap and RSS here (fewer lines, so smaller line-end tables
and source); the site and desktop builds are minified already. More forced collections do not flush the bytecode.
This is the code an ES module system keeps once imported, and the next step is a lazier split of the chat modules,
not more data packing.

## A large folder, a governor, and per-MindBot modes

Measured on 11 December 2026, Node 22, shared 4-core cloud machine, with `tests/memory-folder.test.ts` and
`tests/memory-peak.test.ts`. Own memory is private resident memory (RssAnon) over a Node process that never imported
MindBot. "Between questions" is after the turns with garbage collected (as `memory-budget.test.ts` measures);
"highest" is sampled every millisecond by a worker thread, which keeps sampling while a turn runs (the older tests
sample on the main thread, which cannot see inside a turn). Synthetic folders of text files of varied sizes
(`tests/budget/folder-gen.mjs`); questions ask for a fact held by one file, from the first to the last.

| Folder | Before: every file in memory (`docs()`) | After: folder index on disk (`folder`) |
| --- | --- | --- |
| Empty | | +10.4 between / +18.1 highest |
| 200 files | +32.0 between / +77.6 highest | +22.2 / +48.1 (a noisy run; 1,000 files cost less) |
| 1,000 files | +40.2 between / +369.7 highest | +15.6 / +43.7 |

Highest while answering an ordinary conversation (no folder): +21.6 MB. Highest during a study pass (in its worker):
+41.3 MB; deep study +81.6 MB. All within their budgets (30, 64, 128 MB).

What changed:

- **The folder index on disk** (`src/folder-index.ts`). Files go in once (`add`, `addMany`; `remove`, `has`, `list`
  by path); a question loads the word-list pages its words start with, the postings of those words, and the best 18
  files, a long file only in the 8-unit pages that hold its best pieces. The files loaded are searched with the
  index's figures for all its files (`find.ts` `Corpus`), so passages score exactly as among every file
  (`tests/folder-index.test.ts` compares the two). The working set (recent pages, unflushed writes) is capped at
  2 MB. Pages: SQLite (`node.ts` `sqlitePages`, a flush is one transaction), IndexedDB (`idbPages`), or memory.
- **Caches that only save time are bounded by the mode.** The passage cache could grow to 64 MB and meaning numbers
  to 48 MB, more than the whole normal budget; each turn now caps them at 40% and 20% of the normal ceiling. Files the
  folder index loaded are not cached (their pages differ per question). A quiet spell lets them go, with the Intl
  formatters and compiled expressions.
- **A runtime governor** (`modes.ts` `Governor`, `bot.memory()`). After each turn and each study slice it compares
  its estimate (the folder index's working set and the passage caches; with `memory: { heap: true }` also the Node
  heap grown since the MindBot was made) with the mode's ceiling and, over it, sheds the folder index's pages, the
  caches, then general knowledge and word tables. Study does not start (and a pass stops) while over the learning
  ceiling. Off by default, the heap figure: in a host with more than MindBot in it, the heap is not MindBot's alone.
- **Per-MindBot modes.** Mode, quiet spell and study state belong to each `createMindBot`; what modules share is let
  go only when every MindBot is dormant. Turns still run one at a time across all of them.
- **Study when idle** (`autoStudy`, on unless false): after the quiet spell and 5 more minutes, one slice at a time,
  5 s apart, never during a turn, stopping when a slice has nothing to do. One unref'd timer at most.

Not reached: the highest figure while answering from 1,000 files (+43.7 MB) is over the 30 MB normal budget, though
what stays between questions (+15.6 MB) is within it. Most of it is V8's heap growing with a turn's short-lived
garbage and the C allocator keeping what SQLite and the compiler freed; the file text itself is a few hundred KB. A
question about every file (a sum of all invoices) still loads every file for that turn.

## Fitting the folder in the budget

Measured on 11 December 2026 as above (`tests/memory-folder.test.ts`, `tests/memory-folder-fit.test.ts`; MB of own
memory over Node alone, between questions / highest while answering; medians of three runs, on the same machine,
before and after in the same session).

| Folder | Before | After |
| --- | --- | --- |
| Empty | +10.4 / +18.2 | +10.6 / +18.3 |
| 200 files | +20.3 / +46.4 | +12.8 to 13.2 / +35.9 to 36.0 |
| 1,000 files | +19.6 / +49.1 | +13.6 to 14.4 / +35.5 to 37.8 |

The 200-file folder no longer costs more than the 1,000-file one. Answers are the same (every fact found, the search
over the index still scores exactly as over every file, `tests/folder-index.test.ts`).

What a question held, profiled (V8's sampling heap profiler with collected objects kept, `--trace-opt`,
`--trace-zone-stats`): 159 MB allocated over the measured turns at 1,000 files, now 76 MB.

- **Each file loaded for a turn was cut into pieces again on every search of the turn** (a turn searches twice or
  three times). Its pieces are now kept for the turn and let go with it (`find.ts`, `useCorpus`).
- **Reading the words of a text** made a match object per word and ran four or five expressions over each word.
  `terms` now splits the text and checks endings by hand, with the same words out (checked against the old one over
  every text of the repository); `stem` likewise.
- **The repeated-lines check** (footers, `habits.ts`) also worked out every name in every file loaded, for each turn;
  it now works out only the lines it needs (`learnedFrom(docs, { names: false })`).
- **Postings were read with two strings made per posting**; they are now read digit by digit. The best files are
  chosen from each file's best piece instead of sorting every piece (`folder-index.ts` `postingRows`, `bestFiles`).
- **The optimizing compiler's memory.** V8 compiles a hot loop together with the whole function around it: the
  folder index's question (43 ms of compiling) and `retrieve` (32 ms) each took up to 8 MB of compiler memory, which
  the C allocator then keeps. Their hot loops are now functions of their own (`postingRows`, `scoreRows`,
  `bestFiles`, `scoreChunks`); the largest compiler memory at once fell from 12.3 MB to 4.8 MB.

**The quiet-spell check had about 65 KB to spare** (heap after a quiet spell, `memory-budget.test.ts`, limit 6 MB).
What stays is mostly code: 3.2 MB of compiled functions and 2 MB of the modules' own source text, which V8 keeps. A
source file with even one letter past Latin-1 (a curly quote, an ellipsis, a currency sign, a name in its own script)
is kept at two bytes a letter, so a 30 KB module cost 60 KB. Those letters are now written as `\u` escapes in strings
and expressions, and as plain ASCII in comments, in the 23 modules loaded by ordinary turns (code unchanged: each
file's minified output compared before and after). Spare now: about 340 KB. Left as it was: the chat module (one
such letter in a line another change owns), `store.ts` and `knowledge.ts` (another round's), about 120 KB more.

Not reached: 30 MB while answering (now about 36) and 12 MB between questions (now about 13 to 14). With V8 held to
a 1 MB young generation and no optimizing compiler (`--max-semi-space-size=1 --no-opt`, for measuring only) the same
turns peak at +22 MB for 1,000 files and +13 MB for an empty folder. The rest is V8's: its young generation grows to
16 MB while MindBot's modules load (the empty folder grows it too) and a turn's garbage then touches all of it, and
what the optimizing compiler freed stays with the C allocator. Neither is set by MindBot's code; a host can set
them (`--max-semi-space-size`), and in a host that already runs, its young generation is already grown and shared.
`tests/memory-folder-fit.test.ts` holds 40 MB while answering and 16 MB between questions, and the goal stays 30 / 12.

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

## CPU

MindBot runs inside every app, often on modest laptops, so a turn must cost little CPU and a quiet MindBot none.
Measured on 11 December 2026 with `tests/budget/cpu-child.mjs` (a plain Node process importing one esbuild bundle of
`src/index.ts`, split) and `node --cpu-prof`. Figures are CPU time (`process.cpuUsage`, user + system) in ms, not
wall clock; steady figures are over 300 rounds of every kind (5,400 turns). Node 22, shared 4-core cloud machine:
single runs move by about a fifth.

| Turn kind | Before: first / p50 / p95 | After: first / p50 / p95 |
| --- | --- | --- |
| Cold start (import + `createMindBot` + first turn) | 138 | 125 |
| Greeting ("hello") | 21 / 0.66 / 1.9 | 20 / 0.41 / 1.4 |
| Sum ("what is 17 * 23") | 22 / 0.61 / 1.3 | 20 / 0.44 / 1.0 |
| Date ("what day is it today") | 13 / 0.37 / 0.85 | 10 / 0.19 / 0.38 |
| "remember my name is Sam" | 4.7 / 0.50 / 1.2 | 4.1 / 0.26 / 0.9 |
| General question (capital of France) | 48 / 1.26 / 3.8 | 43 / 0.87 / 2.5 |
| Reasoned question (is Ottawa in North America?) | 42 / 1.51 / 3.2 | 41 / 1.13 / 3.6 |
| Spanish question | 25 / 1.52 / 4.4 | 25 / 1.09 / 3.3 |
| Files question (three small notes) | 29 / 1.37 / 3.6 | 27 / 1.02 / 3.2 |
| A 4,000-character message | 20 / 3.85 / 7.6 | 9 / 2.31 / 5.1 |
| One study slice | 142 to 156 | 134 |

Steady turns cost about a third less overall (5,400 turns: 4.3 s of CPU in the profile before, 3.3 s after), and the
cheapest kinds about half. The p95 figures include garbage collection, which lands on whichever turn it falls on.

**While quiet.** No MindBot code runs: after the turns there is no timer or handle left that keeps the process
alive (every timer is a single unref'd `setTimeout`; there is no `setInterval` or polling on the turn path). Over 3 s
of quiet the process used 0.3 ms of CPU. Over 30 s it used about 40 ms, before and after alike: that is V8's memory
reducer collecting the heap once after activity stops (with `--no-memory-reducer` it is 0.6 ms), not MindBot.

What changed:

- **Kept JSON read again only when its text changes.** The conversation thread (up to 300 lines), the cards you
  told it (`voice.ts`) and your writing style were parsed from storage several times a turn. Each now keeps what it
  last read with the text it came from, so reading again is a string comparison. Nothing changes these in place, and
  each is let go on a change of namespace and after a quiet spell.
- **Intl formatters made once.** `toLocaleString` and `toLocaleDateString` build a new Intl formatter on every
  call; dates and counts now go through `src/fmt.ts`, which keeps one per locale and options (at most 64).
- **Regexes compiled once.** The seven time patterns in `scope-time.ts` were compiled on every call (twice a turn);
  they are compiled once, and skipped when the message has no four-digit year. The 18 patterns `entity-talk.ts` built
  each turn go through `src/rx.ts`, a bounded cache for expressions without the g or y flag.
- **Less repeated work per turn.** `intentOf` worked out the heavy words of all 150 examples on every short message;
  now once. The script check walked a message once per script (12 times); now once, and not at all for ASCII.
  Spelling slips are remembered per word (at most 256, let go with the word tables). The vocabulary's words were
  re-added to the keep set every turn; now once per loading. The five modules every turn needs load together.
- **Measured and guarded.** `tests/cpu-budget.test.ts` runs the same child twice and fails if the cold start passes
  1 s of CPU, a first turn of any kind 400 ms, an ordinary steady turn's p95 15 ms (a general, reasoned, Spanish or
  files turn 30 ms, the 4,000-character message 60 ms), if 3 s of quiet costs 50 ms, or if any handle is left alive.

Not made faster: saving the thread still writes the whole thread (about 90 KB at 300 lines) as JSON each turn, about
0.03 ms, because it must survive the app closing and its format is shared with PDFBrick. The first turn of each kind
is mostly loading and compiling its modules (about 100 ms for the first turn, 20 to 50 ms for a first general or
reasoned question), which splitting already keeps to what is used.
