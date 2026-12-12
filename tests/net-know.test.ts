// @vitest-environment happy-dom
// Networking knowledge (net-know.ts): the words, ports, protocol states, whether a measurement is healthy, and
// finding where a connection breaks from what someone describes. Other apps' words are left to them.
import { it, expect, beforeEach } from 'vitest';
import { knowAnswer, termOf, TERMS, PORTS } from '../src/net-know';
import { respond } from '../src/chat';

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });
const ask = async (q: string) => ((await respond(q, { docs: async () => [], attached: [], model: false } as never)) as { text?: string }).text ?? '';

it('the words, by their usual names', () => {
  expect(termOf('DNS')).toBe('dns');
  expect(termOf('default gateway')).toBe('gateway');
  expect(termOf('the MAC address')).toBe('mac address');
  expect(termOf('netmask')).toBe('subnet mask');
  expect(termOf('ports')).toBe('port');
  expect(termOf('lag')).toBe('latency');
  /* every term has a meaning of one or two sentences, and no alias names two terms */
  for (const [t, [m]] of Object.entries(TERMS)) { expect(m.length, t).toBeLessThan(330); expect(m.split(/(?<=[.!?])\s/).length, t).toBeLessThanOrEqual(3); }
  expect(new Set(PORTS.map(p => p[0])).size).toBe(PORTS.length);
});

it('what a word means', async () => {
  expect(await ask('what is dns?')).toMatch(/^The internet's phone book/);
  expect(await ask('what does MTU mean')).toMatch(/^Maximum Transmission Unit/);
  expect(await ask('what is a vlan')).toMatch(/1-4094/);
  expect(await ask('what is cgnat')).toMatch(/100\.64\.0\.0\/10/);
  /* words other apps own are left to them: PDF layers, video frames, image masks, document certificates */
  for (const q of ['what are layers', 'what is a frame', 'what is a mask', 'what is a certificate']) expect(knowAnswer(q), q).toBeNull();
  expect(knowAnswer('what is my gateway')).toBeNull();
});

it('ports', async () => {
  expect(await ask('what port does ssh use?')).toBe('SSH uses TCP 22: secure remote shell, and SFTP/SCP file transfer.');
  expect(await ask('what is the bgp port')).toBe('BGP uses TCP 179: BGP sessions between routers.');
  expect(await ask('what is port 1812')).toMatch(/^Port 1812 is RADIUS/);
  expect(await ask('port 51515')).toMatch(/dynamic range/);
  expect(await ask('port 99999')).toBe('There is no port 99999: ports run 0 to 65535.');
  expect(await ask('is dns tcp or udp')).toBe('DNS uses UDP and TCP (port 53).');
});

it('protocol states, asked about; a state on a named router is left to the files', async () => {
  expect(await ask('what does bgp active mean?')).toMatch(/^BGP Active: the TCP connection to the neighbour failed.*not up/);
  expect(await ask('bgp stuck in idle')).toMatch(/^BGP Idle:/);
  expect(await ask('ospf stuck in exstart')).toMatch(/MTU mismatch/);
  expect(await ask('what are the ospf states')).toBe('OSPF states (RFC 2328): Down → Attempt → Init → 2-Way → ExStart → Exchange → Loading → Full.');
  expect(await ask('isis stuck in initializing')).toMatch(/^IS-IS Initializing/);
  expect(knowAnswer('why is bgp idle on R1')).toBeNull();
  expect(knowAnswer('why is lag 1 down')).toBeNull();
});

it('whether a measurement is healthy, said as a rule of thumb', async () => {
  expect(await ask('is 80 ms latency good?')).toMatch(/^Latency of 80 ms is fair.*rule of thumb, not a standard/);
  expect(await ask('my ping is 180ms')).toMatch(/^Latency of 180 ms is poor/);
  expect(await ask('is 2% packet loss bad')).toMatch(/^Packet loss of 2% is noticeable/);
  expect(await ask('jitter 40 ms is that ok')).toMatch(/^Jitter of 40 ms is poor/);
  expect(await ask('-72 dBm wifi signal')).toMatch(/^Wi-Fi signal of -72 dBm is poor/);
  expect(await ask('is -60 dBm good')).toMatch(/^Wi-Fi signal of -60 dBm is good.*Read as Wi-Fi/);
  /* signal levels are negative: the sign is kept */
  expect(await ask('rsrp -105 is it ok')).toMatch(/^RSRP \(LTE\/5G signal strength\) of -105 dBm is poor/);
  expect(await ask('rsrp -75')).toMatch(/of -75 dBm is excellent/);
  expect(await ask('is rsrq -12 good')).toMatch(/of -12 dB is good to fair/);
  expect(await ask('sinr 5 bad?')).toMatch(/^SINR of 5 dB is fair/);
  expect(await ask('sinr -3')).toMatch(/^SINR of -3 dB is poor/);
  expect(await ask('lte rssi -80')).toMatch(/^RSSI \(LTE\) of -80 dBm is fair/);
});

it('where a connection breaks, from what someone describes', async () => {
  expect(await ask('wifi connected but no internet')).toMatch(/^Work up from the cable[\s\S]*1\. Link[\s\S]*169\.254[\s\S]*5\. Names/);
  expect(await ask('my internet is slow')).toMatch(/^Slow is usually one of three things/);
  expect(await ask('dns not working')).toMatch(/^Names aren't turning into addresses/);
  expect(await ask('I get connection refused when I ssh')).toMatch(/nothing is listening on that port/);
  expect(await ask('ssh connection timed out')).toMatch(/^"Timed out" means nothing answered/);
  expect(await ask('my ip is 169.254.3.4')).toMatch(/DHCP didn't answer/);
  expect(await ask('I can ping 8.8.8.8 but google.com fails')).toMatch(/^Addresses work but names don't: that's DNS/);
  expect(await ask('I can ping the router but not 8.8.8.8')).toMatch(/^Your own router answers but nothing beyond it/);
  expect(await ask('ping to the gateway fails')).toMatch(/^You can't reach your own router/);
  expect(await ask('ping works but ssh times out')).toMatch(/^Ping answers but the service doesn't/);
  expect(await ask('I can ping google.com but the browser won\'t load anything')).toMatch(/^The network works but the browser doesn't/);
  expect(await ask('small files work but big transfers hang')).toMatch(/MTU problem/);
  /* not connection problems */
  for (const q of ['the meeting timed out', 'find the report on internet down', 'why is lag 1 down', 'the lag in this video', 'what is the total of the Acme invoices']) expect(knowAnswer(q), q).toBeNull();
});

it('an answer you taught comes before the glossary', async () => {
  await ask('when I ask "what is dns", say ask Priya, she runs ours');
  expect(await ask('what is dns')).toMatch(/Priya/);
});
