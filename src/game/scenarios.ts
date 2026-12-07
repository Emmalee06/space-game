import { FACTIONS } from './factions';
import type { FactionId, GameState, Line, Outcome } from './types';
import { FACTION_IDS } from './types';
import { deed, list, reputation, tension, trust } from './util';

/**
 * The four connected scenarios. Each is a shared dilemma: every power votes
 * in secret, and the outcome depends on the combination. That is the wicked
 * problem in miniature: everyone protecting themselves can sink everyone.
 *
 * Writing rules: short lines, people talk like people, and an option never
 * says what it will do. Consequences are only revealed after the vote.
 */
export interface Scenario {
  era: number;
  year: number;
  title: string;
  /** The cinematic scene that introduces it (and plays the consequence). */
  scene: 'europa' | 'orbit' | 'mire' | 'launch';
  /** A few captions over the cinematic: the situation, without exposition dumps. */
  brief: (s: GameState) => string[];
  /** What the council hears when the session opens. */
  intro: (s: GameState) => Line[];
  prompt: string;
  options: { id: string; label: string }[];
  /** The vote counted for a power whose vote never arrived. */
  fallback: string;
  resolve: (s: GameState, c: Record<FactionId, string>) => Omit<Outcome, 'era' | 'choices' | 'jammed' | 'alliances'>;
}

const who = (c: Record<FactionId, string>, id: string) => FACTION_IDS.filter((f) => c[f] === id);
const names = (fs: FactionId[]) => list(fs.map((f) => FACTIONS[f].short));

// ---------------------------------------------------------------------------

const visitors: Scenario = {
  era: 1, year: 2291, title: 'VISITORS', scene: 'europa',
  brief: () => [
    'Forty-one ships come out of Jupiter\'s shadow. No transponders.',
    'They stop over Europa, where ninety thousand people live.',
  ],
  intro: () => [
    { who: 'kite', text: 'Forty-one ships, no transponders. They\'re parked over Europa.' },
    { who: 'lumen', text: 'We know them. The Sela. Their sun is going out. They are asking, in their way.' },
    { who: 'halloran', text: 'Asking. With forty-one hulls over a city. I\'d call that something else.' },
    { who: 'varga', text: 'We don\'t know what they want. That\'s the problem. That\'s always the problem.' },
  ],
  prompt: 'An unknown fleet has entered Europa\'s orbit.',
  options: [{ id: 'welcome', label: 'Welcome them.' }, { id: 'intercept', label: 'Intercept the fleet.' }, { id: 'identify', label: 'Demand identification.' }, { id: 'ignore', label: 'Ignore their arrival.' }],
  fallback: 'ignore',
  resolve(s, c) {
    const welcome = who(c, 'welcome'), intercept = who(c, 'intercept'), identify = who(c, 'identify');
    const lines: Line[] = [];
    let act = 'europa:hold', shipNote = '';
    if (intercept.length) {
      act = 'europa:intercept';
      s.harm += 1; tension(s, 2); s.flags.selaFired = true;
      for (const f of intercept) { deed(s, f, 'fired on refugees'); trust(s, 'mirrow', f, -2); trust(s, 'drift', f, -2); }
      lines.push({ who: 'kite', text: `${names(intercept)} opened fire. One of the ships broke apart.` }, { who: 'kite', text: 'It was full of seeds.' });
      if (welcome.length) {
        s.flags.selaSettled = true;
        for (const f of welcome) { for (const g of intercept) trust(s, f, g, -1); deed(s, f, 'sheltered the Sela'); }
        lines.push({ who: 'sela', text: '...' }, { who: 'kite', text: `The survivors docked with ${names(welcome)}. They didn't look back.` });
        shipNote = 'Sela survivors sleep in the crew ring. Somebody keeps a light on for them.';
      } else {
        lines.push({ who: 'sela', text: 'We were only looking for water.' });
        shipNote = 'Seeds from the wreck drift past the observation deck.';
      }
    } else if (welcome.length) {
      act = 'europa:welcome';
      s.flags.selaSettled = true;
      for (const f of welcome) { deed(s, f, 'welcomed the Sela'); trust(s, 'mirrow', f, 1); trust(s, 'drift', f, 1); }
      lines.push({ who: 'kite', text: 'Docking lights on. The comm traffic is... singing.' }, { who: 'sela', text: 'You opened the door before we knocked. We will not forget the cold moon.' });
      if (identify.length) lines.push({ who: 'halloran', text: 'Forty-one unknown hulls, over ninety thousand people. Bold.' });
      shipNote = 'A Sela delegation has come aboard. Their lanterns hang in the concourse.';
    } else if (identify.length) {
      if (identify.length === FACTION_IDS.length) {
        s.flags.selaGone = true;
        lines.push({ who: 'kite', text: 'They answered with a chord. Then, very politely, they left.' });
        shipNote = 'The Sela are gone. Nobody is quite sure what they were.';
      } else {
        s.flags.selaTitan = true;
        lines.push({ who: 'kite', text: 'They answered. It\'s a chord. A very long chord.' }, { who: 'sela', text: 'We are the Sela. Our sun is dying. We will wait at Titan until you decide what we are.' });
        shipNote = 'The Sela wait at Titan. Their chord still plays on an open channel.';
      }
    } else {
      act = 'europa:drift';
      s.flags.selaTitan = true;
      lines.push({ who: 'kite', text: 'Nobody said anything.' }, { who: 'kite', text: 'They drifted on toward Titan. I don\'t think they expected much anyway.' });
      shipNote = 'The Sela drifted on to Titan. Nobody mentions them.';
    }
    return {
      act, lines, shipNote,
      news: {
        mirrow: intercept.length ? 'They answered a song with fire.' : welcome.length ? 'The cold moon opened its door.' : 'The strangers are still waiting.',
        vanta: intercept.length ? 'UNKNOWN INCURSION REPELLED. FINALLY, SOMEONE ACTS.' : welcome.length ? 'UNIDENTIFIED ARMADA ANCHORS OVER EUROPA' : 'UNKNOWN FLEET LOITERS. ADMIRALTY "CONCERNED"',
        halcyon: intercept.length ? 'Seed futures crash after Europa incident.' : welcome.length ? 'Europa real estate: volatile. Refugee demand: high.' : 'Markets steady. Nothing happened, which is also news.',
        drift: intercept.length ? 'A light went out above the clouds. We counted.' : 'Forty-one small lights, resting. Good.',
      },
    };
  },
};

