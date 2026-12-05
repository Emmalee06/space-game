import type { CharId, Scenario } from './characters';
import type { SectorId } from '../world/map';

/**
 * The story. One situation followed over twenty years:
 *
 *   Chapter 1 (2186)  Ice is found on Luma, a small moon nobody is allowed to touch.
 *   Chapter 2 (2196)  The colonies now drink Luma's water. The pump stops.
 *   Chapter 3 (2206)  Who decides who can travel to Luma at all?
 *
 * Every council decision pushes the world along four axes (military, shared,
 * corporate, divided). They change what the ship looks like, what NPCs are
 * doing ten years later, what the next chapter is about, and the ending.
 */

export const SHIP_NAME = 'the Elysium';
export const YEARS = [2186, 2196, 2206] as const;

/** Phase lengths in seconds. Only used to pace a table with no human players: people move the game on themselves. */
export const TIMING = {
  intro: 18,
  explore: [45, 38, 34] as const,
  gather: 10,
  council: 32,
  /** Seconds of council script before the ballot opens. */
  script: 9,
  result: 17,
  finalResult: 6,
  ending: 60,
};

export type Axis = 'military' | 'shared' | 'corporate' | 'divided';
export type World = Record<Axis, number>;
export const AXES: Axis[] = ['military', 'shared', 'corporate', 'divided'];

export function dominant(w: World): Axis {
  return [...AXES].sort((a, b) => w[b] - w[a] || AXES.indexOf(a) - AXES.indexOf(b))[0];
}

// ---------------------------------------------------------------------------
// Intel: things you can learn. Shown in your journal.
// ---------------------------------------------------------------------------

export type IntelId =
  | 'survey' | 'crew' | 'clause' | 'tank_parked' | 'rationing'
  | 'cut' | 'reserves' | 'convoys' | 'gum_books'
  | 'original' | 'letters' | 'routes' | 'egg';

export const INTEL: Record<IntelId, { title: string; text: string }> = {
  survey: { title: 'Pebble\'s survey', text: 'There is enough ice under Luma for every colony for about a century, if nobody wastes it.' },
  crew: { title: 'Intercepted', text: "A mining crew paid by Gum's company is already on its way to Luma. Two days out." },
  clause: { title: 'Article 4', text: 'The protected-moon agreement allows building on Luma "to protect it". It doesn\'t say from what.' },
  tank_parked: { title: 'Tank', text: 'Tank parked on Luma because nobody had told him not to. He has been guarding it from everyone, including the people who own the agreement.' },
  rationing: { title: 'The colonies', text: 'Three colonies are already rationing water. They have been asking about Luma for a year.' },
  cut: { title: 'The pump', text: 'The pump relay was not worn out. Someone pulled the coupling by hand.' },
  reserves: { title: 'Reserves', text: "At today's use, Luma lasts sixty years. If it's sold off-system, twenty." },
  convoys: { title: 'Convoys', text: 'Water convoys take the long way round three restricted zones. Nobody remembers who drew them.' },
  gum_books: { title: "Gum's books", text: "Gum's company has been buying up the routes to Luma under four different names." },
  original: { title: 'The original agreement', text: 'Article 1: "No party shall control access to Luma." Everyone signed it. Nobody has read it since.' },
  letters: { title: 'Undelivered', text: "Miso has a stack of letters from Luma that he hasn't been allowed to deliver for six months." },
  routes: { title: 'Routes', text: 'Half the routes to Luma are closed, and nobody can say who closed them.' },
  egg: { title: 'Egg', text: "Egg has been kept warm by the reactor. Whatever's inside is doing well." },
};

// ---------------------------------------------------------------------------
// Chapters and their council decisions
// ---------------------------------------------------------------------------

export type Hologram = 'luma_zone' | 'luma_pump' | 'luma_routes';

export interface BallotOption {
  id: string;
  label: string;
  /** One honest but incomplete line. Consequences are not spelled out. */
  hint: string;
  chars?: CharId[];
  needIntel?: IntelId;
  tension: number;
  axis: Partial<World>;
  sectorBonus?: [SectorId, number];
  voterBonus?: number;
  allBonus?: number;
  /** Everyone pays this to a shared fund. */
  allCost?: number;
  charBonus?: [CharId, number];
  flags?: string[];
  /** Lines over the outside cutscene. Short, plain. */
  outcome: string[];
  /** One NPC reaction in the chamber when it wins. */
  react: [string, string];
}

