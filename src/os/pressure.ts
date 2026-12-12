/* How short the machine is, checked after every turn (index.ts frugal), so it is kept small: what the host reports
   when it can (asked at most every 30 seconds), else Node's own figure for the memory this process can still get,
   else the browser's heap limit. os/env.ts has the rest of what is known about the machine. */
import type { Host } from '../host';

export type Pressure = 'ok' | 'tight' | 'critical';
const MB = 2 ** 20;
/** Critical below 5% free or 300 MB, tight below 12% or 1 GB; a battery under 15% that is not charging is tight. */
export function pressure(m: { memTotal?: number; memFree?: number; battery?: { level: number; charging: boolean } } | null): Pressure {
  if (!m) return 'ok';
  if (m.memFree !== undefined) {
    const f = m.memTotal ? m.memFree / m.memTotal : 1;
    if (f < 0.05 || m.memFree < 300 * MB) return 'critical';
    if (f < 0.12 || m.memFree < 1024 * MB) return 'tight';
  }
  if (m.battery && !m.battery.charging && m.battery.level < 0.15) return 'tight';
  return 'ok';
}
let asked: { at: number; p: Pressure } | undefined;
/** The pressure now, as cheaply as it can be known. */
export async function pressureNow(host: Host): Promise<Pressure> {
  if (asked && Date.now() - asked.at < 30_000) return asked.p;
  let p: Pressure = 'ok';
  try {
    const proc = (globalThis as { process?: { availableMemory?: () => number } }).process;
    const pm = (globalThis as { performance?: { memory?: { usedJSHeapSize: number; jsHeapSizeLimit: number } } }).performance?.memory;
    if (host.environment) p = pressure(await host.environment() ?? null);
    else if (proc?.availableMemory) p = pressure({ memFree: proc.availableMemory() });
    else if (pm?.jsHeapSizeLimit) p = pm.usedJSHeapSize / pm.jsHeapSizeLimit > 0.9 ? 'tight' : 'ok';
  } catch { p = 'ok'; }
  asked = { at: Date.now(), p };
  return p;
}
export const forgetPressure = () => { asked = undefined; };
