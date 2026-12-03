import type { AbilityId, CharId, Stats } from './characters';
import type { RoomId } from '../world/map';

/**
 * NPCs from the character sheet. Each one lives somewhere on the ship, has a
 * voice, and knows something (or thinks they do).
 *
 * Dialogue is data:
 *  - `say[chapter]` is what they open with. Keys are a character id or 'any'.
 *  - `opts` are what you can answer. Options gated by an ability only appear
 *    for characters who have it, so the same NPC plays differently for each
 *    character. Every option is sent to the host, which applies `effect` and
 *    returns `reply`. `{...}` placeholders in replies are filled in by the host.
 *
 * Writing rule: short, specific, in character. Nobody explains the theme.
 */

export type NpcId =
  | 'mochi' | 'miso' | 'fin' | 'grub' | 'moth' | 'grandma' | 'spoon' | 'egg'
  | 'sock' | 'bread' | 'bub' | 'bell' | 'pot' | 'pebble' | 'box' | 'tub' | 'bean'
  | 'tank' | 'dust' | 'mop' | 'e404' | 'whale';

export type Special =
  | 'box_agenda' | 'box_hide' | 'mop_witness' | 'tank_frame' | 'sock_rumor' | 'tub_keycard'
  | 'cameras' | 'grub_standdown' | 'mochi_bury';

export interface Effect {
  support?: number; // civilian support (turns into Control at the end)
  control?: number;
  tension?: number;
  intel?: string; // see INTEL in scenario.ts
  flag?: string; // public world flag
  cost?: number; // Control spent
  special?: Special;
}

export interface NpcOpt {
  id: string;
  label: string;
  ability?: AbilityId;
  chars?: CharId[];
  minStat?: [keyof Stats, number];
  chapter?: 0 | 1;
  /** Hide once this player has used it. */
  once?: boolean;
  /** Only show if the world flag is (not) set. */
  ifFlag?: string;
  ifNotFlag?: string;
  reply: string[];
  effect?: Effect;
}

export type Say = Partial<Record<CharId | 'any', string>>;

export interface NpcDef {
  id: NpcId;
  name: string;
  /** One line from the sheet, for the journal. */
  role: string;
  room: RoomId;
  /** Home position in px and wander radius. */
  home: [number, number];
  wander: number;
  /** Patrol route in px (loops). Overrides wander. */
  route?: [number, number][];
  speed?: number;
  /** Voice pitch for text blips. */
  pitch: number;
  say: [Say, Say];
  opts: NpcOpt[];
}

const T = (n: number) => n * 16;

