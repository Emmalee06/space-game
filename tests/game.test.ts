import { describe, expect, it } from 'vitest';
import { INF, act, createGame, currentDecision, privateView, publicView, standings, start, truths, type Action } from '../src/game/game';
import { OBJECTIVES } from '../src/game/objectives';
import { DECISIONS, ENDING_IDS, NO_OPTION, TASK_IDS, consequenceBeats, councilOpening, decisionAt, endingOf, introBeats, jumpBeats, matchOption, outcomeNo, stanceOf } from '../src/game/story';
import type { FactionId, GameState, OptionId, Seat } from '../src/game/types';
import { FACTION_IDS } from '../src/game/types';

const ALL = FACTION_IDS;
const seatsFor = (fs: FactionId[]): Seat[] => fs.map((f) => ({ faction: f, playerId: 'p-' + f, name: 'Player ' + f }));

/** Drive a game: every human does `explore` actions, then sits; votes by `vote`; is ready otherwise. */
function play(seed: number, humans: FactionId[], vote: (s: GameState, f: FactionId) => OptionId, explore?: (s: GameState, f: FactionId) => Action[]) {
  const s = createGame(seatsFor(humans), seed);
  start(s);
  for (let guard = 0; guard < 200 && s.phase.kind !== 'ending'; guard++) {
    const ph = s.phase;
    for (const f of humans) {
      if (ph.kind === 'explore') { for (const a of explore?.(s, f) ?? []) act(s, f, a); act(s, f, { type: 'seat', on: true }); }
      else if (ph.kind === 'council' && currentDecision(s)) act(s, f, { type: 'vote', choice: vote(s, f) });
      else act(s, f, { type: 'ready' });
      if (s.phase !== ph) break;
    }
  }
  return s;
}

/** Everyone at the table is human and votes the planned path, so the outcome is fully determined. */
const unanimous = (plan: OptionId[]) => (s: GameState) => {
  const d = currentDecision(s)!;
  return plan.find((o) => DECISIONS[d].options.some((x) => x.id === o))!;
};

