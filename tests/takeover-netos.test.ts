// @vitest-environment happy-dom
// Fifth round of the December 2026 takeover: network calculators ported from Topogram (subnets, splitting, VLSM,
// summaries, gateways, routes, rates, MTU, fragments, decibels), what Windows and Linux are made of, reading what
// they print when it is pasted, and the machine MindBot runs on.
import { it, expect, beforeEach, describe } from 'vitest';
import { respond } from '../src/chat';
import { letGo } from '../src/space';
import { textOf } from './convo/convo';
import * as I from '../src/net/ip';
import * as R from '../src/net/rate';
import { readPaste, describe as said } from '../src/os/paste';
import { pressure } from '../src/os/env';

async function talk(turns: string[]): Promise<string[]> {
  const out: string[] = [];
  let prev: string | undefined;
  for (const say of turns) { const r = await respond(say, { docs: async () => [], attached: [], model: false, prev, why: [] }); out.push(textOf(r)); prev = say; }
  return out;
}
beforeEach(() => { localStorage.clear(); sessionStorage.clear(); letGo(); });

describe('addresses (net/ip.ts)', () => {
  it('parses and prints IPv4 and IPv6 the way RFC 5952 says', () => {
    expect(I.v4('192.168.001.1')).toBeNull();
    expect(I.v4('256.1.1.1')).toBeNull();
    expect(I.v4Text(I.v4('10.0.0.255')!)).toBe('10.0.0.255');
    expect(I.v6Text(I.v6('2001:0db8:0000:0000:0000:0000:0000:0001')!)).toBe('2001:db8::1');
    expect(I.v6Text(I.v6('2001:db8:0:0:1:0:0:1')!)).toBe('2001:db8::1:0:0:1');
    expect(I.v6Text(I.v6('::ffff:192.0.2.1')!)).toBe('::ffff:c000:201');
    expect(I.v6('1::2::3')).toBeNull();
    expect(I.maskLen('255.255.255.192')).toBe(26);
    expect(I.maskLen('255.0.255.0')).toBeNull();
    expect(I.wildLen('0.0.0.63')).toBe(26);
  });
  it('works out a subnet, /31 and /32 included', () => {
    const rows = (s: string) => Object.fromEntries(I.subnetRows(I.parseNet(s)!).map(r => [r.k, r.v]));
    const a = rows('172.16.5.4/20');
    expect(a.Network).toBe('172.16.0.0/20');
    expect(a.Broadcast).toBe('172.16.15.255');
    expect(a.Hosts).toBe('172.16.0.1 to 172.16.15.254');
    expect(a['Usable hosts']).toBe('4,094 of 4,096 addresses');
    expect(rows('10.0.0.0/31')['Usable hosts']).toBe('2 of 2 addresses');
    expect(rows('10.0.0.7/32')['Usable hosts']).toBe('1 of 1 addresses');
    expect(rows('10.1.2.3 255.255.0.0').Network).toBe('10.1.0.0/16');
    expect(rows('2001:db8:abcd::1/48')['/64 subnets']).toBe('65,536');
  });
  it('splits, summarises, packs VLSM and finds routes by the longest prefix', () => {
    const s = I.split(I.parseNet('10.0.0.0/24')!, 26)!;
    expect(s.total).toBe(4n);
    expect(s.nets.map(I.netText)).toEqual(['10.0.0.0/26', '10.0.0.64/26', '10.0.0.128/26', '10.0.0.192/26']);
    const sm = I.summarize(['10.0.0.0/24', '10.0.1.0/24', '10.0.2.0/24', '10.0.3.0/24'].map(x => I.parseNet(x)!))!;
    expect(I.netText(sm.supernet)).toBe('10.0.0.0/22');
    expect(sm.exact.map(I.netText)).toEqual(['10.0.0.0/22']);
    const gap = I.summarize(['10.0.0.0/24', '10.0.2.0/24'].map(x => I.parseNet(x)!))!;
    expect(I.netText(gap.supernet)).toBe('10.0.0.0/22');
    expect(gap.exact.map(I.netText)).toEqual(['10.0.0.0/24', '10.0.2.0/24']);
    expect(I.vlsm(I.parseNet('192.168.1.0/24')!, [10, 50, 20])!.map(x => I.netText(x.net))).toEqual(['192.168.1.96/28', '192.168.1.0/26', '192.168.1.64/27']);
    expect(I.vlsm(I.parseNet('192.168.1.0/28')!, [50])).toBeNull();
    expect(I.prefixForHosts(50)).toBe(26);
    expect(I.prefixForHosts(2)).toBe(30);
    const rt: I.Route[] = ['0.0.0.0/0', '10.0.0.0/8', '10.1.0.0/16'].map(n => ({ net: I.parseNet(n)!, line: n }));
    expect(I.lookup(rt, I.parseNet('10.1.9.9')!)!.line).toBe('10.1.0.0/16');
    expect(I.lookup(rt, I.parseNet('8.8.8.8')!)!.line).toBe('0.0.0.0/0');
  });
  it('knows what kind of address it is', () => {
    const k = (s: string) => { const n = I.parseNet(s)!; return I.kindOf(n.fam, n.addr); };
    expect(k('100.64.1.1')).toMatch(/carrier-grade NAT/);
    expect(k('169.254.3.3')).toMatch(/link-local/);
    expect(k('172.31.255.255')).toMatch(/private/);
    expect(k('172.32.0.1')).toBe('public');
    expect(k('203.0.113.9')).toMatch(/documentation/);
    expect(k('fd12::1')).toMatch(/unique local/);
    expect(k('fe80::1')).toMatch(/link-local/);
    expect(k('2606:4700::1')).toBe('global unicast');
  });
  it('checks a gateway against the host\'s subnet', () => {
    expect(I.gatewayCheck(I.parseNet('192.168.1.10/24')!, I.v4('192.168.1.1')!)[0]).toBe(true);
    expect(I.gatewayCheck(I.parseNet('192.168.1.10/24')!, I.v4('192.168.2.1')!)[0]).toBe(false);
    expect(I.gatewayCheck(I.parseNet('192.168.1.10/24')!, I.v4('192.168.1.255')!)[1]).toMatch(/broadcast/);
  });
});

