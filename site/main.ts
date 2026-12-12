// The MindBot chat page: MindBot itself (src/), a small host for the browser, and the screen around them.
// Everything runs in this browser; files and memory stay in its storage.
import { createMindBot, type Host } from '../src/index';
import { chatView, esc } from './chat-view';
import { mindShell, chatHooks, type Shell } from './mind-view';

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

// ---------------------------------------------------------------- the screen (site/chat-view.ts)

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const EMPTY = `<div class="empty"><img src="logo.svg" alt="" width="56" height="56"><p><b>Hi, I'm MindBot.</b></p><p>Talk to me, teach me ("when I ask X, say Y"), or add text files with the Files button and ask about them.</p></div>`;
let shell: Shell | undefined;
const view = chatView({ chat: $('chat'), form: $<HTMLFormElement>('ask'), q: $<HTMLTextAreaElement>('q'), bot: botReady, docs: async () => docs(), storageKey: 'mindbot.chat', empty: EMPTY, ...chatHooks(() => shell, $<HTMLTextAreaElement>('q')) });
shell = mindShell({ bot: botReady, q: $<HTMLTextAreaElement>('q'), bar: $('bar'), chat: $('chat') });
const draw = () => { view.draw(); $('filecount').textContent = files.length ? `Files · ${files.length}` : 'Files'; };

/* UTF-8, or UTF-16 with its byte-order mark (what PowerShell's ">" writes) */
async function readText(f: File): Promise<string> {
  const b = new Uint8Array(await f.arrayBuffer());
  const enc = b[0] === 0xff && b[1] === 0xfe ? 'utf-16le' : b[0] === 0xfe && b[1] === 0xff ? 'utf-16be' : 'utf-8';
  return new TextDecoder(enc).decode(b);
}
$<HTMLInputElement>('files').addEventListener('change', async e => {
  const input = e.target as HTMLInputElement;
  for (const f of Array.from(input.files ?? [])) {
    const text = await readText(f), id = await idOf(text);
    if (files.some(x => x.id === id)) continue;
    const taken = files.filter(x => x.name === f.name || x.name.startsWith(`${f.name.replace(/\.[^.]+$/, '')} (`)).length;
    files = [...files, { id, name: taken ? f.name.replace(/(\.[^.]+)?$/, ` (${taken + 1})$1`) : f.name, text, modified: f.lastModified }];
  }
  input.value = '';
  const ok = keepFiles();
  view.note(`(added ${files.length} file${files.length === 1 ? '' : 's'})`, ok ? 'Read them. Ask me about them.' : 'Read them for now, but they are too big to keep for next time.');
  $('filecount').textContent = `Files · ${files.length}`;
});

$('copy').addEventListener('click', async () => {
  const head = `MindBot ${build?.commit ?? 'local'} (${build?.date ?? ''})\n\n`;
  try { await navigator.clipboard.writeText(head + view.text()); $('copy').querySelector('span')!.textContent = 'Copied'; } catch { $('copy').querySelector('span')!.textContent = 'Copy failed'; }
  setTimeout(() => { $('copy').querySelector('span')!.textContent = 'Copy chat'; }, 1500);
});

$('forget').addEventListener('click', () => {
  if (!confirm('Forget this chat, the files you added and everything MindBot learned here?')) return;
  void botReady.then(bot => bot.forget()).then(() => { try { localStorage.removeItem(FILES); } catch { /* nothing kept */ } files = []; view.clear(); draw(); });
});

// ---------------------------------------------------------------- this build, and how far it has come since the start

interface Build { commit: string; date: string; tests?: number; open?: number; sealed?: number; talkOpen?: number; talkSealed?: number; talkOf?: number }
let build: Build | null = null;
async function showBuild() {
  const get = (u: string) => fetch(u, { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).catch(() => null);
  const [b, base] = await Promise.all([get('build.json'), get('baseline.json')]) as [Build | null, Build | null];
  build = b;
  if (!b) return;
  const delta = (now: number, then?: number) => (then === undefined || now === then ? '' : `<span class="${now > then ? 'up' : 'down'}">${now > then ? '+' : ''}${now - then}</span>`);
  const meter = (label: string, v: number, of: number, then?: number) => `<span class="m" title="${label}: ${v} of ${of}${then !== undefined ? ` (start: ${then})` : ''}">${label} <span class="meter"><i style="width:${(100 * v / of).toFixed(1)}%"></i></span>${v}/${of} ${delta(v, then)}</span>`;
  /* a build made without measuring (no dist-scores.json) has only its commit and date: no meters for scores it lacks */
  const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
  $('build').innerHTML = `<span class="m"><code>${esc(String(b.commit ?? ''))}</code> ${esc(String(b.date ?? ''))}</span>${num(b.talkSealed) ? meter('Talk', b.talkSealed, b.talkOf ?? 52, base?.talkSealed) : ''}${num(b.sealed) ? meter('Files', b.sealed, 200, base?.sealed) : ''}${num(b.tests) ? `<span class="m">${b.tests} tests ${delta(b.tests, base?.tests)}</span>` : ''}`;
}

draw();
void showBuild();
