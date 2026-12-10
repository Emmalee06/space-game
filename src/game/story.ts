import type { Branch, GameState, Second } from './types';

/**
 * The storyline (the mind map is the source of truth):
 *
 *   2240 THE ARRIVAL ── accept ──▶ 2250 THE NEW NEIGHBOURS ── equal ───▶ 2550 THE SHARED CIVILIZATION
 *                     │                                    └─ control ─▶ 2550 THE ALIEN UPRISING
 *                     └─ reject ──▶ 2250 THE SPACE RACE ──── cooperate ▶ 2550 THE INDEPENDENT ALLIANCE
 *                                                          └─ compete ─▶ 2550 THE HUMAN DOMINION
 *
 * The Council of the Elysium sleeps in cryo between eras: the same five
 * delegates wake in 2250 and again in 2550 to face what they chose.
 */

/** A line for a cinematic: which scene to show, and what the captions say. */
export interface Beat { scene: string; text: string; act?: string }

export interface OptionDef { id: string; label: string; blurb: string }

export interface CouncilDef {
  era: 1 | 2;
  key: 'C1' | 'A' | 'B';
  year: number;
  title: string;
  question: string;
  options: OptionDef[];
  /** The Charter's rule when every fair tiebreak is exhausted. */
  charter: string;
  charterText: string;
  /** Vera's incomplete visions, per option. */
  visions: Record<string, string>;
  /** What happens right after the vote, per winning option. */
  after: Record<string, Beat[]>;
}

export const COUNCILS: Record<'C1' | 'A' | 'B', CouncilDef> = {
  C1: {
    era: 1, key: 'C1', year: 2240, title: 'THE FIRST COUNCIL',
    question: 'The visitors ask for shelter in Earth\'s territory. What does humanity answer?',
    options: [
      { id: 'accept', label: 'ACCEPT THE ALIENS', blurb: 'Open the airlocks. Let them live among us.' },
      { id: 'reject', label: 'REJECT THE ALIENS', blurb: 'Close the border. Humanity expands alone.' },
    ],
    charter: 'reject', charterText: 'The Charter of the Elysium: "When the Council cannot decide, the airlocks stay closed."',
    visions: {
      accept: '…two kinds of laughter in one street… glass towers… then smoke rising over a domed hall, and someone shouting for justice…',
      reject: '…a thousand flags racing toward a thousand worlds… and far away, in the dark, a moth-winged ship that never stops watching…',
    },
    after: {
      accept: [
        { scene: 'europa', act: 'europa:welcome', text: 'The airlocks open. The visitors drift in like lanterns.' },
        { scene: 'europa', text: 'They call themselves the Sela. Their sun went out. They have been travelling for four hundred years.' },
      ],
      reject: [
        { scene: 'europa', act: 'europa:drift', text: 'The answer is sent. For a long moment the visitors do not move.' },
        { scene: 'europa', text: 'Then, one by one, the lights turn away into the dark. Humanity has the sky to itself.' },
      ],
    },
  },
  A: {
    era: 2, key: 'A', year: 2250, title: 'THE SECOND COUNCIL',
    question: 'A Sela settlement has grown past its borders. Humans protest. How should humans and aliens live together?',
    options: [
      { id: 'equal', label: 'GIVE ALIENS EQUAL RIGHTS', blurb: 'One law, one vote, one people of two kinds.' },
      { id: 'control', label: 'KEEP ALIENS UNDER HUMAN CONTROL', blurb: 'Guests may stay. Humans decide the rules.' },
    ],
    charter: 'control', charterText: 'The Charter of the Elysium: "When the Council cannot decide, the law stays as it is written."',
    visions: {
      equal: '…children of both kinds in one classroom… a festival of lights… and in a quiet room, someone patiently wiring a bomb…',
      control: '…a fence of light around their quarter… behind it, very quietly, they are building something enormous…',
    },
    after: {
      equal: [
        { scene: 'cityA', act: 'city:equal', text: 'The law is rewritten in two alphabets. The border around the settlement comes down.' },
        { scene: 'cityA', text: 'Not everyone celebrates. Some humans lock their doors and swear they will never forget what was taken from them.' },
      ],
      control: [
        { scene: 'cityA', act: 'city:control', text: 'Curfews. Permits. A fence of light around the Sela quarter.' },
        { scene: 'cityA', text: 'The Sela comply without a word. Their silence is very, very patient.' },
      ],
    },
  },
  B: {
    era: 2, key: 'B', year: 2250, title: 'THE SECOND COUNCIL',
    question: 'Human factions are racing for planets, resources and territory. How should they gain control of space?',
    options: [
      { id: 'cooperate', label: 'COOPERATE AND DIVIDE TERRITORY', blurb: 'Draw borders together. Share what we learn.' },
      { id: 'compete', label: 'COMPETE FOR DOMINANCE', blurb: 'Let the strongest faction take the best worlds.' },
    ],
    charter: 'compete', charterText: 'The Charter of the Elysium: "When the Council cannot decide, no treaty is signed."',
    visions: {
      cooperate: '…a star map cut into fair slices… then one slice, in the dark, slowly growing teeth…',
      compete: '…every banner the same colour… beneath it, the small and the beaten are whispering to each other…',
    },
    after: {
      cooperate: [
        { scene: 'raceB', act: 'race:cooperate', text: 'The Treaty of Ceres. Every faction gets a region of space and a seat at the table.' },
        { scene: 'raceB', text: 'Knowledge flows freely. For the first time, the small colonies sleep easily.' },
      ],
      compete: [
        { scene: 'raceB', act: 'race:compete', text: 'No treaty. The fastest ships take the richest worlds.' },
        { scene: 'raceB', text: 'Shipyards run day and night. Somewhere, a smaller colony loses its only planet.' },
      ],
    },
  },
};

