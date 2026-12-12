/* Sums, comparisons and payments from amounts in your files ("the rent plus the deposit", "did I pay Acme?"), apart
   from reason.ts so it is loaded only when a message asks one (chat.ts). */
import { compose } from './compose';
import { factsFor } from './store';
import { factsOf as factsOfDoc, sameName } from './ontology';
import type { Doc } from './find';

interface FileLine { name: string; path: string; where: string; text: string }
/** The amount the files give for a thing ("rent" -> "The monthly rent is $1,600." -> 1600), from the store (store.ts),
 *  with the line it came from. */
function amountOf(thing: string, docs: Doc[] = []): { v: number; cur: string; at: FileLine } | null {
  const w = thing.replace(/^(?:the|my|our)\s+/i, '').trim();
  /* "the Acme invoice": the one document of that kind from that name, and its total */
  const kw = /^(.+?)\s+(invoice|bill|receipt|quote|estimate)$/i.exec(w) ?? /^(invoice|bill|receipt|quote|estimate)\s+(?:from|for|to)\s+(.+)$/i.exec(w);
  if (kw && docs.length) {
    const [who, kind] = /^(?:invoice|bill|receipt|quote|estimate)$/i.test(kw[1]) ? [kw[2], kw[1]] : [kw[1], kw[2]];
    const k = ({ bill: 'invoice', estimate: 'quote' } as Record<string, string>)[kind.toLowerCase()] ?? kind.toLowerCase(), first = sameName(who).split(' ')[0];
    const fits = docs.map(d => ({ d, f: factsOfDoc(d) })).filter(x => x.f.kind === k && x.f.total && x.f.parties.some(p => sameName(p).split(' ')[0] === first));
    if (fits.length === 1) {
      const { d, f } = fits[0], u = d.units.find(x => x.where === f.total!.where);
      return { v: f.total!.value, cur: f.total!.currency || '$', at: { name: d.name, path: d.path, where: f.total!.where, text: u?.text ?? '' } };
    }
  }
  for (const f of factsFor(w)) {
    const m = /([$\u20ac£\u09f3\u20b9¥])\s?(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?)/.exec(f.o);
    if (m && f.source.from === 'file') return { v: Number(m[2].replace(/,/g, '')), cur: m[1], at: { name: f.file, path: f.source.path, where: f.source.where, text: f.evidence } };
  }
  return null;
}

/** Sums and comparisons of amounts named in your files: "the rent plus the deposit", "which is more, the rent or
 *  the deposit?", "is the deposit bigger than the rent?". Each amount is the file's own, with where it is. */
