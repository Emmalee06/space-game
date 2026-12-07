import { aiChoice } from '../game/ai';
import { AGENDAS } from '../game/agendas';
import { FACTIONS } from '../game/factions';
import { scenarioFor } from '../game/scenarios';
import type { FactionId, GameState, PrivateView, Speaker } from '../game/types';
import { FACTION_IDS } from '../game/types';
import type { WalkerId } from './assets';

/**
 * Who lives aboard the ark, where they are during each scenario, and what
 * they say. Everything reads the shared state, so the ship talks about what
 * the council actually did. The crew each see the scenario from somewhere
 * different (navigation, engineering, the archive, the mess, the garden,
 * security): walking the ship and asking around is how you learn what is at
 * stake before the vote.
 */

export type CastKey = Speaker | 'ilse' | 'bram' | 'tamsin' | 'dov' | 'nim' | 'pell';

export const ENVOY_OF: Record<FactionId, Speaker> = { concord: 'varga', mirrow: 'oru', vanta: 'halloran', halcyon: 'quill', drift: 'lumen' };
export const FACTION_OF: Partial<Record<CastKey, FactionId>> = { varga: 'concord', oru: 'mirrow', halloran: 'vanta', quill: 'halcyon', lumen: 'drift' };

export const INFO: Record<WalkerId, { name: string; role: string; accent: string }> = {
  varga: { name: 'Director Varga', role: 'The Concord', accent: '#5ee8f0' },
  halloran: { name: 'Admiral Halloran', role: 'Vanta', accent: '#ff5fb4' },
  quill: { name: 'Chairman Quill', role: 'Halcyon Extraction', accent: '#ffc46a' },
  oru: { name: 'Oru', role: 'The Mirrow', accent: '#a8f0a0' },
  lumen: { name: 'Lumen-of-Many', role: 'The Drift', accent: '#caa9f3' },
  kite: { name: 'KITE', role: 'Lattice caretaker', accent: '#3fe0d0' },
  ilse: { name: 'Ilse Marr', role: 'Navigator', accent: '#a6b8f2' },
  bram: { name: 'Bram Okonkwo', role: 'Chief engineer', accent: '#f6b468' },
  tamsin: { name: 'Tamsin Reyes', role: 'Archivist', accent: '#b37ad4' },
  dov: { name: 'Dov', role: 'Quartermaster', accent: '#e4d2fa' },
  nim: { name: 'Nim', role: 'Gardener', accent: '#7ac66c' },
  pell: { name: 'Pell', role: 'Deck security', accent: '#ff7cc8' },
};

export interface CastMember { key: CastKey; who: WalkerId; faction: FactionId | null; area: string; range: [number, number]; speed: number }

const era = (s: GameState) => ('era' in s.phase ? s.phase.era : 0);

/** Everyone aboard who is not a player, and where they are right now. */
export function castFor(s: GameState): CastMember[] {
  const e = era(s), k = s.phase.kind;
  const at = (key: CastKey, area: string, a: number, b: number, speed = 38): CastMember => ({ key, who: key as WalkerId, faction: FACTION_OF[key] ?? null, area, range: [a, b], speed });
  const out: CastMember[] = [
    at('ilse', 'bridge', 160, 420),
    at('bram', 'engineering', 90, 480),
    at('tamsin', 'concourse', 240, 380),
    at('dov', 'quarters', 320, 460),
    at('nim', 'garden', 80, 480),
    at('pell', 'concourse', 560, 960, 46),
    at('kite', k === 'intro' ? 'concourse' : 'council', k === 'intro' ? 400 : 260, k === 'intro' ? 620 : 420, 50),
  ];
  // AI envoys: spread through the ship during a scenario (go find them), at the table otherwise.
  const spots: Record<Speaker, [string, number, number][]> = {
    varga: [['concourse', 600, 760], ['observatory', 160, 300], ['bridge', 330, 520], ['concourse', 200, 420]],
    halloran: [['bridge', 380, 560], ['engineering', 380, 640], ['concourse', 700, 980], ['bridge', 200, 420]],
    quill: [['observatory', 300, 560], ['concourse', 120, 300], ['engineering', 100, 300], ['quarters', 340, 520]],
    oru: [['garden', 200, 460], ['garden', 300, 520], ['lower', 520, 700], ['council', 120, 300]],
    lumen: [['observatory', 380, 600], ['lower', 300, 600], ['garden', 120, 300], ['observatory', 120, 400]],
    kite: [], sela: [],
  };
  for (const seat of s.seats) {
    if (seat.playerId) continue;
    const sp = ENVOY_OF[seat.faction];
    if (k === 'explore') { const [a, x0, x1] = spots[sp][(e - 1) % 4]; out.push(at(sp, a, x0, x1, sp === 'oru' ? 24 : 34)); }
    else out.push(at(sp, 'council', 140 + FACTION_IDS.indexOf(seat.faction) * 70, 160 + FACTION_IDS.indexOf(seat.faction) * 70, 20));
  }
  return out;
}

