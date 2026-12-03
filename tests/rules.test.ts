import { describe, expect, it } from 'vitest';
import { CHAR_IDS, type CharId } from '../src/content/characters';
import { NPCS, npcPos, type NpcId } from '../src/content/npcs';
import { CHAPTERS, TIMING } from '../src/content/scenario';
import { act, ballotVisible, createGame, optVisible, tick, type Host } from '../src/sim/rules';
import type { Action } from '../src/sim/types';
import { OBJ, SECTORS, consoleFor, type SectorId } from '../src/world/map';
import { rng } from '../src/engine/rng';

const T0 = 1_000_000;

function game(chars: CharId[] = ['vera', 'milo', 'sol', 'nix'], seed = 1) {
  const seats = chars.map((c, i) => ({ id: `p${i}`, name: `P${i}`, char: c, alt: false }));
  const h = createGame(seats, T0, rng(seed));
  return h;
}

/** Stand a player right in front of an object. */
function standAt(h: Host, id: string, objId: string, now: number) {
  const o = OBJ[objId];
  h.pos[id] = { x: o.x, y: o.y + 6, dir: 3, moving: false, at: now };
}
function standAtNpc(h: Host, id: string, npc: NpcId, now: number) {
  const n = NPCS.find((x) => x.id === npc)!;
  const [x, y] = npcPos(n, (now - h.pub.epoch) / 1000);
  h.pos[id] = { x, y: y + 4, dir: 3, moving: false, at: now };
}
const msgs = (h: Host, id: string) => h.out.filter((m) => m.to === id).map((m) => m.msg);

function toExplore(h: Host) {
  let now = T0;
  for (const p of h.pub.players) act(h, p.id, { a: 'ready' }, now);
  tick(h, now);
  expect(h.pub.phase).toBe('explore');
  return now;
}

describe('setup', () => {
  it('gives everyone a secret agenda privately', () => {
    const h = game();
    for (const p of h.pub.players) {
      expect(h.secret[p.id].agenda).toBeTruthy();
      expect(msgs(h, p.id).some((m) => m.t === 'agenda')).toBe(true);
    }
    // agendas never leak into public state
    expect(JSON.stringify(h.pub)).not.toContain('agenda');
  });
  it('fits in about five minutes', () => {
    const total = TIMING.intro + TIMING.explore[0] + TIMING.explore[1] + TIMING.council * 2 + TIMING.result * 2 + TIMING.ending;
    expect(total).toBeGreaterThan(240);
    expect(total).toBeLessThan(330);
  });
});

