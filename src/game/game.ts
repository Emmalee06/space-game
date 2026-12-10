import { CHARACTERS } from './characters';
import { CHAT, isConstructive, moderate, similarity } from './chat';
import { ABSENT, CHAR_EPILOGUE, LEGACY_LINES, OUTCOMES, PERSONAL, PUSHES, councilFor, finalFor, type EndingText } from './story';
import type { CharId, CouncilRecord, GameState, Notice, Player, PrivateView, RoomId, Second, Vote } from './types';
import { EXPLORE_MS, FIRST_EXPLORE_MS, RING, START_PP } from './types';
import { INTERACTIONS, interactionProblem } from './world';
import { clamp, rand } from './util';

/**
 * The referee. Only the host runs these functions; clients send Actions and
 * render whatever state the host broadcasts. Everything is deterministic
 * given the seed and the sequence of actions (and the host's clock, passed in
 * as `now`, which only affects chat rate limits and persuasion order).
 *
 * Online, only the humans in the room are seated (solo games fill the empty
 * seats with AI delegates, see ai.ts). Exploring lasts two minutes at most:
 * the Council convenes when the host's clock passes `deadline`, or sooner if
 * every present delegate has taken their seat. Everything else ends when every
 * present player is done.
 */

export type Action =
  | { type: 'ready'; on?: boolean }
  | { type: 'interact'; id: string }
  | { type: 'room'; room: RoomId }
  | { type: 'lean'; option: string }
  | { type: 'vote'; option: string; points: number }
  | { type: 'final'; choice: string }
  | { type: 'steal'; target: string }
  | { type: 'ally'; op: 'offer' | 'accept' | 'decline' | 'break'; with: string };

export interface SeatIn { id: string; name: string; char: CharId }

export function createGame(seats: SeatIn[], seed: number): GameState {
  const players: Player[] = seats.map((x) => ({
    id: x.id, name: x.name.slice(0, 16) || 'Delegate', char: x.char,
    pp: START_PP, earned: START_PP, room: 'hall', done: [], items: [], flags: [], journal: [],
    chat: { recent: [], rewards: 0, lastReward: -1e12, offenses: 0, mutedUntil: 0, lastPenalty: -1e12 },
    stoleEra: 0,
  }));
  return {
    v: 4, seed, rng: seed, phase: { kind: 'lobby' }, players, ready: [], absent: [], deadline: null,
    branch: null, second: null, world: [], claimed: {}, councils: [], finals: null, result: null, feed: [], seq: 0,
    secret: { votes: {}, leans: {}, talk: [], finals: {}, alliances: [], offers: [], allyRewarded: [], notices: {} },
  };
}

export const player = (s: GameState, id: string) => s.players.find((p) => p.id === id);
export const era = (s: GameState): 1 | 2 => ('era' in s.phase ? s.phase.era : s.branch ? 2 : 1);

export function start(s: GameState) {
  s.phase = { kind: 'intro' };
  s.ready = [];
}

// ---- notices & feed ---------------------------------------------------------

export function notify(s: GameState, pid: string, n: Omit<Notice, 'seq'>) {
  const list = (s.secret.notices[pid] ??= []);
  list.push({ ...n, seq: ++s.seq });
  if (list.length > 14) list.shift();
}

function feed(s: GameState, text: string, char?: CharId) {
  s.feed.push({ seq: ++s.seq, text, char });
  if (s.feed.length > 12) s.feed.shift();
}

/** Change a player's Influence Points. Earned influence only grows with rewards and shrinks with penalties. */
export function award(_s: GameState, p: Player, d: number) {
  const before = p.pp;
  p.pp = Math.max(0, p.pp + d);
  const real = p.pp - before;
  if (d > 0) p.earned += real;
  else p.earned = Math.max(0, p.earned + real);
  return real;
}

// ---- alliances ----------------------------------------------------------------

export const allied = (s: GameState, a: string, b: string) => s.secret.alliances.some(([x, y]) => (x === a && y === b) || (x === b && y === a));
export const alliesOf = (s: GameState, a: string) => s.secret.alliances.flatMap(([x, y]) => (x === a ? [y] : y === a ? [x] : []));

