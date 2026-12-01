import type { Beat, Choice, Scenario, StoryState } from './types';

/**
 * THE SCRIPT.
 * Writing rules: short lines, people talk like people, no choice ever says
 * what it will do. Let the scene show it.
 */

const say = (who: Extract<Beat, { k: 'say' }>['who'], text: string): Beat => ({ k: 'say', who, text });
const cap = (text: string, hold?: number): Beat => ({ k: 'cap', text, hold });
const act = (a: Extract<Beat, { k: 'act' }>['act']): Beat => ({ k: 'act', act: a });
const scene = (id: Extract<Beat, { k: 'scene' }>['id'], trans: Extract<Beat, { k: 'scene' }>['trans'] = 'dissolve'): Beat => ({ k: 'scene', id, trans });
const wait = (ms: number): Beat => ({ k: 'wait', ms });
const music = (mood: Extract<Beat, { k: 'music' }>['mood']): Beat => ({ k: 'music', mood });
const sfx = (s: Extract<Beat, { k: 'sfx' }>['sfx']): Beat => ({ k: 'sfx', sfx: s });
const fx = (f: Extract<Beat, { k: 'fx' }>['fx']): Beat => ({ k: 'fx', fx: f });

// ---------------------------------------------------------------------------
// Opening
// ---------------------------------------------------------------------------

export const INTRO: Beat[] = [
  music('space'),
  scene('galaxy', 'black'),
  act('cam:push'),
  cap('For most of history, the sky was something we looked at.'),
  cap('Then we learned to live in it.'),
  scene('orbit'),
  act('lattice:normal'),
  cap('Cities in orbit. Colonies on moons. Ships that never land.'),
  cap('All of it hanging from one thin web of satellites.'),
  act('lattice:web'),
  cap('The Lattice.', 1200),
  cap('It guides every ship. Warns of every storm. Carries every voice.'),
  act('lattice:normal'),
  cap('It was built to keep everyone safe.'),
  fx('glitch'), sfx('glitch'), act('lattice:cage'),
  cap('Anything that can keep you safe can also be aimed.'),
  act('lattice:normal'),
  scene('world:mire'),
  cap('The Mirrow have sung to their swamps for nine thousand years.'),
  scene('world:vanta'),
  cap('Vanta has not switched its lights off in two hundred years.'),
  scene('world:foundry'),
  cap('Halcyon Extraction owns this moon. And its air. And most of its people\'s debt.'),
  scene('bridge', 'black'),
  music('bridge'),
  cap('No one owns space.', 1400),
  cap('So who keeps it peaceful?', 1800),
  wait(600),
  say('kite', 'Warden? You\'re live in ten seconds.'),
  say('kite', 'Sorry. That was the wrong channel. You\'re the Warden now. Congratulations. Also, condolences.'),
  say('kite', 'I\'m KITE. I used to steer cargo. Now I steer you. Gently.'),
];

// ---------------------------------------------------------------------------
// 1. Visitors (Europa)
// ---------------------------------------------------------------------------

