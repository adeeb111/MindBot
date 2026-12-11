/* Dates and numbers written for people, with the formatter for each locale and set of options made once. Each
   toLocaleString call builds a new Intl formatter, which costs far more than formatting itself; the same few call
   sites ask for the same few shapes, so the formatters are kept (a small, bounded set). */
import { onIdle } from './idle.ts';
const dates = new Map<string, Intl.DateTimeFormat>(), numbers = new Map<string, Intl.NumberFormat>();
/* a quiet spell lets them go (idle.ts): they are made again on the next turn that needs one */
onIdle(() => { dates.clear(); numbers.clear(); });
const MAX = 64;
/** What `date.toLocaleDateString(locale, o)` or `toLocaleTimeString` gives, when `o` names the fields to show. */
export function dateText(d: Date | number, locale: string, o?: Intl.DateTimeFormatOptions): string {
  const k = `${locale}|${o ? JSON.stringify(o) : ''}`;
  let f = dates.get(k);
  if (!f) { if (dates.size >= MAX) dates.clear(); f = new Intl.DateTimeFormat(locale, o); dates.set(k, f); }
  return f.format(d);
}
/** What `n.toLocaleString(locale, o)` gives. */
export function numText(n: number, locale: string, o?: Intl.NumberFormatOptions): string {
  const k = `${locale}|${o ? JSON.stringify(o) : ''}`;
  let f = numbers.get(k);
  if (!f) { if (numbers.size >= MAX) numbers.clear(); f = new Intl.NumberFormat(locale, o); numbers.set(k, f); }
  return f.format(n);
}
