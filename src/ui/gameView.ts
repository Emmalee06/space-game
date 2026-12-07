import { EMBLEMS } from '../art/characters';
import { mireHD } from '../art/ink/mire';
import { moodOf } from '../art/ink/people';
import { europaHD, exteriorHD, futureHD, galaxyHD, launchHD, orbitHD } from '../art/ink/space';
import { audio, type Mood } from '../engine/audio';
import type { Scene, Stage, Transition } from '../engine/stage';
import { ease, tween } from '../engine/tween';
import { AGENDAS } from '../game/agendas';
import { FACTIONS } from '../game/factions';
import { ENDINGS, computeFuture, pickEnding, reckoning, truths, vignettes } from '../game/future';
import { scenarioFor } from '../game/scenarios';
import type { Alliance, FactionId, GameState, Line, Speaker, Statement } from '../game/types';
import { FACTION_IDS, MAX_STATEMENTS } from '../game/types';
import type { ChatMsg, Room } from '../net/room';
import { preloadAll, type WalkerId } from '../world/assets';
import { ENVOY_OF, FACTION_OF, INFO, castFor, crewTalk, envoyTalk, useSpot, type CastKey, type Memory } from '../world/cast';
import { CouncilShot } from '../world/councilShot';
import { AREAS, ShipScene, type Actor, type Target } from '../world/ship';
import { Token, canvasCopy, el, sleep, waitInput } from './dom';
import { envoyTalker, type Hud, type Talker } from './hud';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyScene = Scene & { p?: any; cam?: { x: number; y: number; z: number } };

/** Art pixels (480x270) → overlay units (640x360). */
const U = 4 / 3;

