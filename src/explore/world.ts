import type { WalkerId } from '../art/ink/walkers';
import { WALKER_INFO } from '../art/ink/walkers';
import { aiEventChoice } from '../game/ai';
import { eventFor } from '../game/events';
import { FACTIONS } from '../game/factions';
import { NODE_DEF, controller } from '../game/map';
import type { FactionId, GameState, Speaker } from '../game/types';
import { FACTION_IDS } from '../game/types';
import type { AreaId } from './layout';

/**
 * Who lives aboard the ark, where they spend their time, and what they say.
 * Everything here reads the shared game state, so the ship talks about what
 * the players have actually done: the crew remember your votes, envoys lean
 * on the crisis according to their nature and their trust in you, terminals
 * show the real system.
 */

export type CastKey = Speaker | 'ilse' | 'bram' | 'tamsin' | 'dov' | 'nim' | 'pell';

export interface CastMember {
  key: CastKey;
  who: WalkerId;
  /** For envoys, the power they speak for. */
  faction: FactionId | null;
  label: string;
  speed: number;
}

export const ENVOY_OF: Record<FactionId, Speaker> = { concord: 'varga', mirrow: 'oru', vanta: 'halloran', halcyon: 'quill', drift: 'lumen' };
export const FACTION_OF: Partial<Record<CastKey, FactionId>> = { varga: 'concord', oru: 'mirrow', halloran: 'vanta', quill: 'halcyon', lumen: 'drift' };

const CREW: CastKey[] = ['ilse', 'bram', 'tamsin', 'dov', 'nim', 'pell'];

/** Everyone aboard who is not a player: the crew, KITE, and the envoys of AI-run powers. */
export function castFor(s: GameState): CastMember[] {
  const out: CastMember[] = CREW.map((k) => ({ key: k, who: k as WalkerId, faction: null, label: WALKER_INFO[k as WalkerId].name, speed: k === 'pell' ? 70 : 55 }));
  out.push({ key: 'kite', who: 'kite', faction: null, label: 'KITE', speed: 90 });
  for (const seat of s.seats) {
    if (seat.playerId) continue;
    const sp = ENVOY_OF[seat.faction];
    out.push({ key: sp, who: sp as WalkerId, faction: seat.faction, label: WALKER_INFO[sp as WalkerId].name, speed: sp === 'oru' ? 40 : 60 });
  }
  return out;
}

type Place = { area: AreaId; range: [number, number] };
const P = (area: AreaId, a: number, b: number): Place => ({ area, range: [a, b] });

/** Where each person spends this phase. Envoys gather in the council for a crisis. */
export function placeFor(key: CastKey, s: GameState): Place {
  const k = s.phase.kind, era = 'era' in s.phase ? s.phase.era : 0;
  const crisis = k === 'event';
  switch (key) {
    case 'varga': return crisis ? P('council', 420, 620) : P('command', 300, 900);
    case 'halloran': return crisis ? P('council', 880, 1080) : era % 2 ? P('bridge', 400, 1200) : P('concourse', 300, 900);
    case 'quill': return crisis ? P('concourse', 1300, 1500) : k === 'command' ? P('concourse', 1450, 1750) : P('observatory', 500, 1000);
    case 'oru': return crisis ? P('council', 650, 850) : P('garden', 250, 1000);
    case 'lumen': return crisis ? P('council', 1000, 1200) : P('observatory', 900, 1400);
    case 'kite': return crisis ? P('concourse', 1050, 1350) : k === 'intro' ? P('concourse', 1300, 1700) : P('bridge', 600, 1250);
    case 'ilse': return P('bridge', 450, 1300);
    case 'bram': return era === 3 || era === 2 ? P('engineering', 1100, 1500) : P('engineering', 500, 1100);
    case 'tamsin': return era % 2 ? P('observatory', 300, 800) : P('command', 750, 1000);
    case 'dov': return k === 'command' || k === 'intro' ? P('quarters', 800, 1150) : P('concourse', 1450, 1700);
    case 'nim': return P('garden', 200, 1100);
    case 'pell': return crisis ? P('concourse', 1080, 1320) : P('concourse', 250, 2150);
    default: return P('concourse', 600, 1800);
  }
}

