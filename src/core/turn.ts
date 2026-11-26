import { recentAggression, revealSecret, strikeChain } from './actions';
import { revealSecretsByChance, runFactionAI, runGovernmentAutonomy } from './ai';
import { rollDecisions } from './decisions';
import { applyEffects, runChain } from './effects';
import { narrator } from './narrative';
import { chance, clamp, pick } from './rng';
import { addNews, advisor, leaderOf, player, rivals, totalInfluence } from './state';
import type { BlocId, CoupType, GameState } from './types';
import { BLOC_IDS } from './types';

export type LeadershipStyle = 'Hawk' | 'Dove' | 'Erratic' | 'Pragmatist';

/** The Leadership Paradox (design doc §2): predictable leadership is punished. */
export function leadershipStyle(s: GameState): { style: LeadershipStyle; aggression: number; unpredictability: number } {
  const log = s.leadership.aggressionLog.slice(-6);
  const aggression = recentAggression(s);
  const mean = log.length ? log.reduce((a, b) => a + b, 0) / log.length : 0;
  const variance = log.length ? log.reduce((a, b) => a + (b - mean) ** 2, 0) / log.length : 0;
  const unpredictability = Math.sqrt(variance) * 10 + s.leadership.brokenPromises * 8;
  let style: LeadershipStyle = 'Pragmatist';
  if (log.length >= 2) {
    if (unpredictability > 45) style = 'Erratic';
    else if (aggression >= 3) style = 'Hawk';
    else if (aggression <= 0) style = 'Dove';
  }
  return { style, aggression, unpredictability: clamp(unpredictability, 0, 100) };
}

export const STYLE_INFO: Record<LeadershipStyle, string> = {
  Hawk: 'Too aggressive: rivals form alliances against you, tension climbs, commanders gain power.',
  Dove: 'Too peaceful: rivals creep into your space and your military loses faith in you.',
  Erratic: 'Too unpredictable: nobody trusts you, and allies may walk away.',
  Pragmatist: 'Balanced, for now. Stay adaptable.',
};

function applyParadox(s: GameState) {
  const { style } = leadershipStyle(s);
  const P = s.playerFactionId;
  if (style === 'Hawk') {
    applyEffects(s, [{ kind: 'tension', delta: 3 }, { kind: 'bloc', bloc: 'citizens', delta: -2 }, { kind: 'bloc', bloc: 'military', delta: 2 },
      ...rivals(s).map((f) => ({ kind: 'relation' as const, from: f, to: P, delta: -2 }))]);
    advisor(s, 'commander').plot += 2; // commanders gain political power
    const scared = rivals(s).filter((f) => s.relations[f][P] < 0);
    if (scared.length >= 2 && chance(s, 0.25)) {
      applyEffects(s, [{ kind: 'alliance', name: 'Containment Pact', members: scared, against: P }]);
      addNews(s, `Rivals form the Containment Pact to restrain your faction`, 'alarm', { major: true });
    }
  } else if (style === 'Dove') {
    applyEffects(s, [{ kind: 'bloc', bloc: 'military', delta: -3 }]);
    if (s.tension > 45) applyEffects(s, [{ kind: 'bloc', bloc: 'citizens', delta: -1 }]);
    // Rivals gradually take over strategic locations.
    for (const loc of Object.values(s.locations)) {
      if (loc.influence[P] > 0 && loc.id !== player(s).homeLocationId) {
        const r = pick(s, rivals(s));
        if (loc.influence[r] > 0) loc.influence[r] = Math.min(100, loc.influence[r] + 1);
      }
    }
  } else if (style === 'Erratic') {
    applyEffects(s, rivals(s).map((f) => ({ kind: 'opinion' as const, characterId: leaderOf(s, f).id, delta: -2 })));
    const mine = s.alliances.filter((a) => a.members.includes(P));
    if (mine.length && chance(s, 0.3)) {
      const a = pick(s, mine);
      s.alliances = s.alliances.filter((x) => x.id !== a.id);
      addNews(s, `${a.name} collapses: partners no longer trust you`, 'bad', { major: true });
    }
  }
}

function economy(s: GameState) {
  const me = player(s);
  const income = 30 + Math.round(totalInfluence(s, s.playerFactionId) / 8) + Math.round((s.blocs.corporations - 50) / 5);
  const upkeep = Math.round(me.military / 10);
  me.credits += income - upkeep;
  if (me.sanctionedTurns > 0) { me.credits -= 20; me.sanctionedTurns--; }
  if (me.credits < 0) applyEffects(s, [{ kind: 'bloc', bloc: 'citizens', delta: -2 }, { kind: 'bloc', bloc: 'corporations', delta: -3 }]);
  if (!me.satelliteNetwork && chance(s, 0.35)) {
    me.satelliteNetwork = true;
    addNews(s, 'Your satellite network has been restored', 'good');
  }
  for (const f of rivals(s)) if (!s.factions[f].satelliteNetwork && chance(s, 0.3)) s.factions[f].satelliteNetwork = true;
  // Natural drift: blocs regress slowly towards 50, the scientists defect if ignored.
  for (const b of BLOC_IDS) s.blocs[b] += (50 - s.blocs[b]) * 0.05;
  if (s.blocs.scientists < 20 && chance(s, 0.4)) {
    const lab = Object.values(s.locations).find((l) => l.installations.some((i) => i.type === 'research' && i.factionId === s.playerFactionId));
    if (lab) {
      lab.installations = lab.installations.filter((i) => !(i.type === 'research' && i.factionId === s.playerFactionId));
      addNews(s, `Scientists abandon your research station on ${lab.name} and defect`, 'bad', { major: true });
    }
  }
}

