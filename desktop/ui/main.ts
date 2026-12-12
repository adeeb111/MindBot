// The desktop app's window: MindBot (src/) with the chat page's screen (site/chat-view.ts), learning from folders
// the person picks. The app's Rust side (desktop/src-tauri) lists and reads those folders; MindBot's indexer
// (restraint.ts) reads them once, gently, then rests a week before it looks for new or changed files.
import type { Host, IndexReport, MindBot } from '../../src/index';
import { chatView, esc } from '../../site/chat-view';
import { mindShell, chatHooks, type Shell } from '../../site/mind-view';
import { Library, idbShelf, type Invoke } from './library';
import { heapNow, memoryHelp, memoryText, mindbotMemory } from './memory';

/* The script heap before MindBot is loaded: MindBot's own part is what it grows by. The engine is loaded below,
   as its own chunks, so nothing of it is counted in this baseline. */
const HEAP_BEFORE = heapNow();

const SPACE = 'desktop';
/* MindBot's budget: about 30 MB on top of its host. Indexing stops a pass when it has grown the heap by 12 MB. */
const BUDGET_MB = 30;
const POLICY = { maxFileBytes: 2 * 1048576, maxHeapGrowthMB: 12 };
const tauri = (globalThis as { __TAURI__?: { core?: { invoke?: Invoke } } }).__TAURI__?.core?.invoke;
/* Outside the app (a plain browser, for a quick look at the screen) there are no folders to read. */
const invoke: Invoke = tauri ?? (async <T>(command: string) => { if (command === 'folders' || command === 'list_files') return [] as T; throw new Error('Folders need the desktop app'); });
const library = new Library(idbShelf(), invoke);
const SKIPPED = 'mindbot.desktop.skipped';
try { library.skipped = JSON.parse(localStorage.getItem(SKIPPED) ?? '{}') as Record<string, number>; } catch { library.skipped = {}; }

/* The person typing: indexing steps back for a few seconds. */
let typedAt = 0;
const host: Host = {
  keepConversation: false,
  about: "I'm MindBot. I talk, remember what you teach me, and answer from the folders you give me, saying where each answer came from. I run on this PC with no AI model, and nothing leaves it.",
  textUnits: (_name, bytes) => new TextDecoder().decode(bytes).split(/\r?\n/).map((t, k) => ({ where: `Line ${k + 1}`, text: t.trim() })).filter(u => u.text),
  backgroundIndexing: true,
  busy: () => Date.now() - typedAt < 4000,
  /* the machine as Windows, macOS or Linux reports it (src-tauri system_snapshot): MindBot holds back when memory is
     short, and answers "what is using my memory?" from it. Only in the desktop app; null in a plain browser. */
  environment: async () => { if (!tauri) return null; try { return await invoke<Omit<import('../../src/os/env').Machine, 'from'>>('system_snapshot'); } catch { return null; } },
};

const botReady = (async () => {
  /* MindBot's folder index holds the text, in IndexedDB; the library feeds it and keeps only the list of files */
  const { desktopFolder } = await import('./folder');
  const folder = desktopFolder();
  library.use({ folder });
  await library.load();
  const { createMindBot } = await import('../../src/index');
  const made = await (async () => {
    try {
      const [{ BrowserStore }, { MindBotV2 }, { studyTaxonomy }] = await Promise.all([
        import('../../src/developmental/browser-store'),
        import('../../src/developmental/v2'),
        import('../../src/developmental/study'),
      ]);
      const store = await BrowserStore.open(SPACE);
      const engine = new MindBotV2(store);
      try { await engine.open(); } catch (error) { store.close(); throw error; }
      const reviewed = new Set<string>();
      const hash = async (text: string) => {
        const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
        return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
      };
      return createMindBot({ space: SPACE, host, indexing: POLICY, folder, research: {
        engine, curriculum: SPACE, conversation: true,
        sourceName: source => library.nameOf(source),
        refresh: async () => { await engine.open(); },
        /* Study a few small files a turn into the learning engine, as the chat page does with its files. */
        prepare: async () => {
          const known = new Set(engine.exportSnapshot().revisions?.map(revision => revision.source));
          let checked = 0;
          for (const doc of library.list()) {
            if (known.has(doc.path) || reviewed.has(doc.path)) continue;
            if (checked++ >= 8) break;
            if (reviewed.size >= 2048) reviewed.clear();
            reviewed.add(doc.path);
            /* judged by the index first, so a file too big to study is never read into memory */
            if (doc.chars > 65536 + doc.parts * 24 || doc.parts > 512) continue;
            const units = await library.textOf(doc.path);
            const text = units?.map(u => u.text).join('\n') ?? '';
            if (!text || text.length > 65536) continue;
            try { await studyTaxonomy(engine, { source: doc.path, revision: '1', text }, SPACE, hash, undefined, true); }
            catch (error) { if (!(error instanceof Error) || error.message !== 'Sentence budget') throw error; }
          }
        },
      } });
    } catch {
      return createMindBot({ space: SPACE, host, indexing: POLICY, folder });
    }
  })();
  /* files and folders that go are forgotten by MindBot too; a folder added again is learned again */
  library.use({ life: made });
  return made;
})();