// ---- actions --------------------------------------------------------------------

/** Apply a player's action. Returns true if state changed. */
export function act(s: GameState, pid: string, a: Action, now: number): boolean {
  const p = player(s, pid);
  if (!p) return false;
  const ph = s.phase;
  switch (a.type) {
    case 'ready': {
      if (!['intro', 'explore', 'verdict'].includes(ph.kind)) return false;
      const on = a.on ?? true;
      if (ph.kind !== 'explore' && !on) return false;
      const has = s.ready.includes(pid);
      if (on === has) return false;
      s.ready = on ? [...s.ready, pid] : s.ready.filter((x) => x !== pid);
      break;
    }
    case 'room':
      if (!RING.includes(a.room) && a.room !== 'crawl') return false;
      if (a.room === 'crawl' && !p.flags.includes('crawl')) return false;
      if (p.room === a.room) return false;
      p.room = a.room;
      return false; // positions are not broadcast through state; no push needed
    case 'interact':
      return interact(s, p, a.id);
    case 'lean':
      if (ph.kind !== 'council' || s.secret.votes[pid] || s.secret.leans[pid]) return false;
      if (!councilFor(s, ph.era).options.some((o) => o.id === a.option)) return false;
      s.secret.leans[pid] = { option: a.option, at: now };
      return false; // private bookkeeping only
    case 'vote':
      return vote(s, p, a.option, a.points, now);
    case 'final': {
      if (ph.kind !== 'final' || s.secret.finals[pid]) return false;
      if (!finalFor(s).options.some((o) => o.id === a.choice)) return false;
      s.secret.finals[pid] = a.choice;
      s.ready.push(pid);
      break;
    }
    case 'steal':
      return steal(s, p, a.target);
    case 'ally':
      return ally(s, p, a.op, a.with);
  }
  return true;
}

function interact(s: GameState, p: Player, id: string): boolean {
  const problem = interactionProblem(s, p, id);
  const it = INTERACTIONS[id];
  if (problem) {
    notify(s, p.id, { kind: 'reject', text: problem, act: id });
    return true;
  }
  p.done.push(id);
  if (it.unique) s.claimed[id] = p.id;
  for (const x of it.take ?? []) p.items = p.items.filter((i) => i !== x);
  for (const x of it.give ?? []) if (!p.items.includes(x)) p.items.push(x);
  for (const x of it.flags ?? []) if (!p.flags.includes(x)) p.flags.push(x);
  for (const x of it.world ?? []) if (!s.world.includes(x)) s.world.push(x);
  if (it.journal && !p.journal.includes(it.journal)) p.journal.push(it.journal);
  let pts = it.pp;
  if (it.help && p.char === 'juno' && pts > 0) pts += 1; // Open Heart
  const got = award(s, p, pts);
  notify(s, p.id, {
    kind: it.gift ? 'ability' : got < 0 ? 'penalty' : got > 0 ? 'reward' : 'info',
    text: it.gift ? CHARACTERS[it.gift].gift.name : got > 0 ? rarityLabel(it.rarity) : got < 0 ? 'PENALTY' : '',
    pp: got, act: id, lines: it.text,
  });
  if (it.feed) feed(s, it.feed.replace('{name}', `${CHARACTERS[p.char].name}`), p.char);
  return true;
}

const rarityLabel = (r: string) => (r === 'legendary' ? 'LEGENDARY DISCOVERY' : r === 'rare' ? 'RARE DISCOVERY' : r === 'uncommon' ? 'DISCOVERY' : 'FOUND');

function vote(s: GameState, p: Player, option: string, points: number, now: number): boolean {
  const ph = s.phase;
  if (ph.kind !== 'council' || s.secret.votes[p.id]) return false;
  if (!councilFor(s, ph.era).options.some((o) => o.id === option)) return false;
  const pts = clamp(Math.floor(Number(points) || 0), 0, p.pp);
  s.secret.votes[p.id] = { option, points: pts };
  p.pp -= pts; // committed points are spent; influence (earned) remains
  s.ready.push(p.id);
  persuasion(s, p, option, now);
  return true;
}