export function fileMath(text: string, docs: Doc[] = []): { text: string; cites: FileLine[] } | null {
  const t = text.trim().replace(/[\u2019`]/g, '\'').replace(/\?+\s*$/, '').trimEnd();
  let m: RegExpExecArray | null, op: '+' | '-' | 'cmp' | 'cmp-big' | 'cmp-small' | null = null, a = '', b = '';
  if ((m = /^(?:what(?:'s|\s+is)\s+|how\s+much\s+is\s+)?(?:the\s+)?(.+?)\s+(?:plus|and|\+)\s+(?:the\s+)?(.+?)(?:\s+(?:together|combined|in\s+total|altogether))?$/i.exec(t)) && /plus|\+|together|combined|total|altogether/i.test(t)) { op = '+'; [a, b] = [m[1], m[2]]; }
  else if ((m = /^(?:what(?:'s|\s+is)\s+)?(?:the\s+)?(?:difference\s+between\s+)?(?:the\s+)?(.+?)\s+(?:minus|and|-)\s+(?:the\s+)?(.+)$/i.exec(t)) && /minus|difference/i.test(t)) { op = '-'; [a, b] = [m[1], m[2]]; }
  else if ((m = /^which\s+is\s+(?:more|bigger|higher|larger|less|smaller|lower|cheaper)\s*,?\s+(?:the\s+)?(.+?)\s+or\s+(?:the\s+)?(.+)$/i.exec(t))) { op = /less|smaller|lower|cheaper/i.test(t) ? 'cmp-small' : 'cmp-big'; [a, b] = [m[1], m[2]]; }
  else if ((m = /^is\s+(?:the\s+)?(.+?)\s+(more|bigger|higher|larger|less|smaller|lower|cheaper)\s+than\s+(?:the\s+)?(.+)$/i.exec(t))) { op = /less|smaller|lower|cheaper/i.test(m[2]) ? 'cmp-small' : 'cmp-big'; [a, b] = [m[1], m[3]]; op = op === 'cmp-big' ? 'cmp' : op; }
  if (!op) return null;
  const x = amountOf(a, docs), y = amountOf(b, docs);
  if (!x || !y) return null;
  if (x.cur !== y.cur) return { text: `They're in different currencies (${x.cur} and ${y.cur}), so I won't add or compare them.`, cites: [x.at, y.at] };
  const name = (s: string) => s.replace(/^(?:the|my|our)\s+/i, '');
  const plan = (o: 'sum' | 'difference' | 'more' | 'less' | 'is-more' | 'is-less') => ({ text: compose({ say: 'amounts', op: o, a: { label: name(a), v: x.v }, b: { label: name(b), v: y.v }, unit: x.cur }), cites: [x.at, y.at] });
  if (op === '+') return plan('sum');
  if (op === '-') return plan('difference');
  if (op === 'cmp') return plan('is-more');
  if (op === 'cmp-small' && /^is\s/i.test(t)) return plan('is-less');
  return plan(op === 'cmp-big' ? 'more' : 'less');
}

/** "did I pay Acme?", "is the Acme invoice paid?": yes only when a file says it was paid; a bill is not a payment. */
export function paidOf(text: string, lines: FileLine[]): { text: string; cites: FileLine[] } | null {
  const t = text.trim().replace(/\?+\s*$/, '').trimEnd();
  const m = /^(?:did\s+(?:i|we)\s+(?:already\s+)?pay|have\s+(?:i|we)\s+paid|is\s+(?:the\s+)?(.+?)\s+(?:invoice|bill)\s+paid|was\s+(?:the\s+)?(.+?)\s+(?:invoice|bill)\s+paid)\s*(?:the\s+)?(.*?)(?:\s+(?:invoice|bill))?$/i.exec(t);
  if (!m) return null;
  const who = (m[1] ?? m[2] ?? m[3] ?? '').trim();
  if (!who) return null;
  const re = new RegExp(`\\b${who.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i');
  const files = [...new Set(lines.filter(l => re.test(l.text) || re.test(l.name)).map(l => l.path))];
  if (!files.length) return null;
  const inFiles = lines.filter(l => files.includes(l.path));
  /* the line that shows the payment best: "Paid to Acme Ltd" or "Amount paid: $1,200.00" before a bare "Receipt" */
  const shows = inFiles.filter(l => /\b(?:paid(?:\s+in\s+full)?|payment\s+received|receipt|balance(?:\s+due)?:?\s*[$\u20ac£]?\s*0(?:\.00)?\b)/i.test(l.text) && !/\bun-?paid\b|amount\s+due|to\s+be\s+paid/i.test(l.text));
  const worth = (l: FileLine) => (/\b(?:paid|payment\s+received)\b/i.test(l.text) ? 2 : 0) + (re.test(l.text) ? 2 : 0) + (/[$\u20ac£\u09f3\u20b9¥]\s?\d|\d[.,]\d{2}\b/.test(l.text) ? 1 : 0);
  const paid = shows.sort((a, b) => worth(b) - worth(a))[0];
  if (paid) {
    /* and how much, from the same file, when the best line doesn't say */
    const much = /\d/.test(paid.text) ? null : inFiles.find(l => l.path === paid.path && /\bpaid\b/i.test(l.text) && /[$\u20ac£\u09f3\u20b9¥]\s?\d|\d[.,]\d{2}\b/.test(l.text));
    return { text: `Yes: ${paid.name} says "${paid.text}"${much ? ` and "${much.text}"` : ''}.`, cites: much ? [paid, much] : [paid] };
  }
  const due = inFiles.find(l => /amount\s+due|balance\s+due|total\s+due|due\s+date/i.test(l.text)) ?? inFiles[0];
  return { text: `Nothing in your files shows a payment. ${due.name} only shows the bill: "${due.text}". A bill isn't a payment.`, cites: [due] };
}
