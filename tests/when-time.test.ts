/* "when does the bus leave?" asks for a time, not a date: a line with a time of day answers it, and one without any
   time or date still does not. */
import { describe, expect, it } from 'vitest';
import { createMindBot } from '../src/index';
import { timeSaid } from '../src/when';

describe('a time answers "when"', () => {
  it('finds times of day and days', () => {
    for (const s of ['The bus leaves at 9.', 'The train leaves at 7:15 pm.', 'Doors open at noon.', 'Pickup is on Fridays.', 'It starts 8am sharp.'])
      expect(timeSaid(s), s).toBe(true);
    for (const s of ['The rent is 1450 dollars.', 'Chapter 9 covers buses.', 'The bus holds 50 people.', 'We paid at 500 dollars.'])
      expect(timeSaid(s), s).toBe(false);
  });

  it('answers when the bus or train leaves from the files, and still refuses a line with no time', async () => {
    const docs = [
      { path: '/notes/trip.txt', name: 'trip.txt', units: [{ where: 'p1', text: 'The bus to New York leaves at 9.' }] },
      { path: '/notes/train.txt', name: 'train.txt', units: [{ where: 'p1', text: 'The train leaves at 7:15 pm.' }] },
      { path: '/notes/ferry.txt', name: 'ferry.txt', units: [{ where: 'p1', text: 'The ferry leaves from pier four.' }] },
    ];
    const bot = createMindBot({ space: 'when-time' });
    const src = { docs: async () => docs, attached: [], model: false } as never;
    expect(JSON.stringify(await bot.respond('when does the bus leave?', src))).toContain('leaves at 9');
    expect(JSON.stringify(await bot.respond('when does the train leave?', src))).toContain('7:15 pm');
    expect(JSON.stringify(await bot.respond('when does the ferry leave?', src))).not.toContain('pier four');
  });
});
