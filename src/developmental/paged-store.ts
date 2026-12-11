/* One store for everything you told MindBot, in pages, in the bot's namespace (space.ts), so it can hold far more
   than a snapshot kept whole in memory (v2.ts) while what stays in memory is small:
     <space>.mem.v2.index            which pages exist and how many items each holds (keys only, never the items)
     <space>.mem.v2.page.said.417    up to a few hundred Items (contracts.ts), all about one subject and relation head
     <space>.mem.v2.migrated         the migration marker (migrate.ts)
   A page is found from what is asked ("you" · "car" -> one page), so a question reads one page whatever the size.
   Only a few pages are kept in memory at once (the most recently used); a scan reads one page at a time and keeps
   nothing. Writes mark the index dirty first and clean after, so a write cut off halfway is found and the index
   rebuilt from the pages on the next open: nothing half-written is ever read as the truth. */
import { local, onSpace } from '../space.ts';
import type { Item } from '../contracts.ts';

export type Kind = 'said' | 'answers' | 'life' | 'glossary' | 'pins';
/** How many pages each kind spreads over (said is the one that grows; the others stay small). */
export const PAGES: Record<Kind, number> = { said: 1024, answers: 16, life: 16, glossary: 16, pins: 16 };
/** Pages kept in memory at once. */
export const RESIDENT_PAGES = 8;
const P = 'mem.v2';
const INDEX = `${P}.index`, PAGE = `${P}.page.`;
interface Index { v: 1; dirty?: boolean; pages: Record<string, number> }

let index: Index | null = null;
const hot = new Map<string, Item[]>();
/* how many times each kind changed or was let go: a module that keeps a view of a kind (said.ts) builds it again
   when this moves */
const epochs: Record<string, number> = {};
let resets = 0;
const reset = () => { index = null; hot.clear(); resets++; };
onSpace(reset);
/** Moves whenever items of the kind changed, or everything was let go (a new namespace, a forget). */
export const epoch = (kind: Kind) => `${resets}.${epochs[kind] ?? 0}`;

const fnv = (s: string) => { let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h; };
/** The first word of a relation: "car" and "car colour" share a page, so "forget my car" finds both. */
export const relHead = (rel: string) => rel.toLowerCase().trim().split(/\s+/)[0] ?? '';
/** The page an item is kept in: by kind, then its subject and the head of its relation. */
export const pageOf = (kind: Kind, s: string, rel: string) => `${kind}.${fnv(`${s.toLowerCase().trim()}\u0000${relHead(rel)}`) % PAGES[kind]}`;

function rebuild(): Index {
  const next: Index = { v: 1, pages: {} };
  for (const k of local.keys()) {
    if (!k.startsWith(PAGE)) continue;
    const l = parse(local.getItem(k));
    if (l.length) next.pages[k.slice(PAGE.length)] = l.length; else local.removeItem(k);
  }
  local.setItem(INDEX, JSON.stringify(next));
  return next;
}
function parse(raw: string | null): Item[] { try { const v = JSON.parse(raw ?? '[]'); return Array.isArray(v) ? v : []; } catch { return []; } }
function idx(): Index {
  /* everything in the namespace was cleared under us (MindBot.forget, local.clear): nothing held is true any more */
  if (index && Object.keys(index.pages).length && local.getItem(INDEX) === null) reset();
  if (index) return index;
  let got: Index | null = null;
  try { got = JSON.parse(local.getItem(INDEX) ?? 'null') as Index | null; } catch { got = null; }
  /* none yet, unreadable, or a write was cut off: worked out again from the pages themselves */
  index = !got || got.v !== 1 || got.dirty || typeof got.pages !== 'object' ? (local.keys().some(k => k.startsWith(PAGE)) || got ? rebuild() : { v: 1, pages: {} }) : got;
  return index;
}
function page(key: string): Item[] {
  const ix = idx();
  const h = hot.get(key);
  if (h) { hot.delete(key); hot.set(key, h); return h; }
  if (!ix.pages[key]) return [];
  const l = parse(local.getItem(PAGE + key));
  hot.set(key, l);
  while (hot.size > RESIDENT_PAGES) hot.delete(hot.keys().next().value as string);
  return l;
}

