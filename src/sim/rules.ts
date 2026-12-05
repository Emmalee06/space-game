import { ABILITIES, CHARACTERS, COMBOS, LEVEL_COST, LEVEL_MULT, comboFor, level, type AbilityId, type CharId, type Scenario } from '../content/characters';
import { CREATURES, NPC, npcPos, type Effect, type NpcId, type NpcOpt, type SchemeId } from '../content/npcs';
import {
  AXES, CHAPTERS, FACTION_BONUS, GENERIC, INTEL, LEANS, OBJECTIVES, OBJECTIVE_BONUS, TIMING, YEARS,
  chapterAlarm, councilScript, dominant, jumpVignettes, pickEnding, type BallotOption, type ObjectiveId, type World,
} from '../content/scenario';
import { DOOR, OBJ, SECTOR, SECTORS, TILE, consoleFor, dist, doorFront, nearObject, roomAt, type SectorId } from '../world/map';
import type {
  Action, Alliance, EndingData, Evidence, FeedKind, GameState, Mood, PlayerState, Pos, PrivMsg, PrivateView, StatementKind,
} from './types';

/**
 * The rules. Runs only on the host. Pure apart from the injected clock and
 * random source, so whole games can be simulated in tests.
 *
 * Hidden information (objectives, intel, evidence, rapport, votes, who did
 * what) lives in `Secret` / `Host` and never goes into the public GameState.
 * Each player gets their own slice of it as a PrivateView.
 */

// ---------------------------------------------------------------------------
// Hidden state
// ---------------------------------------------------------------------------

export interface Secret {
  objective: ObjectiveId;
  rival: string | null;
  intel: Set<string>;
  evidence: Evidence[];
  known: Record<string, string>;
  rap: Partial<Record<NpcId, number>>;
  schemes: number;
  vote: { opt: string; accuse: string | null } | null;
  /** Accusation made out loud at this council. */
  accuse: string | null;
  doubleVote: boolean;
  grubBacking: boolean;
  loophole: boolean;
  gumPromise: number;
  retaliated: number;
  // objective tracking
  takenFrom: Set<string>;
  guards: number;
  combos: number;
  proposed: string | null;
  proposedWins: number;
  votedWinner: number;
  everAccused: boolean;
  schemesDone: number;
  betrayals: number;
  hiddenSectors: Set<SectorId>;
  projectsClean: number;
  securityCouncils: number;
  ver: number;
  sent: number;
}

/** Something secret somebody did. Revealed at the end. */
export interface SchemeRec {
  id: number;
  kind: SchemeId | 'forge' | 'renege' | 'gum';
  actor: string;
  target: string | null;
  at: number;
  chapter: number;
  room: string;
  disguised: boolean;
  punished: boolean;
  caught: boolean;
}

interface LogEntry { at: number; room: string; act: string; actor: string; shown: string | null; rec: number | null }
interface Offer { from: string; to: string; at: number; split?: number }

export interface Host {
  pub: GameState;
  secret: Record<string, Secret>;
  records: SchemeRec[];
  log: LogEntry[];
  /** What each NPC has seen (record ids, newest last). */
  mem: Partial<Record<NpcId, number[]>>;
  /** Who Zip helped this chapter. */
  zipHelped: string[];
  proposals: Offer[];
  comboOffers: Offer[];
  betrayals: { by: string; against: string; what: string; told?: boolean }[];
  /** Research copied by someone else. */
  copies: { project: number; by: string }[];
  pos: Record<string, Pos>;
  out: { to: string; msg: PrivMsg }[];
  dirty: boolean;
  rand: () => number;
  seq: number;
  lastYield: number;
}

export interface Seat { id: string; name: string; char: CharId; bot?: boolean }

const MAX_TENSION = 100;
const SLACK = 40; // host-side slack for proximity checks (network latency)
const CAMERA_ROOMS = new Set(['comms', 'bridge', 'engineering', 'council', 'research', 'security', 'corridor_a', 'corridor_b']);
const PROJECT_MS = 18_000;
/** Influence per second from a held sector, before the advantage table. */
const SECTOR_RATE = 0.4;
/** End-of-game value of support and of each NPC won over. */
export const SUPPORT_VALUE = 3;
export const FRIEND_VALUE = 4;
const PROJECT_MS_MIMI = 7_000;

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

export function createGame(seats: Seat[], now: number, rand: () => number = Math.random): Host {
  const players: PlayerState[] = seats.map((s, i) => ({
    id: s.id, name: s.name, char: s.char, seat: i, bot: !!s.bot,
    influence: 0, support: 0, cd: {}, shieldUntil: 0, disguiseUntil: 0, jamUntil: 0, booster: false,
    exposed: false, keycard: false, items: [], built: 0, voted: false, seated: false, connected: true, used: [],
    mood: 'neutral', moodAt: now,
  }));
  const sectors = Object.fromEntries(SECTORS.map((s) => [s.id, { owner: null, since: 0, sabotagedUntil: 0, fortifiedUntil: 0 }])) as GameState['sectors'];
  const h: Host = {
    pub: {
      epoch: now, phase: 'intro', phaseStart: now, phaseEnds: now + TIMING.intro * 1000, chapter: 0, year: YEARS[0],
      tension: 20, breached: false, world: { military: 0, shared: 0, corporate: 0, divided: 0 },
      players, sectors, pumpDown: false, doors: {}, locks: [], alliances: [], projects: [], flags: [], feed: [], fx: [],
      meeting: null, council: [], vignettes: [], ready: [], ending: null,
    },
    secret: {}, records: [], log: [], mem: {}, zipHelped: [], proposals: [], comboOffers: [], betrayals: [], copies: [],
    pos: {}, out: [], dirty: true, rand, seq: 0, lastYield: now,
  };
  dealObjectives(h);
  return h;
}

function dealObjectives(h: Host) {
  const players = h.pub.players;
  const taken = new Set<ObjectiveId>();
  for (const p of shuffled(players, h.rand)) {
    const lean = LEANS[p.char].filter((o) => !taken.has(o));
    const gen = GENERIC.filter((o) => !taken.has(o) && !LEANS[p.char].includes(o));
    const pool = (h.rand() < 0.6 && lean.length) || !gen.length ? lean : gen;
    const objective = (pool.length ? pool : LEANS[p.char])[Math.floor(h.rand() * Math.max(1, pool.length))] ?? 'calm';
    taken.add(objective);
    const others = players.filter((o) => o.id !== p.id);
    h.secret[p.id] = {
      objective, rival: others.length ? others[Math.floor(h.rand() * others.length)].id : null,
      intel: new Set(), evidence: [], known: {}, rap: {}, schemes: schemesFor(p.char), vote: null, accuse: null, doubleVote: false, grubBacking: false,
      loophole: false, gumPromise: -1, retaliated: -1, takenFrom: new Set(), guards: 0, combos: 0, proposed: null, proposedWins: 0,
      votedWinner: 0, everAccused: false, schemesDone: 0, betrayals: 0, hiddenSectors: new Set(), projectsClean: 0, securityCouncils: 0,
      ver: 1, sent: 0,
    };
  }
}

const schemesFor = (c: CharId) => (c === 'nix' ? 3 : 2);

function shuffled<T>(a: readonly T[], r: () => number): T[] {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; }
  return b;
}

export function objectiveText(h: Host, id: string) {
  const s = h.secret[id];
  return OBJECTIVES[s.objective].replace('{rival}', nameOf(h, s.rival));
}

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

const nameOf = (h: Host, id: string | null | undefined) => h.pub.players.find((p) => p.id === id)?.name ?? 'someone';
export const playerOf = (h: Host, id: string | null | undefined) => h.pub.players.find((p) => p.id === id);

function send(h: Host, to: string, msg: PrivMsg) { h.out.push({ to, msg }); }
function toast(h: Host, to: string, text: string) { send(h, to, { t: 'toast', text }); }
function touch(h: Host, id: string) { const s = h.secret[id]; if (s) s.ver++; h.dirty = true; }

function feed(h: Host, now: number, text: string, kind: FeedKind = 'info') {
  h.pub.feed.push({ id: ++h.seq, at: now, text, kind });
  if (h.pub.feed.length > 14) h.pub.feed.shift();
  h.dirty = true;
}
export function fx(h: Host, now: number, kind: string, a: string, b?: string, x?: number, y?: number) {
  h.pub.fx.push({ id: ++h.seq, at: now, kind, a, b, x, y });
  if (h.pub.fx.length > 16) h.pub.fx.shift();
  h.dirty = true;
}
function mood(p: PlayerState, m: Mood, now: number) { p.mood = m; p.moodAt = now; }

function addTension(h: Host, now: number, n: number) {
  const g = h.pub;
  const before = g.tension;
  g.tension = Math.max(0, Math.min(MAX_TENSION, g.tension + n));
  if (before < 75 && g.tension >= 75) feed(h, now, 'Tension is critical. Ships across the system are arming.', 'bad');
  if (g.tension >= MAX_TENSION && !g.breached) {
    g.breached = true;
    feed(h, now, 'Somebody fired. Nobody admits to it.', 'bad');
    enterPhase(h, 'ending', now);
  }
  h.dirty = true;
}

function pushAxis(h: Host, a: Partial<World> | undefined) {
  if (!a) return;
  for (const k of AXES) h.pub.world[k] += a[k] ?? 0;
}

function learn(h: Host, id: string, intel: string) {
  const s = h.secret[id];
  if (!s || s.intel.has(intel)) return false;
  s.intel.add(intel);
  touch(h, id);
  return true;
}

function giveEvidence(h: Host, id: string, rec: SchemeRec, how: string, shown: string | null = rec.disguised ? null : rec.actor) {
  const s = h.secret[id];
  if (!s || rec.actor === id && shown === id) return;
  if (s.evidence.some((e) => e.id === rec.id && e.actor === shown)) return;
  s.evidence.push({ id: rec.id, kind: rec.kind, actor: shown, target: rec.target, how, chapter: rec.chapter });
  if (shown) rec.caught = true;
  // Retaliation: once a chapter, learning who hit you buys you a scheme back.
  if (rec.target === id && shown && shown !== id && s.retaliated !== h.pub.chapter) {
    s.retaliated = h.pub.chapter;
    s.schemes++;
    toast(h, id, `Now you know it was ${nameOf(h, shown)}. (+1 scheme this chapter)`);
  }
  touch(h, id);
}

