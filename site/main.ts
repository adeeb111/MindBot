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

interface Turn { me: string; reply?: Reply; why: string[]; ms: number; /** your thumbs up or down on the reply */ rated?: 'up' | 'down' }
/* The last 2000 turns are kept in this browser, so the chat is still there next time; Start over removes them. Only
   the newest page is drawn, and older pages are added as you scroll back, so a long chat stays light. */
const CHAT = 'mindbot.chat', KEEP = 2000, PAGE = 40;
let turns: Turn[] = [];
try { const l = JSON.parse(localStorage.getItem(CHAT) ?? '[]'); turns = Array.isArray(l) ? (l as Turn[]).slice(-KEEP) : []; } catch { turns = []; }
/** Saved without the step-by-step notes, which are only for this page. */
const keepLog = () => {
  if (turns.length > KEEP) turns = turns.slice(-KEEP);
  /* When the browser's storage is full, keep fewer of the oldest turns rather than stop saving the newest. */
  for (let n = turns.length; n > 0; n = Math.floor(n / 2)) {
    try { localStorage.setItem(CHAT, JSON.stringify(turns.slice(-n).map(t => ({ ...t, why: [] })))); return; } catch { /* try fewer */ }
  }
};
/** How many of the newest turns are on screen. */
let drawn = 0;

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

/* A reply is shown as one short bubble per thought (its lead, then each paragraph), the way a person sends a few
   short messages; tables, lists and citations stay with the last bubble. */
function pieces(r: Reply): string[] {
  const plain = r.kind === 'say' || r.kind === 'none' || (r.kind === 'answer' && !r.cites.length);
  if (!plain) return [shown(r).html];
  const parts = r.text.split(/\n{2,}/).map(x => x.trim()).filter(Boolean).map(esc);
  return r.lead ? [`<span class="lead">${esc(r.lead)}</span>`, ...parts] : parts;
}

const el = (cls: string, text?: string) => { const e = document.createElement('div'); e.className = cls; if (text !== undefined) e.textContent = text; return e; };

/** Your message and MindBot's reply, as elements (added at the end, or before older ones when scrolling back). */
function turnNodes(t: Turn, last: boolean): HTMLElement[] {
  const out: HTMLElement[] = [el('msg me', t.me)];
  if (!t.reply) return out;
  out.push(...replyNodes(t, last));
  return out;
}
function replyNodes(t: Turn, last: boolean): HTMLElement[] {
  if (!t.reply) return [];
  const html = pieces(t.reply), out: HTMLElement[] = [];
  html.forEach((h, k) => {
    const bot = el('msg bot');
    bot.innerHTML = h + (k === html.length - 1 && t.why.length ? `<details class="how"><summary>How it got this · ${Math.round(Number(t.ms)) || 0} ms</summary><ol>${t.why.map(w => `<li>${esc(w)}</li>`).join('')}</ol></details>` : '');
    out.push(bot);
  });
  out.push(rating(t));
  if (last && turns[turns.length - 1] === t && t.reply.next?.length) out.push(chipRow(t.reply.next));
  return out;
}

/* Thumbs up or down on a reply: up makes MindBot choose that line more, down less, and asks what to change. */
const UP = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 11v9H4v-9zM7 11l4-7a2 2 0 0 1 2 2v4h5a2 2 0 0 1 2 2l-1.5 6a2 2 0 0 1-2 1.5H7"/></svg>';
const DOWN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17 13V4h3v9zM17 13l-4 7a2 2 0 0 1-2-2v-4H6a2 2 0 0 1-2-2l1.5-6A2 2 0 0 1 7.5 4H17"/></svg>';
function rating(t: Turn): HTMLElement {
  const row = el('rate');
  for (const [dir, icon, label] of [['up', UP, 'Good reply'], ['down', DOWN, 'Not a good reply']] as const) {
    const b = document.createElement('button'); b.type = 'button'; b.innerHTML = icon; b.setAttribute('aria-label', label); b.title = label;
    b.setAttribute('aria-pressed', String(t.rated === dir));
    b.addEventListener('click', () => void rate(t, dir, row));
    row.append(b);
  }
  return row;
}
async function rate(t: Turn, dir: 'up' | 'down', row: HTMLElement) {
  if (!t.reply || t.rated === dir) return;
  t.rated = dir;
  for (const [k, b] of [...row.querySelectorAll('button')].entries()) b.setAttribute('aria-pressed', String((k === 0) === (dir === 'up')));
  keepLog();
  const bot = await botReady;
  await bot.feedback('text' in t.reply && typeof t.reply.text === 'string' ? t.reply.text : shown(t.reply).text, dir === 'up');
  if (dir === 'down' && !row.dataset.asked) {
    row.dataset.asked = '1';
    const ask: Turn = { me: '', reply: { kind: 'say', text: 'Thanks for telling me. What should I have said? To teach me, say: when I ask that, say (your answer).' }, why: [], ms: 0 };
    const nodes = replyNodes(ask, false).filter(n => !n.classList.contains('rate'));
    row.after(...nodes);
  }
}

/** One-tap next steps under the newest reply only. */
function chipRow(next: string[]): HTMLElement {
  const row = el('chips');
  for (const n of next) {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'chip'; b.textContent = n;
    b.addEventListener('click', () => void send(n));
    row.append(b);
  }
  return row;
}

