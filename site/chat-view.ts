// The chat screen, shared by the chat page (site/main.ts) and the desktop app (desktop/ui/main.ts): short bubbles,
// MindBot's mark under your message (👀 while it works, then ✓), typing dots only while it is really working,
// tapbacks (tap a message, pick a reaction, it shows as a badge on the corner), reply chips,
// jump to the newest message, and the last 2000 turns kept and drawn a page at a time.
// Each page gives it its own MindBot, its own files and its own key to keep the chat under.
import type { MindBot, Reply, Doc } from '../src/index';
import { MARKS, TAPBACKS, markFor, tapback, tapbackOf, type Mark, type Tapback } from './reactions';

export interface Turn { me: string; reply?: Reply; why: string[]; ms: number; /** your reaction on the reply (👍 or 👎 from before tapbacks included) */ rated?: Tapback; /** your reaction on your own message */ mine?: Tapback; /** the turn went wrong (no done mark) */ failed?: boolean }

export interface ChatViewOptions {
  chat: HTMLElement;
  form: HTMLFormElement;
  q: HTMLTextAreaElement;
  bot: Promise<MindBot>;
  /** The files MindBot answers from, as it reads them. Given the message, so a host can read only what fits it. */
  docs: (question?: string) => Promise<Doc[]>;
  /** Where the chat is kept (localStorage). */
  storageKey: string;
  /** What an empty chat shows (HTML). */
  empty: string;
  /** Called after each turn, with how long MindBot took (for a host that wants to know). */
  afterTurn?: (turn: Turn) => void;
}

export interface ChatView {
  /** Draws the newest page of the chat from scratch. */
  draw(): void;
  /** Adds a turn that MindBot did not answer through respond (a file added, a folder indexed). */
  note(me: string, text: string): void;
  /** The whole chat as plain text, with how each reply was worked out. */
  text(): string;
  /** Forgets the chat on screen and in storage. */
  clear(): void;
}

const KEEP = 2000, PAGE = 40;
export const esc = (s: string) => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

type Cite = { name: string; where: string };
const cites = (cs?: Cite[]) => (cs?.length ? `<div class="cites">${cs.slice(0, 6).map(c => `<span class="cite">${esc(c.name)} · ${esc(c.where)}</span>`).join('')}</div>` : '');