function worldEvents(s: GameState) {
  // At 100 tension, someone launches. The world doesn't reset afterwards.
  if (s.tension >= 100) {
    const attacker = pick(s, rivals(s));
    const target = Object.values(s.locations).find(
      (l) => l.habitability !== 'ruined' && l.installations.some((i) => i.factionId !== attacker),
    );
    if (target) {
      addNews(s, `${s.factions[attacker].name} launches nuclear strike on ${target.name}`, 'alarm', { major: true });
      runChain(s, 'rival strike', strikeChain(s, target.id, attacker));
    }
    s.tension = 70;
  }
}

/** Turns a bloc must stay below 20 before a coup can happen (gives the player warning). */
export const COUP_WARNING_TURNS = 3;

const COUP_FOR: Record<BlocId, CoupType | null> = {
  military: 'Military coup',
  citizens: "People's revolution",
  corporations: 'Corporate takeover',
  scientists: null, // scientists defect rather than seize power
};

function coupCheck(s: GameState) {
  for (const b of BLOC_IDS) {
    s.coupPressure[b] = s.blocs[b] < 20 ? s.coupPressure[b] + 1 : Math.max(0, s.coupPressure[b] - 1);
    const type = COUP_FOR[b];
    if (type && s.coupPressure[b] >= COUP_WARNING_TURNS && chance(s, 0.25 * (s.coupPressure[b] - 1))) return endGameByCoup(s, type);
  }
  // Corporations too strong can also replace you.
  const exec = advisor(s, 'executive');
  if (s.blocs.corporations > 92 && exec.plot > 60 && chance(s, 0.3)) return endGameByCoup(s, 'Corporate takeover');
  // An advisor whose plot completes.
  for (const c of Object.values(s.characters)) {
    if (c.alive && c.factionId === s.playerFactionId && c.plot >= 100) {
      const type: CoupType = c.role === 'commander' ? 'Military coup' : c.role === 'executive' ? 'Corporate takeover' : c.role === 'governor' ? 'Colony uprising' : "People's revolution";
      return endGameByCoup(s, type, c.id);
    }
  }
  const gov = advisor(s, 'governor');
  if (gov.opinion < -60 && s.blocs.citizens < 35 && chance(s, 0.3)) return endGameByCoup(s, 'Colony uprising', gov.id);
}

function endGameByCoup(s: GameState, coupType: CoupType, characterId?: string) {
  const who = characterId ? s.characters[characterId] : null;
  s.gameOver = {
    turn: s.turn, year: s.year, kind: 'coup', coupType,
    title: coupType,
    summary: narrator.coupSummary(s, coupType, who),
  };
  addNews(s, `${coupType.toUpperCase()}: your government has fallen`, 'alarm', { major: true });
}

/** End-of-turn pipeline. Order matters; each step is a separate system. */
export function endTurn(s: GameState): void {
  if (s.gameOver || s.pendingDecisions.length) return;
  s.leadership.aggressionLog.push(s.leadership.thisTurnAggression);
  s.leadership.thisTurnAggression = 0;
  s.turn += 1;
  s.year += 1;

  // 1. Delayed consequences come due.
  const due = s.scheduled.filter((x) => x.fireOnTurn <= s.turn);
  s.scheduled = s.scheduled.filter((x) => x.fireOnTurn > s.turn);
  for (const step of due) {
    applyEffects(s, step.effects);
    addNews(s, `${step.stage}: ${step.text}`, 'consequence', { body: `Consequence of: ${step.sourceLabel}`, major: step.stage === 'Long-term consequence' });
  }

  // 2. The rest of the System keeps moving.
  runFactionAI(s);
  runGovernmentAutonomy(s);
  worldEvents(s);
  applyParadox(s);
  economy(s);
  revealSecretsByChance(s, (id) => revealSecret(s, id));
  s.tension = clamp(s.tension - 1, 0, 100); // slow natural cooling

  // 3. Crisis decisions and the coup check.
  rollDecisions(s);
  coupCheck(s);

  for (const b of BLOC_IDS) s.blocs[b] = clamp(Math.round(s.blocs[b]), 0, 100);
  s.actionPoints = s.maxActionPoints;

  if (!s.gameOver && s.turn > s.termLength) {
    const ending = narrator.ending(s, leadershipStyle(s).style);
    s.gameOver = { turn: s.turn, year: s.year, kind: 'term_complete', title: ending.title, summary: ending.summary };
  }
}
