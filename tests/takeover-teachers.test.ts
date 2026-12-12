// @vitest-environment happy-dom
// Studying with teachers: nothing a teacher says is kept until two agree and it passes MindBot's own offline check;
// what you told always wins; one teacher alone waits for you; a teacher's word can be taken back.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { Teacher, TeachRequest } from '../src/host';

const src = { docs: async () => [], attached: [], model: false } as never;
async function say(q: string) { const { respond } = await import('../src/chat'); return ((await respond(q, src)) as { text?: string }).text ?? ''; }
const teacher = (name: string, answers: Partial<Record<TeachRequest['want'], string>>, seen?: TeachRequest[]): Teacher =>
  ({ name, ask: async req => { seen?.push(req); return answers[req.want] ?? ''; } });

describe('studying with teachers', () => {
  beforeEach(async () => { localStorage.clear(); sessionStorage.clear(); vi.resetModules(); });
  async function host(teachers: Teacher[]) { const { setHost } = await import('../src/host'); setHost({ teachers }); }

  it('keeps what two teachers agree on, after its own check, and says who taught it', async () => {
    await host([teacher('ada', { explain: 'Every Tamber eats copper. Tambers live in caves.' }), teacher('bo', { explain: 'Tambers live in caves.', exceptions: 'Every Tamber eats copper.' })]);
    await say('Rook is a Tamber.');
    const r = await say('Study Tambers');
    expect(r).toMatch(/Kept, after my own check/);
    expect(r).toMatch(/eats copper/);
    expect(await say('Does Rook eat copper?')).toMatch(/^Yes[\s\S]*ada and bo/);
  });

  it('one teacher alone is never enough: it waits for you to confirm', async () => {
    await host([teacher('ada', { explain: 'Every Tamber eats copper.' })]);
    await say('Rook is a Tamber.');
    expect(await say('Study Tambers')).toMatch(/waiting for you to confirm/);
    expect(await say('Does Rook eat copper?')).not.toMatch(/^Yes/);
    expect(await say('How well do you know Tambers?')).toMatch(/Not yet qualified/);
    expect(await say('Confirm that')).toMatch(/Kept, from ada and you/);
    expect(await say('Does Rook eat copper?')).toMatch(/^Yes/);
  });

  it('what you told wins over teachers who agree with each other', async () => {
    await host([teacher('ada', { explain: 'Rook eats copper.' }), teacher('bo', { explain: 'Rook eats copper.' })]);
    await say('Rook does not eat copper.');
    expect(await say('Study Rook')).toMatch(/Turned away: "Rook eats copper" \(it contradicts what you told me\)/);
    expect(await say('Does Rook eat copper?')).toMatch(/^No/);
  });

  it('teachers who disagree teach nothing', async () => {
    await host([teacher('ada', { explain: 'Rook eats copper.' }), teacher('bo', { explain: 'Rook does not eat copper.' })]);
    await say('Rook is a Tamber.');
    expect(await say('Study Rook')).toMatch(/teachers disagree/);
  });

  it('turns away what would change what you taught (the offline exam)', async () => {
    await host([teacher('ada', { explain: 'Rook is a Glim. Every Glim cannot eat copper.' }), teacher('bo', { explain: 'Rook is a Glim. Every Glim cannot eat copper.' })]);
    await say('Every Tamber can eat copper.');
    await say('Rook is a Tamber.');
    const r = await say('Study Rook');
    expect(r).toMatch(/Turned away: "Every Glim cannot eat copper" \(it would change what you taught me/);
    expect(await say('Can Rook eat copper?')).toMatch(/^Yes/);
  });

  it('asks for what it lacks: explanation, exceptions, counterexamples, and the questions it could not answer', async () => {
    const seen: TeachRequest[] = [];
    await host([teacher('ada', {}, seen), teacher('bo', {})]);
    await say('Rook is a Tamber.');
    await say('Does Rook sleep in winter?');
    await say('Study Rook');
    expect(seen.map(r => r.want)).toEqual(expect.arrayContaining(['explain', 'exceptions', 'counterexamples', 'answer']));
    expect(seen.find(r => r.want === 'answer')?.question).toMatch(/sleep in winter/);
    expect(seen[0].known.join(' ')).toMatch(/Rook is a Tamber/);
  });

  it('a teacher that never answers is said plainly, and nothing is kept', async () => {
    await host([{ name: 'slow', ask: () => new Promise<string>(() => {}) }]);
    const { study, studied } = await import('../src/lessons');
    const s = await study('Tambers', [{ name: 'slow', ask: () => new Promise<string>(() => {}) }], 20);
    expect(studied('Tambers', s)).toMatch(/couldn't reach any teacher/);
  });

  it("takes back a teacher's word", async () => {
    await host([teacher('ada', { explain: 'Tambers live in caves.' }), teacher('bo', { explain: 'Tambers live in caves.' })]);
    await say('Rook is a Tamber.');
    await say('Study Tambers');
    expect(await say('Does Rook live in caves?')).toMatch(/^Yes/);
    expect(await say('Forget what ada taught you')).toMatch(/let go of 1 thing/);
    expect(await say('Does Rook live in caves?')).not.toMatch(/^Yes/);
  });

  it('without teachers it says it learns only from you', async () => {
    await host([]);
    expect(await say('Study Tambers')).toMatch(/no teachers/);
  });
});
