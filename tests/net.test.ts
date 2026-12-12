// @vitest-environment happy-dom
// Networking basics (net.ts): finding network things in text, subnet maths, speeds and sizes, special addresses,
// and network facts you state (said.ts). Every expected value here is worked out by hand from the standards.
import { it, expect, beforeEach } from 'vitest';
import { v4net, v4cidr, lenOfMask, lenOfWildcard, lenForHosts, v4split, v6, v6short, v6full, kind4, kind6, quantities, durationText, things, netAnswer } from '../src/net';
import { respond } from '../src/chat';

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });
const ask = async (q: string) => ((await respond(q, { docs: async () => [], attached: [], model: false } as never)) as { text?: string }).text ?? '';

it('subnet maths', () => {
  expect(v4net('10.1.2.3', 24)).toMatchObject({ network: '10.1.2.0', broadcast: '10.1.2.255', first: '10.1.2.1', last: '10.1.2.254', hosts: 254, mask: '255.255.255.0', wildcard: '0.0.0.255', isNetwork: false });
  expect(v4net('192.168.1.77', 26)).toMatchObject({ network: '192.168.1.64', broadcast: '192.168.1.127', hosts: 62 });
  expect(v4net('10.0.0.0', 31)).toMatchObject({ first: '10.0.0.0', last: '10.0.0.1', hosts: 2 });
  expect(v4net('10.0.0.5', 32)).toMatchObject({ first: '10.0.0.5', last: '10.0.0.5', hosts: 1 });
  expect(v4net('8.8.8.8', 0)).toMatchObject({ network: '0.0.0.0', broadcast: '255.255.255.255', mask: '0.0.0.0' });
  expect(v4net('10.0.0.0', 33)).toBeNull();
  expect(v4cidr('10.0.0.0 255.255.255.0')).toEqual({ address: '10.0.0.0', len: 24 });
  expect(v4cidr('10.0.0.0 0.0.0.255')).toEqual({ address: '10.0.0.0', len: 24 });
  expect(v4cidr('10.0.0.0 255.0.255.0')).toBeNull();
  expect(lenOfMask('255.255.255.192')).toBe(26);
  expect(lenOfMask('255.255.0.255')).toBeNull();
  expect(lenOfWildcard('0.0.15.255')).toBe(20);
  expect([1, 2, 3, 50, 62, 63, 254, 255].map(lenForHosts)).toEqual([32, 30, 29, 26, 26, 25, 24, 23]);
  expect(v4split('10.0.0.0', 24, 26)).toEqual({ nets: ['10.0.0.0/26', '10.0.0.64/26', '10.0.0.128/26', '10.0.0.192/26'], count: 4 });
  expect(v4split('10.0.0.0', 16, 24)!.count).toBe(256);
  expect(v4split('10.0.0.0', 16, 24)!.nets).toHaveLength(16);
});

it('IPv6: reading, the short form (RFC 5952), the full form', () => {
  expect(v6full(v6('2001:db8::1')!)).toBe('2001:0db8:0000:0000:0000:0000:0000:0001');
  expect(v6short(v6('2001:0DB8:0000:0000:0000:FF00:0042:8329')!)).toBe('2001:db8::ff00:42:8329');
  /* two runs as long: the first is shortened; a single zero group is never "::" */
  expect(v6short(v6('2001:db8:0:0:1:0:0:1')!)).toBe('2001:db8::1:0:0:1');
  expect(v6short(v6('2001:db8:0:1:1:1:1:1')!)).toBe('2001:db8:0:1:1:1:1:1');
  expect(v6short(v6('::ffff:192.0.2.1')!)).toBe('::ffff:c000:201');
  expect(v6short(v6('::')!)).toBe('::');
  for (const bad of ['2001:db8::1::2', '1:2:3:4:5:6:7:8:9', '12345::1', 'fe80:::1', '10:43:07']) expect(v6(bad)).toBeNull();
});

it('special addresses', () => {
  const k = (a: string) => kind4(a)?.kind;
  expect(k('10.200.1.1')).toBe('private');
  expect(k('172.31.255.255')).toBe('private');
  expect(k('172.32.0.1')).toBe('public');
  expect(k('192.168.0.1')).toBe('private');
  expect(k('100.64.0.1')).toBe('shared (CGNAT)');
  expect(k('100.128.0.1')).toBe('public');
  expect(k('169.254.3.4')).toBe('link-local');
  expect(k('127.0.0.1')).toBe('loopback');
  expect(k('224.0.0.5')).toBe('multicast');
  expect(k('255.255.255.255')).toBe('limited broadcast');
  expect(k('203.0.113.9')).toBe('documentation (TEST-NET-3)');
  expect(k('8.8.8.8')).toBe('public');
  expect(kind4('256.1.1.1')).toBeNull();
  expect(kind6('fe80::1')?.kind).toBe('link-local');
  expect(kind6('fd12:3456::1')?.kind).toBe('unique local (private)');
  expect(kind6('2001:db8::1')?.kind).toBe('documentation');
  expect(kind6('2606:4700::1111')?.kind).toBe('global unicast (public)');
  expect(kind6('::1')?.kind).toBe('loopback');
  expect(kind6('ff02::1')?.kind).toBe('multicast');
});

