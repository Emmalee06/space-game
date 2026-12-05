import { EMBLEMS } from '../art/characters';
import { councilScene, seatHead, warmCast } from '../art/hd/council';
import { mapHD, nodeRadius } from '../art/ink/map';
import { corridorHD, gardenHD } from '../art/ink/interior';
import { mireHD } from '../art/ink/mire';
import { moodOf } from '../art/ink/people';
import { europaHD, exteriorHD, futureHD, galaxyHD, launchHD, orbitHD } from '../art/ink/space';
import { WALKER_INFO, warmWalkers, type WalkerId } from '../art/ink/walkers';
import { audio, type Mood } from '../engine/audio';
import type { Scene, Stage, Transition } from '../engine/stage';
import { ease, tween } from '../engine/tween';
import { Explore, type Npc, type Target } from '../explore/explore';
import { AREAS, type AreaId } from '../explore/layout';
import { ENVOY_OF, FACTION_OF, castFor, placeFor, talk, useSpot, type CastKey, type Memory } from '../explore/world';
import { eventFor } from '../game/events';
import { FACTIONS } from '../game/factions';
import { ENDINGS, computeFuture, pickEnding, standings, truths, vignettes } from '../game/future';
import { NODE_DEF, controller } from '../game/map';
import { ORDER_DEFS, ORDER_KINDS, orderProblem } from '../game/orders';
import type { FactionId, GameState, Line, NodeId, Order, Speaker } from '../game/types';
import { FACTION_IDS, ORDERS_PER_TURN } from '../game/types';
import type { ChatMsg, Room } from '../net/room';
import { Token, canvasCopy, el, sleep, waitInput } from './dom';
import { envoyTalker, type Hud, type Talker } from './hud';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyScene = Scene & { p?: any; cam?: { x: number; y: number; z: number }; ui?: any; hit?: (x: number, y: number) => NodeId | null };

/** Map rules coordinates (480x270) to overlay units (640x360). */
const MU = 4 / 3;

/**
 * One player's view of the shared game. You are your power's envoy aboard
 * the ark Elysium: you walk its decks, talk to the crew and the other
 * envoys, read its terminals, and go to the council chamber when a crisis
 * comes. The Room supplies authoritative state; when the phase changes the
 * running presentation is cancelled and the next one starts.
 *
 *   intro          cutscene, then you come aboard; enter the council when ready
 *   event          a crisis: explore, lobby envoys, then take your seat and answer
 *   event-result   everyone is called to the chamber for the reveal and its fallout
 *   command        directives at the Command Centre war table; pacts with envoys
 *   command-result the dispatches come in
 *   future         a thousand years later
 */
export class GameView {
  private scenes = new Map<string, AnyScene>();
  private current = '';
  private tok = new Token();
  private phaseKey = '';
  private labels = el('div', 'map-labels hidden');
  private inspector = el('div', 'inspector panel hidden');
  private ticker = el('div', 'ticker');
  private layer = el('div', 'vp-layer');
  private objective = el('div', 'objective no-advance');
  private tools = el('div', 'tools no-advance');
  private chatIn = el('input', 'chat-in hidden') as HTMLInputElement;
  private journalEl: HTMLElement | null = null;
  private explore: Explore;
  private mem: Memory = { talks: {}, seen: new Set() };
  private queued: Order[] = [];
  private submittedLocal = false;
  /** Answered this crisis (from the seat). */
  private voted = false;
  private readySent = false;
  /** Something modal is running (conversation, terminal, session). */
  private busy = false;
  private goal = '';
  private off: () => void;
  private timers: number[] = [];
  private lastPos = '';
  private lastPosAt = 0;
  private nextBark = 0;
  private warned = 0;
  private introSeen = false;

  constructor(private stage: Stage, private hud: Hud, private room: Room, private onExit: () => void) {
    const me = this.me!;
    this.explore = new Explore(ENVOY_OF[me] as WalkerId, stage.hud);
    stage.overlay.replaceChildren(this.labels, this.layer, this.inspector, this.ticker);
    stage.hud.append(this.objective, this.tools, this.chatIn);
    this.buildTools();
    hud.menuBtn.onclick = () => { if (confirm('Leave this game?')) this.exit(); };
    hud.onSpeak = (line, talking) => this.speak(line, talking);
    warmCast();
    warmWalkers(['varga', 'halloran', 'quill', 'oru', 'lumen', 'kite', 'ilse', 'bram', 'tamsin', 'dov', 'nim', 'pell']);
    this.explore.onUse = (t) => void this.use(t);
    this.explore.onArea = (a) => this.enteredArea(a);
    this.explore.place('concourse', this.near(1560), -1);
    this.off = room.on(() => this.sync());
    room.onChat = (c) => this.heard(c);
    this.timers.push(window.setInterval(() => this.tick(), 125));
    const keys = (e: KeyboardEvent) => this.key(e);
    window.addEventListener('keydown', keys);
    this.timers.push(-1);
    this.unkey = () => window.removeEventListener('keydown', keys);
    // Debug/test hook: lets automated playtests read the shared state.
    (window as unknown as { __elysium: unknown }).__elysium = { room, view: this };
    this.stage.overlay.addEventListener('pointermove', (e) => this.hover(e));
    this.sync();
  }

  private unkey: () => void;
  private get s(): GameState | null { return this.room.state; }
  private get me(): FactionId | null { return this.room.myFaction; }
  private get online() { return this.room.transport.label !== 'offline'; }
  private hostNowToLocal(t: number) { return t - this.room.clockOffset; }

  exit() {
    this.tok.kill();
    this.off();
    this.timers.forEach((t) => t > 0 && clearInterval(t));
    this.unkey();
    this.explore.dispose();
    this.room.onChat = null;
    this.hud.onSpeak = null;
    this.stage.tint = null;
    this.objective.remove(); this.tools.remove(); this.chatIn.remove();
    this.room.leave();
    this.stage.overlay.replaceChildren();
    this.hud.clearConsole();
    this.onExit();
  }

  // ---- scenes ---------------------------------------------------------------

  private scene(id: string): AnyScene {
    let sc = this.scenes.get(id);
    if (!sc) {
      sc = (id === 'map' ? mapHD(() => this.s)
        : id === 'galaxy' ? galaxyHD()
        : id === 'exterior' ? exteriorHD()
        : id === 'corridor' ? corridorHD()
        : id === 'garden' ? gardenHD()
        : id === 'council' ? councilScene()
        : id === 'europa' ? europaHD()
        : id === 'orbit' ? orbitHD()
        : id === 'mire' ? mireHD()
        : id === 'launch' ? launchHD()
        : this.futureLook()) as AnyScene;
      this.scenes.set(id, sc);
    }
    return sc;
  }

  /** The council chamber, with `view` live in its great window. */
  private council(view: string | null) {
    const c = this.scene('council');
    c.p.view = view ? this.scene(view) : null;
    c.p.me = this.me;
    return c;
  }

  /** Leave the ship for a scene (cutscene, chamber session, a terminal's view). */
  private async show(id: string, trans: Transition = 'dissolve') {
    const sc = this.scene(id);
    this.current = id;
    this.closeChat();
    this.explore.locked = true;
    this.explore.controls = false;
    this.objective.classList.add('hidden');
    this.tools.classList.add('hidden');
    this.labels.classList.toggle('hidden', id !== 'map');
    if (id !== 'map') this.inspector.classList.add('hidden');
    if (id === 'map') this.renderLabels();
    await this.stage.show(sc, trans, trans === 'black' ? 1.2 : 0.7);
  }

