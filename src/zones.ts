/* Time zones, worked out (shared core): the time now in a place, its UTC offset (and the other one in summer or winter),
   the difference between two places, and a time in one place said in another. Nothing is stored here: the zones and
   their rules are the IANA time zone database that every browser and Node already carry (Intl). A place is found by
   the city a zone is named after (America/Toronto, Asia/Dhaka), or by the few other cities below. A place it can't
   find, or an abbreviation that means more than one zone (IST, CST, BST), is said so: never guessed. Loaded only when
   a message asks about a time in a place (chat.ts). */

/* Cities that are not a zone's own name, each with the zone it keeps (IANA tz database: zone1970.tab and the
   "backward" links). Only places whose zone is not in doubt. */
const ALSO: Record<string, string> = {
  ottawa: 'America/Toronto', montreal: 'America/Toronto', quebec: 'America/Toronto', 'quebec city': 'America/Toronto',
  washington: 'America/New_York', boston: 'America/New_York', atlanta: 'America/New_York', miami: 'America/New_York', philadelphia: 'America/New_York',
  'san francisco': 'America/Los_Angeles', seattle: 'America/Los_Angeles', 'las vegas': 'America/Los_Angeles', calgary: 'America/Edmonton',
  dallas: 'America/Chicago', houston: 'America/Chicago', austin: 'America/Chicago', minneapolis: 'America/Chicago', winnipeg: 'America/Winnipeg',
  delhi: 'Asia/Kolkata', 'new delhi': 'Asia/Kolkata', mumbai: 'Asia/Kolkata', bangalore: 'Asia/Kolkata', bengaluru: 'Asia/Kolkata', chennai: 'Asia/Kolkata', calcutta: 'Asia/Kolkata',
  beijing: 'Asia/Shanghai', shenzhen: 'Asia/Shanghai', 'hong kong': 'Asia/Hong_Kong', chittagong: 'Asia/Dhaka', chattogram: 'Asia/Dhaka', sylhet: 'Asia/Dhaka',
  'abu dhabi': 'Asia/Dubai', mecca: 'Asia/Riyadh', medina: 'Asia/Riyadh', jeddah: 'Asia/Riyadh', islamabad: 'Asia/Karachi', lahore: 'Asia/Karachi',
  'ho chi minh city': 'Asia/Ho_Chi_Minh', hanoi: 'Asia/Bangkok', osaka: 'Asia/Tokyo', kyoto: 'Asia/Tokyo', manila: 'Asia/Manila',
  edinburgh: 'Europe/London', manchester: 'Europe/London', glasgow: 'Europe/Dublin', barcelona: 'Europe/Madrid', milan: 'Europe/Rome', munich: 'Europe/Berlin', frankfurt: 'Europe/Berlin', hamburg: 'Europe/Berlin', geneva: 'Europe/Zurich',
  'sao paulo': 'America/Sao_Paulo', 'rio de janeiro': 'America/Sao_Paulo', canberra: 'Australia/Sydney', 'gold coast': 'Australia/Brisbane', wellington: 'Pacific/Auckland',
  utc: 'UTC', gmt: 'UTC', zulu: 'UTC',
};
/* abbreviations that name one zone; the rest are said to be unclear */
const ABBR: Record<string, string> = { est: 'America/New_York', edt: 'America/New_York', pst: 'America/Los_Angeles', pdt: 'America/Los_Angeles', mst: 'America/Denver', mdt: 'America/Denver', jst: 'Asia/Tokyo', cet: 'Europe/Paris', cest: 'Europe/Paris', aest: 'Australia/Sydney', nzst: 'Pacific/Auckland' };
const UNCLEAR: Record<string, string> = { ist: 'India, Ireland or Israel', cst: 'the US Central zone, China or Cuba', bst: 'British Summer Time or Bangladesh', ast: 'Atlantic or Arabia', sst: 'Samoa or Singapore' };

let zones: Map<string, string> | undefined;
function zoneMap(): Map<string, string> {
  if (zones) return zones;
  zones = new Map();
  let all: string[] = [];
  try { all = (Intl as unknown as { supportedValuesOf?: (k: string) => string[] }).supportedValuesOf?.('timeZone') ?? []; } catch { all = []; }
  for (const z of all) { const city = z.split('/').pop()!.replace(/_/g, ' ').toLowerCase(); if (!zones.has(city)) zones.set(city, z); }
  return zones;
}

