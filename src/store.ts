/* What MindBot learns from files, kept as the same Items as what you tell it (contracts.ts), as rows of the one fact
   table (fact-table.ts, engine 'v1'), which the research engine's facts share:
     "Amount due: $1,200.00"        Acme · amount due · $1,200.00   (known "file", the line kept as evidence)
     "The monthly rent is $1,600."  lease · monthly rent · $1,600
   - Precision first: only "label: value" lines and "the <label> is <value>" sentences become facts. A line with two
     amounts, or a label too long to be one, is not guessed at; it is logged as rejected (rejected()), so what the
     rules miss can be seen.
   - Each file's facts are tied to its version. A changed file is read again and its old facts go; a file no longer
     given takes its facts with it. Nothing learned outlives its source.
   - Names are resolved, not just matched: "Rogers Communications Inc." and "Rogers" are one company; "Mr. Rogers" is
     a person, and never the company.
   - When files disagree about the same thing, both are kept and shown (conflictsFor), never one picked silently. */
import type { Item, Gap } from './contracts';
import { local, onSpace } from './space';
import { FactTable, type FactRow } from './fact-table';
import { versionKey } from './ontology';

export interface FileDoc { path: string; name: string; modified?: number; units: { where: string; page?: number; text: string }[] }
export interface FileItem extends Item { evidence: string; file: string; engine?: 'v1'; src?: string }

// ---------------------------------------------------------------- names

const ORG_END = /\s*,?\s+(?:inc|incorporated|ltd|limited|llc|l\.l\.c|corp|corporation|co|company|plc|gmbh|sa|pty|llp)\.?$/i;
const SERVICE = /\s+(?:communications|internet|wireless|mobile|telecom|networks?|services|group|holdings|bank|insurance|energy|hydro|utilities)$/i;
const TITLE = /^(?:mr|mrs|ms|miss|dr|prof|sir|madam|mx)\.?\s+/i;

/** Who or what a name is: a person (by a title) or an organisation, and the key that finds it again. */
export function entityOf(name: string): { key: string; family: string; kind: 'person' | 'org' | 'thing' } {
  const n = name.trim().replace(/\s+/g, ' ');
  if (TITLE.test(n)) { const rest = n.replace(TITLE, '').toLowerCase(); return { key: `person:${rest}`, family: `person:${rest}`, kind: 'person' }; }
  let o = n, org = false;
  while (ORG_END.test(o)) { o = o.replace(ORG_END, ''); org = true; }
  const base = o.toLowerCase(), family = base.replace(SERVICE, '');
  return { key: `org:${base}`, family: `org:${family}`, kind: org || SERVICE.test(o) ? 'org' : 'thing' };
}
/** The same one ("Rogers" and "Rogers Inc."), or related ("Rogers Internet" and "Rogers Communications"), or neither. */
export function sameEntity(a: string, b: string): 'same' | 'related' | 'different' {
  const x = entityOf(a), y = entityOf(b);
  if (x.key === y.key) return 'same';
  if (x.kind === 'person' || y.kind === 'person') return 'different';
  return x.family === y.family ? 'related' : 'different';
}

// ---------------------------------------------------------------- reading facts from a file

const MONEY = /[$\u20ac£\u09f3\u20b9¥]\s?\d{1,3}(?:,\d{3})*(?:\.\d+)?|\b\d{1,3}(?:,\d{3})*(?:\.\d+)?\s?(?:CAD|USD|EUR|GBP|BDT)\b/g;
const DATE = /\b\d{4}-\d{2}-\d{2}\b|\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s+\d{1,2},?\s+\d{4}\b/gi;
const norm = (label: string) => label.toLowerCase().replace(/[^\p{L}\p{N} ]+/gu, ' ').replace(/\s+/g, ' ').trim().replace(/^(?:the|our|your|my)\s+/, '');

/** Who a file is about: "Invoice from Acme Ltd" → Acme Ltd; otherwise the file's own name. */
function subjectOf(d: FileDoc): string {
  for (const u of d.units.slice(0, 8)) {
    const m = /\b(?:from|by|issued by|billed by|vendor|supplier|seller|company)\s*:?\s+([\p{Lu}][\p{L}&.'-]*(?:\s+[\p{Lu}][\p{L}&.'-]*){0,3})/u.exec(u.text);
    if (m) return m[1].replace(/[.,]$/, '');
  }
  return d.name.replace(/\.[^.]+$/, '');
}

const rejectedLog: { file: string; where: string; text: string; why: string }[] = [];
/** Lines that looked like facts but were not taken, and why (the latest 200). */
export const rejected = () => rejectedLog.slice(-200);

