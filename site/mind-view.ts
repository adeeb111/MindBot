/* What is around the chat, on the chat page and in the desktop app alike: the face, the Chat / Memory / Academy
   tabs, the theme, and the Memory and Academy screens.

   Everything shown comes from MindBot itself (bot.mind(), bot.memory(), bot.mode(), bot.machine(), bot.curriculum()).
   A screen is drawn when it is opened and when something on it changes, and only that screen: the chat is never
   drawn again for it. The map is loaded only when asked for (site/mind-map.ts). */
import type { MindBot, Mind, MindFact } from '../src/index';
import { esc, type Turn } from './chat-view';

type Face = 'resting' | 'listening' | 'thinking' | 'learning';
type Pane = 'chat' | 'mind' | 'academy';
const THEMES = [['', 'System'], ['paper', 'Paper'], ['midnight', 'Midnight'], ['porcelain', 'Porcelain']] as const;
const THEME_KEY = 'mindbot.theme';

/* Flat 2D icons, drawn with the text colour. */
const ICON: Record<string, string> = {
  edit: '<path d="M4 20h4L19 9l-4-4L4 16zM14 6l4 4"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  check: '<path d="M5 12l5 5 9-10"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  map: '<path d="M9 4L3 6v14l6-2 6 2 6-2V4l-6 2zM9 4v14M15 6v14"/>',
  study: '<path d="M3 8l9-4 9 4-9 4zM7 10v5c3 2 7 2 10 0v-5"/>',
};
const icon = (k: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>`;

/** The face: four still pictures, one for each state, changed only when the state changes. */
export function faceSvg(f: Face): string {
  const eyes = f === 'resting' ? '<path d="M8.5 11.5q1.2 1 2.4 0M13.1 11.5q1.2 1 2.4 0"/>'
    : f === 'thinking' ? '<circle cx="9.7" cy="10.6" r="1" class="f"/><circle cx="14.3" cy="10.6" r="1" class="f"/>'
      : '<circle cx="9.7" cy="11.2" r="1" class="f"/><circle cx="14.3" cy="11.2" r="1" class="f"/>';
  const mouth = f === 'resting' ? '<path d="M10.8 15h2.4"/>' : f === 'thinking' ? '<circle cx="12" cy="15" r=".9" class="f"/>' : '<path d="M9.8 14.4q2.2 1.8 4.4 0"/>';
  const plus = f === 'learning' ? '<path d="M19.5 2.5v4M17.5 4.5h4" class="plus"/>' : '';
  return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.2v2.6"/><circle cx="12" cy="2.6" r=".9" class="f"/><rect x="4.5" y="5.8" width="15" height="13" rx="5" class="head"/>${eyes}${mouth}${plus}</svg>`;
}
const FACE_LABEL: Record<Face, string> = { resting: 'Resting', listening: 'Listening', thinking: 'Thinking', learning: 'Learning' };

const day = (at: number) => { const d = new Date(at), t = new Date(); const k = Math.round((new Date(t.toDateString()).getTime() - new Date(d.toDateString()).getTime()) / 864e5); return k === 0 ? 'Today' : k === 1 ? 'Yesterday' : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: d.getFullYear() === t.getFullYear() ? undefined : 'numeric' }); };
const time = (at: number) => new Date(at).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
const mb = (b: number) => (b >= 1024 ** 3 ? `${(b / 1024 ** 3).toFixed(1)} GB` : `${Math.round(b / 1024 ** 2)} MB`);
const kb = (b: number) => (b < 1024 ? `${b} B` : `${Math.round(b / 1024)} KB`);
const bar = (part: number, whole: number) => `<span class="meter" role="img" aria-label="${Math.round(100 * part / Math.max(whole, 1))}%"><i style="width:${Math.min(100, 100 * part / Math.max(whole, 1)).toFixed(1)}%"></i></span>`;
const help = (text: string) => `<details class="q"><summary aria-label="What this means">?</summary><p>${esc(text)}</p></details>`;
/** "Your sister: Mia", "Sarah's age: 29". */
export const factLine = (f: Pick<MindFact, 's' | 'rel' | 'o' | 'negated' | 'label'>) => f.label ?? `${f.s === 'you' ? 'Your' : `${f.s}'s`} ${f.rel}${f.negated ? ' is not' : ':'} ${f.o}`;
const PART: Record<string, string> = { said: 'Facts', answers: 'Taught answers', glossary: 'Your words', thread: 'Chat', lessons: 'Lessons', flows: 'Steps', pins: 'Pinned', life: 'Notes', used: 'Opened answers' };

