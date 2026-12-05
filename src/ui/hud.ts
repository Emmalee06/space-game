import { DESIGNS, portraitOf } from '../art/ink/people';
import { audio } from '../engine/audio';
import type { Stage } from '../engine/stage';
import { SPEAKER_NAMES } from '../game/factions';
import type { Line, Speaker } from '../game/types';
import { Token, canvasCopy, el, sleep, typewrite, waitInput } from './dom';

const VOICE: Record<string, { pitch: number; speed: number }> = {
  kite: { pitch: 1.6, speed: 24 }, oru: { pitch: 0.55, speed: 36 }, halloran: { pitch: 0.8, speed: 26 },
  quill: { pitch: 1.15, speed: 22 }, lumen: { pitch: 0.4, speed: 40 }, varga: { pitch: 1, speed: 24 }, sela: { pitch: 2, speed: 40 },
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
  menuBtn = el('button', 'sys-btn no-advance', 'MENU');
  private fsBtn = el('button', 'sys-btn no-advance', '⛶ FULLSCREEN');
  /** Called as a line starts (talking), finishes typing (not talking), and ends (null). */
  onSpeak: ((line: Line | null, talking: boolean) => void) | null = null;
  helpBtn = el('button', 'sys-btn no-advance', 'HOW TO PLAY');
  onKnob: (() => void) | null = null;

  constructor(private stage: Stage) {
    this.root = stage.hud;
    this.knob.appendChild(this.knobLabel);
    this.knob.addEventListener('click', () => { if (!this.knob.disabled) { audio.sfx('confirm'); this.onKnob?.(); } });
    this.muteBtn.addEventListener('click', () => { audio.unlock(); audio.setMuted(!audio.muted); this.syncMute(); });
    this.fsBtn.addEventListener('click', () => stage.toggleFullscreen());
    this.sys.append(this.muteBtn, this.fsBtn, this.helpBtn, this.menuBtn);
    this.root.append(this.sys, this.knob, this.console);
    this.syncMute();
    this.setKnob(null);
  }

  syncMute() { this.muteBtn.textContent = audio.muted ? '♪ SOUND OFF' : '♪ SOUND ON'; }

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
    box.style.setProperty('--acc', DESIGNS[line.who].accent);
    const frames = [portraitOf(line.who), portraitOf(line.who, { talk: true }), portraitOf(line.who, { blink: true })];
    const cv = canvasCopy(frames[0], 'line-portrait');
    const g = cv.getContext('2d')!;
    let talking = true, f = 0;
    const anim = setInterval(() => { f++; g.clearRect(0, 0, 64, 64); g.drawImage(talking ? frames[f % 2] : f % 24 === 0 ? frames[2] : frames[0], 0, 0); }, 130);
    const body = el('div', 'line-body');
    const name = el('div', `line-name who-${line.who}`, SPEAKER_NAMES[line.who]);
    const txt = el('div', 'line-text');
    const more = el('div', 'more', 'CONTINUE ▸');
    body.append(name, txt);
    box.append(cv, body, more);
    this.console.replaceChildren(box);
    this.onSpeak?.(line, true);
    const tw = typewrite(txt, line.text, v.speed, v.pitch);
    await Promise.race([tw.done, waitInput(this.stage.root, undefined, tok).then(() => tw.skip())]);
    await tw.done;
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
    const more = el('div', 'more', 'CONTINUE ▸');
    body.append(el('div', 'line-name', who.name.toUpperCase()), txt);
    box.append(body, more);
    this.console.replaceChildren(box);
    const tw = typewrite(txt, text, who.speed ?? 24, who.pitch ?? 1);
    await Promise.race([tw.done, waitInput(this.stage.root, undefined, tok).then(() => tw.skip())]);
    await tw.done;
    more.classList.add('show');
    await waitInput(this.stage.root, undefined, tok);
    audio.sfx('tick');
  }

  /** Narration without a speaker (cutscenes). Waits for the player. */
  async caption(text: string, tok: Token) {
    if (tok.dead) return;
    const box = el('div', 'caption');
    const txt = el('div', 'caption-text');
    const more = el('div', 'more', 'CONTINUE ▸');
    box.append(txt, more);
    this.console.replaceChildren(box);
    const tw = typewrite(txt, text, 30, 0.7);
    await Promise.race([tw.done, waitInput(this.stage.root, undefined, tok).then(() => tw.skip())]);
    await tw.done;
    more.classList.add('show');
    await waitInput(this.stage.root, undefined, tok);
  }

  /**
   * The decision. Short options, no spoilers. If `deadline` is given (ms
   * epoch, local clock), shows a draining pellet bar and resolves null on
   * expiry.
   */
  choose(prompt: string, options: { id: string; label: string }[], tok: Token, deadline?: number): Promise<string | null> {
    return new Promise((resolve) => {
      const box = el('div', 'choices no-advance');
      const head = el('div', 'choices-head');
      const p = el('div', 'choices-prompt', prompt);
      const timer = el('div', 'pellets timer');
      head.append(p, timer);
      const list = el('div', 'choices-list');
      let sel = 0, finished = false;
      const btns = options.map((o, i) => {
        const b = el('button', 'choice', `<span class="dia"></span><span class="num">${i + 1}</span><span>${o.label}</span>`);
        b.addEventListener('pointerenter', () => { if (sel !== i) { sel = i; audio.sfx('select'); paint(); } });
        b.addEventListener('click', () => pick(i));
        list.appendChild(b);
        return b;
      });
      const paint = () => btns.forEach((b, i) => b.classList.toggle('sel', i === sel));
      const total = deadline ? Math.max(1, Math.round((deadline - Date.now()) / 1000)) : 0;
      const pels = Array.from({ length: Math.min(total, 30) }, () => el('span', 'pel on'));
      timer.append(...pels);
      const iv = window.setInterval(() => {
        if (tok.dead) return finish(null);
        if (!deadline) return;
        const left = (deadline - Date.now()) / 1000;
        const on = Math.ceil((left / total) * pels.length);
        pels.forEach((pe, i) => pe.classList.toggle('on', i < on));
        timer.classList.toggle('low', left < 4);
        if (left <= 0) finish(null);
      }, 200);
      let lastSec = -1;
      const tickIv = window.setInterval(() => { if (deadline) { const s = Math.ceil((deadline - Date.now()) / 1000); if (s !== lastSec && s <= 5 && s > 0) audio.sfx('tick'); lastSec = s; } }, 100);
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
        clearInterval(iv); clearInterval(tickIv);
        window.removeEventListener('keydown', key);
        resolve(id);
      };
      const pick = (i: number) => {
        audio.sfx('confirm');
        btns[i].classList.add('picked');
        setTimeout(() => finish(options[i].id), 300);
      };
      setTimeout(() => window.addEventListener('keydown', key), 250);
      box.append(head, list);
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
  return { name: SPEAKER_NAMES[sp], accent: DESIGNS[sp].accent, pitch: v.pitch, speed: v.speed };
}

export { sleep };
