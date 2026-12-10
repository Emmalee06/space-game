import { describe, expect, it } from 'vitest';
import { moderate, isConstructive } from '../src/game/chat';
import { act, advance, chat, collective, createGame, endingFor, player, privateView, publicView, start, tally, type SeatIn } from '../src/game/game';
import { COUNCILS, FINALS, PERSONAL } from '../src/game/story';
import type { CharId, GameState, Second } from '../src/game/types';
import { CHAR_IDS, EXPLORE_MS, FIRST_EXPLORE_MS } from '../src/game/types';
import { HOTSPOTS, INTERACTIONS, NPCS, hotspotAction, interactionProblem, npcEntry, visibleOpts } from '../src/game/world';

const seats = (chars: CharId[]): SeatIn[] => chars.map((c, i) => ({ id: 'p' + i, name: 'P' + i, char: c }));

function newGame(chars: CharId[] = ['juno', 'mimi'], seed = 7) {
  const s = createGame(seats(chars), seed);
  start(s);
  return s;
}

const everyoneReady = (s: GameState) => { for (const p of s.players) act(s, p.id, { type: 'ready' }, 0); advance(s); };

/** Play to the ending with given votes. votes[era] = per-player [option, points]. */
function play(chars: CharId[], c1: string[], c2: string[], finals: string[], seed = 3) {
  const s = newGame(chars, seed);
  everyoneReady(s); // intro → explore 1
  expect(s.phase).toEqual({ kind: 'explore', era: 1 });
  everyoneReady(s); // → council 1
  s.players.forEach((p, i) => act(s, p.id, { type: 'vote', option: c1[i], points: 1 }, 10));
  advance(s);
  expect(s.phase).toEqual({ kind: 'verdict', era: 1 });
  everyoneReady(s); // → explore 2
  everyoneReady(s); // → council 2
  s.players.forEach((p, i) => act(s, p.id, { type: 'vote', option: c2[i], points: 1 }, 20));
  advance(s);
  everyoneReady(s); // → final
  expect(s.phase.kind).toBe('final');
  s.players.forEach((p, i) => act(s, p.id, { type: 'final', choice: finals[i] }, 30));
  advance(s);
  expect(s.phase.kind).toBe('ending');
  return s;
}

