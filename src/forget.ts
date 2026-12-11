/* One way to forget, for every store MindBot keeps. Three asks, each reaching every store that holds what it names:

     forgetSource(path)   one document:  file facts (store.ts) · what the scholar read (stages/scholar.ts) · what was
                                         learned across your files and how they connect (knowledge.ts, graph.ts) ·
                                         the research engine's facts, meanings and language evidence from it, with a
                                         tombstone so an older backup can't bring it back (v2.ts) · claims read in it
                                         and waiting for, or accepted by, the mentor desk (curriculum.ts)
     forgetFiles(paths)   "forget my files": each of those documents as above, then every file cache (file facts,
                                         scholar, knowledge, graph, word meanings learned from files) and the indexing
                                         record (restraint.ts)
     forgetEverything()   bot.forget(): all of the above, the research engine cleared, every key of the namespace
                                         (the old budget parts of memory.ts, the paged store, curriculum and study
                                         progress, the engine's snapshot), the session, IndexedDB, and everything
                                         modules hold in memory (space.ts letGo)

   Every step runs even when another fails, nothing here throws into the host, and each is idempotent: forgetting what
   is already gone changes nothing (apart from the engine's tombstone, which is kept once). What you told it about
   yourself is forgotten through the conversation ("forget my car", "forget what I told you about Sam": chat.ts and
   said.ts) or the Memory panel (memory.ts clearPart), all writing the paged store and the old part together. */
import type { MindBotV2 } from './developmental/v2';
import type { Kept } from './space';

/** What forgetting reaches that only the MindBot knows: its research engine (opened if needed, null when there is
 *  none to reach), where its curriculum is kept, and its indexing record. */
export interface Reach {
  engine?: () => Promise<MindBotV2 | null>;
  kept?: Pick<Kept, 'getItem' | 'setItem'>;
  indexing?: () => { forget(): void };
}
/** Which stores held something of what was forgotten. */
export interface Forgotten { files: boolean; scholar: boolean; knowledge: boolean; graph: boolean; engine: boolean; claims: number; failed: string[] }

const step = async <T>(name: string, failed: string[], work: () => T | Promise<T>, otherwise: T): Promise<T> => {
  try { return await work(); } catch { failed.push(name); return otherwise; }
};

/** Forgets one document from every store. Never throws. */
export async function forgetSource(path: string, reach: Reach = {}): Promise<Forgotten> {
  const failed: string[] = [];
  const out: Forgotten = { files: false, scholar: false, knowledge: false, graph: false, engine: false, claims: 0, failed };
  if (typeof path !== 'string' || !path || path.length > 4096) return out;
  out.files = await step('files', failed, async () => (await import('./store.ts')).forgetFile(path), false);
  out.scholar = await step('scholar', failed, async () => (await import('./stages/scholar.ts')).forgetDoc(path), false);
  out.knowledge = await step('knowledge', failed, async () => (await import('./knowledge.ts')).forgetKnowFrom(path), false);
  out.graph = await step('graph', failed, async () => (await import('./graph.ts')).forgetGraphFrom(path), false);
  const mind = reach.engine ? await step('engine', failed, reach.engine, null) : null;
  /* (a source id the engine can't hold is one it never held) */
  if (mind && path.length <= 128 && !path.startsWith('$')) out.engine = await step('engine', failed, async () => {
    const held = mind.holds(path);
    if (held || !mind.forgotten(path)) await mind.forget(path);
    return held;
  }, false);
  if (reach.kept) out.claims = await step('claims', failed, async () => (await import('./developmental/curriculum.ts')).forgetClaimsFrom(reach.kept!, path, mind ?? undefined), 0);
  return out;
}

/** "Forget my files": each document given forgotten everywhere, then every file cache and the indexing record.
 *  How many documents any store held something of. Never throws. */
export async function forgetFiles(paths: string[], reach: Reach = {}): Promise<number> {
  const failed: string[] = [];
  let held = 0;
  for (const p of [...new Set(paths)].slice(0, 4096)) {
    const f = await forgetSource(p, reach);
    if (f.files || f.scholar || f.knowledge || f.graph || f.engine || f.claims) held++;
  }
  await step('files', failed, async () => (await import('./store.ts')).forgetFiles(), undefined);
  await step('scholar', failed, async () => (await import('./stages/scholar.ts')).forgetDocs(), undefined);
  await step('knowledge', failed, async () => (await import('./knowledge.ts')).forgetKnow(), undefined);
  await step('graph', failed, async () => (await import('./graph.ts')).forgetGraph(), undefined);
  await step('vocab', failed, async () => (await import('./vocab.ts')).forgetVocab(), undefined);
  if (reach.indexing) await step('indexing', failed, () => reach.indexing!().forget(), undefined);
  return held;
}

/** Everything the namespace keeps, in storage and in memory. `before` runs first (the host's research refresh, the
 *  engine cleared), `after` last (a made engine opened again on the empty namespace). Never throws. */
export async function forgetEverything(o: { before?: (() => unknown)[]; after?: (() => unknown)[]; space: string; indexing?: () => { forget(): void } }): Promise<string[]> {
  const failed: string[] = [];
  const S = await import('./space.ts');
  for (const f of o.before ?? []) await step('before', failed, f, undefined);
  await step('local', failed, () => S.local.clear(), undefined);
  await step('session', failed, () => S.session.clear(), undefined);
  /* what modules hold in memory (file facts, the scholar's reading, ranking votes, word tables, the paged store's
     pages): let go after the keys, so a module that reads its key again finds nothing */
  await step('memory', failed, () => S.letGo(), undefined);
  for (const f of o.after ?? []) await step('after', failed, f, undefined);
  if (o.indexing) await step('indexing', failed, () => o.indexing!().forget(), undefined);
  await step('indexeddb', failed, () => { if (typeof indexedDB !== 'undefined') indexedDB.deleteDatabase(`${o.space}-ask`); }, undefined);
  return failed;
}

/** "Forget everything I told you about Sam": every fact you stated with Sam as who or what it is about, from the
 *  paged store and the old part together (said.ts forgetSaid), and the notes those facts were kept from. How many
 *  facts went. Never throws. */
export async function forgetAbout(what: string): Promise<number> {
  try {
    const w = what.trim().toLowerCase();
    if (!w || w.length > 80) return 0;
    const [Sd, M] = await Promise.all([import('./said.ts'), import('./memory.ts')]);
    const hits = Sd.saidFacts().filter(x => x.s.toLowerCase() === w || x.o.toLowerCase() === w);
    for (const x of hits) Sd.forgetSaid(x.id);
    /* a fact kept from a note ("remember my sister is Rima") goes with its note, or the note would say it again */
    const notes = new Set(hits.filter(x => x.id.startsWith('said-life:')).map(x => x.id.slice('said-life:'.length)));
    if (notes.size) M.store('life', M.read<{ q: string }>('life').filter(c => !notes.has(c.q)));
    return hits.length;
  } catch { return 0; }
}
