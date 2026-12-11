/* MindBot's own part of the window's memory, as honestly as the window can tell it.
   The window's whole script heap is not MindBot's: the chat screen, the page and the WebView's own share are in it
   too. So, best first:
   1. engine: MindBot's own estimate of what it holds (bot.memory(), where the engine offers it), plus the library's
      index and the text it has in memory.
   2. growth: how much the script heap grew since before MindBot was loaded (a baseline taken at start). Garbage
      collection moves this by a few MB either way.
   3. library: only what the library holds, when the window reports no heap at all.
   Shown as "about N MB", whole MB only: none of these is exact. */

export type MemoryHow = 'engine' | 'growth' | 'library';
export interface MemoryReading { mb: number; how: MemoryHow }
export interface MemoryInput {
  /** bot.memory() where the engine has it: its own estimate, in MB. */
  engine?: { estimateMB?: number } | null;
  /** The script heap now and before MindBot loaded, in bytes, where the window reports them. */
  heapNow?: number;
  heapBefore?: number;
  /** The library's own estimate of what it holds in memory, in bytes. */
  libraryBytes: number;
}

const MB = 1048576;

export function mindbotMemory(i: MemoryInput): MemoryReading {
  const own = i.engine?.estimateMB;
  if (typeof own === 'number' && Number.isFinite(own) && own >= 0) return { mb: own + i.libraryBytes / MB, how: 'engine' };
  if (typeof i.heapNow === 'number' && typeof i.heapBefore === 'number' && i.heapNow > 0 && i.heapBefore > 0) {
    /* the heap can shrink below the baseline after a collection; the library's own share is a floor */
    return { mb: Math.max(i.heapNow - i.heapBefore, i.libraryBytes) / MB, how: 'growth' };
  }
  return { mb: i.libraryBytes / MB, how: 'library' };
}

/** "about 12 MB", "under 1 MB". */
export function memoryText(r: MemoryReading) {
  return r.mb < 1 ? 'under 1 MB' : `about ${Math.round(r.mb)} MB`;
}

/** What the small ? next to the figure says about how it was measured. */
export function memoryHelp(r: MemoryReading) {
  return r.how === 'engine' ? "MindBot's own estimate of what it holds, with the text it has read into memory. The window around it is the app shell and is not counted."
    : r.how === 'growth' ? 'How much this window\'s script memory grew since before MindBot loaded. It moves by a few MB as memory is cleaned up. The window itself is not counted.'
    : 'Only the text MindBot has read into memory: this window does not report its own memory use.';
}

/** The script heap now, in bytes, where the window reports it (WebView2 and other Chromium windows do). */
export function heapNow(): number | undefined {
  const used = (globalThis.performance as unknown as { memory?: { usedJSHeapSize?: number } } | undefined)?.memory?.usedJSHeapSize;
  return typeof used === 'number' && used > 0 ? used : undefined;
}