// ---------------------------------------------------------------------------- talk

export interface Memory { talks: Partial<Record<string, number>> }

/** A guess at what an AI envoy will vote, from what it lets slip (its real orders stay secret). */
export function guessLean(s: GameState, f: FactionId): string {
  const copy = JSON.parse(JSON.stringify(s)) as GameState;
  copy.rng = (s.seed ^ (era(s) * 7919) ^ (f.length * 104729)) | 0;
  return aiChoice(copy, f, era(s));
}

const short = (f: FactionId) => FACTIONS[f].short;

/** What a crew member (or KITE) says. They each know a different side of the scenario. */
export function crewTalk(key: CastKey, s: GameState, me: FactionId, mem: Memory): string[] {
  const n = mem.talks[key] ?? 0;
  mem.talks[key] = n + 1;
  const e = era(s), k = s.phase.kind;
  const last = s.outcomes[s.outcomes.length - 1];
  const hello: Partial<Record<CastKey, string>> = {
    kite: 'Oh! Hello. I\'m KITE. I look after the Lattice: the satellites every ship in the system uses to see, steer and speak.',
    ilse: `Ilse Marr, navigation. You're ${short(me)}'s envoy? Welcome aboard.`,
    bram: 'Bram Okonkwo. Chief engineer. Mind the conduit, it bites.',
    tamsin: 'Tamsin Reyes. I keep the archive. Every word said in that chamber gets written down.',
    dov: 'Dov. Quartermaster. If you\'re hungry, there\'s soup. If you\'re not, there\'s still soup.',
    nim: 'Oh. Hello. I\'m Nim. I keep the garden. The Mirrow loaned me to the ship. Or the ship to me.',
    pell: 'Pell. Deck security. Keep your hands where I can see them and we\'ll get along.',
  };
  const out: string[] = [];
  if (n === 0 && hello[key]) out.push(hello[key]!);
  if (k === 'intro') {
    const intro: Partial<Record<CastKey, string[]>> = {
      kite: ['This is the Elysium. Neutral ground. Five powers, one ship, nobody in charge.', 'Walk with WASD or the arrow keys. E talks and uses things. Shift if you\'re in a hurry. Tab opens your notes.', 'When you\'re ready, take your seat: the Council Chamber is through the grand doors in the middle of the concourse.'],
      ilse: ['We hold station between Ceres and Europa. Every route in the system crosses here.', 'Every ship out there steers by the Lattice. Including the warships. Especially the warships.'],
      bram: ['Reactor runs on Mire brine, like everyone\'s. That relay over there carries the council\'s votes to the Lattice.', 'If you ever see that relay panel open, you come and find me.'],
      tamsin: ['The question this council was founded on: how do you keep space peaceful when every power needs it for its own defence?', 'Nobody has answered it yet. They keep voting anyway.'],
      dov: ['Gossip? Halloran never sleeps. Quill tips in gold. Oru brings his own water. Lumen... floats.'],
      nim: ['Plants grow better here than on any station. The light comes straight off the planet.'],
      pell: ['Quiet corridors. I like them quiet. Engineering is off limits during sessions, by the way. Not that anyone listens.'],
    };
    out.push(...(intro[key] ?? ['...']).slice(n === 0 ? 0 : (n % 2), n === 0 ? 2 : (n % 2) + 1));
    return out;
  }
  if (k === 'explore') {
    const sc = scenarioFor(e);
    const lines: Partial<Record<CastKey, string[][]>> = {
      kite: [
        [`It's ${sc.title.toLowerCase()}. Talk to whoever you can. When you're ready, take your seat in the chamber. Nobody's rushing you.`],
        ['Envoys can be talked round, sometimes. Depends how much they like you. And what they were told to want.'],
        ['I\'ll be honest. I hate this part.'],
      ],
      ilse: [
        [['Forty-one hulls, no transponders. I can see their drives on the plot: old, patched, running on fumes. That isn\'t how an invasion looks. Or it\'s exactly how a clever one would.', 'Every power\'s defence net is lit up over Europa right now. One nervous gunner is all it takes.'],
          ['Whoever holds the targeting keys can turn every navigation satellite into a gun sight. Mine included.', 'If the keys go to one power, everyone else flies blind the moment they say so.'],
          ['Halcyon\'s drill ships are parked over Mire. Their fuel routes run past this ship.', 'Cheap fuel means cheap patrols. Everyone\'s navy wants Mire drilled. Nobody says it.'],
          ['It\'s accelerating. Ballistic, for now. If it\'s a weapon, it reaches Luna in under an hour.', s.lattice === 'dark' ? 'With the targeting layer gone I\'m reading it off radar like it\'s 1960.' : 'Every gun in the system just turned toward the Foundry.']][e - 1],
      ],
      bram: [
        [['If those ships want to dock, we\'d need to share air, water, power. We can. It\'d be tight.', 'And if someone shoots at them from this sky, the Sela will know which sky it came from.'],
          ['The keys are a chip. One chip. I\'ve held it. It\'s warm.', 'Burn it and nobody can aim the Lattice again. Including at the next thing that comes out of Jupiter\'s shadow.'],
          ['Every reactor in the sky drinks Mire brine. This one too.', s.flags.selaSettled ? 'The Sela ships run on it too, now. More mouths.' : 'Without it the fleets go cold. Every power knows it.'],
          ['The relay\'s humming. Everybody\'s sending orders at once.', 'If this goes wrong, I\'ve got the blast doors on a hair trigger. Never had to before.']][e - 1],
      ],
      tamsin: [
        [['First contact protocol? There isn\'t one. There\'s a draft. It\'s mostly about who gets to speak first.', 'History doesn\'t remember who was right. It remembers who fired.'],
          ['The Lattice was built as a commons: nobody owns the sky. Then every navy started using it.', s.flags.selaFired ? 'Since Europa, every power wants a hand on the trigger. They call it deterrence.' : 'Deterrence only works if nobody actually believes you\'ll use it. Or everybody does. I forget which.'],
          ['The Mirrow have never been asked anything by this council. They\'ve only been told.', 'The record shows three powers voted to "protect" places that later became bases. Just saying.'],
          ['Everything this council did for a decade led here. I\'ve been writing it all down.', last ? `Last session: ${last.shipNote}` : 'I hope someone reads it.']][e - 1],
      ],
      dov: [
        [['If they come aboard I\'ll need a bigger pot.', 'Half the crew want to feed them. The other half want to lock the hatches.'],
          ['Everyone\'s eating fast. Bad sign.', 'Halloran asked me which way the galley vents. Who asks that?'],
          ['Brine\'s rationed in the galley already. Hot water on Tuesdays.', 'Nim\'s been crying in the garden. Don\'t tell her I told you.'],
          ['Nobody\'s eating. That\'s the worst sign there is.']][e - 1],
      ],
      nim: [
        [['The Sela sing too. I heard them on the open band. Their song is very tired.'],
          ['Back home, the elders say a sky that can aim is a sky that will.', 'But they also say a sky that can\'t see is a sky that drowns.'],
          ['Mire is my home. Our ocean remembers every song ever sung into it.', 'If they drain the shallows the songs go too. Nobody can sing them back.'],
          [s.flags.mireDrained ? 'The shallows are quiet now. I keep watering these as if that helps.' : 'Please, whatever you choose. Choose it slowly.']][e - 1],
      ],
      pell: [
        [['If they\'re hostile, we\'re the first thing they\'d hit. If they\'re not, we\'re the first thing that could hit them.', 'I\'ve doubled the watch on Engineering. That relay carries every vote in the chamber.'],
          ['Somebody\'s been walking the Engineering deck at odd hours.', `Tension index: ${s.tension} of 10.`],
          ['Halcyon security asked for access to the comms array. I said no. They asked nicely, which worried me more.'],
          [`Tension index: ${s.tension}. I don't like the number.`, 'If it comes to it, I\'ll hold the chamber doors. Nobody leaves until it\'s settled.']][e - 1],
      ],
    };
    const pool = lines[key];
    if (pool) {
      const set = pool[n % pool.length];
      out.push(...(Array.isArray(set) ? set : [set]).flat() as string[]);
    } else out.push('...');
    return out;
  }
  // between and after: what happened
  if (last) {
    const after: Partial<Record<CastKey, string>> = {
      kite: last.jammed.length ? 'Something went wrong with the relay last session. I\'m looking into it. Quietly.' : 'The council has spoken. I\'m updating the sky.',
      ilse: last.shipNote,
      bram: last.jammed.length ? 'Someone had the relay panel off. The tool marks are fresh.' : 'Relay held. Good.',
      tamsin: `For the record: ${last.shipNote}`,
      dov: s.tension >= 6 ? 'Everyone\'s jumpy. Soup helps. Sometimes.' : 'Somebody sang in the mess last night. First time in weeks.',
      nim: s.flags.mireDrained ? 'The shallows are going quiet.' : 'The water at home is singing again.',
      pell: `Tension index: ${s.tension} of 10.`,
    };
    out.push(after[key] ?? '...');
  } else out.push('...');
  return out;
}