  /** Back aboard: the player walks again. */
  private async toShip(trans: Transition = 'black') {
    this.layer.replaceChildren();
    this.labels.classList.add('hidden');
    this.inspector.classList.add('hidden');
    this.hud.clearConsole();
    this.hud.setKnob(null);
    this.stage.tint = null;
    if (this.current !== 'ship') { this.current = 'ship'; await this.stage.show(this.explore, trans, trans === 'black' ? 0.9 : 0.6); }
    this.busy = false;
    this.explore.locked = false;
    this.explore.controls = true;
    this.objective.classList.remove('hidden');
    this.tools.classList.remove('hidden');
    this.music(this.shipMood());
  }

  private shipMood(): Mood {
    const s = this.s;
    if (!s) return 'bridge';
    if (s.phase.kind === 'event') return eventFor(s.phase.era).era === 4 ? 'crisis' : 'tension';
    if (s.phase.kind === 'command') return 'strategy';
    return 'bridge';
  }

  /** Dialogue → the speaker steps forward in the council (visual-novel style). */
  private speak(line: Line | null, talking: boolean) {
    if (this.current !== 'council') return;
    const c = this.scene('council');
    if (!line) { c.p.focus = null; return; }
    const prev = c.p.focus;
    const since = prev && prev.who === line.who ? prev.since : this.stage.time;
    c.p.focus = { who: line.who, mood: moodOf(line.who, line.text), talking, since };
  }

  // ---- the world ticking -----------------------------------------------------

  private sync() {
    const s = this.s;
    if (!s) return;
    this.syncCast(s);
    this.refreshObjective();
    if (this.journalEl) this.renderJournal();
    const key = s.phase.kind + ('era' in s.phase ? s.phase.era : '');
    if (key !== this.phaseKey) {
      const first = this.phaseKey === '';
      this.phaseKey = key;
      this.tok.kill();
      this.tok = new Token();
      this.layer.replaceChildren();
      this.queued = []; this.submittedLocal = false; this.voted = false; this.readySent = false; this.warned = 0;
      this.hud.setKnob(null);
      this.closeJournal();
      void this.present(s, this.tok, first).catch((e) => console.error(e));
    }
  }

  /** NPCs: who is aboard, and where this phase sends them. */
  private syncCast(s: GameState) {
    const cast = castFor(s);
    const ex = this.explore;
    ex.npcs = ex.npcs.filter((n) => cast.some((c) => c.key === n.key));
    for (const c of cast) {
      const place = placeFor(c.key, s);
      let n = ex.npcs.find((x) => x.key === c.key);
      if (!n) {
        const x = place.range[0] + Math.random() * (place.range[1] - place.range[0]);
        n = { key: c.key, who: c.who, area: place.area, x, dir: Math.random() < 0.5 ? 1 : -1, range: place.range, goal: null, speed: c.speed, wait: Math.random() * 4, target: x, busy: false, label: c.label, verb: 'Talk' };
        ex.npcs.push(n);
      } else if (n.goal?.area !== place.area && (n.area !== place.area || n.range[0] !== place.range[0])) ex.send(n, place.area, place.range);
    }
  }

  private tick() {
    const s = this.s;
    if (!s || !this.me) return;
    // presence: tell the others where we are; show where they are
    const ex = this.explore;
    if (this.online) {
      const pos = `${ex.area}|${Math.round(ex.x / 4)}|${ex.dir}|${ex.moving}`;
      const now = Date.now();
      if (pos !== this.lastPos || now - this.lastPosAt > 1500) {
        this.lastPos = pos; this.lastPosAt = now;
        this.room.sendPos({ area: ex.area, x: Math.round(ex.x), dir: ex.dir, moving: ex.moving });
      }
      for (const [id, p] of this.room.peers) {
        if (now - p.heard > 8000 || !p.faction) { ex.avatars.delete(id); continue; }
        const who = ENVOY_OF[p.faction] as WalkerId;
        const av = ex.avatars.get(id);
        if (!av) ex.avatars.set(id, { id, who, name: p.name, color: FACTIONS[p.faction].color, area: p.area as AreaId, x: p.x, dir: p.dir, moving: p.moving, shownX: p.x });
        else { if (av.area !== p.area) av.shownX = p.x; Object.assign(av, { area: p.area, x: p.x, dir: p.dir, moving: p.moving }); }
      }
    }
    this.refreshTimer();
    // ambient life: someone nearby says something
    if (this.current === 'ship' && !this.busy && performance.now() > this.nextBark) {
      this.nextBark = performance.now() + 7000 + Math.random() * 9000;
      const near = ex.npcs.filter((n) => n.area === ex.area && Math.abs(n.x - ex.x) < 520 && !n.busy);
      if (near.length) { const n = near[Math.floor(Math.random() * near.length)]; ex.say(n.key, bark(n.key as CastKey, s), 4); }
    }
    // the clock is running out on a crisis and you haven't sat down
    const dl = this.deadlineLocal();
    if (s.phase.kind === 'event' && !this.voted && dl && this.current === 'ship') {
      const left = (dl - Date.now()) / 1000;
      if (left < 45 && this.warned < 1) { this.warned = 1; this.radio('kite', 'The council votes in under a minute. Get to your seat!'); audio.sfx('alarm'); }
    }
    if (s.phase.kind === 'command' && !this.submittedLocal && dl && Date.now() > dl - 400) this.transmit();
  }

  private enteredArea(a: AreaId) {
    const s = this.s;
    if (!s) return;
    if (a === 'council' && s.phase.kind === 'intro' && !this.readySent) {
      this.readySent = true;
      this.room.send({ type: 'ready' });
      this.refreshObjective();
    }
    this.refreshObjective();
  }

  // ---- HUD: objective, journal, chat ---------------------------------------------

  private setGoal(text: string) { this.goal = text; this.refreshObjective(); }

  private refreshObjective() {
    const s = this.s;
    if (!s) return;
    const a = AREAS[this.explore.area];
    this.objective.innerHTML = `<div class="obj-where">${a.deck} · ${a.name.toUpperCase()}</div><div class="obj-goal">${this.goal}</div><div class="obj-timer"></div>`;
    this.refreshTimer();
  }

