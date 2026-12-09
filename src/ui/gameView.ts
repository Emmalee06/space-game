import { EMBLEMS } from '../art/emblems';
import { arrivalHD, cityHD, frontierHD } from '../art/ink/contact';
import { moodOf } from '../art/ink/people';
import { exteriorHD, galaxyHD } from '../art/ink/space';
import { audio, type Mood } from '../engine/audio';
import type { Scene, Stage, Transition } from '../engine/stage';
import { ease, tween } from '../engine/tween';
import { ENVOY_OF, FACTIONS, FACTION_OF } from '../game/factions';
import { currentDecision, standings, stepOf, truths } from '../game/game';
import { OBJECTIVES } from '../game/objectives';
import { DECISIONS, ENDING_IDS, NO_OPTION, consequenceBeats, councilOpening, decisionAt, endingOf, introBeats, jumpBeats, matchOption, optionOf, outcomeNo, reaction, type Beat, type SceneId } from '../game/story';
import type { Alliance, DecisionId, FactionId, GameState, Line, OptionId, Speaker, Statement, Step } from '../game/types';
import { FACTION_IDS, MAX_STATEMENTS } from '../game/types';
import type { ChatMsg, Room } from '../net/room';
import { preloadAll, type WalkerId } from '../world/assets';
import { INFO, castFor, crewTalk, ctxOf, envoyTalk, telescopeBeats, useSpot, type CastKey, type Memory } from '../world/cast';
import { CouncilShot } from '../world/councilShot';
import { AREAS, ShipScene, type Actor, type Target } from '../world/ship';
import { Token, canvasCopy, el, sleep, waitInput } from './dom';
import { envoyTalker, type Hud, type Talker } from './hud';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyScene = Scene & { p?: any; cam?: { x: number; y: number; z: number } };

/** Art pixels (480x270) → overlay units (640x360). */
const U = 4 / 3;
const YEARS: Record<Step, number> = { 1: 2240, 2: 2250, 3: 2550 };