describe('the decision tree', () => {
  const paths: { plan: OptionId[]; decisions: string[]; outcome: number | null; ending: string }[] = [
    { plan: ['accept', 'equal', 'punish'], decisions: ['contact', 'rights', 'final1'], outcome: 1, ending: 'o1-punish' },
    { plan: ['accept', 'equal', 'peace'], decisions: ['contact', 'rights', 'final1'], outcome: 1, ending: 'o1-peace' },
    { plan: ['accept', 'control'], decisions: ['contact', 'rights'], outcome: 2, ending: 'o2' },
    { plan: ['reject', 'cooperate', 'unite'], decisions: ['contact', 'space', 'final3'], outcome: 3, ending: 'o3-unite' },
    { plan: ['reject', 'cooperate', 'expand'], decisions: ['contact', 'space', 'final3'], outcome: 3, ending: 'o3-expand' },
    { plan: ['reject', 'compete', 'negotiate'], decisions: ['contact', 'space', 'final4'], outcome: 4, ending: 'o4-negotiate' },
    { plan: ['reject', 'compete', 'destroy'], decisions: ['contact', 'space', 'final4'], outcome: 4, ending: 'o4-destroy' },
  ];
  for (const p of paths) {
    it(`${p.plan.join(' → ')} leads to outcome ${p.outcome} (${p.ending})`, () => {
      const s = play(17, ALL, unanimous(p.plan));
      expect(s.phase.kind).toBe('ending');
      expect(s.outcomes.map((o) => o.decision)).toEqual(p.decisions);
      expect(s.outcomes.map((o) => o.result)).toEqual(p.plan);
      expect(outcomeNo(s.path)).toBe(p.outcome);
      expect(endingOf(s.path).id).toBe(p.ending);
      expect(standings(s)).toHaveLength(5);
    });
  }

  it('covers every ending', () => expect(paths.map((p) => p.ending).sort()).toEqual([...ENDING_IDS].sort()));

  it('Decision 2 depends on Decision 1, and Decision 3 on Decision 2', () => {
    expect(decisionAt({ path: {} }, 1)).toBe('contact');
    expect(decisionAt({ path: { contact: 'accept' } }, 2)).toBe('rights');
    expect(decisionAt({ path: { contact: 'reject' } }, 2)).toBe('space');
    expect(decisionAt({ path: { contact: 'accept', second: 'equal' } }, 3)).toBe('final1');
    expect(decisionAt({ path: { contact: 'accept', second: 'control' } }, 3)).toBeNull();
    expect(decisionAt({ path: { contact: 'reject', second: 'cooperate' } }, 3)).toBe('final3');
    expect(decisionAt({ path: { contact: 'reject', second: 'compete' } }, 3)).toBe('final4');
  });

  it('Outcome 2 shows the crisis, offers no final choice, and nobody survives', () => {
    for (const plan of [['accept', 'control']] as OptionId[][]) {
      const s = createGame(seatsFor(['concord']), 3);
      start(s);
      act(s, 'concord', { type: 'ready' });
      for (const o of plan) {
        act(s, 'concord', { type: 'vote', choice: o });
        // reveal → explore → council
        act(s, 'concord', { type: 'ready' });
        if (s.phase.kind === 'explore') act(s, 'concord', { type: 'seat', on: true });
      }
      // AI votes can still carry Decision 2 elsewhere; only check when the plan held.
      if (outcomeNo(s.path) !== 2) continue;
      expect(s.phase).toEqual({ kind: 'council', step: 3 });
      expect(currentDecision(s)).toBeNull();
      expect(act(s, 'concord', { type: 'vote', choice: 'punish' })).toBe(false);
      expect(councilOpening(s, 3).lines.map((l) => l.text).join(' ')).toMatch(/Humanity has lost control/);
      act(s, 'concord', { type: 'ready' });
      expect(s.phase.kind).toBe('ending');
      expect(standings(s).every((r) => !r.survived)).toBe(true);
      expect(NO_OPTION.kicker).toBe('NO OPTION');
    }
  });

  it('Outcome 4: who survives depends on influence', () => {
    for (const plan of [['reject', 'compete', 'destroy'], ['reject', 'compete', 'negotiate']] as OptionId[][]) {
      const s = play(23, ALL, unanimous(plan));
      expect(s.path.final).toBe(plan[2]);
      expect(s.power).toBeTruthy();
      const st = standings(s);
      expect(st.find((r) => r.faction === s.power)!.survived).toBe(true);
      const avg = st.reduce((n, r) => n + r.total, 0) / st.length;
      for (const r of st) if (r.faction !== s.power) expect(r.survived).toBe(r.total >= (plan[2] === 'destroy' ? avg : avg - 3));
      // survivors rank first
      const firstDead = st.findIndex((r) => !r.survived);
      if (firstDead >= 0) expect(st.slice(firstDead).every((r) => !r.survived)).toBe(true);
    }
  });

  it('Outcome 3: tasks aboard earn territory, once each, only in that era', () => {
    const s = createGame(seatsFor(['concord']), 5);
    start(s);
    expect(act(s, 'concord', { type: 'task', id: TASK_IDS[0] })).toBe(false);
    s.path = { contact: 'reject', second: 'cooperate' };
    s.phase = { kind: 'reveal', step: 2 };
    act(s, 'concord', { type: 'ready' });
    expect(s.phase).toEqual({ kind: 'explore', step: 3 });
    expect(s.power).toBeTruthy();
    const before = s.influence.concord;
    expect(act(s, 'concord', { type: 'task', id: TASK_IDS[0] })).toBe(true);
    expect(act(s, 'concord', { type: 'task', id: TASK_IDS[0] })).toBe(false);
    expect(act(s, 'concord', { type: 'task', id: 'nope' })).toBe(false);
    expect(s.influence.concord).toBe(before + INF.task);
    expect(s.ledger[s.ledger.length - 1].why).toMatch(/Earned territory/);
    expect(councilOpening(s, 3).lines.map((l) => l.text).join(' ')).toMatch(/claiming unprotected planets/);
  });

  it('has its own words for each branch', () => {
    const accepted = { path: { contact: 'accept' as const } } as GameState;
    const rejected = { path: { contact: 'reject' as const } } as GameState;
    expect(jumpBeats(accepted, 2).map((b) => b.text).join(' ')).toMatch(/settlement has spread well beyond/);
    expect(jumpBeats(accepted, 2).map((b) => b.text).join(' ')).toMatch(/marching against/);
    expect(jumpBeats(rejected, 2).map((b) => b.text).join(' ')).toMatch(/most powerful civilization in space/);
    const o = (second: GameState['path']['second']) => jumpBeats({ path: { second } } as GameState, 3).map((b) => b.text).join(' ');
    expect(o('equal')).toMatch(/cultural identity/);
    expect(o('control')).toMatch(/rebellion has begun/);
    expect(o('cooperate')).toMatch(/live independently across space/);
    expect(o('cooperate')).toMatch(/earn more for their faction by completing tasks/);
    expect(o('compete')).toMatch(/divided and militarized/);
    expect(o('compete')).toMatch(/war is part of everyday life/);
    expect(introBeats('concord').map((b) => b.text).join(' ')).toMatch(/2,240 alien lifeforms arrived near Earth's territory in space/);
    expect(jumpBeats(rejected, 2).map((b) => b.text).join(' ')).toMatch(/Competition creates growing tension/);
    expect(consequenceBeats('final1', 'punish').map((b) => b.text).join(' ')).toMatch(/human population that supported them/);
    expect(consequenceBeats('final1', 'peace').map((b) => b.text).join(' ')).toMatch(/justice has been denied/);
    for (const r of ['unite', 'expand'] as OptionId[]) expect(consequenceBeats('final3', r).length).toBeGreaterThan(0);
    for (const r of ['negotiate', 'destroy'] as OptionId[]) expect(consequenceBeats('final4', r).length).toBeGreaterThan(0);
  });

  it('uses the tree\'s exact option labels', () => {
    const labels = Object.fromEntries(Object.values(DECISIONS).map((d) => [d.id, d.options.map((o) => o.label)]));
    expect(labels).toEqual({
      contact: ['ACCEPT THE ALIENS', 'REJECT THE ALIENS'],
      rights: ['GIVE ALIENS EQUAL RIGHTS', 'KEEP ALIENS UNDER HUMAN CONTROL'],
      space: ['COOPERATE AND DIVIDE TERRITORY', 'COMPETE FOR DOMINANCE'],
      final1: ['PUNISH THE ATTACKERS', 'PROTECT THE FRAGILE PEACE'],
      final3: ['UNITE', 'ALLOW EXPANSION'],
      final4: ['NEGOTIATE', 'DESTROY THE REBELLION'],
    });
  });

  it('reads a typed answer in the voting box', () => {
    expect(matchOption('1', 'contact')).toBe('accept');
    expect(matchOption('2', 'contact')).toBe('reject');
    expect(matchOption('Reject the aliens', 'contact')).toBe('reject');
    expect(matchOption('let them in', 'contact')).toBe('accept');
    expect(matchOption("don't let them in", 'contact')).toBe('reject');
    expect(matchOption('equal rights for everyone', 'rights')).toBe('equal');
    expect(matchOption('unite!', 'final3')).toBe('unite');
    expect(matchOption('allow expansion', 'final3')).toBe('expand');
    expect(matchOption('we should negotiate', 'final4')).toBe('negotiate');
    expect(matchOption('crush them', 'final4')).toBe('destroy');
    expect(matchOption('hmm', 'final4')).toBeNull();
    expect(matchOption('   ', 'contact')).toBeNull();
  });
});

describe('flow', () => {
  it('plays a solo game to the end, whatever the AI does', () => {
    for (let seed = 1; seed < 60; seed++) {
      const s = play(seed, ['concord'], (st) => DECISIONS[currentDecision(st)!].options[seed % 2].id);
      expect(s.phase.kind).toBe('ending');
      expect(s.outcomes.length).toBeGreaterThanOrEqual(2);
    }
  });

  it('a game with no humans runs straight through', () => {
    const s = createGame([], 3);
    start(s);
    expect(s.phase.kind).toBe('ending');
  });

  it('never moves on without the players: no clocks', () => {
    const s = createGame(seatsFor(['vanta', 'archive']), 5);
    start(s);
    expect(s.phase.kind).toBe('intro');
    act(s, 'vanta', { type: 'ready' });
    expect(s.phase.kind).toBe('intro');
    act(s, 'archive', { type: 'ready' });
    expect(s.phase).toEqual({ kind: 'council', step: 1 });
    act(s, 'vanta', { type: 'vote', choice: 'reject' });
    expect(s.phase.kind).toBe('council');
    act(s, 'archive', { type: 'vote', choice: 'accept' });
    expect(s.phase).toEqual({ kind: 'reveal', step: 1 });
    act(s, 'vanta', { type: 'ready' }); act(s, 'archive', { type: 'ready' });
    expect(s.phase).toEqual({ kind: 'explore', step: 2 });
    act(s, 'vanta', { type: 'seat', on: true });
    act(s, 'vanta', { type: 'seat', on: false });
    act(s, 'archive', { type: 'seat', on: true });
    expect(s.phase.kind).toBe('explore');
    act(s, 'vanta', { type: 'seat', on: true });
    expect(s.phase).toEqual({ kind: 'council', step: 2 });
    expect(JSON.stringify(s)).not.toMatch(/until|timer|deadline/);
  });

  it('is deterministic', () => {
    const v = (st: GameState, f: FactionId) => DECISIONS[currentDecision(st)!].options[f.length % 2].id;
    expect(JSON.stringify(play(9, ['concord', 'vanta', 'archive'], v))).toBe(JSON.stringify(play(9, ['concord', 'vanta', 'archive'], v)));
  });

  it('every ending is reachable with AI in the empty seats', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed < 400 && seen.size < ENDING_IDS.length; seed++) {
      const plan: OptionId[] = [seed % 2 ? 'accept' : 'reject', (seed >> 1) % 2 ? 'equal' : 'control', (seed >> 1) % 2 ? 'cooperate' : 'compete', ...((seed >> 2) % 2 ? ['punish', 'unite', 'negotiate'] : ['peace', 'expand', 'destroy']) as OptionId[]];
      const s = play(seed, ['concord', 'vanta'], unanimous(plan));
      seen.add(endingOf(s.path).id);
    }
    expect([...seen].sort()).toEqual([...ENDING_IDS].sort());
  });
});