export interface Shell {
  /** Set the face from what MindBot is doing. */
  face(f: Face): void;
  /** Open a tab; with a name for Memory, show what is kept about it. */
  open(p: Pane, about?: string): void;
}

export function mindShell(o: { bot: Promise<MindBot>; q: HTMLTextAreaElement; bar: HTMLElement; chat: HTMLElement }): Shell {
  const $ = (id: string) => document.getElementById(id);
  const root = document.documentElement;

  /* ---------------- the theme: chosen once, kept in this browser */
  const setTheme = (t: string) => { if (t) root.dataset.theme = t; else delete root.dataset.theme; try { if (t) localStorage.setItem(THEME_KEY, t); else localStorage.removeItem(THEME_KEY); } catch { /* not kept */ } };
  try { const t = localStorage.getItem(THEME_KEY); if (t && THEMES.some(([k]) => k === t)) root.dataset.theme = t; } catch { /* the system's */ }
  const sheet = $('themes') as HTMLDialogElement | null;
  const drawThemes = () => {
    if (!sheet) return;
    const now = root.dataset.theme ?? '';
    sheet.querySelector('.themes')!.innerHTML = THEMES.map(([k, label]) => `<button type="button" class="theme${k === now ? ' on' : ''}" data-t="${k}" aria-pressed="${k === now}"><span class="swatch s-${k || 'system'}"><i></i><i></i></span>${label}</button>`).join('');
  };
  $('theme')?.addEventListener('click', () => { drawThemes(); sheet?.showModal(); });
  sheet?.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('.theme');
    if (b) { setTheme(b.dataset.t ?? ''); drawThemes(); return; }
    if ((e.target as HTMLElement).closest('.x') || e.target === sheet) sheet.close();
  });

  /* ---------------- the face */
  const faceEl = $('face');
  let faceNow: Face | null = null, back: ReturnType<typeof setTimeout> | undefined;
  const face = (f: Face) => {
    if (back !== undefined) { clearTimeout(back); back = undefined; }
    if (f === faceNow || !faceEl) return;
    faceNow = f;
    faceEl.innerHTML = faceSvg(f);
    faceEl.setAttribute('aria-label', FACE_LABEL[f]); faceEl.dataset.face = f;
    const label = $('face-label'); if (label) label.textContent = FACE_LABEL[f];
    /* learning shows for a moment, then it rests */
    if (f === 'learning') back = setTimeout(() => face('resting'), 4000);
  };
  face('resting');
  o.q.addEventListener('focus', () => { if (faceNow === 'resting') face('listening'); });
  o.q.addEventListener('blur', () => { if (faceNow === 'listening') face('resting'); });

  /* ---------------- the tabs */
  const panes: Record<Pane, HTMLElement | null> = { chat: o.chat, mind: $('mind'), academy: $('academy') };
  let pane: Pane = 'chat', about: string | null = null;
  const tabs = [...document.querySelectorAll<HTMLButtonElement>('.tabs [data-pane]')];
  const open = (p: Pane, a?: string) => {
    if (a !== undefined) about = a;
    pane = p;
    for (const t of tabs) t.setAttribute('aria-selected', String(t.dataset.pane === p));
    for (const [k, el] of Object.entries(panes)) if (el) el.hidden = k !== p;
    o.bar.hidden = p !== 'chat';
    const down = document.querySelector<HTMLElement>('button.down'); if (down && p !== 'chat') down.hidden = true;
    if (p === 'mind') void drawMind();
    if (p === 'academy') void drawAcademy();
    if (p === 'chat') o.q.focus({ preventScroll: true });
  };
  for (const t of tabs) t.addEventListener('click', () => open(t.dataset.pane as Pane));

  /* ---------------- Memory */
  let map = false;
  async function drawMind() {
    const el = panes.mind;
    if (!el) return;
    if (!el.childElementCount) el.innerHTML = '<p class="busy">Reading what I keep…</p>';
    const bot = await o.bot;
    const [m, mode, mem, mach] = await Promise.all([bot.mind(), Promise.resolve(bot.mode()), Promise.resolve(bot.memory()), bot.machine().catch(() => null)]);
    if (pane !== 'mind') return;
    const facts = about ? m.facts.filter(f => f.s.toLowerCase() === about!.toLowerCase() || f.o.toLowerCase() === about!.toLowerCase() || (about === 'you' && f.s === 'you')) : m.facts;
    const parts = m.parts.filter(p => p.count > 0);
    const name = about ? new RegExp(`\\b${about.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i') : null;
    const notes = name && about !== 'you' ? m.notes.filter(n => name.test(n.label)) : m.notes;
    el.innerHTML = `<div class="wrap">
      <section class="card">
        <h2>This device ${help('MindBot\'s own memory is its estimate of what it holds. When the device runs short, MindBot lets go of what it can rebuild and pauses study.')}</h2>
        <div class="row"><span>MindBot · ${esc(mode.mode)}</span>${bar(mem.estimateMB, mem.ceilingMB)}<span class="num">${mem.estimateMB < 1 ? 'under 1 MB' : `${Math.round(mem.estimateMB)} MB`} of ${mem.ceilingMB} MB</span></div>
        ${device(mach)}
      </section>
      <section class="card">
        <h2>Map <span class="count">${m.map.nodes.length} point${m.map.nodes.length === 1 ? '' : 's'} · ${m.map.links.length} link${m.map.links.length === 1 ? '' : 's'}</span></h2>
        ${m.map.links.length ? (map ? '<div id="map" class="map"></div>' : `<button type="button" class="tool" id="show-map">${icon('map')}<span>Show map</span></button>`) : '<p class="muted">Tell me about you and your people ("my sister is Mia") and they appear here.</p>'}
      </section>
      <section class="card">
        <h2>What you told me <span class="count">${m.facts.length + m.notes.length}</span>${about ? ` <button type="button" class="filter" id="all" aria-label="Show everything">${esc(m.map.nodes.find(n => n.id === about)?.label ?? about)} ${icon('close')}</button>` : ''}</h2>
        ${facts.length || notes.length ? `<ul class="cards">${[...facts].reverse().map(f => `<li data-id="${esc(f.id)}" data-o="${esc(f.o)}"><span class="what">${esc(factLine(f))}</span><span class="when">${esc(day(f.at))}</span><button type="button" class="icon" data-do="edit" aria-label="Correct">${icon('edit')}</button><button type="button" class="icon" data-do="forget" aria-label="Forget">${icon('trash')}</button></li>`).join('')}${notes.map(n => `<li data-note="${esc(n.q)}"><span class="what">${esc(n.label)}</span>${n.at ? `<span class="when">${esc(day(n.at))}</span>` : ''}<button type="button" class="icon" data-do="unnote" aria-label="Forget">${icon('trash')}</button></li>`).join('')}</ul>` : '<p class="muted">Nothing yet. Tell me about you: "call me …", "my car is …", "remember …".</p>'}
      </section>
      ${m.taught.length ? `<section class="card"><h2>Answers you taught <span class="count">${m.taught.length}</span></h2><ul class="cards">${[...m.taught].reverse().map(t => `<li data-q="${esc(t.q)}"><span class="what"><span class="muted">${esc(t.q)}</span><br>${esc(t.a)}</span><span class="when">${esc(day(t.at))}</span><button type="button" class="icon" data-do="untaught" aria-label="Forget">${icon('trash')}</button></li>`).join('')}</ul></section>` : ''}
      ${m.words.length ? `<section class="card"><h2>Your words <span class="count">${m.words.length}</span></h2><ul class="cards">${m.words.map(w => `<li data-term="${esc(w.term)}"><span class="what"><b>${esc(w.term)}</b>: ${esc(w.means)}</span><button type="button" class="icon" data-do="unword" aria-label="Forget">${icon('trash')}</button></li>`).join('')}</ul></section>` : ''}
      <section class="card"><h2>Journal</h2>${journal(m)}</section>
      ${parts.length ? `<section class="card"><h2>Storage ${help('Each part has a limit. Past it, the oldest go first; your words and taught answers wait for you to remove some.')}</h2>${parts.map(p => `<div class="row"><span>${esc(PART[p.part] ?? p.part)} · ${p.count}</span>${bar(p.used, p.budget)}<span class="num">${kb(p.used)} of ${kb(p.budget)}</span></div>`).join('')}</section>` : ''}
    </div>`;
    if (map) void drawMap(m);
  }
  function device(mach: Awaited<ReturnType<MindBot['machine']>>): string {
    if (!mach) return '<div class="row"><span class="muted">This window doesn\'t report the device.</span></div>';
    const out: string[] = [];
    if (mach.memTotal && mach.memFree !== undefined) out.push(`<div class="row"><span>Device memory in use</span>${bar(mach.memTotal - mach.memFree, mach.memTotal)}<span class="num">${mb(mach.memFree)} free of ${mb(mach.memTotal)}${mach.rough ? ' (rough)' : ''}</span></div>`);
    const what = [mach.os && `${mach.os}${mach.version ? ` ${mach.version}` : ''}`, mach.cpus && `${mach.cpus} CPU${mach.cpus === 1 ? '' : 's'}`].filter(Boolean).join(' · ');
    const short = mach.pressure === 'critical' ? 'Very low memory: MindBot has let go of what it can' : mach.pressure === 'tight' ? 'Low memory: study waits' : '';
    if (what || short) out.push(`<div class="row"><span>${esc(what)}</span>${short ? `<b class="warn">${short}</b>` : ''}</div>`);
    return out.join('');
  }
  function journal(m: Mind): string {
    const all = [...m.facts.map(f => ({ at: f.at, text: `Told me: ${factLine(f)}` })), ...m.taught.map(t => ({ at: t.at, text: `Taught: ${t.q}` })), ...m.notes.filter(n => n.at).map(n => ({ at: n.at, text: n.label }))].sort((a, b) => b.at - a.at).slice(0, 30);
    if (!all.length) return '<p class="muted">What I learn from you shows here, by day.</p>';
    const out: string[] = []; let last = '';
    for (const e of all) { const d = day(e.at); if (d !== last) { out.push(`<h3>${esc(d)}</h3>`); last = d; } out.push(`<p class="entry"><span class="when">${esc(time(e.at))}</span>${esc(e.text)}</p>`); }
    return out.join('');
  }
  async function drawMap(m: Mind) {
    const box = document.getElementById('map');
    if (!box) return;
    const { drawMindMap } = await import('./mind-map');
    drawMindMap(box, m.map, id => open('mind', id));
  }
  panes.mind?.addEventListener('click', async e => {
    const t = e.target as HTMLElement;
    if (t.closest('#show-map')) { map = true; void drawMind(); return; }
    if (t.closest('#all')) { about = null; void drawMind(); return; }
    const b = t.closest<HTMLButtonElement>('[data-do]');
    if (!b) return;
    const li = b.closest('li')!;
    const bot = await o.bot;
    const act = b.dataset.do;
    if (act === 'edit') {
      const what = li.querySelector('.what')!, value = (li as HTMLElement).dataset.o ?? '';
      li.classList.add('editing');
      what.innerHTML = `<input class="fix" value="${esc(value)}" aria-label="Correct value"><button type="button" class="icon" data-do="save" aria-label="Save">${icon('check')}</button><button type="button" class="icon" data-do="cancel" aria-label="Cancel">${icon('close')}</button>`;
      what.querySelector('input')!.focus();
      return;
    }
    if (act === 'cancel') { void drawMind(); return; }
    if (act === 'save') { const v = li.querySelector<HTMLInputElement>('input.fix')?.value.trim(); if (v) { await bot.change({ correctFact: { id: li.dataset.id!, o: v } }); face('learning'); } void drawMind(); return; }
    /* forgetting asks once, in place: the button turns into "Forget?" */
    if (!b.classList.contains('sure')) { b.classList.add('sure'); b.innerHTML = '<span>Forget?</span>'; return; }
    if (act === 'forget') await bot.change({ forgetFact: li.dataset.id! });
    if (act === 'untaught') await bot.change({ forgetTaught: li.dataset.q! });
    if (act === 'unword') await bot.change({ forgetWord: li.dataset.term! });
    if (act === 'unnote') await bot.change({ forgetNote: li.dataset.note! });
    void drawMind();
  });
  panes.mind?.addEventListener('keydown', e => {
    const i = e.target as HTMLElement;
    if (!i.matches('input.fix')) return;
    if (e.key === 'Enter') i.parentElement?.querySelector<HTMLButtonElement>('[data-do="save"]')?.click();
    if (e.key === 'Escape') void drawMind();
  });

  /* ---------------- Academy */
  let studying = false;
  async function drawAcademy() {
    const el = panes.academy;
    if (!el) return;
    if (!el.childElementCount) el.innerHTML = '<p class="busy">Reading the curriculum…</p>';
    const bot = await o.bot;
    const c = await bot.curriculum().catch(() => null);
    if (pane !== 'academy') return;
    if (!c) { el.innerHTML = '<div class="wrap"><section class="card"><p class="muted">The curriculum isn\'t available here.</p></section></div>'; return; }
    const domains = Object.entries(c.domains).sort((a, b) => b[1].total - a[1].total || b[1].mastered - a[1].mastered);
    const claims = c.claims.pending + c.claims.accepted + c.claims.rejected;
    el.innerHTML = `<div class="wrap">
      <section class="card">
        <h2>Studied ${help('MindBot studies its lessons while the device is idle, and reviews each one when it is due.')}</h2>
        <div class="row"><span>Lessons</span>${bar(c.studied, c.items)}<span class="num">${c.studied} of ${c.items}</span></div>
        <div class="row"><span>Due for review</span>${bar(c.due, Math.max(c.studied, 1))}<span class="num">${c.due}</span></div>
        <div class="row"><span>Words kept</span><span class="num">${c.words.toLocaleString()}</span></div>
        ${c.next ? `<div class="row"><span>Next</span><span class="num">${esc(c.next.replace(/[-_.]+/g, ' '))}</span></div>` : ''}
        <button type="button" class="tool" id="study" ${studying ? 'disabled' : ''}>${icon('study')}<span>${studying ? 'Studying…' : 'Study a little now'}</span></button>
      </section>
      ${domains.length ? `<section class="card"><h2>Subjects</h2>${domains.map(([k, d]) => `<div class="row"><span>${esc(k.replace(/-/g, ' '))}${d.total ? ` · level ${d.level}` : ''}</span>${d.total ? `${bar(d.mastered, d.total)}<span class="num">${d.mastered} of ${d.total} learned</span>` : '<span class="num">Not started</span>'}</div>`).join('')}</section>` : ''}
      ${claims ? `<section class="card"><h2>Claims checked ${help('Something read in a file or said in chat is checked by its teachers before it is ever answered as fact.')}</h2><div class="row"><span>Accepted</span>${bar(c.claims.accepted, claims)}<span class="num">${c.claims.accepted}</span></div><div class="row"><span>Rejected</span>${bar(c.claims.rejected, claims)}<span class="num">${c.claims.rejected}</span></div><div class="row"><span>Waiting</span>${bar(c.claims.pending, claims)}<span class="num">${c.claims.pending}</span></div></section>` : ''}
    </div>`;
  }
  panes.academy?.addEventListener('click', async e => {
    if (!(e.target as HTMLElement).closest('#study') || studying) return;
    studying = true; face('learning'); void drawAcademy();
    try { await (await o.bot).study({ slices: 2 }); } catch { /* it says why it waited in its report */ }
    studying = false; face('resting');
    if (pane === 'academy') void drawAcademy();
  });

  return { face, open };
}

/** What the chat tells the shell, and the chips it offers: the same in the chat page and the desktop app. */
export function chatHooks(shell: () => Shell | undefined, q: HTMLTextAreaElement) {
  const teach = (me: string) => { q.value = `when I ask "${me.replace(/"/g, '\'')}", say `; q.focus(); q.setSelectionRange(q.value.length, q.value.length); q.dispatchEvent(new Event('input')); };
  return {
    onBusy: (busy: boolean) => shell()?.face(busy ? 'thinking' : 'resting'),
    /* a reply that kept something (a fact, a name, a taught answer, a word) is learning */
    afterTurn: (t: Turn) => { const r = t.reply; if (r && ((r.kind === 'say' && r.undo) || r.kind === 'taught' || t.why.some(w => /^(Kept|I'll remember|Remembered)/i.test(w)))) shell()?.face('learning'); },
    chipsFor: (t: Turn) => {
      if (!t.me || !t.reply) return [];
      if (t.lesson) return [{ label: 'See in Memory', run: () => shell()?.open('mind') }, { label: 'Change this answer', run: () => teach(t.me) }];
      if (t.reply.kind === 'none') return [{ label: 'Teach me this', run: () => teach(t.me) }];
      return [];
    },
  };
}
