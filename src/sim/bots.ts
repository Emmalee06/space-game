import type { CharId } from '../content/characters';
import { CREATURES, NPC, npcPos, type NpcId } from '../content/npcs';
import { CHAPTERS, type Axis, type BallotOption } from '../content/scenario';
import {
  COUNCIL_SEATS, MAP_H, MAP_W, OBJ, SECTORS, SPAWNS, TILE, cell, consoleFor, dist, doorIdAt, roomAt, type SectorId,
} from '../world/map';
import { act, allied, alliesOf, ballotOpen, ballotVisible, optCost, optionsFor, playerOf, type Host } from './rules';
import type { Action, PlayerState } from './types';

/**
 * Characters played by the host when fewer than four people join. Bots walk
 * the ship on real paths, use the same actions as people (so every rule and
 * every piece of evidence applies to them), chase their own objective,
 * cooperate, scheme, and vote.
 */

const SPEED = 72;

interface Goal {
  kind: 'claim' | 'talk' | 'ally' | 'combo' | 'pump' | 'lab' | 'seat' | 'wander' | 'ability' | 'repair';
  x: number; y: number;
  npc?: NpcId;
  who?: string;
  sector?: SectorId;
  until: number;
}

interface Mind {
  id: string;
  path: [number, number][];
  goal: Goal | null;
  think: number;
  channelUntil: number;
  spoke: number;
  voteAt: number;
  openAt: number;
  chapter: number;
  talks: number;
  renegeAt: number;
  /** An action that finishes after a hold (claiming, repairing). */
  pending: { at: number; action: Action } | null;
}

/** Axis each character leans toward when voting. Not fixed: objectives and deals move it. */
const LEAN: Record<CharId, Partial<Record<Axis, number>>> = {
  vera: { military: 3, shared: 1 },
  mimi: { shared: 2, corporate: 1 },
  juno: { shared: 3, divided: -1 },
  nix: { divided: 2, corporate: 1, military: 1 },
};
/** How keen each character is on schemes and on alliances. */
const SCHEMING: Record<CharId, number> = { vera: 0.2, mimi: 0.25, juno: 0.1, nix: 0.65 };
const FRIENDLY: Record<CharId, number> = { vera: 0.6, mimi: 0.7, juno: 0.95, nix: 0.55 };

export class Bots {
  private minds = new Map<string, Mind>();

  constructor(private h: Host, private rand: () => number = Math.random) {
    for (const p of h.pub.players) if (p.bot) {
      this.minds.set(p.id, { id: p.id, path: [], goal: null, think: 0, channelUntil: 0, spoke: 0, voteAt: 0, openAt: 0, chapter: -1, talks: 0, renegeAt: 0, pending: null });
      const [x, y] = SPAWNS[p.seat % SPAWNS.length];
      h.pos[p.id] = { x, y, dir: 0, moving: false, at: Date.now() };
    }
  }

  get ids() { return [...this.minds.keys()]; }

  tick(now: number, dt: number) {
    const g = this.h.pub;
    for (const m of this.minds.values()) {
      const p = playerOf(this.h, m.id);
      if (!p) continue;
      if (!g.ready.includes(p.id) && (g.phase === 'intro' || g.phase === 'result')) this.do(p, { a: 'ready' }, now);
      this.answer(p, now);
      switch (g.phase) {
        case 'explore': this.explore(m, p, now, dt); break;
        case 'gather': this.gather(m, p, now, dt); break;
        case 'council': this.council(m, p, now); break;
        default: this.stand(p); break;
      }
    }
  }

  private do(p: PlayerState, a: Action, now: number) { return act(this.h, p.id, a, now); }

  private stand(p: PlayerState) { const ps = this.h.pos[p.id]; if (ps) ps.moving = false; }

  // ---- offers ---------------------------------------------------------------