// ---------------------------------------------------------------------------
// talking

export interface Memory { talks: Partial<Record<string, number>>; seen: Set<string> }

/** A conversation: lines (each by `who` or by the person you're talking to), then optional choices. */
export interface Convo {
  lines: { who?: CastKey; text: string }[];
  /** For envoys during a crisis: what they are leaning toward. */
  lean?: string;
}

const era = (s: GameState) => ('era' in s.phase ? s.phase.era : 0);
const short = (f: FactionId) => FACTIONS[f].short;
const youChose = (s: GameState, me: FactionId) => {
  const r = s.lastEvent;
  if (!r) return null;
  const ev = eventFor(r.era);
  return ev.options.find((o) => o.id === r.choices[me])?.label.replace(/\.$/, '').toLowerCase() ?? null;
};
const worldsOf = (s: GameState, f: FactionId) => Object.values(s.nodes).filter((n) => controller(n) === f).map((n) => n.name);
const pick = <T,>(xs: T[], n: number) => xs[n % xs.length];

/** What an AI envoy is leaning toward in the current crisis (a guess; nothing is final until the vote). */
export function leaning(s: GameState, f: FactionId): string {
  const copy = JSON.parse(JSON.stringify(s)) as GameState;
  copy.rng = (s.seed ^ (era(s) * 7919) ^ f.length * 104729) | 0;
  return aiEventChoice(copy, f);
}

