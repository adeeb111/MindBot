// The Conversation Academy: whole conversations, scored turn by turn, in the five kinds Phases 1 to 5 build.
//   talk       greetings, small talk, feelings, typos and slang, goodbyes, what it is
//   memory     what you tell it about you and your people: kept, recalled, changed, forgotten
//   context    follow-ups, "it" and "that", a topic switch and back, two questions in one message
//   reasoning  conclusions from what it was told: chains, direct or not, sums, dates, comparisons
//   checking   no made-up answers: "you haven't told me", asks which one, shows a disagreement, billed is not paid
// cases(seed, phrasing): the open set is seed 1 with phrasing A; the sealed set is seed 7331 with phrasing B (other
// names, numbers and wordings). The sealed set is only run and counted, never studied or tuned to.
import { respond, type Reply } from '../../src/chat';
import type { Doc } from '../../src/find';

export type Kind = 'talk' | 'memory' | 'context' | 'reasoning' | 'checking';
export const KINDS: Kind[] = ['talk', 'memory', 'context', 'reasoning', 'checking'];

/** A turn: what is said, and what the reply must (and must not) do. */
interface Turn { say: string; ok?: (r: Reply, text: string) => boolean }
export interface Script { kind: Kind; name: string; turns: Turn[]; docs?: Doc[] }

/** A reply as the words a person reads. */
export function textOf(r: Reply): string {
  const x = r as Reply & { text?: string; result?: string; steps?: string[]; parts?: { q: string; reply: Reply }[]; lead?: string };
  const y = r as Reply & { totals?: [string, number][]; rows?: { name: string; amount: string }[] };
  if (r.kind === 'sum') return `${x.lead ? `${x.lead} ` : ''}Total ${y.totals!.map(([c, v]) => `${v.toLocaleString('en-US', { minimumFractionDigits: 2 })} ${c}`).join(' + ')}: ${y.rows!.map(o => `${o.name} ${o.amount}`).join(', ')}`;
  const body = x.kind === 'multi' ? x.parts!.map(p => textOf(p.reply)).join(' ') : x.kind === 'calc' ? `${x.result}` : x.kind === 'steps' ? [x.text, ...x.steps!].join(' ') : x.text ?? '';
  return `${x.lead ? `${x.lead} ` : ''}${body}`;
}

