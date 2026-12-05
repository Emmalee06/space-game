import { aiEventChoice, aiOrders } from './ai';
import { EVENTS, eventFor } from './events';
import { FACTIONS } from './factions';
import { buildNodes } from './map';
import { resolveOrders } from './orders';
import type { FactionId, FactionState, GameState, Order, Seat } from './types';
import { FACTION_IDS } from './types';
import { rand, tension, trust } from './util';

/**
 * The referee. Only the host runs these functions; clients send Actions and
 * render whatever state the host broadcasts. Everything is deterministic
 * given the seed and the sequence of actions.
 */

export type Action =
  | { type: 'ready' }
  | { type: 'event'; choice: string }
  | { type: 'orders'; orders: Order[] }
  /** Lobby an AI-run power before the vote: it may change its answer. Once per power per crisis. */
  | { type: 'persuade'; target: FactionId; choice: string };

/**
 * How long each phase may take in a timed (multiplayer) game, in ms. Players
 * spend most of it walking the ark: talking to envoys and crew, lobbying,
 * reading terminals, before they take their seats or issue directives.
 */
export const TIMING = {
  intro: 150_000,
  /** Time to walk the ship before a crisis vote closes (plus reading and decision time). */
  explore: 120_000,
  lineMs: 6_500,
  eventResult: 90_000,
  command: 180_000,
  commandResult: 30_000,
};

export function createGame(seats: Seat[], seed: number, timed: boolean): GameState {
  const trust = {} as GameState['trust'];
  const factions = {} as Record<FactionId, FactionState>;
  for (const f of FACTION_IDS) {
    trust[f] = {} as Record<FactionId, number>;
    for (const g of FACTION_IDS) trust[f][g] = 0;
    factions[f] = { credits: 5, deeds: [] };
  }
  factions.halcyon.credits = 7;
  factions.mirrow.credits = 4;
  trust.mirrow.drift = 2; trust.drift.mirrow = 2;
  trust.vanta.concord = -1; trust.concord.vanta = -1;
  // Fill missing seats with AI
  const full: Seat[] = FACTION_IDS.map((f) => seats.find((x) => x.faction === f) ?? { faction: f, playerId: null, name: FACTIONS[f].short });
  return {
    v: 3, seed, rng: seed, seats: full, phase: { kind: 'lobby' },
    nodes: buildNodes(), factions, trust, pacts: [], tension: 2, harm: 0,
    lattice: 'kite', latticeHolder: null, flags: {},
    pending: { event: {}, orders: {} }, submitted: [], ready: [],
    lastEvent: null, lastCommand: null, timed,
  };
}

export const humans = (s: GameState) => s.seats.filter((x) => x.playerId).map((x) => x.faction);
const bots = (s: GameState) => s.seats.filter((x) => !x.playerId).map((x) => x.faction);
const after = (s: GameState, now: number, ms: number) => (s.timed ? now + ms : Number.MAX_SAFE_INTEGER);

export function start(s: GameState, now: number) {
  s.phase = { kind: 'intro', until: after(s, now, TIMING.intro) };
  s.ready = [];
}

function enterEvent(s: GameState, era: number, now: number) {
  const ev = eventFor(era);
  const reading = ev.intro(s).length * TIMING.lineMs;
  // Timed games leave time to explore and lobby first. A crisis that is always
  // timed (the launch) gives only the warning, the reading and the decision.
  const until = s.timed ? now + TIMING.explore + reading + ev.timer * 1000 + 1500
    : ev.alwaysTimed ? now + 8000 + reading + ev.timer * 1000 + 1500
    : Number.MAX_SAFE_INTEGER;
  s.phase = { kind: 'event', era, until };
  s.pending.event = {};
  s.submitted = [];
  for (const f of bots(s)) { s.pending.event[f] = aiEventChoice(s, f); s.submitted.push(f); }
}

function resolveEvent(s: GameState, now: number) {
  if (s.phase.kind !== 'event') return;
  const era = s.phase.era;
  const ev = eventFor(era);
  const choices = {} as Record<FactionId, string>;
  for (const f of FACTION_IDS) choices[f] = s.pending.event[f] ?? ev.fallback;
  const res = ev.resolve(s, choices);
  s.lastEvent = { era, choices, ...res };
  s.pending.event = {};
  s.submitted = [];
  s.ready = [];
  s.phase = { kind: 'event-result', era, until: after(s, now, TIMING.eventResult) };
}

function enterCommand(s: GameState, era: number, now: number) {
  s.phase = { kind: 'command', era, until: after(s, now, TIMING.command) };
  s.pending.orders = {};
  s.submitted = [];
  for (const f of bots(s)) { s.pending.orders[f] = aiOrders(s, f); s.submitted.push(f); }
}

