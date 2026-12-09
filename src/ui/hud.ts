import { SIGILS } from '../art/cast';
import { portrait } from '../art/characters';
import { LAYOUT, paintFrame, type Box } from '../art/frame';
import { audio } from '../engine/audio';
import type { Stage } from '../engine/stage';
import { CHARACTERS, SPEAKER_NAMES } from '../game/characters';
import { era, statusOf } from '../game/game';
import type { CharId, GameState, Speaker } from '../game/types';
import { DISCOVERY_POOL, variantOf } from '../game/world';
import type { Room } from '../net/room';
import { Token, canvasCopy, el, typewrite, waitInput } from './dom';

const place = (e: HTMLElement, b: Box) => {
  e.style.left = `calc(var(--u) * ${b.x})`; e.style.top = `calc(var(--u) * ${b.y})`;
  e.style.width = `calc(var(--u) * ${b.w})`; e.style.height = `calc(var(--u) * ${b.h})`;
  return e;
};

const VOICE: Partial<Record<Speaker, { pitch: number; speed: number }>> = {
  ely: { pitch: 1.6, speed: 24 }, kettle: { pitch: 1.5, speed: 20 }, zib: { pitch: 2.1, speed: 16 }, fluffy: { pitch: 1.2, speed: 26 },
  motherboard: { pitch: 0.7, speed: 18 }, librarian: { pitch: 0.4, speed: 44 }, planet: { pitch: 1.8, speed: 34 }, planetglad: { pitch: 2, speed: 20 },
  barber: { pitch: 1.3, speed: 18 }, goose: { pitch: 0.9, speed: 20 }, pip: { pitch: 2.3, speed: 36 }, vess: { pitch: 1.7, speed: 34 }, sela: { pitch: 2, speed: 40 },
  juno: { pitch: 1.1, speed: 22 }, mimi: { pitch: 1.25, speed: 18 }, nix: { pitch: 0.95, speed: 22 }, vera: { pitch: 0.85, speed: 32 }, luna: { pitch: 1.15, speed: 22 },
};

export interface ButtonDef { label: string; sub?: string; enabled?: boolean; active?: boolean; badge?: boolean; onClick?: () => void }

/** Status words, shortened for the side panel. */
const SHORT: Record<string, string> = { 'READY FOR COUNCIL': 'READY', 'VOTING COMPLETED': 'VOTED', 'DECISION MADE': 'DECIDED' };

/**
 * The console: everything around the viewport. Left = you and the other
 * delegates (with their status); right = tool buttons + the big knob;
 * bottom = the console screen where dialogue and narration live.
 */
export class Hud {
  readonly root: HTMLElement;
  readonly console: HTMLElement;
  private emblem = el('div', 'scr scr-emblem');
  private stats = el('div', 'scr scr-stats');
  private powers = el('div', 'scr scr-powers');
  private roomBox = el('div', 'scr scr-room');
  private btns: HTMLButtonElement[] = [];
  private btnDefs: (ButtonDef | null)[] = [];
  private knob = el('button', 'knob no-advance');
  private knobLabel = el('div', 'knob-label');
  private sys = el('div', 'scr scr-sys');
  private muteBtn = el('button', 'sys-btn no-advance');
  menuBtn = el('button', 'sys-btn no-advance', 'MENU');
  helpBtn = el('button', 'sys-btn no-advance', 'HOW TO PLAY');
  onKnob: (() => void) | null = null;
  onPlayer: ((id: string) => void) | null = null;
  private lastPP: number | null = null;

  constructor(private stage: Stage) {
    paintFrame(stage.frame);
    this.root = stage.hud;
    this.console = place(el('div', 'scr console'), LAYOUT.console);
    place(this.emblem, LAYOUT.emblem); place(this.stats, LAYOUT.stats); place(this.powers, LAYOUT.powers); place(this.roomBox, LAYOUT.room); place(this.sys, LAYOUT.sys);
    LAYOUT.buttons.forEach((b, i) => {
      const btn = place(el('button', 'order-btn no-advance'), b) as HTMLButtonElement;
      btn.addEventListener('click', () => { const d = this.btnDefs[i]; if (d && d.enabled !== false && d.onClick) { audio.sfx('select'); d.onClick(); } });
      this.btns.push(btn);
    });
    place(this.knob, { ...LAYOUT.knob, y: LAYOUT.knob.y - 2 });
    this.knob.appendChild(this.knobLabel);
    this.knob.addEventListener('click', () => { if (!this.knob.disabled) { audio.sfx('confirm'); this.onKnob?.(); } });
    this.muteBtn.addEventListener('click', () => { audio.unlock(); audio.setMuted(!audio.muted); this.syncMute(); });
    this.sys.append(this.muteBtn, this.helpBtn, this.menuBtn);
    this.root.append(this.emblem, this.stats, this.powers, this.roomBox, this.sys, this.knob, this.console, ...this.btns);
    this.syncMute();
    this.setKnob(null);
    this.setButtons([]);
  }