describe('chat is your stance', () => {
  it('reads plain speech, with negation', () => {
    expect(stanceOf('we should let them in', 'contact')).toBe('accept');
    expect(stanceOf('Welcome them!', 'contact')).toBe('accept');
    expect(stanceOf("don't let them in", 'contact')).toBe('reject');
    expect(stanceOf('keep them out', 'contact')).toBe('reject');
    expect(stanceOf('equal rights now', 'rights')).toBe('equal');
    expect(stanceOf('we need to keep them under control', 'rights')).toBe('control');
    expect(stanceOf('sign a treaty and split it', 'space')).toBe('cooperate');
    expect(stanceOf('we should compete', 'space')).toBe('compete');
    expect(stanceOf('they need to face justice', 'final1')).toBe('punish');
    expect(stanceOf('keep the peace', 'final1')).toBe('peace');
    expect(stanceOf('we must stand together', 'final3')).toBe('unite');
    expect(stanceOf('hello everyone', 'contact')).toBeNull();
  });

  it('what you say publicly moves your influence at the vote', () => {
    const s = createGame(seatsFor(ALL), 21);
    start(s);
    for (const f of ALL) act(s, f, { type: 'ready' });
    expect(act(s, 'concord', { type: 'chat', text: 'Let them in. We should welcome them.' })).toBe(true);
    expect(act(s, 'vanta', { type: 'chat', text: 'Accept them, obviously' })).toBe(true);
    expect(act(s, 'vanta', { type: 'chat', text: 'hello' })).toBe(false);
    expect(s.stances.filter((x) => x.via === 'chat').map((x) => x.by)).toEqual(['concord', 'vanta']);
    act(s, 'concord', { type: 'vote', choice: 'accept' });
    act(s, 'vanta', { type: 'vote', choice: 'reject' }); // said accept, voted reject
    for (const f of ['halcyon', 'freehold', 'archive'] as FactionId[]) act(s, f, { type: 'vote', choice: 'accept' });
    const o = s.outcomes[0];
    expect(o.result).toBe('accept');
    expect(o.twoFaced).toEqual(['vanta']);
    expect(s.influence.concord).toBe(5 + INF.majority + INF.called);
    expect(s.influence.vanta).toBe(5 + INF.twoFaced);
    expect(s.ledger.some((l) => l.f === 'vanta' && /public and voted the other/.test(l.why))).toBe(true);
  });

  it('AI envoys can be won over by what you say, and you get the credit', () => {
    let swayed = 0;
    for (let seed = 1; seed < 80; seed++) {
      const s = createGame(seatsFor(['concord']), seed);
      start(s);
      act(s, 'concord', { type: 'ready' });
      const before = { ...s.secret.leans };
      act(s, 'concord', { type: 'chat', text: 'We have to keep them out.' });
      const moved = FACTION_IDS.filter((f) => f !== 'concord' && before[f] !== 'reject' && s.secret.leans[f] === 'reject');
      if (moved.length) {
        swayed++;
        expect(s.feed.length).toBeGreaterThan(0);
        act(s, 'concord', { type: 'vote', choice: 'reject' });
        const o = s.outcomes[0];
        if (o.result === 'reject' && o.votes[moved[0]] === 'reject') expect(s.ledger.some((l) => l.f === 'concord' && l.why.startsWith('Won '))).toBe(true);
      }
    }
    expect(swayed).toBeGreaterThan(5);
  });
});