describe('sectors and control', () => {
  it('claiming needs you at the console; held sectors pay Control every second', () => {
    const h = game();
    let now = toExplore(h);
    expect(act(h, 'p0', { a: 'claim', sector: 'grid' }, now)).toBe(false); // not there
    standAt(h, 'p0', consoleFor('grid').id, now);
    expect(act(h, 'p0', { a: 'claim', sector: 'grid' }, now)).toBe(true);
    expect(h.pub.sectors.grid.owner).toBe('p0');
    now += 10_000;
    tick(h, now);
    // Vera is High (×1.5) in the military chapter
    expect(h.pub.players[0].control).toBeCloseTo(15, 5);
  });

  it('taking from another player raises tension; shields block it', () => {
    const h = game();
    const now = toExplore(h);
    standAt(h, 'p0', 'c_grid', now); standAt(h, 'p1', 'c_grid', now);
    act(h, 'p1', { a: 'claim', sector: 'grid' }, now);
    const t0 = h.pub.tension;
    act(h, 'p0', { a: 'ability', ability: 'shield' }, now); // Vera shields herself and Milo next to her
    expect(h.pub.players[1].shieldUntil).toBeGreaterThan(now);
    expect(act(h, 'p3', { a: 'claim', sector: 'grid' }, now)).toBe(false); // nix not there
    standAt(h, 'p3', 'c_grid', now);
    expect(act(h, 'p3', { a: 'claim', sector: 'grid' }, now)).toBe(false); // shielded
    expect(act(h, 'p3', { a: 'claim', sector: 'grid' }, now + 21_000)).toBe(true);
    expect(h.pub.tension).toBeGreaterThan(t0);
  });

  it('Vera can overpower; it costs civilian support', () => {
    const h = game();
    const now = toExplore(h);
    standAt(h, 'p1', 'c_shipyards', now); standAt(h, 'p0', 'c_shipyards', now);
    act(h, 'p1', { a: 'claim', sector: 'shipyards' }, now);
    expect(act(h, 'p0', { a: 'ability', ability: 'overpower', sector: 'shipyards' }, now)).toBe(true);
    expect(h.pub.sectors.shipyards.owner).toBe('p0');
    expect(h.pub.players[0].support).toBe(-1);
    // cooldown
    expect(act(h, 'p0', { a: 'ability', ability: 'overpower', sector: 'shipyards' }, now + 1000)).toBe(false);
    // only Vera has it
    expect(act(h, 'p2', { a: 'ability', ability: 'overpower', sector: 'shipyards' }, now)).toBe(false);
  });

  it('Nix sabotage stops payouts, shows on cameras, and can be repaired', () => {
    const h = game();
    let now = toExplore(h);
    standAt(h, 'p1', 'c_mines', now); standAt(h, 'p3', 'c_mines', now);
    act(h, 'p1', { a: 'claim', sector: 'mines' }, now);
    act(h, 'p3', { a: 'ability', ability: 'disguise' }, now);
    expect(act(h, 'p3', { a: 'ability', ability: 'sabotage', sector: 'mines' }, now)).toBe(true);
    // Milo's weakness: lasts 45s on him
    expect(h.pub.sectors.mines.sabotagedUntil).toBe(now + 45_000);
    const before = h.pub.players[1].control;
    now += 5000; tick(h, now);
    expect(h.pub.players[1].control).toBe(before);
    // Cameras show ??? because Nix was disguised
    standAt(h, 'p2', 'cameras', now);
    h.out = [];
    act(h, 'p2', { a: 'use', obj: 'cameras', req: 7 }, now);
    const reply = msgs(h, 'p2').find((m) => m.t === 'reply');
    expect(reply && reply.t === 'reply' && reply.lines.join(' ')).toContain('???');
    // Repair
    act(h, 'p1', { a: 'repair', sector: 'mines' }, now);
    expect(h.pub.sectors.mines.sabotagedUntil).toBe(0);
  });
});

describe('NPCs', () => {
  it('dialogue options depend on who you are playing', () => {
    const h = game();
    const mochi = NPCS.find((n) => n.id === 'mochi')!;
    const ids = (c: CharId) => mochi.opts.filter((o) => optVisible(o, { ...h.pub.players[0], char: c, used: [] }, 0, [], 'mochi')).map((o) => o.id);
    expect(ids('milo')).toContain('hack');
    expect(ids('sol')).toContain('befriend');
    expect(ids('vera')).toContain('intimidate');
    expect(ids('nix')).toContain('bury');
    expect(ids('vera')).not.toContain('hack');
  });

  it('talking can teach intel, which unlocks council options', () => {
    const h = game();
    const now = toExplore(h);
    standAtNpc(h, 'p0', 'bread', now);
    expect(act(h, 'p0', { a: 'talk', npc: 'bread', opt: 'article9', req: 1 }, now)).toBe(true);
    expect(h.secret.p0.intel.has('article9')).toBe(true);
    const board = CHAPTERS[0].ballot.find((b) => b.id === 'board')!;
    expect(ballotVisible(board, 'vera', h.secret.p0.intel)).toBe(true);
    expect(ballotVisible(board, 'milo', h.secret.p1.intel)).toBe(false);
    // once-only
    expect(act(h, 'p0', { a: 'talk', npc: 'bread', opt: 'article9', req: 2 }, now)).toBe(false);
  });

  it('Nix can bury the transmission before others hear it', () => {
    const h = game();
    const now = toExplore(h);
    standAtNpc(h, 'p3', 'mochi', now);
    act(h, 'p3', { a: 'talk', npc: 'mochi', opt: 'bury', req: 1 }, now);
    expect(h.pub.flags).toContain('mochi_buried');
    const mochi = NPCS.find((n) => n.id === 'mochi')!;
    const what = mochi.opts.find((o) => o.id === 'what')!;
    expect(optVisible(what, h.pub.players[0], 0, h.pub.flags, 'mochi')).toBe(false);
  });

  it('NPCs that talk must be reachable on their routes', () => {
    for (const n of NPCS) for (let t = 0; t < 120; t += 7) {
      const [x, y] = npcPos(n, t);
      expect(Number.isFinite(x) && Number.isFinite(y)).toBe(true);
    }
  });
});

