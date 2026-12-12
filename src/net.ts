// Networking basics every app's Ask stands on. All of it is worked out exactly, never guessed, and none of it is
// app-specific (vendor CLIs and log formats come through the host):
//   1. finding network things in text: IPv4, IPv6, CIDR, masks, MAC addresses, ports, interfaces, rates and sizes;
//   2. subnet maths: network, broadcast, host range, how many hosts, same subnet, masks, splitting, sizing;
//   3. speed and size: bits and bytes, Mbps and MB/s, how long a transfer takes, what speed it needs;
//   4. special addresses: private, loopback, link-local (DHCP did not answer), CGNAT, multicast, documentation.
// Sources: RFC 791, 1918, 3021, 3927, 4291, 4193, 5737, 5952, 6598, 6890, 3849 and IEEE 802 (public standards).

/* ---------- IPv4 ---------- */

export type V4Problem = 'parts' | 'range' | 'zero';

/** An IPv4 address as a 32-bit number, or why it is not one. */
export function v4(s: string): { n: number } | { bad: V4Problem; part?: string } {
  const p = s.trim().split('.');
  if (p.length !== 4 || p.some(x => !/^\d{1,3}$/.test(x))) return { bad: 'parts' };
  for (const x of p) {
    if (Number(x) > 255) return { bad: 'range', part: x };
    if (x.length > 1 && x[0] === '0') return { bad: 'zero', part: x };
  }
  return { n: p.reduce((a, x) => a * 256 + Number(x), 0) };
}
export const v4n = (s: string): number | null => { const r = v4(s); return 'n' in r ? r.n : null; };
export const v4s = (n: number) => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.');

/** The mask of a prefix length, as a number: /24 is 255.255.255.0. */
export const maskOf = (len: number) => (len === 0 ? 0 : (0xffffffff << (32 - len)) >>> 0);

/** A dotted mask's prefix length (255.255.255.192 is 26), or null when its ones are not all on the left. */
export function lenOfMask(s: string): number | null {
  const n = v4n(s);
  if (n === null) return null;
  for (let len = 0; len <= 32; len++) if (maskOf(len) === n) return len;
  return null;
}
/** A wildcard (inverse) mask's prefix length: 0.0.0.255 is 24. */
export function lenOfWildcard(s: string): number | null {
  const n = v4n(s);
  if (n === null) return null;
  for (let len = 0; len <= 32; len++) if ((~maskOf(len) >>> 0) === n) return len;
  return null;
}

export interface V4Net { address: string; len: number; network: string; broadcast: string; first: string; last: string; hosts: number; total: number; mask: string; wildcard: string; isNetwork: boolean }

/** Everything about an IPv4 address and its prefix length. /31 has two usable addresses (RFC 3021), /32 is one host. */
export function v4net(address: string, len: number): V4Net | null {
  const a = v4n(address);
  if (a === null || !Number.isInteger(len) || len < 0 || len > 32) return null;
  const m = maskOf(len), net = (a & m) >>> 0, bc = (net | (~m >>> 0)) >>> 0, total = 2 ** (32 - len);
  const first = len >= 31 ? net : net + 1, last = len >= 31 ? bc : bc - 1;
  return { address: v4s(a), len, network: v4s(net), broadcast: v4s(bc), first: v4s(first), last: v4s(last), hosts: len === 32 ? 1 : len === 31 ? 2 : total - 2, total, mask: v4s(m), wildcard: v4s(~m >>> 0), isNetwork: a === net };
}

/** "10.0.0.0/24", "10.0.0.0 255.255.255.0", "10.0.0.0 mask 255.255.255.0", "10.0.0.0 0.0.0.255" (wildcard) → address and length. */
export function v4cidr(s: string): { address: string; len: number } | null {
  let r = /^\s*(\d{1,3}(?:\.\d{1,3}){3})\s*\/\s*(\d{1,2})\s*$/.exec(s);
  if (r) { const len = Number(r[2]); return v4n(r[1]) !== null && len <= 32 ? { address: r[1], len } : null; }
  r = /^\s*(\d{1,3}(?:\.\d{1,3}){3})\s+(?:(?:net)?mask\s+|wildcard\s+)?(\d{1,3}(?:\.\d{1,3}){3})\s*$/i.exec(s);
  if (!r || v4n(r[1]) === null) return null;
  const len = /wildcard/i.test(s) ? lenOfWildcard(r[2]) : lenOfMask(r[2]) ?? (/^0\./.test(r[2]) ? lenOfWildcard(r[2]) : null);
  return len === null ? null : { address: r[1], len };
}

/** Whether an IPv4 address is inside a network. */
export function v4in(address: string, network: string, len: number): boolean | null {
  const a = v4n(address), n = v4n(network);
  if (a === null || n === null || len < 0 || len > 32) return null;
  return ((a & maskOf(len)) >>> 0) === ((n & maskOf(len)) >>> 0);
}

/** The smallest IPv4 prefix that holds this many hosts (it keeps the network and broadcast addresses aside). */
export function lenForHosts(hosts: number): number | null {
  if (!Number.isFinite(hosts) || hosts < 1) return null;
  if (hosts === 1) return 32;
  if (hosts === 2) return 30;
  for (let len = 30; len >= 0; len--) if (2 ** (32 - len) - 2 >= hosts) return len;
  return null;
}