const EMPTY = `<div class="empty"><img src="logo.svg" alt="" width="56" height="56"><p><b>Hi, I'm MindBot.</b></p><p>Talk to me, teach me ("when I ask X, say Y"), or add text files with the Files button and ask about them.</p></div>`;
/** The newest page of the chat, from scratch (at the start, after Start over). */
function draw() {
  chat.innerHTML = '';
  drawn = Math.min(PAGE, turns.length);
  if (!turns.length) chat.innerHTML = EMPTY;
  const from = turns.length - drawn;
  /* No reply chips after a reload: what they offer ("where did that come from?") belongs to the visit that asked. */
  turns.slice(from).forEach(t => chat.append(...turnNodes(t, false)));
  chat.scrollTop = chat.scrollHeight;
  $('filecount').textContent = files.length ? `Files · ${files.length}` : 'Files';
}
/** The page before what is on screen, added at the top without moving what you are reading. */
function older() {
  if (drawn >= turns.length) return;
  const to = turns.length - drawn, from = Math.max(0, to - PAGE);
  const height = chat.scrollHeight, frag = document.createDocumentFragment();
  for (const t of turns.slice(from, to)) frag.append(...turnNodes(t, false));
  chat.prepend(frag);
  drawn += to - from;
  chat.scrollTop += chat.scrollHeight - height;
}
/* Back to the newest message: shown only when you have scrolled up. */
const down = document.createElement('button');
down.type = 'button'; down.className = 'down'; down.hidden = true; down.setAttribute('aria-label', 'Go to the newest message'); down.title = 'Newest message';
down.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M6 13l6 6 6-6"/></svg>';
down.addEventListener('click', () => { chat.scrollTop = chat.scrollHeight; });
chat.after(down);
chat.addEventListener('scroll', () => {
  if (chat.scrollTop < 60) older();
  down.hidden = chat.scrollHeight - chat.scrollTop - chat.clientHeight < 240;
}, { passive: true });
const toEnd = () => { chat.scrollTop = chat.scrollHeight; down.hidden = true; };

/* Only what changes is drawn: your message, then three dots while MindBot is really working (no delay is added), then
   the reply in their place. */
async function send(text: string) {
  const turn: Turn = { me: text, why: [], ms: 0 };
  if (!turns.length) chat.innerHTML = '';
  chat.querySelector('.chips')?.remove();
  turns.push(turn); drawn++;
  const me = el('msg me', text);
  const typing = el('msg bot typing'); typing.setAttribute('aria-label', 'MindBot is writing');
  typing.innerHTML = '<i></i><i></i><i></i>';
  chat.append(me, typing);
  toEnd();
  const prev = [...turns].reverse().find(x => x !== turn)?.me, last = turns[turns.length - 2]?.reply;
  const t0 = performance.now();
  try {
    const bot = await botReady;
    /* "Seen" sits under your newest message only */
    chat.querySelectorAll('.seen').forEach(n => n.remove());
    me.after(el('seen', 'Seen'));
    turn.reply = await bot.respond(text, { docs: async () => docs(), attached: [], model: false, prev, lastKind: last?.kind, why: turn.why, now: new Date() });
  } catch (err) {
    turn.reply = { kind: 'none', text: `Something went wrong: ${err instanceof Error ? err.message : String(err)}` };
  }
  turn.ms = Math.round(performance.now() - t0);
  let nodes: HTMLElement[];
  try { nodes = replyNodes(turn, true); } catch { nodes = [el('msg bot', 'Something went wrong showing this reply.')]; }
  typing.replaceWith(...nodes);
  keepLog();
  toEnd();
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
  const turn: Turn = { me: `(added ${files.length} file${files.length === 1 ? '' : 's'})`, reply: { kind: 'say', text: ok ? 'Read them. Ask me about them.' : 'Read them for now, but they are too big to keep for next time.' }, why: [], ms: 0 };
  if (!turns.length) chat.innerHTML = '';
  chat.querySelector('.chips')?.remove();
  turns.push(turn); drawn++;
  chat.append(...turnNodes(turn, true));
  $('filecount').textContent = `Files · ${files.length}`;
  keepLog(); toEnd();
});

$('copy').addEventListener('click', async () => {
  const text = turns.map(t => [`You: ${t.me}`, t.reply ? `MindBot [${t.reply.kind}]: ${shown(t.reply).text}` : '', ...t.why.map(w => `    · ${w}`)].filter(Boolean).join('\n')).join('\n\n');
  const head = `MindBot ${build?.commit ?? 'local'} (${build?.date ?? ''})\n\n`;
  try { await navigator.clipboard.writeText(head + text); $('copy').querySelector('span')!.textContent = 'Copied'; } catch { $('copy').querySelector('span')!.textContent = 'Copy failed'; }
  setTimeout(() => { $('copy').querySelector('span')!.textContent = 'Copy chat'; }, 1500);
});

$('forget').addEventListener('click', () => {
  if (!confirm('Forget this chat, the files you added and everything MindBot learned here?')) return;
  void botReady.then(bot => bot.forget()).then(() => { try { localStorage.removeItem(FILES); localStorage.removeItem(CHAT); } catch { /* nothing kept */ } files = []; turns = []; draw(); });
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
