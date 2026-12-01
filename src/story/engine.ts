import { CIVS, tagReaction } from './civs';
import type { Beat, Choice, Civ, Reaction, Scenario, StoryState } from './types';

export function newStory(): StoryState {
  return { trust: { mirrow: 0, vanta: 0, halcyon: 0 }, harm: 0, flags: {}, picks: {} };
}

export interface Resolution {
  beats: Beat[];
  news: Partial<Record<Civ, string>>;
  /** Civilisations that will remember this (shown as a subtle toast). */
  reactions: Reaction[];
}

/**
 * Resolve a decision. Order matters:
 *  1. consequence beats + news are generated from the state BEFORE the choice
 *     (people react to the world they were in)
 *  2. apply() sets flags/harm
 *  3. trust shifts from each civilisation's values + choice-specific deltas
 */
export function decide(s: StoryState, sc: Scenario, choice: Choice): Resolution {
  const beats = choice.beats(s);
  const news = choice.news(s);
  choice.apply?.(s);
  s.picks[sc.id] = choice.id;
  const reactions: Reaction[] = [];
  for (const civ of Object.keys(CIVS) as Civ[]) {
    const delta = tagReaction(civ, choice.tags) + (choice.trust?.[civ] ?? 0);
    s.trust[civ] += delta;
    if (Math.abs(delta) >= 2) reactions.push({ civ, delta });
  }
  reactions.sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
  return { beats, news, reactions: reactions.slice(0, 2) };
}
