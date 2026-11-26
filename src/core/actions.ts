import { CLAUSES } from './data/treaties';
import { runChain } from './effects';
import { chance, nextRandom } from './rng';
import { addNews, advisor, allianceMembersWith, leaderOf, player, rivals } from './state';
import type { ChainStep, ClauseId, Effect, FactionId, GameState, MemoryKind } from './types';
import { FACTION_IDS } from './types';

export type ActionTarget = 'domestic' | 'location' | 'faction' | 'treaty';

export interface ActionContext {
  locationId?: string;
  factionId?: FactionId;
  treatyId?: string;
  clauses?: ClauseId[];
}

export interface ActionDef {
  id: string;
  name: string;
  description: string;
  target: ActionTarget;
  ap: number;
  credits: number;
  /** Feeds the Leadership Paradox. Negative = conciliatory, positive = aggressive. */
  aggression: number;
  /** Return a string explaining why it's unavailable, or null if OK. */
  unavailable?: (s: GameState, ctx: ActionContext) => string | null;
  chain: (s: GameState, ctx: ActionContext) => ChainStep[];
  headline: (s: GameState, ctx: ActionContext) => string;
}

export interface ActionResult {
  ok: boolean;
  reason?: string;
  title: string;
  immediate: ChainStep[];
  /** Delayed steps the player gets a hint of but not the details. */
  pending: { stage: string; delay: number }[];
}

// ---- helpers ---------------------------------------------------------------

const P = (s: GameState) => s.playerFactionId;

/** Every other faction's leader reacts and remembers. */
function leadersReact(s: GameState, delta: number, memory: MemoryKind, text: string, only?: FactionId[]): Effect[] {
  return (only ?? rivals(s)).map((f) => ({ kind: 'opinion', characterId: leaderOf(s, f).id, delta, memory, text }) as Effect);
}

function relationsFrom(s: GameState, factions: FactionId[], delta: number): Effect[] {
  return factions.map((f) => ({ kind: 'relation', from: f, to: P(s), delta }) as Effect);
}

function presentAt(s: GameState, locationId: string, min = 15): FactionId[] {
  const loc = s.locations[locationId];
  return rivals(s).filter((f) => loc.influence[f] >= min);
}

function treatiesCovering(s: GameState, locationId: string) {
  return s.treaties.filter((t) => t.active && t.scope === locationId && t.signatories.includes(P(s)));
}

const needLocation = (s: GameState, ctx: ActionContext) =>
  !ctx.locationId ? 'Select a location.' : s.locations[ctx.locationId].habitability === 'ruined' ? 'This world is ruined.' : null;

const needRival = (s: GameState, ctx: ActionContext) =>
  !ctx.factionId || ctx.factionId === P(s) ? 'Select a rival faction.' : null;

// ---- action catalogue ------------------------------------------------------

