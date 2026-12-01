import { EMBLEMS, portrait, type Who } from '../art/characters';
import { audio } from '../engine/audio';
import { CIVS } from '../story/civs';
import type { Civ, Speaker } from '../story/types';

/**
 * All DOM-side game UI. Everything is sized in art pixels via the --u CSS
 * variable, so the interface sits on the same pixel grid as the canvas.
 */

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
}

const SPEAKERS: Record<Speaker, { name: string; who: Who | null; pitch: number; speed: number }> = {
  kite: { name: 'KITE', who: 'kite', pitch: 1.6, speed: 26 },
  oru: { name: 'ORU OF THE MIRROW', who: 'oru', pitch: 0.55, speed: 42 },
  halloran: { name: 'ADM. HALLORAN · VANTA', who: 'halloran', pitch: 0.8, speed: 30 },
  quill: { name: 'QUILL · HALCYON', who: 'quill', pitch: 1.15, speed: 24 },
  radio: { name: 'UNKNOWN', who: null, pitch: 1, speed: 30 },
};

/** Resolves on click / tap / Space / Enter. */
export function waitInput(root: HTMLElement): Promise<void> {
  return new Promise((resolve) => {
    const done = (e: Event) => {
      if (e instanceof KeyboardEvent && !['Space', 'Enter', 'KeyZ'].includes(e.code)) return;
      if (e instanceof MouseEvent && (e.target as HTMLElement).closest('.no-advance')) return;
      e.preventDefault();
      root.removeEventListener('pointerdown', done);
      window.removeEventListener('keydown', done);
      resolve();
    };
    setTimeout(() => { root.addEventListener('pointerdown', done); window.addEventListener('keydown', done); }, 120);
  });
}

/**
 * Typewriter with voice blips. Returns a promise that resolves when fully
 * typed; calling `skip()` completes it immediately.
 */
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
    const pause = /[.!?]/.test(ch) ? msPerChar * 9 : ch === ',' ? msPerChar * 4 : msPerChar;
    setTimeout(step, pause);
  };
  setTimeout(step, msPerChar);
  return { done, skip: () => { skipped = true; } };
}

export class UI {
  readonly root: HTMLElement;
  private hud: HTMLElement;
  private stampEl: HTMLElement;
  private layer: HTMLElement;
  private muteBtn: HTMLButtonElement;
  skipRequested = false;
  private skipBtn: HTMLButtonElement;

  constructor(overlay: HTMLElement) {
    this.root = overlay;
    this.layer = el('div', 'ui-layer');
    this.hud = el('div', 'hud');
    this.stampEl = el('div', 'stamp');
    this.muteBtn = el('button', 'hud-btn no-advance');
    this.muteBtn.addEventListener('click', (e) => { e.stopPropagation(); audio.unlock(); audio.setMuted(!audio.muted); this.syncMute(); });
    this.skipBtn = el('button', 'hud-btn no-advance hidden', 'SKIP INTRO ▸▸');
    this.skipBtn.addEventListener('click', (e) => { e.stopPropagation(); this.skipRequested = true; this.skipBtn.classList.add('hidden'); });
    const right = el('div', 'hud-right');
    right.append(this.skipBtn, this.muteBtn);
    this.hud.append(this.stampEl, right);
    overlay.append(this.layer, this.hud);
    this.syncMute();
  }

  syncMute() { this.muteBtn.textContent = audio.muted ? '♪ OFF' : '♪ ON'; }
  showSkip(on: boolean) { this.skipRequested = false; this.skipBtn.classList.toggle('hidden', !on); }

  stamp(text: string | null) {
    this.stampEl.innerHTML = text ? `<span class="rec-dot"></span>${text}` : '';
  }

  clear() { this.layer.replaceChildren(); }