/**
 * Persuasion is only rewarded for real influence: a player whose first
 * settled lean differs from their final vote was persuaded, and the credit
 * goes to someone who argued with them in between and backs the option they
 * switched to (a whisper to them beats a public message).
 */
function persuasion(s: GameState, voter: Player, option: string, now: number) {
  const lean = s.secret.leans[voter.id];
  if (!lean || lean.option === option) return;
  const stance = (id: string) => s.secret.votes[id]?.option ?? s.secret.leans[id]?.option;
  const talk = s.secret.talk.filter((t) => t.from !== voter.id && t.at >= lean.at && t.at <= now && (t.to === null || t.to === voter.id) && stance(t.from) === option);
  if (!talk.length) return;
  const whisper = [...talk].reverse().find((t) => t.to === voter.id);
  const by = player(s, (whisper ?? talk[talk.length - 1]).from);
  if (!by) return;
  const got = award(s, by, 2);
  notify(s, by.id, { kind: 'reward', text: 'PERSUASION', pp: got, lines: [`Your words changed ${voter.name}'s mind. +${got} influence.`] });
  notify(s, voter.id, { kind: 'info', text: 'SWAYED', lines: [`You changed your mind. ${by.name} was the last to argue with you.`] });
}

function steal(s: GameState, p: Player, target: string): boolean {
  const t = player(s, target);
  const e = era(s);
  if (p.char !== 'nix' || !t || t.id === p.id || s.phase.kind !== 'explore') return false;
  if (p.stoleEra === e) { notify(s, p.id, { kind: 'reject', text: 'Your fingers are still shaking from last time. (Once per era.)' }); return true; }
  if (t.room !== p.room) { notify(s, p.id, { kind: 'reject', text: `${t.name} isn't in this room.` }); return true; }
  p.stoleEra = e;
  if (rand(s) < 1 / 3) {
    const lost = award(s, p, -1);
    notify(s, p.id, { kind: 'penalty', text: 'CAUGHT!', pp: lost, lines: [`${t.name} caught your hand in their pocket. You lose 1 Influence Point, and they know it was you.`] });
    notify(s, t.id, { kind: 'alliance', text: 'THIEF!', lines: [`You caught NIX (${p.name}) trying to pick your pocket!`] });
    feed(s, `Someone was caught pickpocketing in the ${t.room.toUpperCase()}.`);
  } else {
    const amt = Math.min(2, t.pp);
    t.pp -= amt;
    p.pp += amt; p.earned += amt;
    notify(s, p.id, { kind: 'ability', text: 'LIGHT FINGERS', pp: amt, lines: [amt ? `You lift ${amt} Influence Point${amt === 1 ? '' : 's'} from ${t.name}. They never felt a thing.` : `${t.name}'s pockets are empty. Embarrassing.`] });
    if (amt) notify(s, t.id, { kind: 'penalty', text: 'PICKPOCKETED', pp: -amt, lines: ['Your pockets feel lighter. Someone in this room is not what they seem.'] });
  }
  return true;
}