export const ACTIONS: ActionDef[] = [
  // Domestic --------------------------------------------------------------
  {
    id: 'fund_military',
    name: 'Expand the Fleet',
    description: 'Pour credits into ships and soldiers. The admirals cheer; the ration lines grow.',
    target: 'domestic', ap: 1, credits: 40, aggression: 1,
    headline: (s) => `${player(s).short} announces major fleet expansion`,
    chain: (s) => [
      { stage: 'Immediate result', delay: 0, text: 'Fleet strength +12. The military is pleased.',
        effects: [{ kind: 'resource', factionId: P(s), military: 12 }, { kind: 'bloc', bloc: 'military', delta: 8 }] },
      { stage: 'Internal reaction', delay: 0, text: 'Citizens notice where the money went.',
        effects: [{ kind: 'bloc', bloc: 'citizens', delta: -4 }, { kind: 'opinion', characterId: advisor(s, 'commander').id, delta: 5, memory: 'favour', text: 'You funded the fleet when I asked.' }] },
      { stage: 'Political reaction', delay: 1, text: 'Rivals watch your shipyards nervously.',
        effects: [...relationsFrom(s, rivals(s), -3), { kind: 'tension', delta: 3 }] },
    ],
  },
  {
    id: 'invest_citizens',
    name: 'Invest in Habitats',
    description: 'Air, water, housing, schools. Unglamorous. Essential.',
    target: 'domestic', ap: 1, credits: 40, aggression: -1,
    headline: (s) => `${player(s).short} launches habitat renewal programme`,
    chain: (s) => [
      { stage: 'Immediate result', delay: 0, text: 'Citizens feel safer at home.',
        effects: [{ kind: 'bloc', bloc: 'citizens', delta: 10 }, { kind: 'bloc', bloc: 'military', delta: -2 }] },
      { stage: 'Long-term consequence', delay: 2, text: 'A healthier population pays more taxes.',
        effects: [{ kind: 'resource', factionId: P(s), credits: 30 }, { kind: 'opinion', characterId: advisor(s, 'tribune').id, delta: 6, memory: 'protected_people', text: 'You remembered the people.' }] },
    ],
  },
  {
    id: 'corporate_deals',
    name: 'Corporate Deregulation',
    description: 'Let the conglomerates off the leash. Instant money. They will want more.',
    target: 'domestic', ap: 1, credits: 0, aggression: 0,
    headline: (s) => `${player(s).short} signs sweeping deregulation package`,
    chain: (s) => [
      { stage: 'Immediate result', delay: 0, text: '+60 credits. Boardrooms celebrate.',
        effects: [{ kind: 'resource', factionId: P(s), credits: 60 }, { kind: 'bloc', bloc: 'corporations', delta: 8 }] },
      { stage: 'Internal reaction', delay: 0, text: 'Workers and researchers grumble.',
        effects: [{ kind: 'bloc', bloc: 'citizens', delta: -5 }, { kind: 'bloc', bloc: 'scientists', delta: -2 }] },
      { stage: 'Long-term consequence', delay: 3, text: 'Expectations rise. Last year\'s gift is this year\'s baseline.',
        effects: [{ kind: 'bloc', bloc: 'corporations', delta: -6 }, { kind: 'plot', characterId: advisor(s, 'executive').id, delta: 8 }] },
    ],
  },
  {
    id: 'science_grant',
    name: 'Research Freedom Grant',
    description: 'Fund open research with no military strings attached.',
    target: 'domestic', ap: 1, credits: 35, aggression: -1,
    headline: (s) => `${player(s).short} guarantees academic freedom in landmark grant`,
    chain: (s) => {
      const steps: ChainStep[] = [
        { stage: 'Immediate result', delay: 0, text: 'Scientists are delighted.', effects: [{ kind: 'bloc', bloc: 'scientists', delta: 10 }] },
      ];
      if (chance(s, 0.6))
        steps.push({ stage: 'Unexpected consequence', delay: 2, text: 'A breakthrough in fusion containment. Everyone wants a licence.',
          effects: [{ kind: 'resource', factionId: P(s), credits: 50 }, ...relationsFrom(s, rivals(s), 3)] });
      return steps;
    },
  },
  {
    id: 'intel_sweep',
    name: 'Intelligence Sweep',
    description: 'Point your spies at everyone, including your own cabinet.',
    target: 'domestic', ap: 1, credits: 25, aggression: 0,
    headline: () => 'Intelligence services report a quiet week (officially)',
    chain: () => [], // handled specially in performAction
  },

  // Location ---------------------------------------------------------------
  {
    id: 'diplomatic_mission',
    name: 'Open a Civilian Mission',
    description: 'Consulates, trade offices, cultural exchange. Soft influence.',
    target: 'location', ap: 1, credits: 20, aggression: -1,
    unavailable: needLocation,
    headline: (s, c) => `${player(s).short} opens civilian mission on ${s.locations[c.locationId!].name}`,
    chain: (s, c) => [
      { stage: 'Immediate result', delay: 0, text: 'Influence +8.',
        effects: [{ kind: 'influence', locationId: c.locationId!, factionId: P(s), delta: 8 }, { kind: 'bloc', bloc: 'citizens', delta: 2 }] },
      { stage: 'Political reaction', delay: 1, text: 'Locals appreciate the gesture.',
        effects: relationsFrom(s, presentAt(s, c.locationId!), 2) },
    ],
  },
  {
    id: 'research_station',
    name: 'Build Research Station',
    description: 'A legitimate presence. Also the first step of a certain loophole...',
    target: 'location', ap: 1, credits: 50, aggression: 0,
    unavailable: (s, c) =>
      needLocation(s, c) ??
      (s.locations[c.locationId!].installations.some((i) => i.type === 'research' && i.factionId === P(s)) ? 'You already have a station here.' : null),
    headline: (s, c) => `${player(s).short} breaks ground on research station at ${s.locations[c.locationId!].name}`,
    chain: (s, c) => [
      { stage: 'Immediate result', delay: 0, text: 'Station built. Influence +6, scientists pleased.',
        effects: [
          { kind: 'installation', locationId: c.locationId!, installation: { type: 'research', factionId: P(s), hidden: false } },
          { kind: 'influence', locationId: c.locationId!, factionId: P(s), delta: 6 },
          { kind: 'bloc', bloc: 'scientists', delta: 6 },
        ] },
    ],
  },
  {
    id: 'military_outpost',
    name: 'Deploy Military Outpost',
    description: 'Planting a flag without planting a flag. Publicly declared.',
    target: 'location', ap: 1, credits: 60, aggression: 2,
    unavailable: needLocation,
    headline: (s, c) => `${player(s).short} garrisons ${s.locations[c.locationId!].name}`,
    chain: (s, c) => {
      const loc = c.locationId!;
      const demil = treatiesCovering(s, loc).filter((t) => t.clauses.includes('demilitarised'));
      const steps: ChainStep[] = [
        { stage: 'Immediate result', delay: 0, text: 'Outpost operational. Influence +12.',
          effects: [
            { kind: 'installation', locationId: loc, installation: { type: 'military', factionId: P(s), hidden: false } },
            { kind: 'influence', locationId: loc, factionId: P(s), delta: 12 },
            { kind: 'bloc', bloc: 'military', delta: 5 },
          ] },
        { stage: 'Political reaction', delay: 0, text: 'Factions with interests here protest.',
          effects: [...relationsFrom(s, presentAt(s, loc), -8), { kind: 'tension', delta: 5 }] },
        { stage: 'Internal reaction', delay: 1, text: 'Garrison costs show up in the household budget.',
          effects: [{ kind: 'bloc', bloc: 'citizens', delta: -3 }] },
      ];
      if (demil.length) {
        s.leadership.brokenPromises++;
        steps.push({ stage: 'Unexpected consequence', delay: 0, text: `This violates ${demil[0].name}. Signatories feel betrayed.`,
          effects: [...relationsFrom(s, demil[0].signatories.filter((f) => f !== P(s)), -15),
            ...leadersReact(s, -12, 'broke_promise', `You militarised ${s.locations[loc].name} against our treaty.`, demil[0].signatories.filter((f) => f !== P(s)))] });
      }
      return steps;
    },
  },
  {
    id: 'covert_outpost',
    name: 'Covert Weapons Installation',
    description: 'Undeclared. Deniable. Until it isn\'t.',
    target: 'location', ap: 1, credits: 70, aggression: 2,
    unavailable: needLocation,
    headline: (s, c) => `Quiet construction reported near ${s.locations[c.locationId!].name}`,
    chain: (s, c) => [
      { stage: 'Immediate result', delay: 0, text: 'Hidden installation online. Influence +6, the military approves.',
        effects: [
          { kind: 'installation', locationId: c.locationId!, installation: { type: 'military', factionId: P(s), hidden: true } },
          { kind: 'influence', locationId: c.locationId!, factionId: P(s), delta: 6 },
          { kind: 'bloc', bloc: 'military', delta: 6 },
        ] },
    ],
  },
  {
    id: 'safety_zone',
    name: 'Declare Safety Zone',
    description: 'Requires your research station here. "Temporary." "Operational safety." Not a claim. Technically.',
    target: 'location', ap: 1, credits: 30, aggression: 1,
    unavailable: (s, c) =>
      needLocation(s, c) ??
      (!s.locations[c.locationId!].installations.some((i) => i.type === 'research' && i.factionId === P(s))
        ? 'Needs your research station here first.'
        : s.locations[c.locationId!].safetyZone ? 'A safety zone already exists here.' : null),
    headline: (s, c) => `${player(s).short} declares "temporary" exclusion zone on ${s.locations[c.locationId!].name}`,
    chain: (s, c) => {
      const loc = c.locationId!;
      const others = presentAt(s, loc, 1);
      const signers = treatiesCovering(s, loc).flatMap((t) => t.signatories).filter((f) => f !== P(s));
      return [
        { stage: 'Immediate result', delay: 0, text: 'Exclusion zone active. Your influence surges; others are squeezed out.',
          effects: [
            { kind: 'safety_zone', locationId: loc, factionId: P(s) },
            { kind: 'influence', locationId: loc, factionId: P(s), delta: 15 },
            ...others.map((f) => ({ kind: 'influence', locationId: loc, factionId: f, delta: -8 }) as Effect),
          ] },
        { stage: 'Unexpected consequence', delay: 1, text: 'Technically, you haven\'t claimed the territory. Practically, nobody else can use it.',
          effects: [{ kind: 'bloc', bloc: 'corporations', delta: 5 }] },
        { stage: 'Political reaction', delay: 2, text: 'Treaty partners realise what you did.',
          effects: [...relationsFrom(s, [...new Set([...signers, ...others])], -10),
            ...leadersReact(s, -6, 'embarrassed', `You exploited the safety-zone clause on ${s.locations[loc].name}.`, [...new Set([...signers, ...others])]),
            { kind: 'tension', delta: 4 }] },
      ];
    },
  },
  {
    id: 'orbital_strike',
    name: 'Orbital Strike (Nuclear)',
    description: 'Destroy every rival installation here. The world may not survive. Nothing resets after this.',
    target: 'location', ap: 2, credits: 0, aggression: 10,
    unavailable: (s, c) =>
      needLocation(s, c) ??
      (player(s).military < 40 ? 'Fleet strength below 40.' :
        !s.locations[c.locationId!].installations.some((i) => i.factionId !== P(s)) ? 'No rival installations here to target.' : null),
    headline: (s, c) => `NUCLEAR STRIKE ON ${s.locations[c.locationId!].name.toUpperCase()}`,
    chain: (s, c) => strikeChain(s, c.locationId!, P(s)),
  },

  // Faction ----------------------------------------------------------------
  {
    id: 'summit',
    name: 'Hold a Summit',
    description: 'Meet their leader in person. They will remember it.',
    target: 'faction', ap: 1, credits: 20, aggression: -1,
    unavailable: needRival,
    headline: (s, c) => `Leaders of ${player(s).short} and ${s.factions[c.factionId!].short} meet in person`,
    chain: (s, c) => {
      const leader = leaderOf(s, c.factionId!);
      const first = !leader.memories.some((m) => m.kind === 'first_meeting');
      return [
        { stage: 'Immediate result', delay: 0, text: first ? `You meet ${leader.name} for the first time.` : `${leader.name} welcomes you back.`,
          effects: [
            { kind: 'relation', from: c.factionId!, to: P(s), delta: 10, mutual: true },
            { kind: 'opinion', characterId: leader.id, delta: 8, memory: first ? 'first_meeting' : 'favour', text: first ? `We first met in ${s.year}.` : `We met again in ${s.year}.` },
          ] },
        { stage: 'Internal reaction', delay: 0, text: 'Hawks in your cabinet call it weakness.',
          effects: [{ kind: 'opinion', characterId: advisor(s, 'commander').id, delta: -3 }] },
      ];
    },
  },
  {
    id: 'sanctions',
    name: 'Impose Sanctions',
    description: 'Cut their trade. Your corporations lose customers too.',
    target: 'faction', ap: 1, credits: 0, aggression: 1,
    unavailable: needRival,
    headline: (s, c) => `${player(s).short} sanctions ${s.factions[c.factionId!].name}`,
    chain: (s, c) => [
      { stage: 'Immediate result', delay: 0, text: 'Their economy takes a hit.',
        effects: [{ kind: 'resource', factionId: c.factionId!, credits: -40 }, { kind: 'sanction', factionId: c.factionId!, turns: 3 },
          { kind: 'relation', from: c.factionId!, to: P(s), delta: -15 }] },
      { stage: 'Internal reaction', delay: 0, text: 'Your exporters are furious.', effects: [{ kind: 'bloc', bloc: 'corporations', delta: -5 }] },
      { stage: 'Political reaction', delay: 1, text: 'Their friends take note.',
        effects: relationsFrom(s, allianceMembersWith(s, c.factionId!).filter((f) => f !== P(s)), -6) },
    ],
  },
  {
    id: 'sabotage_satellites',
    name: 'Destroy Satellite Network',
    description: 'Blind their military surveillance. Surely nothing else depends on it.',
    target: 'faction', ap: 1, credits: 40, aggression: 4,
    unavailable: (s, c) => needRival(s, c) ?? (!s.factions[c.factionId!].satelliteNetwork ? 'Their network is already down.' : null),
    headline: (s, c) => `${s.factions[c.factionId!].name} satellite network goes dark`,
    chain: (s, c) => satelliteChain(s, c.factionId!),
  },
  {
    id: 'propose_treaty',
    name: 'Negotiate a Treaty',
    description: 'Pick the clauses yourself. Every clause is a promise, and every promise has a loophole.',
    target: 'faction', ap: 1, credits: 0, aggression: -1,
    unavailable: (s, c) => needRival(s, c) ?? (!c.clauses?.length ? 'Choose at least one clause.' : null),
    headline: () => '',
    chain: () => [], // handled specially
  },

  // Treaty ------------------------------------------------------------------
  {
    id: 'withdraw_treaty',
    name: 'Withdraw from Treaty',
    description: 'Free your hands. Everyone will remember you broke your word.',
    target: 'treaty', ap: 1, credits: 0, aggression: 2,
    unavailable: (s, c) => {
      const t = s.treaties.find((t) => t.id === c.treatyId);
      return !t || !t.active || !t.signatories.includes(P(s)) ? 'Not a signatory.' : null;
    },
    headline: (s, c) => `${player(s).short} withdraws from ${s.treaties.find((t) => t.id === c.treatyId)!.name}`,
    chain: (s, c) => {
      const t = s.treaties.find((t) => t.id === c.treatyId)!;
      const others = t.signatories.filter((f) => f !== P(s));
      return [
        { stage: 'Immediate result', delay: 0, text: 'You are no longer bound. The generals approve.',
          effects: [{ kind: 'bloc', bloc: 'military', delta: 4 }] },
        { stage: 'Political reaction', delay: 0, text: 'Former partners call it betrayal.',
          effects: [...relationsFrom(s, others, -12), ...leadersReact(s, -10, 'broke_promise', `You walked out of ${t.name}.`, others), { kind: 'tension', delta: 6 }] },
      ];
    },
  },
];