export interface ChapterDef {
  title: string;
  short: string;
  scenario: Scenario;
  holo: Hologram;
  question: string;
  objective: string;
  ballot: BallotOption[];
  deadlock: { tension: number; axis: Partial<World>; outcome: string[]; react: [string, string] };
}

export const CHAPTERS: ChapterDef[] = [
  {
    title: '2186 — The Ice on Luma',
    short: 'The Ice on Luma',
    scenario: 'resource',
    holo: 'luma_zone',
    question: 'There is ice on Luma. Who gets to touch it?',
    objective: 'Find out what is on Luma and who wants it. Call the council when you are ready.',
    ballot: [
      { id: 'guard', label: 'Make Luma a security zone', hint: "Tank's people guard it. Nobody lands without clearance.", tension: 6, axis: { military: 2 }, sectorBonus: ['grid', 12], flags: ['luma_guarded'],
        outcome: ['Two patrol boats went to Luma the same week.', 'Tank was asked to move his vehicle. He was given a bigger one.'], react: ['tank', 'Oh. Right. I\'ll need a bigger tank.'] },
      { id: 'station', label: 'Build a shared research station', hint: 'Everyone gets access. Everyone pays for it.', tension: -8, axis: { shared: 2 }, allBonus: 4, allCost: 4, flags: ['luma_station'],
        outcome: ['The station took four years to build and three to agree on a name.', 'It ended up being called Station.'], react: ['pebble', "Good. I'll want a window."] },
      { id: 'lease', label: "Sell mining rights to Gum's company", hint: 'Money now. Somebody else runs it.', tension: 0, axis: { corporate: 2 }, voterBonus: 8, flags: ['luma_leased'],
        outcome: ["Gum's crew landed two days later. They'd already packed."], react: ['gum', 'Lovely. Lovely, lovely.'] },
      { id: 'claim', label: 'Let each faction claim a part', hint: 'Fair, in a way. Whoever holds the Ice Mines starts ahead.', tension: 8, axis: { divided: 2 }, sectorBonus: ['mines', 14], flags: ['luma_claimed'],
        outcome: ['Luma was divided into four claims with a ruler and a lot of shouting.', 'The fences went up before the drills did.'], react: ['bread', 'I\'ll draw up four contracts. And a fifth for the arguments.'] },
      { id: 'trust', label: 'Put Luma in a trust run by the colonies', hint: 'Negotiate: the people who need the water look after it.', chars: ['juno'], tension: -12, axis: { shared: 2 }, charBonus: ['juno', 10], flags: ['luma_trust'],
        outcome: ['The colonies sent three people to run Luma.', 'They argued about everything except the water.'], react: ['bub', "Oh. Oh, they'll be so pleased. Sorry. I'm pleased."] },
      { id: 'clause', label: 'Use Article 4: build there "to protect it"', hint: 'Legal. The Ice Mines holder gets the building rights.', needIntel: 'clause', tension: 4, axis: { corporate: 1, military: 1 }, sectorBonus: ['mines', 16], flags: ['luma_clause'],
        outcome: ['A protective dome went up over the best ice field.', 'It protected it from everyone who wasn\'t paying for it.'], react: ['bread', 'Technically, that\'s allowed. Unfortunately.'] },
    ],
    deadlock: { tension: 10, axis: { divided: 1 }, outcome: ['The council couldn\'t agree.', "Gum's mining crew landed anyway. So did two others."], react: ['bell', '(Bell rings once, quietly, as if embarrassed.)'] },
  },
  {
    title: '2196 — Dry Season',
    short: 'Dry Season',
    scenario: 'civilian',
    holo: 'luma_pump',
    question: 'The pump on Luma has stopped. Who keeps the water moving?',
    objective: 'Get the pump relay in Comms working. Find out why it stopped.',
    ballot: [
      { id: 'escort', label: 'Send armed convoys', hint: 'The water arrives. So do the guns.', tension: 6, axis: { military: 2 }, sectorBonus: ['grid', 10], flags: ['convoys'],
        outcome: ['The convoys ran on time, with escorts.', 'The colonies got used to warships bringing their water.'], react: ['grub', 'Finally, a sensible use of tanks.'] },
      { id: 'fund', label: 'Start a shared repair fund', hint: 'Every seat pays in. Nobody owns the pump.', tension: -10, axis: { shared: 2 }, allCost: 5, allBonus: 2, flags: ['fund'],
        outcome: ['The fund paid for a new pump, then for the paperwork about the pump.', 'The water came back after nine days.'], react: ['spoon', "I'll make soup. Everyone likes soup. I think."] },
      { id: 'contract', label: 'Hand the water to a delivery company', hint: 'Fast and reliable, at a price.', tension: 0, axis: { corporate: 2 }, voterBonus: 7, sectorBonus: ['shipyards', 8], flags: ['contract'],
        outcome: ['The water came back the next morning.', 'The bill came back the morning after.'], react: ['gum', 'You won\'t regret this. Well. Some of you won\'t.'] },
      { id: 'ration', label: 'Each colony looks after itself', hint: 'No one waits for the council.', tension: 6, axis: { divided: 2 }, sectorBonus: ['mines', 10], flags: ['ration'],
        outcome: ['Every colony built its own pipe.', 'Some of them worked.'], react: ['miso', 'So who do I deliver to now? Everyone? Separately?'] },
      { id: 'pact', label: 'Trade water for open routes', hint: 'Negotiate: the colonies share water, everyone keeps the lanes open.', chars: ['juno'], tension: -14, axis: { shared: 2 }, charBonus: ['juno', 10], flags: ['water_pact'],
        outcome: ['The colonies agreed to share. The lanes stayed open.', 'Miso doubled his routes.'], react: ['miso', 'Two routes! I\'ll need a second umbrella.'] },
      { id: 'inquiry', label: 'Find out who cut the pump first', hint: 'Nothing moves until we know. Accusations count double.', needIntel: 'cut', tension: 3, axis: { military: 1, divided: 1 }, flags: ['inquiry'],
        outcome: ['The inquiry took a month.', 'The colonies carried water in buckets, and remembered.'], react: ['tank', 'I\'ll put the kettle on. It\'ll be a long one.'] },
    ],
    deadlock: { tension: 10, axis: { divided: 2 }, outcome: ['The council couldn\'t agree.', 'Three colonies fixed the pump themselves and stopped asking the Elysium for anything.'], react: ['bub', 'They\'ve stopped writing. Is that good? It feels bad.'] },
  },
  {
    title: '2206 — The Route to Luma',
    short: 'The Route to Luma',
    scenario: 'peace',
    holo: 'luma_routes',
    question: 'Who decides who can travel to Luma?',
    objective: 'Last chance. Find what you need, settle your deals, and get to the council.',
    ballot: [
      { id: 'open', label: 'Open the routes under a joint authority', hint: 'Anyone can travel. Everyone answers for it.', tension: -10, axis: { shared: 3 }, allBonus: 5, flags: ['routes_open'],
        outcome: ['The checkpoints stayed up for a year, out of habit.', 'Then somebody turned one into a café.'], react: ['miso', 'I can go through? Today?'] },
      { id: 'zone', label: 'Security keeps control of the routes', hint: 'Safe, orderly, and on their terms.', tension: 5, axis: { military: 3 }, sectorBonus: ['lanes', 14], flags: ['routes_zone'],
        outcome: ['The routes stayed under guard.', 'Permits were issued in the order they were received.'], react: ['tank', 'We\'ll be fair. We\'ll be very thorough.'] },
      { id: 'charter', label: 'Sell the route charter', hint: 'Someone runs it properly. Someone owns it.', tension: 0, axis: { corporate: 3 }, voterBonus: 8, sectorBonus: ['shipyards', 10], flags: ['routes_charter'],
        outcome: ['The charter sold before lunch.', 'Travel got faster. Tickets got a monthly plan.'], react: ['gum', 'Pleasure doing business. It always is.'] },
      { id: 'split', label: 'Divide the routes between the factions', hint: 'Everyone gets their own road.', tension: 8, axis: { divided: 3 }, sectorBonus: ['relay', 12], flags: ['routes_split'],
        outcome: ['Four sets of routes, four sets of rules.', 'The maps stopped matching each other within a year.'], react: ['fin', 'Four maps. Great. I can\'t read one.'] },
      { id: 'home', label: 'Let Luma decide for itself', hint: 'Negotiate: the people who live there hold the keys.', chars: ['juno'], tension: -14, axis: { shared: 2, divided: 1 }, charBonus: ['juno', 12], flags: ['luma_free'],
        outcome: ['Luma wrote its own rules.', 'Most of them were about parking.'], react: ['bub', 'They\'ve asked for a seat. Can they have a seat?'] },
      { id: 'agreement', label: 'Enforce the original agreement', hint: 'Article 1. Nobody controls access. It was always there.', needIntel: 'original', tension: -16, axis: { shared: 3 }, voterBonus: 6, flags: ['agreement'],
        outcome: ['The original agreement was read aloud for the first time in twenty years.', 'It took eleven minutes. Several people were surprised by it.'], react: ['bread', 'I\'ve been waiting a very long time to say "as written".'] },
    ],
    deadlock: { tension: 12, axis: { divided: 2, military: 1 }, outcome: ['The council couldn\'t agree.', 'Everyone kept the routes they already held, and guarded them.'], react: ['dust', 'Please don\'t open the window.'] },
  },
];