/** A network cut into equal parts of a longer prefix: 10.0.0.0/24 into /26 is four. At most `max` are listed. */
export function v4split(address: string, len: number, into: number, max = 16): { nets: string[]; count: number } | null {
  const n = v4net(address, len);
  if (!n || into < len || into > 32) return null;
  const count = 2 ** (into - len), step = 2 ** (32 - into), base = v4n(n.network)!;
  const nets: string[] = [];
  for (let i = 0; i < Math.min(count, max); i++) nets.push(`${v4s(base + i * step)}/${into}`);
  return { nets, count };
}

/* ---------- IPv6 ---------- */

/** An IPv6 address as a 128-bit number, or null when it is not one. Takes "::", and a dotted IPv4 tail. */
export function v6(s: string): bigint | null {
  let t = s.trim().toLowerCase().replace(/^\[|\]$/g, '');
  t = t.replace(/%[\w.]+$/, '');
  if (!/^[0-9a-f:.]+$/.test(t) || !t.includes(':')) return null;
  const tail = /(\d{1,3}(?:\.\d{1,3}){3})$/.exec(t);
  if (tail) {
    const n = v4n(tail[1]);
    if (n === null) return null;
    t = t.slice(0, -tail[1].length) + `${(n >>> 16).toString(16)}:${(n & 0xffff).toString(16)}`;
  }
  if (t.includes('.')) return null;
  const halves = t.split('::');
  if (halves.length > 2) return null;
  const part = (h: string) => (h === '' ? [] : h.split(':'));
  const left = part(halves[0]), right = halves.length === 2 ? part(halves[1]) : [];
  const groups = halves.length === 2 ? [...left, ...new Array(8 - left.length - right.length).fill('0'), ...right] : left;
  if (groups.length !== 8 || (halves.length === 2 && left.length + right.length > 7)) return null;
  if (groups.some(g => !/^[0-9a-f]{1,4}$/.test(g))) return null;
  return groups.reduce((a, g) => (a << 16n) | BigInt(parseInt(g, 16)), 0n);
}

const groupsOf = (n: bigint) => Array.from({ length: 8 }, (_, i) => Number((n >> BigInt(16 * (7 - i))) & 0xffffn));

/** An IPv6 address written in full: 2001:0db8:0000:0000:0000:0000:0000:0001. */
export const v6full = (n: bigint) => groupsOf(n).map(g => g.toString(16).padStart(4, '0')).join(':');

/** An IPv6 address written the standard short way (RFC 5952): lower case, no leading zeros, the longest run of
 *  two or more zero groups as "::" (the first one when two runs are as long). */
export function v6short(n: bigint): string {
  const g = groupsOf(n);
  let best = -1, bestLen = 0;
  for (let i = 0; i < 8;) {
    if (g[i] !== 0) { i++; continue; }
    let j = i;
    while (j < 8 && g[j] === 0) j++;
    if (j - i > bestLen && j - i >= 2) { best = i; bestLen = j - i; }
    i = j;
  }
  const hex = g.map(x => x.toString(16));
  if (best < 0) return hex.join(':');
  return `${hex.slice(0, best).join(':')}::${hex.slice(best + bestLen).join(':')}`;
}

const mask6 = (len: number) => (len === 0 ? 0n : ((1n << 128n) - 1n) ^ ((1n << BigInt(128 - len)) - 1n));
export const v6in = (a: bigint, net: bigint, len: number) => (a & mask6(len)) === (net & mask6(len));
export const v6network = (a: bigint, len: number) => a & mask6(len);

/* ---------- 4. special addresses ---------- */

export interface Kind { kind: string; plain: string; rfc: string; private: boolean; reachable: boolean }

const K4: [string, number, Kind][] = [
  ['255.255.255.255', 32, { kind: 'limited broadcast', plain: 'sent to every device on this network segment, never routed', rfc: 'RFC 919', private: false, reachable: false }],
  ['0.0.0.0', 8, { kind: '"this network"', plain: '0.0.0.0 means "no address yet" or "any address"; it is never a real destination', rfc: 'RFC 1122', private: false, reachable: false }],
  ['10.0.0.0', 8, { kind: 'private', plain: 'for use inside a home or company network; not reachable from the internet', rfc: 'RFC 1918', private: true, reachable: false }],
  ['100.64.0.0', 10, { kind: 'shared (CGNAT)', plain: 'your ISP shares one public address among many customers (carrier-grade NAT); you cannot accept incoming connections on it', rfc: 'RFC 6598', private: true, reachable: false }],
  ['127.0.0.0', 8, { kind: 'loopback', plain: 'this same machine; traffic never leaves it', rfc: 'RFC 1122', private: true, reachable: false }],
  ['169.254.0.0', 16, { kind: 'link-local', plain: 'the device gave itself this address because no DHCP server answered. It usually means no working network address: check the cable or Wi-Fi, and the DHCP server or router', rfc: 'RFC 3927', private: true, reachable: false }],
  ['172.16.0.0', 12, { kind: 'private', plain: 'for use inside a home or company network; not reachable from the internet', rfc: 'RFC 1918', private: true, reachable: false }],
  ['192.0.0.0', 24, { kind: 'IETF protocol assignment', plain: 'set aside for protocol use, not for hosts', rfc: 'RFC 6890', private: true, reachable: false }],
  ['192.0.2.0', 24, { kind: 'documentation (TEST-NET-1)', plain: 'only for examples in documents; never used on a real network', rfc: 'RFC 5737', private: false, reachable: false }],
  ['192.168.0.0', 16, { kind: 'private', plain: 'for use inside a home or company network; not reachable from the internet', rfc: 'RFC 1918', private: true, reachable: false }],
  ['198.18.0.0', 15, { kind: 'benchmarking', plain: 'for testing network equipment in labs', rfc: 'RFC 2544', private: true, reachable: false }],
  ['198.51.100.0', 24, { kind: 'documentation (TEST-NET-2)', plain: 'only for examples in documents; never used on a real network', rfc: 'RFC 5737', private: false, reachable: false }],
  ['203.0.113.0', 24, { kind: 'documentation (TEST-NET-3)', plain: 'only for examples in documents; never used on a real network', rfc: 'RFC 5737', private: false, reachable: false }],
  ['224.0.0.0', 4, { kind: 'multicast', plain: 'one sender to a group of receivers (routing protocols, streaming); not a single device', rfc: 'RFC 5771', private: false, reachable: false }],
  ['240.0.0.0', 4, { kind: 'reserved', plain: 'set aside for future use; not usable on a normal network', rfc: 'RFC 1112', private: false, reachable: false }],
];
const PUBLIC4: Kind = { kind: 'public', plain: 'a normal internet address, reachable from anywhere unless a firewall blocks it', rfc: '', private: false, reachable: true };

