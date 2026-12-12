// Sums in the chat: "15% of 4,820", "what is 12*(3+4)", "=SUM(3100,1720)", "convert 5 km to miles". Worked out by the
// Sheets formula engine (office/formula.ts), so the answer is exact and the same as a spreadsheet would give; never
// guessed by a model.
import { host } from './host';

const UNITS: Record<string, string> = {
  km: 'km', kilometer: 'km', kilometre: 'km', m: 'm', meter: 'm', metre: 'm', cm: 'cm', centimeter: 'cm', centimetre: 'cm', mm: 'mm', millimeter: 'mm', millimetre: 'mm',
  mi: 'mi', mile: 'mi', ft: 'ft', foot: 'ft', feet: 'ft', in: 'in', inch: 'in', inches: 'in', yd: 'yd', yard: 'yd',
  kg: 'kg', kilogram: 'kg', g: 'g', gram: 'g', lb: 'lbm', lbs: 'lbm', pound: 'lbm', oz: 'ozm', ounce: 'ozm', ton: 'ton', tonne: 't',
  l: 'l', liter: 'l', litre: 'l', ml: 'ml', milliliter: 'ml', millilitre: 'ml', gal: 'gal', gallon: 'gal', cup: 'cup', tbsp: 'tbs', tsp: 'tsp',
  c: 'C', celsius: 'C', f: 'F', fahrenheit: 'F', k: 'K', kelvin: 'K',
  'km/h': 'km/h', kph: 'km/h', mph: 'mph', 'm/s': 'm/s',
  sec: 'sec', second: 'sec', min: 'mn', minute: 'mn', hr: 'hr', hour: 'hr', day: 'day', week: 'wk', yr: 'yr', year: 'yr',
  kb: 'kbyte', mb: 'Mbyte', gb: 'Gbyte', tb: 'Tbyte', byte: 'byte', bit: 'bit',
};
const unit = (w: string) => { const x = w.toLowerCase().replace(/^degrees? /, ''); return UNITS[x] ?? UNITS[x.replace(/s$/, '')] ?? UNITS[x.replace(/es$/, '')]; };
/** Temperatures are not in the formula engine's CONVERT: written out. */
const TEMP: Record<string, (v: string) => string> = { 'C>F': v => `${v}*9/5+32`, 'F>C': v => `(${v}-32)*5/9`, 'C>K': v => `${v}+273.15`, 'K>C': v => `${v}-273.15`, 'F>K': v => `(${v}-32)*5/9+273.15`, 'K>F': v => `(${v}-273.15)*9/5+32` };

const WORD_NUM: Record<string, number> = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90, hundred: 100 };
/* MindBot's own CONVERT, when the host has no spreadsheet engine: each unit in its base (metre, gram, litre, second,
   byte), with the base it measures; units of different bases don't convert */
const BASE: Record<string, [string, number]> = {
  km: ['m', 1000], m: ['m', 1], cm: ['m', 0.01], mm: ['m', 0.001], mi: ['m', 1609.344], ft: ['m', 0.3048], in: ['m', 0.0254], yd: ['m', 0.9144],
  kg: ['g', 1000], g: ['g', 1], lbm: ['g', 453.59237], ozm: ['g', 28.349523125], ton: ['g', 907184.74], t: ['g', 1e6],
  l: ['l', 1], ml: ['l', 0.001], gal: ['l', 3.785411784], cup: ['l', 0.2365882365], tbs: ['l', 0.01478676478125], tsp: ['l', 0.00492892159375],
  'km/h': ['m/s', 1000 / 3600], mph: ['m/s', 1609.344 / 3600], 'm/s': ['m/s', 1],
  sec: ['s', 1], mn: ['s', 60], hr: ['s', 3600], day: ['s', 86400], wk: ['s', 604800], yr: ['s', 31557600],
  bit: ['byte', 0.125], byte: ['byte', 1], kbyte: ['byte', 1e3], Mbyte: ['byte', 1e6], Gbyte: ['byte', 1e9], Tbyte: ['byte', 1e12],
};
function convert(formula: string): string | null {
  const m = /^=CONVERT\((-?[\d.]+),"([^"]+)","([^"]+)"\)$/.exec(formula);
  if (!m) return null;
  const a = BASE[m[2]], b = BASE[m[3]];
  if (!a || !b || a[0] !== b[0]) return null;
  const v = Number(m[1]) * a[1] / b[1];
  return Number.isFinite(v) ? String(Number(v.toPrecision(10))) : null;
}

