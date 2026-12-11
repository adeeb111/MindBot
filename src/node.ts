/* For Node hosts only (never imported by src/index.ts, so the browser build never sees node:sqlite):
     import { createMindBot } from 'mindbot';
     import { sqliteStorage } from 'mindbot/src/node.ts';
     const bot = createMindBot({ space: 'myapp', store: sqliteStorage(join(appDataDir, 'mindbot.db')) });
   What MindBot keeps until forgotten (what you told it, the paged memory store, curriculum progress, the research
   memory) is then kept in one SQLite file the app chose, read a page at a time, instead of in a localStorage stand-in
   held whole in RAM. MindBot never picks a path itself: the app passes one inside a directory it is allowed to use. */
import { DatabaseSync } from 'node:sqlite';
import { resolve } from 'node:path';
import type { KeptStore } from './space.ts';

/** A store for createMindBot({ store }) kept in a SQLite file at `path` (the app's own data directory). Each write is
 *  its own transaction. Keys are listed by prefix with an index, so a namespace's keys are found without reading the
 *  values. Throws only when the file cannot be opened. */
export function sqliteStorage(path: string): KeptStore & { close(): void } {
  if (!path || path === ':memory:') throw new Error('sqliteStorage needs a file path the app chose');
  const db = new DatabaseSync(resolve(path));
  db.exec('PRAGMA busy_timeout=2000; PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA cache_size=-256; CREATE TABLE IF NOT EXISTS kept (key TEXT PRIMARY KEY, value TEXT NOT NULL) WITHOUT ROWID');
  const get = db.prepare('SELECT value FROM kept WHERE key = ?'), set = db.prepare('INSERT INTO kept (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
  const del = db.prepare('DELETE FROM kept WHERE key = ?'), list = db.prepare('SELECT key FROM kept WHERE key >= ? AND key < ? ORDER BY key');
  return {
    getItem: k => { const r = get.get(k) as { value?: string } | undefined; return typeof r?.value === 'string' ? r.value : null; },
    setItem: (k, v) => { set.run(k, String(v)); },
    removeItem: k => { del.run(k); },
    /* every key from prefix up to the next prefix ("a." … "a/"): the primary key's own order, no value read */
    keys: prefix => (list.all(prefix, prefix + '￿') as { key: string }[]).map(r => r.key),
    close: () => { try { db.close(); } catch { /* already closed */ } },
  };
}
