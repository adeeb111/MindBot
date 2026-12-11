// The MindBot chat page: MindBot itself (src/), a small host for the browser, and the screen around them.
// Everything runs in this browser; files and memory stay in its storage.
import { createMindBot, type Host, type Reply } from '../src/index';

// ---------------------------------------------------------------- the host for a browser page

interface Kept { id: string; name: string; text: string; modified: number }
const FILES = 'mindbot.files';
let files: Kept[] = [];
try { files = (JSON.parse(localStorage.getItem(FILES) ?? '[]') as Kept[]).map(f => (f.id ? f : { ...f, id: `old-${f.name}` })); } catch { files = []; }
const keepFiles = () => { try { localStorage.setItem(FILES, JSON.stringify(files)); return true; } catch { return false; } };

/** A text file as the parts MindBot reads: each non-empty line, with where it is. */
const unitsOf = (text: string) => text.split(/\r?\n/).map((t, k) => ({ where: `Line ${k + 1}`, text: t.trim() })).filter(u => u.text);
const docs = () => files.map(f => ({ path: `/files/${f.id}`, name: f.name, modified: f.modified, units: unitsOf(f.text) }));
/** A file is known by its content: the same text again is the same file; another text with the same name is another. */
async function idOf(text: string) {
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  return Array.from(h.slice(0, 8), b => b.toString(16).padStart(2, '0')).join('');
}

const host: Host = {
  keepConversation: false,
  about: "I'm MindBot. I talk, remember what you tell me, and answer from the files you add, saying where each answer came from. I run in this browser.",
  textUnits: (_name, bytes) => unitsOf(new TextDecoder().decode(bytes)),
};

const botReady = (async () => {
  try {
    const [{ BrowserStore }, { MindBotV2 }, { studyTaxonomy }] = await Promise.all([
      import('../src/developmental/browser-store'),
      import('../src/developmental/v2'),
      import('../src/developmental/study')
    ]);
    const store = await BrowserStore.open('chat');
    const engine = new MindBotV2(store);
    try {
      await engine.open();
    } catch (error) {
      store.close();
      throw error;
    }
    const reviewed = new Set<string>();
    const hash = async (text: string) => {
      const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
      return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
    };
    return createMindBot({ space: 'mindbot', host, research: {
      engine, curriculum: 'chat', conversation: true,
      sourceName: source => files.find(file => file.id === source)?.name ?? source,
      refresh: async () => { await engine.open(); },
      prepare: async () => {
        const known = new Set(engine.exportSnapshot().revisions?.map(revision => revision.source));
        let checked = 0;
        for (const file of files) {
          if (known.has(file.id) || reviewed.has(file.id) || file.text.length > 65536) continue;
          if (checked++ >= 8) break;
          const document = { source: file.id, revision: '1', text: file.text };
          if (new Blob([file.text]).size > 65536 || file.text.split(/\r?\n/, 513).length > 512) {
            if (reviewed.size >= 2048) reviewed.clear();
            reviewed.add(file.id);
            continue;
          }
          try {
            await studyTaxonomy(engine, document, 'chat', hash, undefined, true);
          } catch (error) {
            if (!(error instanceof Error) || error.message !== 'Sentence budget') throw error;
          }
          if (reviewed.size >= 2048) reviewed.clear();
          reviewed.add(file.id);
        }
      }
    } });
  } catch {
    return createMindBot({ space: 'mindbot', host });
  }
})();

// ---------------------------------------------------------------- the screen

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const chat = $('chat'), form = $<HTMLFormElement>('ask'), q = $<HTMLTextAreaElement>('q');
const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

interface Turn { me: string; reply?: Reply; why: string[]; ms: number }
/* the chat is kept only while this page is open: it is not written anywhere. What MindBot keeps (what you told it,
   files you added) is listed by "what do you know about me" and wiped by Start over. */
let turns: Turn[] = [];
const keepLog = () => { if (turns.length > 200) turns = turns.slice(-200); };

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
    turn.reply = await (await botReady).respond(text, { docs: async () => docs(), attached: [], model: false, prev, lastKind: last?.kind, why: turn.why, now: new Date() });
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
    const text = await f.text(), id = await idOf(text);
    if (files.some(x => x.id === id)) continue;
    const taken = files.filter(x => x.name === f.name || x.name.startsWith(`${f.name.replace(/\.[^.]+$/, '')} (`)).length;
    files = [...files, { id, name: taken ? f.name.replace(/(\.[^.]+)?$/, ` (${taken + 1})$1`) : f.name, text, modified: f.lastModified }];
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
  void botReady.then(bot => bot.forget()).then(() => { try { localStorage.removeItem(FILES); } catch { /* nothing kept */ } files = []; turns = []; draw(); });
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
