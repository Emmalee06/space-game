import { EMBLEMS } from '../art/characters';
import { DESIGNS, portraitOf } from '../art/ink/people';
import { LAYOUT, paintFrame, type Box } from '../art/frame';
import { audio } from '../engine/audio';
import type { Stage } from '../engine/stage';
import { FACTIONS, SPEAKER_NAMES } from '../game/factions';
import { controller } from '../game/map';
import { ORDER_DEFS, ORDER_KINDS } from '../game/orders';
import type { FactionId, GameState, Line, OrderKind } from '../game/types';
import { FACTION_IDS } from '../game/types';
import type { Room } from '../net/room';
import { Token, canvasCopy, el, sleep, typewrite, waitInput } from './dom';

const place = (e: HTMLElement, b: Box) => {
  e.style.left = `calc(var(--u) * ${b.x})`; e.style.top = `calc(var(--u) * ${b.y})`;
  e.style.width = `calc(var(--u) * ${b.w})`; e.style.height = `calc(var(--u) * ${b.h})`;
  return e;
};

const VOICE: Record<string, { pitch: number; speed: number }> = {
  kite: { pitch: 1.6, speed: 24 }, oru: { pitch: 0.55, speed: 36 }, halloran: { pitch: 0.8, speed: 26 },
  quill: { pitch: 1.15, speed: 22 }, lumen: { pitch: 0.4, speed: 40 }, varga: { pitch: 1, speed: 24 }, sela: { pitch: 2, speed: 40 },
};

/**
 * The console: everything around the viewport. Left = your power and the
 * other powers; right = order buttons + the transmit knob; bottom = the
 * console screen where all text lives (dark, opaque, readable).
 */
export class Hud {
  readonly root: HTMLElement;
  readonly console: HTMLElement;
  private emblem = el('div', 'scr scr-emblem');
  private stats = el('div', 'scr scr-stats');
  private powers = el('div', 'scr scr-powers');
  private roomBox = el('div', 'scr scr-room');
  private btns: HTMLButtonElement[] = [];
  private knob = el('button', 'knob no-advance');
  private knobLabel = el('div', 'knob-label');
  private sys = el('div', 'scr scr-sys');
  private muteBtn = el('button', 'sys-btn no-advance');
  menuBtn = el('button', 'sys-btn no-advance', 'MENU');
  private fsBtn = el('button', 'sys-btn no-advance', '⛶ FULLSCREEN');
  /** Called as a line starts (talking), finishes typing (not talking), and ends (null). */
  onSpeak: ((line: Line | null, talking: boolean) => void) | null = null;
  helpBtn = el('button', 'sys-btn no-advance', 'HOW TO PLAY');
  onOrder: ((k: OrderKind) => void) | null = null;
  onKnob: (() => void) | null = null;
  onPower: ((f: FactionId) => void) | null = null;

  constructor(private stage: Stage) {
    paintFrame(stage.frame);
    this.root = stage.hud;
    this.console = place(el('div', 'scr console'), LAYOUT.console);
    place(this.emblem, LAYOUT.emblem); place(this.stats, LAYOUT.stats); place(this.powers, LAYOUT.powers); place(this.roomBox, LAYOUT.room); place(this.sys, LAYOUT.sys);
    ORDER_KINDS.forEach((k, i) => {
      const b = place(el('button', 'order-btn no-advance', `<span>${ORDER_DEFS[k].name}</span><small>${ORDER_DEFS[k].cost ? ORDER_DEFS[k].cost + '₵' : 'FREE'}</small>`), LAYOUT.buttons[i]) as HTMLButtonElement;
      b.title = ORDER_DEFS[k].hint;
      b.addEventListener('click', () => { if (!b.disabled) { audio.sfx('select'); this.onOrder?.(k); } });
      this.btns.push(b);
    });
    place(this.knob, { ...LAYOUT.knob, y: LAYOUT.knob.y - 2 });
    this.knob.appendChild(this.knobLabel);
    this.knob.addEventListener('click', () => { if (!this.knob.disabled) { audio.sfx('confirm'); this.onKnob?.(); } });
    this.muteBtn.addEventListener('click', () => { audio.unlock(); audio.setMuted(!audio.muted); this.syncMute(); });
    this.fsBtn.addEventListener('click', () => stage.toggleFullscreen());
    this.sys.append(this.muteBtn, this.fsBtn, this.helpBtn, this.menuBtn);
    this.root.append(this.emblem, this.stats, this.powers, this.roomBox, this.sys, this.knob, this.console, ...this.btns);
    this.syncMute();
    this.setKnob(null);
    this.setOrders(false);
  }

  syncMute() { this.muteBtn.textContent = audio.muted ? '♪ SOUND OFF' : '♪ SOUND ON'; }