  private answer(p: PlayerState, now: number) {
    const h = this.h;
    for (const pr of h.proposals.filter((x) => x.to === p.id)) {
      if (now - pr.at < 1200) continue;
      const yes = this.rand() < FRIENDLY[p.char] || h.secret[p.id].objective === 'alliance2' || h.secret[p.id].objective === 'codev';
      this.do(p, { a: 'answer', from: pr.from, yes }, now);
    }
    for (const off of h.comboOffers.filter((x) => x.to === p.id)) {
      if (now - off.at < 1500) continue;
      const mine = 100 - (off.split ?? 50);
      const need = p.char === 'nix' ? 50 : p.char === 'juno' ? 30 : 40;
      this.do(p, { a: 'comboAnswer', from: off.from, yes: mine >= need }, now);
    }
  }

  // ---- explore --------------------------------------------------------------

  private explore(m: Mind, p: PlayerState, now: number, dt: number) {
    const h = this.h, g = h.pub;
    if (m.chapter !== g.chapter) { m.chapter = g.chapter; m.pending = null; m.goal = null; m.path = []; m.talks = 0; m.renegeAt = 0; }
    if (m.pending && now >= m.pending.at) { const a = m.pending.action; m.pending = null; this.do(p, a, now); }
    if (now < m.channelUntil) { this.stand(p); return; }
    // Secretly break a deal before the council, sometimes.
    const deal = g.alliances.find((a) => a.used && !a.settled && (a.a === p.id || a.b === p.id));
    if (deal && !m.renegeAt) m.renegeAt = this.rand() < (p.char === 'nix' ? 0.45 : h.secret[p.id].objective === 'betray' ? 0.9 : 0.08) ? now + 15_000 + this.rand() * 20_000 : -1;
    if (deal && m.renegeAt > 0 && now > m.renegeAt) { this.do(p, { a: 'renege', partner: deal.a === p.id ? deal.b : deal.a }, now); m.renegeAt = -1; }

    if (!m.goal || now > m.goal.until) { m.goal = this.choose(m, p, now); m.path = []; }
    const goal = m.goal;
    if (!goal) { this.stand(p); return; }
    // Moving targets
    if (goal.kind === 'talk' && goal.npc) { const n = NPC[goal.npc]; if (!n.terminal) { const [x, y] = npcPos(n, (now - g.epoch) / 1000); if (dist(x, y, goal.x, goal.y) > 24) { goal.x = x; goal.y = y; m.path = []; } } }
    if ((goal.kind === 'ally' || goal.kind === 'combo') && goal.who) { const q = h.pos[goal.who]; if (q && dist(q.x, q.y, goal.x, goal.y) > 24) { goal.x = q.x; goal.y = q.y; m.path = []; } }
    const ps = h.pos[p.id];
    const reach = goal.kind === 'talk' ? 40 : goal.kind === 'ally' || goal.kind === 'combo' ? 44 : 14;
    if (dist(ps.x, ps.y, goal.x, goal.y) <= reach) { this.stand(p); this.arrive(m, p, goal, now); return; }
    if (!m.path.length) m.path = findPath(ps.x, ps.y, goal.x, goal.y, this.openDoors(p, now));
    if (!m.path.length) { m.goal = null; this.stand(p); return; }
    this.step(p, m, dt, now);
  }

  private openDoors(p: PlayerState, now: number) {
    const g = this.h.pub;
    const open = new Set(Object.entries(g.doors).filter(([, t]) => t > now).map(([k]) => k));
    const locked = new Set(['archive', ...g.locks].filter((d) => !open.has(d)));
    void p;
    return locked;
  }