describe('votes', () => {
  it('a tie goes to the side holding more influence', () => {
    const s = createGame(seatsFor(ALL), 4);
    start(s);
    for (const f of ALL) act(s, f, { type: 'ready' });
    s.influence.archive = 20;
    // Freehold's vote never arrives, leaving 2-2.
    s.secret.tamper.freehold = 'vanta';
    s.secret.tamperLog.push({ step: 1, by: 'vanta', target: 'freehold', caught: true });
    act(s, 'concord', { type: 'vote', choice: 'reject' }); act(s, 'vanta', { type: 'vote', choice: 'reject' });
    act(s, 'halcyon', { type: 'vote', choice: 'accept' }); act(s, 'archive', { type: 'vote', choice: 'accept' });
    act(s, 'freehold', { type: 'vote', choice: 'reject' });
    const o = s.outcomes[0];
    expect(o.jammed).toEqual(['freehold']);
    expect(o.tally).toEqual({ accept: 2, reject: 2 });
    expect(o.tieBroken).toBe(true);
    expect(o.result).toBe('accept');
    expect(o.caught).toEqual(['vanta']);
  });

  it('broadcasts no votes, objectives or pledges until the ending', () => {
    const s = createGame(seatsFor(['concord', 'vanta']), 4);
    start(s);
    act(s, 'concord', { type: 'ready' }); act(s, 'vanta', { type: 'ready' });
    act(s, 'concord', { type: 'ally', target: 'vanta', choice: 'accept' });
    act(s, 'concord', { type: 'vote', choice: 'accept' });
    const pub = publicView(s);
    expect(pub.secret.votes).toEqual({});
    expect(pub.secret.objectives).toEqual({});
    expect(pub.secret.alliances).toEqual([]);
    expect(pub.voted).toEqual(['concord']);
    const mine = privateView(s, 'vanta');
    expect(mine.alliances.filter((a) => a.from === 'concord')).toHaveLength(1);
    expect(OBJECTIVES[mine.objective]).toBeTruthy();
    expect(mine.myVote).toBeNull();
  });
});