export const allied = (h: Host, a: string, b: string) => h.pub.alliances.some((x) => (x.a === a && x.b === b) || (x.a === b && x.b === a));
export const alliesOf = (h: Host, id: string) => h.pub.alliances.filter((x) => x.a === id || x.b === id).map((x) => (x.a === id ? x.b : x.a));
const hasAbility = (p: PlayerState, ab: AbilityId) => CHARACTERS[p.char].abilities.includes(ab);
const scenarioNow = (h: Host): Scenario => CHAPTERS[h.pub.chapter].scenario;
export const rapOf = (h: Host, id: string, npc: NpcId) => h.secret[id]?.rap[npc] ?? 0;

function addRap(h: Host, p: PlayerState, npc: NpcId, n: number) {
  const s = h.secret[p.id];
  const before = s.rap[npc] ?? 0;
  const gain = n > 0 && hasAbility(p, 'befriend') ? n * 2 : n;
  s.rap[npc] = Math.max(-3, Math.min(4, before + gain));
  if (before < 2 && s.rap[npc]! >= 2) toast(h, p.id, `${NPC[npc].name} is on your side now.`);
  touch(h, p.id);
}

function protectedSector(h: Host, sid: SectorId, now: number) {
  const s = h.pub.sectors[sid];
  if (s.fortifiedUntil > now) return true;
  const o = s.owner ? playerOf(h, s.owner) : null;
  return !!o && o.shieldUntil > now;
}

function near(h: Host, id: string, x: number, y: number, r: number) {
  const p = h.pos[id];
  return !!p && dist(p.x, p.y, x, y) <= r;
}
function nearObj(h: Host, id: string, objId: string) {
  const p = h.pos[id];
  return !!p && nearObject(OBJ[objId], p.x, p.y, SLACK);
}
const hidden = (h: Host, p: PlayerState, now: number) => p.disguiseUntil > now;

/** Scale a reward by how good this character is at the situation. */
const reward = (h: Host, p: PlayerState, n: number, scen?: Scenario) => Math.round(n * LEVEL_MULT[level(p.char, scen ?? scenarioNow(h))]);
/** What something costs this character (cheaper for what they're good at). */
export const costFor = (char: CharId, base: number, scen?: Scenario) => (scen ? Math.max(1, Math.round(base * LEVEL_COST[level(char, scen)])) : base);

// ---------------------------------------------------------------------------
// Evidence: cameras, Mop, NPCs who were there, Juno's friends
// ---------------------------------------------------------------------------

function record(h: Host, now: number, actor: PlayerState, kind: SchemeRec['kind'], target: string | null, npc: NpcId | null): SchemeRec {
  const g = h.pub;
  const ap = h.pos[actor.id];
  const room = ap ? roomAt(ap.x, ap.y)?.id ?? 'corridor_a' : 'corridor_a';
  const rec: SchemeRec = { id: ++h.seq, kind, actor: actor.id, target, at: now, chapter: g.chapter, room, disguised: hidden(h, actor, now), punished: false, caught: false };
  h.records.push(rec);
  h.secret[actor.id].schemesDone++;
  // Cameras
  if (CAMERA_ROOMS.has(room)) logEntry(h, now, room, kind, actor, rec.id);
  // NPCs: the one you used, and anyone standing close.
  const t = (now - g.epoch) / 1000;
  const seen = new Set<NpcId>();
  if (npc && !NPC[npc].terminal && rapOf(h, actor.id, npc) < 2) seen.add(npc);
  if (ap) for (const n of CREATURES) {
    const [nx, ny] = npcPos(n, t);
    const r = n.id === 'mop' ? TILE * 10 : TILE * 5;
    if (dist(nx, ny, ap.x, ap.y) < r && (n.id === 'mop' || rapOf(h, actor.id, n.id) < 2)) seen.add(n.id);
  }
  for (const n of seen) (h.mem[n] ??= []).push(rec.id);
  // Juno's friends tell her.
  for (const j of g.players) {
    if (j.id === actor.id || !hasAbility(j, 'befriend')) continue;
    const friend = [...seen].find((n) => rapOf(h, j.id, n) >= 2);
    if (friend) {
      giveEvidence(h, j.id, rec, `${NPC[friend].name} told you`);
      toast(h, j.id, `${NPC[friend].name} pulls you aside: "${rec.disguised ? 'Someone in a plain coat' : actor.name} was up to something. ${schemeVerb(rec.kind)}."`);
    }
  }
  return rec;
}

function logEntry(h: Host, now: number, room: string, act: string, actor: PlayerState, rec: number | null) {
  h.log.push({ at: now, room, act, actor: actor.id, shown: hidden(h, actor, now) ? null : actor.id, rec });
  if (h.log.length > 24) h.log.shift();
}

export function schemeVerb(k: string) {
  switch (k) {
    case 'leak': return 'Selling secrets to Box';
    case 'jam': return 'Messing with the relay';
    case 'mail': return 'Changing delivery addresses';
    case 'rumor': return 'Spreading a rumour';
    case 'loophole': return 'Getting Bread to write something odd';
    case 'steal': return 'Copying someone\'s research';
    case 'interfere': return 'Changing numbers at the lab';
    case 'sabotage': return 'Pulling cables out of a console';
    case 'frame': return 'Editing the camera log';
    case 'forge': return 'Getting a forged pass';
    case 'gum': return 'Taking Gum\'s money';
    default: return 'Something quiet';
  }
}

/** Spend a scheme. Returns false (and says why) if you can't. */
function spendScheme(h: Host, p: PlayerState, target: PlayerState | null, now: number): boolean {
  const s = h.secret[p.id];
  if (s.schemes <= 0) { toast(h, p.id, 'You\'ve used up your schemes for this chapter.'); return false; }
  s.schemes--;
  touch(h, p.id);
  if (target && target.shieldUntil > now) {
    toast(h, p.id, `It didn't work. ${target.name} is protected right now.`);
    toast(h, target.id, 'Someone tried something against you. Your shield held.');
    return false;
  }
  return true;
}

// ---------------------------------------------------------------------------
// Phases
// ---------------------------------------------------------------------------

function enterPhase(h: Host, phase: GameState['phase'], now: number) {
  const g = h.pub;
  g.phase = phase;
  g.phaseStart = now;
  g.ready = [];
  h.dirty = true;
  switch (phase) {
    case 'explore': startChapter(h, now); break;
    case 'gather':
      g.phaseEnds = now + TIMING.gather * 1000;
      g.players.forEach((p) => (p.seated = false));
      feed(h, now, 'The council is meeting. Head to the Council Chamber.', 'alert');
      fx(h, now, 'bell', 'bell');
      break;
    case 'council': {
      const script = councilScript(g.chapter, g.flags, g.world);
      g.meeting = { chapter: g.chapter, script, heard: [], statements: [] };
      g.phaseEnds = now + TIMING.council * 1000;
      g.players.forEach((p) => { p.voted = false; p.seated = true; const s = h.secret[p.id]; s.vote = null; s.proposed = null; touch(h, p.id); });
      break;
    }
    case 'result':
      g.phaseEnds = now + (g.chapter >= CHAPTERS.length - 1 ? TIMING.finalResult : TIMING.result) * 1000;
      break;
    case 'ending':
      g.phaseEnds = now + TIMING.ending * 1000;
      finish(h, now);
      break;
  }
}

function startChapter(h: Host, now: number) {
  const g = h.pub;
  g.phaseEnds = now + TIMING.explore[g.chapter] * 1000;
  g.year = YEARS[g.chapter];
  g.meeting = null;
  g.doors = {};
  g.projects = g.projects.filter((p) => p.state === 'done');
  for (const s of Object.values(g.sectors)) { s.sabotagedUntil = 0; s.fortifiedUntil = 0; }
  g.players.forEach((p) => { p.shieldUntil = 0; p.disguiseUntil = 0; p.jamUntil = 0; p.seated = false; });
  for (const p of g.players) { const s = h.secret[p.id]; s.schemes = schemesFor(p.char); s.grubBacking = false; s.loophole = false; touch(h, p.id); }
  h.zipHelped = [];
  // The world decides which doors are shut.
  const w = g.world;
  g.locks = [];
  if (g.chapter > 0) {
    if (w.military >= 2) g.locks.push('ta2');
    if (w.corporate >= 2) g.locks.push('am2');
  }
  g.pumpDown = g.chapter === 1;
  const alarm = chapterLine(h);
  feed(h, now, alarm, 'alert');
  if (g.locks.includes('ta2')) feed(h, now, 'The Observation Deck is a security zone now. Clearance only.', 'info');
  if (g.locks.includes('am2')) feed(h, now, 'The Research Lab is members-only now. There is a fee.', 'info');
  h.lastYield = now;
}

const chapterLine = (h: Host) => chapterAlarm(h.pub.chapter, h.pub.flags);

export function tick(h: Host, now: number) {
  const g = h.pub;
  if (g.phase === 'explore') {
    while (now - h.lastYield >= 1000) { h.lastYield += 1000; yieldInfluence(h, h.lastYield); }
    for (const pr of g.projects) {
      if (pr.state === 'running' && pr.done <= now) finishProject(h, pr.id, now);
    }
  }
  const nP = h.proposals.length + h.comboOffers.length;
  h.proposals = h.proposals.filter((p) => now - p.at < 20_000);
  h.comboOffers = h.comboOffers.filter((p) => now - p.at < 20_000);
  if (nP !== h.proposals.length + h.comboOffers.length) h.dirty = true;

  // Nobody is on a clock. Phases move on when the people at the table are
  // ready; the AI players follow. Timers only pace a table with no humans.
  const humans = g.players.filter((p) => p.connected && !p.bot);
  const allReady = humans.length > 0 && humans.every((p) => g.ready.includes(p.id));
  let advance = humans.length === 0 && now >= g.phaseEnds;
  if ((g.phase === 'intro' || g.phase === 'result' || g.phase === 'explore') && allReady) advance = true;
  if (g.phase === 'gather' && humans.length > 0 && humans.every((p) => p.seated)) {
    // The AI players never hold the table up: the ushers bring them in.
    for (const p of g.players) if (p.bot && !p.seated) { p.seated = true; h.dirty = true; }
  }
  if (g.phase === 'gather' && g.players.every((p) => p.seated || !p.connected) && now - g.phaseStart > 1500) advance = true;
  if (g.phase === 'council' && g.meeting && g.players.every((p) => p.voted || !p.connected)) advance = true;
  if (advance) {
    switch (g.phase) {
      case 'intro': enterPhase(h, 'explore', now); break;
      case 'explore': enterPhase(h, 'gather', now); break;
      case 'gather': enterPhase(h, 'council', now); break;
      case 'council': resolveCouncil(h, now); enterPhase(h, 'result', now); break;
      case 'result':
        if (g.chapter < CHAPTERS.length - 1 && !g.breached) { g.chapter++; enterPhase(h, 'explore', now); } else enterPhase(h, 'ending', now);
        break;
      case 'ending': break;
    }
  }
  return h.dirty;
}

