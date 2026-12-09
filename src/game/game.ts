import { aiAccepts, aiBetrays, aiChatReply, aiChoice, aiPersuaded, aiSwayedByChat } from './ai';
import { FACTIONS } from './factions';
import { OBJECTIVES, OBJECTIVE_BONUS, dealObjectives, lastStance } from './objectives';
import { DECISIONS, TASKS, TASK_IDS, aiStatement, decisionAt, outcomeNo, playerStatement, stanceOf } from './story';
import type { Alliance, DecisionId, FactionId, FinalId, GameState, OptionId, PrivateView, Seat, Statement, Step } from './types';
import { FACTION_IDS, MAX_STATEMENTS, START_INFLUENCE } from './types';
import { deed, rand, reputation, trust } from './util';

/**
 * The referee. Only the host runs these functions; clients send Actions and
 * render whatever state the host broadcasts. Everything is deterministic given
 * the seed and the sequence of actions. There are no timers: every phase moves
 * on when the players do.
 *
 *   intro → council(1) → reveal(1) → explore(2) → council(2) → reveal(2)
 *         → explore(3) → council(3) → reveal(3) → ending
 *
 * (Outcome 2 has no final decision: council(3) is the crisis alone and goes
 * straight to the ending once everyone has seen it.)
 */

export type Action =
  /** Done watching (intro, reveal, an unresolved crisis). */
  | { type: 'ready' }
  /** Take (or leave) your council seat. The session opens when every player is seated. */
  | { type: 'seat'; on: boolean }
  /** Say something aloud in the council. */
  | { type: 'state'; kind: Statement['kind']; option?: OptionId; target?: FactionId }
  /** Your secret vote. */
  | { type: 'vote'; choice: OptionId }
  /** Argue with an AI envoy in person. Once per envoy per scenario. */
  | { type: 'persuade'; target: FactionId; choice: OptionId }
  /** Offer a pledge: both vote for `choice` in this council. */
  | { type: 'ally'; target: FactionId; choice: OptionId }
  | { type: 'allyReply'; id: string; accept: boolean }
  /** Sabotage at the council relay: the target's vote never arrives. Once per game. */
  | { type: 'tamper'; target: FactionId }
  /** Listen in at the comms array: read the target's sealed orders. Once per game. */
  | { type: 'intercept'; target: FactionId }
  /** Something said aloud in the chat (the host turns public chat into this). */
  | { type: 'chat'; text: string }
  /** 2550, Outcome 3: complete a task aboard to earn territory (once per task). */
  | { type: 'task'; id: string };

/** Where each player's avatar was when an action happened (the host knows from position messages). */
export interface ActCtx { areas?: Partial<Record<FactionId, string>>; name?: string }

/** Influence values, in one place so they are easy to read and tune. */
export const INF = { majority: 2, called: 1, twoFaced: -2, wonOver: 1, kept: 1, broke: -1, caught: -3, silenced: 1, vouch: 1, doubt: -1, task: 1, powerWins: 3, powerLoses: -2 };

export function createGame(seats: Seat[], seed: number): GameState {
  const trustM = {} as GameState['trust'];
  const deeds = {} as GameState['deeds'];
  const intel = {} as Record<FactionId, string[]>;
  const used = {} as Record<FactionId, ('tamper' | 'intercept')[]>;
  const tasks = {} as Record<FactionId, string[]>;
  const influence = {} as Record<FactionId, number>;
  for (const f of FACTION_IDS) {
    trustM[f] = {} as Record<FactionId, number>;
    for (const g of FACTION_IDS) trustM[f][g] = 0;
    deeds[f] = []; intel[f] = []; used[f] = []; tasks[f] = []; influence[f] = START_INFLUENCE;
  }
  trustM.concord.archive = 1; trustM.archive.concord = 1;
  trustM.vanta.freehold = -1; trustM.freehold.vanta = -1;
  const full: Seat[] = FACTION_IDS.map((f) => seats.find((x) => x.faction === f) ?? { faction: f, playerId: null, name: FACTIONS[f].short });
  const s: GameState = {
    v: 7, seed, rng: seed, seats: full, phase: { kind: 'lobby' }, path: {}, power: null, tasks,
    trust: trustM, influence, ledger: [], stances: [], feed: [], deeds,
    seated: [], ready: [], voted: [], statements: [], outcomes: [],
    secret: { votes: {}, leans: {}, objectives: {} as Record<FactionId, string>, alliances: [], tamper: {}, tamperLog: [], intel, used, lobby: {}, sway: {}, hidden: [] },
  };
  s.secret.objectives = dealObjectives(s);
  return s;
}