describe('alliances', () => {
  const two = () => {
    const s = createGame(seatsFor(['concord', 'archive']), 7);
    start(s);
    act(s, 'concord', { type: 'ready' }); act(s, 'archive', { type: 'ready' });
    act(s, 'concord', { type: 'ally', target: 'archive', choice: 'accept' });
    const id = privateView(s, 'archive').alliances.find((a) => a.from === 'concord')!.id;
    act(s, 'archive', { type: 'allyReply', id, accept: true });
    return s;
  };

  it('a kept pledge is worth influence to both', () => {
    const s = two();
    act(s, 'concord', { type: 'vote', choice: 'accept' }); act(s, 'archive', { type: 'vote', choice: 'accept' });
    const al = s.outcomes[0].alliances.find((a) => a.from === 'concord')!;
    expect(al.status).toBe('kept');
    expect(s.ledger.filter((l) => /Kept a pledge/.test(l.why)).map((l) => l.f).sort()).toEqual(['archive', 'concord']);
  });

  it('a broken pledge is exposed at the reveal and costs the breaker', () => {
    const s = two();
    act(s, 'concord', { type: 'vote', choice: 'reject' }); act(s, 'archive', { type: 'vote', choice: 'accept' });
    const al = s.outcomes[0].alliances.find((a) => a.from === 'concord')!;
    expect(al.status).toBe('broken');
    expect(al.breakers).toEqual(['concord']);
    expect(s.ledger.some((l) => l.f === 'concord' && /Broke a pledge/.test(l.why))).toBe(true);
    expect(s.trust.archive.concord).toBeLessThan(0);
  });

  it('AI envoys answer offers at once', () => {
    const s = two();
    act(s, 'concord', { type: 'ally', target: 'vanta', choice: 'reject' });
    expect(['sealed', 'declined']).toContain(privateView(s, 'concord').alliances.find((x) => x.to === 'vanta')!.status);
  });
});

