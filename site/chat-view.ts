// The chat screen, shared by the chat page (site/main.ts) and the desktop app (desktop/ui/main.ts): short bubbles,
// MindBot's mark under your message (👀 while it works, then ✓), typing dots only while it is really working,
// the press (click, or press and hold: the chat dims, reactions above, Copy / Reply / Edit / Delete / Retry / Forget
// this below; site/press.ts), reply chips,
// jump to the newest message, and the last 2000 turns kept and drawn a page at a time.
// Each page gives it its own MindBot, its own files and its own key to keep the chat under.
import type { MindBot, Reply, Doc } from '../src/index';
import { MARKS, TAPBACKS, markFor, tapback, tapbackOf, type Mark, type Tapback } from './reactions';
import { openPress } from './press';

export interface Turn { me: string; reply?: Reply; why: string[]; ms: number; /** your reaction on the reply (👍 or 👎 from before tapbacks included) */ rated?: Tapback; /** your reaction on your own message */ mine?: Tapback; /** the message you replied to (its first words) */ quote?: string; /** you edited and sent it again */ edited?: boolean; /** the turn went wrong (no done mark) */ failed?: boolean; /** answered from what you taught or told it */ lesson?: boolean }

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
  /** Called when MindBot starts on a message (true) and when its reply is on screen (false). */
  onBusy?: (busy: boolean) => void;
  /** More one-tap steps under the newest reply, each with what it does. */
  chipsFor?: (turn: Turn) => { label: string; run: () => void }[];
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

/** A number as people write it: "$1,240.00", "1,240.00 CAD", a count as it is, a date (currency "date") as a date. */
export function money(cur: string, v: number): string {
  if (!cur) return String(v);
  if (cur === 'date') return Number.isFinite(v) ? new Date(v).toLocaleDateString('en-CA', { year: 'numeric', month: 'long', day: 'numeric' }) : String(v);
  const n = Number.isFinite(v) ? v.toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : String(v);
  return !cur ? n : /^\p{L}+$/u.test(cur) ? `${n} ${cur}` : `${v < 0 ? '-' : ''}${cur}${n.replace(/^-/, '')}`;
}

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
      const t = r.totals.map(([cur, v]) => money(cur, v)).join(' + ');
      return { text: `${lead}Total: ${t}`, html: `${esc(lead)}Total: <b>${esc(t)}</b><table>${r.rows.slice(0, 12).map(x => `<tr><td>${esc(x.name)}</td><td>${esc(x.amount)}</td></tr>`).join('')}</table>` };
    }
    case 'ranked': return { text: lead + r.rows.map(x => `${x.label}: ${money(x.currency, x.value)}`).join('\n'), html: `${esc(lead)}<table>${r.rows.slice(0, 12).map(x => `<tr><td>${esc(x.label)}</td><td>${esc(money(x.currency, x.value))}</td></tr>`).join('')}</table>` };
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

