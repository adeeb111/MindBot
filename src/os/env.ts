/* The machine MindBot is running on, as far as it can tell: the operating system, CPUs, memory in all and free, this
   app's own memory, the battery, and (when the app can see them) the busiest processes. The host can give it all
   (Host.environment, e.g. the desktop app asking the OS); without it, what a browser or Node lets a page see.
   What it is for: MindBot is a side feature in someone else's app, so it holds back when the machine is short
   (pressure() below: the memory governor sheds and background study waits), and it can answer "how much memory do I
   have?" and "what is using my memory?" from facts, not guesses. */
import type { Host } from '../host';

export interface Machine {
  os?: string; version?: string; arch?: string; cpus?: number; cpuModel?: string;
  /** bytes */
  memTotal?: number; memFree?: number;
  /** this app's own memory, bytes */
  selfMem?: number;
  /** seconds since the machine started */
  uptime?: number;
  battery?: { level: number; charging: boolean };
  processes?: { name: string; pid: number; mem?: number; cpu?: number }[];
  disks?: { path: string; total: number; free: number }[];
  /** where the figures came from */
  from: 'host' | 'browser' | 'node';
  /** browser figures are rough: deviceMemory is rounded to a power of two and capped at 8 GB */
  rough?: boolean;
}

type Nav = { userAgent?: string; platform?: string; hardwareConcurrency?: number; deviceMemory?: number; userAgentData?: { platform?: string }; getBattery?: () => Promise<{ level: number; charging: boolean }> };
type Proc = { platform?: string; arch?: string; memoryUsage?: () => { rss: number }; getBuiltinModule?: (m: string) => unknown };

/** What a browser lets a page see. */
async function fromBrowser(): Promise<Machine | null> {
  const nav = (globalThis as { navigator?: Nav }).navigator;
  if (!nav || (globalThis as { process?: Proc }).process?.platform) return null;
  const ua = nav.userAgent ?? '', p = nav.userAgentData?.platform ?? nav.platform ?? '';
  const os = /win/i.test(p) || /Windows/.test(ua) ? 'Windows' : /android/i.test(ua) ? 'Android' : /iphone|ipad|ios/i.test(ua) ? 'iOS' : /mac/i.test(p) ? 'macOS' : /cros/i.test(ua) ? 'ChromeOS' : /linux/i.test(p) || /Linux/.test(ua) ? 'Linux' : undefined;
  const m: Machine = { from: 'browser', rough: true, os, cpus: nav.hardwareConcurrency };
  if (nav.deviceMemory) m.memTotal = nav.deviceMemory * 2 ** 30;
  const pm = (globalThis as { performance?: { memory?: { usedJSHeapSize: number } } }).performance?.memory;
  if (pm) m.selfMem = pm.usedJSHeapSize;
  try { const b = await nav.getBattery?.(); if (b) m.battery = { level: b.level, charging: b.charging }; } catch { /* not offered */ }
  return m;
}
/** What Node knows (a desktop or server host that runs MindBot in Node). */
function fromNode(): Machine | null {
  const proc = (globalThis as { process?: Proc }).process;
  if (!proc?.platform) return null;
  const os = proc.getBuiltinModule?.('os') as undefined | { totalmem(): number; freemem(): number; cpus(): { model: string }[]; release(): string; uptime(): number; availableParallelism?: () => number };
  const name = proc.platform === 'win32' ? 'Windows' : proc.platform === 'darwin' ? 'macOS' : proc.platform === 'linux' ? 'Linux' : proc.platform;
  const m: Machine = { from: 'node', os: name, arch: proc.arch, selfMem: proc.memoryUsage?.().rss };
  if (os) {
    try { m.memTotal = os.totalmem(); m.memFree = os.freemem(); m.version = os.release(); m.uptime = os.uptime(); const c = os.cpus(); m.cpus = os.availableParallelism?.() ?? c.length; m.cpuModel = c[0]?.model?.trim(); } catch { /* what it could */ }
    /* Linux counts page cache as used: "available" in /proc/meminfo is what programs can really get */
    if (proc.platform === 'linux') {
      try { const fs = proc.getBuiltinModule?.('fs') as { readFileSync(p: string, e: string): string } | undefined; const mi = fs?.readFileSync('/proc/meminfo', 'utf8') ?? ''; const a = /MemAvailable:\s+(\d+)/.exec(mi); if (a) m.memFree = Number(a[1]) * 1024; } catch { /* not readable */ }
    }
  }
  return m;
}

let cached: { at: number; m: Machine } | undefined;
/** The machine now (kept for 30 seconds: asking the OS is not free). */
export async function machine(host?: Host): Promise<Machine | null> {
  if (cached && Date.now() - cached.at < 30_000) return cached.m;
  let m: Machine | null = null;
  try { const h = await host?.environment?.(); if (h) m = { ...h, from: 'host' }; } catch { /* the app could not say */ }
  m ??= fromNode() ?? await fromBrowser();
  if (m) cached = { at: Date.now(), m };
  return m;
}
/** The last machine seen, without asking again (null when never asked). */
export const lastMachine = () => cached?.m ?? null;
export const forgetMachine = () => { cached = undefined; };

