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
