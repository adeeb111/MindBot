/* Money and documents, worked out exactly (the words themselves are in education/foundations-documents.json):
     tax on a price        "what is 13% HST on $200"            $26.00 tax, $226.00 in all
     tax out of a total    "$226 including 13% tax, before tax?" $200.00 before tax, $26.00 of it tax
     when a bill is due    "is the Acme invoice overdue?"       from the due date in your files (store.ts), counted
                                                                 from today; paid only when a file says so
   A tax rate is never assumed: rates differ by province and country and change over time, so the rate has to be said.
   Money is rounded to the cent once, at the end. */
import { factsFor, fileItems, sameEntity, type FileItem } from './store';

const money = (v: number, cur = '$') => `${cur}${v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const cents = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;
const TAX = '(?:hst|gst|pst|qst|vat|sales\\s+tax|tax)';
const AMT = '([$€£৳₹]?)\\s?(\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?|\\d+(?:\\.\\d+)?)';
const num = (s: string) => Number(s.replace(/,/g, ''));

/** Tax added to a price, or taken out of a total that includes it. Null when it isn't that kind of question. */
export function taxAnswer(text: string): string | null {
  const t = text.trim().replace(/[’`]/g, '\'').replace(/\s*\?+\s*$/, '');
  let m: RegExpExecArray | null;
  /* taken out: "$226 including 13% tax, how much before tax", "what is $113 before 13% HST" */
  if ((m = new RegExp(`${AMT}\\s+(?:including|incl\\.?|with|inc\\.?)\\s+(\\d+(?:\\.\\d+)?)\\s?%\\s+${TAX}\\b`, 'i').exec(t)) || (m = new RegExp(`${AMT}\\s+before\\s+(\\d+(?:\\.\\d+)?)\\s?%\\s+${TAX}\\b`, 'i').exec(t))) {
    const cur = m[1] || '$', total = num(m[2]), r = Number(m[3]) / 100;
    if (!(r > 0 && r < 1)) return null;
    const before = cents(total / (1 + r));
    return `${money(before, cur)} before tax; ${money(cents(total - before), cur)} of the ${money(total, cur)} is the ${m[3]}% tax.`;
  }
  /* added: "what is 13% HST on $200", "$200 plus 13% tax", "add 5% GST to $80" */
  if ((m = new RegExp(`(\\d+(?:\\.\\d+)?)\\s?%\\s+${TAX}\\s+(?:on|of|for)\\s+${AMT}`, 'i').exec(t))) return added(m[2], num(m[3]), Number(m[1]));
  if ((m = new RegExp(`${AMT}\\s+(?:plus|\\+|with|and)\\s+(\\d+(?:\\.\\d+)?)\\s?%\\s+${TAX}`, 'i').exec(t))) return added(m[1], num(m[2]), Number(m[3]));
  if ((m = new RegExp(`add\\s+(\\d+(?:\\.\\d+)?)\\s?%\\s+${TAX}\\s+to\\s+${AMT}`, 'i').exec(t))) return added(m[2], num(m[3]), Number(m[1]));
  /* a named tax with no rate: asked for, never assumed */
  if (new RegExp(`\\b(?:hst|gst|pst|qst|vat|sales\\s+tax)\\s+(?:on|of|for)\\s+${AMT}`, 'i').test(t) && !/%/.test(t)) return 'What rate? Sales tax differs by province and country, and changes over time, so I don\'t assume one. Say it like "13% HST on $200".';
  return null;
}
function added(cur: string, price: number, rate: number): string | null {
  if (!(rate > 0 && rate < 100)) return null;
  const tax = cents(price * rate / 100);
  return `${money(tax, cur || '$')} tax (${rate}% of ${money(price, cur || '$')}), so ${money(cents(price + tax), cur || '$')} in all.`;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
/** A date as a file writes it: 2026-12-15, December 15, 2026, 15 Dec 2026. */
export function dateOf(s: string): Date | null {
  let m = /\b(\d{4})-(\d{2})-(\d{2})\b/.exec(s);
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  m = /\b([a-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})\b/i.exec(s);
  if (m && MONTHS.includes(m[1].toLowerCase())) return new Date(Number(m[3]), MONTHS.indexOf(m[1].toLowerCase()), Number(m[2]));
  m = /\b(\d{1,2})\s+([a-z]{3})[a-z]*\.?\s+(\d{4})\b/i.exec(s);
  if (m && MONTHS.includes(m[2].toLowerCase())) return new Date(Number(m[3]), MONTHS.indexOf(m[2].toLowerCase()), Number(m[1]));
  return null;
}
const day = (d: Date) => d.toLocaleDateString('en-CA', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });

/** Paid, as far as the file holding the bill says: a paid line, or a balance of zero. */
function paidIn(file: string): FileItem | null {
  return fileItems().find(f => f.file === file && (/\bpaid\b|payment received/.test(f.rel) && !/un-?paid|to be paid/.test(f.o.toLowerCase()) || (/balance/.test(f.rel) && /^[$€£৳₹]?\s?0(?:\.0+)?$/.test(f.o.trim())))) ?? null;
}

/** "is the Acme invoice overdue?", "when is the Bolt bill due?", "how many days until the Acme invoice is due?" */
export function dueAnswer(text: string, now: Date): { text: string; cites: FileItem[] } | null {
  const t = text.trim().replace(/[’`]/g, '\'').replace(/\s*\?+\s*$/, '');
  const m = /^(?:is|was)\s+(?:the\s+|my\s+|our\s+)?(.+?)\s+(?:invoice|bill)\s+(?:overdue|late|past\s+due)$/i.exec(t)
    ?? /^when\s+is\s+(?:the\s+|my\s+|our\s+)?(.+?)\s+(?:invoice|bill)\s+due$/i.exec(t)
    ?? /^how\s+(?:many\s+days|long)\s+(?:until|till|before)\s+(?:the\s+|my\s+|our\s+)?(.+?)\s+(?:invoice|bill)\s+is\s+due$/i.exec(t);
  if (!m) return null;
  const who = m[1].trim();
  const due = factsFor('due date').filter(f => sameEntity(f.s, who) !== 'different' || f.file.toLowerCase().includes(who.toLowerCase()));
  if (!due.length) return null;
  if (new Set(due.map(f => f.file)).size > 1) return { text: `There's more than one ${who} bill in your files (${[...new Set(due.map(f => f.file))].join(', ')}). Which one?`, cites: due };
  const f = due[0], when = dateOf(f.o);
  if (!when) return { text: `${f.file} gives the due date as "${f.o}", which I can't read as a date.`, cites: [f] };
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()), days = Math.round((when.getTime() - today.getTime()) / 86_400_000);
  const paid = paidIn(f.file);
  if (paid) return { text: `It was due on ${day(when)}, and ${f.file} shows it paid ("${paid.evidence}").`, cites: [f, paid] };
  const owed = ' Nothing in your files shows it was paid.';
  if (days < 0) return { text: `Overdue by ${-days} day${days === -1 ? '' : 's'}: it was due on ${day(when)}.${owed}`, cites: [f] };
  if (days === 0) return { text: `It's due today, ${day(when)}.${owed}`, cites: [f] };
  return { text: `Due in ${days} day${days === 1 ? '' : 's'}, on ${day(when)}.${owed}`, cites: [f] };
}
