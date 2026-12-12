// @vitest-environment happy-dom
// Where someone lives or works can hold two values (two jobs, two homes). The words say which: "also" keeps both,
// "moved"/"now" or a correction replaces; said with neither, MindBot takes it as a change and says so. And memory that
// cannot be read is not "you haven't told me".
import { it, expect, beforeEach, vi } from 'vitest';

const src = { docs: async () => [], attached: [], model: false } as never;
const ask = async (q: string) => { const { respond } = await import('../src/chat'); const r = await respond(q, src) as { text?: string }; return r.text ?? ''; };
beforeEach(() => { localStorage.clear(); sessionStorage.clear(); vi.resetModules(); });

it('"also" keeps two jobs and two homes', async () => {
  await ask('Raj works at Acme'); await ask('Raj also works at Globex');
  const a = await ask('where does Raj work?');
  expect(a).toMatch(/works at Acme/); expect(a).toMatch(/works at Globex/);
  await ask('Lena lives in Denver'); await ask('Lena lives in Austin too');
  expect(await ask('does Lena live in Denver?')).toMatch(/^Yes/);
});

it('a change said as a change moves the old value into the past', async () => {
  await ask('Kim works at Acme'); await ask('Kim works at Globex now');
  const a = await ask('where does Kim work?');
  expect(a).toMatch(/works at Globex/); expect(a).not.toMatch(/works at Acme/);
});

it('said with neither, the guess is said out loud, and "also" puts it right', async () => {
  await ask('Mo lives in Denver');
  expect(await ask('Mo lives in Austin')).toMatch(/taken that as replacing Denver/);
  await ask('Mo also lives in Denver');
  const a = await ask('where does Mo live?');
  expect(a).toMatch(/lives in Austin/); expect(a).toMatch(/lives in Denver/);
});

it('memory that cannot be read is not "you haven\'t told me"', async () => {
  const get = vi.spyOn(localStorage, 'getItem').mockImplementation(() => { throw new Error('blocked'); });
  try {
    const a = await ask('what is my name?');
    expect(a).not.toMatch(/haven't told me/i);
    expect(a).toMatch(/can't read what I keep/);
  } finally { get.mockRestore(); }
});