/** What an AI envoy says when you find them, and what they're leaning toward. */
export function envoyTalk(sp: Speaker, f: FactionId, s: GameState, me: FactionId, mem: Memory): { lines: string[]; lean: string | null } {
  const n = mem.talks[sp] ?? 0;
  mem.talks[sp] = n + 1;
  const t = s.trust[f][me], k = s.phase.kind, e = era(s);
  const greet: Partial<Record<Speaker, [string, string]>> = {
    varga: [`${short(me)}. I've read your file. It's thinner than I'd like.`, 'The Concord wrote half the treaties in this sky. We believe in most of them.'],
    halloran: ['You\'re standing in my light, envoy.', 'Peace is superiority nobody dares to test. Remember that.'],
    quill: ['Chairman Quill. Delighted. Probably.', 'Everything has a price. Even this conversation. I\'ll put it on your tab.'],
    oru: ['Hrrm. You walk loudly, young one.', 'Sit, if you like. We are not in a hurry. We are never in a hurry.'],
    lumen: ['...we have been watching your light...', '...we remember in centuries. you are a very short song...'],
  };
  const lines: string[] = [];
  if (n === 0) lines.push(greet[sp]![0]);
  const mood = t >= 2 ? { varga: 'You\'ve been straight with us. I notice.', halloran: 'You\'ve been useful. Don\'t stop.', quill: 'You\'re good for business. High praise.', oru: 'Your song and ours are in tune.', lumen: '...your light is warm to us...' }[sp as 'varga']
    : t <= -2 ? { varga: 'I haven\'t forgotten what you did.', halloran: 'You\'re on a list. Not a good one.', quill: 'Your credit with us is... poor.', oru: 'We sang your name once. Not again soon.', lumen: '...your light is cold to us now...' }[sp as 'varga'] : null;
  if (k !== 'explore') { lines.push(n === 0 ? greet[sp]![1] : mood ?? 'The council will meet soon. Everyone is circling.'); return { lines, lean: null }; }
  const sc = scenarioFor(e);
  const lean = guessLean(s, f);
  const label = sc.options.find((o) => o.id === lean)!.label.replace(/\.$/, '').toLowerCase();
  const view: Record<string, string[]> = {
    varga: ['We don\'t know what they want. That\'s the problem. That\'s always the problem.', 'Whoever holds the keys holds everyone else\'s safety hostage. Including ours.', 'The Concord needs fuel like everyone. I hate that sentence.', 'If we fire first, we\'re the reason the next war has a name.'],
    halloran: ['Forty-one hulls over a city. You call it asking. I call it a test.', 'Someone has to hold the trigger. Better a steady hand than a committee.', 'Fuel is fleets. Fleets are peace. Do the arithmetic.', 'Every second we talk, Luna gets closer to dying.'],
    quill: ['Refugees are expensive. Wars are more expensive. I\'ve run the numbers both ways.', 'Keys are an asset. Assets should be managed. By professionals.', 'Mire\'s brine runs every reactor in the system. Including the one under your feet.', 'It is our moon. It is not our order. I would very much like you to believe that.'],
    oru: ['Strangers who sing tired songs. We know that song.', 'A sky that can aim will one day fire. The water taught us that.', 'Our water remembers every song ever sung into it. Halcyon wants to drink it.', 'Slow down. The ocean has waited a million years.'],
    lumen: ['...the Sela are old friends of the dark between stars...', '...a web that sees everything should belong to no one...', '...the swamp-singers are small and their ocean is deep...', '...we have watched many small worlds do this. few remember it after...'],
  };
  lines.push(view[sp][e - 1]);
  const voice: Record<string, string> = {
    varga: `Between us? I'm inclined to ${label}. Unless someone gives me a reason not to.`,
    halloran: `I'll ${label}. Anyone who disagrees can explain it to my fleet.`,
    quill: `My board would like me to ${label}. My board is very persuasive.`,
    oru: `The water tells us to ${label}. The water is usually right.`,
    lumen: `...many of us lean to ${label}. not all of us...`,
  };
  lines.push(voice[sp]);
  if (mood) lines.push(mood);
  return { lines, lean };
}