// ---------------------------------------------------------------------------
// Council scripts. Short scenes played before the ballot opens. They read
// the history so the cast reacts to what actually happened.
// ---------------------------------------------------------------------------

export interface ScriptLine { who: string; text: string; act?: 'enter' | 'paper' | 'letters' | 'holo' | 'bell' | 'shake' }

export function councilScript(chapter: number, flags: readonly string[], world: World): ScriptLine[] {
  const has = (f: string) => flags.includes(f);
  if (chapter === 0) return [
    { who: 'bell', text: '(Bell rings.)', act: 'bell' },
    { who: 'tank', text: "Sorry. Couldn't find parking.", act: 'enter' },
    { who: 'bread', text: "About that. You've apparently parked on a protected moon.", act: 'paper' },
    { who: 'tank', text: 'Is that a problem?' },
    { who: 'bread', text: "It's become one.", act: 'holo' },
  ];
  if (chapter === 1) {
    const tank = has('luma_guarded') ? "The convoys can go tomorrow. With the right forms." : has('luma_leased') ? "Gum's people say it's not their pump. Gum says it is, for a fee." : "I'm on traffic duty now. Nobody listens to traffic duty.";
    return [
      { who: 'bell', text: '(Bell rings.)', act: 'bell' },
      { who: 'miso', text: "I've got forty letters from the colonies. They all say the same thing.", act: 'letters' },
      { who: 'bread', text: 'Water.' },
      { who: 'miso', text: "Mostly 'please'." },
      { who: 'tank', text: tank, act: 'holo' },
    ];
  }
  const miso = world.military >= world.shared || has('luma_claimed') || has('ration')
    ? "These are from Luma. I haven't been allowed through for six months."
    : world.corporate > world.shared ? "These are from Luma. They came with postage due. Quite a lot of it." : "These are from Luma. Mostly birthday cards. They're late because nobody fixed the beacon.";
  return [
    { who: 'bell', text: '(Bell rings.)', act: 'bell' },
    { who: 'bread', text: "I've brought the original agreement.", act: 'paper' },
    { who: 'tank', text: 'The one from twenty years ago?' },
    { who: 'bread', text: "Yes. Apparently nobody's read it since." },
    { who: 'miso', text: miso, act: 'letters' },
    { who: 'bread', text: "Right. We need to sort this out.", act: 'holo' },
  ];
}

