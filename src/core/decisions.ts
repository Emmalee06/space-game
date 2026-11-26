import { strikeChain } from './actions';
import { runChain } from './effects';
import { chance, pick } from './rng';
import { addNews, advisor, leaderOf, replaceCharacter, rivals } from './state';
import type { ChainStep, Effect, FactionId, GameState, PendingDecision } from './types';
import { FACTION_IDS } from './types';

/**
 * Crisis decisions: moments that stop the clock and force a hard choice.
 * Content is code-defined (not saved); only {eventId, context} lives in state.
 * Future: an LLM drafts the body text + extra options, the engine validates.
 */
export interface DecisionChoice {
  label: string;
  hint: string;
  resolve: (s: GameState, ctx: Record<string, string>) => ChainStep[];
}

export interface DecisionEvent {
  id: string;
  title: string;
  speakerId?: (s: GameState, ctx: Record<string, string>) => string;
  body: (s: GameState, ctx: Record<string, string>) => string;
  choices: DecisionChoice[];
}

const P = (s: GameState) => s.playerFactionId;

export const DECISIONS: Record<string, DecisionEvent> = {
  commander_strike_demand: {
    id: 'commander_strike_demand',
    title: 'The Commander Demands a Strike',
    speakerId: (s) => advisor(s, 'commander').id,
    body: (s, c) =>
      `${s.factions[c.factionId as FactionId]?.name ?? 'A rival'} has massed forces near ${s.locations[c.locationId].name}. ` +
      `${advisor(s, 'commander').name} insists on a pre-emptive nuclear strike before they move first.`,
    choices: [
      {
        label: 'Authorise the strike',
        hint: 'You will be remembered for this.',
        resolve: (s, c) => {
          s.leadership.thisTurnAggression += 10;
          return [
            { stage: 'Internal reaction', delay: 0, text: 'The commander salutes.',
              effects: [{ kind: 'opinion', characterId: advisor(s, 'commander').id, delta: 15, memory: 'favour', text: 'You had the nerve to strike.' }] },
            ...strikeChain(s, c.locationId, P(s)),
          ];
        },
      },
      {
        label: 'Refuse',
        hint: 'The commander may not accept your answer.',
        resolve: (s, c) => {
          const cmd = advisor(s, 'commander');
          const rogue = cmd.traits.hawkishness > 0.7 && cmd.opinion < 30 && chance(s, 0.45);
          const steps: ChainStep[] = [
            { stage: 'Internal reaction', delay: 0, text: `${cmd.name} leaves the room without a word.`,
              effects: [{ kind: 'bloc', bloc: 'military', delta: -8 }, { kind: 'opinion', characterId: cmd.id, delta: -15, memory: 'ignored_advice', text: 'You refused the strike.' }, { kind: 'plot', characterId: cmd.id, delta: 10 }] },
          ];
          if (rogue) {
            s.flags.rogueStrike = s.turn;
            steps.push({ stage: 'Unexpected consequence', delay: 0, text: `Your commander launches anyway. The world will blame you.`, effects: [] },
              ...strikeChain(s, c.locationId, P(s)));
            addNews(s, `${cmd.name} launches strike WITHOUT authorisation`, 'alarm', { major: true });
          }
          return steps;
        },
      },
      {
        label: 'Dismiss the commander',
        hint: 'Removes the threat. The officer corps will not forget.',
        resolve: (s) => {
          const old = advisor(s, 'commander');
          const fresh = replaceCharacter(s, old.id);
          addNews(s, `${old.name} dismissed as Supreme Commander; ${fresh.name} appointed`, 'bad', { major: true });
          return [{ stage: 'Internal reaction', delay: 0, text: 'The officer corps closes ranks.', effects: [{ kind: 'bloc', bloc: 'military', delta: -15 }] }];
        },
      },
    ],
  },

  installation_discovered: {
    id: 'installation_discovered',
    title: 'Your Secret Is Out',
    speakerId: (s, c) => leaderOf(s, c.factionId as FactionId).id,
    body: (s, c) =>
      `${s.factions[c.factionId as FactionId].name} has found an undeclared weapons installation of yours on ${s.locations[c.locationId].name}. ` +
      (c.rogue ? `You never ordered it. Your commander did.` : `They want an explanation.`) +
      ` You're facing an international crisis caused by your own government.`,
    choices: [
      {
        label: 'Deny everything',
        hint: 'Works if they can\'t prove it. They can.',
        resolve: (s, c) => {
          s.leadership.brokenPromises++;
          return [{ stage: 'Political reaction', delay: 0, text: 'Nobody believes you. Your word is worth less now.',
            effects: [{ kind: 'relation', from: c.factionId as FactionId, to: P(s), delta: -15 }, { kind: 'tension', delta: 8 },
              { kind: 'opinion', characterId: leaderOf(s, c.factionId as FactionId).id, delta: -15, memory: 'broke_promise', text: 'You lied to my face.' }] }];
        },
      },
      {
        label: 'Admit it and dismantle',
        hint: 'Honest. Humiliating for the military.',
        resolve: (s, c) => {
          const loc = s.locations[c.locationId];
          loc.installations = loc.installations.filter((i) => !(i.hidden && i.factionId === P(s)));
          return [{ stage: 'Political reaction', delay: 0, text: 'The crisis cools. Your generals feel betrayed.',
            effects: [{ kind: 'relation', from: c.factionId as FactionId, to: P(s), delta: 5 }, { kind: 'bloc', bloc: 'military', delta: -10 },
              { kind: 'tension', delta: -5 }, { kind: 'opinion', characterId: leaderOf(s, c.factionId as FactionId).id, delta: 8, memory: 'kept_promise', text: 'You came clean.' }] }];
        },
      },
      {
        label: 'Blame the commander publicly',
        hint: 'Saves face abroad. Makes an enemy at home.',
        resolve: (s, c) => {
          const cmd = advisor(s, 'commander');
          return [{ stage: 'Internal reaction', delay: 0, text: `${cmd.name} is publicly embarrassed. They will remember.`,
            effects: [{ kind: 'relation', from: c.factionId as FactionId, to: P(s), delta: -3 }, { kind: 'bloc', bloc: 'military', delta: -6 },
              { kind: 'opinion', characterId: cmd.id, delta: -40, memory: 'embarrassed', text: 'You blamed me in front of the whole System.' }, { kind: 'plot', characterId: cmd.id, delta: 20 }] }];
        },
      },
    ],
  },

  advisor_plot: {
    id: 'advisor_plot',
    title: 'A Knife in the Cabinet',
    speakerId: (s) => advisor(s, 'spymaster').id,
    body: (s, c) => {
      const t = s.characters[c.characterId];
      return `Your intelligence director slides a file across the table. ${t.name}, your ${t.title}, has been quietly building support to replace you. Plot strength: ${Math.round(t.plot)}%.`;
    },
    choices: [
      {
        label: 'Arrest them',
        hint: 'Ends the plot. Their bloc will be furious.',
        resolve: (s, c) => {
          const t = s.characters[c.characterId];
          const fresh = replaceCharacter(s, t.id);
          addNews(s, `${t.name} arrested for conspiracy; ${fresh.name} takes their post`, 'alarm', { major: true });
          return [{ stage: 'Internal reaction', delay: 0, text: `${t.name} is led away in cuffs.`, effects: t.bloc ? [{ kind: 'bloc', bloc: t.bloc, delta: -15 }] : [] }];
        },
      },
      {
        label: 'Confront them privately',
        hint: 'Could win them back. Could warn them.',
        resolve: (s, c) => {
          const t = s.characters[c.characterId];
          const won = chance(s, t.traits.loyalty);
          return won
            ? [{ stage: 'Immediate result', delay: 0, text: `${t.name} breaks down and swears loyalty.`,
                effects: [{ kind: 'plot', characterId: t.id, delta: -100 }, { kind: 'opinion', characterId: t.id, delta: 25, memory: 'favour', text: 'You gave me a second chance.' }] }]
            : [{ stage: 'Unexpected consequence', delay: 0, text: `${t.name} denies everything, and accelerates.`,
                effects: [{ kind: 'plot', characterId: t.id, delta: 20 }] }];
        },
      },
      {
        label: 'Do nothing',
        hint: 'Keep your enemies closer.',
        resolve: () => [{ stage: 'Immediate result', delay: 0, text: 'You file it away. For now.', effects: [] }],
      },
    ],
  },

  ally_warning: {
    id: 'ally_warning',
    title: 'A Message From an Old Friend',
    speakerId: (_s, c) => c.characterId,
    body: (s, c) => {
      const friend = s.characters[c.characterId];
      return `${friend.name}, ${friend.title} of the ${s.factions[friend.factionId].name}, sends you a private message: ` +
        `"${s.factions[c.attackerId as FactionId].name} plans to hit your positions. I shouldn't be telling you this."`;
    },
    choices: [
      {
        label: 'Act on the warning',
        hint: 'Prepare defences, but the attacker will wonder how you knew.',
        resolve: (s, c) => [{ stage: 'Immediate result', delay: 0, text: 'Your fleet is ready when they come. The attack is called off.',
          effects: [{ kind: 'resource', factionId: P(s), military: 8 }, { kind: 'relation', from: c.attackerId as FactionId, to: P(s), delta: -5 },
            { kind: 'opinion', characterId: c.characterId, delta: -5, text: 'You nearly exposed me.' }] }],
      },
      {
        label: 'Protect your source',
        hint: 'Take the hit. Keep the friend.',
        resolve: (s, c) => [{ stage: 'Immediate result', delay: 0, text: 'You absorb the blow quietly. Your friend notices.',
          effects: [{ kind: 'resource', factionId: P(s), military: -8 }, { kind: 'opinion', characterId: c.characterId, delta: 20, memory: 'kept_promise', text: 'You protected me when it cost you.' }] }],
      },
    ],
  },

  corporate_ultimatum: {
    id: 'corporate_ultimatum',
    title: 'Helios Freight Sends an Ultimatum',
    body: () =>
      'Helios Freight, the logistics giant every faction depends on, demands guaranteed tariff exemptions. Otherwise it shuts down its transport network. Nobody can supply a fleet without it.',
    choices: [
      {
        label: 'Give them what they want',
        hint: 'Corporations gain power over you.',
        resolve: (s) => [{ stage: 'Immediate result', delay: 0, text: 'Shipping continues. Helios grows bolder.',
          effects: [{ kind: 'resource', factionId: P(s), credits: -40 }, { kind: 'bloc', bloc: 'corporations', delta: 8 }, { kind: 'plot', characterId: advisor(s, 'executive').id, delta: 10 }] }],
      },
      {
        label: 'Refuse',
        hint: 'Helios halts shipping. Everyone suffers, not just you.',
        resolve: (s) => [
          { stage: 'Immediate result', delay: 0, text: 'Helios shuts down its network system-wide. Fleets everywhere go hungry.',
            effects: [...FACTION_IDS.map((f): Effect => ({ kind: 'resource', factionId: f, military: -10 })), { kind: 'bloc', bloc: 'corporations', delta: -10 }] },
          { stage: 'Political reaction', delay: 0, text: 'Other leaders respect you for standing up to Helios.',
            effects: rivals(s).map((f): Effect => ({ kind: 'relation', from: f, to: P(s), delta: 4 })) },
        ],
      },
    ],
  },

  refugee_crisis: {
    id: 'refugee_crisis',
    title: 'Refugees at the Docks',
    body: (s, c) => `Ships full of survivors from ${s.locations[c.locationId].name} are requesting permission to dock at your stations.`,
    choices: [
      {
        label: 'Take them in',
        hint: 'Costly. The System will remember your mercy.',
        resolve: (s) => [{ stage: 'Immediate result', delay: 0, text: 'Your stations are crowded, but people live.',
          effects: [{ kind: 'resource', factionId: P(s), credits: -40 }, { kind: 'bloc', bloc: 'citizens', delta: -4 },
            ...rivals(s).map((f) => ({ kind: 'opinion', characterId: leaderOf(s, f).id, delta: 6, memory: 'protected_people', text: 'You took in the refugees.' }) as Effect)] }],
      },
      {
        label: 'Close the docks',
        hint: 'Your citizens are relieved. Everyone else is watching.',
        resolve: (s) => [{ stage: 'Immediate result', delay: 0, text: 'The ships turn away. Some don\'t make it.',
          effects: [{ kind: 'bloc', bloc: 'citizens', delta: 4 },
            ...rivals(s).map((f) => ({ kind: 'opinion', characterId: leaderOf(s, f).id, delta: -6, memory: 'abandoned', text: 'You turned the refugees away.' }) as Effect)] }],
      },
    ],
  },
};