/** Writes several pages as one change: index marked dirty, pages written, index clean again. */
function write(changed: Map<string, Item[]>) {
  if (!changed.size) return;
  const ix = idx();
  ix.dirty = true; local.setItem(INDEX, JSON.stringify(ix));
  for (const [k, l] of changed) {
    const kind = k.slice(0, k.indexOf('.'));
    epochs[kind] = (epochs[kind] ?? 0) + 1;
    if (l.length) { local.setItem(PAGE + k, JSON.stringify(l)); ix.pages[k] = l.length; hot.delete(k); hot.set(k, l); }
    else { local.removeItem(PAGE + k); delete ix.pages[k]; hot.delete(k); }
  }
  while (hot.size > RESIDENT_PAGES) hot.delete(hot.keys().next().value as string);
  delete ix.dirty; local.setItem(INDEX, JSON.stringify(ix));
}

/** Whether an item with this id is kept (one page read). */
export const has = (kind: Kind, it: Pick<Item, 's' | 'rel' | 'id'>) => page(pageOf(kind, it.s, it.rel)).some(x => x.id === it.id);
/** The items of one subject and relation head (one page read). */
export function find(kind: Kind, s: string, rel: string): Item[] {
  const h = relHead(rel), sl = s.toLowerCase();
  return page(pageOf(kind, s, rel)).filter(x => x.s.toLowerCase() === sl && relHead(x.rel) === h);
}
/** Adds or replaces items by id. `drop`: items of the same page to take away at the same time (a newer fact
 *  replacing an older one is one change, never two). */
export function put(kind: Kind, items: Item[], drop?: (x: Item) => boolean) {
  const changed = new Map<string, Item[]>();
  for (const it of items) {
    const k = pageOf(kind, it.s, it.rel);
    const l = changed.get(k) ?? page(k).filter(x => !drop?.(x));
    const at = l.findIndex(x => x.id === it.id);
    if (at >= 0) l[at] = it; else l.push(it);
    changed.set(k, l);
  }
  write(changed);
}
/** Takes away the items that match, in the page of a subject and relation, or (no `where`) in every page of a kind.
 *  How many went. */
export function remove(kind: Kind, match: (x: Item) => boolean, where?: { s: string; rel: string }): number {
  const keys = where ? [pageOf(kind, where.s, where.rel)] : pagesOf(kind);
  const changed = new Map<string, Item[]>();
  let n = 0;
  for (const k of keys) { const l = page(k), left = l.filter(x => !match(x)); if (left.length !== l.length) { n += l.length - left.length; changed.set(k, left); } }
  write(changed);
  return n;
}
/** Every page of a kind. */
export const pagesOf = (kind: Kind) => Object.keys(idx().pages).filter(k => k.startsWith(`${kind}.`));
/** Every item of a kind, one page at a time; nothing read here stays in memory. `fn` returning false stops. */
export function scan(kind: Kind, fn: (x: Item) => boolean | void) {
  idx();
  for (const k of pagesOf(kind)) {
    const l = hot.get(k) ?? parse(local.getItem(PAGE + k));
    for (const x of l) if (fn(x) === false) return;
  }
}
export const count = (kind?: Kind) => Object.entries(idx().pages).reduce((n, [k, c]) => n + (!kind || k.startsWith(`${kind}.`) ? c : 0), 0);
export const byId = (kind: Kind, id: string): Item | undefined => { let got: Item | undefined; scan(kind, x => { if (x.id !== id) return true; got = x; return false; }); return got; };
/** What this store holds in memory now, in bytes as kept (two a character): the index and the pages in use. */
export function residentBytes(): number {
  let n = index ? JSON.stringify(index).length : 0;
  for (const l of hot.values()) n += JSON.stringify(l).length;
  return n * 2;
}
/** Lets go of the pages held in memory (the index too); they are read again when needed. */
export function release() { reset(); }
/** Takes away everything this store keeps in the namespace (the marker too). */
export function clearAll() {
  for (const k of local.keys()) if (k.startsWith(`${P}.`)) local.removeItem(k);
  release();
}
