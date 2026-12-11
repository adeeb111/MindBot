/* The knowledge lifecycle: one ledger of every source MindBot learned from, kept under its namespace. It is the store
   of record for a source's state, read by the old path (file facts, scholar, the caches built from files, word
   meanings) and by the research engine (v2.ts reads its tombstones through it, useLedger):

     live        learned; its content hash, so a changed document is noticed and what was learned from the old version
                 is taken back before the new one is learned (index.ts admit)
     forgotten   a tombstone (path and the hash it had). The host offering it again does not bring it back. Only an
                 explicit bot.relearn(path or folder) does, or, when the app turned on `relearnChanged`, a changed
                 content (a new hash). The same content offered again is always refused.
     pending     the stores a forget has not yet reached (a failed delete). The tombstone is written first, so a source
                 with pending deletions is refused while each turn (and start-up) retries them (forget.ts).

   A folder can be tombstoned too (bot.forgetFolder): a file under it, known or new, is refused until relearn(folder).
   How much of a document was read, when a cap cut it ("read the first N of M"), is kept here as well (bot.sources()).
   bot.forget() (forget everything) clears the namespace, the ledger with it. Never throws into the host. */

import { space } from './space.ts';

export type SourceState = 'live' | 'forgotten';
export interface SourceStatus {
  path: string;
  state: SourceState;
  /** the content hash it was learned (or forgotten) at */
  hash?: string;
  /** when a cap cut it: how much was read, of how much, in characters (or bytes for a file too big to open) */
  read?: { n: number; m: number; unit: 'characters' | 'bytes' };
  /** stores a forget has not yet reached; retried each turn */
  pending?: string[];
  at: number;
}
/** What admitting a document found: new, unchanged, changed (what was learned from the old version must go), or
 *  refused (forgotten, under a forgotten folder, or a forget still under way). */
export type Admit = 'new' | 'same' | 'changed' | 'refused';

/** Where the ledger is kept, under the namespace (ledger.ts, loaded when first needed). */
export const LEDGER_KEY = 'life.sources';

/** A document's content hash: two FNV-1a passes over its text, 16 hex digits. Cheap, and changes with any edit. */
export function hashText(units: readonly { text: string }[] | string): string {
  let a = 0x811c9dc5, b = 0x01000193 ^ 0x5bd1e995;
  const each = (t: string) => {
    for (let i = 0; i < t.length; i++) {
      const c = t.charCodeAt(i);
      a = Math.imul(a ^ c, 0x01000193);
      b = Math.imul(b ^ c, 0x01000193) ^ (b >>> 15);
    }
    a = Math.imul(a ^ 10, 0x01000193);
  };
  if (typeof units === 'string') each(units); else for (const u of units) each(String(u?.text ?? ''));
  return (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0');
}

/** Whether a path is the folder or under it ('/' or '\' after it). */
export function under(path: string, folder: string): boolean {
  if (!folder) return false;
  if (path === folder) return true;
  if (/[\\/]$/.test(folder)) return path.startsWith(folder);
  return path.startsWith(folder + '/') || path.startsWith(folder + '\\');
}

/* cuts noted by the stages that read documents (scholar), taken into the ledger after the turn (index.ts), each under
   the namespace it was noted in, so one MindBot never takes another's (two may read the same path) */
const cuts = new Map<string, [number, number]>();
/** A stage read only part of a document (a size, time or memory cap): `n` of `m` characters. */
export function noteCut(path: string, n: number, m: number) { if (path && m > n) { cuts.set(`${space()}\u0000${path}`, [n, m]); if (cuts.size > 512) cuts.delete(cuts.keys().next().value!); } }
/** The cuts noted since the last call in a namespace (the current one unless named), and forgets them. */
export function takeCuts(name = space()): [string, number, number][] {
  const out: [string, number, number][] = [], at = `${name}\u0000`;
  for (const [k, [n, m]] of cuts) if (k.startsWith(at)) { out.push([k.slice(at.length), n, m]); cuts.delete(k); }
  return out;
}

/** "I read only the first 262,144 of 400,000 characters of big.txt." for a cut source, or ''. */
export function cutLine(s: SourceStatus | undefined, name: string): string {
  if (!s?.read) return '';
  const f = (x: number) => x.toLocaleString('en-US');
  return s.read.n === 0
    ? `I didn't read ${name}: at ${f(s.read.m)} ${s.read.unit} it is over the size limit.`
    : `I read only the first ${f(s.read.n)} of ${f(s.read.m)} ${s.read.unit} of ${name}, so the rest was not used.`;
}