export function resolveDecision(s: GameState, decisionId: string, choiceIndex: number): ChainStep[] {
  const idx = s.pendingDecisions.findIndex((d) => d.id === decisionId);
  if (idx < 0) return [];
  const [pending] = s.pendingDecisions.splice(idx, 1);
  const ev = DECISIONS[pending.eventId];
  const choice = ev.choices[choiceIndex];
  addNews(s, `${ev.title}: you chose "${choice.label}"`, 'neutral', { major: true });
  return runChain(s, ev.title, choice.resolve(s, pending.context));
}

/** Check triggers at end of turn. At most one new crisis per turn keeps pacing sane. */
export function rollDecisions(s: GameState) {
  if (s.pendingDecisions.length) return;
  const push = (eventId: string, context: Record<string, string>) =>
    s.pendingDecisions.push({ id: `dec_${s.nextId++}`, eventId, context } as PendingDecision);

  const cmd = advisor(s, 'commander');
  const hostile = rivals(s).filter((f) => s.relations[f][P(s)] < -25);
  if (s.tension > 55 && hostile.length && cmd.traits.hawkishness > 0.55 && chance(s, 0.35)) {
    const enemy = pick(s, hostile);
    const target = Object.values(s.locations).find(
      (l) => l.habitability !== 'ruined' && l.installations.some((i) => i.factionId === enemy) && l.influence[P(s)] > 10,
    ) ?? Object.values(s.locations).find((l) => l.habitability !== 'ruined' && l.installations.some((i) => i.factionId === enemy));
    if (target) return push('commander_strike_demand', { factionId: enemy, locationId: target.id });
  }

  // Hidden installations get discovered.
  for (const loc of Object.values(s.locations)) {
    if (loc.installations.some((i) => i.hidden && i.factionId === P(s))) {
      const watchers = rivals(s).filter((f) => loc.influence[f] > 10 && s.factions[f].satelliteNetwork);
      if (watchers.length && chance(s, 0.15 + 0.05 * watchers.length)) {
        return push('installation_discovered', { factionId: pick(s, watchers), locationId: loc.id, ...(loc.id === s.flags.rogueSite ? { rogue: '1' } : {}) });
      }
    }
  }

  const ruinedRecently = Object.values(s.locations).find((l) => l.habitability !== 'thriving' && s.flags[`refugees_${l.id}`] !== true);
  if (ruinedRecently) {
    s.flags[`refugees_${ruinedRecently.id}`] = true;
    return push('refugee_crisis', { locationId: ruinedRecently.id });
  }

  // A foreign friend warns you (relationships > official relations).
  const friend = Object.values(s.characters).find((c) => c.alive && c.factionId !== P(s) && c.opinion > 45);
  const attacker = rivals(s).find((f) => s.relations[f][P(s)] < -30 && f !== friend?.factionId);
  if (friend && attacker && chance(s, 0.3)) return push('ally_warning', { characterId: friend.id, attackerId: attacker });

  if (s.tension > 40 && !s.flags.heliosUltimatum && chance(s, 0.12)) {
    s.flags.heliosUltimatum = s.turn;
    return push('corporate_ultimatum', {});
  }
}