/**
 * One player's view of the shared story. The Room supplies authoritative
 * state; when the phase changes, the running presentation is cancelled and
 * the next one starts. Nothing here runs on a clock: every step waits for
 * the players.
 *
 *   intro     2240: the visitors arrive. Your sealed orders.
 *   council   the chamber in session: the situation, everyone's position,
 *             yours (spoken, or typed in the chat), then a secret vote.
 *   reveal    every vote, every pledge, who gained influence and why, then
 *             what the decision did, out there.
 *   explore   a time jump (ten years, then three hundred), the new world in
 *             a few shots, then aboard: walk, talk, scheme, take your seat.
 *   ending    how the story ends, and who holds the most influence.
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
  private infBar = el('div', 'inf-bar no-advance hidden');
  private chatLog = el('div', 'chat-log');
  private toasts = el('div', 'toasts');
  private chatIn = el('input', 'chat-in hidden no-advance') as HTMLInputElement;
  private chatTo: FactionId | null = null;
  private chatClosed: (() => void) | null = null;
  private journalEl: HTMLElement | null = null;
  private mem: Memory = { talks: {} };
  private busy = false;
  private seatedLocal = false;
  private jumped = new Set<number>();
  private shownStatements = new Set<string>();
  private seenIntel = 0;
  private seenFeed = 0;
  private seenLedger = -1;
  private seenStances = -1;
  private answered = new Set<string>();
  private goal = '';
  private off: () => void;
  private timers: number[] = [];
  private lastPos = '';
  private lastPosAt = 0;
  private unkey: () => void;
  private onPtr: (e: PointerEvent) => void;

  constructor(private stage: Stage, private hud: Hud, private room: Room, private onExit: () => void) {
    const f = room.myFaction!;
    this.ship = new ShipScene({ key: 'me', who: ENVOY_OF[f] as WalkerId, name: room.name, color: FACTIONS[f].color });
    this.ship.locked = true;
    this.ship.onTarget = (t) => this.showPrompt(t);
    this.ship.onUse = (t) => void this.use(t);
    this.ship.onArea = (a) => this.enteredArea(a);
    this.shot.me = f;
    this.stage.overlay.replaceChildren(this.layer, this.tags, this.prompt, this.objective, this.infBar, this.chatLog, this.toasts, this.chatIn);
    this.hud.menuBtn.onclick = () => this.exit();
    this.hud.onSpeak = (line, talking) => this.speak(line, talking);
    this.chatIn.maxLength = 160;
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
    this.room.onChat = (c) => this.heard(c);
    this.off = this.room.on(() => this.sync());
    this.timers.push(window.setInterval(() => this.tick(), 100));
    const loop = () => { if (this.timers.length) { this.placeTags(); requestAnimationFrame(loop); } };
    requestAnimationFrame(loop);
    void preloadAll();
    this.ship.place('concourse', 420 + FACTION_IDS.indexOf(f) * 40);
    this.sync();
    // for automated play-tests (scripts/play-test.cjs): where am I, what phase
    const v = this as unknown as { busy: boolean; current: string };
    (window as unknown as { elysiumView: unknown }).elysiumView = { ship: this.ship, room: this.room, get busy() { return v.busy; }, get current() { return v.current; } };
  }

  private get s(): GameState | null { return this.room.state; }
  private get me(): FactionId { return this.room.myFaction!; }
  private get online() { return this.room.transport.label !== 'offline'; }

  private exit() {
    this.tok.kill();
    this.off();
    this.unkey();
    this.timers.forEach(clearInterval);
    this.timers = [];
    this.stage.overlay.removeEventListener('pointerdown', this.onPtr);
    this.ship.locked = true;
    this.room.leave();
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
    if (id === 'frontier' && this.s?.power) (sc.p as { power?: number }).power = FACTION_IDS.indexOf(this.s.power);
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
      fraying: () => audio.sfx('glitch'),
      war: () => audio.sfx('laser'),
      claims: () => audio.sfx('radio'),
      uprising: () => { audio.sfx('alarm'); this.stage.glitch = 0.3; },
      unite: () => audio.sfx('chord'),
      expand: () => audio.sfx('powerdown'),
      negotiate: () => audio.sfx('dock'),
      destroy: () => setTimeout(() => { audio.sfx('boom'); this.stage.flash = 0.8; this.stage.shake = 1.4; }, 900),
    };
    fx[mode]?.();
  }

  /** The close-up camera on the council: the situation live in the great window. */
  private closeup(view: SceneId | null, mode?: string) {
    const c = this.scene('closeup');
    c.p.view = view ? this.scene(view) : null;
    if (view) this.mode(view, mode);
    c.p.me = this.me;
    return c;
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

  /** Play a run of cinematic beats: each a scene (and mode) with a caption or a line. */
  private async beats(list: Beat[], tok: Token, first: Transition = 'black') {
    for (const [i, b] of list.entries()) {
      if (tok.dead) return;
      this.mode(b.scene, b.mode);
      if (this.current !== b.scene) await this.show(b.scene, i === 0 ? first : 'dissolve');
      if (b.title) this.title(b.title);
      if (b.who) await this.hud.say({ who: b.who, text: b.text ?? '' }, tok);
      else if (b.text) await this.hud.caption(b.text, tok);
    }
  }

  /** Back aboard: walk again. */
  private async toShip(trans: Transition = 'black') {
    this.layer.replaceChildren();
    this.hud.clearConsole();
    this.stage.tint = null;
    if (this.current !== 'ship') { this.current = 'ship'; await this.stage.show(this.ship, trans, trans === 'black' ? 0.9 : 0.6); }
    this.busy = false;
    this.ship.locked = this.seatedLocal;
    this.objective.classList.remove('hidden');
    this.refreshObjective();
    this.updateKnob();
    this.music(this.shipMood());
    this.showPrompt(this.ship.target);
  }

  private shipMood(): Mood {
    const c = this.s ? ctxOf(this.s) : '';
    return c === 'O2' || c === 'O4' ? 'crisis' : c === 'O1' || c === 'O3' ? 'tension' : 'bridge';
  }
  private music(m: Mood) { audio.setMood(m); }

  /** Dialogue → the speaker steps forward in the close-up (visual-novel style). */
  private speak(line: Line | null, talking: boolean) {
    if (this.current !== 'closeup') return;
    const c = this.scene('closeup');
    if (!line) { c.p.focus = null; return; }
    const prev = c.p.focus;
    const since = prev && prev.who === line.who ? prev.since : this.stage.time;
    c.p.focus = { who: line.who, mood: moodOf(line.who, line.text), talking, since };
  }

  /** A line in the council: cut to the close-up and let them speak. */
  private async line(l: Line, tok: Token, view: SceneId | null, mode?: string) {
    this.closeup(view, mode);
    if (this.current !== 'closeup') await this.show('closeup', 'cut');
    await this.hud.say(l, tok);
  }

  // ---- state ----------------------------------------------------------------

  private sync() {
    const s = this.s;
    if (!s) return;
    this.syncCast(s);
    const c = ctxOf(s);
    this.ship.mood = c === 'O2' || c === 'O4' ? 'alert' : 'calm';
    this.refreshObjective();
    this.renderInfluence();
    if (this.journalEl) this.renderJournal();
    this.checkPrivate();
    this.checkPublic(s);
    const key = s.phase.kind + ('step' in s.phase ? s.phase.step : '');
    if (key !== this.phaseKey) {
      const first = this.phaseKey === '';
      this.phaseKey = key;
      this.tok.kill();
      this.tok = new Token();
      this.layer.replaceChildren();
      this.hud.clearConsole();
      this.closeChat();
      this.seatedLocal = false;
      this.hud.setKnob(null);
      this.closeJournal();
      void this.present(s, this.tok, first).catch((e) => console.error(e));
    }
  }

  /** NPCs: who is aboard and where they are this phase. */
  private syncCast(s: GameState) {
    const cast = castFor(s);
    const npcs = this.ship.actors.filter((a) => !a.peer);
    const peers = this.ship.actors.filter((a) => a.peer);
    const next: Actor[] = [];
    for (const c of cast) {
      let a = npcs.find((x) => x.key === c.key);
      if (!a) a = { key: c.key, who: c.who, area: c.area, x: (c.range[0] + c.range[1]) / 2, y: 214 + (c.key.length % 4) * 6, face: 'd', moving: false, name: INFO[c.who].name, color: INFO[c.who].accent, seed: c.key.length * 7 + c.key.charCodeAt(0) };
      if (a.area !== c.area || a.range?.[0] !== c.range[0]) { a.area = c.area; a.x = (c.range[0] + c.range[1]) / 2; a.goal = null; }
      a.range = c.range; a.speed = c.speed;
      next.push(a);
    }
    this.ship.actors = [...next, ...peers];
  }

  /** Several times a second: tell everyone where you are; place the other players. */
  private tick() {
    const s = this.s;
    if (!s) return;
    const me = this.ship.me;
    const key = `${me.area}|${Math.round(me.x)}|${Math.round(me.y)}|${me.face}|${me.moving}`;
    const now = Date.now();
    if (this.online && (key !== this.lastPos || now - this.lastPosAt > 1500)) {
      this.room.sendPos({ area: me.area, x: Math.round(me.x), y: Math.round(me.y), face: me.face, moving: me.moving });
      this.lastPos = key; this.lastPosAt = now;
    } else if (!this.online) this.room.myArea = me.area;
    const peers: Actor[] = [];
    for (const p of this.room.peers.values()) {
      if (!p.faction || now - p.heard > 15_000) continue;
      const old = this.ship.actors.find((a) => a.peer && a.key === p.id);
      const a: Actor = old ?? { key: p.id, who: ENVOY_OF[p.faction] as WalkerId, area: p.area, x: p.x, y: p.y, face: p.face, moving: p.moving, name: p.name, color: FACTIONS[p.faction].color, peer: true, seed: p.id.length };
      if (a.area !== p.area) { a.area = p.area; a.x = p.x; a.y = p.y; }
      a.x += (p.x - a.x) * 0.5; a.y += (p.y - a.y) * 0.5;
      a.face = p.face; a.moving = p.moving;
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
      t.style.top = `calc(var(--u) * ${(y - (a.who === 'oru' ? 12 : 2)) * U})`;
    });
    if (tg && !this.busy) this.prompt.style.left = `calc(var(--u) * ${(tg.x - this.ship.cam) * U})`;
  }

  private showPrompt(t: Target | null) {
    if (!t || this.busy || this.current !== 'ship' || this.seatedLocal) { this.prompt.classList.add('hidden'); return; }
    this.prompt.innerHTML = `<b>E</b> ${t.verb} <span>${t.label}</span>`;
    this.prompt.classList.remove('hidden');
  }

  private enteredArea(a: string) {
    if (this.current !== 'ship') return;
    const d = AREAS[a];
    this.toast(`<b>${d.name}</b> <span class="dim">${d.deck}</span>`, 'place');
    this.refreshObjective();
    this.updateKnob();
  }

  private setGoal(html: string) { this.goal = html; this.refreshObjective(); }
  private refreshObjective() {
    const s = this.s;
    let extra = '';
    if (s?.phase.kind === 'explore' && this.seatedLocal) {
      const waiting = FACTION_IDS.filter((f) => s.seats.find((x) => x.faction === f)?.playerId && !s.seated.includes(f));
      extra = `<div class="obj-wait">You've taken your seat. ${waiting.length ? `Waiting for ${waiting.map((f) => FACTIONS[f].short).join(', ')}.` : 'The session is opening.'}</div>`;
    }
    const a = AREAS[this.ship.area];
    this.objective.innerHTML = `<div class="obj-where">${a.name.toUpperCase()} · ${a.deck}${s ? ` · ${YEARS[stepOf(s)]}` : ''}</div><div class="obj-goal">${this.goal}</div>${extra}<div class="obj-keys">WASD / click to walk · E use · T speak · Tab notes</div>`;
  }

  /** The pill button aboard: get to the council in one click, then sit. */
  private updateKnob() {
    const s = this.s;
    if (this.current !== 'ship' || this.busy || !s || s.phase.kind !== 'explore') return;
    if (this.seatedLocal) return this.seatedUi();
    if (this.ship.area !== 'council') {
      this.hud.setKnob('GO TO THE COUNCIL');
      this.hud.onKnob = () => { this.ship.place('council', 360, 'u'); this.ship.me.y = 214; };
    } else {
      this.hud.setKnob('TAKE YOUR SEAT', true);
      this.hud.onKnob = () => this.takeSeat();
    }
  }

  private toast(html: string, cls = '') {
    const t = el('div', `toast ${cls}`, html);
    this.toasts.appendChild(t);
    setTimeout(() => t.classList.add('out'), cls === 'place' ? 1600 : 6000);
    setTimeout(() => t.remove(), cls === 'place' ? 2200 : 6800);
    while (this.toasts.childElementCount > 4) this.toasts.firstChild!.remove();
  }

  /** Influence: five small chips at the top left. The winner is whoever is highest at the end. */
  private renderInfluence() {
    const s = this.s;
    if (!s || s.phase.kind === 'lobby' || s.phase.kind === 'intro' || s.phase.kind === 'ending') { this.infBar.classList.add('hidden'); return; }
    this.infBar.classList.remove('hidden');
    const top = Math.max(...FACTION_IDS.map((f) => s.influence[f]));
    this.infBar.innerHTML = `<span class="inf-h">INFLUENCE</span>${FACTION_IDS.map((f) => `<span class="inf-chip${f === this.me ? ' me' : ''}${s.influence[f] === top ? ' top' : ''}" style="--fc:${FACTIONS[f].color}" title="${FACTIONS[f].name}">${FACTIONS[f].short}<b>${s.influence[f]}</b></span>`).join('')}`;
  }

  /** Public news: what the AI envoys say aloud, your stance being heard, influence moving. */
  private checkPublic(s: GameState) {
    if (this.seenFeed < 0) this.seenFeed = 0;
    for (const l of s.feed.slice(this.seenFeed)) {
      if (l.to && l.to !== this.me) continue;
      this.feedLine(l.by, l.text);
    }
    this.seenFeed = s.feed.length;
    if (this.seenStances < 0) this.seenStances = s.stances.length;
    for (const st of s.stances.slice(this.seenStances)) {
      if (st.by !== this.me || st.via !== 'chat') continue;
      const d = currentDecision(s);
      if (d) this.toast(`<b class="hl">THE SHIP HEARD YOU.</b> You're now on record arguing to <b>${optionOf(d, st.option).label.toLowerCase()}</b>. You'll be held to it at the vote.`);
    }
    this.seenStances = s.stances.length;
    if (this.seenLedger < 0) this.seenLedger = s.ledger.length;
    if (s.phase.kind !== 'reveal') for (const e of s.ledger.slice(this.seenLedger)) {
      if (e.f === this.me) this.toast(`<b class="${e.d > 0 ? 'hl' : 'red'}">${e.d > 0 ? '+' : ''}${e.d} INFLUENCE</b> ${escapeHtml(e.why)}`);
    }
    this.seenLedger = s.ledger.length;
  }

  /** New private information: intel learned, pledges offered to you. */
  private checkPrivate() {
    const p = this.room.priv;
    if (!p) return;
    if (p.intel.length > this.seenIntel) {
      for (const i of p.intel.slice(this.seenIntel)) this.toast(`<b class="hl">YOU LEARNED</b> ${escapeHtml(i)}`);
      this.seenIntel = p.intel.length;
      audio.sfx('radio');
    }
    for (const a of p.alliances) {
      if (a.to === this.me && a.status === 'offered' && !this.answered.has(a.id)) {
        this.answered.add(a.id);
        this.toast(`<b class="hl">${FACTIONS[a.from].envoyName}</b> wants a pledge: both vote <b>${this.optLabel(a.choice)}</b>. <span class="dim">Answer in your notes (Tab), or at the table.</span>`);
        audio.sfx('dock');
      }
    }
  }

  private optLabel(o: OptionId) {
    for (const d of Object.values(DECISIONS)) { const x = d.options.find((y) => y.id === o); if (x) return x.label.toLowerCase(); }
    return o;
  }

  // ---- keys, chat, notes ----------------------------------------------------

  private key(e: KeyboardEvent) {
    if (e.target instanceof HTMLInputElement) return;
    if (e.code === 'Tab') { e.preventDefault(); this.toggleJournal(); }
    if (e.code === 'KeyT' && this.canChat()) { e.preventDefault(); this.openChat(null); }
    if (e.code === 'Escape') { this.closeJournal(); this.closeChat(); }
  }

  /** Talking is always allowed aboard, and at the table until the votes are counted. */
  private canChat() {
    const k = this.s?.phase.kind;
    if (k !== 'explore' && k !== 'council') return false;
    // While a choice is on screen (the vote has its own answer box), T doesn't open the chat.
    if (this.hud.console.querySelector('.choices')) return false;
    return (this.current === 'ship' && !this.busy) || this.current === 'closeup' || this.current === 'shot';
  }

  private openChat(to: FactionId | null, onClose?: () => void) {
    this.chatTo = to;
    this.chatClosed = onClose ?? null;
    this.chatIn.placeholder = to ? `Whisper to ${FACTIONS[to].envoyName}… (Enter to send)` : 'Say it out loud, to everyone aboard… (Enter to send)';
    this.chatIn.classList.remove('hidden');
    this.chatIn.value = '';
    this.ship.locked = true;
    setTimeout(() => this.chatIn.focus(), 0);
  }
  private closeChat() {
    if (this.chatIn.classList.contains('hidden')) return;
    this.chatIn.classList.add('hidden');
    this.chatIn.blur();
    if (!this.busy && this.current === 'ship') this.ship.locked = this.seatedLocal;
    const cb = this.chatClosed; this.chatClosed = null; cb?.();
  }

  private heard(c: ChatMsg) {
    const fc = c.fromFaction ? FACTIONS[c.fromFaction].color : '#caa9f3';
    const line = el('div', `chat-line${c.to ? ' whisper' : ''}`);
    line.innerHTML = `<b style="color:${fc}">${escapeHtml(c.from)}</b>${c.to ? ` <span class="dim">→ ${FACTIONS[c.to].short} (whisper)</span>` : ''} ${escapeHtml(c.text)}`;
    this.pushChat(line);
    const who = c.fromId === this.room.id ? this.ship.me : this.ship.actors.find((a) => a.peer && a.key === c.fromId);
    if (who && !c.to) who.bubble = { text: c.text, until: performance.now() + 5000 };
    if (c.fromId !== this.room.id) audio.sfx('blip', 1.3);
  }

  /** An AI envoy speaking aloud aboard: into the chat log, and over their head. */
  private feedLine(by: FactionId, text: string) {
    const line = el('div', 'chat-line ai');
    line.innerHTML = `<b style="color:${FACTIONS[by].color}">${FACTIONS[by].envoyName}</b> ${escapeHtml(text)}`;
    this.pushChat(line);
    const a = this.ship.actors.find((x) => !x.peer && x.key === ENVOY_OF[by]);
    if (a) a.bubble = { text, until: performance.now() + 6000 };
  }

  private pushChat(line: HTMLElement) {
    this.chatLog.appendChild(line);
    while (this.chatLog.childElementCount > 6) this.chatLog.firstChild!.remove();
    setTimeout(() => line.classList.add('old'), 16000);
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
    const s = this.s, p = this.room.priv, j = this.journalEl;
    if (!s || !j) return;
    const step = stepOf(s);
    const d = currentDecision(s);
    const ob = p ? OBJECTIVES[p.objective] : null;
    const allies = (p?.alliances ?? []).filter((a) => a.step === step);
    const other = (a: Alliance) => (a.from === this.me ? a.to : a.from);
    const mine = s.ledger.filter((x) => x.f === this.me);
    j.innerHTML = `
      <div class="banner">YOUR NOTES <span class="dim small">Tab / Esc to close</span></div>
      <div class="j-cols">
        <div>
          <div class="j-h">SEALED ORDERS FROM ${FACTIONS[this.me].home.toUpperCase()}</div>
          ${ob ? `<div class="j-goal"><b>${ob.title}.</b> ${ob.brief}</div><div class="dim small">Nobody else knows these. Carry them out and they're worth +4 influence at the end.</div>` : '<div class="dim">Not yet received.</div>'}
          ${d ? `<div class="j-h">${DECISIONS[d].year} · ${DECISIONS[d].title}</div><div class="j-t">${DECISIONS[d].question}</div>` : ''}
          <div class="j-h">WHAT YOU KNOW</div>
          ${(p?.intel ?? []).map((i) => `<div class="j-t">${escapeHtml(i)}</div>`).join('') || '<div class="dim">Nothing secret. Yet.</div>'}
          <div class="j-h">ONCE PER GAME</div>
          <div class="j-t">${p?.used.includes('intercept') ? '✓ used' : '◇'} Listen in at the comms array (Bridge): read one envoy's sealed orders.</div>
          <div class="j-t">${p?.used.includes('tamper') ? '✓ used' : '◇'} Open the council relay (Engineering): one faction's vote never arrives.</div>
        </div>
        <div>
          <div class="j-h">PLEDGES</div>
          <div class="j-pledges"></div>
          ${allies.length ? '' : '<div class="dim">None. Walk up to an envoy (or another player) to offer one: you both vote the same way. Nobody can check until the reveal.</div>'}
          <div class="j-h">YOUR INFLUENCE · ${s.influence[this.me]}</div>
          ${mine.slice(-6).map((x) => `<div class="j-t"><b class="${x.d > 0 ? 'hl' : 'red'}">${x.d > 0 ? '+' : ''}${x.d}</b> ${escapeHtml(x.why)}</div>`).join('') || '<div class="dim">Everyone starts at 5. Say where you stand out loud, vote with the council, keep your word.</div>'}
          <div class="j-h">THE RECORD</div>
          ${s.outcomes.map((o) => `<div class="j-t"><b>${DECISIONS[o.decision].year}.</b> ${optionOf(o.decision, o.result).label}</div>`).join('') || '<div class="dim">Nothing decided yet.</div>'}
        </div>
      </div>`;
    const box = j.querySelector('.j-pledges')!;
    for (const a of allies) {
      const row = el('div', 'j-pact');
      const st = a.status === 'offered' ? (a.to === this.me ? 'offered to you' : 'awaiting answer') : a.status;
      row.innerHTML = `<b style="color:${FACTIONS[other(a)].color}">${FACTIONS[other(a)].short}</b> · vote <b>${this.optLabel(a.choice)}</b> · <span class="dim">${st}</span> `;
      if (a.status === 'offered' && a.to === this.me) {
        const yes = el('button', 'mini', 'ACCEPT'), no = el('button', 'mini', 'DECLINE');
        yes.onclick = () => { this.room.send({ type: 'allyReply', id: a.id, accept: true }); audio.sfx('confirm'); };
        no.onclick = () => { this.room.send({ type: 'allyReply', id: a.id, accept: false }); audio.sfx('select'); };
        row.append(yes, no);
      }
      box.appendChild(row);
    }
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
        this.ship.locked = this.seatedLocal || !this.chatIn.classList.contains('hidden');
        this.showPrompt(this.ship.target);
        this.updateKnob();
      }
    }
  }

  private async use(t: Target) {
    const s = this.s;
    if (!s || this.busy) return;
    if (t.kind === 'actor') {
      const a = t.actor;
      if (a.peer) return this.peerMenu(a);
      a.hold = true;
      return this.converse(a.key as CastKey);
    }
    if (t.kind !== 'spot') return;
    const u = useSpot(this.ship.area, t.spot.id, s, this.me, this.room.priv);
    const sign = (name: string): Talker => ({ name, accent: '#7997e6', pitch: 0.7, speed: 14 });
    if (u.kind === 'text') return this.modal(async (tok) => { for (const l of u.lines) await this.hud.talk(sign(u.title), l, tok); });
    if (u.kind === 'seat') return this.takeSeat();
    if (u.kind === 'telescope') return this.telescope();
    if (u.kind === 'task') return this.modal(async (tok) => {
      await this.hud.talk(sign(u.title), u.ask, tok);
      const pick = await this.hud.choose(u.title, [{ id: 'y', label: 'Do the work. (Earn the territory.)' }, { id: 'n', label: 'Not now.' }], tok);
      if (pick !== 'y' || tok.dead) return;
      this.room.send({ type: 'task', id: u.id });
      audio.sfx('confirm');
      await this.hud.talk(sign(u.title), u.done, tok);
    });
    if (u.kind === 'intercept') return this.modal(async (tok) => {
      await this.hud.talk(sign('COMMS ARRAY'), 'Every faction\'s traffic home passes through here. With the right codes you could read one envoy\'s sealed orders. You\'ll only get one chance, because they\'ll change the codes afterwards.', tok);
      const pick = await this.hud.choose('Whose orders do you read?', [...FACTION_IDS.filter((f) => f !== this.me).map((f) => ({ id: f, label: `${FACTIONS[f].envoyName}'s` })), { id: 'no', label: 'Leave it.' }], tok);
      if (!pick || pick === 'no' || tok.dead) return;
      this.room.send({ type: 'intercept', target: pick as FactionId });
      audio.sfx('radio');
      await this.hud.talk(sign('COMMS ARRAY'), 'Decrypting… It\'s in your notes.', tok);
    });
    if (u.kind === 'tamper') return this.modal(async (tok) => {
      const watchers = this.ship.actors.filter((a) => a.area === 'engineering' && a.peer);
      await this.hud.talk(sign('COUNCIL RELAY'), 'Every vote cast in the chamber runs through this cabinet. The access panel is held on by four screws.', tok);
      await this.hud.talk(sign('COUNCIL RELAY'), `With the panel open, you could make sure one faction's vote never arrives.${watchers.length ? ' You are not alone down here.' : ''} If anyone notices, it will cost you. You can only risk this once.`, tok);
      const pick = await this.hud.choose('Open the panel?', [...FACTION_IDS.filter((f) => f !== this.me).map((f) => ({ id: f, label: `Silence ${FACTIONS[f].short}'s vote.` })), { id: 'no', label: 'Leave it alone.' }], tok);
      if (!pick || pick === 'no' || tok.dead) return;
      this.room.send({ type: 'tamper', target: pick as FactionId });
      audio.sfx('glitch');
      this.stage.glitch = 0.5;
      await this.hud.talk(sign('COUNCIL RELAY'), 'A line goes dark. You put the screws back. Your hands are steady. Mostly.', tok);
    });
  }

  private talker(key: CastKey): Talker {
    if (FACTION_OF[key] || key === 'kite' || key === 'lumen' || key === 'oru') return envoyTalker(key);
    const i = INFO[key as WalkerId];
    return { name: `${i.name} · ${i.role}`, accent: i.accent, pitch: 0.9 + (key.length % 3) * 0.12, speed: 22 };
  }

  private converse(key: CastKey) {
    return this.modal(async (tok) => {
      const s = this.s!;
      const who = this.talker(key);
      const f = FACTION_OF[key];
      if (!f) { for (const l of crewTalk(key, s, this.me, this.mem)) await this.hud.talk(who, l, tok); return; }
      const t = envoyTalk(key, f, s, this.me, this.mem);
      for (const l of t.lines) await this.hud.talk(who, l, tok);
      if (s.phase.kind !== 'explore' || !currentDecision(s) || tok.dead) return;
      await this.envoyMenu(f, who, tok);
    });
  }

  /** With an AI envoy between councils: argue, or offer a pledge. */
  private async envoyMenu(f: FactionId, who: Talker, tok: Token) {
    const s = this.s!;
    const step = stepOf(s), d = currentDecision(s)!;
    const p = this.room.priv;
    const lobbied = !!p && `${step}:${this.me}:${f}` in p.lobby;
    const pledged = !!p?.alliances.some((a) => a.step === step && (a.from === f || a.to === f) && (a.status === 'offered' || a.status === 'sealed'));
    const opts = [
      ...(lobbied ? [] : [{ id: 'lobby', label: 'Try to change their mind.' }]),
      ...(pledged ? [] : [{ id: 'ally', label: 'Propose a pledge: vote together.' }]),
      { id: 'bye', label: 'That\'s all.' },
    ];
    const pick = await this.hud.choose(FACTIONS[f].envoyName, opts, tok);
    if (!pick || pick === 'bye' || tok.dead) return;
    const choice = await this.hud.choose(pick === 'lobby' ? 'Ask them to vote…' : 'Pledge to vote…', [...DECISIONS[d].options.map((o) => ({ id: o.id, label: o.label })), { id: 'x', label: 'Never mind.' }], tok);
    if (!choice || choice === 'x' || tok.dead) return;
    const label = optionOf(d, choice as OptionId).label.toLowerCase();
    if (pick === 'lobby') {
      const key = `${step}:${this.me}:${f}`;
      this.room.send({ type: 'persuade', target: f, choice: choice as OptionId });
      const pv = await this.awaitPriv((v) => key in v.lobby, 3000);
      const ok = !!pv?.lobby[key];
      const yes: Record<FactionId, string> = { concord: 'That\'s a fair point, and I hadn\'t thought of it like that. All right, I\'ll consider it.', vanta: 'Hm. You\'ve got a spine. Fine.', halcyon: 'Persuasive, and cheaper than arguing with you. Agreed.', freehold: 'Yeah. All right. You\'ve got a point.', archive: 'That\'s a good argument. I\'ll have to revise my notes.' };
      const no: Record<FactionId, string> = { concord: 'I hear you. I don\'t agree.', vanta: 'No.', halcyon: 'My board would never go for it. I asked them. In my head.', freehold: 'Nice speech. Still no.', archive: 'I\'m sorry. The evidence just doesn\'t support it.' };
      await this.hud.talk(who, ok ? yes[f] : no[f], tok);
      await this.hud.talk({ name: 'YOU', accent: FACTIONS[this.me].color }, ok ? `They might vote to ${label} now. Might.` : 'You can only push each envoy once before a council.', tok);
    } else {
      this.room.send({ type: 'ally', target: f, choice: choice as OptionId });
      const pv = await this.awaitPriv((v) => v.alliances.some((a) => a.step === step && a.from === this.me && a.to === f && a.status !== 'offered'), 3000);
      const ok = pv?.alliances.find((a) => a.step === step && a.from === this.me && a.to === f)?.status === 'sealed';
      await this.hud.talk(who, ok ? `Agreed. We both vote to ${label}. Don't make me regret it.` : 'No. Not on that, and not with you.', tok);
      if (ok) await this.hud.talk({ name: 'YOU', accent: FACTIONS[this.me].color }, 'A pledge is only words until the votes are revealed. Theirs too.', tok);
    }
  }

  private awaitPriv(cond: (p: NonNullable<Room['priv']>) => boolean, ms: number): Promise<Room['priv']> {
    return new Promise((resolve) => {
      const t0 = Date.now();
      const iv = setInterval(() => {
        const p = this.room.priv;
        if ((p && cond(p)) || Date.now() - t0 > ms) { clearInterval(iv); resolve(p); }
      }, 100);
    });
  }

  /** Another player: whisper, or a pledge. */
  private peerMenu(a: Actor) {
    return this.modal(async (tok) => {
      const s = this.s!;
      const p = this.room.peers.get(a.key);
      if (!p?.faction) return;
      const f = p.faction;
      const d = currentDecision(s);
      const opts = [
        { id: 'whisper', label: `Whisper to ${a.name}.` },
        ...(s.phase.kind === 'explore' && d ? [{ id: 'ally', label: 'Propose a pledge: vote together.' }] : []),
        { id: 'bye', label: 'Never mind.' },
      ];
      const pick = await this.hud.choose(`${a.name} · ${FACTIONS[f].envoyName}`, opts, tok);
      if (pick === 'whisper') { this.hud.clearConsole(); this.openChat(f); return; }
      if (pick !== 'ally' || tok.dead || !d) return;
      const choice = await this.hud.choose('Pledge to vote…', [...DECISIONS[d].options.map((o) => ({ id: o.id, label: o.label })), { id: 'x', label: 'Never mind.' }], tok);
      if (!choice || choice === 'x') return;
      this.room.send({ type: 'ally', target: f, choice: choice as OptionId });
      await this.hud.talk({ name: 'YOU', accent: FACTIONS[this.me].color }, `You offer ${a.name} a pledge. It reaches them privately. Nobody else knows.`, tok);
    });
  }

  private takeSeat() {
    const s = this.s;
    if (!s || s.phase.kind !== 'explore' || this.seatedLocal) return;
    if (this.ship.area !== 'council') this.ship.place('council', 360, 'u');
    this.seatedLocal = true;
    this.room.send({ type: 'seat', on: true });
    this.ship.me.face = 'u';
    audio.sfx('confirm');
    this.seatedUi();
  }

  private seatedUi() {
    this.ship.locked = true;
    this.prompt.classList.add('hidden');
    this.refreshObjective();
    this.hud.setKnob('LEAVE SEAT');
    this.hud.onKnob = () => {
      this.seatedLocal = false;
      this.room.send({ type: 'seat', on: false });
      this.ship.locked = false;
      this.refreshObjective();
      this.updateKnob();
    };
  }

  private telescope() {
    return this.modal(async (tok) => {
      await this.beats(telescopeBeats(this.s!), tok, 'dissolve');
      if (!tok.dead) await this.toShip('dissolve');
    });
  }

  // ---- the phases -------------------------------------------------------------

  private async present(s: GameState, tok: Token, first: boolean) {
    const ph = s.phase;
    if (ph.kind === 'intro') return this.intro(tok);
    if (ph.kind === 'explore') return this.explore(ph.step, tok, first);
    if (ph.kind === 'council') return this.council(ph.step, tok);
    if (ph.kind === 'reveal') return this.reveal(ph.step, tok);
    if (ph.kind === 'ending') return this.ending(tok);
  }

  /** 2240: the arrival, then your sealed orders. */
  private async intro(tok: Token) {
    this.busy = true;
    this.music('space');
    let skip = false;
    this.hud.setKnob('SKIP');
    this.hud.onKnob = () => { skip = true; };
    const t2 = new Token();
    const watch = setInterval(() => { if (skip || tok.dead) t2.kill(); }, 100);
    await this.beats(introBeats(this.me), t2, 'black');
    clearInterval(watch);
    this.hud.setKnob(null);
    if (tok.dead) return;
    const f = FACTIONS[this.me];
    const pv = await this.awaitPriv(() => true, 3000);
    if (pv && !tok.dead) {
      const ob = OBJECTIVES[pv.objective];
      const card = el('div', 'panel orders');
      card.innerHTML = `<div class="end-kicker">SEALED ORDERS · FOR ${f.envoyName.toUpperCase()} ONLY</div><div class="end-title">${ob.title.toUpperCase()}</div><div class="end-epigraph">${ob.brief}</div><div class="dim small">Every envoy carries orders like these, and nobody shows theirs. Carry yours out and they're worth influence at the end. Whoever holds the most influence when the story ends wins.</div>`;
      this.layer.replaceChildren(card);
      audio.sfx('reveal');
      this.hud.note('<span class="dim">Click to take your seat in the council.</span>');
      await waitInput(this.stage.root, undefined, tok);
      this.layer.replaceChildren();
    }
    if (tok.dead) return;
    this.room.send({ type: 'ready' });
    this.waiting(tok, (s) => s.ready, 'The council is gathering.');
  }

  /** "Waiting for …" in the dialogue box until the phase moves on. */
  private waiting(tok: Token, list: (s: GameState) => FactionId[], head: string) {
    const draw = () => {
      if (tok.dead) { clearInterval(iv); return; }
      const s = this.s!;
      const w = FACTION_IDS.filter((f) => s.seats.find((x) => x.faction === f)?.playerId && !list(s).includes(f) && f !== this.me);
      this.hud.note(`${head}<br><span class="dim">${w.length ? `Waiting for ${w.map((f) => FACTIONS[f].short).join(', ')}.` : 'Everyone is ready.'}</span>`);
    };
    const iv = setInterval(draw, 500);
    draw();
  }

  /** A time jump, the new world in a few shots, then aboard. */
  private async explore(step: Step, tok: Token, first: boolean) {
    const s = this.s!;
    const d = decisionAt(s, step);
    this.seatedLocal = s.seated.includes(this.me);
    if (!this.jumped.has(step)) {
      this.jumped.add(step);
      this.busy = true;
      if (!first) await this.yearJump(YEARS[(step - 1) as Step], YEARS[step], tok);
      if (tok.dead) return;
      this.music(step === 3 ? (d ? 'tension' : 'crisis') : 'tension');
      await this.beats(jumpBeats(s, step), tok, 'white');
      if (tok.dead) return;
      this.ship.place('concourse', 470 + FACTION_IDS.indexOf(this.me) * 22, 'u');
    }
    if (tok.dead) return;
    this.setGoal(d
      ? `<b>${DECISIONS[d].year} · ${DECISIONS[d].title}.</b> ${DECISIONS[d].question} Talk to the crew and the envoys, say where you stand (T), make pledges. When you're ready, take your seat in the council.`
      : '<b>2550.</b> Humanity has lost control. Take your seat in the council chamber when you\'re ready.');
    await this.toShip('dissolve');
    const kite = this.ship.actors.find((a) => a.key === 'kite');
    if (kite) kite.bubble = { text: 'The council sits when everyone has taken their seat.', until: performance.now() + 5000 };
  }

  private async yearJump(from: number, to: number, tok: Token) {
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
    void tok;
  }

  /** The council in session. */
  private async council(step: Step, tok: Token) {
    const s0 = this.s!;
    const d = decisionAt(s0, step);
    const opening = councilOpening(s0, step);
    this.busy = true;
    this.seatedLocal = false;
    this.hud.setKnob(null);
    this.shot.alert = !d || opening.mode === 'attack';
    this.shot.lit = {};
    this.shot.speaker = null;
    this.shot.shot = 'wide';
    this.music(!d || opening.mode === 'attack' ? 'crisis' : 'council');
    await this.show('shot', 'black');
    this.title(`${YEARS[step]} · THE COUNCIL IS IN SESSION`);
    await sleep(1600);
    if (tok.dead) return;
    for (const l of opening.lines) { await this.line(l, tok, opening.view, opening.mode); if (tok.dead) return; }
    if (!d) return this.noOption(tok);
    const dd = DECISIONS[d];
    await this.playStatements(step, tok, opening.view);
    if (tok.dead) return;
    // Before the vote: a word about the other envoys, if you have one. The decision
    // itself is only ever asked once, in the voting box below.
    for (let i = 0; i < MAX_STATEMENTS; i++) {
      const mine = this.s!.statements.filter((x) => x.step === step && x.by === this.me);
      const left = (['vouch', 'distrust'] as const).filter((k) => !mine.some((x) => x.kind === k));
      if (!left.length) break;
      this.shot.shot = 'shoulder';
      this.shot.speaker = this.me;
      await this.show('shot', 'cut');
      const k = await this.hud.choose(i === 0 ? 'Before the vote: anything to say about the other envoys?' : 'Anything else before the vote?', [
        ...(left.includes('vouch') ? [{ id: 'vouch', label: 'Vouch for another envoy…' }] : []),
        ...(left.includes('distrust') ? [{ id: 'distrust', label: 'Cast doubt on another envoy…' }] : []),
        { id: 'done', label: 'Nothing. Go to the vote.' },
      ], tok);
      this.shot.speaker = null;
      if (!k || k === 'done' || tok.dead) break;
      const o = await this.hud.choose(k === 'vouch' ? 'Vouch for…' : 'Cast doubt on…', [...FACTION_IDS.filter((f) => f !== this.me).map((f) => ({ id: f, label: FACTIONS[f].envoyName })), { id: 'x', label: 'Never mind.' }], tok);
      if (tok.dead) return;
      if (!o || o === 'x') { i--; continue; }
      const before = this.s!.statements.length;
      this.room.send({ type: 'state', kind: k as Statement['kind'], target: o as FactionId });
      await this.until(() => this.s!.statements.length > before, 3000);
      await this.playStatements(step, tok, opening.view);
      if (tok.dead) return;
    }
    // Pledges offered to you, answered at the table.
    for (const a of (this.room.priv?.alliances ?? []).filter((x) => x.step === step && x.to === this.me && x.status === 'offered')) {
      this.shot.speaker = a.from;
      this.shot.shot = 'wide';
      await this.show('shot', 'cut');
      const r = await this.hud.choose(`${FACTIONS[a.from].envoyName} catches your eye: will you both vote to ${optionOf(d, a.choice).label.toLowerCase()}?`, [{ id: 'y', label: 'Nod. (Accept the pledge.)' }, { id: 'n', label: 'Look away. (Decline.)' }], tok);
      if (tok.dead) return;
      this.room.send({ type: 'allyReply', id: a.id, accept: r === 'y' });
      this.shot.speaker = null;
    }
    // The vote: in secret, no clock.
    const c = this.closeup(opening.view, opening.mode);
    c.p.focus = null; c.p.alert = this.shot.alert; c.p.lit = {};
    await this.show('closeup', 'dissolve');
    await this.playStatements(step, tok, opening.view);
    if (tok.dead) return;
    if (this.s!.voted.includes(this.me)) return this.afterVote(step, d, this.room.priv?.myVote ?? null, tok, opening.view, c);
    const pick = await this.hud.choose(dd.question, dd.options.map((o) => ({ id: o.id, label: o.label, desc: o.desc })), tok, {
      placeholder: 'Or type your answer, then press Enter…',
      match: (text) => matchOption(text, d),
      miss: `That doesn't clearly mean either option. Try "${dd.options[0].label.toLowerCase()}" or "${dd.options[1].label.toLowerCase()}".`,
    });
    if (!pick || tok.dead) return;
    this.room.send({ type: 'vote', choice: pick as OptionId });
    return this.afterVote(step, d, pick as OptionId, tok, opening.view, c);
  }

  /** Your vote is in: wait (one note, updated in place) for everyone else's. */
  private async afterVote(step: Step, d: DecisionId, pick: OptionId | null, tok: Token, view: SceneId, c: AnyScene) {
    c.p.lit[this.me] = this.stage.time;
    while (!tok.dead) {
      const s = this.s!;
      const waiting = FACTION_IDS.filter((f) => s.seats.find((x) => x.faction === f)?.playerId && !s.voted.includes(f) && f !== this.me);
      this.hud.note(`${pick ? `You voted: <b>${optionOf(d, pick).label}</b>` : 'Your vote is in.'}<br><span class="dim">${waiting.length ? `Waiting for ${waiting.map((f) => FACTIONS[f].short).join(', ')}. Nobody sees any vote until every vote is in. You can still talk (T).` : 'Counting…'}</span>`);
      await sleep(600);
      if (this.unplayed(step).length) await this.playStatements(step, tok, view);
    }
  }

  /** Outcome 2: there is no final decision. The story ends here, bleakly. */
  private async noOption(tok: Token) {
    const card = el('div', 'panel end-card unresolved');
    card.append(el('div', 'end-kicker', `2550 · ${NO_OPTION.kicker}`), el('div', 'end-title', NO_OPTION.title), el('div', 'end-epigraph', NO_OPTION.body));
    this.layer.replaceChildren(card);
    audio.sfx('chord');
    this.hud.note('<span class="dim">There is no vote to take.</span>');
    this.hud.setKnob('CONTINUE', true);
    this.hud.onKnob = () => {
      if (tok.dead) return;
      this.hud.setKnob(null);
      this.room.send({ type: 'ready' });
      this.waiting(tok, (x) => x.ready, 'The council sits in silence.');
    };
  }

  private stKey(x: Statement) { return `${x.step}:${x.by}:${x.kind}:${x.option ?? ''}:${x.target ?? ''}`; }
  private unplayed(step: Step) { return (this.s?.statements ?? []).filter((x) => x.step === step && !this.shownStatements.has(this.stKey(x))); }

  private async playStatements(step: Step, tok: Token, view: SceneId) {
    for (const st of this.unplayed(step)) {
      this.shownStatements.add(this.stKey(st));
      await this.line({ who: ENVOY_OF[st.by], text: st.text }, tok, view);
      if (tok.dead) return;
    }
  }

  private until(cond: () => boolean, ms: number) {
    return new Promise<void>((resolve) => { const t0 = Date.now(); const iv = setInterval(() => { if (cond() || Date.now() - t0 > ms) { clearInterval(iv); resolve(); } }, 80); });
  }

  /** The votes, the pledges, the influence, and then what it did. */
  private async reveal(step: Step, tok: Token) {
    const s = this.s!;
    const o = s.outcomes.find((x) => x.step === step)!;
    const d: DecisionId = o.decision;
    const label = (x: OptionId) => optionOf(d, x).label;
    this.busy = true;
    this.stage.tint = null;
    this.hud.clearConsole();
    this.shot.shot = 'wide'; this.shot.lit = {}; this.shot.speaker = null; this.shot.alert = false;
    this.current = '';
    await this.show('shot', 'black');
    this.music('council');
    this.hud.note('<span class="dim">Every vote is in. KITE reads them out, one at a time.</span>');
    const tags = el('div', 'seat-tags no-advance');
    this.layer.replaceChildren(tags);
    await sleep(900);
    for (const f of FACTION_IDS) {
      if (tok.dead) return;
      const [hx, hy] = this.shot.headOf(f, this.stage.time);
      const v = o.votes[f];
      const tag = el('div', `seat-tag${f === this.me ? ' me' : ''}${v ? '' : ' jammed'}`);
      tag.style.setProperty('--fc', FACTIONS[f].color);
      tag.style.left = `calc(var(--u) * ${hx * U})`;
      tag.style.top = `calc(var(--u) * ${(hy - 6) * U})`;
      tag.append(el('span', 'rv-name', FACTIONS[f].short), el('span', 'rv-choice', v ? label(v) : 'VOTE NEVER ARRIVED'));
      tags.appendChild(tag);
      this.shot.lit[f] = this.stage.time;
      audio.sfx('blip', 0.7 + FACTION_IDS.indexOf(f) * 0.15);
      await sleep(650);
    }
    if (tok.dead) return;
    const [a, b] = DECISIONS[d].options.map((x) => x.id);
    const banner = el('div', 'panel result-banner', `<div class="end-kicker">${DECISIONS[d].year} · THE COUNCIL HAS DECIDED</div><div class="end-title">${label(o.result)}</div><div class="dim">${o.tally[a] ?? 0} – ${o.tally[b] ?? 0}${o.tieBroken ? ' · a tie, carried by the side holding more influence' : ''}${o.jammed.length ? ` · ${o.jammed.length} vote${o.jammed.length > 1 ? 's' : ''} never arrived` : ''}</div>`);
    this.layer.appendChild(banner);
    audio.sfx('reveal');
    this.hud.note('<span class="dim">Click to continue.</span>');
    await waitInput(this.stage.root, undefined, tok);
    if (tok.dead) return;
    // What happened at the table, in plain words.
    const pl = (x: OptionId) => label(x).toLowerCase();
    for (const al of o.alliances) {
      if (al.status === 'kept') await this.hud.caption(`${FACTIONS[al.from].short} and ${FACTIONS[al.to].short} pledged to ${pl(al.choice)}. Both of them kept their word.`, tok);
      if (al.status === 'broken') { audio.sfx('glitch'); this.stage.glitch = 0.4; await this.hud.caption(`${FACTIONS[al.from].short} and ${FACTIONS[al.to].short} pledged to ${pl(al.choice)}. ${al.breakers!.map((f) => FACTIONS[f].short).join(' and ')} broke it, and now everyone knows.`, tok); }
      if (tok.dead) return;
    }
    if (o.jammed.length) {
      this.stage.glitch = 0.6;
      await this.hud.caption(`${o.jammed.map((f) => FACTIONS[f].short).join(' and ')}: the vote never reached the relay.${o.caught.length ? ` ${o.caught.map((f) => FACTIONS[f].envoyName).join(' and ')} ${o.caught.length > 1 ? 'were' : 'was'} seen with the panel open.` : ' Nobody saw who did it.'}`, tok);
    }
    if (o.twoFaced.length && !tok.dead) await this.hud.caption(`${o.twoFaced.map((f) => FACTIONS[f].short).join(' and ')} argued one way in public and voted the other. The record shows both.`, tok);
    if (tok.dead) return;
    // Two envoys take it differently.
    const bots = FACTION_IDS.filter((f) => !s.seats.find((x) => x.faction === f)?.playerId && o.votes[f]);
    const pleased = bots.find((f) => o.votes[f] === o.result), sore = bots.find((f) => o.votes[f] !== o.result);
    for (const f of [pleased, sore]) {
      if (!f || tok.dead) continue;
      this.shot.speaker = f;
      await this.line({ who: ENVOY_OF[f], text: reaction(f, d, o.result, o.votes[f] === o.result) }, tok, null);
    }
    if (tok.dead) return;
    banner.remove();
    tags.classList.add('out');
    // Influence: who gained, who lost, and why.
    this.layer.replaceChildren(this.influencePanel(s, step));
    this.hud.note('<span class="dim">Click to see what the council\'s decision did.</span>');
    await waitInput(this.stage.root, undefined, tok);
    if (tok.dead) return;
    this.layer.replaceChildren();
    this.music(['compete', 'reject', 'control', 'punish', 'expand', 'destroy'].includes(o.result) ? 'tension' : 'future');
    await this.beats(consequenceBeats(d, o.result), tok, 'dissolve');
    if (tok.dead) return;
    const last = step >= 3;
    this.hud.note(last ? '<span class="dim">The story is over. Not everybody\'s influence has been counted yet.</span>' : '<span class="dim">The council adjourns.</span>');
    this.hud.setKnob(last ? 'THE ENDING' : step === 1 ? 'TEN YEARS LATER' : 'THREE HUNDRED YEARS LATER', true);
    this.hud.onKnob = () => {
      if (tok.dead) return;
      this.room.send({ type: 'ready' });
      this.hud.setKnob(null);
      this.waiting(tok, (x) => x.ready, last ? 'Waiting for everyone…' : 'Time moves on when everyone is ready.');
    };
  }

  private influencePanel(s: GameState, step: Step) {
    const p = el('div', 'panel influence');
    p.appendChild(el('div', 'banner', `INFLUENCE AFTER ${YEARS[step]}`));
    const rows = [...FACTION_IDS].sort((x, y) => s.influence[y] - s.influence[x]);
    for (const f of rows) {
      const ds = s.ledger.filter((e) => e.step === step && e.f === f);
      const delta = ds.reduce((n, e) => n + e.d, 0);
      const r = el('div', `inf-row${f === this.me ? ' me' : ''}`);
      r.style.setProperty('--fc', FACTIONS[f].color);
      r.append(canvasCopy(EMBLEMS[f], 'emb-sm'), el('span', 'inf-name', `${FACTIONS[f].short}<span class="dim small"> ${escapeHtml(this.seatName(f))}</span>`), el('span', 'inf-total', String(s.influence[f])), el('span', `inf-d ${delta > 0 ? 'hl' : delta < 0 ? 'red' : 'dim'}`, `${delta > 0 ? '+' : ''}${delta}`), el('span', 'inf-why dim small', ds.map((e) => `${e.d > 0 ? '+' : ''}${e.d} ${escapeHtml(e.why)}`).join(' · ') || 'No change.'));
      p.appendChild(r);
    }
    return p;
  }

  private seatName(f: FactionId) {
    const seat = this.s!.seats.find((x) => x.faction === f)!;
    return seat.playerId ? seat.name : 'AI';
  }

  // ---- presentation helpers ------------------------------------------------------

  private title(text: string) {
    const t = el('div', 'era-title', text);
    this.stage.overlay.appendChild(t);
    setTimeout(() => t.classList.add('out'), 2600);
    setTimeout(() => t.remove(), 3400);
  }

  // ---- the ending -------------------------------------------------------------

  private async ending(tok: Token) {
    const s = this.s!;
    this.busy = true;
    this.stage.tint = null;
    this.layer.replaceChildren();
    this.hud.setKnob(null);
    this.chatLog.classList.add('hidden-end');
    this.toasts.replaceChildren();
    const end = endingOf(s.path);
    const o = outcomeNo(s.path);
    const bleak = o === 2;
    const where: SceneId = o === 3 || o === 4 ? 'frontier' : 'city';
    this.mode(where, bleak ? 'occupied' : s.path.final);
    await this.show(where, 'black');
    audio.setMood(bleak || s.path.final === 'destroy' ? 'dark' : 'future');
    // The path through the tree.
    const steps = s.outcomes.map((x) => `<span class="path-step"><b>${DECISIONS[x.decision].year}</b> ${optionOf(x.decision, x.result).label}</span>`);
    if (bleak) steps.push(`<span class="path-step"><b>2550</b> ${NO_OPTION.kicker}</span>`);
    const card = el('div', 'panel end-card');
    card.append(el('div', 'end-kicker', `2550 · OUTCOME ${o}`), el('div', 'end-title', end.title), el('div', 'end-epigraph', end.line), el('div', 'path', steps.join('<span class="arrow">→</span>')));
    this.layer.replaceChildren(card);
    audio.sfx(bleak ? 'powerdown' : 'reveal');
    this.hud.note(`<span class="dim">${o === 4 ? 'Click to see who survived, and who holds the most influence.' : bleak ? 'Click to see where everyone stood at the end.' : 'Click to see who holds the most influence in the solar system.'}</span>`);
    await waitInput(this.stage.root, undefined, tok);
    if (tok.dead) return;
    // The winner.
    const st = standings(s);
    const win = st[0];
    const board = el('div', 'panel board winner');
    board.style.setProperty('--fc', bleak ? '#8a8fb0' : FACTIONS[win.faction].color);
    board.append(el('div', 'end-kicker', bleak ? 'NOBODY SURVIVED · WHERE EVERYONE STOOD' : o === 4 ? 'SURVIVED, WITH THE MOST INFLUENCE' : 'MOST INFLUENCE IN THE SOLAR SYSTEM'));
    const head = el('div', 'win-head');
    if (bleak) head.append(el('div', 'win-name', 'NO WINNER<div class="win-who">Influence could not save anyone aboard the Elysium.</div>'));
    else head.append(canvasCopy(EMBLEMS[win.faction], 'emb-md'), el('div', 'win-name', `${FACTIONS[win.faction].name.toUpperCase()}<div class="win-who">${escapeHtml(win.name)}${win.faction === this.me ? ' · YOU' : ''} · ${win.total} influence</div>`));
    board.appendChild(head);
    for (const [i, r] of st.entries()) {
      const row = el('div', `bd-row${r.faction === this.me ? ' me' : ''}`);
      row.style.setProperty('--fc', FACTIONS[r.faction].color);
      const hidden = r.hidden.filter((h) => !h.why.startsWith('Sealed orders')).map((h) => `<span class="${h.d > 0 ? 'hl' : 'red'}">${h.d > 0 ? '+' : ''}${h.d}</span> ${escapeHtml(h.why)}`).join(' · ');
      const fate = o === 2 || o === 4 ? ` <span class="${r.survived ? 'hl' : 'red'}">${r.survived ? 'SURVIVED' : 'DID NOT SURVIVE'}</span>` : '';
      row.classList.toggle('fallen', !r.survived);
      row.append(el('span', 'bd-rank', String(i + 1)), canvasCopy(EMBLEMS[r.faction], 'emb-sm'), el('span', 'bd-name', `${FACTIONS[r.faction].short}<span class="dim small"> ${escapeHtml(r.human ? r.name : 'AI')}</span>`), el('span', 'bd-total', String(r.total)), el('span', 'bd-legacy', `${fate ? `${fate} · ` : ''}<b>Sealed orders: ${r.objectiveTitle}.</b> ${r.met ? '<span class="hl">Carried out.</span>' : 'Not carried out.'} <span class="dim small">${r.public} in public${hidden ? ` · ${hidden}` : ''}</span>`));
      board.appendChild(row);
    }
    this.layer.replaceChildren(board);
    const mine = st.find((r) => r.faction === this.me)!;
    audio.sfx(!bleak && win.faction === this.me ? 'reveal' : 'chord');
    if (!bleak) this.stage.flash = 0.5;
    const verdict = bleak ? 'Nobody survived.'
      : o === 4 ? `${mine.survived ? 'You survived.' : 'You did not survive.'} ${win.faction === this.me ? 'You hold the most influence of anyone left.' : `${escapeHtml(win.name)} holds the most influence of anyone left.`}`
      : win.faction === this.me ? 'You hold the most influence in the solar system.' : `${escapeHtml(win.name)} holds the most influence in the solar system.`;
    this.hud.note(`<span class="dim">${verdict} Click to continue.</span>`);
    await waitInput(this.stage.root, undefined, tok);
    if (tok.dead) return;
    const tr = el('div', 'panel truths no-advance');
    tr.appendChild(el('div', 'banner pink', 'WHAT NOBODY KNEW'));
    const ts = truths(s);
    for (const t of ts.length ? ts : ['Nobody sabotaged anything. Everyone at the table was more honest than they had to be.']) tr.appendChild(el('p', 'truth', t));
    const seen = recordEnding(end.id);
    tr.appendChild(el('div', 'end-kicker', `ENDINGS FOUND · ${seen.filter((x) => ENDING_IDS.includes(x)).length}/${ENDING_IDS.length}`));
    const again = el('button', 'btn primary', '◆ MAIN MENU');
    again.onclick = () => this.exit();
    tr.appendChild(again);
    this.layer.replaceChildren(tr);
    this.hud.clearConsole();
  }
}

function escapeHtml(s: string) { return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!)); }

export function seenEndings(): string[] {
  try { return JSON.parse(localStorage.getItem('elysium.contact') ?? '[]'); } catch { return []; }
}
function recordEnding(id: string) {
  const s = seenEndings();
  if (!s.includes(id)) s.push(id);
  try { localStorage.setItem('elysium.contact', JSON.stringify(s)); } catch { /* ignore */ }
  return s;
}

export type { Speaker };
