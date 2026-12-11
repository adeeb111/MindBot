/* Stage "scholar": what the plain sentences of your own documents say (developmental/paragraphs.ts), for questions
   the file search found no passage for: "is a quokka a marsupial?", "what is a quokka?", "where is Kanata?", "what
   does the Vexor router use?". Every answer names the document and the sentence; when one document says yes and
   another no, it says they disagree and cites both. "Is Kanata in Ontario?" may be worked out from two sentences
   (Kanata is in Ottawa; Ottawa is in Ontario), with the steps shown.

   Learning from any document, within limits:
   - a document is read part by part, once per revision; a changed document is read again, a removed one forgotten;
   - hedged sentences, questions and long sentences are never read as claims (readProse);
   - a document with words aimed at AI tools, or a PDF with text a reader can't see, teaches nothing;
   - each turn reads at most a few new documents and a bounded number of characters; while the app is busy nothing new
     is read (restraint: MindBot is a side feature), and what was read is let go after a few idle minutes. */
import type { Cite, Reply, Sources } from '../chat';
import type { Doc } from '../find';
import type { Stage } from '../runtime';
import type { Finding, Library, ProseClaim } from '../developmental/paragraphs';
import { host } from '../host.ts';
import { onSpace, local, type Kept } from '../space.ts';
import { noteCut } from '../lifecycle.ts';
import { onIdle } from '../idle.ts';

type Rel = ProseClaim['relation'];

/* limits: documents and claims kept, and what one turn may read anew */
const MAX_DOCS = 64;
const MAX_CLAIMS = 8000;
const MAX_CLAIMS_PER_DOC = 1024;
const MAX_DOC_CHARS = 262144;
const MAX_UNIT_CHARS = 65536;
export const NEW_DOCS_PER_TURN = 24;
const NEW_CHARS_PER_TURN = 524288;
const IDLE_MS = 5 * 60_000;

/* what was read, for this namespace only; let go when idle or when another MindBot takes the turn */
let lib: Library | undefined;
/* documents read at this revision but not kept (aimed at AI tools, hidden text, or past the limits), so they aren't
   read again until they change */
const refused = new Map<string, string>();
const MAX_REFUSED = 4096;
/* what the documents say, worked out once after each change to what is kept */
let findings: Finding[] | undefined;
/* most recently used last, so the oldest is let go first */
const order: string[] = [];
let idle: ReturnType<typeof setTimeout> | undefined;
const drop = () => { lastLearned = undefined; lib = undefined; findings = undefined; refused.clear(); order.length = 0; if (idle) clearTimeout(idle); idle = undefined; };
onSpace(drop);
/** Forgets one document: its claims, its place in the order, and that it was refused (forget.ts). Whether it was kept. */
export function forgetDoc(path: string): boolean {
  const had = !!lib?.revisionOf(path) || refused.has(path);
  lib?.forget(path); refused.delete(path); findings = undefined;
  const i = order.indexOf(path); if (i >= 0) order.splice(i, 1);
  return had;
}
/** Forgets every document read ("forget my files"). */
export const forgetDocs = () => drop();
/** The documents read now (in memory). */
export const docIds = (): string[] => lib?.ids() ?? [];

/* What the background indexer's documents taught, read in a study pass (never during a turn) and kept under the
   namespace, so a turn given the same revision takes the claims instead of reading the document (learnQueued). */
export const LEARNED = 'scholar.learned';
export type Learned = Record<string, { rev: string; claims: ProseClaim[] }>;
/* parsed again only when what is kept changed */
let lastLearned: { raw: string; v: Learned } | undefined;
export const readLearned = (kept: Pick<Kept, 'getItem'>): Learned => {
  try {
    const raw = kept.getItem(LEARNED) || '{}';
    if (lastLearned?.raw === raw) return { ...lastLearned.v };
    const v = JSON.parse(raw);
    const out = v && typeof v === 'object' ? v as Learned : {};
    lastLearned = raw.length < 4096 ? undefined : { raw, v: out };
    return { ...out };
  } catch { return {}; }
};
/* one document's claims, within the limits; a cut is noted for the ledger (lifecycle.ts) */
export function readDoc(P: typeof import('../developmental/paragraphs.ts'), d: Doc, rev: string): { claims: ProseClaim[]; read: number } {
  const claims: ProseClaim[] = [];
  let read = 0, u = 0;
  for (; u < d.units.length && read < MAX_DOC_CHARS && claims.length < MAX_CLAIMS_PER_DOC; u++) {
    const text = d.units[u].text.slice(0, Math.min(MAX_UNIT_CHARS, MAX_DOC_CHARS - read));
    read += text.length;
    if (!text.trim()) continue;
    try { for (const c of P.readProse({ id: d.path, revision: rev, text }).claims) { c.unit = u; claims.push(c); } } catch { /* a part it can't read is left alone */ }
  }
  claims.length = Math.min(claims.length, MAX_CLAIMS_PER_DOC);
  const total = d.units.reduce((n, x) => n + x.text.length, 0);
  if (read < total) noteCut(d.path, read, total);
  return { claims, read };
}
/* the app's quiet spell, and the end of a learning pass (modes.ts), let it go too */
onIdle(drop);
const touch = () => {
  if (idle) clearTimeout(idle);
  idle = setTimeout(drop, IDLE_MS);
  (idle as { unref?: () => void }).unref?.();
};

