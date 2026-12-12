// @vitest-environment happy-dom
/* Tapbacks in the chat screen (site/chat-view.ts, site/reactions.ts): tap a message, it lifts with a bar of reactions
   beside it, a pick shows as a badge on its corner, the same pick again takes it off. Works on your messages and on
   MindBot's replies; 👎 on a reply is feedback MindBot learns from, ❤ and 👍 a like, the rest kept with the chat. */
import { beforeEach, describe, expect, it } from 'vitest';
import { chatView } from '../site/chat-view';
import { TAPBACKS, tapback } from '../site/reactions';
import type { MindBot } from '../src/index';

describe('tapback rules', () => {
  it('toggles and sends feedback only for a reply', () => {
    expect(TAPBACKS.map(x => x.id)).toEqual(['love', 'up', 'down', 'laugh', 'ask']);
    expect(tapback(undefined, 'down', true)).toEqual({ now: 'down', feedback: { up: false } });
    expect(tapback(undefined, 'love', true)).toEqual({ now: 'love', feedback: { up: true } });
    expect(tapback('up', 'laugh', true)).toEqual({ now: 'laugh', feedback: null });
    expect(tapback('down', 'down', true)).toEqual({ now: undefined, feedback: null });
    expect(tapback(undefined, 'down', false)).toEqual({ now: 'down', feedback: null });
  });
});

describe('tapbacks on screen', () => {
  let fed: [string, boolean][];
  const setup = () => {
    document.body.innerHTML = '<div class="chat"></div><form><textarea></textarea></form>';
    const chat = document.querySelector('.chat') as HTMLElement, form = document.querySelector('form') as HTMLFormElement, q = document.querySelector('textarea') as HTMLTextAreaElement;
    const bot = { respond: async () => ({ kind: 'say', text: 'The bus leaves at 9.' }), feedback: async (text: string, up: boolean) => { fed.push([text, up]); } } as unknown as MindBot;
    const view = chatView({ chat, form, q, bot: Promise.resolve(bot), docs: async () => [], storageKey: 'tapback-test', empty: '' });
    return { chat, form, q, view };
  };
  const settle = () => new Promise(r => setTimeout(r, 0));
  beforeEach(() => { fed = []; localStorage.clear(); });

  it('opens the bar on a tap, shows a badge, and takes it off with the same tap', async () => {
    const { chat, form, q } = setup();
    q.value = 'when does the bus leave?';
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    await settle(); await settle();
    const reply = chat.querySelector('.msg.bot') as HTMLElement;
    expect(reply.textContent).toContain('leaves at 9');
    expect(chat.querySelector('.mark')?.textContent).toBe('✓');

    reply.click();
    expect(reply.classList.contains('lifted')).toBe(true);
    const bar = document.querySelector('.tapbar.bot') as HTMLElement;
    expect(bar.querySelectorAll('button').length).toBe(5);
    (bar.querySelector('button[aria-label="Dislike"]') as HTMLElement).click();
    await settle();
    expect(document.querySelector('.tapbar')).toBeNull();
    expect(reply.classList.contains('lifted')).toBe(false);
    expect(reply.querySelector('.tapback')?.textContent).toBe('👎');
    expect(fed).toEqual([['The bus leaves at 9.', false]]);
    expect(chat.textContent).toContain('What should I have said?');

    reply.click();
    (document.querySelector('.tapbar button[aria-label="Dislike"]') as HTMLElement).click();
    await settle();
    expect(reply.querySelector('.tapback')).toBeNull();
    expect(fed.length).toBe(1);
  });

  it('reacts to your own message too, keeps it after a reload, and closes on Escape', async () => {
    const { chat, form, q, view } = setup();
    q.value = 'hello there';
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    await settle(); await settle();
    let mine = chat.querySelector('.msg.me') as HTMLElement;
    mine.click();
    expect(document.querySelector('.tapbar.me')).not.toBeNull();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(document.querySelector('.tapbar')).toBeNull();
    mine.click();
    (document.querySelector('.tapbar button[aria-label="Funny"]') as HTMLElement).click();
    await settle();
    expect(mine.querySelector('.tapback')?.textContent).toBe('😂');
    expect(fed).toEqual([]);
    view.draw();
    mine = chat.querySelector('.msg.me') as HTMLElement;
    expect(mine.querySelector('.tapback')?.textContent).toBe('😂');
  });
});
