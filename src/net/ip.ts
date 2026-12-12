/* Addresses and networks, IPv4 and IPv6: what a subnet holds, splitting and joining networks, whether an address is in
   one, what kind of address it is, and which route a packet takes. Plain arithmetic, the same rules a router uses
   (RFC 791, 4291, 4632, 1918, 6598, 5737, 3849, 3927, 4193). Ported from Topogram's calculator (calc.py) and kept to
   facts: nothing here guesses.
   Loaded only for a question about addresses (net/ask.ts). Text stays ASCII, so the module's source stays small. */

export type Fam = 4 | 6;
export interface Net { fam: Fam; addr: bigint; len: number }

const BITS = (f: Fam) => (f === 4 ? 32 : 128);
const ONES = (n: number) => (1n << BigInt(n)) - 1n;
export const maskOf = (f: Fam, len: number): bigint => ONES(BITS(f)) ^ ONES(BITS(f) - len);
export const networkOf = (n: Net): bigint => n.addr & maskOf(n.fam, n.len);
export const lastOf = (n: Net): bigint => networkOf(n) | ONES(BITS(n.fam) - n.len);
export const sizeOf = (n: Net): bigint => 1n << BigInt(BITS(n.fam) - n.len);

/** "192.168.1.10" as a number, or null. Leading zeros are refused: "010" means octal to some tools and decimal to
 *  others, so it is not guessed. */
export function v4(s: string): bigint | null {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(s.trim());
  if (!m) return null;
  let out = 0n;
  for (const p of m.slice(1)) {
    if (p.length > 1 && p[0] === '0') return null;
    const n = Number(p);
    if (n > 255) return null;
    out = (out << 8n) | BigInt(n);
  }
  return out;
}
export const v4Text = (n: bigint): string => [24n, 16n, 8n, 0n].map(s => String((n >> s) & 255n)).join('.');

/** "2001:db8::1" (and "::ffff:192.0.2.1", and a zone such as "fe80::1%eth0") as a number, or null. */
export function v6(s: string): bigint | null {
  let t = s.trim().replace(/%[\w.-]+$/, '').toLowerCase();
  if (!/^[0-9a-f:.]+$/.test(t) || !t.includes(':')) return null;
  /* a dotted IPv4 tail is two groups */
  const tail = /^(.*:)(\d+\.\d+\.\d+\.\d+)$/.exec(t);
  if (tail) { const n = v4(tail[2]); if (n === null) return null; t = `${tail[1]}${(n >> 16n).toString(16)}:${(n & 0xffffn).toString(16)}`; }
  const halves = t.split('::');
  if (halves.length > 2) return null;
  const part = (x: string) => (x === '' ? [] : x.split(':'));
  const a = part(halves[0]), b = halves.length === 2 ? part(halves[1]) : [];
  if (halves.length === 1 && a.length !== 8) return null;
  if (halves.length === 2 && a.length + b.length > 7) return null;
  const groups = [...a, ...Array(8 - a.length - b.length).fill('0'), ...b];
  let out = 0n;
  for (const g of groups) { if (!/^[0-9a-f]{1,4}$/.test(g)) return null; out = (out << 16n) | BigInt(parseInt(g, 16)); }
  return out;
}
/** RFC 5952 text: lower case, the longest run of two or more zero groups as "::" (the first of equal runs). */
export function v6Text(n: bigint): string {
  const g = Array.from({ length: 8 }, (_, k) => Number((n >> BigInt(112 - 16 * k)) & 0xffffn));
  let best = -1, bestLen = 1;
  for (let k = 0; k < 8;) {
    if (g[k] !== 0) { k++; continue; }
    let e = k; while (e < 8 && g[e] === 0) e++;
    if (e - k > bestLen) { best = k; bestLen = e - k; }
    k = e;
  }
  const hx = (xs: number[]) => xs.map(x => x.toString(16)).join(':');
  return best < 0 ? hx(g) : `${hx(g.slice(0, best))}::${hx(g.slice(best + bestLen))}`;
}
export const v6Full = (n: bigint): string => Array.from({ length: 8 }, (_, k) => ((n >> BigInt(112 - 16 * k)) & 0xffffn).toString(16).padStart(4, '0')).join(':');
export const addrText = (f: Fam, n: bigint) => (f === 4 ? v4Text(n) : v6Text(n));
export const netText = (n: Net) => `${addrText(n.fam, networkOf(n))}/${n.len}`;

