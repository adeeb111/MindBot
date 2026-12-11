/* The research engine's facts kept in the one fact table (../fact-table.ts) instead of its snapshot. A LocalStore
   around the engine's own store (space-store.ts, sqlite-store.ts, browser-store.ts, or the app's):
     load   the snapshot from the store it wraps, with its facts read from the table (engine 'v2', in the order they
            were learned), and the basic engine's file facts (engine 'v1') added as a view: ids that start "v1-"
     save   the snapshot without facts to the store it wraps, then the engine's own facts to the table, only the
            sources that changed; the view of file facts is never written back
   So a fact is kept once, in the table, and both engines read it: the basic engine without starting this one.
   One-time move: a snapshot that still holds facts (kept before the table) has them written to the table the first
   time it is loaded, and the marker facts.v2.moved says so; the next save leaves them out of the snapshot. Running it
   again changes nothing. After the move the snapshot's own facts are not read (an older release's write is left).
   Archived revisions (restoreRevision) stay in the snapshot: they are not facts the engine holds now. */
import type { Kept } from '../space.ts';
import type { LocalStore, Snapshot, Fact } from './v2.ts';
import { FactTable, V1_VIEW, V2_MOVED, v1AsV2 } from '../fact-table.ts';

/** File facts the engine sees at most (its snapshot holds at most 8,192 facts; the rest stays for its own). */
export const V1_VIEW_MAX = 2048;
const ENGINE_MAX = 8192 - 512;

export class FactTableStore implements LocalStore {
  private readonly inner: LocalStore;
  private readonly kept: Kept;
  readonly table: FactTable;
  private readonly fileFacts: boolean;
  constructor(inner: LocalStore, kept: Kept, o: { fileFacts?: boolean } = {}) {
    this.inner = inner;
    this.kept = kept;
    this.table = new FactTable(kept);
    this.fileFacts = o.fileFacts !== false;
  }
  /** Whether the snapshot's facts were moved into the table already. */
  moved(): boolean { return this.kept.getItem(V2_MOVED) !== null; }
  /** Moves facts kept the old way into the table, once (an engine the app made, opened before it was given the
   *  table, or a snapshot from before the table). Whether this call moved them. */
  adopt(facts: readonly Fact[]): boolean {
    if (this.moved()) return false;
    const own = facts.filter(f => !f.id.startsWith(V1_VIEW));
    if (own.length) this.table.setV2(own);
    this.kept.setItem(V2_MOVED, JSON.stringify({ v: 1, at: Date.now(), moved: own.length }));
    return true;
  }
  async load(): Promise<Snapshot | null> {
    const s = await this.inner.load();
    if (s?.facts?.length) this.adopt(s.facts);
    else if (!this.moved()) this.kept.setItem(V2_MOVED, JSON.stringify({ v: 1, at: Date.now(), moved: 0 }));
    const own = this.table.v2Facts();
    const view: Fact[] = [];
    if (this.fileFacts) {
      const room = Math.min(V1_VIEW_MAX, ENGINE_MAX - own.length);
      this.table.scan('v1', r => { if (view.length >= room) return false; const f = v1AsV2(r); if (f) view.push(f); return true; });
    }
    if (!s && !own.length && !view.length) return null;
    return { ...(s ?? { version: 1, lessons: [] }), facts: [...own, ...view] } as Snapshot;
  }
  async save(next: Snapshot): Promise<void> {
    await this.inner.save({ ...next, facts: [] });
    this.table.setV2(next.facts.filter(f => !f.id.startsWith(V1_VIEW)));
  }
}