describe('flow', () => {
  it('only seats the humans who joined (no bots)', () => {
    const s = newGame(['nix', 'vera']);
    expect(s.players.map((p) => p.char)).toEqual(['nix', 'vera']);
  });

  it('waits for every player before advancing', () => {
    const s = newGame(['juno', 'mimi', 'luna']);
    act(s, 'p0', { type: 'ready' }, 0);
    act(s, 'p1', { type: 'ready' }, 0);
    expect(advance(s)).toBe(false);
    act(s, 'p2', { type: 'ready' }, 0);
    expect(advance(s)).toBe(true);
    expect(s.phase.kind).toBe('explore');
    // Ready for Council can be withdrawn while exploring.
    act(s, 'p0', { type: 'ready' }, 0);
    act(s, 'p0', { type: 'ready', on: false }, 0);
    expect(s.ready).not.toContain('p0');
  });

  it('convenes the Council when the time aboard runs out, ready or not', () => {
    const s = newGame(['juno', 'mimi', 'nix']);
    for (const p of s.players) act(s, p.id, { type: 'ready' }, 1000);
    advance(s, 1000); // intro → explore 1, with the clock running
    expect(s.phase).toEqual({ kind: 'explore', era: 1 });
    expect(s.deadline).toBe(1000 + FIRST_EXPLORE_MS); // the first time aboard is two and a half minutes
    act(s, 'p0', { type: 'ready', on: true }, 2000); // one delegate takes their seat early
    expect(advance(s, 1000 + FIRST_EXPLORE_MS - 1)).toBe(false); // the others are still exploring
    expect(advance(s, 1000 + FIRST_EXPLORE_MS)).toBe(true); // time: everyone is called in
    expect(s.phase).toEqual({ kind: 'council', era: 1 });
    expect(s.deadline).toBeNull(); // the council itself has no clock
    for (const p of s.players) act(s, p.id, { type: 'vote', option: 'accept', points: 1 }, FIRST_EXPLORE_MS + 5000);
    expect(advance(s, 10 * EXPLORE_MS)).toBe(true); // it waits for votes, not for time
    expect(s.phase).toEqual({ kind: 'verdict', era: 1 });
  });

  it('proceeds without an absent (disconnected) player', () => {
    const s = newGame(['juno', 'mimi']);
    act(s, 'p0', { type: 'ready' }, 0);
    s.absent = ['p1'];
    expect(advance(s)).toBe(true);
  });

  it('reaches all four 2550 branches', () => {
    expect(play(['juno', 'mimi'], ['accept', 'accept'], ['equal', 'equal'], ['punish', 'protect']).second).toBe('A1');
    expect(play(['juno', 'mimi'], ['accept', 'accept'], ['control', 'control'], ['resist', 'cooperate']).second).toBe('A2');
    expect(play(['juno', 'mimi'], ['reject', 'reject'], ['cooperate', 'cooperate'], ['unite', 'allow']).second).toBe('B1');
    expect(play(['juno', 'mimi'], ['reject', 'reject'], ['compete', 'compete'], ['negotiate', 'destroy']).second).toBe('B2');
  });

  it('gives every player a personal ending, for every choice and outcome', () => {
    for (const sec of ['A1', 'A2', 'B1', 'B2'] as Second[]) {
      const opts = FINALS[sec].options.map((o) => o.id);
      for (const outcome of Object.keys(PERSONAL[sec][opts[0]])) for (const o of opts) expect(PERSONAL[sec][o][outcome].text.length).toBeGreaterThan(40);
    }
    const s = play(['juno', 'mimi', 'nix'], ['accept', 'reject', 'accept'], ['control', 'control', 'equal'], ['resist', 'negotiate', 'cooperate']);
    for (const p of s.players) {
      const e = endingFor(s, p.id);
      expect(e.title).toBeTruthy();
      expect(e.lines.length).toBeGreaterThan(2);
    }
  });
});

