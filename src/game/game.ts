import { AGENDAS, dealAgendas } from './agendas';
import { aiAccepts, aiBetrays, aiChoice, aiPersuaded, aiStatementText } from './ai';
import { FACTIONS } from './factions';
import { SCENARIOS, scenarioFor } from './scenarios';
import type { Alliance, FactionId, GameState, PrivateView, Seat, Statement } from './types';
import { FACTION_IDS, MAX_STATEMENTS } from './types';
import { deed, rand, reputation, trust } from './util';

/**
 * The referee. Only the host runs these functions; clients send Actions and
 * render whatever state the host broadcasts. Everything is deterministic given
 * the seed and the sequence of actions. There are no timers: every phase moves
 * on when the players do.
 */

export type StatementKind = Statement['kind'];

export type Action =
  /** Done watching (intro, consequence). */
  | { type: 'ready' }
  /** Take (or leave) your seat in the council chamber. The session opens when every player is seated. */
  | { type: 'seat'; on: boolean }
  /** Say something aloud in the council. */
  | { type: 'state'; kind: StatementKind; option?: string; target?: FactionId }
  /** Your secret vote. */
  | { type: 'vote'; choice: string }
  /** Lobby an AI envoy in person to change its vote. Once per envoy per scenario. */
  | { type: 'persuade'; target: FactionId; choice: string }
  /** Offer an alliance: both pledge to vote for `choice` in this council. */
  | { type: 'ally'; target: FactionId; choice: string }
  | { type: 'allyReply'; id: string; accept: boolean }
  /** Sabotage at the council relay in Engineering: the target's vote never arrives. Once per game. */
  | { type: 'tamper'; target: FactionId }
  /** Listen in at the comms array on the bridge: learn the target's secret agenda. Once per game. */
  | { type: 'intercept'; target: FactionId };

/** Where each player's avatar was when an action happened (the host knows from presence messages). */
export interface ActCtx { areas?: Partial<Record<FactionId, string>> }

export function createGame(seats: Seat[], seed: number): GameState {
  const trustM = {} as GameState['trust'];
  const deeds = {} as GameState['deeds'];
  const intel = {} as Record<FactionId, string[]>;
  const used = {} as Record<FactionId, ('tamper' | 'intercept')[]>;
  for (const f of FACTION_IDS) {
    trustM[f] = {} as Record<FactionId, number>;
    for (const g of FACTION_IDS) trustM[f][g] = 0;
    deeds[f] = []; intel[f] = []; used[f] = [];
  }
  trustM.mirrow.drift = 2; trustM.drift.mirrow = 2;
  trustM.vanta.concord = -1; trustM.concord.vanta = -1;
  const full: Seat[] = FACTION_IDS.map((f) => seats.find((x) => x.faction === f) ?? { faction: f, playerId: null, name: FACTIONS[f].short });
  const s: GameState = {
    v: 5, seed, rng: seed, seats: full, phase: { kind: 'lobby' },
    trust: trustM, tension: 2, harm: 0, lattice: 'kite', latticeHolder: null, flags: {}, deeds,
    seated: [], ready: [], voted: [], statements: [], outcomes: [],
    secret: { votes: {}, leans: {}, agendas: {} as Record<FactionId, string>, alliances: [], tamper: {}, tamperLog: [], intel, used, lobby: {} },
  };
  s.secret.agendas = dealAgendas(s);
  return s;
}

export const humans = (s: GameState) => s.seats.filter((x) => x.playerId).map((x) => x.faction);
export const bots = (s: GameState) => s.seats.filter((x) => !x.playerId).map((x) => x.faction);
const isBot = (s: GameState, f: FactionId) => !s.seats.find((x) => x.faction === f)?.playerId;
const era = (s: GameState) => ('era' in s.phase ? s.phase.era : 0);

export function start(s: GameState) {
  s.phase = { kind: 'intro' };
  s.ready = [];
  tick(s);
}

function enterExplore(s: GameState, e: number) {
  s.phase = { kind: 'explore', era: e };
  s.seated = []; s.ready = []; s.voted = [];
  s.secret.votes = {}; s.secret.tamper = {}; s.secret.leans = {};
  for (const f of FACTION_IDS) s.secret.leans[f] = aiChoice(s, f, e);
  // Some AI envoys come to a player with an offer of their own.
  const hs = humans(s);
  for (const f of bots(s)) {
    if (!hs.length || rand(s) > 0.35) continue;
    const best = [...hs].sort((a, b) => s.trust[f][b] - s.trust[f][a] || rand(s) - 0.5)[0];
    offer(s, f, best, s.secret.leans[f]!);
  }
}

