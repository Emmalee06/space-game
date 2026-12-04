import type { AbilityId, CharId, Scenario } from './characters';
import type { World } from './scenario';
import type { RoomId } from '../world/map';

/**
 * The official NPCs, plus a few terminals that work the same way.
 *
 * Dialogue is data:
 *  - `say[chapter]` is the opener. Keys are a character id or 'any'.
 *  - `opts` are what you can do. Options gated by `chars` or `ability` only
 *    appear for those characters, so the same NPC plays differently for each.
 *    Every option goes to the host, which applies `effect` and returns `reply`.
 *  - Consequences are not shown before you choose. Some only arrive a chapter later.
 *
 * Writing rule: short, specific, ordinary. Nobody explains the theme.
 */

export type NpcId =
  | 'box' | 'miso' | 'gum' | 'grub' | 'pebble' | 'spoon' | 'moth' | 'tank' | 'mochi'
  | 'dust' | 'bean' | 'sock' | 'fin' | 'egg' | 'bread' | 'tub' | 'bell' | 'grandma'
  | 'zip' | 'pot' | 'mop' | 'bub' | 'duo' | 'e404' | 'whale'
  // terminals (drawn as objects, talked to like NPCs)
  | 'lab' | 'relaycore';

/** Secret actions against another player. Limited per chapter; can leave evidence. */
export type SchemeId = 'leak' | 'jam' | 'mail' | 'rumor' | 'loophole' | 'steal' | 'interfere' | 'sabotage' | 'frame';

export type Special =
  | 'box_agenda' | 'box_who' | 'box_parcel' | 'miso_parcel' | 'archive_open' | 'box_away'
  | 'mochi_listen' | 'mochi_bury' | 'pebble_bury' | 'tank_frame' | 'tank_patrol' | 'tank_report'
  | 'zip_jacket' | 'zip_forge' | 'zip_who' | 'gum_fund' | 'grub_backing' | 'tub_card' | 'tub_scrub'
  | 'whale_gift' | 'moth_hint' | 'mop_forget' | 'project_start' | 'project_restore' | 'keycard' | 'lore';

export interface Effect {
  support?: number;
  influence?: number;
  tension?: number;
  /** Intel id, or one per chapter. */
  intel?: string | (string | null)[];
  flag?: string;
  cost?: number;
  special?: Special;
  scheme?: SchemeId;
  /** Change in how this NPC feels about you. 2+ counts as won over. */
  rap?: number;
  axis?: Partial<World>;
  /** Which scenario the action belongs to: scales rewards and costs by character. */
  scen?: Scenario;
}

export interface NpcOpt {
  id: string;
  label: string;
  ability?: AbilityId;
  chars?: CharId[];
  ch?: number[];
  once?: boolean;
  ifFlag?: string;
  ifNotFlag?: string;
  /** Needs this player to carry a personal flag (e.g. a parcel). */
  ifMine?: string;
  /** Needs this much rapport. */
  minRap?: number;
  /** Pick another player as the target. */
  target?: boolean;
  reply: string[];
  effect?: Effect;
}

export type Say = Partial<Record<CharId | 'any', string>>;

export interface NpcDef {
  id: NpcId;
  name: string;
  role: string;
  room: RoomId;
  home: [number, number];
  wander: number;
  route?: [number, number][];
  speed?: number;
  pitch: number;
  say: [Say, Say, Say];
  opts: NpcOpt[];
  /** Terminal: lives on this object, isn't drawn as a creature. */
  terminal?: string;
  /** Can't be asked about what they've seen. */
  noAsk?: boolean;
}

const T = (n: number) => n * 16;