type Place = { zone: string; name: string } | { unclear: string; name: string } | null;
/** The zone a place or abbreviation names, or why it can't be said. */
export function placeZone(words: string): Place {
  const w = words.trim().toLowerCase().replace(/^the\s+/, '').replace(/\s+(?:time|timezone|time zone)$/, '').replace(/[.,]+$/, '').trim();
  if (!w) return null;
  if (UNCLEAR[w]) return { unclear: UNCLEAR[w], name: words.trim().toUpperCase() };
  if (ABBR[w]) return { zone: ABBR[w], name: words.trim().toUpperCase() };
  const off = /^(?:utc|gmt)\s*([+-−])\s*(\d{1,2})(?::?(\d{2}))?$/.exec(w);
  if (off) {
    const h = Number(off[2]), m = Number(off[3] ?? 0);
    if (h > 14 || m >= 60) return null;
    /* (Etc/GMT zones have the sign the other way round, and whole hours only) */
    if (m === 0) return { zone: `Etc/GMT${off[1] === '+' ? '-' : '+'}${h}`, name: `UTC${off[1] === '+' ? '+' : '−'}${h}` };
    return null;
  }
  const z = ALSO[w] ?? zoneMap().get(w);
  if (z) return { zone: z, name: cap(words.trim()) };
  return null;
}
const cap = (s: string) => s.replace(/\b\p{L}/gu, c => c.toUpperCase());

/** The UTC offset of a zone at a moment, in minutes (Toronto in winter: -300). */
export function offsetAt(zone: string, at: Date): number {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(at);
  const g = (k: string) => Number(parts.find(p => p.type === k)?.value ?? 0);
  const local = Date.UTC(g('year'), g('month') - 1, g('day'), g('hour') % 24, g('minute'), g('second'));
  return Math.round((local - Math.floor(at.getTime() / 1000) * 1000) / 60000);
}
const offText = (min: number) => { const s = min < 0 ? '−' : '+', a = Math.abs(min); return `UTC${s}${Math.floor(a / 60)}${a % 60 ? `:${String(a % 60).padStart(2, '0')}` : ''}`; };
const clock = (zone: string, at: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: zone, hour: 'numeric', minute: '2-digit', weekday: 'long', month: 'long', day: 'numeric' }).format(at);
const span = (min: number) => { const a = Math.abs(min), h = Math.floor(a / 60), m = a % 60; return `${h ? `${h} hour${h === 1 ? '' : 's'}` : ''}${h && m ? ' ' : ''}${m ? `${m} minutes` : ''}` || '0 hours'; };

/** Its offset now, and the other one it keeps part of the year (summer time), when it has one. */
function offsets(zone: string, now: Date): string {
  const y = now.getUTCFullYear(), jan = offsetAt(zone, new Date(Date.UTC(y, 0, 15))), jul = offsetAt(zone, new Date(Date.UTC(y, 6, 15))), cur = offsetAt(zone, now);
  if (jan === jul) return `${offText(cur)} all year`;
  const other = cur === jan ? jul : jan;
  return `${offText(cur)} now, ${offText(other)} for the other part of the year (it changes its clocks)`;
}

const unclearLine = (p: { unclear: string; name: string }) => `${p.name} can mean ${p.unclear}, so I can't tell which. Name a city instead.`;
const PLACE = "([\\p{L}][\\p{L} .'-]{1,40}?|(?:utc|gmt)\\s*[+-−]\\s*\\d{1,2}(?::?\\d{2})?)";
const TIME = '(\\d{1,2})(?::(\\d{2}))?\\s*(am|pm|a\\.m\\.|p\\.m\\.)?';

/** The answer to a question about time in places, or null when the message is not one, or names a place it can't
 *  find (then the rest of Ask answers, or says it doesn't know). */