export const humans = (s: GameState) => s.seats.filter((x) => x.playerId).map((x) => x.faction);
export const bots = (s: GameState) => s.seats.filter((x) => !x.playerId).map((x) => x.faction);
const isBot = (s: GameState, f: FactionId) => !s.seats.find((x) => x.faction === f)?.playerId;
export const stepOf = (s: GameState): Step => ('step' in s.phase ? s.phase.step : 1);
/** The decision in front of the council right now (null in the intro, ending, or an unwritten branch). */
export const currentDecision = (s: GameState): DecisionId | null => (s.phase.kind === 'explore' || s.phase.kind === 'council' || s.phase.kind === 'reveal' ? decisionAt(s, stepOf(s)) : null);

function gain(s: GameState, f: FactionId, d: number, why: string) {
  if (!d) return;
  s.influence[f] += d;
  s.ledger.push({ step: stepOf(s), f, d, why });
}

function say(s: GameState, by: FactionId, text: string, to?: FactionId) {
  s.feed.push({ id: s.feed.length + 1, step: stepOf(s), by, text, to });
}

export function start(s: GameState) {
  s.phase = { kind: 'intro' };
  s.ready = [];
  tick(s);
}

/** Fresh intentions for a new decision, and some AI envoys come looking for a deal. */
function newDecision(s: GameState, d: DecisionId) {
  s.seated = []; s.ready = []; s.voted = [];
  s.secret.votes = {}; s.secret.tamper = {}; s.secret.leans = {};
  for (const f of FACTION_IDS) s.secret.leans[f] = aiChoice(s, f, d);
  const hs = humans(s);
  for (const f of bots(s)) {
    if (!hs.length || rand(s) > 0.35) continue;
    const best = [...hs].sort((a, b) => s.trust[f][b] - s.trust[f][a] || rand(s) - 0.5)[0];
    offer(s, f, best, s.secret.leans[f]!);
  }
}

function enterExplore(s: GameState, step: Step) {
  s.phase = { kind: 'explore', step };
  const d = decisionAt(s, step);
  s.seated = []; s.ready = []; s.voted = [];
  // 2550, Outcomes 3 and 4: whoever holds the most influence is the rising power / the empire.
  const o = outcomeNo(s.path);
  if (step === 3 && (o === 3 || o === 4)) s.power = [...FACTION_IDS].sort((a, b) => s.influence[b] - s.influence[a])[0];
  if (!d) return; // Outcome 2: no decision. Walk the ship, then gather for the end.
  newDecision(s, d);
  // Outcome 3: the AI envoys go after territory too.
  if (step === 3 && o === 3) for (const f of bots(s)) for (const id of TASK_IDS) if (rand(s) < 0.4) doTask(s, f, id);
  // A couple of AI envoys say aloud, aboard, where they stand.
  const talkers = bots(s).filter(() => rand(s) < 0.6).slice(0, 2);
  for (const f of talkers) { const o = s.secret.leans[f]!; say(s, f, aiStatement(f, o)); s.stances.push({ step, by: f, option: o, via: 'aside' }); }
}

function enterCouncil(s: GameState, step: Step) {
  s.phase = { kind: 'council', step };
  s.ready = []; s.voted = [];
  const d = decisionAt(s, step);
  if (!d) return;
  if (step === 1) newDecision(s, d);
  // Two AI envoys speak for the table, one for each side when they disagree, so the
  // session stays short. (They may still change their minds before the vote.)
  const leans = bots(s).map((f) => [f, s.secret.leans[f] ?? aiChoice(s, f, d)] as const);
  const first = leans[0];
  const second = first && (leans.find(([, o]) => o !== first[1]) ?? leans[1]);
  for (const x of [first, second]) {
    if (!x) continue;
    const [f, lean] = x;
    s.statements.push({ step, by: f, kind: 'back', option: lean, text: aiStatement(f, lean) });
    s.stances.push({ step, by: f, option: lean, via: 'council' });
  }
}