export const NPCS: NpcDef[] = [
  // ------------------------------------------------------------- the archive door
  {
    id: 'box', name: 'Box', role: 'Confidential information dealer.', room: 'corridor_b', home: [T(53), T(29) + 12], wander: 0, pitch: 0.85,
    say: [
      { any: "Can't let you in. Sorry.", vera: "Can't let you in. Sorry. Please don't.", nix: "Can't let you in. You know why." },
      { any: 'Depends who\'s asking.', nix: "Depends who's asking. Oh. You." },
      { any: 'Twenty years in a box. You learn what people will pay for.' },
    ],
    opts: [
      { id: 'shove', label: 'Move Box out of the way.', chars: ['vera'], reply: ['Hey. HEY.', '...Fine. Five minutes. I didn\'t see you.'], effect: { special: 'archive_open', rap: -2, support: -1 } },
      { id: 'demand', label: 'Demand access.', chars: ['vera'], ability: 'intimidate', reply: ["You want what's in there? Bread has a copy. Go shout at Bread."], effect: { intel: ['clause', 'cut', 'original'], rap: -1 } },
      { id: 'vent', label: 'Find another entrance.', chars: ['mimi'], reply: ["There's a vent. You won't fit.", '(Your robotic hands fit fine. Something clicks on the other side.)'], effect: { special: 'archive_open' } },
      { id: 'unlock', label: 'Unlock the nearby terminal.', chars: ['mimi'], ability: 'hack', reply: ["Huh. It's never done that for me.", 'Box shuffles aside, impressed and slightly worried.'], effect: { special: 'archive_open', rap: 1, intel: [null, 'cut', null] } },
      { id: 'why', label: 'Ask Box why the room is restricted.', chars: ['juno'], reply: ["Because what's in there is the only thing everybody signed.", "Nobody wants it read out. I'm paid to stand here. Badly."], effect: { intel: ['clause', 'reserves', 'original'], rap: 1 } },
      { id: 'help', label: 'Offer to help Box with something.', chars: ['juno'], ability: 'befriend', once: true, reply: ["...There's a parcel. For Miso. I can't leave the door.", '(Box hands you a soft parcel. It smells of soup.)'], effect: { special: 'box_parcel', rap: 1 } },
      { id: 'auth', label: 'Pretend to have authorization.', chars: ['nix'], reply: ['Right. Of course. Go on, then.'], effect: { special: 'archive_open', rap: -1, flag: 'box_fooled' } },
      { id: 'looking', label: 'Tell Box that someone is looking for him.', chars: ['nix'], ability: 'manipulate', reply: ['Who? Who is it?', "...I'll be right back. Don't touch anything."], effect: { special: 'box_away' } },
      { id: 'trade', label: 'Trade Box a secret of your own.', chars: ['nix'], once: true, reply: ["Ooh. That's a good one. That's going in the box.", '(Box pays well for things nobody else knows.)'], effect: { influence: 5, rap: 1, scen: 'scandal' } },
      { id: 'buy', label: 'Buy a secret. (8)', reply: ['Here. Read it, then eat it. Figuratively.', '{agenda}'], effect: { cost: 8, special: 'box_agenda', scen: 'scandal' } },
      { id: 'who', label: "Who's been working against me? (6)", reply: ['{who}'], effect: { cost: 6, special: 'box_who', scen: 'scandal' } },
      { id: 'leak', label: "Leak someone's secret to the crew. (10)", target: true, reply: ["It'll be round the ship in ten minutes. Nothing to do with me."], effect: { cost: 10, scheme: 'leak', scen: 'scandal' } },
    ],
  },
  // ------------------------------------------------------------- comms
  {
    id: 'mochi', name: 'Mochi', role: 'Receives private transmissions by accident.', room: 'comms', home: [T(8), T(6)], wander: 14, pitch: 1.5,
    say: [
      { any: 'Oh! Hi. Sorry, the dish does this. It keeps picking up a ship.', vera: "Please don't shout. The dish is sensitive. So am I.", nix: 'Your masks keep looking at my dish.' },
      { any: "It's quiet since the pump stopped. Everyone's whispering about water." },
      { any: 'I picked up twenty years of messages from Luma. None of them were for me.' },
    ],
    opts: [
      { id: 'hear0', label: 'What are you hearing?', ch: [0], reply: ["A ship. Small. It keeps saying 'two days out' to someone called Gum."], effect: { intel: 'crew' } },
      { id: 'hear1', label: 'What are you hearing?', ch: [1], reply: ["Someone on this ship called the pump crew last night and told them to go home.", "I don't know who. They had a very ordinary voice."], effect: { intel: 'cut' } },
      { id: 'hear2', label: 'What are you hearing?', ch: [2], reply: ['Letters. Birthday letters, mostly. They never arrive.'], effect: { intel: 'letters' } },
      { id: 'patch', label: 'Let me patch into your dish.', ability: 'hack', once: true, reply: ["Okay but gently. It's attached to my head.", '(You pull a clean feed out of the noise. It is worth something.)'], effect: { influence: 4, scen: 'technology', intel: ['crew', 'gum_books', 'routes'] } },
      { id: 'hurt', label: 'Does the dish hurt?', chars: ['juno'], once: true, reply: ["A bit. Nobody's asked before."], effect: { rap: 2, support: 1 } },
      { id: 'squeeze', label: "Tell me who's talking to Gum.", ability: 'intimidate', once: true, reply: ['...Everybody. Everybody talks to Gum.'], effect: { intel: [null, 'gum_books', 'gum_books'], rap: -1 } },
      { id: 'listen', label: 'Listen in on someone. (5)', target: true, reply: ['{listen}'], effect: { cost: 5, special: 'mochi_listen', scen: 'scandal' } },
      { id: 'bury', label: 'Make sure nobody else hears this.', ability: 'manipulate', once: true, reply: ["Oh. Okay. I'll just... forget it. I'm good at that."], effect: { special: 'mochi_bury' } },
    ],
  },
  {
    id: 'miso', name: 'Miso', role: 'Interplanetary courier.', room: 'comms', home: [T(15), T(8)], wander: 22, pitch: 1.2,
    say: [
      { any: 'I had your letter. Hang on.', vera: "I had your letter. It's a bit singed. Sorry." },
      { any: "Forty letters today. They all say 'water'." },
      { any: "I can't get through to Luma. I keep trying." },
    ],
    opts: [
      { id: 'parcel', label: 'Give Miso the parcel from Box.', ifMine: 'parcel', reply: ['From Box? Oh, that\'s soup. He always sends soup.', "Tell him I'll bring the bowl back. Here, I owe you."], effect: { special: 'miso_parcel', rap: 1, influence: 4, flag: 'miso_helped' } },
      { id: 'hand', label: 'Need a hand with those?', chars: ['juno'], once: true, reply: ['Would you? The umbrella takes one, the lantern takes the other.'], effect: { rap: 2, support: 1, flag: 'miso_helped' } },
      { id: 'routes1', label: 'Which routes are still open?', ch: [1], reply: ['The long ones. Everything goes round three restricted zones now.'], effect: { intel: 'convoys' } },
      { id: 'routes2', label: 'Which routes are still open?', ch: [2], reply: ["Ones that don't go to Luma."], effect: { intel: 'letters' } },
      { id: 'escort', label: "I'll make sure your route stays open.", chars: ['vera'], once: true, reply: ['You would? Nobody escorts letters.'], effect: { rap: 1, support: 1, axis: { military: 1 } } },
      { id: 'lose', label: "Give Miso the wrong address for someone's shipments. (6)", target: true, reply: ["Oh, that's a different address? I'll fix it. Probably."], effect: { cost: 6, scheme: 'mail', scen: 'scandal' } },
    ],
  },
  {
    id: 'relaycore', name: 'Pump relay', role: 'Every message and every water order passes through here.', room: 'comms', home: [T(5), T(8)], wander: 0, pitch: 0.7, terminal: 'relaycore', noAsk: true,
    say: [{ any: 'RELAY: ONLINE. TRAFFIC: HIGH.' }, { any: 'RELAY: PUMP CHANNEL. STATUS: {pump}' }, { any: 'RELAY: ONLINE. ROUTES RESTRICTED: 11.' }],
    opts: [
      { id: 'log', label: 'Read the traffic log.', ability: 'hack', once: true, reply: ['(Most of it is people ordering water. Some of it is people ordering other people.)'], effect: { intel: ['crew', 'cut', 'routes'], influence: 3, scen: 'technology' } },
      { id: 'jam', label: "Jam someone's channel. (6)", target: true, reply: ['(Their channel fills with static. They won\'t hear anything useful for a while.)'], effect: { cost: 6, scheme: 'jam', scen: 'technology' } },
    ],
  },
  // ------------------------------------------------------------- bridge
  {
    id: 'fin', name: 'Fin', role: 'Spaceship pilot. Afraid of heights.', room: 'bridge', home: [T(27), T(7)], wander: 12, pitch: 1.3,
    say: [
      { any: "Don't look out the window. You can. I just don't." },
      { any: 'I fly the water convoys. The long way. Always the long way.' },
      { any: 'Half the routes are closed. The other half have a fee.' },
    ],
    opts: [
      { id: 'routes1', label: 'Why the long way?', ch: [1], reply: ["Restricted zones. Nobody remembers who drew them. Everyone's afraid to rub them out."], effect: { intel: 'convoys' } },
      { id: 'routes2', label: 'Who closed the routes?', ch: [2], reply: ["Everybody. A little bit each. That's how it works."], effect: { intel: 'routes' } },
      { id: 'flyby', label: 'Fly me past Luma.', chars: ['vera'], once: true, reply: ['Past it? Not near it. Fine. Eyes closed.', '(You get a good look at who is landing where.)'], effect: { influence: 6, scen: 'military' } },
      { id: 'sit', label: 'Want me to sit with you?', ability: 'befriend', once: true, reply: ['...Yes. Thanks. Talk about something flat.'], effect: { rap: 2, support: 1 } },
    ],
  },
  {
    id: 'grub', name: 'Grub', role: 'Military commander. Operates a large suit.', room: 'bridge', home: [T(37), T(5)], wander: 10, pitch: 2.1,
    say: [
      { any: '(A tiny voice from inside the suit.) The guns point outward. Mostly.' },
      { any: 'We need escorts. Then escorts for the escorts.' },
      { any: "I've commanded for twenty years. The suit has commanded for twenty-two." },
    ],
    opts: [
      { id: 'back', label: 'I need your troops behind me.', chars: ['vera'], once: true, reply: ['Finally. Someone who stands up straight.'], effect: { special: 'grub_backing', rap: 1, axis: { military: 1 }, tension: 3, scen: 'military' } },
      { id: 'stand', label: 'What would it take for you to stand down?', ability: 'negotiate', once: true, reply: ['Somebody else standing down first.', "...Fine. A little. Don't tell the suit."], effect: { tension: -6, rap: 1, scen: 'peace' } },
      { id: 'suit', label: 'I could upgrade that suit.', chars: ['mimi'], once: true, reply: ['Could you? It squeaks on the left.', '(It squeaks a little less. Grub is very grateful.)'], effect: { influence: 5, rap: 2, scen: 'technology' } },
      { id: 'whisper', label: 'Tell Grub that someone is after his job.', target: true, ability: 'manipulate', reply: ['They WHAT? (The suit turns slowly toward the door.)'], effect: { scheme: 'rumor', scen: 'scandal' } },
    ],
  },
  // ------------------------------------------------------------- observation
  {
    id: 'grandma', name: 'Grandma Moon', role: 'Experienced traveller. Very large backpack.', room: 'observation', home: [T(49), T(5)], wander: 10, pitch: 0.9,
    say: [
      { any: 'Sit, sit. My back is older than your government.', juno: "Oh, you've got the friendly face. They always send the friendly face first." },
      { any: "Ten years. I've seen worse decades." },
      { any: "Twenty years. I've seen worse. Not many." },
    ],
    opts: [
      { id: 'last', label: 'Has this happened before?', ch: [0], reply: ['Twice. Once it ended in a treaty. Once it ended in a lot of small pieces.', 'The treaty one was more boring. I recommend boring.'], effect: { influence: 2 } },
      { id: 'last1', label: 'What happens when the water runs short?', ch: [1], reply: ['People share for a week. Then they count.'], effect: { influence: 2 } },
      { id: 'last2', label: 'What happens next?', ch: [2], reply: ['Same as always. Someone writes it down, and someone else forgets to read it.'], effect: { influence: 2 } },
      { id: 'carry', label: 'Can I carry your backpack?', ability: 'befriend', once: true, reply: ['Ha! Try.', '(You manage about four steps. She is delighted.)'], effect: { rap: 2, support: 2 } },
    ],
  },
  {
    id: 'moth', name: 'Moth', role: 'Mysterious traveller.', room: 'observation', home: [T(56), T(6)], wander: 0, pitch: 0.7, speed: 14,
    route: [[T(47), T(5)], [T(52), T(4) + 8], [T(55), T(6)], [T(60), T(5)], [T(57), T(7)], [T(51), T(7)]],
    say: [
      { any: '...the light over there is nicer.' },
      { any: 'I passed through Luma. The lamps were different.' },
      { any: 'There is a lamp at the end of every route. Some are off.' },
    ],
    opts: [
      { id: 'seen', label: 'Have you seen anything strange?', reply: ['{moth}'], effect: { special: 'moth_hint' } },
    ],
  },
  // ------------------------------------------------------------- engineering
  {
    id: 'spoon', name: 'Spoon', role: 'Aspiring chef.', room: 'engineering', home: [T(14), T(23)], wander: 16, pitch: 1.6,
    say: [
      { any: 'Could you taste this for me?' },
      { any: "Could you taste this? It's water soup. Water's expensive." },
      { any: "Could you taste this? Twenty years. I've nearly got it." },
    ],
    opts: [
      { id: 'taste', label: 'Taste it.', once: true, reply: ['Well?', "(It's warm. That's the best thing about it.)"], effect: { rap: 1, support: 1 } },
    ],
  },
  {
    id: 'egg', name: 'Egg', role: 'Unknown species.', room: 'engineering', home: [T(7), T(22)], wander: 10, pitch: 1.1,
    say: [
      { any: '(Egg wobbles. It might be listening.)' },
      { any: '(Egg wobbles harder. Something taps from inside.)' },
      { any: 'Hello. I\'m new.' },
    ],
    opts: [
      { id: 'warm', label: 'Move Egg closer to the reactor.', ch: [0, 1], once: true, reply: ['(Egg settles against the warm casing and stops wobbling.)'], effect: { flag: 'egg_warm', rap: 2, support: 1 } },
      { id: 'what', label: 'What are you?', ch: [2], reply: ['I think it depends on what you did. Everyone keeps saying that.'] },
    ],
  },
  // ------------------------------------------------------------- council
  {
    id: 'bread', name: 'Bread', role: 'Treaty lawyer. Carries a briefcase.', room: 'council', home: [T(40), T(19)], wander: 10, pitch: 0.95,
    say: [
      { any: "Technically, that's allowed. Unfortunately." },
      { any: "I've read every water contract on the station. I'd like a holiday." },
      { any: "I have the original agreement. Nobody's asked to see it." },
    ],
    opts: [
      { id: 'legal', label: 'Is there a legal way to build on Luma?', chars: ['juno'], ch: [0], reply: ['Article 4. You may build on a protected moon "to protect it".', "It doesn't say from what. I've always found that interesting."], effect: { intel: 'clause', rap: 1 } },
      { id: 'say', label: 'What does the agreement actually say? (4)', ch: [0], reply: ['Article 4. You may build there "to protect it". From whom is left as an exercise.'], effect: { cost: 4, intel: 'clause' } },
      { id: 'read', label: 'Can I read the original? (6)', ch: [2], reply: ['Article 1. "No party shall control access to Luma."', 'Everyone signed it. I watched them.'], effect: { cost: 6, intel: 'original', scen: 'peace' } },
      { id: 'quick', label: 'Read me the important part. Quickly.', ability: 'intimidate', once: true, reply: ['There is no quickly in law. ...Fine.'], effect: { intel: ['clause', 'convoys', 'original'], rap: -1 } },
      { id: 'files', label: 'Can I search your files?', ability: 'hack', once: true, reply: ["Please don't. Oh. You already have."], effect: { intel: ['clause', 'gum_books', 'original'], influence: 3, scen: 'technology' } },
      { id: 'loophole', label: 'Find me a loophole in whatever the council decides. (8)', reply: ["I'll draft something. You'll benefit whichever way it goes. Don't read it closely."], effect: { cost: 8, scheme: 'loophole', scen: 'scandal' } },
    ],
  },
  {
    id: 'sock', name: 'Sock', role: 'Politician. Operates a mechanical body.', room: 'council', home: [T(24), T(19)], wander: 12, pitch: 1.0,
    say: [
      { any: 'I represent the people. Which people? Most of them.' },
      { any: "Water is the issue. I've always said water." },
      { any: "Twenty years in office. Nobody remembers who's inside." },
    ],
    opts: [
      { id: 'rumor', label: 'Start a rumour about someone. (6)', target: true, reply: ["I don't start rumours. I let them out."], effect: { cost: 6, scheme: 'rumor', scen: 'scandal' } },
      { id: 'endorse', label: 'Would you back me at council?', ability: 'negotiate', once: true, reply: ['Publicly? Mm. Privately, yes. Publicly, also yes, probably.'], effect: { support: 2, rap: 1, scen: 'peace' } },
      { id: 'inside', label: "I know who's inside. Shall we keep it that way?", chars: ['nix'], once: true, reply: ['(The mechanical body goes very still.)', "...What would keeping it that way cost?"], effect: { influence: 6, rap: -1, scen: 'scandal' } },
      { id: 'who', label: "Who's actually controlling you?", chars: ['vera'], once: true, reply: ['...Next question.'], effect: { rap: -1, influence: 2 } },
    ],
  },
  {
    id: 'bub', name: 'Bub', role: 'Nervous ambassador.', room: 'council', home: [T(32), T(20)], wander: 8, pitch: 1.4,
    say: [
      { any: 'Sorry. Hi. Sorry. The colonies sent me.' },
      { any: "The colonies are... thirsty. Sorry. That's the word." },
      { any: 'They want a seat at the table. Sorry. They asked me to ask.' },
    ],
    opts: [
      { id: 'want', label: 'What do the colonies want?', ch: [0], reply: ["Water. They've been rationing for a year. Sorry. That's very direct."], effect: { intel: 'rationing' } },
      { id: 'heard', label: "Tell them they'll be heard.", ability: 'negotiate', once: true, reply: ["Really? Oh. I'll tell them. They won't believe me. I'll tell them anyway."], effect: { support: 2, tension: -3, rap: 2, scen: 'civilian' } },
      { id: 'stop', label: 'Tell them to stop asking.', ability: 'intimidate', once: true, reply: ['...Okay. Sorry. Okay.'], effect: { tension: 4, support: -1, rap: -2 } },
    ],
  },
  {
    id: 'bell', name: 'Bell', role: 'Emergency announcer.', room: 'council', home: [T(36), T(25) + 8], wander: 0, pitch: 0.6, noAsk: true,
    say: [{ any: '(Bell is very still. It is saving itself.)' }, { any: '(Bell hums faintly.)' }, { any: '(Bell has a small dent from twenty years of emergencies.)' }],
    opts: [],
  },
  // ------------------------------------------------------------- research
  {
    id: 'pebble', name: 'Pebble', role: 'Geologist. A rock with two tiny feet.', room: 'research', home: [T(58), T(24)], wander: 8, pitch: 0.8,
    say: [
      { any: "It's ice. A lot of ice. Please stop touching the samples." },
      { any: 'Ten years of drilling. The moon has a cough.' },
      { any: "Luma's lighter than it used to be. I measured." },
    ],
    opts: [
      { id: 'survey', label: 'What did the survey find?', ch: [0], reply: ['Enough ice for every colony for about a century.', "If nobody wastes it. People always waste it."], effect: { intel: 'survey' } },
      { id: 'last', label: 'How long will the water last?', ch: [1], reply: ["Sixty years at today's use. Twenty if somebody sells it off-system."], effect: { intel: 'reserves' } },
      { id: 'data', label: 'Can I see your data?', chars: ['mimi'], once: true, reply: ['Carefully. It\'s my life\'s work. It\'s also on a napkin.'], effect: { influence: 4, rap: 1, scen: 'resource' } },
      { id: 'coords', label: 'Give me the drill coordinates.', ability: 'intimidate', once: true, reply: ['...Here. Take them. Leave the samples.'], effect: { influence: 6, rap: -2, axis: { divided: 1 }, scen: 'resource' } },
      { id: 'tired', label: 'You look tired. Do rocks get tired?', ability: 'befriend', once: true, reply: ["We erode. It's the same thing."], effect: { rap: 2, support: 1 } },
      { id: 'fudge', label: 'Let me "double-check" your numbers.', ability: 'manipulate', once: true, reply: ['Oh. Did I get it wrong? I\'ll stop telling people until you\'re sure.'], effect: { special: 'pebble_bury' } },
    ],
  },
  {
    id: 'pot', name: 'Pot', role: 'Scientist. A walking flowerpot.', room: 'research', home: [T(52), T(23)], wander: 14, pitch: 1.2,
    say: [
      { any: 'Habitable, habitable, not habitable... Oh. Hello.' },
      { any: "My plant has two leaves. I've written eleven papers about it." },
      { any: 'The tree is for the settlements. It just needs somewhere to go.' },
    ],
    opts: [
      { id: 'joint', label: 'Want to work on something together?', chars: ['mimi'], once: true, reply: ['Yes. Yes! Hold this. Not like that.', '(You come away with half a discovery and a stained sleeve.)'], effect: { influence: 5, rap: 2, scen: 'technology' } },
      { id: 'grow', label: 'Could your plant grow on Luma?', ch: [1, 2], ability: 'befriend', once: true, reply: ['If someone lets it.'], effect: { support: 2, rap: 1, flag: 'pot_luma', axis: { shared: 1 } } },
      { id: 'cut', label: 'Take a cutting for the settlements.', ch: [2], once: true, reply: ['Carefully. It remembers.'], effect: { support: 2, axis: { shared: 1 } } },
    ],
  },
  {
    id: 'gum', name: 'Gum', role: 'Businessman. A pink blob in a tie.', room: 'research', home: [T(47), T(23)], wander: 10, pitch: 0.9,
    say: [
      { any: 'Pleasure. Always a pleasure.' },
      { any: "Water's a business now. Everything is, eventually." },
      { any: "I own a route. Or part of a route. It's complicated, on purpose." },
    ],
    opts: [
      { id: 'fund', label: "Take Gum's funding.", once: true, reply: ["Wonderful. Twelve now. And you'll speak up for business at the council, won't you.", "I'm sure you will."], effect: { special: 'gum_fund', axis: { corporate: 1 } } },
      { id: 'pitch', label: 'Pitch Gum your invention.', chars: ['mimi'], once: true, reply: ['Mm. Mm-hm. Yes. I can sell that.'], effect: { influence: 5, axis: { corporate: 1 }, scen: 'technology' } },
      { id: 'colonies', label: 'Get Gum to fund the colonies too.', ability: 'negotiate', once: true, reply: ['Charity is just business with a longer wait.', '...Fine. A little.'], effect: { support: 2, tension: -4, rap: 1, scen: 'peace' } },
      { id: 'off', label: 'Stay off Luma.', chars: ['vera'], once: true, reply: ["Noted. Not agreed. Noted."], effect: { support: 1, rap: -2, tension: 2 } },
      { id: 'sell', label: 'Sell Gum a rumour about the others.', chars: ['nix'], once: true, reply: ['Oh, delicious. Here, for your trouble.'], effect: { influence: 6, scen: 'scandal' } },
    ],
  },
  {
    id: 'lab', name: 'Research terminal', role: 'Projects, data, and other people\'s work.', room: 'research', home: [T(53), T(19) + 4], wander: 0, pitch: 1, terminal: 'lab', noAsk: true,
    say: [{ any: 'LAB TERMINAL. PROJECTS RUNNING: {projects}' }, { any: 'LAB TERMINAL. PROJECTS RUNNING: {projects}' }, { any: 'LAB TERMINAL. PROJECTS RUNNING: {projects}' }],
    opts: [
      { id: 'start', label: 'Start a research project. (4)', reply: ['{project}'], effect: { cost: 4, special: 'project_start' } },
      { id: 'restore', label: 'Restore a failed project.', ability: 'repair', reply: ['{restore}'], effect: { special: 'project_restore' } },
      { id: 'interfere', label: "Interfere with someone's project. (5)", target: true, reply: ['(A few numbers change. Nothing anyone would notice straight away.)'], effect: { cost: 5, scheme: 'interfere', scen: 'technology' } },
      { id: 'steal', label: "Copy someone's research. (6)", target: true, reply: ['(Copying… done. It is now also yours.)'], effect: { cost: 6, scheme: 'steal', scen: 'technology' } },
    ],
  },
  // ------------------------------------------------------------- quarters
  {
    id: 'tub', name: 'Tub', role: 'Mobile merchant. A crab in a bathtub on wheels.', room: 'quarters', home: [T(6), T(36)], wander: 18, pitch: 1.0,
    say: [
      { any: "Everything's for sale. Not the tub." },
      { any: "Water's gone up. So has everything else." },
      { any: 'Same tub. New wheels.' },
    ],
    opts: [
      { id: 'card', label: 'Buy a keycard. (6)', reply: ['Opens most doors. Not mine.'], effect: { cost: 6, special: 'tub_card' } },
      { id: 'friend', label: 'Discount for a friend?', ability: 'negotiate', once: true, reply: ["...Two. Don't tell anyone. Here's a card."], effect: { cost: 2, special: 'tub_card', rap: 1 } },
      { id: 'scrub', label: 'Something to make a record disappear? (8)', reply: ['(Tub hands you a small, damp cloth.)', 'It works on cameras. And on memories, if you rub hard enough.'], effect: { cost: 8, special: 'tub_scrub' } },
    ],
  },
  {
    id: 'bean', name: 'Bean', role: 'Self-proclaimed warrior. Carries an enormous sword.', room: 'quarters', home: [T(15), T(39)], wander: 8, pitch: 1.7,
    say: [
      { any: "I am a legendary warrior. Ask anyone. Don't ask anyone." },
      { any: 'Still undefeated. Still unchallenged.' },
      { any: 'I guard this room now. Officially. Mostly.' },
    ],
    opts: [
      { id: 'train', label: 'Hold it like this, not like that.', chars: ['vera'], once: true, reply: ['Oh. OH. That is much less heavy.'], effect: { flag: 'bean_trained', rap: 2, support: 1 } },
      { id: 'brave', label: "That sword's bigger than you.", once: true, reply: ["That's why I have to be brave about it."], effect: { rap: 1 } },
    ],
  },
  // ------------------------------------------------------------- security
  {
    id: 'tank', name: 'Tank', role: 'Station security. A duck in a very large tank.', room: 'security', home: [T(30), T(38)], wander: 0, pitch: 1.3, speed: 15,
    route: [[T(24), T(38)], [T(34), T(38)], [T(34), T(39) + 8], [T(24), T(39) + 8]],
    say: [
      { any: "Would you mind stepping back? I'm terrible at reversing." },
      { any: "They gave me a new title. I'm still terrible at reversing." },
      { any: "Twenty years. I've got the hang of forward." },
    ],
    opts: [
      { id: 'why', label: 'Why did you park on Luma?', ch: [0], reply: ['Nobody told me not to.', 'And then nobody told me to leave, so I guarded it. From everyone.'], effect: { intel: 'tank_parked', rap: 1 } },
      { id: 'patrol', label: 'Put a patrol on my sectors.', chars: ['vera'], reply: ["Right away. Well. Slowly, but right away."], effect: { special: 'tank_patrol', rap: 1, axis: { military: 1 }, scen: 'military' } },
      { id: 'report', label: 'Report someone as suspicious.', target: true, reply: ['{report}'], effect: { special: 'tank_report' } },
      { id: 'move', label: 'Move your tank off Luma. Now.', ch: [0], ability: 'intimidate', once: true, reply: ['Yes. Sorry. Reversing. Please stand back.'], effect: { tension: -4, support: 1, flag: 'tank_moved' } },
      { id: 'kind', label: 'Do you like the job?', ability: 'befriend', once: true, reply: ['I like the hat.'], effect: { rap: 2, support: 1 } },
      { id: 'frame', label: 'Help Tank "correct" the camera log.', ability: 'manipulate', once: true, reply: ["Oh, there's a mistake? Show me. (He lets you type.)", '{framed}'], effect: { special: 'tank_frame', scheme: 'frame' } },
    ],
  },
  {
    id: 'zip', name: 'Zip', role: 'Courier with unusual access. A jacket with nothing inside.', room: 'security', home: [T(23), T(37)], wander: 10, pitch: 1.1,
    say: [
      { any: '(The jacket shrugs.) I can get you in places. Or out of them.' },
      { any: 'Busy decade. Lots of doors.' },
      { any: 'Doors everywhere now. Good for business.' },
    ],
    opts: [
      { id: 'jacket', label: 'Borrow the jacket. (5)', reply: ['Twenty seconds. Bring it back warm.', '(Nobody will recognise you for a little while.)'], effect: { cost: 5, special: 'zip_jacket', scen: 'scandal' } },
      { id: 'pass', label: 'Get me a forged pass. (6)', reply: ['One pass. Very official. Ish.'], effect: { cost: 6, special: 'zip_forge', scen: 'scandal' } },
      { id: 'pockets', label: 'Turn out your pockets.', ability: 'intimidate', once: true, reply: ["I don't have pockets. I have... inside.", '(A note falls out anyway.)'], effect: { intel: ['crew', 'convoys', 'routes'], rap: -1 } },
      { id: 'who', label: 'Who else have you helped today?', ability: 'befriend', reply: ['{zip}'], effect: { special: 'zip_who' } },
    ],
  },
  // ------------------------------------------------------------- archive
  {
    id: 'dust', name: 'Dust', role: 'Librarian. A pile of dust in big glasses.', room: 'archive', home: [T(50), T(38)], wander: 10, pitch: 0.75,
    say: [
      { any: "Please don't open the window." },
      { any: "Please don't open the window. Last time I lost a chapter." },
      { any: "The original agreement is on the top shelf. Please don't sneeze." },
    ],
    opts: [
      { id: 'luma', label: 'Anything about Luma in here?', ch: [0], reply: ['The protected-moon agreement. Article 4 is the interesting one.'], effect: { intel: 'clause' } },
      { id: 'logs', label: 'Any maintenance logs for the pump?', ch: [1], reply: ['One. The coupling was pulled by hand. Somebody signed it "maintenance".'], effect: { intel: 'cut' } },
      { id: 'orig', label: 'Can I read the original agreement?', ch: [2], reply: ['Article 1. "No party shall control access to Luma."', 'Twenty years on a shelf. It held up well. Better than me.'], effect: { intel: 'original' } },
    ],
  },
  {
    id: 'duo', name: 'Duo', role: 'Pretend government official. Two small creatures under one coat.', room: 'archive', home: [T(57), T(38)], wander: 8, pitch: 1.5,
    say: [
      { any: 'We are the Inspector. Both of us. One Inspector.' },
      { any: 'Inspection! Of... water. Yes.' },
      { any: 'Still inspecting. Promotions are slow.' },
    ],
    opts: [
      { id: 'id', label: 'Can I see some ID?', chars: ['vera'], once: true, reply: ['ID. Yes. (Two hands search one pocket.)', '...It\'s in our other coat.'], effect: { rap: -1, influence: 2 } },
      { id: 'fake', label: 'I know a fake when I see one.', chars: ['nix'], once: true, reply: ["...Shh. We won't tell if you won't.", '(They slip you an official-looking pass.)'], effect: { special: 'keycard', rap: 2 } },
      { id: 'stamp', label: 'Could you stamp this for me?', once: true, reply: ['(Two stamps, slightly apart.) Approved. Approved.'], effect: { support: 1, rap: 1 } },
    ],
  },
  // ------------------------------------------------------------- corridors
  {
    id: 'mop', name: 'Mop', role: 'Station cleaner. Wears a security badge.', room: 'corridor_a', home: [T(10), T(14)], wander: 0, pitch: 0.9, speed: 26,
    route: [[T(4), T(14)], [T(10), T(14)], [T(10), T(8)], [T(10), T(14)], [T(32), T(14)], [T(32), T(19)], [T(32), T(14)], [T(52) + 8, T(14)], [T(52) + 8, T(29) + 8], [T(32), T(29) + 8], [T(32), T(36)], [T(32), T(29) + 8], [T(10), T(29) + 8], [T(10), T(14)]],
    say: [
      { any: '(Mop keeps mopping. The badge says SECURITY. The squeaks say: I saw things.)' },
      { any: '(Mop has a new badge. It says SENIOR.)' },
      { any: '(Mop is the same mop. Mostly.)' },
    ],
    opts: [
      { id: 'thanks', label: 'Thanks for keeping things clean.', ability: 'befriend', once: true, reply: ['(Squeak. It sounds pleased.)'], effect: { rap: 2, support: 1 } },
      { id: 'spill', label: 'Knock over the bucket. Mop forgets everything.', ability: 'manipulate', once: true, reply: ['(Mop spends a long time on the puddle. Whatever it saw is now mostly floor.)'], effect: { special: 'mop_forget', rap: -1 } },
    ],
  },
  {
    id: 'e404', name: '404', role: 'Unreliable station guide.', room: 'corridor_b', home: [T(40), T(29) + 8], wander: 0, pitch: 1.9, speed: 18,
    route: [[T(36), T(29) + 8], [T(48), T(29) + 8]],
    say: [
      { any: 'HELLO. DESTINATION? (The screen reads: ROOM NOT FOUND.)' },
      { any: 'ERROR 404: WATER.' },
      { any: 'ERROR: TWENTY YEARS NOT FOUND.' },
    ],
    opts: [
      { id: 'dir', label: 'Where is the council chamber?', reply: ['COUNCIL CHAMBER: SECOND LEFT PAST THE GARDEN. (There is no garden.)'] },
      { id: 'fix', label: 'Let me fix you.', ability: 'repair', once: true, reply: ['SYSTEM RESTORED. HELLO. I HAVE MISSED SO MUCH.', '(It downloads you a summary. Most of it is useful.)'], effect: { influence: 4, rap: 2, intel: ['survey', 'cut', 'routes'], scen: 'technology' } },
    ],
  },
  {
    id: 'whale', name: 'Whale', role: 'Package delivery. A small whale carrying a mailbox.', room: 'corridor_a', home: [T(40), T(13)], wander: 0, pitch: 0.5, speed: 16,
    route: [[T(36), T(13) + 4], [T(60), T(13) + 4]],
    say: [
      { any: '(The whale hums a note too low to hear. The mailbox rattles.)' },
      { any: '(The mailbox is full of water bills.)' },
      { any: '(The whale is older. It still floats.)' },
    ],
    opts: [
      { id: 'gift', label: 'Send someone 5 Influence.', target: true, reply: ['(The mailbox snaps shut. Somewhere, someone gets a parcel.)'], effect: { special: 'whale_gift' } },
    ],
  },
];

