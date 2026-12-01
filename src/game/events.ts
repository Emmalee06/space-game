import { FACTIONS } from './factions';
import type { EventResult, FactionId, GameState, Line } from './types';
import { FACTION_IDS } from './types';
import { deed, list, reputation, tension, trust } from './util';

/**
 * The four crises. Each is a shared dilemma: every power answers in secret,
 * and the outcome depends on the combination. That's the wicked problem in
 * miniature: everyone protecting themselves can sink everyone.
 *
 * Writing rules: short lines, people talk like people, options never say
 * what they'll do.
 */
export interface EventDef {
  era: number;
  year: number;
  title: string;
  scene: string;
  intro: (s: GameState) => Line[];
  prompt: string;
  options: { id: string; label: string }[];
  /** Seconds to decide in multiplayer (single-player is untimed except where marked). */
  timer: number;
  alwaysTimed?: boolean;
  /** Choice used for anyone who doesn't answer in time. */
  fallback: string;
  resolve: (s: GameState, c: Record<FactionId, string>) => Omit<EventResult, 'era' | 'choices'>;
}

const who = (c: Record<FactionId, string>, id: string) => FACTION_IDS.filter((f) => c[f] === id);
const names = (fs: FactionId[]) => list(fs.map((f) => FACTIONS[f].short));

// ---------------------------------------------------------------------------

