// The desktop header's memory figure (desktop/ui/memory.ts) and the chat screen's reactions (site/reactions.ts).
import { describe, expect, it } from 'vitest';
import { memoryHelp, memoryText, mindbotMemory } from '../desktop/ui/memory';
import { MARKS, REACTIONS, markFor, react } from '../site/reactions';

const MB = 1048576;

describe('MindBot memory figure', () => {
  it("prefers the engine's own estimate, plus what the library holds", () => {
    const r = mindbotMemory({ engine: { estimateMB: 9 }, heapNow: 200 * MB, heapBefore: 20 * MB, libraryBytes: 2 * MB });
    expect(r).toEqual({ mb: 11, how: 'engine' });
    expect(memoryText(r)).toBe('about 11 MB');
  });

  it('else counts only what the heap grew since before MindBot loaded, never the whole window', () => {
    const r = mindbotMemory({ heapNow: 60 * MB, heapBefore: 48 * MB, libraryBytes: MB });
    expect(r.how).toBe('growth');
    expect(Math.round(r.mb)).toBe(12);
    /* after a collection the heap can fall below the baseline: the library's share is the floor */
    expect(mindbotMemory({ heapNow: 40 * MB, heapBefore: 48 * MB, libraryBytes: 3 * MB }).mb).toBe(3);
  });

  it('else shows only the library, and says so', () => {
    const r = mindbotMemory({ engine: null, libraryBytes: 512 * 1024 });
    expect(r.how).toBe('library');
    expect(memoryText(r)).toBe('under 1 MB');
    expect(memoryHelp(r)).toContain('does not report');
    expect(memoryHelp({ mb: 5, how: 'growth' })).toContain('few MB');
  });
});

describe('chat reactions', () => {
  it('marks your message 👀 while MindBot works, ✓ once it answered, nothing when it failed', () => {
    const turn: { me: string; reply?: unknown; failed?: boolean } = { me: 'hello' };
    expect(markFor(turn, true)).toBe('seen');
    expect(MARKS.seen.emoji).toBe('👀');
    expect(markFor(turn, false)).toBe(null);
    turn.reply = { kind: 'say', text: 'hi' };
    expect(markFor(turn, false)).toBe('done');
    expect(MARKS.done.emoji).toBe('✓');
    expect(markFor({ ...turn, failed: true }, false)).toBe(null);
    /* a note with no message of yours gets no mark */
    expect(markFor({ me: '', reply: {} }, false)).toBe(null);
  });

  it('sends 👍 as a like and 👎 as feedback, once each', () => {
    expect(REACTIONS.up.emoji).toBe('👍');
    expect(REACTIONS.down.emoji).toBe('👎');
    expect(react(undefined, 'up')).toEqual({ rated: 'up', feedback: { up: true } });
    expect(react('up', 'up')).toEqual({ rated: 'up', feedback: null });
    expect(react('up', 'down')).toEqual({ rated: 'down', feedback: { up: false } });
    expect(react(undefined, 'down')).toEqual({ rated: 'down', feedback: { up: false } });
  });
});
