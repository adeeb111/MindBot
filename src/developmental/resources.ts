/* Resource budgets for background study. The host samples the device; this decides whether study may run now.
   Study waits rather than slowing the person down: low battery, little free memory or disk, a busy CPU or an app in
   use each stop it, and the reason is reported. */

export type ResourceSample = {
  /** 0..1 and whether the device is charging. Absent on devices without a battery or where it can't be read. */
  battery?: { level: number; charging: boolean };
  freeMemoryMB?: number;
  freeDiskMB?: number;
  /** Load per core, 0..1 and above. */
  cpuLoad?: number;
  foregroundBusy?: boolean;
};
export type ResourcePolicy = { minBattery: number; minFreeMemoryMB: number; minFreeDiskMB: number; maxCpuLoad: number };
export type ResourceDecision = { ok: true } | { ok: false; reason: "battery" | "memory" | "disk" | "cpu" | "foreground" | "invalid" };

/** Sized for a 4 GB dual-core laptop. */
export const DEFAULT_POLICY: ResourcePolicy = { minBattery: 0.3, minFreeMemoryMB: 512, minFreeDiskMB: 256, maxCpuLoad: 0.6 };

const finite = (n: unknown) => n === undefined || (typeof n === "number" && Number.isFinite(n) && n >= 0);

export function mayStudy(sample: ResourceSample, policy: ResourcePolicy = DEFAULT_POLICY): ResourceDecision {
  if (!sample || ![sample.freeMemoryMB, sample.freeDiskMB, sample.cpuLoad, sample.battery?.level].every(finite)) return { ok: false, reason: "invalid" };
  if (sample.foregroundBusy) return { ok: false, reason: "foreground" };
  if (sample.battery && !sample.battery.charging && sample.battery.level < policy.minBattery) return { ok: false, reason: "battery" };
  if (sample.freeMemoryMB !== undefined && sample.freeMemoryMB < policy.minFreeMemoryMB) return { ok: false, reason: "memory" };
  if (sample.freeDiskMB !== undefined && sample.freeDiskMB < policy.minFreeDiskMB) return { ok: false, reason: "disk" };
  if (sample.cpuLoad !== undefined && sample.cpuLoad > policy.maxCpuLoad) return { ok: false, reason: "cpu" };
  return { ok: true };
}

/** Topics ranked for study: open questions first, then what the person asked about recently, then the rest. */
export function priorities(input: { gaps: Record<string, number>; recent: string[]; topics: string[] }): Record<string, number> {
  const out: Record<string, number> = {};
  for (const t of input.topics) out[t] = 0;
  for (const [t, n] of Object.entries(input.gaps)) out[t] = (out[t] ?? 0) + Math.min(n, 20) * 10;
  input.recent.slice(-20).forEach((t, i) => { out[t] = (out[t] ?? 0) + 1 + i; });
  return out;
}