function ally(s: GameState, p: Player, op: string, other: string): boolean {
  const o = player(s, other);
  if (!o || o.id === p.id || s.phase.kind === 'ending' || s.phase.kind === 'lobby') return false;
  const sec = s.secret;
  const hasOffer = (from: string, to: string) => sec.offers.some(([a, b]) => a === from && b === to);
  if (op === 'offer') {
    if (allied(s, p.id, o.id) || hasOffer(p.id, o.id)) return false;
    if (hasOffer(o.id, p.id)) return ally(s, p, 'accept', o.id);
    sec.offers.push([p.id, o.id]);
    notify(s, o.id, { kind: 'alliance', text: 'SECRET OFFER', lines: [`${p.name} (${CHARACTERS[p.char].name}) secretly proposes an alliance.`] });
    notify(s, p.id, { kind: 'info', text: 'OFFER SENT', lines: [`You proposed a secret alliance to ${o.name}.`] });
  } else if (op === 'accept') {
    if (!hasOffer(o.id, p.id)) return false;
    sec.offers = sec.offers.filter(([a, b]) => !((a === o.id && b === p.id) || (a === p.id && b === o.id)));
    sec.alliances.push([o.id, p.id]);
    // A negotiated agreement earns +1, once per player per era (no farming by breaking and re-forming).
    for (const x of [p, o]) {
      const key = `${era(s)}:${x.id}`;
      let pts = 0;
      if (!sec.allyRewarded.includes(key)) { sec.allyRewarded.push(key); pts = award(s, x, 1); }
      const partner = x === p ? o : p;
      notify(s, x.id, { kind: 'alliance', text: 'ALLIANCE FORMED', pp: pts, lines: [`You and ${partner.name} are secretly allied. Votes are still your own.`] });
    }
  } else if (op === 'decline') {
    if (!hasOffer(o.id, p.id)) return false;
    sec.offers = sec.offers.filter(([a, b]) => !(a === o.id && b === p.id));
    notify(s, o.id, { kind: 'info', text: 'DECLINED', lines: [`${p.name} declined your alliance.`] });
  } else if (op === 'break') {
    if (!allied(s, p.id, o.id)) return false;
    sec.alliances = sec.alliances.filter(([a, b]) => !((a === p.id && b === o.id) || (a === o.id && b === p.id)));
    notify(s, o.id, { kind: 'alliance', text: 'ALLIANCE BROKEN', lines: [`${p.name} has broken your alliance.`] });
    notify(s, p.id, { kind: 'info', text: 'ALLIANCE BROKEN', lines: [`You are no longer allied with ${o.name}.`] });
  } else return false;
  return true;
}

// ---- chat -------------------------------------------------------------------------

export interface ChatVerdict {
  ok: boolean;
  text: string;
  /** For the sender when rejected. */
  reason?: string;
  changed: boolean;
}

/** Moderate and score a chat message. Mutates the sender's points and bookkeeping. */
export function chat(s: GameState, pid: string, raw: string, to: string | null, now: number): ChatVerdict {
  const p = player(s, pid);
  if (!p) return { ok: false, text: '', reason: 'You are not seated.', changed: false };
  const book = p.chat;
  const text0 = raw.replace(/\s+/g, ' ').trim().slice(0, CHAT.maxLen);
  if (!text0) return { ok: false, text: '', changed: false };
  if (now < book.mutedUntil) return { ok: false, text: '', reason: `You are muted for ${Math.ceil((book.mutedUntil - now) / 1000)}s for abusive language.`, changed: false };
  const recent = book.recent.filter((r) => now - r.at < CHAT.burstWindowMs);
  const last = book.recent[book.recent.length - 1];
  if ((last && now - last.at < CHAT.minGapMs) || recent.length >= CHAT.burst) return { ok: false, text: '', reason: 'Slow down: one message at a time.', changed: false };
  if (last && last.text === text0 && now - last.at < 20_000) return { ok: false, text: '', reason: 'You just said that.', changed: false };

  const m = moderate(text0);
  let changed = false;
  if (m.offense !== 'none') {
    book.offenses++;
    if (now - book.lastPenalty >= CHAT.penaltyGapMs) {
      book.lastPenalty = now;
      const lost = award(s, p, m.offense === 'harassment' ? -2 : -1);
      notify(s, p.id, { kind: 'penalty', text: m.offense === 'harassment' ? 'HARASSMENT' : 'LANGUAGE', pp: lost, lines: [m.offense === 'harassment' ? 'Abuse aimed at other delegates costs influence. The Council is watching.' : 'Cussing costs you standing with the Council.'] });
    }
    if (book.offenses >= CHAT.muteAfter && book.offenses % CHAT.muteAfter === 0) {
      book.mutedUntil = now + CHAT.muteMs;
      notify(s, p.id, { kind: 'penalty', text: 'MUTED', lines: [`Muted for ${CHAT.muteMs / 1000} seconds.`] });
    }
    changed = true;
  } else if (
    isConstructive(text0) && book.rewards < CHAT.rewardsPerEra && now - book.lastReward >= CHAT.rewardGapMs &&
    !book.recent.some((r) => similarity(r.text, text0) > 0.5) && s.phase.kind !== 'lobby' && s.players.length > 1
  ) {
    book.rewards++;
    book.lastReward = now;
    const got = award(s, p, 1);
    notify(s, p.id, { kind: 'reward', text: 'CONSTRUCTIVE', pp: got, lines: ['A thoughtful contribution to the Council. +1'] });
    changed = true;
  }
  book.recent.push({ text: text0, at: now });
  if (book.recent.length > 6) book.recent.shift();
  if (s.phase.kind === 'council') {
    s.secret.talk.push({ from: pid, to, at: now });
    if (s.secret.talk.length > 200) s.secret.talk.shift();
  }
  return { ok: true, text: m.text, changed };
}

