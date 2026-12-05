import { describe, expect, it } from 'vitest';
import { CHAR_IDS, CHARACTERS, type CharId } from '../src/content/characters';
import { NPC, NPCS, npcPos, type NpcId } from '../src/content/npcs';
import { CHAPTERS, OBJECTIVES } from '../src/content/scenario';
import { Bots, findPath } from '../src/sim/bots';
import { act, ballotVisible, createGame, optionsFor, privateView, tick, type Host } from '../src/sim/rules';
import { OBJ, SPAWNS, consoleFor } from '../src/world/map';
import { rng } from '../src/engine/rng';

const T0 = 1_000_000;

function game(chars: CharId[] = ['vera', 'mimi', 'juno', 'nix'], seed = 1, bots = false) {
  const seats = chars.map((c, i) => ({ id: `p${i}`, name: CHARACTERS[c].name, char: c, bot: bots }));
  return createGame(seats, T0, rng(seed));
}
function standAtNpc(h: Host, id: string, npc: NpcId, now: number) {
  const n = NPC[npc];
  const [x, y] = n.terminal ? [OBJ[n.terminal].x, OBJ[n.terminal].y + 6] : npcPos(n, (now - h.pub.epoch) / 1000);
  h.pos[id] = { x, y: y + 4, dir: 3, moving: false, at: now };
}
const msgs = (h: Host, id: string) => h.out.filter((m) => m.to === id).map((m) => m.msg);
function toExplore(h: Host) {
  for (const p of h.pub.players) act(h, p.id, { a: 'ready' }, T0);
  tick(h, T0);
  expect(h.pub.phase).toBe('explore');
  return T0;
}
/** Everyone calls the council, sits down, and reads the script. */
function toBallot(h: Host, now: number) {
  for (const p of h.pub.players) act(h, p.id, { a: 'call', on: true }, now);
  tick(h, now);
  expect(h.pub.phase).toBe('gather');
  for (const p of h.pub.players) p.seated = true;
  now += 2000; tick(h, now);
  expect(h.pub.phase).toBe('council');
  for (const p of h.pub.players) act(h, p.id, { a: 'heard' }, now);
  expect(h.pub.meeting!.heard).toHaveLength(h.pub.players.length);
  return now + 1;
}

describe('characters', () => {
  it('match the official sheet', () => {
    expect(CHAR_IDS).toEqual(['vera', 'mimi', 'juno', 'nix']);
    expect(CHARACTERS.vera.gender).toBe('female');
    expect(CHARACTERS.mimi.gender).toBe('male');
    expect(CHARACTERS.juno.gender).toBe('female');
    expect(CHARACTERS.nix.gender).toBe('male');
    expect(CHARACTERS.vera.abilities).toEqual(['overpower', 'shield', 'intimidate']);
    expect(CHARACTERS.mimi.abilities).toEqual(['hack', 'invent', 'repair']);
    expect(CHARACTERS.juno.abilities).toEqual(['befriend', 'unite', 'negotiate']);
    expect(CHARACTERS.nix.abilities).toEqual(['disguise', 'sabotage', 'manipulate']);
  });
  it('has the 25 official NPCs, with Duo instead of a second Mimi', () => {
    const creatures = NPCS.filter((n) => !n.terminal).map((n) => n.id);
    expect(creatures).toHaveLength(25);
    expect(creatures).toContain('duo');
    expect(NPCS.some((n) => n.name === 'Mimi')).toBe(false);
  });
});

describe('setup and privacy', () => {
  it('gives everyone a private objective that never appears in public state', () => {
    const h = game();
    for (const p of h.pub.players) expect(OBJECTIVES[h.secret[p.id].objective]).toBeTruthy();
    const pub = JSON.stringify(h.pub);
    for (const p of h.pub.players) expect(pub).not.toContain(privateView(h, p.id).objective.slice(0, 30));
  });
  it('has no clock: nothing moves on until the players are ready', () => {
    const h = game();
    let now = toExplore(h);
    tick(h, now + 30 * 60_000);
    expect(h.pub.phase).toBe('explore');
    act(h, 'p0', { a: 'call', on: true }, now);
    act(h, 'p0', { a: 'call', on: true }, now); // pressing twice by accident doesn't undo it
    expect(h.pub.ready).toEqual(['p0']);
    act(h, 'p0', { a: 'call', on: false }, now); // taking it back
    act(h, 'p0', { a: 'ready' }, now); // a late "done with the cutscene" doesn't count
    for (const p of h.pub.players.slice(1)) act(h, p.id, { a: 'call', on: true }, now);
    tick(h, now);
    expect(h.pub.phase).toBe('explore');
    act(h, 'p0', { a: 'call', on: true }, now);
    tick(h, now);
    expect(h.pub.phase).toBe('gather');
    for (const p of h.pub.players) p.seated = true;
    now += 2000; tick(h, now);
    expect(h.pub.phase).toBe('council');
    // Nobody can vote before reading the script, and there's no rush.
    expect(act(h, 'p0', { a: 'vote', opt: 'guard', accuse: null }, now)).toBe(false);
    tick(h, now + 30 * 60_000);
    expect(h.pub.phase).toBe('council');
    act(h, 'p0', { a: 'heard' }, now);
    expect(act(h, 'p0', { a: 'vote', opt: 'guard', accuse: null }, now)).toBe(true);
  });
});