export function rateOf(h: Host, p: PlayerState) {
  let m = LEVEL_MULT[level(p.char, scenarioNow(h))];
  if (p.booster) m *= 1.5;
  if (hasAbility(p, 'unite') || alliesOf(h, p.id).some((a) => playerOf(h, a)?.char === 'juno')) m *= 1.25;
  return m;
}

/** Each extra sector you hold pays less: spreading out beats hoarding. */
const HOLD_FALLOFF = [1, 0.75, 0.5, 0.35, 0.25];

function yieldInfluence(h: Host, now: number) {
  const count: Record<string, number> = {};
  for (const s of SECTORS) {
    const st = h.pub.sectors[s.id];
    if (!st.owner || st.sabotagedUntil > now) continue;
    if (s.id === 'relay' && h.pub.pumpDown) continue;
    const p = playerOf(h, st.owner);
    if (!p) continue;
    if (p.jamUntil > now && (s.id === 'relay' || s.id === 'lanes')) continue;
    const k = (count[p.id] = (count[p.id] ?? 0) + 1) - 1;
    p.influence += rateOf(h, p) * SECTOR_RATE * HOLD_FALLOFF[Math.min(k, HOLD_FALLOFF.length - 1)];
  }
  h.dirty = true;
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

/** Apply a player's action. Returns true if public state changed. */
export function act(h: Host, id: string, a: Action, now: number): boolean {
  const g = h.pub;
  const p = playerOf(h, id);
  if (!p) return false;
  const exploring = g.phase === 'explore';
  switch (a.a) {
    case 'heard': {
      // Finished reading the council script: your ballot opens.
      if (g.phase !== 'council' || !g.meeting) return false;
      if (!g.meeting.heard.includes(id)) { g.meeting.heard.push(id); h.dirty = true; }
      return true;
    }
    case 'call': {
      // Ready to call the council. Press again to take it back.
      if (g.phase !== 'explore') return false;
      {
        const i = g.ready.indexOf(id);
        if (!a.on) { if (i >= 0) { g.ready.splice(i, 1); h.dirty = true; } return true; }
        if (i >= 0) return true;
        g.ready.push(id);
        const humans = g.players.filter((q) => q.connected && !q.bot);
        const n = humans.filter((q) => g.ready.includes(q.id)).length;
        if (g.ready.length === 1) fx(h, now, 'bell', id);
        if (humans.length > 1) feed(h, now, `${p.name} is ready for the council (${n}/${humans.length}).`, 'alert');
        h.dirty = true;
        return true;
      }
    }
    case 'ready': {
      // Done with a cutscene. (Never counts as calling the council: a late
      // one from the last cutscene can arrive after the chapter has started.)
      if (g.phase !== 'intro' && g.phase !== 'result') return false;
      if (!g.ready.includes(id)) { g.ready.push(id); h.dirty = true; }
      return true;
    }
    case 'claim': return exploring && claim(h, p, a.sector, now);
    case 'ability': return ability(h, p, a.ability, a.sector, now);
    case 'repair': return exploring && repair(h, p, a, now);
    case 'invent': {
      if (!exploring || !hasAbility(p, 'invent') || p.booster || !nearObj(h, id, 'workbench')) return false;
      p.booster = true;
      p.built++;
      fx(h, now, 'invent', id);
      feed(h, now, `${p.name} built something at the workbench. The consoles hum a little louder.`, 'info');
      return true;
    }
    case 'door': return exploring && door(h, p, a.door, now);
    case 'talk': return talk(h, p, a.npc, a.opt, a.req, a.target, now);
    case 'use': return useObj(h, p, a.obj, a.req, now);
    case 'propose': {
      const t = playerOf(h, a.to);
      if (!t || t.id === id || allied(h, id, t.id) || !(exploring || g.phase === 'gather')) return false;
      if (p.jamUntil > now) { toast(h, id, 'Your comms are full of static. Nobody can hear you.'); return false; }
      if (!near(h, id, h.pos[t.id]?.x ?? -999, h.pos[t.id]?.y ?? -999, 90)) return false;
      if (h.proposals.some((x) => x.from === id && x.to === t.id)) return false;
      h.proposals.push({ from: id, to: t.id, at: now });
      send(h, t.id, { t: 'proposal', from: id });
      toast(h, id, `You offered ${t.name} an alliance.`);
      return false;
    }
    case 'answer': {
      const pr = h.proposals.find((x) => x.from === a.from && x.to === id);
      if (!pr) return false;
      h.proposals = h.proposals.filter((x) => x !== pr);
      const from = playerOf(h, a.from)!;
      if (!a.yes) { toast(h, from.id, `${p.name} turned you down.`); return false; }
      const combo = comboFor(from.char, p.char);
      g.alliances.push({ a: from.id, b: id, at: now, combo: combo?.id ?? null, used: false, split: 50, pot: 0, settled: false });
      if (from.char === 'juno' || p.char === 'juno') { from.influence += 4; p.influence += 4; }
      fx(h, now, 'ally', from.id, id);
      feed(h, now, `${from.name} and ${p.name} are working together.`, 'ally');
      mood(from, 'happy', now); mood(p, 'happy', now);
      if (combo) for (const who of [from, p]) toast(h, who.id, `Team-up available with ${who === p ? from.name : p.name}: ${combo.name}. Stand next to each other and press 4.`);
      return true;
    }
    case 'combo': {
      const q = playerOf(h, a.partner);
      const al = q && openCombo(h, id, q.id);
      if (!q || !al || !exploring) return false;
      if (p.jamUntil > now) { toast(h, id, 'Your comms are jammed.'); return false; }
      if (!near(h, id, h.pos[q.id]?.x ?? -999, h.pos[q.id]?.y ?? -999, 90)) { toast(h, id, `Stand next to ${q.name} to team up.`); return false; }
      const split = Math.max(20, Math.min(80, Math.round(a.split / 10) * 10));
      h.comboOffers = h.comboOffers.filter((x) => x.from !== id || x.to !== q.id);
      h.comboOffers.push({ from: id, to: q.id, at: now, split });
      send(h, q.id, { t: 'comboOffer', from: id, combo: al.combo!, split: 100 - split });
      toast(h, id, `You asked ${q.name} to team up (${split}/${100 - split}).`);
      return false;
    }
    case 'comboAnswer': {
      const off = h.comboOffers.find((x) => x.from === a.from && x.to === id);
      if (!off) return false;
      h.comboOffers = h.comboOffers.filter((x) => x !== off);
      const from = playerOf(h, a.from)!;
      if (!a.yes) { toast(h, from.id, `${p.name} didn't agree to those terms.`); return false; }
      return fireCombo(h, from, p, off.split ?? 50, now);
    }
    case 'renege': {
      const al = g.alliances.find((x) => x.used && !x.settled && ((x.a === id && x.b === a.partner) || (x.b === id && x.a === a.partner)));
      if (!al) return false;
      al.settled = true;
      p.influence += al.pot;
      const other = al.a === id ? al.b : al.a;
      h.betrayals.push({ by: id, against: other, what: `kept the whole ${COMBOS[al.combo!].name} share` });
      h.secret[id].betrayals++;
      const rec = record(h, now, p, 'renege', other, null);
      rec.caught = true; // the partner will notice at the council
      toast(h, id, `You kept all ${al.pot}. ${nameOf(h, other)} will find out at the council.`);
      touch(h, id);
      return true;
    }
    case 'give': {
      const t = playerOf(h, a.to);
      const n = Math.floor(a.amount);
      if (!t || t.id === id || n <= 0 || n > p.influence) return false;
      if (p.jamUntil > now) { toast(h, id, 'Your comms are jammed.'); return false; }
      p.influence -= n; t.influence += n;
      toast(h, t.id, `${p.name} sent you ${n} Influence.`);
      toast(h, id, `You sent ${t.name} ${n} Influence. Nobody else knows.`);
      h.dirty = true;
      return true;
    }
    case 'sit': {
      if (g.phase !== 'gather' || p.seated) return false;
      // Walk in, or ask to be shown to your seat: either way you sit down.
      p.seated = true;
      h.dirty = true;
      return true;
    }
    case 'state': return statement(h, p, a.kind, a.opt, a.target, now);
    case 'vote': {
      const m = g.meeting;
      if (g.phase !== 'council' || p.voted || !m || !ballotOpen(h, p)) return false;
      const opt = CHAPTERS[g.chapter].ballot.find((o) => o.id === a.opt);
      if (!opt || !ballotVisible(opt, p.char, h.secret[id].intel)) return false;
      if (a.accuse && (!playerOf(h, a.accuse) || a.accuse === id)) return false;
      const prior = h.secret[id].vote?.accuse ?? null;
      h.secret[id].vote = { opt: a.opt, accuse: a.accuse ?? prior };
      p.voted = true;
      touch(h, id);
      return true;
    }
  }
}

const openCombo = (h: Host, a: string, b: string): Alliance | undefined =>
  h.pub.alliances.find((x) => !x.used && x.combo && ((x.a === a && x.b === b) || (x.b === a && x.a === b)));

/** A player can speak and vote once they've read the council scene. The AI waits for the humans. */
export function ballotOpen(h: Host, p: PlayerState) {
  const m = h.pub.meeting;
  if (!m) return false;
  if (p.bot) return h.pub.players.every((q) => q.bot || !q.connected || m.heard.includes(q.id));
  return m.heard.includes(p.id);
}

export function ballotVisible(o: BallotOption, char: CharId, intel: ReadonlySet<string>) {
  if (o.chars && !o.chars.includes(char)) return false;
  if (o.needIntel && !intel.has(o.needIntel)) return false;
  return true;
}

function claim(h: Host, p: PlayerState, sid: SectorId, now: number): boolean {
  const g = h.pub;
  const sec = g.sectors[sid];
  if (!sec || sec.owner === p.id || !nearObj(h, p.id, consoleFor(sid).id)) return false;
  if (sid === 'relay' && g.pumpDown) { toast(h, p.id, 'The relay console is dead. The pump relay needs repairing first.'); return false; }
  if (sec.owner && protectedSector(h, sid, now)) {
    if (p.items.includes('pass')) { p.items.splice(p.items.indexOf('pass'), 1); toast(h, p.id, 'You wave the forged pass. Nobody checks it closely.'); }
    else { toast(h, p.id, `${SECTOR[sid].name} is protected right now.`); return false; }
  }
  const prev = sec.owner;
  takeSector(h, p, sid, now);
  if (prev) {
    addTension(h, now, 5);
    takenFrom(h, p, prev, sid, now);
    toast(h, prev, `${hidden(h, p, now) ? 'Someone' : p.name} took the ${SECTOR[sid].name} from you.`);
    feed(h, now, `${hidden(h, p, now) ? 'Someone' : p.name} took the ${SECTOR[sid].name} from ${nameOf(h, prev)}.`, 'claim');
  } else {
    addTension(h, now, 1);
    feed(h, now, `${hidden(h, p, now) ? 'Someone' : p.name} claimed the ${SECTOR[sid].name}.`, 'claim');
  }
  return true;
}

function takeSector(h: Host, p: PlayerState, sid: SectorId, now: number) {
  const sec = h.pub.sectors[sid];
  sec.owner = p.id;
  sec.since = now;
  sec.sabotagedUntil = 0;
  const s = h.secret[p.id];
  if (hidden(h, p, now)) s.hiddenSectors.add(sid); else s.hiddenSectors.delete(sid);
  logEntry(h, now, SECTOR[sid].room, 'take', p, null);
  h.dirty = true;
}

function takenFrom(h: Host, p: PlayerState, prev: string, sid: SectorId, now: number) {
  h.secret[p.id].takenFrom.add(prev);
  const v = playerOf(h, prev);
  if (v) mood(v, 'angry', now);
  if (allied(h, p.id, prev)) {
    h.betrayals.push({ by: p.id, against: prev, what: `took the ${SECTOR[sid].name} from an ally` });
    h.secret[p.id].betrayals++;
    // Juno's weakness: people she trusts find her easy to exploit.
    if (v?.char === 'juno') { p.influence += 5; toast(h, p.id, `${v.name} trusted you. That made it easy. (+5)`); }
  }
}

function repair(h: Host, p: PlayerState, a: Extract<Action, { a: 'repair' }>, now: number): boolean {
  const g = h.pub;
  if (a.pump) {
    if (!g.pumpDown || !nearObj(h, p.id, 'relaycore')) return false;
    g.pumpDown = false;
    p.influence += reward(h, p, 10, 'civilian');
    p.built++;
    addTension(h, now, -6);
    if (!g.flags.includes('pump_fixed')) g.flags.push('pump_fixed');
    fx(h, now, 'repair', p.id);
    mood(p, 'happy', now);
    feed(h, now, `${p.name} got the pump relay running. Water is moving again.`, 'good');
    return true;
  }
  if (!a.sector) return false;
  const sec = g.sectors[a.sector];
  if (sec.sabotagedUntil <= now || !nearObj(h, p.id, consoleFor(a.sector).id)) return false;
  sec.sabotagedUntil = 0;
  p.influence += 3;
  p.built++;
  fx(h, now, 'repair', p.id);
  feed(h, now, `${p.name} repaired the ${SECTOR[a.sector].name} console.`, 'good');
  return true;
}

function door(h: Host, p: PlayerState, id: string, now: number): boolean {
  const g = h.pub;
  if (!DOOR[id] || !(id === 'archive' || g.locks.includes(id))) return false;
  const [fx0, fy0] = doorFront(id);
  const d = DOOR[id];
  if (!near(h, p.id, fx0, fy0, 70) && !near(h, p.id, (d.x + 1) * TILE, (d.y + d.h) * TILE + 6, 70) && !near(h, p.id, (d.x + 1) * TILE, d.y * TILE - 4, 70)) return false;
  let how = '';
  if (hasAbility(p, 'hack')) how = `${p.name}'s goggles flicker. The lock gives up.`;
  else if (p.keycard) how = '';
  else if (p.items.includes('pass')) { p.items.splice(p.items.indexOf('pass'), 1); record(h, now, p, 'forge', null, null); }
  else if (id === 'ta2' && hasAbility(p, 'intimidate')) { how = `${p.name} stares at the guard post until it opens.`; p.support -= 1; }
  else if (id === 'am2' && p.influence >= 3) { p.influence -= 3; toast(h, p.id, 'You paid the members fee. (3)'); }
  else {
    toast(h, p.id, id === 'archive' ? 'Locked. It wants a keycard, someone who can talk to locks, or Box to look the other way.'
      : id === 'ta2' ? 'Security zone. You need clearance: a keycard, a pass, or someone who can talk to locks.' : 'Members only. The fee is 3.');
    return false;
  }
  g.doors[id] = now + 9000;
  if (how) feed(h, now, how, 'info');
  fx(h, now, 'door', p.id);
  return true;
}

// ---------------------------------------------------------------------------
// Abilities
// ---------------------------------------------------------------------------

function ability(h: Host, p: PlayerState, ab: AbilityId, sid: SectorId | undefined, now: number): boolean {
  const g = h.pub;
  if (g.phase !== 'explore' || !hasAbility(p, ab)) return false;
  if ((p.cd[ab] ?? 0) > now) return false;
  const def = ABILITIES[ab];
  const cool = () => { if (def.cooldown) p.cd[ab] = now + def.cooldown * 1000; fx(h, now, `ab:${ab}`, p.id); };
  switch (ab) {
    case 'overpower': {
      if (!sid) return false;
      const sec = g.sectors[sid];
      if (!sec.owner || sec.owner === p.id || !nearObj(h, p.id, consoleFor(sid).id)) return false;
      if (sid === 'relay' && g.pumpDown) return false;
      if (sec.fortifiedUntil > now || playerOf(h, sec.owner)!.shieldUntil > now) { toast(h, p.id, `${SECTOR[sid].name} is protected.`); return false; }
      const prev = sec.owner;
      takeSector(h, p, sid, now);
      addTension(h, now, 9);
      p.support -= 1; // Vera's weakness: aggression costs civilian support
      takenFrom(h, p, prev, sid, now);
      feed(h, now, `${p.name} overpowered ${nameOf(h, prev)} at the ${SECTOR[sid].name}.`, 'bad');
      toast(h, prev, `${p.name} forced you off the ${SECTOR[sid].name}.`);
      mood(p, 'smug', now);
      cool();
      return true;
    }
    case 'shield': {
      p.shieldUntil = now + 20_000;
      const me = h.pos[p.id];
      if (me) {
        const ally = g.players.filter((o) => o.id !== p.id && h.pos[o.id] && dist(me.x, me.y, h.pos[o.id].x, h.pos[o.id].y) < 60)
          .sort((a, b) => Number(allied(h, p.id, b.id)) - Number(allied(h, p.id, a.id)))[0];
        if (ally) {
          ally.shieldUntil = now + 20_000;
          h.secret[p.id].guards++;
          toast(h, ally.id, `${p.name} is shielding you.`);
          fx(h, now, 'shield_ally', p.id, ally.id);
        }
      }
      cool();
      return true;
    }
    case 'disguise': {
      p.disguiseUntil = now + 20_000;
      cool();
      return true;
    }
    case 'sabotage': {
      if (!sid) return false;
      const sec = g.sectors[sid];
      if (!sec.owner || sec.owner === p.id || !nearObj(h, p.id, consoleFor(sid).id)) return false;
      if (protectedSector(h, sid, now)) { toast(h, p.id, `${SECTOR[sid].name} is protected.`); return false; }
      const victim = playerOf(h, sec.owner)!;
      // Mimi's weakness: sabotage hits him harder.
      sec.sabotagedUntil = now + (victim.char === 'mimi' ? 40_000 : 28_000);
      addTension(h, now, 5);
      record(h, now, p, 'sabotage', victim.id, null);
      feed(h, now, `Someone sabotaged the ${SECTOR[sid].name}. It has stopped responding.`, 'bad');
      toast(h, victim.id, `Your ${SECTOR[sid].name} console just went dead.`);
      mood(victim, 'angry', now);
      cool();
      return true;
    }
    default:
      return false; // dialogue and passive abilities have no key action
  }
}

// ---------------------------------------------------------------------------
// NPC conversations
// ---------------------------------------------------------------------------

/** Options every NPC has, added to their own. */
const ASK: NpcOpt = { id: 'ask', label: 'Seen anything odd?', reply: ['{seen}'] };
const AMENDS: NpcOpt = { id: 'amends', label: 'Apologise to the colonies, properly. (5)', reply: ["Sorry. Sorry. I mean: thank you. I'll tell them you said it."], effect: { cost: 5 } };

export function optionsFor(npc: NpcId, p: PlayerState, chapter: number, flags: readonly string[], rap: Partial<Record<NpcId, number>>): NpcOpt[] {
  const n = NPC[npc];
  const list = n.opts.filter((o) => optVisible(o, p, chapter, flags, npc, rap));
  if (npc === 'bub' && p.exposed) list.push(AMENDS);
  if (!n.noAsk) list.push(ASK);
  return list;
}

export function optVisible(o: NpcOpt, p: PlayerState, chapter: number, flags: readonly string[], npc: NpcId, rap: Partial<Record<NpcId, number>>) {
  if (o.ability && !CHARACTERS[p.char].abilities.includes(o.ability)) return false;
  if (o.chars && !o.chars.includes(p.char)) return false;
  if (o.ch && !o.ch.includes(chapter)) return false;
  if (o.ifFlag && !flags.includes(o.ifFlag)) return false;
  if (o.ifNotFlag && flags.includes(o.ifNotFlag)) return false;
  if (o.ifMine && !p.items.includes(o.ifMine)) return false;
  if (o.minRap !== undefined && (rap[npc] ?? 0) < o.minRap) return false;
  if (o.once && p.used.includes(`${npc}:${o.id}`)) return false;
  // An exposed Nix can't manipulate anyone for a while.
  if (o.ability === 'manipulate' && p.exposed) return false;
  return true;
}

/** Cost of an option for a character, after the advantage table. */
export function optCost(o: NpcOpt, char: CharId) { const e = o.effect; return e?.cost ? costFor(char, e.cost, e.scen) : 0; }

function npcWhere(h: Host, id: NpcId, now: number): [number, number] {
  const n = NPC[id];
  if (n.terminal) return [OBJ[n.terminal].x, OBJ[n.terminal].y];
  const [x, y] = npcPos(n, (now - h.pub.epoch) / 1000);
  return [x, y];
}

const intelFor = (e: Effect, chapter: number) => (Array.isArray(e.intel) ? e.intel[chapter] ?? null : e.intel ?? null);

function talk(h: Host, p: PlayerState, npcId: NpcId, optId: string, req: number, targetId: string | undefined, now: number): boolean {
  const g = h.pub;
  const n = NPC[npcId];
  const s = h.secret[p.id];
  const reply = (lines: string[]) => send(h, p.id, { t: 'reply', req, lines });
  if (!n || g.phase !== 'explore') { reply(['...']); return false; }
  const o = optionsFor(npcId, p, g.chapter, g.flags, s.rap).find((x) => x.id === optId);
  if (!o) { reply(["(They don't want to talk about that.)"]); return false; }
  const [nx, ny] = npcWhere(h, npcId, now);
  if (!near(h, p.id, nx, ny, 90)) { reply(["(They've wandered off.)"]); return false; }
  const e: Effect = o.effect ?? {};
  const target = targetId ? playerOf(h, targetId) : null;
  if (o.target && (!target || target.id === p.id)) { reply(['(Who?)']); return false; }
  const cost = optCost(o, p.char);
  if (cost && p.influence < cost) { reply([`(You need ${cost} Influence for that.)`]); return false; }
  if (e.scheme && s.schemes <= 0) { reply(["(You've used up your schemes for this chapter.)"]); return false; }
  if (e.special === 'tank_patrol' && p.used.includes(`tank:patrol:${g.chapter}`)) { reply(['Already on it. Slowly.']); return false; }
  if (cost) p.influence -= cost;
  if (o.once) p.used.push(`${npcId}:${o.id}`);
  if (o.ability) fx(h, now, `ab:${o.ability}`, p.id, undefined, nx, ny);
  const fill: Record<string, string> = {};

  // Schemes: limited, can fail against a shield, leave evidence.
  if (e.scheme && e.scheme !== 'frame') {
    if (!spendScheme(h, p, target ?? null, now)) { reply(['(It doesn\'t work. Not this time.)']); return true; }
    if (!runScheme(h, p, e.scheme, target ?? null, npcId, now, fill)) { reply(fill.fail ? [fill.fail] : ['(Nothing to do.)']); return true; }
  }

  if (e.support) p.support += e.support;
  if (e.influence) p.influence += reward(h, p, e.influence, e.scen);
  if (e.tension) addTension(h, now, e.tension);
  if (e.flag && !g.flags.includes(e.flag)) g.flags.push(e.flag);
  if (e.rap) addRap(h, p, npcId, e.rap);
  if (e.axis) pushAxis(h, e.axis);
  const intel = e.intel ? intelFor(e, g.chapter) : null;
  if (intel) {
    const buried = (npcId === 'mochi' && g.flags.includes(`mochi_buried${g.chapter}`) && !p.used.includes('mochi:bury'))
      || (npcId === 'pebble' && g.flags.includes(`pebble_buried${g.chapter}`) && !p.used.includes('pebble:fudge'));
    if (buried) { reply(['(They hesitate.) Actually, never mind. I was told not to say.']); h.dirty = true; return true; }
    learn(h, p.id, intel);
  }

  special(h, p, e, npcId, target ?? null, now, fill);
  if (o.id === 'ask') fill.seen = askNpc(h, p, npcId);
  if (o.id === 'amends') { p.exposed = false; p.support += 1; mood(p, 'neutral', now); feed(h, now, `${p.name} apologised to the colonies. Some of them accepted.`, 'good'); }
  reply(o.reply.map((l) => l.replace(/\{(\w+)\}/g, (_, k) => fill[k] ?? '')).filter(Boolean));
  touch(h, p.id);
  return true;
}

function runScheme(h: Host, p: PlayerState, kind: SchemeId, t: PlayerState | null, npc: NpcId, now: number, fill: Record<string, string>): boolean {
  const g = h.pub;
  switch (kind) {
    case 'leak': {
      if (!t) return false;
      feed(h, now, `A rumour is going round: ${t.name}'s private orders are "${objectiveText(h, t.id)}"`, 'bad');
      t.support -= 1;
      h.secret[p.id].known[t.id] = objectiveText(h, t.id);
      for (const o of g.players) { h.secret[o.id].known[t.id] = objectiveText(h, t.id); touch(h, o.id); }
      mood(t, 'shocked', now);
      break;
    }
    case 'jam':
      if (!t) return false;
      t.jamUntil = now + 30_000;
      toast(h, t.id, 'Your comms are full of static. No deals or messages for a while, and your routes went quiet.');
      break;
    case 'mail': {
      if (!t) return false;
      const n = Math.min(6, Math.floor(t.influence));
      t.influence -= n;
      p.influence += n;
      toast(h, t.id, `Your shipments went somewhere else. (−${n})`);
      break;
    }
    case 'rumor': {
      if (!t) return false;
      t.support -= 2;
      for (const id of [npc, 'bread', 'sock', 'bub'] as NpcId[]) { const r = h.secret[t.id].rap; r[id] = Math.max(-3, (r[id] ?? 0) - 2); }
      touch(h, t.id);
      toast(h, t.id, 'People have started looking at you differently. Somebody has been talking.');
      mood(t, 'worried', now);
      break;
    }
    case 'loophole': h.secret[p.id].loophole = true; break;
    case 'interfere': {
      const pr = t && g.projects.find((x) => x.owner === t.id && x.state === 'running');
      if (!pr || !t) { fill.fail = `(${t?.name ?? 'They'} ${t ? 'has' : 'have'} nothing running at the lab.)`; h.secret[p.id].schemes++; touch(h, p.id); return false; }
      pr.state = 'failed'; pr.left = Math.max(1000, pr.done - now);
      toast(h, t.id, 'Your research project just failed. Somebody changed the numbers.');
      mood(t, 'angry', now);
      break;
    }
    case 'steal': {
      const pr = t && [...g.projects].reverse().find((x) => x.owner === t.id && x.state !== 'failed');
      if (!pr || !t) { fill.fail = `(${t?.name ?? 'They'} has no research worth copying yet.)`; h.secret[p.id].schemes++; touch(h, p.id); return false; }
      h.copies.push({ project: pr.id, by: p.id });
      if (pr.state === 'done') { p.influence += reward(h, p, 6, 'technology'); }
      break;
    }
    default: break;
  }
  record(h, now, p, kind, t?.id ?? null, npc);
  h.dirty = true;
  return true;
}


function special(h: Host, p: PlayerState, e: Effect, npcId: NpcId, t: PlayerState | null, now: number, fill: Record<string, string>) {
  const g = h.pub;
  const s = h.secret[p.id];
  switch (e.special) {
    case 'box_agenda': {
      const pick = g.players.filter((o) => o.id !== p.id && !s.known[o.id]);
      if (!pick.length) { p.influence += optCost({ id: '', label: '', reply: [], effect: e }, p.char); fill.agenda = "Nothing left to sell you. Here's your money back."; break; }
      const v = pick[Math.floor(h.rand() * pick.length)];
      s.known[v.id] = objectiveText(h, v.id);
      fill.agenda = `${v.name}'s private orders: "${s.known[v.id]}"`;
      break;
    }
    case 'box_who': {
      const rec = [...h.records].reverse().find((r) => r.target === p.id && r.actor !== p.id);
      if (!rec) { fill.who = 'Nobody. Yet. That\'s worth knowing too.'; break; }
      fill.who = rec.disguised ? `Someone in a plain grey coat. ${schemeVerb(rec.kind)}.` : `${nameOf(h, rec.actor)}. ${schemeVerb(rec.kind)}. You didn't hear it from a box.`;
      giveEvidence(h, p.id, rec, 'Box sold it to you');
      break;
    }
    case 'box_parcel': if (!p.items.includes('parcel')) p.items.push('parcel'); break;
    case 'miso_parcel': p.items = p.items.filter((i) => i !== 'parcel'); break;
    case 'archive_open': g.doors.archive = now + 10_000; fx(h, now, 'door', p.id); break;
    case 'box_away': g.doors.archive = now + 15_000; fx(h, now, 'box_away', p.id); break;
    case 'mochi_listen': {
      if (!t) break;
      s.known[t.id] = objectiveText(h, t.id);
      const ts = h.secret[t.id];
      const last = [...ts.intel].pop();
      fill.listen = `(Through the static: ${t.name} talking about "${s.known[t.id]}"${last && INTEL[last as keyof typeof INTEL] ? `, and about ${INTEL[last as keyof typeof INTEL].title.toLowerCase()}` : ''}.)`;
      break;
    }
    case 'mochi_bury': g.flags.push(`mochi_buried${g.chapter}`); break;
    case 'pebble_bury': g.flags.push(`pebble_buried${g.chapter}`); break;
    case 'tank_frame': {
      const mine = [...h.log].reverse().find((l) => l.actor === p.id && l.rec);
      const lead = g.players.filter((o) => o.id !== p.id).sort((a, b) => b.influence - a.influence)[0];
      if (mine && lead && s.schemes > 0) {
        s.schemes--;
        mine.shown = lead.id;
        record(h, now, p, 'frame', lead.id, null);
        fill.framed = `(The log now says ${lead.name}.)`;
      } else fill.framed = s.schemes > 0 ? '(There was nothing of yours in the log to change.)' : '(You\'ve no schemes left to risk on this.)';
      break;
    }
    case 'tank_patrol':
      p.used.push(`tank:patrol:${g.chapter}`);
      for (const sid of SECTORS) if (g.sectors[sid.id].owner === p.id) g.sectors[sid.id].fortifiedUntil = Math.max(g.sectors[sid.id].fortifiedUntil, now + 25_000);
      fx(h, now, 'patrol', p.id);
      break;
    case 'tank_report': {
      if (!t) break;
      const rec = [...h.records].reverse().find((r) => r.actor === t.id && !r.disguised && CAMERA_ROOMS.has(r.room));
      if (rec) { giveEvidence(h, p.id, rec, 'Tank found it on camera'); fill.report = `Let me look… Yes. ${t.name}, ${schemeVerb(rec.kind).toLowerCase()}. It's on the tape.`; }
      else fill.report = `I've nothing on ${t.name}. I'll keep an eye out. Both eyes. Well, the periscope.`;
      toast(h, t.id, 'Tank has started following you around. Slowly.');
      addRap(h, t, 'tank', -1);
      break;
    }
    case 'zip_jacket':
      p.disguiseUntil = Math.max(p.disguiseUntil, now + 20_000);
      h.zipHelped.push(p.id);
      break;
    case 'zip_forge': {
      if (s.schemes <= 0) { p.influence += optCost({ id: '', label: '', reply: [], effect: e }, p.char); toast(h, p.id, "You're out of schemes this chapter. Zip gives your money back."); break; }
      s.schemes--;
      p.items.push('pass');
      h.zipHelped.push(p.id);
      record(h, now, p, 'forge', null, 'zip');
      break;
    }
    case 'zip_who': {
      const others = [...new Set(h.zipHelped.filter((x) => x !== p.id))];
      fill.zip = others.length ? `(The jacket counts on its sleeves.) ${others.map((x) => nameOf(h, x)).join(', ')}. Busy day.` : 'Just you. So far.';
      for (const o of others) { const rec = [...h.records].reverse().find((r) => r.actor === o && r.kind === 'forge'); if (rec) giveEvidence(h, p.id, rec, 'Zip told you', o); }
      break;
    }
    case 'gum_fund':
      p.influence += 12;
      s.gumPromise = g.chapter;
      break;
    case 'grub_backing': s.grubBacking = true; p.influence += reward(h, p, 4, 'military'); break;
    case 'tub_card': case 'keycard': p.keycard = true; break;
    case 'mop_forget': h.mem.mop = []; break;
    case 'tub_scrub': {
      let n = 0;
      for (const l of h.log) if (l.actor === p.id && l.shown) { l.shown = null; n++; }
      for (const k of Object.keys(h.mem) as NpcId[]) h.mem[k] = h.mem[k]!.filter((id) => h.records.find((r) => r.id === id)?.actor !== p.id);
      toast(h, p.id, n ? 'The camera log is a little blurrier. So is everyone\'s memory.' : 'Nothing to clean. You wipe the cloth on your sleeve anyway.');
      break;
    }
    case 'whale_gift': {
      if (!t) break;
      const n = Math.min(5, Math.floor(p.influence));
      if (n <= 0) break;
      p.influence -= n; t.influence += n;
      toast(h, t.id, `Whale drifts past. There's a parcel for you from ${p.name}: ${n} Influence.`);
      break;
    }
    case 'moth_hint': {
      const rec = [...h.records].reverse().find((r) => r.actor !== p.id && r.chapter === g.chapter);
      const roomName = (r: string) => r.replace('_', ' ').replace('corridor a', 'upper corridor').replace('corridor b', 'lower corridor');
      fill.moth = rec ? `Someone was busy near the ${roomName(rec.room)}. ${rec.disguised ? 'They didn\'t want to be seen.' : `Their light was the colour of ${CHARACTERS[playerOf(h, rec.actor)!.char].color === '#9a7ce0' ? 'a bruise' : 'something warm'}.`}` : 'The lamps are all where they should be. For now.';
      break;
    }
    case 'project_start': {
      if (g.projects.filter((x) => x.owner === p.id && x.start >= g.phaseStart).length >= 2) { p.influence += optCost({ id: '', label: '', reply: [], effect: e }, p.char); fill.project = 'LAB ALLOCATION FULL. TWO PROJECTS PER PERSON PER DECADE.'; break; }
      if (g.projects.some((x) => x.owner === p.id && x.state === 'running')) { p.influence += optCost({ id: '', label: '', reply: [], effect: e }, p.char); fill.project = 'You already have a project running.'; break; }
      const dur = hasAbility(p, 'invent') ? PROJECT_MS_MIMI : PROJECT_MS;
      g.projects.push({ id: ++h.seq, owner: p.id, start: now, done: now + dur, state: 'running', left: 0 });
      fill.project = `PROJECT STARTED. ESTIMATED: ${Math.round(dur / 1000)}s. (Come back for the results. Or don't: they'll find you.)`;
      fx(h, now, 'project', p.id);
      break;
    }
    case 'project_restore': {
      const pr = g.projects.find((x) => x.state === 'failed');
      if (!pr) { fill.restore = 'NOTHING TO RESTORE.'; break; }
      pr.state = 'running'; pr.done = now + Math.min(pr.left, 4000);
      p.built++;
      fill.restore = `RESTORED: ${nameOf(h, pr.owner)}'s project. It's running again.`;
      if (pr.owner !== p.id) toast(h, pr.owner, `${p.name} restored your failed project.`);
      fx(h, now, 'repair', p.id);
      break;
    }
    default: break;
  }
}

function finishProject(h: Host, id: number, now: number) {
  const g = h.pub;
  const pr = g.projects.find((x) => x.id === id);
  if (!pr) return;
  pr.state = 'done';
  const p = playerOf(h, pr.owner);
  if (!p) return;
  p.influence += reward(h, p, 6, 'technology');
  p.built++;
  const copies = h.copies.filter((c) => c.project === id);
  if (!copies.length) h.secret[p.id].projectsClean++;
  for (const c of copies) { const q = playerOf(h, c.by); if (q) q.influence += reward(h, q, 6, 'technology'); }
  toast(h, p.id, 'Your research project finished. (+Influence)');
  feed(h, now, `${p.name}'s research came through.`, 'good');
  fx(h, now, 'project_done', p.id);
}

function askNpc(h: Host, p: PlayerState, npc: NpcId): string {
  const rap = rapOf(h, p.id, npc);
  if (rap < 0 && !hasAbility(p, 'intimidate')) return "(They look at you for a moment.) I haven't seen anything. Not for you.";
  if (rap < 0) addRap(h, p, npc, -1);
  const ids = h.mem[npc] ?? [];
  const rec = [...ids].reverse().map((id) => h.records.find((r) => r.id === id)).find((r) => r && r.actor !== p.id);
  if (!rec) return npc === 'mop' ? '(Squeak. Nothing but floors today.)' : "Nothing. It's been quiet. Suspiciously quiet. No, just quiet.";
  giveEvidence(h, p.id, rec, `${NPC[npc].name} saw it`);
  const who = rec.disguised ? 'Someone in a plain grey coat' : nameOf(h, rec.actor);
  if (npc === 'mop') return `(Mop squeaks out a shape: ${who}. ${schemeVerb(rec.kind)}.)`;
  const against = rec.target ? ` It was about ${rec.target === p.id ? 'you' : nameOf(h, rec.target)}.` : '';
  return `${who}. ${schemeVerb(rec.kind)}.${against} I didn't say anything.`;
}

function useObj(h: Host, p: PlayerState, objId: string, req: number, now: number): boolean {
  const g = h.pub;
  const reply = (lines: string[]) => send(h, p.id, { t: 'reply', req, lines });
  if (!OBJ[objId] || !nearObj(h, p.id, objId)) { reply(['(Too far away.)']); return false; }
  const fmt = (at: number) => { const s = Math.max(0, Math.floor((at - g.phaseStart) / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  switch (objId) {
    case 'cameras': {
      const rows = h.log.filter((l) => l.at >= g.phaseStart).slice(-6).reverse().map((l) => {
        const who = l.shown ? nameOf(h, l.shown) : '???';
        if (l.rec) { const rec = h.records.find((r) => r.id === l.rec); if (rec && l.shown) giveEvidence(h, p.id, rec, 'camera log', l.shown); }
        return `${fmt(l.at)}  ${l.room.replace('_', ' ')}: ${l.act === 'take' ? 'console taken' : schemeVerb(l.act).toLowerCase()} — ${who}`;
      });
      const extra = hasAbility(p, 'hack') ? h.log.filter((l) => !l.shown && l.rec && l.at >= g.phaseStart).map((l) => {
        const rec = h.records.find((r) => r.id === l.rec)!;
        if (rec.disguised) giveEvidence(h, p.id, rec, 'unmasked the camera log', rec.actor);
        return `UNMASKED: ??? = ${nameOf(h, rec.actor)}`;
      }) : [];
      reply(rows.length ? ['CAMERA LOG', ...rows, ...extra] : ['CAMERA LOG', 'Nothing unusual. Yet.']);
      return false;
    }
    case 'telescope': {
      const w = g.world;
      reply(g.chapter === 0 ? ['Luma, through the telescope: a small grey moon with a bright scar of ice.', 'And a very large tank parked right on top of it.']
        : dominant(w) === 'military' ? ['Patrol boats circle Luma in a slow ring. A queue of tankers waits outside it.']
          : dominant(w) === 'corporate' ? ['Luma has an advert on it now. You can read it from here.']
            : dominant(w) === 'divided' ? ['Fences on Luma. Four colours of floodlight.'] : ['Lights on Luma. A station, and a greenhouse with something green in it.']);
      return false;
    }
    case 'archive_terminal':
      learn(h, p.id, g.chapter === 0 ? 'clause' : g.chapter === 1 ? 'cut' : 'original');
      reply(['ARCHIVE', g.chapter === 0 ? 'Protected-moon agreement, Article 4: building is allowed "to protect" the moon.' : g.chapter === 1 ? 'Maintenance: pump coupling removed by hand. Signed "maintenance".' : 'Original agreement, Article 1: "No party shall control access to Luma."']);
      return false;
    case 'table': reply(['The question on the table:', CHAPTERS[g.chapter].question]); return false;
    case 'reactor': reply(["It's warm, and it hums in a key that makes your teeth itch. Someone has taped a drawing of a sun to it."]); return false;
    case 'vending': reply(['Every button says SOLD OUT except one, which says PROBABLY.']); return false;
    case 'relaycore': reply(g.pumpDown ? ['The pump coupling has been pulled clean out. Hold E to fix it.'] : ['The relay hums. Every water order in the system passes through here.']); return false;
    case 'workbench': reply(hasAbility(p, 'invent') ? ['Parts everywhere. You could build a booster here.'] : ['Half-built gadgets and a sticky note: "DO NOT TOUCH — M."']); return false;
  }
  void now;
  reply(['(Nothing happens.)']);
  return false;
}

// ---------------------------------------------------------------------------
// Team-ups
// ---------------------------------------------------------------------------

function fireCombo(h: Host, p: PlayerState, q: PlayerState, pShare: number, now: number): boolean {
  const g = h.pub;
  if (g.phase !== 'explore') return false;
  const al = openCombo(h, p.id, q.id);
  if (!al || !al.combo) return false;
  const def = COMBOS[al.combo];
  al.used = true;
  al.split = al.a === p.id ? pShare : 100 - pShare;
  al.pot = Math.round(def.pot * (p.char === 'juno' || q.char === 'juno' ? 1.25 : 1));
  const both = [p, q];
  both.forEach((x) => { h.secret[x.id].combos++; touch(h, x.id); mood(x, 'happy', now); });
  switch (al.combo) {
    case 'war_machine':
      for (const s of SECTORS) { const st = g.sectors[s.id]; if (st.owner === p.id || st.owner === q.id) st.fortifiedUntil = now + 60_000; }
      both.forEach((x) => (h.secret[x.id].guards++));
      pushAxis(h, { military: 1 });
      break;
    case 'peacekeepers':
      addTension(h, now, -20);
      both.forEach((x) => { x.support += 2; h.secret[x.id].guards++; });
      break;
    case 'inside_job': {
      const rival = g.players.filter((x) => x.id !== p.id && x.id !== q.id).sort((a, b) => b.influence - a.influence)[0];
      const held = rival ? SECTORS.filter((s) => g.sectors[s.id].owner === rival.id) : [];
      if (rival && held.length) {
        const s = held[0];
        g.sectors[s.id].owner = null;
        toast(h, rival.id, `You've lost your grip on the ${s.name}. Nobody seems to know how.`);
        feed(h, now, `The ${s.name} has gone quiet. Nobody holds it now.`, 'bad');
        const rec = record(h, now, p, 'sabotage', rival.id, null);
        h.records.push({ ...rec, id: ++h.seq, actor: q.id });
        h.secret[q.id].schemesDone++;
      }
      both.forEach((x) => toast(h, x.id, rival ? (held.length ? `Inside Job: ${rival.name} lost the ${held[0].name}.` : `Inside Job: ${rival.name} holds nothing to take. Yet.`) : 'Inside Job: there was nobody to undermine.'));
      break;
    }
    case 'innovation_pact':
      g.players.forEach((x) => (x.influence += 5));
      both.forEach((x) => (x.built++));
      addTension(h, now, -8);
      pushAxis(h, { shared: 1 });
      break;
    case 'ghost_network':
      for (const x of both) {
        h.secret[x.id].known = Object.fromEntries(g.players.filter((o) => o.id !== x.id).map((o) => [o.id, objectiveText(h, o.id)]));
        x.disguiseUntil = now + 30_000;
        touch(h, x.id);
      }
      break;
    case 'double_deal':
      addTension(h, now, -12);
      both.forEach((x) => (h.secret[x.id].doubleVote = true));
      break;
  }
  fx(h, now, `combo:${al.combo}`, p.id, q.id);
  if (!def.secret) feed(h, now, `${p.name} and ${q.name}: ${def.name}.`, 'ally');
  const share = (x: PlayerState) => Math.round(al.pot * (x.id === al.a ? al.split : 100 - al.split) / 100);
  both.forEach((x) => toast(h, x.id, `${def.name}! Your share, ${share(x)}, is paid at the next council. If nobody keeps it all.`));
  h.dirty = true;
  return true;
}

function settleDeals(h: Host, news: string[]) {
  for (const al of h.pub.alliances) {
    if (!al.used || al.settled) continue;
    al.settled = true;
    const a = playerOf(h, al.a)!, b = playerOf(h, al.b)!;
    const sa = Math.round(al.pot * al.split / 100);
    a.influence += sa; b.influence += al.pot - sa;
  }
  for (const b of h.betrayals.filter((x) => !x.told)) {
    b.told = true;
    if (b.what.startsWith('kept')) { news.push(`${nameOf(h, b.by)} ${b.what} from the deal with ${nameOf(h, b.against)}.`); const v = playerOf(h, b.against); if (v) v.mood = 'angry'; }
  }
}

// ---------------------------------------------------------------------------
// Council
// ---------------------------------------------------------------------------

function statement(h: Host, p: PlayerState, kind: StatementKind, opt: string | undefined, target: string | undefined, now: number): boolean {
  const g = h.pub;
  const m = g.meeting;
  if (g.phase !== 'council' || !m || !ballotOpen(h, p)) return false;
  const mine = m.statements.filter((s) => s.by === p.id);
  if (mine.length >= 4) return false;
  const s = h.secret[p.id];
  switch (kind) {
    case 'propose': {
      const o = CHAPTERS[g.chapter].ballot.find((b) => b.id === opt);
      if (!o || mine.some((x) => x.kind === 'propose') || !ballotVisible(o, p.char, s.intel)) return false;
      s.proposed = o.id;
      m.statements.push({ by: p.id, kind, opt: o.id, at: now });
      break;
    }
    case 'support': case 'oppose': {
      const t = playerOf(h, target);
      if (!t || t.id === p.id || mine.some((x) => (x.kind === 'support' || x.kind === 'oppose') && x.target === t.id)) return false;
      m.statements.push({ by: p.id, kind, target: t.id, opt: m.statements.find((x) => x.by === t.id && x.kind === 'propose')?.opt, at: now });
      break;
    }
    case 'accuse': {
      const t = playerOf(h, target);
      if (!t || t.id === p.id || mine.some((x) => x.kind === 'accuse')) return false;
      const ev = s.evidence.some((e) => e.actor === t.id);
      s.vote = s.vote ? { ...s.vote, accuse: t.id } : null;
      s.accuse = t.id;
      h.secret[t.id].everAccused = true;
      m.statements.push({ by: p.id, kind, target: t.id, evidence: ev, at: now });
      mood(t, 'worried', now);
      mood(p, 'angry', now);
      break;
    }
    case 'defend': {
      if (!m.statements.some((x) => x.kind === 'accuse' && x.target === p.id) || mine.some((x) => x.kind === 'defend')) return false;
      m.statements.push({ by: p.id, kind, at: now });
      break;
    }
    case 'pass': m.statements.push({ by: p.id, kind, at: now }); break;
  }
  fx(h, now, 'speak', p.id);
  touch(h, p.id);
  return true;
}

function resolveCouncil(h: Host, now: number) {
  const g = h.pub;
  const ch = CHAPTERS[g.chapter];
  const m = g.meeting;
  const tally: Record<string, number> = {};
  const accusations: Record<string, string[]> = {};
  const news: string[] = [];
  for (const p of g.players) {
    const s = h.secret[p.id];
    const v = s.vote;
    const acc = v?.accuse ?? s.accuse;
    if (acc) (accusations[acc] ??= []).push(p.id);
    s.accuse = null;
    if (!v) continue;
    const opt = ch.ballot.find((o) => o.id === v.opt);
    let w = s.doubleVote ? 2 : 1;
    if (s.grubBacking && opt?.axis.military) w += 1;
    tally[v.opt] = (tally[v.opt] ?? 0) + w;
  }
  const ranked = Object.entries(tally).sort((a, b) => b[1] - a[1]);
  const winnerId = ranked.length && (ranked.length === 1 || ranked[0][1] > ranked[1][1]) ? ranked[0][0] : null;
  const win = winnerId ? ch.ballot.find((o) => o.id === winnerId)! : null;
  let outcome: string[];
  let react: [string, string];
  if (win) {
    addTension(h, now, win.tension);
    pushAxis(h, win.axis);
    const voted = (p: PlayerState) => h.secret[p.id].vote?.opt === win.id;
    if (win.sectorBonus) { const o = playerOf(h, g.sectors[win.sectorBonus[0]].owner); if (o) o.influence += win.sectorBonus[1]; }
    if (win.voterBonus) g.players.forEach((p) => { if (voted(p) || h.secret[p.id].loophole) p.influence += win.voterBonus!; });
    if (win.allBonus) g.players.forEach((p) => (p.influence += win.allBonus!));
    if (win.allCost) g.players.forEach((p) => (p.influence = Math.max(0, p.influence - win.allCost!)));
    if (win.charBonus) g.players.forEach((p) => { if (p.char === win.charBonus![0]) p.influence += win.charBonus![1]; });
    for (const f of win.flags ?? []) if (!g.flags.includes(f)) g.flags.push(f);
    g.players.forEach((p) => {
      const s = h.secret[p.id];
      if (voted(p)) { s.votedWinner++; mood(p, 'happy', now); } else mood(p, 'worried', now);
      if (s.proposed === win.id) s.proposedWins++;
      // Gum remembers who promised what.
      if (s.gumPromise === g.chapter && !win.axis.corporate && !(s.vote && ch.ballot.find((o) => o.id === s.vote!.opt)?.axis.corporate)) {
        p.influence = Math.max(0, p.influence - 6);
        addRap(h, p, 'gum', -3);
        h.betrayals.push({ by: p.id, against: 'gum', what: "took Gum's money and voted the other way" });
        h.secret[p.id].betrayals++;
        toast(h, p.id, 'Gum takes back half the funding. "We had an understanding."');
      }
    });
    outcome = win.outcome;
    react = win.react;
  } else {
    addTension(h, now, ch.deadlock.tension);
    pushAxis(h, ch.deadlock.axis);
    outcome = ch.deadlock.outcome;
    react = ch.deadlock.react;
    g.players.forEach((p) => mood(p, 'worried', now));
  }
  g.players.forEach((p) => { const s = h.secret[p.id]; if (s.loophole) { p.influence += 6; } });
  // Vera's faction goal is checked at every council.
  for (const p of g.players) if (g.sectors.grid.owner === p.id || g.sectors.lanes.owner === p.id) h.secret[p.id].securityCouncils++;

  // Accusations
  let accused: { id: string; guilty: boolean; proven: boolean } | null = null;
  const top = Object.entries(accusations).sort((a, b) => b[1].length - a[1].length)[0];
  if (top) {
    const t = playerOf(h, top[0])!;
    const accusers = top[1];
    const voters = g.players.filter((p) => h.secret[p.id].vote).length;
    const recs = h.records.filter((r) => r.actor === t.id && !r.punished && r.kind !== 'gum');
    const guilty = recs.length > 0;
    const proven = accusers.some((a) => h.secret[a].evidence.some((e) => e.actor === t.id));
    const weight = accusers.length * (win?.id === 'inquiry' ? 2 : 1);
    const defended = m?.statements.some((x) => x.by === t.id && x.kind === 'defend');
    const slippery = defended && hasAbility(t, 'manipulate') && !proven;
    accused = { id: t.id, guilty, proven };
    if (guilty && (proven || weight >= Math.max(2, Math.ceil(voters / 2))) && !slippery) {
      t.exposed = true;
      t.influence = Math.round(t.influence * 0.75);
      t.support -= 2;
      recs.forEach((r) => (r.punished = true));
      mood(t, 'shocked', now);
      if (hasAbility(t, 'manipulate')) for (const k of Object.keys(h.secret[t.id].rap) as NpcId[]) h.secret[t.id].rap[k] = (h.secret[t.id].rap[k] ?? 0) - 1;
      accusers.forEach((a) => { const q = playerOf(h, a)!; q.support += 1; mood(q, 'smug', now); });
      news.push(`${t.name} was exposed${proven ? ', with evidence' : ''}. ${schemeVerb(recs[recs.length - 1].kind)}.`);
      feed(h, now, `${t.name} was exposed at the council.`, 'bad');
      fx(h, now, 'expose', t.id);
      touch(h, t.id);
    } else if (!guilty) {
      accusers.forEach((a) => { const q = playerOf(h, a)!; q.influence = Math.max(0, q.influence - 4); q.support -= 1; mood(q, 'worried', now); });
      t.support += 1;
      news.push(`The accusation against ${t.name} didn't hold up.`);
    } else {
      accused.guilty = false;
      news.push(slippery ? `${t.name} talked their way out of it.`.replace('their', CHARACTERS[t.char].their) : `Nobody could prove anything against ${t.name}.`);
    }
  }
  // Schemes nobody caught quietly pay off (better for those good at scandal).
  for (const r of h.records) {
    if (r.chapter !== g.chapter || r.punished || r.caught || !r.target || r.kind === 'renege' || r.kind === 'gum') continue;
    const q = playerOf(h, r.actor);
    if (q) q.influence += Math.round(4 * LEVEL_MULT[level(q.char, 'scandal')]);
  }
  settleDeals(h, news);
  g.council.push({ chapter: g.chapter, winner: winnerId, tally, outcome, react, accused, news });
  g.players.forEach((p) => { h.secret[p.id].doubleVote = false; touch(h, p.id); });
  if (g.chapter < CHAPTERS.length - 1) g.vignettes = jumpVignettes(g.chapter + 1, g.world, g.flags);
  fx(h, now, 'verdict', winnerId ?? 'deadlock');
  h.dirty = true;
}

// ---------------------------------------------------------------------------
// The end
// ---------------------------------------------------------------------------

export function factionMet(h: Host, id: string): boolean {
  const g = h.pub, p = playerOf(h, id)!, s = h.secret[id];
  switch (p.char) {
    case 'vera': return s.securityCouncils >= 2;
    case 'mimi': return p.built >= 3;
    case 'juno': return alliesOf(h, id).length > 0 && g.tension < 60 && !g.breached;
    case 'nix': return s.intel.size + s.evidence.filter((e) => e.actor).length >= 4;
  }
}

export function objectiveMet(h: Host, id: string): boolean {
  const g = h.pub, s = h.secret[id], p = playerOf(h, id)!;
  const holds = (sid: SectorId) => g.sectors[sid].owner === id;
  switch (s.objective) {
    case 'zones2': return holds('grid') && holds('lanes');
    case 'protect': {
      if (!s.rival || s.takenFrom.has(s.rival)) return false;
      const last = [...g.players].sort((a, b) => a.influence - b.influence)[0];
      return last?.id !== s.rival;
    }
    case 'guard2': return s.guards >= 2;
    case 'exclusive': return holds('mines') && s.projectsClean >= 1;
    case 'codev': return s.combos >= 1;
    case 'depend': return holds('relay') && holds('shipyards');
    case 'loyal3': return Object.values(s.rap).filter((r) => (r ?? 0) >= 2).length >= 3;
    case 'alliance2': return alliesOf(h, id).length >= 2;
    case 'convince': return s.proposedWins >= 2;
    case 'expose': return Object.keys(s.known).length > 0 && g.council.some((c) => c.accused && c.news.some((n) => n.includes('was exposed')));
    case 'hidden_hold': return [...s.hiddenSectors].some(holds);
    case 'swing': return s.votedWinner >= g.council.length && g.council.length > 0 && !s.everAccused;
    case 'calm': return g.tension < 40 && !g.breached;
    case 'saboteur': return s.schemesDone >= 3 && !p.exposed && !h.records.some((r) => r.actor === id && r.punished);
    case 'betray': return s.betrayals >= 1;
  }
}

function finish(h: Host, now: number) {
  const g = h.pub;
  settleDeals(h, []);
  const fac = Object.fromEntries(g.players.map((p) => [p.id, factionMet(h, p.id)]));
  const obj = Object.fromEntries(g.players.map((p) => [p.id, objectiveMet(h, p.id)]));
  const scored = g.players.map((p) => {
    const influence = Math.max(0, Math.round(p.influence));
    const friends = Object.values(h.secret[p.id].rap).filter((r) => (r ?? 0) >= 2).length;
    const total = influence + p.support * SUPPORT_VALUE + friends * FRIEND_VALUE + (fac[p.id] ? FACTION_BONUS : 0) + (obj[p.id] ? OBJECTIVE_BONUS : 0);
    return { id: p.id, total: Math.max(0, total), influence, support: p.support, friends, faction: fac[p.id], objective: objectiveText(h, p.id), objectiveMet: obj[p.id], rank: 0 };
  }).sort((a, b) => b.total - a.total);
  scored.forEach((s, i) => (s.rank = i + 1));
  const end = pickEnding(g.world, g.tension, g.breached);
  const data: EndingData = {
    ...end,
    scores: scored,
    winner: scored[0]?.id ?? '',
    schemes: h.records.filter((r) => r.kind !== 'gum').map((r) => ({ actor: r.actor, kind: r.kind, target: r.target, caught: r.caught || r.punished })),
    betrayals: h.betrayals.map(({ by, against, what }) => ({ by, against, what })),
    teams: g.alliances.map((a) => ({ a: a.a, b: a.b, combo: a.combo && a.used ? COMBOS[a.combo].name : null })),
    moments: g.players.map((p) => ({ id: p.id, line: momentFor(h, p, scored.find((s) => s.id === p.id)!.rank) })),
    legacies: g.players.map((p) => ({ id: p.id, line: legacyFor(h, p) })),
    world: { ...g.world },
  };
  g.ending = data;
  g.players.forEach((p) => mood(p, p.id === data.winner ? 'happy' : 'neutral', now));
  h.dirty = true;
}

/** A small personal moment as everyone leaves the ship. From what they did. */
function momentFor(h: Host, p: PlayerState, rank: number): string {
  const s = h.secret[p.id];
  const friends = (Object.entries(s.rap) as [NpcId, number][]).filter(([, r]) => r >= 2).map(([n]) => NPC[n].name);
  const n = p.name;
  switch (p.char) {
    case 'vera':
      if (s.guards >= 2) return `${n} waits by the airlock until everyone she covered is through. Then she goes.`;
      if (s.takenFrom.size >= 2) return `${n} walks out alone. Her arm hums. Nobody asks her to slow down.`;
      return rank === 1 ? `${n} lets Bean carry her bag. Bean is very proud.` : `${n} shakes Tank's flipper. Firmly. He reverses into a wall.`;
    case 'mimi':
      if (p.built >= 4) return `${n}'s robotic hands are still fixing things on the way out. One waves goodbye to the pump.`;
      if (p.exposed) return `${n} pushes his goggles up and doesn't look at anyone.`;
      return friends.length ? `${n} leaves ${friends[0]} a small machine that does one thing well.` : `${n} leaves the workbench tidier than he found it. Almost.`;
    case 'juno':
      if (friends.length >= 3) return `${n} hugs ${friends.slice(0, 2).join(' and ')}. Her robots hug ${friends[2]}.`;
      if (h.betrayals.some((b) => b.against === p.id)) return `${n}'s three robots go quiet as she passes the people who let her down.`;
      return `${n} takes a photo of the empty council table. One of her robots is in it.`;
    case 'nix':
      if (p.exposed) return `${n} leaves without his masks. Mop watches him go.`;
      if (s.schemesDone >= 3) return `${n} leaves last. His shadow lingers a moment longer than he does.`;
      return `${n} returns Zip's jacket. It's warm. Neither of them mentions it.`;
  }
}

/** One line of history about each player, from what they actually did. */
function legacyFor(h: Host, p: PlayerState): string {
  const g = h.pub, s = h.secret[p.id];
  const pr = CHARACTERS[p.char];
  const held = SECTORS.filter((x) => g.sectors[x.id].owner === p.id).map((x) => x.name);
  const friends = Object.values(s.rap).filter((r) => (r ?? 0) >= 2).length;
  const exposedAt = g.council.findIndex((c) => c.accused?.id === p.id && c.news.some((x) => x.includes('exposed')));
  const cand: [number, string][] = [];
  if (exposedAt >= 0) cand.push([9, `Exposed at the ${YEARS[exposedAt]} council. History remembers that part first.`]);
  if (s.betrayals >= 1) cand.push([7, `Made deals, and broke ${s.betrayals > 1 ? 'several' : 'one'}. The archive keeps both copies.`]);
  if (s.schemesDone >= 3 && exposedAt < 0) cand.push([8, `Nobody ever proved anything. The records have gaps exactly ${pr.their} shape.`]);
  const partners = g.alliances.filter((a) => a.used && (a.a === p.id || a.b === p.id)).map((a) => nameOf(h, a.a === p.id ? a.b : a.a));
  if (partners.length) cand.push([5 + partners.length, `Built something with ${partners.join(' and ')} that outlasted the alliance.`]);
  if (p.built >= 3) cand.push([6, `${pr.they[0].toUpperCase() + pr.they.slice(1)} fixed or built ${p.built} things. Some are still running.`]);
  if (friends >= 3) cand.push([6, `Half the crew of the Elysium named a child, a ship or a soup after ${pr.them}.`]);
  if (s.proposedWins >= 2) cand.push([7, `Proposed ${s.proposedWins} of the council's decisions. They're taught in schools, mostly correctly.`]);
  if (s.guards >= 2) cand.push([5, `Stood in front of other people ${s.guards} times. ${pr.they[0].toUpperCase() + pr.they.slice(1)} never mentioned it.`]);
  if (held.length >= 2) cand.push([4, `Held the ${held.join(' and ')}. For a while, nothing moved without ${pr.their} say.`]);
  if (!cand.length) cand.push([1, `Sat at the table for twenty years and voted when it mattered.`]);
  return cand.sort((a, b) => b[0] - a[0])[0][1];
}

// ---------------------------------------------------------------------------
// Views
// ---------------------------------------------------------------------------

/** Public snapshot to broadcast. */
export function publicView(h: Host): GameState { return h.pub; }

/** One player's private slice. */
export function privateView(h: Host, id: string): PrivateView {
  const s = h.secret[id];
  return {
    objective: objectiveText(h, id), objectiveId: s.objective, schemes: s.schemes, rap: { ...s.rap },
    intel: [...s.intel].map((i) => ({ id: i, ...(INTEL as Record<string, { title: string; text: string }>)[i] })).filter((x) => x.title),
    evidence: s.evidence.map((e) => ({ ...e })), known: { ...s.known }, vote: s.vote,
  };
}

/** Queue private views that changed. Call before flushing h.out. */
export function syncPrivate(h: Host) {
  for (const p of h.pub.players) {
    const s = h.secret[p.id];
    if (s.ver !== s.sent) { s.sent = s.ver; send(h, p.id, { t: 'secret', s: privateView(h, p.id) }); }
  }
}