/** A dotted mask's prefix length ("255.255.255.192" is 26), or null when its ones are not all on the left. */
export function maskLen(s: string): number | null {
  const n = v4(s);
  if (n === null) return null;
  const inv = n ^ 0xffffffffn;
  if ((inv & (inv + 1n)) !== 0n) return null;
  let len = 32; for (let x = inv; x > 0n; x >>= 1n) len--;
  return len;
}
/** A wildcard (Cisco ACL "0.0.0.63") as a prefix length, or null. */
export function wildLen(s: string): number | null {
  const n = v4(s);
  return n === null ? null : maskLen(v4Text(n ^ 0xffffffffn));
}

/** "10.0.0.5/24", "10.0.0.5 255.255.255.0", "10.0.0.5 mask 255.255.255.0", "2001:db8::/32", a bare address (as /32
 *  or /128). Null when it is none of these. */
export function parseNet(s: string): Net | null {
  const t = s.trim();
  const m = /^([0-9a-fA-F:.%\w-]+?)(?:\s*\/\s*(\d{1,3})|\s+(?:(?:net)?mask\s+|subnet\s+mask\s+)?(\d+\.\d+\.\d+\.\d+))?$/.exec(t);
  if (!m) return null;
  const a4 = v4(m[1]);
  if (a4 !== null) {
    const len = m[2] !== undefined ? Number(m[2]) : m[3] !== undefined ? maskLen(m[3]) : 32;
    if (len === null || len > 32) return null;
    return { fam: 4, addr: a4, len };
  }
  if (m[3] !== undefined) return null;
  const a6 = v6(m[1]);
  if (a6 === null) return null;
  const len = m[2] !== undefined ? Number(m[2]) : 128;
  return len > 128 ? null : { fam: 6, addr: a6, len };
}

