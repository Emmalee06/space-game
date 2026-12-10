import { accentOf, portraitOf } from '../art/ink/people';
import { audio } from '../engine/audio';
import type { Stage } from '../engine/stage';
import { SPEAKER_NAMES } from '../game/characters';
import type { Speaker } from '../game/types';

export interface Line { who: Speaker; text: string }
import { Token, canvasCopy, el, sleep, typewrite, waitInput } from './dom';
import { pages } from './pages';

const VOICE: Record<string, { pitch: number; speed: number }> = {
  kite: { pitch: 1.6, speed: 24 }, oru: { pitch: 0.55, speed: 36 }, halloran: { pitch: 0.8, speed: 26 },
  quill: { pitch: 1.15, speed: 22 }, lumen: { pitch: 0.4, speed: 40 }, varga: { pitch: 1, speed: 24 }, sela: { pitch: 2, speed: 40 },
  ilse: { pitch: 0.9, speed: 26 }, tamsin: { pitch: 1.3, speed: 22 }, nim: { pitch: 1.8, speed: 26 },
  bram: { pitch: 0.7, speed: 24 }, dov: { pitch: 1.05, speed: 24 }, pell: { pitch: 0.95, speed: 26 },
  juno: { pitch: 1.15, speed: 22 }, mimi: { pitch: 1.05, speed: 20 }, nix: { pitch: 0.95, speed: 22 }, vera: { pitch: 1.3, speed: 30 }, luna: { pitch: 1.1, speed: 22 },
  ely: { pitch: 1.6, speed: 24 }, kettle: { pitch: 0.75, speed: 26 }, zib: { pitch: 2.1, speed: 18 }, fluffy: { pitch: 1.7, speed: 26 }, motherboard: { pitch: 0.5, speed: 30 },
  librarian: { pitch: 0.45, speed: 38 }, planet: { pitch: 1.9, speed: 34 }, planetglad: { pitch: 2.1, speed: 24 }, barber: { pitch: 1.0, speed: 18 },
  goose: { pitch: 0.6, speed: 22 }, pip: { pitch: 2.2, speed: 20 }, vess: { pitch: 0.4, speed: 40 },
};

/** Anyone who can talk: an envoy (by speaker id) or a crew member (name + accent colour). */
export interface Talker { name: string; accent: string; pitch?: number; speed?: number }

/**
 * The HUD over the full-screen scene: one dialogue box at the lower centre
 * (lines, captions and decisions all happen in it), a pill button for
 * "continue"-style actions, and a row of system buttons at the top right.
 */
export class Hud {
  readonly root: HTMLElement;
  readonly console = el('div', 'scr console');
  private knob = el('button', 'knob no-advance');
  private knobLabel = el('div', 'knob-label');
  private sys = el('div', 'scr scr-sys');
  private muteBtn = el('button', 'sys-btn no-advance');
  menuBtn = el('button', 'sys-btn no-advance', 'Menu');
  private fsBtn = el('button', 'sys-btn no-advance', '⛶');
  /** Called as a line starts (talking), finishes typing (not talking), and ends (null). */
  onSpeak: ((line: Line | null, talking: boolean) => void) | null = null;
  helpBtn = el('button', 'sys-btn no-advance', 'How to play');
  onKnob: (() => void) | null = null;

  constructor(private stage: Stage) {
    this.root = stage.hud;
    this.knob.appendChild(this.knobLabel);
    this.knob.addEventListener('click', () => { if (!this.knob.disabled) { audio.sfx('confirm'); this.onKnob?.(); } });
    this.muteBtn.addEventListener('click', () => { audio.unlock(); audio.setMuted(!audio.muted); this.syncMute(); });
    this.fsBtn.title = 'Fullscreen';
    this.fsBtn.addEventListener('click', () => stage.toggleFullscreen());
    this.sys.append(this.muteBtn, this.fsBtn, this.helpBtn, this.menuBtn);
    this.root.append(this.sys, this.knob, this.console);
    this.syncMute();
    this.setKnob(null);
  }

  syncMute() { this.muteBtn.textContent = audio.muted ? '♪ Off' : '♪ On'; this.muteBtn.title = audio.muted ? 'Sound is off' : 'Sound is on'; }

