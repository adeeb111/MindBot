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
import { batched } from './batched.ts';

/** A store for createMindBot({ store }) kept in a SQLite file at `path` (the app's own data directory). Writes go in
 *  batches at most every 10 s (`everyMs`; false: each write at once, its own transaction), at the end of each turn
 *  and on close(). Keys are listed by prefix with an index, so a namespace's keys are found without reading the
 *  values. Throws only when the file cannot be opened. */
export function sqliteStorage(path: string, o: { everyMs?: number | false } = {}): KeptStore & { close(): void; flush(): void } {
  const plain = sqlitePlain(path);
  if (o.everyMs === false) return { ...plain, flush: () => undefined };
  const b = batched(plain, o.everyMs ?? 10_000);
  return { ...b, close: () => { b.flush(); plain.close(); } };
}

/* each write its own transaction, at once */
function sqlitePlain(path: string): KeptStore & { close(): void } {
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

/** Pages for the folder index (folder-index.ts) in a SQLite file at `path` (the app's own data directory; it may be
 *  the same file as sqliteStorage's, in a table of its own). A flush is one transaction. Throws only when the file
 *  cannot be opened. */
export function sqlitePages(path: string, table = 'folder_pages'): import('./folder-index.ts').PageStore & { close(): void } {
  if (!path || path === ':memory:') throw new Error('sqlitePages needs a file path the app chose');
  if (!/^[a-z_][a-z0-9_]{0,40}$/.test(table)) throw new Error('sqlitePages: a plain table name');
  const db = new DatabaseSync(resolve(path));
  /* (a small page cache: the index keeps its own working set, under its own cap) */
  db.exec(`PRAGMA busy_timeout=2000; PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA cache_size=-512; CREATE TABLE IF NOT EXISTS ${table} (key TEXT PRIMARY KEY, value TEXT NOT NULL) WITHOUT ROWID`);
  const get = db.prepare(`SELECT value FROM ${table} WHERE key = ?`), set = db.prepare(`INSERT INTO ${table} (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`);
  const del = db.prepare(`DELETE FROM ${table} WHERE key = ?`), list = db.prepare(`SELECT key FROM ${table} WHERE key >= ? AND key < ? ORDER BY key`);
  return {
    get: k => { const r = get.get(k) as { value?: string } | undefined; return typeof r?.value === 'string' ? r.value : null; },
    write: changes => {
      db.exec('BEGIN');
      try { for (const [k, v] of changes) { if (v === null) del.run(k); else set.run(k, v); } db.exec('COMMIT'); } catch (e) { try { db.exec('ROLLBACK'); } catch { /* already ended */ } throw e; }
    },
    keys: prefix => (list.all(prefix, prefix + '￿') as { key: string }[]).map(r => r.key),
    close: () => { try { db.close(); } catch { /* already closed */ } },
  };
}
