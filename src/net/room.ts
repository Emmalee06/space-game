import { CHARACTERS, CHAR_IDS, type CharId, type ComboId } from '../content/characters';
import { Bots } from '../sim/bots';
import { act, createGame, publicView, syncPrivate, tick, type Host } from '../sim/rules';
import type { Action, GameState, PrivMsg, PrivateView } from '../sim/types';
import type { Transport } from './transport';

/**
 * A Room is one game session.
 *
 * One player is the HOST: their browser runs the rules (src/sim) and
 * broadcasts state. Everyone sends Actions "up" and renders what comes back.
 * Movement is different: every client owns its own position and broadcasts
 * it on `pos` ~12 times a second, so walking never waits for the network.
 *
 * Topics:
 *   up         client → host   hello / pick / ping / act / bye
 *   lobby      host → all      players + characters   [retained]
 *   state      host → all      public GameState        [retained]
 *   pos        all → all       {id,x,y,d,m,c}          [fast]
 *   chat       all → all       proximity speech bubbles
 *   priv/<id>  host → one      objective, intel, evidence, NPC replies, offers
 *
 * Empty seats are filled by bots that the host runs (src/sim/bots.ts). Their
 * positions go out on `pos` like anyone else's.
 */

export interface LobbyPlayer { id: string; name: string; char: CharId | null; seen: number }
export interface Lobby { v: 5; host: string; room: string; players: LobbyPlayer[]; started: boolean }

export type UpMsg =
  | { t: 'hello'; id: string; name: string }
  | { t: 'pick'; id: string; char: CharId }
  | { t: 'ping'; id: string }
  | { t: 'act'; id: string; action: Action }
  | { t: 'bye'; id: string };

/** Position packet. c = what they're doing (channel kind + progress) for others to see. */
export interface PosMsg { id: string; x: number; y: number; d: number; m: 0 | 1; c?: [string, number]; at: number }
export interface ChatMsg { id: string; text: string; x: number; y: number; at: number }