describe('sabotage and secrets', () => {
  it('a tampered vote never arrives; witnesses see who did it; unseen sabotage pays at the end', () => {
    const s = createGame(seatsFor(['concord', 'vanta', 'archive']), 8);
    start(s);
    for (const f of ['concord', 'vanta', 'archive'] as FactionId[]) act(s, f, { type: 'ready' });
    for (const f of ['concord', 'vanta', 'archive'] as FactionId[]) act(s, f, { type: 'vote', choice: 'accept' });
    for (const f of ['concord', 'vanta', 'archive'] as FactionId[]) act(s, f, { type: 'ready' });
    expect(s.phase.kind).toBe('explore');
    expect(act(s, 'vanta', { type: 'tamper', target: 'concord' }, { areas: { archive: 'engineering', concord: 'bridge' } })).toBe(true);
    expect(act(s, 'vanta', { type: 'tamper', target: 'archive' })).toBe(false); // once per game
    expect(privateView(s, 'archive').intel[0]).toMatch(/Halloran/);
    expect(privateView(s, 'concord').intel).toHaveLength(0);
    for (const f of ['concord', 'vanta', 'archive'] as FactionId[]) act(s, f, { type: 'seat', on: true });
    for (const f of ['concord', 'vanta', 'archive'] as FactionId[]) act(s, f, { type: 'vote', choice: 'equal' });
    const o = s.outcomes[1];
    expect(o.jammed).toContain('concord');
    expect(o.votes.concord).toBeNull();
    expect(o.caught).toContain('vanta'); // there was a witness
    expect(s.ledger.some((l) => l.f === 'vanta' && /Caught sabotaging/.test(l.why))).toBe(true);
  });

  it('interception reveals sealed orders privately', () => {
    const s = createGame(seatsFor(['halcyon']), 2);
    start(s);
    act(s, 'halcyon', { type: 'ready' });
    act(s, 'halcyon', { type: 'intercept', target: 'archive' });
    expect(privateView(s, 'halcyon').intel[0]).toMatch(/Intercepted orders to Archivist Tamsin Reyes/);
  });

  it('council statements: two each, vouching moves influence', () => {
    const s = createGame(seatsFor(['concord']), 3);
    start(s);
    act(s, 'concord', { type: 'ready' });
    // Two AI envoys speak for the table (one per side when they disagree).
    expect(s.statements.filter((x) => x.step === 1)).toHaveLength(2);
    expect(act(s, 'concord', { type: 'state', kind: 'back', option: 'accept' })).toBe(true);
    expect(act(s, 'concord', { type: 'state', kind: 'vouch', target: 'archive' })).toBe(true);
    expect(act(s, 'concord', { type: 'state', kind: 'distrust', target: 'vanta' })).toBe(false);
    expect(s.influence.archive).toBe(5 + INF.vouch);
  });
});

describe('the winner', () => {
  it('ranks by total influence, hidden objectives included, and names a single winner', () => {
    for (let seed = 1; seed < 40; seed++) {
      const s = play(seed, ['concord', 'vanta', 'freehold'], (st, f) => DECISIONS[currentDecision(st)!].options[(seed + f.length) % 2].id,
        (st, f) => (f === 'vanta' && st.phase.kind === 'explore' && st.phase.step === 2 ? [{ type: 'tamper', target: 'concord' }] : []));
      const st = standings(s);
      expect(st).toHaveLength(5);
      for (let i = 1; i < st.length; i++) expect(st[i - 1].total).toBeGreaterThanOrEqual(st[i].total);
      for (const r of st) {
        expect(r.total).toBe(s.influence[r.faction] + r.hidden.reduce((a, h) => a + h.d, 0));
        expect(r.met).toBe(OBJECTIVES[r.objective].met(s, r.faction));
      }
      expect(Array.isArray(truths(s))).toBe(true);
      const pub = publicView(s);
      expect(Object.keys(pub.secret.objectives)).toHaveLength(5);
    }
  });
});
