# Performance

Measured with `npm run benchmark` (scripts/benchmark.ts) on 11 December 2026.

## Results

| Job | Full machine (4 cores) | Two cores, 1 GB heap |
| --- | --- | --- |
| Install the 7 foundational packages (365 facts) | 37 ms | 41 ms |
| One query, 95th percentile | 0.14 ms | 0.15 ms |
| One conversation turn, 95th percentile | 0.18 ms | 0.18 ms |
| Learn 108 sentences | 27 ms | 26 ms |
| One sleep pass | 23 ms | 25 ms |
| Read a 290 KB HTML page (10,000 units) | 70 ms | 79 ms |
| Read 50 documents (20,000 sentences) | 50 ms | 60 ms |
| Find rules in 365 facts | 21 ms | 23 ms |
| Heap growth for the whole run | 16 MB | 15 MB |
| Process memory (RSS) | 127 MB | 118 MB |

Machine: Intel Xeon 2.30 GHz, Node 22.23.5. The second column ran under `taskset -c 0,1 node --max-old-space-size=1024`.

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
