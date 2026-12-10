import { moodOf, portraitOf } from '../art/ink/people';
import { audio, type Mood } from '../engine/audio';
import type { Scene, Stage, Transition } from '../engine/stage';
import { ease, tween } from '../engine/tween';
import { CHARACTERS, GIFT_MARK } from '../game/characters';
import { era, waitingOn } from '../game/game';
import { ERA2, INTRO, JUMP2, OUTCOMES, councilFor, finalFor, type Beat as StoryBeat } from '../game/story';
import type { CharId, GameState, Notice, Player, Speaker } from '../game/types';
import { INTERACTIONS, NPCS, hotspotAction, npcEntry, sayLines, variantOf, visibleOpts, type Hotspot, type NpcId } from '../game/world';
import { visibleChat, type ChatMsg, type Room } from '../net/room';
import { preloadAll } from '../world/assets';
import { AREA_ROOM, CHAR_WALKER, ROOM_AREA, VISITORS, crewNow, spotsIn } from '../world/cast';
import { cityScene } from '../world/city';
import { CouncilShot } from '../world/councilShot';
import { frontierScene } from '../world/frontier';
import { orbitScene } from '../world/orbit';
import { AREAS, ShipScene, type Actor, type Target } from '../world/ship';
import { exteriorScene, galaxyScene } from '../world/space';
import type { Sign } from '../world/signs';
import { ChatBox, esc } from './chat';
import { DecisionPanel } from './councilPanel';
import { Token, canvasCopy, el, sleep, waitInput } from './dom';
import { Bubbles, Countdown, discoveryCard, type BubbleSpec } from './fx';
import type { Hud, Line } from './hud';
import { ITEMS, Journal } from './journal';
import { onboarded, onboarding } from './onboarding';
import { ShipMap, towardCouncil, type MapDot } from './shipmap';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyScene = Scene & { p?: any };
type SceneId = 'galaxy' | 'exterior' | 'arrival' | 'city' | 'frontier';

