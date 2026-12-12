/* Reading what is pasted from a Windows or Linux computer: which command printed it, what it says, and what stands
   out (the process using the most memory, a look-alike of a system process, a gateway outside its subnet, a port open
   to everyone, a disk nearly full, a service that failed). What was read is kept for this conversation, so a question
   about it afterwards ("which one uses the most memory?", "what is PID 4120?", "is it safe to end it?") is answered
   from it (os/ask.ts).
   Every pattern here reads one line at a time and is anchored, so a long paste costs time in proportion to its
   length. */
import { WIN_PROCS, WIN_FAMILIES, LOOKALIKES, WIN_SERVICES } from './windows';
import { LINUX_PROCS } from './linux';
import { PORTS, EVENTS, BUGCHECK, HEX } from './codes';
import { parseNet, maskLen, v4, v4Text, gatewayCheck, type Route } from '../net/ip';
import { session } from '../space';

export interface Proc { name: string; pid: number; mem?: number; cpu?: number; user?: string; state?: string; cmd?: string; ppid?: number }
export interface Conn { proto: string; local: string; remote: string; state: string; pid?: number; prog?: string }
export interface Iface { name: string; addrs: string[]; mask?: string; gw?: string[]; dns?: string[]; mac?: string; dhcp?: boolean; up?: boolean; mtu?: number }
export interface Disk { fs: string; size: string; used: string; avail: string; pct: number; on: string }
/** What a paste was read as, kept for questions about it. */
export interface Read {
  kind: string; os: 'windows' | 'linux' | 'network' | 'any'; title: string;
  procs?: Proc[]; conns?: Conn[]; routes?: { net: string; via?: string; dev?: string; metric?: number }[]; ifaces?: Iface[]; disks?: Disk[];
  facts?: [string, string][];
  /** read only to this line: the paste was longer */
  cut?: number;
  at: number;
}
const KEY = 'os.paste';

const MB = 1024 * 1024;
export const memText = (b: number) => (b >= 1024 * MB ? `${(b / 1024 / MB).toFixed(1)} GB` : b >= MB ? `${Math.round(b / MB)} MB` : `${Math.round(b / 1024)} KB`);
const num = (s: string) => Number(s.replace(/[,\s]/g, '').replace(/\.(?=\d{3}\b)/g, ''));
/** "12,345 K", "1.2g", "512m", "345676" (KiB unless said) as bytes */
function kib(s: string, unit = 1024): number {
  const m = /^([\d.,]+)\s*([kmgt])?/i.exec(s.trim());
  if (!m) return NaN;
  const n = Number(m[1].replace(/,/g, '')), u = (m[2] ?? '').toLowerCase();
  return n * (u === 'k' ? 1024 : u === 'm' ? MB : u === 'g' ? 1024 * MB : u === 't' ? 1024 * 1024 * MB : unit);
}
const base = (name: string) => name.toLowerCase().replace(/\.exe$/, '').trim();

/* A Windows name as tasklist and installers write it: exact; without a per-install suffix ("AnyDesk-fe9e14db");
   cut at tasklist's 25 characters ("HPPrintScanDoctorService."); or by its vendor's prefix. */
export function winProc(b: string, shown = b): [string, string, string?] | null {
  const hit = WIN_PROCS[b] ?? WIN_PROCS[b.replace(/[-_][0-9a-f]{6,}$/, '')];
  if (hit) return hit;
  if (shown.length === 25 && !/\.exe$/i.test(shown)) {
    const stem = b.replace(/\.(e|ex)?$/, '');
    const keys = Object.keys(WIN_PROCS).filter(k => k.startsWith(stem));
    if (keys.length === 1) return WIN_PROCS[keys[0]];
  }
  const f = WIN_FAMILIES.find(([re]) => re.test(b));
  return f ? [f[1], f[2]] : null;
}

/** What a process is, on Windows or Linux, from its name ("svchost.exe", "kworker/0:1H-kblockd"). */
export function procInfo(name: string, os: 'windows' | 'linux' | 'any' = 'any'): { what: string; verdict: string; lookalike?: string } | null {
  const b = base(name);
  if (os !== 'linux') {
    if (LOOKALIKES[b]) return { what: `not a Windows process: the name imitates ${LOOKALIKES[b]}.exe, a trick malware uses`, verdict: 'suspicious', lookalike: LOOKALIKES[b] };
    const w = winProc(b, name);
    if (w) return { what: w[0], verdict: w[1] };
  }
  if (os !== 'windows') {
    const stem = b.replace(/[/:].*$/, '').replace(/\d+$/, '').replace(/^\[|\]$/g, '');
    const l = LINUX_PROCS[b] ?? LINUX_PROCS[stem];
    if (l) return { what: l[0], verdict: l[1] };
    /* top cuts a long name with "+" ("process_a+"): known only if one name starts so */
    if (b.endsWith('+')) {
      const keys = Object.keys(LINUX_PROCS).filter(k => k.startsWith(b.slice(0, -1)));
      if (keys.length === 1) return { what: LINUX_PROCS[keys[0]][0], verdict: LINUX_PROCS[keys[0]][1] };
    }
    /* an app that runs on Windows and Linux alike (a browser, an editor, an AI app) */
    const app = WIN_PROCS[b] ?? WIN_PROCS[stem];
    if (app && app[1] === 'a') return { what: app[0], verdict: app[1] };
    /* ps shows a kernel thread in [brackets]; top shows the same names bare */
    if (/^\[.*\]$/.test(b) || KTHREAD.test(b.replace(/^\[|\]$|\+$/g, ''))) return { what: 'a kernel thread: part of Linux itself, not a program', verdict: 'c' };
  }
  return null;
}
/* kernel threads by name, for top, which shows them without brackets */
const KTHREAD = /^(kthreadd|kworker|ksoftirqd|migration|cpuhp|rcu_|idle_inject|watchdog|kcompactd|khugepaged|kswapd|oom_reaper|writeback|kblockd|pool_work|kdevtmpfs|netns|khungtaskd|kauditd|ksmd|kintegrityd|md\b|edac-poller|devfreq_wq|irq\/|scsi_eh|scsi_tmf|jbd2|ext4-rsv|xfs|btrfs|kthrotld|zswap|kstrp|ipv6_addrconf|charger_manager|tpm_dev_wq|blkcg_punt|mm_percpu_wq|inet_frag_wq|ata_sff|nvme|cryptd|kmpath|krdsd|card\d|ttm|hwrng|psimon|kpsmoused|vfio|kvm)/;
export const VERDICT: Record<string, string> = {
  c: 'Critical: ending it crashes or signs out the whole system. Leave it.',
  s: 'Part of the system: leave it running (it may come straight back, or something stops working).',
  r: 'Safe to end: it starts again when it is needed.',
  a: 'An app: safe to end, but unsaved work in it is lost.',
  suspicious: 'Suspicious: check where its file is, and scan it.',
};

/* ---------- recognising ---------- */

type Reader = (lines: string[], all: string) => Read | null;
const firstLine = (lines: string[], rx: RegExp, upto = 40) => { for (let k = 0; k < Math.min(lines.length, upto); k++) if (rx.test(lines[k])) return k; return -1; };