// ---------------------------------------------------------------------------- things aboard

export type SpotUse =
  | { kind: 'text'; title: string; lines: string[] }
  | { kind: 'seat' } | { kind: 'tamper' } | { kind: 'intercept' } | { kind: 'telescope' };

export function useSpot(area: string, id: string, s: GameState, me: FactionId, priv: PrivateView | null): SpotUse {
  const T = (title: string, ...lines: string[]): SpotUse => ({ kind: 'text', title, lines });
  const e = era(s), k = s.phase.kind, last = s.outcomes[s.outcomes.length - 1];
  switch (`${area}.${id}`) {
    case 'council.seat': return k === 'explore' ? { kind: 'seat' } : T('YOUR SEAT', `${FACTIONS[me].name}, carved into the armrest.`, 'The chamber is quiet between sessions.');
    case 'engineering.relay': return k === 'explore' && !priv?.used.includes('tamper') ? { kind: 'tamper' } : T('COUNCIL RELAY', 'Every vote cast in the chamber runs through this cabinet to the Lattice.', priv?.used.includes('tamper') ? 'The panel you opened has been screwed shut again.' : 'The access panel is sealed between sessions.');
    case 'bridge.comms': return k === 'explore' && !priv?.used.includes('intercept') ? { kind: 'intercept' } : T('COMMS ARRAY', 'Every power\'s traffic home passes through here, encrypted. Mostly.', priv?.used.includes('intercept') ? 'Someone has changed the keys since you were last here.' : 'The array is quiet.');
    case 'observatory.telescope': return e ? { kind: 'telescope' } : T('TELESCOPE', 'Jupiter fills the eyepiece. Somewhere in its shadow, something is moving.');
    case 'concourse.plaque': return T('DEDICATION', 'THE ARK ELYSIUM. Neutral ground for all who share this sky.', 'Below it, someone has scratched: "for now".');
    case 'concourse.notices': return last
      ? T('NOTICE BOARD · LATEST', ...FACTION_IDS.filter((f) => last.news[f]).slice(0, 3).map((f) => `${short(f)} NEWS: "${last.news[f]}"`))
      : T('NOTICE BOARD', 'Welcome, envoys. The council convenes in the main chamber. Soup in the crew mess. (Dov)', 'LOST: one gold pen. Sentimental value. Reward. (Q.)');
    case 'concourse.archive': {
      const lines = s.outcomes.length ? s.outcomes.map((o) => `${scenarioFor(o.era).year} · ${scenarioFor(o.era).title}: ${o.shipNote}`) : ['No decisions recorded yet this decade.'];
      return T('COUNCIL ARCHIVE', ...lines);
    }
    case 'bridge.helm': return T('HELM', `Holding station. Tension index ${s.tension}/10.`, s.lattice === 'held' ? `Course data shared with ${short(s.latticeHolder!)}, by order.` : s.lattice === 'dark' ? 'Guidance offline. Manual flight only.' : 'Lattice guidance nominal.');
    case 'bridge.log': return T('CAPTAIN\'S LOG', ...[
      'Day 1. The envoys arrived. Varga brought paperwork. Halloran brought a bodyguard. Oru brought a bucket.',
      ...s.outcomes.map((o) => o.shipNote),
    ]);
    case 'council.rose': return T('THE ROSE WINDOW', 'Five petals, five powers.', 'One petal is a slightly different colour. Nobody agrees which.');
    case 'observatory.bench': return T('THE BENCH', 'You sit. The planet turns. For a moment nothing needs deciding.');
    case 'lower.hatch': return T('SHUTTLE BAY', 'Sealed during council sessions.', s.flags.selaSettled ? 'A Sela shuttle is docked inside, humming softly.' : 'Someone left a sticker: "HOME IS WHERE THE AIR IS".');
    case 'lower.mural': return T('THE MURAL', 'Two worlds painted hand in hand: Terra and Mire.', s.harm > 1 ? 'Someone has painted a crack through it.' : 'The paint is still fresh.');
    case 'quarters.bunk': return T('YOUR BUNK', 'Narrow. Clean. The pillow has the ship\'s crest on it.');
    case 'quarters.mess': return T('MESS TABLE', 'A pot of soup that is never quite empty.', s.tension >= 6 ? 'Half the bowls are untouched.' : 'Someone has carved five initials into the table.');
    case 'quarters.letters': {
      const ag = priv ? AGENDAS[priv.agenda] : null;
      return T(`MESSAGES · FROM ${FACTIONS[me].home.toUpperCase()}`, ...(ag ? [`SEALED ORDERS: "${ag.title}." ${ag.brief}`] : []), ...(priv?.intel ?? []).map((i) => `NOTE: ${i}`), s.tension >= 7 ? '"People are stockpiling. Is it going to happen? Tell us if it\'s going to happen."' : last ? `"Everyone here is talking about the vote. ${last.news[me] ?? ''}"` : '"Do us proud. And come home."');
    }
    case 'engineering.reactor': return T(`REACTOR · ${s.flags.mireDrained ? 'FUEL: ABUNDANT' : e >= 3 ? 'FUEL: RATIONED' : 'FUEL: NOMINAL'}`, 'It hums at a pitch you feel in your teeth.');
    case 'engineering.desk': return T('WORKBENCH', 'Bram\'s bench. A half-built music box, three spanners and a cold cup of tea.');
    case 'garden.window': return T('THE ROUND WINDOW', 'Through it, Mire is a green-blue smudge.', s.flags.mireDrained ? 'It looks paler than it used to.' : 'It looks like it\'s humming.');
    case 'garden.seedlings': return T('SEED TRAYS', s.flags.selaSettled ? 'Blue Sela seedlings, sprouting in neat rows.' : 'Seed trays. Labelled in three alphabets.');
    case 'garden.pond': return T('THE STILL POOL', 'Mire water. If you listen, it almost sings.', s.flags.mireDrained ? 'Tonight it is silent.' : '');
  }
  return T('...', 'Nothing more to see here.');
}
