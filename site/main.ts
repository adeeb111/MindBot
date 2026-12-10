// The MindBot chat page: MindBot itself (src/), a small host for the browser, and the screen around them.
// Everything runs in this browser; files and memory stay in its storage.
import { respond, setHost, type Reply } from '../src/index';

// ---------------------------------------------------------------- the host for a browser page

/** Plain sums for the page ("=12*(3+4)", "=SUM(3100,1720)", "=4820*15%"): + - * / ^ %, brackets, SUM, AVERAGE, MIN,
 *  MAX, ROUND, ABS, SQRT. Anything else is not worked out (null), never guessed. */
function calculate(formula: string): string | null {
  const src = formula.replace(/^=/, '').replace(/\s+/g, '');
  let i = 0;
  const FN: Record<string, (a: number[]) => number> = {
    SUM: a => a.reduce((x, y) => x + y, 0), AVERAGE: a => a.reduce((x, y) => x + y, 0) / a.length,
    MIN: a => Math.min(...a), MAX: a => Math.max(...a), ROUND: a => Number(a[0].toFixed(a[1] ?? 0)),
    ABS: a => Math.abs(a[0]), SQRT: a => Math.sqrt(a[0]),
  };
  const fail = () => { throw new Error('not a sum'); };
  const atom = (): number => {
    if (src[i] === '(') { i++; const v = add(); if (src[i++] !== ')') fail(); return v; }
    if (src[i] === '-') { i++; return -atom(); }
    if (src[i] === '+') { i++; return atom(); }
    const fn = /^[A-Z]+(?=\()/i.exec(src.slice(i));
    if (fn) {
      const f = FN[fn[0].toUpperCase()]; if (!f) fail();
      i += fn[0].length + 1; const args: number[] = [];
      while (src[i] !== ')') { args.push(add()); if (src[i] === ',') i++; else if (src[i] !== ')') fail(); }
      i++; return f(args);
    }
    const n = /^\d+(?:\.\d+)?/.exec(src.slice(i)); if (!n) fail();
    i += n![0].length; let v = Number(n![0]);
    while (src[i] === '%') { v /= 100; i++; }
    return v;
  };
  const pow = (): number => { const b = atom(); if (src[i] === '^') { i++; return b ** pow(); } return b; };
  const mul = (): number => { let v = pow(); while (src[i] === '*' || src[i] === '/') { const op = src[i++], r = pow(); v = op === '*' ? v * r : v / r; } return v; };
  const add = (): number => { let v = mul(); while (src[i] === '+' || src[i] === '-') { const op = src[i++], r = mul(); v = op === '+' ? v + r : v - r; } return v; };
  try {
    const v = add();
    if (i !== src.length || !Number.isFinite(v)) return null;
    return String(Math.round(v * 1e10) / 1e10);
  } catch { return null; }
}

interface Kept { name: string; text: string; modified: number }
const FILES = 'mindbot.files';
let files: Kept[] = [];
try { files = JSON.parse(localStorage.getItem(FILES) ?? '[]'); } catch { files = []; }
const keepFiles = () => { try { localStorage.setItem(FILES, JSON.stringify(files)); return true; } catch { return false; } };

/** A text file as the parts MindBot reads: each non-empty line, with where it is. */
const unitsOf = (text: string) => text.split(/\r?\n/).map((t, k) => ({ where: `Line ${k + 1}`, text: t.trim() })).filter(u => u.text);
const docs = () => files.map(f => ({ path: `/files/${f.name}`, name: f.name, modified: f.modified, units: unitsOf(f.text) }));

setHost({
  about: 'I\'m MindBot. I talk, remember what you tell me, and answer from the files you add, saying where each answer came from. No AI model: I run in this browser and nothing leaves it.',
  calculate,
  textUnits: (_name, bytes) => unitsOf(new TextDecoder().decode(bytes)),
});

// ---------------------------------------------------------------- the screen

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const chat = $('chat'), form = $<HTMLFormElement>('ask'), q = $<HTMLTextAreaElement>('q');
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

interface Turn { me: string; reply?: Reply; why: string[]; ms: number }
const LOG = 'mindbot.chat';
let turns: Turn[] = [];
try { turns = JSON.parse(sessionStorage.getItem(LOG) ?? '[]'); } catch { turns = []; }
const keepLog = () => { try { sessionStorage.setItem(LOG, JSON.stringify(turns.slice(-200))); } catch { /* not kept */ } };

type Cite = { name: string; where: string };
const cites = (cs?: Cite[]) => (cs?.length ? `<div class="cites">${cs.slice(0, 6).map(c => `<span class="cite">${esc(c.name)} · ${esc(c.where)}</span>`).join('')}</div>` : '');

/** A reply as plain text (for copying) and as HTML (for the screen). */
function shown(r: Reply): { text: string; html: string } {
  const lead = r.lead ? `${r.lead} ` : '';
  const out = (text: string, extra = '', cs?: Cite[]) => ({ text: lead + text, html: `${r.lead ? `<span class="lead">${esc(r.lead)}</span> ` : ''}${esc(text)}${extra}${cites(cs)}` });
  switch (r.kind) {
    case 'answer': return out(r.text, '', r.cites);
    case 'say': case 'none': return out(r.text);
    case 'steps': return { text: lead + [r.text, ...r.steps.map((s, k) => `${k + 1}. ${s}`)].join('\n'), html: `${esc(lead + r.text)}<ol>${r.steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol>${cites(r.cites)}` };
    case 'calc': return out(`${r.formula.replace(/^=/, '')} = ${r.result}`);
    case 'files': return out(r.text, '', r.files);
    case 'multi': {
      const parts = r.parts.map(p => ({ q: p.q, s: shown(p.reply) }));
      return { text: parts.map(p => `${p.q}: ${p.s.text}`).join('\n'), html: parts.map(p => `<div><b>${esc(p.q)}</b><br>${p.s.html}</div>`).join('<br>') };
    }
    case 'sum': {
      const t = r.totals.map(([cur, v]) => `${v.toFixed(2)} ${cur}`).join(' + ');
      return { text: `${lead}Total: ${t}`, html: `${esc(lead)}Total: <b>${esc(t)}</b><table>${r.rows.slice(0, 12).map(x => `<tr><td>${esc(x.name)}</td><td>${esc(x.amount)}</td></tr>`).join('')}</table>` };
    }
    case 'ranked': return { text: lead + r.rows.map(x => `${x.label}: ${x.value} ${x.currency}`).join('\n'), html: `${esc(lead)}<table>${r.rows.slice(0, 12).map(x => `<tr><td>${esc(x.label)}</td><td>${x.value} ${esc(x.currency)}</td></tr>`).join('')}</table>` };
    case 'summary': return { text: lead + r.lines.map(l => l.text).join('\n'), html: `${esc(lead)}<b>${esc(r.title)}</b><ol>${r.lines.map(l => `<li>${esc(l.text)}</li>`).join('')}</ol>` };
    case 'taught': return out(r.ok ? `Got it: "${r.term}" means "${r.means}".` : `I couldn't keep that: "${r.term}".`);
    case 'noticed': return out(r.text, '', r.cites);
    case 'learned': return out(`I've read ${r.seen} files. Names that come up most: ${r.names.slice(0, 6).map(n => n.name).join(', ') || 'none yet'}.`);
    default: {
      const t = 'text' in r && typeof r.text === 'string' ? r.text : `(a ${r.kind} reply, which this page doesn't show yet)`;
      return out(t);
    }
  }
}

function bubble(t: Turn) {
  const me = document.createElement('div'); me.className = 'msg me'; me.textContent = t.me; chat.append(me);
  if (!t.reply) return;
  const bot = document.createElement('div'); bot.className = 'msg bot';
  bot.innerHTML = shown(t.reply).html + (t.why.length ? `<details class="how"><summary>How it got this · ${t.ms} ms</summary><ol>${t.why.map(w => `<li>${esc(w)}</li>`).join('')}</ol></details>` : '');
  chat.append(bot);
}

function draw() {
  chat.innerHTML = '';
  if (!turns.length) chat.innerHTML = `<div class="empty"><img src="logo.svg" alt="" width="56" height="56"><p><b>Hi, I'm MindBot.</b></p><p>Talk to me, teach me ("when I ask X, say Y"), or add text files with the Files button and ask about them.</p></div>`;
  turns.forEach(bubble);
  chat.scrollTop = chat.scrollHeight;
  $('filecount').textContent = files.length ? `Files · ${files.length}` : 'Files';
}

async function send(text: string) {
  const turn: Turn = { me: text, why: [], ms: 0 };
  turns.push(turn); draw();
  const prev = [...turns].reverse().find(x => x !== turn)?.me, last = turns[turns.length - 2]?.reply;
  const t0 = performance.now();
  try {
    turn.reply = await respond(text, { docs: async () => docs(), attached: [], model: false, prev, lastKind: last?.kind, why: turn.why, now: new Date() });
  } catch (err) {
    turn.reply = { kind: 'none', text: `Something went wrong: ${(err as Error).message}` };
  }
  turn.ms = Math.round(performance.now() - t0);
  keepLog(); draw();
}

form.addEventListener('submit', e => { e.preventDefault(); const text = q.value.trim(); if (!text) return; q.value = ''; q.style.height = ''; void send(text); });
q.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); form.requestSubmit(); } });
q.addEventListener('input', () => { q.style.height = ''; q.style.height = `${Math.min(q.scrollHeight, 160)}px`; });

