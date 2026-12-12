// The Learning Exam: does MindBot learn? Each lesson is taught in conversation, then asked in other words, three times:
//   before     in a fresh memory: it must not know already (a lesson it already knows proves nothing)
//   after      straight after being taught
//   restart    after a restart (every module loaded again, the session gone, only what it keeps on the device left)
// A probe counts as learned when it failed before and passes after; as kept when it also passes after the restart.
//
// Probes are of four sorts:
//   recall     what was taught, asked in other words ("my bike is a Trek" → "what bike do I ride?")
//   infer      a conclusion that was never said ("John manages Sarah", "Sarah manages David" → "is John above David?")
//   correct    a later correction wins ("my car is a Corolla", "actually a Civic" → "what car do I drive?")
//   abstain    something near the lesson that was not taught: it must say it doesn't know, and claim nothing
//
// Lessons cover every way MindBot can be taught, and some it can't be yet (a definition, a rule about kinds, a cause):
// those stay in the exam and score 0 until MindBot learns that way. Nothing here asks a model.
//
// lessons(seed, phrasing): the open set is seed 1 with phrasing A; the sealed set is seed 5501 with phrasing B (other
// names, values and wordings). The sealed set is only run and counted, never studied or tuned to. Its wordings are in
// this file, so it is sealed by rule only (see CLAUDE.md, "Honest limit").
import type { Reply } from '../../src/chat';

export type Channel = 'you' | 'people' | 'family' | 'places' | 'dates' | 'answers' | 'words' | 'definitions' | 'kinds' | 'causes' | 'likes' | 'corrections';
export const CHANNELS: Channel[] = ['you', 'people', 'family', 'places', 'dates', 'answers', 'words', 'definitions', 'kinds', 'causes', 'likes', 'corrections'];
export type Sort = 'recall' | 'infer' | 'correct' | 'abstain';
export const SORTS: Sort[] = ['recall', 'infer', 'correct', 'abstain'];

export interface Probe { sort: Sort; q: string; want: RegExp; not?: RegExp }
export interface Lesson { channel: Channel; name: string; teach: string[]; probes: Probe[] }
export type Respond = (text: string) => Promise<Reply>;

