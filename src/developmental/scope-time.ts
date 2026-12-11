/* Scope and time as shapes instead of opaque strings (contracts.ts: Scope, Interval).
     "from 2019 to 2022"        { from: '2019-01-01', to: '2022-12-31' }
     "since March 2020"         { from: '2020-03-01' }
     "in 2025"                  { from: '2025-01-01', to: '2025-12-31' }
     "org:Acme; place:Ottawa"   { org: 'Acme', place: 'Ottawa' }
     "pdfbrick"                 { text: 'pdfbrick' }   (an older scope string, kept as it was)
   Every interval is checked: real dates, and the start never after the end. Nothing here guesses a date it was not
   told: an end that was not said stays open. */
import type { Interval, Scope } from '../contracts.ts';

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const MONTH_RX = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
/** A date as people write it: 2019-03-02, March 2019, 2 March 2019, March 2, 2019, 2019. */
export const DATE_RX = `(?:\\d{4}-\\d{2}-\\d{2}|\\d{1,2}\\s+${MONTH_RX}\\s+\\d{4}|${MONTH_RX}\\s+\\d{1,2},?\\s+\\d{4}|${MONTH_RX}\\s+\\d{4}|\\d{4})`;
const pad = (n: number) => String(n).padStart(2, '0');
const iso = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const monthOf = (w: string) => MONTHS.findIndex(m => m.startsWith(w.toLowerCase().slice(0, 3))) + 1;

/** Whether a string is a real calendar date written YYYY-MM-DD. */
export function isDate(s: unknown): s is string {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number);
  return m >= 1 && m <= 12 && d >= 1 && d <= lastDay(y, m);
}

/** The first and last day a written date covers ("2019" covers the whole year), or null when it is not a date. */
export function dateSpan(text: string): { from: string; to: string } | null {
  const t = text.trim().toLowerCase().replace(/,/g, '');
  let m: RegExpExecArray | null;
  if ((m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t))) { const d = `${m[1]}-${m[2]}-${m[3]}`; return isDate(d) ? { from: d, to: d } : null; }
  if ((m = /^(\d{4})$/.exec(t))) { const y = Number(m[1]); return { from: iso(y, 1, 1), to: iso(y, 12, 31) }; }
  if ((m = new RegExp(`^(${MONTH_RX})\\s+(\\d{4})$`).exec(t))) { const y = Number(m[2]), mo = monthOf(m[1]); return { from: iso(y, mo, 1), to: iso(y, mo, lastDay(y, mo)) }; }
  if ((m = new RegExp(`^(\\d{1,2})\\s+(${MONTH_RX})\\s+(\\d{4})$`).exec(t)) || (m = new RegExp(`^(${MONTH_RX})\\s+(\\d{1,2})\\s+(\\d{4})$`).exec(t))) {
    const [day, mon] = /^\d/.test(m[1]) ? [m[1], m[2]] : [m[2], m[1]];
    const d = iso(Number(m[3]), monthOf(mon), Number(day));
    return isDate(d) ? { from: d, to: d } : null;
  }
  return null;
}

/** An interval that holds together: real dates, at least one end, and the start not after the end. */
export function validInterval(i: unknown): i is Interval {
  if (!i || typeof i !== 'object') return false;
  const { from, to } = i as Interval;
  if (from === undefined && to === undefined) return false;
  if (from !== undefined && !isDate(from)) return false;
  if (to !== undefined && !isDate(to)) return false;
  return from === undefined || to === undefined || from <= to;
}

/* the ways a sentence names a time, compiled once (not on every call) */
const D = DATE_RX;
const INTERVAL_RX: [RegExp, (a: string, b?: string) => Interval | null][] = [
  [new RegExp(`\\bfrom\\s+(${D})\\s+(?:to|until|till|through|thru|-|–)\\s+(${D})\\b`, 'i'), (a, b) => both(a, b!)],
  [new RegExp(`\\bbetween\\s+(${D})\\s+and\\s+(${D})\\b`, 'i'), (a, b) => both(a, b!)],
  [new RegExp(`\\b(\\d{4})\\s*(?:-|–|to)\\s*(\\d{4})\\b`, 'i'), (a, b) => both(a, b!)],
  [new RegExp(`\\bsince\\s+(${D})\\b`, 'i'), a => { const s = dateSpan(a); return s ? { from: s.from } : null; }],
  [new RegExp(`\\b(?:from|starting(?:\\s+in)?)\\s+(${D})\\b(?!\\s+(?:to|until|till|through))`, 'i'), a => { const s = dateSpan(a); return s ? { from: s.from } : null; }],
  [new RegExp(`\\b(?:until|till|up\\s+to)\\s+(${D})\\b`, 'i'), a => { const s = dateSpan(a); return s ? { to: s.to } : null; }],
  [new RegExp(`\\b(?:in|on|during)\\s+(${D})\\b`, 'i'), a => dateSpan(a)],
];
/** The time a sentence names, as an interval, and the words that named it; null when it names none or the dates do
 *  not hold together ("from 2022 to 2019"). */
export function parseInterval(text: string): { interval: Interval; said: string } | null {
  /* (every way names a year, four digits in a row: a sentence without them names no time) */
  if (!/\d{4}/.test(text)) return null;
  for (const [r, make] of INTERVAL_RX) {
    const m = r.exec(text);
    if (!m) continue;
    const i = make(m[1], m[2]);
    return i && validInterval(i) ? { interval: i, said: m[0] } : null;
  }
  return null;
}
function both(a: string, b: string): Interval | null {
  const x = dateSpan(a), y = dateSpan(b);
  return x && y ? { from: x.from, to: y.to } : null;
}