function enterCouncil(s: GameState) {
  const e = era(s);
  s.phase = { kind: 'council', era: e };
  s.ready = [];
  // AI envoys state where they stand. (They may still change their minds.)
  for (const f of bots(s)) {
    const lean = s.secret.leans[f] ?? aiChoice(s, f, e);
    s.statements.push({ era: e, by: f, kind: 'back', option: lean, text: aiStatementText(f, lean, e) });
  }
}

function offer(s: GameState, from: FactionId, to: FactionId, choice: string): Alliance {
  const a: Alliance = { id: `a${era(s)}-${from}-${to}-${s.secret.alliances.length}`, era: era(s), from, to, choice, status: 'offered' };
  s.secret.alliances.push(a);
  if (isBot(s, to)) {
    a.status = aiAccepts(s, to, from, choice) ? 'sealed' : 'declined';
    if (a.status === 'sealed') s.secret.leans[to] = choice;
  }
  return a;
}

/** Apply a player's action. Returns true if state changed. */
export function act(s: GameState, f: FactionId, a: Action, ctx: ActCtx = {}): boolean {
  const ph = s.phase;
  const e = era(s);
  const sc = e ? scenarioFor(e) : null;
  const validOpt = (o: string | undefined) => !!sc && !!o && sc.options.some((x) => x.id === o);
  switch (a.type) {
    case 'ready':
      if (!(ph.kind === 'intro' || ph.kind === 'consequence') || s.ready.includes(f)) return false;
      s.ready.push(f);
      break;
    case 'seat':
      if (ph.kind !== 'explore') return false;
      if (a.on && !s.seated.includes(f)) s.seated.push(f);
      else if (!a.on && s.seated.includes(f)) s.seated = s.seated.filter((x) => x !== f);
      else return false;
      break;
    case 'state': {
      if (ph.kind !== 'council' || s.voted.includes(f)) return false;
      if (s.statements.filter((x) => x.era === e && x.by === f).length >= MAX_STATEMENTS) return false;
      if ((a.kind === 'back' || a.kind === 'oppose') && !validOpt(a.option)) return false;
      if ((a.kind === 'distrust' || a.kind === 'vouch') && (!a.target || a.target === f || !FACTION_IDS.includes(a.target))) return false;
      s.statements.push({ era: e, by: f, kind: a.kind, option: a.option, target: a.target, text: statementText(s, f, a.kind, a.option, a.target) });
      if (a.kind === 'vouch' && a.target) trust(s, a.target, f, 1);
      if (a.kind === 'distrust' && a.target) trust(s, a.target, f, -1);
      break;
    }
    case 'vote':
      if (ph.kind !== 'council' || s.voted.includes(f) || !validOpt(a.choice)) return false;
      s.secret.votes[f] = a.choice;
      s.voted.push(f);
      break;
    case 'persuade': {
      if (ph.kind !== 'explore' || a.target === f || !isBot(s, a.target) || !validOpt(a.choice)) return false;
      const key = `${e}:${f}:${a.target}`;
      if (key in s.secret.lobby) return false;
      const ok = aiPersuaded(s, a.target, f, a.choice);
      if (ok) { s.secret.leans[a.target] = a.choice; trust(s, a.target, f, 1); }
      s.secret.lobby[key] = ok;
      break;
    }
    case 'ally': {
      if ((ph.kind !== 'explore' && ph.kind !== 'council') || a.target === f || !FACTION_IDS.includes(a.target) || !validOpt(a.choice)) return false;
      if (s.voted.includes(f) || s.voted.includes(a.target)) return false;
      const mine = s.secret.alliances.filter((x) => x.era === e && x.from === f);
      if (mine.length >= 3) return false;
      if (s.secret.alliances.some((x) => x.era === e && ((x.from === f && x.to === a.target) || (x.to === f && x.from === a.target)) && (x.status === 'offered' || x.status === 'sealed'))) return false;
      offer(s, f, a.target, a.choice);
      break;
    }
    case 'allyReply': {
      const al = s.secret.alliances.find((x) => x.id === a.id);
      if (!al || al.to !== f || al.status !== 'offered' || al.era !== e || s.voted.includes(f) || s.voted.includes(al.from)) return false;
      al.status = a.accept ? 'sealed' : 'declined';
      if (a.accept && isBot(s, al.from)) s.secret.leans[al.from] = al.choice;
      break;
    }
    case 'tamper': {
      if (ph.kind !== 'explore' || a.target === f || !FACTION_IDS.includes(a.target) || s.secret.used[f].includes('tamper')) return false;
      s.secret.used[f].push('tamper');
      s.secret.tamper[a.target] = f;
      s.secret.tamperLog.push({ era: e, by: f, target: a.target });
      deed(s, f, 'saboteur');
      // Anyone else standing in Engineering saw it happen.
      for (const g of humans(s)) {
        if (g !== f && ctx.areas?.[g] === 'engineering') s.secret.intel[g].push(`You saw ${FACTIONS[f].envoyName} opening the council relay in Engineering during ${sc!.title.toLowerCase()}.`);
      }
      break;
    }
    case 'intercept': {
      if (ph.kind !== 'explore' || a.target === f || !FACTION_IDS.includes(a.target) || s.secret.used[f].includes('intercept')) return false;
      s.secret.used[f].push('intercept');
      const ag = AGENDAS[s.secret.agendas[a.target]];
      s.secret.intel[f].push(`Intercepted orders to ${FACTIONS[a.target].envoyName}: "${ag.title}. ${ag.brief}"`);
      break;
    }
  }
  tick(s);
  return true;
}