  /** Cinematic caption: typed, centred, no box. */
  async caption(text: string, hold = 1600) {
    const box = el('div', 'caption');
    const span = el('span');
    box.appendChild(span);
    this.layer.appendChild(box);
    const tw = typewrite(span, text, 34, 0.7);
    const adv = waitInput(this.root).then(() => tw.skip());
    await tw.done;
    await Promise.race([new Promise((r) => setTimeout(r, hold)), adv.then(() => new Promise((r) => setTimeout(r, 150)))]);
    box.classList.add('out');
    await new Promise((r) => setTimeout(r, 450));
    box.remove();
  }

  /** Dialogue box with portrait, name banner and typed text. */
  async say(who: Speaker, text: string) {
    const sp = SPEAKERS[who];
    const box = el('div', 'dlg');
    if (sp.who) {
      const pw = el('div', 'dlg-portrait');
      const frames = [portrait(sp.who), portrait(sp.who, { talk: true }), portrait(sp.who, { blink: true })];
      const cv = frames[0].cloneNode() as HTMLCanvasElement;
      const g = cv.getContext('2d')!;
      g.drawImage(frames[0], 0, 0);
      pw.appendChild(cv);
      box.appendChild(pw);
      let talking = true, f = 0;
      const anim = setInterval(() => {
        f++;
        const img = talking ? frames[f % 2] : (f % 26 === 0 ? frames[2] : frames[0]);
        g.clearRect(0, 0, cv.width, cv.height);
        g.drawImage(img, 0, 0);
      }, 140);
      (box as HTMLElement & { stopAnim?: () => void }).stopAnim = () => clearInterval(anim);
      (box as HTMLElement & { setTalking?: (b: boolean) => void }).setTalking = (b) => { talking = b; };
    }
    const body = el('div', 'dlg-body');
    const name = el('div', `dlg-name name-${who}`, sp.name);
    const txt = el('div', 'dlg-text');
    const more = el('div', 'dlg-more', '▼');
    body.append(name, txt);
    box.append(body, more);
    this.layer.appendChild(box);
    const tw = typewrite(txt, text, sp.speed, sp.pitch);
    const adv1 = waitInput(this.root).then(() => tw.skip());
    await Promise.race([tw.done, adv1]);
    await tw.done;
    (box as HTMLElement & { setTalking?: (b: boolean) => void }).setTalking?.(false);
    more.classList.add('show');
    await waitInput(this.root);
    audio.sfx('tick');
    (box as HTMLElement & { stopAnim?: () => void }).stopAnim?.();
    box.remove();
  }

  /** The decision. Short options, no spoilers. Optional countdown. */
  choose(prompt: string, options: { id: string; label: string }[], timer?: number): Promise<string | null> {
    return new Promise((resolve) => {
      const box = el('div', 'choices no-advance');
      const head = el('div', 'choices-prompt');
      const tw = typewrite(head, prompt, 22, 0.9);
      void tw;
      const list = el('div', 'choices-list');
      let sel = 0, finished = false;
      const buttons = options.map((o, i) => {
        const b = el('button', 'choice', `<span class="dia"></span><span>${o.label}</span>`);
        b.addEventListener('pointerenter', () => { if (sel !== i) { sel = i; audio.sfx('select'); paint(); } });
        b.addEventListener('click', (e) => { e.stopPropagation(); pick(i); });
        list.appendChild(b);
        return b;
      });
      const paint = () => buttons.forEach((b, i) => b.classList.toggle('sel', i === sel));
      let timerEl: HTMLElement | null = null, tick: number | undefined;
      if (timer) {
        timerEl = el('div', 'pellets');
        const pellets = Array.from({ length: timer }, () => el('span', 'pellet on'));
        timerEl.append(...pellets);
        let left = timer;
        tick = window.setInterval(() => {
          left--;
          audio.sfx('tick');
          pellets[left]?.classList.remove('on');
          if (left <= 3) timerEl!.classList.add('low');
          if (left <= 0) { finish(null); }
        }, 1000);
      }
      const key = (e: KeyboardEvent) => {
        if (e.code === 'ArrowDown' || e.code === 'ArrowRight') { sel = (sel + 1) % options.length; audio.sfx('select'); paint(); }
        else if (e.code === 'ArrowUp' || e.code === 'ArrowLeft') { sel = (sel + options.length - 1) % options.length; audio.sfx('select'); paint(); }
        else if (/^Digit[1-9]$/.test(e.code)) { const n = +e.code.slice(5) - 1; if (n < options.length) pick(n); }
        else if (e.code === 'Enter' || e.code === 'Space') pick(sel);
        else return;
        e.preventDefault();
      };
      const finish = (id: string | null) => {
        if (finished) return;
        finished = true;
        clearInterval(tick);
        window.removeEventListener('keydown', key);
        box.classList.add('out');
        setTimeout(() => box.remove(), 300);
        resolve(id);
      };
      const pick = (i: number) => {
        audio.sfx('confirm');
        buttons[i].classList.add('picked');
        setTimeout(() => finish(options[i].id), 380);
      };
      setTimeout(() => window.addEventListener('keydown', key), 250);
      box.append(...(timerEl ? [timerEl] : []), head, list);
      this.layer.appendChild(box);
      paint();
    });
  }