// ---- phase flow ---------------------------------------------------------------------

/** Players the group is waiting on (present and not yet done). */
export function waitingOn(s: GameState): Player[] {
  if (['lobby', 'ending'].includes(s.phase.kind)) return [];
  return s.players.filter((p) => !s.ready.includes(p.id) && !s.absent.includes(p.id));
}

/** Has the exploration clock run out? (`now` is the host's clock.) */
export const timeUp = (s: GameState, now?: number) => s.phase.kind === 'explore' && s.deadline != null && now != null && now >= s.deadline;

/**
 * Advance the phase when every present player is done (or, while exploring,
 * when the clock runs out). `now` is the host's clock; without it nothing is
 * timed. Returns true if the phase changed.
 */
export function advance(s: GameState, now?: number): boolean {
  const ph = s.phase;
  if (ph.kind === 'lobby' || ph.kind === 'ending') return false;
  if (!timeUp(s, now) && waitingOn(s).length) return false;
  if (s.players.every((p) => s.absent.includes(p.id))) return false;
  switch (ph.kind) {
    case 'intro': enterExplore(s, 1, now); break;
    case 'explore': enterCouncil(s, ph.era); break;
    case 'council': resolveCouncil(s, ph.era); break;
    case 'verdict':
      if (ph.era === 1) enterExplore(s, 2, now);
      else { s.phase = { kind: 'final' }; s.ready = []; }
      break;
    case 'final': resolveFinal(s); break;
  }
  return true;
}

function enterExplore(s: GameState, e: 1 | 2, now?: number) {
  s.phase = { kind: 'explore', era: e };
  s.ready = [];
  s.deadline = now != null ? now + (e === 1 ? FIRST_EXPLORE_MS : EXPLORE_MS) : null;
  for (const p of s.players) {
    p.room = 'hall';
    p.chat.rewards = 0;
    // One password try and one riddle per era.
    p.flags = p.flags.filter((f) => f !== 'mb_locked' && f !== 'lib_tried');
    if (e === 1) notify(s, p.id, { kind: 'ability', text: CHARACTERS[p.char].gift.name, lines: [CHARACTERS[p.char].gift.text], act: 'gift-reveal' });
  }
  feed(s, e === 1 ? 'Year 2240. The delegates are awake. Explore the Elysium.' : `Year 2250. The Elysium has changed. Explore again.`);
}

function enterCouncil(s: GameState, e: 1 | 2) {
  s.phase = { kind: 'council', era: e };
  s.ready = [];
  s.deadline = null;
  s.secret.votes = {};
  s.secret.leans = {};
  s.secret.talk = [];
}