function doTask(s: GameState, f: FactionId, id: string): boolean {
  if (!TASKS[id] || s.tasks[f].includes(id)) return false;
  s.tasks[f].push(id);
  gain(s, f, INF.task, `Earned territory: ${TASKS[id].territory}`);
  return true;
}

function enterEnding(s: GameState) {
  s.phase = { kind: 'ending' };
  s.ready = [];
  for (const f of FACTION_IDS) {
    const ob = OBJECTIVES[s.secret.objectives[f]];
    if (ob?.met(s, f)) s.secret.hidden.push({ step: 3, f, d: OBJECTIVE_BONUS, why: `Sealed orders carried out: "${ob.title}"` });
  }
}

function offer(s: GameState, from: FactionId, to: FactionId, choice: OptionId): Alliance {
  const step = stepOf(s);
  const a: Alliance = { id: `a${step}-${from}-${to}-${s.secret.alliances.length}`, step, from, to, choice, status: 'offered' };
  s.secret.alliances.push(a);
  if (isBot(s, to)) {
    a.status = aiAccepts(s, to, from, choice) ? 'sealed' : 'declined';
    if (a.status === 'sealed' && s.secret.objectives[to] !== 'knife') s.secret.leans[to] = choice;
  }
  return a;
}

/** Apply a player's action. Returns true if state changed. */
export function act(s: GameState, f: FactionId, a: Action, ctx: ActCtx = {}): boolean {
  const ph = s.phase;
  const step = stepOf(s);
  const d = currentDecision(s);
  const valid = (o: OptionId | undefined): o is OptionId => !!d && !!o && DECISIONS[d].options.some((x) => x.id === o);
  const scheming = (ph.kind === 'explore' || ph.kind === 'council') && !!d;
  switch (a.type) {
    case 'ready':
      if (!(ph.kind === 'intro' || ph.kind === 'reveal' || (ph.kind === 'council' && !d)) || s.ready.includes(f)) return false;
      s.ready.push(f);
      break;
    case 'seat':
      if (ph.kind !== 'explore') return false;
      if (a.on && !s.seated.includes(f)) s.seated.push(f);
      else if (!a.on && s.seated.includes(f)) s.seated = s.seated.filter((x) => x !== f);
      else return false;
      break;
    case 'state': {
      if (ph.kind !== 'council' || !d || s.voted.includes(f)) return false;
      const mine = s.statements.filter((x) => x.step === step && x.by === f);
      if (mine.length >= MAX_STATEMENTS) return false;
      if (a.kind === 'back' && !valid(a.option)) return false;
      if (a.kind !== 'back' && (!a.target || a.target === f || !FACTION_IDS.includes(a.target) || mine.some((x) => x.kind === a.kind))) return false;
      s.statements.push({ step, by: f, kind: a.kind, option: a.option, target: a.target, text: playerStatement(f, a.kind, d, a.option, a.target) });
      if (a.kind === 'back') s.stances.push({ step, by: f, option: a.option!, via: 'council' });
      if (a.kind === 'vouch') { trust(s, a.target!, f, 1); gain(s, a.target!, INF.vouch, `${FACTIONS[f].short} vouched for them in the chamber`); }
      if (a.kind === 'distrust') { trust(s, a.target!, f, -1); gain(s, a.target!, INF.doubt, `${FACTIONS[f].short} cast doubt on them in the chamber`); }
      break;
    }
    case 'vote':
      if (ph.kind !== 'council' || s.voted.includes(f) || !valid(a.choice)) return false;
      s.secret.votes[f] = a.choice;
      s.voted.push(f);
      break;
    case 'persuade': {
      if (ph.kind !== 'explore' || !d || a.target === f || !isBot(s, a.target) || !valid(a.choice)) return false;
      const key = `${step}:${f}:${a.target}`;
      if (key in s.secret.lobby) return false;
      const ok = aiPersuaded(s, a.target, f, d, a.choice);
      if (ok) { s.secret.leans[a.target] = a.choice; s.secret.sway[key] = a.choice; trust(s, a.target, f, 1); }
      s.secret.lobby[key] = ok;
      break;
    }
    case 'ally': {
      if (!scheming || a.target === f || !FACTION_IDS.includes(a.target) || !valid(a.choice)) return false;
      if (s.voted.includes(f) || s.voted.includes(a.target)) return false;
      if (s.secret.alliances.filter((x) => x.step === step && x.from === f).length >= 3) return false;
      if (s.secret.alliances.some((x) => x.step === step && ((x.from === f && x.to === a.target) || (x.to === f && x.from === a.target)) && (x.status === 'offered' || x.status === 'sealed'))) return false;
      offer(s, f, a.target, a.choice);
      break;
    }
    case 'allyReply': {
      const al = s.secret.alliances.find((x) => x.id === a.id);
      if (!al || al.to !== f || al.status !== 'offered' || al.step !== step || !scheming || s.voted.includes(f) || s.voted.includes(al.from)) return false;
      al.status = a.accept ? 'sealed' : 'declined';
      if (a.accept && isBot(s, al.from) && s.secret.objectives[al.from] !== 'knife') s.secret.leans[al.from] = al.choice;
      break;
    }
    case 'tamper': {
      if (ph.kind !== 'explore' || !d || a.target === f || !FACTION_IDS.includes(a.target) || s.secret.used[f].includes('tamper')) return false;
      s.secret.used[f].push('tamper');
      s.secret.tamper[a.target] = f;
      let seen = false;
      // Anyone else standing in Engineering saw it happen.
      for (const g of humans(s)) {
        if (g !== f && ctx.areas?.[g] === 'engineering') { seen = true; s.secret.intel[g].push(`You saw ${FACTIONS[f].envoyName} opening the council relay in Engineering. ${FACTIONS[a.target].short}'s vote may never arrive.`); }
      }
      s.secret.tamperLog.push({ step, by: f, target: a.target, caught: seen });
      deed(s, f, 'sabotaged a vote');
      break;
    }
    case 'intercept': {
      if (!scheming || a.target === f || !FACTION_IDS.includes(a.target) || s.secret.used[f].includes('intercept')) return false;
      s.secret.used[f].push('intercept');
      const ob = OBJECTIVES[s.secret.objectives[a.target]];
      s.secret.intel[f].push(`Intercepted orders to ${FACTIONS[a.target].envoyName}: "${ob.title}. ${ob.brief}"`);
      break;
    }
    case 'chat':
      return chat(s, f, a.text, ctx.name ?? FACTIONS[f].short);
    case 'task':
      if (ph.kind !== 'explore' || step !== 3 || outcomeNo(s.path) !== 3 || !doTask(s, f, a.id)) return false;
      break;
  }
  tick(s);
  return true;
}

