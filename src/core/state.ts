import { FACTIONS } from './data/factions';
import { LOCATIONS } from './data/locations';
import { NAME_POOLS, ROLE_INFO, ROLES } from './data/characters';
import { nextRandom, pick } from './rng';
import type {
  Character,
  CharacterRole,
  Faction,
  FactionId,
  GameState,
  Location,
  NewsItem,
  NewsTone,
} from './types';
import { FACTION_IDS } from './types';

export const START_YEAR = 2187;

export function createNewGame(playerFactionId: FactionId, seed = Date.now() % 2147483647): GameState {
  const state: GameState = {
    version: 1,
    seed,
    rngState: seed,
    turn: 1,
    year: START_YEAR,
    termLength: 20,
    playerFactionId,
    factions: {} as Record<FactionId, Faction>,
    locations: {},
    characters: {},
    treaties: [],
    relations: {} as GameState['relations'],
    alliances: [],
    blocs: { ...FACTIONS[playerFactionId].startingBlocs },
    coupPressure: { military: 0, citizens: 0, corporations: 0, scientists: 0 },
    leadership: { aggressionLog: [], brokenPromises: 0, thisTurnAggression: 0 },
    tension: 25,
    actionPoints: 3,
    maxActionPoints: 3,
    scheduled: [],
    secrets: [],
    pendingDecisions: [],
    news: [],
    flags: {},
    nextId: 1,
    gameOver: null,
  };

  for (const id of FACTION_IDS) {
    const t = FACTIONS[id];
    state.factions[id] = {
      id,
      name: t.name,
      short: t.short,
      color: t.color,
      description: t.description,
      credits: t.credits,
      military: t.military,
      homeLocationId: t.homeLocationId,
      satelliteNetwork: true,
      sanctionedTurns: 0,
    };
    state.relations[id] = {} as Record<FactionId, number>;
    for (const other of FACTION_IDS) state.relations[id][other] = id === other ? 100 : 0;
  }
  // A little starting history.
  setRelation(state, 'terran', 'jovian', 20);
  setRelation(state, 'terran', 'martian', -15);
  setRelation(state, 'martian', 'belt', 10);
  setRelation(state, 'jovian', 'belt', -10);

  for (const seedLoc of LOCATIONS) {
    const influence = {} as Record<FactionId, number>;
    for (const f of FACTION_IDS) influence[f] = seedLoc.influence[f] ?? 0;
    const loc: Location = {
      ...seedLoc,
      influence,
      installations: [],
      habitability: 'thriving',
      safetyZone: null,
    };
    state.locations[loc.id] = loc;
  }
  state.locations.earth.installations.push({ type: 'military', factionId: 'terran', hidden: false });
  state.locations.mars.installations.push({ type: 'military', factionId: 'martian', hidden: false });
  state.locations.europa.installations.push({ type: 'research', factionId: 'jovian', hidden: false });
  state.locations.luna.installations.push({ type: 'research', factionId: 'terran', hidden: false });

  for (const f of FACTION_IDS) for (const role of ROLES) createCharacter(state, f, role);

  state.treaties.push({
    id: 'lunar_commons',
    name: 'The Lunar Commons Agreement',
    scope: 'luna',
    signatories: ['terran', 'martian', 'jovian', 'belt'],
    clauses: ['equal_access', 'disclose_military', 'no_exclusive_extraction', 'safety_zones'],
    active: true,
    signedTurn: 0,
  });

  addNews(state, `Year ${START_YEAR}: you take office as leader of the ${FACTIONS[playerFactionId].name}.`, 'neutral', {
    body: 'No one owns space. Everyone wants it. Your term is twenty years, if you survive it.',
    major: true,
  });
  return state;
}

function createCharacter(state: GameState, factionId: FactionId, role: CharacterRole): Character {
  const pool = NAME_POOLS[factionId];
  const r = () => nextRandom(state);
  const isOwn = factionId === state.playerFactionId;
  const c: Character = {
    id: `${factionId}_${role}`,
    name: `${pick(state, pool.first)} ${pick(state, pool.last)}`,
    title: ROLE_INFO[role].title,
    factionId,
    role,
    bloc: isOwn ? ROLE_INFO[role].bloc : null,
    traits: {
      loyalty: 0.3 + r() * 0.6,
      ambition: 0.2 + r() * 0.7,
      hawkishness: role === 'commander' ? 0.5 + r() * 0.5 : r(),
      honesty: 0.2 + r() * 0.8,
    },
    opinion: isOwn ? 20 + Math.round(r() * 30) : Math.round((r() - 0.5) * 30),
    memories: [],
    alive: true,
    plot: 0,
    portraitSeed: Math.floor(r() * 1e9),
  };
  state.characters[c.id] = c;
  return c;
}

/** Replace a character (dismissed, assassinated, retired) with a fresh one in the same role. */
export function replaceCharacter(state: GameState, characterId: string): Character {
  const old = state.characters[characterId];
  old.alive = false;
  state.characters[`${characterId}_former_${state.turn}`] = { ...old, id: `${characterId}_former_${state.turn}` };
  const fresh = createCharacter(state, old.factionId, old.role);
  fresh.opinion = 10;
  return fresh;
}

export function uid(state: GameState, prefix: string): string {
  return `${prefix}_${state.nextId++}`;
}

export function addNews(
  state: GameState,
  headline: string,
  tone: NewsTone = 'neutral',
  extra: Partial<Pick<NewsItem, 'body' | 'major'>> = {},
): NewsItem {
  const item: NewsItem = { id: uid(state, 'news'), turn: state.turn, year: state.year, headline, tone, ...extra };
  state.news.push(item);
  if (state.news.length > 300) state.news.splice(0, state.news.length - 300);
  return item;
}

export function setRelation(state: GameState, a: FactionId, b: FactionId, v: number) {
  state.relations[a][b] = v;
  state.relations[b][a] = v;
}

export const player = (s: GameState) => s.factions[s.playerFactionId];
export const rivals = (s: GameState) => FACTION_IDS.filter((f) => f !== s.playerFactionId);
export const advisor = (s: GameState, role: CharacterRole) => s.characters[`${s.playerFactionId}_${role}`];
export const leaderOf = (s: GameState, f: FactionId) => s.characters[`${f}_leader`];
export const livingCharacters = (s: GameState) => Object.values(s.characters).filter((c) => c.alive);

/** The faction with the most influence at a location, if it leads clearly. */
export function dominantFaction(loc: Location): FactionId | null {
  const sorted = FACTION_IDS.map((f) => [f, loc.influence[f]] as const).sort((a, b) => b[1] - a[1]);
  if (sorted[0][1] <= 0) return null;
  if (sorted[0][1] - sorted[1][1] < 5) return null;
  return sorted[0][0];
}

export function totalInfluence(s: GameState, f: FactionId): number {
  return Object.values(s.locations).reduce((sum, l) => sum + (l.habitability === 'ruined' ? 0 : l.influence[f]), 0);
}

export function allianceMembersWith(s: GameState, f: FactionId): FactionId[] {
  return s.alliances.filter((a) => a.members.includes(f)).flatMap((a) => a.members.filter((m) => m !== f));
}