export const NPCS: NpcDef[] = [
  // ------------------------------------------------------------- Comms
  {
    id: 'mochi', name: 'Mochi', role: 'Accidentally receives private transmissions.', room: 'comms', home: [T(8), T(6)], wander: 14, pitch: 1.5,
    say: [
      { any: "Oh! Hi. Sorry, the dish does this. I keep hearing a ship. It's very... insistent.", vera: "Please don't shout. The dish is sensitive. So am I.", nix: "You're the one with the masks. They keep looking at my dish." },
      { any: "It's so quiet without the relays. I can hear my own thoughts. I don't like them." },
    ],
    opts: [
      { id: 'what', label: 'What are you hearing?', chapter: 0, ifNotFlag: 'mochi_buried', reply: ["Numbers. Four, one, one. Then a lot of crying. Then numbers again.", "I don't think it's a warship. I mean it IS a warship. But I don't think it's being one."] },
      { id: 'buried', label: 'What are you hearing?', chapter: 0, ifFlag: 'mochi_buried', reply: ["Hearing? Nothing! Nothing at all. Somebody told me it was just static. It was very convincing static."] },
      { id: 'hack', label: 'Let me patch into your dish.', ability: 'hack', chapter: 0, once: true, reply: ["Okay but be gentle, it's attached to my head.", "...There. Decoded. It's an evacuation transport out of Ceres. Three thousand people. The guns are hot because somebody shot at it on the way here."], effect: { intel: 'evac' } },
      { id: 'befriend', label: "That sounds lonely. Want to listen together?", ability: 'befriend', chapter: 0, once: true, reply: ["...Yeah. Okay.", "Hear that? Under the numbers. Kids. It's a transport, not a warship. They got shot at leaving Ceres. Don't tell anyone I cried."], effect: { intel: 'evac', support: 2, control: 3 } },
      { id: 'intimidate', label: 'Tell me everything on that channel. Now.', ability: 'intimidate', chapter: 0, once: true, reply: ["Okay okay OKAY. It's an evacuation ship! From Ceres! Somebody fired on it, so the guns are live! Please stop looming."], effect: { intel: 'evac', support: -1 } },
      { id: 'bury', label: "Nobody needs to hear about this transmission. Do they?", ability: 'manipulate', chapter: 0, once: true, ifNotFlag: 'mochi_buried', reply: ["I... suppose it could have been static.", "You're very persuasive. It's unsettling. Here, you can have the recording. I'll forget it."], effect: { intel: 'evac', special: 'mochi_bury' } },
      { id: 'quiet', label: 'Did you hear anything before the relays died?', chapter: 1, once: true, reply: ["A click. Like someone closing a door very politely. Then nothing.", "Mop was in here earlier. Mop is always in here earlier."] },
    ],
  },
  {
    id: 'miso', name: 'Miso', role: 'Delivers letters between planets. Easily distracted.', room: 'comms', home: [T(15), T(8)], wander: 22, pitch: 1.2,
    say: [
      { any: "I have a letter for... hm. It was for someone. It's got a lovely stamp though." },
      { any: "No relays means letters again! Real ones! My umbrella is ready." },
    ],
    opts: [
      { id: 'letter', label: 'Who is the letter for?', chapter: 0, once: true, reply: ["Council of the Elysium, care of whoever's in charge.", "It says the Ceres colony is \"no longer in a position to wait.\" Ooh, is that a moth?"], effect: { intel: 'ceres_letter' } },
      { id: 'colonies', label: 'Where are the letters going now?', chapter: 1, once: true, reply: ["The outer colonies. Three of them are building their own relays. Little ones, out of spare parts.", "They said if the council can switch them off, they'd rather not be on the council's."], effect: { intel: 'colonies' } },
    ],
  },
  // ------------------------------------------------------------- Bridge
  {
    id: 'fin', name: 'Fin', role: 'A spaceship pilot who is afraid of heights.', room: 'bridge', home: [T(27), T(7)], wander: 12, pitch: 1.3,
    say: [
      { any: "Don't look out the window. I mean you can. I just don't.", vera: "If you're here to tell me to turn toward it, the answer is my legs say no." },
      { any: "Without the relays I'm flying on dead reckoning. Which is a terrible name for anything." },
    ],
    opts: [
      { id: 'range', label: 'How close is that ship?', chapter: 0, once: true, reply: ["Close enough that if the grid fires on it, it fires back. And we're the nearest thing to fire at.", "Just so everyone's aware. Of the height. And the shooting."], effect: { intel: 'range' } },
      { id: 'lanes', label: 'What does the Outer Lanes console do?', reply: ["Whoever holds it decides which routes stay open. Ships go where the lanes say.", "People think the helm steers the ship. The helm steers everybody else."] },
    ],
  },
  {
    id: 'grub', name: 'Grub', role: 'A military commander with a very small voice.', room: 'bridge', home: [T(37), T(5)], wander: 10, pitch: 2.1,
    say: [
      { any: "(The suit salutes. Something inside it squeaks.) ...at ease.", vera: "(The suit straightens up.) Fighter. Good. Finally someone who'll listen." },
      { any: "...my crews can't hear me. Nobody can hear me. That's normal, actually." },
    ],
    opts: [
      { id: 'orders', label: 'What would you do about the ship?', chapter: 0, reply: ["...lock the grid on it. Not fire. Just let them know we could.", "...that's what I'd want someone to do to me. I think."] },
      { id: 'standdown', label: 'Stand your crews down. Nobody needs to be nervous today.', ability: 'negotiate', once: true, reply: ["...you're very calm. It's catching.", "...fine. Crews are standing down. Don't make me regret it. I regret quietly."], effect: { tension: -6, support: 1, special: 'grub_standdown' } },
      { id: 'rally', label: "Get your crews ready. If anyone moves, we move first.", chars: ['vera'], once: true, reply: ["...yes. YES. Finally.", "(The suit's fists clench. The whole bridge hears the servos.)"], effect: { tension: 6, control: 6 } },
    ],
  },
  // ------------------------------------------------------------- Observation
  {
    id: 'moth', name: 'Moth', role: 'A mysterious traveller who keeps getting distracted by lights.', room: 'observation', home: [T(56), T(6)], wander: 26, pitch: 0.7,
    say: [
      { any: "You walked past the telescope. Everyone does. There's a light out there that wasn't there yesterday." },
      { any: "The colonies have gone dark. The stars haven't. Strange which ones you miss." },
    ],
    opts: [
      { id: 'light', label: 'What light?', chapter: 0, reply: ["Engine glow. Turned toward us, then away, then toward us. Like someone deciding.", "...Sorry, your halo. Or your eye. Something on you is very bright."] },
      { id: 'who', label: 'Where are you from?', reply: ["A lamp, originally. Then several more lamps. It's been a long trip."] },
    ],
  },
  {
    id: 'grandma', name: 'Grandma Moon', role: 'Has visited almost every planet and knows their history.', room: 'observation', home: [T(49), T(5)], wander: 10, pitch: 0.9,
    say: [
      { any: "Sit, sit. My back is older than your government.", sol: "Oh, you've got the friendly face. They always send the friendly face first." },
      { any: "Last time the relays went dark, three colonies declared independence by morning. I was at one of the parties." },
    ],
    opts: [
      { id: 'history', label: 'Has this happened before?', chapter: 0, once: true, reply: ["A ship sitting just outside the grid? Twice. First time, they talked and signed the Ceres Accord.", "Second time, nobody talked. You can still see the debris from Titan if you know where to look."], effect: { intel: 'history' } },
      { id: 'relays', label: 'Who built the relays?', chapter: 1, once: true, reply: ["Everyone chipped in. Then one console ended up holding all of it. Funny how that happens.", "The colonies remember. They're building their own now. I'd let them."], effect: { intel: 'colonies' } },
      { id: 'befriend', label: 'Tell me about the parties.', ability: 'befriend', once: true, reply: ["Ha! Now that's the right question.", "Bring me something sweet from the vending machine later. I'll tell you which council members were there."], effect: { support: 2, control: 3 } },
    ],
  },
  // ------------------------------------------------------------- Engineering
  {
    id: 'spoon', name: 'Spoon', role: 'Wants to become a chef but cannot taste anything.', room: 'engineering', home: [T(14), T(23)], wander: 16, pitch: 1.6,
    say: [
      { any: "I made soup! It's reactor coolant. I think. Can you taste it for me? Please describe it in detail." },
      { any: "The reactor's fine! Everything else isn't. Soup?" },
    ],
    opts: [
      { id: 'taste', label: '(Taste the soup.)', once: true, reply: ["...Well?", "\"Like a battery\"? Is that good? I'm writing it down as good."], effect: { support: 1 } },
      { id: 'bench', label: "What's the workbench for?", reply: ["Building things that make the consoles work harder. If you know how. I just make soup on it."] },
    ],
  },
  {
    id: 'egg', name: 'Egg', role: 'Refuses to reveal what species it is until it hatches.', room: 'engineering', home: [T(7), T(22)], wander: 10, pitch: 1.1,
    say: [
      { any: "Hard hat area. Yes, I'm aware of the irony.", milo: "Ah, the goggles. You'll want to see the shipyard numbers. Nobody else asks." },
      { any: "The relay core's on the comms side. Somebody pulled the coupling clean out. Clean. Not an accident." },
    ],
    opts: [
      { id: 'yards', label: 'Who are the shipyards building for?', chapter: 0, reply: ["Whoever holds the console. That's the whole system, really.", "Right now: patrol hulls. Last month: colony domes. Next month: depends on you lot."] },
      { id: 'species', label: 'So what are you?', reply: ["Nice try."] },
      { id: 'coupling', label: 'Can the relay core be fixed?', chapter: 1, reply: ["Hold the core's panel open long enough and yes. Goggles over there could do it in seconds. Anyone else, bring a snack."] },
    ],
  },
  // ------------------------------------------------------------- Council
  {
    id: 'sock', name: 'Sock', role: "A politician. Nobody knows who's controlling whom.", room: 'council', home: [T(24), T(19)], wander: 12, pitch: 1.0,
    say: [
      { any: "Delegate! Wonderful. Have you met my body? It's mechanical. I'm the one talking. Probably." },
      { any: "The colonies are panicking, the relays are down, and I've never been more popular. Funny old job." },
    ],
    opts: [
      { id: 'vote', label: 'How will the council vote?', reply: ["However the loudest person in the room wants it to. Usually me. Sometimes my arm."] },
      { id: 'rumor', label: 'Did you hear what {leader} has been doing?', ability: 'manipulate', once: true, reply: ["Ooh. No. Tell me everything.", "...Oh, that's AWFUL. I'll be telling everyone. Discreetly. Loudly."], effect: { special: 'sock_rumor', tension: 3 } },
    ],
  },
  {
    id: 'bread', name: 'Bread', role: 'A lawyer specializing in treaty loopholes.', room: 'council', home: [T(40), T(19)], wander: 10, pitch: 0.95,
    say: [
      { any: "Yes, I'm bread. I passed the bar. Let's move on." },
      { any: "Relays are covered under the Ceres Accord, Article 2: \"shared infrastructure.\" Nobody's ever enforced it." },
    ],
    opts: [
      { id: 'article9', label: 'Is there anything in the treaties about that ship?', chapter: 0, once: true, reply: ["Article 9. Any vessel inside grid range may be boarded \"for inspection.\" Nobody's ever used it.", "It's not peace and it's not war. It's paperwork with boots on."], effect: { intel: 'article9' } },
      { id: 'negotiate', label: 'Draft me something both sides can sign.', ability: 'negotiate', chapter: 0, once: true, reply: ["Hm. A berth for the ship, in exchange for its weapons. Everyone saves face.", "I'll put it on the ballot under your name. You'll have to sell it yourself."], effect: { control: 4, support: 1 } },
      { id: 'article2', label: 'Can the relays be shared legally?', chapter: 1, once: true, reply: ["Legally they already are. Practically, whoever sits at that console reads everything.", "Shared keys would fix it. Nobody who holds the console will want that."], effect: { intel: 'backdoor' } },
    ],
  },
  {
    id: 'bub', name: 'Bub', role: 'A nervous ambassador who apologizes constantly.', room: 'council', home: [T(32), T(20)], wander: 8, pitch: 1.4,
    say: [
      { any: "Sorry. Sorry! Was I in your way? I'm sorry for being in the room generally." },
      { any: "Sorry, I just. The colonies keep asking me what's happening and I keep apologizing. I've run out of ways." },
    ],
    opts: [
      { id: 'feel', label: 'How do the colonies feel about all this?', reply: ["Scared. And a bit insulted, sorry. Everyone up here talks about them like they're furniture."] },
      { id: 'befriend', label: "You don't have to apologize to me.", ability: 'befriend', once: true, reply: ["...Oh. Oh, that's. Sorry. Thank you.", "I'll tell the colonies you said that. They'll remember. They remember everything."], effect: { support: 3, control: 2 } },
    ],
  },
  {
    id: 'bell', name: 'Bell', role: 'Announces emergencies by shaking itself.', room: 'council', home: [T(36), T(25) + 8], wander: 0, pitch: 0.6,
    say: [
      { any: "(Bell hums very quietly. It is waiting for something to be wrong.)" },
      { any: "(Bell is still trembling from the last announcement.)" },
    ],
    opts: [
      { id: 'tap', label: '(Tap it.)', reply: ["(DONNNNG.)", "(Every head in the chamber turns. Bell seems pleased.)"] },
    ],
  },
  // ------------------------------------------------------------- Research
  {
    id: 'pot', name: 'Pot', role: 'A scientist researching habitable planets.', room: 'research', home: [T(52), T(23)], wander: 14, pitch: 1.2,
    say: [
      { any: "Mind the samples. That one's from Ceres. It's the last one we'll get, probably." },
      { any: "Without the relays I can't reach the survey probes. They're out there finding planets for nobody." },
    ],
    opts: [
      { id: 'ceres', label: "What's wrong with Ceres?", chapter: 0, once: true, reply: ["The domes are failing. They've been asking for parts for two years.", "If people are leaving Ceres on anything with an engine, I'm not surprised. I'm only surprised it took this long."], effect: { intel: 'ceres_letter' } },
      { id: 'mines', label: 'Why does everyone want the Ice Mines?', reply: ["Water is air is fuel is life. Hold the mines and every colony has to be polite to you."] },
    ],
  },
  {
    id: 'pebble', name: 'Pebble', role: 'A geologist who takes rock-related issues personally.', room: 'research', home: [T(58), T(24)], wander: 8, pitch: 0.8,
    say: [
      { any: "Did you just call the asteroid belt \"a bunch of rocks\"? Someone did. I'm choosing to believe it was you." },
      { any: "Every relay is bolted to a rock. Everyone forgets that part." },
    ],
    opts: [
      { id: 'rocks', label: 'They are nice rocks.', once: true, reply: ["...Thank you. That means a lot. That means a LOT."], effect: { support: 2 } },
      { id: 'intimidate', label: "Who's been in here touching the mine console?", ability: 'intimidate', once: true, reply: ["Don't loom at me, I'm a rock, I'll win.", "...Fine. Everyone. Everyone touches it. It's very popular. Nobody asks how the ice feels about it."], effect: { support: -1, control: 3 } },
    ],
  },
  // ------------------------------------------------------------- Crew quarters
  {
    id: 'box', name: 'Box', role: "Sells confidential information. Nobody knows who's inside.", room: 'quarters', home: [T(12), T(38)], wander: 6, pitch: 0.85,
    say: [
      { any: "(The box turns toward you. The drawn-on smile does not change.) Buying or selling?", nix: "Ah. A professional. Buying, selling, or hiding?" },
      { any: "Prices went up. Information gets expensive when the relays are down." },
    ],
    opts: [
      { id: 'buy', label: "What do you know about the other delegates? (10 Control)", reply: ["Pleasure.", "{agenda}"], effect: { cost: 10, special: 'box_agenda' } },
      { id: 'hide', label: "Keep my business off your shelves. (5 Control)", ability: 'manipulate', once: true, reply: ["Done. If anyone asks about you, I've never heard of you. Who are you again?"], effect: { cost: 5, special: 'box_hide' } },
      { id: 'who', label: "Who's in there?", reply: ["Who's in YOU?"] },
    ],
  },
  {
    id: 'tub', name: 'Tub', role: 'Runs a mobile shop. Refuses to leave the bathtub.', room: 'quarters', home: [T(6), T(35)], wander: 18, pitch: 1.0,
    say: [
      { any: "Welcome to Tub's! Everything's for sale except the tub." },
      { any: "Business is great. Nothing sells like a crisis." },
    ],
    opts: [
      { id: 'keycard', label: 'Do you sell keycards? (8 Control)', once: true, reply: ["Archive keycard. Found it in the drain. Don't ask whose drain.", "Swipe it at the archive door. It'll hold the door for a few seconds."], effect: { cost: 8, special: 'tub_keycard' } },
      { id: 'leave', label: 'Why not leave the tub?', reply: ["Why don't YOU leave YOUR tub?", "...Exactly. Think about it."] },
    ],
  },
  {
    id: 'bean', name: 'Bean', role: 'Claims to be a legendary warrior. Has never fought anyone.', room: 'quarters', home: [T(15), T(39)], wander: 8, pitch: 1.7,
    say: [
      { any: "Halt! I am Bean, slayer of... many. Many things. Do you need a bodyguard? I'm very cheap.", vera: "Whoa. Your arm. Can I hold it? Not the arm. The weapon. Either." },
      { any: "If there's a fight I'm ready. I've been ready for eleven years." },
    ],
    opts: [
      { id: 'fight', label: 'Have you ever actually fought anyone?', reply: ["Everyone I've fought has lost.", "...Zero people have beaten me. Technically."] },
      { id: 'spar', label: "Want to spar?", chars: ['vera'], once: true, reply: ["(Bean drops the sword. Picks it up. Drops it again.)", "...Next week. I'm booked. Very booked."], effect: { support: 1 } },
    ],
  },
  // ------------------------------------------------------------- Security
  {
    id: 'tank', name: 'Tank', role: 'Head of station security. Extremely polite.', room: 'security', home: [T(30), T(38)], wander: 20, pitch: 1.3,
    say: [
      { any: "Good evening! Please don't touch the grid console unless you mean it. Thank you so much.", vera: "Oh! Hello. I've heard about your arm. Please keep it pointed at the floor. Thank you!", nix: "Good evening. You're on the camera a lot today. Lovely coat." },
      { any: "Sorry about the mood. Someone's been pulling couplings and I take that very personally. Politely." },
    ],
    opts: [
      { id: 'grid', label: 'What happens if the council aims the grid?', chapter: 0, reply: ["Six hundred satellites turn around. Very slowly. Everyone sees them turn.", "I would personally prefer they didn't. But I'm not on the council. Thank you for asking!"] },
      { id: 'log', label: "Who's been sabotaging consoles?", reply: ["The camera wall has the log. Help yourself! Just don't believe everything on it. Cameras get things wrong."] },
      { id: 'frame', label: "About that last entry in your log. I saw who really did it.", ability: 'manipulate', once: true, reply: ["Oh! Really? Oh no.", "Thank you for being so honest. I'll correct it right away. {framed}"], effect: { special: 'tank_frame' } },
    ],
  },
  // ------------------------------------------------------------- Archive
  {
    id: 'dust', name: 'Dust', role: 'The station librarian. Terrified of vacuum cleaners.', room: 'archive', home: [T(50), T(38)], wander: 10, pitch: 0.75,
    say: [
      { any: "Shh. Sorry. Nobody comes in here. Did you bring a vacuum? Please tell me you didn't bring a vacuum." },
      { any: "The relay schematics are in the terminal. Since launch. Nobody ever asked." },
    ],
    opts: [
      { id: 'archive', label: 'What does the archive hold?', reply: ["Every treaty, every incident, every ship log since the Elysium launched.", "Mostly things people asked me to forget. I don't forget. I just settle."] },
    ],
  },
  // ------------------------------------------------------------- Corridors
  {
    id: 'mop', name: 'Mop', role: "Cleans the station and witnesses everyone's secret activities.", room: 'corridor_a', home: [T(10), T(14)], wander: 0, pitch: 0.9, speed: 26,
    route: [[T(4), T(14)], [T(10), T(14)], [T(10), T(8)], [T(10), T(14)], [T(32), T(14)], [T(32), T(19)], [T(32), T(14)], [T(52) + 8, T(14)], [T(52) + 8, T(29) + 8], [T(32), T(29) + 8], [T(32), T(36)], [T(32), T(29) + 8], [T(10), T(29) + 8], [T(10), T(14)]],
    say: [
      { any: "(Mop keeps mopping. The badge says SECURITY. The squeaks say: I saw things.)" },
      { any: "(Mop pauses. Mop has been having a very busy day.)" },
    ],
    opts: [
      { id: 'witness', label: 'See anything strange today?', reply: ["(Squeak. Squeak-squeak.)", "{witness}"], effect: { special: 'mop_witness' } },
    ],
  },
  {
    id: 'e404', name: '404', role: 'Gives directions to rooms that no longer exist.', room: 'corridor_b', home: [T(40), T(29) + 8], wander: 0, pitch: 1.9, speed: 18,
    route: [[T(36), T(29) + 8], [T(58), T(29) + 8]],
    say: [
      { any: "HELLO. DESTINATION? (The screen reads: ROOM NOT FOUND.)" },
      { any: "RELAY STATUS: [ERROR]. MY STATUS: [ERROR]. WE ARE THE SAME NOW." },
    ],
    opts: [
      { id: 'dir', label: 'Where is the council chamber?', reply: ["COUNCIL CHAMBER: TAKE THE SECOND LEFT PAST THE GARDEN. (There is no garden.)", "THE GARDEN WAS REMOVED IN YEAR TWO. I STILL WATER IT."] },
      { id: 'hack', label: '(Open its maintenance panel.)', ability: 'hack', once: true, reply: ["CACHE DUMP...", "Old floor plans. The archive used to be a second security room. Its door still answers to the security console's old code."], effect: { intel: 'archive_code', control: 2 } },
    ],
  },
  {
    id: 'whale', name: 'Whale', role: 'Delivers packages between spacecraft.', room: 'corridor_a', home: [T(40), T(13)], wander: 0, pitch: 0.5, speed: 16,
    route: [[T(36), T(13) + 4], [T(58), T(13) + 4]],
    say: [
      { any: "(The whale hums a note too low to hear. The mailbox on its back rattles.)" },
      { any: "(The whale's mailbox is full. Nobody can send anything.)" },
    ],
    opts: [
      { id: 'mail', label: '(Check the mailbox.)', once: true, reply: ["A postcard from Titan: \"Wish you were here. Mostly because we'd like a vote.\""] },
    ],
  },
];

