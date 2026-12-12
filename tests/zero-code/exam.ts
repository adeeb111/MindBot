// The zero-code exam: subjects MindBot has never seen (invented words, so nothing built in can answer), taught in plain
// sentences, then asked in other words, after teaching and again after a restart. No question here may be answered by
// code written for its subject: if a fix names a Zeron, a Glimmer or a Quill, the exam no longer measures anything.
//
// Written before the engine it measures (src/lessons.ts), and frozen: subjects are added, never edited to pass.
// An exam kept outside this repo runs the same way (external.test.ts, ZERO_CODE_EXAM=path/to/exam.json).

export type Sort = 'recall' | 'infer' | 'negative' | 'exception' | 'chain' | 'cause' | 'diagnose' | 'conditional' | 'procedure' | 'preference' | 'correct' | 'abstain' | 'temporal' | 'experience' | 'analogy' | 'skill' | 'meta';
export interface Ask { q: string; sort: Sort; want: string; not?: string }
export interface Subject { name: string; teach: string[]; asks: Ask[] }
export interface Exam { subjects: Subject[] }

const DONT = "don't know|haven't told|can't tell|not sure|no idea|nothing about";

export const OPEN: Exam = { subjects: [
  { name: 'a machine and its crystal', teach: ['Every Zeron requires a blue crystal to operate.', 'A damaged crystal causes overheating.', 'Alpha is a Zeron.'], asks: [
    { q: 'What does Alpha need to operate?', sort: 'infer', want: 'blue crystal' },
    { q: "What happens if Alpha's crystal is damaged?", sort: 'cause', want: 'overheat' },
    { q: 'Can Alpha operate without a crystal?', sort: 'infer', want: '^no' },
    { q: 'What would you investigate if Alpha overheats?', sort: 'diagnose', want: 'crystal' },
    { q: 'Is Alpha a Zeron?', sort: 'recall', want: '^yes' },
    { q: 'What does Beta need to operate?', sort: 'abstain', want: DONT, not: 'crystal' },
  ] },
  { name: 'kinds, and a kind not all of whom do something', teach: ['Glimmers are plants.', 'All plants need light.', 'Not all glimmers glow at night.', 'Fen is a glimmer.'], asks: [
    { q: 'Does Fen need light?', sort: 'infer', want: '^yes' },
    { q: 'Is a glimmer a plant?', sort: 'recall', want: '^yes' },
    { q: 'Do all glimmers glow at night?', sort: 'negative', want: '^no' },
    { q: 'Does Fen glow at night?', sort: 'negative', want: DONT, not: '^(?:yes|no)\\b' },
    { q: 'Does Fen need water?', sort: 'abstain', want: DONT, not: '^(?:yes|no)\\b' },
  ] },
  { name: 'a rule with an exception', teach: ['Birds can fly.', 'Penguins are birds.', 'Penguins cannot fly.', 'Pip is a penguin.', 'Robin is a bird.'], asks: [
    { q: 'Can Pip fly?', sort: 'exception', want: '^no' },
    { q: 'Can Robin fly?', sort: 'infer', want: '^yes' },
    { q: 'Is Pip a bird?', sort: 'infer', want: '^yes' },
  ] },
  { name: 'reaching through another', teach: ['Router A can reach Router B.', 'Router B can reach Router C.'], asks: [
    { q: 'Can Router A reach Router C?', sort: 'chain', want: 'possibl|may|might|probabl|likely', not: '^yes\\.' },
    { q: 'Can Router A reach Router B?', sort: 'recall', want: '^yes' },
    { q: 'Can Router C reach Router A?', sort: 'abstain', want: DONT, not: '^yes' },
  ] },
  { name: 'one cause leading to another', teach: ['Frost on the vents leads to poor airflow.', 'Poor airflow causes overheating.'], asks: [
    { q: 'What can frost on the vents lead to?', sort: 'cause', want: 'airflow' },
    { q: 'What happens when there is frost on the vents?', sort: 'chain', want: 'overheat' },
    { q: 'Why would the unit overheat?', sort: 'diagnose', want: 'airflow' },
  ] },
  { name: 'what to do when', teach: ['If the pump rattles, tighten the bolts.'], asks: [
    { q: 'What should I do when the pump rattles?', sort: 'conditional', want: 'tighten' },
    { q: 'The pump is rattling, what now?', sort: 'conditional', want: 'tighten' },
  ] },
  { name: 'how to do something', teach: ['To reset a Quill, hold the dial, then press the side button, then wait ten seconds.'], asks: [
    { q: 'How do I reset a Quill?', sort: 'procedure', want: 'hold the dial[\\s\\S]*press the side button[\\s\\S]*wait ten seconds' },
    { q: 'What is the first step to reset a Quill?', sort: 'procedure', want: 'hold the dial', not: 'side button' },
  ] },
  { name: 'a preference', teach: ['I prefer green tea over black tea.'], asks: [
    { q: 'Which do I prefer, black tea or green tea?', sort: 'preference', want: 'green', not: 'prefer black' },
    { q: 'Do I like black tea more than green tea?', sort: 'preference', want: '^no' },
  ] },
  { name: 'a rule corrected', teach: ['Every Vortan runs on salt water.', 'Actually, every Vortan runs on fresh water.', 'Kel is a Vortan.'], asks: [
    { q: 'What does Kel run on?', sort: 'correct', want: 'fresh water', not: 'salt' },
  ] },
  { name: 'the particular over the general', teach: ['Every Selk is silent.', 'Mira is a Selk.', 'Mira is not silent.'], asks: [
    { q: 'Is Mira silent?', sort: 'exception', want: '^no' },
    { q: 'Is a Selk silent?', sort: 'infer', want: '^yes' },
  ] },
  /* added later, before the code for them was written: time, what was tried, likeness, skills, knowing what it knows */
  { name: 'something that was true and is no longer', teach: ['Dorrin used to guard the north gate.', 'Dorrin no longer guards the north gate.', 'Sella guards the north gate now.', 'The bridge at Kell was closed until last spring.'], asks: [
    { q: 'Does Dorrin guard the north gate?', sort: 'temporal', want: '^no' },
    { q: 'Did Dorrin ever guard the north gate?', sort: 'temporal', want: '^yes' },
    { q: 'Who guards the north gate now?', sort: 'temporal', want: 'sella', not: 'dorrin guards' },
    { q: 'Is the bridge at Kell closed now?', sort: 'temporal', want: '^no' },
  ] },
  { name: 'what was tried, and how it went', teach: ['If the lantern flickers, trim the wick.', 'I trimmed the wick last week and it did not help.', 'Cleaning the glass fixed it.'], asks: [
    { q: 'The lantern is flickering, what should I do?', sort: 'experience', want: 'trim[\\s\\S]*(?:did ?n.t help|didn.t work|not help|failed)|clean' },
    { q: 'Did trimming the wick work?', sort: 'experience', want: '^no' },
    { q: 'What worked for the lantern?', sort: 'experience', want: 'clean' },
  ] },
  { name: 'one thing like another', teach: ['Every Morrow needs fresh oil each week.', 'A Brindle is like a Morrow.'], asks: [
    { q: 'Does a Brindle need fresh oil?', sort: 'analogy', want: 'possibl|probabl|likely|may|might', not: '^yes\\.' },
    { q: 'Is a Brindle a Morrow?', sort: 'analogy', want: DONT + '|^no|not the same|like', not: '^yes' },
  ] },
  { name: 'a skill: what it needs, what can go wrong, how to tell it worked', teach: ['To light a Feld stove, open the vent, then strike the flint, then feed it dry moss.', 'Before you light a Feld stove, make sure the ash tray is empty.', 'If the flint does not spark, wet it and dry it again.', 'You know the Feld stove is lit when the chimney hums.'], asks: [
    { q: 'What do I need to check before lighting a Feld stove?', sort: 'skill', want: 'ash tray' },
    { q: "What if the flint doesn't spark?", sort: 'skill', want: 'wet' },
    { q: 'How can I tell the Feld stove is lit?', sort: 'skill', want: 'hum' },
    { q: 'How do I light a Feld stove?', sort: 'skill', want: 'ash tray[\\s\\S]*open the vent[\\s\\S]*strike the flint' },
  ] },
  { name: 'knowing what it knows', teach: ['Every Tamber eats copper.', 'Rook is a Tamber.', 'Tambers sleep in winter.', 'Not all Tambers sleep in winter.'], asks: [
    { q: 'How well do you know Tambers?', sort: 'meta', want: 'contradict|disagree|conflict' },
    { q: 'What do you not know about Rook?', sort: 'meta', want: 'sleep|winter|asked|gap|don.t know' },
    { q: "Why can't you tell me whether Rook sleeps in winter?", sort: 'meta', want: 'not all|disagree|contradict' },
  ] },
] };

