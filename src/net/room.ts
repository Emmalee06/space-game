import { act, advance, chat, createGame, privateView, publicView, start, type Action } from '../game/game';
import type { CharId, GameState, PrivateView, RoomId } from '../game/types';
import { CHAR_IDS } from '../game/types';
import { BOT_PREFIX, botAnswers, botSays, botStep, isBot } from '../game/ai';
import { CHARACTERS } from '../game/characters';
import type { Transport } from './transport';

/**
 * A Room is one game session. One player is the HOST: their browser runs the
 * rules (src/game) and broadcasts state. Everyone else sends Actions "up" and
 * renders what comes back.
 *
 * Channels (small JSON messages):
 *   up        client → host  (hello, pick, actions, chat, pings)
 *   lobby     host → all     (players, characters, online flags, heartbeat) [retained]
 *   state     host → all     (public GameState + host clock)                [retained]
 *   priv/<id> host → one     (that player's secrets: votes, allies, notices) [retained]
 *   chatlog   host → all     (moderated chat, recent history)               [retained]
 *   pos       all → all      (where everyone is standing; cosmetic, ~6/s while moving)
 *
 * Chat goes through the host so it is moderated and scored once, the same
 * for everyone. Private channels are filtered by id on each client: fine for
 * a party game, not a security boundary (see docs/MULTIPLAYER.md).
 *
 * Online games seat only the people who joined (solo games add AI delegates).
 * A player who drops is shown as OFFLINE; the group waits for them for a
 * while, then carries on, and they can rejoin with the same seat and progress.
 *
 * The exploration clock runs on the host: the state carries `deadline` in host
 * time, and every client estimates the host's clock from the timestamps on
 * its messages, so everyone's countdown reaches zero together.
 */

export interface LobbyPlayer { id: string; name: string; char: CharId | null; seen: number; online: boolean }
export interface Lobby { host: string; players: LobbyPlayer[]; started: boolean; room: string; beat: number }

export type UpMsg =
  | { t: 'hello'; id: string; name: string }
  | { t: 'pick'; id: string; char: CharId }
  | { t: 'ping'; id: string }
  | { t: 'act'; id: string; action: Action }
  | { t: 'say'; id: string; text: string; to: string | null }
  | { t: 'bye'; id: string };

export interface ChatMsg { seq: number; from: string; name: string; char: CharId | null; to: string | null; text: string; at: number }
export interface Pos { id: string; room: RoomId; area: string; x: number; y: number; face: 'l' | 'r' | 'u' | 'd'; moving: boolean; at: number }

export const MIN_PLAYERS = 1;
export const MAX_PLAYERS = 5;
/** Silent this long → shown OFFLINE. */
const OFFLINE_MS = 10_000;
/** Offline this long mid-game → the group stops waiting (they can still come back). */
const GRACE_MS = 45_000;

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
export const newCode = () => Array.from({ length: 4 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join('');
export const newId = () => Math.random().toString(36).slice(2, 10);

/** Remembered so a reload or dropped connection can rejoin the same seat. */
export interface Session { code: string; id: string; isHost: boolean; name: string; relay?: string; broker?: string; at: number; net?: string }
const SESSION_KEY = 'elysium.session4';
export function loadSession(): Session | null {
  try {
    const s = JSON.parse(localStorage.getItem(SESSION_KEY) ?? 'null') as Session | null;
    return s && Date.now() - s.at < 3 * 3600_000 ? s : null;
  } catch { return null; }
}
export function saveSession(s: Session | null) {
  try { if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s)); else localStorage.removeItem(SESSION_KEY); } catch { /* ignore */ }
}

export class Room {
  readonly id: string;
  lobby: Lobby;
  state: GameState | null = null;
  priv: PrivateView | null = null;
  /** host clock minus local clock */
  clockOffset = 0;
  private clockSamples: { v: number; at: number }[] = [];
  chat: ChatMsg[] = [];
  positions = new Map<string, Pos>();
  /** Local time of the last message from the host. */
  lastHostMsg = Date.now();
  private listeners = new Set<() => void>();
  private posListeners = new Set<(p: Pos) => void>();
  private timers: number[] = [];
  private seq = 0;
  private chatSeq = 0;
  private privCache = new Map<string, string>();

