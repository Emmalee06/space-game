import { ABILITIES, CHARACTERS, COMBOS, LEVEL_MULT, comboFor, type AbilityId, type CharId } from '../content/characters';
import { NPC, npcPos, type NpcId, type NpcOpt } from '../content/npcs';
import { AGENDAS, AGENDA_BONUS, CHAPTERS, INTEL, TIMING, pickEnding, type AgendaId, type BallotOption, type IntelId } from '../content/scenario';
import { DOORS, OBJ, SECTOR, SECTORS, TILE, consoleFor, dist, nearObject, type SectorId } from '../world/map';
import type { Action, FeedKind, GameState, PlayerState, Pos, PrivMsg } from './types';

/**
 * The rules. Runs only on the host. Pure apart from the injected clock and
 * random source, so the whole game can be simulated in tests.
 *
 * Hidden information (agendas, intel, ballots, the true actors behind secret
 * acts) lives in `Secret` and never goes into the public GameState.
 */

export interface Secret {
  agenda: AgendaId;
  rival: string | null;
  intel: Set<string>;
  vote: { opt: string; accuse: string | null } | null;
  doubleVote: boolean;
  secretActs: number;
  takeovers: number;
  withMajority: number;
  ghostUntil: number;
  boxHidden: boolean;
  boughtFrom: Set<string>;
}

interface LogEntry { at: number; sector: SectorId | 'relaycore'; act: string; actor: string; shown: string }
interface Witness { at: number; actor: string; disguised: boolean; sector: string }
interface Proposal { from: string; to: string; at: number }

export interface Host {
  pub: GameState;
  secret: Record<string, Secret>;
  log: LogEntry[];
  mop: Witness[];
  proposals: Proposal[];
  relayCulprit: string | null;
  pos: Record<string, Pos>;
  out: { to: string; msg: PrivMsg }[];
  dirty: boolean;
  rand: () => number;
  feedId: number;
  lastYield: number;
}

export interface Seat { id: string; name: string; char: CharId; alt: boolean }

const MAX_TENSION = 100;
const CLAIM_RANGE = 40; // host-side slack for proximity checks (network latency)

// ---------------------------------------------------------------------------

export function createGame(seats: Seat[], now: number, rand: () => number = Math.random): Host {
  const players: PlayerState[] = seats.map((s, i) => ({
    id: s.id, name: s.name, char: s.char, alt: s.alt, seat: i,
    control: 0, support: 0, cd: {}, shieldUntil: 0, disguiseUntil: 0, booster: false,
    exposed: false, keycard: false, voted: false, connected: true, used: [],
  }));
  const sectors = Object.fromEntries(SECTORS.map((s) => [s.id, { owner: null, since: 0, sabotagedUntil: 0, fortifiedUntil: 0 }])) as GameState['sectors'];
  const h: Host = {
    pub: {
      epoch: now, phase: 'intro', phaseStart: now, phaseEnds: now + TIMING.intro * 1000, chapter: 0, tension: 20, breached: false,
      players, sectors, relayDown: false, doorOpenUntil: 0, alliances: [], flags: [], feed: [], council: [], ready: [], ending: null,
    },
    secret: {}, log: [], mop: [], proposals: [], relayCulprit: null, pos: {}, out: [], dirty: true, rand, feedId: 0, lastYield: now,
  };
  // Secret agendas: distinct where possible.
  const pool: AgendaId[] = ['calm', 'grid', 'two', 'shadow', 'majority'];
  if (players.length >= 2) pool.push('pact', 'rival');
  shuffle(pool, rand);
  players.forEach((p, i) => {
    const agenda = pool[i % pool.length];
    const others = players.filter((o) => o.id !== p.id);
    const rival = agenda === 'rival' && others.length ? others[Math.floor(rand() * others.length)].id : null;
    h.secret[p.id] = { agenda, rival, intel: new Set(), vote: null, doubleVote: false, secretActs: 0, takeovers: 0, withMajority: 0, ghostUntil: 0, boxHidden: false, boughtFrom: new Set() };
    send(h, p.id, { t: 'agenda', id: agenda, text: agendaText(h, p.id) });
  });
  return h;
}

function shuffle<T>(a: T[], r: () => number) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } }

export function agendaText(h: Host, id: string) {
  const s = h.secret[id];
  return AGENDAS[s.agenda].text.replace('{rival}', name(h, s.rival));
}

const name = (h: Host, id: string | null) => h.pub.players.find((p) => p.id === id)?.name ?? 'someone';
const player = (h: Host, id: string) => h.pub.players.find((p) => p.id === id);

function send(h: Host, to: string, msg: PrivMsg) { h.out.push({ to, msg }); }