const visitors: Scenario = {
  id: 'visitors',
  stamp: '2291 · EUROPA',
  intro: () => [
    act('bridge:fleet'),
    say('kite', 'Warden. Something just came out of Jupiter\'s shadow.'),
    music('tension'),
    scene('europa'),
    act('europa:fleet'),
    wait(1200),
    say('kite', 'Forty-one ships. No transponders. The hulls look... grown?'),
    sfx('radio'),
    say('halloran', 'Admiral Halloran, Vanta. My interceptors are two hours out, Warden. Say the word.'),
    say('kite', 'Europa has ninety thousand people on it. Just mentioning. No pressure.'),
  ],
  prompt: 'An unknown fleet has entered Europa\'s orbit.',
  choices: () => [
    {
      id: 'welcome', label: 'Welcome them.', tags: ['open', 'care'],
      beats: () => [
        act('europa:welcome'), sfx('dock'), wait(1500),
        say('kite', 'Docking lights on. They\'re... singing? That\'s the comm traffic. All of it is singing.'),
        sfx('chord'),
        say('oru', 'You opened the door before we knocked.'),
        say('oru', 'I am Oru. We are the Mirrow. We will remember the cold moon.'),
        say('halloran', 'Forty-one unknown hulls parked over ninety thousand people. Bold.'),
      ],
      apply: (s) => { s.flags.welcomed = true; },
      news: () => ({
        mirrow: 'The cold moon opened its door.',
        vanta: 'CONCORD LETS UNIDENTIFIED ARMADA ANCHOR OVER EUROPA',
        halcyon: 'Europa real estate: volatile. Amphibian demand: high.',
      }),
    },
    {
      id: 'intercept', label: 'Intercept the fleet.', tags: ['force', 'control'],
      beats: () => [
        act('europa:intercept'), sfx('laser'), wait(1300), sfx('boom'), fx('shake'), wait(1800),
        say('kite', 'One of them broke apart.'),
        say('kite', 'It was full of... seeds?'),
        wait(700), sfx('radio'),
        say('kite', 'Translation coming in. "We were only looking for water."'),
        say('halloran', 'Decisive. I think we\'re going to get along.'),
      ],
      apply: (s) => { s.flags.firedOnMirrow = true; s.harm += 1; },
      news: () => ({
        mirrow: 'They answered our song with fire.',
        vanta: 'CONCORD REPELS UNKNOWN INCURSION. FINALLY.',
        halcyon: 'Seed-futures crash after Europa incident.',
      }),
    },
    {
      id: 'identify', label: 'Demand identification.', tags: ['control', 'wait'],
      beats: () => [
        act('europa:hold'), sfx('radio'), wait(900),
        say('kite', 'They answered. It\'s a chord. A very... long... chord.'),
        sfx('chord'), wait(2200),
        say('kite', 'Three days later, the translation comes back.'),
        say('oru', 'We are the Mirrow. Our home is being drunk. We need somewhere to stand.'),
        say('halloran', 'You asked them for paperwork while they parked. Interesting.'),
      ],
      apply: (s) => { s.flags.asked = true; },
      news: () => ({
        mirrow: 'The humans asked who we are. We are still deciding.',
        vanta: 'EUROPA: CONCORD "REQUESTS" ID FROM ARMED VISITORS',
        halcyon: 'Bureaucracy wins again. Markets steady.',
      }),
    },
    {
      id: 'ignore', label: 'Ignore their arrival.', tags: ['wait'],
      trust: { vanta: 2 },
      beats: () => [
        wait(1200),
        say('kite', 'We said nothing.'),
        act('europa:vanta'), sfx('whoosh'), wait(1600),
        say('kite', 'Vanta did not.'),
        say('halloran', 'Vanta has escorted the visitors to a holding orbit. You\'re welcome.'),
        say('kite', '"Escorted." The way a fence escorts a field.'),
      ],
      apply: (s) => { s.flags.vantaEuropa = true; },
      news: () => ({
        mirrow: 'The silent ones let the bright ones take us.',
        vanta: 'VANTA SECURES EUROPA WHILE CONCORD SLEEPS',
        halcyon: 'Who owns Europa now? Our lawyers are excited.',
      }),
    },
  ],
};

// ---------------------------------------------------------------------------
// 2. The Keys (who holds the Lattice's targeting layer)
// ---------------------------------------------------------------------------

