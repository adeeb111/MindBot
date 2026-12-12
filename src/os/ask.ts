/* Questions about Windows and Linux: what a process is and whether it is safe to end, what an error code, event ID,
   signal, exit code or port means, what a command or folder is for, how to do a common task, and questions about
   what was pasted before ("which uses the most memory?", "what is PID 4120?", "which route does 8.8.8.8 take?").
   Null when the question is none of these, so the rest of MindBot answers it. */
import { WIN_PROCS, WIN_SERVICES, WIN_COMMANDS, WIN_PATHS, WIN_HOWTO } from './windows';
import { LINUX_COMMANDS, LINUX_PATHS, LINUX_HOWTO } from './linux';
import { WIN32, HEX, BUGCHECK, EVENTS, SIGNALS, ERRNO, EXIT, PORTS } from './codes';
import { procInfo, VERDICT, kept, groups, memText, routeList, type Read } from './paste';
import { term } from './terms';

type Out = { text: string; note: string } | null;
const say = (text: string, note: string): Out => ({ text, note });
const which = (low: string): 'windows' | 'linux' | 'any' => (/\b(windows|win(10|11)?|powershell|cmd|command prompt|task manager|\.exe\b|registry|event viewer)\b/.test(low) ? 'windows' : /\b(linux|ubuntu|debian|fedora|centos|rhel|arch|mint|unix|bash|systemd|terminal|shell|wsl)\b/.test(low) ? 'linux' : 'any');

const norm = (raw: string) => { const t = raw.trim().replace(/[?!.]+$/, '').replace(/\s+/g, ' '); return [t, t.toLowerCase()] as const; };
/** A question about what was pasted before: answered at once, before anything else. */
export function askPasted(raw: string): Out { const [t, low] = norm(raw); return aboutPaste(t, low); }
/** What a process, code, command, folder or word is, and how to do a task: general knowledge, so it is asked only
 *  once your files had nothing (chat.ts), the way MindBot's other knowledge is. */