it('speeds and sizes: bits are b, bytes are B', () => {
  const q = (s: string) => quantities(s).map(x => [x.bits, x.rate]);
  expect(q('50 Mbps')).toEqual([[50e6, true]]);
  expect(q('6.25 MB/s')).toEqual([[50e6, true]]);
  expect(q('4 GB')).toEqual([[32e9, false]]);
  expect(q('1 GiB')).toEqual([[8 * 1024 ** 3, false]]);
  expect(q('10 Gbit/s')).toEqual([[10e9, true]]);
  /* all lower case: a size is bytes, a speed is bits, and it says so */
  expect(quantities('4 gb')[0]).toMatchObject({ bits: 32e9, rate: false, guessed: expect.stringContaining('bytes') });
  expect(quantities('100 mbps')[0]).toMatchObject({ bits: 100e6, rate: true, guessed: expect.stringContaining('bits') });
  expect(quantities('56 kbps')[0].guessed).toBeUndefined();
  expect(q('2 bedrooms, 3 baths')).toEqual([]);
  expect(durationText(640)).toBe('10 min 40 s');
  expect(durationText(3600 * 25)).toBe('1 day 1 h');
  expect(durationText(0.84)).toBe('0.8 s');
});

it('finding network things in text', () => {
  const t = (s: string) => things(s).map(x => `${x.kind}=${x.value}`);
  expect(t('BGP peer 10.0.0.2 on 1/1/c2/1 went down at 10:43:07, ssh to 192.168.1.10:22 failed')).toEqual(['ipv4=10.0.0.2', 'interface=1/1/c2/1', 'ipv4=192.168.1.10', 'port=22']);
  expect(t('eth0 has fe80::1c2b:3aff:fe4d:5e6f%eth0, MAC 00:1A:2B:3C:4D:5E')).toEqual(['interface=eth0', 'ipv6=fe80::1c2b:3aff:fe4d:5e6f', 'mac=00:1a:2b:3c:4d:5e']);
  expect(t('Gi0/1 mac 001a.2b3c.4d5e, port 443, udp 53')).toEqual(['interface=Gi0/1', 'mac=00:1a:2b:3c:4d:5e', 'port=443', 'port=53']);
  expect(t('[2001:db8::5]:8443 and 2001:db8:abcd::/48 and 10.1.0.0/16')).toEqual(['ipv6=2001:db8::5', 'port=8443', 'ipv6-cidr=2001:db8:abcd::/48', 'ipv4-cidr=10.1.0.0/16']);
  expect(t('xe-0/0/1.100, esat-1/1/3, ae1')).toEqual(['interface=xe-0/0/1.100', 'interface=esat-1/1/3', 'interface=ae1']);
  /* not network things: a version, a date, a phone number, a ratio, a clock time, a bad address, a word */
  expect(t('release 2.9.6 on 12/09/2026, call 613-555-1234, ratio 1/2, at 10:43:07, 999.1.1.1, lo and behold')).toEqual([]);
});