/**
 * What you say out loud is your stance. It's public, it can win over the AI
 * envoys who hear it, and at the vote you'll be held to it: if the council
 * goes your way you gain influence for having said so, and if you vote
 * against your own words, everyone sees.
 */
function chat(s: GameState, f: FactionId, text: string, name: string): boolean {
  const ph = s.phase;
  const d = currentDecision(s);
  if (!d || !(ph.kind === 'explore' || ph.kind === 'council')) return false;
  const o = stanceOf(text, d);
  const step = stepOf(s);
  if (!o || lastStance(s, f, step) === o) return false;
  s.stances.push({ step, by: f, option: o, via: 'chat' });
  // The envoys who heard it may answer. One reply per message, at most.
  if (isBot(s, f)) return true;
  for (const b of bots(s)) {
    if (b === f || s.voted.includes(b)) continue;
    const key = `${step}:${f}:${b}`;
    if (s.secret.leans[b] === o) { if (rand(s) < 0.3) { say(s, b, aiChatReply(b, true, false, name)); break; } continue; }
    if (key in s.secret.sway) continue;
    if (aiSwayedByChat(s, b, f, d, o)) {
      s.secret.leans[b] = o; s.secret.sway[key] = o;
      say(s, b, aiChatReply(b, false, true, name));
      s.stances.push({ step, by: b, option: o, via: 'chat' });
      break;
    }
    s.secret.sway[key] = ''; // heard it, unmoved
    if (rand(s) < 0.3) { say(s, b, aiChatReply(b, false, false, name)); break; }
  }
  return true;
}

