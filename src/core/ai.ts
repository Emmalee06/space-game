import { FACTIONS } from './data/factions';
import { applyEffects } from './effects';
import { chance, nextRandom, pick, weightedPick } from './rng';
import { addNews, advisor, allianceMembersWith, rivals, uid } from './state';
import type { Effect, FactionId, GameState } from './types';
import { FACTION_IDS } from './types';

/**
 * Rival faction AI (design doc §7: "The AI is also playing").
 * Each faction picks an agenda item every turn based on personality, resources
 * and relationships, whether or not the player is watching. Some moves are
 * secret and only surface later (or never).
 *
 * This is a simple utility-weighted planner. It's designed to be replaced or
 * augmented by an LLM "strategist" that proposes intents which this layer then
 * validates and turns into Effects.
 */
type AgendaId =
  | 'expand'
  | 'militarise'
  | 'secret_weapons'
  | 'fund_rebellion'
  | 'court_ally'
  | 'pressure_player'
  | 'illegal_colony'
  | 'exploit_loophole'
  | 'withdraw_treaty';

export function runFactionAI(s: GameState) {
  for (const f of rivals(s)) {
    const fac = s.factions[f];
    const p = FACTIONS[f].ai;
    const rel = s.relations[f][s.playerFactionId];
    fac.credits += 40 + Math.round(totalHomeInfluence(s, f) / 10);
    if (fac.sanctionedTurns > 0) { fac.credits -= 20; fac.sanctionedTurns--; }

    const choice = weightedPick<AgendaId>(s, [
      { item: 'expand', weight: 3 + p.expansion * 4 },
      { item: 'militarise', weight: 1 + p.aggression * 4 + (s.tension > 50 ? 2 : 0) },
      { item: 'secret_weapons', weight: p.secrecy * p.aggression * 4 },
      { item: 'fund_rebellion', weight: rel < -20 ? p.secrecy * 4 : 0 },
      { item: 'court_ally', weight: 2 },
      { item: 'pressure_player', weight: rel < -30 ? 3 + p.aggression * 3 : 0 },
      { item: 'illegal_colony', weight: p.secrecy * 2 },
      { item: 'exploit_loophole', weight: s.flags.loopholeKnown ? p.secrecy * 3 : 0 },
      { item: 'withdraw_treaty', weight: rel < -40 ? 1 : 0 },
    ]);
    if (choice) AGENDA[choice](s, f);
  }
}

const AGENDA: Record<AgendaId, (s: GameState, f: FactionId) => void> = {
  expand(s, f) {
    const loc = frontier(s, f);
    if (!loc) return;
    s.locations[loc].influence[f] = Math.min(100, s.locations[loc].influence[f] + 5 + Math.round(nextRandom(s) * 5));
    if (chance(s, 0.4)) addNews(s, `${s.factions[f].short} expands civilian presence on ${s.locations[loc].name}`);
  },
  militarise(s, f) {
    s.factions[f].military += 8;
    s.tension = Math.min(100, s.tension + 2);
    addNews(s, `${s.factions[f].short} commissions new warships`, 'bad');
  },
  secret_weapons(s, f) {
    s.factions[f].military += 12;
    addSecret(s, f, `${s.factions[f].name} has been secretly developing orbital weapons.`, 0.15, [
      { kind: 'tension', delta: 10 },
      { kind: 'relation', from: s.playerFactionId, to: f, delta: -10 },
    ]);
  },
  fund_rebellion(s, f) {
    const gov = advisor(s, 'governor');
    applyEffects(s, [{ kind: 'opinion', characterId: gov.id, delta: -6 }, { kind: 'plot', characterId: gov.id, delta: 6 }]);
    addSecret(s, f, `${s.factions[f].name} has been funding separatists in your colonies.`, 0.2, [
      { kind: 'relation', from: s.playerFactionId, to: f, delta: -15 },
      { kind: 'bloc', bloc: 'citizens', delta: 3 },
    ]);
  },
  court_ally(s, f) {
    const others = FACTION_IDS.filter((o) => o !== f);
    const target = others.sort((a, b) => s.relations[f][b] - s.relations[f][a])[0];
    s.relations[f][target] = Math.min(100, s.relations[f][target] + 6);
    s.relations[target][f] = Math.min(100, s.relations[target][f] + 6);
    if (target === s.playerFactionId) {
      addNews(s, `${s.factions[f].short} envoys arrive with gifts for your government`, 'good');
    } else if (s.relations[f][target] > 40 && !allianceMembersWith(s, f).includes(target) && chance(s, 0.5)) {
      const enemyOfBoth = s.relations[f][s.playerFactionId] < 0 && s.relations[target][s.playerFactionId] < 0;
      applyEffects(s, [{ kind: 'alliance', name: `${s.factions[f].short}-${s.factions[target].short} Compact`, members: [f, target], against: enemyOfBoth ? s.playerFactionId : null }]);
      addNews(s, `${s.factions[f].short} and ${s.factions[target].short} sign a mutual defence compact`, enemyOfBoth ? 'alarm' : 'neutral', { major: true });
    } else if (chance(s, 0.3)) {
      addSecret(s, f, `${s.factions[f].name} has been negotiating privately with ${s.factions[target].name}.`, 0.25, []);
    }
  },
  pressure_player(s, f) {
    const P = s.playerFactionId;
    if (s.factions[P].satelliteNetwork && chance(s, 0.3)) {
      applyEffects(s, [{ kind: 'satellites', factionId: P, online: false }, { kind: 'bloc', bloc: 'citizens', delta: -6 }, { kind: 'tension', delta: 6 }]);
      addNews(s, `Your satellite network has been sabotaged. ${s.factions[f].short} suspected.`, 'alarm', { major: true });
    } else {
      applyEffects(s, [{ kind: 'resource', factionId: P, credits: -30 }, { kind: 'sanction', factionId: P, turns: 2 }]);
      addNews(s, `${s.factions[f].short} imposes trade sanctions on your faction`, 'bad');
    }
  },
  illegal_colony(s, f) {
    const homes = new Set(FACTION_IDS.map((x) => s.factions[x].homeLocationId));
    const options = Object.values(s.locations).filter((l) => l.habitability !== 'ruined' && l.influence[f] < 20 && !homes.has(l.id));
    if (!options.length) return;
    const loc = pick(s, options);
    loc.influence[f] += 10;
    loc.installations.push({ type: 'civilian', factionId: f, hidden: true });
    addSecret(s, f, `${s.factions[f].name} has established an undeclared colony on ${loc.name}.`, 0.2, [
      { kind: 'relation', from: s.playerFactionId, to: f, delta: -5 },
    ]);
  },
  exploit_loophole(s, f) {
    const loc = Object.values(s.locations).find(
      (l) => !l.safetyZone && l.habitability !== 'ruined' && l.installations.some((i) => i.type === 'research' && i.factionId === f),
    );
    if (!loc) return AGENDA.expand(s, f);
    applyEffects(s, [{ kind: 'safety_zone', locationId: loc.id, factionId: f }, { kind: 'influence', locationId: loc.id, factionId: f, delta: 15 },
      { kind: 'influence', locationId: loc.id, factionId: s.playerFactionId, delta: -8 }]);
    addNews(s, `${s.factions[f].short} declares a "temporary safety zone" on ${loc.name}. Sound familiar?`, 'bad', { major: true });
  },
  withdraw_treaty(s, f) {
    const t = s.treaties.find((t) => t.active && t.signatories.includes(f) && t.signatories.includes(s.playerFactionId));
    if (!t) return;
    t.signatories = t.signatories.filter((x) => x !== f);
    if (t.signatories.length < 2) t.active = false;
    addNews(s, `${s.factions[f].short} withdraws from ${t.name}`, 'alarm', { major: true });
  },
};