describe('character-specific interactions', () => {
  it('Box offers each character different actions', () => {
    const h = game();
    const labels = (c: CharId) => optionsFor('box', h.pub.players.find((p) => p.char === c)!, 0, [], {}).map((o) => o.label);
    expect(labels('vera')).toContain('Move Box out of the way.');
    expect(labels('vera')).toContain('Demand access.');
    expect(labels('mimi')).toContain('Find another entrance.');
    expect(labels('mimi')).toContain('Unlock the nearby terminal.');
    expect(labels('juno')).toContain('Ask Box why the room is restricted.');
    expect(labels('juno')).toContain('Offer to help Box with something.');
    expect(labels('nix')).toContain('Pretend to have authorization.');
    expect(labels('nix')).toContain('Tell Box that someone is looking for him.');
    expect(labels('vera')).not.toContain('Find another entrance.');
  });
  it('costs follow the advantage table', () => {
    const h = game();
    let now = toExplore(h);
    for (const p of h.pub.players) p.influence = 50;
    // Leaking a secret is a scandal: Nix (high) pays less than Vera (low).
    for (const id of ['p0', 'p3']) { standAtNpc(h, id, 'box', now); act(h, id, { a: 'talk', npc: 'box', opt: 'leak', req: 1, target: 'p1' }, now); now += 10; }
    const vera = h.pub.players[0], nix = h.pub.players[3];
    expect(50 - nix.influence).toBeLessThan(50 - vera.influence);
  });
});

describe('schemes, evidence and accusation', () => {
  it('a scheme is limited, leaves evidence, and can be proven at council', () => {
    const h = game();
    let now = toExplore(h);
    const nix = h.pub.players[3];
    nix.influence = 100;
    standAtNpc(h, 'p3', 'sock', now);
    expect(act(h, 'p3', { a: 'talk', npc: 'sock', opt: 'rumor', req: 1, target: 'p0' }, now)).toBe(true);
    expect(h.records.length).toBe(1);
    expect(h.secret.p3.schemes).toBe(2);
    // Juno asks Sock what they saw.
    standAtNpc(h, 'p2', 'sock', now);
    act(h, 'p2', { a: 'talk', npc: 'sock', opt: 'ask', req: 2 }, now);
    expect(h.secret.p2.evidence.some((e) => e.actor === 'p3')).toBe(true);
    // Council: Juno accuses Nix with evidence.
    now = toBallot(h, now);
    expect(act(h, 'p2', { a: 'state', kind: 'accuse', target: 'p3' }, now)).toBe(true);
    for (const p of h.pub.players) act(h, p.id, { a: 'vote', opt: 'station', accuse: null }, now);
    tick(h, now + 5000);
    expect(h.pub.phase).toBe('result');
    const r = h.pub.council[0];
    expect(r.accused).toMatchObject({ id: 'p3', guilty: true, proven: true });
    expect(h.pub.players[3].exposed).toBe(true);
  });
  it('accusing an innocent player backfires', () => {
    const h = game();
    let now = toExplore(h);
    now = toBallot(h, now);
    act(h, 'p0', { a: 'state', kind: 'accuse', target: 'p2' }, now);
    const before = h.pub.players[0].influence + 10;
    h.pub.players[0].influence = before;
    for (const p of h.pub.players) act(h, p.id, { a: 'vote', opt: 'guard', accuse: null }, now);
    tick(h, now + 5000);
    expect(h.pub.council[0].accused?.guilty).toBe(false);
    expect(h.pub.players[0].influence).toBeLessThan(before + 12);
    expect(h.pub.players[2].exposed).toBe(false);
  });
});

