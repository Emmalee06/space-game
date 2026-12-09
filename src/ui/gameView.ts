import { arrivalHD, cityHD, frontierHD } from '../art/ink/contact';
import { moodOf, portraitOf } from '../art/ink/people';
import { exteriorHD, galaxyHD } from '../art/ink/space';
import { audio, type Mood } from '../engine/audio';
import type { Scene, Stage, Transition } from '../engine/stage';
import { ease, tween } from '../engine/tween';
import { CHARACTERS, GIFT_MARK } from '../game/characters';
import { era, statusOf, waitingOn } from '../game/game';
import { ERA2, INTRO, JUMP2, OUTCOMES, councilFor, finalFor, type Beat as StoryBeat, type OptionDef } from '../game/story';
import type { CharId, GameState, Notice, Player, Speaker } from '../game/types';
import { NPCS, hotspotAction, npcEntry, sayLines, variantOf, visibleOpts, type Hotspot, type NpcId } from '../game/world';
import { visibleChat, type ChatMsg, type Room } from '../net/room';
import { preloadAll } from '../world/assets';
import { AREA_ROOM, CHAR_WALKER, ROOM_AREA, VISITORS, crewNow, spotsIn } from '../world/cast';
import { CouncilShot } from '../world/councilShot';
import { AREAS, ShipScene, type Actor, type Target } from '../world/ship';
import { Token, canvasCopy, el, sleep, waitInput } from './dom';
import type { Hud, Line } from './hud';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyScene = Scene & { p?: any };
type SceneId = 'galaxy' | 'exterior' | 'arrival' | 'city' | 'frontier';

/** Art pixels (480x270) → overlay units (640x360). */
const U = 4 / 3;

const ITEM_NAMES: Record<string, string> = {
  biscuit: 'Kettle\'s biscuit', spark: 'Zib\'s spark', pearl: 'Planet pearl', vent_key: 'Vent key', comb: 'Silver comb', feather: 'Fluffy feather',
};

/** The story's beats, shown in the ship's own painted scenes. */
function sceneOf(b: StoryBeat): { scene: SceneId; mode?: string } {
  const act = b.act?.split(':')[1];
  const [base, sub] = b.scene.split(':');
  if (base === 'galaxy') return { scene: 'galaxy' };
  if (base === 'ship') return { scene: 'exterior' };
  if (base === 'europa') return { scene: 'arrival', mode: act === 'welcome' ? 'accept' : act === 'drift' ? 'reject' : act === 'arrive' ? 'approach' : undefined };
  if (base === 'cityA') return { scene: 'city', mode: act ?? (sub === 'occupied' ? 'occupied' : undefined) };
  if (base === 'future') return { scene: 'city', mode: 'flourish' };
  if (base === 'raceB') {
    if (sub === 'alliance') return { scene: 'frontier', mode: act === 'bases' ? 'expand' : 'cooperate' };
    if (sub === 'dominion') return { scene: 'frontier', mode: act === 'coalition' ? 'uprising' : 'divided' };
    return { scene: 'frontier', mode: act ?? 'race' };
  }
  return { scene: 'galaxy' };
}

/** Where each of the four futures ends, on screen. */
const END_SCENE: Record<string, [SceneId, string]> = {
  justice: ['city', 'punish'], peace: ['city', 'peace'], rising: ['city', 'rebellion'], 'A2:crushed': ['city', 'occupied'],
  contained: ['frontier', 'unite'], empire: ['frontier', 'expand'], treaty: ['frontier', 'negotiate'], 'B2:crushed': ['frontier', 'destroy'],
};

/**
 * One player's view of the shared story, aboard the walkable Elysium. The
 * Room supplies authoritative state; when the phase changes, the running
 * presentation is cancelled and the next one starts. Nothing runs on a
 * clock: every step waits for the players present.
 *
 *   intro     2240: the visitors arrive.
 *   explore   walk the ship, talk to the crew, earn Power Points, take your seat.
 *   council   the chamber in session: pick an option, commit Power Points.
 *   verdict   the votes, the tally, what it did; then time jumps.
 *   final     2550: the crisis, and a decision that is yours alone.
 *   ending    the future, your own fate, and everyone's.
 */
export class GameView {
  private scenes = new Map<string, AnyScene>();
  private current = '';
  private tok = new Token();
  private phaseKey = '';
  private ship: ShipScene;
  private shot = new CouncilShot();
  private layer = el('div', 'vp-layer');
  private tags = el('div', 'name-tags');
  private prompt = el('div', 'prompt hidden');
  private objective = el('div', 'objective no-advance hidden');
  private ppBar = el('div', 'inf-bar no-advance hidden');
  private chatLog = el('div', 'chat-log');
  private toasts = el('div', 'toasts');
  private chatIn = el('input', 'chat-in hidden no-advance') as HTMLInputElement;
  private chatTo: string | null = null;
  private journalEl: HTMLElement | null = null;
  private busy = false;
  private goal = '';
  private offs: (() => void)[] = [];
  private timers: number[] = [];
  private lastPos = '';
  private lastPosAt = 0;
  private lastRoom = '';
  private chatSeen = -1;
  private noticeSeq = 0;
  private baseline = false;
  private saveSeq: () => void;
  private pending = new Map<string, (n: Notice | null) => void>();
  private reveals: Notice[] = [];
  private revealing = false;
  private placed = false;
  private councilRefresh: (() => void) | null = null;
  private unkey: () => void;
  private onPtr: (e: PointerEvent) => void;