describe('rates and links (net/rate.ts)', () => {
  it('converts units and works out times, frames and fragments', () => {
    expect(R.rateOf('100 Mbps')).toBe(1e8);
    expect(R.rateOf('25 MB/s')).toBe(2e8);
    expect(R.sizeOf('10 GB')).toBe(8e10);
    expect(R.sizeOf('1 GiB')).toBe(8 * 2 ** 30);
    expect(Math.floor(R.wirePps(1e9, 64).pps)).toBe(1488095);
    expect(R.payload(1500, ['pppoe', 'ipv4', 'tcp']).left).toBe(1452);
    expect(R.fragments(4000, 1500)!.map(f => [f.size, f.offset])).toEqual([[1500, 0], [1500, 185], [1040, 370]]);
    expect(R.fspl(1, 2400)).toBeCloseTo(100.04, 1);
    expect(R.noise(1)).toBe(-174);
    expect(R.mwToDbm(1000)).toBe(30);
  });
});

describe('asked in the chat', () => {
  it('answers subnet questions said the way people ask them', async () => {
    const r = await talk(['192.168.1.10/26', 'how many hosts in a /27', 'mask for 50 hosts', 'split 10.0.0.0/24 into 4', 'is 10.1.2.3 in 10.1.0.0/16', 'are 192.168.1.5 and 192.168.1.200 on the same subnet /25', 'summarize 10.0.0.0/24 and 10.0.1.0/24', 'vlsm 192.168.1.0/24 for 50, 20 and 10 hosts', '192.168.1.10/24 gateway 192.168.2.1', 'is 100.64.3.1 private?', 'what is 255.255.255.224 in cidr']);
    expect(r[0]).toMatch(/Broadcast: 192\.168\.1\.63/);
    expect(r[1]).toMatch(/^A \/27 has 30 usable host addresses/);
    expect(r[2]).toBe('For 50 hosts use a /26 (netmask 255.255.255.192): 62 usable addresses.');
    expect(r[3]).toMatch(/4 subnets of \/26[\s\S]*10\.0\.0\.192\/26/);
    expect(r[4]).toMatch(/^Yes: 10\.1\.2\.3 is inside 10\.1\.0\.0\/16/);
    expect(r[5]).toMatch(/^No: with a \/25/);
    expect(r[6]).toMatch(/10\.0\.0\.0\/23, and it covers nothing else/);
    expect(r[7]).toMatch(/50 hosts: 192\.168\.1\.0\/26[\s\S]*10 hosts: 192\.168\.1\.96\/28/);
    expect(r[8]).toMatch(/^That will not work/);
    expect(r[9]).toMatch(/^Yes\. 100\.64\.3\.1 is a shared address space/);
    expect(r[10]).toMatch(/^255\.255\.255\.224 is \/27/);
  });
  it('answers rates, packets and radio', async () => {
    const r = await talk(['how long to download 10 GB at 100 Mbps', '100 Mbps in MB/s', 'mss over wireguard', 'fragment a 4000 byte packet with mtu 1500', '20 dBm to mW', 'fspl 5 km 2.4 GHz', '255 to binary', 'mac 00:1A:2B:3C:4D:5E']);
    expect(r[0]).toMatch(/takes 13 minutes 20 seconds at the full line rate/);
    expect(r[1]).toBe('100 Mbps = 12.5 MB/s (8 bits to a byte).');
    expect(r[2]).toMatch(/1400 bytes/);
    expect(r[3]).toMatch(/becomes 3 fragments/);
    expect(r[4]).toBe('20 dBm = 100 mW.');
    expect(r[5]).toMatch(/114 dB/);
    expect(r[6]).toMatch(/= 11111111/);
    expect(r[7]).toMatch(/fe80::21a:2bff:fe3c:4d5e/);
  });
  it('does not take a version number, a date or an ordinary question for an address', async () => {
    const r = await talk(["what's new in 1.2.3.4", 'what does CPU stand for?', 'what is 12*(3+4)']);
    expect(r[0]).not.toMatch(/public address/);
    expect(r[1]).toMatch(/central processing unit/);
    expect(r[2]).not.toMatch(/subnet|address/i);
  });
  it('knows Windows and Linux: processes, codes, events, signals, ports, commands, folders, how-to', async () => {
    const r = await talk(['what is svchost.exe', 'is lsass safe to end', 'what is 0x80070005', 'event id 4625', 'exit code 137', 'what is ECONNREFUSED', 'what is port 3389', 'what does ipconfig do', 'how do I kill a process in linux', 'what is C:\\Windows\\WinSxS', 'what is SIGKILL', 'what is error 0xc000007b']);
    expect(r[0]).toMatch(/Service Host[\s\S]*C:\\Windows\\System32/);
    expect(r[1]).toMatch(/Critical: ending it/);
    expect(r[2]).toMatch(/E_ACCESSDENIED/);
    expect(r[3]).toMatch(/failed logon/);
    expect(r[4]).toMatch(/OOM killer/);
    expect(r[5]).toMatch(/errno 111/);
    expect(r[6]).toMatch(/Remote Desktop/);
    expect(r[7]).toMatch(/ipconfig shows IP settings/);
    expect(r[8]).toMatch(/SIGTERM/);
    expect(r[9]).toMatch(/component store/);
    expect(r[10]).toMatch(/signal 9/);
    expect(r[11]).toMatch(/Visual C\+\+/);
  });
});

