// @vitest-environment happy-dom
/* The press, reworked to feel like a messaging app (site/press.ts, site/chat-view.ts): the chat dims behind a layer,
   a copy of the message lifts while the message keeps its place, reactions in a pill above and actions in a card
   below, kept on screen near every edge. Press and hold on touch, click with a mouse, right click, or Enter. The live
   buttons go at once on close; only their look plays out. Only transform and opacity are animated. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { chatView } from '../site/chat-view';
import { TIMING, place, springPoints } from '../site/press';
import type { MindBot } from '../src/index';

const view = { width: 400, height: 700 };
const bar = { width: 220, height: 50 }, card = { width: 230, height: 180 };

describe('where the press puts things', () => {
  it('leaves a message in the middle where it is, with the pill above and the card below', () => {
    const p = place({ left: 200, top: 300, width: 160, height: 40 }, bar, card, view, 'me');
    expect(p.dy).toBe(0);
    expect(p.scale).toBe(1.04);
    expect(p.bar.top + bar.height).toBeLessThanOrEqual(300);
    expect(p.menu.top).toBeGreaterThanOrEqual(340);
    expect(p.bar.left + bar.width).toBe(360);
  });
  it('moves a message near the top down so the pill shows', () => {
    const p = place({ left: 20, top: 10, width: 160, height: 40 }, bar, card, view, 'bot');
    expect(p.dy).toBeGreaterThan(0);
    expect(p.bar.top).toBeGreaterThanOrEqual(12);
    expect(p.bar.left).toBe(20);
  });
  it('moves a message near the bottom up so the card shows', () => {
    const p = place({ left: 20, top: 640, width: 160, height: 40 }, bar, card, view, 'bot');
    expect(p.dy).toBeLessThan(0);
    expect(p.menu.top + card.height).toBeLessThanOrEqual(view.height - 12);
  });
  it('shows only the top of a message taller than the room left, and does not grow it', () => {
    const p = place({ left: 20, top: 50, width: 300, height: 900 }, bar, card, view, 'bot');
    expect(p.shown).toBeLessThan(900);
    expect(p.scale).toBe(1);
    expect(p.bar.top).toBeGreaterThanOrEqual(12);
    expect(p.menu.top + card.height).toBeLessThanOrEqual(view.height - 12);
  });
  it('keeps the pill and the card inside the sides', () => {
    const p = place({ left: 330, top: 300, width: 60, height: 40 }, { width: 380, height: 50 }, card, view, 'bot');
    expect(p.bar.left).toBe(12);
    expect(p.menu.left + card.width).toBeLessThanOrEqual(view.width - 12);
  });
  it('lifts with a spring: settles at rest after one small overshoot', () => {
    const pts = springPoints();
    expect(pts[0]).toBe(0);
    expect(pts[pts.length - 1]).toBe(1);
    const top = Math.max(...pts);
    expect(top).toBeGreaterThan(1.01);
    expect(top).toBeLessThan(1.06);
  });
});

describe('the press on screen', () => {
  let chat: HTMLElement;
  const settle = async () => { for (let i = 0; i < 4; i++) await new Promise(r => setTimeout(r, 0)); };
  async function setup(reply = 'The bus leaves at 9.') {
    document.body.innerHTML = '<div class="chat"></div><form><textarea></textarea></form>';
    chat = document.querySelector('.chat') as HTMLElement;
    const form = document.querySelector('form') as HTMLFormElement, q = document.querySelector('textarea') as HTMLTextAreaElement;
    const bot = { respond: async () => ({ kind: 'say', text: reply }), feedback: async () => undefined } as unknown as MindBot;
    chatView({ chat, form, q, bot: Promise.resolve(bot), docs: async () => [], storageKey: 'press-native', empty: '' });
    q.value = 'when does the bus leave?';
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    await settle();
  }
  const ptr = (n: Element, type: string, init: PointerEventInit = {}) => n.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerType: 'touch', clientX: 10, clientY: 10, ...init }));
  beforeEach(() => { localStorage.clear(); });
  afterEach(() => { vi.useRealTimers(); });

  it('lays a layer over the chat and adds nothing between messages', async () => {
    await setup();
    const reply = chat.querySelector('.msg.bot') as HTMLElement, before = [...chat.children];
    reply.click();
    expect([...chat.children]).toEqual(before);
    const layer = document.querySelector('.press') as HTMLElement;
    expect(layer.getAttribute('role')).toBe('dialog');
    expect(layer.getAttribute('aria-modal')).toBe('true');
    expect(layer.querySelector('.press-scrim')).not.toBeNull();
    expect(layer.querySelector('.press-msg .msg.bot')?.textContent).toContain('leaves at 9');
    expect(reply.classList.contains('held')).toBe(true);
    const order = [...layer.children].map(c => c.className.split(' ')[0]);
    expect(order).toEqual(['press-scrim', 'press-msg', 'tapbar', 'tapmenu']);
  });

  it('opens on a press and hold on touch, not on a short tap or a scroll', async () => {
    await setup();
    vi.useFakeTimers();
    const reply = chat.querySelector('.msg.bot') as HTMLElement;
    ptr(reply, 'pointerdown'); ptr(reply, 'pointerup'); reply.click();
    vi.advanceTimersByTime(500);
    expect(document.querySelector('.tapbar')).toBeNull();
    ptr(reply, 'pointerdown'); ptr(reply, 'pointermove', { clientX: 10, clientY: 40 });
    vi.advanceTimersByTime(500);
    expect(document.querySelector('.tapbar')).toBeNull();
    ptr(reply, 'pointerdown');
    vi.advanceTimersByTime(400);
    expect(document.querySelector('.tapbar')).not.toBeNull();
  });

  it('opens on a right click instead of the browser menu', async () => {
    await setup();
    const reply = chat.querySelector('.msg.bot') as HTMLElement;
    const e = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    reply.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(true);
    expect(document.querySelector('.tapmenu')).not.toBeNull();
  });

  it('keeps the keyboard inside: arrows along the pill, down to the card, Tab round both', async () => {
    await setup();
    (chat.querySelector('.msg.bot') as HTMLElement).click();
    const pill = [...document.querySelectorAll('.tapbar button')], items = [...document.querySelectorAll('.tapmenu button')];
    expect(document.activeElement).toBe(pill[0]);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(document.activeElement).toBe(pill[1]);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(document.activeElement).toBe(items[0]);
    (items[items.length - 1] as HTMLElement).focus();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Tab', bubbles: true }));
    expect(document.activeElement).toBe(pill[0]);
  });

  it('closes on a tap on the dimmed chat: the buttons go at once, the look plays out, then the message is back', async () => {
    await setup();
    const reply = chat.querySelector('.msg.bot') as HTMLElement;
    reply.click();
    ptr(document.querySelector('.press-scrim')!, 'pointerdown', { pointerType: 'mouse' });
    expect(document.querySelector('.tapbar, .tapmenu')).toBeNull();
    const layer = document.querySelector('.press') as HTMLElement;
    expect(layer.classList.contains('closing')).toBe(true);
    expect(layer.getAttribute('aria-hidden')).toBe('true');
    expect(layer.querySelectorAll('.press-ghost').length).toBe(2);
    expect(reply.classList.contains('lifted')).toBe(false);
    await new Promise(r => setTimeout(r, TIMING.close + 150));
    expect(document.querySelector('.press')).toBeNull();
    expect(reply.classList.contains('held')).toBe(false);
  });

  it('a new press while one is closing replaces it at once', async () => {
    await setup();
    const reply = chat.querySelector('.msg.bot') as HTMLElement, mine = chat.querySelector('.msg.me') as HTMLElement;
    reply.click();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    mine.click();
    expect(document.querySelectorAll('.press').length).toBeLessThanOrEqual(2);
    expect(document.querySelector('.tapbar.me')).not.toBeNull();
    expect(mine.classList.contains('held')).toBe(true);
  });

  it('stops a scroll over the layer from moving the chat underneath', async () => {
    await setup();
    (chat.querySelector('.msg.bot') as HTMLElement).click();
    const e = new WheelEvent('wheel', { bubbles: true, cancelable: true, deltaY: 40 });
    document.querySelector('.press')!.dispatchEvent(e);
    expect(e.defaultPrevented).toBe(true);
  });

  it('with reduced motion, puts the message back at once when it closes', async () => {
    const was = globalThis.matchMedia;
    globalThis.matchMedia = ((q: string) => ({ matches: q.includes('reduce'), media: q, addEventListener() {}, removeEventListener() {} })) as unknown as typeof matchMedia;
    try {
      await setup();
      const reply = chat.querySelector('.msg.bot') as HTMLElement;
      reply.click();
      expect((document.querySelector('.press-msg') as HTMLElement).style.transform).toContain('scale(1)');
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
      expect(reply.classList.contains('held')).toBe(false);
    } finally { globalThis.matchMedia = was; }
  });
});
