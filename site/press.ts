/* The press of a message, the way a messaging app does it (site/chat-view.ts builds what goes in it).

     press ──► the chat dims behind a layer laid over it
           ──► a copy of the message lifts in place (a little bigger, a short spring)
           ──► reactions in a rounded pill above it, actions in a rounded card below it
     close ──► the live buttons go at once, their look plays the same motion backwards, then the layer goes

   Nothing in the chat moves or is added between messages: the message itself only turns invisible while its copy is
   lifted, so its space stays the same. Only transform and opacity are animated (the browser does them off the main
   thread), and nothing is measured while anything moves. With reduced motion only opacity fades. */

export type Side = 'me' | 'bot';
export interface Box { left: number; top: number; width: number; height: number }
export interface Size { width: number; height: number }
export interface Placed {
  /** how far the message moves up or down so that the pill and the card stay on screen */
  dy: number;
  /** how much of the message shows (all of it, unless it is taller than the room left) */
  shown: number;
  scale: number;
  bar: { left: number; top: number };
  menu: { left: number; top: number };
}

const EDGE = 12, GAP = 8;

/** Where everything goes, kept on screen near every edge. Pure, so it can be tested without a browser. */
export function place(msg: Box, bar: Size, menu: Size, view: Size, side: Side): Placed {
  const room = view.height - 2 * EDGE - bar.height - menu.height - 2 * GAP;
  const shown = Math.max(Math.min(msg.height, room), Math.min(msg.height, 48));
  /* a short message grows a little; a long one barely, so it does not run off the screen */
  const scale = shown > view.height * 0.35 ? 1 : msg.width > view.width * 0.7 ? 1.02 : 1.04;
  const grow = ((scale - 1) * shown) / 2;
  /* the lowest the message may go so the card fits below, and the highest so the pill fits above */
  const hi = view.height - EDGE - menu.height - GAP - shown - grow - msg.top;
  const lo = EDGE + bar.height + GAP + grow - msg.top;
  const dy = Math.max(lo, Math.min(0, hi));
  const top = msg.top + dy - grow, bottom = msg.top + dy + shown + grow;
  const x = (w: number) => {
    const at = side === 'me' ? msg.left + msg.width - w : msg.left;
    return Math.round(Math.min(Math.max(at, EDGE), Math.max(EDGE, view.width - EDGE - w)));
  };
  return { dy: Math.round(dy), shown: Math.round(shown), scale, bar: { left: x(bar.width), top: Math.round(top - GAP - bar.height) }, menu: { left: x(menu.width), top: Math.round(bottom + GAP) } };
}

/* A spring that settles with one small overshoot (about 4%), as a linear() curve; browsers without linear() get a
   close cubic-bezier. */
let springCurve: string | undefined;
/** The spring's position at 25 even steps from start (0) to rest (1). */
export function springPoints(): number[] {
  const z = 0.72, w = 9.5, wd = w * Math.sqrt(1 - z * z), pts: number[] = [];
  for (let i = 0; i <= 24; i++) {
    const t = i / 24, v = 1 - Math.exp(-z * w * t) * (Math.cos(wd * t) + ((z * w) / wd) * Math.sin(wd * t));
    pts.push(i === 24 ? 1 : Math.round(v * 10000) / 10000);
  }
  return pts;
}
export function spring(): string {
  if (springCurve) return springCurve;
  const lin = `linear(${springPoints().join(', ')})`;
  let ok = false;
  try { ok = !!globalThis.CSS?.supports?.('transition-timing-function', lin); } catch { ok = false; }
  springCurve = ok ? lin : 'cubic-bezier(0.34, 1.3, 0.64, 1)';
  return springCurve;
}
const OUT = 'cubic-bezier(0.32, 0, 0.67, 0)', FADE = 'cubic-bezier(0.23, 1, 0.32, 1)';
export const TIMING = { open: 320, pieces: 260, scrim: 200, close: 170 };
/** An animation whose end nobody has to wait for: cancelling it is normal, so its rejection is not an error. */
function play(e: HTMLElement, frames: Keyframe[], opts: KeyframeAnimationOptions): Animation {
  const a = e.animate(frames, opts);
  a.finished?.catch(() => undefined);
  return a;
}
const reduced = () => { try { return !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches; } catch { return false; } };

/* Frame timing, for measuring on a real screen: open the page with ?frames (or set localStorage 'mindbot.frames')
   and each open and close is timed frame by frame; the last results show in the corner and in
   globalThis.mindbotFrames. Off otherwise, and then it costs nothing. */