/** Resolve the council: count votes (jammed ones never arrive), judge alliances, play the scenario. */
function resolveCouncil(s: GameState) {
  const e = era(s);
  const sc = scenarioFor(e);
  const real = {} as Record<FactionId, string>;
  const sealed = s.secret.alliances.filter((a) => a.era === e && a.status === 'sealed');
  for (const f of FACTION_IDS) {
    if (s.secret.votes[f]) { real[f] = s.secret.votes[f]!; continue; }
    // AI (or a player who dropped out): its lean, unless a pledge holds it
    let v = s.secret.leans[f] ?? aiChoice(s, f, e);
    for (const al of sealed.filter((x) => x.from === f || x.to === f)) {
      const other = al.from === f ? al.to : al.from;
      if (!aiBetrays(s, f, other, al.choice)) { v = al.choice; break; }
    }
    real[f] = v;
  }
  // Some hard-edged AI powers reach for the relay themselves.
  for (const f of bots(s)) {
    if (s.secret.used[f].includes('tamper') || FACTIONS[f].ai.aggression < 0.6 || rand(s) > 0.15) continue;
    const hs = humans(s).filter((h) => !s.secret.tamper[h]);
    if (!hs.length) continue;
    const t = hs[Math.floor(rand(s) * hs.length)];
    s.secret.used[f].push('tamper'); s.secret.tamper[t] = f; s.secret.tamperLog.push({ era: e, by: f, target: t }); deed(s, f, 'saboteur');
  }
  const jammed = FACTION_IDS.filter((f) => s.secret.tamper[f]);
  const counted = { ...real };
  for (const f of jammed) counted[f] = sc.fallback;
  // Alliances are judged on what each side actually voted.
  const alliances: Alliance[] = [];
  for (const al of s.secret.alliances.filter((a) => a.era === e)) {
    if (al.status === 'sealed') {
      const breakers = [al.from, al.to].filter((x) => real[x] !== al.choice);
      if (breakers.length) {
        al.status = 'broken'; al.breakers = breakers;
        for (const b of breakers) {
          const victim = b === al.from ? al.to : al.from;
          if (!breakers.includes(victim)) trust(s, victim, b, -3);
          reputation(s, b, -1); deed(s, b, 'broke a pledge');
        }
      } else {
        al.status = 'kept';
        trust(s, al.from, al.to, 1, true);
        deed(s, al.from, 'kept a pledge'); deed(s, al.to, 'kept a pledge');
      }
    }
    if (al.status !== 'declined') alliances.push({ ...al });
  }
  // Expire unanswered offers.
  for (const al of s.secret.alliances) if (al.era === e && al.status === 'offered') al.status = 'declined';
  const res = sc.resolve(s, counted);
  if (jammed.length) {
    res.lines.unshift({ who: 'kite', text: `${jammed.map((f) => FACTIONS[f].short).join(' and ')}: your vote never reached the chamber. Someone opened the council relay.` });
    if (rand(s) < 0.4) {
      const culprit = s.secret.tamper[jammed[0]]!;
      res.lines.splice(1, 0, { who: 'kite', text: `Bram says he saw someone leaving Engineering. ${FACTIONS[culprit].species}, he thinks. He's fairly sure.` });
    }
  }
  s.outcomes.push({ era: e, choices: counted, jammed, alliances, ...res });
  s.secret.votes = {};
  s.phase = { kind: 'consequence', era: e };
  s.ready = []; s.seated = [];
}

