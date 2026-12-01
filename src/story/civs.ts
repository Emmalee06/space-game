import type { Civ, Tag } from './types';

/**
 * AI civilisations. Each has values (how it reacts to the *kind* of decision
 * you make) rather than scripted reactions to specific choices. Adding a
 * scenario doesn't require writing reactions for everyone: their values do it.
 *
 * This is the hook for richer AI later: an LLM can be handed `values`,
 * `ideology` and the decision history and asked to voice the civilisation,
 * while these numbers stay the ground truth.
 */
export interface CivDef {
  id: Civ;
  name: string;
  ideology: string;
  values: Partial<Record<Tag, number>>;
  color: string;
}

export const CIVS: Record<Civ, CivDef> = {
  mirrow: {
    id: 'mirrow',
    name: 'The Mirrow',
    ideology: 'An amphibian choir-democracy. Decisions are sung until everyone agrees. Patient, ancient, easy to exploit.',
    values: { care: 2, open: 1, share: 1, force: -2, profit: -2, control: -1 },
    color: '#a8f0a0',
  },
  vanta: {
    id: 'vanta',
    name: 'Vanta',
    ideology: 'A neon surveillance state that believes peace is just superiority nobody dares to test.',
    values: { force: 2, control: 1, wait: -1, open: -1, share: -1 },
    color: '#ff5fb4',
  },
  halcyon: {
    id: 'halcyon',
    name: 'Halcyon Extraction',
    ideology: 'A corporation that owns a moon. Not evil, exactly. Just very, very good at invoices.',
    values: { profit: 2, open: 1, force: -1, control: -1, care: -1 },
    color: '#ffc46a',
  },
};

/** Trust change for one civ from a choice's tags. */
export function tagReaction(civ: Civ, tags: Tag[]): number {
  const v = CIVS[civ].values;
  return tags.reduce((sum, t) => sum + (v[t] ?? 0), 0);
}
