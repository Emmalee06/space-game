import { describe, expect, it } from 'vitest';
import { decide, newStory } from '../src/story/engine';
import { ENDINGS, computeFuture, pickEnding, chronicle, truths, vignettes } from '../src/story/endings';
import { INTRO, OUTRO, SCENARIOS } from '../src/story/script';
import type { StoryState } from '../src/story/types';

/** Play every combination of choices (including the launch timeout). */
function allPaths(): { picks: string[]; s: StoryState }[] {
  const out: { picks: string[]; s: StoryState }[] = [];
  const walk = (i: number, s: StoryState, picks: string[]) => {
    if (i === SCENARIOS.length) { out.push({ picks, s }); return; }
    const sc = SCENARIOS[i];
    sc.intro(s);
    for (const c of sc.choices(s)) {
      const copy: StoryState = JSON.parse(JSON.stringify(s));
      const choice = sc.choices(copy).find((x) => x.id === c.id)!;
      const r = decide(copy, sc, choice);
      expect(r.beats.length).toBeGreaterThan(0);
      walk(i + 1, copy, [...picks, c.id]);
    }
  };
  walk(0, newStory(), []);
  return out;
}

describe('story', () => {
  const paths = allPaths();

  it('has an intro and outro', () => {
    expect(INTRO.length).toBeGreaterThan(5);
    expect(OUTRO.length).toBeGreaterThan(1);
  });

  it('walks every path to an ending with a full history', () => {
    expect(paths.length).toBe(4 * 4 * 4 * 5);
    for (const { s } of paths) {
      const fu = computeFuture(s);
      const e = pickEnding(s, fu);
      expect(ENDINGS[e.id]).toBeDefined();
      expect(vignettes(fu).length).toBe(3);
      expect(Object.values(chronicle(s)).every((l) => l.length > 10)).toBe(true);
      expect(truths(s).length).toBeGreaterThan(0);
    }
  });

  it('reaches every ending', () => {
    const counts: Record<string, number> = {};
    for (const { s } of paths) { const e = pickEnding(s, computeFuture(s)).id; counts[e] = (counts[e] ?? 0) + 1; }
    console.log('ending distribution', counts);
    for (const id of Object.keys(ENDINGS)) expect(counts[id] ?? 0, id).toBeGreaterThan(0);
  });
});