  constructor(readonly transport: Transport, readonly code: string, readonly isHost: boolean, public name: string, id?: string) {
    this.id = id ?? newId();
    this.lobby = { host: isHost ? this.id : '', players: [], started: false, room: code, beat: 0 };
  }

  on(fn: () => void) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  onPos(fn: (p: Pos) => void) { this.posListeners.add(fn); return () => this.posListeners.delete(fn); }
  private emit() { this.listeners.forEach((f) => f()); }

  get me(): LobbyPlayer | undefined { return this.lobby.players.find((p) => p.id === this.id); }
  get myChar(): CharId | null { return this.state?.players.find((p) => p.id === this.id)?.char ?? this.me?.char ?? null; }
  get seated() { return !!this.state?.players.some((p) => p.id === this.id); }
  hostNow() { return Date.now() + this.clockOffset; }
  online(id: string) { return this.lobby.players.find((p) => p.id === id)?.online ?? false; }
  get solo() { return this.transport.label === 'offline'; }
  get hostLost() { return !this.isHost && Date.now() - this.lastHostMsg > 15_000; }

  async join() {
    await this.transport.connect(this.code, (ch, msg) => this.onMessage(ch, msg));
    if (this.isHost) {
      if (!this.lobby.players.some((p) => p.id === this.id)) this.lobby.players.push({ id: this.id, name: this.name, char: null, seen: Date.now(), online: true });
      this.pushLobby();
      if (this.state) { this.pushState(); this.pushChat(); }
      this.timers.push(window.setInterval(() => this.hostTick(), 500));
    } else {
      this.up({ t: 'hello', id: this.id, name: this.name });
      // Re-say hello until the host answers (it may not be listening yet).
      const retry = window.setInterval(() => { if (this.lobby.host && this.me) clearInterval(retry); else this.up({ t: 'hello', id: this.id, name: this.name }); }, 2500);
      this.timers.push(retry);
    }
    this.timers.push(window.setInterval(() => this.up({ t: 'ping', id: this.id }), 3000));
    this.remember();
  }

  leave(forget = true) {
    this.up({ t: 'bye', id: this.id });
    this.timers.forEach(clearInterval);
    this.timers = [];
    if (forget) saveSession(null);
    setTimeout(() => this.transport.close(), 200);
  }

  private remember() {
    if (this.transport.label === 'offline') return;
    const { relay, url } = this.transport as { relay?: string; url?: string };
    const net = new URLSearchParams(location.search).get('net') ?? undefined;
    saveSession({ code: this.code, id: this.id, isHost: this.isHost, name: this.name, relay, broker: url, at: Date.now(), net });
  }

  // ---- client API ----------------------------------------------------------

  pick(char: CharId) { this.up({ t: 'pick', id: this.id, char }); }
  send(action: Action) { this.up({ t: 'act', id: this.id, action }); }
  say(text: string, to: string | null) { this.up({ t: 'say', id: this.id, text, to }); }
  move(p: Omit<Pos, 'id' | 'at'>) {
    const pos: Pos = { ...p, id: this.id, at: Date.now() };
    this.positions.set(this.id, pos);
    this.transport.publish('pos', pos);
  }

  private up(m: UpMsg) {
    if (this.isHost) this.handleUp(m); // host handles its own messages directly
    else this.transport.publish('up', m);
  }

  // ---- host ----------------------------------------------------------------

  /** Host only: begin the game with the people in the lobby. */
  startGame() {
    if (!this.isHost) return;
    const seats = this.lobby.players.filter((p) => p.char).map((p) => ({ id: p.id, name: p.name, char: p.char! }));
    // Solo: the empty seats are AI delegates. Online games are people only.
    if (this.solo) for (const c of CHAR_IDS) if (!seats.some((x) => x.char === c)) seats.push({ id: BOT_PREFIX + c, name: `${CHARACTERS[c].name} (AI)`, char: c });
    this.state = createGame(seats, Math.floor(Math.random() * 2 ** 31));
    start(this.state);
    this.lobby.started = true;
    this.pushLobby();
    this.pushState();
  }

  /** Host only: resume a game after the host's page reloaded. */
  restore(snap: { lobby: Lobby; state: GameState | null; chat: ChatMsg[] }) {
    this.lobby = { ...snap.lobby, host: this.id };
    this.state = snap.state;
    this.chat = snap.chat ?? [];
    this.chatSeq = this.chat.reduce((a, c) => Math.max(a, c.seq), 0);
  }