/** The situation line at the start of a chapter, built from what happened. */
export function chapterAlarm(chapter: number, flags: readonly string[]): string {
  const has = (f: string) => flags.includes(f);
  if (chapter === 0) return 'Pebble found ice on Luma, the moon nobody is allowed to touch. Everyone has heard. The council meets soon.';
  if (chapter === 1) {
    const how = has('luma_guarded') ? 'Water from Luma needs security clearance now. The queue is eleven days long.'
      : has('luma_station') || has('luma_trust') ? "The colonies run on Luma's water. Nobody budgeted for repairs."
      : has('luma_leased') || has('luma_clause') ? "Gum's company sells Luma's water. The price went up again on Tuesday."
      : 'Luma is fenced into four claims, each selling water at its own price.';
    return `Ten years later. ${how} This morning, the pump stopped.`;
  }
  const how = has('convoys') ? 'The convoys turned into a permanent security zone.'
    : has('contract') ? 'The delivery company now owns most of the routes to Luma.'
    : has('ration') ? 'Every colony runs its own pipe and its own checkpoint.'
    : 'The shared pump works. Everyone argues about who pays for it.';
  return `Twenty years after the ice. ${how} Miso can't get his letters through.`;
}

// ---------------------------------------------------------------------------
// Ten years later: what happened to people. Picked from the world, not random.
// ---------------------------------------------------------------------------

export interface Vignette { npc: string; variant: string; line: string }