const TASKLIST = `Image Name                     PID Session Name        Session#    Mem Usage
========================= ======== ================ =========== ============
System                           4 Services                   0      2,340 K
lsass.exe                      712 Services                   0     18,220 K
svchost.exe                    880 Services                   0     32,516 K
chrome.exe                    6012 Console                    1    412,880 K
chrome.exe                    6188 Console                    1    233,004 K
scvhost.exe                   7720 Console                    1     12,004 K`;
const NETSTAT = `  Proto  Local Address          Foreign Address        State           PID
  TCP    0.0.0.0:3389           0.0.0.0:0              LISTENING       880
  TCP    127.0.0.1:5432         0.0.0.0:0              LISTENING       5100
  TCP    192.168.1.20:52050     10.9.9.9:443           SYN_SENT        6012
  TCP    192.168.1.20:52051     10.9.9.9:443           SYN_SENT        6012
  TCP    192.168.1.20:52052     10.9.9.9:443           SYN_SENT        6012`;
const IPCONFIG = `Windows IP Configuration

Ethernet adapter Ethernet:

   IPv4 Address. . . . . . . . . . . : 192.168.1.20(Preferred)
   Subnet Mask . . . . . . . . . . . : 255.255.255.0
   Default Gateway . . . . . . . . . : 192.168.0.1

Ethernet adapter Ethernet 2:

   Autoconfiguration IPv4 Address. . : 169.254.12.7(Preferred)
   Subnet Mask . . . . . . . . . . . : 255.255.0.0`;
