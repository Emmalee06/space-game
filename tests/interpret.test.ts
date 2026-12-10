import { describe, expect, it } from 'vitest';
import { interpret } from '../src/game/interpret';
import { COUNCILS, FINALS } from '../src/game/story';

const C1 = COUNCILS.C1.options, A = COUNCILS.A.options, B = COUNCILS.B.options;
const read = (t: string, opts = C1, key = 'C1') => interpret(t, opts, key).option;

describe('typed decisions', () => {
  it('reads plain answers', () => {
    expect(read('reject them')).toBe('reject');
    expect(read('Accept the aliens')).toBe('accept');
    expect(read('let them in, they need help')).toBe('accept');
    expect(read('turn them away')).toBe('reject');
    expect(read('close the border')).toBe('reject');
    expect(read('yes')).toBe('accept');
    expect(read('no')).toBe('reject');
    expect(read('2')).toBe('reject');
    expect(read('option 1')).toBe('accept');
    expect(read('the second one')).toBe('reject');
  });
  it('understands negation', () => {
    expect(read("don't accept them")).toBe('reject');
    expect(read('we should not turn them away')).toBe('accept');
    expect(read("I can't reject people who need shelter")).toBe('accept');
    expect(read("I'm against letting them in")).toBe('reject');
    expect(read('never let them dock')).toBe('reject');
  });
  it('asks when unclear', () => {
    expect(read('accept or reject?')).toBe(null);
    expect(read('i dunno')).toBe(null);
    expect(read('banana')).toBe(null);
    expect(interpret('hmm', C1, 'C1').clarify).toBeTruthy();
  });
  it('reads the later councils and finals', () => {
    expect(read('give them equal rights', A, 'A')).toBe('equal');
    expect(read('keep them under control', A, 'A')).toBe('control');
    expect(read("let's share and divide it fairly", B, 'B')).toBe('cooperate');
    expect(read('we race to win the best worlds', B, 'B')).toBe('compete');
    expect(read('put them on trial', FINALS.A1.options, 'A1')).toBe('punish');
    expect(read('pardon them, keep the peace', FINALS.A1.options, 'A1')).toBe('protect');
    expect(read('fight back from the tunnels', FINALS.A2.options, 'A2')).toBe('resist');
    expect(read('talk to them and bargain', FINALS.A2.options, 'A2')).toBe('negotiate');
    expect(read('keep my head down for my family', FINALS.A2.options, 'A2')).toBe('cooperate');
    expect(read('stand together and stop them', FINALS.B1.options, 'B1')).toBe('unite');
    expect(read('avoid a war, let it happen', FINALS.B1.options, 'B1')).toBe('allow');
    expect(read('open a channel and offer terms', FINALS.B2.options, 'B2')).toBe('negotiate');
    expect(read('crush them tonight', FINALS.B2.options, 'B2')).toBe('destroy');
  });
  it('reads a stake', () => {
    expect(interpret('reject them, all in', C1, 'C1').stake).toBe('all');
    expect(interpret('accept with 2 points', C1, 'C1').stake).toBe(2);
    expect(interpret('accept', C1, 'C1').stake).toBe(null);
  });
});