export function councilFor(s: GameState, era: 1 | 2): CouncilDef {
  if (era === 1) return COUNCILS.C1;
  return COUNCILS[s.branch ?? 'A'];
}

// ---------------------------------------------------------------------------

export const INTRO: Beat[] = [
  { scene: 'galaxy', text: 'YEAR 2240. Humanity has spread across its corner of the galaxy.' },
  { scene: 'europa', act: 'europa:arrive', text: 'Then the lights came. Thirteen living ships, drifting toward Earth\'s territory.' },
  { scene: 'europa', text: 'They do not attack. They do not explain. They wait at the border, glowing.' },
  { scene: 'ship', text: 'Aboard the council ship ELYSIUM, five delegates are woken to decide what humanity will answer.' },
  { scene: 'ship', text: 'Explore the ship. Talk to its strange crew. Gather Influence Points. Then meet at the Council.' },
];

/** The world the delegates wake into for the second exploration. */
export const ERA2: Record<Branch, Beat[]> = {
  A: [
    { scene: 'cityA', text: 'YEAR 2250 · THE NEW NEIGHBOURS. Sela families live in human cities now. Their stations circle Earth like lanterns.' },
    { scene: 'cityA', act: 'city:protest', text: 'Some have become friends. Others struggle. A Sela settlement has grown past its permitted border.' },
    { scene: 'cityA', text: 'In the streets below, humans march with signs: SEND THEM HOME.' },
  ],
  B: [
    { scene: 'raceB', text: 'YEAR 2250 · THE SPACE RACE. Without the visitors, humanity rushes outward alone.' },
    { scene: 'raceB', act: 'race:race', text: 'Rival factions race for planets, resources and territory. Every one of them wants to be the greatest civilization.' },
    { scene: 'raceB', text: 'The Elysium is the last place where all of them still sit at one table.' },
  ],
};

export interface FinalDef {
  second: Second;
  title: string;
  setting: Beat[];
  crisis: Beat[];
  question: string;
  options: OptionDef[];
  visions: Record<string, string>;
}

