// @vitest-environment happy-dom
// What an independent review found wrong with studying with teachers, kept as checks: teachers never replace what you
// told or speak as you; everyday words don't settle what waits; taking back a teacher's word is honest.
import { describe, it, expect, beforeEach, vi } from 'vitest';
import type { Teacher, TeachRequest } from '../src/host';

const src = { docs: async () => [], attached: [], model: false } as never;
async function say(q: string) { const { respond } = await import('../src/chat'); return ((await respond(q, src)) as { text?: string }).text ?? ''; }
const teacher = (name: string, explain: string, fail?: TeachRequest['want']): Teacher =>
  ({ name, ask: async req => { if (req.want === fail) throw new Error('down'); return req.want === 'explain' ? explain : ''; } });
async function host(teachers: Teacher[]) { const { setHost } = await import('../src/host'); setHost({ teachers }); }

describe('teachers, after review', () => {
  beforeEach(async () => { localStorage.clear(); sessionStorage.clear(); vi.resetModules(); });

  it('never replace your advice or your steps', async () => {
    await host([teacher('ada', 'If the lantern smokes, open the vent. To light the stove, open the flue, then strike a match.'), teacher('bo', 'If the lantern smokes, open the vent. To light the stove, open the flue, then strike a match.')]);
    await say('If the lantern smokes, trim the wick.');
    await say('To light the stove, sweep the ash, then add kindling.');
    await say('Study the lantern');
    expect(await say('What should I do if the lantern smokes?')).toMatch(/^Trim the wick/);
    expect(await say('How do I light the stove?')).toMatch(/sweep the ash/i);
  });

  it('a teacher speaking as "I" is not you', async () => {
    await host([teacher('ada', 'I prefer tea to coffee. I trimmed the wick and it worked.'), teacher('bo', 'I prefer tea to coffee. I trimmed the wick and it worked.')]);
    await say('Rook is a Tamber.');
    await say('Study Tambers');
    expect(await say('Do I prefer tea or coffee?')).not.toMatch(/you told me you prefer tea/i);
    expect(await say('Did trimming the wick work?')).not.toMatch(/^Yes/);
  });

  it('"keep it" and "drop it" settle nothing; "confirm that" settles only the last study', async () => {
    await host([teacher('ada', 'Every Tamber eats copper.')]);
    await say('Rook is a Tamber.');
    await say('Study Tambers');
    expect(await say('Keep it.')).not.toMatch(/Kept, from/);
    expect(await say('Drop it')).not.toMatch(/Turned away/);
    expect(await say('Does Rook eat copper?')).not.toMatch(/^Yes/);
  });

  it('a request about a file is not a study, and an invented name is not spell-corrected', async () => {
    await host([teacher('ada', 'Tambers live in caves.'), teacher('bo', 'Tambers live in caves.')]);
    expect(await say('Study the attached contract and summarize it')).not.toMatch(/teachers|learn .* from you/i);
    await say('Rook is a Tamber.');
    expect(await say('Study tambers')).toMatch(/about tambers/);
  });

  it('taking back one of two teachers sends the rest back to waiting, and says so', async () => {
    await host([teacher('ada', 'Tambers live in caves.'), teacher('bo', 'Tambers live in caves.')]);
    await say('Rook is a Tamber.');
    await say('Study Tambers');
    expect(await say('Forget what ada taught you')).toMatch(/now waits for you to confirm/);
    expect(await say('Does Rook live in caves?')).not.toMatch(/^Yes/);
    expect(await say('Forget what bo taught you')).toMatch(/let go of 1 thing/);
  });

  it('what you confirmed stays yours; what waits can be taken back', async () => {
    await host([teacher('ott', 'Every Tamber eats copper. Tambers live in caves.')]);
    await say('Rook is a Tamber.');
    await say('Study Tambers');
    await say('Confirm that');
    expect(await say('Forget what ott taught you')).toMatch(/you confirmed/);
    expect(await say('Does Rook eat copper?')).toMatch(/^Yes/);
  });

  it('a teacher that fails a question casts no vote', async () => {
    await host([teacher('ada', 'Every Tamber eats copper.'), teacher('bo', 'Every Tamber eats copper.', 'exceptions')]);
    await say('Rook is a Tamber.');
    const r = await say('Study Tambers');
    expect(r).not.toMatch(/Kept/);
    expect(r).toMatch(/bo didn't answer/);
  });

  it('a question answered later is no longer a gap', async () => {
    await say('Rook is a Tamber.');
    await say('Does Rook eat copper?');
    await say('Rook eats copper.');
    await say('Does Rook eat copper?');
    expect(await say('What are your gaps?')).not.toMatch(/Does Rook eat copper/);
  });

  it('a question about something never taught is left to the app', async () => {
    await say('Rook is a Tamber.');
    expect(await say('How well do you know Excel?')).not.toMatch(/haven't taught me/);
  });
});