export const ACTIONS_BY_ID: Record<string, ActionDef> = Object.fromEntries(ACTIONS.map((a) => [a.id, a]));

// ---- shared chains (used by player, AI and rogue commanders) -------------

export function strikeChain(s: GameState, locationId: string, attacker: FactionId): ChainStep[] {
  const loc = s.locations[locationId];
  const victims = [...new Set(loc.installations.filter((i) => i.factionId !== attacker).map((i) => i.factionId))];
  const victim = victims[0] ?? rivals(s)[0];
  const others = FACTION_IDS.filter((f) => f !== attacker);
  const isPlayer = attacker === s.playerFactionId;
  const steps: ChainStep[] = [
    { stage: 'Immediate result', delay: 0, text: `Every rival installation on ${loc.name} is destroyed.`,
      effects: [
        ...victims.map((v) => ({ kind: 'destroy_installations', locationId, factionId: v }) as Effect),
        ...victims.map((v) => ({ kind: 'resource', factionId: v, military: -25 }) as Effect),
        { kind: 'tension', delta: 30 },
      ] },
    { stage: 'Unexpected consequence', delay: 0, text: `The blast took ${loc.name}'s civilian infrastructure with it. Millions become refugees.`,
      effects: [{ kind: 'habitability', locationId, to: loc.kind === 'planet' ? 'scarred' : 'ruined' }] },
    { stage: 'Political reaction', delay: 1, text: 'The system unites in condemnation. Sanctions follow.',
      effects: [
        ...others.map((f) => ({ kind: 'relation', from: f, to: attacker, delta: -30 }) as Effect),
        { kind: 'sanction', factionId: attacker, turns: 4 },
        { kind: 'alliance', name: 'Coalition of the Unburned', members: others, against: attacker },
      ] },
    { stage: 'Long-term consequence', delay: 3, text: `${s.factions[victim].name} retaliates.`,
      effects: [{ kind: 'resource', factionId: attacker, military: -15, credits: -40 }, { kind: 'tension', delta: 10 },
        { kind: 'influence', locationId: s.factions[attacker].homeLocationId, factionId: attacker, delta: -10 }] },
  ];
  if (isPlayer) {
    steps.splice(3, 0, { stage: 'Internal reaction', delay: 1, text: 'Your citizens demand your removal. Your scientists start packing.',
      effects: [{ kind: 'bloc', bloc: 'citizens', delta: -20 }, { kind: 'bloc', bloc: 'scientists', delta: -15 }, { kind: 'bloc', bloc: 'military', delta: 5 },
        ...leadersReact(s, -25, 'aggression', `You burned ${loc.name}.`)] });
  }
  return steps;
}