// ---------------------------------------------------------------------------

const keys: Scenario = {
  era: 2, year: 2294, title: 'THE KEYS', scene: 'orbit',
  brief: (s) => [
    'The Lattice: one web of satellites that guides every ship and carries every voice.',
    s.flags.selaFired ? 'Since Europa, every power wants to know who can aim it.' : 'It was built to keep everyone safe. It can also aim.',
  ],
  intro: (s) => [
    { who: 'kite', text: 'I run the Lattice. Navigation, weather, every voice in the system.' },
    { who: 'kite', text: 'It can also aim. Someone has to hold the targeting keys. I would prefer it wasn\'t me.' },
    { who: 'halloran', text: s.harm ? 'After Europa, the sky needs a hand on the trigger. A steady one.' : 'Give Vanta the keys. We\'ll keep everyone honest.' },
    { who: 'quill', text: 'Or don\'t. I\'m only here to be reasonable. At my usual rate.' },
  ],
  prompt: 'Who holds the keys to the sky?',
  options: [{ id: 'claim', label: 'Claim the keys.' }, { id: 'share', label: 'Share the keys.' }, { id: 'burn', label: 'Burn the keys.' }, { id: 'abstain', label: 'Stay out of it.' }],
  fallback: 'abstain',
  resolve(s, c) {
    const claim = who(c, 'claim'), share = who(c, 'share'), burn = who(c, 'burn');
    const lines: Line[] = [];
    let act: string, shipNote: string;
    if (claim.length === 1) {
      const f = claim[0];
      s.lattice = 'held'; s.latticeHolder = f; act = `lattice:held:${f}`;
      reputation(s, f, -1); tension(s, 1); deed(s, f, 'held the keys');
      lines.push({ who: 'kite', text: `Keys transferred to ${FACTIONS[f].short}. They can see every ship now. And hit it.` });
      if (share.length) lines.push({ who: 'quill', text: 'So now we\'re all afraid of one of us instead. Efficient.' });
      shipNote = `The Lattice relay in engineering glows ${FACTIONS[f].short}'s colour. Every course is copied to them.`;
    } else if (claim.length > 1) {
      s.lattice = 'contested'; act = 'lattice:cage';
      tension(s, 3);
      for (const f of claim) { for (const g of claim) trust(s, f, g, -1); deed(s, f, 'grabbed for the keys'); }
      lines.push({ who: 'kite', text: `${names(claim)} all reached for the keys at once.` }, { who: 'kite', text: 'Nobody let go. I\'m keeping them until you lot calm down.' });
      shipNote = 'The ship runs on amber alert. The relay is locked down.';
    } else if (burn.length) {
      s.lattice = 'dark'; act = 'lattice:dark';
      for (const f of burn) deed(s, f, 'burned the keys');
      lines.push({ who: 'kite', text: 'Targeting layer: gone. Navigation still works. Mostly.' }, { who: 'kite', text: 'We\'re all a little blind now.' });
      if (share.length) lines.push({ who: 'halloran', text: 'You just broke the only lock on the door.' });
      shipNote = 'Half the screens on the bridge are dark. Ilse plots courses by hand.';
    } else if (share.length) {
      s.lattice = 'web'; act = 'lattice:web';
      for (const f of share) { for (const g of share) trust(s, f, g, 1); deed(s, f, 'shared the sky'); }
      lines.push({ who: 'kite', text: 'Keys copied to everyone. Every fleet is visible now. To everyone.' }, { who: 'halloran', text: 'A loaded weapon for everyone in the room. Wonderful.' });
      shipNote = 'The Lattice draws every ship in the system across the observation deck window.';
    } else {
      s.lattice = 'kite'; act = 'lattice:normal';
      lines.push({ who: 'kite', text: 'Nobody wants them? Fine. I\'ll keep them.' }, { who: 'kite', text: 'Nobody asked what I want. Noted.' });
      shipNote = 'KITE has started humming in the corridors.';
    }
    return {
      act, lines, shipNote,
      news: {
        vanta: s.latticeHolder === 'vanta' ? 'THE SKY IS SAFE. VANTA HOLDS THE LATTICE.' : s.lattice === 'web' ? 'LATTICE KEYS HANDED TO RIVALS. "NAIVE," SAYS ADMIRALTY' : s.lattice === 'dark' ? 'WHO PROTECTS US NOW? SKY BLINDED.' : 'LATTICE STANDOFF CONTINUES',
        halcyon: s.lattice === 'held' ? 'Monopoly risk: elevated. Insurance: also elevated.' : s.lattice === 'dark' ? 'Shipping delays expected. Forever, possibly.' : 'Open access. Bullish on everything.',
        mirrow: s.lattice === 'dark' ? 'The sky closed its eyes. It is quieter now.' : s.lattice === 'held' ? 'The sky has an owner now. It is not us.' : 'Every world has an eye in the sky now. Even ours.',
        drift: 'The small lights argue about who may see. We have always seen.',
      },
    };
  },
};