$<HTMLInputElement>('files').addEventListener('change', async e => {
  const input = e.target as HTMLInputElement;
  for (const f of Array.from(input.files ?? [])) {
    const kept: Kept = { name: f.name, text: await f.text(), modified: f.lastModified };
    files = [...files.filter(x => x.name !== f.name), kept];
  }
  input.value = '';
  const ok = keepFiles();
  turns.push({ me: `(added ${files.length} file${files.length === 1 ? '' : 's'})`, reply: { kind: 'say', text: ok ? 'Read them. Ask me about them.' : 'Read them for now, but they are too big to keep for next time.' }, why: [], ms: 0 });
  keepLog(); draw();
});

$('copy').addEventListener('click', async () => {
  const text = turns.map(t => [`You: ${t.me}`, t.reply ? `MindBot [${t.reply.kind}]: ${shown(t.reply).text}` : '', ...t.why.map(w => `    · ${w}`)].filter(Boolean).join('\n')).join('\n\n');
  const head = `MindBot ${build?.commit ?? 'local'} (${build?.date ?? ''})\n\n`;
  try { await navigator.clipboard.writeText(head + text); $('copy').querySelector('span')!.textContent = 'Copied'; } catch { $('copy').querySelector('span')!.textContent = 'Copy failed'; }
  setTimeout(() => { $('copy').querySelector('span')!.textContent = 'Copy chat'; }, 1500);
});