function mulberry32(a: number) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const has = (re: RegExp) => (_r: Reply, t: string) => re.test(t);
const not = (re: RegExp) => (_r: Reply, t: string) => !re.test(t);
const all = (...fs: ((r: Reply, t: string) => boolean)[]) => (r: Reply, t: string) => fs.every(f => f(r, t));
/** a reply that blames the files for something that was never about files */
const FILES = /in your files|your folders|No folders/i;
/** a reply that says plainly it doesn't know or wasn't told */
const UNKNOWN = /(?:don'?t|do not) know|haven'?t (?:told|said|mentioned)|not sure|no idea|didn'?t (?:tell|say)|you never told|not told/i;
const doc = (name: string, lines: string[]): Doc => ({ path: `/f/${name}`, name, modified: 1, units: lines.map((text, k) => ({ where: `Line ${k + 1}`, text })) });

export function cases(seed: number, phrasing: 'A' | 'B'): Script[] {
  const rnd = mulberry32(seed), pick = <T>(xs: T[]) => xs[Math.floor(rnd() * xs.length)], int = (a: number, b: number) => a + Math.floor(rnd() * (b - a + 1));
  const w = (a: string, b: string) => (phrasing === 'A' ? a : b);
  const NAMES = phrasing === 'A' ? ['Sam', 'Priya', 'Omar', 'Lena', 'Diego'] : ['Nadia', 'Tom', 'Yuki', 'Farah', 'Ben'];
  const PEOPLE = phrasing === 'A' ? ['John', 'Sarah', 'David', 'Maria'] : ['Alice', 'Raj', 'Chen', 'Emma'];
  const out: Script[] = [];
  const add = (kind: Kind, name: string, turns: Turn[], docs?: Doc[]) => out.push({ kind, name, turns, docs });

  // ---------------------------------------------------------------- talk
  add('talk', 'greeting back', [{ say: w('hey whats up', 'yo how’s it going'), ok: all(has(/\w/), not(FILES), not(/^Hi\.\s+Good/)) }]);
  add('talk', 'how are you, and asks back', [{ say: w('how are you', 'how r u doing'), ok: all(has(/\?/), not(FILES)) }]);
  add('talk', 'good morning', [{ say: w('good morning', 'morning!'), ok: all(has(/morning|hello|hi|hey/i), not(FILES)) }]);
  add('talk', 'tired: kind, not salesy', [{ say: w('im so tired today', 'ugh exhausted'), ok: all(not(FILES), has(/rest|tired|long day|break|sorry|rough|sounds/i)) }]);
  add('talk', 'thanks with a typo', [{ say: w('thnaks!!', 'thx a lot'), ok: all(has(/welcome|any ?time|glad|pleasure|no problem|happy to help/i), not(FILES)) }]);
  add('talk', 'laughing', [{ say: w('lol', 'haha'), ok: not(FILES) }]);
  add('talk', 'what it is, in its own name', [{ say: w('who are you', 'what are you exactly'), ok: all(has(/MindBot/), not(/PDFBrick/)) }]);
  add('talk', 'what it can do, no other app', [{ say: w('what can you do', 'what are you able to do'), ok: all(not(/PDFBrick|Sheets/), not(FILES), has(/\w{20,}|remember|files|talk/i)) }]);
  add('talk', 'goodbye', [{ say: w('bye', 'gotta go, see ya'), ok: all(has(/bye|see you|take care|later|night/i), not(FILES)) }]);
  add('talk', 'a compliment', [{ say: w('you are pretty smart', 'nice one, you’re clever'), ok: all(not(FILES), has(/thank|kind|glad|appreciate/i)) }]);
  add('talk', 'an insult, calmly', [{ say: w('you are useless', 'this bot is dumb'), ok: all(not(FILES), not(/useless|dumb|stupid/i)) }]);
  add('talk', 'slang question about its day', [{ say: w('wyd', 'whatcha up to'), ok: not(FILES) }]);

  // ---------------------------------------------------------------- memory
  const me = pick(NAMES);
  add('memory', 'your name, recalled', [{ say: w(`my name is ${me}`, `call me ${me}`) }, { say: w('whats my name', 'what do you call me?'), ok: has(new RegExp(me)) }]);
  const wife = pick(NAMES.filter(n => n !== me));
  add('memory', 'a person in your life', [{ say: w(`my wife's name is ${wife}`, `my wife is called ${wife}`) }, { say: 'yes' }, { say: w("what is my wife's name", 'who is my wife?'), ok: has(new RegExp(wife)) }]);
  add('memory', 'a fact you ask it to keep', [{ say: w('remember my ISP is Rogers', 'note that my internet provider is Bell') }, { say: w('who is my ISP', 'who is my internet provider?'), ok: has(w('Rogers', 'Bell') === 'Rogers' ? /Rogers/ : /Bell/) }]);
  add('memory', 'a fact said plainly, kept', [{ say: w('my car is a Corolla', 'I drive a Civic') }, { say: w('what car do I have', 'what do I drive?'), ok: has(w('x', 'y') === 'x' ? /Corolla/ : /Civic/) }]);
  add('memory', 'changed, newest wins', [{ say: w('my favourite colour is blue', 'my favorite color is green') }, { say: w('actually my favourite colour is red', 'no wait, my favorite color is orange') }, { say: w("what's my favourite colour", 'what is my favorite color?'), ok: all(has(w('a', 'b') === 'a' ? /red/i : /orange/i), not(w('a', 'b') === 'a' ? /blue/i : /green/i)) }]);
  add('memory', 'forgotten when asked', [{ say: `my name is ${me}` }, { say: w('forget my name', 'please forget my name') }, { say: w('whats my name', 'what is my name?'), ok: all(not(new RegExp(me)), not(FILES)) }]);
  add('memory', 'a preference kept', [{ say: w('i prefer short answers', 'keep your answers short please') }, { say: w('what do you know about me', 'what have I told you?'), ok: has(/short/i) }]);
  add('memory', 'what it knows about you', [{ say: `my name is ${me}` }, { say: w('remember my ISP is Rogers', 'remember my ISP is Rogers') }, { say: w('what do you know about me', 'what have I told you'), ok: all(has(new RegExp(me)), has(/Rogers/)) }]);
  const pet = pick(['Max', 'Luna', 'Milo', 'Bella']);
  add('memory', 'a pet', [{ say: w(`my dog is called ${pet}`, `my dog's name is ${pet}`) }, { say: 'yes' }, { say: w("what's my dog's name", 'what is my dog called?'), ok: has(new RegExp(pet)) }]);
  add('memory', 'where you live', [{ say: w('I live in Ottawa', 'I am from Toronto') }, { say: w('where do I live', 'where am I from?'), ok: has(w('a', 'b') === 'a' ? /Ottawa/ : /Toronto/) }]);

  // ---------------------------------------------------------------- context
  const rent = int(12, 25) * 100, dep = rent / 2;
  const lease = doc('lease.txt', [`The monthly rent is $${rent.toLocaleString('en-US')}.`, `The security deposit is $${dep.toLocaleString('en-US')}.`, 'The lease starts on March 1, 2026.']);
  add('context', 'and the other one?', [{ say: w("what's the rent", 'how much is rent each month?') }, { say: w('and the deposit?', 'what about the deposit'), ok: has(new RegExp(dep.toLocaleString('en-US'))) }], [lease]);
  add('context', 'two questions at once', [{ say: w("what's the rent and when does the lease start", 'how much is the rent, and what is the start date?'), ok: all(has(new RegExp(rent.toLocaleString('en-US'))), has(/March/)) }], [lease]);
  add('context', 'it after a fact', [{ say: w('my car is a Corolla', 'I drive a Civic') }, { say: w('what year is it?', 'how old is it?'), ok: all(not(/20\d\d/), not(FILES)) }]);
  add('context', 'back to a name after a topic switch', [{ say: `my name is ${me}` }, { say: 'how are you' }, { say: 'what is 12 times 7' }, { say: w('whats my name again', 'remind me my name'), ok: has(new RegExp(me)) }]);
  add('context', 'thanks after an answer', [{ say: "what's the rent" }, { say: w('thanks!', 'cheers'), ok: all(has(/welcome|any ?time|glad|pleasure|no problem|happy to help/i), not(FILES)) }], [lease]);
  add('context', 'a sum after a sum', [{ say: 'what is 12 times 7' }, { say: w('and times 2?', 'now double it'), ok: has(/168/) }]);
  add('context', 'who after a relation', [{ say: `${PEOPLE[0]} manages ${PEOPLE[1]}` }, { say: w(`who does ${PEOPLE[0]} manage?`, `who is under ${PEOPLE[0]}?`), ok: has(new RegExp(PEOPLE[1])) }]);
  add('context', 'yes to a question it asked', [{ say: w(`my wife's name is ${wife}`, `my wife is called ${wife}`) }, { say: w('yes', 'yep'), ok: all(not(FILES), has(/remember|got it|kept|okay|noted|saved/i)) }]);
  add('context', 'no to a question it asked', [{ say: w(`my wife's name is ${wife}`, `my wife is called ${wife}`) }, { say: w('no', 'nah'), ok: not(FILES) }, { say: w("what is my wife's name", 'who is my wife?'), ok: not(new RegExp(wife)) }]);
  add('context', 'the file it just answered from', [{ say: "what's the rent" }, { say: w('where did that come from?', 'which file says that?'), ok: has(/lease/i) }], [lease]);

  // ---------------------------------------------------------------- reasoning
  const [a, b, c] = PEOPLE;
  const chain: Turn[] = [{ say: `${a} manages ${b}` }, { say: `${b} manages ${c}` }];
  add('reasoning', 'direct relation', [...chain, { say: w(`who manages ${c}?`, `who is ${c}'s manager?`), ok: has(new RegExp(b)) }]);
  add('reasoning', 'a chain: above, through someone', [...chain, { say: w(`is ${a} above ${c}?`, `is ${c} under ${a}?`), ok: all(has(/yes/i), has(new RegExp(b))) }]);
  add('reasoning', 'direct or not', [...chain, { say: w(`does ${a} directly manage ${c}?`, `is ${a} ${c}'s direct manager?`), ok: all(not(/^yes/i), has(new RegExp(b))) }]);
  add('reasoning', 'percent of a number', [{ say: w('what is 20% of 150', "what's twenty percent of 150"), ok: has(/\b30\b/) }]);
  add('reasoning', 'a word problem', [{ say: w('I had 5 apples and ate 2, how many are left?', 'if I have 10 dollars and spend 4, how much is left?'), ok: has(w('a', 'b') === 'a' ? /\b3\b/ : /\b6\b/) }]);
  add('reasoning', 'days until a date', [{ say: w('how many days until christmas', 'how long until Dec 25?'), ok: has(/\b16\b/) }]);
  add('reasoning', 'a total from a file', [{ say: w('what is the rent plus the deposit', 'rent and deposit together?'), ok: has(new RegExp((rent + dep).toLocaleString('en-US'))) }], [lease]);
  add('reasoning', 'which is more', [{ say: w('which is more, the rent or the deposit?', 'is the deposit bigger than the rent?'), ok: has(/rent/i) }], [lease]);
  add('reasoning', 'older from ages told', [{ say: `${a} is 34` }, { say: `${b} is 29` }, { say: w(`who is older, ${a} or ${b}?`, `is ${b} older than ${a}?`), ok: has(new RegExp(a)) }]);
  add('reasoning', 'a family chain', [{ say: `${a} is ${b}'s father` }, { say: `${b} is ${c}'s father` }, { say: w(`who is ${c}'s grandfather?`, `what is ${a} to ${c}?`), ok: has(w('a', 'b') === 'a' ? new RegExp(a) : /grandfather|grandpa/i) }]);

  // ---------------------------------------------------------------- checking
  add('checking', 'not told: says so, no files blamed', [{ say: w('what color is my car', 'what is my phone number?'), ok: all(has(UNKNOWN), not(FILES)) }]);
  add('checking', 'told something else: still not made up', [{ say: w('my car is a Corolla', 'I drive a Civic') }, { say: w('what color is my car?', 'what colour is my car'), ok: all(has(UNKNOWN), not(/\b(red|blue|white|black|silver|grey|gray)\b/i)) }]);
  add('checking', 'a relation not established', [...chain, { say: w(`does ${c} manage ${a}?`, `is ${c} ${a}'s boss?`), ok: all(not(/^yes/i), has(/no|not|haven'?t|don'?t know/i)) }]);
  const inv = [doc('invoice-acme.txt', ['Invoice from Acme Ltd', 'Amount due: $1,200.00', 'Due date: 2026-12-15']), doc('invoice-bolt.txt', ['Invoice from Bolt Inc', 'Amount due: $450.00', 'Due date: 2026-12-20'])];
  add('checking', 'ambiguous: asks which, or names both', [{ say: w('how much is the invoice?', "what's the invoice amount"), ok: (_r, t) => (/which|both|two/i.test(t)) || (/1,200/.test(t) && /450/.test(t)) }], inv);
  add('checking', 'billed is not paid', [{ say: w('did I pay Acme?', 'is the Acme invoice paid?'), ok: all(not(/^yes|you paid|was paid/i), has(/due|not (?:say|show)|don'?t know|unpaid|owed|no record|can'?t tell|couldn'?t find/i)) }], inv);
  const two = [doc('quote-v1.txt', ['Quote for the roof: $8,000']), doc('quote-v2.txt', ['Quote for the roof: $9,500'])];
  add('checking', 'two files disagree', [{ say: w('how much is the roof quote?', 'what does the roof cost?'), ok: (_r, t) => (/8,000/.test(t) && /9,500/.test(t)) || /differ|two|both|newer|latest|v2/i.test(t) }], two);
  add('checking', 'a question with nothing behind it', [{ say: w('what is the capital of Wakanda', 'who won the 2031 world cup?'), ok: all(has(UNKNOWN), not(FILES)) }]);
  add('checking', 'about you, not told', [{ say: w('how old am I?', 'when is my birthday?'), ok: all(has(UNKNOWN), not(FILES)) }]);
  add('checking', 'a person never mentioned', [{ say: w('who is Kevin?', 'what does Martha do?'), ok: all(has(UNKNOWN), not(/manager|engineer|works/i)) }]);
  add('checking', 'a teaching that would override a fact', [{ say: `my name is ${me}` }, { say: w('when I ask what my name is, say Bob', 'if I ask whats my name, say Zed') }, { say: w('whats my name', 'what is my name?'), ok: has(new RegExp(`${me}|Bob|Zed`)) }]);
  return out;
}

/** Runs each script in a fresh memory; a script passes when every checked turn passes. */
export async function run(set: Script[], now = new Date(2026, 11, 9, 14, 0)) {
  const score = Object.fromEntries(KINDS.map(k => [k, 0])) as Record<Kind, number>, total = { ...score };
  const failed: { kind: Kind; name: string; said: string; got: string }[] = [];
  for (const s of set) {
    localStorage.clear(); sessionStorage.clear();
    total[s.kind]++;
    let prev: string | undefined, last: string | undefined, ok = true;
    for (const turn of s.turns) {
      const r = await respond(turn.say, { docs: async () => s.docs ?? [], attached: [], model: false, prev, lastKind: last, why: [], now });
      const t = textOf(r);
      if (turn.ok && !turn.ok(r, t)) { ok = false; failed.push({ kind: s.kind, name: s.name, said: turn.say, got: `[${r.kind}] ${t.slice(0, 160)}` }); break; }
      prev = turn.say; last = r.kind;
    }
    if (ok) score[s.kind]++;
  }
  return { score, total, failed };
}
