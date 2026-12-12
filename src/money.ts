/* Money questions, read but never worked out here (the words are in education/foundations-money.json):
     an amount as people write it   "$1,250.50", "Tk 10k", "৳1,50,000", "1.5 lakh", "₹2 crore", "CAD 40"
     a stretch of time              "last month", "this year", "since January", "in March", "past 30 days"
     what kind of question          spend, afford, due, refund, goal, sent home
     a yearly limit                 "what is the TFSA limit for 2026": from money-rules.json, with its year and source
   The answer to a question about the person's own money comes from the app (Host.money: LifeThrift's own sums, in
   whole cents), never from MindBot: MindBot reads the question and words the answer, short answer first, then why.
   Without that host part, a personal money question is not taken. A yearly figure is told only for a year that is
   listed, always with its source and a nudge to check it: limits change and MindBot does not guess. */
import { host, type MoneyQuestion, type MoneySaid } from './host';

export type { MoneyQuestion, MoneySaid };

/** Currency code by how people write it. "$" alone is dollars of an unknown country: '$'. */
const CUR: [RegExp, string][] = [
  [/^(?:us\$|usd)$/i, 'USD'], [/^(?:c\$|ca\$|cad)$/i, 'CAD'], [/^\$$/, '$'],
  [/^(?:tk\.?|taka|bdt|৳)$/i, 'BDT'], [/^(?:rs\.?|inr|₹|rupees?)$/i, 'INR'],
  [/^(?:£|gbp|pounds?)$/i, 'GBP'], [/^(?:€|eur|euros?)$/i, 'EUR'], [/^dollars?$/i, '$'],
];
const curOf = (s: string | undefined) => (s ? CUR.find(([r]) => r.test(s.trim()))?.[1] : undefined) ?? null;
const SCALE: Record<string, number> = { k: 1e3, thousand: 1e3, m: 1e6, million: 1e6, lakh: 1e5, lakhs: 1e5, lac: 1e5, crore: 1e7, crores: 1e7, cr: 1e7 };
const BEFORE = '(us\\$|c\\$|ca\\$|usd|cad|bdt|inr|gbp|eur|tk\\.?|rs\\.?|[$৳₹£€])';
const AFTER = '(taka|rupees?|dollars?|pounds?|euros?|usd|cad|bdt|inr|gbp|eur)';
/* 1,250.50 · 1,50,000 (Indian grouping) · 1250 · .5 */
const NUM = '(\\d{1,3}(?:,\\d{2,3})+(?:\\.\\d+)?|\\d+(?:\\.\\d+)?|\\.\\d+)';
const MULT = '(k|m|thousand|million|lakhs?|lac|crores?|cr)?';
const AMOUNT = new RegExp(`(?:${BEFORE}\\s?)?${NUM}\\s?${MULT}\\b(?:\\s?${AFTER}\\b)?`, 'gi');

export interface Amount { /** in hundredths (cents, paisa) so sums stay exact */ minor: number; currency: string | null; said: string }

/** Every amount in the text, as written. A bare number with no currency and no scale ("3 times") is not an amount. */
export function amountsIn(text: string): Amount[] {
  const out: Amount[] = [];
  for (const m of text.matchAll(AMOUNT)) {
    const [said, before, num, mult, after] = m;
    if (!before && !mult && !after) continue;
    /* "2025" after a currency is still money; a bare "m" on a year is not ("in 2026 m…") */
    const n = Number(num.replace(/,/g, '')) * (mult ? SCALE[mult.toLowerCase()] : 1);
    if (!Number.isFinite(n)) continue;
    out.push({ minor: Math.round(n * 100), currency: curOf(before) ?? curOf(after), said: said.trim() });
  }
  return out;
}
export const amountOf = (text: string): Amount | null => amountsIn(text)[0] ?? null;

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const monthIx = (s: string) => MONTHS.findIndex(m => m.startsWith(s.toLowerCase().slice(0, 3)) && s.length >= 3 && m.startsWith(s.toLowerCase()));
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

export interface Period { from: Date; /** exclusive */ to: Date; said: string }