/** A reply as plain text (for copying) and as HTML (for the screen). */
export function shown(r: Reply): { text: string; html: string } {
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

/** MindBot's mark under a message of yours (👀 or ✓). */
function markNode(m: Mark): HTMLElement {
  const n = el(`mark ${m}`, MARKS[m].emoji);
  n.setAttribute('role', 'img'); n.setAttribute('aria-label', MARKS[m].label); n.title = MARKS[m].label;
  return n;
}

export function chatView(o: ChatViewOptions): ChatView {
  const { chat, form, q } = o;
  /* The last 2000 turns are kept, so the chat is still there next time. Only the newest page is drawn, and older
     pages are added as you scroll back, so a long chat stays light. */
  let turns: Turn[] = [];
  try { const l = JSON.parse(localStorage.getItem(o.storageKey) ?? '[]'); turns = Array.isArray(l) ? (l as Turn[]).slice(-KEEP) : []; } catch { turns = []; }
  /** Saved without the step-by-step notes, which are only for this visit. */
  const keepLog = () => {
    if (turns.length > KEEP) turns = turns.slice(-KEEP);
    /* When storage is full, keep fewer of the oldest turns rather than stop saving the newest. */
    for (let n = turns.length; n > 0; n = Math.floor(n / 2)) {
      try { localStorage.setItem(o.storageKey, JSON.stringify(turns.slice(-n).map(t => ({ ...t, why: [] })))); return; } catch { /* try fewer */ }
    }
  };
  /** How many of the newest turns are on screen. */
  let drawn = 0;

  function turnNodes(t: Turn, last: boolean): HTMLElement[] {
    const out: HTMLElement[] = t.me ? [meNode(t)] : [];
    const mark = markFor(t, false);
    if (mark) out.push(markNode(mark));
    if (!t.reply) return out;
    out.push(...replyNodes(t, last));
    return out;
  }
  function replyNodes(t: Turn, last: boolean, rated = true): HTMLElement[] {
    if (!t.reply) return [];
    const html = pieces(t.reply), out: HTMLElement[] = [];
    html.forEach((h, k) => {
      const bot = el('msg bot');
      bot.innerHTML = h + (k === html.length - 1 && t.why.length ? `<details class="how"><summary>How it got this · ${Math.round(Number(t.ms)) || 0} ms</summary><ol>${t.why.map(w => `<li>${esc(w)}</li>`).join('')}</ol></details>` : '');
      out.push(bot);
    });
    /* the whole reply is one message to react to: any of its bubbles opens the bar, the badge sits on the last */
    if (rated) { const lastBubble = out[out.length - 1]; for (const b of out) tappable(b, lastBubble, t, 'bot'); badge(lastBubble, t.rated); }
    if (last && turns[turns.length - 1] === t && t.reply.next?.length) out.push(chipRow(t.reply.next));
    return out;
  }

  /** Your message as a bubble you can react to. */
  function meNode(t: Turn): HTMLElement {
    const n = el('msg me', t.me);
    tappable(n, n, t, 'me');
    badge(n, t.mine);
    return n;
  }
  /** The reaction badge on a bubble's corner (none when there is no reaction). */
  function badge(bubble: HTMLElement, r: Tapback | undefined) {
    bubble.querySelector(':scope > .tapback')?.remove();
    const tb = tapbackOf(r);
    if (!tb) return;
    const b = document.createElement('span'); b.className = 'tapback'; b.textContent = tb.emoji;
    b.setAttribute('role', 'img'); b.setAttribute('aria-label', `You reacted: ${tb.label}`);
    bubble.append(b);
  }
  /* Tapbacks: a tap or click on a message lifts it a little and puts the reaction bar beside it. Only one bar is open
     at a time; a tap elsewhere or Escape closes it. A tap on a link, a button, the "how" notes or selected text does
     not open it. */
  let openBar: { bubble: HTMLElement; bar: HTMLElement; close: () => void } | null = null;
  function tappable(bubble: HTMLElement, anchor: HTMLElement, t: Turn, side: 'me' | 'bot') {
    bubble.tabIndex = 0;
    bubble.setAttribute('aria-haspopup', 'true');
    const toggle = () => { if (openBar?.bubble === bubble) openBar.close(); else showBar(bubble, anchor, t, side); };
    bubble.addEventListener('click', e => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('a, button, summary, details, input, textarea')) return;
      if (String(globalThis.getSelection?.() ?? '').trim()) return;
      toggle();
    });
    bubble.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target === bubble) { e.preventDefault(); toggle(); } });
  }
  function showBar(bubble: HTMLElement, anchor: HTMLElement, t: Turn, side: 'me' | 'bot') {
    openBar?.close();
    const bar = el(`tapbar ${side}`);
    bar.setAttribute('role', 'toolbar'); bar.setAttribute('aria-label', 'React to this message');
    const current = side === 'me' ? t.mine : t.rated;
    for (const x of TAPBACKS) {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = x.emoji;
      b.setAttribute('aria-label', x.label); b.title = x.label; b.setAttribute('aria-pressed', String(current === x.id));
      b.addEventListener('click', () => { close(); void choose(t, side, x.id, anchor); });
      bar.append(b);
    }
    bubble.classList.add('lifted');
    anchor.after(bar);
    const outside = (e: PointerEvent) => { const n = e.target as Node | null; if (n && !bar.contains(n) && !bubble.contains(n)) close(); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { close(); bubble.focus(); } };
    function close() {
      bubble.classList.remove('lifted'); bar.remove();
      document.removeEventListener('pointerdown', outside, true); document.removeEventListener('keydown', esc, true);
      if (openBar?.bar === bar) openBar = null;
    }
    document.addEventListener('pointerdown', outside, true); document.addEventListener('keydown', esc, true);
    openBar = { bubble, bar, close };
    (bar.querySelector('button[aria-pressed="true"]') as HTMLElement | null ?? bar.querySelector('button'))?.focus({ preventScroll: true });
  }
  async function choose(t: Turn, side: 'me' | 'bot', id: Tapback, anchor: HTMLElement) {
    const onReply = side === 'bot' && !!t.reply;
    const r = tapback(side === 'me' ? t.mine : t.rated, id, onReply);
    if (side === 'me') t.mine = r.now; else t.rated = r.now;
    badge(anchor, r.now);
    keepLog();
    if (!r.feedback || !t.reply) return;
    const bot = await o.bot;
    await bot.feedback('text' in t.reply && typeof t.reply.text === 'string' ? t.reply.text : shown(t.reply).text, r.feedback.up);
    /* after a 👎, once per reply: how to teach it the right answer */
    if (!r.feedback.up && !anchor.dataset.asked) {
      anchor.dataset.asked = '1';
      const ask: Turn = { me: '', reply: { kind: 'say', text: 'Thanks for telling me. What should I have said? To teach me, say: when I ask that, say (your answer).' }, why: [], ms: 0 };
      anchor.after(...replyNodes(ask, false, false));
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

  function draw() {
    chat.innerHTML = '';
    drawn = Math.min(PAGE, turns.length);
    if (!turns.length) chat.innerHTML = o.empty;
    /* No reply chips after a reload: what they offer belongs to the visit that asked. */
    turns.slice(turns.length - drawn).forEach(t => chat.append(...turnNodes(t, false)));
    chat.scrollTop = chat.scrollHeight;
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
  const start = () => { if (!turns.length) chat.innerHTML = ''; chat.querySelector('.chips')?.remove(); };

  /* Only what changes is drawn: your message, then three dots while MindBot is really working (no delay is added),
     then the reply in their place. */
  async function send(text: string) {
    const turn: Turn = { me: text, why: [], ms: 0 };
    start();
    turns.push(turn); drawn++;
    const me = meNode(turn);
    const typing = el('msg bot typing'); typing.setAttribute('aria-label', 'MindBot is writing');
    typing.innerHTML = '<i></i><i></i><i></i>';
    chat.append(me, typing);
    toEnd();
    const prev = [...turns].reverse().find(x => x !== turn && x.me)?.me, last = turns[turns.length - 2]?.reply;
    const t0 = performance.now();
    let mark: HTMLElement | null = null;
    try {
      const bot = await o.bot;
      /* 👀 under your message as soon as MindBot starts on it */
      mark = markNode('seen');
      me.after(mark);
      turn.reply = await bot.respond(text, { docs: () => o.docs(text), attached: [], model: false, prev, lastKind: last?.kind, why: turn.why, now: new Date() });
    } catch (err) {
      turn.failed = true;
      turn.reply = { kind: 'none', text: `Something went wrong: ${err instanceof Error ? err.message : String(err)}` };
    }
    /* then ✓ once it has answered (no mark when it went wrong); only that one mark changes */
    const done = markFor(turn, false);
    if (mark && done) mark.replaceWith(markNode(done));
    else mark?.remove();
    turn.ms = Math.round(performance.now() - t0);
    let nodes: HTMLElement[];
    try { nodes = replyNodes(turn, true); } catch { nodes = [el('msg bot', 'Something went wrong showing this reply.')]; }
    typing.replaceWith(...nodes);
    keepLog();
    toEnd();
    try { o.afterTurn?.(turn); } catch { /* the host's own business */ }
  }

  form.addEventListener('submit', e => { e.preventDefault(); const text = q.value.trim(); if (!text) return; q.value = ''; q.style.height = ''; void send(text); });
  q.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); form.requestSubmit(); } });
  q.addEventListener('input', () => { q.style.height = ''; q.style.height = `${Math.min(q.scrollHeight, 160)}px`; });

  return {
    draw,
    note(me, text) {
      const turn: Turn = { me, reply: { kind: 'say', text }, why: [], ms: 0 };
      start();
      turns.push(turn); drawn++;
      chat.append(...turnNodes(turn, true));
      keepLog(); toEnd();
    },
    text: () => turns.map(t => [t.me ? `You: ${t.me}` : '', t.reply ? `MindBot [${t.reply.kind}]: ${shown(t.reply).text}` : '', ...t.why.map(w => `    · ${w}`)].filter(Boolean).join('\n')).join('\n\n'),
    clear() { try { localStorage.removeItem(o.storageKey); } catch { /* nothing kept */ } turns = []; draw(); },
  };
}