export const NPC: Record<NpcId, NpcDef> = Object.fromEntries(NPCS.map((n) => [n.id, n])) as Record<NpcId, NpcDef>;
/** NPCs drawn as creatures (not terminals). */
export const CREATURES = NPCS.filter((n) => !n.terminal);
export const TERMINAL_FOR: Record<string, NpcDef> = Object.fromEntries(NPCS.filter((n) => n.terminal).map((n) => [n.terminal!, n]));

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
    const d = ((t * (n.speed ?? 20)) % r.total + r.total) % r.total;
    let i = 0;
    while (i < r.cum.length - 1 && r.cum[i + 1] < d) i++;
    const a = r.pts[i], b = r.pts[(i + 1) % r.pts.length];
    const seg = r.cum[i + 1] - r.cum[i] || 1;
    const k = (d - r.cum[i]) / seg;
    return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, b[0] >= a[0] ? 1 : -1, true];
  }
  if (!n.wander) return [n.home[0], n.home[1], 1, false];
  const seed = [...n.id].reduce((a, c) => a * 31 + c.charCodeAt(0), 7);
  const seg = Math.floor(t / 6), k = (t / 6) - seg;
  const pt = (s: number): [number, number] => {
    const h = Math.sin(seed * 12.9898 + s * 78.233) * 43758.5453;
    const a = (h - Math.floor(h)) * Math.PI * 2;
    const rr = ((Math.sin(seed + s * 3.1) * 0.5 + 0.5) * 0.7 + 0.3) * n.wander;
    return [n.home[0] + Math.cos(a) * rr, n.home[1] + Math.sin(a) * rr * 0.6];
  };
  const a = pt(seg), b = pt(seg + 1);
  const walk = Math.min(1, Math.max(0, (k - 0.55) / 0.45));
  const e = walk * walk * (3 - 2 * walk);
  return [a[0] + (b[0] - a[0]) * e, a[1] + (b[1] - a[1]) * e, b[0] >= a[0] ? 1 : -1, walk > 0 && walk < 1];
}
