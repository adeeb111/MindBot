/* Rates, sizes and the arithmetic of links: transfer times, bit and byte units, packets a second at line rate, the
   room a packet leaves for data (MTU, headers, tunnels), IPv4 fragments, decibels, free-space path loss, thermal noise
   and fibre loss. Ported from Topogram's calculators (calc.py, calc_more.py), facts only.
   Rates use powers of 1000 (a 1 Gbps link is 10^9 bits a second). Sizes follow what is written: GB is 10^9 bytes,
   GiB is 2^30. */

const fmt = (n: number, d = 2) => (Number.isInteger(n) ? n : Number(n.toFixed(d))).toLocaleString('en-US', { maximumFractionDigits: d });

const PREFIX: Record<string, number> = { '': 1, k: 1e3, m: 1e6, g: 1e9, t: 1e12, p: 1e15 };
const BIN: Record<string, number> = { ki: 2 ** 10, mi: 2 ** 20, gi: 2 ** 30, ti: 2 ** 40, pi: 2 ** 50 };

/** "100 Mbps", "1.5 Gbit/s", "25 MB/s", "56k": bits a second, or null. */
export function rateOf(s: string): number | null {
  const m = /^\s*(\d+(?:\.\d+)?)\s*([kmgtp]i?)?\s*(bps|bits?\/s|bit\/sec|b\/s|bytes?\/s|byte\/sec|Bps|B\/s|bit|b)?\s*$/i.exec(s);
  if (!m || (!m[2] && !m[3])) return null;
  const p = (m[2] ?? '').toLowerCase(), mult = BIN[p] ?? PREFIX[p];
  if (mult === undefined) return null;
  const unit = m[3] ?? 'bps', bytes = /^(?:bytes?\/s|byte\/sec|Bps|B\/s)$/.test(unit);
  return Number(m[1]) * mult * (bytes ? 8 : 1);
}
/** "10 GB", "700 MiB", "1.2 TB", "64 bytes", "100 Mbit": bits, or null. */
export function sizeOf(s: string): number | null {
  const m = /^\s*(\d+(?:\.\d+)?)\s*([kmgtp]i?)?\s*(bytes?|b|bits?)\s*$/i.exec(s);
  if (!m) return null;
  const p = (m[2] ?? '').toLowerCase(), mult = BIN[p] ?? PREFIX[p];
  if (mult === undefined) return null;
  const bits = /^bits?$/i.test(m[3]) || m[3] === 'b';
  return Number(m[1]) * mult * (bits ? 1 : 8);
}
export function rateText(bps: number): string {
  const [n, u] = bps >= 1e12 ? [bps / 1e12, 'Tbps'] : bps >= 1e9 ? [bps / 1e9, 'Gbps'] : bps >= 1e6 ? [bps / 1e6, 'Mbps'] : bps >= 1e3 ? [bps / 1e3, 'kbps'] : [bps, 'bps'];
  return `${fmt(n, 3)} ${u}`;
}
export function bytesText(bits: number): string {
  const B = bits / 8;
  const [n, u] = B >= 1e12 ? [B / 1e12, 'TB'] : B >= 1e9 ? [B / 1e9, 'GB'] : B >= 1e6 ? [B / 1e6, 'MB'] : B >= 1e3 ? [B / 1e3, 'kB'] : [B, 'bytes'];
  return `${fmt(n, 2)} ${u}`;
}
export function timeText(sec: number): string {
  if (!Number.isFinite(sec)) return 'forever';
  if (sec < 1) return `${fmt(sec * 1000, 1)} ms`;
  if (sec < 60) return `${fmt(sec, 1)} seconds`;
  const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600), mi = Math.floor((sec % 3600) / 60), s = Math.round(sec % 60);
  const parts = [d && `${d} day${d > 1 ? 's' : ''}`, h && `${h} hour${h > 1 ? 's' : ''}`, mi && `${mi} minute${mi > 1 ? 's' : ''}`, !d && s && `${s} second${s > 1 ? 's' : ''}`].filter(Boolean);
  return parts.join(' ');
}
/** "2 hours", "30 min", "a day", "a month" (30 days): seconds, or null. */
export function durationOf(s: string): number | null {
  const m = /^\s*(an?|\d+(?:\.\d+)?)?\s*(ms|milliseconds?|s|secs?|seconds?|m|mins?|minutes?|h|hrs?|hours?|days?|weeks?|months?|years?)\s*$/i.exec(s);
  if (!m) return null;
  const n = !m[1] || /^an?$/i.test(m[1]) ? 1 : Number(m[1]), u = m[2].toLowerCase();
  const per = u === 'ms' || u.startsWith('milli') ? 0.001 : /^(s|secs?|seconds?)$/.test(u) ? 1 : /^(m|mins?|minutes?)$/.test(u) ? 60 : /^(h|hrs?|hours?)$/.test(u) ? 3600 : u.startsWith('day') ? 86400 : u.startsWith('week') ? 604800 : u.startsWith('month') ? 2592000 : 31536000;
  return n * per;
}

/** How long a transfer takes, with the payload a link really carries (about 94% of line rate over TCP/IPv4 on
 *  Ethernet with a 1500 MTU: 1448 bytes of data in every 1538 on the wire). */
export function transfer(bits: number, bps: number): string {
  const line = bits / bps, real = line / (1448 / 1538);
  return `${bytesText(bits)} at ${rateText(bps)} takes ${timeText(line)} at the full line rate. Over TCP on Ethernet (1500 MTU, timestamps on) about 94% of that is data, so expect about ${timeText(real)}, and longer on a busy or lossy link.`;
}
/** How much a steady rate moves in a given time. */
export const volume = (bps: number, sec: number) => `${rateText(bps)} for ${timeText(sec)} moves ${bytesText(bps * sec)}.`;