export { pressure } from './pressure';
import { pressure } from './pressure';

const gb = (b: number) => (b >= 2 ** 30 ? `${(b / 2 ** 30).toFixed(b >= 10 * 2 ** 30 ? 0 : 1)} GB` : `${Math.round(b / 2 ** 20)} MB`);
const dur = (s: number) => { const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600); return d ? `${d} day${d > 1 ? 's' : ''} ${h} hour${h === 1 ? '' : 's'}` : `${h} hour${h === 1 ? '' : 's'} ${Math.floor((s % 3600) / 60)} minutes`; };

/** A question about this machine, answered from what can be seen; null when it isn't one. */
export async function askMachine(text: string, host?: Host): Promise<{ text: string; note: string } | null> {
  const low = text.toLowerCase();
  const self = /\b(you|your|yourself|mindbot|this app|ask)\b.*\b(using|use|take|taking|consum)|how much (memory|ram) (are|do) you\b/.test(low);
  const mem = /\b(memory|ram)\b/.test(low), what = /\bwhat('?s| is)? (is )?(using|eating|taking|hogging)|\b(using|eating|hogging) (all |the most |most )?(my |the )?(memory|ram|cpu)\b/.test(low);
  const asksMine = /\b(my|this|the) (pc|computer|laptop|machine|device|system|mac)\b|\bdo i have\b|\bam i (on|running|using)\b|\bi'?m (on|running)\b/.test(low);
  const osQ = /\bwhat (os|operating system|version of windows|windows version|platform)\b|\bwhich (os|operating system)\b/.test(low) && asksMine || /\bwhat (os|operating system) am i\b/.test(low);
  const cores = /\bhow many (cores|cpus|processors|threads)\b/.test(low) && (asksMine || /\b(i|this)\b/.test(low));
  const howMuch = mem && /\bhow much\b|\bfree\b|\blow on\b|\bavailable\b|\benough\b/.test(low) && (asksMine || /\b(i|we)\b/.test(low));
  const up = /\b(uptime|how long has (my|this|the) (pc|computer|machine|laptop) been (on|up|running))\b/.test(low);
  const batt = /\bbattery\b/.test(low) && /\b(my|level|how much|percent|charg)\b/.test(low);
  if (!self && !what && !osQ && !cores && !howMuch && !up && !batt) return null;
  const m = await machine(host);
  if (!m) return { text: 'I can\'t see this machine from here: the app hasn\'t shared it.', note: 'Asked about this machine; nothing could be read.' };
  const src = m.from === 'host' ? 'as the app reports it' : m.from === 'node' ? 'as the operating system reports it' : 'as far as a web page can see (browsers round these figures)';
  const out: string[] = [];
  if (self) {
    out.push(m.selfMem ? `This app is using about ${gb(m.selfMem)}${m.from === 'browser' ? ' of JavaScript memory' : ''}. MindBot lets go of what it built to answer after a few quiet minutes, and sooner when the machine is short of memory.` : 'I can\'t see my own memory use here.');
  }
  if (what) {
    if (m.processes?.length) {
      const top = [...m.processes].filter(p => p.mem).sort((a, b) => b.mem! - a.mem!).slice(0, 5);
      out.push(`Using the most memory now:\n${top.map(p => `- ${p.name} (PID ${p.pid}): ${gb(p.mem!)}`).join('\n')}`);
    } else out.push(`I can't see other programs from inside ${m.from === 'browser' ? 'a browser' : 'this app'}. On ${m.os === 'Linux' ? 'Linux, run: ps aux --sort=-%mem | head' : m.os === 'macOS' ? 'a Mac, open Activity Monitor > Memory' : 'Windows, open Task Manager (Ctrl+Shift+Esc) > Processes > Memory, or run: tasklist /fo table'} and paste the result here, and I'll read it.`);
  }
  if (howMuch || (what && !m.processes?.length) || (mem && !self)) {
    if (m.memTotal) out.push(`Memory: ${m.memFree !== undefined ? `${gb(m.memFree)} free of ${gb(m.memTotal)} (${Math.round(100 * m.memFree / m.memTotal)}%)` : `${m.rough ? 'at least ' : ''}${gb(m.memTotal)}`}, ${src}.${pressure(m) !== 'ok' && m.memFree !== undefined ? ' That is low: close what you are not using.' : ''}`);
  }
  if (osQ) out.push(`${m.os ?? 'An operating system I can\'t name'}${m.version ? ` (version ${m.version})` : ''}${m.arch ? `, ${m.arch}` : ''}, ${src}.`);
  if (cores) out.push(m.cpus ? `${m.cpus} logical processors${m.cpuModel ? ` (${m.cpuModel})` : ''}.` : 'I can\'t see the processor here.');
  if (up) out.push(m.uptime ? `This machine has been up ${dur(m.uptime)}.` : 'I can\'t see how long this machine has been up.');
  if (batt) out.push(m.battery ? `Battery: ${Math.round(m.battery.level * 100)}%, ${m.battery.charging ? 'charging' : 'not charging'}.` : 'I can\'t see a battery from here.');
  if (!out.length) return null;
  return { text: [...new Set(out)].join('\n\n'), note: `Answered from this machine's own figures (${m.from}).` };
}