export interface FrameRun { what: 'open' | 'close'; frames: number; worst: number; mean: number; slow: number; js: number }
const metering = () => { try { return /[?&]frames\b/.test(globalThis.location?.search ?? '') || globalThis.localStorage?.getItem('mindbot.frames') === '1'; } catch { return false; } };
function meter(what: 'open' | 'close', ms: number, js: number, scrim?: HTMLElement) {
  if (!metering() || typeof requestAnimationFrame !== 'function') return;
  /* what the dimmed layer really is on this screen: its size, colour, blur and the engine */
  const look = scrim ? (() => {
    const r = scrim.getBoundingClientRect(), cs = getComputedStyle(scrim);
    const blur = (cs as CSSStyleDeclaration & { webkitBackdropFilter?: string }).backdropFilter || (cs as CSSStyleDeclaration & { webkitBackdropFilter?: string }).webkitBackdropFilter || 'none';
    return `dim ${Math.round(r.width)}x${Math.round(r.height)} ${cs.backgroundColor} ${blur} · ${(navigator.userAgent.match(/(Chrome|Firefox|Version)\/\d+/) ?? ['?'])[0]}`;
  })() : '';
  const gaps: number[] = [];
  let last = performance.now();
  const end = last + ms + 60;
  const step = (now: number) => {
    gaps.push(now - last); last = now;
    if (now < end) { requestAnimationFrame(step); return; }
    const runs = ((globalThis as { mindbotFrames?: FrameRun[] }).mindbotFrames ??= []);
    const run: FrameRun = { what, frames: gaps.length, worst: Math.round(Math.max(...gaps) * 10) / 10, mean: Math.round((gaps.reduce((a, b) => a + b, 0) / gaps.length) * 10) / 10, slow: gaps.filter(g => g > 20).length, js: Math.round(js * 10) / 10 };
    runs.push(run);
    let box = document.querySelector('.frames') as HTMLElement | null;
    if (!box) { box = document.createElement('div'); box.className = 'frames'; document.body.append(box); }
    box.textContent = [...runs.slice(-6).map(r => `${r.what}: ${r.frames} frames, mean ${r.mean} ms, worst ${r.worst} ms, slow ${r.slow}, setup ${r.js} ms`), ...(look ? [look] : [])].join('\n');
  };
  requestAnimationFrame(step);
}

export interface PressOptions {
  /** where the layer goes (the chat itself, so it is cleaned up with it) */
  host: HTMLElement;
  /** the bubbles of the message, top to bottom */
  bubbles: HTMLElement[];
  side: Side;
  bar: HTMLElement;
  menu: HTMLElement;
  /** called once the press closes, right away (not after the motion) */
  onClose?: () => void;
  /** a press on the dimmed chat, outside the pill and the card */
  onOutside?: () => void;
}
export interface Pressed { close(now?: boolean): void }