describe('team-ups', () => {
  it('needs both players to agree, and the split is a promise that can be broken', () => {
    const h = game();
    let now = toExplore(h);
    h.pos.p0 = { x: 400, y: 230, dir: 0, moving: false, at: now };
    h.pos.p1 = { x: 410, y: 230, dir: 0, moving: false, at: now };
    act(h, 'p0', { a: 'propose', to: 'p1' }, now);
    act(h, 'p1', { a: 'answer', from: 'p0', yes: true }, now);
    expect(h.pub.alliances[0].combo).toBe('war_machine');
    act(h, 'p0', { a: 'combo', partner: 'p1', split: 70 }, now);
    expect(msgs(h, 'p1').some((m) => m.t === 'comboOffer' && m.split === 30)).toBe(true);
    act(h, 'p1', { a: 'comboAnswer', from: 'p0', yes: true }, now);
    const al = h.pub.alliances[0];
    expect(al.used).toBe(true);
    expect(al.split).toBe(70);
    const p1Before = h.pub.players[1].influence;
    act(h, 'p1', { a: 'renege', partner: 'p0' }, now);
    expect(h.pub.players[1].influence).toBe(p1Before + al.pot);
    expect(h.betrayals).toHaveLength(1);
  });
});

describe('council and the world', () => {
  it('a decision moves the world, locks doors, and changes the next chapter', () => {
    const h = game();
    let now = toExplore(h);
    now = toBallot(h, now);
    for (const p of h.pub.players) act(h, p.id, { a: 'vote', opt: 'guard', accuse: null }, now);
    tick(h, now + 5000);
    expect(h.pub.world.military).toBe(2);
    expect(h.pub.vignettes.length).toBeGreaterThan(0);
    for (const p of h.pub.players) act(h, p.id, { a: 'ready' }, now + 6000);
    tick(h, now + 6000);
    expect(h.pub.chapter).toBe(1);
    expect(h.pub.year).toBe(2196);
    expect(h.pub.pumpDown).toBe(true);
    expect(h.pub.locks).toContain('ta2');
  });
  it('Juno gets an extra ballot option; intel unlocks others', () => {
    const o = CHAPTERS[0].ballot.find((b) => b.id === 'trust')!;
    expect(ballotVisible(o, 'juno', new Set())).toBe(true);
    expect(ballotVisible(o, 'vera', new Set())).toBe(false);
    const c = CHAPTERS[0].ballot.find((b) => b.id === 'clause')!;
    expect(ballotVisible(c, 'vera', new Set(['clause']))).toBe(true);
  });
});

describe('paths', () => {
  it('finds a way from a spawn to every console', () => {
    for (const s of ['relay', 'lanes', 'shipyards', 'mines', 'grid'] as const) {
      const o = consoleFor(s);
      expect(findPath(SPAWNS[0][0], SPAWNS[0][1], o.x, o.y + 12, new Set(['archive'])).length).toBeGreaterThan(0);
    }
  });
});

/** Run a whole game with bots in every seat. */
function simulate(seed: number, humans = 0) {
  const chars = [...CHAR_IDS];
  const h = createGame(chars.map((c, i) => ({ id: `p${i}`, name: c, char: c, bot: i >= humans })), T0, rng(seed));
  const bots = new Bots(h, rng(seed + 99));
  let now = T0;
  for (let i = 0; i < 4000 && h.pub.phase !== 'ending'; i++) {
    now += 100;
    for (let k = 0; k < humans; k++) act(h, `p${k}`, { a: 'ready' }, now);
    bots.tick(now, 0.1);
    tick(h, now);
    h.out.length = 0;
  }
  return h;
}

describe('whole games with bots', () => {
  it('bots play complete games: claim, talk, team up, scheme and vote', () => {
    let claims = 0, schemes = 0, combos = 0, votes = 0, talks = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const h = simulate(seed);
      expect(h.pub.phase).toBe('ending');
      expect(h.pub.ending).toBeTruthy();
      expect(h.pub.ending!.scores).toHaveLength(4);
      expect(h.pub.ending!.legacies).toHaveLength(4);
      claims += Object.values(h.pub.sectors).filter((s) => s.owner).length;
      schemes += h.records.length;
      combos += h.pub.alliances.filter((a) => a.used).length;
      votes += h.pub.council.reduce((a, c) => a + Object.values(c.tally).reduce((x, y) => x + y, 0), 0);
      talks += h.pub.players.reduce((a, p) => a + p.used.length, 0);
    }
    expect(claims).toBeGreaterThan(20);
    expect(schemes).toBeGreaterThan(3);
    expect(combos).toBeGreaterThan(2);
    expect(votes).toBeGreaterThan(60);
    expect(talks).toBeGreaterThan(20);
  });
  it('ends with different futures depending on what happened', () => {
    const endings = new Set<string>();
    for (let seed = 1; seed <= 30; seed++) endings.add(simulate(seed).pub.ending!.id);
    expect(endings.size).toBeGreaterThan(1);
  });
});