/* special ranges, most specific first: [family, network, length, what it is] */
const SPECIAL: [Fam, string, number, string][] = [
  [4, '255.255.255.255', 32, 'limited broadcast'],
  [4, '0.0.0.0', 32, 'unspecified'],
  [4, '0.0.0.0', 8, '"this network" (RFC 791), not for hosts'],
  [4, '127.0.0.0', 8, 'loopback'],
  [4, '169.254.0.0', 16, 'link-local (APIPA: no DHCP answer was received)'],
  [4, '10.0.0.0', 8, 'private (RFC 1918)'],
  [4, '172.16.0.0', 12, 'private (RFC 1918)'],
  [4, '192.168.0.0', 16, 'private (RFC 1918)'],
  [4, '100.64.0.0', 10, 'shared address space (carrier-grade NAT, RFC 6598)'],
  [4, '192.0.0.0', 24, 'IETF protocol assignments (RFC 6890)'],
  [4, '192.0.2.0', 24, 'documentation (TEST-NET-1, RFC 5737)'],
  [4, '198.51.100.0', 24, 'documentation (TEST-NET-2, RFC 5737)'],
  [4, '203.0.113.0', 24, 'documentation (TEST-NET-3, RFC 5737)'],
  [4, '198.18.0.0', 15, 'benchmarking (RFC 2544)'],
  [4, '192.88.99.0', 24, 'former 6to4 relay anycast (deprecated, RFC 7526)'],
  [4, '224.0.0.0', 24, 'multicast, local network control (not forwarded)'],
  [4, '239.0.0.0', 8, 'multicast, administratively scoped (organisation-local)'],
  [4, '224.0.0.0', 4, 'multicast'],
  [4, '240.0.0.0', 4, 'reserved (class E)'],
  [6, '::1', 128, 'loopback'],
  [6, '::', 128, 'unspecified'],
  [6, '::ffff:0:0', 96, 'IPv4-mapped'],
  [6, '64:ff9b::', 96, 'NAT64 well-known prefix (RFC 6052)'],
  [6, '2001::', 32, 'Teredo tunnelling'],
  [6, '2001:db8::', 32, 'documentation (RFC 3849)'],
  [6, '2002::', 16, '6to4'],
  [6, 'fe80::', 10, 'link-local'],
  [6, 'fc00::', 7, 'unique local (ULA, the IPv6 private range, RFC 4193)'],
  [6, 'ff02::', 16, 'multicast, link-local scope'],
  [6, 'ff00::', 8, 'multicast'],
  [6, '2000::', 3, 'global unicast'],
];
/** What kind of address this is: private, public, loopback, link-local, documentation… */
export function kindOf(f: Fam, a: bigint): string {
  for (const [fam, base, len, what] of SPECIAL) {
    if (fam !== f) continue;
    const b = fam === 4 ? v4(base)! : v6(base)!;
    if ((a & maskOf(f, len)) === b) return what;
  }
  return f === 4 ? 'public' : 'reserved by the IETF (not in global unicast)';
}
/** The old class of an IPv4 address (classes went out with CIDR in 1993, but people still ask). */
export function classOf(a: bigint): string {
  const top = Number(a >> 24n);
  return top < 128 ? 'A' : top < 192 ? 'B' : top < 224 ? 'C' : top < 240 ? 'D (multicast)' : 'E (reserved)';
}
const comma = (n: bigint) => n.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
export const count = (n: bigint): string => (n >= 1n << 64n ? `2^${n.toString(2).length - 1}` : comma(n));
const bin4 = (n: bigint) => [24n, 16n, 8n, 0n].map(s => ((n >> s) & 255n).toString(2).padStart(8, '0')).join('.');

/** Usable host addresses: all but the network and broadcast address, except /31 (two, point-to-point, RFC 3021) and
 *  /32 (the one). IPv6 has no broadcast: every address counts (the all-zeros one is the subnet-router anycast). */
export function usable(n: Net): bigint {
  const all = sizeOf(n);
  if (n.fam === 6) return all;
  return n.len >= 31 ? all : all - 2n;
}

export interface Row { k: string; v: string }
/** Everything about one subnet, as rows of a table. */
export function subnetRows(n: Net): Row[] {
  const net = networkOf(n), last = lastOf(n), rows: Row[] = [];
  const add = (k: string, v: string) => rows.push({ k, v });
  if (n.fam === 4) {
    const mask = maskOf(4, n.len);
    if (n.addr !== net || n.len < 32) add('Address', v4Text(n.addr));
    add('Network', `${v4Text(net)}/${n.len}`);
    add('Netmask', `${v4Text(mask)} (/${n.len})`);
    add('Wildcard', v4Text(mask ^ 0xffffffffn));
    if (n.len <= 30) {
      add('Broadcast', v4Text(last));
      add('Hosts', `${v4Text(net + 1n)} to ${v4Text(last - 1n)}`);
    } else if (n.len === 31) add('Hosts', `${v4Text(net)} and ${v4Text(last)} (a /31 point-to-point link, RFC 3021: no network or broadcast address)`);
    else add('Host', v4Text(net));
    add('Usable hosts', `${count(usable(n))} of ${count(sizeOf(n))} addresses`);
    add('Kind', `${kindOf(4, n.addr)}, class ${classOf(n.addr)}`);
    add('Mask in binary', bin4(mask));
    add('Address in hex', `0x${n.addr.toString(16).toUpperCase().padStart(8, '0')}`);
    if (n.len <= 24) add('Reverse zone', `${v4Text(net).split('.').slice(0, Math.max(1, Math.floor(n.len / 8))).reverse().join('.')}.in-addr.arpa`);
    else add('Reverse name', `${v4Text(n.addr).split('.').reverse().join('.')}.in-addr.arpa`);
    if (n.len > 0 && last < 0xffffffffn) add('Next subnet', `${v4Text(last + 1n)}/${n.len}`);
  } else {
    if (n.len < 128) add('Address', v6Text(n.addr));
    add('Network', `${v6Text(net)}/${n.len}`);
    add('Range', `${v6Text(net)} to ${v6Text(last)}`);
    add('Addresses', count(sizeOf(n)));
    if (n.len <= 64) add('/64 subnets', count(1n << BigInt(64 - n.len)));
    add('Kind', kindOf(6, n.addr));
    add('Expanded', v6Full(n.addr));
    const nib = v6Full(net).replace(/:/g, '').split('').slice(0, Math.max(1, Math.floor(n.len / 4))).reverse().join('.');
    add('Reverse zone', `${nib}.ip6.arpa`);
    if ((n.addr >> 32n) === 0xffffn) add('IPv4 inside', v4Text(n.addr & 0xffffffffn));
    if ((n.addr >> 112n) === 0x2002n) add('IPv4 inside (6to4)', v4Text((n.addr >> 80n) & 0xffffffffn));
  }
  return rows;
}