/** Windows tasklist (table or CSV) */
const tasklist: Reader = lines => {
  const h = firstLine(lines, /^\s*"?Image Name"?\s*,?\s*"?PID"?/i);
  if (h < 0) return null;
  const procs: Proc[] = [];
  for (const l of lines.slice(h + 1)) {
    const csv = /^"([^"]+)","(\d+)","([^"]*)","(\d+)","([\d,.\s]+)\s*K"/.exec(l);
    const m = csv ?? /^(.{1,40}?)\s+(\d+)\s+(\S*)\s+(\d+)\s+([\d,.]+)\s*K\b/.exec(l);
    if (m) procs.push({ name: m[1].trim(), pid: Number(m[2]), mem: num(m[5]) * 1024 });
  }
  return procs.length ? { kind: 'tasklist', os: 'windows', title: 'a Windows process list (tasklist)', procs, at: Date.now() } : null;
};
/** PowerShell Get-Process */
const getProcess: Reader = lines => {
  const h = firstLine(lines, /^\s*Handles\s+NPM\((K|M)\)\s+PM\((K|M)\)\s+WS\((K|M)\)/i);
  if (h < 0) return null;
  const head = lines[h], wsUnit = /WS\(M\)/i.test(head) ? MB : 1024;
  const procs: Proc[] = [];
  for (const l of lines.slice(h + 1)) {
    const m = /^\s*(\d+)\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)\s+(?:([\d.]+)\s+)?(\d+)\s+(\d+)\s+(.+?)\s*$/.exec(l);
    if (m) procs.push({ name: m[8], pid: Number(m[6]), mem: Number(m[4]) * wsUnit, cpu: m[5] ? Number(m[5]) : undefined });
  }
  return procs.length ? { kind: 'get-process', os: 'windows', title: 'a PowerShell process list (Get-Process)', procs, at: Date.now() } : null;
};
/** Linux ps aux / ps -ef */
const ps: Reader = lines => {
  const h = firstLine(lines, /^\s*(USER\s+PID\s+%CPU\s+%MEM|UID\s+PID\s+PPID)/);
  if (h < 0) return null;
  const aux = /%CPU/.test(lines[h]), procs: Proc[] = [];
  for (const l of lines.slice(h + 1)) {
    if (aux) {
      const m = /^(\S+)\s+(\d+)\s+([\d.]+)\s+([\d.]+)\s+(\d+)\s+(\d+)\s+(\S+)\s+(\S+)\s+(\S+)\s+(\S+)\s+(.+)$/.exec(l);
      if (m) procs.push({ user: m[1], pid: Number(m[2]), cpu: Number(m[3]), mem: Number(m[6]) * 1024, state: m[8], cmd: m[11], name: progName(m[11]) });
    } else {
      const m = /^(\S+)\s+(\d+)\s+(\d+)\s+\d+\s+\S+\s+\S+\s+\S+\s+(.+)$/.exec(l);
      if (m) procs.push({ user: m[1], pid: Number(m[2]), ppid: Number(m[3]), cmd: m[4], name: progName(m[4]) });
    }
  }
  return procs.length ? { kind: aux ? 'ps aux' : 'ps -ef', os: 'linux', title: `a Linux process list (${aux ? 'ps aux' : 'ps -ef'})`, procs, at: Date.now() } : null;
};
const progName = (cmd: string) => { const c = cmd.trim(); const k = /^\[([^\]]+)\]/.exec(c); if (k) return `[${k[1]}]`; const f = c.split(/\s+/)[0]; return f.slice(f.lastIndexOf('/') + 1).replace(/:$/, ''); };
/** Linux top (batch or a screen copy) */
const top: Reader = lines => {
  const h = firstLine(lines, /^\s*PID\s+USER\s+PR\s+NI\s+VIRT\s+RES/);
  const head = firstLine(lines, /^top - /);
  if (h < 0 && head < 0) return null;
  const facts: [string, string][] = [];
  for (const l of lines.slice(0, h < 0 ? 10 : h)) {
    let m = /load average:\s*([\d.]+),\s*([\d.]+),\s*([\d.]+)/.exec(l); if (m) facts.push(['Load (1, 5, 15 min)', `${m[1]}, ${m[2]}, ${m[3]}`]);
    m = /up\s+(.+?),\s+\d+\s+users?/.exec(l); if (m) facts.push(['Up', m[1].trim()]);
    m = /^(?:MiB|KiB|GiB)\s+Mem\s*:\s*([\d.]+)\s+total,\s*([\d.]+)\s+free,\s*([\d.]+)\s+used,\s*([\d.]+)\s+buff\/cache/.exec(l); if (m) { const u = /^GiB/.test(l) ? 1024 * MB : /^KiB/.test(l) ? 1024 : MB; facts.push(['Memory', `${memText(Number(m[1]) * u)} total, ${memText(Number(m[3]) * u)} used, ${memText(Number(m[4]) * u)} cache`]); }
    m = /(?:MiB|KiB|GiB)\s+Swap\s*:\s*([\d.]+)\s+total,\s*([\d.]+)\s+free,\s*([\d.]+)\s+used.*?([\d.]+)\s+avail/.exec(l); if (m) { const u = /GiB/.test(l) ? 1024 * MB : /KiB/.test(l) ? 1024 : MB; facts.push(['Swap used', memText(Number(m[3]) * u)]); facts.push(['Available', memText(Number(m[4]) * u)]); }
    m = /%Cpu\(s\):\s*([\d.]+)\s*us,\s*([\d.]+)\s*sy,.*?([\d.]+)\s*id,\s*([\d.]+)\s*wa/.exec(l); if (m) facts.push(['CPU', `${m[1]}% user, ${m[2]}% system, ${m[3]}% idle, ${m[4]}% waiting on disk`]);
  }
  const procs: Proc[] = [];
  if (h >= 0) for (const l of lines.slice(h + 1)) {
    const m = /^\s*(\d+)\s+(\S+)\s+(\S+)\s+(-?\d+)\s+(\S+)\s+(\S+)\s+(\S+)\s+([RSDZTIt])\s+([\d.]+)\s+([\d.]+)\s+(\S+)\s+(.+?)\s*$/.exec(l);
    if (m) procs.push({ pid: Number(m[1]), user: m[2], mem: kib(m[6]), state: m[8], cpu: Number(m[9]), name: m[12] });
  }
  return { kind: 'top', os: 'linux', title: 'a Linux top screen', procs, facts, at: Date.now() };
};
/** netstat -ano (Windows) or -tulpn/-tanp (Linux), and ss */
const netstat: Reader = lines => {
  const h = firstLine(lines, /^\s*(Proto\s+Local Address\s+Foreign Address|Proto\s+Recv-Q\s+Send-Q|Netid\s+State\s+Recv-Q|State\s+Recv-Q\s+Send-Q)/i);
  if (h < 0) return null;
  const conns: Conn[] = [];
  let os: Read['os'] = 'linux';
  for (const l of lines.slice(h + 1)) {
    let m = /^\s*(TCP|UDP)\s+(\S+)\s+(\S+)\s+(?:([A-Z_]+)\s+)?(\d+)\s*$/.exec(l);
    if (m) { os = 'windows'; conns.push({ proto: m[1], local: m[2], remote: m[3], state: m[4] ?? '', pid: Number(m[5]) }); continue; }
    m = /^\s*(tcp6?|udp6?)\s+\d+\s+\d+\s+(\S+)\s+(\S+)\s+([A-Z_]+)?\s*(?:(\d+)\/(\S+)|-)?\s*$/.exec(l);
    if (m) { conns.push({ proto: m[1].toUpperCase(), local: m[2], remote: m[3], state: m[4] ?? '', pid: m[5] ? Number(m[5]) : undefined, prog: m[6] }); continue; }
    m = /^\s*(?:(tcp|udp|u_str|raw)\s+)?([A-Z-]+)\s+\d+\s+\d+\s+(\S+)\s+(\S+)(?:\s+users:\(\("([^"]+)",pid=(\d+))?/.exec(l);
    if (m && /:/.test(m[3])) conns.push({ proto: (m[1] ?? 'tcp').toUpperCase(), local: m[3], remote: m[4], state: m[2] === 'UNCONN' ? '' : m[2].replace('LISTEN', 'LISTENING').replace('ESTAB', 'ESTABLISHED'), pid: m[6] ? Number(m[6]) : undefined, prog: m[5] });
  }
  for (const c of conns) if (c.state === 'LISTEN') c.state = 'LISTENING';
  return conns.length ? { kind: 'connections', os, title: `a list of network connections (${/Netid|^\s*State/.test(lines[h]) ? 'ss' : 'netstat'})`, conns, at: Date.now() } : null;
};
/** Windows ipconfig (/all) */
const ipconfig: Reader = lines => {
  if (firstLine(lines, /^\s*Windows IP Configuration\s*$|adapter .+:\s*$/i, 15) < 0) return null;
  const ifaces: Iface[] = [];
  let cur: Iface | null = null, last = '';
  for (const l of lines) {
    const a = /^(\S.*adapter (.+)):\s*$/i.exec(l);
    if (a) { cur = { name: a[2], addrs: [] }; ifaces.push(cur); last = ''; continue; }
    if (!cur) continue;
    const kv = /^\s+([A-Za-z][\w ()-]*?)\s*(?:\. )*\.?\s*:\s*(.*)$/.exec(l);
    const v = kv ? kv[2].trim() : l.trim();
    const k = kv ? kv[1].trim().toLowerCase() : last;
    if (kv) last = k;
    if (!v) continue;
    if (/^(ipv4 address|ip address|autoconfiguration ipv4 address|ipv6 address|temporary ipv6 address|link-local ipv6 address)/.test(k)) cur.addrs.push(v.replace(/\((preferred|deprecated|duplicate|tentative)\)/i, (_, s: string) => s.toLowerCase() === 'preferred' ? '' : ` (${s.toLowerCase()})`).trim());
    else if (k.startsWith('subnet mask')) cur.mask = v;
    else if (k.startsWith('default gateway')) (cur.gw ??= []).push(v);
    else if (k.startsWith('dns servers')) (cur.dns ??= []).push(v);
    else if (k.startsWith('physical address')) cur.mac = v;
    else if (k.startsWith('dhcp enabled')) cur.dhcp = /yes/i.test(v);
    else if (k.startsWith('media state')) cur.up = !/disconnected/i.test(v);
  }
  return ifaces.length ? { kind: 'ipconfig', os: 'windows', title: 'Windows network settings (ipconfig)', ifaces, at: Date.now() } : null;
};
/** Linux ip addr / ifconfig */
const ipAddr: Reader = lines => {
  if (firstLine(lines, /^\d+:\s+\S+?:\s+<[A-Z_,-]*>\s+mtu\s+\d+|^\S+:\s+flags=\d+<|^\S+\s+Link encap:/) < 0) return null;
  const ifaces: Iface[] = [];
  let cur: Iface | null = null;
  for (const l of lines) {
    let m = /^\d+:\s+(\S+?)(?:@\S+)?:\s+<([A-Z_,-]*)>\s+mtu\s+(\d+)/.exec(l) ?? /^(\S+?):\s+flags=\d+<([A-Z_,-]*)>\s+mtu\s+(\d+)/.exec(l);
    if (m) { cur = { name: m[1], addrs: [], up: /\bUP\b/.test(m[2]) && !/NO-CARRIER/.test(m[2]), mtu: Number(m[3]) }; ifaces.push(cur); continue; }
    if (!cur) continue;
    m = /^\s+inet6?\s+(\S+)/.exec(l);
    if (m) { const nm = /netmask\s+(\S+)/.exec(l); const len = nm ? (nm[1].startsWith('0x') ? maskLen(v4Text(BigInt(nm[1]))) : maskLen(nm[1])) : null; cur.addrs.push(m[1].includes('/') || len === null ? m[1] : `${m[1]}/${len}`); continue; }
    m = /^\s+(?:link\/ether|ether)\s+(\S+)/.exec(l);
    if (m) cur.mac = m[1];
  }
  return ifaces.length ? { kind: 'ip addr', os: 'linux', title: 'Linux network interfaces (ip addr)', ifaces, at: Date.now() } : null;
};
/** Linux ip route, route -n; Windows route print; Cisco show ip route */
const routes: Reader = lines => {
  const out: NonNullable<Read['routes']> = [];
  let kind = '', os: Read['os'] = 'linux';
  for (const l of lines) {
    let m = /^(default|\d[\d.]*(?:\/\d+)?|[0-9a-f:]+\/\d+)\s+(?:via\s+(\S+)\s+)?dev\s+(\S+)(?:.*?\bmetric\s+(\d+))?/.exec(l);
    if (m) { kind = 'ip route'; out.push({ net: m[1] === 'default' ? '0.0.0.0/0' : m[1].includes('/') ? m[1] : `${m[1]}/32`, via: m[2], dev: m[3], metric: m[4] ? Number(m[4]) : 0 }); continue; }
    m = /^(\d+\.\d+\.\d+\.\d+)\s+(\d+\.\d+\.\d+\.\d+)\s+(\d+\.\d+\.\d+\.\d+)\s+[UGHDM!]+\s+(\d+)\s+\d+\s+\d+\s+(\S+)\s*$/.exec(l);
    if (m) { kind = 'route -n'; const len = maskLen(m[3]); if (len !== null) out.push({ net: `${m[1]}/${len}`, via: m[2] === '0.0.0.0' ? undefined : m[2], dev: m[5], metric: Number(m[4]) }); continue; }
    m = /^\s+(\d+\.\d+\.\d+\.\d+)\s+(\d+\.\d+\.\d+\.\d+)\s+(On-link|\d+\.\d+\.\d+\.\d+)\s+(\d+\.\d+\.\d+\.\d+)\s+(\d+)\s*$/.exec(l);
    if (m) { kind = 'route print'; os = 'windows'; const len = maskLen(m[2]); if (len !== null) out.push({ net: `${m[1]}/${len}`, via: m[3] === 'On-link' ? undefined : m[3], dev: m[4], metric: Number(m[5]) }); continue; }
    m = /^([A-Za-z][A-Za-z0-9*]{0,3}(?:\s[A-Z0-9]{1,2})?)\s+(\d+\.\d+\.\d+\.\d+(?:\/\d+)?)\s+(?:\[(\d+)\/(\d+)\]\s+via\s+(\d+\.\d+\.\d+\.\d+)|is directly connected)(?:,\s*(?:\S+,\s*)?(\S+))?/.exec(l);
    if (m) { kind = 'show ip route'; os = 'network'; out.push({ net: m[2].includes('/') ? m[2] : `${m[2]}/32`, via: m[5], dev: m[6], metric: m[3] ? Number(m[3]) * 100000 + Number(m[4]) : 0 }); }
  }
  if (out.length < 1) return null;
  if (kind === 'ip route' && !lines.some(l => /\bdev\s/.test(l))) return null;
  const title = kind === 'route print' ? 'a Windows routing table (route print)' : kind === 'show ip route' ? 'a router\'s routing table (show ip route)' : kind === 'route -n' ? 'a Linux routing table (route -n)' : 'a Linux routing table (ip route)';
  return { kind: 'routes', os, title, routes: out, at: Date.now() };
};
/** Linux free */
const free: Reader = lines => {
  const h = firstLine(lines, /^\s+total\s+used\s+free\s+shared\s+buff/);
  if (h < 0) return null;
  const facts: [string, string][] = [];
  for (const l of lines.slice(h + 1, h + 4)) {
    const m = /^(Mem|Swap):\s+(\S+)\s+(\S+)\s+(\S+)(?:\s+(\S+)\s+(\S+)\s+(\S+))?/.exec(l);
    if (!m) continue;
    const b = (s: string) => (/[a-z]/i.test(s) ? kib(s.replace(/i$/, '')) : Number(s) * 1024);
    if (m[1] === 'Mem') { facts.push(['Memory', memText(b(m[2]))], ['Used by programs', memText(b(m[3]))], ['Cache (given back when needed)', m[6] ? memText(b(m[6])) : '?'], ['Available', m[7] ? memText(b(m[7])) : memText(b(m[4]))]); facts.push(['_availPct', String(Math.round(100 * (m[7] ? b(m[7]) : b(m[4])) / b(m[2])))]); }
    else facts.push(['Swap used', `${memText(b(m[3]))} of ${memText(b(m[2]))}`]);
  }
  return facts.length ? { kind: 'free', os: 'linux', title: 'Linux memory (free)', facts, at: Date.now() } : null;
};
/** df */
const df: Reader = lines => {
  const h = firstLine(lines, /^Filesystem\s+(Size|1K-blocks|1M-blocks|Type)/);
  if (h < 0) return null;
  const disks: Disk[] = [];
  for (const l of lines.slice(h + 1)) {
    const m = /^(\S+)\s+(?:\S+\s+)?(\S+)\s+(\S+)\s+(\S+)\s+(\d+)%\s+(\S.*)$/.exec(l);
    if (m && !/^(tmpfs|devtmpfs|overlay|squashfs|udev|efivarfs|none)$/.test(m[1]) && !m[6].startsWith('/snap/')) disks.push({ fs: m[1], size: m[2], used: m[3], avail: m[4], pct: Number(m[5]), on: m[6].trim() });
  }
  return disks.length ? { kind: 'df', os: 'linux', title: 'disk space (df)', disks, at: Date.now() } : null;
};
/** systemctl status */
const systemctl: Reader = lines => {
  const k = firstLine(lines, /^\s*Active:\s+(active|inactive|failed|activating|deactivating)/, 12);
  if (k < 0) return null;
  const name = /^[\u25cf\u25cb\u00d7*x]?\s*(\S+\.(?:service|socket|timer|mount|target))\s*(?:-\s*(.*))?$/.exec(lines.find(l => /\.(service|socket|timer|mount|target)\b/.test(l)) ?? '');
  const facts: [string, string][] = [];
  if (name) facts.push(['Unit', `${name[1]}${name[2] ? ` (${name[2].trim()})` : ''}`]);
  const act = lines[k].trim().replace(/^Active:\s*/, '');
  facts.push(['State', act]);
  const load = lines.find(l => /^\s*Loaded:/.test(l)); if (load) facts.push(['Loaded', load.trim().replace(/^Loaded:\s*/, '')]);
  const main = lines.find(l => /^\s*Main PID:/.test(l)); if (main) facts.push(['Main PID', main.trim().replace(/^Main PID:\s*/, '')]);
  const mem = lines.find(l => /^\s*Memory:/.test(l)); if (mem) facts.push(['Memory', mem.trim().replace(/^Memory:\s*/, '')]);
  const errs = lines.filter(l => /\b(error|failed|fatal|denied|cannot|can't|unable|refused|exited|code=exited|status=\d+)\b/i.test(l) && !/^\s*(Active|Loaded):/.test(l)).slice(-4);
  for (const e of errs) facts.push(['Log', e.trim()]);
  const hint = logHint(lines.join('\n'));
  if (hint) facts.push(['Likely cause', hint]);
  return { kind: 'systemctl', os: 'linux', title: 'a service\'s status (systemctl status)', facts, at: Date.now() };
};
/** What a service's or program's log line usually means. */
export function logHint(all: string): string | null {
  if (/Address already in use|EADDRINUSE|bind\(\) to .* failed \(98/.test(all)) { const p = /\bto\s+\S*?:(\d{1,5})\b|\bport\s+(\d{1,5})\b|:(\d{1,5})\s+failed\b/.exec(all.split('\n').find(l => /Address already in use|EADDRINUSE|failed \(98/.test(l)) ?? ''); const port = p ? p[1] ?? p[2] ?? p[3] : undefined; return `another program already listens on ${port ? `port ${port}` : 'that port'}: find it with sudo ss -tulpn | grep :${port ?? 'PORT'}, stop it or change the port.`; }
  if (/status=203\/EXEC/.test(all)) return 'the program in ExecStart could not be run: wrong path, not executable (chmod +x), or a script without #!.';
  if (/status=217\/USER/.test(all)) return 'the User= in the unit does not exist.';
  if (/status=200\/CHDIR/.test(all)) return 'the WorkingDirectory= does not exist.';
  if (/status=226\/NAMESPACE/.test(all)) return 'a path in the unit\'s sandboxing settings (ReadWritePaths= and the like) does not exist.';
  if (/code=killed, status=9\/KILL|signal=KILL/.test(all)) return 'it was killed with SIGKILL: often the OOM killer (journalctl -k | grep -i oom) or a stop that timed out.';
  if (/start-limit-hit|Start request repeated too quickly/.test(all)) return 'it crashed several times in a row, so systemd stopped restarting it: fix the first error above, then systemctl reset-failed and start it again.';
  if (/Permission denied|EACCES/.test(all)) return 'permission denied: the service\'s user cannot read or write a file it needs (check owner and mode; SELinux or AppArmor can also deny it).';
  if (/No such file or directory|ENOENT/.test(all)) return 'a file or folder it needs does not exist.';
  if (/syntax error|unknown directive|invalid (option|value)|configuration file .* test failed/i.test(all)) return 'its configuration has an error: most servers can check it (nginx -t, apachectl configtest, sshd -t).';
  if (/Connection refused|ECONNREFUSED/.test(all)) return 'something it connects to (a database, an API) is not listening.';
  return null;
}
/** systeminfo */
const systeminfo: Reader = lines => {
  if (firstLine(lines, /^OS Name:\s+/) < 0 || firstLine(lines, /^(Host Name|Total Physical Memory):/) < 0) return null;
  const want = ['Host Name', 'OS Name', 'OS Version', 'System Manufacturer', 'System Model', 'System Type', 'Processor(s)', 'BIOS Version', 'Original Install Date', 'System Boot Time', 'Total Physical Memory', 'Available Physical Memory', 'Virtual Memory: Max Size', 'Virtual Memory: In Use', 'Domain', 'Hotfix(s)', 'Hyper-V Requirements'];
  const facts: [string, string][] = [];
  for (const l of lines) { const m = /^([A-Za-z][\w :()-]*?):\s+(.+)$/.exec(l); if (m && want.includes(m[1].trim())) facts.push([m[1].trim(), m[2].trim()]); }
  return facts.length ? { kind: 'systeminfo', os: 'windows', title: 'Windows system information (systeminfo)', facts, at: Date.now() } : null;
};
/** /etc/os-release, uname -a, hostnamectl */
const osRelease: Reader = lines => {
  const pretty = lines.find(l => /^PRETTY_NAME=/.test(l)), unameL = lines.find(l => /^Linux\s+\S+\s+\d+\.\d+\.\d+\S*\s/.test(l)), hn = lines.find(l => /^\s*Operating System:\s+/.test(l));
  if (!pretty && !unameL && !hn) return null;
  const facts: [string, string][] = [];
  if (pretty) facts.push(['Distribution', pretty.replace(/^PRETTY_NAME=/, '').replace(/^"|"$/g, '')]);
  if (hn) facts.push(['Operating system', hn.replace(/^\s*Operating System:\s+/, '')]);
  const kern = lines.find(l => /^\s*Kernel:\s+/.test(l)); if (kern) facts.push(['Kernel', kern.replace(/^\s*Kernel:\s+/, '')]);
  if (unameL) { const p = unameL.split(/\s+/); facts.push(['Host', p[1]], ['Kernel', p[2]], ['Architecture', p.find(x => /^(x86_64|aarch64|armv7l|i686|riscv64|ppc64le|s390x)$/.test(x)) ?? '?']); }
  const end = lines.find(l => /^VERSION_ID=/.test(l)); if (end) facts.push(['Version', end.replace(/^VERSION_ID=/, '').replace(/"/g, '')]);
  return { kind: 'os-release', os: 'linux', title: pretty ? 'which Linux this is (/etc/os-release)' : hn ? 'the host\'s details (hostnamectl)' : 'the kernel (uname -a)', facts, at: Date.now() };
};
/** ping */
const ping: Reader = lines => {
  const win = lines.filter(l => /^Reply from \S+: bytes=\d+ time[=<]\d+ms TTL=\d+/i.test(l)), nix = lines.filter(l => /^\d+ bytes from .+: icmp_seq=\d+ ttl=\d+ time=[\d.]+ ms/.test(l));
  const sumW = lines.find(l => /Packets: Sent = \d+, Received = \d+, Lost = \d+/.test(l)), sumN = lines.find(l => /\d+ packets transmitted, \d+ (packets )?received/.test(l));
  if (!win.length && !nix.length && !sumW && !sumN) return null;
  const facts: [string, string][] = [];
  const times = [...win.map(l => Number(/time[=<](\d+)ms/i.exec(l)![1])), ...nix.map(l => Number(/time=([\d.]+)/.exec(l)![1]))];
  let sent = 0, got = 0;
  if (sumW) { const m = /Sent = (\d+), Received = (\d+)/.exec(sumW)!; sent = Number(m[1]); got = Number(m[2]); }
  else if (sumN) { const m = /(\d+) packets transmitted, (\d+)/.exec(sumN)!; sent = Number(m[1]); got = Number(m[2]); }
  else { sent = times.length + lines.filter(l => /Request timed out|Destination host unreachable|no answer yet/i.test(l)).length; got = times.length; }
  facts.push(['Replies', `${got} of ${sent}${sent ? ` (${Math.round(100 * (sent - got) / sent)}% lost)` : ''}`]);
  if (times.length) { const avg = times.reduce((s, x) => s + x, 0) / times.length, mx = Math.max(...times), mn = Math.min(...times); facts.push(['Round trip', `${mn} to ${mx} ms, average ${Math.round(avg * 10) / 10} ms`]); facts.push(['_jitter', String(mx - mn)]); facts.push(['_avg', String(avg)]); }
  const unreach = lines.find(l => /Destination (host|net) unreachable|General failure|could not find host|Name or service not known|unknown host/i.test(l));
  if (unreach) facts.push(['Error', unreach.trim()]);
  const ttl = /TTL=(\d+)|ttl=(\d+)/.exec(win[0] ?? nix[0] ?? '');
  if (ttl) { const t = Number(ttl[1] ?? ttl[2]); facts.push(['TTL', `${t} (the far end probably started at ${t > 128 ? 255 : t > 64 ? 128 : 64}: ${t > 128 ? 'a router or network device' : t > 64 ? 'likely Windows' : 'likely Linux, macOS or a phone'}, ${(t > 128 ? 255 : t > 64 ? 128 : 64) - t} hops away)`]); }
  return { kind: 'ping', os: win.length || sumW ? 'windows' : 'linux', title: 'ping results', facts, at: Date.now() };
};
/** tracert / traceroute */
const trace: Reader = lines => {
  if (firstLine(lines, /^(Tracing route to|traceroute to)\s/i, 5) < 0) return null;
  const facts: [string, string][] = [];
  let hops = 0, stars = 0, lastHop = '';
  for (const l of lines) {
    const m = /^\s*(\d+)\s+(.+)$/.exec(l);
    if (!m) continue;
    hops = Number(m[1]);
    const all = (m[2].match(/\*/g) ?? []).length;
    if (all >= 3 || /Request timed out/i.test(m[2])) stars++; else lastHop = m[2].trim();
  }
  facts.push(['Hops', String(hops)]);
  if (stars) facts.push(['Hops that did not answer', `${stars} (routers often skip replying to traceroute: only a problem when every hop after them is silent too)`]);
  if (lastHop) facts.push(['Last hop that answered', lastHop.replace(/\s+/g, ' ')]);
  return { kind: 'trace', os: 'any', title: 'a traceroute', facts, at: Date.now() };
};
/** PowerShell and Command Prompt errors */
const psError: Reader = (lines, all) => {
  const notCmd = /'([^']+)' is not recognized as an internal or external command/.exec(all);
  if (notCmd) return { kind: 'cmd-error', os: 'windows', title: 'a Command Prompt error', facts: [['Problem', `"${notCmd[1]}" is not a command Windows can find: it is not installed, misspelt, or its folder is not on PATH.`], ['Fix', `Check the spelling; install the program; or run it by its full path. "where ${notCmd[1]}" shows if any copy is on PATH.`]], at: Date.now() };
  if (!/^\s*\+ (CategoryInfo|FullyQualifiedErrorId)\s*:/m.test(all) && !/is not recognized as (the )?name of a cmdlet|running scripts is disabled on this system/.test(all)) return null;
  const facts: [string, string][] = [];
  const first = lines.find(l => l.trim() && !/^\s*(\+|At line|At [A-Z]:)/.test(l));
  if (first) facts.push(['Error', first.trim()]);
  const id = /FullyQualifiedErrorId\s*:\s*(\S+)/.exec(all); if (id) facts.push(['Error ID', id[1]]);
  const where = /^At (?:line:(\d+) char:(\d+)|(.+?):(\d+) char:(\d+))/m.exec(all); if (where) facts.push(['Where', where[1] ? `line ${where[1]}, character ${where[2]}` : `${where[3]}, line ${where[4]}`]);
  if (/running scripts is disabled/.test(all)) facts.push(['Fix', 'PowerShell blocks scripts by default. For your own account only: Set-ExecutionPolicy -Scope CurrentUser RemoteSigned. For one run: powershell -ExecutionPolicy Bypass -File script.ps1. Only do this for scripts you trust.']);
  else if (/not recognized as (the )?name of a cmdlet/.test(all)) facts.push(['Fix', 'PowerShell can\'t find that command: check the spelling, install the module that has it (Install-Module), or run a script in this folder as .\\name.ps1.']);
  else if (/UnauthorizedAccess|Access to the path .* is denied|PermissionDenied/i.test(all)) facts.push(['Fix', 'Access denied: run PowerShell as administrator, or check the permissions of the file or key.']);
  else if (/ItemNotFoundException|Cannot find path/i.test(all)) facts.push(['Fix', 'The path does not exist: check it with Test-Path, and quote paths that have spaces.']);
  else if (/ParameterBindingException|A parameter cannot be found/i.test(all)) facts.push(['Fix', 'A parameter is wrong for this command: Get-Help Name -Full lists the ones it takes.']);
  return { kind: 'ps-error', os: 'windows', title: 'a PowerShell error', facts, at: Date.now() };
};
/** Linux logs: journalctl, syslog, dmesg */
const logs: Reader = lines => {
  const isLog = (l: string) => /^(?:\w{3}\s+\d+\s+\d\d:\d\d:\d\d|\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\S*)\s+\S+\s+\S+?(?:\[\d+\])?:/.test(l) || /^\[\s*\d+\.\d+\]\s/.test(l);
  const ls = lines.filter(isLog);
  if (ls.length < 1 || ls.length < Math.min(3, lines.length) / 2) return null;
  const facts: [string, string][] = [];
  const count = (rx: RegExp) => ls.filter(l => rx.test(l)).length;
  const fails = ls.filter(l => /Failed password|authentication failure|Invalid user/i.test(l));
  if (fails.length) {
    const ips = new Map<string, number>();
    for (const l of fails) { const m = /from (\d+\.\d+\.\d+\.\d+|[0-9a-f:]{3,})/i.exec(l); if (m) ips.set(m[1], (ips.get(m[1]) ?? 0) + 1); }
    const top = [...ips].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([ip, n]) => `${ip} (${n})`).join(', ');
    facts.push(['Failed logins', `${fails.length}${top ? `, from ${top}` : ''}. Many from one address is someone guessing passwords: use SSH keys, turn off password login, and fail2ban.`]);
  }
  const oom = ls.filter(l => /Out of memory|oom-kill|Killed process \d+/i.test(l));
  if (oom.length) { const m = /Killed process (\d+) \(([^)]+)\)/.exec(oom.find(l => /Killed process/.test(l)) ?? ''); facts.push(['Out of memory', `the kernel ended ${m ? `${m[2]} (PID ${m[1]})` : 'a process'} to free memory${oom.length > 1 ? `; ${oom.length} such lines` : ''}. Add memory or swap, or cap the program.`]); }
  const io = count(/I\/O error|blk_update_request|Buffer I\/O error|ata\d+.*(failed|error)|EXT4-fs error|XFS .*error|nvme.*timeout/i);
  if (io) facts.push(['Disk errors', `${io} line${io > 1 ? 's' : ''}: the disk, its cable or controller may be failing. Back up, then check it with smartctl -a.`]);
  const seg = ls.filter(l => /segfault at/.test(l));
  if (seg.length) { const m = /(\S+)\[\d+\]: segfault/.exec(seg[0]); facts.push(['Crashes', `${seg.length} segfault${seg.length > 1 ? 's' : ''}${m ? `, first in ${m[1]}` : ''}: a bug in that program, or faulty memory if many programs crash.`]); }
  const failedUnits = ls.filter(l => /Failed to start|failed with result|Main process exited, code=/i.test(l));
  if (failedUnits.length) facts.push(['Services that failed', [...new Set(failedUnits.map(l => (/(?:Failed to start|Unit) (.+?)(?:\.service)?[.:]?(?: failed| -|$)/.exec(l)?.[1] ?? /(\S+\.service)/.exec(l)?.[1] ?? '').trim()).filter(Boolean))].slice(0, 5).join(', ') || String(failedUnits.length)]);
  const hint = logHint(ls.join('\n')); if (hint) facts.push(['Likely cause', hint]);
  const sudo = count(/sudo:.*COMMAND=/); if (sudo) facts.push(['sudo used', `${sudo} time${sudo > 1 ? 's' : ''}`]);
  const thermal = count(/temperature above threshold|cpu clock throttled|thermal/i); if (thermal) facts.push(['Overheating', `${thermal} line${thermal > 1 ? 's' : ''}: the CPU slowed itself to cool down. Clean the fans, check the cooling.`]);
  const errs = count(/\b(error|err|fail(ed|ure)?|crit|critical|panic|fatal)\b/i);
  facts.push(['Lines', `${ls.length} log lines, ${errs} mention an error or failure`]);
  return { kind: 'log', os: 'linux', title: /^\[\s*\d+\.\d+\]/.test(ls[0]) ? 'kernel messages (dmesg)' : 'Linux log lines (journal or syslog)', facts, at: Date.now() };
};
/** a Windows event (Event Viewer's copy, or Get-WinEvent / Get-EventLog lines) */
const winEvent: Reader = (lines, all) => {
  const id = /^\s*Event ID:\s*(\d+)/m.exec(all) ?? /^\s*EventID\s*[:=]\s*(\d+)/m.exec(all);
  const src = /^\s*Source:\s*(.+)$/m.exec(all), log = /^\s*Log Name:\s*(.+)$/m.exec(all);
  const table = firstLine(lines, /^\s*TimeCreated\s+Id\s+LevelDisplayName\s+Message/i);
  if (!id && table < 0) return null;
  const facts: [string, string][] = [];
  if (id) {
    const n = Number(id[1]), e = EVENTS[n];
    facts.push(['Event', `${n}${src ? ` from ${src[1].trim()}` : ''}${log ? ` in the ${log[1].trim()} log` : ''}`]);
    if (e) facts.push(['Means', e[1]]);
    const bc = /bugcheck was:\s*0x0*([0-9a-f]+)/i.exec(all); if (bc) { const b = BUGCHECK[bc[1].toUpperCase()]; facts.push(['Stop code', `0x${bc[1]}${b ? ` ${b[0]}: ${b[1]}` : ''}`]); }
    const desc = /^\s*Description:\s*\n?\s*(.+)$/m.exec(all); if (desc) facts.push(['Says', desc[1].trim().slice(0, 300)]);
    const fault = /Faulting module name:\s*([^,\s]+)/i.exec(all), app = /Faulting application name:\s*([^,\s]+)/i.exec(all);
    if (app) facts.push(['Program', app[1]]);
    if (fault) facts.push(['Faulting module', `${fault[1]}${/^(ntdll|kernelbase|ucrtbase|msvcrt)\.dll$/i.test(fault[1]) ? ' (a Windows library: the bug is usually in the program that called it, not in Windows)' : ''}`]);
    const ex = /Exception code:\s*0x([0-9a-f]+)/i.exec(all); if (ex) { const h = HEX[ex[1].toUpperCase()]; facts.push(['Exception', `0x${ex[1]}${h ? ` ${h[0] ? `${h[0]}: ` : ''}${h[1]}` : ''}`]); }
  } else {
    const ids = new Map<number, number>();
    for (const l of lines.slice(table + 1)) { const m = /^\s*\S+\s+\S+(?:\s+[AP]M)?\s+(\d+)\s+(Information|Warning|Error|Critical|Verbose)\s/.exec(l); if (m) ids.set(Number(m[1]), (ids.get(Number(m[1])) ?? 0) + 1); }
    for (const [n, c] of [...ids].sort((a, b) => b[1] - a[1]).slice(0, 6)) facts.push([`Event ${n}`, `${c} time${c > 1 ? 's' : ''}${EVENTS[n] ? `: ${EVENTS[n][1]}` : ''}`]);
  }
  return { kind: 'event', os: 'windows', title: 'a Windows event', facts, at: Date.now() };
};
/** a blue screen's text, or a crash dump summary */
const bsod: Reader = (_l, all) => {
  const m = /Stop code:\s*([A-Z_]{6,})|BugCheck(?:Code)?\s*[:(]?\s*(?:0x)?0*([0-9a-f]{1,8})\b|STOP:\s*0x0*([0-9a-f]+)/i.exec(all);
  if (!m || !/ran into a problem|Stop code|BugCheck|STOP:/i.test(all)) return null;
  const name = m[1];
  const code = m[2] ?? m[3];
  const hit = name ? Object.entries(BUGCHECK).find(([, v]) => v[0] === name.toUpperCase()) : code ? [code.toUpperCase(), BUGCHECK[code.toUpperCase()]] as const : undefined;
  const facts: [string, string][] = [['Stop code', `${hit?.[1] ? `${hit[1][0]} (0x${hit[0]})` : name ?? `0x${code}`}`]];
  if (hit?.[1]) facts.push(['Usual cause', hit[1][1]]);
  const drv = /What failed:\s*(\S+)|caused by\s+(?:driver\s+)?:?\s*(\S+\.sys)|(\b\w+\.sys\b)/i.exec(all);
  if (drv) facts.push(['Driver named', `${drv[1] ?? drv[2] ?? drv[3]}: update or roll back that driver first`]);
  facts.push(['Next', 'Reliability Monitor (perfmon /rel) shows when it happens; the dumps are in C:\\Windows\\Minidump.']);
  return { kind: 'bsod', os: 'windows', title: 'a Windows blue screen', facts, at: Date.now() };
};
/** Python, Java, .NET and Node errors */
const trace2: Reader = (lines, all) => {
  if (/^Traceback \(most recent call last\):/m.test(all)) {
    const last = [...lines].reverse().find(l => /^\w[\w.]*(Error|Exception|Interrupt|Exit)\b/.test(l.trim())) ?? lines[lines.length - 1];
    const at = [...lines].reverse().find(l => /^\s*File ".+", line \d+/.test(l));
    const facts: [string, string][] = [['Error', last.trim()]];
    if (at) { const m = /File "(.+)", line (\d+)(?:, in (\S+))?/.exec(at)!; facts.push(['Where', `${m[1]}, line ${m[2]}${m[3] ? ` (in ${m[3]})` : ''}`]); }
    const hint = pyHint(last);
    if (hint) facts.push(['Usually', hint]);
    return { kind: 'python', os: 'any', title: 'a Python error', facts, at: Date.now() };
  }
  const jv = /^(?:Exception in thread "[^"]+" )?((?:java|javax|kotlin|org|com|net|io)\.[\w.$]+(?:Exception|Error))(?::\s*(.*))?$/m.exec(all);
  if (jv && /^\s+at [\w.$<>]+\(.*\)\s*$/m.test(all)) {
    const at = /^\s+at ([\w.$<>]+)\(([^)]*)\)/m.exec(all)!;
    return { kind: 'java', os: 'any', title: 'a Java error', facts: [['Error', `${jv[1]}${jv[2] ? `: ${jv[2]}` : ''}`], ['Where', `${at[1]} (${at[2]})`], ...(/OutOfMemoryError/.test(jv[1]) ? [['Usually', 'the heap is too small or something holds on to memory: raise -Xmx, or take a heap dump to see what fills it'] as [string, string]] : [])], at: Date.now() };
  }
  const net = /^(?:Unhandled exception\.\s*)?(System\.[\w.]+Exception)(?::\s*(.*))?$/m.exec(all);
  if (net && /^\s+at [\w.`<>]+\(.*\)/m.test(all)) {
    const at = /^\s+at ([\w.`<>]+)\([^)]*\)(?: in (.+):line (\d+))?/m.exec(all)!;
    return { kind: '.net', os: 'any', title: 'a .NET error', facts: [['Error', `${net[1]}${net[2] ? `: ${net[2]}` : ''}`], ['Where', `${at[1]}${at[2] ? ` (${at[2]}, line ${at[3]})` : ''}`]], at: Date.now() };
  }
  const node = /^(?:Uncaught )?((?:Type|Reference|Syntax|Range)Error|Error): (.+)$/m.exec(all);
  if (node && /^\s+at .+\((?:node:|file:|\/|[A-Z]:\\).*:\d+:\d+\)$/m.test(all)) {
    const at = /^\s+at (?:(\S+) )?\(?((?:file:|\/|[A-Z]:\\)[^)]+?):(\d+):\d+\)?$/m.exec(all);
    return { kind: 'node', os: 'any', title: 'a JavaScript (Node.js) error', facts: [['Error', `${node[1]}: ${node[2]}`], ...(at ? [['Where', `${at[2]}, line ${at[3]}${at[1] ? ` (in ${at[1]})` : ''}`] as [string, string]] : [])], at: Date.now() };
  }
  return null;
};
function pyHint(e: string): string | null {
  if (/ModuleNotFoundError|ImportError/.test(e)) return 'the package is not installed in the Python that ran this: pip install it (python -m pip install name, in the same environment)';
  if (/PermissionError/.test(e)) return 'the file or folder is not yours to read or write, or another program has it open';
  if (/FileNotFoundError/.test(e)) return 'the path is wrong, or relative to a different folder than you expect';
  if (/KeyError/.test(e)) return 'a dictionary does not have that key';
  if (/IndexError/.test(e)) return 'a list is shorter than the index used';
  if (/AttributeError: 'NoneType'/.test(e)) return 'something returned None where an object was expected';
  if (/TypeError/.test(e)) return 'a value is of the wrong type for what was done with it';
  if (/MemoryError/.test(e)) return 'Python ran out of memory';
  if (/ConnectionRefusedError/.test(e)) return 'nothing listens on that address and port';
  if (/RecursionError/.test(e)) return 'a function calls itself without end';
  return null;
}
/** Windows Get-Service / sc query */
const services: Reader = lines => {
  const h = firstLine(lines, /^\s*Status\s+Name\s+DisplayName/);
  const sc = lines.some(l => /^SERVICE_NAME:\s+\S+/.test(l));
  if (h < 0 && !sc) return null;
  const facts: [string, string][] = [];
  if (h >= 0) {
    let run = 0, stop = 0;
    for (const l of lines.slice(h + 1)) { const m = /^\s*(Running|Stopped|Paused|StartPending|StopPending)\s+(\S+)\s+(.+)$/.exec(l); if (m) { if (m[1] === 'Running') run++; else stop++; } }
    facts.push(['Services', `${run} running, ${stop} not running`]);
  }
  if (sc) for (let k = 0; k < lines.length; k++) {
    const m = /^SERVICE_NAME:\s+(\S+)/.exec(lines[k]);
    if (!m) continue;
    const st = lines.slice(k, k + 8).find(l => /STATE\s+:\s+\d+\s+(\w+)/.test(l));
    const w = WIN_SERVICES[m[1].toLowerCase()];
    facts.push([m[1], `${st ? /STATE\s+:\s+\d+\s+(\w+)/.exec(st)![1].toLowerCase() : '?'}${w ? `: ${w[0]}, ${w[1]}` : ''}`]);
  }
  return { kind: 'services', os: 'windows', title: 'Windows services', facts, at: Date.now() };
};

const READERS: Reader[] = [tasklist, getProcess, ps, top, netstat, ipconfig, ipAddr, free, df, systemctl, systeminfo, ping, trace, psError, winEvent, bsod, trace2, services, osRelease, routes, logs];

/** A cheap test, before anything is loaded: does this look like something printed by a computer? */
export const PASTE_HINT = /Image Name\s+PID|Handles\s+NPM|USER\s+PID\s+%CPU|UID\s+PID\s+PPID|PID\s+USER\s+PR|Proto\s+(Local|Recv)|Netid\s+State|IP Configuration|adapter .+:|<[A-Z_,]*UP[A-Z_,]*>|flags=\d+<|total\s+used\s+free|Filesystem\s+(Size|1K)|Active:\s|OS Name:|PRETTY_NAME=|Reply from|bytes from|Tracing route|traceroute to|CategoryInfo|is not recognized as|Event ID:|TimeCreated\s+Id|Stop code|BugCheck|Traceback \(most|\s+at [\w.$]+\(|Status\s+Name\s+DisplayName|SERVICE_NAME:|via \d|dev \w|Kernel IP routing|Network Destination|is directly connected|^\w{3}\s+\d+ \d\d:\d\d:\d\d \S+ \S+:|^\[\s*\d+\.\d+\]|^Linux \S+ \d+\.\d+/m;

/* the most of a paste that is read: enough for any process or connection list a computer prints */
const MAX_CHARS = 500_000, MAX_LINES = 8000;
/** What a paste is and says, or null when it isn't output this knows. */
export function readPaste(text: string): Read | null {
  const t = text.length > MAX_CHARS ? text.slice(0, MAX_CHARS) : text;
  const all = t.split(/\r?\n/), lines = all.slice(0, MAX_LINES).map(l => (l.length > 600 ? l.slice(0, 600) : l));
  const cut = text.length > MAX_CHARS || all.length > MAX_LINES;
  for (const r of READERS) { const got = r(lines, lines.join('\n')); if (got) return cut ? { ...got, cut: lines.length } : got; }
  return null;
}

/* ---------- saying what was read ---------- */

/** processes of one name added up: "chrome x23, 2.1 GB" */
export function groups(ps: Proc[]): { name: string; n: number; mem: number; cpu: number }[] {
  const m = new Map<string, { name: string; n: number; mem: number; cpu: number }>();
  for (const p of ps) { const k = base(p.name); const g = m.get(k) ?? { name: p.name, n: 0, mem: 0, cpu: 0 }; g.n++; g.mem += p.mem ?? 0; g.cpu += p.cpu ?? 0; m.set(k, g); }
  return [...m.values()].sort((a, b) => b.mem - a.mem || b.cpu - a.cpu);
}
/** Remote-control tools, with or without a per-install suffix. */
export const REMOTE = /^(anydesk|teamviewer|rustdesk|screenconnect\.client|connectwisecontrol\.client|ammyy|ultraviewer)(?:[-_][0-9a-f]{6,})?$/i;
function procFlags(r: Read): string[] {
  const out: string[] = [], ps = r.procs ?? [], os = r.os === 'windows' ? 'windows' : 'linux';
  for (const p of ps) {
    const b = base(p.name);
    if (os === 'windows' && LOOKALIKES[b]) out.push(`${p.name} (PID ${p.pid}) imitates ${LOOKALIKES[b]}.exe: a common malware trick. Check its file location and scan it.`);
    if (os === 'windows' && REMOTE.test(b)) out.push(`${p.name} is remote-control software. Fine if you installed it; if you didn't, someone may have access to this PC: end it, uninstall it, and change your passwords.`);
    if (p.state && /^Z/.test(p.state)) out.push(`PID ${p.pid} (${p.name}) is a zombie: it has ended but its parent hasn't collected it. Harmless alone; many mean the parent is buggy.`);
    if (p.state && /^D/.test(p.state)) out.push(`PID ${p.pid} (${p.name}) is waiting on disk or network I/O it can't be interrupted from (state D): a slow or failing disk, or a hung network share.`);
  }
  const lsass = ps.filter(p => base(p.name) === 'lsass');
  if (os === 'windows' && lsass.length > 1) out.push(`There are ${lsass.length} lsass processes; Windows has exactly one. The others are not genuine.`);
  const hot = ps.filter(p => (p.cpu ?? 0) >= 50 && r.kind !== 'get-process');
  for (const p of hot.slice(0, 3)) out.push(`${p.name} (PID ${p.pid}) is using ${p.cpu}% CPU.`);
  return [...new Set(out)].slice(0, 6);
}
const portOf = (a: string) => { const m = /:(\d+)$/.exec(a); return m ? Number(m[1]) : NaN; };
const everyone = (a: string) => /^(0\.0\.0\.0|\[::\]|::|\*|\[::\]):/.test(a) || /^(\*|0\.0\.0\.0|::):\d+$/.test(a);

/** What was read, said in a few short paragraphs. */
export function describe(r: Read, names?: Map<number, string>): string {
  const out: string[] = [`This looks like ${r.title}.`];
  if (r.procs) {
    const ps = r.procs;
    if (ps.length) {
      const g = groups(ps), memSum = ps.reduce((s, p) => s + (p.mem ?? 0), 0);
      out[0] += ` ${ps.length} processes${memSum ? `; their memory adds up to ${memText(memSum)}, though memory they share is counted in each, so the real total is lower` : ''}.`;
      const big = g.filter(x => x.mem > 0).slice(0, 5);
      if (big.length) out.push(`Using the most memory:\n${big.map(x => `- ${x.name}${x.n > 1 ? ` (${x.n} processes)` : ''}: ${memText(x.mem)}${tag(x.name, r.os)}`).join('\n')}`);
      else { const busy = g.filter(x => x.cpu > 0).slice(0, 5); if (busy.length) out.push(`Using the most CPU:\n${busy.map(x => `- ${x.name}: ${Math.round(x.cpu * 10) / 10}%${tag(x.name, r.os)}`).join('\n')}`); }
      const flags = procFlags(r);
      if (flags.length) out.push(`Worth a look:\n${flags.map(f => `- ${f}`).join('\n')}`);
    }
  }
  if (r.conns) {
    const cs = r.conns, listen = cs.filter(c => c.state === 'LISTENING' || (c.proto.startsWith('UDP') && !c.state));
    const est = cs.filter(c => c.state === 'ESTABLISHED'), tw = cs.filter(c => c.state === 'TIME_WAIT').length, cw = cs.filter(c => c.state === 'CLOSE_WAIT'), syn = cs.filter(c => c.state === 'SYN_SENT');
    out[0] += ` ${listen.length} listening, ${est.length} connected${tw ? `, ${tw} closing (TIME_WAIT, normal)` : ''}.`;
    const ports = [...new Map(listen.filter(c => c.proto.startsWith('TCP')).map(c => [portOf(c.local), c])).values()].sort((a, b) => portOf(a.local) - portOf(b.local));
    if (ports.length) out.push(`Listening (TCP):\n${ports.slice(0, 12).map(c => { const p = portOf(c.local), k = PORTS[p], who = c.prog ?? (c.pid !== undefined ? names?.get(c.pid) : undefined); return `- ${p}${k ? ` ${k[1].split(':')[0]}` : ''}${everyone(c.local) ? ', open to every network' : /^(127\.|\[::1\]|::1)/.test(c.local) ? ', this computer only' : ''}${who ? `, ${who}` : c.pid !== undefined ? `, PID ${c.pid}` : ''}`; }).join('\n')}${ports.length > 12 ? `\n(and ${ports.length - 12} more)` : ''}`);
    const warn: string[] = [];
    for (const c of ports) {
      const p = portOf(c.local);
      if (!everyone(c.local)) continue;
      if (p === 3389) warn.push('Remote Desktop (3389) listens on every network: fine on a LAN behind a router, dangerous if this PC is reachable from the internet.');
      if (p === 23) warn.push('Telnet (23) is listening: it sends passwords in clear text. Use SSH instead.');
      if (p === 445 || p === 139) warn.push(`File sharing (${p}) is listening: normal on a home or office network, never expose it to the internet.`);
      if (p === 2375) warn.push('The Docker API without TLS (2375) is open: anyone who can reach it controls this machine.');
      if (p === 5900) warn.push('VNC (5900) is listening on every network: make sure it has a strong password and is not reachable from the internet.');
      if ([3306, 5432, 6379, 27017, 9200, 11211].includes(p)) warn.push(`${PORTS[p][1]} (${p}) listens on every network: databases should listen on 127.0.0.1 unless other machines need them.`);
    }
    if (cw.length >= 10) warn.push(`${cw.length} connections in CLOSE_WAIT: the other side closed them but the program here hasn't (${cw[0].prog ?? (cw[0].pid !== undefined ? names?.get(cw[0].pid) ?? `PID ${cw[0].pid}` : '?')}). That's a bug in it, and they pile up until restarted.`);
    if (syn.length >= 3) warn.push(`${syn.length} connections stuck in SYN_SENT: nothing answers them, so a firewall is dropping them or the far host is down (to ${[...new Set(syn.map(c => c.remote))].slice(0, 3).join(', ')}).`);
    const byRemote = new Map<string, number>(); for (const c of est) { const h = c.remote.replace(/:\d+$/, ''); byRemote.set(h, (byRemote.get(h) ?? 0) + 1); }
    const most = [...byRemote].sort((a, b) => b[1] - a[1])[0];
    if (most && most[1] >= 20) warn.push(`${most[1]} connections to ${most[0]}: one program talking a lot to one server.`);
    if (warn.length) out.push(`Worth a look:\n${[...new Set(warn)].map(w => `- ${w}`).join('\n')}`);
  }
  if (r.ifaces) {
    const rows: string[] = [], warn: string[] = [];
    for (const i of r.ifaces) {
      const v4s = i.addrs.filter(a => /^\d+\.\d+\.\d+\.\d+/.test(a));
      if (!i.addrs.length && i.up === false) continue;
      if (!i.addrs.length && r.kind === 'ipconfig') continue;
      const masked = v4s.map(a => (a.includes('/') || !i.mask ? a : `${a} / ${i.mask}`));
      rows.push(`- ${i.name}: ${masked.join(', ') || i.addrs.slice(0, 2).join(', ') || 'no address'}${i.gw?.filter(Boolean).length ? `, gateway ${i.gw.filter(Boolean).join(', ')}` : ''}${i.dns?.length ? `, DNS ${i.dns.join(', ')}` : ''}${i.up === false ? ' (down)' : ''}`);
      for (const a of v4s) {
        const ip = a.replace(/\s.*$/, '');
        if (/^169\.254\./.test(ip)) warn.push(`${i.name} has ${ip}, a self-assigned address: it asked for one by DHCP and nothing answered. Check the cable or Wi-Fi, and the router.`);
        const n = parseNet(ip.includes('/') ? ip : i.mask ? `${ip} ${i.mask}` : ip);
        for (const g of i.gw ?? []) {
          const gv = v4(g);
          if (n && gv !== null && n.len < 32) { const [ok, why] = gatewayCheck(n, gv); if (!ok) warn.push(`${i.name}: ${why}`); }
        }
      }
      if (i.mtu && i.mtu < 1500 && i.mtu !== 1280 && !/^(lo|tun|wg|tap|ppp|docker|veth|br-)/.test(i.name)) rows[rows.length - 1] += ` (MTU ${i.mtu})`;
    }
    const gws = r.ifaces.filter(i => i.gw?.some(Boolean));
    if (gws.length > 1) warn.push(`${gws.length} adapters have a default gateway (${gws.map(i => i.name).join(', ')}): Windows picks by metric, which can send traffic the wrong way (a VPN and Wi-Fi, for example).`);
    if (rows.length) out.push(rows.join('\n'));
    if (warn.length) out.push(`Worth a look:\n${warn.map(w => `- ${w}`).join('\n')}`);
  }
  if (r.routes) {
    const rs = r.routes, def = rs.filter(x => /^0\.0\.0\.0\/0$|^::\/0$/.test(x.net));
    out[0] += ` ${rs.length} route${rs.length > 1 ? 's' : ''}.`;
    out.push(rs.slice(0, 12).map(x => `- ${x.net}${x.via ? ` via ${x.via}` : ' directly connected'}${x.dev ? ` (${x.dev})` : ''}`).join('\n') + (rs.length > 12 ? `\n(and ${rs.length - 12} more)` : ''));
    if (!def.length) out.push('There is no default route: only the networks listed are reachable, so no internet from here.');
    else if (def.length > 1) out.push(`There are ${def.length} default routes; the one with the lowest metric wins (${[...def].sort((a, b) => (a.metric ?? 0) - (b.metric ?? 0))[0].via ?? 'direct'}).`);
    out.push('Ask which route an address takes, such as "which route does 8.8.8.8 take?".');
  }
  if (r.disks) {
    const ds = [...r.disks].sort((a, b) => b.pct - a.pct);
    out.push(ds.slice(0, 8).map(d => `- ${d.on}: ${d.pct}% used, ${d.avail} free of ${d.size}`).join('\n'));
    const full = ds.filter(d => d.pct >= 90);
    if (full.length) out.push(`Nearly full: ${full.map(d => d.on).join(', ')}. Over about 95% programs start failing to write (logs, databases, updates). Find what takes the space with: sudo du -xh ${full[0].on} --max-depth=1 | sort -h`);
  }
  if (r.facts?.length) {
    const shown = r.facts.filter(([k]) => !k.startsWith('_'));
    out.push(shown.map(([k, v]) => `${k}: ${v}`).join('\n'));
    const extra = factNotes(r);
    if (extra.length) out.push(extra.join('\n'));
  }
  if (r.cut) out.push(`The paste was long, so only its first ${r.cut.toLocaleString('en-US')} lines were read.`);
  return out.join('\n\n');
}
function tag(name: string, os: Read['os']): string {
  const i = procInfo(name, os === 'windows' ? 'windows' : os === 'linux' ? 'linux' : 'any');
  if (!i) return '';
  return i.verdict === 'suspicious' ? ' (suspicious name)' : ` (${i.what.split(/[:;(]/)[0].trim()})`;
}
function factNotes(r: Read): string[] {
  const f = new Map(r.facts), out: string[] = [];
  if (r.kind === 'free') { const p = Number(f.get('_availPct')); if (p < 10) out.push(`Only ${p}% of memory is available: programs will be slow, swap heavily, or be ended by the OOM killer.`); else out.push('"Available" is what counts: Linux fills spare memory with cache and gives it back when programs need it.'); }
  if (r.kind === 'systeminfo') {
    const tot = num((f.get('Total Physical Memory') ?? '').replace(/\s*MB.*/, '')), av = num((f.get('Available Physical Memory') ?? '').replace(/\s*MB.*/, ''));
    if (tot && av && av / tot < 0.1) out.push(`Only ${Math.round(100 * av / tot)}% of memory is free right now.`);
    const boot = f.get('System Boot Time'); if (boot) out.push(`Last started ${boot}. A restart now and then clears leaks and finishes updates.`);
  }
  if (r.kind === 'ping') {
    const j = Number(f.get('_jitter')), a = Number(f.get('_avg')), lost = /\((\d+)% lost\)/.exec(f.get('Replies') ?? '');
    if (lost && Number(lost[1]) === 100) out.push('Nothing answered: the host is down, a firewall blocks ping (many do), or there is no route to it.');
    else if (lost && Number(lost[1]) > 0) out.push('Some replies were lost: a weak Wi-Fi signal, a busy link or a failing cable. A few percent is enough to make calls and games stutter.');
    if (a > 150) out.push('Over 150 ms is slow: fine for browsing, noticeable on calls and games.');
    if (j > 50) out.push(`Replies vary by ${j} ms: an unsteady link (Wi-Fi interference or a congested connection).`);
  }
  if (r.kind === 'top') { const l = /^([\d.]+)/.exec(f.get('Load (1, 5, 15 min)') ?? ''); if (l) out.push(`A load of ${l[1]} means about that many tasks were running or waiting; compare it with the number of CPUs (nproc). Waiting on disk (wa) above 10% points at a slow disk.`); }
  return out;
}

/* ---------- kept for questions about it ---------- */

export function keep(r: Read): void {
  const slim: Read = { ...r, procs: r.procs?.slice(0, 1500), conns: r.conns?.slice(0, 1500), routes: r.routes?.slice(0, 500) };
  try { session.setItem(KEY, JSON.stringify(slim)); } catch { /* too big to keep: only this reply knows it */ }
  if (r.procs?.length) { try { session.setItem(`${KEY}.procs`, JSON.stringify(r.procs.slice(0, 1500).map(p => [p.pid, p.name]))); } catch { /* not kept */ } }
}
export function kept(): Read | null {
  try { const s = session.getItem(KEY); return s ? JSON.parse(s) as Read : null; } catch { return null; }
}
/** PID to name, from the last process list pasted (so a netstat paste afterwards names its PIDs). */
export function keptNames(): Map<number, string> | undefined {
  try { const s = session.getItem(`${KEY}.procs`); return s ? new Map(JSON.parse(s) as [number, string][]) : undefined; } catch { return undefined; }
}
export function forget(): void { try { session.removeItem(KEY); session.removeItem(`${KEY}.procs`); } catch { /* nothing kept */ } }

/** Routes as the route lookup needs them. */
export const routeList = (r: Read): Route[] => (r.routes ?? []).flatMap(x => { const n = parseNet(x.net); return n ? [{ net: n, via: x.via, dev: x.dev, metric: x.metric, line: x.net }] : []; });