  setKnob(label: string | null, glow = false) {
    this.knob.disabled = !label;
    this.knobLabel.textContent = label ?? '';
    this.knob.classList.toggle('glow', glow && !!label);
  }

  setOrders(enabled: boolean, active: OrderKind | null = null, affordable: (k: OrderKind) => boolean = () => true) {
    ORDER_KINDS.forEach((k, i) => {
      const b = this.btns[i];
      b.disabled = !enabled || !affordable(k);
      b.classList.toggle('active', active === k);
    });
  }

  /** Refresh the side panels from state. */
  update(s: GameState | null, room: Room | null, me: FactionId | null) {
    // Emblem
    this.emblem.replaceChildren();
    if (me) {
      const d = FACTIONS[me];
      this.emblem.append(canvasCopy(EMBLEMS[me], 'emb-big'), el('div', 'emb-name', d.short), el('div', 'emb-sub', 'YOU'));
      this.emblem.style.setProperty('--fc', d.color);
    } else this.emblem.append(el('div', 'emb-name', 'ELYSIUM'), el('div', 'emb-sub', 'SOVEREIGNTY'));
    // Stats
    this.stats.replaceChildren();
    if (s && me) {
      const worlds = Object.values(s.nodes).filter((n) => controller(n) === me).length;
      const ships = Object.values(s.nodes).reduce((a, n) => a + n.garrison[me], 0);
      const era = 'era' in s.phase ? s.phase.era : s.phase.kind === 'future' ? 4 : 0;
      const tension = el('div', 'pellets');
      for (let i = 0; i < 10; i++) tension.appendChild(el('span', `pel ${i < s.tension ? (s.tension >= 8 ? 'on red' : s.tension >= 5 ? 'on amber' : 'on') : ''}`));
      this.stats.append(
        row('CREDITS', `${s.factions[me].credits}₵`), row('WORLDS', String(worlds)), row('FLEETS', String(ships)),
        el('div', 'stat-k', 'TENSION'), tension,
        row('ERA', `${Math.max(1, era)}/4`),
        row('LATTICE', s.lattice === 'held' ? FACTIONS[s.latticeHolder!].short : s.lattice.toUpperCase()),
      );
    } else if (room) this.stats.append(el('div', 'stat-k', 'STATUS'), el('div', 'stat-v small', room.state ? 'IN GAME' : 'LOBBY'));
    // Powers
    this.powers.replaceChildren(el('div', 'stat-k', 'POWERS'));
    for (const f of FACTION_IDS) {
      const d = FACTIONS[f];
      const seat = s?.seats.find((x) => x.faction === f);
      const lobbyP = room?.lobby.players.find((p) => p.faction === f);
      const human = s ? !!seat?.playerId : !!lobbyP;
      const r = el('button', `power no-advance${f === me ? ' me' : ''}`);
      r.style.setProperty('--fc', d.color);
      const trust = s && me && f !== me ? s.trust[f][me] : null;
      const done = s && (s.submitted.includes(f) || s.ready.includes(f));
      r.append(canvasCopy(EMBLEMS[f], 'emb-sm'), el('span', 'pw-name', d.short),
        el('span', 'pw-tag', done ? '✓' : human ? (s ? '' : (lobbyP?.name ?? '').slice(0, 6)) : 'AI'));
      if (trust !== null) r.appendChild(el('span', `pw-trust ${trust > 0 ? 'pos' : trust < 0 ? 'neg' : ''}`, trust > 0 ? '+'.repeat(Math.min(3, trust)) : trust < 0 ? '−'.repeat(Math.min(3, -trust)) : '·'));
      if (s && s.pacts.some(([a, b]) => (a === f && b === me) || (b === f && a === me))) r.appendChild(el('span', 'pw-pact', '⛨'));
      r.addEventListener('click', () => this.onPower?.(f));
      this.powers.appendChild(r);
    }
    // Room
    this.roomBox.replaceChildren();
    if (room) {
      this.roomBox.append(el('div', 'stat-k', room.transport.label === 'offline' ? 'MODE' : 'ROOM'),
        el('div', 'room-code', room.transport.label === 'offline' ? 'SOLO' : room.code),
        el('div', 'stat-k small', room.transport.label === 'offline' ? 'vs 4 AI powers' : `${room.lobby.players.length}/5 · ${room.isHost ? 'HOST' : 'GUEST'}`));
    } else this.roomBox.append(el('div', 'stat-k', 'ELYSIUM'), el('div', 'room-code', 'v0.3'));
  }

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

function row(k: string, v: string) {
  const r = el('div', 'stat-row');
  r.append(el('span', 'stat-k', k), el('span', 'stat-v', v));
  return r;
}

export { sleep };