function feed(h: Host, now: number, text: string, kind: FeedKind = 'info') {
  h.pub.feed.push({ id: ++h.feedId, at: now, text, kind });
  if (h.pub.feed.length > 12) h.pub.feed.shift();
  h.dirty = true;
}

function addTension(h: Host, now: number, n: number) {
  const before = h.pub.tension;
  h.pub.tension = Math.max(0, Math.min(MAX_TENSION, h.pub.tension + n));
  if (before < 75 && h.pub.tension >= 75) feed(h, now, 'Tension is critical. Ships across the system are arming.', 'bad');
  if (h.pub.tension >= MAX_TENSION && !h.pub.breached) {
    h.pub.breached = true;
    feed(h, now, 'Somebody fired. Nobody admits to it.', 'bad');
    enterPhase(h, 'ending', now);
  }
  h.dirty = true;
}

function learn(h: Host, id: string, intel: IntelId) {
  const s = h.secret[id];
  if (s.intel.has(intel)) return;
  s.intel.add(intel);
  const d = (INTEL as Record<string, { title: string; text: string }>)[intel];
  if (d) send(h, id, { t: 'intel', id: intel, title: d.title, text: d.text });
}

const allied = (h: Host, a: string, b: string) => h.pub.alliances.some((x) => (x.a === a && x.b === b) || (x.a === b && x.b === a));
const hasAbility = (p: PlayerState, ab: AbilityId) => CHARACTERS[p.char].abilities.includes(ab);
const protectedSector = (h: Host, sid: SectorId, now: number) => {
  const s = h.pub.sectors[sid];
  if (s.fortifiedUntil > now) return true;
  const o = s.owner ? player(h, s.owner) : null;
  return !!o && o.shieldUntil > now;
};

function near(h: Host, id: string, x: number, y: number, r: number) {
  const p = h.pos[id];
  return !!p && dist(p.x, p.y, x, y) <= r;
}
function nearObj(h: Host, id: string, objId: string) {
  const p = h.pos[id];
  return !!p && nearObject(OBJ[objId], p.x, p.y, CLAIM_RANGE);
}

/** Record something on the security cameras and in Mop's memory. */
function witness(h: Host, now: number, actorId: string, sector: SectorId | 'relaycore', act: string, secret: boolean) {
  const p = player(h, actorId)!;
  const s = h.secret[actorId];
  const hidden = p.disguiseUntil > now || s.ghostUntil > now;
  h.log.push({ at: now, sector, act, actor: actorId, shown: hidden ? '???' : p.name });
  if (h.log.length > 20) h.log.shift();
  if (!secret) return;
  const [mx, my] = npcPos(NPC.mop, (now - h.pub.epoch) / 1000);
  const ap = h.pos[actorId];
  if (ap && dist(mx, my, ap.x, ap.y) < TILE * 11) h.mop.push({ at: now, actor: actorId, disguised: hidden, sector: sector === 'relaycore' ? 'relay core' : SECTOR[sector].name });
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
  if (phase === 'explore') {
    const ch = CHAPTERS[g.chapter];
    g.phaseEnds = now + TIMING.explore[g.chapter] * 1000;
    feed(h, now, ch.alarm, 'alert');
    if (g.chapter === 1) {
      g.relayDown = true;
      g.sectors.relay.sabotagedUntil = 0;
      // Who cut it? The last person to sabotage the relay console in chapter one, if anyone.
      const cut = [...h.log].reverse().find((e) => e.sector === 'relay' && e.act === 'sabotaged');
      h.relayCulprit = cut?.actor ?? null;
    }
    h.lastYield = now;
  } else if (phase === 'council') {
    g.phaseEnds = now + TIMING.council * 1000;
    g.players.forEach((p) => { p.voted = false; h.secret[p.id].vote = null; });
    feed(h, now, 'The council is in session.', 'alert');
  } else if (phase === 'result') {
    g.phaseEnds = now + TIMING.result * 1000;
  } else if (phase === 'ending') {
    g.phaseEnds = now + TIMING.ending * 1000;
    finish(h);
  }
}