/**
 * One player's view of the shared game. The Room supplies authoritative
 * state; when the phase changes, the running presentation is cancelled and
 * the next one starts. The loop for each scenario:
 *
 *   explore      a short cinematic intro, then you are aboard: walk the ship,
 *                talk to the crew and envoys, make pledges, scheme. Take
 *                your seat in the Council Chamber when you're ready.
 *   council      the chamber in session: everyone speaks, you speak (or
 *                don't), then you vote in secret. There is no clock.
 *   consequence  every vote revealed, every pledge judged, and what it did,
 *                out there and aboard the ship.
 *
 * then the next scenario, and finally a thousand years later.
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
  private chatLog = el('div', 'chat-log');
  private toasts = el('div', 'toasts');
  private chatIn = el('input', 'chat-in hidden no-advance') as HTMLInputElement;
  private chatTo: FactionId | null = null;
  private journalEl: HTMLElement | null = null;
  private mem: Memory = { talks: {} };
  private busy = false;
  private seatedLocal = false;
  private introSeen = new Set<number>();
  private shownStatements = new Set<string>();
  private seenIntel = 0;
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
    this.stage.overlay.replaceChildren(this.layer, this.tags, this.prompt, this.objective, this.chatLog, this.toasts, this.chatIn);
    this.hud.menuBtn.onclick = () => this.exit();
    this.hud.onSpeak = (line, talking) => this.speak(line, talking);
    this.chatIn.maxLength = 120;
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
    this.ship.place('concourse', 160 + FACTION_IDS.indexOf(f) * 60);
    this.sync();
    // for automated play-tests (scripts/play-test.cjs): where am I, what phase
    (window as unknown as { elysiumView: unknown }).elysiumView = { ship: this.ship, room: this.room, get busy() { return v.busy; }, get current() { return v.current; } };
    const v = this as unknown as { busy: boolean; current: string };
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
        : id === 'closeup' ? new CouncilShot(true)
        : id === 'europa' ? europaHD()
        : id === 'orbit' ? orbitHD()
        : id === 'mire' ? mireHD()
        : id === 'launch' ? launchHD()
        : this.futureLook()) as AnyScene;
      this.scenes.set(id, sc);
    }
    return sc;
  }

  /** The close-up camera on the council: the crisis live in the great window. */
  private closeup(view: string | null) {
    const c = this.scene('closeup');
    c.p.view = view ? this.scene(view) : null;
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

  /** Back aboard: walk again. */
  private async toShip(trans: Transition = 'black') {
    this.layer.replaceChildren();
    this.hud.clearConsole();
    if (!this.seatedLocal) this.hud.setKnob(null);
    this.stage.tint = null;
    if (this.current !== 'ship') { this.current = 'ship'; await this.stage.show(this.ship, trans, trans === 'black' ? 0.9 : 0.6); }
    this.busy = false;
    this.ship.locked = this.seatedLocal;
    this.objective.classList.remove('hidden');
    this.refreshObjective();
    this.music(this.shipMood());
    this.showPrompt(this.ship.target);
  }

  private shipMood(): Mood {
    const s = this.s;
    if (!s) return 'bridge';
    if (s.phase.kind === 'explore') return s.phase.era === 4 ? 'crisis' : 'tension';
    return 'bridge';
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
  private async line(l: Line, tok: Token, view: string | null) {
    this.closeup(view);
    if (this.current !== 'closeup') await this.show('closeup', 'cut');
    await this.hud.say(l, tok);
  }

  // ---- state ----------------------------------------------------------------

  private sync() {
    const s = this.s;
    if (!s) return;
    this.syncCast(s);
    this.ship.mood = s.phase.kind === 'explore' && s.phase.era === 4 ? 'alert' : s.lattice === 'dark' ? 'dark' : 'calm';
    this.refreshObjective();
    if (this.journalEl) this.renderJournal();
    this.checkPrivate();
    const key = s.phase.kind + ('era' in s.phase ? s.phase.era : '');
    if (key !== this.phaseKey) {
      const first = this.phaseKey === '';
      this.phaseKey = key;
      this.tok.kill();
      this.tok = new Token();
      this.layer.replaceChildren();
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
    this.objective.innerHTML = `<div class="obj-where">${a.name.toUpperCase()} · ${a.deck}</div><div class="obj-goal">${this.goal}</div>${extra}<div class="obj-keys">WASD / click to walk · E use · Tab notes${this.online ? ' · T talk' : ''}</div>`;
  }

  private toast(html: string, cls = '') {
    const t = el('div', `toast ${cls}`, html);
    this.toasts.appendChild(t);
    setTimeout(() => t.classList.add('out'), cls === 'place' ? 1600 : 6000);
    setTimeout(() => t.remove(), cls === 'place' ? 2200 : 6800);
    while (this.toasts.childElementCount > 4) this.toasts.firstChild!.remove();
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
        this.toast(`<b class="hl">${FACTIONS[a.from].envoyName}</b> wants to pledge votes with you. <span class="dim">Answer in your notes (Tab), or at the table.</span>`);
        audio.sfx('dock');
      }
    }
  }

  // ---- keys, chat, notes ----------------------------------------------------

  private key(e: KeyboardEvent) {
    if (e.target instanceof HTMLInputElement) return;
    if (e.code === 'Tab') { e.preventDefault(); this.toggleJournal(); }
    if (e.code === 'KeyT' && this.online && this.current === 'ship' && !this.busy) { e.preventDefault(); this.openChat(null); }
    if (e.code === 'Escape') { this.closeJournal(); this.closeChat(); }
  }

  private openChat(to: FactionId | null) {
    if (!this.online) return;
    this.chatTo = to;
    this.chatIn.placeholder = to ? `Whisper to ${FACTIONS[to].envoyName}… (Enter to send)` : 'Say something to everyone aboard… (Enter to send)';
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
  }

  private heard(c: ChatMsg) {
    const fc = c.fromFaction ? FACTIONS[c.fromFaction].color : '#caa9f3';
    const line = el('div', `chat-line${c.to ? ' whisper' : ''}`);
    line.innerHTML = `<b style="color:${fc}">${escapeHtml(c.from)}</b>${c.to ? ` <span class="dim">→ ${FACTIONS[c.to].short} (whisper)</span>` : ''} ${escapeHtml(c.text)}`;
    this.chatLog.appendChild(line);
    while (this.chatLog.childElementCount > 6) this.chatLog.firstChild!.remove();
    setTimeout(() => line.classList.add('old'), 14000);
    const who = c.fromId === this.room.id ? this.ship.me : this.ship.actors.find((a) => a.peer && a.key === c.fromId);
    if (who && !c.to) who.bubble = { text: c.text, until: performance.now() + 5000 };
    if (c.fromId !== this.room.id) audio.sfx('blip', 1.3);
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
    const e = 'era' in s.phase ? s.phase.era : 0;
    const sc = e ? scenarioFor(e) : null;
    const ag = p ? AGENDAS[p.agenda] : null;
    const allies = (p?.alliances ?? []).filter((a) => a.era === e);
    const other = (a: Alliance) => (a.from === this.me ? a.to : a.from);
    const opt = (id: string) => sc?.options.find((o) => o.id === id)?.label.replace(/\.$/, '') ?? id;
    j.innerHTML = `
      <div class="banner">YOUR NOTES <span class="dim small">Tab / Esc to close</span></div>
      <div class="j-cols">
        <div>
          <div class="j-h">SEALED ORDERS FROM ${FACTIONS[this.me].home.toUpperCase()}</div>
          ${ag ? `<div class="j-goal"><b>${ag.title}.</b> ${ag.brief}</div><div class="dim small">Nobody else knows this. You don't know theirs, either.</div>` : '<div class="dim">Not yet received.</div>'}
          ${sc ? `<div class="j-h">${sc.year} · ${sc.title}</div>${sc.brief(s).map((b) => `<div class="j-t">${b}</div>`).join('')}` : ''}
          <div class="j-h">WHAT YOU KNOW</div>
          ${(p?.intel ?? []).map((i) => `<div class="j-t">${escapeHtml(i)}</div>`).join('') || '<div class="dim">Nothing secret. Yet.</div>'}
        </div>
        <div>
          <div class="j-h">PLEDGES THIS COUNCIL</div>
          <div class="j-pledges"></div>
          ${allies.length ? '' : '<div class="dim">None. Talk to an envoy to propose one: you both vote the same way. Nobody can check until the reveal.</div>'}
          <div class="j-h">THE RECORD</div>
          ${s.outcomes.map((o) => `<div class="j-t"><b>${scenarioFor(o.era).title}.</b> ${o.shipNote}</div>`).join('') || '<div class="dim">Nothing decided yet.</div>'}
          <div class="j-h">ONCE PER GAME</div>
          <div class="j-t">${p?.used.includes('intercept') ? '✓ used' : '◇'} Listen in at the comms array (Bridge).</div>
          <div class="j-t">${p?.used.includes('tamper') ? '✓ used' : '◇'} Open the council relay (Engineering).</div>
        </div>
      </div>`;
    const box = j.querySelector('.j-pledges')!;
    for (const a of allies) {
      const row = el('div', 'j-pact');
      const st = a.status === 'offered' ? (a.to === this.me ? 'offered to you' : 'awaiting answer') : a.status;
      row.innerHTML = `<b style="color:${FACTIONS[other(a)].color}">${FACTIONS[other(a)].short}</b> · vote <b>${opt(a.choice)}</b> · <span class="dim">${st}</span> `;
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
    const tok = this.tok;
    try { await fn(tok); } finally {
      for (const a of this.ship.actors) a.hold = false;
      if (this.current === 'ship' && tok === this.tok) {
        this.hud.clearConsole();
        this.busy = false;
        this.ship.locked = this.seatedLocal || !this.chatIn.classList.contains('hidden');
        this.showPrompt(this.ship.target);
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
    if (u.kind === 'text') return this.modal(async (tok) => { for (const l of u.lines.filter(Boolean)) await this.hud.talk(sign(u.title), l, tok); });
    if (u.kind === 'seat') return this.takeSeat();
    if (u.kind === 'telescope') return this.telescope();
    if (u.kind === 'intercept') return this.modal(async (tok) => {
      await this.hud.talk(sign('COMMS ARRAY'), 'Every power\'s traffic home passes through here. With the right codes you could read one envoy\'s sealed orders. Once: they\'ll change the codes after.', tok);
      const pick = await this.hud.choose('Whose orders do you read?', [...FACTION_IDS.filter((f) => f !== this.me).map((f) => ({ id: f, label: `${FACTIONS[f].envoyName}'s.` })), { id: 'no', label: 'Leave it.' }], tok);
      if (!pick || pick === 'no' || tok.dead) return;
      this.room.send({ type: 'intercept', target: pick as FactionId });
      audio.sfx('radio');
      await this.hud.talk(sign('COMMS ARRAY'), 'Decrypting… It\'s in your notes.', tok);
    });
    if (u.kind === 'tamper') return this.modal(async (tok) => {
      const e = (s.phase as { era: number }).era, sc = scenarioFor(e);
      const fb = sc.options.find((o) => o.id === sc.fallback)!.label.replace(/\.$/, '').toLowerCase();
      const watchers = this.ship.actors.filter((a) => a.area === 'engineering' && a.peer);
      await this.hud.talk(sign('COUNCIL RELAY'), 'Every vote cast in the chamber runs through this cabinet. The access panel is held on by four screws.', tok);
      await this.hud.talk(sign('COUNCIL RELAY'), `With the panel open you could make sure one power's vote never arrives. It would count as "${fb}" instead.${watchers.length ? ' You are not alone down here.' : ''} You can only risk this once.`, tok);
      const pick = await this.hud.choose('Open the panel?', [...FACTION_IDS.filter((f) => f !== this.me).map((f) => ({ id: f, label: `Silence ${FACTIONS[f].short}'s vote.` })), { id: 'no', label: 'Leave it alone.' }], tok);
      if (!pick || pick === 'no' || tok.dead) return;
      this.room.send({ type: 'tamper', target: pick as FactionId });
      audio.sfx('glitch');
      this.stage.glitch = 0.5;
      await this.hud.talk(sign('COUNCIL RELAY'), 'A line goes dark. You put the screws back. Your hands are steady. Mostly.', tok);
    });
  }

  private talker(key: CastKey): Talker {
    if (FACTION_OF[key] || key === 'kite') return envoyTalker(key as Speaker);
    const i = INFO[key as WalkerId];
    return { name: `${i.name} · ${i.role}`, accent: i.accent, pitch: 0.9 + (key.length % 3) * 0.12, speed: 22 };
  }

  private converse(key: CastKey) {
    return this.modal(async (tok) => {
      const s = this.s!;
      const who = this.talker(key);
      const f = FACTION_OF[key];
      if (!f) { for (const l of crewTalk(key, s, this.me, this.mem)) await this.hud.talk(who, l, tok); return; }
      const t = envoyTalk(key as Speaker, f, s, this.me, this.mem);
      for (const l of t.lines) await this.hud.talk(who, l, tok);
      if (s.phase.kind !== 'explore' || tok.dead) return;
      await this.envoyMenu(f, who, tok);
    });
  }

  /** With an AI envoy during a scenario: lobby them, or offer a pledge. */
  private async envoyMenu(f: FactionId, who: Talker, tok: Token) {
    const s = this.s!;
    const e = (s.phase as { era: number }).era, sc = scenarioFor(e);
    const p = this.room.priv;
    const lobbied = !!p && `${e}:${this.me}:${f}` in p.lobby;
    const pledged = !!p?.alliances.some((a) => a.era === e && (a.from === f || a.to === f) && (a.status === 'offered' || a.status === 'sealed'));
    const opts = [
      ...(lobbied ? [] : [{ id: 'lobby', label: 'Try to change their mind.' }]),
      ...(pledged ? [] : [{ id: 'ally', label: 'Propose a pledge: vote together.' }]),
      { id: 'bye', label: 'That\'s all.' },
    ];
    const pick = await this.hud.choose(FACTIONS[f].envoyName, opts, tok);
    if (!pick || pick === 'bye' || tok.dead) return;
    const choice = await this.hud.choose(pick === 'lobby' ? 'Ask them to…' : 'Pledge to…', [...sc.options.map((o) => ({ id: o.id, label: o.label })), { id: 'x', label: 'Never mind.' }], tok);
    if (!choice || choice === 'x' || tok.dead) return;
    const label = sc.options.find((o) => o.id === choice)!.label.replace(/\.$/, '').toLowerCase();
    if (pick === 'lobby') {
      const key = `${e}:${this.me}:${f}`;
      this.room.send({ type: 'persuade', target: f, choice });
      const pv = await this.awaitPriv((v) => key in v.lobby, 3000);
      const ok = !!pv?.lobby[key];
      const yes: Record<FactionId, string> = { concord: 'You make a fair case. Fine. We\'ll see.', vanta: 'Hm. You have a spine. All right.', halcyon: 'Persuasive. And cheaper than arguing. Agreed.', mirrow: 'Your song carries. We will think on it.', drift: '...some of us are moved. enough of us...' };
      const no: Record<FactionId, string> = { concord: 'I hear you. I don\'t agree.', vanta: 'No.', halcyon: 'My board would never. I asked them. In my head.', mirrow: 'No, young one. Not this.', drift: '...no...' };
      await this.hud.talk(who, ok ? yes[f] : no[f], tok);
      await this.hud.talk({ name: 'YOU', accent: FACTIONS[this.me].color }, ok ? `They might ${label} now. Might.` : 'You can only push an envoy once per council.', tok);
    } else {
      this.room.send({ type: 'ally', target: f, choice });
      const pv = await this.awaitPriv((v) => v.alliances.some((a) => a.era === e && a.from === this.me && a.to === f && a.status !== 'offered'), 3000);
      const ok = pv?.alliances.find((a) => a.era === e && a.from === this.me && a.to === f)?.status === 'sealed';
      await this.hud.talk(who, ok ? `Agreed. We ${label}, together. Don't make me regret it.` : 'No. Not on that. Not with you.', tok);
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

  /** Another player: pledge, whisper. */
  private peerMenu(a: Actor) {
    return this.modal(async (tok) => {
      const s = this.s!;
      const p = this.room.peers.get(a.key);
      if (!p?.faction) return;
      const f = p.faction;
      const opts = [
        { id: 'whisper', label: `Whisper to ${a.name}.` },
        ...(s.phase.kind === 'explore' ? [{ id: 'ally', label: 'Propose a pledge: vote together.' }] : []),
        { id: 'bye', label: 'Never mind.' },
      ];
      const pick = await this.hud.choose(`${a.name} · ${FACTIONS[f].envoyName}`, opts, tok);
      if (pick === 'whisper') { this.hud.clearConsole(); this.openChat(f); return; }
      if (pick !== 'ally' || tok.dead || s.phase.kind !== 'explore') return;
      const sc = scenarioFor(s.phase.era);
      const choice = await this.hud.choose('Pledge to…', [...sc.options.map((o) => ({ id: o.id, label: o.label })), { id: 'x', label: 'Never mind.' }], tok);
      if (!choice || choice === 'x') return;
      this.room.send({ type: 'ally', target: f, choice });
      await this.hud.talk({ name: 'YOU', accent: FACTIONS[this.me].color }, `You offer ${a.name} a pledge. It will reach them privately.`, tok);
    });
  }

  private takeSeat() {
    const s = this.s;
    if (!s || s.phase.kind !== 'explore' || this.seatedLocal) return;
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
      this.hud.setKnob(null);
      this.refreshObjective();
    };
  }

  private telescope() {
    return this.modal(async (tok) => {
      const s = this.s!;
      const e = 'era' in s.phase ? s.phase.era : 1;
      const sc = scenarioFor(Math.max(1, e));
      await this.show(sc.scene, 'dissolve');
      for (const b of sc.brief(s)) await this.hud.caption(b, tok);
      if (!tok.dead) await this.toShip('dissolve');
    });
  }

  // ---- the phases -------------------------------------------------------------

  private async present(s: GameState, tok: Token, first: boolean) {
    const ph = s.phase;
    if (ph.kind === 'intro') return this.intro(tok);
    if (ph.kind === 'explore') return this.explore(ph.era, tok, first);
    if (ph.kind === 'council') return this.council(ph.era, tok);
    if (ph.kind === 'consequence') return this.consequence(ph.era, tok);
    if (ph.kind === 'epilogue') return this.epilogue(tok);
  }

  private async intro(tok: Token) {
    this.busy = true;
    this.music('space');
    const f = FACTIONS[this.me];
    const lines: [string, string][] = [
      ['galaxy', 'Humanity reached the outer planets. It did not arrive alone.'],
      ['exterior', 'The powers that share this sky meet aboard one ship: the ark Elysium.'],
      ['orbit', 'Every ship, every voice, every warning runs through one web of satellites: the Lattice. Every navy steers by it.'],
      ['orbit!', 'Anything that can keep you safe can also be aimed.'],
      ['exterior', 'How do you keep space peaceful when every power depends on it for its own security? The council has one decade to find out.'],
      ['exterior', `You are ${f.envoyName}, envoy of ${f.name}. Your shuttle has just docked.`],
    ];
    let skip = false;
    this.hud.setKnob('SKIP');
    this.hud.onKnob = () => { skip = true; };
    for (const [sc, text] of lines) {
      if (tok.dead || skip) break;
      const id = sc.replace('!', '');
      await this.show(id, this.current === '' ? 'black' : 'dissolve');
      if (sc.endsWith('!')) { this.stage.glitch = 1; audio.sfx('glitch'); const o = this.scene('orbit'); o.p.lattice = 'cage'; o.p.color = '#ff5fb4'; setTimeout(() => { o.p.lattice = 'kite'; o.p.color = '#3fe0d0'; }, 1400); }
      const t2 = new Token();
      const watch = setInterval(() => { if (skip || tok.dead) t2.kill(); }, 100);
      await this.hud.caption(text, t2);
      clearInterval(watch);
    }
    this.hud.setKnob(null);
    if (tok.dead) return;
    // sealed orders: your secret agenda
    const pv = await this.awaitPriv(() => true, 3000);
    if (pv && !tok.dead) {
      const ag = AGENDAS[pv.agenda];
      const card = el('div', 'panel orders');
      card.innerHTML = `<div class="end-kicker">SEALED ORDERS · FOR ${f.envoyName.toUpperCase()} ONLY</div><div class="end-title">${ag.title.toUpperCase()}</div><div class="end-epigraph">${ag.brief}</div><div class="dim small">Every envoy carries orders like these. Nobody shows theirs. Whether you follow them is up to you. History will check.</div>`;
      this.layer.replaceChildren(card);
      audio.sfx('reveal');
      this.hud.note('<span class="dim">Click to come aboard.</span>');
      await waitInput(this.stage.root, undefined, tok);
      this.layer.replaceChildren();
    }
    if (tok.dead) return;
    this.setGoal('Come aboard. The council is gathering.');
    this.room.send({ type: 'ready' });
    await this.toShip('black');
    const kite = this.ship.actors.find((a) => a.key === 'kite');
    if (kite) kite.bubble = { text: `Welcome aboard, ${f.short}!`, until: performance.now() + 4000 };
  }

  private async explore(era: number, tok: Token, first: boolean) {
    const s = this.s!;
    const sc = scenarioFor(era);
    this.seatedLocal = s.seated.includes(this.me);
    if (!this.introSeen.has(era)) {
      this.introSeen.add(era);
      this.busy = true;
      audio.sfx('alarm');
      if (!first) await sleep(500);
      await this.show(sc.scene, era === 4 ? 'glitch' : 'black');
      this.music(era === 4 ? 'crisis' : 'tension');
      this.title(`${sc.year} · ${sc.title}`);
      const view = this.scene(sc.scene);
      if (era === 1 && view.p) void tween(view.p, { fleet: 0.45 }, 6000, ease.out);
      if (era === 2 && view.p) view.p.lattice = s.lattice === 'held' ? 'held' : s.lattice;
      if (era === 4) { this.stage.tint = '#5a0f26'; this.stage.glitch = 1; }
      for (const b of sc.brief(s)) { await this.hud.caption(b, tok); if (tok.dead) return; }
      this.stage.tint = null;
    }
    if (tok.dead) return;
    this.setGoal(`<b>${sc.year} · ${sc.title}.</b> ${sc.prompt} Ask the crew what's at stake, find the envoys, make pledges. When you're ready, take <b>your seat</b> in the Council Chamber.`);
    if (this.ship.area === 'council' && !this.seatedLocal) this.ship.place('concourse', 'council');
    await this.toShip('dissolve');
    if (this.seatedLocal) this.seatedUi();
    const kite = this.ship.actors.find((a) => a.key === 'kite');
    if (kite) kite.bubble = { text: 'The council sits when everyone is seated.', until: performance.now() + 5000 };
    this.toast(`<b>${sc.year} · ${sc.title}</b><br>${sc.prompt}`);
  }

  /** The council in session. */
  private async council(era: number, tok: Token) {
    const sc = scenarioFor(era);
    this.busy = true;
    this.seatedLocal = false;
    this.hud.setKnob(null);
    this.shot.alert = era === 4;
    this.shot.lit = {};
    this.shot.speaker = null;
    this.shot.shot = 'wide';
    this.music(era === 4 ? 'crisis' : 'council');
    await this.show('shot', 'black');
    this.title('THE COUNCIL IS IN SESSION');
    await sleep(1800);
    if (tok.dead) return;
    this.shot.shot = 'window';
    await sleep(1200);
    if (tok.dead) return;
    for (const l of sc.intro(this.s!)) { await this.line(l, tok, sc.scene); if (tok.dead) return; }
    await this.playStatements(era, tok, sc.scene);
    if (tok.dead) return;
    // your turn to speak (or not)
    for (let i = 0; i < MAX_STATEMENTS; i++) {
      this.shot.shot = 'shoulder';
      this.shot.speaker = this.me;
      await this.show('shot', 'cut');
      const k = await this.hud.choose(i === 0 ? 'The floor is yours.' : 'Anything else?', [
        { id: 'back', label: 'Argue for one course…' },
        { id: 'oppose', label: 'Argue against one…' },
        { id: 'vouch', label: 'Vouch for another envoy…' },
        { id: 'distrust', label: 'Cast doubt on another envoy…' },
        { id: 'plead', label: 'Ask everyone to slow down.' },
        { id: 'done', label: i === 0 ? 'Say nothing. Listen.' : 'That\'s all. Call the vote.' },
      ], tok);
      this.shot.speaker = null;
      if (!k || k === 'done' || tok.dead) break;
      let option: string | undefined, target: FactionId | undefined;
      if (k === 'back' || k === 'oppose') {
        const o = await this.hud.choose(k === 'back' ? 'Argue that we…' : 'Argue that we must not…', [...sc.options.map((x) => ({ id: x.id, label: x.label.replace(/\.$/, '').toLowerCase() })), { id: 'x', label: 'Never mind.' }], tok);
        if (!o || o === 'x') { i--; continue; }
        option = o;
      }
      if (k === 'vouch' || k === 'distrust') {
        const o = await this.hud.choose(k === 'vouch' ? 'Vouch for…' : 'Cast doubt on…', [...FACTION_IDS.filter((f) => f !== this.me).map((f) => ({ id: f, label: FACTIONS[f].envoyName })), { id: 'x', label: 'Never mind.' }], tok);
        if (!o || o === 'x') { i--; continue; }
        target = o as FactionId;
      }
      const before = this.s!.statements.length;
      this.room.send({ type: 'state', kind: k as Statement['kind'], option, target });
      await this.until(() => this.s!.statements.length > before, 3000);
      await this.playStatements(era, tok, sc.scene);
      if (tok.dead) return;
    }
    // pledges offered to you, answered at the table
    for (const a of (this.room.priv?.alliances ?? []).filter((x) => x.era === era && x.to === this.me && x.status === 'offered')) {
      const label = sc.options.find((o) => o.id === a.choice)!.label.replace(/\.$/, '').toLowerCase();
      this.shot.speaker = a.from;
      this.shot.shot = 'wide';
      await this.show('shot', 'cut');
      const r = await this.hud.choose(`${FACTIONS[a.from].envoyName} catches your eye: pledge to ${label}, together?`, [{ id: 'y', label: 'Nod. (Accept the pledge.)' }, { id: 'n', label: 'Look away. (Decline.)' }], tok);
      if (tok.dead) return;
      this.room.send({ type: 'allyReply', id: a.id, accept: r === 'y' });
      this.shot.speaker = null;
    }
    // the vote: in secret, no clock
    const c = this.closeup(sc.scene);
    c.p.focus = null; c.p.alert = era === 4; c.p.lit = {};
    await this.show('closeup', 'dissolve');
    await this.playStatements(era, tok, sc.scene);
    if (tok.dead) return;
    const pick = await this.hud.choose(sc.prompt, sc.options, tok);
    if (!pick || tok.dead) return;
    this.room.send({ type: 'vote', choice: pick });
    c.p.lit[this.me] = this.stage.time;
    while (!tok.dead) {
      const s = this.s!;
      const waiting = FACTION_IDS.filter((f) => s.seats.find((x) => x.faction === f)?.playerId && !s.voted.includes(f) && f !== this.me);
      this.hud.note(`You voted: <b>${sc.options.find((o) => o.id === pick)!.label}</b><br><span class="dim">${waiting.length ? `Waiting for ${waiting.map((f) => FACTIONS[f].short).join(', ')}. Nobody sees any vote until all are in.` : 'Counting…'}</span>`);
      await sleep(600);
      if (this.unplayed(era).length) await this.playStatements(era, tok, sc.scene);
    }
  }

  private stKey(x: Statement) { return `${x.era}:${x.by}:${x.kind}:${x.option ?? ''}:${x.target ?? ''}`; }
  private unplayed(era: number) { return (this.s?.statements ?? []).filter((x) => x.era === era && !this.shownStatements.has(this.stKey(x))); }

  private async playStatements(era: number, tok: Token, view: string) {
    for (const st of this.unplayed(era)) {
      this.shownStatements.add(this.stKey(st));
      await this.line({ who: ENVOY_OF[st.by], text: st.text }, tok, view);
      if (tok.dead) return;
    }
  }

  private until(cond: () => boolean, ms: number) {
    return new Promise<void>((resolve) => { const t0 = Date.now(); const iv = setInterval(() => { if (cond() || Date.now() - t0 > ms) { clearInterval(iv); resolve(); } }, 80); });
  }

  /** The reveal and what it caused. */
  private async consequence(era: number, tok: Token) {
    const s = this.s!;
    const o = s.outcomes.find((x) => x.era === era)!;
    const sc = scenarioFor(era);
    this.busy = true;
    this.stage.tint = null;
    this.hud.clearConsole();
    this.shot.shot = 'wide'; this.shot.lit = {}; this.shot.speaker = null; this.shot.alert = false;
    this.current = '';
    await this.show('shot', 'black');
    this.music('council');
    this.hud.note('<span class="dim">Every vote is in. The council reveals them, one by one.</span>');
    const tags = el('div', 'seat-tags no-advance');
    this.layer.replaceChildren(tags);
    await sleep(900);
    for (const f of FACTION_IDS) {
      if (tok.dead) return;
      const [hx, hy] = this.shot.headOf(f, this.stage.time);
      const jam = o.jammed.includes(f);
      const tag = el('div', `seat-tag${f === this.me ? ' me' : ''}${jam ? ' jammed' : ''}`);
      tag.style.setProperty('--fc', FACTIONS[f].color);
      tag.style.left = `calc(var(--u) * ${hx * U})`;
      tag.style.top = `calc(var(--u) * ${(hy - 6) * U})`;
      tag.append(el('span', 'rv-name', FACTIONS[f].short), el('span', 'rv-choice', jam ? 'VOTE NEVER ARRIVED' : sc.options.find((x) => x.id === o.choices[f])?.label ?? '—'));
      tags.appendChild(tag);
      this.shot.lit[f] = this.stage.time;
      audio.sfx('blip', 0.7 + FACTION_IDS.indexOf(f) * 0.15);
      await sleep(700);
    }
    this.hud.note('<span class="dim">Click to continue.</span>');
    await waitInput(this.stage.root, undefined, tok);
    if (tok.dead) return;
    const label = (id: string) => sc.options.find((x) => x.id === id)!.label.replace(/\.$/, '').toLowerCase();
    for (const a of o.alliances) {
      if (a.status === 'kept') await this.hud.caption(`${FACTIONS[a.from].short} and ${FACTIONS[a.to].short} pledged to ${label(a.choice)}. Both kept their word.`, tok);
      if (a.status === 'broken') { audio.sfx('glitch'); this.stage.glitch = 0.4; await this.hud.caption(`${FACTIONS[a.from].short} and ${FACTIONS[a.to].short} pledged to ${label(a.choice)}. ${a.breakers!.map((f) => FACTIONS[f].short).join(' and ')} broke it. Everyone saw.`, tok); }
      if (tok.dead) return;
    }
    if (o.jammed.length) { this.stage.glitch = 0.6; await this.hud.caption(`${o.jammed.map((f) => FACTIONS[f].short).join(' and ')}: the vote never reached the relay. Someone will want to know why.`, tok); }
    if (tok.dead) return;
    tags.classList.add('out');
    await this.show(sc.scene, 'dissolve');
    this.layer.replaceChildren();
    this.hud.clearConsole();
    this.playAct(o.act);
    await sleep(o.act.startsWith('launch:luna') ? 5200 : 3800);
    if (tok.dead) return;
    for (const l of o.lines) { await this.line(l, tok, sc.scene); if (tok.dead) return; }
    this.layer.replaceChildren(this.newsPanel(o.news));
    await this.hud.caption(`ABOARD THE ELYSIUM: ${o.shipNote}`, tok);
    if (tok.dead) return;
    const last = era >= 4;
    this.hud.note(last ? 'The decade is over.' : 'The council adjourns. The ship will remember this.');
    this.hud.setKnob(last ? 'CONTINUE' : 'LEAVE THE CHAMBER', true);
    this.hud.onKnob = () => {
      if (tok.dead) return;
      this.room.send({ type: 'ready' });
      this.hud.setKnob(null);
      this.layer.replaceChildren();
      if (last) { this.hud.note('<span class="dim">Waiting for everyone…</span>'); return; }
      this.setGoal('The council has adjourned. Walk the ship; the next crisis comes when everyone has left the chamber.');
      this.ship.place('council', 600, 'l');
      void this.toShip('dissolve');
    };
  }

  // ---- presentation helpers ------------------------------------------------------

  private title(text: string) {
    const t = el('div', 'era-title', text);
    this.stage.overlay.appendChild(t);
    setTimeout(() => t.classList.add('out'), 2600);
    setTimeout(() => t.remove(), 3400);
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
    if (kind === 'mire' && sc.p) { sc.p.state = arg === 'drained' ? 'drained' : 'normal'; audio.sfx(arg === 'drained' ? 'powerdown' : 'chord'); }
    if (kind === 'launch' && sc.p) {
      sc.p.mode = arg; sc.p.eventAt = now;
      if (arg === 'strike') { audio.sfx('laser'); setTimeout(() => { audio.sfx('boom'); this.stage.flash = 1; this.stage.shake = 1.6; sc.p.state = 'scar'; }, 600); }
      if (arg === 'luna') setTimeout(() => { audio.sfx('boom'); this.stage.flash = 1; this.stage.shake = 1.4; }, 2600);
      if (arg === 'dark') { audio.sfx('powerdown'); audio.setMood('dark'); }
    }
  }

  // ---- the thousand years ----------------------------------------------------

  private async epilogue(tok: Token) {
    const s = this.s!;
    this.busy = true;
    this.stage.tint = null;
    this.layer.replaceChildren();
    audio.setMood('silence', 1);
    const fu = computeFuture(s);
    const c = this.closeup('galaxy');
    c.p.focus = null; c.p.lit = {}; c.p.alert = false; c.p.age = 0; c.p.after = null;
    await this.show('closeup', 'black');
    void this.hud.caption('Your decade is over. The sky keeps going.', tok);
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
      await this.show(id, this.current === 'closeup' ? 'white' : 'dissolve');
      await this.hud.caption(v.text, tok);
    }
    const bright = fu.sky === 'web' || fu.sky === 'kite';
    const end = this.closeup('future');
    end.p.after = bright ? 'kept' : 'ruin';
    end.p.age = 1;
    await this.show('closeup', 'dissolve');
    const card = el('div', 'panel end-card');
    card.append(el('div', 'end-kicker', 'YEAR 3300'), el('div', 'end-title', ending.title.toUpperCase()), el('div', 'end-epigraph', ending.epigraph));
    this.layer.replaceChildren(card);
    this.hud.note('<span class="dim">The future you made together. Click to open everyone\'s sealed orders.</span>');
    await waitInput(this.stage.root, undefined, tok);
    if (tok.dead) return;
    const board = el('div', 'panel board');
    board.appendChild(el('div', 'banner', 'THE SEALED ORDERS, OPENED'));
    for (const r of reckoning(s)) {
      const row = el('div', `bd-row${r.faction === this.me ? ' me' : ''}`);
      row.style.setProperty('--fc', FACTIONS[r.faction].color);
      row.append(canvasCopy(EMBLEMS[r.faction], 'emb-sm'), el('span', 'bd-name', FACTIONS[r.faction].short), el('span', 'bd-legacy', `<b>${r.agendaTitle}.</b> ${r.met ? '<span class="hl">Achieved.</span>' : 'Not achieved.'}${r.kept ? ` ${r.kept} pledge${r.kept > 1 ? 's' : ''} kept.` : ''}${r.broken ? ` <span class="red">${r.broken} broken.</span>` : ''}${r.sabotaged ? ' <span class="red">Sabotage.</span>' : ''}<div class="dim small">${r.legacy}</div>`));
      board.appendChild(row);
    }
    this.layer.replaceChildren(board);
    this.hud.note('<span class="dim">Click to continue.</span>');
    await waitInput(this.stage.root, undefined, tok);
    if (tok.dead) return;
    const tr = el('div', 'panel truths no-advance');
    tr.appendChild(el('div', 'banner pink', 'WHAT NOBODY KNEW'));
    for (const t of truths(s)) tr.appendChild(el('p', 'truth', t));
    const seen = recordEnding(ending.id);
    tr.appendChild(el('div', 'end-kicker', `FUTURES DISCOVERED · ${seen.length}/${Object.keys(ENDINGS).length}`));
    const again = el('button', 'btn primary', '◆ MAIN MENU');
    again.onclick = () => this.exit();
    tr.appendChild(again);
    this.layer.replaceChildren(tr);
    this.hud.clearConsole();
  }
}

function escapeHtml(s: string) { return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!)); }

export function seenEndings(): string[] {
  try { return JSON.parse(localStorage.getItem('elysium.endings5') ?? '[]'); } catch { return []; }
}
function recordEnding(id: string) {
  const s = seenEndings();
  if (!s.includes(id)) s.push(id);
  try { localStorage.setItem('elysium.endings5', JSON.stringify(s)); } catch { /* ignore */ }
  return s;
}
