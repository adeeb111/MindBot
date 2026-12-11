// @vitest-environment happy-dom
// The procedures stage through normal Ask: "how do I …?" is answered with the steps of the app's own procedure,
// planned to its goal; a forbidden step is never told, a step that needs approval says so, nothing is run, and a
// procedure that isn't valid is ignored.
import { it, expect, beforeEach } from 'vitest';
import { createMindBot } from '../src/index';
import { goalOf, pick } from '../src/stages/procedures';

beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });
const src = { docs: async () => [], attached: [], model: false } as never;
const exportReport = { id: 'export-report', version: 1, steps: [
  { id: 'open', tool: 'open-report', authorization: 'none', pre: [], effects: [{ fact: 'open', holds: true }] },
  { id: 'pick', tool: 'pick-format', authorization: 'none', pre: [{ fact: 'open', holds: true }], effects: [{ fact: 'format', holds: true }] },
  /* a shorter route, but forbidden: never planned, never told */
  { id: 'wipe', tool: 'wipe-all', authorization: 'forbidden', pre: [], effects: [{ fact: 'saved', holds: true }] },
  { id: 'save', tool: 'save-file', authorization: 'confirm', pre: [{ fact: 'format', holds: true }], effects: [{ fact: 'saved', holds: true }] }] };
const labels = { open: 'Open the report', pick: 'Pick a format', save: 'Save the file' };

it('tells the planned steps of the app\'s procedure, and cites it', async () => {
  let asked = 0;
  const bot = createMindBot({ space: 'pr1', host: { procedures: () => { asked++; return [{ title: 'export a report', procedure: exportReport, labels }]; } } });
  for (const q of ['how do I export a report?', 'What are the steps to export a report?']) {
    const r = await bot.respond(q, src) as { kind: string; text: string; steps: string[]; cites: { path: string; name: string }[] };
    expect(r.kind).toBe('steps');
    expect(r.text).toBe('To export a report:');
    expect(r.steps).toEqual(['Open the report', 'Pick a format', 'Save the file (asks you first)']);
    expect(r.cites).toEqual([{ path: 'procedure:export-report', name: 'export a report', where: 'the app\'s procedures' }]);
    expect(JSON.stringify(r)).not.toMatch(/wipe/i);
  }
  expect(asked).toBe(2);
});

it('plans from where it starts to the goal the app names', async () => {
  const bot = createMindBot({ space: 'pr2', host: { procedures: () => [{ title: 'choose a report format', procedure: exportReport, labels, start: ['open'], goal: [{ fact: 'format', holds: true }] }] } });
  const r = await bot.respond('how do I choose a report format?', src) as { steps: string[] };
  expect(r.steps).toEqual(['Pick a format']);
});

it('ignores a procedure that is not valid, a hook that throws, and a goal no procedure fits', async () => {
  const bad = createMindBot({ space: 'pr3', host: { procedures: () => [{ title: 'export a report', procedure: { id: 'Bad Id', version: 1, steps: [] } }] } });
  expect((await bad.respond('how do I export a report?', src) as { kind: string }).kind).not.toBe('steps');
  const throws = createMindBot({ space: 'pr4', host: { procedures: () => { throw new Error('no'); } } });
  expect((await throws.respond('how do I export a report?', src) as { kind: string }).kind).not.toBe('steps');
  const other = createMindBot({ space: 'pr5', host: { procedures: () => [{ title: 'export a report', procedure: exportReport, labels }] } });
  expect((await other.respond('how do I reset the printer?', src) as { kind: string }).kind).not.toBe('steps');
});

it('says nothing it cannot reach: no allowed route means no steps', async () => {
  const stuck = { id: 'stuck', version: 1, steps: [{ id: 'go', tool: 'go', authorization: 'forbidden', pre: [], effects: [{ fact: 'done', holds: true }] }] };
  const bot = createMindBot({ space: 'pr6', host: { procedures: () => [{ title: 'finish the job', procedure: stuck }] } });
  expect((await bot.respond('how do I finish the job?', src) as { kind: string }).kind).not.toBe('steps');
});

it('reads the goal and picks the closest title', () => {
  expect(goalOf('how do I export a report?')).toBe('export a report');
  expect(goalOf('walk me through exporting reports')).toBe('exporting reports');
  expect(goalOf('what is a report?')).toBeNull();
  const list = [{ title: 'export a report', procedure: exportReport }, { title: 'print a report', procedure: exportReport }];
  expect(pick('exporting reports', list)?.title).toBe('export a report');
  expect(pick('print the report', list)?.title).toBe('print a report');
  expect(pick('delete everything', list)).toBeNull();
});
