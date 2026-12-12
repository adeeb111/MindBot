/* Questions about a pasted process list, read the same way whatever their wording.

   A question is taken apart into what it is about (a program in the list, a PID, or the whole list), what is measured
   (memory, CPU, how many), and what is wanted (the most, the least, the top few, those over a size, whether one is
   running, whether it is safe to end, what it is). Misspelt words are put right against the words this reader knows
   and the names in the list. Anything left over that is neither means the question is about something else: the
   reader then says nothing and the turn goes on as if nothing were pasted.

   Windows (tasklist, Get-Process) and Linux (ps, top) lists are read alike: they are all a Proc[]. */
import type { Proc, Read } from './paste';
import { procInfo, VERDICT, memText, groups, REMOTE } from './paste';
import { distance } from '../words';

type Out = { text: string; note: string } | null;
const NOTE = 'Answered from the process list you pasted.';
const MB = 1024 * 1024;

/* the words a question about a process list is made of; anything else is about something else */
const MEM = ['memory', 'ram', 'mem', 'eating', 'hogging', 'hog', 'hogs', 'heavy', 'heaviest', 'bigger', 'biggest', 'largest', 'smallest', 'size', 'space', 'footprint', 'consuming', 'consumes', 'consume'];
const CPU = ['cpu', 'processor', 'busy', 'busiest', 'load'];
const MOST = ['most', 'biggest', 'largest', 'heaviest', 'highest', 'top', 'hog', 'hogs', 'hogging', 'eating', 'busiest', 'max', 'maximum'];
const LEAST = ['least', 'smallest', 'lowest', 'fewest', 'min', 'minimum', 'lightest'];
const END = ['kill', 'end', 'stop', 'close', 'disable', 'remove', 'terminate', 'quit', 'uninstall'];
const GLUE = new Set(('what whats which who is are was it its does do did the a an of in on by for to me my this that these those there here any some all ' +
  'how much many show list give tell about explain uses use using used run runs running take takes taking much more less than over under above below ' +
  'at least greater bigger smaller and or with process processes program programs app apps application applications task tasks thing things one ones ' +
  'pid pids id instance instances copy copies currently now right pc computer machine system laptop each per i should can could safe ok okay fine ' +
  'okay be if would will want need number count up open active alive exist exists started go get sort sorted order ordered by descending ascending ' +
  'just only please pls same as between them they their it\'s what\'s who\'s there\'s mb gb kb k m g b megabytes gigabytes kilobytes percent % ' +
  'too lot lots why so high higher heavy most least first five ten three two four free available left total used spare').split(' '));
const KNOWN = new Set([...MEM, ...CPU, ...MOST, ...LEAST, ...END, ...GLUE, 'suspicious', 'malware', 'virus', 'odd', 'weird', 'bad', 'wrong', 'worry', 'unknown', 'top']);
const SHORT = ['what', 'how', 'ram', 'cpu', 'pid', 'top', 'most', 'many', 'much', 'use', 'uses'];
const ALIAS: Record<string, string> = { chrome: 'chrome', edge: 'msedge', defender: 'msmpeng', antivirus: 'msmpeng', word: 'winword', excel: 'excel', teams: 'ms-teams', outlook: 'outlook', firefox: 'firefox', explorer: 'explorer', python: 'python', node: 'node', java: 'java', docker: 'docker', vscode: 'code' };

/* a name as the list groups it: lower case, no ".exe", no per-install suffix, no path or arguments */
const key = (name: string) => name.toLowerCase().trim().replace(/\+$/, '').replace(/^.*[\\/]/, '').replace(/\.exe$/, '').replace(/[-_][0-9a-f]{6,}$/, '').replace(/^\[|\]$/g, '');

/** Put a misspelt word right: against the question words, then against the names in the list. */
function fix(w: string, names: string[]): string {
  if (KNOWN.has(w) || names.includes(w) || /\d/.test(w)) return w;
  /* three letters: only the short question words ("wht", "hwo", "rma") */
  if (w.length === 3) return SHORT.find(c => distance(w, c) === 1 || (c.length === 3 && [...c].sort().join('') === [...w].sort().join(''))) ?? w;
  if (w.length < 3) return w;
  const near = (pool: Iterable<string>) => { let best = '', d = 9; for (const c of pool) { if (Math.abs(c.length - w.length) > 2) continue; const e = distance(w, c); if (e < d) { d = e; best = c; } } return d <= (w.length >= 7 ? 2 : 1) ? best : ''; };
  return near(KNOWN) || near(names) || w;
}