export function satelliteChain(s: GameState, target: FactionId): ChainStep[] {
  const neutrals = rivals(s).filter((f) => f !== target);
  const allies = allianceMembersWith(s, P(s));
  const steps: ChainStep[] = [
    { stage: 'Immediate result', delay: 0, text: `${s.factions[target].short} loses military surveillance.`,
      effects: [{ kind: 'satellites', factionId: target, online: false }, { kind: 'resource', factionId: target, military: -10 },
        { kind: 'relation', from: target, to: P(s), delta: -25 }] },
    { stage: 'Unexpected consequence', delay: 0, text: 'The network also ran civilian navigation and emergency communications.',
      effects: [{ kind: 'population', locationId: s.factions[target].homeLocationId, factor: 0.99 }, { kind: 'tension', delta: 8 }] },
    { stage: 'Political reaction', delay: 1, text: 'Neutral factions condemn the attack. Your allies question your judgement.',
      effects: [...relationsFrom(s, neutrals, -10), ...relationsFrom(s, allies, -5),
        ...leadersReact(s, -6, 'aggression', 'You blinded civilian navigation.', neutrals)] },
    { stage: 'Internal reaction', delay: 1, text: 'Your citizens protest, while your military celebrates the operation.',
      effects: [{ kind: 'bloc', bloc: 'citizens', delta: -8 }, { kind: 'bloc', bloc: 'military', delta: 8 }] },
  ];
  const joiners = neutrals.filter((f) => s.relations[f][P(s)] < 25);
  if (joiners.length)
    steps.push({ stage: 'Long-term consequence', delay: 3, text: `${s.factions[target].short} forms a military alliance with factions that previously stayed neutral.`,
      effects: [{ kind: 'alliance', name: `${s.factions[target].short} Defence Pact`, members: [target, ...joiners], against: P(s) }, { kind: 'tension', delta: 5 }] });
  return steps;
}

