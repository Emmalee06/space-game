import { act, createGame, privateView, publicView, seatChanged, start, type Action } from '../game/game';
import type { FactionId, GameState, PrivateView } from '../game/types';
import { FACTION_IDS } from '../game/types';
import type { Channel, Transport } from './transport';

/**
 * A Room is one game session. One player is the HOST: their browser runs the
 * rules (src/game) and broadcasts state. Everyone else sends Actions "up" and
 * renders what comes back. If the host leaves, the room ends (v1).
 *
 * Messages are small JSON objects on these channels:
 *   up    : client → host   (hello, pick, game actions, pings)
 *   lobby : host → all      (players, factions) [retained]
 *   state : host → all      (the public GameState, no secrets) [retained]
 *   priv  : host → one      (that player's agenda, alliances and intel)
 *   chat  : all → all       (talk aboard the ship; `to` makes it a whisper). The host
 *                            also reads public chat into the rules: it is your stance.
 *   pos   : all → all       (where each player is walking, several times a second)
 *
 * There are no clocks: the host only advances the game when players act.
 */

export interface LobbyPlayer { id: string; name: string; faction: FactionId | null; seen: number }
export interface Lobby { host: string; players: LobbyPlayer[]; started: boolean; room: string }

export type UpMsg =
  | { t: 'hello'; id: string; name: string }
  | { t: 'pick'; id: string; faction: FactionId }
  | { t: 'ping'; id: string }
  | { t: 'act'; id: string; action: Action }
  | { t: 'bye'; id: string };

/** A player's avatar aboard the ark. */
export interface PosMsg { id: string; name: string; faction: FactionId | null; area: string; x: number; y: number; face: 'l' | 'r' | 'u' | 'd'; moving: boolean; at: number }

export interface ChatMsg { from: string; fromId?: string; fromFaction: FactionId | null; to: FactionId | null; text: string; at: number }