describe('council voting', () => {
  it('the option with the most committed points wins (the brief\'s example)', () => {
    const s = newGame(['juno', 'mimi', 'nix', 'vera']);
    const t = tally(s, 1, { p0: { option: 'accept', points: 5 }, p1: { option: 'reject', points: 3 }, p2: { option: 'accept', points: 2 }, p3: { option: 'reject', points: 1 } });
    expect(t.totals).toEqual({ accept: 7, reject: 4 });
    expect(t.winner).toBe('accept');
    expect(t.tiebreak).toBeNull();
  });

  it('breaks a points tie by headcount, then influence, then the Charter — never randomly', () => {
    const s = newGame(['juno', 'mimi', 'nix']);
    let t = tally(s, 1, { p0: { option: 'accept', points: 4 }, p1: { option: 'reject', points: 2 }, p2: { option: 'reject', points: 2 } });
    expect(t.winner).toBe('reject');
    expect(t.tiebreak?.rule).toBe('headcount');
    player(s, 'p0')!.earned = 9;
    t = tally(s, 1, { p0: { option: 'accept', points: 3 }, p1: { option: 'reject', points: 3 } });
    expect(t.tiebreak?.rule).toBe('influence');
    expect(t.winner).toBe('accept');
    player(s, 'p0')!.earned = player(s, 'p1')!.earned;
    t = tally(s, 1, { p0: { option: 'accept', points: 3 }, p1: { option: 'reject', points: 3 } });
    expect(t.tiebreak?.rule).toBe('charter');
    expect(t.winner).toBe(COUNCILS.C1.charter);
  });

  it('spends committed points and clamps to what you have', () => {
    const s = newGame(['juno', 'mimi']);
    everyoneReady(s); everyoneReady(s);
    act(s, 'p0', { type: 'vote', option: 'accept', points: 99 }, 0);
    expect(s.secret.votes.p0.points).toBe(3);
    expect(player(s, 'p0')!.pp).toBe(0);
    expect(act(s, 'p0', { type: 'vote', option: 'reject', points: 1 }, 0)).toBe(false); // one vote only
  });

  it('keeps votes secret until everyone has voted', () => {
    const s = newGame(['juno', 'mimi']);
    everyoneReady(s); everyoneReady(s);
    act(s, 'p0', { type: 'vote', option: 'accept', points: 2 }, 0);
    expect(publicView(s).secret.votes).toEqual({});
    expect(privateView(s, 'p0').myVote?.option).toBe('accept');
    // Mimi's gift: running totals, no names.
    expect(privateView(s, 'p1').tally).toEqual({ accept: 2, reject: 0 });
    expect(privateView(s, 'p0').tally).toBeNull();
  });

  it('forgets your vote once the Council rises, so it never shows in the next one', () => {
    const s = newGame(['juno', 'mimi']);
    everyoneReady(s); everyoneReady(s);
    act(s, 'p0', { type: 'vote', option: 'accept', points: 1 }, 0);
    act(s, 'p1', { type: 'vote', option: 'accept', points: 1 }, 0);
    advance(s);
    expect(s.phase.kind).not.toBe('council');
    expect(privateView(s, 'p0').myVote).toBeNull();
  });

  it('rewards persuasion only when someone actually changes their vote', () => {
    const s = newGame(['juno', 'mimi', 'luna']);
    everyoneReady(s); everyoneReady(s);
    act(s, 'p2', { type: 'vote', option: 'reject', points: 1 }, 100); // Luna backs reject
    act(s, 'p0', { type: 'lean', option: 'accept' }, 200);              // Juno leans accept
    s.players.forEach((p) => (p.chat.lastReward = 1e12));               // isolate from chat rewards
    chat(s, 'p2', 'Reject them, because the spores say they came back with an army', 'p0', 300);
    const before = player(s, 'p2')!.pp;
    act(s, 'p0', { type: 'vote', option: 'reject', points: 1 }, 400);   // Juno switches
    expect(player(s, 'p2')!.pp).toBe(before + 2);
    // Mimi talked a lot but persuaded nobody: nothing.
    const m = player(s, 'p1')!.pp;
    act(s, 'p1', { type: 'vote', option: 'accept', points: 0 }, 500);
    expect(player(s, 'p1')!.pp).toBe(m);
  });
});

