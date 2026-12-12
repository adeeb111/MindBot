/* Batched writes (from Topogram Ask): a store written at most once every 10 s. Writes wait in memory (reads see them at
   once) and go in one batch; once more when the app closes. sqliteStorage (node.ts) is batched unless told not to, and
   createMindBot flushes a store that has flush() at the end of each turn, so what a turn kept is on disk when its reply
   is: only background learning waits for the 10 s batch. */
import type { KeptStore } from './space.ts';

/** A store whose writes go at most once every `everyMs`, in one batch, and at exit. Reads see unwritten changes. */
export function batched(store: KeptStore, everyMs = 10_000): KeptStore & { flush(): void } {
  const pending = new Map<string, string | null>();
  let t: ReturnType<typeof setTimeout> | undefined;
  const flush = () => {
    if (t !== undefined) { clearTimeout(t); t = undefined; }
    if (!pending.size) return;
    const all = [...pending];
    pending.clear();
    for (const [k, v] of all) {
      try { if (v === null) store.removeItem(k); else store.setItem(k, v); } catch { /* the rest still go */ }
    }
  };
  const later = () => {
    if (t !== undefined) return;
    t = setTimeout(flush, everyMs);
    (t as { unref?: () => void }).unref?.();
  };
  atExit(flush);
  return {
    getItem: k => pending.has(k) ? pending.get(k)! : store.getItem(k),
    setItem: (k, v) => { pending.set(k, String(v)); later(); },
    removeItem: k => { pending.set(k, null); later(); },
    keys: prefix => {
      const out = new Set(store.keys(prefix));
      for (const [k, v] of pending) if (k.startsWith(prefix)) { if (v === null) out.delete(k); else out.add(k); }
      return [...out].sort();
    },
    flush,
  };
}

/* once at exit: Node's exit, or the page being hidden or closed */
const exits: (() => void)[] = [];
let hooked = false;
function atExit(f: () => void) {
  exits.push(f);
  if (hooked) return;
  hooked = true;
  const all = () => { for (const e of exits) { try { e(); } catch { /* the rest still go */ } } };
  try {
    const p = (globalThis as { process?: { on?: (e: string, f: () => void) => void } }).process;
    if (typeof p?.on === 'function') { p.on('exit', all); p.on('beforeExit', all); }
    const w = globalThis as { addEventListener?: (t: string, f: () => void) => void; document?: { visibilityState?: string } };
    if (typeof w.addEventListener === 'function') {
      w.addEventListener('pagehide', all);
      w.addEventListener('visibilitychange', () => { if (w.document?.visibilityState === 'hidden') all(); });
    }
  } catch { /* the 10 s batches still go */ }
}
