import { chronicle, computeFuture, pickEnding, truths, vignettes } from './endings';
import type { Civ, StoryState } from './types';

/**
 * NarrativeProvider: the seam for AI-generated storytelling.
 *
 * The simulation decides WHAT happened (flags, trust, the future). A narrator
 * only decides how it's TOLD. v1 ships the hand-written TemplateNarrator. An
 * LLM narrator can implement the same interface (e.g. via a serverless
 * function that calls a model with the decision history + civ ideologies) and
 * fall back to these templates when offline. Keep the facts in the engine so
 * the AI can never contradict the game.
 */
export interface History {
  endingId: string;
  title: string;
  epigraph: string;
  vignettes: ReturnType<typeof vignettes>;
  chronicle: Record<Civ, string>;
  truths: string[];
}

export interface NarrativeProvider {
  history(s: StoryState): Promise<History>;
}

export const TemplateNarrator: NarrativeProvider = {
  async history(s) {
    const fu = computeFuture(s);
    const e = pickEnding(s, fu);
    return { endingId: e.id, title: e.title, epigraph: e.epigraph, vignettes: vignettes(fu), chronicle: chronicle(s), truths: truths(s) };
  },
};

export let narrator: NarrativeProvider = TemplateNarrator;
export const setNarrator = (n: NarrativeProvider) => { narrator = n; };