describe('exploration and points', () => {
  it('cannot farm the same discovery twice', () => {
    const s = newGame(['juno', 'mimi']);
    everyoneReady(s);
    const p = player(s, 'p0')!;
    act(s, 'p0', { type: 'interact', id: 'holo_signal' }, 0);
    const pp = p.pp;
    act(s, 'p0', { type: 'interact', id: 'holo_signal' }, 0);
    expect(p.pp).toBe(pp);
  });

  it('unique relics go to the first finder only', () => {
    const s = newGame(['juno', 'nix']);
    everyoneReady(s);
    for (const p of s.players) p.flags.push('crawl');
    act(s, 'p1', { type: 'interact', id: 'black_box' }, 0);
    expect(s.claimed.black_box).toBe('p1');
    expect(interactionProblem(s, player(s, 'p0')!, 'black_box')).toBe('Someone got here first.');
  });

  it('chains items across NPCs: free Zib → spark → the little planet glows for everyone', () => {
    const s = newGame(['juno', 'vera']);
    everyoneReady(s);
    act(s, 'p0', { type: 'interact', id: 'zib_free' }, 0);
    expect(s.world).toContain('zib_free');
    expect(player(s, 'p0')!.items).toContain('spark');
    act(s, 'p0', { type: 'interact', id: 'planet_glow' }, 0);
    expect(s.world).toContain('planet_glow');
    // Juno's Open Heart: helping pays +1 more.
    expect(player(s, 'p0')!.pp).toBe(3 + 4 + 4);
    expect(npcEntry(s, player(s, 'p1')!, 'planet')).toBe('glad');
  });

  it('only shows gift options for the characters in the session', () => {
    const s = newGame(['nix', 'vera']);
    everyoneReady(s);
    const nix = player(s, 'p1') ? player(s, 'p0')! : player(s, 'p0')!;
    const opts = visibleOpts(s, nix, NPCS.kettle.nodes.start).map((o) => o.label);
    expect(opts.some((l) => l.startsWith('♥'))).toBe(false);
    expect(opts.some((l) => l.startsWith('✦'))).toBe(false);
    // Vera sees her echo hotspot; Nix does not.
    const echo = HOTSPOTS.find((h) => h.id === 'echo')!;
    expect(hotspotAction(s, player(s, 'p1')!, echo)).toBe('vera_echo');
    expect(hotspotAction(s, nix, echo)).toBeNull();
  });

  it('every hotspot and dialogue option points at a real interaction or node', () => {
    for (const h of HOTSPOTS) for (const id of [h.act ?? []].flat()) expect(INTERACTIONS[id], h.id + '→' + id).toBeTruthy();
    for (const n of Object.values(NPCS)) for (const node of Object.values(n.nodes)) for (const o of node.opts) {
      if (o.act) expect(INTERACTIONS[o.act], n.id + ':' + o.act).toBeTruthy();
      if (o.go) expect(n.nodes[o.go], n.id + ':' + o.go).toBeTruthy();
    }
  });

  it('Nix can pickpocket once per era, only in the same room, and is sometimes caught', () => {
    let caught = 0, stolen = 0;
    for (let seed = 1; seed < 60; seed++) {
      const s = newGame(['nix', 'juno'], seed);
      everyoneReady(s);
      const [nix, juno] = s.players;
      act(s, nix.id, { type: 'room', room: 'archive' }, 0);
      act(s, nix.id, { type: 'steal', target: juno.id }, 0);
      expect(nix.stoleEra).toBe(0); // different rooms: refused
      act(s, nix.id, { type: 'room', room: 'hall' }, 0);
      act(s, nix.id, { type: 'steal', target: juno.id }, 0);
      if (juno.pp === 1) stolen++; else caught++;
      const pp = juno.pp;
      act(s, nix.id, { type: 'steal', target: juno.id }, 0);
      expect(juno.pp).toBe(pp);
    }
    expect(stolen).toBeGreaterThan(20);
    expect(caught).toBeGreaterThan(5);
  });
});

describe('alliances', () => {
  it('forms secretly, rewards once per era, and reports betrayal', () => {
    const s = newGame(['juno', 'luna']);
    everyoneReady(s);
    act(s, 'p0', { type: 'ally', op: 'offer', with: 'p1' }, 0);
    act(s, 'p1', { type: 'ally', op: 'accept', with: 'p0' }, 0);
    expect(publicView(s).secret.alliances).toEqual([]);
    expect(privateView(s, 'p0').allies).toEqual(['p1']);
    expect(player(s, 'p0')!.pp).toBe(4);
    act(s, 'p0', { type: 'ally', op: 'break', with: 'p1' }, 0);
    act(s, 'p0', { type: 'ally', op: 'offer', with: 'p1' }, 0);
    act(s, 'p1', { type: 'ally', op: 'accept', with: 'p0' }, 0);
    expect(player(s, 'p0')!.pp).toBe(4); // no farming
    everyoneReady(s);
    act(s, 'p0', { type: 'vote', option: 'accept', points: 1 }, 0);
    act(s, 'p1', { type: 'vote', option: 'reject', points: 1 }, 0);
    advance(s);
    expect(privateView(s, 'p0').notices.some((n) => n.text === 'BETRAYED?')).toBe(true);
  });
});