export const MIN_PLAYERS = 1;
export const MAX_PLAYERS = 5;

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
export const newCode = () => Array.from({ length: 4 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('');
export const newId = () => Math.random().toString(36).slice(2, 10);

export class Room {
  readonly id = newId();
  lobby: Lobby;
  state: GameState | null = null;
  /** This player's private view (agenda, alliances, intel). */
  priv: PrivateView | null = null;
  /** Where this player's own avatar is (the host uses it to judge who witnessed what). */
  myArea = '';
  chat: ChatMsg[] = [];
  /** Other players' avatars, by player id (last heard position). */
  peers = new Map<string, PosMsg & { heard: number }>();
  /** Called for each chat message as it arrives (speech bubbles). */
  onChat: ((c: ChatMsg) => void) | null = null;
  error: string | null = null;
  private listeners = new Set<() => void>();
  private timers: number[] = [];
  private lastStateSeq = 0;

  constructor(readonly transport: Transport, readonly code: string, readonly isHost: boolean, public name: string) {
    this.lobby = { host: isHost ? this.id : '', players: [], started: false, room: code };
  }

  on(fn: () => void) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  private emit() { this.listeners.forEach((f) => f()); }

  get me(): LobbyPlayer | undefined { return this.lobby.players.find((p) => p.id === this.id); }
  get myFaction(): FactionId | null { return this.me?.faction ?? null; }

  async join() {
    await this.transport.connect(this.code, (ch, msg) => this.onMessage(ch, msg));
    if (this.isHost) {
      this.lobby.players.push({ id: this.id, name: this.name, faction: null, seen: Date.now() });
      this.pushLobby();
      // Host loop: prune silent players in the lobby, hand dropped players' seats to the AI.
      this.timers.push(window.setInterval(() => this.hostTick(), 500));
    } else {
      this.up({ t: 'hello', id: this.id, name: this.name });
    }
    this.timers.push(window.setInterval(() => this.up({ t: 'ping', id: this.id }), 3000));
  }

  leave() {
    this.up({ t: 'bye', id: this.id });
    this.timers.forEach(clearInterval);
    setTimeout(() => this.transport.close(), 200);
  }

  // ---- client API ----------------------------------------------------------

  pick(faction: FactionId) { this.up({ t: 'pick', id: this.id, faction }); }
  send(action: Action) { this.up({ t: 'act', id: this.id, action }); }
  say(text: string, to: FactionId | null) {
    this.transport.publish('chat', { from: this.name, fromId: this.id, fromFaction: this.myFaction, to, text, at: Date.now() } satisfies ChatMsg);
  }

  /** Tell everyone where this player's avatar is. */
  sendPos(p: Omit<PosMsg, 'id' | 'name' | 'faction' | 'at'>) {
    this.myArea = p.area;
    this.transport.publish('pos', { ...p, id: this.id, name: this.name, faction: this.myFaction, at: Date.now() } satisfies PosMsg);
  }

  private up(m: UpMsg) {
    if (this.isHost) this.handleUp(m); // host handles its own messages directly
    else this.transport.publish('up', m);
  }

  // ---- host ----------------------------------------------------------------

  /** Host only: begin the game with the current lobby. */
  startGame() {
    if (!this.isHost) return;
    const seats = this.lobby.players.filter((p) => p.faction).map((p) => ({ faction: p.faction!, playerId: p.id, name: p.name }));
    this.state = createGame(seats, Math.floor(Math.random() * 2 ** 31));
    start(this.state);
    this.lobby.started = true;
    this.pushLobby();
    this.pushState();
  }

  private hostTick() {
    const now = Date.now();
    if (!this.lobby.started) {
      const before = this.lobby.players.length;
      this.lobby.players = this.lobby.players.filter((p) => p.id === this.id || now - p.seen < 12_000);
      if (this.lobby.players.length !== before) this.pushLobby();
      return;
    }
    if (!this.state) return;
    // A player who vanishes mid-game is replaced by the AI after 20s.
    let changed = false;
    for (const seat of this.state.seats) {
      const p = this.lobby.players.find((x) => x.id === seat.playerId);
      if (seat.playerId && seat.playerId !== this.id && (!p || now - p.seen > 20_000)) {
        seat.playerId = null; seat.name += ' (AI)'; changed = true;
      }
    }
    if (changed) { seatChanged(this.state); this.pushState(); }
  }

  private handleUp(m: UpMsg) {
    if (!this.isHost) return;
    const now = Date.now();
    let p = this.lobby.players.find((x) => x.id === m.id);
    if (p) p.seen = now;
    switch (m.t) {
      case 'hello':
        if (!p && !this.lobby.started && this.lobby.players.length < MAX_PLAYERS) {
          p = { id: m.id, name: m.name.slice(0, 16) || 'Player', faction: null, seen: now };
          this.lobby.players.push(p);
        }
        this.pushLobby();
        if (this.state) this.pushState();
        break;
      case 'pick':
        if (p && !this.lobby.started && !this.lobby.players.some((x) => x.faction === m.faction && x.id !== m.id)) { p.faction = m.faction; this.pushLobby(); }
        break;
      case 'act': {
        if (!this.state || !p?.faction) return;
        const seat = this.state.seats.find((s) => s.faction === p!.faction);
        if (seat?.playerId !== p.id) return;
        if (act(this.state, p.faction, m.action, { areas: this.areas() })) this.pushState();
        break;
      }
      case 'bye':
        if (!this.lobby.started) { this.lobby.players = this.lobby.players.filter((x) => x.id !== m.id); this.pushLobby(); }
        else if (p) p.seen = 0;
        break;
    }
  }

  /** Where every player is standing, as far as the host has heard. */
  private areas() {
    const out: Partial<Record<FactionId, string>> = {};
    for (const p of this.peers.values()) if (p.faction && Date.now() - p.heard < 10_000) out[p.faction] = p.area;
    if (this.myFaction && this.myArea) out[this.myFaction] = this.myArea;
    return out;
  }

  private pushLobby() { this.transport.publish('lobby', this.lobby, true); }
  private pushState() {
    if (!this.state) return;
    this.lastStateSeq++;
    this.transport.publish('state', { seq: this.lastStateSeq, host: this.id, state: publicView(this.state) }, true);
    for (const seat of this.state.seats) {
      if (!seat.playerId) continue;
      const pv = privateView(this.state, seat.faction);
      if (seat.playerId === this.id) { this.priv = pv; continue; }
      this.transport.publish('priv', { to: seat.playerId, host: this.id, priv: pv });
    }
  }

  // ---- all -----------------------------------------------------------------

  private onMessage(ch: Channel, msg: unknown) {
    if (ch === 'pos') {
      const p = msg as PosMsg;
      if (p.id !== this.id) this.peers.set(p.id, { ...p, heard: Date.now() });
      return;
    }
    if (ch === 'up') { this.handleUp(msg as UpMsg); if (this.isHost) this.emit(); return; }
    if (ch === 'lobby') {
      const l = msg as Lobby;
      if (this.isHost) { this.emit(); return; } // host owns the lobby; just refresh its UI
      if (l.room !== this.code) return;
      this.lobby = l;
    } else if (ch === 'state') {
      const m = msg as { seq: number; host: string; state: GameState };
      if (this.isHost) { this.emit(); return; }
      if (m.host !== this.lobby.host && this.lobby.host) return;
      this.state = m.state;
    } else if (ch === 'priv') {
      const m = msg as { to: string; host: string; priv: PrivateView };
      if (m.to !== this.id || this.isHost) return;
      this.priv = m.priv;
    } else if (ch === 'chat') {
      const c = msg as ChatMsg;
      // Host: what a player says aloud is part of the game (their public stance).
      if (this.isHost && this.state && !c.to && c.fromId) {
        const p = this.lobby.players.find((x) => x.id === c.fromId);
        const seat = p?.faction ? this.state.seats.find((x) => x.faction === p.faction) : null;
        if (seat && seat.playerId === p!.id && act(this.state, seat.faction, { type: 'chat', text: String(c.text).slice(0, 200) }, { name: p!.name })) this.pushState();
      }
      if (c.to && c.to !== this.myFaction && c.fromFaction !== this.myFaction) return; // whispers
      this.chat.push(c);
      this.onChat?.(c);
      if (this.chat.length > 40) this.chat.shift();
    }
    this.emit();
  }
}

export const takenFactions = (l: Lobby) => new Set(l.players.map((p) => p.faction).filter(Boolean) as FactionId[]);
export const freeFactions = (l: Lobby) => FACTION_IDS.filter((f) => !takenFactions(l).has(f));
