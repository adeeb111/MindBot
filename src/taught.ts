/* Phase 1 of the Ask review (backlog/ask-architecture-review.md): what Ask says about itself, answers you taught it,
   and not asking for the same thing twice.
   - "what's it doing", "what is this", "what am I using": the app's own description, before any search.
   - "When I ask that, say ...": an answer, kept as yours (never mixed with what your files say), shown in Memory, used
     only after the app's own knowledge and the safety checks, and only for the question taught or a close rewording.
     An answer that names the app ("say PDFBrick") is answered with the app's own description, not a search for it.
   - A question asked again with nothing found: said once how to teach it, instead of the same "not found". */
import { session } from './space';
import { read, store } from './memory';
import { migrated, taughtItem, itemTaught } from './developmental/migrate.ts';
import * as Kept from './developmental/paged-store.ts';

export interface Taught { q: string; a: string; at: number }

/* what it says about itself when no host says otherwise (PDFBrick's host gives PDFBrick's own description) */
export const SELF = 'I\'m MindBot. I talk, remember what you tell me, and answer from your files, saying where each answer came from. No AI model: everything stays on this device.';
export const selfText = async () => (await import('./host')).host().about ?? SELF;
/* what it can do, when no host says otherwise */
export const CAN = 'I can chat, remember what you tell me (your name, your people, facts about you), answer from files you add and say where the answer came from, work out sums and dates, and say plainly when I don\'t know. Teach me anything: "when I ask X, say Y".';
export const canText = async () => (await import('./host')).host().help ?? CAN;
const CAN_Q = /^\W*(?:so\W+)?(?:what\s+(?:can|do)\s+(?:you|u)\s+(?:do|help with)|what\s+are\s+(?:you|u)\s+(?:able\s+to\s+do|good\s+(?:at|for))|how\s+can\s+(?:you|u)\s+help(?:\s+me)?|what\s+do\s+you\s+know\s+how\s+to\s+do|help|help me|(?:can|could|will|would)\s+(?:you|u)\s+help(?:\s+me)?(?:\s+(?:please|pls|out))?|i\s+need\s+(?:some\s+)?help|what\s+are\s+your\s+(?:skills|features))\W*$/i;
export const canQuestion = (text: string) => CAN_Q.test(text.trim().replace(/[\u2019`]/g, '\''));
export const TEACH_HINT = 'I still can\'t answer that. To teach me, say: when I ask that, say \u2026 (your answer).';
export const TAUGHT_WHICH = 'Which question? Say: when I ask "\u2026", say \u2026 (your answer).';
export const TAUGHT_SECRET = 'I don\'t keep numbers, emails or passwords in a taught answer. Say it without them.';
export const TAUGHT_FULL = 'Your taught answers are full. Remove some in Memory first.';
const MAX = 100;

/* a question about the app itself, not about a file (when a file is attached or named, "what is this" is about it) */
const SELF_Q = /^\W*(?:(?:hey|hi|ok|so|um+|and)\W+)*(?:what(?:'s|s| is| does)\s+(?:this|it|this app|the app|this thing|this program)(?:\s+(?:doing|do|for|about|actually|exactly|even))*|what\s+(?:app|program)\s+is\s+(?:this|it)|what\s+am\s+i\s+(?:using|looking at|in)|(?:who|what)\s+(?:are|r)\s+(?:you|u)(?:\s+(?:exactly|really|actually))?|what(?:'s|s|\s+is)\s+your\s+name|who\s+am\s+i\s+(?:talking|speaking|chatting)\s+(?:to|with)|tell\s+me\s+about\s+yourself|what\s+is\s+going\s+on(?:\s+here)?|where\s+am\s+i)\W*$/i;
export const selfQuestion = (text: string, attached: number) => !attached && SELF_Q.test(text.trim().replace(/[\u2019`]/g, '\''));

