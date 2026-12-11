/* The desktop app's folder index: MindBot's own (src/folder-index.ts FolderIndex, its pages in IndexedDB), with one
   thing added for a chat: a question whose words are in no file ("and that one?", "what about it?") is answered from
   the files the question before it used, as the library did before, instead of from none. A misspelling needs no
   help here: the folder index corrects it against its own word list, over every file.
   MindBot puts its knowledge lifecycle on it (createMindBot({ folder }): FolderGate): a changed file has what was
   learned from its old version taken back, a forgotten file (or folder) is refused until relearn, and a removed file
   is taken back (bot.retract) unless the library forgets it anyway.
   Loaded with the engine (main.ts imports it when MindBot starts), so it is not counted before MindBot. */
import { FolderIndex, idbPages, type PageStore } from '../../src/folder-index';
import type { Doc } from '../../src/index';

/** How many files the last question used are kept by path for the next one (paths only, no text). */
const RECENT = 12;
/** The folder index's working set in memory: pages read most recently, about 2 MB. */
export const FOLDER_CACHE_BYTES = 2 * 1048576;
/** Writes kept in memory before they go to disk: about 512 KB (and every pass ends with a flush). */
export const FOLDER_FLUSH_BYTES = 512 * 1024;

export class DesktopFolder extends FolderIndex {
  private recent: string[] = [];

  constructor(pages: PageStore, o: { cacheBytes?: number; flushBytes?: number } = {}) {
    super(pages, { cacheBytes: o.cacheBytes ?? FOLDER_CACHE_BYTES, flushBytes: o.flushBytes ?? FOLDER_FLUSH_BYTES });
  }

  /** The files a question may be about (FolderIndex.around); when its words find none, the files used last. */
  override async around(question: string, o: { files?: number } = {}): Promise<{ docs: Doc[]; corpus: import('../../src/find').Corpus | null }> {
    const found = await super.around(question, o);
    if (found.docs.length) { this.recent = found.docs.slice(0, RECENT).map(d => d.path); return found; }
    if (!this.recent.length) return found;
    const docs = await this.docs(this.recent);
    this.recent = docs.map(d => d.path);
    return { docs, corpus: null };
  }

  /** Removes a file; MindBot takes back what it learned from it unless `retract` is false (a forget follows). */
  override async remove(path: string, o: { retract?: boolean } = {}): Promise<boolean> {
    this.recent = this.recent.filter(p => p !== path);
    return super.remove(path, o);
  }
}

/** The desktop app's folder index, kept in IndexedDB (its own database, beside the library's list). */
export function desktopFolder(name = 'mindbot-desktop-folder'): DesktopFolder {
  return new DesktopFolder(idbPages(name));
}