export function tick(h: Host, now: number) {
  const g = h.pub;
  // Income: once per second while exploring.
  if (g.phase === 'explore') {
    while (now - h.lastYield >= 1000) {
      h.lastYield += 1000;
      yieldControl(h, h.lastYield);
    }
    const left = g.phaseEnds - now;
    if (left <= 10_000 && !g.flags.includes(`bell${g.chapter}`)) { g.flags.push(`bell${g.chapter}`); feed(h, now, 'Bell is ringing. Council in ten seconds.', 'alert'); }
  }
  // Expire stale proposals
  const before = h.proposals.length;
  h.proposals = h.proposals.filter((p) => now - p.at < 20_000);
  if (before !== h.proposals.length) h.dirty = true;

  const everyone = g.players.filter((p) => p.connected);
  const allReady = everyone.length > 0 && everyone.every((p) => g.ready.includes(p.id));
  if (now < g.phaseEnds && !(allReady && (g.phase === 'intro' || g.phase === 'result'))
      && !(g.phase === 'council' && everyone.every((p) => p.voted))) return h.dirty;

  switch (g.phase) {
    case 'intro': enterPhase(h, 'explore', now); break;
    case 'explore': enterPhase(h, 'council', now); break;
    case 'council': resolveCouncil(h, now); enterPhase(h, 'result', now); break;
    case 'result':
      if (g.chapter === 0 && !g.breached) { g.chapter = 1; enterPhase(h, 'explore', now); }
      else enterPhase(h, 'ending', now);
      break;
    case 'ending': break;
  }
  return h.dirty;
}

export function controlRate(h: Host, p: PlayerState, now: number) {
  const ch = CHAPTERS[h.pub.chapter];
  let m = LEVEL_MULT[CHARACTERS[p.char].scenario[ch.scenario]];
  if (p.booster) m *= 1.5;
  const sol = (id: string) => player(h, id)?.char === 'sol';
  if (p.char === 'sol' || h.pub.alliances.some((a) => (a.a === p.id && sol(a.b)) || (a.b === p.id && sol(a.a)))) m *= 1.25;
  void now;
  return m;
}

