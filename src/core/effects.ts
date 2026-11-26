import { clamp } from './rng';
import { uid } from './state';
import type { ChainStep, Effect, GameState, Memory } from './types';

/**
 * The ONLY place where Effects mutate state. Every system (player actions,
 * AI factions, decisions, world events, a future LLM narrator) expresses
 * outcomes as Effect data, and this function is the rulebook that applies
 * them. "The core game rules and outcomes remain controlled by the game system."
 */
export function applyEffect(state: GameState, e: Effect): void {
  switch (e.kind) {
    case 'bloc':
      state.blocs[e.bloc] = clamp(state.blocs[e.bloc] + e.delta, 0, 100);
      break;
    case 'relation': {
      if (e.from === e.to) break;
      state.relations[e.from][e.to] = clamp(state.relations[e.from][e.to] + e.delta, -100, 100);
      if (e.mutual) state.relations[e.to][e.from] = clamp(state.relations[e.to][e.from] + e.delta, -100, 100);
      break;
    }
    case 'opinion': {
      const c = state.characters[e.characterId];
      if (!c || !c.alive) break;
      c.opinion = clamp(c.opinion + e.delta, -100, 100);
      if (e.memory) remember(state, e.characterId, { turn: state.turn, kind: e.memory, text: e.text ?? '', weight: e.delta });
      break;
    }
    case 'resource': {
      const f = state.factions[e.factionId];
      if (e.credits) f.credits = Math.round(f.credits + e.credits);
      if (e.military) f.military = Math.max(0, Math.round(f.military + e.military));
      break;
    }
    case 'influence': {
      const loc = state.locations[e.locationId];
      if (!loc || loc.habitability === 'ruined') break;
      loc.influence[e.factionId] = clamp(loc.influence[e.factionId] + e.delta, 0, 100);
      break;
    }
    case 'tension':
      state.tension = clamp(state.tension + e.delta, 0, 100);
      break;
    case 'habitability': {
      const loc = state.locations[e.locationId];
      // Permanent: the destroyed world stays destroyed.
      const rank = { thriving: 0, scarred: 1, ruined: 2 } as const;
      if (rank[e.to] > rank[loc.habitability]) loc.habitability = e.to;
      if (e.to === 'ruined') {
        loc.population = Math.round(loc.population * 0.05);
        loc.installations = [];
        loc.safetyZone = null;
      } else if (e.to === 'scarred') {
        loc.population = Math.round(loc.population * 0.6);
      }
      break;
    }
    case 'satellites':
      state.factions[e.factionId].satelliteNetwork = e.online;
      break;
    case 'sanction':
      state.factions[e.factionId].sanctionedTurns = Math.max(state.factions[e.factionId].sanctionedTurns, e.turns);
      break;
    case 'alliance': {
      const exists = state.alliances.some(
        (a) => a.against === e.against && e.members.every((m) => a.members.includes(m)),
      );
      if (!exists && e.members.length >= 2)
        state.alliances.push({ id: uid(state, 'alliance'), name: e.name, members: [...e.members], against: e.against, formedTurn: state.turn });
      break;
    }
    case 'installation':
      state.locations[e.locationId]?.installations.push({ ...e.installation });
      break;
    case 'plot': {
      const c = state.characters[e.characterId];
      if (c) c.plot = clamp(c.plot + e.delta, 0, 100);
      break;
    }
    case 'safety_zone': {
      const loc = state.locations[e.locationId];
      if (loc && loc.habitability !== 'ruined') loc.safetyZone = e.factionId;
      break;
    }
    case 'destroy_installations': {
      const loc = state.locations[e.locationId];
      if (loc) loc.installations = loc.installations.filter((i) => e.factionId !== 'all' && i.factionId !== e.factionId);
      break;
    }
    case 'population': {
      const loc = state.locations[e.locationId];
      if (loc) loc.population = Math.max(0, Math.round(loc.population * e.factor));
      break;
    }
  }
}

export function applyEffects(state: GameState, effects: Effect[]) {
  for (const e of effects) applyEffect(state, e);
}

export function remember(state: GameState, characterId: string, m: Memory) {
  const c = state.characters[characterId];
  if (!c) return;
  c.memories.push(m);
  // Characters remember EVERYTHING... but the UI only needs the recent stuff in memory.
  if (c.memories.length > 50) c.memories.shift();
}

/**
 * Consequence Engine (design doc §6). Immediate steps fire now; later steps
 * are queued and fire at the start of a future turn, so the player sees a
 * victory turn into a war they never intended to start.
 */
export function runChain(state: GameState, sourceLabel: string, steps: ChainStep[]): ChainStep[] {
  const immediate: ChainStep[] = [];
  for (const step of steps) {
    if (step.delay <= 0) {
      applyEffects(state, step.effects);
      immediate.push(step);
    } else {
      state.scheduled.push({ ...step, id: uid(state, 'step'), fireOnTurn: state.turn + step.delay, sourceLabel });
    }
  }
  return immediate;
}