  private refreshTimer() {
    const t = this.objective.querySelector('.obj-timer');
    if (!t) return;
    const dl = this.deadlineLocal();
    const s = this.s;
    let txt = '';
    if (dl && s && s.phase.kind !== 'future') {
      const left = Math.max(0, Math.ceil((dl - Date.now()) / 1000));
      txt = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`;
      t.classList.toggle('low', left < 30);
    }
    if (s && (s.phase.kind === 'intro' || s.phase.kind === 'event-result' || s.phase.kind === 'command-result') && this.readySent) txt += (txt ? ' · ' : '') + this.waitingFor('ready');
    if (s && (s.phase.kind === 'event' && this.voted || s.phase.kind === 'command' && this.submittedLocal)) txt += (txt ? ' · ' : '') + this.waitingFor('submitted');
    t.textContent = txt;
  }

  private buildTools() {
    const journal = el('button', 'tool', '<b>TAB</b> Journal');
    journal.onclick = () => this.toggleJournal();
    this.tools.append(journal);
    if (this.online) {
      const chat = el('button', 'tool', '<b>T</b> Talk');
      chat.onclick = () => this.openChat();
      this.tools.append(chat);
    }
    this.chatIn.maxLength = 90;
    this.chatIn.placeholder = 'Say something to everyone aboard…  (Enter to send, Esc to cancel)';
    this.chatIn.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.code === 'Enter') { const t = this.chatIn.value.trim(); if (t) { this.room.say(t, null); audio.sfx('blip'); } this.closeChat(); }
      else if (e.code === 'Escape') this.closeChat();
    });
  }

  private openChat() { if (!this.online) return; this.chatIn.classList.remove('hidden'); this.chatIn.value = ''; this.explore.locked = true; this.chatIn.focus(); }
  private closeChat() { this.chatIn.classList.add('hidden'); this.chatIn.blur(); if (!this.busy && this.current === 'ship') this.explore.locked = false; }

  private key(e: KeyboardEvent) {
    if ((e.target as HTMLElement)?.tagName === 'INPUT') return;
    if (e.code === 'Tab' || e.code === 'KeyJ') { e.preventDefault(); if (this.current === 'ship' && !this.busy) this.toggleJournal(); }
    else if (e.code === 'KeyT' && this.current === 'ship' && !this.busy) { e.preventDefault(); this.openChat(); }
    else if (e.code === 'Escape' && this.journalEl) this.closeJournal();
  }

  /** A message from someone aboard: a speech bubble over them, and the ticker. */
  private heard(c: ChatMsg) {
    if (c.fromId === this.room.id) this.explore.say('me', c.text, 5);
    else if (c.fromId) this.explore.say(c.fromId, c.text, 5);
    const row = el('div', 'tick');
    if (c.fromFaction) row.style.setProperty('--fc', FACTIONS[c.fromFaction].color);
    row.innerHTML = `<b>${escapeHtml(c.from)}</b>${c.to ? ' <span class="dim">(whisper)</span>' : ''}: ${escapeHtml(c.text)}`;
    this.ticker.appendChild(row);
    while (this.ticker.childElementCount > 4) this.ticker.firstChild?.remove();
    setTimeout(() => row.classList.add('old'), 12000);
    if (c.fromId !== this.room.id) audio.sfx('radio');
  }

  /** A voice over the ship's comms (not a conversation: you keep walking). */
  private radio(who: Speaker, text: string) {
    const row = el('div', 'tick radio');
    row.style.setProperty('--fc', envoyTalker(who).accent);
    row.innerHTML = `<b>${who === 'kite' ? 'KITE' : envoyTalker(who).name}</b> <span class="dim">(comms)</span>: ${escapeHtml(text)}`;
    this.ticker.appendChild(row);
    while (this.ticker.childElementCount > 4) this.ticker.firstChild?.remove();
    setTimeout(() => row.classList.add('old'), 14000);
    audio.sfx('radio');
  }

  private toggleJournal() { if (this.journalEl) this.closeJournal(); else { this.journalEl = el('div', 'panel journal no-advance'); this.journalEl.onclick = () => this.closeJournal(); this.stage.overlay.appendChild(this.journalEl); this.renderJournal(); audio.sfx('select'); } }
  private closeJournal() { this.journalEl?.remove(); this.journalEl = null; }

  private renderJournal() {
    const s = this.s, me = this.me, j = this.journalEl;
    if (!s || !me || !j) return;
    const d = FACTIONS[me];
    const worlds = Object.values(s.nodes).filter((n) => controller(n) === me);
    const ships = Object.values(s.nodes).reduce((a, n) => a + n.garrison[me], 0);
    const era = 'era' in s.phase ? s.phase.era : s.phase.kind === 'future' ? 4 : 0;
    const rel = FACTION_IDS.filter((f) => f !== me).map((f) => {
      const t = s.trust[f][me];
      const seat = s.seats.find((x) => x.faction === f)!;
      const pact = s.pacts.some(([a, b]) => (a === f && b === me) || (b === f && a === me));
      const feel = t >= 3 ? 'trusts you' : t >= 1 ? 'warm' : t <= -3 ? 'hostile' : t <= -1 ? 'wary' : 'neutral';
      return `<div class="j-rel" style="--fc:${FACTIONS[f].color}"><span class="j-f">${FACTIONS[f].short}</span><span class="j-who">${seat.playerId ? escapeHtml(seat.name) : WALKER_INFO[ENVOY_OF[f] as WalkerId].name}</span><span class="j-t ${t > 0 ? 'pos' : t < 0 ? 'neg' : ''}">${feel}</span>${pact ? '<span class="j-pact">PACT</span>' : ''}</div>`;
    }).join('');
    const tension = Array.from({ length: 10 }, (_, i) => `<span class="pel ${i < s.tension ? (s.tension >= 8 ? 'on red' : s.tension >= 5 ? 'on amber' : 'on') : ''}"></span>`).join('');
    const news = s.lastEvent ? `<div class="j-h">LAST NEWS</div><div class="j-news">${escapeHtml(s.lastEvent.news[me] ?? Object.values(s.lastEvent.news)[0] ?? '')}</div>` : '';
    const dq = this.queued.length ? `<div class="j-h">DIRECTIVES DRAFTED</div>${this.queued.map((o) => `<div>${ORDER_DEFS[o.kind].name} → ${o.node ? NODE_DEF[o.node].name : FACTIONS[o.target!].short}</div>`).join('')}` : '';
    j.innerHTML = `<div class="banner" style="--fc:${d.color}">JOURNAL · ${d.name.toUpperCase()}</div>
      <div class="j-cols"><div>
        <div class="j-h">NOW</div><div class="j-goal">${this.goal}</div>
        <div class="j-h">YOUR POWER</div>
        <div class="j-row"><span>Credits</span><b>${s.factions[me].credits}₵</b></div>
        <div class="j-row"><span>Worlds</span><b>${worlds.map((w) => w.name).join(', ') || 'none'}</b></div>
        <div class="j-row"><span>Fleets</span><b>${ships}</b></div>
        <div class="j-row"><span>Era</span><b>${Math.max(1, era)} of 4</b></div>
        <div class="j-row"><span>Lattice</span><b>${s.lattice === 'held' ? 'held by ' + FACTIONS[s.latticeHolder!].short : s.lattice}</b></div>
        <div class="j-h">TENSION</div><div class="pellets">${tension}</div>
      </div><div>
        <div class="j-h">THE OTHER POWERS</div>${rel}${news}${dq}
      </div></div>
      <div class="dim small">Walk: A/D or ←/→ · Run: Shift · Use: E · Journal: Tab${this.online ? ' · Talk: T' : ''} · click to close</div>`;
  }

  // ---- interacting ---------------------------------------------------------------

  private async use(t: Target) {
    const s = this.s, me = this.me;
    if (!s || !me || this.busy) return;
    if (t.kind === 'npc') return this.converse(t.npc);
    if (t.kind === 'spot') {
      const u = useSpot(this.explore.area, t.spot.id, s, me);
      if (u.kind === 'journal') return this.toggleJournal();
      if (u.kind === 'seat') return this.takeSeat();
      if (u.kind === 'directives') return this.directives();
      if (u.kind === 'chart') return this.viewChart();
      if (u.kind === 'telescope') return this.viewTelescope();
      return this.modal(async (tok) => { for (const l of u.lines) await this.hud.talk({ name: t.spot.label, accent: '#7997e6', pitch: 0.7, speed: 18 }, l, tok); });
    }
  }

  /** Run something modal over the ship (the player stands still). */
  private async modal(fn: (tok: Token) => Promise<void>) {
    this.busy = true;
    this.explore.locked = true;
    this.explore.controls = false;
    this.closeJournal();
    const tok = this.tok;
    try { await fn(tok); } finally {
      if (tok === this.tok && this.current === 'ship') {
        this.hud.clearConsole();
        this.busy = false; this.explore.locked = false; this.explore.controls = true;
        this.refreshObjective();
      }
    }
  }

  private talker(key: CastKey): Talker {
    if (key === 'kite' || FACTION_OF[key]) return envoyTalker(key as Speaker);
    const info = WALKER_INFO[key as WalkerId];
    return { name: `${info.name} · ${info.role}`, accent: info.accent, pitch: { ilse: 1.25, bram: 0.75, tamsin: 1.1, dov: 0.85, nim: 1.4, pell: 0.95 }[key as 'ilse'] ?? 1, speed: 24 };
  }

  private converse(n: Npc) {
    return this.modal(async (tok) => {
      const s = this.s!, me = this.me!;
      n.busy = true;
      try {
        const key = n.key as CastKey;
        const who = this.talker(key);
        const c = talk(key, s, me, this.mem);
        for (const l of c.lines) await this.hud.talk(l.who ? this.talker(l.who) : who, l.text, tok);
        if (tok.dead) return;
        const f = FACTION_OF[key];
        if (f && s.phase.kind === 'event' && !this.voted) await this.lobby(f, key, who, c.lean!, tok);
        else if (f && s.phase.kind === 'command' && !this.submittedLocal) await this.negotiate(f, who, tok);
      } finally { n.busy = false; }
    });
  }

  /** Try to change an AI envoy's vote before the council answers. */
  private async lobby(f: FactionId, key: CastKey, who: Talker, lean: string, tok: Token) {
    const s = this.s!, me = this.me!, ph = s.phase;
    if (ph.kind !== 'event') return;
    const flag = `lobby:${ph.era}:${me}:${f}`;
    if (flag in s.flags) { await this.hud.talk(who, s.flags[flag] ? 'We have an understanding. Don\'t make me regret it.' : 'I gave you my answer already.', tok); return; }
    const ev = eventFor(ph.era);
    const opts = ev.options.filter((o) => o.id !== lean).map((o) => ({ id: o.id, label: `Urge them: "${o.label.replace(/\.$/, '')}"` }));
    const pick = await this.hud.choose(`Lobby ${FACTIONS[f].short}?`, [...opts, { id: 'no', label: 'Leave it.' }], tok);
    if (!pick || pick === 'no' || tok.dead) return;
    this.room.send({ type: 'persuade', target: f, choice: pick });
    this.hud.note('<span class="dim">They consider it…</span>');
    let ok: boolean | undefined;
    for (let i = 0; i < 30 && ok === undefined && !tok.dead; i++) { await sleep(150); ok = this.s?.flags[flag]; }
    if (tok.dead) return;
    const yes: Record<string, string> = { varga: 'Fine. You make a fair case. Don\'t tell my ministers.', halloran: 'Hm. Tactically sound. I\'ll allow it.', quill: 'You\'ve convinced me. That will be reflected in your invoice.', oru: 'Yes. We hear it too, now.', lumen: 'Our many minds turn. As you say.' };
    const no: Record<string, string> = { varga: 'No. I have a mandate, and that isn\'t it.', halloran: 'Absolutely not.', quill: 'Ha. No.', oru: 'No, young one. The water says otherwise.', lumen: 'Our minds will not turn for you. Not today.' };
    await this.hud.talk(who, ok ? yes[key] : no[key] ?? '...', tok);
    if (ok) audio.sfx('confirm');
  }

  /** Propose a pact or a trade deal in person (it joins your directives). */
  private async negotiate(f: FactionId, who: Talker, tok: Token) {
    const s = this.s!, me = this.me!;
    const opts: { id: string; label: string }[] = [];
    const room = this.queued.length < ORDERS_PER_TURN;
    if (room && !orderProblem(s, me, { kind: 'pact', target: f }, this.queued) && !this.queued.some((o) => o.kind === 'pact' && o.target === f)) opts.push({ id: 'pact', label: 'Propose a pact.' });
    if (room && !this.queued.some((o) => o.kind === 'trade' && o.target === f)) opts.push({ id: 'trade', label: 'Offer a trade deal.' });
    if (!opts.length) return;
    opts.push({ id: 'no', label: 'Nothing for now.' });
    const pick = await this.hud.choose(`Deal with ${FACTIONS[f].short}? (${this.queued.length}/${ORDERS_PER_TURN} directives)`, opts, tok);
    if (!pick || pick === 'no' || tok.dead) return;
    this.queued.push({ kind: pick as 'pact' | 'trade', target: f });
    const t = s.trust[f][me];
    const reply = pick === 'pact' ? (t >= 1 ? 'Then we have an understanding. Send it in; I\'ll sign mine.' : t <= -1 ? 'A pact. With you. I\'ll... think about it.' : 'Perhaps. Put it in writing and we\'ll see.')
      : (t >= 0 ? 'Trade is always welcome. My people will be in touch.' : 'We\'ll take your goods. Whether we send ours is another matter.');
    await this.hud.talk(who, reply, tok);
    this.hud.note(`<b>${ORDER_DEFS[pick as 'pact'].name} → ${FACTIONS[f].short}</b> added to your directives. <span class="dim">Transmit them at the war table in the Command Centre.</span>`);
    audio.sfx('confirm');
    await sleep(1600);
  }

  // ---- terminals that open a view ---------------------------------------------------

  private async viewChart() {
    this.busy = true;
    const tok = this.tok;
    const map = this.scene('map');
    map.ui.me = this.me; map.ui.queued = this.queued.filter((o) => o.node).map((o) => ({ node: o.node!, kind: o.kind })); map.ui.targets = []; map.ui.strikes = [];
    await this.show('map', 'dissolve');
    this.hud.note('<b>STAR CHART</b> · Hover a world to see who holds it. <span class="dim">Click anywhere else to step back.</span>');
    await waitInput(this.stage.root, undefined, tok);
    if (tok === this.tok) await this.toShip('dissolve');
  }

  private async viewTelescope() {
    this.busy = true;
    const tok = this.tok, s = this.s!;
    const era = 'era' in s.phase ? s.phase.era : 0;
    const id = s.phase.kind === 'event' || s.phase.kind === 'event-result' ? eventFor(era).scene : era >= 3 ? 'mire' : 'galaxy';
    await this.show(id, 'dissolve');
    await this.hud.caption(id === 'galaxy' ? 'The whole sky, turning slowly. Somewhere out there, everyone you represent.' : `Through the telescope: ${eventFor(era).title.toLowerCase()}, as it happens.`, tok);
    if (tok === this.tok) await this.toShip('dissolve');
  }

  // ---- phases ------------------------------------------------------------------------

  private async present(s: GameState, tok: Token, first: boolean) {
    switch (s.phase.kind) {
      case 'intro': return this.intro(tok);
      case 'event': return this.event(s.phase.era, tok, first);
      case 'event-result': return this.eventResult(tok);
      case 'command': return this.command(tok);
      case 'command-result': return this.commandResult(tok);
      case 'future': return this.future(tok);
    }
  }

  private waitingFor(kind: 'submitted' | 'ready') {
    const s = this.s!;
    const names = s.seats.filter((x) => x.playerId && !s[kind].includes(x.faction)).map((x) => FACTIONS[x.faction].short);
    return names.length ? `Waiting for ${names.join(', ')}…` : 'Everyone is in.';
  }

  private deadlineLocal(): number | undefined {
    const s = this.s;
    if (!s || !('until' in s.phase) || s.phase.until >= Number.MAX_SAFE_INTEGER / 2) return undefined;
    return this.hostNowToLocal(s.phase.until);
  }

  private music(m: Mood) { audio.setMood(m); }

  /** Where this player stands near a spot, so envoys arriving together don't stack. */
  private near(x: number) { return x + (FACTION_IDS.indexOf(this.me!) - 2) * 48; }

  private async intro(tok: Token) {
    this.music('space');
    const lines: [string, string][] = [
      ['galaxy', 'Humanity reached the outer planets. It did not arrive alone.'],
      ['exterior', 'The powers that share this sky meet aboard one ship: the ark Elysium.'],
      ['orbit', 'Every ship, every voice, every warning runs through one web of satellites: the Lattice.'],
      ['orbit!', 'Anything that can keep you safe can also be aimed.'],
      ['exterior', `You are ${FACTIONS[this.me!].envoyName}, envoy of ${FACTIONS[this.me!].name}. Your shuttle has just docked.`],
    ];
    this.hud.setKnob('SKIP');
    this.hud.onKnob = () => { skip = true; };
    let skip = false;
    for (const [sc, text] of lines) {
      if (tok.dead || skip || this.introSeen) break;
      const id = sc.replace('!', '');
      if (id !== this.current) await this.show(id, this.current === '' ? 'black' : 'dissolve');
      if (sc.endsWith('!')) { this.stage.glitch = 1; audio.sfx('glitch'); const o = this.scene('orbit'); o.p.lattice = 'cage'; o.p.color = '#ff5fb4'; setTimeout(() => { o.p.lattice = 'kite'; o.p.color = '#3fe0d0'; }, 1400); }
      const t2 = new Token();
      const watch = setInterval(() => { if (skip || tok.dead) t2.kill(); }, 100);
      await this.hud.caption(text, t2);
      clearInterval(watch);
    }
    this.introSeen = true;
    if (tok.dead) return;
    this.hud.setKnob(null);
    this.setGoal(`Explore the ark. When you're ready, go through the grand doors into the <b>Council Chamber</b>.`);
    await this.toShip('black');
    this.radio('kite', `Welcome aboard, ${FACTIONS[this.me!].short}. The council gathers in the chamber. Take your time. Not too much.`);
  }

  private async event(era: number, tok: Token, first: boolean) {
    const s = this.s!;
    const ev = eventFor(era);
    this.music(era === 4 ? 'crisis' : 'tension');
    this.busy = true;
    this.closeJournal();
    // The alarm, and a look at what's happening out there.
    audio.sfx('alarm');
    if (!first) await sleep(600);
    await this.show(ev.scene, era === 4 ? 'glitch' : 'black');
    this.title(`${ev.year} · ${ev.title}`);
    const sc = this.scene(ev.scene);
    if (era === 1) void tween(sc.p, { fleet: 0.45 }, 6000, ease.out);
    if (era === 2) { sc.p.lattice = s.lattice === 'held' ? 'held' : s.lattice; void tween(sc.cam!, { x: 40 }, 12000); }
    if (era === 4) { this.stage.tint = '#5a0f26'; this.stage.glitch = 1; }
    const first1 = ev.intro(s)[0];
    await this.hud.say(first1, tok);
    if (tok.dead) return;
    if (era === 4) { await this.session(tok); return; }
    this.setGoal(`<b>${ev.title}.</b> Talk to the envoys and crew, lobby who you can, then take <b>your seat</b> in the Council Chamber to answer.`);
    await this.toShip('dissolve');
    this.radio('kite', 'All envoys to the Council Chamber. I repeat, all envoys to the chamber.');
  }

  private takeSeat() {
    const s = this.s;
    if (!s) return;
    if (s.phase.kind === 'intro') return this.modal(async (tok) => { await this.hud.talk(envoyTalker('kite'), this.readySent ? `Waiting for everyone to arrive. ${this.waitingFor('ready')}` : 'Sit tight. The session opens once everyone is here.', tok); });
    if (this.voted) return this.modal(async (tok) => { await this.hud.talk(envoyTalker('kite'), `You've answered. ${this.waitingFor('submitted')}`, tok); });
    this.busy = true;
    void this.session(this.tok);
  }

  /** The council in session: the crisis in the great window, the envoys speak, you answer. */
  private async session(tok: Token) {
    const s = this.s!;
    if (s.phase.kind !== 'event') return;
    const era = s.phase.era, ev = eventFor(era);
    this.busy = true;
    const c = this.council(ev.scene);
    c.p.alert = era === 4;
    c.p.lit = {};
    for (const f of s.submitted) if (f !== this.me && !s.seats.find((x) => x.faction === f)?.playerId) c.p.lit[f] = 0;
    await this.show('council', 'dissolve');
    this.music(era === 4 ? 'crisis' : 'council');
    const intro = ev.intro(s);
    for (const line of era === 4 ? intro.slice(1) : intro) await this.hud.say(line, tok);
    if (tok.dead) return;
    const deadline = this.deadlineLocal();
    // The dialogue box becomes the decision, in place.
    const pick = await this.hud.choose(ev.prompt, ev.options, tok, deadline);
    if (tok.dead) return;
    this.room.send({ type: 'event', choice: pick ?? ev.fallback });
    this.voted = true;
    if (this.me) c.p.lit[this.me] = this.stage.time;
    this.hud.note(pick ? `You chose: <b>${ev.options.find((o) => o.id === pick)!.label}</b><br><span class="dim">${this.waitingFor('submitted')}</span>` : '<b>You hesitated.</b> <span class="dim">Silence is also an answer.</span>');
    await sleep(1400);
    if (tok.dead) return;
    // Others are still deciding: back to the ship to wait (and talk).
    this.setGoal(`You've answered <b>${ev.title.toLowerCase()}</b>. The council will reveal every answer once all powers have spoken.`);
    this.explore.place('council', this.near(750), 1);
    await this.toShip('dissolve');
  }

  private async eventResult(tok: Token) {
    const s = this.s!;
    const r = s.lastEvent!;
    const ev = eventFor(r.era);
    this.busy = true;
    this.closeJournal();
    if (this.current === 'ship') { this.radio('kite', 'Every power has answered. The council reconvenes.'); audio.sfx('chord'); await sleep(900); }
    this.stage.tint = null;
    // The reveal, around the table: each seat lights with its answer.
    const c = this.council(ev.scene);
    c.p.lit = {};
    c.p.alert = false;
    c.p.focus = null;
    if (this.current !== 'council') await this.show('council', 'black');
    this.music('council');
    this.hud.note('<span class="dim">Every power has answered.</span>');
    const tags = el('div', 'seat-tags no-advance');
    this.layer.replaceChildren(tags);
    for (const f of FACTION_IDS) {
      const [hx, hy] = seatHead(f);
      const tag = el('div', `seat-tag${f === this.me ? ' me' : ''}`);
      tag.style.setProperty('--fc', FACTIONS[f].color);
      tag.style.left = `calc(var(--u) * ${(hx * 2) / 3})`;
      tag.style.top = `calc(var(--u) * ${(hy * 2) / 3 - 18})`;
      tag.append(el('span', 'rv-name', FACTIONS[f].short), el('span', 'rv-choice', ev.options.find((o) => o.id === r.choices[f])?.label ?? '—'));
      tags.appendChild(tag);
      c.p.lit[f] = this.stage.time;
      audio.sfx('blip', 0.7 + FACTION_IDS.indexOf(f) * 0.15);
      await sleep(520);
      if (tok.dead) return;
    }
    this.hud.note('<span class="dim">Click to watch what happens.</span>');
    await waitInput(this.stage.root, undefined, tok);
    if (tok.dead) return;
    // Cutscene: the consequence plays out, full screen.
    tags.classList.add('out');
    await this.show(ev.scene, 'dissolve');
    this.hud.clearConsole();
    this.playAct(r.act);
    await sleep(r.act.startsWith('launch:luna') ? 5200 : 3800);
    if (tok.dead) return;
    // Back to the table for the fallout.
    this.layer.replaceChildren();
    await this.show('council', 'dissolve');
    for (const line of r.lines) await this.hud.say(line, tok);
    if (tok.dead) return;
    this.layer.replaceChildren(this.newsPanel(r.news));
    const last = r.era >= 4;
    this.hud.note(last ? 'The decade is over. Press <b>CONTINUE</b>.' : 'Press <b>LEAVE THE CHAMBER</b> when you\'re ready. <span class="dim">The war table opens once everyone has left.</span>');
    this.hud.setKnob(last ? 'CONTINUE' : 'LEAVE THE CHAMBER', true);
    this.hud.onKnob = () => {
      if (tok.dead || this.readySent) return;
      this.readySent = true;
      this.room.send({ type: 'ready' });
      this.hud.setKnob(null);
      if (last) { this.hud.note(`<span class="dim">${this.waitingFor('ready')}</span>`); return; }
      this.setGoal('The council is adjourning. Directives open at the <b>Command Centre</b> war table once everyone has left the chamber.');
      this.explore.place('council', this.near(1180), 1);
      void this.toShip('dissolve');
    };
  }

  // ---- command: directives at the war table ------------------------------------------

  private async command(tok: Token) {
    const s = this.s!;
    const era = s.phase.kind === 'command' ? s.phase.era : 1;
    this.setGoal(`<b>${eventFor(era).year + 1} · Directives.</b> Go to the <b>war table</b> in the Command Centre and issue up to ${ORDERS_PER_TURN}. Talk to envoys to propose pacts and trade.`);
    if (this.current !== 'ship') await this.toShip('dissolve');
    if (tok.dead) return;
    this.radio('kite', 'Directives are open. The war table is in the Command Centre, off the concourse.');
  }

  private directives() {
    this.busy = true;
    void this.directivesLoop(this.tok);
  }

  private async directivesLoop(tok: Token) {
    const me = this.me!;
    const map = this.scene('map');
    map.ui.me = me; map.ui.strikes = []; map.ui.targets = [];
    const sync = () => { map.ui.queued = this.queued.filter((o) => o.node).map((o) => ({ node: o.node!, kind: o.kind })); };
    sync();
    await this.show('map', 'dissolve');
    this.music('strategy');
    while (!tok.dead && !this.submittedLocal) {
      const s = this.s!;
      if (s.phase.kind !== 'command') return;
      const spent = this.queued.reduce((a, o) => a + ORDER_DEFS[o.kind].cost, 0);
      const credits = s.factions[me].credits - spent;
      const q = this.queued.map((o) => `${ORDER_DEFS[o.kind].name} → ${o.node ? NODE_DEF[o.node].name : FACTIONS[o.target!].short}`).join(' · ') || 'none yet';
      const opts: { id: string; label: string }[] = [];
      if (this.queued.length < ORDERS_PER_TURN) for (const k of ORDER_KINDS) {
        const d = ORDER_DEFS[k];
        if (d.cost > credits) continue;
        opts.push({ id: k, label: `${d.name} <span class="dim">${d.cost ? d.cost + '₵' : 'free'}</span>` });
      }
      if (this.queued.length) opts.push({ id: '#send', label: '<b>Transmit directives.</b>' }, { id: '#clear', label: 'Clear and start again.' });
      else opts.push({ id: '#send', label: 'Transmit nothing this round.' });
      opts.push({ id: '#leave', label: 'Step away from the table.' });
      const pick = await this.hud.choose(`WAR TABLE · ${credits}₵ · Directives (${this.queued.length}/${ORDERS_PER_TURN}): ${q}`, opts, tok, this.deadlineLocal());
      if (tok.dead) return;
      if (pick === null || pick === '#send') { this.transmit(); break; }
      if (pick === '#leave') break;
      if (pick === '#clear') { this.queued = []; sync(); continue; }
      const kind = pick as Order['kind'];
      const d = ORDER_DEFS[kind];
      if (d.target === 'node') {
        const valid = (Object.keys(s.nodes) as NodeId[]).filter((n) => orderProblem(s, me, { kind, node: n }, this.queued) === null);
        map.ui.targets = valid;
        if (!valid.length) { this.flash(kind === 'strike' ? 'No enemy fleets within reach.' : 'No world you can do that to.'); audio.sfx('glitch'); map.ui.targets = []; continue; }
        const node = await this.hud.choose(`${d.name} · ${d.hint} Which world?`, [...valid.map((n) => ({ id: n, label: `${NODE_DEF[n].name} <span class="dim">· ${worldNote(s, n)}</span>` })), { id: '#back', label: 'Back.' }], tok, this.deadlineLocal());
        map.ui.targets = [];
        if (tok.dead) return;
        if (!node || node === '#back') continue;
        this.queued.push({ kind, node: node as NodeId });
      } else {
        const others = FACTION_IDS.filter((f) => f !== me && orderProblem(s, me, { kind, target: f }, this.queued) === null);
        const f = await this.hud.choose(`${d.name} · ${d.hint} With whom?`, [...others.map((f) => ({ id: f, label: `${FACTIONS[f].name} <span class="dim">· ${s.trust[f][me] > 0 ? 'warm to you' : s.trust[f][me] < 0 ? 'wary of you' : 'neutral'}</span>` })), { id: '#back', label: 'Back.' }], tok, this.deadlineLocal());
        if (tok.dead) return;
        if (!f || f === '#back') continue;
        this.queued.push({ kind, target: f as FactionId });
      }
      audio.sfx('confirm');
      sync();
    }
    if (tok === this.tok && !tok.dead) {
      this.explore.place('command', this.near(640), 1);
      await this.toShip('dissolve');
    }
  }

  private transmit() {
    if (this.submittedLocal || this.s?.phase.kind !== 'command') return;
    this.submittedLocal = true;
    this.room.send({ type: 'orders', orders: this.queued });
    audio.sfx('radio');
    this.setGoal(this.queued.length ? `Directives transmitted: ${this.queued.map((o) => ORDER_DEFS[o.kind].name).join(', ')}. Everyone's resolve at the same moment.` : 'You held back this round. Everyone\'s directives resolve at the same moment.');
  }

  private async commandResult(tok: Token) {
    const s = this.s!;
    this.busy = true;
    this.closeJournal();
    if (this.current === 'ship') { this.radio('kite', 'Dispatches incoming. Every directive has resolved.'); await sleep(800); }
    const map = this.scene('map');
    map.ui.queued = []; map.ui.targets = [];
    await this.show('map', 'dissolve');
    const r = s.lastCommand!;
    map.ui.strikes = r.strikes.map((node, i) => ({ node, at: this.stage.time + 0.4 + i * 0.6 }));
    r.strikes.forEach((_, i) => setTimeout(() => { audio.sfx('boom'); this.stage.shake = 1; }, 400 + i * 600));
    const log = el('div', 'log no-advance');
    log.appendChild(el('div', 'cmd-head', `<span>DISPATCHES · ERA ${r.era}</span>`));
    for (const l of r.log) {
      const line = el('div', `log-line tone-${l.tone}`);
      if (l.faction) line.style.setProperty('--fc', FACTIONS[l.faction].color);
      line.textContent = l.text;
      log.appendChild(line);
    }
    this.hud.console.replaceChildren(log);
    await sleep(600);
    if (tok.dead) return;
    this.hud.setKnob('BACK TO THE SHIP', true);
    this.hud.onKnob = () => {
      if (this.readySent || tok.dead) return;
      this.readySent = true;
      this.room.send({ type: 'ready' });
      this.setGoal('The next crisis is coming. Walk the ship while you can.');
      void this.toShip('dissolve');
    };
  }

  // ---- the chart ---------------------------------------------------------------

  private toArt(e: MouseEvent) {
    const r = this.stage.overlay.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * 480, y: ((e.clientY - r.top) / r.height) * 270 };
  }