  syncMute() { this.muteBtn.textContent = audio.muted ? '♪ SOUND OFF' : '♪ SOUND ON'; }

  setKnob(label: string | null, glow = false) {
    this.knob.disabled = !label;
    this.knobLabel.textContent = label ?? '';
    this.knob.classList.toggle('glow', glow && !!label);
  }

  /** The six buttons on the right. */
  setButtons(defs: (ButtonDef | null)[]) {
    this.btnDefs = defs;
    this.btns.forEach((b, i) => {
      const d = defs[i];
      b.disabled = !d || d.enabled === false;
      b.classList.toggle('active', !!d?.active);
      b.classList.toggle('badge', !!d?.badge);
      b.innerHTML = d ? `<span>${d.label}</span>${d.sub ? `<small>${d.sub}</small>` : ''}` : '';
    });
  }

  /** Refresh the side panels. */
  update(s: GameState | null, room: Room | null, me: CharId | null) {
    // Emblem: who you are
    this.emblem.replaceChildren();
    if (me) {
      const d = CHARACTERS[me];
      this.emblem.append(canvasCopy(SIGILS[me], 'emb-big'), el('div', 'emb-name', d.name), el('div', 'emb-sub', d.title.toUpperCase()));
      this.emblem.style.setProperty('--fc', d.color);
    } else this.emblem.append(el('div', 'emb-name', 'ELYSIUM'), el('div', 'emb-sub', 'THE COUNCIL SHIP'));
    // Stats
    this.stats.replaceChildren();
    const p = s?.players.find((x) => x.id === room?.id);
    if (s && p) {
      const year = s.phase.kind === 'final' || s.phase.kind === 'ending' ? 2550 : era(s) === 2 ? 2250 : 2240;
      const v = variantOf(s);
      const found = p.done.filter((id) => !id.startsWith('gift')).length;
      const pp = el('div', 'pp-big', `${p.pp}`);
      if (this.lastPP !== null && p.pp !== this.lastPP) pp.classList.add(p.pp > this.lastPP ? 'up' : 'down');
      this.lastPP = p.pp;
      this.stats.append(el('div', 'stat-k', 'POWER POINTS'), pp,
        row('INFLUENCE', String(p.earned)), row('YEAR', String(year)), row('FOUND', `${found}`),
        el('div', 'stat-k small', `${DISCOVERY_POOL(v)} SECRETS ABOARD`));
    } else if (room) this.stats.append(el('div', 'stat-k', 'STATUS'), el('div', 'stat-v small', room.state ? 'IN GAME' : 'LOBBY'));
    // Delegates: only the humans who are actually here
    this.powers.replaceChildren(el('div', 'stat-k', 'DELEGATES'));
    const rows = s ? s.players.map((x) => ({ id: x.id, name: x.name, char: x.char as CharId | null, pp: x.pp as number | null }))
      : (room?.lobby.players ?? []).map((x) => ({ id: x.id, name: x.name, char: x.char, pp: null }));
    for (const r of rows) {
      const isMe = r.id === room?.id;
      const online = room ? (room.transport.label === 'offline' || room.online(r.id) || isMe) : true;
      const status = s ? (online ? statusOf(s, r.id) : 'OFFLINE') : (r.char ? 'PICKED' : 'CHOOSING');
      const b = el('button', `power no-advance${isMe ? ' me' : ''}${online ? '' : ' offline'}`);
      b.style.setProperty('--fc', r.char ? CHARACTERS[r.char].color : '#9a8ec0');
      if (r.char) b.append(canvasCopy(SIGILS[r.char], 'emb-sm'));
      b.append(el('span', 'pw-name', escapeHtml(r.name.slice(0, 12))), el('span', `pw-tag st-${status.split(' ')[0].toLowerCase()}`, SHORT[status] ?? status));
      if (r.pp !== null) b.append(el('span', 'pw-pp', `${r.pp}`));
      b.title = `${r.name}${r.char ? ' · ' + CHARACTERS[r.char].name : ''} · ${status}`;
      b.addEventListener('click', () => { if (!isMe) this.onPlayer?.(r.id); });
      this.powers.appendChild(b);
    }
    // Room
    this.roomBox.replaceChildren();
    if (room) {
      const solo = room.transport.label === 'offline';
      this.roomBox.append(el('div', 'stat-k', solo ? 'MODE' : 'ROOM'), el('div', 'room-code', solo ? 'SOLO' : room.code),
        el('div', 'stat-k small', solo ? 'just you' : `${(s?.players.length ?? room.lobby.players.length)}/5 · ${room.isHost ? 'HOST' : 'GUEST'}`));
      if (room.hostLost) this.roomBox.append(el('div', 'stat-k small red', 'HOST LOST…'));
    } else this.roomBox.append(el('div', 'stat-k', 'ELYSIUM'), el('div', 'room-code', 'v0.4'));
  }

  // ---- Console --------------------------------------------------------------

  clearConsole() { this.console.replaceChildren(); }