/** What kind of IPv4 address this is, or null when it is not one. */
export function kind4(address: string): Kind | null {
  const a = v4n(address);
  if (a === null) return null;
  for (const [net, len, k] of K4) if (v4in(address, net, len)) return k;
  return PUBLIC4;
}

const K6: [string, number, Kind][] = [
  ['::', 128, { kind: 'unspecified', plain: '"no address yet"; never a real destination', rfc: 'RFC 4291', private: false, reachable: false }],
  ['::1', 128, { kind: 'loopback', plain: 'this same machine; traffic never leaves it', rfc: 'RFC 4291', private: true, reachable: false }],
  ['::ffff:0:0', 96, { kind: 'IPv4-mapped', plain: 'an IPv4 address written as IPv6', rfc: 'RFC 4291', private: false, reachable: false }],
  ['64:ff9b::', 96, { kind: 'NAT64', plain: 'an IPv4 address reached through an IPv6-to-IPv4 translator', rfc: 'RFC 6052', private: false, reachable: true }],
  ['2001:db8::', 32, { kind: 'documentation', plain: 'only for examples in documents; never used on a real network', rfc: 'RFC 3849', private: false, reachable: false }],
  ['fc00::', 7, { kind: 'unique local (private)', plain: "IPv6's private addresses, for use inside a network; not routed on the internet", rfc: 'RFC 4193', private: true, reachable: false }],
  ['fe80::', 10, { kind: 'link-local', plain: 'every IPv6 interface has one; it only works on the same link (cable or Wi-Fi segment) and is never routed', rfc: 'RFC 4291', private: true, reachable: false }],
  ['ff00::', 8, { kind: 'multicast', plain: 'one sender to a group of receivers; not a single device', rfc: 'RFC 4291', private: false, reachable: false }],
  ['2000::', 3, { kind: 'global unicast (public)', plain: 'a normal internet address, reachable from anywhere unless a firewall blocks it', rfc: 'RFC 4291', private: false, reachable: true }],
];

/** What kind of IPv6 address this is, or null when it is not one. */
export function kind6(address: string): Kind | null {
  const a = v6(address);
  if (a === null) return null;
  for (const [net, len, k] of K6) if (v6in(a, v6(net)!, len)) return k;
  return { kind: 'reserved', plain: 'not in any range given out for use today', rfc: 'RFC 4291', private: false, reachable: false };
}

/* ---------- 3. speed and size ---------- */

/** A data amount in bits, or a rate in bits per second. Bits are b, bytes are B. k M G T are powers of 1000 and
 *  Ki Mi Gi Ti powers of 1024. People write sizes in lower case ("a 4 gb file") meaning bytes, and rates in lower
 *  case ("50 mbps") meaning bits: both are read that way, and `guessed` says so. */
export interface Quantity { bits: number; rate: boolean; unit: string; guessed?: string }

const PFX: Record<string, number> = { '': 1, k: 1e3, K: 1e3, m: 1e6, M: 1e6, g: 1e9, G: 1e9, t: 1e12, T: 1e12, ki: 1024, Ki: 1024, KI: 1024, mi: 1024 ** 2, Mi: 1024 ** 2, MI: 1024 ** 2, gi: 1024 ** 3, Gi: 1024 ** 3, GI: 1024 ** 3, ti: 1024 ** 4, Ti: 1024 ** 4, TI: 1024 ** 4 };
const NUM = String.raw`(\d+(?:[.,]\d+)*)`;
const UNIT = String.raw`([kKmMgGtT]?(?:[iI](?=[bB]))?)(bits?|bytes?|[bB])(ps|\/s|\/sec)?`;
export const QTY = new RegExp(String.raw`${NUM}\s*${UNIT}(?![a-zA-Z])`, 'g');

