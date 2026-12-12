/* Percent, worked out (shared core: every app's Ask needs it; LifeThrift before interest): the change from one number
   to another, what share one is of another, a number from its share, and a number raised or lowered by a percent.
   "15% of 240" and "20% off 50" are sums (calc.ts). Each answer shows how it was worked out. Loaded only when a
   message says percent (chat.ts). */

const NUM = '(-?\\d[\\d,]*(?:\\.\\d+)?)';
const n = (s: string) => Number(s.replace(/,/g, ''));
/* a number as people write it: at most 2 decimals, no trailing zeros, thousands with commas */
const fmt = (x: number) => (Math.abs(x) >= 1000 ? x.toLocaleString('en-US', { maximumFractionDigits: 2 }) : String(Math.round(x * 100) / 100));

/** The answer to a percent question, or null when the message is not one this works out. */
export function percentOf(text: string): string | null {
  const t = text.trim().toLowerCase().replace(/[?!.]+$/, '').replace(/\bper\s*cent\b|\bpct\b/g, '%').replace(/\s*%/g, '%').replace(/\s+/g, ' ');
  let m: RegExpExecArray | null;
  /* "percent change from 80 to 100", "% increase from 80 to 100", "what is the change from 80 to 100 in %" */
  if ((m = new RegExp(`(?:%\\s*|percent(?:age)?\\s*)?(?:change|increase|decrease|difference|rise|drop|growth|fall)\\s+(?:in\\s+%\\s+)?from\\s+${NUM}\\s+to\\s+${NUM}`).exec(t))
    || (m = new RegExp(`from\\s+${NUM}\\s+to\\s+${NUM}\\s+(?:is\\s+)?(?:what|how\\s+much)\\s*(?:%|percent)`).exec(t))
    || (m = new RegExp(`(?:by\\s+)?(?:what|how\\s+many)\\s*%\\s+(?:did|does|is)?\\s*(?:it\\s+)?(?:go\\s+)?(?:up|down|rise|fall|increase|decrease|change)\\s+from\\s+${NUM}\\s+to\\s+${NUM}`).exec(t))) {
    const a = n(m[1]), b = n(m[2]);
    if (a === 0) return `From 0 the change can't be a percent: there is nothing to compare it with. It went up by ${fmt(b)}.`;
    const p = (b - a) / Math.abs(a) * 100;
    if (p === 0) return `No change: ${fmt(a)} to ${fmt(b)} is 0%.`;
    return `From ${fmt(a)} to ${fmt(b)} is ${p > 0 ? 'a rise' : 'a fall'} of ${fmt(Math.abs(p))}% (${fmt(Math.abs(b - a))} ${p > 0 ? 'more' : 'less'}, divided by ${fmt(Math.abs(a))}).`;
  }
  /* "what percent is 30 of 120", "30 is what % of 120", "30 out of 120 as a percent", "what share of 120 is 30" */
  if ((m = new RegExp(`what\\s*(?:%|percent(?:age)?|share|part|fraction)\\s+(?:is|are)\\s+${NUM}\\s+(?:of|out\\s+of)\\s+${NUM}`).exec(t))
    || (m = new RegExp(`^${NUM}\\s+(?:is|are)\\s+what\\s*(?:%|percent(?:age)?|share)\\s+of\\s+${NUM}`).exec(t))
    || (m = new RegExp(`^(?:what\\s+is\\s+)?${NUM}\\s+(?:out\\s+of|of)\\s+${NUM}\\s+(?:as\\s+an?\\s+|in\\s+)?(?:%|percent(?:age)?)`).exec(t))
    || (m = new RegExp(`what\\s+share\\s+is\\s+${NUM}\\s+of\\s+${NUM}`).exec(t))) {
    const a = n(m[1]), b = n(m[2]);
    if (b === 0) return `A share of 0 can't be worked out: nothing is divided by 0.`;
    return `${fmt(a)} is ${fmt(a / b * 100)}% of ${fmt(b)} (${fmt(a)} divided by ${fmt(b)}, times 100).`;
  }
  {
    const s = new RegExp(`what\\s*(?:%|percent)\\s+of\\s+${NUM}\\s+(?:is|are)\\s+${NUM}`).exec(t);
    if (s) { const b = n(s[1]), a = n(s[2]); return b === 0 ? 'A share of 0 can\'t be worked out: nothing is divided by 0.' : `${fmt(a)} is ${fmt(a / b * 100)}% of ${fmt(b)} (${fmt(a)} divided by ${fmt(b)}, times 100).`; }
  }
  /* "30 is 20% of what", "20% of what is 30", "30 is 20% of which number" */
  if ((m = new RegExp(`^${NUM}\\s+(?:is|are)\\s+${NUM}%\\s+of\\s+(?:what|which(?:\\s+number)?)`).exec(t))) {
    const a = n(m[1]), p = n(m[2]);
    return p === 0 ? '0% of any number is 0, so that can\'t be worked out.' : `${fmt(a)} is ${fmt(p)}% of ${fmt(a / p * 100)} (${fmt(a)} divided by ${fmt(p)}%).`;
  }
  if ((m = new RegExp(`${NUM}%\\s+of\\s+(?:what|which(?:\\s+number)?)\\s+(?:is|are|gives|makes)\\s+${NUM}`).exec(t))) {
    const p = n(m[1]), a = n(m[2]);
    return p === 0 ? '0% of any number is 0, so that can\'t be worked out.' : `${fmt(p)}% of ${fmt(a / p * 100)} is ${fmt(a)} (${fmt(a)} divided by ${fmt(p)}%).`;
  }
  /* "increase 80 by 15%", "decrease 200 by 10 percent", "80 increased by 15%" */
  if ((m = new RegExp(`(increase|raise|decrease|reduce|lower|cut)\\s+${NUM}\\s+by\\s+${NUM}%`).exec(t))
    || (m = new RegExp(`${NUM}\\s+(increased|raised|decreased|reduced|lowered|cut)\\s+by\\s+${NUM}%`).exec(t))) {
    const [verb, a, p] = /^\d|^-/.test(m[1]) ? [m[2], n(m[1]), n(m[3])] : [m[1], n(m[2]), n(m[3])];
    const up = /^(?:increase|raise)/.test(verb), r = a * (1 + (up ? p : -p) / 100);
    return `${fmt(a)} ${up ? 'raised' : 'lowered'} by ${fmt(p)}% is ${fmt(r)} (${fmt(a)} ${up ? '+' : '−'} ${fmt(Math.abs(r - a))}).`;
  }
  /* "the price after 20% off is 40, what was it before" */
  if ((m = new RegExp(`after\\s+${NUM}%\\s+(off|discount|less|more|added|tax|increase|decrease)\\s+(?:it\\s+)?(?:is|was|costs?|came\\s+to)\\s+${NUM}`).exec(t)) && /\bbefore|original|first|start/.test(t)) {
    const p = n(m[1]), up = /more|added|tax|increase/.test(m[2]), a = n(m[3]), f = 1 + (up ? p : -p) / 100;
    if (f <= 0) return 'Nothing is left after 100% off, so what it was before can\'t be worked out.';
    return `Before ${fmt(p)}% ${up ? 'more' : 'off'} it was ${fmt(a / f)} (${fmt(a)} divided by ${fmt(f)}).`;
  }
  return null;
}