// ---------------------------------------------------------------- the screen

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const EMPTY = `<div class="empty"><img src="logo.svg" alt="" width="56" height="56"><p><b>Hi, I'm MindBot.</b></p><p>Talk to me, teach me ("when I ask X, say Y"), or give me a folder and ask about what's in it.</p></div>`;
let shell: Shell | undefined;
const hooks = chatHooks(() => shell, $<HTMLTextAreaElement>('q'));
const view = chatView({ chat: $('chat'), form: $<HTMLFormElement>('ask'), q: $<HTMLTextAreaElement>('q'), bot: botReady, docs: question => library.docsFor(question), storageKey: 'mindbot.desktop.chat', empty: EMPTY, onBusy: hooks.onBusy, chipsFor: hooks.chipsFor, afterTurn: t => { hooks.afterTurn(t); void showState(); } });
shell = mindShell({ bot: botReady, q: $<HTMLTextAreaElement>('q'), bar: $('bar'), chat: $('chat') });
$('q').addEventListener('input', () => { typedAt = Date.now(); });

const ICON = {
  file: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/></svg>',
  clock: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/></svg>',
  cloud: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 18a4 4 0 0 1-.5-8A6 6 0 0 1 18 9a4.5 4.5 0 0 1-.5 9z"/></svg>',
  read: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.3-5.6M20 4v5h-5"/></svg>',
  memory: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/></svg>',
  pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6v12M15 6v12"/></svg>',
  remove: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
};
const day = (t: number) => new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
let folders: string[] = [];
let last: IndexReport | null = null;
let reading = false;

/** MindBot's own part of this window's memory (memory.ts says how it is measured), and its budget. */
function memoryNow(bot: MindBot) {
  let engine: { estimateMB?: number; ceilingMB?: number } | null = null;
  /* bot.memory(): the engine's own estimate, the folder index's working set included */
  try { engine = bot.memory(); } catch { engine = null; }
  const reading = mindbotMemory({ engine, heapNow: heapNow(), heapBefore: HEAP_BEFORE, libraryBytes: library.bytes });
  const budget = typeof engine?.ceilingMB === 'number' && engine.ceilingMB > 0 ? engine.ceilingMB : BUDGET_MB;
  return { reading, budget };
}

async function showState() {
  const bot = await botReady, info = bot.indexing();
  $('foldercount').textContent = folders.length ? `Folders · ${folders.length}` : 'Folders';
  const parts: string[] = [];
  if (folders.length || library.files) parts.push(`<span class="state-i" title="Files read">${ICON.file}${library.files.toLocaleString()}</span>`);
  const { reading: mem, budget } = memoryNow(bot), memText = memoryText(mem);
  parts.push(`<span class="state-i${mem.mb > budget ? ' over' : ''}" title="MindBot's own memory (budget ${budget} MB)">${ICON.memory}${memText}</span>`);
  if (reading) parts.push(`<span class="state-i">${ICON.read}Reading</span>`);
  else if (info.paused) parts.push(`<span class="state-i" title="${esc(info.paused)}">${ICON.pause}Paused</span>`);
  else if (info.until) parts.push(`<span class="state-i" title="Next look for new or changed files">${ICON.clock}${day(info.until)}</span>`);
  $('state').innerHTML = parts.join('');

  const list = $('list');
  list.innerHTML = folders.length ? '' : '<li class="none">No folders yet.</li>';
  for (const f of folders) {
    const li = document.createElement('li');
    /* a long path is cut at its start, so the folder's own name stays in view */
    li.innerHTML = `<span title="${esc(f)}"><bdi>${esc(f)}</bdi></span>`;
    const x = document.createElement('button'); x.className = 'x'; x.innerHTML = ICON.remove; x.title = 'Remove this folder and what was read from it'; x.setAttribute('aria-label', `Remove ${f}`);
    x.addEventListener('click', () => void removeFolder(f));
    li.append(x);
    list.append(li);
  }
  const rows: string[] = [];
  rows.push(`<div class="row">${ICON.memory}MindBot ${memText} <span class="meter" title="Of the ${budget} MB budget"><i style="width:${Math.min(100, mem.mb / budget * 100).toFixed(1)}%"></i></span>of ${budget} MB <span class="help" title="${esc(memoryHelp(mem))}">?</span></div>`);
  rows.push(`<div class="row">${ICON.file}${library.files.toLocaleString()} files read <span class="meter" title="Library space used"><i style="width:${Math.min(100, library.used * 100).toFixed(1)}%"></i></span>${Math.round(library.used * 100)}% <span class="help" title="MindBot keeps up to about 2.5 million characters of text on this PC. Only the files a question needs are read into memory, about 2 MB at most.">?</span></div>`);
  if (info.lastFull) rows.push(`<div class="row">${ICON.clock}Read ${day(info.lastFull)}${info.until ? ` · next look ${day(info.until)}` : ''} <span class="help" title="After reading your folders once, MindBot rests a week before it looks for new or changed files. Check now looks at once.">?</span></div>`);
  const away = Object.entries(library.skipped).filter(([k]) => k === 'placeholder' || k === 'not-local').reduce((n, [, v]) => n + v, 0);
  if (away) rows.push(`<div class="row">${ICON.cloud}${away.toLocaleString()} online-only, not downloaded</div>`);
  if (library.full) rows.push(`<div class="row">${ICON.pause}Library full: ${library.full} files wait</div>`);
  if (last?.message && last.status !== 'cooling' && last.status !== 'off') rows.push(`<div class="row">${esc(last.message)}</div>`);
  $('detail').innerHTML = rows.join('');
}