export function quantity(num: string, pfx: string, base: string, per?: string): Quantity | null {
  const v = Number(num.replace(/,(?=\d{3}\b)/g, '').replace(/,/g, '.'));
  const p = PFX[pfx];
  if (!Number.isFinite(v) || p === undefined) return null;
  const rate = !!per, word = /^bits?$/i.test(base) ? 'bit' : /^bytes?$/i.test(base) ? 'byte' : base;
  let isBit: boolean, guessed: string | undefined;
  if (word === 'bit') isBit = true;
  else if (word === 'byte' || word === 'B') isBit = false;
  else if (rate ? /^[mgt]$/.test(pfx) : /^[kmgt]$/.test(pfx)) {
    /* all lower case ("4 gb", "50 mbps"): a rate means bits, a size means bytes */
    isBit = rate;
    const P = pfx === 'k' ? 'k' : pfx.toUpperCase();
    guessed = rate ? `"${num} ${pfx}b${per}" is read as ${P}bps (bits); ${P}B/s with a capital B would be bytes` : `"${num} ${pfx}b" is read as ${P}B (bytes); ${P}b with a small b would be bits`;
  } else isBit = true;
  const shown = pfx.length === 2 ? `${pfx[0].toUpperCase()}i` : pfx === 'k' || pfx === 'K' ? 'k' : pfx.toUpperCase();
  return { bits: v * p * (isBit ? 1 : 8), rate, unit: `${shown}${isBit ? 'b' : 'B'}${rate ? (isBit ? 'ps' : '/s') : ''}`, guessed };
}

/** Every quantity in a text, in order. */
export function quantities(text: string): (Quantity & { text: string })[] {
  const out: (Quantity & { text: string })[] = [];
  for (const m of text.matchAll(QTY)) {
    const q = quantity(m[1], m[2], m[3], m[4]);
    if (q) out.push({ ...q, text: m[0] });
  }
  return out;
}

const trim = (v: number, d = 2) => String(Number(v.toFixed(d)));
/** Bits per second in the usual way: 6.25 MB/s is 50 Mbps. */
export function rateText(bps: number): string {
  const u = [[1e12, 'Tbps'], [1e9, 'Gbps'], [1e6, 'Mbps'], [1e3, 'kbps']] as const;
  for (const [f, n] of u) if (bps >= f) return `${trim(bps / f)} ${n}`;
  return `${trim(bps)} bps`;
}
export function bytesRateText(bps: number): string {
  const B = bps / 8, u = [[1e12, 'TB/s'], [1e9, 'GB/s'], [1e6, 'MB/s'], [1e3, 'kB/s']] as const;
  for (const [f, n] of u) if (B >= f) return `${trim(B / f)} ${n}`;
  return `${trim(B)} B/s`;
}
export function sizeText(bits: number): string {
  const B = bits / 8, u = [[1e12, 'TB'], [1e9, 'GB'], [1e6, 'MB'], [1e3, 'kB']] as const;
  for (const [f, n] of u) if (B >= f) return `${trim(B / f)} ${n}`;
  return `${trim(B)} bytes`;
}
/** Seconds as "1 h 11 min", "11 min 12 s", "0.8 s". */
export function durationText(s: number): string {
  if (s < 10) return `${trim(s, 1)} s`;
  const r = Math.round(s), d = Math.floor(r / 86400), h = Math.floor((r % 86400) / 3600), m = Math.floor((r % 3600) / 60), x = r % 60;
  if (d) return `${d} day${d > 1 ? 's' : ''}${h ? ` ${h} h` : ''}`;
  if (h) return `${h} h${m ? ` ${m} min` : ''}`;
  if (m) return `${m} min${x ? ` ${x} s` : ''}`;
  return `${x} s`;
}

/** A time in a text: "30 minutes", "2 h", "1.5 hours", "90 s". */
export function seconds(text: string): number | null {
  const r = /(\d+(?:\.\d+)?)\s*(s|sec|secs|seconds?|m|min|mins|minutes?|h|hr|hrs|hours?|d|days?)\b/i.exec(text);
  if (!r) return null;
  const v = Number(r[1]), u = r[2].toLowerCase();
  return v * (u.startsWith('s') ? 1 : u.startsWith('m') ? 60 : u.startsWith('h') ? 3600 : 86400);
}

/* ---------- 1. finding network things in text ---------- */

export type ThingKind = 'ipv4' | 'ipv4-cidr' | 'ipv6' | 'ipv6-cidr' | 'mac' | 'port' | 'interface' | 'rate' | 'size';
export interface Thing { kind: ThingKind; text: string; at: number; value: string }

/** The network things in a text, in the order they appear. Version numbers (2.9.6), dates and clock times are not
 *  addresses; a MAC is six pairs of hex (or three groups of four, Cisco-style). */