/** Count votes. Ties: most voters → most influential delegate → the Charter. */
export function tally(s: GameState, e: 1 | 2, votes: Record<string, Vote>): Omit<CouncilRecord, 'notes'> {
  const def = councilFor(s, e);
  const totals: Record<string, number> = {}, voters: Record<string, number> = {};
  for (const o of def.options) { totals[o.id] = 0; voters[o.id] = 0; }
  for (const v of Object.values(votes)) { totals[v.option] += v.points; voters[v.option]++; }
  const ids = def.options.map((o) => o.id);
  const best = Math.max(...ids.map((i) => totals[i]));
  let tied = ids.filter((i) => totals[i] === best);
  let tiebreak: CouncilRecord['tiebreak'] = null;
  if (tied.length > 1) {
    const mostVoters = Math.max(...tied.map((i) => voters[i]));
    const byHeads = tied.filter((i) => voters[i] === mostVoters);
    if (byHeads.length === 1) {
      tiebreak = { rule: 'headcount', text: `Tied at ${best} points. The Charter gives it to the side with more delegates: ${voters[byHeads[0]]} to ${Math.min(...tied.map((i) => voters[i]))}.` };
      tied = byHeads;
    } else {
      // The single most influential delegate who voted for one of the tied options decides.
      const ranked = s.players.filter((p) => votes[p.id] && byHeads.includes(votes[p.id].option)).sort((a, b) => b.earned - a.earned);
      if (ranked.length && (ranked.length === 1 || ranked[0].earned > ranked[1].earned)) {
        const top = ranked[0];
        tiebreak = { rule: 'influence', text: `Deadlocked in points and in voices. The Charter turns to the most influential delegate: ${top.name} (${CHARACTERS[top.char].name}, ${top.earned} influence). Their side wins.` };
        tied = [votes[top.id].option];
      } else {
        tiebreak = { rule: 'charter', text: `A perfect deadlock. ${def.charterText}` };
        tied = [def.charter];
      }
    }
  }
  const all: Record<string, Vote | null> = {};
  for (const p of s.players) all[p.id] = votes[p.id] ?? null;
  return { era: e, votes: all, totals, voters, winner: tied[0], tiebreak };
}

function resolveCouncil(s: GameState, e: 1 | 2) {
  const votes = s.secret.votes;
  const rec: CouncilRecord = { ...tally(s, e, votes), notes: [] };
  // Alliances: delivered together, or broken at the ballot box.
  for (const [a, b] of s.secret.alliances) {
    const va = votes[a], vb = votes[b];
    const pa = player(s, a)!, pb = player(s, b)!;
    if (!va || !vb) continue;
    if (va.option === vb.option && va.option === rec.winner) {
      for (const [x, y] of [[pa, pb], [pb, pa]]) {
        const got = award(s, x, 1);
        notify(s, x.id, { kind: 'alliance', text: 'ALLIANCE DELIVERED', pp: got, lines: [`You and ${y.name} voted together, and won. +${got}`] });
      }
    } else if (va.option !== vb.option) {
      notify(s, a, { kind: 'alliance', text: 'BETRAYED?', lines: [`Your ally ${pb.name} voted the other way.`] });
      notify(s, b, { kind: 'alliance', text: 'BETRAYED?', lines: [`Your ally ${pa.name} voted the other way.`] });
    }
  }
  s.councils.push(rec);
  if (e === 1) s.branch = rec.winner === 'accept' ? 'A' : 'B';
  else s.second = (s.branch === 'A' ? (rec.winner === 'equal' ? 'A1' : 'A2') : (rec.winner === 'cooperate' ? 'B1' : 'B2')) as Second;
  s.phase = { kind: 'verdict', era: e };
  s.ready = [];
  s.secret.leans = {};
}

function resolveFinal(s: GameState) {
  s.finals = {};
  for (const p of s.players) s.finals[p.id] = s.secret.finals[p.id] ?? 'absent';
  const c = collective(s);
  s.result = { ...c, endings: Object.fromEntries(s.players.map((p) => [p.id, endingFor(s, p.id)])), alliances: s.secret.alliances.map(([a, b]) => [a, b]) };
  s.phase = { kind: 'ending' };
  s.ready = [];
}

// ---- endings ----------------------------------------------------------------------------

export interface Collective { outcome: string; name: string; text: string; weights: Record<string, number> }

/**
 * The shared outcome of the final decisions, weighted by what each delegate
 * brings: 1 + their remaining Influence Points + 1 for each ally who chose the same.
 */
export function collective(s: GameState): Collective {
  const sec = s.second ?? 'A1';
  const o = OUTCOMES[sec];
  const finals = s.finals ?? s.secret.finals;
  const weights: Record<string, number> = { [o.ids[0]]: 0, [o.ids[1]]: 0 };
  for (const p of s.players) {
    const c = finals[p.id];
    if (!c || c === 'absent') continue;
    const allies = alliesOf(s, p.id).filter((a) => finals[a] === c).length;
    weights[PUSHES[sec][c]] += 1 + p.pp + allies;
  }
  // Ties favour the harder outcome: peace has to be won, not defaulted into.
  const harder: Record<Second, string> = { A1: 'peace', A2: 'crushed', B1: 'empire', B2: 'crushed' };
  const outcome = weights[o.ids[0]] === weights[o.ids[1]] ? harder[sec] : weights[o.ids[0]] > weights[o.ids[1]] ? o.ids[0] : o.ids[1];
  return { outcome, name: o.names[outcome], text: o.text[outcome], weights };
}