function factsIn(d: FileDoc): FileItem[] {
  const s = subjectOf(d), out: FileItem[] = [];
  const add = (label: string, value: string, u: FileDoc['units'][number], conf: number) => {
    const rel = norm(label);
    if (!rel || rel.split(' ').length > 5) { rejectedLog.push({ file: d.name, where: u.where, text: u.text, why: 'label too long to be one' }); return; }
    out.push({ engine: 'v1', src: d.path, id: `file:${d.path}:${u.where}:${rel}`, s, rel, o: value.trim(), known: 'file', source: { from: 'file', path: d.path, where: u.where, ver: d.modified }, at: Date.now(), confidence: conf, evidence: u.text, file: d.name });
  };
  for (const u of d.units) {
    const t = u.text.trim();
    let m: RegExpExecArray | null;
    /* "Label: value" (a form, an invoice, a table row read out) */
    if ((m = /^([\p{L}][\p{L}\p{N} .'/&()-]{1,40}?)\s*:\s*(.{1,80})$/u.exec(t))) {
      const v = m[2], money = v.match(MONEY) ?? [], dates = v.match(DATE) ?? [];
      if (money.length > 1) { rejectedLog.push({ file: d.name, where: u.where, text: t, why: 'two amounts on one line' }); continue; }
      add(m[1], money[0] ?? dates[0] ?? v, u, money.length || dates.length ? 0.95 : 0.85);
      continue;
    }
    /* "The monthly rent is $1,600." */
    if ((m = /^(?:the\s+)?([\p{L}][\p{L} ]{1,40}?)\s+(?:is|was|will be|comes to|totals?)\s+(.{1,60}?)[.!]?$/iu.exec(t))) {
      const money = m[2].match(MONEY) ?? [], dates = m[2].match(DATE) ?? [];
      if (money.length + dates.length === 1) add(m[1], (money[0] ?? dates[0])!, u, 0.85);
      else if (money.length > 1) rejectedLog.push({ file: d.name, where: u.where, text: t, why: 'two amounts in one sentence' });
    }
  }
  return out;
}

// ---------------------------------------------------------------- the store, kept in step with the files

/* The store of record is the one fact table (fact-table.ts), engine 'v1'. What is held here is a view of it, built
   again whenever the table's generation moved (another writer, a forget); when there is no store to keep it in
   (plain Node without one), the view is all there is, for the session, as before. */
const view = new Map<string, { ver?: number; items: FileItem[] }>();
let viewGen: number | null = null;
let table: FactTable | null | undefined;
onSpace(() => { view.clear(); viewGen = null; table = undefined; rejectedLog.length = 0; });
const tab = (): FactTable | null => {
  if (table === undefined) { try { const t = new FactTable(local); t.gen(); table = t; } catch { table = null; } }
  return table;
};
/* the view in step with the table (a page at a time; only when something else wrote since) */
function fresh() {
  const t = tab();
  if (!t) return;
  try {
    const g = t.gen();
    if (g === viewGen) return;
    view.clear();
    t.scan('v1', r => { const had = view.get(r.src) ?? { ver: r.source.from === 'file' ? r.source.ver : undefined, items: [] }; had.items.push(r as FileItem); view.set(r.src, had); });
    viewGen = g;
  } catch { /* the view stays as it is */ }
}
/* files read in this session whose facts were none: not read again while their version stays */
const empty = new Map<string, number | undefined>();

/** Brings the store in step with the files given: new and changed files read, gone files forgotten. */
export function sync(docs: FileDoc[]): FileItem[] {
  fresh();
  const seen = new Set<string>(), write = new Map<string, FileItem[]>();
  for (const d of docs) {
    if (d.path.startsWith('pack:')) continue;
    seen.add(d.path);
    const had = view.get(d.path);
    if (had ? had.ver === d.modified : empty.has(d.path) && empty.get(d.path) === d.modified) continue;
    const items = factsIn(d);
    if (items.length) { view.set(d.path, { ver: d.modified, items }); empty.delete(d.path); } else { view.delete(d.path); empty.set(d.path, d.modified); }
    if (had || items.length) write.set(d.path, items);
  }
  for (const p of [...view.keys()]) if (!seen.has(p)) { view.delete(p); write.set(p, []); }
  for (const p of [...empty.keys()]) if (!seen.has(p)) empty.delete(p);
  const t = tab();
  if (t && write.size) { try { viewGen = t.replaceSources('v1', write as Map<string, FactRow[]>); } catch { viewGen = null; } }
  return [...view.values()].flatMap(x => x.items);
}
export const fileItems = () => { fresh(); return [...view.values()].flatMap(x => x.items); };
/** The files whose facts are held now. */
export const filePaths = (): string[] => { fresh(); return [...view.keys()]; };
export function forgetFiles() {
  view.clear(); empty.clear(); rejectedLog.length = 0;
  const t = tab();
  if (t) { try { viewGen = t.clear('v1'); } catch { viewGen = null; } }
}
/** Forgets one file's facts (and what was rejected from it); whether it had any. */
export function forgetFile(path: string): boolean {
  fresh();
  let had = view.delete(path);
  empty.delete(path);
  const t = tab();
  if (t) { try { if (t.ofSource(path, 'v1').length) { had = true; t.replaceSources('v1', new Map([[path, []]])); } viewGen = t.gen(); } catch { viewGen = null; } }
  return had;
}

/** The facts whose label holds the words asked about ("rent" finds "monthly rent"), best first. */
export function factsFor(label: string, about?: string): FileItem[] {
  const want = norm(label).split(' ').filter(w => w.length > 2 || /\d/.test(w));
  if (!want.length) return [];
  return fileItems()
    .filter(f => want.every(w => f.rel.includes(w)) && (!about || sameEntity(f.s, about) !== 'different'))
    .sort((a, b) => b.confidence - a.confidence || (b.source.from === 'file' && a.source.from === 'file' ? (b.source.ver ?? 0) - (a.source.ver ?? 0) : 0));
}

/** Two or more files giving different values for the same thing: kept as a conflict, both sides. */
export function conflictsFor(label: string, about?: string): Gap | null {
  /* versions of one file ("Lease v1", "Lease v2 FINAL") are not a disagreement: the newest of them speaks for it */
  const newest = new Map<string, FileItem>();
  for (const f of factsFor(label, about)) { const k = versionKey(f.file), had = newest.get(k), ver = (x: FileItem) => (x.source.from === 'file' ? x.source.ver ?? 0 : 0); if (!had || ver(f) > ver(had)) newest.set(k, f); }
  const fs = [...newest.values()], values = new Map<string, FileItem>();
  for (const f of fs) if (!values.has(f.o)) values.set(f.o, f);
  if (values.size < 2 || new Set([...values.values()].map(f => f.file)).size < 2) return null;
  return { gap: 'conflict', items: [...values.values()] };
}