it('answers worked out in the chat', async () => {
  expect(await ask('10.1.2.3/24')).toBe('10.1.2.3/24: network 10.1.2.0/24, mask 255.255.255.0.\nUsable hosts 10.1.2.1 to 10.1.2.254 (254 hosts), broadcast 10.1.2.255.\nWildcard 0.0.0.255. Private range (RFC 1918).\n10.1.2.3 is a host in it, not the network address.');
  expect(await ask('how many hosts in a /27?')).toBe('A /27 has 30 usable hosts (32 addresses, less the network and broadcast). Mask 255.255.255.224.');
  expect(await ask('how many hosts in a /31')).toBe('A /31 has 2 usable addresses (a point-to-point link, RFC 3021).');
  expect(await ask('what subnet for 50 hosts')).toBe('A /26 (mask 255.255.255.192) holds 62 hosts, the smallest that fits 50.');
  expect(await ask('mask for /26')).toBe('/26 is mask 255.255.255.192 (wildcard 0.0.0.63).');
  expect(await ask('255.255.255.192 in cidr')).toBe('255.255.255.192 is /26.');
  expect(await ask('is 10.1.1.5 in 10.1.0.0/16?')).toBe('Yes. 10.1.1.5 is in 10.1.0.0/16 (hosts 10.1.0.1 to 10.1.255.254).');
  expect(await ask('is 10.2.1.5 in 10.1.0.0 255.255.0.0')).toBe('No. 10.2.1.5 is outside 10.1.0.0/16, which runs 10.1.0.0 to 10.1.255.255.');
  expect(await ask('are 10.0.0.1 and 10.0.1.1 in the same /24?')).toMatch(/^No\. With \/24, 10\.0\.0\.1 is in 10\.0\.0\.0\/24 and 10\.0\.1\.1 is in 10\.0\.1\.0\/24/);
  expect(await ask('are 10.0.0.1 and 10.0.0.200 in the same subnet 255.255.255.0')).toBe('Yes. Both are in 10.0.0.0/24.');
  expect(await ask('are 10.0.0.1 and 10.0.1.1 in the same subnet')).toMatch(/depends on the mask/);
  expect(await ask('split 10.0.0.0/24 into 3')).toMatch(/powers of two.*4 would be the next size up/);
  expect(await ask('is 192.168.1.300 valid?')).toMatch(/not a valid IPv4 address: 300 is more than 255/);
  expect(await ask('192.168.01.1')).toMatch(/leading zero/);
  expect(await ask('what is 169.254.10.3')).toMatch(/link-local .*no DHCP server answered/);
  expect(await ask('is 172.32.0.1 private?')).toMatch(/^No\. 172\.32\.0\.1 is a public/);
  expect(await ask('is 100.64.1.1 private?')).toMatch(/^Yes\..*CGNAT/);
  expect(await ask('is fe80::1 private?')).toMatch(/^Yes\..*link-local/);
  expect(await ask('compress 2001:0db8:0000:0000:0000:ff00:0042:8329')).toMatch(/^2001:db8::ff00:42:8329 /);
  expect(await ask('2001:db8::/48')).toMatch(/^2001:db8::\/48: 65,536 \/64 subnets/);
  expect(await ask('how long to download 4 GB at 50 Mbps')).toMatch(/^4 GB at 50 Mbps takes about 10 min 40 s at full speed \(6\.25 MB\/s\)/);
  expect(await ask('how long to download a 4 gb file at 50 mbps')).toMatch(/10 min 40 s[\s\S]*read as GB \(bytes\)/);
  expect(await ask('50 Mbps in MB/s')).toBe('50 Mbps = 6.25 MB/s.');
  expect(await ask('1 GiB to GB')).toBe('1 GiB = 1.074 GB.');
  expect(await ask('what speed do I need for 10 GB in 30 minutes')).toMatch(/^10 GB in 30 min needs 44\.44 Mbps \(5\.56 MB\/s\)/);
  expect(await ask('how much can I download in 1 hour at 20 Mbps')).toBe('At 20 Mbps for 1 h: 9 GB at most.');
  expect(await ask('my vlan is 5000')).toMatch(/VLAN IDs run 1 to 4094/);
});

it('what is not networking is left alone', async () => {
  expect(netAnswer('what is 12*(3+4)')).toBeNull();
  expect(netAnswer('version 2.9.6 released')).toBeNull();
  expect(netAnswer('meet at 10:30')).toBeNull();
  expect(netAnswer('convert 5 km to miles')).toBeNull();
  /* plain size to size stays with the calculator (calc.ts) */
  expect(netAnswer('convert 5 MB to kB')).toBeNull();
  expect(await ask('what is 12*(3+4)')).toBe('');
});

it('network facts you state are kept only when the value is one', async () => {
  expect(await ask("Router A's ip is 10.0.0.1")).toBe("Got it. Router A's IP address is 10.0.0.1.");
  expect(await ask("what is Router A's ip?")).toBe("Router A's IP address is 10.0.0.1.");
  expect(await ask("what's the mtu of Router A?")).toBe("You haven't told me Router A's MTU.");
  await ask('Router A mtu is 9212');
  expect(await ask("what's the mtu of Router A?")).toBe("Router A's MTU is 9212.");
  expect(await ask('Core 1 mac address is 001a.2b3c.4d5e')).toBe("Got it. Core 1's MAC address is 00:1a:2b:3c:4d:5e.");
  expect(await ask('my gateway is 192.168.1.1')).toBe("Got it, I'll remember that. Your gateway is 192.168.1.1.");
  expect(await ask("what's my gateway?")).toBe('Your gateway is 192.168.1.1.');
  /* not values: kept as nothing */
  expect(await ask('my gateway is broken')).not.toMatch(/Got it/);
  expect(await ask('my mac is 10.0.0.1')).not.toMatch(/Got it/);
  expect(await ask('my car is Corolla')).toMatch(/Got it/);
});