export const FINALS: Record<Second, FinalDef> = {
  A1: {
    second: 'A1', title: 'THE SHARED CIVILIZATION',
    setting: [
      { scene: 'future:A1', text: 'YEAR 2550. Humans and Sela share one society. Mixed communities flourish across space.' },
      { scene: 'future:A1', text: 'Songs, festivals and families braid two cultures together. Some humans fear they are forgetting who they were.' },
    ],
    crisis: [
      { scene: 'cityA', act: 'city:attack', text: 'Then: a human extremist group bombs the Sela diplomatic centre. Forty-one dead.' },
      { scene: 'cityA', text: 'The Sela government demands justice. Your answer is your own.' },
    ],
    question: 'The Sela demand justice for the attack. What do you do?',
    options: [
      { id: 'punish', label: 'PUNISH THE ATTACKERS', blurb: 'Public trials. Justice, whatever it costs.' },
      { id: 'protect', label: 'PROTECT THE FRAGILE PEACE', blurb: 'Quiet pardons. Keep the cities calm.' },
    ],
    visions: { punish: '…a courtroom speaking two languages… riots, then rain, then a long morning…', protect: '…a pardon signed in the dark… years later, a schoolyard, and the same symbol on a wall…' },
  },
  A2: {
    second: 'A2', title: 'THE ALIEN UPRISING',
    setting: [
      { scene: 'cityA:occupied', text: 'YEAR 2550. For three hundred years the Sela lived under human control.' },
      { scene: 'cityA:occupied', text: 'In secret, they built weapons. The rebellion took Earth in nine days.' },
    ],
    crisis: [
      { scene: 'cityA:occupied', act: 'city:occupied', text: 'Humans have lost their rights. Some are sent to dangerous labour. Others are imprisoned, displaced or killed.' },
      { scene: 'cityA:occupied', text: 'The Elysium is a prison ship now. You wake in a cell. How will you survive?' },
    ],
    question: 'How will you survive?',
    options: [
      { id: 'resist', label: 'JOIN THE HUMAN RESISTANCE', blurb: 'Fight back from the tunnels.' },
      { id: 'negotiate', label: 'NEGOTIATE WITH THE ALIEN GOVERNMENT', blurb: 'Talk. Bargain. Find a way through.' },
      { id: 'cooperate', label: 'COOPERATE WITH THE OCCUPATION', blurb: 'Keep your head down. Protect your family.' },
    ],
    visions: { resist: '…tunnels, candles, a radio crackling… so many names to remember…', negotiate: '…a long table, a translator\'s whisper, two sides calling you traitor…', cooperate: '…a small window, a full plate, and trains leaving every morning…' },
  },
  B1: {
    second: 'B1', title: 'THE INDEPENDENT ALLIANCE',
    setting: [
      { scene: 'raceB:alliance', text: 'YEAR 2550. Free civilizations live independently across space, each in its own region.' },
      { scene: 'raceB:alliance', text: 'Technology, resources and knowledge are shared. Even the smallest colony governs itself.' },
    ],
    crisis: [
      { scene: 'raceB:alliance', act: 'race:bases', text: 'But one powerful faction has been claiming unprotected planets in secret, and building military bases on them.' },
      { scene: 'raceB:alliance', text: 'The others fear one civilization will dominate space again.' },
    ],
    question: 'One faction is taking the unguarded worlds. What do you do?',
    options: [
      { id: 'unite', label: 'UNITE AGAINST THE EXPANDING FACTION', blurb: 'Stand together before it is too late.' },
      { id: 'allow', label: 'ALLOW ITS EXPANSION', blurb: 'Avoid a war. Maybe it will stop on its own.' },
    ],
    visions: { unite: '…many small flags around one large one… an arch of stone with names on it…', allow: '…one colour spreading across the map like ink in water…' },
  },
  B2: {
    second: 'B2', title: 'THE HUMAN DOMINION',
    setting: [
      { scene: 'raceB:dominion', text: 'YEAR 2550. One faction took the best planets. Smaller civilizations lost everything.' },
      { scene: 'raceB:dominion', text: 'Military power decides who survives. War is part of everyday life.' },
    ],
    crisis: [
      { scene: 'raceB:dominion', act: 'race:coalition', text: 'A coalition of weaker factions has been preparing to overthrow the Dominion. The empire has discovered the plan.' },
      { scene: 'raceB:dominion', text: 'The fleets are moving. Conflict is hours away.' },
    ],
    question: 'The smaller civilizations have risen up. What do you do?',
    options: [
      { id: 'negotiate', label: 'NEGOTIATE WITH THE REBELLION', blurb: 'Open a channel. Offer terms.' },
      { id: 'destroy', label: 'DESTROY THE REBELLION', blurb: 'Strike first. End it tonight.' },
    ],
    visions: { negotiate: '…two fleets, engines idling, a single voice on an open channel…', destroy: '…a night with no stars, because the stars are burning ships…' },
  },
};

export function finalFor(s: GameState): FinalDef { return FINALS[s.second ?? 'A1']; }