const keys: Scenario = {
  id: 'keys',
  stamp: '2293 · THE LATTICE',
  intro: (s) => [
    music('space'),
    scene('orbit'),
    act('cam:pan'),
    say('kite', 'Every ship in the system sees through the Lattice. Most of them forget it can also aim.'),
    scene('bridge'),
    act('bridge:calm'),
    music('bridge'),
    sfx('radio'),
    say('halloran', 'Halcyon is arming its mining fleet. I\'ve seen the manifests.'),
    say('quill', 'Mining charges, Admiral. Rocks don\'t surrender.'),
    say('halloran', s.flags.firedOnMirrow ? 'You\'ve shown you can make hard calls, Warden. Give Vanta the targeting keys.' : 'Give Vanta the targeting keys, Warden. We\'ll keep everyone honest.'),
    say('quill', 'Or keep them. Or don\'t. I\'m only here to be reasonable. At my usual rate.'),
    say('kite', 'Whoever holds the targeting layer can see every ship in the system.'),
    say('kite', 'And hit it.'),
  ],
  prompt: 'Who holds the keys to the sky?',
  choices: (s) => [
    {
      id: 'vanta', label: 'Give them to Vanta.', tags: ['force'], trust: { vanta: 3, halcyon: -2, mirrow: -1 },
      beats: () => [
        act('lattice:vanta'), scene('orbit'), wait(1600),
        say('halloran', 'Good. Now nobody has to be afraid.'),
        say('halloran', 'Except the people who should be.'),
        say('quill', '...I\'ll have my lawyers write you a letter. A long one.'),
      ],
      apply: (st) => { st.flags.keysVanta = true; },
      news: () => ({
        mirrow: 'The sky has an owner now. It is not us.',
        vanta: 'THE SKY IS SAFE. VANTA HOLDS THE LATTICE.',
        halcyon: 'Defence contractors up 400%. We are not a defence contractor. Yet.',
      }),
    },
    {
      id: 'keep', label: 'Keep them.', tags: ['control'],
      beats: () => [
        act('lattice:cage'), scene('orbit'), fx('glitch'), wait(1500),
        say('quill', 'So now we\'re all afraid of you instead. Efficient.'),
        say('halloran', '...Noted.'),
        say('kite', 'Congratulations. You\'re the most dangerous person in the solar system. I\'ll update your file.'),
      ],
      apply: (st) => { st.flags.keysKept = true; },
      news: () => ({
        mirrow: 'The Warden keeps the eyes of the sky. We hope they blink.',
        vanta: 'CONCORD HOARDS THE LATTICE. VANTA "CONCERNED"',
        halcyon: 'Stable monopoly. Investors relieved. Everyone else, less so.',
      }),
    },
    {
      id: 'share', label: 'Give everyone a key.', tags: ['share', 'open'],
      beats: () => [
        act('lattice:web'), scene('orbit'), wait(1500),
        say('halloran', 'You just handed a loaded weapon to everyone in the room.'),
        say('quill', 'Finally, a level playing field. I\'ll buy it.'),
        ...(s.flags.welcomed || s.flags.asked ? [say('oru', 'A sky that belongs to everyone. We have a song about that. It is a sad song.')] : []),
      ],
      apply: (st) => { st.flags.keysShared = true; },
      news: () => ({
        mirrow: 'Every world has an eye in the sky now. Even ours.',
        vanta: 'LATTICE KEYS HANDED TO RIVALS. "NAIVE," SAYS ADMIRALTY',
        halcyon: 'Open access! Bullish on everything.',
      }),
    },
    {
      id: 'burn', label: 'Burn them.', tags: ['care', 'wait'], trust: { vanta: -2 },
      beats: () => [
        sfx('powerdown'), act('lattice:dark'), scene('orbit', 'glitch'), fx('glitch'), wait(1800),
        say('kite', 'Targeting layer: gone. Navigation still works. Mostly.'),
        say('kite', 'We\'re all a little blind now.'),
        say('halloran', 'You just broke the only lock on the door.'),
        say('quill', 'Insurance premiums just did something I\'ve never seen before.'),
      ],
      apply: (st) => { st.flags.keysBurned = true; },
      news: () => ({
        mirrow: 'The humans closed the sky\'s eyes. It is quieter now.',
        vanta: 'WARDEN DISARMS THE SYSTEM. WHO PROTECTS US NOW?',
        halcyon: 'Shipping delays expected. Forever, possibly.',
      }),
    },
  ],
};

// ---------------------------------------------------------------------------
// 3. Mire's ocean
// ---------------------------------------------------------------------------

