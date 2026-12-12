/* Days worked out from today ("what's the date tomorrow?", "what day will it be in 10 days?", "what day of the week
   is Christmas?"), apart from reason.ts so it is loaded only when a message asks about a day (chat.ts). */
import { HOLIDAY, MONTHS } from './reason';
import { dateText } from './fmt';

/** "what's the date tomorrow?", "what day was yesterday?", "what day will it be in 10 days?", "what day of the week
 *  was 2026-01-01?", "what date was 3 weeks ago?": worked out from today on this device's clock. */
export function dayOf(text: string, now: Date): string | null {
  const t = text.trim().toLowerCase().replace(/[\u2019`]/g, '\'').replace(/\?+\s*$/, '').trim();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const at = (n: number) => new Date(today.getFullYear(), today.getMonth(), today.getDate() + n);
  const long = (d: Date) => dateText(d, 'en-CA', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  let m: RegExpExecArray | null;
  /* tomorrow, yesterday, the day after tomorrow */
  const REL: Record<string, number> = { tomorrow: 1, yesterday: -1, 'the day after tomorrow': 2, 'the day before yesterday': -2, today: 0 };
  const rel = '(today|tomorrow|yesterday|the day after tomorrow|the day before yesterday)';
  if ((m = new RegExp(`^(?:what(?:'s|\\s+is|\\s+was|\\s+will\\s+be)\\s+)?(?:the\\s+)?(?:date|day)\\s+(?:is\\s+|was\\s+|will\\s+be\\s+)?${rel}$`).exec(t))
    || (m = new RegExp(`^what(?:'s|\\s+is|\\s+was)\\s+${rel}(?:'s)?\\s+(?:date|day)$`).exec(t))
    || (m = new RegExp(`^what\\s+(?:date|day)\\s+(?:is|was|will\\s+be|will)\\s+(?:it\\s+)?${rel}(?:\\s+be)?$`).exec(t))) {
    const k = m[1], d = at(REL[k]);
    if (k === 'today') return null;
    return `${k[0].toUpperCase()}${k.slice(1)} ${REL[k] < 0 ? 'was' : 'is'} ${long(d)}.`;
  }
  /* in 10 days, 3 weeks ago, 2 days from now */
  const UNIT: Record<string, number> = { day: 1, days: 1, week: 7, weeks: 7 };
  if ((m = /^what\s+(?:date|day)\s+(?:is|was|will)\s+(?:it\s+)?(?:be\s+)?(?:in\s+(\d{1,4})\s+(days?|weeks?)|(\d{1,4})\s+(days?|weeks?)\s+(from\s+(?:now|today)|ago))$/.exec(t))
    || (m = /^what(?:'s|\s+is|\s+was)\s+the\s+date\s+(?:in\s+(\d{1,4})\s+(days?|weeks?)|(\d{1,4})\s+(days?|weeks?)\s+(from\s+(?:now|today)|ago))$/.exec(t))) {
    const n = Number(m[1] ?? m[3]) * UNIT[m[2] ?? m[4]], back = m[5] === 'ago', d = at(back ? -n : n);
    return `${back ? `${m[3]} ${m[4]} ago was` : `${m[1] ? `In ${m[1]} ${m[2]}` : `${m[3]} ${m[4]} from now`} it will be`} ${long(d)}.`.replace(/^(\d)/, x => x);
  }
  /* what day of the week is / was / will a date be */
  if ((m = /^what\s+day(?:\s+of\s+the\s+week)?\s+(?:is|was|will\s+be|falls\s+on|does)\s+(.+?)(?:\s+(?:be|fall\s+on|on))?$/.exec(t)) || (m = /^(?:on\s+)?what\s+day\s+(?:is|was)\s+(.+)$/.exec(t))) {
    const d = dateOfWords(m[1], today);
    if (!d) return null;
    const verb = d < today ? 'was' : d > today ? 'will be' : 'is';
    return `${long(d).replace(/^(\w+), (.+)$/, '$2')} ${verb} a ${dateText(d, 'en-CA', { weekday: 'long' })}.`;
  }
  return null;
}
/* "2026-01-01", "Jan 1 2027", "1 January 2027", "March 3" (this year) */
function dateOfWords(w: string, today: Date): Date | null {
  const s = w.trim().replace(/^the\s+/, '').replace(/,/g, '');
  let m: RegExpExecArray | null, y: number, mo: number, d: number;
  const h = HOLIDAY[s.replace(/\s+(?:this|next)\s+year$/, '')] ?? HOLIDAY[s.replace(/\s+day$/, '')];
  if (h) { const t0 = new Date(today.getFullYear(), h[0] - 1, h[1]); return t0 < today || /next year$/.test(s) ? new Date(today.getFullYear() + 1, h[0] - 1, h[1]) : t0; }
  if ((m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s))) [y, mo, d] = [+m[1], +m[2], +m[3]];
  else if ((m = /^([a-z]{3})[a-z]*\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:\s+(\d{4}))?$/.exec(s)) && MONTHS.includes(m[1])) [y, mo, d] = [m[3] ? +m[3] : today.getFullYear(), MONTHS.indexOf(m[1]) + 1, +m[2]];
  else if ((m = /^(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?([a-z]{3})[a-z]*(?:\s+(\d{4}))?$/.exec(s)) && MONTHS.includes(m[2])) [y, mo, d] = [m[3] ? +m[3] : today.getFullYear(), MONTHS.indexOf(m[2]) + 1, +m[1]];
  else return null;
  const out = new Date(y, mo - 1, d);
  return out.getMonth() === mo - 1 && out.getDate() === d ? out : null;
}