/** The 300-year jump captions. */
export const JUMP2: Record<Second, string> = {
  A1: 'The Council returns to cryo. Three centuries pass: two peoples learn to become one.',
  A2: 'The Council returns to cryo. Three centuries pass behind a fence of light.',
  B1: 'The Council returns to cryo. Three centuries pass: the treaty holds, mostly.',
  B2: 'The Council returns to cryo. Three centuries pass: the strong grow stronger.',
};

// ---------------------------------------------------------------------------
// Endings
// ---------------------------------------------------------------------------

export type Mood = 'light' | 'grey' | 'dark';
export interface EndingText { title: string; text: string; mood: Mood }

/** Collective outcomes per second-era branch. */
export const OUTCOMES: Record<Second, { ids: [string, string]; names: Record<string, string>; text: Record<string, string> }> = {
  A1: { ids: ['justice', 'peace'], names: { justice: 'JUSTICE WAS DONE', peace: 'THE PEACE WAS KEPT' },
    text: { justice: 'The attackers stood trial in both languages. The cities shook, then held.', peace: 'The attack was buried in quiet pardons. The peace held, on the surface.' } },
  A2: { ids: ['rising', 'crushed'], names: { rising: 'THE RESISTANCE ROSE', crushed: 'THE OCCUPATION HELD' },
    text: { rising: 'Enough of you fought back. The resistance took back half the world.', crushed: 'Too few fought back. The occupation tightened its grip on every human life.' } },
  B1: { ids: ['contained', 'empire'], names: { contained: 'THE ALLIANCE HELD', empire: 'AN EMPIRE ROSE' },
    text: { contained: 'The free factions stood together. The secret bases were dismantled.', empire: 'Nobody stopped it. The expanding faction became an empire, one quiet world at a time.' } },
  B2: { ids: ['treaty', 'crushed'], names: { treaty: 'A TREATY WAS SIGNED', crushed: 'THE REBELLION WAS DESTROYED' },
    text: { treaty: 'The fleets stopped. Borders were drawn in the ruins of the old Council ship.', crushed: 'The rebellion burned in a single night. The Dominion stands unchallenged.' } },
};

/** Which final choice pushes toward which collective outcome. */
export const PUSHES: Record<Second, Record<string, string>> = {
  A1: { punish: 'justice', protect: 'peace' },
  A2: { resist: 'rising', negotiate: 'crushed', cooperate: 'crushed' },
  B1: { unite: 'contained', allow: 'empire' },
  B2: { negotiate: 'treaty', destroy: 'crushed' },
};