/** The formula a message asks for, or null when it is not a sum. */
export function formulaOf(text: string): string | null {
  let s = text.trim().replace(/[?!]+$/, '').trim();
  if (/^=/.test(s)) return s;
  s = s.replace(/^(what is|what's|whats|calculate|compute|work out|how much is|evaluate|solve)\s+/i, '');
  /* a date or a phone number is not a subtraction */
  if (/^(\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[/-]\d{1,2}[/-]\d{4}|(\+?\d{1,3}[- ])?\(?\d{3}\)?[- ]\d{3}-\d{4})$/.test(s)) return null;
  let r: RegExpExecArray | null;
  /* (each kind of sum is tried only when its words are there, so an ordinary message compiles none of its patterns) */
  const low = s.toLowerCase();
  if ((/\d/.test(s) && /\s(?:to|into|in)\s/.test(low)) && ((r = /^convert\s+(-?[\d.,]+)\s*([a-z/° ]+?)\s+(?:to|into|in)\s+([a-z/° ]+)$/i.exec(s)) || (r = /^(-?[\d.,]+)\s*([a-z/° ]+?)\s+(?:to|into|in)\s+([a-z/° ]+)$/i.exec(s)))) {
    const a = unit(r[2].replace('°', '').trim()), b = unit(r[3].replace('°', '').trim());
    const v = r[1].replace(/,/g, '');
    if (a && b && TEMP[`${a}>${b}`]) return `=${TEMP[`${a}>${b}`](v)}`;
    if (a && b) return `=CONVERT(${v},"${a}","${b}")`;
    return null;
  }
  /* "how many cm in an inch", "how many grams are in 2 pounds" */
  if (low.startsWith('how many') && (r = /^how\s+many\s+([a-z/° ]+?)\s+(?:are\s+)?(?:there\s+)?in\s+(?:a|an|one|(-?[\d.,]+))\s+([a-z/° ]+)$/i.exec(s))) {
    const a = unit(r[3].trim()), b = unit(r[1].trim()), v = (r[2] ?? '1').replace(/,/g, '');
    if (a && b && TEMP[`${a}>${b}`]) return `=${TEMP[`${a}>${b}`](v)}`;
    return a && b ? `=CONVERT(${v},"${a}","${b}")` : null;
  }
  /* "the square root of 144", "sqrt 81", "5 cubed" */
  if ((low.includes('sqrt') || low.includes('square root')) && (r = /^(?:the\s+)?(?:square\s+root|sqrt)\s+(?:of\s+)?([\d.,]+)$/i.exec(s))) return `=SQRT(${r[1].replace(/,/g, '')})`;
  if (low.includes('cubed')) s = s.replace(/\s+cubed\b/gi, '^3');
  /* the same money or unit on every number ("20 dollars plus 15 dollars", "$20 + $15"): the sum of the numbers */
  s = s.replace(/[$\u20ac£¥\u20b9]\s?(?=\d)/g, '').replace(/(\d)\s*(?:dollars?|bucks|euros?|pounds?|rupees?|taka|cents?)\b/gi, '$1');
  /* small numbers in words ("three plus four", "twelve times ten") */
  s = s.replace(/\b(zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred)\b/gi, w => String(WORD_NUM[w.toLowerCase()]));
  if (/percent|per cent|pc\b/i.test(low)) s = s.replace(/(\d)\s*(?:percent|per\s+cent|pc)\b/gi, '$1%');
  const n = (x: string) => x.replace(/,/g, ''), pct = s.includes('%');
  if (pct && (r = /^([\d.,]+)\s*%\s*of\s+(-?[\d.,]+)$/i.exec(s))) return `=${n(r[1])}%*${n(r[2])}`;
  /* the way people say a share off or on: "20% off 50", "50 minus 20%", "15% tip on 80", "add 13% tax to 100",
     "100 plus 13%" (a share of the first number, not 20% as 0.2) */
  if (pct && (r = /^([\d.,]+)\s*%\s*(?:off|discount\s+(?:on|off)|less)\s+(?:of\s+)?([\d.,]+)$/i.exec(s))) return `=${n(r[2])}*(1-${n(r[1])}%)`;
  if (pct && (r = /^([\d.,]+)\s*(?:-|minus|less|take\s+away)\s*([\d.,]+)\s*%$/i.exec(s))) return `=${n(r[1])}*(1-${n(r[2])}%)`;
  if (pct && (r = /^([\d.,]+)\s*(?:\+|plus|and)\s*([\d.,]+)\s*%(?:\s+(?:tax|tip|vat|gst|hst))?$/i.exec(s))) return `=${n(r[1])}*(1+${n(r[2])}%)`;
  if (pct && (r = /^(?:add\s+)?([\d.,]+)\s*%\s*(?:tax|tip|vat|gst|hst)\s+(?:on|to)\s+([\d.,]+)$/i.exec(s))) return /^add/i.test(s) ? `=${n(r[2])}*(1+${n(r[1])}%)` : `=${n(r[1])}%*${n(r[2])}`;
  /* plain arithmetic: numbers (4,820 is four thousand), + - * / ^ %, brackets, x and × for times */
  /* ("0x80070005" is a hex number, an error code, not 0 times 80070005) */
  if (/(?:^|[^\w.])0x[0-9a-f]/i.test(s)) return null;
  const e = s.replace(/(\d),(?=\d{3}\b)/g, '$1').replace(/\s+(?:times|multiplied by)\s+/gi, '*').replace(/\s+plus\s+/gi, '+').replace(/\s+minus\s+/gi, '-').replace(/\s+(?:divided by|over)\s+/gi, '/').replace(/\s+(?:to the power of|squared\b)/gi, m => (/squared/i.test(m) ? '^2' : '^')).replace(/(?<=[\d)\s])[x×]\s*(?=[\d(])/gi, '*').replace(/÷/g, '/').replace(/\bsqrt\s*\(/gi, 'SQRT(');
  if (/^[\d\s+\-*/^().%]*(SQRT\()?[\d\s+\-*/^().%]*$/.test(e) && /\d/.test(e) && /[+\-*/^%]|SQRT/.test(e.replace(/^\s*-/, ''))) return `=${e.replace(/\s+/g, '')}`;
  return null;
}

/** The answer, as Sheets would show it ("723", "3.106856"), or null when the sum cannot be worked out. */
/** MindBot's own sums, when the host has no spreadsheet engine ("=12*(3+4)", "=SUM(3100,1720)", "=4820*15%"): + - * / ^ %, brackets, SUM, AVERAGE, MIN,
 *  MAX, ROUND, ABS, SQRT. Anything else is not worked out (null), never guessed. */
function basic(formula: string): string | null {
  const src = formula.replace(/^=/, '').replace(/\s+/g, '');
  if (src.length > 300) return null;
  let i = 0;
  const FN: Record<string, (a: number[]) => number> = {
    SUM: a => a.reduce((x, y) => x + y, 0), AVERAGE: a => a.reduce((x, y) => x + y, 0) / a.length,
    MIN: a => Math.min(...a), MAX: a => Math.max(...a), ROUND: a => Number(a[0].toFixed(a[1] ?? 0)),
    ABS: a => Math.abs(a[0]), SQRT: a => Math.sqrt(a[0]),
  };
  const fail = () => { throw new Error('not a sum'); };
  let depth = 0;
  const atom = (): number => {
    if (src[i] === '(') { if (++depth > 50) fail(); i++; const v = add(); if (src[i++] !== ')') fail(); depth--; return v; }
    const fn = /^[A-Z]+(?=\()/i.exec(src.slice(i));
    if (fn) {
      const f = FN[fn[0].toUpperCase()]; if (!f) fail();
      if (++depth > 50) fail();
      i += fn[0].length + 1; const args: number[] = [];
      while (src[i] !== ')') { args.push(add()); if (src[i] === ',') i++; else if (src[i] !== ')') fail(); }
      i++; depth--;
      if (!args.length || (/^(?:ABS|SQRT)$/i.test(fn[0]) && args.length !== 1) || (/^ROUND$/i.test(fn[0]) && args.length > 2)) fail();
      return f(args);
    }
    const n = /^\d+(?:\.\d+)?/.exec(src.slice(i)); if (!n) fail();
    i += n![0].length; let v = Number(n![0]);
    while (src[i] === '%') { v /= 100; i++; }
    return v;
  };
  /* a sign binds looser than a power, as in maths: -2^2 is -(2^2) = -4 */
  const pow = (): number => { const b = atom(); if (src[i] === '^') { i++; return b ** unary(); } return b; };
  const unary = (): number => { if (src[i] === '-') { i++; return -unary(); } if (src[i] === '+') { i++; return unary(); } return pow(); };
  const mul = (): number => { let v = unary(); while (src[i] === '*' || src[i] === '/') { const op = src[i++], r = unary(); v = op === '*' ? v * r : v / r; } return v; };
  const add = (): number => { let v = mul(); while (src[i] === '+' || src[i] === '-') { const op = src[i++], r = mul(); v = op === '+' ? v + r : v - r; } return v; };
  try {
    const v = add();
    if (i !== src.length || !Number.isFinite(v)) return null;
    return String(Math.round(v * 1e10) / 1e10);
  } catch { return null; }
}

/** The formula worked out exactly: by the host's spreadsheet engine when it has one, else by MindBot's own. */
export const calculate = (formula: string): string | null => (host().calculate ? host().calculate!(formula) : /^=CONVERT\(/i.test(formula) ? convert(formula) : basic(formula));