const ocean: Scenario = {
  id: 'ocean',
  stamp: '2296 · MIRE',
  intro: (s) => [
    music('mire'),
    scene('mire', 'black'),
    wait(1400),
    say('kite', s.flags.firedOnMirrow ? 'Mire. Where the ships at Europa came from. The ones we shot at.' : 'Mire. The Mirrow homeworld.'),
    say('oru', 'Our water remembers every song that has ever been sung into it.'),
    say('oru', 'Halcyon wants to drink it.'),
    scene('council'),
    act('council:mire'),
    music('council'),
    say('quill', 'Mire\'s brine runs every reactor in the system. Including yours, Warden.'),
    say('quill', 'I\'m offering a contract. Fair terms. Mostly fair. Fair-adjacent.'),
    say('halloran', s.flags.keysVanta ? 'Whatever you decide, Vanta will enforce it.' : 'Whoever holds the brine powers the fleets. Choose carefully.'),
    say('oru', '...'),
  ],
  prompt: 'Mire\'s ocean.',
  choices: (s) => {
    const trusted = s.trust.mirrow >= 2;
    return [
      {
        id: 'contract', label: 'Sign Halcyon\'s contract.', tags: ['profit'], trust: { halcyon: 2 },
        beats: () => [
          say('quill', 'Wonderful. The pumps arrive Tuesday.'),
          wait(1600),
          say('oru', '...'),
          say('kite', 'He didn\'t say anything.'),
          say('kite', 'I think that was the answer.'),
        ],
        apply: (st) => { st.flags.mireSold = true; },
        news: () => ({
          mirrow: 'Our ocean was sold. We were in the room.',
          vanta: 'BRINE DEAL SECURES FUEL FOR A CENTURY',
          halcyon: 'Record quarter. Thank you, Warden. Truly.',
        }),
      },
      {
        id: 'protect', label: 'Declare Mire untouchable.', tags: ['care', 'force'], trust: { halcyon: -2, vanta: 1 },
        beats: () => [
          sfx('chord'),
          say('oru', 'Thank you.'),
          say('oru', 'We will sing your name into the water. It will be there long after you are not.'),
          say('quill', 'Then enjoy the dark, Warden. Reactors don\'t run on gratitude.'),
        ],
        apply: (st) => { st.flags.mireProtected = true; },
        news: () => ({
          mirrow: 'Someone stood between us and the drinkers.',
          vanta: 'CONCORD BLOCKS BRINE. FUEL RATIONS EXPECTED.',
          halcyon: 'Warden chooses frogs over GDP. Shares tumble.',
        }),
      },
      {
        id: 'ask', label: 'Let the Mirrow decide.', tags: ['open', 'care'],
        beats: () => trusted
          ? [
            say('oru', 'You asked. Nobody asks.'),
            wait(900),
            say('oru', 'We will share it. Not sell. Share.'),
            say('quill', 'Share. Hm. I\'ll need a new spreadsheet for that.'),
          ]
          : [
            say('oru', 'You ask now.'),
            say('oru', s.flags.firedOnMirrow ? 'You did not ask at Europa.' : 'You did not ask when it mattered.'),
            wait(800),
            say('oru', 'No.'),
            say('quill', 'Well. That was democratic and also very expensive.'),
          ],
        apply: (st) => { if (trusted) st.flags.mireShared = true; else st.flags.mireRefused = true; },
        news: () => (trusted
          ? { mirrow: 'We were asked. We said yes.', vanta: 'AMPHIBIANS SET ENERGY POLICY. ADMIRALTY BAFFLED.', halcyon: 'New partner: the Mirrow. Terms: songs?' }
          : { mirrow: 'We were asked. We said no.', vanta: 'MIRE REFUSES. CONCORD SHRUGS.', halcyon: 'Negotiations ongoing. Forever, apparently.' }),
      },
      {
        id: 'take', label: 'Take the brine yourself.', tags: ['control', 'profit'], trust: { halcyon: -3, mirrow: -1 },
        beats: () => [
          wait(700),
          say('halloran', 'Ah. So you\'re one of us after all.'),
          say('quill', 'That\'s theft, Warden. Trust me, I\'d know.'),
          wait(900),
          say('kite', 'The Mirrow delegation has left the room.'),
          say('kite', 'They didn\'t close the door. I think they wanted us to watch them go.'),
        ],
        apply: (st) => { st.flags.mireTaken = true; },
        news: () => ({
          mirrow: 'The cold moon people came for our water themselves.',
          vanta: 'CONCORD SEIZES MIRE. A STRONG MOVE.',
          halcyon: 'We are suing. We are always suing, but this time we mean it.',
        }),
      },
    ];
  },
};