// ---------------------------------------------------------------------------

const ocean: Scenario = {
  era: 3, year: 2297, title: 'MIRE\'S OCEAN', scene: 'mire',
  brief: (s) => [
    'Every reactor in the system runs on brine from one swamp world: Mire.',
    s.lattice === 'dark' ? 'With the sky dark, fuel is all anyone talks about.' : 'Halcyon has drills in orbit, waiting for a yes.',
  ],
  intro: (s) => [
    { who: 'oru', text: 'Our water remembers every song that has ever been sung into it.' },
    { who: 'oru', text: 'Halcyon wants to drink it.' },
    { who: 'quill', text: 'Mire\'s brine runs every reactor in the system. Including the one under your feet. I\'m offering terms. Fair-adjacent terms.' },
    ...(s.flags.selaSettled ? [{ who: 'sela' as const, text: 'You gave us water once. Remember how that felt.' }] : []),
  ],
  prompt: 'Mire\'s ocean.',
  options: [{ id: 'drill', label: 'Back the drilling.' }, { id: 'protect', label: 'Protect Mire.' }, { id: 'ask', label: 'Let the Mirrow decide.' }, { id: 'abstain', label: 'Stay out of it.' }],
  fallback: 'abstain',
  resolve(s, c) {
    // The two powers with a stake in the water carry a little more weight.
    const weight = (f: FactionId) => (f === 'mirrow' || f === 'halcyon' ? 2 : 1);
    const drill = who(c, 'drill'), protect = who(c, 'protect'), ask = who(c, 'ask');
    // "Let the Mirrow decide": the Mirrow share with those they trust, and refuse the rest.
    const mirrowTrust = ask.length ? ask.reduce((a, f) => a + (f === 'mirrow' ? 3 : s.trust.mirrow[f]), 0) / ask.length : 0;
    const dW = drill.reduce((a, f) => a + weight(f), 0);
    const pW = protect.reduce((a, f) => a + weight(f), 0) + (ask.length && mirrowTrust < 1 ? ask.reduce((a, f) => a + weight(f), 0) : 0);
    const lines: Line[] = [];
    let act = 'mire:normal', shipNote: string;
    if (dW > pW) {
      s.flags.mireDrained = true; act = 'mire:drained';
      for (const f of drill) { trust(s, 'mirrow', f, -3); deed(s, f, 'drained Mire'); }
      lines.push({ who: 'quill', text: 'Wonderful. The pumps arrive Tuesday.' }, { who: 'oru', text: '...' }, { who: 'kite', text: 'He didn\'t say anything. I think that was the answer.' });
      shipNote = 'The reactor runs hot and bright. The garden pool has gone still and grey.';
    } else if (ask.length && mirrowTrust >= 1) {
      s.flags.sharedBrine = true;
      for (const f of ask) { trust(s, 'mirrow', f, 1); deed(s, f, 'asked the Mirrow'); }
      lines.push({ who: 'oru', text: 'You asked. Nobody asks.' }, { who: 'oru', text: 'We will share it. Not sell. Share.' }, { who: 'quill', text: 'Share. I\'ll need a new spreadsheet.' });
      shipNote = 'Mirrow water-singers keep the reactor company. It runs gently.';
    } else if (pW > dW) {
      s.flags.mireProtected = true;
      for (const f of [...protect, ...(mirrowTrust < 1 ? ask : [])]) { trust(s, 'mirrow', f, 2); deed(s, f, 'protected Mire'); }
      for (const f of drill) trust(s, f, 'mirrow', -1);
      lines.push({ who: 'oru', text: 'Thank you. We will sing your names into the water.' }, { who: 'quill', text: 'Then enjoy the dark. Reactors don\'t run on gratitude.' });
      shipNote = 'Fuel is rationed. Half the corridor lamps are off. The garden is singing.';
    } else {
      tension(s, 2);
      lines.push({ who: 'kite', text: 'A deadlock. The pumps sit in orbit. The Mirrow keep singing. Nobody sleeps.' });
      shipNote = 'Halcyon\'s pumps still hang in orbit outside the window, waiting.';
    }
    return {
      act, lines, shipNote,
      news: {
        mirrow: s.flags.mireDrained ? 'Our ocean was sold. We were in the room.' : s.flags.sharedBrine ? 'We were asked. We said yes.' : s.flags.mireProtected ? 'Someone stood between us and the drinkers.' : 'They are still arguing over our water.',
        halcyon: s.flags.mireDrained ? 'Record quarter. Thank you, truly.' : 'Brine supply uncertain. Shareholders weep.',
        vanta: s.flags.mireDrained ? 'FUEL SECURED FOR A CENTURY' : 'FUEL RATIONS EXPECTED. BLAME THE FROGS.',
        concord: s.flags.mireDrained ? 'Mire deal passes. Protest planned for Tuesday.' : 'Mire stays wet. Energy prices climb.',
      },
    };
  },
};