/* Ethernet: 7 preamble + 1 start + 12 inter-frame gap = 20 bytes on the wire around every frame; the frame itself is
   at least 64 bytes (with its 4-byte FCS) */
export const ETH_GAP = 20;
/** Frames a second a link carries at full rate for frames of this size (14 header + payload + 4 FCS, at least 64). */
export function wirePps(bps: number, frame: number): { pps: number; frame: number } {
  const f = Math.max(64, frame);
  return { pps: bps / ((f + ETH_GAP) * 8), frame: f };
}

/* the headers a packet carries, in bytes (fixed sizes; options left out) */
export const HEADERS: Record<string, [number, string]> = {
  ethernet: [18, 'Ethernet II: 14-byte header and 4-byte FCS (not counted in the MTU)'],
  vlan: [4, '802.1Q VLAN tag (outside the IP MTU, inside the frame)'],
  qinq: [8, 'QinQ, two 802.1Q tags'],
  mpls: [4, 'one MPLS label'],
  ipv4: [20, 'IPv4 header without options'],
  ipv6: [40, 'IPv6 header without extension headers'],
  tcp: [20, 'TCP header without options (add 12 for timestamps)'],
  udp: [8, 'UDP header'],
  icmp: [8, 'ICMP echo header'],
  pppoe: [8, 'PPPoE (6) and PPP (2): why DSL links use an MTU of 1492'],
  gre: [24, 'GRE over IPv4: outer IPv4 (20) and GRE (4)'],
  vxlan: [50, 'VXLAN over IPv4: outer Ethernet (14), IPv4 (20), UDP (8) and VXLAN (8)'],
  geneve: [50, 'Geneve over IPv4 without options, like VXLAN'],
  wireguard: [60, 'WireGuard over IPv4: IPv4 (20), UDP (8) and WireGuard (32); 80 over IPv6'],
  ipsec: [73, 'IPsec ESP tunnel with AES-CBC and SHA-1 at worst (IPv4 20, ESP 8, IV 16, padding up to 17, ICV 12); about 58 with AES-GCM'],
  ipip: [20, 'IP in IP: one more IPv4 header'],
  l2tp: [40, 'L2TPv2 over UDP/IPv4 with PPP'],
};
/** What is left for data in an MTU after the headers named ("1500 with tcp ipv4 pppoe"). */
export function payload(mtu: number, names: string[]): { left: number; used: [string, number][] } {
  const used: [string, number][] = [];
  for (const n of names) { const h = HEADERS[n]; if (h && n !== 'ethernet' && n !== 'vlan' && n !== 'qinq') used.push([n, h[0]]); }
  return { left: mtu - used.reduce((s, [, b]) => s + b, 0), used };
}

/** How an IPv4 packet of this total size is cut to fit an MTU: each fragment's data a multiple of 8, offsets in
 *  8-byte units. */
export function fragments(total: number, mtu: number, ihl = 20): { size: number; data: number; offset: number; more: boolean }[] | null {
  if (total <= mtu) return [{ size: total, data: total - ihl, offset: 0, more: false }];
  const per = Math.floor((mtu - ihl) / 8) * 8;
  if (per <= 0) return null;
  const out: { size: number; data: number; offset: number; more: boolean }[] = [];
  for (let at = 0, left = total - ihl; left > 0;) {
    const d = Math.min(per, left);
    left -= d;
    out.push({ size: d + ihl, data: d, offset: at / 8, more: left > 0 });
    at += d;
  }
  return out;
}

/* decibels */
export const dbmToMw = (dbm: number) => 10 ** (dbm / 10);
export const mwToDbm = (mw: number) => 10 * Math.log10(mw);
/** Free-space path loss in dB for a distance in km and a frequency in MHz (Friis). */
export const fspl = (km: number, mhz: number) => 20 * Math.log10(km) + 20 * Math.log10(mhz) + 32.44;
/** Thermal noise in dBm over a bandwidth in Hz, at 290 K, plus a receiver's noise figure. */
export const noise = (hz: number, nf = 0) => -174 + 10 * Math.log10(hz) + nf;
/** A parabolic dish's gain in dBi: diameter in metres, frequency in GHz, 55% efficient unless said. */
export const dishGain = (m: number, ghz: number, eff = 0.55) => 10 * Math.log10(eff * (Math.PI * m * ghz * 1e9 / 299792458) ** 2);
/* typical fibre attenuation, dB per km (ITU-T G.652 single-mode; OM3/OM4 multimode) */
export const FIBRE_DB_KM: Record<string, number> = { '1310': 0.35, '1550': 0.25, '1490': 0.3, '1625': 0.3, '850': 3.0, '1300': 1.0 };
/** Fibre link loss: the glass, then 0.5 dB a connector pair and 0.1 dB a splice (TIA-568 planning values). */
export function fibreLoss(km: number, nm: string, connectors = 2, splices = 0): { total: number; glass: number; per: number } | null {
  const per = FIBRE_DB_KM[nm];
  if (per === undefined) return null;
  const glass = km * per;
  return { total: glass + connectors * 0.5 + splices * 0.1, glass, per };
}

/** Bits a second of serialisation delay for a frame: how long one packet takes to put on the wire. */
export const serialisation = (bytes: number, bps: number) => (bytes * 8) / bps;
/** Bandwidth-delay product: what must be in flight to fill a link (the TCP window it needs). */
export const bdp = (bps: number, rttSec: number) => (bps * rttSec) / 8;
export { fmt };