// ---------------------------------------------------------------------------
// 4. Launch (a timed crisis)
// ---------------------------------------------------------------------------

/** Was the launch a real warhead? Halcyon only fires when it's been cornered. */
export const launchIsWeapon = (s: StoryState) => s.trust.halcyon <= -3;

function weaponLands(s: StoryState): Beat[] {
  if (s.flags.keysVanta || s.flags.keysShared) return [
    sfx('laser'), act('foundry:strike'), sfx('boom'), fx('flash'), fx('shake'), wait(2400),
    say('halloran', 'Target destroyed. And the place it came from.'),
    say('kite', 'Vanta didn\'t wait for you.'),
  ];
  return [
    act('luna:strike'), sfx('boom'), fx('flash'), fx('shake'), wait(2600),
    say('kite', 'Luna Station is...'),
    wait(1200),
    say('kite', 'Luna Station is gone.'),
  ];
}

function quiet(s: StoryState): Beat[] {
  return launchIsWeapon(s) ? weaponLands(s) : [
    wait(1800),
    say('kite', 'It\'s tumbling.'),
    say('kite', 'It\'s a mining charge. Off course. It just hit... nothing. Nothing at all.'),
  ];
}

function landsApply(s: StoryState) {
  if (!launchIsWeapon(s)) return;
  s.harm += 3;
  if (s.flags.keysVanta || s.flags.keysShared) s.flags.vantaStruck = true;
  else s.flags.lunaLost = true;
}