export const NPC: Record<NpcId, NpcDef> = Object.fromEntries(NPCS.map((n) => [n.id, n])) as Record<NpcId, NpcDef>;

// ---------------------------------------------------------------------------
// Deterministic NPC movement: the same on every screen, no network traffic.
// ---------------------------------------------------------------------------

const routeCache = new Map<NpcId, { pts: [number, number][]; cum: number[]; total: number }>();

/** Position of an NPC at host time t (seconds). Returns [x, y, facing(-1|1), moving]. */
export function npcPos(n: NpcDef, t: number): [number, number, number, boolean] {
  if (n.route) {
    let r = routeCache.get(n.id);
    if (!r) {
      const pts = n.route, cum = [0];
      for (let i = 1; i <= pts.length; i++) {
        const a = pts[i - 1], b = pts[i % pts.length];
        cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
      }
      r = { pts, cum, total: cum[cum.length - 1] };
      routeCache.set(n.id, r);
    }
    // Pause briefly at each waypoint by treating time as cyclic distance.
    const d = ((t * (n.speed ?? 20)) % r.total + r.total) % r.total;
    let i = 0;
    while (i < r.cum.length - 1 && r.cum[i + 1] < d) i++;
    const a = r.pts[i], b = r.pts[(i + 1) % r.pts.length];
    const seg = r.cum[i + 1] - r.cum[i] || 1;
    const k = (d - r.cum[i]) / seg;
    return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, b[0] >= a[0] ? 1 : -1, true];
  }
  if (!n.wander) return [n.home[0], n.home[1], 1, false];
  // Wander: walk to a point, idle, walk to another. Segments of 6s, seeded by id.
  const seed = [...n.id].reduce((a, c) => a * 31 + c.charCodeAt(0), 7);
  const seg = Math.floor(t / 6), k = (t / 6) - seg;
  const pt = (s: number): [number, number] => {
    const h = Math.sin(seed * 12.9898 + s * 78.233) * 43758.5453;
    const a = (h - Math.floor(h)) * Math.PI * 2;
    const rr = ((Math.sin(seed + s * 3.1) * 0.5 + 0.5) * 0.7 + 0.3) * n.wander;
    return [n.home[0] + Math.cos(a) * rr, n.home[1] + Math.sin(a) * rr * 0.6];
  };
  const a = pt(seg), b = pt(seg + 1);
  const walk = Math.min(1, Math.max(0, (k - 0.55) / 0.45)); // idle first 55% of the segment
  const e = walk * walk * (3 - 2 * walk);
  return [a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e, b[0] >= a[0] ? 1 : -1, walk > 0 && walk < 1];
}