export interface PersonalEnding extends EndingText {
  choice: string;
  lines: string[];
  /** One line for the everyone-board. */
  fate: string;
}

export function endingFor(s: GameState, pid: string): PersonalEnding {
  const p = player(s, pid)!;
  const sec = s.second ?? 'A1';
  const c = collective(s);
  const choice = (s.finals ?? s.secret.finals)[pid] ?? 'absent';
  const base = choice === 'absent' ? ABSENT : PERSONAL[sec][choice][c.outcome];
  const lines: string[] = [base.text];
  const ranks = [...s.players].sort((a, b) => b.earned - a.earned);
  const top = ranks[0]?.id === pid && s.players.length > 1;
  if (top) lines.push(`You were the most influential delegate aboard the Elysium (${p.earned} influence). People listened to you, and blamed you.`);
  else if (p.earned >= 10) lines.push(`With ${p.earned} influence, your voice carried further than most.`);
  else lines.push(`With only ${p.earned} influence, history recorded you in a footnote.`);
  const allies = alliesOf(s, pid);
  const finals = s.finals ?? s.secret.finals;
  if (allies.length) {
    const same = allies.filter((a) => finals[a] === choice).map((a) => player(s, a)!.name);
    const diff = allies.filter((a) => finals[a] !== choice).map((a) => player(s, a)!.name);
    if (same.length) lines.push(`${same.join(' and ')} stood with you to the end.`);
    if (diff.length) lines.push(`${diff.join(' and ')} — your ally — chose differently when it mattered.`);
  }
  const legacy = LEGACY_LINES.find(([id]) => p.done.includes(id));
  if (legacy) lines.push(legacy[1]);
  lines.push(CHAR_EPILOGUE[p.char]);
  return { ...base, choice, lines, fate: base.title };
}

// ---- views ---------------------------------------------------------------------------

/** What gets broadcast: secrets are stripped. */
export function publicView(s: GameState): GameState {
  return { ...s, secret: { votes: {}, leans: {}, talk: [], finals: {}, alliances: [], offers: [], allyRewarded: [], notices: {} } };
}

/** The secrets one player is allowed to know. */
export function privateView(s: GameState, pid: string): PrivateView {
  const p = player(s, pid);
  const sec = s.secret;
  let tally: Record<string, number> | null = null;
  if (p?.char === 'mimi' && s.phase.kind === 'council') {
    tally = {};
    for (const o of councilFor(s, s.phase.era).options) tally[o.id] = 0;
    for (const v of Object.values(sec.votes)) tally[v.option] += v.points;
  }
  return {
    id: pid,
    notices: sec.notices[pid] ?? [],
    allies: alliesOf(s, pid),
    offersIn: sec.offers.filter(([, b]) => b === pid).map(([a]) => a),
    offersOut: sec.offers.filter(([a]) => a === pid).map(([, b]) => b),
    // only while the Council sits: a vote from the last Council must never look like one cast in this one
    myVote: s.phase.kind === 'council' ? sec.votes[pid] ?? null : null,
    myFinal: sec.finals[pid] ?? null,
    tally,
  };
}

// ---- statuses ----------------------------------------------------------------------------

export function statusOf(s: GameState, pid: string): string {
  const done = s.ready.includes(pid);
  switch (s.phase.kind) {
    case 'lobby': return 'IN LOBBY';
    case 'intro': return done ? 'READY' : 'WATCHING';
    case 'explore': return done ? 'READY FOR COUNCIL' : 'PLAYING';
    case 'council': return done ? 'VOTING COMPLETED' : 'VOTING';
    case 'verdict': return done ? 'READY' : 'WATCHING';
    case 'final': return done ? 'DECISION MADE' : 'DECIDING';
    case 'ending': return 'FINISHED';
  }
}
