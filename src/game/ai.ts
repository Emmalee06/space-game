import { FACTIONS } from './factions';
import { scenarioFor } from './scenarios';
import type { FactionId, GameState } from './types';
import { rand } from './util';

/**
 * AI envoys for empty seats. Each votes from its power's personality, its
 * secret agenda and how it feels about the others, with a dash of noise. They
 * play by the same rules as people: they never see anyone's vote.
 */

/** How much an agenda pushes an option in a scenario. */
const AGENDA_PULL: Record<string, Partial<Record<string, number>>> = {
  shelter: { welcome: 1.2, intercept: -1 },
  border: { intercept: 0.8, identify: 0.5, welcome: -1 },
  keys: { claim: 1.4, share: -0.5 },
  commons: { share: 1.2, claim: -0.8 },
  blind: { burn: 1.3, dark: 1 },
  pumps: { drill: 1.4, protect: -0.6 },
  shallows: { protect: 1.2, ask: 0.6, drill: -1.5 },
  nobody: { intercept: -1, strike: -1.2, call: 0.8, welcome: 0.3 },
  example: { intercept: 0.9, strike: 1.1 },
};

/** What an AI power would vote for in the current scenario. */
export function aiChoice(s: GameState, f: FactionId, era: number): string {
  const p = FACTIONS[f].ai;
  const pull = AGENDA_PULL[s.secret.agendas[f]] ?? {};
  const score: Record<string, number> = {};
  const n = () => rand(s) * 0.6;
  switch (era) {
    case 1:
      score.welcome = p.care + p.openness * 0.5 + n();
      score.intercept = p.aggression * 1.3 + n();
      score.identify = 0.55 + n();
      score.ignore = 0.25 + (1 - p.openness) * 0.3 + n();
      break;
    case 2:
      score.claim = p.aggression * 0.9 + p.greed * 0.4 + n();
      score.share = p.openness * 0.9 + p.care * 0.2 + n();
      score.burn = p.care * 0.6 - p.aggression * 0.3 + n();
      score.abstain = 0.3 + n();
      break;
    case 3:
      score.drill = f === 'mirrow' ? -9 : p.greed * 1.1 + (f === 'halcyon' ? 1 : 0) - p.care * 0.5 + n();
      score.protect = f === 'mirrow' ? 3 : p.care + s.trust[f].mirrow * 0.15 + n();
      score.ask = p.openness * 0.7 + p.care * 0.3 + n();
      score.abstain = 0.3 + n();
      break;
    default:
      score.strike = p.aggression * 1.2 + s.tension * 0.06 - p.care * 0.3 + (f === 'halcyon' ? -9 : 0) + n();
      score.call = p.openness + (s.trust[f].halcyon > 0 ? 0.3 : 0) + (f === 'halcyon' ? 3 : 0) + n();
      score.wait = 0.4 + n();
      score.dark = p.care * 0.6 + n() - 0.2;
  }
  for (const k of Object.keys(score)) score[k] += pull[k] ?? 0;
  return Object.entries(score).sort((a, b) => b[1] - a[1])[0][0];
}

/** Will an AI power pledge its vote to `choice` alongside `with_`? */
export function aiAccepts(s: GameState, f: FactionId, with_: FactionId, choice: string): boolean {
  const p = FACTIONS[f].ai;
  const lean = s.secret.leans[f];
  if (lean === choice) return rand(s) < 0.9;
  const never = (f === 'mirrow' && choice === 'drill') || (f === 'halcyon' && choice === 'strike');
  if (never) return false;
  return rand(s) < Math.max(0.05, Math.min(0.7, 0.12 + p.openness * 0.3 + s.trust[f][with_] * 0.08));
}

/** Will an AI power break its pledge when the vote comes? */
export function aiBetrays(s: GameState, f: FactionId, with_: FactionId, choice: string): boolean {
  const p = FACTIONS[f].ai;
  const agenda = s.secret.agendas[f];
  if (agenda === 'knife' && !s.deeds[f].includes('broke a pledge')) return rand(s) < 0.75;
  if (agenda === 'friends') return false;
  const lean = s.secret.leans[f];
  if (lean === choice) return rand(s) < 0.03;
  return rand(s) < Math.max(0, p.aggression * 0.35 + p.greed * 0.25 - s.trust[f][with_] * 0.06);
}

/** Can an AI envoy be talked round on its vote? */
export function aiPersuaded(s: GameState, target: FactionId, by: FactionId, choice: string): boolean {
  const p = FACTIONS[target].ai;
  const never = (target === 'mirrow' && choice === 'drill') || (target === 'halcyon' && choice === 'strike');
  if (never) return false;
  if (s.secret.leans[target] === choice) return true;
  const chance = Math.max(0.08, Math.min(0.85, 0.2 + p.openness * 0.4 + s.trust[target][by] * 0.09 - p.aggression * 0.1));
  return rand(s) < chance;
}

/** What an AI envoy says when the council opens (it states its position; it may still change). */
export function aiStatementText(f: FactionId, choice: string, era: number): string {
  const label = scenarioFor(era).options.find((o) => o.id === choice)!.label.replace(/\.$/, '').toLowerCase();
  const voice: Record<FactionId, string> = {
    concord: `The Concord's position is simple. We should ${label}. I'd like that in the minutes.`,
    vanta: `Vanta will ${label}. Anyone who disagrees can explain it to my fleet.`,
    halcyon: `My board would like us to ${label}. My board is very persuasive.`,
    mirrow: `The water tells us to ${label}. The water is usually right.`,
    drift: `Our many minds lean to ${label}. Not all of us. Most.`,
  };
  return voice[f];
}