/** Resolve the council: count votes (jammed ones never arrive), judge pledges and words, move influence. */
function resolveCouncil(s: GameState) {
  const step = stepOf(s);
  const d = decisionAt(s, step)!;
  const opts = DECISIONS[d].options.map((o) => o.id);
  const real = {} as Record<FactionId, OptionId>;
  const sealed = s.secret.alliances.filter((a) => a.step === step && a.status === 'sealed');
  for (const f of FACTION_IDS) {
    if (s.secret.votes[f]) { real[f] = s.secret.votes[f]!; continue; }
    // AI (or a player who dropped out): its lean, unless a pledge holds it.
    let v = s.secret.leans[f] ?? aiChoice(s, f, d);
    for (const al of sealed.filter((x) => x.from === f || x.to === f)) {
      const other = al.from === f ? al.to : al.from;
      v = aiBetrays(s, f, other, al.choice) ? opts.find((o) => o !== al.choice)! : al.choice;
      break;
    }
    real[f] = v;
  }
  // Now and then a hard-edged AI faction reaches for the relay itself.
  for (const f of bots(s)) {
    if (step === 1 || s.secret.used[f].includes('tamper') || FACTIONS[f].ai.aggression < 0.5 || rand(s) > 0.12) continue;
    const targets = humans(s).filter((h) => !s.secret.tamper[h] && real[h] !== real[f]);
    if (!targets.length) continue;
    const t = targets[Math.floor(rand(s) * targets.length)];
    s.secret.used[f].push('tamper'); s.secret.tamper[t] = f; s.secret.tamperLog.push({ step, by: f, target: t, caught: false }); deed(s, f, 'sabotaged a vote');
  }
  const jammed = FACTION_IDS.filter((f) => s.secret.tamper[f]);
  const votes = {} as Record<FactionId, OptionId | null>;
  for (const f of FACTION_IDS) votes[f] = jammed.includes(f) ? null : real[f];
  // Count. A tie goes to the side holding more influence.
  const tally: Partial<Record<OptionId, number>> = {};
  const weight: Partial<Record<OptionId, number>> = {};
  for (const o of opts) { tally[o] = 0; weight[o] = 0; }
  for (const f of FACTION_IDS) { const v = votes[f]; if (v) { tally[v]! += 1; weight[v]! += s.influence[f]; } }
  const [a, b] = opts;
  let result: OptionId, tieBroken = false;
  if (tally[a]! !== tally[b]!) result = tally[a]! > tally[b]! ? a : b;
  else {
    tieBroken = true;
    if (weight[a]! !== weight[b]!) result = weight[a]! > weight[b]! ? a : b;
    else {
      const top = [...FACTION_IDS].filter((f) => votes[f]).sort((x, y) => s.influence[y] - s.influence[x])[0];
      result = top ? votes[top]! : a;
    }
  }
  // The path through the tree.
  if (d === 'contact') s.path.contact = result as 'accept' | 'reject';
  else if (d === 'rights' || d === 'space') s.path.second = result as 'equal' | 'control' | 'cooperate' | 'compete';
  else s.path.final = result as FinalId;
  // The rising power (Outcome 3) or the empire (Outcome 4) wins or loses by the result.
  if (s.power && (d === 'final3' || d === 'final4')) {
    if (result === 'expand') gain(s, s.power, INF.powerWins, 'Its expansion was allowed');
    if (result === 'unite') gain(s, s.power, INF.powerLoses, 'The other civilizations united against it');
    if (result === 'destroy') gain(s, s.power, INF.powerWins, 'Its empire crushed the uprising');
    if (result === 'negotiate') gain(s, s.power, INF.powerLoses, 'Had to share power with the coalition');
  }
  // Pledges are judged on what each side actually voted.
  const alliances: Alliance[] = [];
  for (const al of s.secret.alliances.filter((x) => x.step === step)) {
    if (al.status === 'sealed') {
      const breakers = [al.from, al.to].filter((x) => real[x] !== al.choice);
      if (breakers.length) {
        al.status = 'broken'; al.breakers = breakers;
        for (const br of breakers) {
          const victim = br === al.from ? al.to : al.from;
          if (!breakers.includes(victim)) trust(s, victim, br, -3);
          reputation(s, br, -1); deed(s, br, 'broke a pledge');
          gain(s, br, INF.broke, `Broke a pledge with ${FACTIONS[victim].short}`);
        }
      } else {
        al.status = 'kept';
        trust(s, al.from, al.to, 1, true);
        deed(s, al.from, 'kept a pledge'); deed(s, al.to, 'kept a pledge');
        gain(s, al.from, INF.kept, `Kept a pledge with ${FACTIONS[al.to].short}`);
        gain(s, al.to, INF.kept, `Kept a pledge with ${FACTIONS[al.from].short}`);
      }
    } else if (al.status === 'offered') al.status = 'declined';
    if (al.status !== 'declined') alliances.push({ ...al });
  }
  // Votes, words and persuasion.
  const twoFaced: FactionId[] = [];
  for (const f of FACTION_IDS) {
    if (votes[f] === result) gain(s, f, INF.majority, 'Voted with the council');
    const said = lastStance(s, f, step);
    if (said && said === result && real[f] === said) gain(s, f, INF.called, 'Argued for it out loud, and the council agreed');
    if (said && said !== real[f]) { twoFaced.push(f); gain(s, f, INF.twoFaced, `Argued one way in public and voted the other`); deed(s, f, 'two-faced'); }
    for (const [key, o] of Object.entries(s.secret.sway)) {
      const [st, by, target] = key.split(':');
      if (+st === step && by === f && o === result && votes[target as FactionId] === result) gain(s, f, INF.wonOver, `Won ${FACTIONS[target as FactionId].short} over`);
    }
  }
  // Sabotage: somebody may have noticed.
  const caught: FactionId[] = [];
  for (const t of s.secret.tamperLog.filter((x) => x.step === step)) {
    if (!t.caught && rand(s) < 0.35) t.caught = true;
    if (t.caught) { caught.push(t.by); reputation(s, t.by, -2); gain(s, t.by, INF.caught, `Caught sabotaging ${FACTIONS[t.target].short}'s vote`); }
    else s.secret.hidden.push({ step, f: t.by, d: INF.silenced, why: `Silenced ${FACTIONS[t.target].short}'s vote, unseen` });
  }
  s.outcomes.push({ step, decision: d, votes, tally, result, tieBroken, jammed, caught, twoFaced, alliances });
  s.secret.votes = {};
  s.phase = { kind: 'reveal', step };
  s.ready = []; s.seated = []; s.voted = [];
}