export function talk(key: CastKey, s: GameState, me: FactionId, mem: Memory): Convo {
  const n = mem.talks[key] ?? 0;
  mem.talks[key] = n + 1;
  const f = FACTION_OF[key];
  if (f) return envoyTalk(key as Speaker, f, s, me, n);
  const k = s.phase.kind, e = era(s), mine = youChose(s, me), my = FACTIONS[me];
  const L = (...t: string[]) => ({ lines: t.map((text) => ({ text })) });
  switch (key) {
    case 'kite': {
      if (k === 'intro') return n === 0
        ? L('Oh! A new envoy. Hello. I\'m KITE. I look after the Lattice: the satellites that let every ship in the system see and speak.',
          'This is the Elysium. Neutral ground. Five powers, one ship, nobody in charge.',
          'Walk with A and D, or the arrow keys. Press E to talk or use things. Shift if you\'re in a hurry.',
          'When you\'re ready, the Council Chamber is through the big doors in the middle of the concourse. Everyone\'s waiting there.')
        : L(pick(['The Council Chamber is the grand door in the middle of the concourse. The one with all the gold.', 'The bridge is aft, the observatory forward. The lift goes down to the crew ring.', 'Press Tab to check your journal. I wrote some of it. Don\'t tell anyone.'], n));
      if (k === 'event') return L(pick([`It's ${eventFor(e).title.toLowerCase()}. Talk to whoever you can, then take your seat in the chamber.`, 'Envoys can be talked round, sometimes. Depends how much they like you.', 'I\'ll be honest. I hate this part.'], n));
      if (k === 'command') return L(pick(['The war table in the Command Centre takes your directives. Two per round. Choose carefully.', 'If you want a pact, talk to the envoy. It only binds if they sign too.', s.tension >= 6 ? 'Tension is high. Every fleet makes it worse. I\'m only saying.' : 'Things are calm. Calm-ish. Calm for us.'], n));
      return L(pick(['Still here. Still watching. Always am.', s.lattice === 'held' ? `${short(s.latticeHolder!)} holds my targeting keys now. I don't like it.` : s.lattice === 'dark' ? 'Half my eyes are closed now. It\'s very quiet.' : 'The sky is open. For now.'], n));
    }
    case 'ilse': return L(...pick([
      [n === 0 ? `Ilse Marr, navigation. You're ${my.short}'s envoy, right? Welcome aboard.` : 'Back again?', `We hold station between Ceres and Europa. Every route in the system crosses here. That's why the council meets on a ship.`],
      [s.lattice === 'dark' ? 'Without the Lattice I\'m plotting by hand. Like my great-grandmother. It\'s terrifying.' : s.lattice === 'held' ? `Every course I plot now gets copied to ${short(s.latticeHolder!)}. They say it's for safety.` : 'The Lattice draws every ship as a line of light. Busy night tonight.'],
      [s.flags.selaSettled ? 'The Sela ships hum when they pass. I think it\'s a greeting.' : s.flags.selaTitan ? 'The Sela fleet is still out by Titan. Nobody goes near them.' : 'Strange readings near Jupiter lately.', 'The star chart\'s right there if you want to see the whole system.'],
    ], n)!);
    case 'bram': return L(...pick([
      [n === 0 ? 'Bram Okonkwo. Chief engineer. Mind the conduit, it bites.' : 'You again. Good. Hand me that spanner. No, the other one.', 'Reactor\'s running on Mire brine, like everyone\'s. Without it this ship goes cold in a month.'],
      [e >= 3 && s.flags.mireDrained ? 'Fuel\'s cheap now. Pumps from Mire running day and night. I keep thinking about the frogs.' : e >= 3 && (s.flags.mireProtected || s.flags.sharedBrine) ? 'Brine\'s tight since the vote. We\'ll manage. Engineers always manage.' : 'Every reactor in the sky drinks from one swamp. Somebody\'s going to notice that.'],
      [s.lattice === 'held' ? 'The relay down here has a new lock on it. Not ours.' : s.lattice === 'dark' ? 'I pulled the targeting boards myself after the vote. Kept one. Don\'t tell KITE.' : 'That relay talks to the Lattice. If you see it flicker red, find me.'],
      [s.tension >= 7 ? 'I\'ve got the blast doors on a hair trigger. Never had to before.' : 'Quiet shift. I like quiet shifts.'],
    ], n)!);
    case 'tamsin': return L(...pick([
      [n === 0 ? 'Tamsin Reyes. I keep the archive. Every word said in that chamber gets written down.' : 'More for the record?', mine ? `The record says ${my.short} chose to ${mine}. History will want to know why.` : 'The record is still empty this decade. Not for long.'],
      [s.harm > 0 ? `Harm on the record: ${s.harm}. I have to write each one down by hand. Rules.` : 'Nobody has been hurt yet. I write that down too. It matters.'],
      [`The ${FACTION_IDS.map(short).join(', ')}. Five signatures on the founding charter. Two of them are already smudged.`],
      [s.pacts.length ? `Pacts in force: ${s.pacts.map(([a, b]) => `${short(a)}–${short(b)}`).join(', ')}.` : 'No pacts signed yet. Plenty of promises though.'],
    ], n)!);
    case 'dov': return L(...pick([
      [n === 0 ? 'Dov. Quartermaster. If you\'re hungry, there\'s soup. If you\'re not, there\'s still soup.' : 'Soup?', `${my.short} credits are ${s.factions[me].credits}, last I heard. Spend them before somebody else spends them for you.`],
      ['Gossip? Halloran never sleeps. Quill tips in gold. Oru brings his own water. Lumen... floats.'],
      [s.tension >= 6 ? 'Everybody\'s eating fast lately. Bad sign.' : 'Good mood in the mess. Somebody sang last night.', s.flags.selaSettled ? 'The Sela traded me a seed that grows into a spoon. I\'m not making that up.' : 'Running low on fresh greens. Ask Nim.'],
    ], n)!);
    case 'nim': return L(...pick([
      [n === 0 ? 'Oh. Hello. I\'m Nim. I keep the garden. The Mirrow loaned me to the ship. Or the ship to me.' : 'The garden is listening. So am I.', 'Plants grow better here than on any station. The light comes straight off the planet.'],
      [e >= 3 && s.flags.mireDrained ? 'My cousins write that the shallows are going quiet. I don\'t know what to tell them.' : s.flags.mireProtected || s.flags.sharedBrine ? 'The water at home is singing again. Thank you, if it was you.' : 'Mire is my home. Our ocean remembers every song ever sung into it. Every one.'],
      [s.flags.selaSettled ? 'The Sela gave us seeds. They\'re sprouting. Blue.' : 'Oru comes here to think. He says the leaves argue less than the council.'],
    ], n)!);
    case 'pell': return L(...pick([
      [n === 0 ? 'Pell. Deck security. Keep your hands where I can see them and we\'ll get along.' : 'Envoy.', `Tension index: ${s.tension} of 10. ${s.tension >= 8 ? 'If it reaches ten, someone fires. Nobody ever admits who.' : s.tension >= 5 ? 'Climbing.' : 'Holding.'}`],
      [Object.values(s.nodes).some((x) => Object.values(x.garrison).some((g) => g > 0)) ? `Fleets on station: ${Object.values(s.nodes).filter((x) => Object.values(x.garrison).some((g) => g > 0)).map((x) => x.name).join(', ')}.` : 'No fleets on station. Long may it last.'],
      [s.lastCommand?.strikes.length ? `After ${s.lastCommand.strikes.map((id) => NODE_DEF[id].name).join(' and ')}, I doubled the patrols. Old habits.` : 'Quiet corridors. I like them quiet.'],
    ], n)!);
  }
  return L('...');
}