export const MIN_PLAYERS = 1;
export const MAX_PLAYERS = 4;

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
export const newCode = () => Array.from({ length: 4 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('');
export const newId = () => Math.random().toString(36).slice(2, 10);

interface Sample { t: number; x: number; y: number; d: number; m: boolean; c?: [string, number] }

export class Room {
  readonly id = newId();
  lobby: Lobby;
  state: GameState | null = null;
  host: Host | null = null;
  /** host clock minus local clock */
  clockOffset = 0;
  error: string | null = null;

  // Private inbox
  secret: PrivateView | null = null;
  toasts: string[] = [];
  proposals: string[] = [];
  comboOffers: { from: string; combo: ComboId; split: number }[] = [];
  bots: Bots | null = null;
  private lastBotPos = 0;
  private lastTick = 0;
  private replies = new Map<number, (lines: string[]) => void>();
  private reqSeq = 1;

  // Real-time
  others = new Map<string, Sample[]>();
  bubbles: ChatMsg[] = [];

  private listeners = new Set<() => void>();
  private privListeners = new Set<(m: PrivMsg) => void>();
  private timers: number[] = [];
  private lastPush = 0;
  private seen = new Map<string, number>();

  constructor(readonly transport: Transport, readonly code: string, readonly isHost: boolean, public name: string) {
    this.lobby = { v: 5, host: isHost ? this.id : '', room: code, players: [], started: false };
  }

  on(fn: () => void) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  listenPriv(fn: (m: PrivMsg) => void) { this.privListeners.add(fn); return () => this.privListeners.delete(fn); }
  private emit() { this.listeners.forEach((f) => f()); }

  get me(): LobbyPlayer | undefined { return this.lobby.players.find((p) => p.id === this.id); }
  hostNow() { return Date.now() + this.clockOffset; }

  async join() {
    const topics = ['lobby', 'state', 'pos', 'chat', `priv/${this.id}`];
    if (this.isHost) topics.push('up');
    await this.transport.connect(this.code, topics, (t, m) => this.onMessage(t, m));
    if (this.isHost) {
      this.lobby.players.push({ id: this.id, name: this.name, char: null, seen: Date.now() });
      this.pushLobby();
      this.timers.push(window.setInterval(() => this.hostTick(), 100));
    } else {
      this.up({ t: 'hello', id: this.id, name: this.name });
      // Keep saying hello until the host lists us (messages can race the subscription).
      const retry = window.setInterval(() => { if (this.me) clearInterval(retry); else this.up({ t: 'hello', id: this.id, name: this.name }); }, 1500);
      this.timers.push(retry);
    }
    this.timers.push(window.setInterval(() => this.up({ t: 'ping', id: this.id }), 3000));
  }

  leave() {
    this.up({ t: 'bye', id: this.id });
    this.timers.forEach(clearInterval);
    setTimeout(() => this.transport.close(), 200);
  }

  // ---- client API ----------------------------------------------------------

  pick(char: CharId) { this.up({ t: 'pick', id: this.id, char }); }
  send(action: Action) { this.up({ t: 'act', id: this.id, action }); }

  /** Send an NPC/object request and wait for the host's reply lines. */
  ask(action: Extract<Action, { req: number }>): Promise<string[]> {
    const req = this.reqSeq++;
    return new Promise((resolve) => {
      const timer = setTimeout(() => { this.replies.delete(req); resolve(['(No answer. The line crackles.)']); }, 4000);
      this.replies.set(req, (l) => { clearTimeout(timer); resolve(l); });
      this.send({ ...action, req });
    });
  }

  sendPos(x: number, y: number, d: number, moving: boolean, c?: [string, number]) {
    const msg: PosMsg = { id: this.id, x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, d, m: moving ? 1 : 0, at: this.hostNow() };
    if (c) msg.c = [c[0], Math.round(c[1] * 100) / 100];
    if (this.host) this.host.pos[this.id] = { x, y, dir: d, moving, at: msg.at };
    this.transport.publish('pos', msg, { fast: true });
  }

  say(text: string, x: number, y: number) {
    const clean = text.replace(/\s+/g, ' ').trim().slice(0, 90);
    if (clean) this.transport.publish('chat', { id: this.id, text: clean, x, y, at: Date.now() } satisfies ChatMsg);
  }

  /** Interpolated position of another player, rendered ~110ms in the past. */
  sampleOther(id: string, now = performance.now()): Sample | null {
    const buf = this.others.get(id);
    if (!buf?.length) return null;
    const t = now - 110;
    if (t <= buf[0].t) return buf[0];
    for (let i = buf.length - 1; i >= 0; i--) {
      if (buf[i].t <= t) {
        const a = buf[i], b = buf[i + 1];
        if (!b) return a;
        const k = (t - a.t) / Math.max(1, b.t - a.t);
        return { ...b, x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
      }
    }
    return buf[buf.length - 1];
  }

  private up(m: UpMsg) {
    if (this.isHost) this.handleUp(m);
    else this.transport.publish('up', m);
  }

  // ---- host ----------------------------------------------------------------

  /** Host only: begin the game with everyone who has picked a character. */
  startGame() {
    if (!this.isHost) return;
    const seats: { id: string; name: string; char: CharId; bot?: boolean }[] = this.lobby.players.filter((p) => p.char).map((p) => ({ id: p.id, name: p.name, char: p.char! }));
    if (!seats.length) return;
    // Fill the empty characters with bots so there are always four at the table.
    for (const c of CHAR_IDS) if (!seats.some((s) => s.char === c)) seats.push({ id: `bot-${c}-${newId().slice(0, 4)}`, name: CHARACTERS[c].name, char: c, bot: true });
    this.host = createGame(seats, Date.now());
    this.bots = new Bots(this.host);
    this.state = publicView(this.host);
    this.lobby.started = true;
    this.pushLobby();
    this.pushState(true);
    this.flushPriv();
  }

  /** Host only: play again with the same people and characters. */
  restart() { if (this.isHost) { this.toasts = []; this.proposals = []; this.comboOffers = []; this.startGame(); } }

  /** Host only: everyone goes back to character select. */
  toLobby() {
    if (!this.isHost) return;
    this.host = null; this.bots = null; this.state = null;
    this.lobby.started = false;
    this.pushLobby();
    this.emit();
  }

  private hostTick() {
    const now = Date.now();
    if (!this.lobby.started) {
      const before = this.lobby.players.length;
      this.lobby.players = this.lobby.players.filter((p) => p.id === this.id || now - p.seen < 12_000);
      if (this.lobby.players.length !== before) this.pushLobby();
      return;
    }
    const h = this.host;
    if (!h) return;
    for (const p of h.pub.players) {
      const seen = p.id === this.id ? now : this.seen.get(p.id) ?? now;
      const connected = p.bot || now - seen < 15_000;
      if (connected !== p.connected) { p.connected = connected; h.dirty = true; }
    }
    const dt = this.lastTick ? Math.min(0.25, (now - this.lastTick) / 1000) : 0.1;
    this.lastTick = now;
    this.bots?.tick(now, dt);
    tick(h, now);
    this.publishBots(now);
    this.pushState();
    this.flushPriv();
  }

  private handleUp(m: UpMsg) {
    if (!this.isHost) return;
    const now = Date.now();
    this.seen.set(m.id, now);
    let p = this.lobby.players.find((x) => x.id === m.id);
    if (p) p.seen = now;
    switch (m.t) {
      case 'hello':
        if (!p && !this.lobby.started && this.lobby.players.length < MAX_PLAYERS) {
          p = { id: m.id, name: (m.name || 'Player').slice(0, 14), char: null, seen: now };
          this.lobby.players.push(p);
        }
        this.pushLobby();
        if (this.host) this.pushState(true);
        break;
      case 'pick': {
        if (!p || this.lobby.started || !CHAR_IDS.includes(m.char)) return;
        const taken = new Set(this.lobby.players.filter((x) => x.id !== m.id && x.char).map((x) => x.char!));
        if (taken.has(m.char)) return; // one of each character
        p.char = m.char;
        this.pushLobby();
        break;
      }
      case 'act':
        if (!this.host) return;
        act(this.host, m.id, m.action, now);
        this.pushState();
        this.flushPriv();
        break;
      case 'bye':
        if (!this.lobby.started) { this.lobby.players = this.lobby.players.filter((x) => x.id !== m.id); this.pushLobby(); }
        else this.seen.set(m.id, 0);
        break;
      case 'ping':
        break;
    }
  }

  private pushLobby() { this.transport.publish('lobby', this.lobby, { retain: true }); }

  private pushState(force = false) {
    const h = this.host;
    if (!h) return;
    const now = Date.now();
    if (!force && (!h.dirty || now - this.lastPush < 150)) return;
    h.dirty = false;
    this.lastPush = now;
    this.transport.publish('state', { host: this.id, at: now, state: publicView(h) }, { retain: true });
  }

  /** Bots' positions go out like a player's would. */
  private publishBots(now: number) {
    const h = this.host;
    if (!h || !this.bots || now - this.lastBotPos < 90) return;
    this.lastBotPos = now;
    for (const id of this.bots.ids) {
      const ps = h.pos[id];
      if (!ps) continue;
      const msg: PosMsg = { id, x: Math.round(ps.x * 10) / 10, y: Math.round(ps.y * 10) / 10, d: ps.dir, m: ps.moving ? 1 : 0, at: now };
      this.transport.publish('pos', msg, { fast: true });
    }
  }

  private flushPriv() {
    const h = this.host;
    if (!h) return;
    syncPrivate(h);
    for (const { to, msg } of h.out.splice(0)) {
      if (this.bots?.ids.includes(to)) continue;
      if (to === this.id) this.onPriv(msg);
      else this.transport.publish(`priv/${to}`, msg);
    }
  }

  // ---- all -----------------------------------------------------------------

  private onPriv(m: PrivMsg) {
    switch (m.t) {
      case 'secret': this.secret = m.s; break;
      case 'reply': { const r = this.replies.get(m.req); this.replies.delete(m.req); r?.(m.lines); break; }
      case 'toast': this.toasts.push(m.text); break;
      case 'proposal': if (!this.proposals.includes(m.from)) this.proposals.push(m.from); break;
      case 'comboOffer': this.comboOffers = [...this.comboOffers.filter((c) => c.from !== m.from), { from: m.from, combo: m.combo, split: m.split }]; break;
    }
    this.privListeners.forEach((f) => f(m));
    this.emit();
  }

  private onMessage(topic: string, msg: unknown) {
    if (topic === 'up') { this.handleUp(msg as UpMsg); return; }
    if (topic === 'pos') {
      const p = msg as PosMsg;
      if (p.id === this.id) return;
      this.seen.set(p.id, Date.now());
      if (this.host && !this.bots?.ids.includes(p.id)) this.host.pos[p.id] = { x: p.x, y: p.y, dir: p.d, moving: !!p.m, at: p.at };
      let buf = this.others.get(p.id);
      if (!buf) this.others.set(p.id, (buf = []));
      const t = performance.now();
      buf.push({ t, x: p.x, y: p.y, d: p.d, m: !!p.m, c: p.c });
      while (buf.length > 2 && buf[1].t < t - 1000) buf.shift();
      return;
    }
    if (topic === 'chat') {
      const c = msg as ChatMsg;
      this.bubbles.push({ ...c, at: performance.now() });
      if (this.bubbles.length > 20) this.bubbles.shift();
      this.emit();
      return;
    }
    if (topic === `priv/${this.id}`) { this.onPriv(msg as PrivMsg); return; }
    if (topic === 'lobby') {
      const l = msg as Lobby;
      if (this.isHost || l.v !== 5 || l.room !== this.code) { this.emit(); return; }
      this.lobby = l;
      if (!l.started) this.state = null;
    } else if (topic === 'state') {
      const m = msg as { host: string; at: number; state: GameState };
      if (this.isHost) { this.emit(); return; } // the host renders its live state, not the echo
      if (this.lobby.host && m.host !== this.lobby.host) return;
      if (!this.lobby.started) return;
      if (this.state && m.state.epoch !== this.state.epoch) { this.toasts = []; this.proposals = []; this.comboOffers = []; }
      // Smooth the clock estimate; jumps would make timers flicker.
      const off = m.at - Date.now();
      this.clockOffset = this.state ? this.clockOffset * 0.8 + off * 0.2 : off;
      this.state = m.state;
    }
    this.emit();
  }
}

export const takenChars = (l: Lobby) => new Set(l.players.map((p) => p.char).filter(Boolean) as CharId[]);