const IPROUTE = `default via 192.168.1.1 dev eth0 proto dhcp metric 100
10.0.0.0/8 via 10.8.0.1 dev tun0
192.168.1.0/24 dev eth0 proto kernel scope link src 192.168.1.50 metric 100`;

describe('what is pasted (os/paste.ts)', () => {
  it('reads a Windows process list, says what stands out, and answers questions about it afterwards', async () => {
    const r = await talk([TASKLIST, 'which one uses the most memory?', 'what is pid 7720', NETSTAT]);
    expect(r[0]).toMatch(/^This looks like a Windows process list \(tasklist\)\. 6 processes/);
    expect(r[0]).toMatch(/chrome\.exe \(2 processes\): 631 MB/);
    expect(r[0]).toMatch(/scvhost\.exe \(PID 7720\) imitates svchost\.exe/);
    expect(r[1]).toMatch(/^chrome\.exe, across 2 processes, uses the most memory/);
    expect(r[2]).toMatch(/imitates svchost\.exe/);
    /* the connections pasted next are named from the process list before */
    expect(r[3]).toMatch(/3389 Remote Desktop \(RDP\), open to every network, svchost\.exe/);
    expect(r[3]).toMatch(/3 connections stuck in SYN_SENT/);
  });
  it('reads network settings and finds a gateway outside the subnet and a self-assigned address', async () => {
    const [r] = await talk([IPCONFIG]);
    expect(r).toMatch(/gateway 192\.168\.0\.1 is outside 192\.168\.1\.0\/24/);
    expect(r).toMatch(/169\.254\.12\.7, a self-assigned address/);
  });
  it('reads a routing table and answers which route an address takes', async () => {
    const r = await talk([IPROUTE, 'which route does 10.20.30.40 take', 'which route does 8.8.8.8 take']);
    expect(r[0]).toMatch(/Linux routing table \(ip route\)\. 3 routes/);
    expect(r[1]).toMatch(/via 10\.8\.0\.1 on tun0, by the route 10\.0\.0\.0\/8/);
    expect(r[2]).toMatch(/via 192\.168\.1\.1 on eth0, by the route 0\.0\.0\.0\/0/);
  });
  it('recognises Linux and Windows output of many kinds', () => {
    const kind = (s: string) => readPaste(s)?.kind;
    expect(kind('USER PID %CPU %MEM VSZ RSS TTY STAT START TIME COMMAND\nroot 1 0.0 0.1 1678 1188 ? Ss Dec01 0:12 /sbin/init')).toBe('ps aux');
    expect(kind('              total        used        free      shared  buff/cache   available\nMem:           15Gi        13Gi       300Mi       200Mi       1.7Gi       1.2Gi')).toBe('free');
    expect(kind('Filesystem      Size  Used Avail Use% Mounted on\n/dev/sda2       468G  455G   13G  98% /')).toBe('df');
    expect(kind('Traceback (most recent call last):\n  File "a.py", line 3, in <module>\nKeyError: \'x\'')).toBe('python');
    expect(kind('Your PC ran into a problem and needs to restart.\nStop code: DPC_WATCHDOG_VIOLATION')).toBe('bsod');
    expect(kind('Pinging 1.1.1.1 with 32 bytes of data:\nReply from 1.1.1.1: bytes=32 time=9ms TTL=58')).toBe('ping');
    expect(kind('Handles  NPM(K)    PM(K)      WS(K)     CPU(s)     Id  SI ProcessName\n    245      18     4112      16220       0.42   4120   1 explorer')).toBe('get-process');
    expect(kind('Dec 12 03:11:01 web sshd[4411]: Failed password for root from 203.0.113.9 port 50122 ssh2\nDec 12 03:11:05 web sshd[4411]: Failed password for root from 203.0.113.9 port 50122 ssh2')).toBe('log');
    expect(kind('S*    0.0.0.0/0 [1/0] via 10.0.0.1\nC        10.0.0.0/24 is directly connected, GigabitEthernet0/0')).toBe('routes');
    expect(kind('Dear Sam,\nthanks for the invoice.\nBest, Priya')).toBeUndefined();
  });
  it('says the likely cause of a failed service', () => {
    const r = readPaste(`● nginx.service - web server\n     Loaded: loaded (/lib/systemd/system/nginx.service; enabled)\n     Active: failed (Result: exit-code) since Sat 2026-12-12 10:00:00 UTC\nDec 12 10:00:00 web nginx[1234]: nginx: [emerg] bind() to 0.0.0.0:80 failed (98: Address already in use)`)!;
    expect(said(r)).toMatch(/another program already listens on port 80/);
  });
  it('reads a long paste whole, past the usual message limit, in time proportional to its length', () => {
    const rows = Array.from({ length: 3000 }, (_, k) => `chrome.exe                   ${10000 + k} Console                    1     ${(k % 500) + 1},000 K`).join('\n');
    const t = Date.now();
    const r = readPaste(`Image Name                     PID Session Name        Session#    Mem Usage\n${rows}`)!;
    expect(r.procs!.length).toBe(3000);
    expect(Date.now() - t).toBeLessThan(1000);
  });
});