  private hover(e: MouseEvent) {
    if (this.current !== 'map' || !this.s) return;
    const { x, y } = this.toArt(e);
    const map = this.scene('map');
    const id = map.hit!(x, y);
    map.ui.hover = id;
    if (id) this.inspect(id);
    else this.inspector.classList.add('hidden');
  }

  private renderLabels() {
    const s = this.s!;
    this.labels.replaceChildren(...Object.values(s.nodes).map((n) => {
      const ctrl = controller(n);
      const l = el('div', `map-label${n.lost ? ' lost' : ''}`, n.name.toUpperCase());
      l.style.left = `calc(var(--u) * ${n.x * MU})`;
      l.style.top = `calc(var(--u) * ${(n.y + nodeRadius(n.id) * 1.25 + (Object.values(n.garrison).some((g) => g > 0) ? 16 : 8)) * MU})`;
      if (ctrl) l.style.setProperty('--fc', FACTIONS[ctrl].color);
      else l.classList.add('free');
      return l;
    }));
  }

  private title(text: string) {
    const t = el('div', 'era-title', text);
    this.stage.overlay.appendChild(t);
    setTimeout(() => t.classList.add('out'), 2600);
    setTimeout(() => t.remove(), 3300);
  }

  private flash(text: string) {
    const t = el('div', 'flash-msg', text);
    this.stage.overlay.appendChild(t);
    setTimeout(() => t.remove(), 1800);
  }