  constructor(private stage: Stage, private hud: Hud, private room: Room, private onExit: () => void) {
    const c = room.myChar!;
    this.ship = new ShipScene({ key: 'me', who: CHAR_WALKER[c], name: room.name, color: CHARACTERS[c].color });
    this.ship.locked = true;
    this.ship.onTarget = (t) => this.showPrompt(t);
    this.ship.onUse = (t) => void this.use(t);
    this.ship.onArea = (a) => this.enteredArea(a);
    this.ship.spotsOf = (a) => (this.s && this.meP ? spotsIn(this.s, this.meP, a) : []);
    this.ship.doorGuard = (d) => (d.to === 'quarters' && !this.meP?.flags.includes('crawl') ? 'The crew quarters are sealed. Somebody welded the door shut from the inside. There must be another way in.' : null);
    this.ship.onRefused = (why) => { this.toastHtml(`<b>LOCKED.</b> ${escapeHtml(why)}`); audio.sfx('glitch'); };
    this.shot.me = room.id;
    this.stage.overlay.replaceChildren(this.layer, this.tags, this.prompt, this.objective, this.ppBar, this.chatLog, this.toasts, this.chatIn);
    this.hud.menuBtn.onclick = () => this.exit(false);
    this.hud.onSpeak = (line, talking) => this.speak(line, talking);
    this.chatIn.maxLength = 200;
    this.chatIn.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') { const v = this.chatIn.value.trim(); if (v) this.room.say(v, this.chatTo); this.closeChat(); }
      if (e.key === 'Escape') this.closeChat();
    });
    const key = (e: KeyboardEvent) => this.key(e);
    window.addEventListener('keydown', key);
    this.unkey = () => window.removeEventListener('keydown', key);
    this.onPtr = (e: PointerEvent) => {
      if (this.current !== 'ship' || this.busy) return;
      if ((e.target as HTMLElement).closest('.no-advance, button, input')) return;
      const r = this.stage.overlay.getBoundingClientRect();
      this.ship.click(((e.clientX - r.left) / r.width) * 480, ((e.clientY - r.top) / r.height) * 270);
    };
    this.stage.overlay.addEventListener('pointerdown', this.onPtr);
    // Notices already shown survive reloads and new tabs, so nothing replays on rejoin.
    const nkey = `elysium.nseq.${room.code}.${room.id}`;
    let stored = NaN;
    try { stored = Number(localStorage.getItem(nkey) ?? NaN); } catch { /* */ }
    const s0 = room.state;
    const fresh = !s0 || s0.phase.kind === 'intro' || (s0.phase.kind === 'explore' && s0.phase.era === 1);
    this.noticeSeq = Number.isFinite(stored) ? stored : 0;
    this.baseline = !Number.isFinite(stored) && !fresh;
    this.saveSeq = () => { try { localStorage.setItem(nkey, String(this.noticeSeq)); } catch { /* */ } };
    this.offs.push(this.room.on(() => this.sync()));
    this.timers.push(window.setInterval(() => this.tick(), 100));
    const loop = () => { if (this.timers.length) { this.placeTags(); requestAnimationFrame(loop); } };
    requestAnimationFrame(loop);
    void preloadAll();
    this.sync();
    // for automated play-tests (scripts/*.cjs)
    const v = this as unknown as { busy: boolean; current: string };
    (window as unknown as { elysiumView: unknown }).elysiumView = { ship: this.ship, room: this.room, get busy() { return v.busy; }, get current() { return v.current; } };
  }

  private get s(): GameState | null { return this.room.state; }
  private get meP(): Player | undefined { return this.s?.players.find((p) => p.id === this.room.id); }
  private get me(): CharId { return this.room.myChar!; }
  private get online() { return this.room.transport.label !== 'offline'; }

  private exit(forget: boolean) {
    this.tok.kill();
    this.offs.forEach((f) => f());
    this.unkey();
    this.timers.forEach(clearInterval);
    this.timers = [];
    this.stage.overlay.removeEventListener('pointerdown', this.onPtr);
    this.ship.locked = true;
    this.room.leave(forget);
    this.hud.onSpeak = null;
    this.hud.clearConsole();
    this.hud.setKnob(null);
    this.stage.overlay.replaceChildren();
    this.stage.tint = null;
    this.onExit();
  }

  // ---- scenes ---------------------------------------------------------------

  private scene(id: string): AnyScene {
    let sc = this.scenes.get(id);
    if (!sc) {
      sc = (id === 'galaxy' ? galaxyHD()
        : id === 'exterior' ? exteriorHD()
        : id === 'arrival' ? arrivalHD()
        : id === 'city' ? cityHD()
        : id === 'frontier' ? frontierHD()
        : new CouncilShot(true)) as AnyScene;
      this.scenes.set(id, sc);
    }
    return sc;
  }

  /** Set a scene's mode (restarting its event clock only when the mode changes). */
  private mode(id: SceneId, mode: string | undefined) {
    const sc = this.scene(id);
    if (!mode || !sc.p || sc.p.mode === mode) return;
    sc.p.mode = mode;
    sc.p.eventAt = this.stage.time;
    const fx: Record<string, () => void> = {
      accept: () => audio.sfx('dock'),
      reject: () => { audio.sfx('alarm'); this.stage.glitch = 0.4; },
      overflow: () => audio.sfx('chord'),
      protest: () => audio.sfx('radio'),
      equal: () => audio.sfx('chord'),
      control: () => audio.sfx('powerdown'),
      rebellion: () => { audio.sfx('alarm'); setTimeout(() => { audio.sfx('boom'); this.stage.shake = 1; }, 1600); },
      occupied: () => audio.sfx('powerdown'),
      attack: () => setTimeout(() => { audio.sfx('boom'); this.stage.flash = 0.8; this.stage.shake = 1.4; }, 800),
      punish: () => audio.sfx('alarm'),
      peace: () => audio.sfx('chord'),
      cooperate: () => audio.sfx('dock'),
      compete: () => audio.sfx('laser'),
      war: () => audio.sfx('laser'),
      uprising: () => { audio.sfx('alarm'); this.stage.glitch = 0.3; },
      unite: () => audio.sfx('chord'),
      expand: () => audio.sfx('powerdown'),
      negotiate: () => audio.sfx('dock'),
      destroy: () => setTimeout(() => { audio.sfx('boom'); this.stage.flash = 0.8; this.stage.shake = 1.4; }, 900),
    };
    fx[mode]?.();
  }

  private async show(id: string, trans: Transition = 'dissolve') {
    if (this.current === id) return;
    const sc = id === 'shot' ? this.shot : this.scene(id);
    this.current = id;
    this.closeChat();
    this.ship.locked = true;
    this.objective.classList.add('hidden');
    this.prompt.classList.add('hidden');
    this.tags.replaceChildren();
    await this.stage.show(sc, trans, trans === 'black' ? 1.0 : 0.6);
  }

  /** Play the story's beats in the painted scenes, one caption at a time. */
  private async beats(list: StoryBeat[], tok: Token, first: Transition = 'black') {
    for (const [i, b] of list.entries()) {
      if (tok.dead) return;
      const { scene, mode } = sceneOf(b);
      this.mode(scene, mode);
      if (this.current !== scene) await this.show(scene, i === 0 ? first : 'dissolve');
      await this.hud.caption(b.text, tok);
    }
  }

  /** Back aboard: walk again. */
  private async toShip(trans: Transition = 'black') {
    this.layer.replaceChildren();
    this.hud.clearConsole();
    this.stage.tint = null;
    if (this.current !== 'ship') { this.current = 'ship'; await this.stage.show(this.ship, trans, trans === 'black' ? 0.9 : 0.6); }
    this.busy = false;
    this.ship.locked = this.seated;
    this.objective.classList.remove('hidden');
    this.refreshObjective();
    this.updateKnob();
    audio.setMood(this.shipMood());
    this.showPrompt(this.ship.target);
    void this.runReveals();
  }

  private shipMood(): Mood {
    const v = this.s ? variantOf(this.s) : 'e1';
    return v === 'B' ? 'tension' : v === 'A' ? 'council' : 'bridge';
  }

  /** Dialogue in the close-up: the speaker steps forward (visual-novel style). */
  private speak(line: Line | null, talking: boolean) {
    if (this.current !== 'closeup') return;
    const c = this.scene('closeup');
    if (!line) { c.p.focus = null; return; }
    const prev = c.p.focus;
    const since = prev && prev.who === line.who ? prev.since : this.stage.time;
    c.p.focus = { who: line.who, mood: moodOf(line.who, line.text), talking, since };
  }

  // ---- state ----------------------------------------------------------------

  private get seated() { return !!this.s && this.s.phase.kind === 'explore' && this.s.ready.includes(this.room.id); }

  private sync() {
    const s = this.s;
    if (!s) return;
    this.syncCast(s);
    this.ship.mood = variantOf(s) === 'B' && s.phase.kind === 'explore' ? 'alert' : 'calm';
    this.refreshObjective();
    this.renderPP();
    this.handleChat();
    this.handleNotices();
    if (this.journalEl) this.renderJournal();
    const key = s.phase.kind + ('era' in s.phase ? s.phase.era : '');
    if (key !== this.phaseKey) {
      this.phaseKey = key;
      this.tok.kill();
      this.tok = new Token();
      this.layer.replaceChildren();
      this.hud.clearConsole();
      this.closeChat();
      this.hud.setKnob(null);
      this.closeJournal();
      this.councilRefresh = null;
      for (const r of this.pending.values()) r(null);
      this.pending.clear();
      void this.present(s, this.tok).catch((e) => console.error(e));
    } else {
      if (s.phase.kind === 'explore' && this.current === 'ship' && !this.busy) this.updateKnob();
      this.councilRefresh?.();
    }
  }

  /** The crew: who is aboard this era and where they wander. */
  private syncCast(s: GameState) {
    const crew = crewNow(s);
    const old = this.ship.actors.filter((a) => !a.peer);
    const next: Actor[] = [];
    const add = (key: string, who: Actor['who'], name: string, color: string, area: string, range: [number, number], speed?: number) => {
      let a = old.find((x) => x.key === key);
      if (!a) a = { key, who, area, x: (range[0] + range[1]) / 2, y: 214 + (key.length % 4) * 6, face: 'd', moving: false, name, color, seed: key.length * 7 + key.charCodeAt(0) };
      if (a.area !== area) { a.area = area; a.x = (range[0] + range[1]) / 2; a.goal = null; }
      a.range = range; a.speed = speed ?? 34;
      next.push(a);
    };
    for (const c of crew) add(c.key, c.who, c.name, '#caa9f3', c.area, c.range, c.speed);
    if (variantOf(s) === 'A') for (const v of VISITORS) add(v.key, v.who, v.key === 'oru' ? 'Oru' : 'Nim', '#a8f0a0', v.area, v.range);
    this.ship.actors = [...next, ...this.ship.actors.filter((a) => a.peer)];
  }

  /** Several times a second: tell everyone where you are; place the other delegates. */
  private tick() {
    const s = this.s;
    if (!s) return;
    const me = this.ship.me;
    const key = `${me.area}|${Math.round(me.x)}|${Math.round(me.y)}|${me.face}|${me.moving}`;
    const now = Date.now();
    if (this.current === 'ship' && this.online && (key !== this.lastPos || now - this.lastPosAt > 1500)) {
      this.room.move({ room: AREA_ROOM[me.area] ?? 'hall', area: me.area, x: Math.round(me.x), y: Math.round(me.y), face: me.face, moving: me.moving });
      this.lastPos = key; this.lastPosAt = now;
    }
    const peers: Actor[] = [];
    for (const p of s.players) {
      if (p.id === this.room.id) continue;
      const pos = this.room.positions.get(p.id);
      if (!pos || now - pos.at > 15_000) continue;
      const area = pos.area || ROOM_AREA[pos.room];
      if (!area) continue;
      const old = this.ship.actors.find((a) => a.peer && a.key === p.id);
      const a: Actor = old ?? { key: p.id, who: CHAR_WALKER[p.char], area, x: pos.x, y: pos.y, face: pos.face, moving: pos.moving, name: p.name, color: CHARACTERS[p.char].color, peer: true, seed: p.id.length };
      if (a.area !== area) { a.area = area; a.x = pos.x; a.y = pos.y; }
      a.x += (pos.x - a.x) * 0.5; a.y += (pos.y - a.y) * 0.5;
      a.face = pos.face; a.moving = pos.moving;
      peers.push(a);
    }
    this.ship.actors = [...this.ship.actors.filter((a) => !a.peer), ...peers];
  }

  private placeTags() {
    if (this.current !== 'ship') { if (this.tags.childElementCount) this.tags.replaceChildren(); return; }
    const tg = this.ship.target;
    const want = this.ship.actors.filter((a) => a.area === this.ship.area && (a.peer || (tg?.kind === 'actor' && tg.actor === a)));
    while (this.tags.childElementCount < want.length) this.tags.appendChild(el('div', 'name-tag'));
    while (this.tags.childElementCount > want.length) this.tags.lastChild!.remove();
    want.forEach((a, i) => {
      const t = this.tags.children[i] as HTMLElement;
      const [x, y] = this.ship.screenOf(a);
      if (t.textContent !== a.name) t.textContent = a.name;
      t.style.setProperty('--fc', a.color);
      t.classList.toggle('peer', !!a.peer);
      t.style.left = `calc(var(--u) * ${x * U})`;
      t.style.top = `calc(var(--u) * ${(y - (a.who === 'oru' || a.who === 'shroom' ? 12 : a.who === 'zib' || a.who === 'pip' ? -14 : 2)) * U})`;
    });
    if (tg && !this.busy) this.prompt.style.left = `calc(var(--u) * ${(tg.x - this.ship.cam) * U})`;
  }

  private showPrompt(t: Target | null) {
    if (!t || this.busy || this.current !== 'ship' || this.seated) { this.prompt.classList.add('hidden'); return; }
    this.prompt.innerHTML = `<b>E</b> ${t.verb} <span>${escapeHtml(t.label)}</span>`;
    this.prompt.classList.remove('hidden');
  }

  private enteredArea(a: string) {
    const room = AREA_ROOM[a];
    if (room && room !== this.lastRoom && this.s?.phase.kind === 'explore') { this.lastRoom = room; this.room.send({ type: 'room', room }); }
    if (this.current !== 'ship') return;
    const d = AREAS[a];
    this.toastHtml(`<b>${d.name}</b> <span class="dim">${d.deck}</span>`, 'place');
    this.refreshObjective();
    this.updateKnob();
  }

  private year() {
    const k = this.s?.phase.kind;
    return k === 'final' || k === 'ending' ? 2550 : this.s && era(this.s) === 2 ? 2250 : 2240;
  }

  private refreshObjective() {
    const s = this.s;
    let extra = '';
    if (s?.phase.kind === 'explore' && this.seated) {
      const w = waitingOn(s).filter((p) => p.id !== this.room.id);
      extra = `<div class="obj-wait">You've taken your seat. ${w.length ? `Waiting for ${w.map((p) => escapeHtml(p.name)).join(', ')}.` : 'The session is opening.'}</div>`;
    }
    const a = AREAS[this.ship.area];
    this.objective.innerHTML = `<div class="obj-where">${a.name.toUpperCase()} · ${a.deck} · ${this.year()}</div><div class="obj-goal">${this.goal}</div>${extra}<div class="obj-keys">WASD / click to walk · E use · T speak · Tab notes</div>`;
  }

  /** The pill button aboard: get to the council in one click, then sit. */
  private updateKnob() {
    const s = this.s;
    if (this.current !== 'ship' || this.busy || !s || s.phase.kind !== 'explore') return;
    if (this.seated) {
      this.ship.locked = true;
      this.prompt.classList.add('hidden');
      this.hud.setKnob('LEAVE SEAT');
      this.hud.onKnob = () => { this.room.send({ type: 'ready', on: false }); this.ship.locked = false; };
      return;
    }
    this.ship.locked = this.busy || !this.chatIn.classList.contains('hidden');
    if (this.ship.area !== 'council') {
      this.hud.setKnob('GO TO THE COUNCIL');
      this.hud.onKnob = () => { this.ship.place('council', 360, 'u'); this.ship.me.y = 214; };
    } else {
      this.hud.setKnob('TAKE YOUR SEAT', true);
      this.hud.onKnob = () => this.takeSeat();
    }
  }

  private takeSeat() {
    const s = this.s;
    if (!s || s.phase.kind !== 'explore' || this.seated) return;
    if (this.ship.area !== 'council') this.ship.place('council', 360, 'u');
    this.ship.me.x = 360; this.ship.me.face = 'u';
    this.room.send({ type: 'ready', on: true });
    audio.sfx('confirm');
    this.ship.locked = true;
  }

  private toastHtml(html: string, cls = '') {
    const t = el('div', `toast ${cls}`, html);
    this.toasts.appendChild(t);
    setTimeout(() => t.classList.add('out'), cls === 'place' ? 1600 : 6000);
    setTimeout(() => t.remove(), cls === 'place' ? 2200 : 6800);
    while (this.toasts.childElementCount > 4) this.toasts.firstChild!.remove();
  }

  /** Power Points: a chip per delegate at the top left. */
  private renderPP() {
    const s = this.s;
    const k = s?.phase.kind;
    if (!s || k === 'lobby' || k === 'intro' || k === 'ending') { this.ppBar.classList.add('hidden'); return; }
    this.ppBar.classList.remove('hidden');
    this.ppBar.innerHTML = `<span class="inf-h">POWER</span>${s.players.map((p) => `<span class="inf-chip${p.id === this.room.id ? ' me' : ''}${s.absent.includes(p.id) ? ' away' : ''}" style="--fc:${CHARACTERS[p.char].color}" title="${escapeHtml(p.name)} · ${statusOf(s, p.id)}">${CHARACTERS[p.char].name}<b>${p.pp}</b></span>`).join('')}`;
  }

  // ---- notices, chat ---------------------------------------------------------

  private handleNotices() {
    const priv = this.room.priv;
    if (!priv) return;
    const list = priv.notices;
    if (this.baseline) {
      this.baseline = false;
      this.noticeSeq = Math.max(this.noticeSeq, 0, ...list.map((n) => n.seq));
      this.saveSeq();
      return;
    }
    const fresh = list.filter((n) => n.seq > this.noticeSeq);
    if (!fresh.length) return;
    this.noticeSeq = Math.max(...fresh.map((n) => n.seq));
    this.saveSeq();
    for (const n of fresh) {
      if (n.act && this.pending.has(n.act)) { const r = this.pending.get(n.act)!; this.pending.delete(n.act); r(n); continue; }
      if (n.act === 'gift-reveal') { this.reveals.push(n); void this.runReveals(); continue; }
      this.notice(n);
    }
  }

  private notice(n: Notice) {
    const pp = n.pp ? `<b class="${n.pp > 0 ? 'hl' : 'red'}">${n.pp > 0 ? '+' : ''}${n.pp} PP</b> ` : '';
    this.toastHtml(`${pp}<b>${escapeHtml(n.text)}</b>${n.lines?.length ? ` <span class="dim">${escapeHtml(n.lines.join(' '))}</span>` : ''}`, n.kind === 'penalty' ? 'bad' : '');
    audio.sfx(n.kind === 'penalty' ? 'glitch' : n.kind === 'alliance' ? 'radio' : n.kind === 'reward' || n.kind === 'ability' ? 'reveal' : 'blip');
    if (n.kind === 'penalty' && (n.pp ?? 0) < 0) this.stage.shake = 0.6;
  }

  /** The hidden gift wakes, the first time you walk the ship. */
  private async runReveals() {
    if (this.revealing || this.current !== 'ship' || !this.reveals.length) return;
    this.revealing = true;
    while (this.reveals.length) {
      const n = this.reveals.shift()!;
      const d = CHARACTERS[this.me];
      const card = el('div', 'panel gift-reveal no-advance');
      card.style.setProperty('--fc', d.color);
      card.append(el('div', 'banner', 'A HIDDEN GIFT AWAKENS'), canvasCopy(portraitOf(this.me, {}, 96), 'card-portrait'), el('div', 'end-title', `${GIFT_MARK[this.me]} ${escapeHtml(n.text)}`), el('div', 'end-epigraph', escapeHtml(n.lines?.join(' ') ?? '')),
        el('div', 'dim small', `Only you know this. Look for ${GIFT_MARK[this.me]} options. (click to continue)`));
      this.stage.overlay.appendChild(card);
      audio.sfx('chord');
      this.stage.flash = 0.5;
      await sleep(400);
      await new Promise<void>((r) => card.addEventListener('click', () => r(), { once: true }));
      card.remove();
    }
    this.revealing = false;
  }

  private handleChat() {
    const list = visibleChat(this.room);
    const top = list.reduce((m, c) => Math.max(m, c.seq), 0);
    if (this.chatSeen < 0) { for (const c of list.slice(-4)) this.heard(c, false); this.chatSeen = top; return; }
    for (const c of list) if (c.seq > this.chatSeen) this.heard(c, true);
    this.chatSeen = Math.max(this.chatSeen, top);
  }

  private heard(c: ChatMsg, live: boolean) {
    const fc = c.char ? CHARACTERS[c.char].color : '#caa9f3';
    const toName = c.to ? this.s?.players.find((p) => p.id === c.to)?.name : null;
    const line = el('div', `chat-line${c.to ? ' whisper' : ''}${c.from ? '' : ' ai'}`);
    line.innerHTML = `<b style="color:${fc}">${escapeHtml(c.name)}</b>${c.to && c.from ? ` <span class="dim">→ ${escapeHtml(c.to === this.room.id ? 'you' : toName ?? '?')} (whisper)</span>` : ''} ${escapeHtml(c.text)}`;
    this.chatLog.appendChild(line);
    while (this.chatLog.childElementCount > 6) this.chatLog.firstChild!.remove();
    setTimeout(() => line.classList.add('old'), 16000);
    if (!live) return;
    const who = c.from === this.room.id ? this.ship.me : this.ship.actors.find((a) => a.peer && a.key === c.from);
    if (who && !c.to) who.bubble = { text: c.text, until: performance.now() + 5000 };
    if (c.from !== this.room.id) audio.sfx('blip', 1.3);
  }

  // ---- keys, chat, notes ----------------------------------------------------

  private key(e: KeyboardEvent) {
    if (e.target instanceof HTMLInputElement) return;
    if (e.code === 'Tab') { e.preventDefault(); this.toggleJournal(); }
    if (e.code === 'KeyT' && this.canChat()) { e.preventDefault(); this.openChat(null); }
    if (e.code === 'Escape') { this.closeJournal(); this.closeChat(); }
  }

  /** Talking is allowed aboard, at the council and at the last decision. */
  private canChat() {
    const k = this.s?.phase.kind;
    if (k !== 'explore' && k !== 'council' && k !== 'final') return false;
    if (this.hud.console.querySelector('.choices')) return false;
    return (this.current === 'ship' && !this.busy) || k !== 'explore';
  }

  private openChat(to: string | null) {
    this.chatTo = to;
    const name = to ? this.s?.players.find((p) => p.id === to)?.name ?? '' : '';
    this.chatIn.placeholder = to ? `Whisper to ${name}… (Enter to send)` : 'Say it out loud, to everyone aboard… (Enter to send)';
    this.chatIn.classList.remove('hidden');
    this.chatIn.value = '';
    this.ship.locked = true;
    this.chatIn.focus();
  }
  private closeChat() {
    if (this.chatIn.classList.contains('hidden')) return;
    this.chatIn.classList.add('hidden');
    this.chatIn.blur();
    if (!this.busy && this.current === 'ship') this.ship.locked = this.seated;
  }

  private toggleJournal() {
    if (this.journalEl) { this.closeJournal(); return; }
    this.journalEl = el('div', 'panel journal no-advance');
    this.stage.overlay.appendChild(this.journalEl);
    this.renderJournal();
    audio.sfx('select');
  }
  private closeJournal() { this.journalEl?.remove(); this.journalEl = null; }

  private renderJournal() {
    const s = this.s, p = this.meP, priv = this.room.priv, j = this.journalEl;
    if (!s || !p || !j) return;
    const d = CHARACTERS[this.me];
    const awake = s.phase.kind !== 'intro';
    j.style.setProperty('--fc', d.color);
    j.innerHTML = `
      <div class="banner">YOUR NOTES · ${escapeHtml(p.name)} · ${d.name} <span class="dim small">Tab / Esc to close</span></div>
      <div class="j-cols">
        <div>
          <div class="j-h">YOUR GIFT</div>
          ${awake ? `<div class="j-goal"><b>${GIFT_MARK[this.me]} ${d.gift.name}.</b> ${escapeHtml(d.gift.text)}</div><div class="j-steal"></div>` : '<div class="dim">Still asleep. It wakes when you first walk the ship.</div>'}
          <div class="j-h">POCKETS</div>
          <div class="j-t">${p.items.map((i) => escapeHtml(ITEM_NAMES[i] ?? i)).join(' · ') || '<span class="dim">Empty.</span>'}</div>
          <div class="j-h">WHAT YOU'VE FOUND</div>
          ${p.journal.slice(-6).map((x) => `<div class="j-t">${escapeHtml(x)}</div>`).join('') || '<div class="dim">Nothing yet. Talk to the crew; look closely at things.</div>'}
        </div>
        <div>
          <div class="j-h">THE DELEGATES</div>
          <div class="j-dels"></div>
          ${s.players.length > 1 ? '<div class="dim small">Alliances are secret. Forming one earns +1 (once per era); voting together and winning earns more. Every vote is still your own.</div>' : ''}
          <div class="j-h">SHIP FEED</div>
          ${s.feed.slice(-5).reverse().map((f) => `<div class="j-t" style="color:${f.char ? CHARACTERS[f.char].color : 'inherit'}">${escapeHtml(f.text)}</div>`).join('') || '<div class="dim">Quiet aboard the Elysium.</div>'}
        </div>
      </div>`;
    const dels = j.querySelector('.j-dels')!;
    for (const o of s.players) {
      const row = el('div', 'j-rel');
      row.style.setProperty('--fc', CHARACTERS[o.char].color);
      const on = !this.online || o.id === this.room.id || this.room.online(o.id);
      row.append(el('span', 'j-f', `${escapeHtml(o.name)}${o.id === this.room.id ? ' (you)' : ''}`), el('span', 'j-who', `${CHARACTERS[o.char].name} · ${on ? statusOf(s, o.id) : 'OFFLINE'}`), el('b', '', `${o.pp} PP`));
      if (o.id !== this.room.id && s.phase.kind !== 'ending') {
        const btn = (label: string, op: 'offer' | 'accept' | 'decline' | 'break') => { const b = el('button', 'mini', label); b.onclick = () => { this.room.send({ type: 'ally', op, with: o.id }); audio.sfx('radio'); }; return b; };
        const box = el('span', '');
        if (priv?.allies.includes(o.id)) box.append(el('span', 'j-pact', 'ALLY'), btn('BREAK', 'break'));
        else if (priv?.offersIn.includes(o.id)) box.append(btn('ACCEPT', 'accept'), btn('DECLINE', 'decline'));
        else if (priv?.offersOut.includes(o.id)) box.append(el('span', 'dim small', 'offer sent…'));
        else box.append(btn('ALLY?', 'offer'));
        if (!o.id.startsWith('bot-')) {
          const wh = el('button', 'mini', 'WHISPER');
          wh.onclick = () => { this.closeJournal(); this.openChat(o.id); };
          box.append(wh);
        }
        row.append(box);
      } else row.append(el('span', ''));
      dels.appendChild(row);
    }
    // Nix: pick a pocket.
    const steal = j.querySelector('.j-steal');
    if (steal && this.me === 'nix' && s.phase.kind === 'explore') {
      if (p.stoleEra === era(s)) steal.append(el('div', 'dim small', 'Your fingers are still shaking from last time. Once per era.'));
      else {
        const near = this.nearby();
        steal.append(el('div', 'dim small', near.length ? 'Close enough to rob (1 in 3 chance they catch you):' : 'Nobody is close enough to rob. Find someone in the same room.'));
        for (const t of near) {
          const b = el('button', 'mini', `✂ ${escapeHtml(t.name)}`);
          b.onclick = () => { this.room.send({ type: 'steal', target: t.id }); audio.sfx('whoosh'); this.closeJournal(); };
          steal.append(b);
        }
      }
    }
  }

  /** Other delegates in my room right now (for Nix). */
  private nearby() {
    const s = this.s;
    if (!s) return [];
    const room = AREA_ROOM[this.ship.area];
    return s.players.filter((p) => p.id !== this.room.id && this.room.positions.get(p.id)?.room === room && Date.now() - (this.room.positions.get(p.id)?.at ?? 0) < 30_000);
  }

  // ---- interacting aboard ---------------------------------------------------

  private async modal(fn: (tok: Token) => Promise<void>) {
    if (this.busy) return;
    this.busy = true;
    this.ship.locked = true;
    this.prompt.classList.add('hidden');
    this.hud.setKnob(null);
    const tok = this.tok;
    try { await fn(tok); } finally {
      for (const a of this.ship.actors) a.hold = false;
      if (this.current === 'ship' && tok === this.tok) {
        this.hud.clearConsole();
        this.busy = false;
        this.ship.locked = this.seated || !this.chatIn.classList.contains('hidden');
        this.showPrompt(this.ship.target);
        this.updateKnob();
        void this.runReveals();
      }
    }
  }

  private use(t: Target) {
    const s = this.s;
    if (!s || this.busy || s.phase.kind !== 'explore') return;
    if (t.kind === 'actor') {
      const a = t.actor;
      if (a.peer) return this.peerMenu(a);
      a.hold = true;
      if (a.key in NPCS) return this.modal((tok) => this.talk(a.key as NpcId, tok));
      const v = VISITORS.find((x) => x.key === a.key);
      if (v) return this.modal(async (tok) => { await this.hud.say({ who: v.key as Speaker, text: v.lines[(this.meP?.done.length ?? 0) % v.lines.length] }, tok); });
      return;
    }
    if (t.kind !== 'spot') return;
    if (t.spot.id === 'seat') return this.takeSeat();
    if (t.spot.id === 'notices') return this.modal(async (tok) => {
      const feed = s.feed.slice(-3).reverse();
      for (const f of feed.length ? feed : [{ text: 'NOTICE: Delegates are reminded that the Council meets when every delegate has taken their seat. No exceptions. No timers. — ELY' }]) await this.hud.caption(f.text, tok);
    });
    const h = (t.spot as { hot?: Hotspot }).hot;
    if (h) return this.modal((tok) => this.trigger(h, tok));
  }

  private async trigger(h: Hotspot, tok: Token) {
    const s = this.s!, p = this.meP!;
    if (h.vent && p.flags.includes('crawl')) { this.ship.place('quarters', 'main'); return; }
    const id = hotspotAction(s, p, h);
    if (id) await this.perform(id, null, tok);
    else for (const l of h.look ?? ['Nothing interesting.']) { await this.hud.caption(l, tok); if (tok.dead) return; }
    if (h.vent && this.meP?.flags.includes('crawl') && !tok.dead) this.ship.place('quarters', 'main');
  }

  /** Send an interaction to the host and show what happened. */
  private async perform(id: string, speaker: Speaker | null, tok: Token) {
    const n = await this.ask(id);
    if (tok.dead) return;
    if (!n) { await this.hud.caption('…the ship seems not to hear you. (Connection slow? Try again.)', tok); return; }
    if (n.kind === 'reject') { await this.hud.caption(n.text, tok); return; }
    if (n.kind === 'ability') { this.stage.flash = 0.4; audio.sfx('chord'); }
    if ((n.pp ?? 0) !== 0 || n.kind === 'ability') this.notice({ ...n, lines: [] });
    for (const l of n.lines ?? []) {
      if (speaker) await this.hud.say({ who: speaker, text: l.replace(/^["“]|["”]$/g, '') }, tok);
      else await this.hud.caption(l, tok);
      if (tok.dead) return;
    }
  }

  private ask(id: string): Promise<Notice | null> {
    return new Promise((resolve) => {
      const t = setTimeout(() => { if (this.pending.get(id) === done) { this.pending.delete(id); resolve(null); } }, 6000);
      const done = (n: Notice | null) => { clearTimeout(t); resolve(n); };
      this.pending.set(id, done);
      this.room.send({ type: 'interact', id });
    });
  }

  /** Dialogue with one of the crew: the tree lives in world.ts, effects go through the host. */
  private async talk(npc: NpcId, tok: Token) {
    const def = NPCS[npc];
    let node = npcEntry(this.s!, this.meP!, npc);
    let first = true;
    for (let guard = 0; guard < 30 && !tok.dead; guard++) {
      const s = this.s!, p = this.meP!;
      const n = def.nodes[node];
      if (!n) return;
      const lines = sayLines(s, p, n, CHARACTERS[p.char].name);
      const opts = visibleOpts(s, p, n);
      const shown = first ? lines : lines.slice(-1);
      for (const l of shown.slice(0, -1)) { await this.hud.say({ who: def.speaker, text: l }, tok); if (tok.dead) return; }
      first = false;
      const last = shown[shown.length - 1] ?? '…';
      const pick = await this.hud.choose(`${def.name}: ${last}`, opts.map((o, i) => ({ id: String(i), label: o.label })), tok);
      if (pick === null || tok.dead) return;
      const o = opts[Number(pick)];
      if (!o.act && !o.go && !o.reply) return; // goodbye
      for (const r of o.reply ?? []) { await this.hud.say({ who: def.speaker, text: r }, tok); if (tok.dead) return; }
      if (o.act) { await this.perform(o.act, def.speaker, tok); await sleep(150); }
      const next = o.go ?? (o.act ? npcEntry(this.s!, this.meP!, npc) : node);
      first = next !== node;
      node = next;
    }
  }

  /** Another delegate: whisper, an alliance, or (Nix) their pocket. */
  private peerMenu(a: Actor) {
    return this.modal(async (tok) => {
      const s = this.s!, priv = this.room.priv, p = this.meP!;
      const o = s.players.find((x) => x.id === a.key);
      if (!o) return;
      const opts = [
        ...(o.id.startsWith('bot-') ? [] : [{ id: 'whisper', label: `Whisper to ${o.name}.` }]),
        ...(priv?.offersIn.includes(o.id) ? [{ id: 'accept', label: 'Accept their secret alliance.' }] : priv?.allies.includes(o.id) || priv?.offersOut.includes(o.id) ? [] : [{ id: 'offer', label: 'Propose a secret alliance.' }]),
        ...(this.me === 'nix' && p.stoleEra !== era(s) ? [{ id: 'steal', label: '✂ Pick their pocket.' }] : []),
        { id: 'bye', label: 'Never mind.' },
      ];
      const pick = await this.hud.choose(`${o.name} · ${CHARACTERS[o.char].name}`, opts, tok);
      if (pick === 'whisper') { this.hud.clearConsole(); this.openChat(o.id); return; }
      if (pick === 'offer' || pick === 'accept') { this.room.send({ type: 'ally', op: pick, with: o.id }); audio.sfx('radio'); await this.hud.caption(pick === 'offer' ? `You offer ${o.name} a secret alliance. Nobody else will know.` : `You and ${o.name} are allies now. Secretly.`, tok); }
      if (pick === 'steal') { this.room.send({ type: 'steal', target: o.id }); audio.sfx('whoosh'); }
    });
  }

  // ---- the phases -------------------------------------------------------------

  private async present(s: GameState, tok: Token) {
    const ph = s.phase;
    if (ph.kind === 'intro') return this.intro(tok);
    if (ph.kind === 'explore') return this.explore(ph.era, tok);
    if (ph.kind === 'council') return this.council(ph.era, tok);
    if (ph.kind === 'verdict') return this.verdict(ph.era, tok);
    if (ph.kind === 'final') return this.final(tok);
    if (ph.kind === 'ending') return this.ending(tok);
  }

  private async skippable(list: StoryBeat[], tok: Token, first: Transition) {
    let skip = false;
    this.hud.setKnob('SKIP');
    this.hud.onKnob = () => { skip = true; };
    const t2 = new Token();
    const watch = setInterval(() => { if (skip || tok.dead) t2.kill(); }, 100);
    await this.beats(list, t2, first);
    clearInterval(watch);
    this.hud.setKnob(null);
  }

  /** 2240: the visitors arrive. */
  private async intro(tok: Token) {
    this.busy = true;
    audio.setMood('space');
    if (!this.s!.ready.includes(this.room.id)) await this.skippable(INTRO, tok, 'black');
    else await this.show('exterior', 'black');
    if (tok.dead) return;
    this.room.send({ type: 'ready' });
    this.waiting(tok, 'The delegates are waking up.');
  }

  /** "Waiting for …" in the dialogue box until the phase moves on. */
  private waiting(tok: Token, head: string) {
    const draw = () => {
      if (tok.dead) { clearInterval(iv); return; }
      const w = waitingOn(this.s!).filter((p) => p.id !== this.room.id);
      this.hud.note(`${head}<br><span class="dim">${w.length ? `Waiting for ${w.map((p) => escapeHtml(p.name)).join(', ')}.` : 'Everyone is ready.'}</span>`);
    };
    const iv = setInterval(draw, 500);
    draw();
  }

  /** Aboard: walk, talk, earn Power Points, take your seat. */
  private async explore(e: 1 | 2, tok: Token) {
    const s = this.s!;
    const p = this.meP!;
    if (!this.placed || this.ship.area === 'council' && !this.seated) {
      const area = this.placed ? 'concourse' : ROOM_AREA[p.room] ?? 'concourse';
      this.placed = true;
      if (area === 'council') this.ship.place('council', 300 + s.players.indexOf(p) * 30, 'd');
      else this.ship.place(area, area === 'concourse' ? 470 + s.players.indexOf(p) * 22 : 300, 'd');
    }
    this.lastRoom = AREA_ROOM[this.ship.area];
    this.room.send({ type: 'room', room: this.lastRoom as Player['room'] });
    const def = councilFor(s, e);
    this.goal = e === 1
      ? `<b>2240 · ${escapeHtml(def.title)}.</b> ${escapeHtml(def.question)} Explore the ship, help its strange crew and earn Power Points (PP). When you're ready, take your seat in the Council Chamber.`
      : `<b>2250 · ${escapeHtml(def.title)}.</b> ${escapeHtml(def.question)} The ship has changed. So has its crew. Earn what you can, then take your seat.`;
    await this.toShip('black');
    if (tok.dead) return;
    this.title(e === 1 ? '2240 · ABOARD THE ELYSIUM' : `2250 · ${s.branch === 'A' ? 'THE NEW NEIGHBOURS' : 'THE SPACE RACE'}`);
  }

  private async yearJump(from: number, to: number, caption: string, tok: Token) {
    this.layer.replaceChildren();
    this.hud.clearConsole();
    await this.show('galaxy', 'black');
    const year = el('div', 'year-counter', String(from));
    const sub = el('div', 'year-sub', to - from === 10 ? 'TEN YEARS LATER' : 'THREE HUNDRED YEARS LATER');
    this.stage.overlay.append(year, sub);
    audio.sfx('riser');
    const y = { y: from };
    const iv = setInterval(() => { year.textContent = String(Math.floor(y.y)); }, 30);
    await tween(y, { y: to }, to - from > 50 ? 4200 : 2600, ease.inOut);
    clearInterval(iv);
    year.textContent = String(to);
    this.stage.flash = 1;
    audio.sfx('reveal');
    await sleep(1100);
    year.classList.add('out'); sub.classList.add('out');
    setTimeout(() => { year.remove(); sub.remove(); }, 700);
    if (!tok.dead) await this.hud.caption(caption, tok);
  }

  private seatShot() {
    const s = this.s!;
    this.shot.seats = s.players.map((p) => ({ id: p.id, who: CHAR_WALKER[p.char], color: CHARACTERS[p.char].color }));
    this.shot.absent = [...s.absent];
    this.shot.lit = {};
    this.shot.speaker = null;
    this.shot.shot = 'wide';
  }

  /** The council in session: pick an option, commit Power Points, in secret. */
  private async council(e: 1 | 2, tok: Token) {
    const s = this.s!;
    const def = councilFor(s, e);
    this.busy = true;
    this.seatShot();
    this.shot.alert = e === 2 && s.branch === 'B';
    audio.setMood('council');
    await this.show('shot', 'black');
    if (tok.dead) return;
    this.title(`${def.year} · THE COUNCIL IS IN SESSION`);
    let sel: string | null = this.room.priv?.myVote?.option ?? null;
    let leaned = !!sel;
    let pts = Math.max(1, Math.ceil((this.meP?.pp ?? 0) / 2));
    const panel = el('div', 'panel vote-panel no-advance');
    this.layer.replaceChildren(panel);
    const render = () => {
      const s = this.s!, me = this.meP!, priv = this.room.priv;
      if (s.phase.kind !== 'council') return;
      pts = Math.min(pts, me.pp);
      this.shot.absent = [...s.absent];
      for (const id of s.ready) this.shot.lit[id] ??= this.stage.time;
      const voted = priv?.myVote ?? null;
      panel.replaceChildren(el('div', 'banner', `${escapeHtml(def.title)} · ${def.year}`), el('div', 'vq', escapeHtml(def.question)));
      for (const o of def.options) panel.appendChild(this.optButton(o, (voted?.option ?? sel) === o.id, !!voted, this.me === 'vera' ? def.visions[o.id] : undefined, priv?.tally ? priv.tally[o.id] ?? 0 : null, tok, () => {
        sel = o.id; audio.sfx('select');
        if (!leaned) { leaned = true; this.room.send({ type: 'lean', option: o.id }); }
        render();
      }));
      if (voted) {
        const label = def.options.find((o) => o.id === voted.option)?.label ?? voted.option;
        const w = waitingOn(s).filter((p) => p.id !== this.room.id);
        panel.append(el('div', 'vdone', `YOUR VOTE: <b>${escapeHtml(label)}</b> with <b>${voted.points} PP</b>.<br><span class="dim">${w.length ? `Waiting for ${w.map((p) => escapeHtml(p.name)).join(', ')}. Nobody sees a vote until every vote is in. You can still talk (T).` : 'Counting…'}</span>`));
      } else {
        const row = el('div', 'vpts');
        const minus = el('button', 'mini', '−'), plus = el('button', 'mini', '+'), all = el('button', 'mini', 'ALL');
        minus.onclick = () => { pts = Math.max(0, pts - 1); render(); };
        plus.onclick = () => { pts = Math.min(me.pp, pts + 1); render(); };
        all.onclick = () => { pts = me.pp; render(); };
        row.append(el('span', 'j-h', 'COMMIT POWER POINTS'), minus, el('b', 'vpts-val', String(pts)), plus, all, el('span', 'dim small', `of ${me.pp} · committed points are spent`));
        const cast = el('button', 'btn primary', sel ? 'CAST VOTE' : 'CHOOSE AN OPTION');
        cast.disabled = !sel;
        cast.onclick = () => {
          if (!sel) return;
          this.room.send({ type: 'vote', option: sel, points: pts });
          audio.sfx('confirm');
          this.stage.flash = 0.3;
        };
        panel.append(row, cast);
      }
    };
    this.councilRefresh = render;
    render();
    this.hud.note('<b>THE COUNCIL IS IN SESSION.</b> <span class="dim">Argue it out (T), then commit your Power Points. The option with the most points wins; ties go to the most delegates, then to the most points earned, then to the Charter. Votes are final.</span>');
  }

  private optButton(o: OptionDef, on: boolean, locked: boolean, vision: string | undefined, tally: number | null, tok: Token, pick: () => void) {
    const b = el('button', `vopt${on ? ' sel' : ''}`);
    b.disabled = locked && !vision;
    b.append(el('div', 'vopt-label', escapeHtml(o.label)), el('div', 'vopt-blurb', escapeHtml(o.blurb)));
    if (tally !== null) b.append(el('div', 'vopt-tally', `⌘ ${tally} PP so far`));
    if (vision) {
      const vb = el('span', 'vision-btn', '◉ VISION');
      vb.onclick = (ev) => { ev.stopPropagation(); void this.vision(vision, tok); };
      b.append(vb);
    }
    b.onclick = () => { if (!locked) pick(); };
    return b;
  }

  private async vision(text: string, tok: Token) {
    const v = el('div', 'panel vision no-advance', `<div class="j-h">◉ VERA SEES…</div><div class="end-epigraph">${escapeHtml(text)}</div>`);
    this.stage.overlay.appendChild(v);
    this.stage.glitch = 0.6;
    audio.sfx('glitch');
    await waitInput(this.stage.root, 8000, tok);
    v.remove();
  }

  /** Every vote, the tally, what it did; then time moves on. */
  private async verdict(e: 1 | 2, tok: Token) {
    const s = this.s!;
    const rec = s.councils[e - 1];
    if (!rec) return;
    const def = councilFor({ ...s, branch: e === 2 ? s.branch : null } as GameState, e);
    const label = (id: string) => def.options.find((o) => o.id === id)?.label ?? id;
    this.busy = true;
    this.hud.clearConsole();
    this.seatShot();
    this.current = '';
    if (!s.ready.includes(this.room.id)) {
      await this.show('shot', 'black');
      audio.setMood('council');
      this.hud.note('<span class="dim">Every vote is in. ELY reads them out, one at a time.</span>');
      const tags = el('div', 'seat-tags no-advance');
      this.layer.replaceChildren(tags);
      await sleep(900);
      for (const p of s.players) {
        if (tok.dead) return;
        const [hx, hy] = this.shot.headOf(p.id, this.stage.time);
        const v = rec.votes[p.id];
        const tag = el('div', `seat-tag${p.id === this.room.id ? ' me' : ''}${v ? '' : ' jammed'}`);
        tag.style.setProperty('--fc', CHARACTERS[p.char].color);
        tag.style.left = `calc(var(--u) * ${hx * U})`;
        tag.style.top = `calc(var(--u) * ${(hy - 6) * U})`;
        tag.append(el('span', 'rv-name', escapeHtml(p.name)), el('span', 'rv-choice', v ? `${escapeHtml(label(v.option))} · ${v.points} PP` : 'DID NOT VOTE'));
        tags.appendChild(tag);
        this.shot.lit[p.id] = this.stage.time;
        audio.sfx('blip', 0.7 + s.players.indexOf(p) * 0.15);
        await sleep(650);
      }
      if (tok.dead) return;
      const max = Math.max(1, ...Object.values(rec.totals));
      const rows = def.options.map((o) => `<div class="tot-row${o.id === rec.winner ? ' win' : ''}"><span class="tot-label">${escapeHtml(o.label)}</span><span class="tot-bar"><i style="width:${(rec.totals[o.id] / max) * 100}%"></i></span><span class="tot-n">${rec.totals[o.id]} PP · ${rec.voters[o.id]} vote${rec.voters[o.id] === 1 ? '' : 's'}</span></div>`).join('');
      const banner = el('div', 'panel result-banner', `<div class="end-kicker">${def.year} · THE COUNCIL HAS DECIDED</div><div class="end-title">${escapeHtml(label(rec.winner))}</div>${rows}${rec.tiebreak ? `<div class="tiebreak">⚖ ${escapeHtml(rec.tiebreak.text)}</div>` : ''}${rec.notes.map((n) => `<div class="dim small">${escapeHtml(n)}</div>`).join('')}`);
      this.layer.appendChild(banner);
      audio.sfx(rec.tiebreak ? 'alarm' : 'reveal');
      this.stage.flash = 0.4;
      this.hud.note('<span class="dim">Click to see what the Council\'s choice did.</span>');
      await waitInput(this.stage.root, undefined, tok);
      if (tok.dead) return;
      this.layer.replaceChildren();
      audio.setMood(['reject', 'control', 'compete'].includes(rec.winner) ? 'tension' : 'future');
      await this.beats(def.after[rec.winner] ?? [], tok, 'dissolve');
      if (tok.dead) return;
      if (e === 1) {
        await this.yearJump(2240, 2250, 'The delegates return to cryo. Ten years pass.', tok);
        if (tok.dead) return;
        await this.beats(ERA2[s.branch ?? 'A'], tok, 'white');
      } else await this.yearJump(2250, 2550, JUMP2[s.second ?? 'A1'], tok);
      if (tok.dead) return;
      this.room.send({ type: 'ready' });
    } else await this.show('galaxy', 'black');
    this.waiting(tok, e === 1 ? 'Waking up in 2250…' : 'Waking up in 2550…');
  }

  /** 2550: the crisis, and a decision that is yours alone. */
  private async final(tok: Token) {
    const s = this.s!;
    const f = finalFor(s);
    this.busy = true;
    audio.setMood('crisis');
    if (!this.room.priv?.myFinal) {
      this.title(`2550 · ${f.title}`);
      await this.skippable([...f.setting, ...f.crisis], tok, 'black');
      if (tok.dead) return;
    }
    const last = sceneOf(f.crisis[f.crisis.length - 1]);
    this.mode(last.scene, last.mode);
    const c = this.scene('closeup');
    c.p.view = this.scene(last.scene);
    c.p.focus = null;
    c.p.seats = s.players.map((p) => ({ id: p.id, who: CHAR_WALKER[p.char], color: CHARACTERS[p.char].color }));
    c.p.me = this.room.id;
    c.p.absent = [...s.absent];
    await this.show('closeup', 'dissolve');
    if (tok.dead) return;
    let sel: string | null = null;
    const panel = el('div', 'panel vote-panel final no-advance');
    this.layer.replaceChildren(panel);
    const render = () => {
      if (this.s?.phase.kind !== 'final') return;
      const mine = this.room.priv?.myFinal ?? null;
      panel.replaceChildren(el('div', 'banner pink', `${escapeHtml(f.title)} · 2550`), el('div', 'vq', escapeHtml(f.question)), el('div', 'dim small', 'This decision is yours alone. Nobody can make it for you, and nobody sees it until the end.'));
      for (const o of f.options) panel.appendChild(this.optButton(o, (mine ?? sel) === o.id, !!mine, this.me === 'vera' ? f.visions[o.id] : undefined, null, tok, () => { sel = o.id; audio.sfx('select'); render(); }));
      if (mine) {
        const w = waitingOn(this.s!).filter((p) => p.id !== this.room.id);
        panel.append(el('div', 'vdone', `YOUR DECISION: <b>${escapeHtml(f.options.find((o) => o.id === mine)?.label ?? mine)}</b><br><span class="dim">${w.length ? `Waiting for ${w.map((p) => escapeHtml(p.name)).join(', ')}.` : 'Everyone has decided.'}</span>`));
      } else {
        const go = el('button', 'btn primary', sel ? 'MAKE THIS DECISION' : 'CHOOSE');
        go.disabled = !sel;
        go.onclick = () => { if (!sel) return; this.room.send({ type: 'final', choice: sel }); audio.sfx('confirm'); this.stage.flash = 0.3; };
        panel.appendChild(go);
      }
    };
    this.councilRefresh = render;
    render();
    this.hud.note('<b>Your last decision.</b> <span class="dim">You can still talk (T). It is final once made.</span>');
  }

  private title(text: string) {
    const t = el('div', 'era-title', escapeHtml(text));
    this.stage.overlay.appendChild(t);
    setTimeout(() => t.classList.add('out'), 2600);
    setTimeout(() => t.remove(), 3400);
  }

  /** The future, your own fate, and everyone's. */
  private async ending(tok: Token) {
    const s = this.s!;
    const res = s.result;
    if (!res) return;
    const sec = s.second ?? 'A1';
    this.busy = true;
    this.stage.tint = null;
    this.hud.setKnob(null);
    this.chatLog.classList.add('hidden-end');
    this.toasts.replaceChildren();
    const [where, mode] = END_SCENE[`${sec}:${res.outcome}`] ?? END_SCENE[res.outcome] ?? ['city', 'flourish'];
    this.mode(where, mode);
    const mine = res.endings[this.room.id];
    await this.show(where, 'white');
    audio.setMood(mine?.mood === 'light' ? 'future' : mine?.mood === 'dark' ? 'dark' : 'space');
    const path = s.councils.map((c) => councilFor({ ...s, branch: c.era === 2 ? s.branch : null } as GameState, c.era).options.find((o) => o.id === c.winner)?.label ?? c.winner);
    const card = el('div', 'panel end-card');
    card.append(el('div', 'end-kicker', '2550 · WHAT THE COUNCIL BECAME'), el('div', 'end-title', escapeHtml(res.name)), el('div', 'end-epigraph', escapeHtml(res.text)),
      el('div', 'path', [...path.map((p, i) => `<span class="path-step"><b>${i === 0 ? 2240 : 2250}</b> ${escapeHtml(p)}</span>`), `<span class="path-step"><b>2550</b> ${escapeHtml(OUTCOMES[sec].names[res.outcome] ?? '')}</span>`].join('<span class="arrow">→</span>')));
    this.layer.replaceChildren(card);
    audio.sfx('reveal');
    this.hud.note('<span class="dim">Click to see your own ending.</span>');
    await waitInput(this.stage.root, undefined, tok);
    if (tok.dead) return;
    if (mine) {
      const own = el('div', `panel end-card mood-${mine.mood}`);
      own.style.setProperty('--fc', CHARACTERS[this.me].color);
      own.append(el('div', 'end-kicker', 'YOUR ENDING'), canvasCopy(portraitOf(this.me, {}, 96), 'card-portrait'), el('div', 'end-title', escapeHtml(mine.title)));
      this.layer.replaceChildren(own);
      if (mine.mood === 'dark') this.stage.tint = '#200810';
      for (const l of mine.lines) { own.appendChild(el('p', 'end-epigraph', escapeHtml(l))); audio.sfx('tick'); await sleep(700); if (tok.dead) return; }
      this.hud.note('<span class="dim">Click to see what became of everyone.</span>');
      await waitInput(this.stage.root, undefined, tok);
      this.stage.tint = null;
      if (tok.dead) return;
    }
    const f = finalFor(s);
    const board = el('div', 'panel board no-advance');
    board.append(el('div', 'banner', 'THE DELEGATES OF THE ELYSIUM'));
    for (const [i, p] of [...s.players].sort((a, b) => b.earned - a.earned).entries()) {
      const e = res.endings[p.id];
      const ch = s.finals?.[p.id];
      const row = el('div', `bd-row${p.id === this.room.id ? ' me' : ''}`);
      row.style.setProperty('--fc', CHARACTERS[p.char].color);
      row.append(el('span', 'bd-rank', String(i + 1)), canvasCopy(portraitOf(p.char, {}, 24), 'emb-sm'), el('span', 'bd-name', `${escapeHtml(p.name)}<span class="dim small"> ${CHARACTERS[p.char].name}</span>`), el('span', 'bd-total', `${p.earned}`),
        el('span', 'bd-legacy', `<b>${escapeHtml(e?.fate ?? '')}</b> <span class="dim small">${escapeHtml(f.options.find((o) => o.id === ch)?.label ?? 'NOT PRESENT')} · ${p.earned} PP earned in all</span>`));
      board.appendChild(row);
    }
    const name = (id: string) => escapeHtml(s.players.find((p) => p.id === id)?.name ?? '?');
    if (s.players.length > 1) board.append(el('div', 'dim small', res.alliances.length ? `SECRET ALLIANCES: ${res.alliances.map(([a, b]) => `${name(a)} & ${name(b)}`).join(' · ')}` : 'No secret alliances were made.'));
    const again = el('button', 'btn primary', '◆ MAIN MENU');
    again.onclick = () => this.exit(true);
    board.append(again);
    this.layer.replaceChildren(board);
    this.hud.note('<b>The story is over.</b> <span class="dim">Other choices lead to other futures: four worlds and many endings.</span>');
  }
}

function escapeHtml(s: string) { return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!)); }