describe('the machine (os/env.ts)', () => {
  it('holds back when memory or battery is short', () => {
    const G = 2 ** 30;
    expect(pressure({ memTotal: 16 * G, memFree: 8 * G })).toBe('ok');
    expect(pressure({ memTotal: 16 * G, memFree: 1.5 * G })).toBe('tight');
    expect(pressure({ memTotal: 16 * G, memFree: 0.2 * G })).toBe('critical');
    expect(pressure({ battery: { level: 0.1, charging: false } })).toBe('tight');
    expect(pressure(null)).toBe('ok');
  });
  it('answers questions about this machine from what the host gives', async () => {
    const { setHost } = await import('../src/host');
    const { forgetMachine } = await import('../src/os/env');
    forgetMachine();
    setHost({ environment: () => ({ os: 'Windows', version: '11 23H2', cpus: 8, memTotal: 16 * 2 ** 30, memFree: 2 * 2 ** 30, processes: [{ name: 'chrome.exe', pid: 1, mem: 3 * 2 ** 30 }, { name: 'Code.exe', pid: 2, mem: 2 ** 30 }] }) });
    try {
      const r = await talk(['how much ram do I have', "what's using my memory", 'what os am I on', 'how many cores does my pc have']);
      expect(r[0]).toBe('Memory: 2.0 GB free of 16 GB (13%), as the app reports it.');
      expect(r[1]).toMatch(/chrome\.exe \(PID 1\): 3\.0 GB/);
      expect(r[2]).toMatch(/^Windows \(version 11 23H2\)/);
      expect(r[3]).toBe('8 logical processors.');
    } finally { setHost({}); forgetMachine(); }
  });
});

it('says what the words of networks and operating systems mean, and leaves other questions alone', async () => {
  const r = await talk(['what is DNS', 'what are zombie processes', 'explain swap', 'what is a subnet', 'what is the capital of Japan?', 'what is the process for a refund', 'what is python', 'I want to kill myself']);
  expect(r[0]).toMatch(/^DNS: the internet's phone book/);
  expect(r[1]).toMatch(/^Zombie processes: a process that has ended/);
  expect(r[2]).toMatch(/^Swap: disk space used as overflow/);
  expect(r[3]).toMatch(/^Subnet: a block of IP addresses/);
  expect(r[4]).toMatch(/Tokyo/);
  expect(r[5]).not.toMatch(/running program/);
  expect(r[6]).not.toMatch(/safe to end/);
  expect(r[7]).toMatch(/988/);
});

it('reads 0x80070005 as an error code, never as 0 times 80070005', async () => {
  const { formulaOf } = await import('../src/calc');
  expect(formulaOf('what is 0x80070005')).toBeNull();
  expect(formulaOf('what is 3x4')).toBe('=3*4');
  const [r] = await talk(['what is 0x80070005']);
  expect(r).toMatch(/E_ACCESSDENIED/);
});