  private inspect(id: NodeId) {
    const s = this.s!;
    const n = s.nodes[id];
    const ctrl = controller(n);
    const rows = FACTION_IDS.filter((f) => n.influence[f] > 0 || n.garrison[f] > 0).sort((a, b) => n.influence[b] + n.garrison[b] * 2 - (n.influence[a] + n.garrison[a] * 2))
      .map((f) => `<div class="ins-row" style="--fc:${FACTIONS[f].color}"><span>${FACTIONS[f].short}</span><span class="bar"><i style="width:${Math.min(100, n.influence[f] * 8)}%"></i></span><span>${n.influence[f]}${n.garrison[f] ? ` · ${'▲'.repeat(Math.min(4, n.garrison[f]))}` : ''}</span></div>`).join('');
    this.inspector.innerHTML = `<div class="ins-name">${n.name}${n.scarred ? ' <span class="red">· SCARRED</span>' : ''}${n.lost ? ' <span class="red">· LOST</span>' : ''}</div>
      <div class="ins-ctrl">${ctrl ? `Held by <b style="color:${FACTIONS[ctrl].color}">${FACTIONS[ctrl].short}</b>` : 'Contested'} · +${NODE_DEF[id].value}₵</div>
      <div class="ins-blurb">${NODE_DEF[id].blurb}</div>${rows}`;
    this.inspector.classList.remove('hidden');
  }