export function askOs(raw: string): Out {
  const [t, low] = norm(raw);
  const how = /^(how|what'?s the (best )?way|show me how|tell me how)\b/.test(low) ? howto(t, low) : null;
  return how ?? codes(t, low) ?? process(t, low) ?? command(t, low) ?? place(t, low) ?? term(t) ?? howto(t, low);
}

/* ---------- the last paste ---------- */
function aboutPaste(t: string, low: string): Out {
  const r = kept();
  if (!r || Date.now() - r.at > 3 * 3600_000) return null;
  const ps = r.procs ?? [];
  if (ps.length) {
    if (/\b(most|biggest|largest|highest|top|heaviest|hog|hogging|eating|using (the )?most)\b.*\b(memory|ram|mem)\b|\b(memory|ram)\b.*\b(most|biggest|top)\b/.test(low)) {
      const g = groups(ps).filter(x => x.mem > 0);
      if (!g.length) return say('The list you pasted doesn\'t show memory.', 'Answered from the process list you pasted.');
      const one = [...ps].filter(p => p.mem).sort((a, b) => b.mem! - a.mem!)[0];
      const top = g[0];
      const i = procInfo(top.name, r.os === 'windows' ? 'windows' : 'linux');
      return say(`${top.name}${top.n > 1 ? `, across ${top.n} processes,` : ''} uses the most memory: ${memText(top.mem)}.${top.n > 1 ? ` The single largest process is ${one.name} (PID ${one.pid}) with ${memText(one.mem!)}.` : ''}${i ? `\n${top.name}: ${i.what}. ${VERDICT[i.verdict] ?? ''}` : ''}`, 'Answered from the process list you pasted.');
    }
    if (/\b(most|biggest|highest|top|using (the )?most)\b.*\bcpu\b|\bcpu\b.*\b(most|highest|top)\b/.test(low)) {
      const g = groups(ps).filter(x => x.cpu > 0).sort((a, b) => b.cpu - a.cpu);
      if (!g.length) return say(`The list you pasted ${r.kind === 'tasklist' ? '(tasklist) has no CPU column: tasklist /v shows CPU time, and Task Manager shows CPU %.' : 'doesn\'t show CPU use.'}`, 'Answered from the process list you pasted.');
      return say(`${g[0].name} uses the most CPU: ${Math.round(g[0].cpu * 10) / 10}${r.kind === 'get-process' ? ' seconds in all since it started (Get-Process shows CPU time, not a percentage)' : '%'}.`, 'Answered from the process list you pasted.');
    }
    const pid = /\b(?:pid|process(?: id)?)\s*#?\s*(\d{1,7})\b/.exec(low);
    if (pid) {
      const p = ps.find(x => x.pid === Number(pid[1]));
      if (!p) return say(`PID ${pid[1]} isn't in the list you pasted.`, 'Answered from the process list you pasted.');
      const i = procInfo(p.name, r.os === 'windows' ? 'windows' : 'linux');
      return say(`PID ${p.pid} is ${p.name}${p.mem ? `, using ${memText(p.mem)}` : ''}${p.cpu ? ` and ${p.cpu}${r.kind === 'get-process' ? ' s of CPU' : '% CPU'}` : ''}${p.user ? `, run by ${p.user}` : ''}.${i ? `\n${i.what}. ${VERDICT[i.verdict] ?? ''}` : ''}`, 'Answered from the process list you pasted.');
    }
    if (/\bhow many\b.*\b(process|processes|copies|instances)\b/.test(low)) {
      const name = /\bhow many\s+(\S+?)(?:\.exe)?\s+(?:process|processes|copies|instances)/.exec(low)?.[1];
      if (name && !/^(processes|copies|instances)$/.test(name)) { const n = ps.filter(p => p.name.toLowerCase().replace(/\.exe$/, '') === name).length; return say(`${n} ${name} process${n === 1 ? '' : 'es'} in the list you pasted.`, 'Answered from the process list you pasted.'); }
      return say(`${ps.length} processes in the list you pasted.`, 'Answered from the process list you pasted.');
    }
    if (/\b(suspicious|malware|virus|anything (bad|wrong|odd|weird)|should i worry)\b/.test(low)) {
      const odd = ps.filter(p => { const i = procInfo(p.name, r.os === 'windows' ? 'windows' : 'linux'); return i?.verdict === 'suspicious' || (r.os === 'windows' && /^(anydesk|teamviewer|rustdesk|screenconnect)/i.test(p.name)); });
      const unknown = [...new Set(ps.filter(p => !procInfo(p.name, r.os === 'windows' ? 'windows' : 'linux')).map(p => p.name))];
      return say(`${odd.length ? `Worth checking: ${odd.map(p => `${p.name} (PID ${p.pid})`).join(', ')}.` : 'Nothing in the list imitates a Windows process name or is remote-control software.'}${unknown.length ? `\nNames I don't know (most are ordinary apps and drivers): ${unknown.slice(0, 15).join(', ')}${unknown.length > 15 ? ` and ${unknown.length - 15} more` : ''}.` : ''}\nA name alone proves nothing: check where its file is (Task Manager > right-click > Open file location) and scan it.`, 'Answered from the process list you pasted.');
    }
  }
  if (r.conns?.length && /\b(port|listening|listen|open|connections?)\b/.test(low)) {
    const port = /\bport\s*(\d{1,5})\b/.exec(low);
    if (port) {
      const hits = r.conns.filter(c => new RegExp(`:${port[1]}$`).test(c.local) || new RegExp(`:${port[1]}$`).test(c.remote));
      return say(hits.length ? hits.slice(0, 8).map(c => `${c.proto} ${c.local} \u2192 ${c.remote} ${c.state}${c.prog ? ` (${c.prog})` : c.pid !== undefined ? ` (PID ${c.pid})` : ''}`).join('\n') : `Port ${port[1]} isn't in the list you pasted.`, 'Answered from the connections you pasted.');
    }
  }
  if (r.routes?.length && /\b(route|routing|next hop|gateway|default)\b/.test(low) && /\d+\.\d+\.\d+\.\d+|[0-9a-f]+:[0-9a-f:]+/i.test(t)) return null;
  if (r.routes?.length && /\bdefault (route|gateway)\b/.test(low)) {
    const d = r.routes.filter(x => x.net === '0.0.0.0/0' || x.net === '::/0');
    return say(d.length ? d.map(x => `${x.net} via ${x.via ?? 'direct'}${x.dev ? ` on ${x.dev}` : ''}${x.metric ? `, metric ${x.metric}` : ''}`).join('\n') : 'The table you pasted has no default route.', 'Answered from the routing table you pasted.');
  }
  if (r.disks?.length && /\b(full|space|disk|free)\b/.test(low)) {
    const d = [...r.disks].sort((a, b) => b.pct - a.pct)[0];
    return say(`The fullest is ${d.on}: ${d.pct}% used, ${d.avail} free.`, 'Answered from the disk list you pasted.');
  }
  return null;
}
/** The kept routing table, for net/ask.ts. */
export function keptRoutes() { const r: Read | null = kept(); return r?.routes?.length ? routeList(r) : undefined; }

/* ---------- codes ---------- */
function codes(t: string, low: string): Out {
  let m = /\b0x([0-9a-f]{8})\b/i.exec(t) ?? (/\b(error|code|hresult|status|exception)\b/.test(low) ? /\b([8c][0-9a-f]{7})\b/i.exec(t) : null);
  if (m) {
    const k = m[1].toUpperCase(), h = HEX[k];
    if (h) return say(`0x${k}${h[0] ? ` (${h[0]})` : ''}: ${h[1]}.${h[2] ? `\n${h[2]}` : ''}`, 'Looked up in the Windows error codes.');
    if (k.startsWith('8007')) { const w = WIN32[parseInt(k.slice(4), 16)]; if (w) return say(`0x${k} is Win32 error ${parseInt(k.slice(4), 16)} (${w[0]}) wrapped as an HRESULT: ${w[1]}.${w[2] ? `\n${w[2]}` : ''}`, 'Looked up in the Windows error codes (an HRESULT ending in a Win32 code).'); }
    const bc = BUGCHECK[k.replace(/^0+/, '')];
    if (bc) return say(`Stop code 0x${k}: ${bc[0]}. Usually ${bc[1]}.`, 'Looked up in the Windows stop codes.');
    if (/\b(error|code|failed|exception)\b/.test(low)) return say(`I don't know 0x${k}. ${k.startsWith('8007') ? 'It is a Win32 error wrapped as an HRESULT: the last four hex digits are the Win32 code.' : k.startsWith('C') ? 'It is an NTSTATUS error (C = error).' : k.startsWith('8') ? 'It is an HRESULT failure; the middle digits name the part of Windows it came from.' : ''} Searching the exact code with the program's name usually finds it.`, 'Not in the Windows error codes I know.');
  }
  m = /\b(?:stop code|bsod|blue screen|bugcheck)\b.*?\b([A-Z][A-Z_]{8,})\b/.exec(t) ?? /\b([A-Z]+(?:_[A-Z]+){2,})\b/.exec(t);
  if (m) { const hit = Object.entries(BUGCHECK).find(([, v]) => v[0] === m![1]); if (hit) return say(`${hit[1][0]} (stop code 0x${hit[0]}): usually ${hit[1][1]}.\nReliability Monitor (perfmon /rel) shows when it happened; the dumps are in C:\\Windows\\Minidump, and WinDbg's !analyze -v names the driver.`, 'Looked up in the Windows stop codes.'); }
  m = /\bevent(?:\s*id)?\s*#?\s*(\d{1,5})\b|\b(\d{3,5})\s+event\b/.exec(low);
  if (m) { const n = Number(m[1] ?? m[2]), e = EVENTS[n]; if (e) return say(`Event ${n} (${e[0]}): ${e[1]}.`, 'Looked up in the Windows event IDs.'); if (/\bevent\s*id\b/.test(low)) return say(`I don't know event ${n} by heart: its meaning depends on its source, which Event Viewer shows beside it.`, 'Not in the Windows event IDs I know.'); }
  m = /\b(?:signal|sig)\s*(\d{1,2})\b|\b(sig[a-z]{3,6})\b/i.exec(t);
  if (m) { const s = SIGNALS.find(x => (m![1] ? x[0] === Number(m![1]) : x[1] === m![2].toUpperCase())); if (s) return say(`${s[1]} (signal ${s[0]}): ${s[2]}.${s[0] === 9 ? ' Use it only when SIGTERM (15) didn\'t work.' : ''}`, 'Looked up in the Linux signals.'); }
  m = /\bexit(?:ed)?(?: with)?(?: status| code)?\s*(\d{1,3})\b|\b(?:status|code)\s*(\d{1,3})\b.*\b(exit|exited|container|pod|script)\b/.exec(low);
  if (m) { const n = Number(m[1] ?? m[2]), e = EXIT[n] ?? (n > 128 && n < 160 ? `ended by signal ${n - 128} (${SIGNALS.find(x => x[0] === n - 128)?.[1] ?? '?'})` : n > 0 && n < 126 ? 'an error the program itself chose: its documentation or log says which' : null); if (e) return say(`Exit code ${n}: ${e}.`, 'Looked up in the shell exit codes.'); }
  m = /\b(E[A-Z0-9]{3,14})\b/.exec(t) ?? /\berrno\s*(\d{1,3})\b/.exec(low);
  if (m) { const e = ERRNO.find(x => x[1] === m![1] || x[0] === Number(m![1])); if (e) return say(`${e[1]} (errno ${e[0]}): ${e[2]}.`, 'Looked up in the Linux error numbers.'); }
  m = /\b(?:win32 |windows |system )?error(?: code)?\s*(\d{1,5})\b/.exec(low);
  if (m && which(low) !== 'linux') { const w = WIN32[Number(m[1])]; if (w) return say(`Windows error ${m[1]} (${w[0]}): ${w[1]}.${w[2] ? `\n${w[2]}` : ''}`, 'Looked up in the Windows error codes.'); }
  m = /\bport\s*(\d{1,5})\b|\b(\d{2,5})\s*(?:\/(?:tcp|udp))?\s+port\b/.exec(low);
  if (m && /\b(what|which|is|for|used|port)\b/.test(low)) { const n = Number(m[1] ?? m[2]), p = PORTS[n]; if (p) return say(`Port ${n} (${p[0]}): ${p[1]}.`, 'Looked up in the well-known ports.'); if (n < 65536) return say(`Port ${n} isn't a well-known one${n >= 49152 ? ': it is in the dynamic range (49152 to 65535) programs pick from for their own end of a connection' : n >= 1024 ? ': ports from 1024 up are registered or picked by programs as they like' : ''}. On the machine itself, netstat -ano (Windows) or ss -tulpn (Linux) shows which program has it.`, 'Not in the well-known ports.'); }
  return null;
}

/* ---------- processes and services ---------- */
function process(t: string, low: string): Out {
  const m = /\b([\w.-]+\.exe)\b/i.exec(t) ?? /\b(?:what(?:'s| is)|is|why is|should i (?:end|kill|stop|close)|can i (?:end|kill|stop|close|disable)|safe to (?:end|kill|stop|close|disable))\s+(?:the\s+)?([\w.-]+?)(?:\s+(?:process|service|daemon|running|using|safe|eating|taking|high|so))/i.exec(t)
    ?? /^(?:what(?:'s| is)\s+)?([\w.-]+?)(?:\s+process)?$/i.exec(t);
  if (!m) return null;
  const name = m[1].toLowerCase();
  const os = name.endsWith('.exe') ? 'windows' : which(low);
  const i = procInfo(name, os);
  const svc = WIN_SERVICES[name.replace(/\.exe$/, '')];
  if (!i && !svc) return null;
  /* a bare name ("what is python") is a process only when it is a part of the system or is called one */
  if (i && !m[0].toLowerCase().includes('.exe') && !/\b(process|daemon|service|running|task manager|safe to|end|kill|using)\b/.test(low) && !['c', 's', 'suspicious'].includes(i.verdict)) return null;
  if (!i && svc) return say(`${name} is the ${svc[0]} service: ${svc[1]}. ${svc[2] ? 'Stopping it is safe, but what it does stops too.' : 'Leave it running.'}`, 'Looked up in the Windows services.');
  const out = [`${name}: ${i!.what}.`, VERDICT[i!.verdict] ?? ''];
  const w = WIN_PROCS[name.replace(/\.exe$/, '')];
  if (w?.[2]) out.push(`The genuine one lives in ${w[2]}; a copy anywhere else is not Windows'.`);
  if (/\b(high|using|eating|taking|lots of|so much|100%|why)\b/.test(low)) {
    const why = HIGH[name.replace(/\.exe$/, '')];
    if (why) out.push(why);
  }
  return say(out.filter(Boolean).join('\n'), `Looked up in what I know of ${os === 'linux' ? 'Linux' : 'Windows'} processes.`);
}
/* why a process may be busy, and what to do */
const HIGH: Record<string, string> = {
  svchost: 'To see which service a busy svchost runs: Task Manager > Details > right-click > Go to service(s), or tasklist /svc /fi "pid eq 1234". Windows Update, Delivery Optimization and SysMain are the usual ones.',
  msmpeng: 'Defender is scanning: high after updates or when many files change. Excluding a large build or VM folder (Windows Security > Virus protection > Exclusions) helps, if you trust it.',
  'system': 'Busy System is a driver: update graphics, network and storage drivers. Resource Monitor or Windows Performance Recorder shows which.',
  'memory compression': 'Large means RAM is full and Windows is compressing rather than paging. Close programs or add RAM; it is not a problem in itself.',
  searchindexer: 'Indexing catches up after many new files. It settles; or limit what is indexed in Settings > Privacy & security > Searching Windows.',
  tiworker: 'Installing updates: leave it to finish, then restart.',
  wmiprvse: 'Something keeps asking WMI: Event Viewer > Applications and Services Logs > Microsoft > Windows > WMI-Activity > Operational names the client process.',
  dwm: 'Usually the graphics driver, or many monitors at high refresh rates: update the driver.',
  explorer: 'A shell extension or a network drive that doesn\'t answer: restart Explorer; ShellExView finds a bad extension.',
  vmmem: 'WSL or Docker is holding memory: wsl --shutdown frees it; cap it in .wslconfig.',
  vmmemwsl: 'WSL is holding memory: wsl --shutdown frees it; cap it in .wslconfig.',
  audiodg: 'An audio enhancement or a buggy audio driver: turn off enhancements in Sound settings.',
  kswapd: 'Memory is short: the kernel is busy reclaiming. Add memory or swap, or find what grew (ps aux --sort=-%mem).',
  kworker: 'Find what it is doing: perf top, or cat /proc/<pid>/stack; often an ACPI or disk event storm.',
};

/* ---------- commands ---------- */
function command(t: string, low: string): Out {
  const m = /^(?:what(?:'s| is| does)|explain|how (?:do i )?use|what does the)\s+(?:the\s+)?([\w-]+)(?:\s+(?:command|cmdlet|do|mean|for))*$/i.exec(t) ?? /^([\w-]+)\s+command$/i.exec(t);
  if (!m) return null;
  const c = m[1].toLowerCase(), os = which(low);
  const w = os !== 'linux' ? WIN_COMMANDS[c] : undefined, l = os !== 'windows' ? LINUX_COMMANDS[c] : undefined;
  if (!w && !l) return null;
  return say(w && l ? `On Windows, ${c} ${w}.\nOn Linux, ${c} ${l}.` : `${c} ${w ?? l}.`, `Looked up in the ${w && l ? 'Windows and Linux' : w ? 'Windows' : 'Linux'} commands.`);
}

/* ---------- folders and files ---------- */
function place(t: string, _low: string): Out {
  const m = /([a-z]:\\[^\s"?]*|%\w+%[^\s"?]*|\/(?:etc|var|proc|sys|dev|tmp|boot|opt|usr|home)[^\s"?]*)/i.exec(t);
  if (!m) return null;
  const p = m[1].replace(/%appdata%/i, 'C:\\Users\\you\\AppData\\Roaming').replace(/%localappdata%/i, 'C:\\Users\\you\\AppData\\Local').replace(/%temp%|%tmp%/i, 'C:\\Users\\you\\AppData\\Local\\Temp').replace(/%programdata%/i, 'C:\\ProgramData').replace(/%windir%|%systemroot%/i, 'C:\\Windows');
  const hit = (p.includes('\\') ? WIN_PATHS : LINUX_PATHS).find(([rx]) => rx.test(p));
  return hit ? say(`${m[1]}: ${hit[1]}.`, 'Looked up in the well-known folders.') : null;
}

/* ---------- how to ---------- */
function howto(_t: string, low: string): Out {
  if (!/^(how|what'?s the (best )?way|show me how|tell me how|where|which command|command to|what command)\b/.test(low) && !/\bhow (do|can|to)\b/.test(low)) return null;
  const os = which(low);
  if (os === 'any' && !/\b(process|port|disk|dns|ip|service|logs?|uptime|startup|safe mode|battery|large files?|memory|ram|cpu)\b/.test(low)) return null;
  const w = os !== 'linux' ? WIN_HOWTO.find(([rx]) => rx.test(low)) : undefined, l = os !== 'windows' ? LINUX_HOWTO.find(([rx]) => rx.test(low)) : undefined;
  if (!w && !l) return null;
  if (w && l) return say(`On Windows: ${w[1]}\n\nOn Linux: ${l[1]}`, 'Answered from what I know of Windows and Linux.');
  return say((w ?? l)![1], `Answered from what I know of ${w ? 'Windows' : 'Linux'}.`);
}
