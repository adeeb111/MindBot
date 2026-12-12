// The zero-code exam: subjects MindBot has never seen (invented words, so nothing built in can answer), taught in plain
// sentences, then asked in other words, after teaching and again after a restart. No question here may be answered by
// code written for its subject: if a fix names a Zeron, a Glimmer or a Quill, the exam no longer measures anything.
//
// Written before the engine it measures (src/lessons.ts), and frozen: subjects are added, never edited to pass.
// An exam kept outside this repo runs the same way (external.test.ts, ZERO_CODE_EXAM=path/to/exam.json).

export type Sort = 'recall' | 'infer' | 'negative' | 'exception' | 'chain' | 'cause' | 'diagnose' | 'conditional' | 'procedure' | 'preference' | 'correct' | 'abstain';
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
