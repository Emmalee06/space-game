import type { ClauseId } from '../types';

/**
 * Treaty clauses players can negotiate individually (design doc §3).
 * `loophole` documents how a clause can be exploited, shown to the player
 * once they've seen it done, and used by the AI to decide what to exploit.
 */
export const CLAUSES: Record<ClauseId, { text: string; appeal: number; loophole?: string }> = {
  equal_access: { text: 'All signatories have equal access to research sites.', appeal: 10 },
  disclose_military: { text: 'Military installations must be publicly disclosed.', appeal: 5 },
  no_exclusive_extraction: { text: 'Resource extraction must not prevent access for others.', appeal: 5 },
  safety_zones: {
    text: 'Temporary exclusion zones may be established for operational safety.',
    appeal: 10,
    loophole: 'Build a research facility, declare a huge safety zone, never leave. Not a claim, technically.',
  },
  non_aggression: { text: 'Signatories will not attack one another.', appeal: 15 },
  demilitarised: { text: 'No military installations may be built in the covered territory.', appeal: -5 },
  trade_corridor: { text: 'Shipping lanes stay open to all signatories, even in wartime.', appeal: 10 },
};