describe('chat', () => {
  it('masks and penalises cussing and harassment', () => {
    expect(moderate('what the fuuuck').offense).toBe('profanity');
    expect(moderate('sh1t happens').offense).toBe('profanity');
    expect(moderate('you are an idiot').offense).toBe('harassment');
    expect(moderate('just kill yourself').offense).toBe('harassment');
    expect(moderate('the class will assess Scunthorpe').offense).toBe('none');
    expect(moderate('what the fuck').text).not.toContain('fuck');
    const s = newGame(['juno', 'mimi']);
    const pp = player(s, 'p0')!.pp;
    const v = chat(s, 'p0', 'you are an idiot', null, 1000);
    expect(v.ok).toBe(true);
    expect(player(s, 'p0')!.pp).toBe(pp - 2);
  });

  it('rewards constructive messages rarely, never spam', () => {
    expect(isConstructive('I found the password, it is what the frog says')).toBe(true);
    expect(isConstructive('lol')).toBe(false);
    expect(isConstructive('go go go go go go go')).toBe(false);
    const s = newGame(['juno', 'mimi']);
    const p = player(s, 'p0')!;
    let now = 0;
    for (let i = 0; i < 30; i++) { chat(s, 'p0', `I think we should help Zib because of clue number ${i}`, null, (now += 2000)); }
    expect(p.pp - 3).toBeLessThanOrEqual(1);
    for (let i = 0; i < 30; i++) chat(s, 'p0', `Totally different idea ${i}: trust the Librarian, the spores know ${i * 7}`, null, (now += 61_000));
    expect(p.pp - 3).toBeLessThanOrEqual(2); // capped per era
  });

  it('rate-limits floods and exact repeats', () => {
    const s = newGame(['juno', 'mimi']);
    expect(chat(s, 'p0', 'hello', null, 0).ok).toBe(true);
    expect(chat(s, 'p0', 'hello again', null, 200).ok).toBe(false);
    expect(chat(s, 'p0', 'hello', null, 3000).ok).toBe(false);
  });
});

describe('endings', () => {
  it('weights the collective outcome by remaining points', () => {
    const s = play(['juno', 'mimi'], ['reject', 'reject'], ['compete', 'compete'], ['negotiate', 'destroy']);
    player(s, 'p0')!.pp = 9; player(s, 'p1')!.pp = 0;
    expect(collective(s).outcome).toBe('treaty');
    player(s, 'p0')!.pp = 0; player(s, 'p1')!.pp = 9;
    expect(collective(s).outcome).toBe('crushed');
  });

  it('random full games with 1–5 players always reach an ending', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed < 200; seed++) {
      const n = 1 + (seed % 5);
      const s = newGame(CHAR_IDS.slice(seed % 3, (seed % 3) + n).length === n ? CHAR_IDS.slice(seed % 3, (seed % 3) + n) : CHAR_IDS.slice(0, n), seed);
      let r = seed;
      const rnd = () => ((r = (r * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
      for (let guard = 0; guard < 50 && s.phase.kind !== 'ending'; guard++) {
        const ph = s.phase;
        for (const p of s.players) {
          if (ph.kind === 'council') {
            const opts = (ph.era === 1 ? COUNCILS.C1 : COUNCILS[s.branch!]).options;
            act(s, p.id, { type: 'vote', option: opts[Math.floor(rnd() * opts.length)].id, points: Math.floor(rnd() * 4) }, guard);
          } else if (ph.kind === 'final') {
            const opts = FINALS[s.second!].options;
            act(s, p.id, { type: 'final', choice: opts[Math.floor(rnd() * opts.length)].id }, guard);
          } else act(s, p.id, { type: 'ready' }, guard);
        }
        advance(s);
      }
      expect(s.phase.kind).toBe('ending');
      for (const p of s.players) expect(endingFor(s, p.id).lines.length).toBeGreaterThan(1);
      seen.add(s.second! + ':' + collective(s).outcome);
    }
    expect(seen.size).toBe(8); // every branch × collective outcome reachable
  });
});

describe('AI delegates (solo)', () => {
  it('play a whole game by themselves, deterministically', async () => {
    const { botStep } = await import('../src/game/ai');
    const { createGame, start, act, advance } = await import('../src/game/game');
    const run = (seed: number) => {
      const s = createGame((['juno', 'mimi', 'nix', 'vera', 'luna'] as const).map((c) => ({ id: `bot-${c}`, name: c, char: c })), seed);
      start(s);
      for (let i = 0; i < 2000 && s.phase.kind !== 'ending'; i++) {
        for (const p of s.players) { const a = botStep(s, p); if (a) act(s, p.id, a, i * 1000); }
        advance(s);
      }
      return s;
    };
    const a = run(7), b = run(7);
    expect(a.phase.kind).toBe('ending');
    expect(a.result?.outcome).toBe(b.result?.outcome);
    expect(a.players.some((p) => p.earned > 3)).toBe(true);
  });
});