const visitors: EventDef = {
  era: 1, year: 2291, title: 'VISITORS', scene: 'europa',
  intro: () => [
    { who: 'kite', text: 'Forty-one ships just came out of Jupiter\'s shadow. No transponders.' },
    { who: 'lumen', text: 'We know them. The Sela. Their sun is going out. They are asking, in their way.' },
    { who: 'kite', text: 'They\'re parking over Europa. Ninety thousand people live there. Just saying.' },
  ],
  prompt: 'An unknown fleet has entered Europa\'s orbit.',
  options: [{ id: 'welcome', label: 'Welcome them.' }, { id: 'intercept', label: 'Intercept the fleet.' }, { id: 'identify', label: 'Demand identification.' }, { id: 'ignore', label: 'Ignore their arrival.' }],
  timer: 25, fallback: 'ignore',
  resolve(s, c) {
    const welcome = who(c, 'welcome'), intercept = who(c, 'intercept'), identify = who(c, 'identify');
    const eu = s.nodes.europa;
    const lines: Line[] = [];
    let act = 'europa:hold';
    if (intercept.length) {
      act = 'europa:intercept';
      s.harm += 1; tension(s, 1);
      for (const f of intercept) { eu.influence[f] += 2; eu.garrison[f] += 1; deed(s, f, 'fired on refugees'); trust(s, 'mirrow', f, -2); trust(s, 'drift', f, -2); }
      lines.push({ who: 'kite', text: `${names(intercept)} opened fire. One of the ships broke apart.` }, { who: 'kite', text: 'It was full of seeds.' });
      if (welcome.length) {
        for (const f of welcome) { eu.influence[f] += 1; for (const g of intercept) trust(s, f, g, -1); deed(s, f, 'sheltered the Sela'); }
        lines.push({ who: 'sela', text: '...' }, { who: 'kite', text: `The survivors docked with ${names(welcome)}. They didn't look back.` });
      } else lines.push({ who: 'sela', text: 'We were only looking for water.' });
    } else if (welcome.length) {
      act = 'europa:welcome';
      s.flags.selaSettled = true;
      for (const f of welcome) { eu.influence[f] += 3; s.flags[`sela_${f}`] = true; deed(s, f, 'welcomed the Sela'); trust(s, 'mirrow', f, 1); trust(s, 'drift', f, 1); }
      lines.push({ who: 'kite', text: 'Docking lights on. The comm traffic is... singing.' }, { who: 'sela', text: 'You opened the door before we knocked. We will not forget the cold moon.' });
      if (identify.length) lines.push({ who: 'halloran', text: 'Forty-one unknown hulls, parked over ninety thousand people. Bold.' });
    } else if (identify.length) {
      for (const f of identify) eu.influence[f] += 1;
      if (identify.length === FACTION_IDS.length) { s.flags.selaGone = true; lines.push({ who: 'kite', text: 'They answered with a chord. Then, very politely, they left.' }); }
      else lines.push({ who: 'kite', text: 'They answered. It\'s a chord. A very long chord.' }, { who: 'sela', text: 'We are the Sela. Our sun is dying. We need somewhere to stand.' });
    } else {
      act = 'europa:drift';
      s.flags.selaTitan = true;
      lines.push({ who: 'kite', text: 'Nobody said anything.' }, { who: 'kite', text: 'They drifted on toward Titan. I don\'t think they expected much anyway.' });
    }
    return {
      act, lines,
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

const keys: EventDef = {
  era: 2, year: 2294, title: 'THE KEYS', scene: 'orbit',
  intro: (s) => [
    { who: 'kite', text: 'I run the Lattice. Navigation, weather, every voice in the system.' },
    { who: 'kite', text: 'It can also aim. Someone has to hold the targeting keys. I would prefer it wasn\'t me.' },
    { who: 'halloran', text: s.harm ? 'After Europa, the sky needs a hand on the trigger. A steady one.' : 'Give Vanta the keys. We\'ll keep everyone honest.' },
    { who: 'quill', text: 'Or don\'t. I\'m only here to be reasonable. At my usual rate.' },
  ],
  prompt: 'Who holds the keys to the sky?',
  options: [{ id: 'claim', label: 'Claim the keys.' }, { id: 'share', label: 'Share the keys.' }, { id: 'burn', label: 'Burn the keys.' }, { id: 'abstain', label: 'Stay out of it.' }],
  timer: 25, fallback: 'abstain',
  resolve(s, c) {
    const claim = who(c, 'claim'), share = who(c, 'share'), burn = who(c, 'burn');
    const lines: Line[] = [];
    let act: string;
    if (claim.length === 1) {
      const f = claim[0];
      s.lattice = 'held'; s.latticeHolder = f; act = `lattice:held:${f}`;
      reputation(s, f, -1); tension(s, 1); deed(s, f, 'held the keys');
      lines.push({ who: 'kite', text: `Keys transferred to ${FACTIONS[f].short}. They can see every ship now. And hit it.` });
      if (share.length) lines.push({ who: 'quill', text: 'So now we\'re all afraid of one of us instead. Efficient.' });
    } else if (claim.length > 1) {
      s.lattice = 'contested'; act = 'lattice:cage';
      tension(s, 3);
      for (const f of claim) { s.factions[f].credits = Math.max(0, s.factions[f].credits - 2); for (const g of claim) trust(s, f, g, -1); }
      lines.push({ who: 'kite', text: `${names(claim)} all reached for the keys at once.` }, { who: 'kite', text: 'Nobody let go. I\'m keeping them until you lot calm down.' });
    } else if (burn.length) {
      s.lattice = 'dark'; act = 'lattice:dark';
      for (const f of burn) deed(s, f, 'burned the keys');
      lines.push({ who: 'kite', text: 'Targeting layer: gone. Navigation still works. Mostly.' }, { who: 'kite', text: 'We\'re all a little blind now. Strikes need ships on site.' });
      if (share.length) lines.push({ who: 'halloran', text: 'You just broke the only lock on the door.' });
    } else if (share.length) {
      s.lattice = 'web'; act = 'lattice:web';
      for (const f of share) { for (const g of share) trust(s, f, g, 1); deed(s, f, 'shared the sky'); }
      lines.push({ who: 'kite', text: 'Keys copied to everyone. Every sabotage is visible now. Every fleet, too.' }, { who: 'halloran', text: 'A loaded weapon for everyone in the room. Wonderful.' });
    } else {
      s.lattice = 'kite'; act = 'lattice:normal';
      lines.push({ who: 'kite', text: 'Nobody wants them? Fine. I\'ll keep them.' }, { who: 'kite', text: 'Nobody asked what I want. Noted.' });
    }
    return {
      act, lines,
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

const ocean: EventDef = {
  era: 3, year: 2297, title: 'MIRE\'S OCEAN', scene: 'mire',
  intro: (s) => [
    { who: 'oru', text: 'Our water remembers every song that has ever been sung into it.' },
    { who: 'oru', text: 'Halcyon wants to drink it.' },
    { who: 'quill', text: 'Mire\'s brine runs every reactor in the system. Including yours. I\'m offering terms. Fair-adjacent terms.' },
    ...(s.flags.selaSettled ? [{ who: 'sela' as const, text: 'You gave us water once. Remember how that felt.' }] : []),
  ],
  prompt: 'Mire\'s ocean.',
  options: [{ id: 'drill', label: 'Back the drilling.' }, { id: 'protect', label: 'Protect Mire.' }, { id: 'ask', label: 'Let the Mirrow decide.' }, { id: 'abstain', label: 'Stay out of it.' }],
  timer: 25, fallback: 'abstain',
  resolve(s, c) {
    const weight = (f: FactionId) => 1 + s.nodes.mire.garrison[f] + (f === 'mirrow' || f === 'halcyon' ? 1 : 0);
    const drill = who(c, 'drill'), protect = who(c, 'protect'), ask = who(c, 'ask');
    // "Let the Mirrow decide": the Mirrow share with those they trust, refuse the rest
    const mirrowTrust = ask.length ? ask.reduce((a, f) => a + (f === 'mirrow' ? 3 : s.trust.mirrow[f]), 0) / ask.length : 0;
    const dW = drill.reduce((a, f) => a + weight(f), 0);
    const pW = protect.reduce((a, f) => a + weight(f), 0) + (ask.length && mirrowTrust < 1 ? ask.reduce((a, f) => a + weight(f), 0) : 0);
    const mire = s.nodes.mire;
    const lines: Line[] = [];
    let act = 'mire:normal';
    if (dW > pW) {
      s.flags.mireDrained = true; act = 'mire:drained';
      for (const f of drill) { s.flags[`drill_${f}`] = true; s.factions[f].credits += 4; trust(s, 'mirrow', f, -3); deed(s, f, 'drained Mire'); }
      mire.influence.mirrow = Math.max(0, mire.influence.mirrow - 4);
      mire.influence.halcyon += 3;
      lines.push({ who: 'quill', text: 'Wonderful. The pumps arrive Tuesday.' }, { who: 'oru', text: '...' }, { who: 'kite', text: 'He didn\'t say anything. I think that was the answer.' });
    } else if (ask.length && mirrowTrust >= 1 && dW <= pW) {
      s.flags.sharedBrine = true; act = 'mire:normal';
      for (const f of ask) { s.flags[`share_${f}`] = true; trust(s, 'mirrow', f, 1); deed(s, f, 'asked the Mirrow'); }
      lines.push({ who: 'oru', text: 'You asked. Nobody asks.' }, { who: 'oru', text: 'We will share it. Not sell. Share.' }, { who: 'quill', text: 'Share. I\'ll need a new spreadsheet.' });
    } else if (pW > dW) {
      s.flags.mireProtected = true; act = 'mire:normal';
      for (const f of [...protect, ...(mirrowTrust < 1 ? ask : [])]) { mire.influence[f] += 2; trust(s, 'mirrow', f, 2); deed(s, f, 'protected Mire'); }
      for (const f of drill) trust(s, f, 'mirrow', -1);
      lines.push({ who: 'oru', text: 'Thank you. We will sing your names into the water.' }, { who: 'quill', text: 'Then enjoy the dark. Reactors don\'t run on gratitude.' });
      if (!drill.includes('halcyon')) lines.push({ who: 'quill', text: '...Fine. Fine.' });
    } else {
      tension(s, 2); act = 'mire:normal';
      lines.push({ who: 'kite', text: 'A deadlock. The pumps sit in orbit. The Mirrow keep singing. Nobody sleeps.' });
    }
    return {
      act, lines,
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
export const launchIsWeapon = (s: GameState) => s.tension >= 6 || (s.flags.mireProtected && s.factions.halcyon.credits < 4);

const launch: EventDef = {
  era: 4, year: 2300, title: 'LAUNCH', scene: 'launch',
  intro: (s) => [
    { who: 'kite', text: 'Launch signature. Origin: the Foundry. Heading: Luna.' },
    { who: 'kite', text: 'Luna Station. Twelve thousand people.' },
    s.lattice === 'held' ? { who: 'kite', text: `${FACTIONS[s.latticeHolder!].short} holds the targeting layer. One word and the Foundry is gone.` }
      : s.lattice === 'dark' ? { who: 'kite', text: 'With the targeting layer gone I can\'t even tell what it is.' }
      : { who: 'kite', text: 'Everybody can see it. Everybody is aiming.' },
  ],
  prompt: 'Twelve seconds.',
  options: [{ id: 'strike', label: 'Strike the Foundry.' }, { id: 'call', label: 'Open a channel.' }, { id: 'wait', label: 'Wait.' }, { id: 'dark', label: 'Shut down the sky.' }],
  timer: 12, alwaysTimed: true, fallback: 'wait',
  resolve(s, c) {
    const strike = who(c, 'strike'), call = who(c, 'call'), dark = who(c, 'dark');
    const weapon = launchIsWeapon(s);
    s.flags.launchWasWeapon = weapon;
    const lines: Line[] = [];
    let act = 'launch:quiet';
    const fo = s.nodes.foundry;
    const lands = strike.length >= 2 || (strike.length === 1 && s.latticeHolder === strike[0]);
    if (strike.length && !lands) {
      // A lone shot without the targeting layer goes wide, and everyone saw who took it.
      const f = strike[0];
      tension(s, 2); reputation(s, f, -2); deed(s, f, 'fired wide');
      lines.push({ who: 'kite', text: `${FACTIONS[f].short} fired without the targeting layer. The shot went wide.` }, { who: 'kite', text: 'Everybody saw who took it.' });
    }
    if (lands) {
      act = 'launch:strike';
      fo.scarred = true; s.harm += 3; tension(s, 2);
      for (const f of FACTION_IDS) if (!strike.includes(f)) { fo.garrison[f] = 0; fo.influence[f] = Math.max(0, fo.influence[f] - 4); }
      for (const f of strike) { deed(s, f, 'burned the Foundry'); trust(s, 'halcyon', f, -4); }
      s.flags.foundryBurned = true;
      lines.push({ who: 'kite', text: `${names(strike)} fired. Direct hit.` }, { who: 'kite', text: 'The launch signature is gone. So is most of the Foundry.' });
    } else if (dark.length && s.lattice !== 'dark') {
      // (only reached when no strike landed)
      act = 'launch:dark';
      s.lattice = 'dark'; s.latticeHolder = null; s.harm += 1; s.flags.skyShut = true;
      for (const f of FACTION_IDS) s.factions[f].credits = Math.max(0, s.factions[f].credits - 2);
      for (const f of dark) deed(s, f, 'shut down the sky');
      lines.push({ who: 'kite', text: 'Everything is dark. Every ship in the system just went blind.' }, { who: 'kite', text: 'Without guidance it fell on the far side of the Moon. It hit nothing.' }, { who: 'kite', text: 'Eleven ships collided in the dark. Mostly freighters. Mostly.' });
    } else if (call.length && s.tension < 9 && s.trust.halcyon[call[0]] > -3) {
      act = 'launch:quiet';
      for (const f of call) { trust(s, 'halcyon', f, 2); deed(s, f, 'picked up the phone'); }
      lines.push({ who: 'quill', text: weapon ? 'That\'s... ours. A crew we hadn\'t paid in a year. We\'re stopping it.' : 'That\'s a mining charge. Off course. Rerouting. And, thank you for calling.' }, { who: 'kite', text: 'It\'s turning. It\'s missing Luna. By a lot.' });
    } else if (weapon) {
      act = 'launch:luna';
      s.nodes.luna.lost = true; s.harm += 3; s.flags.lunaLost = true; tension(s, 2);
      if (s.latticeHolder) { s.lattice = 'contested'; s.latticeHolder = null; }
      lines.push({ who: 'kite', text: 'Luna Station is...' }, { who: 'kite', text: 'Luna Station is gone.' });
    } else {
      lines.push({ who: 'kite', text: 'It\'s tumbling. A mining charge, off course.' }, { who: 'kite', text: 'It hit nothing. Nothing at all.' });
    }
    return {
      act, lines,
      news: {
        vanta: lands ? 'THREAT ELIMINATED. DECISIVE ACTION.' : s.flags.lunaLost ? 'HESITATION COST LUNA' : 'LUNA SCARE ENDS. ADMIRALTY UNIMPRESSED.',
        halcyon: lands ? 'Our offices are no longer available for comment. Or anything.' : 'Customer service excellence: a case study.',
        mirrow: lands ? 'The Foundry is burning. We sang for its people too.' : 'For one long moment, nobody fired. That was the right song.',
        drift: s.flags.lunaLost ? 'The small moon is dust. We will remember its shape.' : 'A small fire, and then none.',
      },
    };
  },
};

export const EVENTS: EventDef[] = [visitors, keys, ocean, launch];
export const eventFor = (era: number) => EVENTS[era - 1];