/** A document's revision: its version or date, and its length, so an edit that keeps the date still counts. */
export const revision = (d: Doc) => `${d.rev ?? ''}:${d.modified ?? ''}:${d.units.reduce((n, u) => n + u.text.length, 0)}`;
const busy = () => { try { return !!host().busy?.(); } catch { return true; } };

/** Reads what is new or changed, forgets what is gone. Returns how many documents were left for a later turn. */
async function learn(docs: Doc[], src: Sources): Promise<number> {
  const [P, Hd] = await Promise.all([import('../developmental/paragraphs.ts'), import('../hidden.ts')]);
  const L = lib ??= new P.Library();
  const here = new Set(docs.map(d => d.path));
  for (const id of L.ids()) if (!here.has(id)) { L.forget(id); findings = undefined; const i = order.indexOf(id); if (i >= 0) order.splice(i, 1); }
  for (const id of [...refused.keys()]) if (!here.has(id)) refused.delete(id);
  if (busy()) return docs.filter(d => L.revisionOf(d.path) !== revision(d)).length;
  let newDocs = 0, chars = 0, left = 0;
  for (const d of docs) {
    const rev = revision(d);
    if (L.revisionOf(d.path) === rev || refused.get(d.path) === rev) { const i = order.indexOf(d.path); if (i >= 0) { order.splice(i, 1); order.push(d.path); } continue; }
    if (newDocs >= NEW_DOCS_PER_TURN || chars >= NEW_CHARS_PER_TURN) { left++; continue; }
    newDocs++;
    L.forget(d.path);
    findings = undefined;
    if (refused.size >= MAX_REFUSED) refused.delete(refused.keys().next().value!);
    /* nothing learned from a document written to steer an AI tool, or a PDF with text a reader can't see */
    if (d.units.some(u => Hd.aimedAtAI(u.text)) || await hiddenIn(d, src)) { refused.set(d.path, rev); continue; }
    /* read in the background already (learnQueued): its claims, no reading in the turn */
    const early = learnedFor(d.path, rev);
    const { claims, read } = early ? { claims: early, read: 0 } : readDoc(P, d, rev);
    chars += read;
    L.keep(d.path, rev, claims);
    const i = order.indexOf(d.path); if (i >= 0) order.splice(i, 1);
    order.push(d.path);
    /* past the limits, the oldest is let go, and not read again until it changes */
    while (order.length > MAX_DOCS || (L.size > MAX_CLAIMS && order.length > 1)) { const old = order.shift()!; refused.set(old, L.revisionOf(old) ?? ''); L.forget(old); }
  }
  return left;
}

/* the claims kept for a document at this revision by a study pass, or undefined */
function learnedFor(path: string, rev: string): ProseClaim[] | undefined {
  try { const got = readLearned(local)[path]; return got?.rev === rev && Array.isArray(got.claims) ? got.claims : undefined; } catch { return undefined; }
}
/** A PDF with text a reader may not see (the host checks; without the check, or the bytes, nothing is flagged). */
async function hiddenIn(d: Doc, src: Sources): Promise<boolean> {
  if (!/\.pdf$/i.test(d.path) || !host().hiddenPages || !src.read) return false;
  const pages = [...new Set(d.units.map(u => u.page).filter((p): p is number => typeof p === 'number'))].slice(0, 200);
  if (!pages.length) return false;
  try { return (await (await import('../hidden.ts')).hiddenPages(await src.read(d.path), pages)).size > 0; } catch { return false; }
}

/* ── the question ─────────────────────────────────────────────────────────────────────────────────────────────── */
type Ask = { kind: 'check'; rel: Rel; subject: string; object: string } | { kind: 'what'; rels: Rel[]; subject: string };