export function things(text: string): Thing[] {
  const out: Thing[] = [];
  const taken: [number, number][] = [];
  const free = (a: number, b: number) => !taken.some(([x, y]) => a < y && b > x);
  const add = (kind: ThingKind, at: number, t: string, value: string) => { if (free(at, at + t.length)) { out.push({ kind, text: t, at, value }); taken.push([at, at + t.length]); } };
  /* MAC addresses first: they look a little like IPv6 */
  for (const m of text.matchAll(/(?<![\w:.-])(?:[0-9a-f]{2}([:-])(?:[0-9a-f]{2}\1){4}[0-9a-f]{2}|[0-9a-f]{4}\.[0-9a-f]{4}\.[0-9a-f]{4})(?![\w:.-])/gi)) {
    add('mac', m.index!, m[0], m[0].replace(/[^0-9a-f]/gi, '').toLowerCase().match(/../g)!.join(':'));
  }
  /* IPv6, with an optional prefix length, and [addr]:port */
  for (const m of text.matchAll(/(?<![\w:.])\[?((?:[0-9a-f]{0,4}:){2,7}(?:[0-9a-f]{0,4}|\d{1,3}(?:\.\d{1,3}){3}))(?:%[\w.]+)?(\]:\d{1,5}(?!\d)|\])?(?:\/(\d{1,3})(?!\d))?(?![\w:])/gi)) {
    const n = v6(m[1]);
    if (n === null || !/::|(?:[0-9a-f]{1,4}:){7}/i.test(m[1])) continue;
    if (m[3] !== undefined && Number(m[3]) > 128) continue;
    const port = m[2]?.startsWith(']:') ? m[2].slice(2) : null, whole = port ? m[0].slice(0, -port.length - 1) : m[0];
    add(m[3] !== undefined ? 'ipv6-cidr' : 'ipv6', m.index!, whole, m[3] !== undefined ? `${v6short(n)}/${m[3]}` : v6short(n));
    if (port && Number(port) <= 65535) add('port', m.index! + m[0].length - port.length, port, port);
  }
  /* IPv4: exactly four parts, each 0-255; with /len, a mask, or :port */
  for (const m of text.matchAll(/(?<![\d.])(\d{1,3}(?:\.\d{1,3}){3})(?![\d]|\.\d)(?:\/(\d{1,2})(?!\d)|:(\d{1,5})(?!\d))?/g)) {
    if (v4n(m[1]) === null) continue;
    if (m[2] !== undefined) { if (Number(m[2]) <= 32) add('ipv4-cidr', m.index!, m[0], `${m[1]}/${m[2]}`); continue; }
    add('ipv4', m.index!, m[1], m[1]);
    if (m[3] !== undefined && Number(m[3]) <= 65535) add('port', m.index! + m[1].length + 1, m[3], m[3]);
  }
  /* ports said in words: "port 443", "tcp/22", "udp 53" */
  for (const m of text.matchAll(/\b(?:ports?\s+|(?:tcp|udp)[\/\s]+)(\d{1,5})\b/gi)) {
    if (Number(m[1]) <= 65535) add('port', m.index! + m[0].length - m[1].length, m[1], m[1]);
  }
  /* interfaces: eth0, ens33, wlan0, enp3s0, lo, Gi0/1, GigabitEthernet0/0/1, xe-0/0/0, ae1, and slot/mda/port (1/1/1, 1/1/c2/1, esat-1/1/1) */
  for (const m of text.matchAll(/(?<![\w/.-])((?:eth|ens|enp|eno|wlan|wlp|wwan|lo|ae|bond|br|vlan|tun|tap|wg|ppp)\d[\w.]*|(?:(?:Ten|Forty|Hundred|TwentyFive)?Gigabit|Fast)?Ethernet\d+(?:\/\d+){1,3}(?:\.\d+)?|(?:Gi|Te|Fa|Hu|Fo|Tw)\d+(?:\/\d+){1,3}(?:\.\d+)?|(?:ge|xe|et|fe)-\d+\/\d+\/\d+(?:\.\d+)?|(?:esat-)?\d{1,2}\/\d{1,2}(?:\/c?\d{1,2}){1,2})(?![\w/.-])/g)) {
    add('interface', m.index!, m[1], m[1]);
  }
  for (const m of text.matchAll(QTY)) {
    const q = quantity(m[1], m[2], m[3], m[4]);
    if (q && /[bB]/.test(m[3])) add(q.rate ? 'rate' : 'size', m.index!, m[0], String(q.bits));
  }
  return out.sort((a, b) => a.at - b.at);
}

/* ---------- answers ---------- */

const plural = (n: number, w: string) => `${n.toLocaleString('en-US')} ${n === 1 ? w : /s$/.test(w) ? `${w}es` : `${w}s`}`;
const IP4 = String.raw`\d{1,3}(?:\.\d{1,3}){3}`;
const IP6 = String.raw`[0-9a-fA-F:]*:[0-9a-fA-F:.]+`;

/** Why a dotted address is not an IPv4 address, in plain words. */
function whyNot4(s: string): string | null {
  const r = v4(s);
  if ('n' in r) return null;
  if (r.bad === 'range') return `${s} is not a valid IPv4 address: ${r.part} is more than 255, and each of the four parts must be 0 to 255.`;
  if (r.bad === 'zero') return `${s} is not a clean IPv4 address: ${r.part} has a leading zero, which some systems read as octal (a different number). Write it without the zero.`;
  return `${s} is not an IPv4 address: it needs exactly four parts, each 0 to 255.`;
}

function about4(n: V4Net, asked: string): string {
  const k = kind4(n.address)!;
  const lines = [
    `${asked}: network ${n.network}/${n.len}, mask ${n.mask}.`,
    n.len >= 31
      ? `${n.len === 32 ? 'A single host' : 'A point-to-point link (RFC 3021)'}: ${n.first}${n.len === 31 ? ` and ${n.last}` : ''}, ${plural(n.hosts, 'usable address')}.`
      : `Usable hosts ${n.first} to ${n.last} (${plural(n.hosts, 'host')}), broadcast ${n.broadcast}.`,
    `Wildcard ${n.wildcard}. ${k.kind === 'public' ? 'Public range.' : `${k.kind[0].toUpperCase()}${k.kind.slice(1)} range (${k.rfc}).`}`,
  ];
  if (!n.isNetwork && n.len < 31) lines.push(`${n.address} is ${n.address === n.broadcast ? 'the broadcast address' : 'a host'} in it, not the network address.`);
  return lines.join('\n');
}