// ---------------------------------------------------------------- reading the folders

let timer: ReturnType<typeof setTimeout> | undefined;
/** One index pass. Background passes keep to the weekly wait; manual ones (the person asked) look at once. */
async function pass(manual: boolean) {
  if (!tauri || reading) return;
  clearTimeout(timer);
  reading = true; void showState();
  const bot = await botReady;
  try {
    last = await bot.index(library.job(), { manual });
    await library.afterPass(last);
    /* what the last listing passed over (online-only files), kept for the folders panel between visits */
    if (last.status === 'done' || last.status === 'partial') { try { localStorage.setItem(SKIPPED, JSON.stringify(library.skipped)); } catch { /* shown this visit only */ } }
  } finally { reading = false; }
  void showState();
  /* a pass cut short by its caps, or by the person typing, goes on soon; otherwise just check now and then */
  timer = setTimeout(() => void pass(false), last.status === 'partial' || last.status === 'busy' ? 10 * 60000 : 30 * 60000);
  return last;
}

async function addFolder() {
  const before = folders;
  try { folders = await invoke<string[]>('add_folder'); } catch (error) { view.note('', `I couldn't add that folder: ${error instanceof Error ? error.message : String(error)}`); return; }
  void showState();
  const added = folders.filter(f => !before.includes(f));
  if (!added.length) return;
  /* a folder removed before and added again: MindBot may learn it again */
  if (tauri) { await botReady; for (const f of added) await library.addedRoot(f); }
  const report = await pass(true);
  if (report) view.note(`(added ${folders[folders.length - 1]})`, report.status === 'done' || report.status === 'partial'
    ? `Read ${report.files.toLocaleString()} file${report.files === 1 ? '' : 's'}${report.status === 'partial' ? ' so far; the rest comes in small steps' : ''}. Ask me about them.`
    : report.message);
}

async function removeFolder(path: string) {
  if (!confirm(`Remove this folder? MindBot forgets what it read there.\n\n${path}`)) return;
  folders = await invoke<string[]>('remove_folder', { path });
  await library.dropRoot(path);
  void showState();
}

const sheet = $<HTMLDialogElement>('sheet');
$('folders').addEventListener('click', () => { void showState(); sheet.showModal(); });
$('close').addEventListener('click', () => sheet.close());
$('add').addEventListener('click', () => void addFolder());
$('now').addEventListener('click', () => void pass(true));
if (!tauri) { ($('add') as HTMLButtonElement).disabled = true; ($('now') as HTMLButtonElement).disabled = true; }

$('copy').addEventListener('click', async () => {
  const label = $('copy').querySelector('span')!;
  try { await navigator.clipboard.writeText(`MindBot desktop\n\n${view.text()}`); label.textContent = 'Copied'; } catch { label.textContent = 'Copy failed'; }
  setTimeout(() => { label.textContent = 'Copy chat'; }, 1500);
});

$('forget').addEventListener('click', () => {
  if (!confirm('Forget this chat and everything MindBot learned here? Your folders stay, and it reads them again.')) return;
  void botReady.then(bot => bot.forget()).then(() => library.clear()).then(() => { try { localStorage.removeItem(SKIPPED); } catch { /* nothing kept */ } }).then(() => { view.clear(); last = null; void showState(); });
});

view.draw();
/* the memory figure stays current without costing anything worth counting */
setInterval(() => { if (!document.hidden) void showState(); }, 30000);
void (async () => {
  try { folders = await invoke<string[]>('folders'); } catch { folders = []; }
  await showState();
  /* the first background look waits until the window has settled */
  timer = setTimeout(() => void pass(false), 8000);
})();