  /** A line of dialogue with an animated portrait. auto: ms before auto-advance. */
  async say(who: Speaker, text: string, tok: Token, auto?: number) {
    if (tok.dead) return;
    const v = VOICE[who] ?? { pitch: 1.4, speed: 24 };
    const box = el('div', 'line');
    const frames = [portrait(who), portrait(who, { talk: true }), portrait(who, { blink: true })];
    const cv = canvasCopy(frames[0], 'line-portrait');
    const g = cv.getContext('2d')!;
    let talking = true, f = 0;
    const anim = setInterval(() => { f++; g.clearRect(0, 0, 64, 64); g.drawImage(talking ? frames[f % 2] : f % 24 === 0 ? frames[2] : frames[0], 0, 0); }, 130);
    const body = el('div', 'line-body');
    const name = el('div', `line-name`, SPEAKER_NAMES[who]);
    name.style.color = (CHARACTERS as Record<string, { color: string }>)[who]?.color ?? '';
    const txt = el('div', 'line-text');
    const more = el('div', 'more', '▼');
    body.append(name, txt);
    box.append(cv, body, more);
    this.console.replaceChildren(box);
    const tw = typewrite(txt, text, v.speed, v.pitch);
    await Promise.race([tw.done, waitInput(this.stage.root, undefined, tok).then(() => tw.skip())]);
    await tw.done;
    talking = false;
    more.classList.add('show');
    await waitInput(this.stage.root, auto, tok);
    clearInterval(anim);
    audio.sfx('tick');
  }

  /** Narration without a portrait. */
  async caption(text: string, tok: Token, hold = 4200) {
    if (tok.dead) return;
    const box = el('div', 'caption');
    const txt = el('div', 'caption-text');
    box.appendChild(txt);
    this.console.replaceChildren(box);
    const tw = typewrite(txt, text, 28, 0.7);
    await Promise.race([tw.done, waitInput(this.stage.root, undefined, tok).then(() => tw.skip())]);
    await tw.done;
    await waitInput(this.stage.root, hold, tok);
  }

  /** Dialogue options. Keyboard: arrows + Enter, or 1–9. Never fires while typing in chat. */
  choose(prompt: string, options: { id: string; label: string; cls?: string }[], tok: Token, who?: Speaker): Promise<string | null> {
    return new Promise((resolve) => {
      const box = el('div', `choices no-advance${who ? ' with-portrait' : ''}`);
      if (who) box.appendChild(canvasCopy(portrait(who), 'choice-portrait'));
      const col = el('div', 'choices-col');
      const head = el('div', 'choices-head');
      head.append(el('div', 'choices-prompt', prompt));
      const list = el('div', 'choices-list');
      let sel = 0, finished = false;
      const btns = options.map((o, i) => {
        const b = el('button', `choice ${o.cls ?? ''}`, `<span class="dia"></span><span class="num">${i + 1}</span><span>${o.label}</span>`);
        b.addEventListener('pointerenter', () => { if (sel !== i) { sel = i; audio.sfx('select'); paint(); } });
        b.addEventListener('click', () => pick(i));
        list.appendChild(b);
        return b;
      });
      const paint = () => btns.forEach((b, i) => b.classList.toggle('sel', i === sel));
      const iv = window.setInterval(() => { if (tok.dead) finish(null); }, 150);
      const key = (e: KeyboardEvent) => {
        if (isTyping(e)) return;
        if (e.code === 'ArrowDown' || e.code === 'ArrowRight') { sel = (sel + 1) % options.length; audio.sfx('select'); paint(); }
        else if (e.code === 'ArrowUp' || e.code === 'ArrowLeft') { sel = (sel + options.length - 1) % options.length; audio.sfx('select'); paint(); }
        else if (/^Digit[1-9]$/.test(e.code)) { const n = +e.code.slice(5) - 1; if (n < options.length) pick(n); }
        else if (e.code === 'Enter' || e.code === 'Space') pick(sel);
        else if (e.code === 'Escape') { const bye = options.findIndex((o) => o.id === 'bye'); if (bye >= 0) pick(bye); }
        else return;
        e.preventDefault();
      };
      const finish = (id: string | null) => {
        if (finished) return;
        finished = true;
        clearInterval(iv);
        window.removeEventListener('keydown', key);
        resolve(id);
      };
      const pick = (i: number) => {
        audio.sfx('confirm');
        btns[i].classList.add('picked');
        setTimeout(() => finish(options[i].id), 200);
      };
      setTimeout(() => window.addEventListener('keydown', key), 200);
      col.append(head, list);
      box.appendChild(col);
      this.console.replaceChildren(box);
      paint();
    });
  }

  /** A simple message in the console. */
  note(html: string, cls = '') {
    this.console.replaceChildren(el('div', `note ${cls}`, html));
  }
}

export const isTyping = (e: Event) => {
  const t = e.target as HTMLElement | null;
  return !!t && (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement || t.isContentEditable);
};

function row(k: string, v: string) {
  const r = el('div', 'stat-row');
  r.append(el('span', 'stat-k', k), el('span', 'stat-v', v));
  return r;
}

export function escapeHtml(s: string) { return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!)); }