  /** "X will remember that." */
  remember(civ: Civ, delta: number) {
    const t = el('div', `toast ${delta > 0 ? 'up' : 'down'}`);
    const em = EMBLEMS[civ].cloneNode() as HTMLCanvasElement;
    em.getContext('2d')!.drawImage(EMBLEMS[civ], 0, 0);
    t.append(em, el('span', '', `${CIVS[civ].name.toUpperCase()} WILL REMEMBER THAT.`));
    this.root.appendChild(t);
    setTimeout(() => t.classList.add('out'), 2600);
    setTimeout(() => t.remove(), 3200);
  }

  /** The same event, reported three ways. */
  async news(items: Partial<Record<Civ, string>>) {
    const panel = el('div', 'panel news');
    panel.appendChild(el('div', 'banner', 'THE SYSTEM REACTS'));
    this.layer.appendChild(panel);
    for (const civ of ['mirrow', 'vanta', 'halcyon'] as Civ[]) {
      const line = items[civ];
      if (!line) continue;
      const row = el('div', `news-row civ-${civ}`);
      const em = EMBLEMS[civ].cloneNode() as HTMLCanvasElement;
      em.getContext('2d')!.drawImage(EMBLEMS[civ], 0, 0);
      const txt = el('div', 'news-text');
      txt.append(el('div', 'news-src', CIVS[civ].name.toUpperCase()), el('div', 'news-line', line));
      row.append(em, txt);
      panel.appendChild(row);
      audio.sfx('blip', civ === 'mirrow' ? 0.6 : civ === 'vanta' ? 0.9 : 1.3);
      await new Promise((r) => setTimeout(r, 650));
    }
    const more = el('div', 'dlg-more show', '▼');
    panel.appendChild(more);
    await waitInput(this.root);
    audio.sfx('tick');
    panel.classList.add('out');
    await new Promise((r) => setTimeout(r, 300));
    panel.remove();
  }

  /**
   * Generic centred panel; resolves when dismissed. If build() returns a
   * typewriter, the first input finishes the typing instead of closing.
   */
  async panel(build: (p: HTMLElement) => { done: Promise<void>; skip: () => void } | void, cls = '') {
    const p = el('div', `panel ${cls}`);
    const typing = build(p);
    this.layer.appendChild(p);
    if (typing) {
      const adv = waitInput(this.root).then(() => typing.skip());
      await Promise.race([typing.done, adv]);
      await typing.done;
      await new Promise((r) => setTimeout(r, 200));
    }
    const more = el('div', 'dlg-more show', '▼');
    p.appendChild(more);
    await waitInput(this.root);
    audio.sfx('tick');
    p.classList.add('out');
    await new Promise((r) => setTimeout(r, 350));
    p.remove();
  }
}