  private hostTick() {
    const now = Date.now();
    const me = this.lobby.players.find((p) => p.id === this.id);
    if (me) me.seen = now;
    for (const p of this.lobby.players) p.online = now - p.seen < OFFLINE_MS;
    if (!this.lobby.started) {
      const before = this.lobby.players.length;
      this.lobby.players = this.lobby.players.filter((p) => p.id === this.id || now - p.seen < 12_000);
      if (this.lobby.players.length !== before) this.pushLobby();
    }
    if (now - this.lobby.beat > 3000) this.pushLobby(); // heartbeat + online flags
    if (!this.state) return;
    // Offline for a while → stop waiting for them. Back online → wait again.
    let changed = false;
    if (this.solo) changed = this.runBots(now) || changed;
    for (const sp of this.state.players) {
      if (isBot(sp.id)) continue;
      const lp = this.lobby.players.find((x) => x.id === sp.id);
      const gone = !lp || now - lp.seen > GRACE_MS;
      const absent = this.state.absent.includes(sp.id);
      if (gone && !absent) { this.state.absent.push(sp.id); changed = true; }
      if (!gone && absent) { this.state.absent = this.state.absent.filter((x) => x !== sp.id); changed = true; }
    }
    if (advance(this.state, now) || changed) this.pushState();
  }

  /** Solo only: each AI delegate takes one step per tick, so they are seen to play. */
  private runBots(now: number): boolean {
    const s = this.state!;
    let changed = false;
    for (const b of s.players.filter((p) => isBot(p.id))) {
      for (const [from, to] of [...s.secret.offers]) if (to === b.id) changed = act(s, b.id, { type: 'ally', op: botAnswers(s, b, from), with: from }, now) || changed;
      const a = botStep(s, b);
      if (a) {
        const r = act(s, b.id, a, now);
        changed = r || changed;
        if (a.type === 'vote' && s.secret.votes[b.id]) this.pushSay(b.id, b.name, b.char, botSays(s, b, a.option), now);
      }
      // Where they stand aboard (the ship shows them in the room they are in).
      const x = 160 + ((b.char.charCodeAt(0) * 37 + b.room.length * 53) % 360);
      const old = this.positions.get(b.id);
      const pos: Pos = { id: b.id, room: b.room, area: '', x: old?.room === b.room ? old.x : x, y: 214 + (b.char.length % 3) * 8, face: 'd', moving: false, at: now };
      this.positions.set(b.id, pos);
      this.posListeners.forEach((f) => f(pos));
    }
    return changed;
  }

  private pushSay(from: string, name: string, char: CharId, text: string, now: number) {
    this.chat.push({ seq: ++this.chatSeq, from, name, char, to: null, text, at: now });
    if (this.chat.length > 60) this.chat.shift();
    this.pushChat();
    this.emit();
  }

  private handleUp(m: UpMsg) {
    if (!this.isHost) return;
    const now = Date.now();
    let p = this.lobby.players.find((x) => x.id === m.id);
    if (p) { p.seen = now; if (!p.online) { p.online = true; this.pushLobby(); } }
    switch (m.t) {
      case 'hello': {
        const seated = this.state?.players.some((x) => x.id === m.id);
        if (!p && (seated || (!this.lobby.started && this.lobby.players.length < MAX_PLAYERS))) {
          p = { id: m.id, name: m.name.slice(0, 16) || 'Delegate', char: this.state?.players.find((x) => x.id === m.id)?.char ?? null, seen: now, online: true };
          this.lobby.players.push(p);
        }
        this.pushLobby();
        if (this.state) { this.pushState(); this.pushChat(); }
        break;
      }
      case 'pick':
        if (p && !this.lobby.started && CHAR_IDS.includes(m.char) && !this.lobby.players.some((x) => x.char === m.char && x.id !== m.id)) { p.char = m.char; this.pushLobby(); }
        break;
      case 'act': {
        if (!this.state || !this.state.players.some((x) => x.id === m.id)) return;
        if (act(this.state, m.id, m.action, now)) { advance(this.state, now); this.pushState(); }
        else if (advance(this.state, now)) this.pushState();
        break;
      }
      case 'say': {
        if (!this.state) return;
        const sp = this.state.players.find((x) => x.id === m.id);
        if (!sp) return;
        const to = m.to && this.state.players.some((x) => x.id === m.to) ? m.to : null;
        const v = chat(this.state, m.id, String(m.text ?? ''), to, now);
        if (v.ok) {
          this.chat.push({ seq: ++this.chatSeq, from: m.id, name: sp.name, char: sp.char, to, text: v.text, at: now });
          if (this.chat.length > 60) this.chat.shift();
          this.pushChat();
        } else if (v.reason) {
          this.chat.push({ seq: ++this.chatSeq, from: '', name: 'ELY', char: null, to: m.id, text: v.reason, at: now });
          this.pushChat();
        }
        if (v.changed) this.pushState();
        break;
      }
      case 'bye':
        if (!this.lobby.started) { this.lobby.players = this.lobby.players.filter((x) => x.id !== m.id); this.pushLobby(); }
        else if (p) { p.seen = 0; p.online = false; this.pushLobby(); }
        break;
    }
  }

