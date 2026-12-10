import { audio } from '../engine/audio';

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
}

export function canvasCopy(src: HTMLCanvasElement, cls = ''): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = src.width; c.height = src.height;
  c.getContext('2d')!.drawImage(src, 0, 0);
  if (cls) c.className = cls;
  return c;
}

export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/**
 * Cancellation token for phase presentations. When the authoritative phase
 * changes (host timer, everyone ready), the running presentation stops.
 */
export class Token {
  dead = false;
  kill() { this.dead = true; }
}

/** Resolves on click/tap/Space/Enter inside root (or after ms if given). */
export function waitInput(root: HTMLElement, ms?: number, tok?: Token): Promise<void> {
  return new Promise((resolve) => {
    let done = false;
    const finish = () => { if (done) return; done = true; root.removeEventListener('pointerdown', onPtr); window.removeEventListener('keydown', onKey); clearTimeout(timer); clearInterval(watch); resolve(); };
    const onPtr = (e: PointerEvent) => { if ((e.target as HTMLElement).closest('.no-advance')) return; finish(); };
    const onKey = (e: KeyboardEvent) => { if (['Space', 'Enter', 'KeyE'].includes(e.code) && !(e.target instanceof HTMLInputElement)) { e.preventDefault(); finish(); } };
    const timer = ms ? window.setTimeout(finish, ms) : 0;
    const watch = window.setInterval(() => { if (tok?.dead) finish(); }, 100);
    // listen only after a beat (the input that started this shouldn't end it), and never once finished
    setTimeout(() => { if (done) return; root.addEventListener('pointerdown', onPtr); window.addEventListener('keydown', onKey); }, 120);
  });
}

/** Typewriter with voice blips. skip() completes immediately. */
export function typewrite(target: HTMLElement, text: string, msPerChar: number, pitch = 1) {
  let i = 0, skipped = false;
  target.textContent = '';
  let resolveFn!: () => void;
  const done = new Promise<void>((r) => (resolveFn = r));
  const step = () => {
    if (skipped) { target.textContent = text; resolveFn(); return; }
    i++;
    target.textContent = text.slice(0, i);
    const ch = text[i - 1];
    if (ch && /[a-z0-9]/i.test(ch) && i % 2 === 0) audio.sfx('blip', pitch * (0.92 + Math.random() * 0.16));
    if (i >= text.length) { resolveFn(); return; }
    setTimeout(step, /[.!?]/.test(ch) ? msPerChar * 8 : ch === ',' ? msPerChar * 3 : msPerChar);
  };
  setTimeout(step, msPerChar);
  return { done, skip: () => { skipped = true; } };
}
