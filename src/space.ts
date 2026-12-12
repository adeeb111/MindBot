/* Where MindBot keeps things: every key it stores in the browser is under one namespace, so two MindBots (or two apps)
   on one page never read or write each other's memory. PDFBrick uses the namespace "pdfbrick", which keeps the keys its
   Ask always used ("pdfbrick.ask.thread"…); MindBot's own page uses "mindbot". createMindBot (index.ts) sets it. */
let ns = 'mindbot';
const resets: (() => void)[] = [];
/** A module that holds things in memory between turns registers how to let them go when the namespace changes. */
export const onSpace = (reset: () => void) => { resets.push(reset); };
export const setSpace = (name: string) => {
  const next = name.replace(/[^\w.-]/g, '') || 'mindbot';
  if (next === ns) return;
  ns = next;
  for (const r of resets) r();
};
export const space = () => ns;
/** Lets go of everything modules hold in memory for the namespace, as a change of namespace does (forget.ts, after
 *  what the namespace kept was cleared). Each reset runs even when another fails. */
export const letGo = () => { for (const r of resets) { try { r(); } catch { /* the rest still go */ } } };

interface Kept { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void; keys(): string[]; clear(): void }
/** Where an app keeps what MindBot keeps until forgotten, instead of the browser's localStorage: for a Node host, a
 *  file on disk (src/node.ts sqliteStorage), so long-term memory does not sit in RAM. `keys(prefix)` lists the keys
 *  that start with prefix. */
export interface KeptStore { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void; keys(prefix: string): string[] }
type Backing = Storage | KeptStore;
const keysOf = (b: Backing, prefix: string) => typeof (b as KeptStore).keys === 'function' ? (b as KeptStore).keys(prefix) : Object.keys(b).filter(x => x.startsWith(prefix));
/* the store the current MindBot was given (createMindBot({ store })), or none for localStorage */
let given: KeptStore | undefined;
/** Sets the store the current MindBot keeps things in (index.ts, at the start of each of its turns). */
/*  Another store under the same namespace name is another MindBot's memory: what modules hold for the one before is
    let go, as a change of namespace does. */
export const setStore = (store: KeptStore | undefined) => { if (store === given) return; given = store; for (const r of resets) { try { r(); } catch { /* the rest still go */ } } };
/* Reading never throws: where there is no storage (Node without a store, a browser that blocks it), nothing is kept,
   so every reader sees "nothing" rather than failing the turn (13 readers in src/ had no try of their own). Writing still
   throws, so a full store is noticed (memory.ts store() says so). */
/* A read that failed is not the same as nothing kept: it is noted, so a reply of "you haven't told me" can say instead
   that memory could not be read (chat.ts checked()). Cleared at the start of each turn. */
let failed = false;
export const readFailed = () => failed;
export const clearReadFailed = () => { failed = false; };
const wrap = (store: () => Backing, at: () => string = () => ns): Kept => ({
  getItem: k => { try { return store().getItem(`${at()}.${k}`); } catch { failed = true; return null; } },
  setItem: (k, v) => store().setItem(`${at()}.${k}`, v),
  removeItem: k => store().removeItem(`${at()}.${k}`),
  keys: () => { try { return keysOf(store(), `${at()}.`).map(x => x.slice(at().length + 1)); } catch { failed = true; return []; } },
  /** everything this namespace keeps, and nothing else */
  clear: () => { const b = store(); for (const k of keysOf(b, `${at()}.`)) b.removeItem(k); },
});
/** Kept until forgotten (the store the app gave, or the browser's localStorage, under this namespace). */
export const local = wrap(() => given ?? localStorage);
/** Kept for this conversation only (sessionStorage, under this namespace). */
export const session = wrap(() => sessionStorage);
/** Kept until forgotten, always under one named namespace, whichever namespace is current. For work that runs
 *  between turns (indexing in the background), when another MindBot may have set its own namespace meanwhile.
 *  `store`: that MindBot's own store, when its app gave one. */
export const localIn = (name: string, store?: KeptStore): Kept => { const fixed = name.replace(/[^\w.-]/g, '') || 'mindbot'; return wrap(() => store ?? localStorage, () => fixed); };
export type { Kept };