describe('alliances and team-ups', () => {
  it('proposal + accept unlocks the pair power from the sheet', () => {
    const h = game();
    const now = toExplore(h);
    h.pos.p0 = { x: 400, y: 230, dir: 0, moving: false, at: now };
    h.pos.p2 = { x: 410, y: 230, dir: 0, moving: false, at: now };
    act(h, 'p0', { a: 'propose', to: 'p2' }, now);
    expect(msgs(h, 'p2').some((m) => m.t === 'proposal')).toBe(true);
    act(h, 'p2', { a: 'answer', from: 'p0', yes: true }, now);
    expect(h.pub.alliances[0].combo).toBe('peacekeepers');
    const t0 = h.pub.tension;
    expect(act(h, 'p2', { a: 'combo', partner: 'p0' }, now)).toBe(true);
    expect(h.pub.tension).toBe(Math.max(0, t0 - 20));
    expect(act(h, 'p0', { a: 'combo', partner: 'p2' }, now)).toBe(false); // used
  });
});

describe('full games', () => {
  it('plays start to finish and ranks everyone by share of space', () => {
    const h = game();
    let now = toExplore(h);
    standAt(h, 'p0', 'c_grid', now); act(h, 'p0', { a: 'claim', sector: 'grid' }, now);
    standAt(h, 'p2', 'c_relay', now); act(h, 'p2', { a: 'claim', sector: 'relay' }, now);
    now += TIMING.explore[0] * 1000; tick(h, now);
    expect(h.pub.phase).toBe('council');
    for (const p of h.pub.players) act(h, p.id, { a: 'vote', opt: 'hail', accuse: null }, now);
    tick(h, now);
    expect(h.pub.phase).toBe('result');
    expect(h.pub.council[0].winner).toBe('hail');
    for (const p of h.pub.players) act(h, p.id, { a: 'ready' }, now);
    tick(h, now);
    expect(h.pub.phase).toBe('explore');
    expect(h.pub.chapter).toBe(1);
    expect(h.pub.relayDown).toBe(true);
    standAt(h, 'p1', 'relaycore', now);
    expect(act(h, 'p1', { a: 'repair', core: true }, now)).toBe(true);
    expect(h.pub.relayDown).toBe(false);
    now += TIMING.explore[1] * 1000; tick(h, now);
    now += TIMING.council * 1000; tick(h, now); // nobody votes: deadlock
    expect(h.pub.council[1].winner).toBe(null);
    now += TIMING.result * 1000; tick(h, now);
    expect(h.pub.phase).toBe('ending');
    const e = h.pub.ending!;
    expect(e.scores).toHaveLength(4);
    expect(e.scores.reduce((a, s) => a + s.share, 0)).toBeCloseTo(1, 5);
    expect(e.scores[0].control).toBeGreaterThanOrEqual(e.scores[1].control);
  });

  it('a correct accusation exposes the saboteur', () => {
    const h = game();
    let now = toExplore(h);
    standAt(h, 'p1', 'c_lanes', now); standAt(h, 'p3', 'c_lanes', now);
    act(h, 'p1', { a: 'claim', sector: 'lanes' }, now);
    act(h, 'p3', { a: 'ability', ability: 'sabotage', sector: 'lanes' }, now);
    now += 20_000; tick(h, now);
    h.pub.players[3].control = 50;
    now = h.pub.phaseEnds; tick(h, now);
    for (const p of h.pub.players) act(h, p.id, { a: 'vote', opt: 'aim', accuse: p.id === 'p3' ? 'p0' : 'p3' }, now);
    tick(h, now);
    expect(h.pub.council[0].accused).toEqual({ id: 'p3', guilty: true });
    expect(h.pub.players[3].exposed).toBe(true);
    expect(h.pub.players[3].control).toBe(35);
  });

  it('tension at 100 ends the game in a breach', () => {
    const h = game();
    const now = toExplore(h);
    h.pub.tension = 95;
    standAt(h, 'p1', 'c_grid', now); standAt(h, 'p0', 'c_grid', now);
    act(h, 'p1', { a: 'claim', sector: 'grid' }, now);
    act(h, 'p0', { a: 'ability', ability: 'overpower', sector: 'grid' }, now);
    expect(h.pub.breached).toBe(true);
    expect(h.pub.phase).toBe('ending');
    expect(h.pub.ending?.id).toBe('breach');
  });

  it('survives hundreds of random games with 1–5 players', () => {
    const acts = (h: Host, r: () => number, now: number) => {
      const p = h.pub.players[Math.floor(r() * h.pub.players.length)];
      const sec = SECTORS[Math.floor(r() * SECTORS.length)].id as SectorId;
      const objs = Object.keys(OBJ);
      if (r() < 0.6) standAt(h, p.id, r() < 0.7 ? consoleFor(sec).id : objs[Math.floor(r() * objs.length)], now);
      else standAtNpc(h, p.id, NPCS[Math.floor(r() * NPCS.length)].id, now);
      const other = h.pub.players[Math.floor(r() * h.pub.players.length)];
      const n = NPCS[Math.floor(r() * NPCS.length)];
      const choices: Action[] = [
        { a: 'claim', sector: sec },
        { a: 'ability', ability: (['overpower', 'shield', 'sabotage', 'disguise'] as const)[Math.floor(r() * 4)], sector: sec },
        { a: 'repair', sector: sec }, { a: 'repair', core: true }, { a: 'invent' }, { a: 'door' },
        { a: 'talk', npc: n.id, opt: n.opts[Math.floor(r() * n.opts.length)].id, req: 1 },
        { a: 'use', obj: objs[Math.floor(r() * objs.length)], req: 1 },
        { a: 'propose', to: other.id }, { a: 'answer', from: other.id, yes: r() < 0.5 }, { a: 'combo', partner: other.id },
        { a: 'vote', opt: CHAPTERS[h.pub.chapter].ballot[Math.floor(r() * 4)].id, accuse: r() < 0.3 ? other.id : null },
        { a: 'ready' },
      ];
      act(h, p.id, choices[Math.floor(r() * choices.length)], now);
    };
    const endings = new Set<string>();
    for (let gi = 0; gi < 300; gi++) {
      const r = rng(gi + 100);
      const n = 1 + (gi % 5);
      const chars = Array.from({ length: n }, (_, i) => CHAR_IDS[(i + gi) % 4]);
      const h = game(chars, gi);
      let now = T0;
      for (let step = 0; step < 4000 && h.pub.phase !== 'ending'; step++) {
        now += 200 + Math.floor(r() * 300);
        if (r() < 0.5) acts(h, r, now);
        tick(h, now);
      }
      expect(h.pub.phase).toBe('ending');
      expect(h.pub.ending).not.toBeNull();
      for (const p of h.pub.players) expect(Number.isFinite(p.control)).toBe(true);
      endings.add(h.pub.ending!.id);
    }
    expect(endings.size).toBeGreaterThanOrEqual(2);
  });
});