  setKnob(label: string | null, glow = false) {
    this.knob.disabled = !label;
    this.knobLabel.textContent = label ?? '';
    this.knob.classList.toggle('glow', glow && !!label);
  }

  /** True while the dialogue box holds something the player is reading or answering. */
  get busy() { return this.console.childElementCount > 0 && !this.console.querySelector('.note'); }

  // ---- Console --------------------------------------------------------------

  clearConsole() { this.console.replaceChildren(); }

  /**
   * A line of dialogue. The text types out (a click completes it), then waits
   * for the player: it never advances on its own. In cinema mode the speaker
   * is shown in the scene (via onSpeak) and the box sits at the lower centre.
   */
  async say(line: Line, tok: Token) {
    if (tok.dead) return;
    const v = VOICE[line.who] ?? VOICE.kite;
    const box = el('div', 'line');
    box.style.setProperty('--acc', accentOf(line.who));
    const frames = [portraitOf(line.who), portraitOf(line.who, { talk: true }), portraitOf(line.who, { blink: true })];
    const cv = canvasCopy(frames[0], 'line-portrait');
    const g = cv.getContext('2d')!;
    let talking = true, f = 0;
    const anim = setInterval(() => { f++; g.clearRect(0, 0, 64, 64); g.drawImage(talking ? frames[f % 2] : f % 24 === 0 ? frames[2] : frames[0], 0, 0); }, 130);
    const body = el('div', 'line-body');
    const name = el('div', `line-name who-${line.who}`, SPEAKER_NAMES[line.who]);
    const txt = el('div', 'line-text');
    const more = el('div', 'more', '▸');
    body.append(name, txt);
    box.append(cv, body, more);
    this.console.replaceChildren(box);
    this.onSpeak?.(line, true);
    for (const [i, page] of pages(line.text).entries()) {
      if (i) { more.classList.add('show'); await waitInput(this.stage.root, undefined, tok); more.classList.remove('show'); talking = true; this.onSpeak?.(line, true); }
      if (tok.dead) break;
      const tw = typewrite(txt, page, v.speed, v.pitch);
      await Promise.race([tw.done, waitInput(this.stage.root, undefined, tok).then(() => tw.skip())]);
      await tw.done;
    }
    talking = false;
    this.onSpeak?.(line, false);
    more.classList.add('show');
    await waitInput(this.stage.root, undefined, tok);
    clearInterval(anim);
    this.onSpeak?.(null, false);
    audio.sfx('tick');
  }

  /** A line from anyone aboard (crew, envoys met in the halls). Waits for the player. */
  async talk(who: Talker, text: string, tok: Token) {
    if (tok.dead) return;
    const box = el('div', 'line');
    box.style.setProperty('--acc', who.accent);
    const body = el('div', 'line-body');
    const txt = el('div', 'line-text');
    const more = el('div', 'more', '▸');
    body.append(el('div', 'line-name', who.name.toUpperCase()), txt);
    box.append(body, more);
    this.console.replaceChildren(box);
    await this.paged(txt, more, text, who.speed ?? 24, who.pitch ?? 1, tok);
    more.classList.add('show');
    await waitInput(this.stage.root, undefined, tok);
    audio.sfx('tick');
  }

  /** Type text out a page at a time, waiting for the player between pages. */
  private async paged(txt: HTMLElement, more: HTMLElement, text: string, speed: number, pitch: number, tok: Token) {
    for (const [i, page] of pages(text).entries()) {
      if (i) { more.classList.add('show'); await waitInput(this.stage.root, undefined, tok); more.classList.remove('show'); }
      if (tok.dead) return;
      const tw = typewrite(txt, page, speed, pitch);
      await Promise.race([tw.done, waitInput(this.stage.root, undefined, tok).then(() => tw.skip())]);
      await tw.done;
    }
  }

  /** Narration without a speaker (cutscenes). Waits for the player. */
  async caption(text: string, tok: Token) {
    if (tok.dead) return;
    const box = el('div', 'caption');
    const txt = el('div', 'caption-text');
    const more = el('div', 'more', '▸');
    box.append(txt, more);
    this.console.replaceChildren(box);
    await this.paged(txt, more, text, 30, 0.7, tok);
    more.classList.add('show');
    await waitInput(this.stage.root, undefined, tok);
  }

