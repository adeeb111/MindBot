/* Questions about networks, said the way people ask them, answered by the calculators in net/ip.ts and net/rate.ts:
   "192.168.1.10/26", "how many hosts in a /27", "split 10.0.0.0/24 into 4", "is 10.1.2.3 in 10.1.0.0/16",
   "summarize 10.0.0.0/24 and 10.0.1.0/24", "how long to download 10 GB at 100 Mbps", "20 dBm in mW",
   "max tcp payload over pppoe". A question that is none of these is left for the rest of MindBot (null). */
import * as I from './ip';
import * as R from './rate';

type Out = { text: string; note: string } | null;
const say = (text: string, note: string): Out => ({ text, note });
const rows = (rs: I.Row[]) => rs.map(r => `${r.k}: ${r.v}`).join('\n');
const fmt = R.fmt;

const ADDR4 = /\b\d{1,3}(?:\.\d{1,3}){3}\b/;
const NET4 = /\b(\d{1,3}(?:\.\d{1,3}){3})\s*(?:\/\s*(\d{1,2})\b|\s+(?:(?:net)?mask\s+|with mask\s+)?(255\.\d{1,3}\.\d{1,3}\.\d{1,3}|0\.0\.0\.0))/;
const NET6 = /(?:^|[\s(,])((?:[0-9a-f]{0,4}:){2,7}[0-9a-f.]{0,15}(?:%\w+)?)(?:\s*\/\s*(\d{1,3}))?(?=$|[\s),?.;])/i;
const NUM = '(\\d+(?:[.,]\\d+)?)';

function nets(text: string): I.Net[] {
  const out: I.Net[] = [];
  const rx = new RegExp(`${NET4.source}|${ADDR4.source}`, 'g');
  for (const m of text.matchAll(rx)) { const n = I.parseNet(m[1] ? (m[2] ? `${m[1]}/${m[2]}` : `${m[1]} ${m[3]}`) : m[0]); if (n) out.push(n); }
  if (!out.length) for (const m of text.matchAll(new RegExp(NET6.source, 'gi'))) { const n = I.parseNet(m[2] ? `${m[1]}/${m[2]}` : m[1]); if (n) out.push(n); }
  return out;
}
const isNet = (n: I.Net) => n.len < (n.fam === 4 ? 32 : 128);

/** An answer, or null when the question isn't one of these. */
export function askNet(raw: string, routes?: I.Route[]): Out {
  const t = raw.trim().replace(/[?!]+$/, '').replace(/\s+/g, ' ');
  const low = t.toLowerCase();
  return rates(t, low) ?? radio(t, low) ?? packets(t, low) ?? bases(t, low) ?? mac(t, low) ?? addresses(t, low, routes);
}