/** What is asked, read from a few plain shapes; null for anything else. */
export function readQuestion(text: string): Ask | null {
  const t = text.trim().toLowerCase().replace(/[?.!\s]+$/, '').replace(/^(?:so|and|ok|okay|tell me|please)[, ]+/, '').replace(/\bwhat's\b/, 'what is').replace(/\bwhere's\b/, 'where is').replace(/\s+/g, ' ');
  let m: RegExpExecArray | null;
  if ((m = /^(?:is|are) (.+?) (?:a )?part of (.+)$/.exec(t))) return { kind: 'check', rel: 'part-of', subject: m[1], object: m[2] };
  if ((m = /^(?:is|are) (.+?) (?:located |found )?in (.+)$/.exec(t))) return { kind: 'check', rel: 'located-in', subject: m[1], object: m[2] };
  if ((m = /^(?:is|are) (.+?) (?:a kind of|a type of|a sort of|kinds of|types of|an?) (.+)$/.exec(t))) return { kind: 'check', rel: 'is-a', subject: m[1], object: m[2] };
  if ((m = /^(?:does|do) (.+?) (use|have|contain|mean|stand for) (.+)$/.exec(t))) return { kind: 'check', rel: m[2] === 'use' ? 'uses' : m[2] === 'mean' || m[2] === 'stand for' ? 'defined-as' : 'has', subject: m[1], object: m[3] };
  /* "are whales mammals": no word between, so each split is tried against what is known */
  if ((m = /^are (\S+(?: \S+){1,5})$/.exec(t))) return { kind: 'check', rel: 'is-a', subject: m[1], object: '' };
  if ((m = /^what (?:is|are) (.+?) (?:a )?part of$/.exec(t))) return { kind: 'what', rels: ['part-of'], subject: m[1] };
  if ((m = /^what does (.+?) (mean|stand for|use|have|contain)$/.exec(t))) return { kind: 'what', rels: [m[2] === 'use' ? 'uses' : m[2] === 'have' || m[2] === 'contain' ? 'has' : 'defined-as'], subject: m[1] };
  if ((m = /^where (?:is|are) (.+?)(?: located| found)?$/.exec(t))) return { kind: 'what', rels: ['located-in', 'part-of'], subject: m[1] };
  if ((m = /^(?:what|who) (?:is|are) (.+)$/.exec(t))) return { kind: 'what', rels: ['defined-as', 'is-a'], subject: m[1] };
  if ((m = /^(?:define|meaning of|what is meant by) (.+)$/.exec(t))) return { kind: 'what', rels: ['defined-as', 'is-a'], subject: m[1] };
  return null;
}

/* ── the answer ───────────────────────────────────────────────────────────────────────────────────────────────── */
const article = (w: string) => /^[aeiou]/i.test(w) ? 'an' : 'a';
const says = (rel: Rel, o: string, negative = false) => {
  const not = negative ? ' not' : '';
  switch (rel) {
    case 'is-a': return `is${not} ${article(o)} ${o}`;
    case 'part-of': return `is${not} part of ${o}`;
    case 'located-in': return `is${not} in ${o}`;
    case 'uses': return negative ? `does not use ${o}` : `uses ${o}`;
    case 'has': return negative ? `has no ${o}` : `has ${o}`;
    case 'defined-as': return negative ? `does not mean ${o}` : `means ${o}`;
  }
};