const ICON: Record<string, string> = {
  copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h8"/>',
  reply: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 6 6v4"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16v4z"/>',
  delete: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
  retry: '<path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/>',
  forget: '<path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
};
const svg = (k: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>`;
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
  /** What each turn on screen is drawn as, so one turn can be redrawn or taken away without touching the rest. */
  const nodesOf = new WeakMap<Turn, HTMLElement[]>();
  const plainOf = (t: Turn) => (t.reply ? shown(t.reply).text : '');
  const short = (x: string) => (x.length > 140 ? `${x.slice(0, 140).trimEnd()}…` : x);
  /* Above the box you type in: the message you are replying to, or the one you are editing, with a way out. */
  let quoting: string | null = null, editing: Turn | null = null;
  const pending = el('quoting'); pending.hidden = true;
  form.before(pending);
  function showPending() {
    pending.innerHTML = '';
    if (!quoting && !editing) { pending.hidden = true; return; }
    const label = el('quoting-text', editing ? `Editing: ${short(editing.me)}` : `Replying to: ${quoting}`);
    const x = document.createElement('button'); x.type = 'button'; x.className = 'quoting-x'; x.innerHTML = svg('close');
    x.setAttribute('aria-label', editing ? 'Stop editing' : 'Stop replying'); x.title = editing ? 'Stop editing' : 'Stop replying';
    x.addEventListener('click', () => { if (editing) q.value = ''; quoting = null; editing = null; showPending(); q.focus(); });
    pending.append(label, x); pending.hidden = false;
  }

  function turnNodes(t: Turn, last: boolean): HTMLElement[] {
    const out: HTMLElement[] = t.me ? [meNode(t)] : [];
    const mark = markFor(t, false);
    if (mark) out.push(markNode(mark));
    if (t.reply) out.push(...replyNodes(t, last));
    nodesOf.set(t, out);
    return out;
  }
  function replyNodes(t: Turn, last: boolean, rated = true): HTMLElement[] {
    if (!t.reply) return [];
    const html = pieces(t.reply), out: HTMLElement[] = [];
    html.forEach((h, k) => {
      const bot = el('msg bot');
      if (k === 0 && t.lesson) bot.append(lessonMark());
      bot.insertAdjacentHTML('beforeend', h + (k === html.length - 1 && t.why.length ? `<details class="how"><summary>How it got this · ${Math.round(Number(t.ms)) || 0} ms</summary><ol>${t.why.map(w => `<li>${esc(w)}</li>`).join('')}</ol></details>` : ''));
      out.push(bot);
    });
    /* the whole reply is one message to react to: any of its bubbles opens the bar, the badge sits on the last */
    if (rated) { const first = out[0], lastBubble = out[out.length - 1]; for (const b of out) tappable(b, first, lastBubble, t, 'bot'); badge(lastBubble, t.rated); }
    if (last && turns[turns.length - 1] === t) {
      const more = (() => { try { return o.chipsFor?.(t) ?? []; } catch { return []; } })();
      if (t.reply.next?.length || more.length) out.push(chipRow(t.reply.next ?? [], more));
    }
    return out;
  }

  /** Your message as a bubble you can react to. */
  function meNode(t: Turn): HTMLElement {
    const n = el('msg me');
    if (t.quote) n.append(el('quote', t.quote));
    n.append(document.createTextNode(t.me));
    if (t.edited) n.append(el('edited', 'edited'));
    tappable(n, n, n, t, 'me');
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
  /* The press: a click (mouse), a press and hold (touch or pen), a right click, or Enter on a focused message opens it:
     the chat dims, the message lifts with reactions above and actions below (site/press.ts). A short tap on a touch
     screen does nothing, as in a messaging app, so scrolling never opens it. Only one is open at a time; a tap
     outside, Escape or a choice closes it. A press on a link, a button, the "how" notes or selected text does not. */
  let openBar: { bubble: HTMLElement; close: (now?: boolean) => void } | null = null;
  const HOLD = 380, SLOP = 10;
  const blocked = (e: Event) => !!(e.target as HTMLElement | null)?.closest?.('a, button, summary, details, input, textarea');
  function tappable(bubble: HTMLElement, first: HTMLElement, anchor: HTMLElement, t: Turn, side: 'me' | 'bot') {
    bubble.tabIndex = 0;
    bubble.setAttribute('aria-haspopup', 'dialog');
    const open = () => { if (openBar?.bubble !== bubble) showBar(bubble, first, anchor, t, side); };
    const toggle = () => { if (openBar?.bubble === bubble) openBar.close(); else showBar(bubble, first, anchor, t, side); };
    let timer: ReturnType<typeof setTimeout> | undefined, x = 0, y = 0, touch = false;
    const stop = () => { if (timer !== undefined) { clearTimeout(timer); timer = undefined; } };
    bubble.addEventListener('pointerdown', e => {
      touch = e.pointerType === 'touch' || e.pointerType === 'pen';
      if (!touch || blocked(e)) return;
      x = e.clientX; y = e.clientY; stop();
      timer = setTimeout(() => { timer = undefined; open(); }, HOLD);
    });
    bubble.addEventListener('pointermove', e => { if (timer !== undefined && Math.hypot(e.clientX - x, e.clientY - y) > SLOP) stop(); });
    for (const k of ['pointerup', 'pointercancel', 'pointerleave'] as const) bubble.addEventListener(k, stop);
    bubble.addEventListener('contextmenu', e => { if (blocked(e)) return; e.preventDefault(); stop(); open(); });
    bubble.addEventListener('click', e => {
      if (touch) { touch = false; return; }
      if (blocked(e)) return;
      if (String(globalThis.getSelection?.() ?? '').trim()) return;
      toggle();
    });
    bubble.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target === bubble) { e.preventDefault(); toggle(); } });
  }
  /** The bubbles of one message, top to bottom (a reply can be a few short bubbles). */
  function group(first: HTMLElement, anchor: HTMLElement): HTMLElement[] {
    const out: HTMLElement[] = [];
    for (let n: Element | null = first; n; n = n.nextElementSibling) {
      if (n instanceof HTMLElement && n.classList.contains('msg')) out.push(n);
      if (n === anchor) break;
    }
    return out.length ? out : [anchor];
  }
  function showBar(bubble: HTMLElement, first: HTMLElement, anchor: HTMLElement, t: Turn, side: 'me' | 'bot') {
    openBar?.close(true);
    const bar = el(`tapbar press-pill ${side}`);
    bar.setAttribute('role', 'toolbar'); bar.setAttribute('aria-label', 'React to this message');
    const current = side === 'me' ? t.mine : t.rated;
    for (const x of TAPBACKS) {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = x.emoji;
      b.setAttribute('aria-label', x.label); b.title = x.label; b.setAttribute('aria-pressed', String(current === x.id));
      b.addEventListener('click', () => { close(); void choose(t, side, x.id, anchor); });
      bar.append(b);
    }
    /* below it: what you can do with the message, each with its name in view */
    const menu = el(`tapmenu press-card ${side}`);
    menu.setAttribute('role', 'menu'); menu.setAttribute('aria-label', 'Message actions');
    const item = (icon: string, label: string, act: (b: HTMLButtonElement) => void | Promise<void>) => {
      const b = document.createElement('button'); b.type = 'button'; b.setAttribute('role', 'menuitem');
      if (icon === 'delete') b.className = 'danger';
      b.innerHTML = `<span>${esc(label)}</span>${svg(icon)}`;
      b.addEventListener('click', () => void act(b));
      menu.append(b);
    };
    const text = side === 'me' ? t.me : plainOf(t);
    item('copy', 'Copy', b => {
      void navigator.clipboard?.writeText(text).catch(() => undefined);
      const label = b.querySelector('span'); if (label) label.textContent = 'Copied';
      setTimeout(close, 450);
    });
    item('reply', 'Reply', () => { close(); editing = null; quoting = short(text.replace(/\s+/g, ' ').trim()); showPending(); q.focus(); });
    if (side === 'me') {
      item('edit', 'Edit', () => { close(); quoting = null; editing = t; q.value = t.me; q.dispatchEvent(new Event('input')); showPending(); q.focus(); });
      item('delete', 'Delete', () => { close(); remove(t); });
    } else {
      if (t.me && !t.failed) item('retry', 'Retry', () => { close(); void retry(t); });
      if (t.reply?.kind === 'say' && t.reply.undo) item('forget', 'Forget this', () => { close(); void forgetTurn(t, anchor); });
    }
    const pressed = openPress({ host: document.body, bubbles: group(first, anchor), side, bar, menu, onOutside: () => close(), onClose: () => {
      bubble.classList.remove('lifted');
      document.removeEventListener('keydown', onKey, true);
      if (openBar?.bubble === bubble) openBar = null;
    } });
    bubble.classList.add('lifted');
    /* the keyboard stays inside: arrows move along the pill or down the card, Tab goes round both, Escape closes */
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); close(); bubble.focus({ preventScroll: true }); return; }
      const all = [...bar.querySelectorAll('button'), ...menu.querySelectorAll('button')] as HTMLElement[];
      const at = all.indexOf(document.activeElement as HTMLElement);
      const inBar = at >= 0 && at < TAPBACKS.length;
      const go = (k: number) => { e.preventDefault(); all[(k + all.length) % all.length]?.focus({ preventScroll: true }); };
      if (e.key === 'Tab') go(at < 0 ? 0 : at + (e.shiftKey ? -1 : 1));
      else if (e.key === 'ArrowRight' && inBar) go(at + 1 < TAPBACKS.length ? at + 1 : 0);
      else if (e.key === 'ArrowLeft' && inBar) go(at > 0 ? at - 1 : TAPBACKS.length - 1);
      else if (e.key === 'ArrowDown') go(inBar ? TAPBACKS.length : at + 1 < all.length ? at + 1 : TAPBACKS.length);
      else if (e.key === 'ArrowUp' && !inBar && at >= 0) go(at - 1 >= TAPBACKS.length ? at - 1 : all.length - 1);
    };
    function close(now = false) { pressed.close(now); }
    document.addEventListener('keydown', onKey, true);
    openBar = { bubble, close };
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

  /** Takes a turn off the chat: your message, MindBot's mark and its reply. */
  function remove(t: Turn) {
    const i = turns.indexOf(t);
    if (i < 0) return;
    for (const n of nodesOf.get(t) ?? []) n.remove();
    turns.splice(i, 1); drawn = Math.max(0, drawn - 1);
    keepLog();
    if (!turns.length) chat.innerHTML = o.empty;
  }
  /** MindBot answers the same message again; only that reply is redrawn. */
  async function retry(t: Turn) {
    const old = (nodesOf.get(t) ?? []).filter(n => !n.classList.contains('me') && !n.classList.contains('mark'));
    if (!old.length) return;
    const typing = el('msg bot typing'); typing.setAttribute('aria-label', 'MindBot is writing'); typing.innerHTML = '<i></i><i></i><i></i>';
    old[0].before(typing);
    for (const n of old) n.remove();
    const i = turns.indexOf(t), prev = turns.slice(0, i).reverse().find(x => x.me)?.me, t0 = performance.now();
    t.why = []; t.rated = undefined; t.failed = false;
    try {
      const bot = await o.bot;
      t.reply = await bot.respond(t.me, { docs: () => o.docs(t.me), attached: [], model: false, prev, lastKind: turns[i - 1]?.reply?.kind, why: t.why, now: new Date() });
    } catch (err) { t.failed = true; t.reply = { kind: 'none', text: `Something went wrong: ${err instanceof Error ? err.message : String(err)}` }; }
    t.ms = Math.round(performance.now() - t0);
    const fresh = replyNodes(t, false);
    typing.replaceWith(...fresh);
    nodesOf.set(t, [...(nodesOf.get(t) ?? []).filter(n => n.classList.contains('me') || n.classList.contains('mark')), ...fresh]);
    keepLog();
  }
  /** Takes back what a reply kept (a name, a rule, a remembered line), through MindBot's own undo. */
  async function forgetTurn(t: Turn, anchor: HTMLElement) {
    if (!t.reply || t.reply.kind !== 'say' || !t.reply.undo) return;
    const bot = await o.bot;
    const ok = await bot.undo(t.reply).catch(() => false);
    if (ok) { const { undo: _gone, ...rest } = t.reply; t.reply = rest; }
    const note: Turn = { me: '', reply: { kind: 'say', text: ok ? 'Done, I\'ve forgotten that.' : 'I couldn\'t take that back.' }, why: [], ms: 0 };
    const nodes = replyNodes(note, false, false);
    anchor.after(...nodes);
    nodesOf.set(t, [...(nodesOf.get(t) ?? []), ...nodes]);
    keepLog();
  }

  /** One-tap next steps under the newest reply only. */
  function chipRow(next: string[], more: { label: string; run: () => void }[] = []): HTMLElement {
    const row = el('chips');
    for (const n of next) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'chip'; b.textContent = n;
      b.addEventListener('click', () => void send(n));
      row.append(b);
    }
    for (const m of more) {
      const b = document.createElement('button'); b.type = 'button'; b.className = 'chip'; b.textContent = m.label;
      b.addEventListener('click', () => m.run());
      row.append(b);
    }
    return row;
  }
  /** "From your lessons": the reply came from what you taught or told it. */
  function lessonMark(): HTMLElement {
    const m = el('lesson');
    m.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.5A1.5 1.5 0 0 1 5.5 4H11v16H5.5A1.5 1.5 0 0 1 4 18.5zM20 5.5A1.5 1.5 0 0 0 18.5 4H13v16h5.5a1.5 1.5 0 0 0 1.5-1.5z"/></svg><span>From your lessons</span>`;
    return m;
  }

  function draw() {
    openBar?.close(true);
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
    /* an edit takes the old message and its reply away, and the new words are answered as a new message */
    const was = editing, quoted = quoting;
    if (was) remove(was);
    editing = null; quoting = null; showPending();
    const turn: Turn = { me: text, why: [], ms: 0, ...(quoted ? { quote: quoted } : {}), ...(was ? { edited: true } : {}) };
    start();
    turns.push(turn); drawn++;
    const me = meNode(turn);
    const typing = el('msg bot typing'); typing.setAttribute('aria-label', 'MindBot is writing');
    typing.innerHTML = '<i></i><i></i><i></i>';
    chat.append(me, typing);
    toEnd();
    const prev = quoted ?? [...turns].reverse().find(x => x !== turn && x.me)?.me, last = turns[turns.length - 2]?.reply;
    const t0 = performance.now();
    let mark: HTMLElement | null = null;
    try { o.onBusy?.(true); } catch { /* the host's own business */ }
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
    if (mark && done) { const m = markNode(done); mark.replaceWith(m); mark = m; } else { mark?.remove(); mark = null; }
    turn.ms = Math.round(performance.now() - t0);
    /* not when it looked in your lessons and found nothing there ("I don't know. You haven't told me…") */
    const said = (turn.reply as { text?: string } | undefined)?.text ?? '';
    turn.lesson = (!/^I don['’]t know\b/.test(said) && turn.why.some(w => /^(Your own answer, taught|Answered from what you stated)/.test(w))) || undefined;
    let nodes: HTMLElement[];
    try { nodes = replyNodes(turn, true); } catch { nodes = [el('msg bot', 'Something went wrong showing this reply.')]; }
    typing.replaceWith(...nodes);
    nodesOf.set(turn, [me, ...(mark?.isConnected ? [mark] : []), ...nodes]);
    keepLog();
    toEnd();
    try { o.onBusy?.(false); } catch { /* the host's own business */ }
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