function aboutKind(addr: string): string | null {
  const k4 = kind4(addr);
  if (k4) return k4.kind === 'public' ? `${addr} is a public IPv4 address: ${k4.plain}.` : `${addr} is a${/^[aeiou"]/i.test(k4.kind) ? 'n' : ''} ${k4.kind} address (${k4.rfc}): ${k4.plain}.`;
  const k6 = kind6(addr);
  if (k6) { const n = v6(addr)!; return `${v6short(n)} is a${/^[aeiou]/i.test(k6.kind) ? 'n' : ''} ${k6.kind} IPv6 address (${k6.rfc}): ${k6.plain}.`; }
  return null;
}

/** An answer to a networking question that can be worked out exactly, or null when the text is not one. */
export function netAnswer(text: string, note: (s: string) => void = () => undefined): string | null {
  const s = text.trim().replace(/[?!.]+$/, '').trim();
  if (!/\d|::|:[0-9a-f]/i.test(s) || s.length > 300) return null;
  let r: RegExpExecArray | null;

  /* a VLAN or MTU out of range, said as a fact: why it isn't kept */
  if ((r = /^(?:my|the|\p{Lu}[\p{L}\p{N}'-]*(?:\s+[\p{Lu}\p{N}][\p{L}\p{N}'-]*)?)(?:'s)?\s+(vlan(?:\s+id)?|mtu)\s+(?:is|=|:)\s+(\d+)$/iu.exec(s))) {
    const n = Number(r[2]), vlan = /^vlan/i.test(r[1]);
    if (vlan && (n < 1 || n > 4094)) return `VLAN ${n} can't be right: VLAN IDs run 1 to 4094 (0 and 4095 are reserved, IEEE 802.1Q). I haven't kept it.`;
    if (!vlan && (n < 68 || n > 65535)) return `An MTU of ${n} can't be right: IPv4 needs at least 68 bytes, and the most any link carries is 65535. I haven't kept it.`;
  }
  /* how many hosts in a /27 */
  if ((r = /^(?:how many (?:usable )?(?:hosts|addresses|ips|ip addresses)(?: are)? (?:in|on|does|for)(?: an?)?\s*\/(\d{1,3})(?: have| hold)?|\/(\d{1,3}) (?:hosts|host count|how many hosts))$/i.exec(s))) {
    const len = Number(r[1] ?? r[2]);
    if (len > 32) return len <= 128 ? `A /${len} is an IPv6 prefix: it has 2^${128 - len} addresses${len === 64 ? ' (the standard size of one IPv6 subnet)' : ''}.` : null;
    note('Worked out from the prefix length: 2^(32 - length) addresses, less the network and broadcast addresses.');
    const n = v4net('0.0.0.0', len)!;
    return len >= 31 ? `A /${len} has ${plural(n.hosts, 'usable address')}${len === 31 ? ' (a point-to-point link, RFC 3021)' : ''}.` : `A /${len} has ${plural(n.hosts, 'usable host')} (${n.total.toLocaleString('en-US')} addresses, less the network and broadcast). Mask ${n.mask}.`;
  }
  /* what prefix for 50 hosts */
  if ((r = /^(?:what|which)(?: size)? (?:subnet|prefix|mask|cidr)(?: size)?(?: do i need| should i use| is needed)? (?:for|to fit|to hold) (\d[\d,]*) (?:hosts|devices|addresses|ips|machines|users)$/i.exec(s))) {
    const h = Number(r[1].replace(/,/g, '')), len = lenForHosts(h);
    if (len === null) return `${h.toLocaleString('en-US')} hosts don't fit in one IPv4 subnet.`;
    const n = v4net('0.0.0.0', len)!;
    note('The smallest prefix whose usable hosts (addresses less network and broadcast) are at least the number asked.');
    return `A /${len} (mask ${n.mask}) holds ${plural(n.hosts, 'host')}, the smallest that fits ${h.toLocaleString('en-US')}.`;
  }
  /* mask ↔ prefix length */
  if ((r = /^(?:what is |what's |convert )?(?:the )?(?:mask|netmask|subnet mask)(?: for| of)? \/?(\d{1,2})$|^\/(\d{1,2}) (?:mask|netmask|subnet mask|in dotted|as a mask)$/i.exec(s))) {
    const len = Number(r[1] ?? r[2]);
    if (len > 32) return null;
    const n = v4net('0.0.0.0', len)!;
    return `/${len} is mask ${n.mask} (wildcard ${n.wildcard}).`;
  }
  if ((r = new RegExp(String.raw`^(?:what is |what's |convert )?(${IP4})(?: (?:mask|netmask))?(?: (?:in|to|as) (?:cidr|prefix|slash)| prefix length| cidr)$`, 'i').exec(s)) || (r = new RegExp(String.raw`^(?:what is |what's )?(?:the )?(?:cidr|prefix length)(?: for| of) (${IP4})$`, 'i').exec(s))) {
    const len = lenOfMask(r[1]);
    if (len !== null) return `${r[1]} is /${len}.`;
    const w = lenOfWildcard(r[1]);
    if (w !== null) return `${r[1]} is a wildcard mask, the inverse of /${w} (mask ${v4s(maskOf(w))}).`;
    return `${r[1]} is not a valid mask: a mask's ones must all be on the left (like 255.255.255.192).`;
  }
  /* is X in Y/len */
  if ((r = new RegExp(String.raw`^(?:is|does) (${IP4}) (?:in|inside|part of|belong to|within|fall in|on)(?: the)?(?: subnet| network| range)? (${IP4}(?:\s*\/\s*\d{1,2}|\s+(?:mask\s+)?${IP4}))$`, 'i').exec(s))) {
    const bad = whyNot4(r[1]); if (bad) return bad;
    const c = v4cidr(r[2]); if (!c) return `${r[2]} is not a network I can read: write it like 10.0.0.0/16 or 10.0.0.0 255.255.0.0.`;
    const n = v4net(c.address, c.len)!, yes = v4in(r[1], c.address, c.len);
    note(`Both masked with /${c.len} and compared.`);
    return yes ? `Yes. ${r[1]} is in ${n.network}/${c.len} (hosts ${n.first} to ${n.last}).` : `No. ${r[1]} is outside ${n.network}/${c.len}, which runs ${n.network} to ${n.broadcast}.`;
  }
  /* are X and Y in the same subnet (/len or mask) */
  if ((r = new RegExp(String.raw`^(?:are|is) (${IP4}) and (${IP4})(?: in| on)? (?:the )?same (?:subnet|network|lan)(?:\s*(?:with|using|at|for|in)?(?: an?| mask)?\s*(\/\s*\d{1,2}|${IP4}))?$|^(?:are|is) (${IP4}) and (${IP4}) (?:in|on) (?:the )?same (\/\s*\d{1,2})$`, 'i').exec(s))) {
    const a = r[1] ?? r[4], b = r[2] ?? r[5], m = r[3] ?? r[6];
    for (const x of [a, b]) { const bad = whyNot4(x); if (bad) return bad; }
    if (!m) return `That depends on the mask. Say it, like "are ${a} and ${b} in the same /24?"`;
    const len = m.startsWith('/') ? Number(m.slice(1).trim()) : lenOfMask(m);
    if (len === null || len > 32) return `${m} is not a valid mask.`;
    const na = v4net(a, len)!, nb = v4net(b, len)!;
    note(`Both masked with /${len} and compared.`);
    return na.network === nb.network ? `Yes. Both are in ${na.network}/${len}.` : `No. With /${len}, ${a} is in ${na.network}/${len} and ${b} is in ${nb.network}/${len}. They need a router between them.`;
  }
  /* split a network */
  if ((r = new RegExp(String.raw`^(?:split|divide|cut|subnet|break)\s+(${IP4}\s*\/\s*\d{1,2})\s+(?:in|into|to)\s+(?:(\d+)(?: (?:subnets|parts|pieces|networks|equal parts))?|\/(\d{1,2})s?)$`, 'i').exec(s))) {
    const c = v4cidr(r[1]); if (!c) return null;
    let into: number;
    if (r[3]) into = Number(r[3]);
    else {
      const parts = Number(r[2]), bits = Math.log2(parts);
      if (!Number.isInteger(bits) || parts < 1) return `Subnets split in powers of two (2, 4, 8, 16…), so ${parts} equal parts aren't possible. ${2 ** Math.ceil(Math.log2(Math.max(parts, 1)))} would be the next size up.`;
      into = c.len + bits;
    }
    const sp = v4split(c.address, c.len, into);
    if (!sp) return `/${into} is not inside /${c.len}: a split needs a longer prefix, up to /32.`;
    const per = v4net('0.0.0.0', into)!;
    return `${v4net(c.address, c.len)!.network}/${c.len} into /${into}: ${plural(sp.count, 'subnet')} of ${plural(per.hosts, 'host')} each.\n${sp.nets.join('\n')}${sp.count > sp.nets.length ? `\n… and ${(sp.count - sp.nets.length).toLocaleString('en-US')} more.` : ''}`;
  }
  /* IPv6: expand, compress */
  if ((r = new RegExp(String.raw`^(expand|compress|shorten|full(?: form of)?|short(?: form of)?|long(?: form of)?)\s+(${IP6})$`, 'i').exec(s))) {
    const n = v6(r[2]); if (n === null) return `${r[2]} is not a valid IPv6 address.`;
    return /^(?:expand|full|long)/i.test(r[1]) ? `${v6full(n)}` : `${v6short(n)} (the standard short form, RFC 5952).`;
  }
  /* rates and sizes */
  const rate = netRate(s, note);
  if (rate) return rate;
  /* an address or a network on its own, or asked about */
  const bare = s.replace(/^(?:what(?:'s| is)(?: an?| the)?|tell me about|explain|info(?: on| about)?|details (?:of|on|for)|subnet|calculate|calc|show)\s+/i, '').replace(/\s+(?:address|ip|subnet|network|range|mean|means)$/i, '').trim();
  const kindAsk = /^(?:is|what kind of (?:address|ip) is|what type of (?:address|ip) is)\s+(\S+)\s+(?:a\s+)?(private|public|valid|routable|local|reachable|loopback|real|an? (?:ip|address)|ok)?(?: address| ip)?$/i.exec(s);
  const one = kindAsk?.[1] ?? bare;
  const c4 = v4cidr(one);
  if (c4) return about4(v4net(c4.address, c4.len)!, `${c4.address}/${c4.len}`);
  if (new RegExp(String.raw`^${IP4}$`).test(one)) {
    const bad = whyNot4(one);
    if (bad) return bad;
    const what = kindAsk?.[2]?.toLowerCase();
    const k = kind4(one)!, said = aboutKind(one)!;
    if (what === 'valid' || what === 'real' || what === 'ok' || /^an? /.test(what ?? '')) return `Yes, it's a valid IPv4 address. ${said}`;
    if (what === 'private' || what === 'local') return `${k.private ? 'Yes' : 'No'}. ${said}`;
    if (what === 'public' || what === 'routable' || what === 'reachable') return `${k.reachable ? 'Yes' : 'No'}. ${said}`;
    return said;
  }
  const c6 = /^([0-9a-fA-F:.]+)\/(\d{1,3})$/.exec(one);
  if (c6) {
    const n = v6(c6[1]), len = Number(c6[2]);
    if (n === null || len > 128) return null;
    const net = v6network(n, len), k = kind6(c6[1])!;
    const size = len >= 64 ? `${len === 64 ? 'one standard IPv6 subnet (/64)' : `2^${128 - len} addresses`}` : `${(2n ** BigInt(64 - len)).toLocaleString('en-US')} /64 subnets`;
    return `${v6short(net)}/${len}: ${size}. Full network address ${v6full(net)}. ${k.kind[0].toUpperCase()}${k.kind.slice(1)} (${k.rfc}).`;
  }
  if (v6(one) !== null && one.includes(':')) {
    const what = kindAsk?.[2]?.toLowerCase(), k = kind6(one)!, said = aboutKind(one)!;
    if (what === 'private' || what === 'local') return `${k.private ? 'Yes' : 'No'}. ${said}`;
    if (what === 'public' || what === 'routable' || what === 'reachable') return `${k.reachable ? 'Yes' : 'No'}. ${said}`;
    if (what) return `Yes, it's a valid IPv6 address. ${said}`;
    return said;
  }
  if (kindAsk && /^\d{1,3}(?:\.\d{1,3}){1,4}$/.test(one)) return whyNot4(one);
  return null;
}

/** Speed and size: "50 Mbps in MB/s", "how long to download 4 GB at 50 Mbps", "what speed for 10 GB in 30 minutes",
 *  "how much in 1 hour at 20 Mbps". */
function netRate(s: string, note: (x: string) => void): string | null {
  const qs = quantities(s);
  if (!qs.length) return null;
  const rates = qs.filter(q => q.rate), sizes = qs.filter(q => !q.rate);
  const guess = qs.map(q => q.guessed).filter(Boolean) as string[];
  const g = () => (guess.length ? `\n(${guess[0][0].toUpperCase()}${guess[0].slice(1)}.)` : '');
  const OVER = 'Real transfers run a few percent slower than this (packet headers), and slower again on a busy link.';
  /* a time asked for */
  if (rates.length === 1 && sizes.length === 1 && /\b(?:how long|time|takes?|eta|download|upload|transfer|copy|send)\b/i.test(s)) {
    const t = sizes[0].bits / rates[0].bits;
    note(`Time = size in bits ÷ speed in bits per second: ${sizes[0].bits.toLocaleString('en-US')} ÷ ${rates[0].bits.toLocaleString('en-US')}.`);
    return `${sizes[0].text} at ${rates[0].text} takes about ${durationText(t)} at full speed (${bytesRateText(rates[0].bits)}).\n${OVER}${g()}`;
  }
  const secs = seconds(s.replace(QTY, ' '));
  /* a speed asked for */
  if (!rates.length && sizes.length === 1 && secs && /\b(?:speed|bandwidth|rate|fast|mbps|need)\b/i.test(s)) {
    const bps = sizes[0].bits / secs;
    note('Speed = size in bits ÷ time in seconds.');
    return `${sizes[0].text} in ${durationText(secs)} needs ${rateText(bps)} (${bytesRateText(bps)}) at the least, with nothing else using the link.${g()}`;
  }
  /* an amount asked for */
  if (rates.length === 1 && !sizes.length && secs && /\b(?:how much|how many|amount|data|download|transfer)\b/i.test(s)) {
    const bits = rates[0].bits * secs;
    note('Amount = speed in bits per second × time in seconds.');
    return `At ${rates[0].text} for ${durationText(secs)}: ${sizeText(bits)} at most.${g()}`;
  }
  /* a conversion */
  const conv = /\b(?:in|to|into|as|=)\s*(?:([kKmMgGtT]?[iI]?)(bits?|bytes?|[bB])(ps|\/s)?)\s*$/.exec(s);
  if (qs.length === 1 && conv && /\b(?:in|to|into|as|convert|=)\b/i.test(s)) {
    const target = quantity('1', conv[1], conv[2], conv[3]);
    if (!target || target.rate !== qs[0].rate) return qs[0].rate ? `${qs[0].text} is a speed; give a speed to convert it to (like MB/s or Mbps).` : `${qs[0].text} is a size; give a size to convert it to (like MB or GB).`;
    /* plain size to size ("5 MB to kB") is calc.ts's; here only speeds, bits against bytes, and 1024-based units */
    if (!qs[0].rate && /b$/.test(qs[0].unit) === /b$/.test(target.unit) && !/i/.test(qs[0].unit + target.unit)) return null;
    const v = qs[0].bits / target.bits;
    note(`Converted through bits: ${qs[0].text} = ${qs[0].bits.toLocaleString('en-US')} bits${qs[0].rate ? ' per second' : ''}. Bytes are 8 bits; k M G T are powers of 1000, Ki Mi Gi Ti powers of 1024.`);
    return `${qs[0].text} = ${trim(v, v < 1 ? 6 : 3)} ${target.unit}.${g()}`;
  }
  /* a speed on its own */
  if (qs.length === 1 && qs[0].rate && /^\s*(?:what(?:'s| is)\s+)?\d/.test(s) && s.replace(qs[0].text, '').trim().length < 12) {
    return `${qs[0].text} is ${rateText(qs[0].bits)}, or ${bytesRateText(qs[0].bits)} (8 bits to a byte).${g()}`;
  }
  return null;
}