$('forget').addEventListener('click', () => {
  if (!confirm('Forget this chat, the files you added and everything MindBot learned here?')) return;
  try { for (const k of Object.keys(localStorage)) if (/^(mindbot|pdfbrick)\./.test(k)) localStorage.removeItem(k); sessionStorage.clear(); } catch { /* nothing kept */ }
  try { indexedDB.deleteDatabase('pdfbrick-ask'); } catch { /* none */ }
  files = []; turns = []; draw();
});

// ---------------------------------------------------------------- this build, and how far it has come since the start

interface Build { commit: string; date: string; tests: number; open: number; sealed: number; talkOpen?: number; talkSealed?: number; talkOf?: number }
let build: Build | null = null;
async function showBuild() {
  const get = (u: string) => fetch(u, { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).catch(() => null);
  const [b, base] = await Promise.all([get('build.json'), get('baseline.json')]) as [Build | null, Build | null];
  build = b;
  if (!b) return;
  const delta = (now: number, then?: number) => (then === undefined || now === then ? '' : `<span class="${now > then ? 'up' : 'down'}">${now > then ? '+' : ''}${now - then}</span>`);
  const meter = (label: string, v: number, of: number, then?: number) => `<span class="m" title="${label}: ${v} of ${of}${then !== undefined ? ` (start: ${then})` : ''}">${label} <span class="meter"><i style="width:${(100 * v / of).toFixed(1)}%"></i></span>${v}/${of} ${delta(v, then)}</span>`;
  $('build').innerHTML = `<span class="m"><code>${esc(b.commit)}</code> ${esc(b.date)}</span>${b.talkSealed !== undefined ? meter('Talk', b.talkSealed, b.talkOf ?? 52, base?.talkSealed) : ''}${meter('Files', b.sealed, 200, base?.sealed)}<span class="m">${b.tests} tests ${delta(b.tests, base?.tests)}</span>`;
}

draw();
void showBuild();