/** Lifts a message with its reactions and actions over a dimmed chat. */
export function openPress(o: PressOptions): Pressed {
  const t0 = performance.now();
  const view = { width: globalThis.innerWidth || document.documentElement.clientWidth || 800, height: globalThis.innerHeight || document.documentElement.clientHeight || 600 };
  /* measured once, before anything moves */
  const rects = o.bubbles.map(b => b.getBoundingClientRect());
  const u: Box = { left: Math.min(...rects.map(r => r.left)), top: Math.min(...rects.map(r => r.top)), width: 0, height: 0 };
  u.width = Math.max(...rects.map(r => r.right)) - u.left; u.height = Math.max(...rects.map(r => r.bottom)) - u.top;

  const layer = document.createElement('div');
  layer.className = 'press'; layer.dataset.side = o.side;
  layer.setAttribute('role', 'dialog'); layer.setAttribute('aria-modal', 'true'); layer.setAttribute('aria-label', 'Message options');
  const scrim = document.createElement('div'); scrim.className = 'press-scrim';
  const lift = document.createElement('div'); lift.className = 'press-msg'; lift.setAttribute('aria-hidden', 'true');
  rects.forEach((r, k) => {
    const c = o.bubbles[k].cloneNode(true) as HTMLElement;
    c.classList.remove('lifted', 'held'); c.removeAttribute('tabindex'); c.removeAttribute('aria-haspopup'); c.removeAttribute('id');
    Object.assign(c.style, { position: 'absolute', left: `${r.left - u.left}px`, top: `${r.top - u.top}px`, width: `${r.width}px`, margin: '0', maxWidth: 'none' });
    lift.append(c);
  });
  layer.append(scrim, lift, o.bar, o.menu);
  o.host.append(layer);
  const sizeOf = (e: HTMLElement): Size => ({ width: e.offsetWidth || 220, height: e.offsetHeight || 40 });
  const p = place(u, sizeOf(o.bar), sizeOf(o.menu), view, o.side);
  Object.assign(lift.style, { left: `${u.left}px`, top: `${u.top}px`, width: `${u.width}px`, height: `${p.shown}px`, transformOrigin: `${o.side === 'me' ? 'right' : 'left'} center` });
  if (p.shown < u.height) lift.classList.add('clipped');
  Object.assign(o.bar.style, { left: `${p.bar.left}px`, top: `${p.bar.top}px`, transformOrigin: `${o.side === 'me' ? 'right' : 'left'} bottom` });
  Object.assign(o.menu.style, { left: `${p.menu.left}px`, top: `${p.menu.top}px`, transformOrigin: `${o.side === 'me' ? 'right' : 'left'} top` });
  for (const b of o.bubbles) b.classList.add('held');

  const still = reduced(), moving = typeof lift.animate === 'function';
  const up = `translateY(${p.dy}px) scale(${still ? 1 : p.scale})`;
  lift.style.transform = up;
  const anims: Animation[] = [];
  if (moving) {
    const s = spring();
    if (still) {
      for (const e of [scrim, o.bar, o.menu]) anims.push(play(e, [{ opacity: 0 }, { opacity: 1 }], { duration: 120, easing: FADE }));
    } else {
      anims.push(play(scrim, [{ opacity: 0 }, { opacity: 1 }], { duration: TIMING.scrim, easing: FADE }));
      anims.push(play(lift, [{ transform: 'translateY(0) scale(1)' }, { transform: up }], { duration: TIMING.open, easing: s }));
      anims.push(play(o.bar, [{ opacity: 0, transform: 'translateY(8px) scale(0.9)' }, { opacity: 1, transform: 'none' }], { duration: TIMING.pieces, easing: s }));
      anims.push(play(o.menu, [{ opacity: 0, transform: 'translateY(-8px) scale(0.92)' }, { opacity: 1, transform: 'none' }], { duration: TIMING.pieces, easing: s }));
    }
  }
  /* a scroll or a swipe over the layer must not move the chat under the lifted copy */
  scrim.addEventListener('pointerdown', e => { e.preventDefault(); o.onOutside?.(); });
  const hold = (e: Event) => e.preventDefault();
  layer.addEventListener('wheel', hold, { passive: false });
  layer.addEventListener('touchmove', hold, { passive: false });
  meter('open', still ? 120 : TIMING.open, performance.now() - t0, scrim);

  let closed = false, gone = false;
  const finish = () => {
    if (gone) return;
    gone = true;
    for (const a of anims) a.cancel();
    layer.remove();
    for (const b of o.bubbles) b.classList.remove('held');
  };
  return {
    close(now = false) {
      if (closed) { if (now) finish(); return; }
      closed = true;
      const c0 = performance.now();
      /* the live buttons go at once; what is left is only their look, playing out */
      layer.setAttribute('aria-hidden', 'true'); layer.removeAttribute('role'); layer.classList.add('closing');
      const ghost = (e: HTMLElement) => { const g = e.cloneNode(true) as HTMLElement; g.className = `${e.className.replace(/\btap(bar|menu)\b/g, '').trim()} press-ghost`; g.setAttribute('aria-hidden', 'true'); g.style.cssText = e.style.cssText; e.replaceWith(g); return g; };
      const fade = (e: HTMLElement) => { const t = getComputedStyle(e).opacity, v = Number(t); return t !== '' && Number.isFinite(v) ? v : 1; };
      const fromBar = fade(o.bar), fromMenu = fade(o.menu), fromScrim = fade(scrim);
      const gBar = ghost(o.bar), gMenu = ghost(o.menu);
      o.onClose?.();
      if (now || !moving) { finish(); return; }
      /* with reduced motion the message is simply back, and the rest fades */
      if (still) {
        for (const b of o.bubbles) b.classList.remove('held');
        for (const a of anims) a.cancel();
        anims.length = 0;
        for (const [e, v] of [[scrim, fromScrim], [gBar, fromBar], [gMenu, fromMenu], [lift, 1]] as const) anims.push(play(e, [{ opacity: v }, { opacity: 0 }], { duration: 100, easing: OUT, fill: 'forwards' }));
        void anims[0].finished.then(finish, finish);
        return;
      }
      /* from wherever the opening motion has got to, back to the message's place */
      const at = (e: HTMLElement, fallback: string) => { const v = getComputedStyle(e).transform; return v && v !== 'none' ? v : fallback; };
      const from = at(lift, up);
      for (const a of anims) a.cancel();
      anims.length = 0;
      const ms = TIMING.close;
      anims.push(play(scrim, [{ opacity: fromScrim }, { opacity: 0 }], { duration: ms, easing: OUT, fill: 'forwards' }));
      anims.push(play(gBar, [{ opacity: fromBar, transform: 'none' }, { opacity: 0, transform: 'translateY(6px) scale(0.92)' }], { duration: ms * 0.8, easing: OUT, fill: 'forwards' }));
      anims.push(play(gMenu, [{ opacity: fromMenu, transform: 'none' }, { opacity: 0, transform: 'translateY(-6px) scale(0.94)' }], { duration: ms * 0.8, easing: OUT, fill: 'forwards' }));
      const back = play(lift, [{ transform: from }, { transform: 'translateY(0) scale(1)' }], { duration: ms, easing: FADE, fill: 'forwards' });
      anims.push(back);
      void back.finished.then(finish, finish);
      meter('close', ms, performance.now() - c0);
    },
  };
}