/** Is the address (or the whole network b) inside network a? */
export const contains = (a: Net, b: Net): boolean => a.fam === b.fam && b.len >= a.len && (b.addr & maskOf(a.fam, a.len)) === networkOf(a);

/** A network cut into subnets of a longer prefix: the first `limit`, and how many there are in all. */
export function split(n: Net, len: number, limit = 16): { nets: Net[]; total: bigint } | null {
  if (len < n.len || len > BITS(n.fam)) return null;
  const total = 1n << BigInt(len - n.len), step = 1n << BigInt(BITS(n.fam) - len), base = networkOf(n), nets: Net[] = [];
  for (let k = 0n; k < total && k < BigInt(limit); k++) nets.push({ fam: n.fam, addr: base + k * step, len });
  return { nets, total };
}

/** The longest prefix for a subnet that holds this many hosts (IPv4: two addresses go to network and broadcast, so
 *  a /30 at the least; a point-to-point link may use a /31, which is said where it applies). */
export function prefixForHosts(hosts: number, fam: Fam = 4): number | null {
  if (!(hosts >= 1)) return null;
  const need = BigInt(Math.ceil(hosts));
  for (let len = fam === 4 ? 30 : 128; len >= 0; len--) { if (usable({ fam, addr: 0n, len }) >= need) return len; }
  return null;
}
/** The prefix for this many equal subnets of n (each the largest that fits). */
export const prefixForCount = (n: Net, k: number): number | null => {
  if (!(k >= 1)) return null;
  let bits = 0; while ((1 << bits) < k) bits++;
  return n.len + bits <= BITS(n.fam) ? n.len + bits : null;
};

/** The smallest single network that holds them all (a summary route), and the exact join of them (adjacent and
 *  nested networks merged, nothing added). */
export function summarize(nets: Net[]): { supernet: Net; exact: Net[] } | null {
  if (!nets.length || nets.some(n => n.fam !== nets[0].fam)) return null;
  const fam = nets[0].fam;
  let len = Math.min(...nets.map(n => n.len));
  const first = networkOf(nets[0]);
  while (len > 0 && !nets.every(n => (networkOf(n) & maskOf(fam, len)) === (first & maskOf(fam, len)))) len--;
  const supernet: Net = { fam, addr: first & maskOf(fam, len), len };
  /* exact: sort, drop the nested, then merge sibling pairs until nothing changes */
  let list = nets.map(n => ({ fam, addr: networkOf(n), len: n.len })).sort((a, b) => (a.addr < b.addr ? -1 : a.addr > b.addr ? 1 : a.len - b.len));
  list = list.filter((n, k) => !list.some((m, j) => j !== k && contains(m, n) && (m.len < n.len || j < k)));
  for (let changed = true; changed;) {
    changed = false;
    for (let k = 0; k + 1 < list.length; k++) {
      const a = list[k], b = list[k + 1];
      if (a.len === b.len && a.len > 0 && (a.addr & maskOf(fam, a.len - 1)) === a.addr && b.addr === a.addr + sizeOf(a)) {
        list.splice(k, 2, { fam, addr: a.addr, len: a.len - 1 }); changed = true; break;
      }
    }
  }
  return { supernet, exact: list };
}