  private futureLook() {
    const s = this.s!;
    const fu = computeFuture(s);
    const skyColor = fu.sky === 'iron' ? '#ff5fb4' : fu.sky === 'cage' ? (s.latticeHolder ? FACTIONS[s.latticeHolder].color : '#ff4a5a') : fu.sky === 'web' ? '#d8fff6' : '#3fe0d0';
    const traffic: string[] = fu.sky === 'dark' ? ['drift'] : fu.sky === 'iron' ? ['vanta', 'vanta', 'vanta', 'drift'] : ['concord', 'halcyon', 'drift', 'vanta'];
    if (fu.mire === 'thriving') traffic.push('mirrow', 'mirrow');
    if (fu.sela === 'home') traffic.push('mirrow', 'mirrow', 'mirrow');
    return futureHD({
      sky: fu.sky, skyColor,
      mire: fu.mire === 'drained' ? 'drained' : fu.mire === 'thriving' ? 'thriving' : 'normal',
      foundry: fu.foundry === 'scar' ? 'scar' : 'normal',
      vanta: fu.sky === 'dark' ? 'dark' : 'normal', lunaGone: fu.lunaGone, traffic, sela: fu.sela === 'home',
    });
  }


  private newsPanel(news: Partial<Record<FactionId, string>>) {
    const p = el('div', 'panel news');
    p.appendChild(el('div', 'banner', 'THE SYSTEM REACTS'));
    for (const f of FACTION_IDS) {
      if (!news[f]) continue;
      const r = el('div', `news-row civ-${f}`);
      r.append(canvasCopy(EMBLEMS[f], 'emb-md'), el('div', 'news-txt', `<div class="news-src">${FACTIONS[f].name.toUpperCase()}</div><div class="news-line">${news[f]}</div>`));
      p.appendChild(r);
    }
    return p;
  }