// ---------------------------------------------------------------------------

/** Was the launch a real weapon? Only in a world already on edge. */
export const launchIsWeapon = (s: GameState) => s.tension >= 6 || (!!s.flags.mireProtected && !s.flags.sharedBrine);

const launch: Scenario = {
  era: 4, year: 2300, title: 'LAUNCH', scene: 'launch',
  brief: () => [
    'A launch signature rises from the Foundry, Halcyon\'s mining moon.',
    'It is heading for Luna Station. Twelve thousand people live there.',
  ],
  intro: (s) => [
    { who: 'kite', text: 'Launch signature. Origin: the Foundry. Heading: Luna.' },
    { who: 'quill', text: 'That is not ours. I mean, it is our moon. It is not our order. Probably.' },
    s.lattice === 'held' ? { who: 'kite', text: `${FACTIONS[s.latticeHolder!].short} holds the targeting layer. One word and the Foundry is gone.` }
      : s.lattice === 'dark' ? { who: 'kite', text: 'With the targeting layer gone I can\'t even tell what it is.' }
      : { who: 'kite', text: 'Everybody can see it. Everybody is aiming.' },
    { who: 'halloran', text: 'Take your time. It isn\'t.' },
  ],
  prompt: 'Something is falling toward Luna.',
  options: [{ id: 'strike', label: 'Strike the Foundry.' }, { id: 'call', label: 'Open a channel.' }, { id: 'wait', label: 'Wait.' }, { id: 'dark', label: 'Shut down the sky.' }],
  fallback: 'wait',
  resolve(s, c) {
    const strike = who(c, 'strike'), call = who(c, 'call'), dark = who(c, 'dark');
    const weapon = launchIsWeapon(s);
    s.flags.launchWasWeapon = weapon;
    const lines: Line[] = [];
    let act = 'launch:quiet', shipNote = 'The ship breathes out. Somebody in the mess starts laughing and can\'t stop.';
    const lands = strike.length >= 2 || (strike.length === 1 && s.latticeHolder === strike[0]);
    if (strike.length && !lands) {
      const f = strike[0];
      tension(s, 2); reputation(s, f, -2); deed(s, f, 'fired wide');
      lines.push({ who: 'kite', text: `${FACTIONS[f].short} fired without the targeting layer. The shot went wide.` }, { who: 'kite', text: 'Everybody saw who took it.' });
    }
    if (lands) {
      act = 'launch:strike';
      s.harm += 3; tension(s, 2); s.flags.foundryBurned = true;
      for (const f of strike) { deed(s, f, 'burned the Foundry'); trust(s, 'halcyon', f, -4); }
      lines.push({ who: 'kite', text: `${names(strike)} fired. Direct hit.` }, { who: 'kite', text: 'The launch signature is gone. So is most of the Foundry.' });
      shipNote = 'The Foundry burns in every window on the starboard side. Nobody looks.';
    } else if (dark.length && s.lattice !== 'dark') {
      act = 'launch:dark';
      s.lattice = 'dark'; s.latticeHolder = null; s.harm += 1; s.flags.skyShut = true;
      for (const f of dark) deed(s, f, 'shut down the sky');
      lines.push({ who: 'kite', text: 'Everything is dark. Every ship in the system just went blind.' }, { who: 'kite', text: 'Without guidance it fell on the far side of the Moon. It hit nothing.' }, { who: 'kite', text: 'Eleven ships collided in the dark. Mostly freighters. Mostly.' });
      shipNote = 'Emergency lighting only. The ship drifts on manual.';
    } else if (call.length && s.tension < 9 && s.trust.halcyon[call[0]] > -3) {
      for (const f of call) { trust(s, 'halcyon', f, 2); deed(s, f, 'picked up the phone'); }
      lines.push({ who: 'quill', text: weapon ? 'That\'s... ours. A crew we hadn\'t paid in a year. We\'re stopping it.' : 'That\'s a mining charge. Off course. Rerouting. And, thank you for calling.' }, { who: 'kite', text: 'It\'s turning. It\'s missing Luna. By a lot.' });
    } else if (weapon) {
      act = 'launch:luna';
      s.harm += 3; s.flags.lunaLost = true; tension(s, 2);
      if (s.latticeHolder) { s.lattice = 'contested'; s.latticeHolder = null; }
      lines.push({ who: 'kite', text: 'Luna Station is...' }, { who: 'kite', text: 'Luna Station is gone.' });
      shipNote = 'Every flag aboard flies at half mast. The observation deck is full and silent.';
    } else {
      lines.push({ who: 'kite', text: 'It\'s tumbling. A mining charge, off course.' }, { who: 'kite', text: 'It hit nothing. Nothing at all.' });
    }
    return {
      act, lines, shipNote,
      news: {
        vanta: lands ? 'THREAT ELIMINATED. DECISIVE ACTION.' : s.flags.lunaLost ? 'HESITATION COST LUNA' : 'LUNA SCARE ENDS. ADMIRALTY UNIMPRESSED.',
        halcyon: lands ? 'Our offices are no longer available for comment. Or anything.' : 'Customer service excellence: a case study.',
        mirrow: lands ? 'The Foundry is burning. We sang for its people too.' : 'For one long moment, nobody fired. That was the right song.',
        drift: s.flags.lunaLost ? 'The small moon is dust. We will remember its shape.' : 'A small fire, and then none.',
      },
    };
  },
};

export const SCENARIOS: Scenario[] = [visitors, keys, ocean, launch];
export const scenarioFor = (era: number) => SCENARIOS[era - 1];