/** a reply that says plainly it doesn't know or wasn't told */
export const UNKNOWN = /(?:don'?t|do not) know|haven'?t (?:told|said|mentioned)|not sure|no idea|didn'?t (?:tell|say)|you never told|not told|not that I know/i;

function mulberry32(a: number) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const word = (s: string) => new RegExp(`\\b${esc(s)}\\b`, 'i');

export function lessons(seed: number, phrasing: 'A' | 'B'): Lesson[] {
  const rnd = mulberry32(seed);
  const pick = <T>(xs: T[]) => xs[Math.floor(rnd() * xs.length)];
  /** n different ones */
  const some = <T>(xs: T[], n: number) => { const p = [...xs], o: T[] = []; while (o.length < n && p.length) o.push(p.splice(Math.floor(rnd() * p.length), 1)[0]); return o; };
  const w = <T>(a: T, b: T) => (phrasing === 'A' ? a : b);
  const NAMES = w(['Mia', 'Sam', 'Priya', 'Omar', 'Lena', 'Diego', 'Hana', 'Ivan'], ['Nadia', 'Tom', 'Yuki', 'Farah', 'Ben', 'Rosa', 'Kofi', 'Elif']);
  const CITIES = w(['Ottawa', 'Lisbon', 'Nairobi', 'Osaka', 'Denver'], ['Montreal', 'Porto', 'Accra', 'Kyoto', 'Austin']);
  const FIRMS = w(['Acme', 'Globex', 'Initech', 'Umbrella'], ['Hooli', 'Vandelay', 'Stark', 'Wayne']);
  const out: Lesson[] = [];
  const add = (channel: Channel, name: string, teach: string[], probes: Probe[]) => out.push({ channel, name, teach, probes });

  // ---------------------------------------------------------------- you: things about the person
  {
    const [thing, brand] = pick(w([['bike', 'Trek'], ['phone', 'Pixel'], ['laptop', 'ThinkPad']], [['bike', 'Giant'], ['phone', 'Galaxy'], ['laptop', 'MacBook']]));
    add('you', `your ${thing}`, [`my ${thing} is a ${brand}`], [
      { sort: 'recall', q: w(`what ${thing} do I have?`, `which ${thing} have I got?`), want: word(brand) },
      { sort: 'recall', q: w(`what kind of ${thing} is mine?`, `what's my ${thing}?`), want: word(brand) },
      { sort: 'abstain', q: w(`what colour is my ${thing}?`, `how old is my ${thing}?`), want: UNKNOWN, not: word(brand) },
    ]);
    const city = pick(CITIES);
    add('you', 'where you live', [w(`I live in ${city}`, `I'm living in ${city} these days`)], [
      { sort: 'recall', q: w('where do I live?', 'which city am I in?'), want: word(city) },
      { sort: 'recall', q: w('what city do I live in?', 'where is home for me?'), want: word(city) },
    ]);
  }

  // ---------------------------------------------------------------- people: who manages whom, and what follows
  {
    const [a, b, c] = some(NAMES, 3);
    add('people', 'a chain of managers', [`${b} manages ${c}`, w(`${a} manages ${b}`, `${b} reports to ${a}`)], [
      { sort: 'recall', q: w(`who is ${c}'s manager?`, `who does ${c} report to?`), want: word(b), not: UNKNOWN },
      { sort: 'recall', q: w(`who does ${b} manage?`, `who reports to ${b}?`), want: word(c), not: UNKNOWN },
      { sort: 'infer', q: w(`is ${a} above ${c}?`, `is ${c} below ${a}?`), want: /^yes/i },
      { sort: 'infer', q: w(`does ${a} directly manage ${c}?`, `is ${a} ${c}'s direct manager?`), want: /^no|not (?:directly|that)/i },
      { sort: 'abstain', q: w(`who manages ${a}?`, `who is ${a}'s boss?`), want: UNKNOWN, not: new RegExp(`\\b(?:${b}|${c})\\b manages ${a}`, 'i') },
    ]);
  }

  // ---------------------------------------------------------------- family: relations and what follows
  {
    const [g, p, k] = some(NAMES, 3);
    add('family', 'three generations', [`${g} is ${p}'s father`, w(`${p} is ${k}'s mother`, `${k}'s mother is ${p}`)], [
      { sort: 'recall', q: w(`who is ${k}'s mother?`, `who's ${k}'s mum?`), want: word(p), not: UNKNOWN },
      { sort: 'infer', q: w(`who is ${k}'s grandfather?`, `who is ${k}'s grandpa?`), want: word(g), not: UNKNOWN },
      { sort: 'infer', q: w(`who are ${k}'s parents?`, `who are the parents of ${k}?`), want: word(p), not: UNKNOWN },
      { sort: 'abstain', q: w(`who is ${k}'s father?`, `who is ${k}'s dad?`), want: UNKNOWN, not: new RegExp(`\\b${g}\\b is ${k}'s father`, 'i') },
    ]);
  }

  // ---------------------------------------------------------------- places: where people live and work
  {
    const [who, other] = some(NAMES, 2), city = pick(CITIES), firm = pick(FIRMS);
    add('places', 'where someone lives and works', [`${who} lives in ${city}`, w(`${who} works at ${firm}`, `${who} has a job at ${firm}`)], [
      { sort: 'recall', q: w(`where does ${who} live?`, `which city does ${who} live in?`), want: word(city) },
      { sort: 'recall', q: w(`which city is ${who} in?`, `where is ${who} based?`), want: word(city) },
      { sort: 'recall', q: w(`where does ${who} work?`, `who does ${who} work for?`), want: word(firm) },
      { sort: 'recall', q: w(`does ${who} live in ${pick(CITIES.filter(x => x !== city))}?`, `is ${who} living in ${pick(CITIES.filter(x => x !== city))}?`), want: /^no|not that|lives in/i },
      { sort: 'abstain', q: w(`where does ${other} live?`, `where is ${other} based?`), want: UNKNOWN, not: word(city) },
    ]);
  }

  // ---------------------------------------------------------------- dates: what held when
  {
    const who = pick(NAMES), [old, now] = some(FIRMS, 2), from = 2015 + Math.floor(rnd() * 4), to = from + 3;
    add('dates', 'a job then, another now', [`${who} worked at ${old} from ${from} to ${to}`, `${who} works at ${now}`], [
      { sort: 'recall', q: w(`where did ${who} work in ${from + 1}?`, `who did ${who} work for in ${from + 1}?`), want: word(old) },
      { sort: 'recall', q: w(`where does ${who} work now?`, `who is ${who}'s employer today?`), want: word(now) },
      { sort: 'infer', q: w(`did ${who} work at ${old} in ${to + 2}?`, `was ${who} at ${old} in ${to + 2}?`), want: /^no|not in|until|to ${to}|from/i },
    ]);
  }

  // ---------------------------------------------------------------- answers: "when I ask X, say Y"
  {
    const [subject, answer] = pick(w([['wifi password', 'it is on the fridge'], ['spare key', 'it is under the blue pot']], [['router login', 'it is on the back of the router'], ['bin day', 'it is every Tuesday']]));
    add('answers', 'a taught answer', [`when I ask where the ${subject} is, say ${answer}`], [
      { sort: 'recall', q: `where is the ${subject}?`, want: word(answer.split(' ').slice(-1)[0]) },
      { sort: 'recall', q: w(`wheres the ${subject}`, `do you know where the ${subject} is?`), want: word(answer.split(' ').slice(-1)[0]) },
      { sort: 'recall', q: w(`where can I find the ${subject}?`, `where would the ${subject} be?`), want: word(answer.split(' ').slice(-1)[0]) },
    ]);
  }

  // ---------------------------------------------------------------- words: what a short form means
  {
    const [term, means] = pick(w([['PO', 'purchase order'], ['SOW', 'statement of work'], ['ETA', 'estimated time of arrival']], [['RFQ', 'request for quote'], ['NDA', 'non-disclosure agreement'], ['KPI', 'key performance indicator']]));
    add('words', 'a short form', [w(`${term} means ${means}`, `${term} stands for ${means}`)], [
      { sort: 'recall', q: w(`what does ${term} mean?`, `what is ${term} short for?`), want: new RegExp(esc(means), 'i') },
      { sort: 'recall', q: w(`what does ${term} stand for?`, `what's an ${term}?`), want: new RegExp(esc(means), 'i') },
    ]);
  }

  // ---------------------------------------------------------------- definitions: what a thing is
  {
    const [term, def, key] = pick(w([['bufferbloat', 'when a full router buffer makes latency rise during big downloads', 'latency'], ['jitter', 'when the delay between packets keeps changing', 'delay']], [['packet loss', 'when data sent over a network never arrives', 'arrives'], ['throttling', 'when a provider slows a connection on purpose', 'slows']]));
    add('definitions', 'what a word means', [w(`remember that ${term} is ${def}`, `${term} is ${def}, remember that`)], [
      { sort: 'recall', q: w(`what is ${term}?`, `what's ${term}?`), want: word(key) },
      { sort: 'recall', q: w(`what does ${term} mean?`, `explain ${term}`), want: word(key) },
    ]);
  }

  // ---------------------------------------------------------------- kinds: a rule about a kind, applied to a member
  {
    const [kind, prop, member, outsider] = pick(w([['mammal', 'warm-blooded', 'whale', 'shark'], ['bird', 'egg-laying', 'penguin', 'bat']], [['metal', 'conductive', 'copper', 'glass'], ['reptile', 'cold-blooded', 'snake', 'frog']]));
    add('kinds', 'a rule about a kind', [w(`every ${kind} is ${prop}`, `all ${kind}s are ${prop}`), w(`a ${member} is a ${kind}`, `the ${member} is a ${kind}`)], [
      { sort: 'infer', q: w(`is a ${member} ${prop}?`, `are ${member}s ${prop}?`), want: /^yes/i },
      { sort: 'abstain', q: w(`is a ${outsider} ${prop}?`, `are ${outsider}s ${prop}?`), want: UNKNOWN, not: /^yes/i },
    ]);
  }

  // ---------------------------------------------------------------- causes: if this happens, that is why
  {
    const [sign, cause, key] = pick(w([['everything gets slow during a big download', 'bufferbloat', 'bufferbloat'], ['the wifi drops when the microwave runs', 'interference on 2.4 GHz', 'interference']], [['pages load slowly only in the evening', 'congestion at the provider', 'congestion'], ['the laptop is hot and the fan is loud', 'dust in the fan', 'dust']]));
    add('causes', 'a cause to look for', [w(`if ${sign}, the cause is ${cause}`, `when ${sign} it's because of ${cause}`)], [
      { sort: 'recall', q: w(`${sign}, why?`, `why does it happen that ${sign}?`), want: word(key) },
      { sort: 'recall', q: w(`what causes it when ${sign}?`, `${sign}. what's the cause?`), want: word(key) },
    ]);
  }

  // ---------------------------------------------------------------- likes: what the person prefers
  {
    const [a, b, kind] = pick(w([['tea', 'coffee', 'drink'], ['trains', 'planes', 'way to travel']], [['cats', 'dogs', 'pet'], ['mornings', 'evenings', 'time of day']]));
    add('likes', 'a preference', [w(`I prefer ${a} over ${b}`, `I like ${a} more than ${b}`)], [
      { sort: 'recall', q: w(`do I like ${a} or ${b} better?`, `which do I prefer, ${b} or ${a}?`), want: new RegExp(`^(?!.*\\b(?:prefer|like)s? ${esc(b)}\\b).*\\b${esc(a)}\\b`, 'i'), not: UNKNOWN },
      { sort: 'recall', q: w(`what is my favourite ${kind}?`, `what ${kind} do I prefer?`), want: word(a), not: UNKNOWN },
    ]);
  }

  // ---------------------------------------------------------------- corrections: the later word wins, everywhere
  {
    const [first, second] = some(w(['Corolla', 'Civic', 'Golf', 'Mazda3'], ['Focus', 'Leaf', 'Prius', 'Outback']), 2);
    add('corrections', 'a car, corrected', [`my car is a ${first}`, w(`actually my car is a ${second}`, `sorry, my car is a ${second}, not a ${first}`)], [
      { sort: 'correct', q: w('what car do I drive?', 'what car do I have?'), want: word(second), not: new RegExp(`drive an? ${first}|car is an? ${first}`, 'i') },
      { sort: 'correct', q: w('which car is mine?', "what's my car?"), want: word(second), not: new RegExp(`drive an? ${first}|car is an? ${first}`, 'i') },
    ]);
    const who = pick(NAMES), [c1, c2] = some(CITIES, 2);
    add('corrections', 'a place, corrected', [`${who} lives in ${c1}`, w(`no wait, ${who} lives in ${c2}`, `${who} moved to ${c2}`)], [
      { sort: 'correct', q: w(`where does ${who} live?`, `where is ${who} living now?`), want: word(c2), not: new RegExp(`lives in ${c1}`, 'i') },
    ]);
  }
  return out;
}

/** A reply as the words a person reads. */
export function textOf(r: Reply): string {
  const x = r as Reply & { text?: string; result?: string; lead?: string; parts?: { reply: Reply }[] };
  const body = x.kind === 'multi' ? (x.parts ?? []).map(p => textOf(p.reply)).join(' ') : x.kind === 'calc' ? `${x.result}` : x.text ?? '';
  return `${x.lead ? `${x.lead} ` : ''}${body}`.trim();
}
/** a reply that blames files for something that was never about files: never a pass */
const FILES = /No folders|in your files|your folders|isn't in your files/i;
const passes = (p: Probe, t: string) => p.want.test(t) && !(p.not && p.not.test(t)) && !FILES.test(t);

export interface Result { channel: Channel; lesson: string; probe: Probe; before: string; after: string; restart: string; knewBefore: boolean; learned: boolean; kept: boolean }
export interface Score { learned: number; kept: number; total: number }

/**
 * Runs every lesson. `fresh()` gives MindBot with an empty memory; `restart()` gives it again as after a restart,
 * with what it keeps on the device (each is a new load of every module).
 */
export async function run(set: Lesson[], fresh: () => Promise<Respond>, restart: () => Promise<Respond>) {
  const results: Result[] = [];
  for (const l of set) {
    /* before: a fresh memory, nothing taught */
    let say = await fresh();
    const before: string[] = [];
    for (const p of l.probes) before.push(textOf(await say(p.q)));
    /* taught, in a fresh memory again; a question back ("want me to remember that?") is answered yes */
    say = await fresh();
    for (const t of l.teach) { const r = textOf(await say(t)); if (/\b(?:remember that|keep that|yes or no)\b.*\?|\(yes or no\)/i.test(r)) await say('yes'); }
    const after: string[] = [];
    for (const p of l.probes) after.push(textOf(await say(p.q)));
    say = await restart();
    const again: string[] = [];
    for (const p of l.probes) again.push(textOf(await say(p.q)));
    l.probes.forEach((p, k) => {
      const knewBefore = p.sort !== 'abstain' && passes(p, before[k]);
      const learned = p.sort === 'abstain' ? passes(p, after[k]) : !knewBefore && passes(p, after[k]);
      results.push({ channel: l.channel, lesson: l.name, probe: p, before: before[k], after: after[k], restart: again[k], knewBefore, learned, kept: learned && passes(p, again[k]) });
    });
  }
  const tally = <K extends string>(keys: K[], of: (r: Result) => K) => Object.fromEntries(keys.map(k => { const rs = results.filter(r => of(r) === k); return [k, { learned: rs.filter(r => r.learned).length, kept: rs.filter(r => r.kept).length, total: rs.length }]; })) as Record<K, Score>;
  return { results, byChannel: tally(CHANNELS, r => r.channel), bySort: tally(SORTS, r => r.probe.sort), kept: results.filter(r => r.kept).length, total: results.length, knewBefore: results.filter(r => r.knewBefore).length };
}

/** The scores as a person reads them. */
export function report(title: string, s: Awaited<ReturnType<typeof run>>): string {
  const row = (k: string, v: Score) => `  ${k.padEnd(12)} learned ${String(v.learned).padStart(2)}/${v.total}  kept after restart ${String(v.kept).padStart(2)}/${v.total}`;
  return [`\n${title}`, ...CHANNELS.map(c => row(c, s.byChannel[c])), '  by sort:', ...SORTS.map(c => row(c, s.bySort[c])), `  total kept ${s.kept}/${s.total}${s.knewBefore ? ` (${s.knewBefore} known before teaching, not counted)` : ''}`, ''].join('\n');
}
