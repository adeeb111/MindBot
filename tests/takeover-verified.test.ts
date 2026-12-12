// @vitest-environment happy-dom
// Conversations an independent tester wrote (new invented words, its own wording) that failed, kept as checks once
// fixed by reading the grammar in general: small talk or files never answer for what was taught; past states in other
// words; things tried, said in other ways; steps listed with commas; conditions; rules about anyone so narrowed.
import { describe, it, expect, beforeEach, vi } from 'vitest';

const src = { docs: async () => [], attached: [], model: false } as never;
async function talk(lines: string[]) { const out: string[] = []; for (const q of lines) { const { respond } = await import('../src/chat'); out.push(((await respond(q, src)) as { text?: string }).text ?? ''); } return out; }

describe('what an independent tester found', () => {
  beforeEach(() => { localStorage.clear(); sessionStorage.clear(); vi.resetModules(); });

  it('small talk never answers for what was taught', async () => {
    const r = await talk(['Krells are a lot like zubbits.', 'Zubbits are afraid of thunder.', 'Are krells afraid of thunder?', 'Do zubbits hate rain?']);
    expect(r[2]).toMatch(/^Possibly/);
    expect(r[3]).toMatch(/don't know|haven't told/i);
  });

  it('past states, asked in other words', async () => {
    expect((await talk(['The gorvan market stayed open on Sundays until last spring.', 'Is the gorvan market open on Sundays now?', 'Was the gorvan market ever open on Sundays?'])).slice(1)).toEqual([expect.stringMatching(/^No/), expect.stringMatching(/^Yes/)]);
    localStorage.clear(); vi.resetModules();
    expect((await talk(['Tibbet used to live in Marrowdale.', 'Has Tibbet ever lived in Marrowdale?', 'Does Tibbet live in Marrowdale these days?'])).slice(1)).toEqual([expect.stringMatching(/^Yes/), expect.stringMatching(/^No/)]);
    localStorage.clear(); vi.resetModules();
    expect((await talk(['Pindle used to eat glimberries, but she doesn\'t anymore.', 'Does Pindle eat glimberries now?', 'Did Pindle ever eat glimberries?'])).slice(1)).toEqual([expect.stringMatching(/^No/), expect.stringMatching(/^Yes/)]);
  });

  it('"used to" as in being used to something, and a time of day, are not past states', async () => {
    const r = await talk(['Glimmets sleep until 9 each morning.', 'Do glimmets sleep?']);
    expect(r[1]).not.toMatch(/not any more/);
  });

  it('things tried, said in other ways', async () => {
    const r = await talk(['If the zantle squeaks, oil the hinge.', 'I oiled the hinge and it didn\'t help.', 'Tightening the brass screw fixed it.', 'What should I do about a squeaking zantle?', 'Did oiling the hinge work?', 'What worked?']);
    expect(r[3]).toMatch(/didn't help[\s\S]*brass screw/);
    expect(r[4]).toMatch(/^No/);
    expect(r[5]).toMatch(/brass screw/);
    localStorage.clear(); vi.resetModules();
    const v = await talk(['I tried resealing the vantrap, which did not help.', 'Replacing the gasket fixed the vantrap.', 'Did resealing the vantrap work?', 'What worked for the vantrap?']);
    expect(v[2]).toMatch(/^No/);
    expect(v[3]).toMatch(/gasket/);
  });

  it('steps listed with commas are each a step', async () => {
    const r = await talk(['To level the grindel, loosen the base bolt, level the legs, then tighten the bolt.', 'How do I level the grindel?']);
    expect(r[1]).toMatch(/1\. Loosen the base bolt\.\n2\. Level the legs\.\n3\. Tighten the bolt\./);
  });

  it('a condition is said, not dropped', async () => {
    expect((await talk(['Gruffins can fly if it is warm.', 'Can a gruffin fly?']))[1]).toMatch(/^Only if it is warm/);
  });

  it('a rule about anyone so narrowed, and two rules that disagree', async () => {
    expect((await talk(['Everyone who lives in Ombrel Vale keeps goats.', 'Tavi Orn lives in Ombrel Vale.', 'Does Tavi Orn keep goats?']))[2]).toMatch(/^Yes/);
    localStorage.clear(); vi.resetModules();
    expect((await talk(['A tolver is a kind of bix.', 'Bixes are loud.', 'Tolvers are quiet.', 'Nothing that is quiet is loud.', 'Are tolvers loud?']))[4]).toMatch(/disagree/);
  });

  it('a pronoun stands for what was just said, and a correction puts the right word back', async () => {
    expect((await talk(['The Varrow kiln fires clay pots.', 'It used to burn peat, but it no longer does; now it burns dried kelp.', 'Does the Varrow kiln burn peat now?']))[2]).toMatch(/^No/);
    localStorage.clear(); vi.resetModules();
    expect((await talk(['The Gaddow bridge is closed in winter.', 'Sorry, I was wrong: the bridge closes in spring, not in winter, because of the floods.', 'Is the Gaddow bridge closed in winter?']))[2]).not.toMatch(/^Yes/);
  });
});