/** Subnets for groups of hosts, largest first, packed into one network (VLSM). Null when they do not fit. */
export function vlsm(n: Net, hosts: number[]): { want: number; net: Net }[] | null {
  const order = hosts.map((h, k) => ({ h, k })).sort((a, b) => b.h - a.h);
  let at = networkOf(n);
  const end = lastOf(n), out: { want: number; net: Net; k: number }[] = [];
  for (const { h, k } of order) {
    const len = prefixForHosts(h, n.fam);
    if (len === null || len < n.len) return null;
    const size = 1n << BigInt(BITS(n.fam) - len);
    if (at % size) at += size - (at % size);
    if (at + size - 1n > end) return null;
    out.push({ want: h, net: { fam: n.fam, addr: at, len }, k });
    at += size;
  }
  return out.sort((a, b) => a.k - b.k).map(({ want, net }) => ({ want, net }));
}

export interface Route { net: Net; via?: string; dev?: string; metric?: number; line: string }
/** The route a packet to this address takes: the longest matching prefix, then the lowest metric. */
export function lookup(routes: Route[], a: Net): Route | null {
  let best: Route | null = null;
  for (const r of routes) {
    if (!contains(r.net, a)) continue;
    if (!best || r.net.len > best.net.len || (r.net.len === best.net.len && (r.metric ?? 0) < (best.metric ?? 0))) best = r;
  }
  return best;
}

/** Will this host reach its gateway? [ok, words] */
export function gatewayCheck(host: Net, gw: bigint): [boolean, string] {
  const net = networkOf(host), last = lastOf(host);
  if (gw === host.addr) return [false, 'The gateway is the host\'s own address. It must be the router\'s address on this subnet.'];
  if (host.fam === 6 && (gw >> 118n) === (0xfe80n >> 6n)) return [true, `${v6Text(gw)} is link-local, so it is reachable on any IPv6 link whatever the prefix.`];
  if ((gw & maskOf(host.fam, host.len)) !== net) {
    let q = host.len; while (q > 0 && (gw & maskOf(host.fam, q)) !== (host.addr & maskOf(host.fam, q))) q--;
    return [false, `The gateway ${addrText(host.fam, gw)} is outside ${netText(host)} (${addrText(host.fam, net)} to ${addrText(host.fam, last)}), so the host can't ${host.fam === 4 ? 'ARP for it' : 'find it by Neighbor Discovery'}: nothing leaves the subnet. The smallest network holding both is /${q}; use the mask the router's interface really has.`];
  }
  if (host.fam === 4 && host.len < 31 && (gw === net || gw === last)) return [false, `${v4Text(gw)} is the ${gw === net ? 'network' : 'broadcast'} address of ${netText(host)}, which no router can have.`];
  if (host.fam === 4 && host.len < 31 && (host.addr === net || host.addr === last)) return [false, `The host's own address ${v4Text(host.addr)} is the ${host.addr === net ? 'network' : 'broadcast'} address of ${netText(host)}. Pick one from ${v4Text(net + 1n)} to ${v4Text(last - 1n)}.`];
  return [true, `The gateway ${addrText(host.fam, gw)} is on ${netText(host)}, so the host can reach it.`];
}