/* ---------- addresses ---------- */
function addresses(t: string, low: string, routes?: I.Route[]): Out {
  /* "how many hosts in a /27", "/27 mask", "what is a /22" */
  const bare = /(?:^|\s)\/(\d{1,3})\b/.exec(t);
  const ns = nets(t);
  if (bare && !ns.length) {
    const len = Number(bare[1]), fam: I.Fam = len > 32 || /ipv6|v6\b/.test(low) ? 6 : 4;
    if (len > (fam === 4 ? 32 : 128)) return null;
    const n: I.Net = { fam, addr: 0n, len };
    if (fam === 4) {
      const mask = I.v4Text(I.maskOf(4, len));
      return say(`A /${len} has ${I.count(I.usable(n))} usable host addresses (${I.count(I.sizeOf(n))} in all${len <= 30 ? ', less the network and broadcast address' : ''}).\nNetmask: ${mask}\nWildcard: ${I.v4Text(I.maskOf(4, len) ^ 0xffffffffn)}\nIn a /24 there are ${len >= 24 ? I.count(1n << BigInt(len - 24)) : 'none (it is larger than a /24)'}${len >= 24 ? ` of them` : ''}.`, `Read as the size of a /${len}.`);
    }
    return say(`An IPv6 /${len} holds ${I.count(I.sizeOf(n))} addresses${len <= 64 ? `, or ${I.count(1n << BigInt(64 - len))} /64 subnets (a /64 is the size of one LAN)` : ''}.`, `Read as the size of an IPv6 /${len}.`);
  }
  /* "255.255.255.224 in cidr", "what prefix is 255.255.240.0", "wildcard 0.0.0.63" */
  if (!ns.some(isNet)) {
    const m = /\b(255\.\d{1,3}\.\d{1,3}\.\d{1,3}|(?:0|128|192|224|240|248|252|254)\.0\.0\.0)\b/.exec(t);
    if (m && /\b(cidr|prefix|slash|mask|netmask|bits|how many hosts|hosts)\b/.test(low) && !/\b(wildcard)\b/.test(low)) {
      const len = I.maskLen(m[1]);
      if (len === null) return say(`${m[1]} is not a valid netmask: its ones must all be on the left, with no gaps.`, 'Read as a netmask to check.');
      return say(`${m[1]} is /${len}: ${I.count(I.usable({ fam: 4, addr: 0n, len }))} usable hosts. Its wildcard is ${I.v4Text(I.maskOf(4, len) ^ 0xffffffffn)}.`, 'Read as a netmask to convert.');
    }
    const w = /\bwildcard\b.*?\b(\d{1,3}(?:\.\d{1,3}){3})\b|\b(\d{1,3}(?:\.\d{1,3}){3})\b.*\bwildcard\b/.exec(t);
    if (w) { const s = w[1] ?? w[2], len = I.wildLen(s); if (len !== null && s.startsWith('0')) return say(`Wildcard ${s} is /${len}, netmask ${I.v4Text(I.maskOf(4, len))}.`, 'Read as a wildcard mask.'); if (len !== null) { const wl = I.maskLen(s); if (wl !== null) return say(`The wildcard for ${s} (/${wl}) is ${I.v4Text(I.maskOf(4, wl) ^ 0xffffffffn)}.`, 'Read as a netmask to turn into a wildcard.'); } }
  }
  /* "mask for 50 hosts", "subnet for 500 hosts", "how big a subnet for 1000 devices" */
  const hostsWanted = new RegExp(`\\b(?:for|holds?|fit|need|with)\\s+${NUM}\\s*(?:hosts?|devices|computers|pcs|users|addresses|machines|ips?)\\b`, 'i').exec(t);
  if (hostsWanted && /\b(mask|subnet|prefix|cidr|network|size|big)\b/.test(low) && !ns.some(isNet)) {
    const h = Number(hostsWanted[1].replace(/,/g, '')), fam: I.Fam = /ipv6/.test(low) ? 6 : 4, len = I.prefixForHosts(h, fam);
    if (len === null) return null;
    const n: I.Net = { fam, addr: 0n, len };
    return say(fam === 4 ? `For ${fmt(h)} hosts use a /${len} (netmask ${I.v4Text(I.maskOf(4, len))}): ${I.count(I.usable(n))} usable addresses.${h <= 2 ? ' A point-to-point link between two routers can use a /31 instead (RFC 3021).' : ''}` : `For ${fmt(h)} hosts a /${len} is the smallest, but IPv6 LANs are /64 by design (SLAAC needs it).`, `Read as the smallest subnet for ${fmt(h)} hosts.`);
  }
  if (!ns.length) return null;
  /* "summarize 10.0.0.0/24, 10.0.1.0/24", "supernet of …", "aggregate …" */
  if (/\b(summari[sz]e|summary|supernet|aggregate|combine|merge)\b/.test(low) && ns.length >= 2) {
    const s = I.summarize(ns);
    if (!s) return say('Those are not all of one family (IPv4 and IPv6 are summarised apart).', 'Read as networks to summarise.');
    const exact = s.exact.map(I.netText).join(', ');
    return say(`The one route that covers them all: ${I.netText(s.supernet)}${s.exact.length === 1 && s.exact[0].len === s.supernet.len ? ', and it covers nothing else.' : `.\nIt also covers addresses outside them. Exactly, they join into: ${exact}.`}`, `Read as ${ns.length} networks to summarise.`);
  }
  /* "split 10.0.0.0/24 into 4", "divide 10.0.0.0/16 into /20s", "subnets of 192.168.0.0/24 with 30 hosts" */
  if (/\b(split|divide|break|carve|cut|subnets? of|subnet(?:ting)?)\b/.test(low) && ns[0] && isNet(ns[0]) && ns.length === 1) {
    const n = ns[0];
    let len: number | null = null;
    const into = /\binto\s+(?:\/(\d{1,3})|(\d+)\s*(?:subnets|networks|parts|pieces|equal|subnet|blocks)?)\b/i.exec(t), slash = /\/(\d{1,3})s?\b/g;
    const hosts = new RegExp(`${NUM}\\s*(?:usable\\s+)?(?:hosts?|devices|addresses)\\b`, 'i').exec(t);
    if (into?.[1]) len = Number(into[1]);
    else if (into?.[2]) len = I.prefixForCount(n, Number(into[2]));
    else if (hosts) len = I.prefixForHosts(Number(hosts[1]), n.fam);
    else { const all = [...t.matchAll(slash)].map(m => Number(m[1])); if (all.length >= 2) len = all[all.length - 1]; }
    if (len !== null) {
      const sp = I.split(n, len, 16);
      if (!sp) return say(`${I.netText(n)} can't be split into /${len}s: the new prefix must be longer than /${n.len}.`, 'Read as a network to split.');
      const each = I.usable(sp.nets[0]);
      return say(`${I.netText(n)} splits into ${I.count(sp.total)} subnets of /${len} (${I.count(each)} usable hosts each):\n${sp.nets.map(x => `- ${I.netText(x)}${x.fam === 4 && len! <= 30 ? ` (hosts ${I.v4Text(I.networkOf(x) + 1n)} to ${I.v4Text(I.lastOf(x) - 1n)})` : ''}`).join('\n')}${sp.total > 16n ? `\n(the first 16 of ${I.count(sp.total)})` : ''}`, `Read as ${I.netText(n)} split into /${len}.`);
    }
  }
  /* VLSM: "vlsm 192.168.1.0/24 50 20 10", "subnets for 50, 20 and 10 hosts in 192.168.1.0/24" */
  if (/\bvlsm\b|\bhosts\b.*\b(and|,)\b.*\bhosts?\b|\bfor\s+\d+\s*,\s*\d+/.test(low) && ns[0] && isNet(ns[0])) {
    const after = t.replace(NET4, ' ');
    const want = [...after.matchAll(/\b(\d{1,7})\b/g)].map(m => Number(m[1])).filter(x => x > 0);
    if (want.length >= 2) {
      const v = I.vlsm(ns[0], want);
      if (!v) return say(`Those don't fit in ${I.netText(ns[0])}: it has ${I.count(I.sizeOf(ns[0]))} addresses.`, 'Read as VLSM.');
      return say(`${I.netText(ns[0])}, largest first so nothing is wasted:\n${v.map(x => `- ${fmt(x.want)} hosts: ${I.netText(x.net)} (${I.count(I.usable(x.net))} usable, ${I.addrText(x.net.fam, I.networkOf(x.net) + 1n)} to ${I.addrText(x.net.fam, I.lastOf(x.net) - (x.net.fam === 4 ? 1n : 0n))})`).join('\n')}`, 'Read as VLSM: subnets sized to the hosts each needs.');
    }
  }
  /* "is 10.1.2.3 in 10.1.0.0/16", "does 10.0.0.0/8 contain 10.1.2.3", "are A and B on the same subnet (/24)" */
  if (ns.length >= 2 && /\b(in|inside|within|part of|belong|contain|contains|covers?|same (sub)?net(work)?|overlap)\b/.test(low)) {
    if (/\bsame\b/.test(low)) {
      const len = ns.find(isNet)?.len ?? (/\/(\d{1,3})\b/.exec(t) ? Number(/\/(\d{1,3})\b/.exec(t)![1]) : null);
      if (len === null) return say('On the same subnet depends on the mask: give it, as /24 or 255.255.255.0.', 'Read as: are these on the same subnet.');
      const [a, b] = ns, same = a.fam === b.fam && (a.addr & I.maskOf(a.fam, len)) === (b.addr & I.maskOf(b.fam, len));
      return say(`${same ? 'Yes' : 'No'}: with a /${len}, ${I.addrText(a.fam, a.addr)} is on ${I.netText({ ...a, len })} and ${I.addrText(b.fam, b.addr)} is on ${I.netText({ ...b, len })}.${same ? '' : ' They need a router between them.'}`, 'Read as: are these on the same subnet.');
    }
    if (/\boverlap/.test(low)) {
      const [a, b] = ns, o = I.contains(a, b) || I.contains(b, a);
      return say(o ? `Yes: ${I.netText(I.contains(a, b) ? b : a)} is inside ${I.netText(I.contains(a, b) ? a : b)}.` : `No: ${I.netText(a)} and ${I.netText(b)} don't overlap.`, 'Read as: do these networks overlap.');
    }
    const outer = /\bcontains?|covers?\b/.test(low) ? ns[0] : ns[ns.length - 1], inner = outer === ns[0] ? ns[ns.length - 1] : ns[0];
    const yes = I.contains(outer, inner);
    return say(`${yes ? 'Yes' : 'No'}: ${isNet(inner) ? I.netText(inner) : I.addrText(inner.fam, inner.addr)} is ${yes ? '' : 'not '}inside ${I.netText(outer)} (${I.addrText(outer.fam, I.networkOf(outer))} to ${I.addrText(outer.fam, I.lastOf(outer))}).`, 'Read as: is this address in that network.');
  }
  /* "192.168.1.10/24 gateway 192.168.2.1" */
  const gw = /\b(?:gateway|gw|router|default route)\b\s*(?:is|of|=|:)?\s*(\d{1,3}(?:\.\d{1,3}){3}|[0-9a-f:]{3,})/i.exec(t);
  if (gw && ns[0] && isNet(ns[0])) {
    const g = I.v4(gw[1]) ?? I.v6(gw[1]);
    if (g !== null) { const [ok, why] = I.gatewayCheck(ns[0], g); return say(`${ok ? 'That works.' : 'That will not work.'} ${why}`, 'Read as a host\'s address, mask and gateway to check.'); }
  }
  /* "which route does 8.8.8.8 take", with a routing table pasted before */
  if (/\broute|routing|which way|next hop|go out|egress\b/.test(low) && routes?.length && !isNet(ns[0])) {
    const best = I.lookup(routes, ns[0]);
    const a = I.addrText(ns[0].fam, ns[0].addr);
    if (!best) return say(`No route in the table you pasted matches ${a}, and there is no default route: it is unreachable from there.`, 'Looked up in the routing table you pasted (longest prefix first).');
    const also = routes.filter(r => r !== best && I.contains(r.net, ns[0])).sort((x, y) => y.net.len - x.net.len).slice(0, 3);
    return say(`${a} goes ${best.via ? `via ${best.via}` : 'out directly (on-link)'}${best.dev ? ` on ${best.dev}` : ''}, by the route ${I.netText(best.net)}: the longest prefix that matches.${also.length ? ` Also matching but less specific: ${also.map(r => I.netText(r.net)).join(', ')}.` : ''}`, 'Looked up in the routing table you pasted (longest prefix first).');
  }
  /* "what kind of address is 100.64.1.1", "is 172.20.1.1 private", or one address or network on its own */
  const n = ns[0];
  const kindAsk = /\b(private|public|kind|type|routable|internal|loopback|multicast|link-local|special|reserved|bogon)\b/.test(low);
  if (kindAsk && !isNet(n)) {
    const k = I.kindOf(n.fam, n.addr), a = I.addrText(n.fam, n.addr);
    const priv = /private|unique local|link-local|loopback|shared|documentation/.test(k);
    const yesNo = /\bprivate\b/.test(low) ? (priv ? 'Yes. ' : 'No. ') : /\bpublic\b/.test(low) ? (k === 'public' || k === 'global unicast' ? 'Yes. ' : 'No. ') : '';
    return say(`${yesNo}${a} is ${/^[aeiou]/.test(k) ? 'an' : 'a'} ${k} address${n.fam === 4 ? `, class ${I.classOf(n.addr)}` : ''}.${k === 'public' || k === 'global unicast' ? ' It is reachable on the internet.' : priv ? ' It is not reachable from the internet as it is.' : ''}`, 'Read as: what kind of address is this.');
  }
  /* the whole subnet, with the part asked for first */
  const words = /\b(subnet|cidr|network|broadcast|range|hosts?|netmask|mask|wildcard|first|last|usable|calc|calculate|info|details|ipv6|prefix|reverse|arpa|binary|class)\b/.test(low);
  const alone = ns.length === 1 && /^(?:(?:what(?:'s| is)|show|tell me about|subnet|calc(?:ulate)?|info (?:on|for)|details (?:of|for)|ip|address)\s+)?\S+$/i.test(t);
  if (!isNet(n) && !words && !alone) return null;
  if (!isNet(n) && !words) return say(`${I.addrText(n.fam, n.addr)} is ${/^[aeiou]/.test(I.kindOf(n.fam, n.addr)) ? 'an' : 'a'} ${I.kindOf(n.fam, n.addr)} address. Add its mask (as /24) to see its subnet.`, 'Read as an address on its own.');
  const net: I.Net = isNet(n) ? n : { ...n, len: n.fam === 4 ? 24 : 64 };
  const rs = I.subnetRows(net);
  const want = [/\bbroadcast\b/, /\b(first|last|range|usable|hosts?)\b/, /\bnetmask|\bmask\b/, /\bwildcard\b/, /\bnetwork( address)?\b/].findIndex(rx => rx.test(low));
  const lead = want === 0 ? rs.find(r => r.k === 'Broadcast') : want === 1 ? rs.find(r => r.k === 'Hosts' || r.k === 'Range') : want === 2 ? rs.find(r => r.k === 'Netmask') : want === 3 ? rs.find(r => r.k === 'Wildcard') : undefined;
  const assumed = isNet(n) ? '' : `(No mask was given, so a /${net.len} is assumed.)\n`;
  return say(`${assumed}${lead ? `${lead.k}: ${lead.v}\n\n` : ''}${rows(rs)}`, `Read as the subnet ${I.netText(net)}, worked out exactly.`);
}

/* ---------- rates, sizes, times ---------- */
const RATE = `${NUM}\\s*([kmgt]i?)?\\s*(bps|bits?\\/s|b\\/s|bytes?\\/s|Bps|B\\/s|bit)`;
const SIZE = `${NUM}\\s*([kmgtp]i?)?\\s*(bytes?|b|bits?)`;
const rateIn = (s: string) => { const m = new RegExp(`(?:^|[^\\w.])${RATE}(?![\\w/])`, 'i').exec(s); return m ? { v: R.rateOf(`${m[1].replace(/,/g, '')}${m[2] ?? ''}${m[3]}`), at: m.index, len: m[0].length } : null; };
function rates(t: string, low: string): Out {
  if (!/\d/.test(t) || !/bps|bit|byte|\bb\/s|\bgb\b|\bmb\b|\btb\b|\bkb\b|gib|mib|\bb\b|pps|packets/i.test(t)) return null;
  /* "how long to download 10 GB at 100 Mbps" */
  const rate = rateIn(t);
  if (/\b(how long|time to|transfer|download|upload|copy|send|sync|back ?up)\b/.test(low) && rate?.v) {
    const rest = t.slice(0, rate.at) + ' ' + t.slice(rate.at + rate.len);
    const sm = new RegExp(`(?:^|[^\\w.])${SIZE}(?![\\w/])`, 'i').exec(rest);
    const size = sm ? R.sizeOf(`${sm[1].replace(/,/g, '')}${sm[2] ?? ''}${sm[3]}`) : null;
    if (size) return say(R.transfer(size, rate.v), 'Worked out exactly: size in bits over the rate.');
  }
  /* "100 Mbps in MB/s", "convert 1 Gbps to MBps" */
  const conv = new RegExp(`${RATE}\\s+(?:in|to|into|as)\\s+([kmgt]i?)?\\s*(bps|bits?\\/s|b\\/s|bytes?\\/s|Bps|B\\/s)\\b`, 'i').exec(t);
  if (conv) {
    const from = R.rateOf(`${conv[1].replace(/,/g, '')}${conv[2] ?? ''}${conv[3]}`), unit = R.rateOf(`1${conv[4] ?? ''}${conv[5]}`);
    if (from && unit) return say(`${conv[1]} ${conv[2] ?? ''}${conv[3]} = ${fmt(from / unit, 4)} ${conv[4] ?? ''}${conv[5]}${/B/.test(conv[5]) !== /B/.test(conv[3]) ? ' (8 bits to a byte)' : ''}.`, 'Converted exactly (rates in powers of 1000).');
  }
  /* "10 Mbps for a month", "how much data is 5 Mbps for 8 hours" */
  const per = /\bfor\s+((?:an?|\d+(?:\.\d+)?)\s*(?:ms|milliseconds?|s|secs?|seconds?|m|mins?|minutes?|h|hrs?|hours?|days?|weeks?|months?|years?))\b/i.exec(t);
  if (per && rate?.v) { const sec = R.durationOf(per[1]); if (sec) return say(R.volume(rate.v, sec), 'Worked out exactly: rate times time.'); }
  /* "packets per second at 1 Gbps (64 byte)", "line rate 10G pps" */
  if (/\b(pps|packets? (per|a) second|frames? (per|a) second|line rate|wire ?rate)\b/.test(low)) {
    const r = rate?.v ?? (() => { const m = /\b(\d+(?:\.\d+)?)\s*(g|m|t)\b/i.exec(t); return m ? Number(m[1]) * (m[2].toLowerCase() === 'g' ? 1e9 : m[2].toLowerCase() === 't' ? 1e12 : 1e6) : null; })();
    const fm = /\b(\d{2,5})[- ]?(?:bytes?|b)\b(?:\s*(?:frames?|packets?))?/i.exec(t.replace(new RegExp(RATE, 'i'), ' '));
    if (r) {
      const sizes = fm ? [Number(fm[1])] : [64, 512, 1518];
      const ls = sizes.map(s => { const w = R.wirePps(r, s); return `- ${w.frame}-byte frames: ${fmt(Math.floor(w.pps))} a second`; });
      return say(`At ${R.rateText(r)} on Ethernet (each frame also takes ${R.ETH_GAP} bytes of preamble and gap on the wire):\n${ls.join('\n')}`, 'Worked out exactly from the frame size and line rate.');
    }
  }
  /* "bdp 1 Gbps 50 ms", "tcp window for 100 Mbps and 80 ms" */
  const rtt = /\b(\d+(?:\.\d+)?)\s*ms\b/i.exec(t);
  if (rtt && rate?.v && /\b(bdp|bandwidth[- ]delay|window|in flight|buffer)\b/.test(low)) {
    const b = R.bdp(rate.v, Number(rtt[1]) / 1000);
    return say(`To fill ${R.rateText(rate.v)} with a ${rtt[1]} ms round trip, ${R.bytesText(b * 8)} must be in flight: the TCP window (and socket buffers) need to be at least that. With a 64 KB window and no window scaling, the most you'd get is ${R.rateText(65535 * 8 / (Number(rtt[1]) / 1000))}.`, 'Worked out exactly: rate times round-trip time.');
  }
  return null;
}

/* ---------- packets: MTU, headers, fragments, serialisation ---------- */
function packets(t: string, low: string): Out {
  if (!/\b(mtu|mss|payload|fragment|fragments|overhead|header|headers|serialis|serializ)/.test(low)) return null;
  const mtuM = /\bmtu\s*(?:of|is|=)?\s*(\d{3,5})\b|\b(\d{3,5})\s*(?:byte\s*)?mtu\b/i.exec(t);
  const mtu = mtuM ? Number(mtuM[1] ?? mtuM[2]) : 1500;
  if (/\bfragment/.test(low)) {
    const tot = /\b(\d{3,5})[- ]?(?:bytes?|b)?\s*(?:ip(?:v4)?\s*)?(?:packet|datagram)|\b(?:packet|datagram)\s*(?:of\s*)?(\d{3,5})\b/i.exec(t);
    const total = tot ? Number(tot[1] ?? tot[2]) : null;
    if (total && /\bipv6\b/.test(low)) return say(`IPv6 routers never fragment: a ${total}-byte packet over a ${mtu} MTU is dropped and the sender gets an ICMPv6 "Packet Too Big" message, then the sender itself fragments (or lowers its MTU). Block that ICMPv6 message and large transfers hang.`, 'IPv6 fragmentation rules.');
    if (total) {
      const fs = R.fragments(total, mtu);
      if (!fs) return null;
      if (fs.length === 1) return say(`A ${total}-byte packet fits a ${mtu} MTU whole: no fragments.`, 'Worked out from the MTU.');
      return say(`A ${total}-byte IPv4 packet over a ${mtu} MTU becomes ${fs.length} fragments (each fragment's data a multiple of 8 bytes, offsets counted in 8s):\n${fs.map((f, k) => `- ${k + 1}: ${f.size} bytes (${f.data} of data), offset ${f.offset}${f.more ? ', more fragments' : ', last'}`).join('\n')}\nWith Don't Fragment set it is dropped instead, and the sender is told the MTU (ICMP type 3 code 4).`, 'Worked out exactly (RFC 791).');
    }
  }
  const names = Object.keys(R.HEADERS).filter(h => new RegExp(`\\b${h}\\b`).test(low));
  const six = names.includes('ipv6');
  const l4 = names.includes('udp') ? 'udp' : names.includes('icmp') ? 'icmp' : 'tcp';
  const stack = [...names.filter(n => !['ipv4', 'ipv6', 'tcp', 'udp', 'icmp'].includes(n)), six ? 'ipv6' : 'ipv4', l4];
  if (/\b(mss|payload|room|max(imum)? (data|segment)|overhead|headers?)\b/.test(low) || names.length) {
    const p = R.payload(mtu, stack);
    return say(`${l4 === 'tcp' ? 'TCP MSS' : `${l4.toUpperCase()} payload`} for a ${mtu} MTU with ${p.used.map(([n]) => n).join(' + ')}: ${p.left} bytes.\n${p.used.map(([n, b]) => `- ${n}: ${b} bytes (${R.HEADERS[n][1]})`).join('\n')}${l4 === 'tcp' ? '\nTCP timestamps (on by default on Linux and macOS) take 12 more from each segment\'s data.' : ''}`, 'Worked out exactly from the header sizes.');
  }
  return null;
}

/* ---------- radio, optics, decibels ---------- */
function radio(t: string, low: string): Out {
  if (!/\b(dbm|mw|watts?|w|fspl|path loss|free[- ]space|noise|dish|antenna|fib(re|er)|attenuation|optical|link budget)\b/i.test(t)) return null;
  const n = (s: string) => Number(s.replace(/,/g, ''));
  let m = /(-?\d+(?:\.\d+)?)\s*dbm\b.*?\b(?:to|in|into|as)\s*(mw|milliwatts?|w|watts?|uw|microwatts?)\b/i.exec(t);
  if (m) { const mw = R.dbmToMw(n(m[1])), u = m[2].toLowerCase(); const v = u.startsWith('m') ? `${fmt(mw, 4)} mW` : u.startsWith('u') || u.startsWith('micro') ? `${fmt(mw * 1000, 3)} \u00b5W` : `${fmt(mw / 1000, 6)} W`; return say(`${m[1]} dBm = ${v}.`, 'Converted exactly: mW = 10^(dBm/10).'); }
  m = /(\d+(?:\.\d+)?)\s*(mw|milliwatts?|w|watts?|uw|microwatts?)\b.*?\b(?:to|in|into|as)\s*dbm\b/i.exec(t);
  if (m) { const u = m[2].toLowerCase(), mw = n(m[1]) * (u.startsWith('mw') || u.startsWith('milli') ? 1 : u.startsWith('u') || u.startsWith('micro') ? 0.001 : 1000); return say(`${m[1]} ${m[2]} = ${fmt(R.mwToDbm(mw), 2)} dBm.`, 'Converted exactly: dBm = 10 log10(mW).'); }
  const freq = /(\d+(?:\.\d+)?)\s*(ghz|mhz|khz)\b/i.exec(t);
  const dist = /(\d+(?:\.\d+)?)\s*(km|kilomet(?:er|re)s?|m|met(?:er|re)s?|mi|miles?)\b/i.exec(t.replace(freq?.[0] ?? '\u0000', ' '));
  if (/\b(fspl|path loss|free[- ]space)\b/.test(low) && freq && dist) {
    const mhz = n(freq[1]) * (freq[2].toLowerCase() === 'ghz' ? 1000 : freq[2].toLowerCase() === 'khz' ? 0.001 : 1);
    const u = dist[2].toLowerCase(), km = n(dist[1]) * (u.startsWith('k') ? 1 : u.startsWith('mi') ? 1.609344 : 0.001);
    return say(`Free-space path loss at ${freq[1]} ${freq[2]} over ${dist[1]} ${dist[2]}: ${fmt(R.fspl(km, mhz), 1)} dB.\nThat is the loss in a clear line of sight; walls, rain, trees and the Fresnel zone add more.`, 'Worked out exactly: 20 log10(km) + 20 log10(MHz) + 32.44.');
  }
  if (/\b(thermal )?noise( floor)?\b/.test(low) && /(\d+(?:\.\d+)?)\s*(ghz|mhz|khz|hz)\b/i.test(t)) {
    const b = /(\d+(?:\.\d+)?)\s*(ghz|mhz|khz|hz)\b/i.exec(t)!, hz = n(b[1]) * ({ ghz: 1e9, mhz: 1e6, khz: 1e3, hz: 1 } as Record<string, number>)[b[2].toLowerCase()];
    const nf = /\b(?:nf|noise figure)\s*(?:of\s*)?(\d+(?:\.\d+)?)/i.exec(t);
    return say(`Thermal noise over ${b[1]} ${b[2]}: ${fmt(R.noise(hz), 1)} dBm${nf ? `, and ${fmt(R.noise(hz, n(nf[1])), 1)} dBm with a ${nf[1]} dB noise figure` : ''}.`, 'Worked out exactly: -174 dBm/Hz + 10 log10(bandwidth) + noise figure.');
  }
  if (/\bdish|parabolic|antenna gain\b/.test(low) && freq) {
    const d = /(\d+(?:\.\d+)?)\s*(m|met(?:er|re)s?|cm|ft|feet)\b/i.exec(t.replace(freq[0], ' '));
    if (d) { const u = d[2].toLowerCase(), metres = n(d[1]) * (u === 'cm' ? 0.01 : u === 'ft' || u === 'feet' ? 0.3048 : 1), ghz = n(freq[1]) * (freq[2].toLowerCase() === 'mhz' ? 0.001 : 1); return say(`A ${d[1]} ${d[2]} dish at ${freq[1]} ${freq[2]}: about ${fmt(R.dishGain(metres, ghz), 1)} dBi (55% efficient).`, 'Worked out from the aperture: 10 log10(eff (pi D / wavelength)^2).'); }
  }
  if (/\bfib(re|er)\b/.test(low) && dist) {
    const nm = /\b(1310|1550|1490|1625|850|1300)\s*(?:nm)?\b/.exec(t)?.[1] ?? '1310';
    const con = /(\d+)\s*connectors?/i.exec(t), sp = /(\d+)\s*splices?/i.exec(t);
    const u = dist[2].toLowerCase(), km = n(dist[1]) * (u.startsWith('k') ? 1 : u.startsWith('mi') ? 1.609344 : 0.001);
    const f = R.fibreLoss(km, nm, con ? n(con[1]) : 2, sp ? n(sp[1]) : 0);
    if (f) return say(`Fibre loss over ${dist[1]} ${dist[2]} at ${nm} nm: about ${fmt(f.total, 2)} dB (${fmt(f.glass, 2)} dB in the glass at ${f.per} dB/km, plus ${con ? con[1] : 2} connectors at 0.5 dB${sp ? ` and ${sp[1]} splices at 0.1 dB` : ''}).\nCompare it with the optics' power budget (transmit power minus receiver sensitivity), and keep 3 dB spare.`, 'Worked out with typical planning values (G.652 fibre, TIA-568 connectors).');
  }
  return null;
}

/* ---------- numbers in other bases, bitwise ---------- */
function bases(t: string, _low: string): Out {
  if (!/\b(binary|hex|hexadecimal|decimal|octal|bin|dec|oct|base ?(2|8|10|16)|bits?|xor|and|or|not|shift|<<|>>)\b|0x[0-9a-f]+|0b[01]+/i.test(t)) return null;
  const val = (s: string): bigint | null => {
    const x = s.trim().toLowerCase().replace(/_/g, '');
    if (/^0x[0-9a-f]+$/.test(x)) return BigInt(x);
    if (/^0b[01]+$/.test(x)) return BigInt(x);
    if (/^0o[0-7]+$/.test(x)) return BigInt(x);
    if (/^\d+$/.test(x)) return BigInt(x);
    return null;
  };
  const shown = (v: bigint) => `${v.toString()} = 0x${v.toString(16).toUpperCase()} = 0b${v.toString(2)}${v < 0x10000n ? ` = 0o${v.toString(8)}` : ''}`;
  let m = /^(?:what is |what's |calculate )?(0x[0-9a-f]+|0b[01]+|\d+)\s*(and|or|xor|&|\||\^|<<|>>)\s*(0x[0-9a-f]+|0b[01]+|\d+)$/i.exec(t);
  if (m) {
    const a = val(m[1]), b = val(m[3]);
    if (a === null || b === null) return null;
    const op = m[2].toLowerCase(), r = op === 'and' || op === '&' ? a & b : op === 'or' || op === '|' ? a | b : op === 'xor' || op === '^' ? a ^ b : op === '<<' ? a << b : a >> b;
    return say(`${m[1]} ${m[2].toUpperCase()} ${m[3]} = ${shown(r)}`, 'Worked out bit by bit.');
  }
  m = /^(?:convert |what is |what's )?(0x[0-9a-f]+|0b[01]+|[01]{4,}|\d+)\s*(?:in |from )?(binary|bin|hex(?:adecimal)?|decimal|dec|octal)?\s*(?:to|in|into|as)\s*(binary|bin|hex(?:adecimal)?|decimal|dec|octal|all bases)$/i.exec(t);
  if (m) {
    const from = (m[2] ?? '').toLowerCase();
    const s = m[1];
    const v = from.startsWith('bin') ? (/^[01]+$/.test(s) ? BigInt(`0b${s}`) : null) : from.startsWith('hex') ? (/^(0x)?[0-9a-f]+$/i.test(s) ? BigInt(s.toLowerCase().startsWith('0x') ? s : `0x${s}`) : null) : from === 'octal' ? BigInt(`0o${s}`) : val(s);
    if (v === null) return null;
    const to = m[3].toLowerCase();
    const out = to.startsWith('bin') ? v.toString(2) : to.startsWith('hex') ? `0x${v.toString(16).toUpperCase()}` : to === 'octal' ? v.toString(8) : to === 'all bases' ? shown(v) : v.toString(10);
    const grouped = to.startsWith('bin') ? out.padStart(Math.ceil(out.length / 8) * 8, '0').replace(/(.{8})(?!$)/g, '$1 ') : out;
    return say(`${s}${from ? ` (${from})` : ''} = ${grouped}${to.startsWith('bin') || to.startsWith('hex') ? ` (decimal ${v.toString()})` : ''}`, 'Converted exactly.');
  }
  return null;
}

/* ---------- MAC addresses ---------- */
function mac(t: string, low: string): Out {
  const m = /\b([0-9a-f]{2}([:-])[0-9a-f]{2}(?:\2[0-9a-f]{2}){4}|[0-9a-f]{4}\.[0-9a-f]{4}\.[0-9a-f]{4})\b/i.exec(t);
  if (!m || !/\b(mac|eui|oui|vendor|format|link-local|ethernet|address|what)\b/.test(low)) return null;
  const hex = m[1].replace(/[^0-9a-f]/gi, '').toLowerCase(), b = hex.match(/../g)!;
  const first = parseInt(b[0], 16), multicast = (first & 1) === 1, local = (first & 2) === 2;
  const eui = [(first ^ 2).toString(16).padStart(2, '0'), b[1], b[2], 'ff', 'fe', b[3], b[4], b[5]];
  const iid = `${eui[0]}${eui[1]}:${eui[2]}${eui[3]}:${eui[4]}${eui[5]}:${eui[6]}${eui[7]}`.replace(/(^|:)0+(?=[0-9a-f])/g, '$1');
  return say([
    `Colons: ${b.join(':')}`, `Dashes (Windows): ${b.join('-').toUpperCase()}`, `Dots (Cisco): ${hex.slice(0, 4)}.${hex.slice(4, 8)}.${hex.slice(8)}`,
    `Vendor prefix (OUI): ${b.slice(0, 3).join(':').toUpperCase()}${local ? ' (but this address is locally administered, so the prefix names no vendor: phones and PCs make up such addresses for privacy)' : ''}`,
    `Kind: ${multicast ? 'multicast (a group, never one device)' : 'unicast'}, ${local ? 'locally administered' : 'globally unique (burned in)'}`,
    `IPv6 interface ID (EUI-64): ${iid}, so its link-local address is fe80::${iid}`,
  ].join('\n'), 'Read as a MAC address: its formats and what its bits say.');
}
