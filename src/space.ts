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

interface Kept { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void; keys(): string[]; clear(): void }
const wrap = (store: () => Storage): Kept => ({
  getItem: k => store().getItem(`${ns}.${k}`),
  setItem: (k, v) => store().setItem(`${ns}.${k}`, v),
  removeItem: k => store().removeItem(`${ns}.${k}`),
  keys: () => Object.keys(store()).filter(x => x.startsWith(`${ns}.`)).map(x => x.slice(ns.length + 1)),
  /** everything this namespace keeps, and nothing else */
  clear: () => { for (const k of Object.keys(store())) if (k.startsWith(`${ns}.`)) store().removeItem(k); },
});
/** Kept until forgotten (the browser's localStorage, under this namespace). */
export const local = wrap(() => localStorage);
/** Kept for this conversation only (sessionStorage, under this namespace). */
export const session = wrap(() => sessionStorage);