export function jumpVignettes(toChapter: number, world: World, flags: readonly string[]): Vignette[] {
  const has = (f: string) => flags.includes(f);
  const out: Vignette[] = [];
  const routesOpen = world.shared >= world.military && world.divided < 3;
  const v = npcVariant;
  if (toChapter === 1) {
    out.push({ npc: 'miso', variant: v('miso', 1, world, flags), line: routesOpen || has('miso_helped') ? 'Miso started his own delivery service. It has a hat.' : "Miso waits for permits now. He's very good at waiting." });
    out.push({ npc: 'tank', variant: v('tank', 1, world, flags), line: world.military >= 2 ? 'Tank got a bigger vehicle and a bigger title.' : 'Tank was moved to traffic duty. He enjoys the cones.' });
    out.push({ npc: 'pot', variant: v('pot', 1, world, flags), line: has('luma_station') || has('luma_trust') ? "Pot's plant grew a second leaf. The station gave it a window." : "Pot's plant grew a second leaf." });
    out.push({ npc: 'egg', variant: v('egg', 1, world, flags), line: has('egg_warm') ? 'Egg has started to wobble. Someone has been keeping it warm.' : 'Egg has a small crack. Nobody is sure if that is good.' });
  } else {
    out.push({ npc: 'tank', variant: v('tank', 2, world, flags), line: world.military >= 3 ? 'Tank commands the whole security fleet. He still apologises when he reverses.' : 'Tank retired. He grows tomatoes in a very small tank.' });
    out.push({ npc: 'miso', variant: v('miso', 2, world, flags), line: routesOpen || has('miso_helped') ? 'Miso Post has twelve couriers and one umbrella between them.' : world.corporate >= 3 ? 'Miso works for a delivery company now. He has a badge and a number.' : 'Miso lost the business when the routes closed. He still carries the lantern.' });
    out.push({ npc: 'egg', variant: v('egg', 2, world, flags), line: eggLine(world, flags) });
    out.push({ npc: 'box', variant: v('box', 2, world, flags), line: has('box_rich') ? 'Box came back in a much more expensive box.' : has('box_gone') ? 'Box disappeared. There is a note: "Moved. Don\'t follow."' : 'Box is still in the same corridor, in the same box.' });
  }
  return out;
}

function eggLine(world: World, flags: readonly string[]) {
  const d = dominant(world);
  const warm = flags.includes('egg_warm');
  if (d === 'shared') return warm ? 'Egg hatched. It turned out to be a gardener, and a good one.' : 'Egg hatched. It turned out to be a gardener. It is still learning.';
  if (d === 'military') return 'Egg hatched into a very small security officer. The helmet still fits.';
  if (d === 'corporate') return 'Egg hatched. Gum hired it before it had dried off.';
  return 'Egg hatched alone. It is not sure what it is yet. Nobody is.';
}

/** Which look an NPC has in a given chapter. Drives the sprite. */
export function npcVariant(id: string, chapter: number, world: World, flags: readonly string[]): string {
  const has = (f: string) => flags.includes(f);
  if (chapter === 0) return '';
  switch (id) {
    case 'tank': return chapter === 1 ? (world.military >= 2 ? 'big' : 'cone') : world.military >= 3 ? 'fleet' : 'retired';
    case 'miso': {
      const open = world.shared >= world.military && world.divided < 3;
      if (open || has('miso_helped')) return chapter === 1 ? 'post' : 'boss';
      return world.corporate >= 3 ? 'badge' : 'sad';
    }
    case 'pot': return chapter === 1 ? 'sapling' : 'tree';
    case 'egg': return chapter === 1 ? 'crack' : `hatch_${dominant(world)}`;
    case 'box': return has('box_rich') ? 'rich' : has('box_gone') ? 'gone' : '';
    case 'gum': return world.corporate >= 2 ? 'big' : '';
    case 'grub': return world.military >= 2 ? 'armour' : '';
    case 'bean': return chapter === 2 && has('bean_trained') ? 'guard' : '';
    default: return '';
  }
}

// ---------------------------------------------------------------------------
// Objectives
// ---------------------------------------------------------------------------

export type ObjectiveId =
  | 'zones2' | 'protect' | 'guard2'
  | 'exclusive' | 'codev' | 'depend'
  | 'loyal3' | 'alliance2' | 'convince'
  | 'expose' | 'hidden_hold' | 'swing'
  | 'calm' | 'saboteur' | 'betray';