  private step(p: PlayerState, m: Mind, dt: number, now: number) {
    const ps = this.h.pos[p.id];
    let budget = SPEED * dt;
    while (budget > 0 && m.path.length) {
      const [tx, ty] = m.path[0];
      const d = dist(ps.x, ps.y, tx, ty);
      if (d <= budget) { ps.x = tx; ps.y = ty; budget -= d; m.path.shift(); continue; }
      const dx = (tx - ps.x) / d, dy = (ty - ps.y) / d;
      ps.x += dx * budget; ps.y += dy * budget;
      ps.dir = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 1 : 2) : dy < 0 ? 3 : 0;
      budget = 0;
    }
    ps.moving = true;
    ps.at = now;
  }

  /** Pick what to do next. */
  private choose(m: Mind, p: PlayerState, now: number): Goal | null {
    const h = this.h, g = h.pub, s = h.secret[p.id];
    const until = now + 14_000;
    const r = this.rand();
    // Fix the pump (anyone, Mimi first).
    if (g.pumpDown && (p.char === 'mimi' || r < 0.25)) { const o = OBJ.relaycore; return { kind: 'pump', x: o.x, y: o.y + 12, until }; }
    // Team up when there is a team-up waiting.
    const al = g.alliances.find((a) => !a.used && a.combo && (a.a === p.id || a.b === p.id));
    if (al && r < 0.6) { const q = al.a === p.id ? al.b : al.a; const qp = h.pos[q]; if (qp) return { kind: 'combo', who: q, x: qp.x, y: qp.y, until }; }
    // Sometimes people come first.
    if (m.talks < 4 && this.rand() < (p.char === 'juno' ? 0.55 : p.char === 'nix' ? 0.4 : 0.3)) { const t = this.talkGoal(p, now, until); if (t) return t; }
    // Unclaimed sectors, the ones you'd use best first.
    const free = SECTORS.filter((x) => !g.sectors[x.id].owner && !(x.id === 'relay' && g.pumpDown));
    const held = SECTORS.filter((x) => g.sectors[x.id].owner === p.id).length;
    const want = this.wantedSectors(p);
    const pick = free.sort((a, b) => Number(want.includes(b.id)) - Number(want.includes(a.id)))[0];
    if (pick && (held < 2 || r < 0.3)) { const o = consoleFor(pick.id); return { kind: 'claim', sector: pick.id, x: o.x, y: o.y + 12, until }; }
    // Take from someone (Vera overpowers; anyone takes from a leader sometimes).
    const theirs = SECTORS.filter((x) => { const o = g.sectors[x.id].owner; return o && o !== p.id && !allied(h, p.id, o) && !(s.objective === 'protect' && o === s.rival); });
    const leader = g.players.filter((q) => q.id !== p.id).map((q) => ({ q, n: SECTORS.filter((x) => g.sectors[x.id].owner === q.id).length })).sort((a, b) => b.n - a.n)[0];
    const crowded = leader && leader.n >= held + 2;
    if (theirs.length && r < (p.char === 'vera' ? 0.45 : crowded ? 0.5 : 0.18) && g.tension < 70) {
      if (crowded) theirs.sort((a, b) => Number(g.sectors[b.id].owner === leader.q.id) - Number(g.sectors[a.id].owner === leader.q.id));
      const t = crowded ? theirs[0] : theirs.sort((a, b) => Number(want.includes(b.id)) - Number(want.includes(a.id)))[0];
      const o = consoleFor(t.id);
      return { kind: p.char === 'nix' && (p.cd.sabotage ?? 0) <= now && this.rand() < 0.3 ? 'ability' : 'claim', sector: t.id, x: o.x, y: o.y + 12, until };
    }
    if (p.char === 'mimi' && !g.projects.some((x) => x.owner === p.id && x.state === 'running') && !g.locks.includes('am2') && r < 0.5) { const o = OBJ.lab; return { kind: 'lab', x: o.x, y: o.y + 12, until }; }
    // Alliances
    const strangers = g.players.filter((q) => q.id !== p.id && !allied(h, p.id, q.id) && h.pos[q.id]);
    if (strangers.length && r < FRIENDLY[p.char] * 0.6 && alliesOf(h, p.id).length < 2) {
      const q = strangers[Math.floor(this.rand() * strangers.length)];
      return { kind: 'ally', who: q.id, x: h.pos[q.id].x, y: h.pos[q.id].y, until: now + 10_000 };
    }
    // Talk to someone with something worth saying.
    if (m.talks < 4) { const t = this.talkGoal(p, now, until); if (t) return t; }
    const rooms = ['comms', 'bridge', 'engineering', 'research', 'security', 'quarters'];
    const rr = rooms[Math.floor(this.rand() * rooms.length)];
    const o = Object.values(OBJ).find((x) => x.room === rr)!;
    return { kind: 'wander', x: o.x, y: o.y + 16, until: now + 8000 };
  }

  private talkGoal(p: PlayerState, now: number, until: number): Goal | null {
    const g = this.h.pub, s = this.h.secret[p.id];
    const npcs = [...CREATURES, NPC.lab, NPC.relaycore]
      .map((n) => ({ n, v: Math.max(0, ...optionsFor(n.id, p, g.chapter, g.flags, s.rap).map((o) => this.optScore(p, n.id, o.id))) }))
      .filter((x) => x.v > 0.5 && this.reachable(x.n.id, now));
    if (!npcs.length) return null;
    // Weighted by how much they'd like what's on offer.
    let r = this.rand() * npcs.reduce((a, x) => a + x.v, 0);
    const n = (npcs.find((x) => (r -= x.v) <= 0) ?? npcs[0]).n;
    const [x, y] = n.terminal ? [OBJ[n.terminal].x, OBJ[n.terminal].y + 12] : npcPos(n, (now - g.epoch) / 1000);
    return { kind: 'talk', npc: n.id, x, y, until };
  }

  private reachable(npc: NpcId, now: number) {
    const n = NPC[npc];
    if (n.room === 'archive') return (this.h.pub.doors.archive ?? 0) > now;
    if (n.room === 'observation' && this.h.pub.locks.includes('ta2')) return false;
    if (n.room === 'research' && this.h.pub.locks.includes('am2')) return false;
    return true;
  }

  private wantedSectors(p: PlayerState): SectorId[] {
    const o = this.h.secret[p.id].objective;
    if (o === 'zones2') return ['grid', 'lanes'];
    if (o === 'depend') return ['relay', 'shipyards'];
    if (o === 'exclusive') return ['mines'];
    if (p.char === 'vera') return ['grid', 'lanes'];
    if (p.char === 'mimi') return ['shipyards', 'mines'];
    if (p.char === 'juno') return ['relay', 'mines'];
    return ['relay', 'lanes'];
  }

  /** How much a bot wants to pick a dialogue option. ≤0 = never. */
  private optScore(p: PlayerState, npc: NpcId, optId: string): number {
    const h = this.h, g = h.pub, s = h.secret[p.id];
    const o = optionsFor(npc, p, g.chapter, g.flags, s.rap).find((x) => x.id === optId);
    if (!o) return 0;
    const e = o.effect ?? {};
    const cost = optCost(o, p.char);
    if (cost > p.influence) return 0;
    if (o.id === 'ask') return h.mem[npc]?.length ? 2 : 0.2;
    if (e.scheme || e.special === 'zip_forge') return s.schemes > 0 ? SCHEMING[p.char] * 6 - cost * 0.2 : 0;
    if (e.special === 'gum_fund') return p.char === 'nix' || p.char === 'mimi' ? 3 : 1;
    if (e.special === 'project_start') return p.char === 'mimi' ? 4 : 1;
    if (e.special === 'project_restore') return g.projects.some((x) => x.state === 'failed') ? 4 : 0;
    if (e.special === 'whale_gift') return 0;
    let v = 1;
    if (e.intel) v += 2;
    if (e.influence) v += e.influence / 3;
    if (e.rap && e.rap > 0) v += s.objective === 'loyal3' ? 3 : 1;
    if (e.support) v += e.support;
    if (e.tension) v += (e.tension < 0 ? 1 : -1) * (s.objective === 'calm' || p.char === 'juno' ? 1.5 : 0.3);
    if (o.once) v += 0.5;
    return v - cost * 0.15;
  }

  private arrive(m: Mind, p: PlayerState, goal: Goal, now: number) {
    const h = this.h, g = h.pub;
    m.goal = null;
    switch (goal.kind) {
      case 'claim': {
        const sec = g.sectors[goal.sector!];
        if (sec.owner && p.char === 'nix' && (p.cd.disguise ?? 0) <= now) this.do(p, { a: 'ability', ability: 'disguise' }, now);
        if (sec.owner && sec.owner !== p.id && p.char === 'vera' && (p.cd.overpower ?? 0) <= now && this.rand() < 0.7) { this.do(p, { a: 'ability', ability: 'overpower', sector: goal.sector }, now); break; }
        m.channelUntil = now + (sec.owner ? 4500 : 2000);
        m.pending = { at: m.channelUntil, action: { a: 'claim', sector: goal.sector! } };
        break;
      }
      case 'ability': {
        if ((p.cd.disguise ?? 0) <= now && this.rand() < 0.6) this.do(p, { a: 'ability', ability: 'disguise' }, now);
        this.do(p, { a: 'ability', ability: 'sabotage', sector: goal.sector }, now);
        break;
      }
      case 'pump':
        m.channelUntil = now + (p.char === 'mimi' ? 1500 : 7000);
        m.pending = { at: m.channelUntil, action: { a: 'repair', pump: true } };
        break;
      case 'lab': this.talkTo(p, 'lab', now, 'start'); break;
      case 'talk': this.talkTo(p, goal.npc!, now); m.talks++; m.channelUntil = now + 1500; break;
      case 'ally': if (goal.who && !allied(h, p.id, goal.who)) this.do(p, { a: 'propose', to: goal.who }, now); m.channelUntil = now + 1500; break;
      case 'combo': {
        if (!goal.who) break;
        const split = p.char === 'nix' ? 60 : p.char === 'juno' ? 40 : 50;
        const q = playerOf(h, goal.who);
        if (q?.bot) {
          // Two bots agree on the spot.
          this.do(p, { a: 'combo', partner: goal.who, split }, now);
          this.do(q, { a: 'comboAnswer', from: p.id, yes: true }, now);
        } else this.do(p, { a: 'combo', partner: goal.who, split }, now);
        m.channelUntil = now + 2000;
        break;
      }
      default: break;
    }
    // Shield an ally standing nearby, or yourself when holding a lot.
    if (p.char === 'vera' && (p.cd.shield ?? 0) <= now && this.rand() < 0.3) this.do(p, { a: 'ability', ability: 'shield' }, now);
  }

  private talkTo(p: PlayerState, npc: NpcId, now: number, force?: string) {
    const h = this.h, g = h.pub, s = h.secret[p.id];
    const opts = optionsFor(npc, p, g.chapter, g.flags, s.rap);
    const scored = opts.map((o) => ({ o, v: force && o.id === force ? 99 : this.optScore(p, npc, o.id) })).filter((x) => x.v > 0).sort((a, b) => b.v - a.v);
    const pick = scored[0]?.o;
    if (!pick) return;
    let target: string | undefined;
    if (pick.target) {
      const others = g.players.filter((q) => q.id !== p.id && !(s.objective === 'protect' && q.id === s.rival));
      const enemies = others.filter((q) => !allied(h, p.id, q.id));
      target = (enemies.length ? enemies : others).sort((a, b) => b.influence - a.influence)[0]?.id;
      if (!target) return;
    }
    // The deceptive one covers his face first.
    if ((pick.effect?.scheme || pick.effect?.special === 'zip_forge') && p.char === 'nix' && (p.cd.disguise ?? 0) <= now) this.do(p, { a: 'ability', ability: 'disguise' }, now);
    this.do(p, { a: 'talk', npc, opt: pick.id, req: 0, target }, now);
  }

  // ---- council --------------------------------------------------------------

  private gather(m: Mind, p: PlayerState, now: number, dt: number) {
    const h = this.h;
    const [sx, sy] = COUNCIL_SEATS[p.seat % COUNCIL_SEATS.length];
    const ps = h.pos[p.id];
    if (p.seated) { this.stand(p); return; }
    if (roomAt(ps.x, ps.y)?.id === 'council' && dist(ps.x, ps.y, sx, sy) < 20) { this.do(p, { a: 'sit' }, now); this.stand(p); return; }
    if (!m.goal || m.goal.kind !== 'seat') { m.goal = { kind: 'seat', x: sx, y: sy, until: now + 20_000 }; m.path = []; }
    if (!m.path.length) m.path = findPath(ps.x, ps.y, sx, sy, this.openDoors(p, now));
    if (!m.path.length) { ps.x = sx; ps.y = sy; return; }
    this.step(p, m, dt, now);
  }

  private council(m: Mind, p: PlayerState, now: number) {
    const h = this.h, g = h.pub, meet = g.meeting, s = h.secret[p.id];
    const [sx, sy] = COUNCIL_SEATS[p.seat % COUNCIL_SEATS.length];
    const ps = h.pos[p.id];
    ps.x = sx; ps.y = sy; ps.moving = false;
    if (!meet || !ballotOpen(h, p)) { m.spoke = 0; m.voteAt = 0; m.openAt = 0; return; }
    if (!m.openAt) m.openAt = now;
    if (!m.voteAt) m.voteAt = m.openAt + 5000 + this.rand() * 9000;
    const ballot = CHAPTERS[g.chapter].ballot.filter((o) => ballotVisible(o, p.char, s.intel));
    const best = this.prefer(p, ballot);
    const said = meet.statements.filter((x) => x.by === p.id);
    const step = m.openAt + 1500 + m.spoke * 2500 + p.seat * 700;
    if (now > step && m.spoke < 3 && said.length < 3) {
      m.spoke++;
      if (!said.some((x) => x.kind === 'propose') && best && (s.objective === 'convince' || this.rand() < 0.7)) { this.do(p, { a: 'state', kind: 'propose', opt: best.id }, now); return; }
      const accused = meet.statements.find((x) => x.kind === 'accuse' && x.target === p.id);
      if (accused && !said.some((x) => x.kind === 'defend')) { this.do(p, { a: 'state', kind: 'defend' }, now); return; }
      const ev = s.evidence.find((e) => e.actor && e.actor !== p.id && !playerOf(h, e.actor)?.exposed);
      if (ev && !said.some((x) => x.kind === 'accuse') && (p.char !== 'nix' || s.objective === 'expose')) { this.do(p, { a: 'state', kind: 'accuse', target: ev.actor! }, now); return; }
      const props = meet.statements.filter((x) => x.kind === 'propose' && x.by !== p.id);
      const ally = props.find((x) => allied(h, p.id, x.by));
      if (ally) { this.do(p, { a: 'state', kind: 'support', target: ally.by }, now); return; }
      const rival = props.find((x) => x.opt !== best?.id && !allied(h, p.id, x.by));
      if (rival && this.rand() < 0.5) { this.do(p, { a: 'state', kind: 'oppose', target: rival.by }, now); return; }
    }
    if (!p.voted && now > m.voteAt && best) {
      const ev = s.evidence.find((e) => e.actor && e.actor !== p.id);
      this.do(p, { a: 'vote', opt: best.id, accuse: s.accuse ?? (ev?.actor ?? null) }, now);
    }
  }

  /** Which option a bot backs: its leanings, its objective, its holdings, its friends. */
  private prefer(p: PlayerState, ballot: BallotOption[]): BallotOption | undefined {
    const h = this.h, g = h.pub, s = h.secret[p.id];
    const lean = { ...LEAN[p.char] };
    if (s.objective === 'calm') lean.shared = (lean.shared ?? 0) + 3;
    if (s.gumPromise === g.chapter) lean.corporate = (lean.corporate ?? 0) + 4;
    if (s.grubBacking) lean.military = (lean.military ?? 0) + 2;
    const props = g.meeting?.statements.filter((x) => x.kind === 'propose') ?? [];
    const score = (o: BallotOption) => {
      let v = 0;
      for (const [k, n] of Object.entries(o.axis) as [Axis, number][]) v += (lean[k] ?? 0) * n;
      if (o.sectorBonus && g.sectors[o.sectorBonus[0]].owner === p.id) v += 3;
      if (o.voterBonus) v += 0.8;
      if (o.charBonus?.[0] === p.char) v += 3;
      if (o.tension < 0 && g.tension > 60) v += 3;
      if (s.proposed === o.id) v += 3;
      for (const pr of props) if (pr.opt === o.id && allied(h, p.id, pr.by)) v += 2.5;
      if (s.objective === 'swing') v += props.filter((x) => x.opt === o.id).length * 2;
      return v + this.rand() * 1.5;
    };
    return [...ballot].sort((a, b) => score(b) - score(a))[0];
  }
}

