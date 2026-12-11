/* A V2 mind's memory kept the way the rest of MindBot keeps things: in the browser's localStorage, through space.ts,
   under a MindBot's namespace ("pdfbrick.research.v2"…). It is the default store of createMindBot's research option
   (index.ts) when no engine is given. One writer per key: each save checks that nobody else saved since this store
   last loaded or saved (the generation), as BrowserStore does with IndexedDB. Nothing is migrated from other stores
   and nothing is written twice.
     const mind = new MindBotV2(new SpaceStore({ space: 'myapp' }));  await mind.open();
   Without `space` the store follows the current namespace; when that changes (space.ts onSpace) the store forgets the
   generation it read, so it must load again before it may save, and never writes one namespace's memory into
   another's. */
import { local, localIn, onSpace, type Kept, type KeptStore } from "../space.ts";
import type { LocalStore, Snapshot } from "./v2.ts";

/** localStorage holds a few megabytes for the whole page; a snapshot may use this much of it. */
export const SPACE_STORE_BYTES = 2 * 1024 * 1024;
type Kept1 = { generation: number; snapshot: Snapshot };

const followers = new Set<SpaceStore>();
onSpace(() => { for (const s of followers) s.forgetGeneration(); });

export class SpaceStore implements LocalStore {
  private generation: number | undefined;
  private readonly kept: Kept;
  private readonly key: string;

  constructor(o: { space?: string; key?: string; store?: KeptStore } = {}) {
    this.key = o.key ?? "research.v2";
    if (!/^[a-z0-9][a-z0-9._-]{0,63}$/i.test(this.key)) throw new Error("Invalid memory key");
    this.kept = o.space === undefined ? local : localIn(o.space, o.store);
    if (o.space === undefined) followers.add(this);
  }

  /** Called when the namespace changes: a save must load again first. */
  forgetGeneration(): void { this.generation = undefined; }

  private read(): Kept1 | null {
    const raw = this.kept.getItem(this.key);
    if (raw === null) return null;
    const record = JSON.parse(raw) as Kept1;
    if (!record || !Number.isSafeInteger(record.generation) || record.generation < 1 || !record.snapshot) throw new Error("Invalid research memory record");
    return record;
  }

  async load(): Promise<Snapshot | null> {
    const record = this.read();
    this.generation = record?.generation ?? 0;
    return record?.snapshot ?? null;
  }

  async save(snapshot: Snapshot): Promise<void> {
    const expected = this.generation;
    if (expected === undefined || expected >= Number.MAX_SAFE_INTEGER) throw new Error("Load the memory before saving it");
    if ((this.read()?.generation ?? 0) !== expected) throw new Error("Stale research writer. Reopen the instance.");
    const text = JSON.stringify({ generation: expected + 1, snapshot } satisfies Kept1);
    if (text.length * 2 > SPACE_STORE_BYTES) throw new Error("Memory byte budget");
    this.kept.setItem(this.key, text);
    this.generation = expected + 1;
  }

  /** Stops following the namespace (when the mind using it is let go). */
  close(): void { followers.delete(this); }
}