function frontier(s: GameState, f: FactionId): string | null {
  const candidates = Object.values(s.locations).filter(
    (l) => l.habitability !== 'ruined' && l.influence[f] > 0 && l.safetyZone !== s.playerFactionId,
  );
  const linked = Object.values(s.locations).filter(
    (l) => l.habitability !== 'ruined' && l.links.some((id) => s.locations[id].influence[f] >= 30),
  );
  const pool = [...candidates, ...linked];
  return pool.length ? pick(s, pool).id : null;
}

function totalHomeInfluence(s: GameState, f: FactionId) {
  return Object.values(s.locations).reduce((a, l) => a + (l.habitability === 'ruined' ? 0 : l.influence[f]), 0);
}

function addSecret(s: GameState, factionId: FactionId, text: string, revealChance: number, onReveal: Effect[]) {
  s.secrets.push({ id: uid(s, 'secret'), factionId, text, revealChance, createdTurn: s.turn, onReveal });
}

/**
 * Your own government acts without you (design doc §1 example).
 * Advisors with ambition and grudges build plots; a hawkish, disrespected
 * commander may build weapons you never ordered.
 */
export function runGovernmentAutonomy(s: GameState) {
  const P = s.playerFactionId;
  for (const c of Object.values(s.characters)) {
    if (!c.alive || c.factionId !== P || c.role === 'leader') continue;
    // Grudges feed plots; loyalty dampens them.
    const grudge = Math.max(0, -c.opinion) / 100;
    const blocWeak = c.bloc ? Math.max(0, 40 - s.blocs[c.bloc]) / 40 : 0;
    const growth = (c.traits.ambition * 4 + grudge * 6 + blocWeak * 5) * (1 - c.traits.loyalty * 0.7);
    c.plot = Math.min(100, Math.max(0, c.plot + growth - 2));
    // Opinion drifts with how their bloc is treated.
    if (c.bloc) c.opinion = Math.max(-100, Math.min(100, c.opinion + (s.blocs[c.bloc] - 50) / 25));
  }

  const cmd = advisor(s, 'commander');
  if (cmd.traits.hawkishness > 0.65 && (cmd.opinion < 0 || s.blocs.military < 35) && chance(s, 0.2)) {
    const contested = Object.values(s.locations).filter(
      (l) => l.habitability !== 'ruined' && l.influence[P] > 10 && rivals(s).some((f) => l.influence[f] > 20),
    );
    if (contested.length) {
      const loc = pick(s, contested);
      loc.installations.push({ type: 'military', factionId: P, hidden: true });
      s.flags.rogueSite = loc.id;
      // The player doesn't get told. That's the point. (Intel sweeps can't see it either: it's yours.)
    }
  }
}

export function revealSecretsByChance(s: GameState, revealFn: (id: string) => void) {
  for (const secret of [...s.secrets]) {
    const age = s.turn - secret.createdTurn;
    if (age > 0 && chance(s, secret.revealChance + age * 0.02)) revealFn(secret.id);
  }
}