function envoyTalk(sp: Speaker, f: FactionId, s: GameState, me: FactionId, n: number): Convo {
  const t = s.trust[f][me], k = s.phase.kind, e = era(s), d = FACTIONS[f];
  const warm = t >= 2, cold = t <= -2;
  const greet: Record<Speaker, string[]> = {
    varga: [`${FACTIONS[me].short}. I've read your file. It's thinner than I'd like.`, 'Director Varga. The Concord. I write the treaties nobody reads.'],
    halloran: ['Admiral Halloran. You\'re standing in my light.', 'Peace is superiority nobody dares to test. Remember that.'],
    quill: ['Chairman Quill. Halcyon Extraction. Delighted. Probably.', 'Everything has a price. Even this conversation. I\'ll put it on your tab.'],
    oru: ['Oru. Elder of the Shallows. You walk loudly, young one.', 'Sit, if you like. We are not in a hurry. We are never in a hurry.'],
    lumen: ['We are Lumen-of-Many. We have been watching your lights.', 'We remember in centuries. You are a very short song.'],
    kite: [], sela: [],
  };
  const mood = warm ? { varga: 'You\'ve been straight with us. I notice.', halloran: 'You\'ve been useful. Don\'t stop.', quill: 'You\'re good for business. High praise.', oru: 'Your song and ours are in tune.', lumen: 'Your light is warm to us.' }[sp as 'varga']
    : cold ? { varga: 'I haven\'t forgotten what you did.', halloran: 'You\'re on a list. Not a good one.', quill: 'Your credit with us is... poor.', oru: 'We sang your name once. We will not again soon.', lumen: 'Your light is cold to us now.' }[sp as 'varga']
    : null;
  const lines: string[] = [];
  if (n === 0) lines.push(greet[sp][0]);
  if (k === 'intro') {
    lines.push(n === 0 ? greet[sp][1] : pick([d.pitch, mood ?? 'The council will meet soon. Everyone is circling.'], n));
    return { lines: lines.map((text) => ({ text })) };
  }
  if (k === 'event') {
    const ev = eventFor(e);
    const lean = leaning(s, f);
    const label = ev.options.find((o) => o.id === lean)!.label.replace(/\.$/, '').toLowerCase();
    const voice: Record<string, string> = {
      varga: `Between us? I'm inclined to ${label}. Unless someone gives me a reason not to.`,
      halloran: `I'll ${label}. Anyone who disagrees can explain it to my fleet.`,
      quill: `My board would like me to ${label}. My board is very persuasive.`,
      oru: `The water tells us to ${label}. The water is usually right.`,
      lumen: `Our many minds lean to ${label}. Not all of us. Most.`,
    };
    lines.push(voice[sp]);
    if (mood) lines.push(mood);
    return { lines: lines.map((text) => ({ text })), lean };
  }
  if (k === 'command') {
    const ws = worldsOf(s, f);
    lines.push(pick([
      `${d.short} holds ${ws.length ? ws.join(', ') : 'nothing worth mentioning'}. We'd like to keep it that way.`,
      t >= 1 ? 'If you want a pact, I\'m listening.' : 'Pacts are only words. Show me something first.',
    ], n));
    if (mood) lines.push(mood);
    return { lines: lines.map((text) => ({ text })) };
  }
  // after a vote: what did they think of yours?
  const r = s.lastEvent;
  if (r) {
    const same = r.choices[f] === r.choices[me];
    lines.push(same ? pick(['We stood together on that one. Interesting.', 'Great minds. Or desperate ones.'], n) : pick(['You and I chose differently. Noted.', 'We didn\'t agree. That\'s allowed. For now.'], n));
  }
  if (s.lastCommand) {
    const theirs = s.lastCommand.orders[f] ?? [];
    const atMe = theirs.find((o) => o.target === me);
    if (atMe) lines.push(atMe.kind === 'pact' ? 'We offered you a pact, you know. Did you notice?' : 'We traded with you. Did you trade back?');
  }
  if (mood) lines.push(mood);
  if (!lines.length) lines.push(greet[sp][1]);
  return { lines: lines.map((text) => ({ text })) };
}