export const PERSONAL: Record<Second, Record<string, Record<string, EndingText>>> = {
  A1: {
    punish: {
      justice: { title: 'THE SCALES HELD', mood: 'light', text: 'You demanded a trial and got one. Some humans called you a traitor to your own kind. The children who survived the diplomatic centre called you something else: the one who kept their word.' },
      peace: { title: 'THE UNANSWERED LETTER', mood: 'grey', text: 'The Council chose silence. You kept the names of the forty-one dead on your desk and wrote a letter asking for justice every year until you died. None were answered. The Sela kept every one.' },
    },
    protect: {
      justice: { title: 'THE PEACE YOU DIDN\'T TRUST', mood: 'grey', text: 'You argued for quiet. The others chose justice. Cities split down the middle; there were riots for a season. Then, slowly, a stronger peace than the one you tried to protect.' },
      peace: { title: 'THE QUIET PRICE', mood: 'dark', text: 'The attackers were pardoned in exchange for silence, and the peace held. Fifty years later the same symbol was painted on the wall of a Sela school, the morning before it burned.' },
    },
  },
  A2: {
    resist: {
      rising: { title: 'THE LONG TUNNEL', mood: 'grey', text: 'Eleven years in the tunnels beneath the old Council districts. When the resistance took back the eastern seaboard you were there: thinner, older, alive. You buried more friends than you can count. You have not forgiven anyone.' },
      crushed: { title: 'NINE WORDS', mood: 'dark', text: 'Too few stood with you. The resistance was hunted cell by cell. Your last broadcast was nine words long. In the labour camps, people still whisper them to each other at night.' },
    },
    negotiate: {
      rising: { title: 'THE GO-BETWEEN', mood: 'grey', text: 'You sat across from the Sela Regent and spoke of the old days, while the resistance burned the occupation\'s fleets. Both sides called you a traitor. Both sides needed you at the peace table anyway.' },
      crushed: { title: 'THE SECOND LANGUAGE', mood: 'dark', text: 'Your talks bought rations, then medicine, then a school. Never freedom. Your children speak the Sela language before they speak yours. You are not sure whether you saved them or lost them.' },
    },
    cooperate: {
      rising: { title: 'THE LEDGER', mood: 'dark', text: 'You signed the occupation\'s ledgers to keep your family fed. When the resistance won, they found your signature on everything. Your family was spared. You spent the rest of your life in the labour colony you once helped run.' },
      crushed: { title: 'THE WINDOW', mood: 'dark', text: 'You kept your head down and your family safe. The occupation gave you a small apartment with a window. Every morning you watch the work trains leave for the mines. You never look at the faces.' },
    },
  },
  B1: {
    unite: {
      contained: { title: 'THE TREATY ARCH', mood: 'light', text: 'The free factions stood together and the secret bases came down. The expanding faction was given a seat, not a throne. Space stayed wide and shared. Your name is carved on the Treaty Arch at Ceres.' },
      empire: { title: 'THE EDGE OF THE MAP', mood: 'grey', text: 'You called for unity and too few answered. When the empire came, you led a small free colony to the very edge of mapped space: the last place where nobody asks permission.' },
    },
    allow: {
      contained: { title: 'THE TRADER\'S SEAT', mood: 'grey', text: 'You said let them grow. The others refused and stood together without you, and they remember it. Your people trade with everyone and are trusted by no one.' },
      empire: { title: 'THE GOVERNOR', mood: 'dark', text: 'You let it happen. The new empire rewarded you with a governorship. Your world is rich, orderly and watched. Children learn your name at school, between the empire\'s victories.' },
    },
  },
  B2: {
    negotiate: {
      treaty: { title: 'THE BORDERS', mood: 'light', text: 'The empire and the coalition met in the ruins of the first Council ship, and you drew the borders yourself. The war ended without a winner, which is the only way wars should end.' },
      crushed: { title: 'THE MESSAGE IN THE WRECKAGE', mood: 'dark', text: 'You opened a channel to the rebels. The empire struck before they could answer. Your peace message was found in their wreckage. Some say you were naive. Some say you were the last decent voice in the Dominion.' },
    },
    destroy: {
      treaty: { title: 'THE UNUSED WAR', mood: 'grey', text: 'You wanted them destroyed. The others chose talks. You watched the ceasefire from your war room, certain it would fail. It did not. Nobody needed you again.' },
      crushed: { title: 'THE LONG NIGHT', mood: 'dark', text: 'The rebellion was destroyed in a single night. The Dominion is unchallenged; its banners hang on every world. History remembers you as a victor. Your dreams remember you differently.' },
    },
  },
};

export const ABSENT: EndingText = { title: 'THE EMPTY CHAIR', mood: 'grey', text: 'You were not in the room when the future was decided. Three hundred years of history moved on without your voice.' };

export const CHAR_EPILOGUE: Record<string, string> = {
  juno: 'Even in 2550, Juno found strangers who became friends. Some of them were the reason Juno survived.',
  mimi: 'Mimi kept notes on everything. Two centuries later, historians are still arguing about the margins.',
  nix: 'Nobody ever found out everything Nix took aboard the Elysium. Nix liked it that way.',
  vera: 'Vera had seen this ending once before, in a dream. It hurt anyway.',
  luna: 'Luna\'s portrait still hangs in the Council hall. Visitors swear she looks about to say something.',
};

/** Returning characters: a line for the player who helped them. Keyed by interaction id. */
export const LEGACY_LINES: [string, string][] = [
  ['zib_free', 'Zib\'s great-great-grandchildren still crackle in every engine of 2550. They hum your name when the power dips.'],
  ['planet_glow', 'The little planet still glows. Over three hundred years it has told everyone who would listen about you.'],
  ['pip_feed', 'Pip grew up. In 2550, Pip is very old and very tall, and still keeps the biscuit tin you gave them.'],
  ['mb_unlock', 'Motherboard never forgot its password again. It changed it to your name.'],
  ['lib_riddle', 'The Mushroom Librarian, three hundred years older and twice as large, kept your page bookmarked.'],
  ['fluffy_mirror', 'Fluffy\'s statue stands outside the new Council hall, all six wings spread. Fluffy insisted.'],
  ['barber_comb', 'The Space Barber\'s salon is a museum now. Your name is on the wall of Very Good Customers.'],
];
