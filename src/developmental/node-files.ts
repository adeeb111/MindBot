/* Lists and reads the folders a person granted, for the indexer (restraint.ts), without ever making a cloud sync
   client download a file. Node only.
   - Listing uses lstat only. lstat reads a file's metadata and never its data, and it does not follow links.
   - A file with size above 0 but no blocks on disk has its data somewhere else (a cloud-only placeholder from OneDrive,
     iCloud, Dropbox and the like, or a sparse file). It is not read. On Windows, Node takes blocks from the file's
     allocation size, which is 0 for a cloud-only file. Very small files kept inside the NTFS file table can also show
     0 blocks: they are skipped too, unless the host's isLocal says they are local. When unsure, skip.
   - Names like ".report.pdf.icloud" are iCloud placeholders and are skipped by name.
   - Links are never followed, so nothing outside a granted folder is reached.
   - Before a read, the file is checked again the same way; a file that changed into a placeholder is not opened. */
import { constants } from "node:fs";
import { lstat, open, opendir, realpath } from "node:fs/promises";
import { basename, dirname, join, relative, isAbsolute } from "node:path";
import { isPlaceholderName, type IndexEntry, type IndexJob, type IndexContent } from "./restraint.ts";

type StatLike = { size: number; blocks?: number; isFile(): boolean; isSymbolicLink(): boolean };

/** true: the data is on this device; false: it is not; undefined: no way to tell (treated as not local). */
export function statIsLocal(s: StatLike): boolean | undefined {
  if (s.isSymbolicLink()) return false;
  if (!s.isFile()) return false;
  if (s.size === 0) return true;
  if (typeof s.blocks !== "number" || !Number.isFinite(s.blocks)) return undefined;
  return s.blocks > 0;
}

export type WalkOptions = {
  maxEntries?: number;
  maxDepth?: number;
  /** The host's own check, when it has one (for example a native look at Windows file attributes). */
  isLocal?: (path: string) => boolean | undefined;
  /** Yields to the app every this many entries. */
  yieldEvery?: number;
  /** For tests: the stat to use. */
  stat?: (path: string) => Promise<StatLike>;
};

const tick = () => new Promise<void>(resolve => setTimeout(resolve, 0));

/** Every file under the granted folders, as index entries. Opens directories to list them; never opens a file. */
export async function* walkGranted(roots: readonly string[], options: WalkOptions = {}): AsyncGenerator<IndexEntry> {
  const max = options.maxEntries ?? 20000, depthMax = options.maxDepth ?? 16, every = options.yieldEvery ?? 200;
  const stat = options.stat ?? ((p: string) => lstat(p));
  let n = 0;
  const seen = new Set<string>();
  for (const root of roots) {
    let top: string;
    try { top = await realpath(root); } catch { continue; }
    /* a folder granted twice (or under two names) is listed once */
    if (seen.has(top)) continue;
    seen.add(top);
    const stack: [string, number][] = [[top, 0]];
    while (stack.length) {
      const [dir, depth] = stack.pop()!;
      let names: string[] = [];
      try {
        const handle = await opendir(dir);
        for await (const d of handle) { names.push(d.name); if (names.length > max) break; }
      } catch { continue; }
      names = names.sort();
      const subdirs: string[] = [];
      for (const name of names) {
        if (n >= max) return;
        const path = join(dir, name);
        if (++n % every === 0) await tick();
        let s: StatLike;
        try { s = await stat(path); } catch { continue; }
        if (s.isSymbolicLink()) { yield { path, local: false, why: "symlink" }; continue; }
        if (!s.isFile()) {
          if (isPlaceholderName(name)) continue;
          if ((s as { isDirectory?: () => boolean }).isDirectory?.() && depth < depthMax) subdirs.push(path);
          continue;
        }
        if (isPlaceholderName(name)) { yield { path, size: s.size, local: false, why: "placeholder" }; continue; }
        const local = statIsLocal(s);
        yield { path, size: s.size, local: local === true, ...(local === true ? {} : { why: local === false ? "not-local" as const : "unsure" as const }) };
      }
      for (let i = subdirs.length - 1; i >= 0; i--) stack.push([subdirs[i], depth + 1]);
    }
  }
}

/** Reads one listed file, after checking again that it is a plain local file inside a granted folder. */
export async function readLocal(path: string, o: { roots: readonly string[]; maxBytes: number; isLocal?: (path: string) => boolean | undefined; stat?: (path: string) => Promise<StatLike> }): Promise<Uint8Array> {
  if (isPlaceholderName(path)) throw new Error("cloud placeholder");
  /* inside a granted folder by where its folder really is: a folder swapped for a link since the listing (a link to
     somewhere else) is caught here, since lstat below looks only at the last part of the path */
  let real: string;
  try { real = join(await realpath(dirname(path)), basename(path)); } catch { throw new Error("outside the granted folders"); }
  const inside = await Promise.all(o.roots.map(async r => {
    try { const top = await realpath(r), rel = relative(top, real); return rel !== "" && !rel.startsWith("..") && !isAbsolute(rel); } catch { return false; }
  }));
  if (!inside.some(Boolean)) throw new Error("outside the granted folders");
  const s = await (o.stat ?? ((p: string) => lstat(p)))(path);
  if (s.isSymbolicLink() || !s.isFile()) throw new Error("not a plain file");
  let said: boolean | undefined;
  try { said = o.isLocal?.(path); } catch { said = false; }
  if (said === false || (said !== true && statIsLocal(s) !== true)) throw new Error("not on this device");
  if (s.size > o.maxBytes) throw new Error("too big");
  /* never more than was checked: a file that grew since (or was swapped for a link) is not read whole into memory */
  const handle = await open(real, typeof constants.O_NOFOLLOW === "number" ? constants.O_RDONLY | constants.O_NOFOLLOW : "r");
  try {
    const buf = new Uint8Array(Math.min(s.size, o.maxBytes) + 1);
    let n = 0;
    for (;;) {
      const { bytesRead } = await handle.read(buf, n, buf.length - n, n);
      if (bytesRead === 0) break;
      n += bytesRead;
      if (n === buf.length) break;
    }
    if (n > s.size) throw new Error(n > o.maxBytes ? "too big" : "changed while being read");
    return buf.subarray(0, n);
  } finally { await handle.close(); }
}

/** An index job over granted folders: list with walkGranted, read with readLocal, give each file to take. */
export function nodeIndexJob(roots: readonly string[], take: (entry: IndexEntry, content: IndexContent) => void | Promise<void>,
  options: WalkOptions & { maxFileBytes?: number } = {}): IndexJob {
  const maxBytes = options.maxFileBytes ?? 8 * 1048576;
  return {
    list: () => walkGranted(roots, options),
    read: entry => readLocal(entry.path, { roots, maxBytes, isLocal: options.isLocal, stat: options.stat }),
    take,
  };
}
