/* Questions only files can answer, loaded only when there are files (chat.ts): every file by name ("what files do I
   have?"), and bills by the due dates they give ("which invoice is due first?", "when is the Acme invoice due?"). */
import type { Doc } from './find';
import type { Reply } from './chat';
import { askOf, showMoney, type Ask, type Facts } from './ontology';
import { datesIn } from './when';
import { dateText } from './fmt';

const EVERY = /^\s*(?:(?:what|which|list|show)(?:\s+me)?(?:\s+all)?(?:\s+of)?(?:\s+(?:the|my|your))?\s+(?:files?|documents?|docs)(?:\s+(?:do\s+(?:i|we|you)\s+have|have\s+(?:i|we)\s+(?:added|got|given you)|are\s+(?:there|here)|did\s+(?:i|we)\s+(?:add|give you)|you\s+(?:have|know|read)|can\s+you\s+see))?|how\s+many\s+(?:files|documents|docs)(?:\s+(?:do\s+(?:i|we|you)\s+have|have\s+(?:i|we)\s+added|are\s+there|did\s+(?:i|we)\s+add))?)\s*[?.!]*\s*$/i;

/** "what files do I have?", "list my files", "how many documents are there?": every file, by name. */
export function everyFile(text: string, docs: Doc[], note: (s: string) => void): Reply | null {
  if (!docs.length || !EVERY.test(text)) return null;
  note(`Listed every file I can read: ${docs.length}.`);
  const byName = [...docs].sort((x, y) => x.name.localeCompare(y.name));
  return { kind: 'files', text: docs.length === 1 ? 'You have 1 file.' : `You have ${docs.length} files.`, total: docs.length, files: byName.slice(0, 20).map(d => ({ path: d.path, name: d.name, where: 'File name' })) };
}

/** 'order': "which invoice is due first?" (more than a kind, so not a list); 'when': "when is the Acme invoice due?",
 *  "what's the due date on my bills?". */
export function dueKind(text: string): 'order' | 'when' | null {
  if (!/\b(?:invoices?|bills?)\b/i.test(text)) return null;
  if (/\bdue\s+(?:first|next|soonest|earliest|last|latest)\b|\b(?:first|next|soonest|earliest)\s+(?:one\s+)?due\b/i.test(text)) return 'order';
  return /\bwhen\b[^.?!]*\bdue\b|\bdue\s+dates?\b/i.test(text) ? 'when' : null;
}

/** The bills a due question is about: all of them, or those of the name it says. */
export function dueFacts(text: string, kind: 'order' | 'when', docs: Doc[], now?: Date): Ask | null {
  if (kind === 'order') return { kind: 'invoice', sum: false };
  const f = askOf(text.replace(/\b(?:when|due|dates?|is|are|it|they|on|of)\b|\bwhat(?:'s|\s+is)?\b/gi, ' '), docs, now);
  return f ? { ...f, kind: 'invoice', sum: false } : null;
}

/** The bills by the due date each gives: the first (or last), or for one bill its own due line. */
export function byDue(text: string, kind: 'order' | 'when', rows: { d: Doc; f: Facts }[], note: (s: string) => void): Reply | null {
  const dated = rows.filter(r => r.f.due !== undefined).sort((x, y) => x.f.due! - y.f.due!);
  const last = /\b(?:last|latest)\b/i.test(text);
  if (last) dated.reverse();
  if (!dated.length) return null;
  const say = (r: { d: Doc; f: Facts }) => `${r.d.name} on ${dateText(new Date(r.f.due!), 'en-CA', { month: 'long', day: 'numeric', year: 'numeric' })}${r.f.total ? ` (${showMoney(r.f.total)}${r.f.parties[0] ? `, ${r.f.parties[0]}` : ''})` : ''}`;
  note(`Ordered ${dated.length} invoice${dated.length === 1 ? '' : 's'} by the due date each one gives${rows.length > dated.length ? `; ${rows.length - dated.length} give none` : ''}.`);
  const [top, ...more] = dated;
  const dueLine = (d: Doc) => d.units.find(u => /\bdue\b/i.test(u.text) && datesIn(u.text).length);
  /* one bill: its own due line, as the file has it */
  const own = kind === 'when' && !more.length ? dueLine(top.d) : undefined;
  if (own) return { kind: 'answer', text: own.text, cites: [{ path: top.d.path, name: top.d.name, where: own.where, quote: own.text }], from: 'files', fixed: [], state: 'verified' } as Reply;
  const text2 = kind === 'when'
    ? (more.length ? `Due: ${dated.slice(0, 4).map(say).join('; ')}.` : `${say(top).replace(/ on /, ' is due on ')}.`)
    : `${last ? 'Due last' : 'Due first'}: ${say(top)}.${more.length ? ` Then ${more.slice(0, 3).map(say).join('; ')}.` : ''}`;
  return { kind: 'answer', text: text2, cites: dated.slice(0, 4).map(r => ({ path: r.d.path, name: r.d.name, where: dueLine(r.d)?.where ?? 'File name' })), from: 'files', fixed: [], state: 'verified' } as Reply;
}