export function zoneAnswer(text: string, now: Date): string | null {
  const t = text.trim().replace(/[?!]+$/, '').replace(/\s+/g, ' ');
  let m: RegExpExecArray | null;
  const place = (s: string) => placeZone(s);
  /* "3pm Toronto in Dhaka", "convert 10:00 UTC to Toronto time", "when it's 9am in Toronto what time is it in Dhaka" */
  if ((m = new RegExp(`^(?:convert\\s+|what(?:'s|\\s+is)\\s+)?${TIME}\\s+(?:in\\s+)?${PLACE}\\s+(?:in|to|into)\\s+${PLACE}(?:\\s+time)?$`, 'iu').exec(t))
    || (m = new RegExp(`^(?:when|if)\\s+it(?:'s|\\s+is)\\s+${TIME}\\s+in\\s+${PLACE},?\\s+what\\s+time\\s+is\\s+it\\s+in\\s+${PLACE}$`, 'iu').exec(t))) {
    const a = place(m[4]), b = place(m[5]);
    if (!a || !b) return null;
    if ('unclear' in a) return unclearLine(a);
    if ('unclear' in b) return unclearLine(b);
    let h = Number(m[1]); const min = Number(m[2] ?? 0), ap = (m[3] ?? '').toLowerCase().replace(/\./g, '');
    if (h > 23 || min > 59 || (ap && (h < 1 || h > 12))) return null;
    if (ap === 'pm' && h < 12) h += 12; if (ap === 'am' && h === 12) h = 0;
    /* that clock time today in the first place, as a moment, then said in the second */
    const offA = offsetAt(a.zone, now);
    const here = new Date(now.getTime() + offA * 60000);
    const moment = new Date(Date.UTC(here.getUTCFullYear(), here.getUTCMonth(), here.getUTCDate(), h, min) - offsetAt(a.zone, new Date(Date.UTC(here.getUTCFullYear(), here.getUTCMonth(), here.getUTCDate(), h, min) - offA * 60000)) * 60000);
    return `${m[1]}${m[2] ? `:${m[2]}` : ''}${ap ? ` ${ap}` : ''} in ${a.name} is ${clock(b.zone, moment)} in ${b.name} (${offText(offsetAt(a.zone, moment))} and ${offText(offsetAt(b.zone, moment))} on that day).`;
  }
  /* "time difference between Toronto and Dhaka", "how far ahead is Dhaka of Toronto" */
  if ((m = new RegExp(`(?:time\\s+difference|difference\\s+in\\s+time|how\\s+many\\s+hours)\\s+(?:is\\s+there\\s+)?between\\s+${PLACE}\\s+and\\s+${PLACE}$`, 'iu').exec(t))
    || (m = new RegExp(`how\\s+(?:far|many\\s+hours)\\s+(?:ahead|behind)\\s+is\\s+${PLACE}\\s+(?:of|from)\\s+${PLACE}$`, 'iu').exec(t))) {
    const a = place(m[1]), b = place(m[2]);
    if (!a || !b) return null;
    if ('unclear' in a) return unclearLine(a);
    if ('unclear' in b) return unclearLine(b);
    const d = offsetAt(a.zone, now) - offsetAt(b.zone, now);
    if (d === 0) return `${a.name} and ${b.name} are on the same time now.`;
    return `${a.name} is ${span(d)} ${d > 0 ? 'ahead of' : 'behind'} ${b.name} now (${offText(offsetAt(a.zone, now))} and ${offText(offsetAt(b.zone, now))}).${offsets(a.zone, now).includes('changes') || offsets(b.zone, now).includes('changes') ? ' The gap changes when one of them changes its clocks.' : ''}`;
  }
  /* "what time is it in Dhaka", "time in Toronto now", "current time in UTC" */
  if ((m = new RegExp(`(?:what(?:'s|\\s+is)\\s+the\\s+time|what\\s+time\\s+is\\s+it|(?:the\\s+)?(?:current\\s+|local\\s+)?time)\\s+(?:now\\s+|right\\s+now\\s+)?in\\s+${PLACE}(?:\\s+(?:now|right\\s+now))?$`, 'iu').exec(t))) {
    const a = place(m[1]);
    if (!a) return null;
    if ('unclear' in a) return unclearLine(a);
    return `In ${a.name} it is ${clock(a.zone, now)} (${offText(offsetAt(a.zone, now))}, by this device's clock).`;
  }
  /* "UTC offset of Toronto", "what time zone is Dhaka in", "Toronto's time zone" */
  if ((m = new RegExp(`(?:utc\\s+offset|gmt\\s+offset|offset|time\\s*zone)\\s+(?:of|for|in)\\s+${PLACE}$`, 'iu').exec(t))
    || (m = new RegExp(`^what\\s+(?:time\\s*zone|utc\\s+offset)\\s+is\\s+${PLACE}\\s+in$`, 'iu').exec(t))
    || (m = new RegExp(`^(?:what\\s+is\\s+)?${PLACE}(?:'s)?\\s+(?:time\\s*zone|utc\\s+offset)$`, 'iu').exec(t))) {
    const a = place(m[1]);
    if (!a) return null;
    if ('unclear' in a) return unclearLine(a);
    return `${a.name} keeps ${a.zone.replace(/_/g, ' ')} time: ${offsets(a.zone, now)}.`;
  }
  return null;
}