/** Art pixels (480x270) → overlay units (640x360). */
const U = 4 / 3;
/** How long a line said aloud floats over the speaker. */
const BUBBLE_MS = 5000;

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
 * presentation is cancelled and the next one starts.
 *
 *   intro     2240: the visitors arrive (then, the first time, how to play).
 *   explore   2:30 (then 2:00) to walk the ship, talk to the crew and earn
 *             Influence Points; take your seat early and wait in the chamber.
 *   council   the chamber in session: say what you want, stake Influence.
 *   verdict   the votes, the tally, what it did; then time jumps.
 *   final     2550: the crisis, and a decision that is yours alone.
 *   ending    the future, your own fate, and everyone's.
 *
 * The HUD: you (top left), the clock (top centre), the ship map and the chat
 * (bottom left), the dialogue box (bottom centre), and the journal (Tab).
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
  private bubbles = new Bubbles();
  private prompt = el('div', 'prompt hidden');
  private meCard = el('div', 'mecard no-advance hidden');
  private countdown = new Countdown();
  private toasts = el('div', 'toasts');
  private map = new ShipMap();
  private chat = new ChatBox();
  private left = el('div', 'leftcol');
  private journal: Journal;
  private journalOpen = false;
  private modals = 0;
  private busy = false;
  private switching = false;
  private offs: (() => void)[] = [];
  private timers: number[] = [];
  private lastPos = '';
  private lastPosAt = 0;
  private lastRoom = '';
  private lastIP = -1;
  private chatSeen = -1;
  private noticeSeq = 0;
  private baseline = false;
  private saveSeq: () => void;
  private pending = new Map<string, (n: Notice | null) => void>();
  private reveals: Notice[] = [];
  private revealing = false;
  private placed = false;
  private visited = new Set<string>();
  private signCache = new Map<string, Sign[]>();
  /** Lines said aloud at the council table, by player id. */
  private seatSay = new Map<string, { text: string; until: number }>();
  private councilRefresh: (() => void) | null = null;
  /** The open decision's option labels (for automated play-tests only; never shown). */
  panelOpts: string[] = [];
  private helpBefore: HTMLButtonElement['onclick'];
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
    this.ship.signsOf = (a) => this.signs(a);
    this.ship.doorGuard = (d) => (d.to === 'quarters' && !this.meP?.flags.includes('crawl') ? 'The crew quarters are sealed. Somebody welded the door shut from the inside. There must be another way in.' : null);
    this.ship.onRefused = (why) => { this.toast(`<b>Locked.</b> ${esc(why)}`, 'bad'); audio.sfx('glitch'); };
    this.shot.me = room.id;
    this.chat.onSend = (text, to) => this.room.say(text, to);
    this.chat.onOpen = (open) => { if (open) this.ship.releaseKeys(); this.relock(); };
    this.journal = new Journal(() => {
      const s = this.s, me = this.meP;
      if (!s || !me) return null;
      return {
        s, me, priv: this.room.priv, online: (id) => this.room.online(id), isOnline: this.online, nearby: () => this.nearby(),
        send: (a) => this.room.send(a), whisper: (id) => { this.closeJournal(); this.openChat(id); }, close: () => this.closeJournal(),
      };
    });
    this.left.append(this.chat.panel, this.chat.feed, this.map.root);
    this.meCard.addEventListener('click', () => this.toggleJournal());
    this.stage.overlay.replaceChildren(this.layer, this.tags, this.bubbles.root, this.prompt, this.meCard, this.countdown.root, this.toasts, this.left);
    this.hud.menuBtn.onclick = () => this.exit(false);
    this.helpBefore = this.hud.helpBtn.onclick;
    this.hud.helpBtn.onclick = () => void this.withModal(() => onboarding(this.stage.hud));
    this.hud.onSpeak = (line, talking) => this.speak(line, talking);
    const key = (e: KeyboardEvent) => this.key(e);
    window.addEventListener('keydown', key);
    this.unkey = () => window.removeEventListener('keydown', key);
    this.onPtr = (e: PointerEvent) => {
      if (this.current !== 'ship' || this.ship.locked) return;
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
    if (s0) this.loadVisited(s0);
    this.offs.push(this.room.on(() => this.sync()));
    this.timers.push(window.setInterval(() => this.tick(), 100));
    const loop = () => { if (this.timers.length) { this.placeOverlays(); requestAnimationFrame(loop); } };
    requestAnimationFrame(loop);
    void preloadAll();
    // build the painted scenes now, so their plates load before the story needs them
    for (const id of ['galaxy', 'exterior', 'arrival', 'city', 'frontier']) this.scene(id);
    this.sync();
    // for automated play-tests (scripts/*.cjs)
    const v = this as unknown as { busy: boolean; current: string };
    const opts = () => this.panelOpts;
    (window as unknown as { elysiumView: unknown }).elysiumView = { ship: this.ship, room: this.room, get busy() { return v.busy; }, get current() { return v.current; }, get options() { return opts(); } };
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
    this.hud.helpBtn.onclick = this.helpBefore;
    this.hud.clearConsole();
    this.hud.setKnob(null);
    this.closeJournal();
    this.stage.overlay.replaceChildren();
    this.stage.hud.querySelectorAll('.discovery, .onboard-wrap, .vision').forEach((n) => n.remove());
    this.stage.tint = null;
    this.onExit();
  }

  // ---- scenes ---------------------------------------------------------------

  private scene(id: string): AnyScene {
    let sc = this.scenes.get(id);
    if (!sc) {
      sc = (id === 'galaxy' ? galaxyScene()
        : id === 'exterior' ? exteriorScene()
        : id === 'arrival' ? orbitScene()
        : id === 'city' ? cityScene()
        : id === 'frontier' ? frontierScene()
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
    this.relock();
    this.prompt.classList.add('hidden');
    this.tags.replaceChildren();
    this.bubbles.set([]);
    // The Council's box belongs to the chamber (and its close-up) only.
    if (id !== 'shot' && id !== 'closeup') this.layer.querySelectorAll('.decision').forEach((d) => d.remove());
    this.renderMe();
    this.updateMap();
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
    if (this.current !== 'ship') {
      this.current = 'ship';
      this.relock();
      this.renderMe();
      this.updateMap();
      await this.stage.show(this.ship, trans, trans === 'black' ? 0.9 : 0.6);
    }
    if (this.s?.phase.kind !== 'explore' || this.current !== 'ship') return;
    this.busy = false;
    this.relock();
    this.renderMe();
    this.updateKnob();
    audio.setMood(this.shipMood());
    this.showPrompt(this.ship.target);
    void this.runReveals();
  }

  /** Seated early: wait in the chamber as the others arrive. */
  private async toChamber(trans: Transition = 'dissolve') {
    if (this.switching) return;
    this.switching = true;
    try {
      this.layer.replaceChildren();
      this.hud.clearConsole();
      this.seatShot();
      this.shot.absent = this.notSeated();
      audio.setMood('council');
      await this.show('shot', trans);
    } finally { this.switching = false; }
    if (this.s?.phase.kind !== 'explore' || this.current !== 'shot') return;
    this.busy = false;
    this.relock();
    this.updateKnob();
    this.waitNote();
  }

  /** In the waiting chamber: who is still out exploring. */
  private notSeated() {
    const s = this.s!;
    return s.players.filter((p) => !s.ready.includes(p.id) || s.absent.includes(p.id)).map((p) => p.id);
  }

  private waitNote() {
    if (this.current !== 'shot' || this.s?.phase.kind !== 'explore') return;
    const w = waitingOn(this.s).filter((p) => p.id !== this.room.id);
    this.hud.note(`<b>You've taken your seat.</b> ${w.length ? `Waiting for ${w.map((p) => esc(p.name)).join(', ')}.` : 'Everyone is here.'}<br><span class="dim">The Council convenes when everyone is seated, or when the clock runs out. Press <b>T</b> to talk.</span>`);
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

  /** Walking is allowed aboard, exploring, with nothing else in the way. */
  private relock() {
    const free = this.current === 'ship' && this.s?.phase.kind === 'explore' && !this.busy && !this.seated && !this.chat.isOpen && !this.journalOpen && this.modals === 0;
    this.ship.locked = !free;
    if (!free) this.prompt.classList.add('hidden');
  }

  private sync() {
    const s = this.s;
    if (!s) return;
    if (!this.visited.size) this.loadVisited(s);
    this.syncCast(s);
    this.ship.mood = variantOf(s) === 'B' && s.phase.kind === 'explore' ? 'alert' : 'calm';
    this.renderMe();
    this.handleChat();
    this.handleNotices();
    if (this.journalOpen) this.journal.render();
    const key = s.phase.kind + ('era' in s.phase ? s.phase.era : '');
    if (key !== this.phaseKey) {
      this.phaseKey = key;
      this.tok.kill();
      this.tok = new Token();
      this.layer.replaceChildren();
      this.hud.clearConsole();
      this.chat.close();
      this.hud.setKnob(null);
      this.closeJournal();
      this.councilRefresh = null;
      this.signCache.clear();
      for (const r of this.pending.values()) r(null);
      this.pending.clear();
      void this.present(s, this.tok).catch((e) => console.error(e));
      return;
    }
    if (s.phase.kind === 'explore' && !this.switching) {
      if (this.seated && this.current === 'ship' && !this.busy) void this.toChamber('dissolve');
      else if (!this.seated && this.current === 'shot') void this.toShip('dissolve');
      else if (this.current === 'shot') { this.shot.absent = this.notSeated(); this.waitNote(); }
      else if (this.current === 'ship' && !this.busy) this.updateKnob();
    }
    this.councilRefresh?.();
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

  /** Ten times a second: tell everyone where you are; place the others; run the clock and the map. */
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
    // the clock: two and a half minutes aboard the first time, two the second, then the Council
    const ph = s.phase;
    if (ph.kind === 'explore' && (this.current === 'ship' || this.current === 'shot')) {
      this.countdown.show(s.deadline != null ? s.deadline - this.room.hostNow() : null,
        s.players.map((p) => ({ color: CHARACTERS[p.char].color, seated: s.ready.includes(p.id), name: p.name })));
    } else this.countdown.hide();
    this.updateMap();
  }

  private updateMap() {
    const onShip = this.current === 'ship' && this.s?.phase.kind === 'explore';
    this.map.root.classList.toggle('hidden', !onShip);
    // off the ship the chat sits top left, clear of the box at the bottom
    this.left.classList.toggle('up', !onShip);
    // in the chamber every word is a bubble over its speaker's seat: no second copy
    this.left.classList.toggle('chamber', this.current === 'shot');
    if (!onShip) return;
    const locked = new Set<string>();
    if (!this.meP?.flags.includes('crawl')) locked.add('quarters');
    const dots: MapDot[] = [];
    for (const a of this.ship.actors) if (a.peer) dots.push({ area: a.area, x: a.x, color: a.color });
    dots.push({ area: this.ship.area, x: this.ship.me.x, color: CHARACTERS[this.me].color, me: true });
    this.map.update(this.ship.area, this.visited, locked, dots);
  }

  private loadVisited(s: GameState) {
    try { for (const a of JSON.parse(localStorage.getItem(`elysium.seen.${this.room.code}.${s.seed}`) ?? '[]') as string[]) this.visited.add(a); } catch { /* */ }
  }
  private saveVisited() {
    try { if (this.s) localStorage.setItem(`elysium.seen.${this.room.code}.${this.s.seed}`, JSON.stringify([...this.visited])); } catch { /* */ }
  }

  /** Every frame: name tags and speech bubbles follow the people they belong to. */
  private placeOverlays() {
    const now = performance.now();
    const list: BubbleSpec[] = [];
    if (this.current === 'ship') {
      const tg = this.ship.target;
      const here = this.ship.actors.filter((a) => a.area === this.ship.area);
      const want = here.filter((a) => a.peer || (tg?.kind === 'actor' && tg.actor === a));
      while (this.tags.childElementCount < want.length) this.tags.appendChild(el('div', 'name-tag'));
      while (this.tags.childElementCount > want.length) this.tags.lastChild!.remove();
      want.forEach((a, i) => {
        const t = this.tags.children[i] as HTMLElement;
        const [x, y] = this.ship.screenOf(a);
        if (t.textContent !== a.name) t.textContent = a.name;
        t.style.setProperty('--fc', a.color);
        t.classList.toggle('peer', !!a.peer);
        t.style.left = `calc(var(--u) * ${(x * U).toFixed(1)})`;
        t.style.top = `calc(var(--u) * ${((y - this.headroom(a.who)) * U).toFixed(1)})`;
      });
      if (tg && !this.ship.locked) this.prompt.style.left = `calc(var(--u) * ${((tg.x - this.ship.cam) * U).toFixed(1)})`;
      for (const a of [...here, this.ship.me]) {
        if (!a.bubble || a.bubble.until < now) continue;
        const [x, y] = this.ship.screenOf(a);
        list.push({ key: a.key, x: x * U, y: (y - this.headroom(a.who) - 9) * U, text: a.bubble.text, color: a.color });
      }
    } else {
      if (this.tags.childElementCount) this.tags.replaceChildren();
      if (this.current === 'shot' && this.s) {
        for (const p of this.s.players) {
          const b = this.seatSay.get(p.id);
          if (!b || b.until < now || this.shot.absent.includes(p.id)) continue;
          const [x, y] = this.shot.headOf(p.id, this.stage.time);
          // alternate seats speak from a little higher, so neighbours never overlap
          const lift = this.shot.seatRank(p.id) % 2 === 1 ? 40 : 0;
          list.push({ key: p.id, x: x * U, y: (y - 4) * U, text: b.text, color: CHARACTERS[p.char].color, lift, narrow: true });
        }
      }
    }
    this.bubbles.set(list);
  }

  /** How far above the head a tag sits (tall and floating sprites). */
  private headroom(who: string) { return who === 'oru' || who === 'shroom' ? 12 : who === 'zib' || who === 'pip' ? -14 : 2; }

  private showPrompt(t: Target | null) {
    if (!t || this.ship.locked || this.current !== 'ship') { this.prompt.classList.add('hidden'); return; }
    this.prompt.innerHTML = `<b>E</b> ${t.verb} <span>${esc(t.label)}</span>`;
    this.prompt.classList.remove('hidden');
  }

  private enteredArea(a: string) {
    const room = AREA_ROOM[a];
    if (room && room !== this.lastRoom && this.s?.phase.kind === 'explore') { this.lastRoom = room; this.room.send({ type: 'room', room }); }
    if (!this.visited.has(a)) { this.visited.add(a); this.saveVisited(); }
    if (this.current !== 'ship') return;
    const d = AREAS[a];
    this.toast(`<b>${d.name}</b> <span class="dim">${d.deck}</span>`, 'place');
    this.updateKnob();
  }

  /** Signs on the walls: which way to the Council Chamber. */
  private signs(area: string): Sign[] {
    if (this.s?.phase.kind !== 'explore') return [];
    let list = this.signCache.get(area);
    if (!list) {
      list = [];
      const d = towardCouncil(area);
      if (d) {
        if (d.kind !== 'edge') list.push({ x: d.x, dir: 'u', label: 'COUNCIL' });
        for (let x = 170; x < AREAS[area].w - 60; x += 330) if (Math.abs(x - d.x) > 110) list.push({ x, dir: x < d.x ? 'r' : 'l', label: 'COUNCIL' });
      }
      this.signCache.set(area, list);
    }
    return list;
  }

  private year() {
    const k = this.s?.phase.kind;
    return k === 'final' || k === 'ending' ? 2550 : this.s && era(this.s) === 2 ? 2250 : 2240;
  }

  /** You, top left: portrait, name, Influence. Click it for the journal. */
  private renderMe() {
    const s = this.s, p = this.meP;
    const k = s?.phase.kind;
    const show = !!s && !!p && k !== 'lobby' && k !== 'intro' && k !== 'ending' && this.current !== '' && this.current !== 'galaxy';
    this.meCard.classList.toggle('hidden', !show);
    if (!show || !p) return;
    const d = CHARACTERS[p.char];
    if (!this.meCard.firstChild) {
      this.meCard.style.setProperty('--fc', d.color);
      this.meCard.title = 'Your journal (Tab)';
      this.meCard.append(canvasCopy(portraitOf(p.char, {}, 64), 'mc-portrait'), el('div', 'mc-body'));
    }
    const body = this.meCard.querySelector('.mc-body')!;
    const html = `<div class="mc-name">${esc(p.name)}</div><div class="mc-char">${d.name} · ${this.year()}</div><div class="mc-ip"><b>${p.pp}</b> Influence</div><div class="mc-keys"><kbd>Tab</kbd> journal <kbd>T</kbd> chat</div>`;
    if (body.innerHTML !== html) body.innerHTML = html;
    if (this.lastIP >= 0 && p.pp > this.lastIP) {
      const pop = el('div', 'mc-pop', `+${p.pp - this.lastIP}`);
      this.meCard.appendChild(pop);
      setTimeout(() => pop.remove(), 1600);
    }
    this.lastIP = p.pp;
  }

  /** The pill button aboard: get to the council in one click, then sit; or leave the seat. */
  private updateKnob() {
    const s = this.s;
    if (this.busy || !s || s.phase.kind !== 'explore') return;
    if (this.seated) {
      this.hud.setKnob('LEAVE SEAT');
      this.hud.onKnob = () => this.room.send({ type: 'ready', on: false });
      return;
    }
    if (this.current !== 'ship') return;
    this.relock();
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
    this.relock();
  }

  private toast(html: string, cls = '') {
    const t = el('div', `toast ${cls}`, html);
    this.toasts.appendChild(t);
    setTimeout(() => t.classList.add('out'), cls === 'place' ? 1800 : 5000);
    setTimeout(() => t.remove(), cls === 'place' ? 2400 : 5600);
    while (this.toasts.childElementCount > 3) this.toasts.firstChild!.remove();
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
    const pp = n.pp ? `<b class="${n.pp > 0 ? 'ok' : 'red'}">${n.pp > 0 ? '+' : ''}${n.pp} IP</b> ` : '';
    this.toast(`${pp}<b>${esc(n.text)}</b>${n.lines?.length ? ` <span class="dim">${esc(n.lines.join(' '))}</span>` : ''}`, n.kind === 'penalty' ? 'bad' : n.kind === 'alliance' ? 'ally' : '');
    audio.sfx(n.kind === 'penalty' ? 'glitch' : n.kind === 'alliance' ? 'radio' : n.kind === 'reward' || n.kind === 'ability' ? 'reveal' : 'blip');
    if (n.kind === 'penalty' && (n.pp ?? 0) < 0 && this.current !== 'shot') this.stage.shake = 0.6;
  }

  /** The hidden gift wakes, the first time you walk the ship. */
  private async runReveals() {
    if (this.revealing || this.current !== 'ship' || this.busy || this.modals || !this.reveals.length) return;
    this.revealing = true;
    while (this.reveals.length) {
      const n = this.reveals.shift()!;
      const d = CHARACTERS[this.me];
      this.stage.flash = 0.5;
      await this.withModal(() => discoveryCard(this.stage.hud, {
        kicker: 'A HIDDEN GIFT AWAKENS', title: `${GIFT_MARK[this.me]} ${n.text}`, text: n.lines?.join(' ') ?? '', pts: 0,
        color: d.color, kind: 'gift', hold: true, portrait: canvasCopy(portraitOf(this.me, {}, 96)),
        foot: `Only you know this. Look for ${GIFT_MARK[this.me]} in what you can do.`,
      }));
    }
    this.revealing = false;
  }

  private handleChat() {
    const list = visibleChat(this.room);
    const top = list.reduce((m, c) => Math.max(m, c.seq), 0);
    if (this.chatSeen < 0) { for (const c of list.slice(-40)) this.heard(c, false); this.chatSeen = top; return; }
    for (const c of list) if (c.seq > this.chatSeen) this.heard(c, true);
    this.chatSeen = Math.max(this.chatSeen, top);
  }

  private heard(c: ChatMsg, live: boolean) {
    const color = c.char ? CHARACTERS[c.char].color : '#caa9f3';
    const toName = c.to ? (c.to === this.room.id ? 'you' : this.s?.players.find((p) => p.id === c.to)?.name ?? '?') : null;
    this.chat.add({ name: c.name, color, text: c.text, to: c.to && c.from ? toName : null, kind: c.to ? 'whisper' : c.from ? undefined : 'ai' }, live);
    if (!live) return;
    if (!c.to && c.from) {
      const until = performance.now() + BUBBLE_MS;
      const who = c.from === this.room.id ? this.ship.me : this.ship.actors.find((a) => a.peer && a.key === c.from);
      if (who) who.bubble = { text: c.text, until };
      this.seatSay.set(c.from, { text: c.text, until });
    }
    if (c.from !== this.room.id) audio.sfx('blip', 1.3);
  }

  // ---- keys, chat, journal ----------------------------------------------------

  private key(e: KeyboardEvent) {
    if (e.target instanceof HTMLInputElement || e.defaultPrevented) return;
    if (e.code === 'Tab') { e.preventDefault(); if (!this.modals) this.toggleJournal(); return; }
    if (e.code === 'Escape') { this.closeJournal(); return; }
    if ((e.code === 'KeyT' || e.code === 'Enter') && !e.repeat && this.canChat(e.code === 'Enter')) {
      e.preventDefault();
      this.openChat(null);
    }
  }

  /** Talking is allowed in the game whenever nothing else is asking for that key. */
  private canChat(enter: boolean) {
    const k = this.s?.phase.kind;
    if (!k || k === 'lobby' || this.modals || this.chat.isOpen) return false;
    if (this.hud.console.querySelector('.choices')) return false;
    // Enter also continues dialogue: it opens the chat only when nothing is waiting for it.
    if (enter && this.hud.busy) return false;
    return true;
  }

  private openChat(to: string | null) {
    const name = to ? this.s?.players.find((p) => p.id === to)?.name ?? '' : '';
    this.chat.open(to, name);
  }

  private toggleJournal() {
    if (this.journalOpen) { this.closeJournal(); return; }
    if (!this.s || !this.meP) return;
    this.journalOpen = true;
    this.chat.close();
    this.stage.hud.appendChild(this.journal.root);
    this.journal.render();
    this.relock();
    audio.sfx('select');
  }
  private closeJournal() {
    if (!this.journalOpen) return;
    this.journalOpen = false;
    this.journal.root.remove();
    this.relock();
    this.showPrompt(this.ship.target);
  }

  /** Other delegates in my room right now (for Nix). */
  private nearby() {
    const s = this.s;
    if (!s) return [];
    const room = AREA_ROOM[this.ship.area];
    return s.players.filter((p) => p.id !== this.room.id && this.room.positions.get(p.id)?.room === room && Date.now() - (this.room.positions.get(p.id)?.at ?? 0) < 30_000);
  }

  /** Something on top of everything (how to play, a discovery): the ship waits. */
  private async withModal<T>(fn: () => Promise<T>): Promise<T> {
    this.modals++;
    this.chat.close();
    this.relock();
    try { return await fn(); } finally {
      this.modals--;
      this.relock();
      if (!this.modals && this.current === 'ship' && !this.busy) { this.showPrompt(this.ship.target); void this.runReveals(); }
    }
  }

  // ---- interacting aboard ---------------------------------------------------

  private async modal(fn: (tok: Token) => Promise<void>) {
    if (this.busy) return;
    this.busy = true;
    this.relock();
    this.hud.setKnob(null);
    const tok = this.tok;
    try { await fn(tok); } finally {
      for (const a of this.ship.actors) a.hold = false;
      if (this.current === 'ship' && tok === this.tok) {
        this.hud.clearConsole();
        this.busy = false;
        this.relock();
        this.showPrompt(this.ship.target);
        this.updateKnob();
        if (this.seated) void this.toChamber('dissolve');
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
      for (const f of feed.length ? feed : [{ text: 'NOTICE: The Council convenes when the clock runs out, or sooner if every delegate is seated. Do not be late. — ELY' }]) await this.hud.caption(f.text, tok);
    });
    const h = (t.spot as { hot?: Hotspot }).hot;
    if (h) return this.modal((tok) => this.trigger(h, tok, t.label));
  }

  private async trigger(h: Hotspot, tok: Token, label: string) {
    const s = this.s!, p = this.meP!;
    if (h.vent && p.flags.includes('crawl')) { this.ship.place('quarters', 'main'); return; }
    const id = hotspotAction(s, p, h);
    if (id) await this.perform(id, null, tok, label);
    else for (const l of h.look ?? ['Nothing interesting.']) { await this.hud.caption(l, tok); if (tok.dead) return; }
    if (h.vent && this.meP?.flags.includes('crawl') && !tok.dead) this.ship.place('quarters', 'main');
  }

  /** Send an interaction to the host, tell what happened, and celebrate what you found. */
  private async perform(id: string, speaker: Speaker | null, tok: Token, subject: string) {
    const n = await this.ask(id);
    if (tok.dead) return;
    if (!n) { await this.hud.caption('…the ship seems not to hear you. (Connection slow? Try again.)', tok); return; }
    if (n.kind === 'reject') { await this.hud.caption(n.text, tok); return; }
    if (n.kind === 'ability') { this.stage.flash = 0.4; audio.sfx('chord'); }
    if (n.kind === 'penalty') this.notice({ ...n, lines: [] });
    for (const l of n.lines ?? []) {
      if (speaker) await this.hud.say({ who: speaker, text: l.replace(/^["“]|["”]$/g, '') }, tok);
      else await this.hud.caption(l, tok);
      if (tok.dead) return;
    }
    const it = INTERACTIONS[id];
    const item = it?.give?.length ? ITEMS[it.give[0]] ?? { name: it.give[0], icon: '◆', desc: '' } : null;
    const pts = n.pp ?? 0;
    if (pts <= 0 && n.kind !== 'ability' && !item) return;
    this.hud.clearConsole();
    await this.withModal(() => discoveryCard(this.stage.hud, {
      kicker: n.kind === 'ability' ? `${GIFT_MARK[this.me]} YOUR GIFT · ${n.text}` : pts > 0 ? n.text || 'DISCOVERY' : 'NEW ITEM',
      title: item?.name ?? subject,
      text: it?.journal ?? item?.desc ?? '',
      pts: Math.max(0, pts),
      color: CHARACTERS[this.me].color,
      kind: n.kind === 'ability' ? 'gift' : 'find',
      icon: item?.icon,
    }));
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
      const pick = await this.hud.choose(`<b>${esc(def.name)}</b> ${esc(last)}`, opts.map((o, i) => ({ id: String(i), label: esc(o.label) })), tok);
      if (pick === null || tok.dead) return;
      const o = opts[Number(pick)];
      if (!o.act && !o.go && !o.reply) return; // goodbye
      for (const r of o.reply ?? []) { await this.hud.say({ who: def.speaker, text: r }, tok); if (tok.dead) return; }
      if (o.act) { await this.perform(o.act, def.speaker, tok, def.name); await sleep(150); }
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
        ...(o.id.startsWith('bot-') ? [] : [{ id: 'whisper', label: `Whisper to ${esc(o.name)}.` }]),
        ...(priv?.offersIn.includes(o.id) ? [{ id: 'accept', label: 'Accept their secret alliance.' }] : priv?.allies.includes(o.id) || priv?.offersOut.includes(o.id) ? [] : [{ id: 'offer', label: 'Propose a secret alliance.' }]),
        ...(this.me === 'nix' && p.stoleEra !== era(s) ? [{ id: 'steal', label: '✂ Pick their pocket.' }] : []),
        { id: 'bye', label: 'Never mind.' },
      ];
      const pick = await this.hud.choose(`<b>${esc(o.name)}</b> <span class="dim">${CHARACTERS[o.char].name}</span>`, opts, tok);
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

  /** 2240: the visitors arrive. The first time, how to play. */
  private async intro(tok: Token) {
    this.busy = true;
    audio.setMood('space');
    if (!this.s!.ready.includes(this.room.id)) {
      await this.skippable(INTRO, tok, 'black');
      if (tok.dead) return;
      if (!onboarded()) {
        this.hud.clearConsole();
        await this.withModal(() => onboarding(this.stage.hud));
        if (tok.dead) return;
      }
    } else await this.show('exterior', 'black');
    if (tok.dead) return;
    this.room.send({ type: 'ready' });
    this.waiting(tok, 'The delegates are waking up.');
  }

  /** "Waiting for …" in the dialogue box until the phase moves on. */
  private waiting(tok: Token, head: string) {
    const draw = () => {
      if (tok.dead) { clearInterval(iv); return; }
      const w = waitingOn(this.s!).filter((p) => p.id !== this.room.id);
      this.hud.note(`${head}<br><span class="dim">${w.length ? `Waiting for ${w.map((p) => esc(p.name)).join(', ')}.` : 'Everyone is ready.'}</span>`);
    };
    const iv = setInterval(draw, 500);
    draw();
  }

  /** Aboard: a few minutes to walk, talk and earn Influence; then the Council. */
  private async explore(e: 1 | 2, tok: Token) {
    const s = this.s!;
    const p = this.meP!;
    if (!this.placed || (this.ship.area === 'council' && !this.seated)) {
      // Everyone wakes in the concourse, the ship's crossroads (a reload puts you back where you were).
      const area = this.placed || p.room === 'hall' ? 'concourse' : ROOM_AREA[p.room] ?? 'concourse';
      this.placed = true;
      if (area === 'council') this.ship.place('council', 300 + s.players.indexOf(p) * 30, 'd');
      else this.ship.place(area, area === 'concourse' ? 470 + s.players.indexOf(p) * 22 : 300, 'd');
    }
    this.lastRoom = AREA_ROOM[this.ship.area];
    this.room.send({ type: 'room', room: this.lastRoom as Player['room'] });
    this.busy = false;
    if (this.seated) await this.toChamber('black');
    else await this.toShip('black');
    if (tok.dead) return;
    this.title(e === 1 ? '2240 · Aboard the Elysium' : `2250 · ${s.branch === 'A' ? 'The New Neighbours' : 'The Space Race'}`);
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

  private waitText() {
    const w = waitingOn(this.s!).filter((p) => p.id !== this.room.id);
    return w.length ? `Waiting for ${w.map((p) => esc(p.name)).join(', ')}. Nobody sees a vote until every vote is in. Press <b>Esc</b>, then <b>T</b> to talk.` : 'Counting…';
  }

  /** The council in session: say what you want, stake Influence, in secret. */
  private async council(e: 1 | 2, tok: Token) {
    const s = this.s!;
    const def = councilFor(s, e);
    this.busy = true;
    this.seatShot();
    this.shot.alert = e === 2 && s.branch === 'B';
    audio.setMood('council');
    await this.show('shot', 'black');
    if (tok.dead) return;
    this.hud.clearConsole();
    this.hud.setKnob(null);
    this.title(`${def.year} · The Council is in session`);
    this.panelOpts = def.options.map((o) => o.label);
    const panel = new DecisionPanel({
      kicker: `${def.title} · ${def.year}`,
      question: def.question,
      options: def.options,
      key: def.key,
      stake: { pp: () => this.meP?.pp ?? 0, start: Math.max(1, Math.ceil((this.meP?.pp ?? 0) / 2)) },
      visions: this.me === 'vera' ? def.visions : null,
      mark: GIFT_MARK.vera,
      tally: () => this.room.priv?.tally ?? null,
      mine: () => this.room.priv?.myVote ?? null,
      waiting: () => this.waitText(),
      onLean: (o) => this.room.send({ type: 'lean', option: o }),
      onCast: (o, pts) => { this.room.send({ type: 'vote', option: o, points: pts }); this.stage.flash = 0.3; },
      onVision: (t) => void this.vision(t, tok),
      onChat: (t) => this.room.say(t, null),
    });
    this.layer.replaceChildren(panel.root);
    this.councilRefresh = () => {
      const st = this.s!;
      if (st.phase.kind !== 'council') return;
      this.shot.absent = [...st.absent];
      for (const id of st.ready) this.shot.lit[id] ??= this.stage.time;
      panel.render();
    };
    this.councilRefresh();
    setTimeout(() => { if (!tok.dead && !this.chat.isOpen) panel.focus(); }, 400);
  }

  private async vision(text: string, tok: Token) {
    const v = el('div', 'vision no-advance', `<div class="vision-k">${GIFT_MARK.vera} VERA SEES…</div><div class="vision-t">${esc(text)}</div><div class="vision-f">click to close</div>`);
    this.stage.hud.appendChild(v);
    this.stage.glitch = 0.6;
    audio.sfx('glitch');
    await new Promise<void>((r) => {
      const done = () => { clearInterval(iv); r(); };
      v.addEventListener('pointerdown', done, { once: true });
      const iv = setInterval(() => { if (tok.dead) done(); }, 200);
    });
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
        tag.append(el('span', 'rv-name', esc(p.name)), el('span', 'rv-choice', v ? `${esc(label(v.option))} · ${v.points} IP` : 'Did not vote'));
        tags.appendChild(tag);
        this.shot.lit[p.id] = this.stage.time;
        audio.sfx('blip', 0.7 + s.players.indexOf(p) * 0.15);
        await sleep(650);
      }
      if (tok.dead) return;
      const max = Math.max(1, ...Object.values(rec.totals));
      const rows = def.options.map((o) => `<div class="tot-row${o.id === rec.winner ? ' win' : ''}"><span class="tot-label">${esc(o.label)}</span><span class="tot-bar"><i style="width:${(rec.totals[o.id] / max) * 100}%"></i></span><span class="tot-n">${rec.totals[o.id]} IP · ${rec.voters[o.id]} vote${rec.voters[o.id] === 1 ? '' : 's'}</span></div>`).join('');
      const banner = el('div', 'panel result-banner', `<div class="end-kicker">${def.year} · The Council has decided</div><div class="end-title">${esc(label(rec.winner))}</div>${rows}${rec.tiebreak ? `<div class="tiebreak">⚖ ${esc(rec.tiebreak.text)}</div>` : ''}${rec.notes.map((n) => `<div class="dim small">${esc(n)}</div>`).join('')}`);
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
    this.hud.clearConsole();
    this.panelOpts = f.options.map((o) => o.label);
    const panel = new DecisionPanel({
      kicker: `${f.title} · 2550`,
      question: f.question,
      options: f.options,
      key: s.second ?? 'A1',
      final: true,
      visions: this.me === 'vera' ? f.visions : null,
      mark: GIFT_MARK.vera,
      mine: () => { const m = this.room.priv?.myFinal; return m ? { option: m } : null; },
      waiting: () => { const w = waitingOn(this.s!).filter((p) => p.id !== this.room.id); return w.length ? `Waiting for ${w.map((p) => esc(p.name)).join(', ')}.` : 'Everyone has decided.'; },
      onCast: (o) => { this.room.send({ type: 'final', choice: o }); this.stage.flash = 0.3; },
      onVision: (t) => void this.vision(t, tok),
      onChat: (t) => this.room.say(t, null),
    });
    this.layer.replaceChildren(panel.root);
    this.councilRefresh = () => { if (this.s?.phase.kind === 'final') panel.render(); };
    setTimeout(() => { if (!tok.dead && !this.chat.isOpen) panel.focus(); }, 400);
  }

  private title(text: string) {
    const t = el('div', 'era-title', esc(text));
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
    this.toasts.replaceChildren();
    const [where, mode] = END_SCENE[`${sec}:${res.outcome}`] ?? END_SCENE[res.outcome] ?? ['city', 'flourish'];
    this.mode(where, mode);
    const mine = res.endings[this.room.id];
    await this.show(where, 'white');
    audio.setMood(mine?.mood === 'light' ? 'future' : mine?.mood === 'dark' ? 'dark' : 'space');
    const path = s.councils.map((c) => councilFor({ ...s, branch: c.era === 2 ? s.branch : null } as GameState, c.era).options.find((o) => o.id === c.winner)?.label ?? c.winner);
    const card = el('div', 'panel end-card');
    card.append(el('div', 'end-kicker', '2550 · What the Council became'), el('div', 'end-title', esc(res.name)), el('div', 'end-epigraph', esc(res.text)),
      el('div', 'path', [...path.map((p, i) => `<span class="path-step"><b>${i === 0 ? 2240 : 2250}</b> ${esc(p)}</span>`), `<span class="path-step"><b>2550</b> ${esc(OUTCOMES[sec].names[res.outcome] ?? '')}</span>`].join('<span class="arrow">→</span>')));
    this.layer.replaceChildren(card);
    audio.sfx('reveal');
    this.hud.note('<span class="dim">Click to see your own ending.</span>');
    await waitInput(this.stage.root, undefined, tok);
    if (tok.dead) return;
    if (mine) {
      const own = el('div', `panel end-card mood-${mine.mood}`);
      own.style.setProperty('--fc', CHARACTERS[this.me].color);
      own.append(el('div', 'end-kicker', 'Your ending'), canvasCopy(portraitOf(this.me, {}, 96), 'card-portrait'), el('div', 'end-title', esc(mine.title)));
      this.layer.replaceChildren(own);
      if (mine.mood === 'dark') this.stage.tint = '#200810';
      for (const l of mine.lines) { own.appendChild(el('p', 'end-epigraph', esc(l))); audio.sfx('tick'); await sleep(700); if (tok.dead) return; }
      this.hud.note('<span class="dim">Click to see what became of everyone.</span>');
      await waitInput(this.stage.root, undefined, tok);
      this.stage.tint = null;
      if (tok.dead) return;
    }
    const f = finalFor(s);
    const board = el('div', 'panel board no-advance');
    board.append(el('div', 'end-kicker', 'The delegates of the Elysium'));
    for (const [i, p] of [...s.players].sort((a, b) => b.earned - a.earned).entries()) {
      const e = res.endings[p.id];
      const ch = s.finals?.[p.id];
      const row = el('div', `bd-row${p.id === this.room.id ? ' me' : ''}`);
      row.style.setProperty('--fc', CHARACTERS[p.char].color);
      row.append(el('span', 'bd-rank', String(i + 1)), canvasCopy(portraitOf(p.char, {}, 48), 'bd-portrait'), el('span', 'bd-name', `${esc(p.name)}<small>${CHARACTERS[p.char].name}</small>`), el('span', 'bd-total', `${p.earned}<small>IP</small>`),
        el('span', 'bd-legacy', `<b>${esc(e?.fate ?? '')}</b> <span class="dim">${esc(f.options.find((o) => o.id === ch)?.label ?? 'Not present')}</span>`));
      board.appendChild(row);
    }
    const name = (id: string) => esc(s.players.find((p) => p.id === id)?.name ?? '?');
    if (s.players.length > 1) board.append(el('div', 'dim small', res.alliances.length ? `Secret alliances: ${res.alliances.map(([a, b]) => `${name(a)} & ${name(b)}`).join(' · ')}` : 'No secret alliances were made.'));
    const again = el('button', 'btn primary', 'Main menu');
    again.onclick = () => this.exit(true);
    board.append(again);
    this.layer.replaceChildren(board);
    this.hud.note('<b>The story is over.</b> <span class="dim">Other choices lead to other futures: four worlds and many endings.</span>');
  }
}