/** The stretch of time a question names, counted on this device's clock. Null when it names none. */
export function periodOf(text: string, now: Date): Period | null {
  const t = text.toLowerCase(), today = startOfDay(now), y = now.getFullYear(), mo = now.getMonth();
  const day = (n: number) => new Date(today.getFullYear(), today.getMonth(), today.getDate() + n);
  let m: RegExpExecArray | null;
  if (/\btoday\b/.test(t)) return { from: today, to: day(1), said: 'today' };
  if (/\byesterday\b/.test(t)) return { from: day(-1), to: today, said: 'yesterday' };
  if ((m = /\b(?:past|last)\s+(\d{1,3})\s+days?\b/.exec(t))) return { from: day(-Number(m[1]) + 1), to: day(1), said: `the past ${m[1]} days` };
  if (/\bthis\s+week\b/.test(t)) { const s = day(-((now.getDay() + 6) % 7)); return { from: s, to: day(1), said: 'this week' }; }
  if (/\blast\s+week\b/.test(t)) { const s = day(-((now.getDay() + 6) % 7) - 7); return { from: s, to: new Date(s.getFullYear(), s.getMonth(), s.getDate() + 7), said: 'last week' }; }
  if (/\bthis\s+month\b/.test(t)) return { from: new Date(y, mo, 1), to: day(1), said: 'this month' };
  if (/\blast\s+month\b/.test(t)) return { from: new Date(y, mo - 1, 1), to: new Date(y, mo, 1), said: 'last month' };
  if (/\bthis\s+year\b/.test(t)) return { from: new Date(y, 0, 1), to: day(1), said: 'this year' };
  if (/\blast\s+year\b/.test(t)) return { from: new Date(y - 1, 0, 1), to: new Date(y, 0, 1), said: 'last year' };
  if ((m = /\bsince\s+(\d{4})-(\d{2})-(\d{2})\b/.exec(t))) return { from: new Date(+m[1], +m[2] - 1, +m[3]), to: day(1), said: `since ${m[1]}-${m[2]}-${m[3]}` };
  /* a month without a year is the latest one that has begun: "since March" in January means last March */
  if ((m = /\b(since|in|during)\s+([a-z]{3,9})\.?(?:\s+(\d{4}))?\b/.exec(t)) && monthIx(m[2]) >= 0) {
    const i = monthIx(m[2]), yr = m[3] ? Number(m[3]) : (i > mo ? y - 1 : y), from = new Date(yr, i, 1);
    const name = MONTHS[i][0].toUpperCase() + MONTHS[i].slice(1) + (m[3] || yr !== y ? ` ${yr}` : '');
    return m[1] === 'since' ? { from, to: day(1), said: `since ${name}` } : { from, to: new Date(yr, i + 1, 1), said: `in ${name}` };
  }
  if ((m = /\b(?:in|during|for)\s+(\d{4})\b/.exec(t)) && Number(m[1]) > 1900 && Number(m[1]) <= y + 1) return { from: new Date(+m[1], 0, 1), to: new Date(+m[1] + 1, 0, 1), said: `in ${m[1]}` };
  return null;
}

/* Which kind of money question, by its plain words. Checked in this order: the first that fits wins. */
const KINDS: [MoneyQuestion['kind'], RegExp][] = [
  ['sent-home', /\b(?:sent|send|remit(?:ted|tance)?s?)\b.*\b(?:home|family|bangladesh|india|back\s+home|abroad)\b|\bremittances?\b/i],
  ['refund', /\b(?:refunds?|refunded|money\s+back|reimburs\w*)\b/i],
  ['due', /\b(?:due|owe|owing|bills?\s+(?:this|next|coming)|upcoming\s+(?:bills?|payments?)|pay\s+next)\b/i],
  ['afford', /\b(?:can|could)\s+i\s+afford\b|\bafford(?:able)?\b|\bis\s+it\s+ok(?:ay)?\s+to\s+(?:buy|spend)\b/i],
  ['goal', /\b(?:goal|saving\s+for|save\s+for|on\s+track|how\s+far\s+(?:off|from))\b/i],
  ['spend', /\b(?:spen[dt]|spending|cost\s+me|paid\s+for|how\s+much\s+(?:on|at|for)|went\s+on)\b/i],
];
/* "my", "I", "me": the person's own money, not a general question */
const MINE = /\b(?:i|i'm|i've|me|my|mine|we|our|us)\b/i;