/** An older `when` string read as an interval when it can be; otherwise null (the words stay as they were). */
export function intervalOf(when: string | undefined): Interval | null {
  if (!when) return null;
  const s = dateSpan(when);
  if (s) return s;
  return parseInterval(when)?.interval ?? null;
}

/** Where today falls against an interval: before it starts, during it, or after it ended. */
export function relation(i: Interval, today: string): 'before' | 'during' | 'after' {
  if (i.from && today < i.from) return 'before';
  if (i.to && today > i.to) return 'after';
  return 'during';
}
export const today = (now: Date) => iso(now.getFullYear(), now.getMonth() + 1, now.getDate());

/** An interval in words, as precise as it was said: "from 2019 to 2022", "since March 2020", "in 2025". */
export function intervalWords(i: Interval): string {
  const start = i.from ? startWords(i.from) : '', end = i.to ? endWords(i.to) : '';
  if (i.from && i.to) {
    if (start === end) return `in ${start}`;
    const y = i.from.slice(0, 4);
    if (i.from === `${y}-01-01` && i.to === `${y}-12-31`) return `in ${y}`;
    return `from ${start} to ${end}`;
  }
  return i.from ? `since ${start}` : `until ${end}`;
}
function startWords(d: string) {
  const [y, m, day] = d.split('-').map(Number);
  if (m === 1 && day === 1) return String(y);
  if (day === 1) return `${cap(MONTHS[m - 1])} ${y}`;
  return `${day} ${cap(MONTHS[m - 1])} ${y}`;
}
function endWords(d: string) {
  const [y, m, day] = d.split('-').map(Number);
  if (m === 12 && day === 31) return String(y);
  if (day === lastDay(y, m)) return `${cap(MONTHS[m - 1])} ${y}`;
  return `${day} ${cap(MONTHS[m - 1])} ${y}`;
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

const PART = 80;
const KEYS = ['org', 'place', 'project'] as const;
/** A scope as its parts. An object is checked (strings, short); a string is read: "org:Acme; place:Ottawa",
 *  "at Acme in Ottawa", "project Atlas"; what cannot be read stays as `text`, so an older scope string ("pdfbrick")
 *  keeps its meaning. undefined when there is nothing. */
export function parseScope(input: string | Scope | undefined | null): Scope | undefined {
  if (input === undefined || input === null) return undefined;
  if (typeof input === 'object') {
    const out: Scope = {};
    for (const k of [...KEYS, 'text'] as const) { const v = input[k]; if (typeof v === 'string' && v.trim() && v.length <= PART) out[k] = v.trim(); }
    return Object.keys(out).length ? out : undefined;
  }
  const s = String(input).trim().slice(0, 4 * PART);
  if (!s) return undefined;
  const out: Scope = {}, rest: string[] = [];
  if (/^[a-z]+\s*[:=]/i.test(s)) {
    for (const part of s.split(/\s*[;,|]\s*/)) {
      const m = /^([a-z]+)\s*[:=]\s*(.+)$/i.exec(part);
      const k = m?.[1].toLowerCase();
      const key = k === 'organisation' || k === 'organization' || k === 'company' ? 'org' : k === 'city' || k === 'country' || k === 'where' ? 'place' : k;
      if (m && (KEYS as readonly string[]).includes(key!) && m[2].length <= PART) out[key as typeof KEYS[number]] = m[2].trim();
      else if (m && key === 'text') rest.push(m[2].trim());
      else if (part) rest.push(part);
    }
  } else {
    let t = s, m: RegExpExecArray | null;
    const NAME = '(\\p{Lu}[\\p{L}\\p{N}.&\'-]*(?:\\s+\\p{Lu}[\\p{L}\\p{N}.&\'-]*){0,3})';
    if ((m = new RegExp(`\\b(?:on\\s+|for\\s+)?(?:the\\s+)?[Pp]roject\\s+${NAME}`, 'u').exec(t))
      || (m = new RegExp(`(?:\\b(?:on|for)\\s+)?(?:\\bthe\\s+)?${NAME}\\s+project\\b`, 'u').exec(t))) { out.project = m[1]; t = t.replace(m[0], ' '); }
    if ((m = new RegExp(`\\b(?:at|with|for)\\s+${NAME}`, 'u').exec(t))) { out.org = m[1]; t = t.replace(m[0], ' '); }
    if ((m = new RegExp(`\\bin\\s+${NAME}`, 'u').exec(t))) { out.place = m[1]; t = t.replace(m[0], ' '); }
    t = t.replace(/\s+/g, ' ').trim();
    if (t) rest.push(t);
  }
  if (rest.length) out.text = rest.join('; ').slice(0, PART);
  return Object.keys(out).length ? out : undefined;
}

/** A scope as one string for the older `scope` field: just the text when that is all there is (so an older scope
 *  string comes back unchanged), otherwise "org:Acme;place:Ottawa". parseScope reads it back the same. */
export function scopeString(scope: Scope | undefined): string | undefined {
  if (!scope) return undefined;
  const parts = KEYS.filter(k => scope[k]).map(k => `${k}:${scope[k]}`);
  if (!parts.length) return scope.text;
  if (scope.text) parts.push(`text:${scope.text}`);
  return parts.join(';');
}
