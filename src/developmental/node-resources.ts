/* Samples this machine for the study budget (resources.ts). Node can't read the battery, so that is left out and the
   host may add it. */
import { availableParallelism, freemem, loadavg } from "node:os";
import { statfsSync } from "node:fs";
import type { ResourceSample } from "./resources.ts";

export function sampleNode(path = "."): ResourceSample {
  const sample: ResourceSample = { freeMemoryMB: Math.floor(freemem() / 1048576) };
  const load = loadavg()[0];
  /* Windows reports 0 for the load average, which says nothing, so leave it out there. */
  if (process.platform !== "win32") sample.cpuLoad = load / Math.max(1, availableParallelism());
  try { const fs = statfsSync(path); sample.freeDiskMB = Math.floor((fs.bavail * fs.bsize) / 1048576); } catch { /* unknown disk */ }
  return sample;
}