function resolveCommand(s: GameState, now: number) {
  if (s.phase.kind !== 'command') return;
  const era = s.phase.era;
  const all = {} as Record<FactionId, Order[]>;
  for (const f of FACTION_IDS) all[f] = s.pending.orders[f] ?? [];
  const res = resolveOrders(s, all, era);
  // The sky burns: at maximum tension, someone fires whether you like it or not.
  if (s.tension >= 10) {
    const target = Object.values(s.nodes).filter((n) => !n.lost).sort((a, b) => sumGarrison(b) - sumGarrison(a))[0];
    for (const f of FACTION_IDS) target.garrison[f] = 0;
    target.scarred = true; s.harm += 1; s.tension = 6;
    res.strikes.push(target.id);
    res.log.push({ faction: null, text: `Tension breaks. Nobody admits to firing first. ${target.name} burns.`, tone: 'alarm' });
  }
  s.lastCommand = res;
  s.pending.orders = {};
  s.submitted = [];
  s.ready = [];
  s.phase = { kind: 'command-result', era, until: after(s, now, TIMING.commandResult) };
}

const sumGarrison = (n: GameState['nodes'][keyof GameState['nodes']]) => FACTION_IDS.reduce((a, f) => a + n.garrison[f], 0);

/** Apply a player's action. Returns true if state changed. */
export function act(s: GameState, f: FactionId, a: Action, now: number): boolean {
  const ph = s.phase;
  if (a.type === 'ready') {
    if (!['intro', 'event-result', 'command-result'].includes(ph.kind) || s.ready.includes(f)) return false;
    s.ready.push(f);
  } else if (a.type === 'event') {
    if (ph.kind !== 'event' || s.submitted.includes(f)) return false;
    if (!eventFor(ph.era).options.some((o) => o.id === a.choice)) return false;
    s.pending.event[f] = a.choice;
    s.submitted.push(f);
  } else if (a.type === 'persuade') {
    return persuade(s, f, a.target, a.choice);
  } else if (a.type === 'orders') {
    if (ph.kind !== 'command' || s.submitted.includes(f)) return false;
    s.pending.orders[f] = a.orders.slice(0, 2);
    s.submitted.push(f);
  }
  tick(s, now);
  return true;
}

/**
 * Lobbying. Only AI-run powers can be persuaded this way (humans have their
 * own voices). Their answer is secret and so is the result of lobbying,
 * except to the one who asked: the outcome is recorded as a flag.
 */
function persuade(s: GameState, f: FactionId, target: FactionId, choice: string): boolean {
  const ph = s.phase;
  if (ph.kind !== 'event' || target === f) return false;
  const seat = s.seats.find((x) => x.faction === target);
  if (!seat || seat.playerId) return false;
  const key = `lobby:${ph.era}:${f}:${target}`;
  if (key in s.flags) return false;
  if (!eventFor(ph.era).options.some((o) => o.id === choice)) return false;
  const p = FACTIONS[target].ai;
  const never = (target === 'mirrow' && choice === 'drill') || (target === 'halcyon' && choice === 'strike');
  const chance = never ? 0 : Math.max(0.08, Math.min(0.85, 0.2 + p.openness * 0.4 + s.trust[target][f] * 0.09 - p.aggression * 0.1));
  const ok = s.pending.event[target] === choice || rand(s) < chance;
  if (ok) { s.pending.event[target] = choice; trust(s, target, f, 1); }
  s.flags[key] = ok;
  return true;
}

/** Advance the phase when everyone is done or time is up. Returns true if the phase changed. */
export function tick(s: GameState, now: number): boolean {
  const ph = s.phase;
  if (ph.kind === 'lobby' || ph.kind === 'future') return false;
  const hs = humans(s);
  const allReady = hs.every((f) => s.ready.includes(f));
  const allSubmitted = FACTION_IDS.every((f) => s.submitted.includes(f));
  const late = now >= ph.until;
  switch (ph.kind) {
    case 'intro':
      if (allReady || late) { enterEvent(s, 1, now); return true; }
      return false;
    case 'event':
      if (allSubmitted || late) { resolveEvent(s, now); return true; }
      return false;
    case 'event-result':
      if (allReady || late) {
        if (ph.era >= EVENTS.length) { s.phase = { kind: 'future' }; tension(s, 0); }
        else enterCommand(s, ph.era, now);
        return true;
      }
      return false;
    case 'command':
      if (allSubmitted || late) { resolveCommand(s, now); return true; }
      return false;
    case 'command-result':
      if (allReady || late) { enterEvent(s, ph.era + 1, now); return true; }
      return false;
  }
}

/** What gets broadcast: hidden submissions are stripped. */
export function publicView(s: GameState): GameState {
  return { ...s, pending: { event: {}, orders: {} } };
}