const launch: Scenario = {
  id: 'launch',
  stamp: '2299 · LATTICE STATION',
  intro: (s) => [
    scene('bridge', 'glitch'),
    act('bridge:alert'), music('crisis'), sfx('alarm'), fx('glitch'), fx('tint-red'),
    say('kite', 'Launch signature. Origin: the Foundry. Heading: Luna.'),
    act('bridge:missile'),
    say('kite', 'Luna Station. Twelve thousand people.'),
    s.flags.keysVanta ? say('halloran', 'Our guns are already on it, Warden. Just say yes.')
      : s.flags.keysShared ? say('halloran', 'Everyone can see it. Everyone is aiming. Someone is about to fire.')
      : s.flags.keysBurned ? say('kite', 'Without the targeting layer, I can\'t even tell what it is.')
      : say('kite', 'The targeting layer is yours. One word and the Foundry is gone.'),
  ],
  prompt: 'Nine seconds.',
  timer: 9,
  timeout: 'hesitate',
  choices: () => [
    {
      id: 'strike', label: 'Strike the Foundry.', tags: ['force'], trust: { halcyon: -4 },
      beats: () => [
        fx('tint-off'), scene('world:foundry', 'cut'), act('foundry:strike'), sfx('laser'), wait(500), sfx('boom'), fx('flash'), fx('shake'), wait(3000),
        say('kite', 'Direct hit.'),
        wait(900),
        say('kite', 'The launch signature is gone.'),
        say('halloran', 'Decisive.'),
      ],
      apply: (st) => { st.flags.struck = true; st.harm += 3; },
      news: () => ({
        mirrow: 'The Foundry is burning. We sang for its people, too.',
        vanta: 'WARDEN ACTS. THREAT ELIMINATED.',
        halcyon: 'Our offices are no longer available for comment, or anything.',
      }),
    },
    {
      id: 'call', label: 'Call Quill.', tags: ['open'],
      beats: (st) => (st.trust.halcyon >= -1
        ? [
          sfx('radio'), wait(900),
          say('quill', 'That\'s... oh. Oh no. That\'s one of ours. Mining charge. Rerouting.'),
          wait(1500),
          say('kite', 'It\'s turning. It\'s... missing Luna. By a lot.'),
          say('quill', 'You called. Huh. Nobody calls.'),
        ]
        : [sfx('radio'), wait(1500), say('kite', 'No answer.'), ...quiet(st)]),
      apply: (st) => { st.flags.called = true; if (st.trust.halcyon < -1) landsApply(st); },
      news: (st) => (st.trust.halcyon >= -1
        ? { mirrow: 'Someone talked instead of shooting.', vanta: 'LUNA SCARE ENDS IN PHONE CALL. ADMIRALTY UNIMPRESSED.', halcyon: 'Customer service excellence: a case study.' }
        : { mirrow: 'Someone called. No one answered.', vanta: 'WARDEN PHONES ENEMY DURING ATTACK', halcyon: 'We were in a meeting.' }),
    },
    {
      id: 'wait', label: 'Wait.', tags: ['wait'],
      beats: (st) => quiet(st),
      apply: (st) => { st.flags.waited = true; landsApply(st); },
      news: (st) => (launchIsWeapon(st)
        ? { mirrow: 'The humans waited. The sky did not.', vanta: 'HESITATION COST LIVES', halcyon: 'Accidents were made.' }
        : { mirrow: 'The humans waited. Nothing happened. That was the right song.', vanta: 'WARDEN FREEZES; GETS LUCKY', halcyon: 'Misfire. Nobody hurt. Please stop calling.' }),
    },
    {
      id: 'dark', label: 'Shut down the sky.', tags: ['care', 'control'],
      beats: () => [
        fx('tint-off'), sfx('powerdown'), act('bridge:dark'), music('dark'), wait(2600),
        say('kite', 'Everything is dark. Every ship in the system just went blind.'),
        wait(1500),
        say('kite', 'Without guidance, it fell onto the far side of the Moon. It hit nothing.'),
        say('kite', 'Eleven ships collided in the dark. Mostly freighters.'),
        say('kite', 'Mostly.'),
      ],
      apply: (st) => { st.flags.skyShut = true; st.harm += 1; },
      news: () => ({
        mirrow: 'For one night, every world was alone.',
        vanta: 'BLACKOUT: WARDEN SHUTS DOWN THE LATTICE',
        halcyon: 'Eleven freighters lost. Ours were insured. Mostly.',
      }),
    },
    // Not shown in the menu: what happens if the clock runs out.
    {
      id: 'hesitate', label: '', tags: ['wait'],
      beats: (st) => [say('kite', 'Warden?'), ...quiet(st)],
      apply: (st) => { st.flags.hesitated = true; landsApply(st); },
      news: (st) => (launchIsWeapon(st)
        ? { mirrow: 'The Warden said nothing.', vanta: 'PARALYSIS AT LATTICE STATION', halcyon: 'No comment. Literally.' }
        : { mirrow: 'The Warden said nothing. Sometimes that is enough.', vanta: 'WARDEN FROZE. NOTHING HAPPENED.', halcyon: 'Misfire. Nobody hurt.' }),
    },
  ],
};

export const SCENARIOS: Scenario[] = [visitors, keys, ocean, launch];

export const OUTRO: Beat[] = [
  scene('bridge', 'black'),
  act('bridge:calm'),
  music('bridge'),
  wait(800),
  say('kite', 'Your term ends next week.'),
  say('kite', 'Most Wardens are forgotten within ten years.'),
  say('kite', 'Let\'s see how you do.'),
];

/** Visible choices (hides timeout-only options). */
export const visibleChoices = (cs: Choice[]) => cs.filter((c) => c.label);