// ---- execution -------------------------------------------------------------

export function canPerform(s: GameState, id: string, ctx: ActionContext): string | null {
  const a = ACTIONS_BY_ID[id];
  if (!a) return 'Unknown action.';
  if (s.gameOver) return 'The game is over.';
  if (s.pendingDecisions.length) return 'Resolve the pending crisis first.';
  if (s.actionPoints < a.ap) return 'Not enough action points.';
  if (player(s).credits < a.credits) return 'Not enough credits.';
  return a.unavailable?.(s, ctx) ?? null;
}

export function performAction(s: GameState, id: string, ctx: ActionContext): ActionResult {
  const a = ACTIONS_BY_ID[id];
  const reason = canPerform(s, id, ctx);
  if (reason) return { ok: false, reason, title: a?.name ?? id, immediate: [], pending: [] };

  s.actionPoints -= a.ap;
  player(s).credits -= a.credits;
  s.leadership.thisTurnAggression += a.aggression;

  if (id === 'intel_sweep') return intelSweep(s);
  if (id === 'propose_treaty') return proposeTreaty(s, ctx.factionId!, ctx.locationId ?? null, ctx.clauses ?? []);
  if (id === 'safety_zone') s.flags.loopholeKnown = true;
  if (id === 'withdraw_treaty') {
    const t = s.treaties.find((t) => t.id === ctx.treatyId)!;
    t.signatories = t.signatories.filter((f) => f !== P(s));
    if (t.signatories.length < 2) t.active = false;
    s.leadership.brokenPromises++;
  }

  const steps = a.chain(s, ctx);
  const immediate = runChain(s, a.name, steps);
  addNews(s, a.headline(s, ctx), a.aggression >= 4 ? 'alarm' : a.aggression > 0 ? 'bad' : 'good', {
    major: a.aggression >= 4,
    body: immediate.map((st) => st.text).join(' '),
  });
  return {
    ok: true,
    title: a.name,
    immediate,
    pending: steps.filter((st) => st.delay > 0).map((st) => ({ stage: st.stage, delay: st.delay })),
  };
}

