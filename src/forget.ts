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

   forgetSource and forgetFolder are journalled (lifecycle.ts): the tombstone and the stores still to reach are written
   to the ledger of sources first, each store is ticked off when reached, and finishForgets retries what a failure
   left (index.ts, at start-up and before each turn), so a forgotten source never comes back.
   Every step runs even when another fails, nothing here throws into the host, and each is idempotent: forgetting what
   is already gone changes nothing (apart from the engine's tombstone, which is kept once). What you told it about
   yourself is forgotten through the conversation ("forget my car", "forget what I told you about Sam": chat.ts and
   said.ts) or the Memory panel (memory.ts clearPart), all writing the paged store and the old part together. */
import type { MindBotV2 } from './developmental/v2';
import type { Kept } from './space';
import type { Ledger } from './ledger';

/** What forgetting reaches that only the MindBot knows: its research engine (opened if needed, null when there is
 *  none to reach; it throws when there is one it could not open, so the forget stays pending), where its curriculum
 *  is kept, its indexing record, its ledger of sources (lifecycle.ts: the tombstone and the journal of what each
 *  forget still has to reach) and the documents waiting for a study pass. */
export interface Reach {
  engine?: () => Promise<MindBotV2 | null>;
  kept?: Pick<Kept, 'getItem' | 'setItem'>;
  indexing?: () => { forget(): void };
  ledger?: Ledger;
  queued?: { drop(match: (path: string) => boolean): number };
  /** the folder index on disk the MindBot was given (folder-index.ts): a forgotten file leaves it */
  folder?: { remove(path: string, o?: { retract?: boolean }): Promise<boolean>; list(): Promise<string[]> };
}
/** Which stores held something of what was forgotten. */
export interface Forgotten { files: boolean; scholar: boolean; knowledge: boolean; graph: boolean; engine: boolean; claims: number; failed: string[]; vocab?: boolean; /** rows of the one fact table (fact-table.ts), from either engine */ facts?: boolean; /** the folder index on disk */ folder?: boolean }

/* where the fact table is: the MindBot's own namespace when the forget was given it, otherwise the current one */
const factKept = async (reach: Reach): Promise<Kept> => {
  const k = reach.kept as Partial<Kept> | undefined;
  return k && typeof k.keys === 'function' && typeof k.removeItem === 'function' ? k as Kept : (await import('./space.ts')).local;
};

/** Every store a forget reaches, in order: the journal (lifecycle.ts) keeps those not yet reached. */
/* 'facts' comes after 'engine': an engine that is open forgets first (and saves), then every row of the source left in
   the one fact table goes, from both engines, whether or not the engine could be opened */
/* 'folder' first: a forgotten file leaves the folder index before anything else could read it there again (only when
   the MindBot has one) */
export const STORES = ['folder', 'files', 'scholar', 'knowledge', 'graph', 'vocab', 'engine', 'facts', 'claims'] as const;
type Store = typeof STORES[number];

const step = async <T>(name: string, failed: string[], work: () => T | Promise<T>, otherwise: T): Promise<T> => {
  try { return await work(); } catch { failed.push(name); return otherwise; }
};

/* One store's part of forgetting (or retracting, without a tombstone) one source. Throws when it failed. */
async function reachStore(store: Store, path: string, reach: Reach, mind: () => Promise<MindBotV2 | null>, tombstone: boolean): Promise<boolean | number> {
  switch (store) {
    /* (a retraction leaves it: the folder index holds the new version) */
    case 'folder': return tombstone && reach.folder ? reach.folder.remove(path, { retract: false }) : false;
    case 'files': return (await import('./store.ts')).forgetFile(path);
    case 'scholar': {
      const S = await import('./stages/scholar.ts');
      const a = S.forgetDoc(path), b = reach.kept ? (await import('./stages/scholar-learned.ts')).forgetLearned(reach.kept, path) : false, c = (reach.queued?.drop(p => p === path) ?? 0) > 0;
      return a || b || c;
    }
    case 'knowledge': return (await import('./knowledge.ts')).forgetKnowFrom(path);
    case 'graph': return (await import('./graph.ts')).forgetGraphFrom(path);
    case 'vocab': return (await import('./vocab-from.ts')).forgetVocabFrom(path);
    case 'engine': {
      /* (a source id the engine can't hold is one it never held) */
      if (path.length > 128 || path.startsWith('$')) return false;
      const m = await mind();
      if (!m) return false;
      const held = m.holds(path);
      if (!tombstone) { await m.retract(path); return held; }
      if (held || !m.forgotten(path)) await m.forget(path);
      return held;
    }
    case 'facts': {
      const { FactTable } = await import('./fact-table.ts');
      const k = await factKept(reach);
      /* (no storage at all, as in Node without a store: the table never held a row, so there is nothing to forget; a
         store that fails for another reason stays on the journal) */
      try { k.keys(); } catch (error) { if (error instanceof ReferenceError) return false; }
      return new FactTable(k).forget(path) > 0;
    }
    case 'claims': {
      if (!reach.kept) return 0;
      const m = await mind().catch(() => null);
      return (await import('./developmental/curriculum.ts')).forgetClaimsFrom(reach.kept, path, m ?? undefined);
    }
  }
}

/* the engine opened once for a forget, or the failure to open it */
const opener = (reach: Reach) => {
  let got: Promise<MindBotV2 | null> | undefined;
  return () => got ??= reach.engine ? reach.engine() : Promise.resolve(null);
};

/** Forgets one document from every store. A journalled operation: the tombstone (and the list of stores to reach) is
 *  written to the ledger first, then each store is reached and ticked off; a store that fails stays on the list and
 *  is retried each turn (finishForgets), and the tombstone keeps the document from being learned again meanwhile.
 *  `tombstone: false` retracts instead (a changed document: what was learned from its old version goes, nothing is
 *  tombstoned). Never throws. */
export async function forgetSource(path: string, reach: Reach = {}, o: { tombstone?: boolean; only?: readonly string[] } = {}): Promise<Forgotten> {
  const failed: string[] = [];
  const out: Forgotten = { files: false, scholar: false, knowledge: false, graph: false, engine: false, claims: 0, failed };
  if (typeof path !== 'string' || !path || path.length > 4096) return out;
  const tombstone = o.tombstone !== false, stores = STORES.filter(x => (!o.only || o.only.includes(x)) && (x !== 'folder' || (tombstone && reach.folder)));
  if (tombstone && reach.ledger) { try { reach.ledger.tombstone(path, [...stores]); } catch { failed.push('ledger'); } }
  const mind = opener(reach);
  for (const store of stores) {
    try {
      const r = await reachStore(store, path, reach, mind, tombstone);
      if (store === 'claims') out.claims = r as number; else (out as unknown as Record<string, boolean>)[store] = r as boolean;
      if (tombstone) reach.ledger?.done(path, store);
    } catch { failed.push(store); }
  }
  return out;
}

/** Finishes the forgets a failure left under way (each source's stores still to reach), at start-up and before each
 *  turn. How many stores were reached now. Never throws. */
export async function finishForgets(reach: Reach): Promise<number> {
  let n = 0;
  try {
    for (const [path, stores] of reach.ledger?.pending() ?? []) {
      const f = await forgetSource(path, reach, { only: stores });
      n += stores.length - f.failed.length;
    }
  } catch { /* tried again next turn */ }
  return n;
}

/** Every source a store holds under a folder (or one path), from every store that can list them. */
export async function sourcesUnder(folder: string, reach: Reach = {}): Promise<string[]> {
  const L = await import('./lifecycle.ts');
  const out = new Set<string>(reach.ledger?.paths(folder) ?? []);
  const add = (ps: Iterable<string>) => { for (const p of ps) if (L.under(p, folder)) out.add(p); };
  const tryAdd = async (f: () => Iterable<string> | Promise<Iterable<string>>) => { try { add(await f()); } catch { /* that store lists nothing */ } };
  if (reach.folder) await tryAdd(() => reach.folder!.list());
  await tryAdd(async () => (await import('./store.ts')).filePaths());
  await tryAdd(async () => { const { FactTable } = await import('./fact-table.ts'); return new FactTable(await factKept(reach)).sources(); });
  await tryAdd(async () => { const S = await import('./stages/scholar.ts'); return [...S.docIds(), ...(reach.kept ? (await import('./stages/scholar-learned.ts')).learnedPaths(reach.kept) : [])]; });
  await tryAdd(async () => { const k = await (await import('./knowledge.ts')).loadKnow(); return k ? [...k.facts.map(f => f.path), ...k.quotes.map(q => q.path), ...k.books, ...Object.values(k.defs).map(d => d.path), ...Object.values(k.names).flatMap(v => v.files)] : []; });
  await tryAdd(async () => { const g = await (await import('./graph.ts')).loadGraph(); return g ? [...Object.values(g.companies).flatMap(c => c.docs), ...g.pays.flat(), ...g.versions.flat(), ...Object.keys(g.life), ...Object.values(g.life).flatMap(l => l.steps.map(x => x.path))] : []; });
  await tryAdd(async () => { await (await import('./vocab.ts')).loadVocab(); return (await import('./vocab-from.ts')).vocabSources(); });
  await tryAdd(async () => { const m = reach.engine ? await reach.engine() : null; return m ? m.sources() : []; });
  await tryAdd(async () => reach.kept ? (await import('./developmental/curriculum.ts')).claimSources(reach.kept) : []);
  return [...out];
}

/** The folder a "forget Downloads" names, among the folders read: by its last name, or its whole path; with "my",
 *  "the", "folder" or "files" around it. null when the words name none of them (so they are some other forget). */
export function folderNamed(text: string, folders: string[]): { folder: string } | { which: string[] } | null {
  const m = /^\s*(?:please\s+)?(?:forget|stop reading|don'?t read|stop indexing)\s+(?:about\s+|everything\s+(?:in|from)\s+)?(?:(?:my|the)\s+)?(.+?)(?:\s+(?:folder|directory|files))?\s*[.!]?$/i.exec(text);
  if (!m) return null;
  const want = m[1].trim().replace(/[\\/]+$/, '').toLowerCase();
  if (!want) return null;
  const last = (f: string) => f.replace(/[\\/]+$/, '').split(/[\\/]/).pop()!.toLowerCase();
  const hit = folders.filter(f => f.replace(/[\\/]+$/, '').toLowerCase() === want || last(f) === want);
  return hit.length === 1 ? { folder: hit[0] } : hit.length > 1 ? { which: hit } : null;
}

/** "forget Downloads": the folder named let go (by `drop`), and the reply; null when the words name no folder read. */
export async function forgetNamed(text: string, folders: string[], drop: (folder: string) => Promise<number>): Promise<string | null> {
  const r = folderNamed(text, folders);
  if (!r) return null;
  if ('which' in r) return `Which one? ${r.which.join(', ')}.`;
  const n = await drop(r.folder);
  return `Done. I've stopped reading ${r.folder} and forgotten ${n === 1 ? 'the 1 file' : `the ${n} files`} I read from it. Add it again in Your files to read it again.`;
}

/** Revokes a folder: every source under it, in every store (forgetSource each, journalled), and the folder itself
 *  tombstoned so a file under it, known or new, is not learned until relearn(folder). How many sources went. */
export async function forgetFolder(folder: string, reach: Reach = {}): Promise<number> {
  if (typeof folder !== 'string' || !folder || folder.length > 4096) return 0;
  try { reach.ledger?.tombstoneFolder(folder); } catch { /* the sources below still go */ }
  const paths = await sourcesUnder(folder, reach).catch(() => [] as string[]);
  try { const L = await import('./lifecycle.ts'); reach.queued?.drop(p => L.under(p, folder)); } catch { /* none waiting */ }
  for (const p of paths) await forgetSource(p, reach);
  return paths.length;
}

/** "Forget my files": each document given forgotten everywhere (tombstoned, journalled), then every file cache and
 *  the indexing record. How many documents any store held something of. Never throws. */
export async function forgetFiles(paths: string[], reach: Reach = {}): Promise<number> {
  const failed: string[] = [];
  let held = 0;
  for (const p of [...new Set(paths)].slice(0, 4096)) {
    const f = await forgetSource(p, reach);
    if (f.folder || f.files || f.scholar || f.knowledge || f.graph || f.engine || f.claims) held++;
  }
  await step('files', failed, async () => (await import('./store.ts')).forgetFiles(), undefined);
  await step('scholar', failed, async () => (await import('./stages/scholar.ts')).forgetDocs(), undefined);
  await step('knowledge', failed, async () => (await import('./knowledge.ts')).forgetKnow(), undefined);
  await step('graph', failed, async () => (await import('./graph.ts')).forgetGraph(), undefined);
  await step('vocab', failed, async () => (await import('./vocab.ts')).forgetVocab(), undefined);
  if (reach.queued) await step('queued', failed, () => reach.queued!.drop(() => true), 0);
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