// ---------------------------------------------------------------------------
// Paths: BFS over tiles, then string-pulled to a few waypoints.
// ---------------------------------------------------------------------------

function walkable(tx: number, ty: number, locked: ReadonlySet<string>) {
  const c = cell(tx, ty);
  if (c === 0) return false;
  if (c === 2 || c === 3) { const id = doorIdAt(tx, ty); if (id && locked.has(id)) return false; }
  return true;
}

const SOLID_TILES = (() => {
  const s = new Set<number>();
  for (const o of Object.values(OBJ)) {
    if (!o.cw) continue;
    for (let y = Math.floor((o.y - o.ch) / TILE); y <= Math.floor((o.y - 1) / TILE); y++)
      for (let x = Math.floor((o.x - o.cw / 2) / TILE); x <= Math.floor((o.x + o.cw / 2 - 1) / TILE); x++) s.add(y * MAP_W + x);
  }
  return s;
})();

export function findPath(x0: number, y0: number, x1: number, y1: number, locked: ReadonlySet<string>): [number, number][] {
  const sx = Math.floor(x0 / TILE), sy = Math.floor(y0 / TILE);
  let gx = Math.floor(x1 / TILE), gy = Math.floor(y1 / TILE);
  const ok = (x: number, y: number) => walkable(x, y, locked) && !SOLID_TILES.has(y * MAP_W + x);
  if (!ok(gx, gy)) {
    // Nearest open tile to the goal.
    let best = -1, bd = 1e9;
    for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) { const x = gx + dx, y = gy + dy; if (ok(x, y) && dx * dx + dy * dy < bd) { bd = dx * dx + dy * dy; best = y * MAP_W + x; } }
    if (best < 0) return [];
    gx = best % MAP_W; gy = Math.floor(best / MAP_W);
  }
  const start = sy * MAP_W + sx, goal = gy * MAP_W + gx;
  const prev = new Int32Array(MAP_W * MAP_H).fill(-1);
  prev[start] = start;
  const q = [start];
  for (let i = 0; i < q.length && prev[goal] < 0; i++) {
    const c = q[i], cx = c % MAP_W, cy = Math.floor(c / MAP_W);
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = cx + dx, ny = cy + dy, n = ny * MAP_W + nx;
      if (nx < 0 || ny < 0 || nx >= MAP_W || ny >= MAP_H || prev[n] >= 0) continue;
      if (!ok(nx, ny) && n !== start) continue;
      prev[n] = c; q.push(n);
    }
  }
  if (prev[goal] < 0) return [];
  const tiles: number[] = [];
  for (let c = goal; c !== start; c = prev[c]) tiles.push(c);
  tiles.reverse();
  const pts: [number, number][] = tiles.map((c) => [(c % MAP_W) * TILE + 8, Math.floor(c / MAP_W) * TILE + 10]);
  // Keep turns only.
  const out: [number, number][] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], c = pts[i + 1];
    if (!a || !c || (b[0] - a[0]) * (c[1] - b[1]) !== (b[1] - a[1]) * (c[0] - b[0])) out.push(b);
  }
  out.push([x1, y1].map((v, k) => (k === 0 ? Math.max(gx * TILE + 3, Math.min(gx * TILE + 13, v)) : Math.max(gy * TILE + 4, Math.min(gy * TILE + 13, v)))) as [number, number]);
  return out;
}