export const OBJECTIVES: Record<ObjectiveId, string> = {
  zones2: 'Hold both military zones (Defence Grid and Outer Lanes) at the end.',
  protect: "Quietly protect {rival}: they mustn't finish last, and you must never take anything from them.",
  guard2: 'Protect other players twice (Shield, War Machine or Peacekeepers).',
  exclusive: 'Hold the Ice Mines at the end, and finish a research project that nobody copied.',
  codev: 'Complete a team-up with another player.',
  depend: 'Make everyone depend on you: hold the Relay Network and the Shipyards at the end.',
  loyal3: 'Win over three people on the ship.',
  alliance2: 'Be allied with two players at the end.',
  convince: 'Have two council decisions go the way you proposed.',
  expose: "Learn another player's private objective, and see someone exposed at council.",
  hidden_hold: 'Take a sector without your name in the camera log, and still hold it at the end.',
  swing: 'Vote for the winning option at every council, and never be accused.',
  calm: 'End the game with tension under 40.',
  saboteur: 'Pull off three schemes and never be exposed.',
  betray: 'Break a deal: betray a team-up or take a sector from an ally.',
};

/** Objectives each character is more likely to draw. Anyone can draw any. */
export const LEANS: Record<CharId, ObjectiveId[]> = {
  vera: ['zones2', 'protect', 'guard2'],
  mimi: ['exclusive', 'codev', 'depend'],
  juno: ['loyal3', 'alliance2', 'convince'],
  nix: ['expose', 'hidden_hold', 'swing'],
};
export const GENERIC: ObjectiveId[] = ['calm', 'saboteur', 'betray', 'codev', 'swing', 'depend', 'protect', 'convince'];
export const FACTION_BONUS = 10;
export const OBJECTIVE_BONUS = 20;

// ---------------------------------------------------------------------------
// Intro
// ---------------------------------------------------------------------------

export const INTRO_LINES = [
  'Every country up here signed the same paper: space belongs to everyone.',
  'Then they put satellites on it. Then they put guns on the satellites.',
  'The Elysium is where their delegates meet when something goes wrong.',
  'This morning, somebody found ice on Luma. Quite a lot of it.',
];

// ---------------------------------------------------------------------------
// Endings: one shared future, picked from everything that happened.
// ---------------------------------------------------------------------------

export type EndingId = 'shared' | 'military' | 'corporate' | 'divided' | 'rebuild';

export interface EndingDef {
  id: EndingId;
  title: string;
  /** Spoken lines in the 1,000-years-later scene. */
  scene: [string, string][];
  /** The object from the start of the game, and where it ended up. */
  object: string;
  objectLine: [string, string];
}

export function pickEnding(world: World, tension: number, breached: boolean): EndingDef {
  if (breached || tension >= 85) return {
    id: 'rebuild', title: 'Rebuilding',
    scene: [['Worker', 'Think we should keep it?'], ['Other worker', 'Put it with the rest.']],
    object: 'emblem', objectLine: ['', 'The Elysium emblem, on a shelf of things people found and kept.'],
  };
  switch (dominant(world)) {
    case 'shared': return {
      id: 'shared', title: 'Shared Space',
      scene: [['Passenger', 'Do we need a permit?'], ['Pilot', 'Not for this route.']],
      object: 'photo', objectLine: ['Guide', 'This is the council that met on the Elysium. Nobody knows who took the photo.'],
    };
    case 'military': return {
      id: 'military', title: 'Guarded Space',
      scene: [['Pilot', 'Requesting clearance.'], ['Checkpoint', 'Please remain in the designated area.'], ['Child', 'Are we there yet?'], ['Pilot', 'Almost.']],
      object: 'table', objectLine: ['', 'The council table, in the checkpoint office. They use it for stamping permits.'],
    };
    case 'corporate': return {
      id: 'corporate', title: 'Subscribed Space',
      scene: [['Terminal', 'Your access plan has expired.'], ['Passenger', '...'], ['Advert', 'Luma Unlimited. Travel without limits.*']],
      object: 'lantern', objectLine: ['', "Miso's lantern, in a lobby display. A small sign says who sponsored it."],
    };
    case 'divided': return {
      id: 'divided', title: 'Separate Skies',
      scene: [['Researcher', 'Try the older frequency.'], ['Terminal', 'INCOMPATIBLE CONNECTION'], ['Researcher', '...Never mind. Back to work.']],
      object: 'treaty', objectLine: ['', 'The original agreement, in four museums. Each one has a different page.'],
    };
  }
}