// ---------------------------------------------------------------------------
// things to look at

/** What a spot does: show text, or open one of the game's views. */
export type SpotUse =
  | { kind: 'text'; lines: string[] }
  | { kind: 'chart' } | { kind: 'telescope' } | { kind: 'directives' } | { kind: 'seat' } | { kind: 'journal' };

export function useSpot(area: AreaId, id: string, s: GameState, me: FactionId): SpotUse {
  const T = (...lines: string[]): SpotUse => ({ kind: 'text', lines });
  const e = era(s), k = s.phase.kind, my = FACTIONS[me];
  switch (`${area}.${id}`) {
    case 'bridge.chart': return { kind: 'chart' };
    case 'observatory.telescope': return { kind: 'telescope' };
    case 'command.directives': return k === 'command' ? { kind: 'directives' } : T('The war table is dark.', k === 'event' ? 'It wakes once the council has answered the crisis.' : 'It wakes when the council adjourns.');
    case 'council.seat': return k === 'event' || k === 'intro' ? { kind: 'seat' } : T(`Your seat. ${my.name} carved into the armrest.`, 'The chamber is quiet between sessions.');
    case 'command.intel': return { kind: 'journal' };
    case 'concourse.plaque': return T('THE ARK ELYSIUM. Neutral ground for all who share this sky.', 'Below it, someone has scratched: "for now".');
    case 'concourse.portholes': return T(s.lattice === 'dark' ? 'The sky is darker than it was. The Lattice lights are out.' : 'Lattice satellites drift past like slow sparks.', e >= 1 ? `Somewhere out there: ${eventFor(Math.max(1, e)).title.toLowerCase()}.` : 'Jupiter fills half the view.');
    case 'concourse.notices': {
      const r = s.lastEvent;
      if (!r) return T('NOTICE BOARD', 'Welcome, envoys. The council convenes in the main chamber. Soup in the crew mess. — Dov');
      return T('NOTICE BOARD · LATEST', ...FACTION_IDS.filter((f) => r.news[f]).slice(0, 3).map((f) => `${short(f)}: "${r.news[f]}"`));
    }
    case 'bridge.helm': return T(`Holding station. Tension ${s.tension}/10.`, s.lattice === 'held' ? `Course data shared with ${short(s.latticeHolder!)}, by order.` : s.lattice === 'dark' ? 'Guidance offline. Manual flight only.' : 'Lattice guidance nominal.');
    case 'bridge.log': return T('CAPTAIN\'S LOG', ...[
      'Day 1. The envoys arrived. Varga brought paperwork. Halloran brought a bodyguard. Oru brought a bucket.',
      e >= 1 ? 'The Sela came. ' + (s.flags.selaSettled ? 'They stayed.' : s.flags.selaTitan ? 'They went on to Titan.' : s.flags.selaGone ? 'They left.' : 'We are still deciding what they are.') : '',
      e >= 2 ? `The Lattice keys: ${s.lattice === 'held' ? 'held by ' + short(s.latticeHolder!) : s.lattice}.` : '',
    ].filter(Boolean));
    case 'command.archive': {
      const lines = ['THE ARCHIVE'];
      if (s.lastEvent) for (const f of FACTION_IDS) lines.push(`${short(f)} · ${eventFor(s.lastEvent.era).options.find((o) => o.id === s.lastEvent!.choices[f])?.label ?? '—'}`);
      else lines.push('No decisions recorded yet this decade.');
      return T(...lines);
    }
    case 'council.rose': return T('The rose window. Five petals, five powers.', 'One petal is a slightly different colour. Nobody agrees which.');
    case 'observatory.bench': return T('You sit. The planet turns. For a moment nothing needs deciding.');
    case 'lower.hatch': return T('Shuttle bay. Sealed during council sessions.', 'Someone left a sticker: "HOME IS WHERE THE AIR IS".');
    case 'lower.mural': return T('A mural of the five powers holding one star.', s.harm > 1 ? 'Someone has painted a crack through it.' : 'The paint is still fresh.');
    case 'quarters.bunk': return T('Your bunk. Narrow. Clean. The pillow has the ship\'s crest on it.');
    case 'quarters.mess': return T('The mess table. A pot of soup that is never quite empty.');
    case 'quarters.letters': return T(...letters(s, me));
    case 'engineering.reactor': return T(`REACTOR · ${s.flags.mireDrained ? 'FUEL: ABUNDANT' : e >= 3 ? 'FUEL: RATIONED' : 'FUEL: NOMINAL'}`, 'It hums at a pitch you feel in your teeth.');
    case 'engineering.relay': return T(`LATTICE RELAY · ${s.lattice.toUpperCase()}`, s.lattice === 'held' ? `Targeting keys: ${FACTIONS[s.latticeHolder!].name}.` : s.lattice === 'web' ? 'Targeting keys: everyone.' : s.lattice === 'dark' ? 'Targeting layer: destroyed.' : s.lattice === 'contested' ? 'Targeting keys: contested. KITE holding.' : 'Targeting keys: KITE.');
    case 'engineering.desk': return T('Bram\'s workbench. A half-built music box, three spanners and a cold cup of tea.');
    case 'garden.window': return T('Through the round window, Mire is a green smudge.', s.flags.mireDrained ? 'It looks paler than it used to.' : 'It looks like it\'s humming.');
    case 'garden.seedlings': return T(s.flags.selaSettled ? 'Blue Sela seedlings, sprouting in neat rows.' : 'Seed trays. Labelled in three alphabets.');
    case 'garden.pond': return T('A still pool, Mire water. If you listen, it almost sings.');
  }
  return T('Nothing more to see here.');
}

function letters(s: GameState, me: FactionId): string[] {
  const home = NODE_DEF[FACTIONS[me].home].name;
  const ws = worldsOf(s, me);
  const out = [`MESSAGES · from ${home}`];
  out.push(ws.includes(home) ? `"${home} is behind you. Mostly. Don't make us regret it."` : `"We've lost ground at home. Whatever you're doing up there, do it better."`);
  if (s.factions[me].credits <= 1) out.push('"The treasury is nearly empty. Please stop spending things."');
  if (s.tension >= 7) out.push('"People are stockpiling. Is it going to happen? Tell us if it\'s going to happen."');
  if (s.lastEvent) out.push(`"Everyone here is talking about the vote. ${s.lastEvent.news[me] ?? ''}"`);
  return out;
}