  /**
   * The decision: the dialogue box becomes the choices, in place. Short
   * options, no spoilers, and no clock: it waits for as long as you think.
   * With `typed`, the box also has a text field: what you type and send with
   * Enter is read and matched to an option, and counts exactly like a click.
   */
  choose(prompt: string, options: { id: string; label: string; desc?: string }[], tok: Token, typed?: { placeholder: string; match: (text: string) => string | null; miss: string }): Promise<string | null> {
    return new Promise((resolve) => {
      const box = el('div', 'choices no-advance');
      const head = el('div', 'choices-head');
      head.append(el('div', 'choices-prompt', prompt));
      const list = el('div', 'choices-list');
      let sel = 0, finished = false;
      const btns = options.map((o, i) => {
        const b = el('button', 'choice', `<span class="dia"></span><span class="num">${i + 1}</span><span>${o.label}${o.desc ? `<small class="choice-desc">${o.desc}</small>` : ''}</span>`);
        b.addEventListener('pointerenter', () => { if (sel !== i) { sel = i; audio.sfx('select'); paint(); } });
        b.addEventListener('click', () => pick(i));
        list.appendChild(b);
        return b;
      });
      const paint = () => btns.forEach((b, i) => b.classList.toggle('sel', i === sel));
      const iv = window.setInterval(() => { if (tok.dead) finish(null); }, 200);
      const key = (e: KeyboardEvent) => {
        if (e.target instanceof HTMLInputElement) return;
        if (e.code === 'ArrowDown' || e.code === 'ArrowRight' || e.code === 'KeyS') { sel = (sel + 1) % options.length; audio.sfx('select'); paint(); }
        else if (e.code === 'ArrowUp' || e.code === 'ArrowLeft' || e.code === 'KeyW') { sel = (sel + options.length - 1) % options.length; audio.sfx('select'); paint(); }
        else if (/^Digit[1-9]$/.test(e.code)) { const n = +e.code.slice(5) - 1; if (n < options.length) pick(n); }
        else if (e.code === 'Enter' || e.code === 'Space' || e.code === 'KeyE') pick(sel);
        else return;
        e.preventDefault();
        e.stopPropagation();
      };
      const finish = (id: string | null) => {
        if (finished) return;
        finished = true;
        clearInterval(iv);
        window.removeEventListener('keydown', key, true);
        resolve(id);
      };
      const pick = (i: number) => {
        if (finished) return;
        audio.sfx('confirm');
        btns[i].classList.add('picked');
        setTimeout(() => finish(options[i].id), 220);
      };
      setTimeout(() => { if (!finished) window.addEventListener('keydown', key, true); }, 250);
      box.append(head, list);
      if (typed) {
        const row = el('div', 'choice-typed no-advance');
        const input = el('input', 'choice-input') as HTMLInputElement;
        input.type = 'text';
        input.maxLength = 160;
        input.placeholder = typed.placeholder;
        input.setAttribute('aria-label', 'Type your answer');
        const send = el('button', 'choice-send', 'ANSWER ⏎');
        const hint = el('div', 'choice-hint dim');
        const submit = () => {
          if (finished) return;
          const id = typed.match(input.value);
          const i = options.findIndex((o) => o.id === id);
          if (i < 0) { hint.textContent = input.value.trim() ? typed.miss : 'Type an answer first.'; audio.sfx('select'); input.focus(); return; }
          input.disabled = true;
          sel = i; paint();
          pick(i);
        };
        input.addEventListener('keydown', (e) => {
          e.stopPropagation();
          if (e.key === 'Enter') { e.preventDefault(); submit(); }
        });
        send.addEventListener('click', submit);
        row.append(input, send);
        box.append(row, hint);
      }
      this.console.replaceChildren(box);
      paint();
    });
  }

  /** A simple message in the console. */
  note(html: string, cls = '') {
    this.console.replaceChildren(el('div', `note ${cls}`, html));
  }
}

/** An envoy or KITE as a Talker, with their voice. */
export function envoyTalker(sp: Speaker): Talker {
  const v = VOICE[sp] ?? VOICE.kite;
  return { name: SPEAKER_NAMES[sp], accent: accentOf(sp), pitch: v.pitch, speed: v.speed };
}

export { sleep };