  private playAct(act: string) {
    const [kind, arg] = act.split(':');
    const sc = this.scene(kind === 'lattice' ? 'orbit' : kind);
    const now = this.stage.time;
    if (kind === 'europa' && sc.p) { sc.p.mode = arg; sc.p.eventAt = now; if (arg === 'intercept') { audio.sfx('laser'); setTimeout(() => { audio.sfx('boom'); this.stage.shake = 1; }, 1200); } if (arg === 'welcome') audio.sfx('dock'); if (arg === 'hold') audio.sfx('chord'); }
    if (kind === 'lattice' && sc.p) {
      const s = this.s!;
      sc.p.lattice = arg === 'held' ? 'held' : arg;
      sc.p.color = arg === 'held' && s.latticeHolder ? FACTIONS[s.latticeHolder].color : arg === 'cage' ? '#ff5fb4' : arg === 'web' ? '#d8fff6' : '#3fe0d0';
      if (arg === 'dark') { audio.sfx('powerdown'); this.stage.glitch = 1; }
      if (arg === 'cage') { this.stage.glitch = 0.8; audio.sfx('alarm'); }
    }
    if (kind === 'mire' && sc.p) { sc.p.state = arg === 'drained' ? 'drained' : 'normal'; if (arg === 'drained') audio.sfx('powerdown'); else audio.sfx('chord'); }
    if (kind === 'launch' && sc.p) {
      sc.p.mode = arg; sc.p.eventAt = now;
      if (arg === 'strike') { audio.sfx('laser'); setTimeout(() => { audio.sfx('boom'); this.stage.flash = 1; this.stage.shake = 1.6; sc.p.state = 'scar'; }, 600); }
      if (arg === 'luna') setTimeout(() => { audio.sfx('boom'); this.stage.flash = 1; this.stage.shake = 1.4; }, 2600);
      if (arg === 'dark') { audio.sfx('powerdown'); audio.setMood('dark'); }
    }
  }

