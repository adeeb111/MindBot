// @vitest-environment happy-dom
/* The press menu in the chat screen (site/chat-view.ts): a pressed message lifts with reactions above it and its
   actions below. Copy and Reply on any message, Edit and Delete on yours, Retry and Forget this on MindBot's. Only
   the turn that changes is redrawn. */
import { beforeEach, describe, expect, it } from 'vitest';
import { chatView } from '../site/chat-view';
import { createMindBot, type MindBot, type Reply } from '../src/index';

const settle = async () => { for (let i = 0; i < 4; i++) await new Promise(r => setTimeout(r, 0)); };
let asked: { text: string; prev?: string }[];
let undone: Reply[];
let copied: string[];
function setup(answers: (text: string, n: number) => Reply) {
  document.body.innerHTML = '<main><div class="chat"></div></main><footer><form><textarea></textarea></form></footer>';
  const chat = document.querySelector('.chat') as HTMLElement, form = document.querySelector('form') as HTMLFormElement, q = document.querySelector('textarea') as HTMLTextAreaElement;
  let n = 0;
  const bot = {
    respond: async (text: string, src: { prev?: string }) => { asked.push({ text, prev: src.prev }); return answers(text, n++); },
    feedback: async () => undefined,
    undo: async (r: Reply) => { undone.push(r); return true; },
  } as unknown as MindBot;
  chatView({ chat, form, q, bot: Promise.resolve(bot), docs: async () => [], storageKey: 'press-test', empty: '' });
  const say = async (text: string) => { q.value = text; form.dispatchEvent(new Event('submit', { cancelable: true })); await settle(); };
  const press = (bubble: Element) => { (bubble as HTMLElement).click(); return [...document.querySelectorAll('.tapmenu button')].map(b => b.textContent); };
  const pick = async (label: string) => { ([...document.querySelectorAll('.tapmenu button')].find(b => b.textContent === label) as HTMLElement).click(); await settle(); };
  return { chat, form, q, say, press, pick };
}

describe('press menu', () => {
  beforeEach(() => {
    asked = []; undone = []; copied = []; localStorage.clear();
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: async (t: string) => { copied.push(t); } } });
  });

  it('shows reactions above and the right actions below, and closes on Escape', async () => {
    const { chat, say, press } = setup(() => ({ kind: 'say', text: 'Hello.' }));
    await say('hi');
    const me = chat.querySelector('.msg.me')!, reply = chat.querySelector('.msg.bot')!;
    expect(press(me)).toEqual(['Copy', 'Reply', 'Edit', 'Delete']);
    /* since the press reworked to a layer over the chat: nothing is put between messages, the pill comes before the
       card in the layer */
    const bar = document.querySelector('.tapbar')!, menu = document.querySelector('.tapmenu')!;
    expect(bar.closest('.press')).toBe(menu.closest('.press'));
    expect(bar.nextElementSibling).toBe(menu);
    expect(me.nextElementSibling?.classList.contains('mark')).toBe(true);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(document.querySelector('.tapmenu, .tapbar')).toBeNull();
    expect(press(reply)).toEqual(['Copy', 'Reply', 'Retry']);
  });

  it('copies, replies with a quote, edits and deletes', async () => {
    const { chat, say, press, pick, q } = setup((text) => ({ kind: 'say', text: `You said ${text}.` }));
    await say('the rent is 1450');
    press(chat.querySelector('.msg.bot')!); await pick('Copy');
    expect(copied).toEqual(['You said the rent is 1450.']);

    press(chat.querySelector('.msg.me')!); await pick('Reply');
    expect(document.querySelector('.quoting')?.textContent).toContain('Replying to: the rent is 1450');
    await say('and the deposit?');
    const second = chat.querySelectorAll('.msg.me')[1];
    expect(second.querySelector('.quote')?.textContent).toBe('the rent is 1450');
    expect(asked[1].prev).toBe('the rent is 1450');
    expect((document.querySelector('.quoting') as HTMLElement).hidden).toBe(true);

    press(second); await pick('Edit');
    expect(q.value).toBe('and the deposit?');
    await say('and the parking?');
    const mine = [...chat.querySelectorAll('.msg.me')].map(m => m.childNodes[0]?.textContent ?? '');
    expect(mine.some(t => t.includes('deposit'))).toBe(false);
    expect(chat.querySelectorAll('.msg.me')[1].textContent).toContain('and the parking?');
    expect(chat.querySelectorAll('.msg.me')[1].querySelector('.edited')).not.toBeNull();
    expect(chat.querySelectorAll('.msg.bot').length).toBe(2);

    press(chat.querySelectorAll('.msg.me')[0]); await pick('Delete');
    expect(chat.querySelectorAll('.msg.me').length).toBe(1);
    expect(chat.textContent).not.toContain('You said the rent is 1450.');
    expect(JSON.parse(localStorage.getItem('press-test')!).length).toBe(1);
  });

  it('retries a reply in place and forgets what a reply kept', async () => {
    const { chat, say, press, pick } = setup((text, n) => (text === 'call me Sam'
      ? { kind: 'say', text: 'Got it, I\'ll call you Sam.', undo: { q: 'name' } }
      : { kind: 'say', text: `Answer ${n}.` }));
    await say('what is up?');
    await say('call me Sam');
    press(chat.querySelectorAll('.msg.bot')[0]); await pick('Retry');
    expect(chat.querySelectorAll('.msg.bot')[0].textContent).toBe('Answer 2.');
    expect(chat.querySelectorAll('.msg.bot')[1].textContent).toContain('call you Sam');

    expect(press(chat.querySelectorAll('.msg.bot')[1])).toContain('Forget this');
    await pick('Forget this');
    expect(undone.length).toBe(1);
    expect(chat.textContent).toContain('Done, I\'ve forgotten that.');
    expect(press(chat.querySelectorAll('.msg.bot')[1])).not.toContain('Forget this');
  });

  it('MindBot takes back what a reply kept', async () => {
    const bot = createMindBot({ space: 'press-undo' });
    const src = { docs: async () => [], attached: [], model: false } as never;
    const kept = await bot.respond('call me Sam', src);
    expect(kept.kind === 'say' && kept.undo).toBeTruthy();
    expect(await bot.undo(kept)).toBe(true);
    expect(await bot.undo({ kind: 'say', text: 'hello' })).toBe(false);
  });
});
