import { FACTIONS } from './factions';
import { OBJECTIVES } from './objectives';
import { DECISIONS } from './story';
import type { DecisionId, FactionId, GameState, OptionId } from './types';
import { rand } from './util';

/**
 * AI envoys for empty seats. Each votes from its faction's personality, its
 * sealed orders and how it feels about the others, with a dash of noise. They
 * play by the same rules as people: they never see anyone's vote. They can be
 * argued round, in person or in the chat, and they can break their word.
 */

/** What an AI faction would vote for in a decision. */
export function aiChoice(s: GameState, f: FactionId, d: DecisionId): OptionId {
  const p = FACTIONS[f].ai;
  const n = () => rand(s) * 0.5;
  const score: Partial<Record<OptionId, number>> = {};
  switch (d) {
    case 'contact':
      score.accept = p.care * 0.8 + p.openness * 0.9 + n();
      score.reject = p.aggression * 1.1 + (1 - p.openness) * 0.5 + n();
      break;
    case 'rights':
      score.equal = p.care + p.openness * 0.5 + n();
      score.control = p.aggression * 0.9 + p.greed * 0.4 + n();
      break;
    case 'space':
      score.cooperate = p.openness * 0.8 + p.care * 0.6 + n();
      score.compete = p.aggression * 0.9 + p.greed * 0.6 + n();
      break;
    case 'final3': {
      // The rising power wants to keep expanding; the others mostly want to stop it.
      const mine = s.power === f;
      score.unite = (mine ? 0 : p.care * 0.6 + p.openness * 0.5 + 0.3) + n();
      score.expand = (mine ? 2 : p.greed * 0.5 + p.aggression * 0.3) + n();
      break;
    }
    case 'final4': {
      // The empire wants the rebellion gone; the weaker factions would rather talk.
      const mine = s.power === f;
      score.negotiate = (mine ? 0 : p.care * 0.6 + p.openness * 0.5 + 0.3) + n();
      score.destroy = (mine ? 2 : p.aggression * 0.8 + p.greed * 0.2) + n();
      break;
    }
    default:
      score.punish = p.aggression * 0.6 + p.care * 0.5 + n();
      score.peace = p.openness * 0.5 + (1 - p.aggression) * 0.6 + n();
  }
  const ob = OBJECTIVES[s.secret.objectives[f]];
  const want = ob?.wants?.[d];
  if (want) score[want] = (score[want] ?? 0) + 1.2;
  // Orders about an earlier choice colour the later ones: whoever wanted the door shut wants control after.
  if (d === 'rights' && ob?.id === 'border') score.control = (score.control ?? 0) + 0.5;
  if (d === 'rights' && ob?.id === 'welcome') score.equal = (score.equal ?? 0) + 0.5;
  return (Object.entries(score) as [OptionId, number][]).sort((a, b) => b[1] - a[1])[0][0];
}

const decisionOf = (o: OptionId) => (Object.keys(DECISIONS) as DecisionId[]).find((d) => DECISIONS[d].options.some((x) => x.id === o));
const otherOption = (d: DecisionId, o: OptionId) => DECISIONS[d].options.find((x) => x.id !== o)!.id;

/** Will an AI faction pledge its vote to `choice` alongside `with_`? */
export function aiAccepts(s: GameState, f: FactionId, with_: FactionId, choice: OptionId): boolean {
  const p = FACTIONS[f].ai;
  if (s.secret.leans[f] === choice) return rand(s) < 0.9;
  const ob = OBJECTIVES[s.secret.objectives[f]];
  const d = decisionOf(choice);
  const want = d ? ob?.wants?.[d] : undefined;
  if (want && want !== choice) {
    // It would mean voting against its own orders. Unless it plans to break its word anyway.
    return ob.id === 'knife' || rand(s) < 0.05;
  }
  return rand(s) < Math.max(0.05, Math.min(0.7, 0.15 + p.openness * 0.3 + s.trust[f][with_] * 0.08)) || s.secret.objectives[f] === 'knife';
}

/** Will an AI faction break its pledge when the vote comes? */
export function aiBetrays(s: GameState, f: FactionId, with_: FactionId, choice: OptionId): boolean {
  const p = FACTIONS[f].ai;
  const ob = s.secret.objectives[f];
  if (ob === 'knife' && !s.deeds[f].includes('broke a pledge')) return rand(s) < 0.75;
  if (ob === 'friends') return false;
  if (s.secret.leans[f] === choice) return rand(s) < 0.03;
  return rand(s) < Math.max(0, p.aggression * 0.35 + p.greed * 0.25 - s.trust[f][with_] * 0.06);
}

/** Can an AI envoy be talked round, face to face? */
export function aiPersuaded(s: GameState, target: FactionId, by: FactionId, d: DecisionId, choice: OptionId): boolean {
  if (s.secret.leans[target] === choice) return true;
  const p = FACTIONS[target].ai;
  const ob = OBJECTIVES[s.secret.objectives[target]];
  const want = ob?.wants?.[d];
  const against = !!want && want !== choice;
  const chance = Math.max(0.08, Math.min(0.85, 0.25 + p.openness * 0.4 + s.trust[target][by] * 0.09 - p.aggression * 0.1 - (against ? 0.3 : 0)));
  return rand(s) < chance;
}

/** Is an AI envoy swayed by what someone argues in the chat? (Weaker than asking in person.) */
export function aiSwayedByChat(s: GameState, target: FactionId, by: FactionId, d: DecisionId, choice: OptionId): boolean {
  if (s.secret.leans[target] === choice) return false;
  const p = FACTIONS[target].ai;
  const ob = OBJECTIVES[s.secret.objectives[target]];
  if (ob?.wants?.[d] === otherOption(d, choice)) return rand(s) < 0.04;
  return rand(s) < Math.max(0.04, Math.min(0.5, 0.1 + p.openness * 0.25 + s.trust[target][by] * 0.07 - p.aggression * 0.1));
}

/** What an AI envoy says aboard when someone argues a position in the chat. */
export function aiChatReply(f: FactionId, agrees: boolean, swayed: boolean, speaker: string): string {
  const R: Record<FactionId, [string, string, string]> = {
    concord: [`${speaker} is right, and I\'ll say so in the chamber.`, `I hear you, ${speaker}. All right. You\'ve moved me.`, `With respect, ${speaker}, no. I\'ve read the reports too.`],
    vanta: [`For once I agree with ${speaker}. Don\'t get used to it.`, `...Fine. ${speaker} makes a fair point. I\'ll reconsider.`, `${speaker} hasn\'t had to bury anyone yet. It shows.`],
    halcyon: [`${speaker} speaks my language. Profitably.`, `${speaker}, you\'ve sold me. That doesn\'t happen often.`, `${speaker}, I\'ve run those numbers. They don\'t work.`],
    freehold: [`What ${speaker} said. The colonies agree.`, `Huh. Fair enough, ${speaker}. I\'m coming round.`, `Easy for you to say, ${speaker}. You don\'t live out on the edge.`],
    archive: [`${speaker}\'s argument matches the record. I agree.`, `That\'s a good point, ${speaker}. I\'ve changed my mind, and I\'ll note that I did.`, `${speaker}, the evidence doesn\'t support that. I\'m sorry.`],
  };
  return R[f][agrees ? 0 : swayed ? 1 : 2];
}