/** Advance the phase when everyone is done. Returns true if the phase changed. */
export function tick(s: GameState): boolean {
  const ph = s.phase;
  const hs = humans(s);
  switch (ph.kind) {
    case 'intro':
      if (hs.every((f) => s.ready.includes(f))) { enterExplore(s, 1); tick(s); return true; }
      return false;
    case 'explore':
      if (hs.every((f) => s.seated.includes(f))) { enterCouncil(s); tick(s); return true; }
      return false;
    case 'council':
      if (hs.every((f) => s.voted.includes(f))) { resolveCouncil(s); tick(s); return true; }
      return false;
    case 'consequence':
      if (hs.every((f) => s.ready.includes(f))) {
        if (ph.era >= SCENARIOS.length) s.phase = { kind: 'epilogue' };
        else enterExplore(s, ph.era + 1);
        tick(s);
        return true;
      }
      return false;
    default:
      return false;
  }
}

/** A seat changed hands (a player dropped out and the AI took over). */
export function seatChanged(s: GameState) { tick(s); }

const EMPTY_SECRETS = (): GameState['secret'] => ({ votes: {}, leans: {}, agendas: {} as Record<FactionId, string>, alliances: [], tamper: {}, tamperLog: [], intel: {} as Record<FactionId, string[]>, used: {} as Record<FactionId, ('tamper' | 'intercept')[]>, lobby: {} });

/** What gets broadcast to everyone: no secrets (until the epilogue, which reveals them all). */
export function publicView(s: GameState): GameState {
  if (s.phase.kind === 'epilogue') return { ...s, secret: { ...s.secret, votes: {}, leans: {} } };
  return { ...s, secret: EMPTY_SECRETS() };
}

/** What one player may know privately. */
export function privateView(s: GameState, f: FactionId): PrivateView {
  return {
    faction: f,
    agenda: s.secret.agendas[f],
    myVote: s.secret.votes[f] ?? null,
    alliances: s.secret.alliances.filter((a) => a.from === f || a.to === f),
    intel: s.secret.intel[f],
    used: s.secret.used[f],
    lobby: Object.fromEntries(Object.entries(s.secret.lobby).filter(([k]) => k.split(':')[1] === f)),
  };
}

// ---------------------------------------------------------------------------

/** Words for a statement in the council, in the speaker's own voice. */
export function statementText(s: GameState, by: FactionId, kind: StatementKind, option?: string, target?: FactionId): string {
  const sc = scenarioFor(era(s));
  const label = option ? sc.options.find((o) => o.id === option)!.label.replace(/\.$/, '').toLowerCase() : '';
  const t = target ? FACTIONS[target].short : '';
  const V: Record<FactionId, Record<StatementKind, string>> = {
    concord: { back: `For the record: the Concord says we ${label}.`, oppose: `Whatever we do, we must not ${label}. I'll say it twice if I have to.`, distrust: `I'd read ${t}'s fine print before I believed a word.`, vouch: `${t} has been straight with me. I'd listen to them.`, plead: 'Think about who pays for this. It won\'t be anyone in this room.' },
    vanta: { back: `We ${label}. It's the only answer that doesn't end in a funeral.`, oppose: `Anyone who votes to ${label} is voting for the next war.`, distrust: `${t} is playing a game. I can smell it.`, vouch: `${t} has a spine. Rare, in here.`, plead: 'Strength keeps the peace. Weakness only invites the test.' },
    halcyon: { back: `The sensible, profitable, dare I say humane choice: ${label}.`, oppose: `Voting to ${label} would be bad for everyone. Mostly me. But everyone.`, distrust: `I've seen ${t}'s accounts. Don't trust ${t}.`, vouch: `${t} pays its debts. I'd extend them credit.`, plead: 'Everyone in this room has a price. Let\'s at least make it a good one.' },
    mirrow: { back: `The water says: ${label}. Listen to it.`, oppose: `Do not ${label}. Some things cannot be sung back.`, distrust: `${t} sings one song and hums another.`, vouch: `${t}'s song is true. We have listened.`, plead: 'Slow down. The ocean has waited a million years. It can wait for us to think.' },
    drift: { back: `Many of us see it: ${label}.`, oppose: `If you ${label}, we will remember it for a thousand years.`, distrust: `${t}'s light flickers when it speaks. We notice.`, vouch: `${t}'s light is steady. We trust it.`, plead: '...you are all so small, and in such a hurry...' },
  };
  return V[by][kind];
}