export const stage: Stage = {
  id: 'scholar',
  async answer({ text, src }) {
    const ask = readQuestion(text);
    if (!ask) return null;
    const P = await import('../developmental/paragraphs.ts');
    const subjects = P.nounPhrase(ask.subject);
    if (!subjects.length) return null;
    const docs = (await src.docs().catch(() => [] as Doc[])).filter(d => !d.path.startsWith('pack:') && Array.isArray(d.units));
    if (!docs.length) return null;
    touch();
    const left = await learn(docs, src);
    if (!lib) return null;
    const byPath = new Map(docs.map(d => [d.path, d]));
    const all = findings ??= lib.findings();
    const of = (s: string[], rel: Rel) => all.filter(f => f.relation === rel && s.includes(f.subject));
    /* the sentence a document said it in, as the document wrote it */
    const claimOf = (f: Finding, doc: string, negative: boolean) => lib!.claimsOf(doc).find(c => c.subject === f.subject && c.relation === f.relation && c.object === f.object && c.negative === negative);
    const cite = (f: Finding, doc: string, negative: boolean): Cite | null => {
      const d = byPath.get(doc), c = claimOf(f, doc, negative);
      if (!d || !c) return null;
      const u = d.units[c.unit ?? 0];
      const line = u ? P.sentenceAt(u.text, c.sentence) : undefined;
      return { path: d.path, name: d.name, where: u?.where ?? '', page: u?.page, ver: d.modified, quote: line };
    };
    const and = (xs: string[]) => xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`;
    const note = (why: string) => src.why?.push(why + (left ? ` ${left} document${left === 1 ? '' : 's'} not read yet; they are read on later questions.` : ''));
    const done = (body: string, cites: Cite[], state: 'verified' | 'inferred' | 'contradictory', label: string): Reply =>
      ({ kind: 'answer', text: body, cites: cites.slice(0, 6), from: 'files', fixed: [], state, checks: [{ label, ok: true }] }) as Reply;
    /* each document's own sentence, quoted: "zoo.txt says “A quokka is a marsupial.”" (two documents saying the
       same thing are both named, the first one quoted) */
    const side = (f: Finding, negative: boolean) => {
      const cs = (negative ? f.against : f.for).map(d => cite(f, d, negative)).filter((c): c is Cite => !!c);
      return { cs, text: cs.length ? `${and(cs.map(c => c.name))} say${cs.length === 1 ? 's' : ''} “${(cs[0].quote ?? '').replace(/[.!]*$/, '')}.”` : '' };
    };
    /* a name as the document wrote it ("Kanata", not "kanata") */
    const written = (term: string, cs: Cite[]) => { for (const c of cs) { const i = c.quote?.toLowerCase().indexOf(term) ?? -1; if (i >= 0) return c.quote!.slice(i, i + term.length); } return term; };

    if (ask.kind === 'what') {
      const found = ask.rels.flatMap(r => of(subjects, r)).slice(0, 3);
      if (!found.length) return null;
      note('The file search found no passage; answered from what the plain sentences of your documents say.');
      const disputed = found.some(f => f.state === 'disputed');
      const parts = found.map(f => [side(f, false), side(f, true)].filter(x => x.text));
      if (!parts.some(p => p.length)) return null;
      return done((disputed ? 'Your files disagree. ' : '') + parts.flat().map(x => x.text).join(' '), parts.flat().flatMap(x => x.cs), disputed ? 'contradictory' : 'verified', disputed ? 'Your documents disagree' : 'Said in your documents');
    }

    /* a yes or no: "are whales mammals" tries each split of its words */
    const splits: [string[], string[]][] = ask.object ? [[subjects, P.nounPhrase(ask.object)]] : (() => {
      const w = ask.subject.split(' '), out: [string[], string[]][] = [];
      for (let i = 1; i < w.length; i++) out.push([P.nounPhrase(w.slice(0, i).join(' ')), P.nounPhrase(w.slice(i).join(' '))]);
      return out.filter(([x, y]) => x.length && y.length);
    })();
    for (const [s, o] of splits) {
      const direct = of(s, ask.rel).find(f => o.includes(f.object));
      if (direct) {
        const yes = side(direct, false), no = side(direct, true);
        if (!yes.text && !no.text) continue;
        note('The file search found no passage; answered from what the plain sentences of your documents say.');
        if (yes.text && no.text) return done(`Your files disagree. ${yes.text} ${no.text}`, [...yes.cs, ...no.cs], 'contradictory', 'Your documents disagree');
        return done(`${yes.text ? 'Yes' : 'No'}. ${yes.text || no.text}`, yes.text ? yes.cs : no.cs, 'verified', 'Said in your documents');
      }
      /* worked out: a kind of a kind, a place in a place, a part of a part (two or three steps, none disputed) */
      if (ask.rel === 'is-a' || ask.rel === 'located-in' || ask.rel === 'part-of') {
        const path = chain(all, ask.rel, s, o);
        const steps = path?.map(f => side(f, false));
        if (path && steps!.every(x => x.text)) {
          note('The file search found no passage; worked out step by step from what the plain sentences of your documents say.');
          const cs = steps!.flatMap(x => x.cs.slice(0, 1));
          return done(`Yes, worked out from your files: ${steps!.map(x => x.text).join(' ')} So ${written(path[0].subject, cs)} ${says(ask.rel, written(path[path.length - 1].object, cs))}.`, cs, 'inferred', 'Worked out step by step from your documents');
        }
      }
    }
    return null;
  },
};

/** The shortest chain of supported claims (two or three) from the subject to the object through one relation, or
 *  null. A document that says otherwise outright stops it. */
function chain(all: Finding[], rel: Rel, from: string[], to: string[]): Finding[] | null {
  if (all.some(f => f.relation === rel && from.includes(f.subject) && to.includes(f.object))) return null;
  const next = new Map<string, Finding[]>();
  for (const f of all) if (f.relation === rel && f.state === 'supported') { const l = next.get(f.subject) ?? []; l.push(f); next.set(f.subject, l); }
  let paths: Finding[][] = from.flatMap(s => (next.get(s) ?? []).map(f => [f]));
  const seen = new Set(from);
  for (let steps = 2; steps <= 3 && paths.length; steps++) {
    const more: Finding[][] = [];
    for (const p of paths) {
      const at = p[p.length - 1].object;
      if (seen.has(at)) continue;
      seen.add(at);
      for (const f of next.get(at) ?? []) {
        const q = [...p, f];
        if (to.includes(f.object)) return q;
        if (more.length < 256) more.push(q);
      }
    }
    paths = more;
  }
  return null;
}