function intelSweep(s: GameState): ActionResult {
  const found: ChainStep[] = [];
  const bonus = advisor(s, 'spymaster').traits.loyalty * 0.2;
  for (const secret of [...s.secrets]) {
    if (nextRandom(s) < 0.55 + bonus) {
      revealSecret(s, secret.id);
      found.push({ stage: 'Immediate result', delay: 0, text: secret.text, effects: [] });
    }
  }
  for (const c of Object.values(s.characters)) {
    if (c.factionId === P(s) && c.alive && c.plot >= 25 && nextRandom(s) < 0.6 + bonus) {
      s.pendingDecisions.push({ id: `dec_${s.nextId++}`, eventId: 'advisor_plot', context: { characterId: c.id } });
      found.push({ stage: 'Unexpected consequence', delay: 0, text: `${c.name} (${c.title}) has been quietly building support against you.`, effects: [] });
    }
  }
  if (!found.length) found.push({ stage: 'Immediate result', delay: 0, text: 'Nothing found. Either everyone is honest, or everyone is careful.', effects: [] });
  addNews(s, `Intelligence sweep: ${found.length} finding(s)`, 'secret');
  return { ok: true, title: 'Intelligence Sweep', immediate: found, pending: [] };
}

export function revealSecret(s: GameState, secretId: string) {
  const idx = s.secrets.findIndex((x) => x.id === secretId);
  if (idx < 0) return;
  const [secret] = s.secrets.splice(idx, 1);
  for (const e of secret.onReveal) runChain(s, 'secret', [{ stage: 'Immediate result', delay: 0, text: '', effects: [e] }]);
  addNews(s, `REVEALED: ${secret.text}`, 'secret', { major: true });
}

