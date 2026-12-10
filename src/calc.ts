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

/** The formula a message asks for, or null when it is not a sum. */
export function formulaOf(text: string): string | null {
  let s = text.trim().replace(/[?!]+$/, '').trim();
  if (/^=/.test(s)) return s;
  s = s.replace(/^(what is|what's|whats|calculate|compute|work out|how much is|evaluate|solve)\s+/i, '');
  /* a date or a phone number is not a subtraction */
  if (/^(\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[/-]\d{1,2}[/-]\d{4}|(\+?\d{1,3}[- ])?\(?\d{3}\)?[- ]\d{3}-\d{4})$/.test(s)) return null;
  let r: RegExpExecArray | null;
  if ((r = /^convert\s+(-?[\d.,]+)\s*([a-z/° ]+?)\s+(?:to|into|in)\s+([a-z/° ]+)$/i.exec(s)) || (r = /^(-?[\d.,]+)\s*([a-z/° ]+?)\s+(?:to|into|in)\s+([a-z/° ]+)$/i.exec(s))) {
    const a = unit(r[2].replace('°', '').trim()), b = unit(r[3].replace('°', '').trim());
    const v = r[1].replace(/,/g, '');
    if (a && b && TEMP[`${a}>${b}`]) return `=${TEMP[`${a}>${b}`](v)}`;
    if (a && b) return `=CONVERT(${v},"${a}","${b}")`;
    return null;
  }
  if ((r = /^([\d.,]+)\s*%\s*of\s+(-?[\d.,]+)$/i.exec(s))) return `=${r[1].replace(/,/g, '')}%*${r[2].replace(/,/g, '')}`;
  /* plain arithmetic: numbers (4,820 is four thousand), + - * / ^ %, brackets, x and × for times */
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
export const calculate = (formula: string): string | null => (host().calculate ? host().calculate!(formula) : basic(formula));