const FILLER = new Set(['the', 'a', 'an', 'um', 'umm', 'ok', 'okay', 'hey', 'hi', 'please', 'so', 'actually', 'just', 'like']);
const words = (s: string) => s.toLowerCase().replace(/[\u2019`]/g, '\'').replace(/\bwhat's\b/g, 'what is').replace(/\bit's\b/g, 'it is').replace(/n't\b/g, ' not').match(/[\p{L}\p{N}]+/gu)?.filter(w => !FILLER.has(w)) ?? [];
/* what must match exactly for two questions to be the same one, however close the rest of the wording is */
const NEG = /\b(?:not|no|never|nobody|nothing|without|none)\b|n't\b/gi;
const nums = (s: string) => (s.match(/\d+(?:[.,]\d+)*/g) ?? []).join(' ');
const names = (s: string) => (s.match(/(?<!^|[.!?]\s)\b\p{Lu}[\p{L}'-]+/gu) ?? []).map(n => n.toLowerCase()).join(' ');
/** The same question, worded nearly the same: at least 80% of the words in common, and the same negation, the same
 *  numbers and the same names in the same order ("is John allowed" is not "is John not allowed", and "does John
 *  manage Sarah" is not "does Sarah manage John"). */
export function sameQuestion(a: string, b: string): boolean {
  const neg = (s: string) => (s.match(NEG) ?? []).length;
  if (neg(a) !== neg(b) || nums(a) !== nums(b) || names(a) !== names(b)) return false;
  const x = new Set(words(a)), y = new Set(words(b));
  if (!x.size || !y.size) return false;
  let both = 0; for (const w of x) if (y.has(w)) both++;
  return both / (x.size + y.size - both) >= 0.8;
}

const TEACH = /^\s*(?:when(?:ever)?|if)\s+i\s+(?:ask|say|type)\s+(?:you\s+)?(.+?)\s*,?\s+(?:then\s+)?(?:you\s+)?(?:should\s+)?(?:say|answer|reply|respond|tell me|provide|give(?: me)?|show(?: me)?)\b\s*(?:with\s+)?:?\s*(.+?)\s*$/i;
const unq = (s: string) => s.trim().replace(/^["\u201c'\u2018]+|["\u201d'\u2019.!]+$/g, '').trim();
/** "When I ask that, say PDFBrick" (that: the question before), "if I ask "who made this", say Adeeb". */
export function answerTeaching(text: string, prev?: string): { q: string; a: string } | { which: true } | null {
  const m = TEACH.exec(text);
  if (!m) return null;
  const a = unq(m[2]);
  let q = unq(m[1]);
  if (/^(?:that|this|it|that question|this question|the same)$/i.test(q)) q = prev?.trim() ?? '';
  if (!q || !a) return { which: true };
  return { q: q.slice(0, 200), a: a.slice(0, 600) };
}

/* kept in the one store (developmental/paged-store.ts) once the old key agent.answers has moved there, and written to
   both, so an older release still finds them */
export const taughtAnswers = (): Taught[] => {
  if (!migrated()) return read<Taught>('answers');
  const l: Taught[] = [];
  Kept.scan('answers', x => { l.push(itemTaught(x)); });
  return l.sort((a, b) => a.at - b.at);
};
/** Keeps it (replacing an answer for the same question). False when the answers are full. */
export function keepAnswer(q: string, a: string): boolean {
  const l = taughtAnswers().filter(x => !sameQuestion(x.q, q));
  if (l.length + 1 > MAX) return false;
  const t = { q, a, at: Date.now() };
  if (!store('answers', [...read<Taught>('answers').filter(x => !sameQuestion(x.q, q)), t]) && !migrated()) return false;
  Kept.remove('answers', x => sameQuestion(x.s, q));
  Kept.put('answers', [taughtItem(t)]);
  return true;
}
export function forgetAnswer(q: string) {
  store('answers', read<Taught>('answers').filter(x => x.q !== q));
  Kept.remove('answers', x => x.s === q);
}
export const taughtFor = (text: string): Taught | null => taughtAnswers().find(x => sameQuestion(x.q, text)) ?? null;
/** "say PDFBrick", "tell me about this app": an answer that is the app itself, said from its own description. */
export const namesApp = (a: string) => /^(?:about\s+)?(?:pdf\s?brick|mindbot|this app|the app|the program)(?:\s+app)?$/i.test(unq(a)) || /^(?:explain|describe|tell (?:me )?about)\s+(?:pdf\s?brick|mindbot|this app|the app)$/i.test(unq(a));

/* the questions this session that found nothing; asked again, the reply says how to teach it (once) */
const NONE = 'ask.unanswered';
export function againUnanswered(text: string): boolean {
  let l: { q: string; hinted?: boolean }[] = [];
  try { l = JSON.parse(session.getItem(NONE) ?? '[]'); } catch { /* none kept */ }
  const hit = l.find(x => sameQuestion(x.q, text));
  if (hit) { if (hit.hinted) return false; hit.hinted = true; } else l = [...l.slice(-9), { q: text.slice(0, 200) }];
  try { session.setItem(NONE, JSON.stringify(l)); } catch { /* not kept */ }
  return !!hit;
}