/** Treaty negotiation: the AI weighs each clause against its own position. */
export function treatyAcceptance(s: GameState, target: FactionId, scope: string | null, clauses: ClauseId[]) {
  const reasons: string[] = [];
  let score = s.relations[target][P(s)] * 0.6 + leaderOf(s, target).opinion * 0.3;
  for (const cl of clauses) {
    let v = CLAUSES[cl].appeal;
    if (scope) {
      const loc = s.locations[scope];
      const theirs = loc.influence[target];
      const ours = loc.influence[P(s)];
      // Weaker parties love equal access; stronger ones resent it.
      if (cl === 'equal_access' || cl === 'no_exclusive_extraction') v += theirs < ours ? 8 : -6;
      if (cl === 'demilitarised') v += loc.installations.some((i) => i.type === 'military' && i.factionId === P(s)) ? 12 : -4;
    }
    score += v;
  }
  const avgAggro = recentAggression(s);
  if (avgAggro > 2.5) { score -= 15; reasons.push('They don\'t trust a hawk.'); }
  if (s.leadership.brokenPromises > 1) { score -= 8 * s.leadership.brokenPromises; reasons.push('You have broken treaties before.'); }
  if (s.relations[target][P(s)] < -20) reasons.push('Relations are hostile.');
  return { score, accepted: score >= 12, reasons };
}