interface Q { words: string[]; names: string[]; pids: number[]; mem: boolean; cpu: boolean; most: boolean; least: boolean; top?: number; over?: number; under?: number; count: boolean; running: boolean; end: boolean; what: boolean; howMuch: boolean; odd: boolean; left: string[] }

function read(raw: string, ps: Proc[]): Q {
  const names = [...new Set(ps.map(p => key(p.name)))];
  const low = raw.toLowerCase().replace(/[?!,;"]+/g, ' ').replace(/\.(?=\s|$)/g, ' ');
  /* sizes come first, so "over 200 MB" is not a PID 200 */
  const size = (s: string, u: string) => Number(s) * (/^g/.test(u) ? 1024 * MB : /^k/.test(u) ? 1024 : MB);
  const ov = /\b(?:over|above|more than|bigger than|greater than|at least|>)\s*(\d+(?:\.\d+)?)\s*(gb|g|mb|m|kb|k)\b/.exec(low);
  const un = /\b(?:under|below|less than|smaller than|<)\s*(\d+(?:\.\d+)?)\s*(gb|g|mb|m|kb|k)\b/.exec(low);
  const rest = low.replace(/\d+(?:\.\d+)?\s*(?:gb|g|mb|m|kb|k)\b/g, ' ');
  const words = rest.split(/\s+/).filter(Boolean).map(w => fix(w.replace(/\.exe$/, ''), names));
  const has = (list: string[]) => words.some(w => list.includes(w));
  const topN = /\btop\s*(\d{1,2})\b|\b(\d{1,2})\s+(?:biggest|largest|heaviest|busiest|top)\b/.exec(rest);
  const pidSet = new Set(ps.map(p => p.pid));
  const pids = words.filter(w => /^\d{1,7}$/.test(w) && pidSet.has(Number(w)) && !(topN && (w === topN[1] || w === topN[2]))).map(Number);
  /* names: as in the list, the start of one ("anydesk"), or a common alias ("edge") */
  const found: string[] = [], left: string[] = [];
  /* names with spaces ("memory compression", "system idle process") are found as phrases first */
  let ws = words;
  for (const n of names.filter(x => x.includes(' '))) {
    const at = ws.join(' ').indexOf(n);
    if (at >= 0) { found.push(n); ws = ws.join(' ').replace(n, ' ').split(/\s+/).filter(Boolean); }
  }
  for (const w of ws) {
    if (/^\d+$/.test(w)) { if (!pids.includes(Number(w)) && !(topN && (w === topN[1] || w === topN[2]))) left.push(w); continue; }
    const k = key(w);
    const hit = names.includes(k) ? k : ALIAS[k] && names.includes(ALIAS[k]) ? ALIAS[k] : k.length >= 4 && !KNOWN.has(k) ? names.find(n => n.startsWith(k)) : undefined;
    if (hit) { found.push(hit); continue; }
    if (!KNOWN.has(w)) left.push(w);
  }
  /* the question as put right, for the phrases below */
  const said = words.join(' ');
  const count = /\bhow many\b|\bnumber of\b|\bcount\b/.test(said);
  return {
    words, names: [...new Set(found)], pids, left,
    mem: has(MEM) || !!ov || !!un, cpu: has(CPU), most: has(MOST) || !!topN, least: has(LEAST), top: topN ? Number(topN[1] ?? topN[2]) : undefined,
    over: ov ? size(ov[1], ov[2]) : undefined, under: un ? size(un[1], un[2]) : undefined, count,
    running: /\b(is|are|any|anything)\b.*\b(running|open|active|alive|there|on)\b|\brunning\b/.test(said) && !count,
    end: has(END), what: /\b(what|whats|what's|who|tell me about|explain|describe)\b/.test(said), howMuch: /\bhow much\b/.test(said),
    odd: /\b(suspicious|malware|virus|anything (bad|wrong|odd|weird)|should i worry)\b/.test(low),
  };
}

/** Answer a question about the process list in r, or null when the question is about something else. */
export function askProcs(raw: string, r: Read): Out {
  const ps = r.procs ?? [];
  if (!ps.length) return null;
  const q = read(raw, ps);
  const os = r.os === 'windows' ? 'windows' : 'linux';
  /* words this reader does not know, and no name or PID from the list: a question about something else */
  if (q.left.length && !q.names.length && !q.pids.length) {
    /* "is chrome running": one name that is not in the list */
    if (q.left.length === 1 && (/\brunning\b/.test(raw.toLowerCase()) || q.mem || q.cpu || q.count || q.end) && q.left[0].length >= 3) return { text: `No ${q.left[0]} in the list you pasted: it wasn't running when the list was made.`, note: NOTE };
    return null;
  }
  const cpuText = (n: number) => `${Math.round(n * 10) / 10}${r.kind === 'get-process' ? ' s of CPU time' : '% CPU'}`;
  const about = (name: string) => { const i = procInfo(name, os); return i ? `\n${name}: ${i.what}. ${VERDICT[i.verdict] ?? ''}`.trimEnd() : ''; };
  const byKey = (k: string) => ps.filter(p => key(p.name) === k);
  const sum = (xs: Proc[], f: (p: Proc) => number | undefined) => xs.reduce((a, p) => a + (f(p) ?? 0), 0);
  const hasMem = ps.some(p => p.mem !== undefined), hasCpu = ps.some(p => p.cpu !== undefined);
  const measure: 'mem' | 'cpu' = q.cpu && !q.mem ? 'cpu' : 'mem';
  if (measure === 'cpu' && !hasCpu) return { text: `The list you pasted ${r.kind === 'tasklist' ? '(tasklist) has no CPU column: tasklist /v shows CPU time, and Task Manager shows CPU %.' : 'doesn\'t show CPU use.'}`, note: NOTE };
  if (measure === 'mem' && (q.most || q.least || q.over !== undefined || q.under !== undefined) && !hasMem) return { text: 'The list you pasted doesn\'t show memory.', note: NOTE };

  /* one PID */
  if (q.pids.length === 1 && !q.names.length) {
    const p = ps.find(x => x.pid === q.pids[0])!;
    return { text: `PID ${p.pid} is ${p.name}${p.mem ? `, using ${memText(p.mem)}` : ''}${p.cpu ? ` and ${cpuText(p.cpu)}` : ''}${p.user ? `, run by ${p.user}` : ''}.${about(p.name)}`, note: NOTE };
  }
  const compare = /\b(or|vs|versus|compare|than|between)\b/.test(raw.toLowerCase());
  const missing = compare ? q.left.filter(w => w.length >= 3 && !['or', 'vs', 'versus', 'compare', 'than', 'between'].includes(w)) : [];
  if (q.names.length > 1 || (q.names.length === 1 && missing.length)) {
    const rows = q.names.map(k => { const xs = byKey(k); return `- ${xs[0].name}: ${xs.length} process${xs.length === 1 ? '' : 'es'}${hasMem ? `, ${memText(sum(xs, p => p.mem))}` : ''}${hasCpu ? `, ${cpuText(sum(xs, p => p.cpu))}` : ''}`; });
    for (const m of missing) rows.push(`- ${m}: not in the list you pasted`);
    const tot = q.names.map(k => ({ name: byKey(k)[0].name, v: sum(byKey(k), p => (measure === 'mem' ? p.mem : p.cpu)) })).sort((a, b) => b.v - a.v);
    const lead = compare && tot.length > 1 && tot[0].v > 0 ? `${tot[0].name} uses more ${measure === 'mem' ? 'memory' : 'CPU'}.\n` : compare && tot.length === 1 ? `Only ${tot[0].name} is running.\n` : '';
    return { text: lead + rows.join('\n'), note: NOTE };
  }
  /* one program, by name */
  if (q.names.length === 1) {
    const k = q.names[0], xs = byKey(k), name = xs[0].name, n = xs.length;
    const pidList = xs.slice(0, 8).map(p => p.pid).join(', ') + (n > 8 ? ` and ${n - 8} more` : '');
    if (q.count) return { text: `${n} ${name} process${n === 1 ? '' : 'es'} in the list you pasted.`, note: NOTE };
    const big = [...xs].sort((a, b) => (b.mem ?? 0) - (a.mem ?? 0))[0];
    const use = [hasMem ? `${memText(sum(xs, p => p.mem))} of memory${n > 1 ? ' in all' : ''}` : '', hasCpu ? cpuText(sum(xs, p => p.cpu)) : ''].filter(Boolean).join(' and ');
    const line = `${name} is running: ${n === 1 ? `PID ${xs[0].pid}` : `${n} processes (PID ${pidList})`}${use ? `, using ${use}` : ''}.${n > 1 && hasMem ? ` The largest is PID ${big.pid} with ${memText(big.mem ?? 0)}.` : ''}`;
    const rank = hasMem ? groups(ps).findIndex(g => key(g.name) === k) + 1 : 0;
    const where = rank && (q.mem || q.howMuch) ? ` That is ${rank === 1 ? 'the most' : `number ${rank}`} of ${groups(ps).length} programs by memory.` : '';
    return { text: line + where + about(name), note: NOTE };
  }
  if (q.odd) return null;
  if (q.left.length) return null;

  /* the whole list */
  const val = (p: { mem?: number; cpu?: number }) => (measure === 'mem' ? p.mem ?? 0 : p.cpu ?? 0);
  const show = (v: number) => (measure === 'mem' ? memText(v) : cpuText(v));
  if (q.over !== undefined || q.under !== undefined) {
    const xs = ps.filter(p => (p.mem ?? 0) > (q.over ?? -1) && (q.under === undefined || (p.mem ?? 0) < q.under)).sort((a, b) => (b.mem ?? 0) - (a.mem ?? 0));
    const what = q.over !== undefined ? `over ${memText(q.over)}` : `under ${memText(q.under!)}`;
    if (!xs.length) return { text: `No process in the list uses ${what}.`, note: NOTE };
    return { text: `${xs.length} process${xs.length === 1 ? '' : 'es'} use${xs.length === 1 ? 's' : ''} ${what}:\n${xs.slice(0, 15).map(p => `- ${p.name} (PID ${p.pid}): ${memText(p.mem ?? 0)}`).join('\n')}${xs.length > 15 ? `\n…and ${xs.length - 15} more.` : ''}`, note: NOTE };
  }
  if (q.count) return { text: `${ps.length} processes in the list you pasted, from ${groups(ps).length} programs.`, note: NOTE };
  if (q.most || q.least || q.top || ((q.mem || q.cpu) && /\b(uses?|using|eating|taking|consum\w*|hog\w*)\b/.test(q.words.join(' ')))) {
    const g = groups(ps).filter(x => val(x) > 0 || q.least).sort((a, b) => (q.least && !q.most ? val(a) - val(b) : val(b) - val(a)));
    if (!g.length) return { text: `Every process in the list shows 0${measure === 'mem' ? ' memory' : '% CPU'}: it was idle when the list was made.`, note: NOTE };
    if (q.top && q.top > 1) return { text: `${q.least && !q.most ? 'Using the least' : 'Using the most'} ${measure === 'mem' ? 'memory' : 'CPU'}:\n${g.slice(0, q.top).map(x => `- ${x.name}${x.n > 1 ? ` (${x.n} processes)` : ''}: ${show(val(x))}`).join('\n')}${g.length < q.top ? `\nThe rest show 0${measure === 'mem' ? '' : '%'}.` : ''}`, note: NOTE };
    const top = g[0];
    const one = [...ps].sort((a, b) => (q.least && !q.most ? val(a) - val(b) : val(b) - val(a)))[0];
    const word = q.least && !q.most ? 'the least' : 'the most';
    return { text: `${top.name}${top.n > 1 ? `, across ${top.n} processes,` : ''} uses ${word} ${measure === 'mem' ? 'memory' : 'CPU'}: ${show(val(top))}.${top.n > 1 && one.name !== undefined ? ` The single ${q.least && !q.most ? 'smallest' : 'largest'} process is ${one.name} (PID ${one.pid}) with ${show(val(one))}.` : ''}${about(top.name)}`, note: NOTE };
  }
  return null;
}

/** Processes worth a look: names that imitate Windows ones, and remote-control tools, each said once. */
export function oddProcs(r: Read): string {
  const ps = r.procs ?? [], os = r.os === 'windows' ? 'windows' : 'linux';
  const why = new Map<string, { pids: number[]; why: string }>();
  for (const p of ps) {
    const i = procInfo(p.name, os);
    const w = i?.verdict === 'suspicious' ? `${i.what}.` : os === 'windows' && REMOTE.test(key(p.name)) ? 'remote-control software: fine if you installed it; if you didn\'t, someone may have access to this PC.' : '';
    if (!w) continue;
    const e = why.get(p.name) ?? { pids: [], why: w };
    e.pids.push(p.pid); why.set(p.name, e);
  }
  const unknown = [...new Set(ps.filter(p => !why.has(p.name) && !procInfo(p.name, os)).map(p => p.name))];
  const odd = [...why].map(([n, e]) => `- ${n} (PID ${e.pids.join(', ')}): ${e.why}`);
  return `${odd.length ? `Worth checking:\n${odd.join('\n')}` : `Nothing in the list imitates a ${os === 'windows' ? 'Windows' : 'system'} process name or is remote-control software.`}${unknown.length ? `\nNames I don't know (most are ordinary apps and drivers): ${unknown.slice(0, 10).join(', ')}${unknown.length > 10 ? ` and ${unknown.length - 10} more` : ''}.` : ''}\nA name alone proves nothing: check where its file is (${os === 'windows' ? 'Task Manager > right-click > Open file location' : 'ls -l /proc/PID/exe'}) and scan it.`;
}

/* which fact a question asks for: the fact's label, and the words that ask for it */
const ASKS: [RegExp, RegExp][] = [
  [/^(Available|Available Physical Memory)$/, /\b(free|available|left|spare|unused)\b/],
  [/^(Memory|Total Physical Memory)$/, /\b(total|installed|have)\b.*\b(memory|ram)\b|\b(memory|ram)\b.*\b(total|installed|have)\b|^how much (memory|ram)( is there)?$/],
  [/^(Distribution|Operating system|OS Name)$/, /\b(os|operating system|distro|distribution|which (linux|windows)|what (linux|windows)|edition)\b/],
  [/^(Version|OS Version)$/, /\b(version|build)\b/],
  [/^Kernel$/, /\bkernel\b/],
  [/^(Up|System Boot Time)$/, /\b(uptime|up for|how long|boot|booted|since|restarted|rebooted)\b/],
  [/^Load/, /\bload\b/],
  [/^(Host|Host Name)$/, /\b(hostname|host name|host|computer name|machine name|called)\b/],
  [/^(Architecture|System Type)$/, /\b(arch|architecture|64.?bit|32.?bit|x64|x86|arm)\b/],
  [/^Swap used$/, /\b(swap|pagefile|page file)\b/],
  [/^(CPU|Processor\(s\))$/, /\b(cpu|processor|processors)\b/],
  [/^(System Manufacturer|System Model)$/, /\b(model|manufacturer|make|brand)\b/],
  [/^BIOS Version$/, /\bbios\b/],
  [/^Hotfix/, /\b(hotfix|hotfixes|updates installed|patches|patch)\b/],
  [/^Domain$/, /\bdomain\b/],
  [/^Original Install Date$/, /\binstall(ed)?\b/],
  [/^(Likely cause|Usual cause|Means|Usually|Fix|Next)$/, /\b(why|cause|fix|mean|means|meaning|what should i do|what do i do|how do i fix|solve|solution)\b/],
  [/^(Error|Error ID|Stop code|Exception|Says|Faulting module|Program|Driver named)$/, /\b(error|stop code|exception|code|crashed|crash|module|driver|which program|what program)\b/],
  [/^(Round trip|Replies|TTL)$/, /\b(ping|latency|round trip|loss|lost|replies|packets|ttl|fast|slow)\b/],
  [/^(Hops|Last hop that answered|Hops that did not answer)$/, /\b(hops?|where does it stop|stops|dies|last)\b/],
  [/^(State|Unit|Main PID|Services that failed|Loaded)$/, /\b(state|status|running|failed|active|enabled|loaded)\b/],
  [/^(Failed logins|Crashes|Disk errors|Out of memory|Overheating)$/, /\b(failed logins?|crash|crashes|disk errors?|out of memory|oom|overheat|overheating|hot|temperature)\b/],
];

/** A question about the facts a paste gave (free, uname, os-release, systeminfo, ping, an error), or null. */
export function askFacts(raw: string, r: Read): Out {
  const facts = (r.facts ?? []).filter(([k]) => !k.startsWith('_'));
  if (!facts.length) return null;
  const low = raw.toLowerCase().replace(/[?!.,;"]+/g, ' ').replace(/\s+/g, ' ').trim();
  const hits = facts.filter(([k]) => ASKS.some(([label, words]) => label.test(k) && words.test(low)));
  if (!hits.length) return null;
  /* every other word must be a question word or a word of what was asked: "why is the sky blue" is not about the paste */
  const own = new Set(hits.flatMap(([k, v]) => `${k} ${v}`.toLowerCase().split(/[^a-z0-9]+/)));
  const asked = ASKS.filter(([label]) => hits.some(([k]) => label.test(k))).map(([, w]) => w);
  const left = low.split(' ').filter(w => w && !GLUE.has(w) && !KNOWN.has(w) && !own.has(w) && !asked.some(re => re.test(w)) && !/^(free|available|left|spare|total|installed|have|os|linux|windows|ubuntu|debian|fedora|arch|kernel|version|build|uptime|boot|host|hostname|name|computer|machine|swap|bios|domain|model|brand|make|error|code|ping|latency|loss|state|status|failed|cause|fix|mean|crash|crashed|do|did|it|this|that)$/.test(w));
  if (left.length) return null;
  return { text: hits.map(([k, v]) => `${k}: ${v}`).join('\n'), note: `Answered from the ${r.title.replace(/^an? /, '')} you pasted.` };
}