  // ---- the thousand years ----------------------------------------------------

  private async future(tok: Token) {
    const s = this.s!;
    this.stage.tint = null;
    this.ticker.replaceChildren();
    this.layer.replaceChildren();
    audio.setMood('silence', 1);
    const fu = computeFuture(s);
    // The thousand years, in the council itself: the envoys fade, the growth comes in.
    const c = this.council('galaxy');
    c.p.focus = null; c.p.lit = {}; c.p.alert = false; c.p.age = 0; c.p.after = null;
    await this.show('council', 'black');
    this.hud.caption('Your decade is over. The sky keeps going.', tok);
    const year = el('div', 'year-counter', '2300');
    this.stage.overlay.appendChild(year);
    audio.sfx('riser');
    const y = { y: 2300 };
    const iv = setInterval(() => { year.textContent = String(Math.floor(y.y)); }, 30);
    void tween(c.p, { age: 1 }, 7000, ease.inOut);
    await tween(y, { y: 3300 }, 7000, ease.in);
    clearInterval(iv);
    year.textContent = '3300';
    this.stage.flash = 1;
    audio.sfx('reveal');
    await sleep(900);
    year.remove();
    if (tok.dead) return;
    audio.setMood('future');
    const ending = pickEnding(s, fu);
    for (const v of vignettes(fu)) {
      if (tok.dead) return;
      const id = v.scene === 'mire' ? 'mire' : v.scene === 'foundry' ? 'launch' : 'future';
      const sc = this.scene(id);
      if (id === 'mire') { sc.p.state = fu.mire === 'drained' ? 'drained' : fu.mire === 'thriving' ? 'thriving' : 'empty'; sc.p.oru = fu.mire !== 'closed'; }
      if (id === 'launch') { sc.p.mode = 'quiet'; sc.p.eventAt = -10; sc.p.state = fu.foundry === 'scar' ? 'scar' : 'normal'; }
      if (id !== this.current) await this.show(id, this.current === 'council' ? 'white' : 'dissolve');
      await this.hud.caption(v.text, tok);
    }
    // Back where it began: the chamber, a thousand years on, the future in its window.
    const bright = fu.sky === 'web' || fu.sky === 'kite';
    const end = this.council('future');
    end.p.after = bright ? 'kept' : 'ruin';
    end.p.age = 1;
    await this.show('council', 'dissolve');
    // Ending card
    const card = el('div', 'panel end-card no-advance');
    card.append(el('div', 'end-kicker', 'YEAR 3300'), el('div', 'end-title', ending.title.toUpperCase()), el('div', 'end-epigraph', ending.epigraph));
    this.layer.replaceChildren(card);
    this.hud.note('<span class="dim">The future you made together.</span>');
    await waitInput(this.stage.root, undefined, tok);
    if (tok.dead) return;
    // Standings
    const st = standings(s);
    const board = el('div', 'panel board no-advance');
    board.appendChild(el('div', 'banner', 'SOVEREIGNTY · HOW HISTORY REMEMBERS'));
    st.forEach((x, i) => {
      const r = el('div', `bd-row${x.faction === this.me ? ' me' : ''}`);
      r.style.setProperty('--fc', FACTIONS[x.faction].color);
      r.append(el('span', 'bd-rank', i === 0 ? '★' : String(i + 1)), canvasCopy(EMBLEMS[x.faction], 'emb-sm'), el('span', 'bd-name', FACTIONS[x.faction].short), el('span', 'bd-score', `${x.score}`), el('span', 'bd-legacy', x.legacy));
      board.appendChild(r);
    });
    this.layer.replaceChildren(board);
    const winner = st[0].faction;
    this.hud.note(winner === this.me ? `<b style="color:${FACTIONS[winner].color}">Your power is ascendant.</b> <span class="dim">Whether that was good for anyone is another question.</span>` : `<b style="color:${FACTIONS[winner].color}">${FACTIONS[winner].name}</b> is ascendant.`);
    await waitInput(this.stage.root, undefined, tok);
    if (tok.dead) return;
    // Truths + exit
    const tr = el('div', 'panel truths no-advance');
    tr.appendChild(el('div', 'banner pink', 'WHAT NOBODY KNEW'));
    for (const t of truths(s)) tr.appendChild(el('p', 'truth', t));
    const seen = recordEnding(ending.id);
    tr.appendChild(el('div', 'end-kicker', `FUTURES DISCOVERED · ${seen.length}/${Object.keys(ENDINGS).length}`));
    const again = el('button', 'btn primary', '◆ MAIN MENU');
    again.onclick = () => this.exit();
    tr.appendChild(again);
    this.layer.replaceChildren(tr);
  }
}


/** Something a person says to nobody in particular as you pass. */
function bark(key: CastKey, s: GameState): string {
  const k = s.phase.kind, hi = s.tension >= 6;
  const pool: Partial<Record<CastKey, string[]>> = {
    kite: ['Systems nominal. Mostly.', 'I see you. I see everyone. It\'s my job.', k === 'event' ? 'Council\'s waiting.' : 'Lovely day for orbital mechanics.'],
    ilse: ['Course holding.', 'Ceres traffic is heavy tonight.', hi ? 'Too many fleets on my screen.' : 'Clear skies.'],
    bram: ['Who touched my spanner?', 'She\'s running hot.', 'Hum, hum, hum. That\'s a good hum.'],
    tamsin: ['Noted.', 'For the record...', 'History is watching. So am I.'],
    dov: ['Soup\'s on!', 'Mind the floor, it\'s wet.', 'Two hundred bowls a day. Every day.'],
    nim: ['Shh. They\'re growing.', 'Water, light, patience.', 'Hello, little ones.'],
    pell: [hi ? 'Stay alert.' : 'All quiet.', 'Move along, please.', 'Keep the corridor clear.'],
    varga: ['Where are my ministers?', 'Paperwork. Always paperwork.', k === 'event' ? 'We need a consensus.' : 'Hm.'],
    halloran: ['Hmph.', 'Stand straight, envoy.', hi ? 'About time someone took this seriously.' : 'Too quiet.'],
    quill: ['Time is money. Yours, specifically.', 'Mm. Excellent margins.', 'Have you seen my pen? It\'s gold.'],
    oru: ['Hrrrm.', 'The water is calm today.', 'Slow down, young ones.'],
    lumen: ['...we are listening...', '...so many small bright lights...', '...the sky remembers...'],
  };
  const xs = pool[key] ?? ['...'];
  return xs[Math.floor(Math.random() * xs.length)];
}

/** A short note on a world for choosing targets: who holds it and what it pays. */
function worldNote(s: GameState, id: NodeId): string {
  const n = s.nodes[id], c = controller(n);
  const fleets = FACTION_IDS.filter((f) => n.garrison[f] > 0).map((f) => FACTIONS[f].short);
  return `${c ? 'held by ' + FACTIONS[c].short : 'contested'} · +${NODE_DEF[id].value}₵${fleets.length ? ' · fleets: ' + fleets.join(', ') : ''}`;
}

function escapeHtml(s: string) { return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!)); }

export function seenEndings(): string[] {
  try { return JSON.parse(localStorage.getItem('elysium.endings3') ?? '[]'); } catch { return []; }
}
function recordEnding(id: string) {
  const s = seenEndings();
  if (!s.includes(id)) s.push(id);
  try { localStorage.setItem('elysium.endings3', JSON.stringify(s)); } catch { /* ignore */ }
  return s;
}