/** A question about the person's own money, read into its parts. Null when it isn't one. */
export function moneyQuestion(text: string, now: Date): MoneyQuestion | null {
  const t = text.replace(/[’`]/g, '\'');
  if (!MINE.test(t)) return null;
  const k = KINDS.find(([, r]) => r.test(t));
  if (!k) return null;
  /* what it is about: "on coffee", "at the grocery store", "for the car" (the app matches it to its own categories and shops) */
  const about = /\b(?:on|at|for|to)\s+(?:the\s+|my\s+)?([\p{L}][\p{L}\p{N}&' -]{1,30}?)(?=\s+(?:last|this|since|in|during|for|past|so\s+far|today|yesterday)\b|\s*[?.!]?\s*$)/iu.exec(t)?.[1]?.trim();
  const amount = amountOf(t), period = periodOf(t, now);
  return { kind: k[0], said: text.trim(), ...(amount ? { amount: { minor: amount.minor, currency: amount.currency } } : {}), ...(period ? { from: period.from, to: period.to, when: period.said } : {}), ...(about && !/^(?:it|that|this|me|them)$/i.test(about) ? { about } : {}) };
}

/** An answer in MindBot's shape: the short answer first, then why, in at most three short lines. */
export function moneyWords(s: MoneySaid): string {
  const why = (s.why ?? []).filter((w): w is string => !!w).slice(0, 3);
  return [s.answer.trim(), ...why.map(w => `· ${w.trim()}`), ...(s.check ? [s.check.trim()] : [])].join('\n');
}

/** The person's own money question, answered by the app. Null when it isn't one, or the app has no money part. */
export async function moneyAnswer(text: string, now: Date): Promise<string | null> {
  const ask = host().money;
  if (!ask) return null;
  const q = moneyQuestion(text, now);
  if (!q) return null;
  const said = await ask(q).catch(() => null);
  return said ? moneyWords(said) : null;
}

type Rule = { id: string; name: string; words: string[]; unit: string; years: Record<string, number>; source: string; checked: string };
/* loaded on the first limit question only, like the packages (general.ts) */
let rules: Rule[] | undefined;
const rulesNow = async () => (rules ??= ((await import('./money-rules.json', { with: { type: 'json' } })).default as unknown as { rules: Rule[] }).rules);
const money = (v: number) => `$${v.toLocaleString('en-US')}`;

/** "what is the TFSA limit for 2026", "RRSP max 2025": a listed yearly figure, with its year and source. Room left
 *  ("how much TFSA room do I have") is the person's own and goes to the app. */
export async function ruleAnswer(text: string, now: Date): Promise<string | null> {
  const t = text.toLowerCase();
  if (!/\b(?:limit|max(?:imum)?|cap|annual|yearly|how\s+much\s+can\s+(?:i|you|one)\s+(?:put|contribute|add))\b/.test(t)) return null;
  if (/\b(?:room|left|unused|do\s+i\s+have)\b/.test(t)) return null;
  const r = (await rulesNow()).find(r => r.words.some(w => new RegExp(`\\b${w}\\b`, 'i').test(t)));
  if (!r) return null;
  const year = Number(/\b(20\d{2})\b/.exec(t)?.[1] ?? now.getFullYear()), v = r.years[String(year)] ?? r.years.any;
  if (v === undefined) return `I don't have the ${r.name} for ${year}: it isn't published, or I wasn't given it, and I don't guess. canada.ca has the current figure.`;
  return `${money(v)} ${r.unit}${r.years.any === undefined ? ` for ${year}` : ''}.\n· ${r.source}, checked ${r.checked}.\nLimits change, so check canada.ca before you rely on it.`;
}