/** Advance the phase when everyone is done. Returns true if the phase changed. */
export function tick(s: GameState): boolean {
  const ph = s.phase;
  const hs = humans(s);
  const all = (xs: FactionId[]) => hs.every((f) => xs.includes(f));
  switch (ph.kind) {
    case 'intro':
      if (all(s.ready)) { enterCouncil(s, 1); tick(s); return true; }
      return false;
    case 'explore':
      if (all(s.seated)) { enterCouncil(s, ph.step); tick(s); return true; }
      return false;
    case 'council':
      if (!decisionAt(s, ph.step)) { if (all(s.ready)) { enterEnding(s); return true; } return false; }
      if (all(s.voted)) { resolveCouncil(s); tick(s); return true; }
      return false;
    case 'reveal':
      if (all(s.ready)) {
        if (ph.step >= 3) enterEnding(s);
        else enterExplore(s, (ph.step + 1) as Step);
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

const EMPTY_SECRETS = (): GameState['secret'] => ({ votes: {}, leans: {}, objectives: {} as Record<FactionId, string>, alliances: [], tamper: {}, tamperLog: [], intel: {} as Record<FactionId, string[]>, used: {} as Record<FactionId, ('tamper' | 'intercept')[]>, lobby: {}, sway: {}, hidden: [] });

/** What gets broadcast to everyone: no secrets, until the ending reveals them all. */
export function publicView(s: GameState): GameState {
  if (s.phase.kind === 'ending') return { ...s, secret: { ...s.secret, votes: {}, leans: {} } };
  return { ...s, secret: EMPTY_SECRETS() };
}

/** What one player may know privately. */
export function privateView(s: GameState, f: FactionId): PrivateView {
  return {
    faction: f,
    objective: s.secret.objectives[f],
    myVote: s.secret.votes[f] ?? null,
    alliances: s.secret.alliances.filter((a) => a.from === f || a.to === f),
    intel: s.secret.intel[f],
    used: s.secret.used[f],
    lobby: Object.fromEntries(Object.entries(s.secret.lobby).filter(([k]) => k.split(':')[1] === f)),
  };
}

// ---------------------------------------------------------------------------- the winner

export interface Standing {
  faction: FactionId;
  name: string;
  human: boolean;
  /** Public influence plus everything hidden, revealed at the end. */
  total: number;
  public: number;
  hidden: { d: number; why: string }[];
  objective: string;
  objectiveTitle: string;
  met: boolean;
  votesWon: number;
  /** Whether this faction's envoy lives through the ending (Outcomes 2 and 4 decide by influence; otherwise everyone does). */
  survived: boolean;
}

/** Who holds the most influence in the solar system (call in the ending, when the secrets are public). */
export function standings(s: GameState): Standing[] {
  const rows = FACTION_IDS.map((f) => {
    const hidden = s.secret.hidden.filter((h) => h.f === f).map((h) => ({ d: h.d, why: h.why }));
    const ob = OBJECTIVES[s.secret.objectives[f]];
    const seat = s.seats.find((x) => x.faction === f)!;
    return {
      faction: f, name: seat.playerId ? seat.name : FACTIONS[f].envoyName, human: !!seat.playerId,
      public: s.influence[f], hidden, total: s.influence[f] + hidden.reduce((a, h) => a + h.d, 0),
      objective: ob?.id ?? '', objectiveTitle: ob?.title ?? '?', met: !!ob && hidden.some((h) => h.why.startsWith('Sealed orders')),
      votesWon: s.outcomes.filter((o) => o.votes[f] === o.result).length,
      survived: true,
    };
  });
  const o = outcomeNo(s.path);
  if (o === 2) for (const r of rows) r.survived = false;
  if (o === 4) {
    // Whether you live or die depends on what you hold. Destroying the rebellion spares only
    // the empire and the strong; a negotiated end spares more.
    const avg = rows.reduce((n, r) => n + r.total, 0) / rows.length;
    const line = s.path.final === 'destroy' ? avg : avg - SURVIVAL_MARGIN;
    for (const r of rows) r.survived = r.faction === s.power || r.total >= line;
  }
  return rows.sort((a, b) => Number(b.survived) - Number(a.survived) || b.total - a.total || b.votesWon - a.votesWon || FACTION_IDS.indexOf(a.faction) - FACTION_IDS.indexOf(b.faction));
}

/** Outcome 4, negotiated: how far below the average influence a faction can be and still survive. */
export const SURVIVAL_MARGIN = 3;

/** Things nobody knew until now. */
export function truths(s: GameState): string[] {
  const out: string[] = [];
  for (const t of s.secret.tamperLog) if (!t.caught) out.push(`In the ${['', 'first', 'second', 'final'][t.step]} council, ${FACTIONS[t.by].envoyName} opened the relay and silenced ${FACTIONS[t.target].short}'s vote. Nobody saw.`);
  for (const f of FACTION_IDS) {
    const ob = OBJECTIVES[s.secret.objectives[f]];
    if (ob?.id === 'knife' && ob.met(s, f)) out.push(`${FACTIONS[f].envoyName} was under orders to break a promise, and did.`);
  }
  return out;
}