function yieldControl(h: Host, now: number) {
  for (const s of SECTORS) {
    const st = h.pub.sectors[s.id];
    if (!st.owner || st.sabotagedUntil > now) continue;
    if (s.id === 'relay' && h.pub.relayDown) continue;
    const p = player(h, st.owner);
    if (!p) continue;
    p.control += controlRate(h, p, now);
  }
  h.dirty = true;
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

/** Apply a player's action. Returns true if public state changed. */
export function act(h: Host, id: string, a: Action, now: number): boolean {
  const g = h.pub;
  const p = player(h, id);
  if (!p) return false;
  const exploring = g.phase === 'explore';
  switch (a.a) {
    case 'ready':
      if (!g.ready.includes(id)) { g.ready.push(id); h.dirty = true; }
      return true;

    case 'claim': {
      if (!exploring) return false;
      const sec = g.sectors[a.sector];
      if (!sec || sec.owner === id || !nearObj(h, id, consoleFor(a.sector).id)) return false;
      if (a.sector === 'relay' && g.relayDown) { send(h, id, { t: 'toast', text: 'The relay console is dead. The core needs repairing first.' }); return false; }
      if (sec.owner && protectedSector(h, a.sector, now)) { send(h, id, { t: 'toast', text: `${SECTOR[a.sector].name} is protected right now.` }); return false; }
      const prev = sec.owner;
      takeSector(h, id, a.sector, now);
      if (prev) {
        addTension(h, now, 5);
        h.secret[id].takeovers++;
        betrayal(h, id, prev, now);
        send(h, prev, { t: 'toast', text: `${p.disguiseUntil > now ? 'Someone' : p.name} took the ${SECTOR[a.sector].name} from you.` });
        witness(h, now, id, a.sector, 'took', false);
        feed(h, now, `${p.disguiseUntil > now ? 'Someone' : p.name} took the ${SECTOR[a.sector].name} from ${name(h, prev)}.`, 'claim');
      } else {
        addTension(h, now, 1);
        feed(h, now, `${p.disguiseUntil > now ? 'Someone' : p.name} claimed the ${SECTOR[a.sector].name}.`, 'claim');
      }
      return true;
    }

    case 'ability': return ability(h, p, a.ability, a.sector, now);

    case 'repair': {
      if (!exploring) return false;
      if (a.core) {
        if (!g.relayDown || !nearObj(h, id, 'relaycore')) return false;
        g.relayDown = false;
        p.control += 10;
        feed(h, now, `${p.name} got the relay core running again. The colonies can hear the council.`, 'good');
        witness(h, now, id, 'relaycore', 'repaired', false);
        return true;
      }
      if (!a.sector) return false;
      const sec = g.sectors[a.sector];
      if (sec.sabotagedUntil <= now || !nearObj(h, id, consoleFor(a.sector).id)) return false;
      sec.sabotagedUntil = 0;
      p.control += 3;
      feed(h, now, `${p.name} repaired the ${SECTOR[a.sector].name} console.`, 'good');
      return true;
    }

    case 'invent': {
      if (!exploring || !hasAbility(p, 'invent') || p.booster || !nearObj(h, id, 'workbench')) return false;
      p.booster = true;
      feed(h, now, `${p.name} built something at the workbench. The consoles hum a little louder.`, 'info');
      return true;
    }

    case 'door': {
      if (!exploring) return false;
      const door = DOORS.find((d) => d.locked)!;
      const dx = (door.x + 1) * TILE, dy = (door.y + door.h) * TILE;
      if (!near(h, id, dx, dy, 56) && !near(h, id, dx, door.y * TILE, 56)) return false;
      if (!hasAbility(p, 'hack') && !p.keycard) { send(h, id, { t: 'toast', text: 'Locked. It wants a keycard, or someone who can talk to locks.' }); return false; }
      g.doorOpenUntil = now + 8000;
      if (hasAbility(p, 'hack')) feed(h, now, `The archive door slid open. ${p.name}'s goggles are glowing.`, 'info');
      return true;
    }

    case 'talk': return talk(h, p, a.npc, a.opt, a.req, now);
    case 'use': return useObj(h, p, a.obj, a.req);

    case 'propose': {
      const t = player(h, a.to);
      if (!t || t.id === id || allied(h, id, t.id) || !exploring) return false;
      if (!near(h, id, h.pos[t.id]?.x ?? -999, h.pos[t.id]?.y ?? -999, 80)) return false;
      if (h.proposals.some((x) => x.from === id && x.to === t.id)) return false;
      h.proposals.push({ from: id, to: t.id, at: now });
      send(h, t.id, { t: 'proposal', from: id });
      send(h, id, { t: 'toast', text: `You offered ${t.name} an alliance.` });
      return false;
    }

    case 'answer': {
      const pr = h.proposals.find((x) => x.from === a.from && x.to === id);
      if (!pr) return false;
      h.proposals = h.proposals.filter((x) => x !== pr);
      const from = player(h, a.from)!;
      if (!a.yes) { send(h, from.id, { t: 'toast', text: `${p.name} turned you down.` }); return false; }
      const combo = comboFor(from.char, p.char);
      g.alliances.push({ a: from.id, b: id, combo: combo?.id ?? null, used: false, at: now });
      if (from.char === 'sol' || p.char === 'sol') { from.control += 5; p.control += 5; }
      feed(h, now, `${from.name} and ${p.name} formed an alliance.`, 'ally');
      if (combo) for (const who of [from.id, id]) send(h, who, { t: 'combo', partner: who === id ? from.id : id, combo: combo.id });
      return true;
    }

    case 'combo': return combo(h, p, a.partner, now);

    case 'vote': {
      if (g.phase !== 'council' || p.voted) return false;
      const ch = CHAPTERS[g.chapter];
      const opt = ch.ballot.find((o) => o.id === a.opt);
      if (!opt || !ballotVisible(opt, p.char, h.secret[id].intel)) return false;
      if (a.accuse && (!player(h, a.accuse) || a.accuse === id)) return false;
      h.secret[id].vote = { opt: a.opt, accuse: a.accuse };
      p.voted = true;
      h.dirty = true;
      return true;
    }
  }
}

function takeSector(h: Host, id: string, sid: SectorId, now: number) {
  const sec = h.pub.sectors[sid];
  sec.owner = id;
  sec.since = now;
  sec.sabotagedUntil = 0;
  h.dirty = true;
}

/** Sol's weakness: an ally who turns on Sol profits from it. */
function betrayal(h: Host, actor: string, victim: string, now: number) {
  const v = player(h, victim);
  if (v?.char === 'sol' && allied(h, actor, victim)) {
    player(h, actor)!.control += 5;
    send(h, actor, { t: 'toast', text: `${v.name} trusted you. That made it easy. (+5 Control)` });
    void now;
  }
}

export function ballotVisible(o: BallotOption, char: CharId, intel: ReadonlySet<string>) {
  if (o.chars && !o.chars.includes(char)) return false;
  if (o.needIntel && !intel.has(o.needIntel)) return false;
  return true;
}

function ability(h: Host, p: PlayerState, ab: AbilityId, sid: SectorId | undefined, now: number): boolean {
  const g = h.pub;
  if (g.phase !== 'explore' || !hasAbility(p, ab)) return false;
  if ((p.cd[ab] ?? 0) > now) return false;
  const def = ABILITIES[ab];
  const cool = () => { if (def.cooldown) p.cd[ab] = now + def.cooldown * 1000; h.dirty = true; };
  switch (ab) {
    case 'overpower': {
      if (!sid) return false;
      const sec = g.sectors[sid];
      if (!sec.owner || sec.owner === p.id || !nearObj(h, p.id, consoleFor(sid).id)) return false;
      if (sid === 'relay' && g.relayDown) return false;
      if (protectedSector(h, sid, now)) { send(h, p.id, { t: 'toast', text: `${SECTOR[sid].name} is shielded.` }); return false; }
      const prev = sec.owner;
      takeSector(h, p.id, sid, now);
      addTension(h, now, 10);
      p.support -= 1; // weakness: aggression costs civilian support
      h.secret[p.id].takeovers++;
      betrayal(h, p.id, prev, now);
      witness(h, now, p.id, sid, 'overpowered', false);
      feed(h, now, `${p.name} overpowered ${name(h, prev)} at the ${SECTOR[sid].name}.`, 'bad');
      send(h, prev, { t: 'toast', text: `${p.name} forced you off the ${SECTOR[sid].name}.` });
      cool();
      return true;
    }
    case 'shield': {
      p.shieldUntil = now + 20_000;
      const me = h.pos[p.id];
      if (me) {
        const ally = g.players.filter((o) => o.id !== p.id && h.pos[o.id] && dist(me.x, me.y, h.pos[o.id].x, h.pos[o.id].y) < 56)
          .sort((a, b) => Number(allied(h, p.id, b.id)) - Number(allied(h, p.id, a.id)))[0];
        if (ally) { ally.shieldUntil = now + 20_000; send(h, ally.id, { t: 'toast', text: `${p.name} is shielding you.` }); }
      }
      feed(h, now, `${p.name} raised a shield.`, 'info');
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
      if (protectedSector(h, sid, now)) { send(h, p.id, { t: 'toast', text: `${SECTOR[sid].name} is protected.` }); return false; }
      const victim = player(h, sec.owner)!;
      // Milo's weakness: sabotage hits him harder.
      sec.sabotagedUntil = now + (victim.char === 'milo' ? 45_000 : 30_000);
      addTension(h, now, 6);
      h.secret[p.id].secretActs++;
      h.secret[p.id].takeovers++;
      betrayal(h, p.id, victim.id, now);
      witness(h, now, p.id, sid, 'sabotaged', true);
      feed(h, now, `Someone sabotaged the ${SECTOR[sid].name}. It has stopped responding.`, 'bad');
      send(h, victim.id, { t: 'toast', text: `Your ${SECTOR[sid].name} console just went dead.` });
      cool();
      return true;
    }
    case 'repair': {
      // Milo's quick repair (others use the slow 'repair' action).
      return false;
    }
    default:
      return false; // dialogue and passive abilities have no key action
  }
}

// ---------------------------------------------------------------------------
// NPC conversations
// ---------------------------------------------------------------------------

export function optVisible(o: NpcOpt, p: PlayerState, chapter: number, flags: readonly string[], npc: NpcId) {
  if (o.ability && !CHARACTERS[p.char].abilities.includes(o.ability)) return false;
  if (o.chars && !o.chars.includes(p.char)) return false;
  if (o.minStat && CHARACTERS[p.char].stats[o.minStat[0]] < o.minStat[1]) return false;
  if (o.chapter !== undefined && o.chapter !== chapter) return false;
  if (o.ifFlag && !flags.includes(o.ifFlag)) return false;
  if (o.ifNotFlag && flags.includes(o.ifNotFlag)) return false;
  if (o.once && p.used.includes(`${npc}:${o.id}`)) return false;
  return true;
}

function leader(h: Host, except: string) {
  return h.pub.players.filter((p) => p.id !== except).sort((a, b) => b.control - a.control)[0] ?? null;
}

function talk(h: Host, p: PlayerState, npcId: NpcId, optId: string, req: number, now: number): boolean {
  const g = h.pub;
  const n = NPC[npcId];
  const o = n?.opts.find((x) => x.id === optId);
  const reply = (lines: string[]) => send(h, p.id, { t: 'reply', req, lines });
  if (!n || !o || g.phase !== 'explore' && g.phase !== 'intro') { reply(['...']); return false; }
  if (!optVisible(o, p, g.chapter, g.flags, npcId)) { reply(["(They don't seem to want to talk about that.)"]); return false; }
  const [nx, ny] = npcPos(n, (now - g.epoch) / 1000);
  if (!near(h, p.id, nx, ny, 90)) { reply(['(They\'ve wandered off.)']); return false; }
  const e = o.effect ?? {};
  if (e.cost && p.control < e.cost) { reply([`(You need ${e.cost} Control for that.)`]); return false; }
  if (e.cost) p.control -= e.cost;
  if (o.once) p.used.push(`${npcId}:${o.id}`);
  if (e.support) p.support += e.support;
  if (e.control) p.control += e.control;
  if (e.tension) addTension(h, now, e.tension);
  if (e.flag && !g.flags.includes(e.flag)) g.flags.push(e.flag);
  if (e.intel) learn(h, p.id, e.intel as IntelId);
  // Track per-NPC rapport loosely through support; intimidation is remembered in `used`.
  const fill: Record<string, string> = {};
  const lead = leader(h, p.id);
  fill.leader = lead?.name ?? 'someone';
  switch (e.special) {
    case 'mochi_bury': if (!g.flags.includes('mochi_buried')) g.flags.push('mochi_buried'); break;
    case 'box_hide': h.secret[p.id].boxHidden = true; break;
    case 'tub_keycard': p.keycard = true; break;
    case 'sock_rumor':
      if (lead) { lead.control = Math.max(0, lead.control - 5); lead.support -= 1; send(h, lead.id, { t: 'toast', text: 'People are whispering about you in the council chamber.' }); }
      break;
    case 'box_agenda': {
      const s = h.secret[p.id];
      const pick = g.players.filter((o) => o.id !== p.id && !h.secret[o.id].boxHidden && !s.boughtFrom.has(o.id));
      if (!pick.length) { p.control += e.cost ?? 0; fill.agenda = "Nobody worth selling today. Here's your money back."; break; }
      const t = pick[Math.floor(h.rand() * pick.length)];
      s.boughtFrom.add(t.id);
      fill.agenda = `${t.name}'s secret orders: "${agendaText(h, t.id)}"`;
      send(h, p.id, { t: 'intel', id: `agenda:${t.id}`, title: `${t.name}'s agenda`, text: agendaText(h, t.id) });
      break;
    }
    case 'mop_witness': {
      const w = h.mop[h.mop.length - 1];
      if (g.chapter === 1 && h.relayCulprit && (!w || w.sector !== 'relay core')) {
        const c = player(h, h.relayCulprit)!;
        const seen = h.mop.find((m) => m.actor === c.id && m.sector === 'Relay Network');
        fill.witness = seen && !seen.disguised ? `(Mop points the handle toward Comms, then at a picture of ${c.name} on the crew board.)` : '(Mop points toward Comms. Then shrugs, which for a mop is mostly bristles.)';
      } else if (!w) fill.witness = '(Mop has seen nothing today but floors. Very clean floors.)';
      else if (w.disguised) fill.witness = `(Mop mimes someone in a plain grey uniform, fiddling with the ${w.sector}. Then mimes walking funny.)`;
      else fill.witness = `(Mop squeaks out a name: ${name(h, w.actor)}. At the ${w.sector}. Fiddling.)`;
      break;
    }
    case 'tank_frame': {
      const mine = [...h.log].reverse().find((l) => l.actor === p.id);
      const target = leader(h, p.id);
      if (mine && target) { mine.shown = target.name; fill.framed = `(The log now says ${target.name}.)`; h.secret[p.id].secretActs++; }
      else fill.framed = '(There was nothing of yours in the log to change.)';
      break;
    }
  }
  reply(o.reply.map((l) => l.replace(/\{(\w+)\}/g, (_, k) => fill[k] ?? '')));
  h.dirty = true;
  return true;
}

function useObj(h: Host, p: PlayerState, objId: string, req: number): boolean {
  const g = h.pub;
  const reply = (lines: string[]) => send(h, p.id, { t: 'reply', req, lines });
  if (!OBJ[objId] || !nearObj(h, p.id, objId)) { reply(['(Too far away.)']); return false; }
  const fmt = (at: number) => { const s = Math.max(0, Math.floor((at - g.phaseStart) / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  switch (objId) {
    case 'cameras': {
      const rows = h.log.slice(-5).reverse().map((l) => `${fmt(l.at)}  ${l.sector === 'relaycore' ? 'Relay core' : SECTOR[l.sector].name}: ${l.act} by ${l.shown}`);
      if (g.chapter === 1 && h.relayCulprit) {
        const c = h.log.find((l) => l.actor === h.relayCulprit && l.sector === 'relay' && l.act === 'sabotaged');
        rows.push(`Relay coupling pulled. Last hands on it: ${c?.shown ?? '???'}.`);
        learn(h, p.id, 'who_cut');
      } else if (g.chapter === 1) rows.push('Relay coupling: no tampering recorded. The part just failed. Old parts do that.');
      reply(rows.length ? ['CAMERA LOG', ...rows] : ['CAMERA LOG', 'Nothing unusual. Yet.']);
      return false;
    }
    case 'telescope':
      learn(h, p.id, 'scope');
      reply(g.chapter === 0
        ? ['Through the telescope: a scarred hull with its gun ports open.', 'Its engines keep turning toward you, then away. As if someone aboard can\'t decide.']
        : ['Through the telescope: three tiny lights near the outer colonies, blinking in a pattern.', "Homemade relays. Someone out there isn't waiting for permission."]);
      if (g.chapter === 1) learn(h, p.id, 'colonies');
      return false;
    case 'archive_terminal':
      learn(h, p.id, 'backdoor');
      reply(['ARCHIVE — RELAY SCHEMATICS (LAUNCH YEAR)', 'Note in the margin: "The relay console can read all traffic. Do not mention this to the colonies."', 'Initialled by the first council. Every one of them.']);
      return false;
    case 'table': {
      const ch = CHAPTERS[g.chapter];
      reply(['The question on the table:', ch.question]);
      return false;
    }
    case 'reactor': reply(["It's warm, and it hums in a key that makes your teeth itch. Someone has taped a drawing of a sun to it."]); return false;
    case 'vending': reply(['Every button says SOLD OUT except one, which says PROBABLY.']); return false;
    case 'relaycore':
      reply(g.relayDown ? ['The coupling has been pulled clean out. Hold the panel open to fix it.'] : ['The relay core hums. Every message in the system passes through this box.']);
      return false;
    case 'workbench':
      reply(hasAbility(p, 'invent') ? ['Parts everywhere. You could build a booster here.'] : ['Half-built gadgets and a sticky note: "DO NOT TOUCH — M."']);
      return false;
  }
  reply(['(Nothing happens.)']);
  return false;
}

// ---------------------------------------------------------------------------
// Team-up powers
// ---------------------------------------------------------------------------

function combo(h: Host, p: PlayerState, partnerId: string, now: number): boolean {
  const g = h.pub;
  if (g.phase !== 'explore') return false;
  const al = g.alliances.find((x) => !x.used && x.combo && ((x.a === p.id && x.b === partnerId) || (x.b === p.id && x.a === partnerId)));
  if (!al || !al.combo) return false;
  const q = player(h, partnerId)!;
  const def = COMBOS[al.combo];
  al.used = true;
  const both = [p, q];
  switch (al.combo) {
    case 'war_machine':
      for (const s of SECTORS) { const st = g.sectors[s.id]; if (st.owner === p.id || st.owner === q.id) st.fortifiedUntil = now + 60_000; }
      both.forEach((x) => (x.control += 10));
      break;
    case 'peacekeepers':
      addTension(h, now, -20);
      both.forEach((x) => { x.support += 2; x.control += 8; });
      break;
    case 'inside_job': {
      const rival = g.players.filter((x) => x.id !== p.id && x.id !== q.id).sort((a, b) => b.control - a.control)[0];
      const held = rival ? SECTORS.filter((s) => g.sectors[s.id].owner === rival.id) : [];
      if (rival && held.length) {
        const s = held[0];
        g.sectors[s.id].owner = null;
        send(h, rival.id, { t: 'toast', text: `You've lost your grip on the ${s.name}. Nobody seems to know how.` });
        feed(h, now, `The ${s.name} has gone quiet. Nobody holds it now.`, 'bad');
        h.secret[p.id].secretActs++; h.secret[q.id].secretActs++;
      }
      both.forEach((x) => send(h, x.id, { t: 'toast', text: rival ? (held.length ? `Inside Job: ${rival.name} lost the ${held[0].name}.` : `Inside Job: ${rival.name} holds nothing to take. Yet.`) : 'Inside Job: there was nobody to undermine.' }));
      break;
    }
    case 'innovation_pact':
      g.players.forEach((x) => (x.control += 6));
      both.forEach((x) => (x.control += 6));
      addTension(h, now, -10);
      break;
    case 'ghost_network':
      for (const x of both) {
        h.secret[x.id].ghostUntil = now + 60_000;
        for (const o of g.players) if (o.id !== x.id) send(h, x.id, { t: 'intel', id: `agenda:${o.id}`, title: `${o.name}'s agenda`, text: agendaText(h, o.id) });
      }
      break;
    case 'double_deal':
      addTension(h, now, -15);
      both.forEach((x) => (h.secret[x.id].doubleVote = true));
      break;
  }
  if (!def.secret) feed(h, now, `${p.name} and ${q.name}: ${def.name}.`, 'ally');
  h.dirty = true;
  return true;
}

// ---------------------------------------------------------------------------
// Council
// ---------------------------------------------------------------------------

function resolveCouncil(h: Host, now: number) {
  const g = h.pub;
  const ch = CHAPTERS[g.chapter];
  const tally: Record<string, number> = {};
  const accusations: Record<string, number> = {};
  for (const p of g.players) {
    const v = h.secret[p.id].vote;
    if (!v) continue;
    const w = h.secret[p.id].doubleVote ? 2 : 1;
    tally[v.opt] = (tally[v.opt] ?? 0) + w;
    if (v.accuse) accusations[v.accuse] = (accusations[v.accuse] ?? 0) + 1;
  }
  const ranked = Object.entries(tally).sort((a, b) => b[1] - a[1]);
  const winnerId = ranked.length && (ranked.length === 1 || ranked[0][1] > ranked[1][1]) ? ranked[0][0] : null;
  const win = winnerId ? ch.ballot.find((o) => o.id === winnerId)! : null;
  let outcome: string[];
  if (win) {
    addTension(h, now, win.tension);
    if (win.sectorBonus) { const o = g.sectors[win.sectorBonus[0]].owner; if (o) player(h, o)!.control += win.sectorBonus[1]; }
    if (win.voterBonus) g.players.forEach((p) => { if (h.secret[p.id].vote?.opt === win.id) p.control += win.voterBonus!; });
    if (win.allBonus) g.players.forEach((p) => (p.control += win.allBonus!));
    if (win.charBonus) g.players.forEach((p) => { if (p.char === win.charBonus![0]) p.control += win.charBonus![1]; });
    for (const f of win.flags ?? []) if (!g.flags.includes(f)) g.flags.push(f);
    g.flags.push(`kind:${win.kind}`);
    g.players.forEach((p) => { if (h.secret[p.id].vote?.opt === win.id) h.secret[p.id].withMajority++; });
    outcome = win.outcome;
  } else {
    addTension(h, now, ch.deadlock.tension);
    outcome = ch.deadlock.outcome;
  }
  // Accusation: the most-accused player, if enough people agree.
  let accused: { id: string; guilty: boolean } | null = null;
  const top = Object.entries(accusations).sort((a, b) => b[1] - a[1])[0];
  if (top) {
    const voters = g.players.filter((p) => h.secret[p.id].vote).length;
    const weight = top[1] * (win?.id === 'dark' ? 2 : 1);
    if (weight >= Math.max(1, Math.ceil(voters / 2))) {
      const t = player(h, top[0])!;
      const guilty = h.secret[t.id].secretActs > 0;
      accused = { id: t.id, guilty };
      if (guilty) {
        t.exposed = true;
        t.control = Math.round(t.control * 0.7);
        t.support -= 2;
        feed(h, now, `${t.name} was exposed. The council remembers.`, 'bad');
      } else {
        g.players.forEach((p) => { if (h.secret[p.id].vote?.accuse === t.id) p.control = Math.max(0, p.control - 5); });
        feed(h, now, `The accusation against ${t.name} didn't hold up.`, 'info');
      }
    }
  }
  g.council.push({ chapter: g.chapter, winner: winnerId, tally, outcome, accused });
  g.players.forEach((p) => { h.secret[p.id].doubleVote = false; });
  h.dirty = true;
}

// ---------------------------------------------------------------------------
// The end
// ---------------------------------------------------------------------------

export function agendaMet(h: Host, id: string): boolean {
  const g = h.pub, s = h.secret[id], p = player(h, id)!;
  const held = SECTORS.filter((x) => g.sectors[x.id].owner === id).length;
  switch (s.agenda) {
    case 'calm': return g.tension < 40 && !g.breached;
    case 'grid': return g.sectors.grid.owner === id;
    case 'two': return held >= 2;
    case 'pact': return g.alliances.some((a) => a.a === id || a.b === id);
    case 'shadow': return s.takeovers >= 2 && !p.exposed;
    case 'majority': return s.withMajority >= 2;
    case 'rival': {
      const ranked = [...g.players].sort((a, b) => b.control - a.control);
      return !!s.rival && ranked[0]?.id !== s.rival;
    }
  }
}

function finish(h: Host) {
  const g = h.pub;
  // Rival agendas are judged on standings before agenda bonuses are added.
  const met = Object.fromEntries(g.players.map((p) => [p.id, agendaMet(h, p.id)]));
  for (const p of g.players) {
    p.control += p.support * 2;
    if (met[p.id]) p.control += AGENDA_BONUS;
    p.control = Math.max(0, Math.round(p.control));
  }
  const total = g.players.reduce((a, p) => a + p.control, 0) || 1;
  const end = pickEnding(g.tension, g.breached);
  g.ending = {
    ...end,
    scores: [...g.players].sort((a, b) => b.control - a.control).map((p) => ({
      id: p.id, control: p.control, share: p.control / total, agendaText: agendaText(h, p.id), agendaMet: met[p.id], support: p.support,
    })),
  };
}

/** Public snapshot to broadcast. */
export function publicView(h: Host): GameState { return h.pub; }