function proposeTreaty(s: GameState, target: FactionId, scope: string | null, clauses: ClauseId[]): ActionResult {
  const { accepted, reasons, score } = treatyAcceptance(s, target, scope, clauses);
  const leader = leaderOf(s, target);
  const scopeName = scope ? s.locations[scope].name : 'the System';
  if (!accepted) {
    addNews(s, `${s.factions[target].short} rejects proposed accord on ${scopeName}`, 'bad');
    return { ok: true, title: 'Treaty rejected', pending: [],
      immediate: [{ stage: 'Political reaction', delay: 0, effects: [],
        text: `${leader.name} declines (score ${Math.round(score)}/12). ${reasons.join(' ') || 'The terms don\'t serve their interests.'}` }] };
  }
  const name = `The ${scopeName} Accord of ${s.year}`;
  s.treaties.push({ id: `treaty_${s.nextId++}`, name, scope, signatories: [P(s), target], clauses: [...clauses], active: true, signedTurn: s.turn });
  const immediate = runChain(s, 'treaty', [
    { stage: 'Immediate result', delay: 0, text: `${name} is signed. ${leader.name} shakes your hand.`,
      effects: [{ kind: 'relation', from: target, to: P(s), delta: 12, mutual: true },
        { kind: 'opinion', characterId: leader.id, delta: 6, memory: 'kept_promise', text: `We signed ${name} together.` },
        { kind: 'tension', delta: clauses.includes('non_aggression') ? -8 : -3 }] },
    { stage: 'Internal reaction', delay: 0, text: clauses.includes('demilitarised') ? 'The admirals hate the demilitarisation clause.' : 'Your cabinet is cautiously supportive.',
      effects: clauses.includes('demilitarised') ? [{ kind: 'bloc', bloc: 'military', delta: -6 }] : [{ kind: 'bloc', bloc: 'citizens', delta: 3 }] },
  ]);
  addNews(s, `${name} signed by ${player(s).short} and ${s.factions[target].short}`, 'good', { major: true });
  return { ok: true, title: 'Treaty signed', immediate, pending: [] };
}

export function recentAggression(s: GameState): number {
  const log = s.leadership.aggressionLog.slice(-5);
  if (!log.length) return 1;
  return log.reduce((a, b) => a + b, 0) / log.length;
}