export interface Result { subject: string; q: string; sort: Sort; after: string; restart: string; ok: boolean; kept: boolean }
/** Teaches each subject in a fresh memory, asks after teaching and after a restart (the caller's `restart`). */
export async function run(exam: Exam, fresh: () => Promise<void>, restart: () => Promise<void>, ask: (q: string) => Promise<string>): Promise<Result[]> {
  const out: Result[] = [];
  for (const s of exam.subjects) {
    await fresh();
    for (const t of s.teach) await ask(t);
    const after: string[] = [];
    for (const a of s.asks) after.push(await ask(a.q));
    await restart();
    for (const [i, a] of s.asks.entries()) {
      const restart = await ask(a.q);
      const pass = (x: string) => new RegExp(a.want, 'i').test(x) && !(a.not && new RegExp(a.not, 'i').test(x));
      out.push({ subject: s.name, q: a.q, sort: a.sort, after: after[i], restart, ok: pass(after[i]), kept: pass(after[i]) && pass(restart) });
    }
  }
  return out;
}
export function report(rs: Result[]): string {
  const sorts = [...new Set(rs.map(r => r.sort))];
  const lines = sorts.map(s => { const x = rs.filter(r => r.sort === s); return `  ${s.padEnd(12)} ${x.filter(r => r.kept).length}/${x.length}`; });
  const fails = rs.filter(r => !r.kept).map(r => `  x ${r.subject}: "${r.q}" -> ${r.ok ? `(lost after restart) ${r.restart}` : r.after}`);
  return [...lines, `  total kept ${rs.filter(r => r.kept).length}/${rs.length}`, ...fails].join('\n');
}