  private pushLobby() {
    this.lobby.beat = Date.now();
    this.transport.publish('lobby', this.lobby, true);
    this.emit();
  }
  private pushChat() {
    this.transport.publish('chatlog', this.chat.slice(-40), true);
    this.snapshot();
  }
  private pushState() {
    if (!this.state) return;
    this.seq++;
    this.transport.publish('state', { seq: this.seq, at: Date.now(), host: this.id, state: publicView(this.state) }, true);
    for (const p of this.state.players) {
      const pv = privateView(this.state, p.id);
      const json = JSON.stringify(pv);
      if (this.privCache.get(p.id) === json) continue;
      this.privCache.set(p.id, json);
      this.transport.publish(`priv/${p.id}`, pv, true);
    }
    this.snapshot();
  }

  /** The host keeps a snapshot so a reload can resume the game. */
  private snapshot() {
    if (this.transport.label === 'offline') return;
    try { localStorage.setItem(`elysium.host.${this.code}`, JSON.stringify({ lobby: this.lobby, state: this.state, chat: this.chat, at: Date.now() })); } catch { /* ignore */ }
  }

  // ---- all -----------------------------------------------------------------

  /**
   * Estimate the host's clock. A message can only arrive after it was sent, so
   * every sample underestimates the offset (by the delivery delay, and by more
   * for a retained message published a while ago): the largest recent sample
   * is the best guess.
   */
  private sampleClock(hostTs: number) {
    if (!Number.isFinite(hostTs) || hostTs <= 0) return;
    const now = Date.now();
    this.clockSamples.push({ v: hostTs - now, at: now });
    this.clockSamples = this.clockSamples.filter((x) => now - x.at < 60_000).slice(-40);
    this.clockOffset = Math.max(...this.clockSamples.map((x) => x.v));
  }

  private onMessage(ch: string, msg: unknown) {
    if (ch === 'up') { this.handleUp(msg as UpMsg); return; }
    if (ch === 'pos') {
      const p = msg as Pos;
      if (!p || p.id === this.id) return;
      this.positions.set(p.id, p);
      this.posListeners.forEach((f) => f(p));
      return;
    }
    if (ch.startsWith('priv/')) {
      if (ch !== `priv/${this.id}`) return;
      this.priv = msg as PrivateView;
      if (!this.isHost) this.lastHostMsg = Date.now();
      this.emit();
      return;
    }
    if (this.isHost) {
      // The host already holds the truth for lobby/state/chat.
      if (ch === 'state' && this.state) this.priv = privateView(this.state, this.id);
      if (ch === 'state' || ch === 'chatlog') this.emit();
      return;
    }
    if (ch === 'lobby') {
      const l = msg as Lobby;
      if (l.room !== this.code) return;
      this.lobby = l;
      this.lastHostMsg = Date.now();
      this.sampleClock(l.beat);
    } else if (ch === 'state') {
      const m = msg as { seq: number; at: number; host: string; state: GameState };
      if (m.host !== this.lobby.host && this.lobby.host) return;
      this.sampleClock(m.at);
      this.state = m.state;
      this.lastHostMsg = Date.now();
    } else if (ch === 'chatlog') {
      this.chat = msg as ChatMsg[];
    }
    this.emit();
  }
}

export const takenChars = (l: Lobby) => new Set(l.players.map((p) => p.char).filter(Boolean) as CharId[]);

/** Whispers are only for the sender and the recipient. */
export const visibleChat = (room: Room) => room.chat.filter((c) => !c.to || c.to === room.id || c.from === room.id);
