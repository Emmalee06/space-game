import type { CharId, GameState, Player, RoomId, Speaker, Variant } from './types';

/**
 * The ship ELYSIUM: rooms, hotspots, NPCs, dialogue and interactions.
 *
 * Everything that changes the game (points, items, flags, world changes) is an
 * Interaction, applied by the host after checking its requirements, at most
 * once per player (or once per game for unique finds). Dialogue trees are
 * client-side presentation; an option that does something names the
 * interaction it triggers.
 *
 * The world exists in three variants: 'e1' (2240), 'A' (2250, aliens accepted)
 * and 'B' (2250, aliens rejected). NPCs return in later variants, changed.
 */

// ---------------------------------------------------------------------------
// Requirements
// ---------------------------------------------------------------------------

export interface Req {
  char?: CharId[];
  item?: string; noItem?: string;
  flag?: string; noFlag?: string;
  /** Any of these flags. */
  anyFlag?: string[];
  world?: string; noWorld?: string;
  done?: string; notDone?: string;
  /** A character who is actually in this session. */
  present?: CharId; absent?: CharId;
}

export function meets(s: GameState, p: Player, r?: Req): boolean {
  if (!r) return true;
  if (r.char && !r.char.includes(p.char)) return false;
  if (r.item && !p.items.includes(r.item)) return false;
  if (r.noItem && p.items.includes(r.noItem)) return false;
  if (r.flag && !p.flags.includes(r.flag)) return false;
  if (r.noFlag && p.flags.includes(r.noFlag)) return false;
  if (r.anyFlag && !r.anyFlag.some((f) => p.flags.includes(f))) return false;
  if (r.world && !s.world.includes(r.world)) return false;
  if (r.noWorld && s.world.includes(r.noWorld)) return false;
  if (r.done && !p.done.includes(r.done)) return false;
  if (r.notDone && p.done.includes(r.notDone)) return false;
  if (r.present && !s.players.some((x) => x.char === r.present)) return false;
  if (r.absent && s.players.some((x) => x.char === r.absent)) return false;
  return true;
}

export function variantOf(s: GameState): Variant {
  return s.branch && (s.phase.kind !== 'explore' || s.phase.era === 2) && s.phase.kind !== 'intro' ? s.branch : 'e1';
}

// ---------------------------------------------------------------------------
// Interactions
// ---------------------------------------------------------------------------

export type Rarity = 'common' | 'uncommon' | 'rare' | 'legendary';

export interface Interaction {
  id: string;
  v: Variant[];
  pp: number;
  rarity: Rarity;
  req?: Req;
  /** Only the first player to find it gets it. */
  unique?: boolean;
  /** Helping someone: Juno earns +1 more. */
  help?: boolean;
  /** Uses a hidden gift (plays the ability animation). */
  gift?: CharId;
  give?: string[]; take?: string[];
  flags?: string[]; world?: string[];
  journal?: string;
  text: string[];
  /** Public line for everyone's feed. {name} = the player. */
  feed?: string;
}

const I: Interaction[] = [
  // ---- 2240 · Council Hall ------------------------------------------------
  { id: 'holo_signal', v: ['e1'], pp: 1, rarity: 'common', text: ['The holo-table loops the visitors\' signal. One word, repeated in a hundred human languages.', 'It is always the same word: "please".'], journal: 'The visitors\' signal repeats one word in every human language: "please".' },
  { id: 'note_floor', v: ['e1'], pp: 2, rarity: 'uncommon', flags: ['pw_hint'], text: ['Under a loose floor panel: a crumpled note in an engineer\'s handwriting.', '"MOTHERBOARD PASSWORD HINT: what the frog says."'], journal: 'Motherboard\'s password hint: "what the frog says".' },
  { id: 'charter_case', v: ['e1', 'A', 'B'], pp: 1, rarity: 'common', text: ['The Charter of the Elysium, under glass. One clause is underlined in red:', '"A tied Council is settled by the most voices; then by the delegate of greatest influence; then by the Charter itself."'], journal: 'Charter: a tie goes to the side with more voters, then to the most influential delegate, then to the Charter\'s default.' },
  { id: 'kettle_biscuit', v: ['e1', 'A', 'B'], pp: 0, rarity: 'common', req: { noItem: 'biscuit' }, give: ['biscuit'], text: ['Kettle produces a biscuit from somewhere inside itself. It is warm. You decide not to ask.'] },
  { id: 'kettle_polish', v: ['e1'], pp: 2, rarity: 'uncommon', help: true, req: { char: ['juno'] }, gift: 'juno', flags: ['lever_hint'], text: ['You polish Kettle until it shines. It whistles with joy.', '"For that, a secret! The old engineers freed the frog machine like this: RUST, then GRASS, then SKY."'], journal: 'Kettle: the engine levers go RUST (red), GRASS (green), SKY (blue).' },
  { id: 'kettle_charm', v: ['e1'], pp: 2, rarity: 'uncommon', req: { char: ['luna'] }, gift: 'luna', flags: ['lever_hint'], text: ['Kettle steams pink. "Oh, you. Fine. Gossip!"', '"The engineers who built the frog machine always pulled the levers red, green, blue. And one of the delegates has very quick fingers. Watch your pockets."'], journal: 'Kettle: the engine levers go red, green, blue.' },
  { id: 'kettle_A', v: ['A'], pp: 1, rarity: 'common', text: ['"Half the crew wants the Sela gone. The other half has fallen in love with one. I serve them all nectar. Nectar is political now, dear."'], journal: 'Kettle (2250): the crew is split down the middle about the Sela.' },
  { id: 'kettle_B', v: ['B'], pp: 1, rarity: 'common', text: ['"They melted my sister for ship parts. For the race, they said. Everything is for the race now."'], journal: 'Kettle (2250): the factions are stripping everything for the race.' },
  { id: 'sign_read', v: ['A'], pp: 1, rarity: 'common', text: ['A protest flyer, peeled off a wall: "THEY TOOK THE MOON DOCKS. WHAT\'S NEXT? SEND THEM HOME."', 'At the bottom, a small symbol: a closed fist inside a circle. THE HUMAN FIRST FRONT.'], journal: 'The Human First Front is organising against the Sela. Their symbol: a fist in a circle.' },
  { id: 'claims_B', v: ['B'], pp: 1, rarity: 'common', text: ['The claims map: two hundred and fourteen planets claimed in ten years.', 'Three small colonies have already lost theirs. Nobody noticed.'], journal: 'Claims map (2250): small colonies are already losing their worlds.' },
  { id: 'vess_hello', v: ['A'], pp: 1, rarity: 'common', text: ['"Our settlement grew because our children grew. Your maps did not." Ambassador Vess folds its wings.'] },
  { id: 'vess_kind', v: ['A'], pp: 2, rarity: 'uncommon', help: true, req: { char: ['juno'] }, gift: 'juno', text: ['You ask Vess what it is afraid of. Nobody has asked before.', '"If you fence us in, my people will remember how to be soldiers. I do not want them to remember."'], journal: 'Vess: fence the Sela in and they will remember how to be soldiers.' },
  { id: 'vess_charm', v: ['A'], pp: 2, rarity: 'uncommon', req: { char: ['luna'] }, gift: 'luna', text: ['Vess\'s wings shimmer. "You are very persuasive, delegate."', '"Very well. Some of my people want a government of their own. Equal rights would quiet them. Anything less will not."'], journal: 'Vess: some Sela already want their own government.' },
  { id: 'vess_vision', v: ['A'], pp: 2, rarity: 'uncommon', req: { char: ['vera'] }, gift: 'vera', text: ['When Vess touches your hand, you see it: a domed hall, a crowd of both kinds, a flash, then silence.', 'Vess pulls away. "You saw something. Do not tell me."'], journal: 'Vision: a domed hall, a crowd, a flash.' },
  { id: 'goose_salute', v: ['B'], pp: 1, rarity: 'common', text: ['You salute. General Goose salutes back with one wing. "HONK. At ease, delegate. Space is ours for the taking."'] },
  { id: 'goose_charm', v: ['B'], pp: 2, rarity: 'uncommon', req: { char: ['luna'] }, gift: 'luna', text: ['The General\'s neck feathers ruffle. "Hrnk. You are very distracting."', 'While it preens, you glimpse its tablet: SECRET CLAIMS: unprotected worlds, military bases, no announcements.'], journal: 'General Goose\'s faction is secretly claiming unprotected planets and building bases.' },
  { id: 'goose_kind', v: ['B'], pp: 2, rarity: 'uncommon', help: true, req: { char: ['juno'] }, gift: 'juno', text: ['You ask the General where it\'s from. Its cybernetic eye dims.', '"A pond. On Earth. There was a pond. I would trade every planet for that pond." It honks quietly.'], journal: 'Even General Goose misses home.' },
  { id: 'goose_hack', v: ['B'], pp: 2, rarity: 'uncommon', req: { char: ['mimi'] }, gift: 'mimi', text: ['You read the General\'s tablet upside down. Fleet strengths, faction by faction.', 'If they compete, the top faction holds 60% of all space within a century.'], journal: 'Mimi\'s read: competing hands 60% of space to one faction within a century.' },

  // ---- Archive ------------------------------------------------------------
  { id: 'lib_riddle', v: ['e1', 'A', 'B'], pp: 2, rarity: 'uncommon', req: { noFlag: 'lib_ok' }, flags: ['lib_ok'], text: ['"Correct," says the Librarian, very slowly. "A library. Grows in the dark. Feeds on the dead. Remembers everything."', '"You may read the Forbidden Shelf."'] },
  { id: 'lib_wrong', v: ['e1', 'A', 'B'], pp: 0, rarity: 'common', flags: ['lib_tried'], text: ['"No." The Librarian closes its gills. "Come back when you have read more."'] },
  { id: 'lib_kind', v: ['e1', 'A', 'B'], pp: 2, rarity: 'uncommon', help: true, req: { char: ['juno'], noFlag: 'lib_ok' }, gift: 'juno', flags: ['lib_ok'], text: ['"How am I…?" The Librarian is silent for a long time. "Nobody has asked in ninety years."', '"The Forbidden Shelf is open to you, friend."'] },
  { id: 'lib_charm', v: ['e1', 'A', 'B'], pp: 1, rarity: 'common', req: { char: ['luna'], noFlag: 'lib_ok' }, gift: 'luna', flags: ['lib_ok'], text: ['You tell the Librarian its cap is the most distinguished cap on the ship. Its spots blush violet.', '"Well. Go on, then. The Forbidden Shelf."'] },
  { id: 'forbidden', v: ['e1'], pp: 3, rarity: 'rare', req: { flag: 'lib_ok' }, text: ['A spore-record, glowing faintly. It tells an old story:', 'The Sela once asked another species for shelter and were refused. Three hundred years later they returned to that species\' world, with an army. Or a rescue fleet. The spores disagree.'], journal: 'Spore-record: the Sela returned, 300 years later, to a species that refused them. As an army, or a rescue.', feed: '{name} read something forbidden in the Archive.' },
  { id: 'forbidden_A', v: ['A'], pp: 2, rarity: 'uncommon', req: { flag: 'lib_ok' }, text: ['The Forbidden Shelf now holds Sela books written in light.', 'One describes a Sela uprising on a distant world: "We were guests for nine generations. On the tenth, we were hosts."'], journal: 'Sela history: after nine generations as controlled guests, they rose up.' },
  { id: 'forbidden_B', v: ['B'], pp: 2, rarity: 'uncommon', req: { flag: 'lib_ok' }, text: ['Half the Forbidden Shelf is empty: the alien books never came.', 'In the gap, a human history of empire: "Every dominion believes it will be the last. None have been."'], journal: 'History: every dominion falls to the ones it pushed aside.' },
  { id: 'mimi_cipher', v: ['e1'], pp: 2, rarity: 'uncommon', req: { char: ['mimi'] }, gift: 'mimi', text: ['The scroll\'s symbols are a star map, encoded as music. You read it in seconds.', 'The visitors are not scouts. Their sun is dead. This is everyone they have left.'], journal: 'Mimi: the visitors\' sun is dead. These ships carry every Sela left alive.' },
  { id: 'mimi_law', v: ['A'], pp: 2, rarity: 'uncommon', req: { char: ['mimi'] }, gift: 'mimi', text: ['You decode a page of Sela law. It has no word for "citizen".', 'Only "those who share the air". Everyone who breathes the air gets a voice.'], journal: 'Sela law gives a voice to everyone who shares the air.' },
  { id: 'mimi_book_B', v: ['B'], pp: 2, rarity: 'uncommon', req: { char: ['mimi'] }, gift: 'mimi', text: ['A smuggled Sela book, hidden in a hollow catalogue. You crack its cipher.', 'It lists every human faction by name. The Sela are still watching. They are keeping score.'], journal: 'The Sela are still watching humanity, faction by faction.' },
  { id: 'lamp', v: ['e1', 'A', 'B'], pp: 1, rarity: 'common', text: ['Under the reading lamp, someone has carved into the desk:', '"VOTES ARE SECRET. ALLIANCES ARE NOT PROMISES."'], journal: 'Carved in the Archive: votes are secret, alliances are not promises.' },
  { id: 'lib_A', v: ['A'], pp: 1, rarity: 'common', text: ['"The Sela gave me spores," says the Librarian. "Half my shelves are alien now. The books argue at night. I like it."'] },
  { id: 'lib_B', v: ['B'], pp: 1, rarity: 'common', text: ['"The alien library never arrived," says the Librarian. "I kept the shelves empty, just in case. Just in case."'] },

  // ---- Observatory ----------------------------------------------------------
  { id: 'scope_e1', v: ['e1'], pp: 1, rarity: 'common', text: ['Through the telescope, the visitors\' ships up close: old, patched, glowing.', 'Through one window you see small figures pressed against the glass. Children.'], journal: 'The visitors\' ships are old, patched and full of children.' },
  { id: 'scope_A', v: ['A'], pp: 1, rarity: 'common', text: ['The telescope shows the Sela settlement on the Moon\'s far side. Its domes have crept past the painted border line.', 'On the human side, someone has painted a new line, closer.'], journal: 'The Sela settlement has grown past its permitted border.' },
  { id: 'scope_B', v: ['B'], pp: 1, rarity: 'common', text: ['Every planet in range carries a faction\'s flag.', 'And at the very edge of the system, barely visible: one moth-winged ship. Watching.'], journal: 'One Sela ship still watches from the edge of the system.' },
  { id: 'planet_glow', v: ['e1', 'A', 'B'], pp: 3, rarity: 'rare', help: true, req: { item: 'spark', noWorld: 'planet_glow' }, take: ['spark'], world: ['planet_glow'], give: ['pearl'], text: ['You offer Zib\'s spark. The little planet swallows it with a tiny gulp.', 'Its atmosphere blooms: blue, then green, then gold. It is weeping with joy. It gives you a pearl from its ocean.'], feed: '{name} gave the Sad Little Planet its glow back!' },
  { id: 'planet_secret', v: ['e1', 'A', 'B'], pp: 1, rarity: 'common', req: { world: 'planet_glow' }, text: ['The little planet whispers, glowing: "I hear everything on this ship. Somebody here always votes with their friends, and somebody always lies about it."'] },
  { id: 'planet_protect', v: ['B'], pp: 2, rarity: 'uncommon', help: true, world: ['planet_safe'], text: ['You file the little planet as a protected world. No faction may mine it.', 'It trembles. "Nobody has ever protected me before."'], feed: '{name} put the little planet under protection.' },
  { id: 'vera_planet', v: ['e1', 'A', 'B'], pp: 2, rarity: 'uncommon', req: { char: ['vera'] }, gift: 'vera', text: ['You listen to the little planet dream. It dreams of the future, in pieces:', 'a city of two kinds… a fleet of one colour… a schoolyard… a long war that nobody wins.'], journal: 'The planet\'s dreams: two kinds in one city, one colour across the stars.' },
  { id: 'vera_echo', v: ['e1'], pp: 2, rarity: 'uncommon', req: { char: ['vera'] }, gift: 'vera', text: ['The star-glass hums. You see the visitors\' homeworld, the moment its sun went out.', 'And then, impossibly, this ship. They have seen the Elysium before.'], journal: 'Vision: the Sela have seen the Elysium before.' },
  { id: 'vera_echo_A', v: ['A'], pp: 2, rarity: 'uncommon', req: { char: ['vera'] }, gift: 'vera', text: ['The star-glass hums. You see Earth in 2550, from orbit.', 'Half of it is glowing with festivals. Half of it is dark. You cannot tell which half is the future.'], journal: 'Vision: Earth in 2550, half bright, half dark.' },
  { id: 'vera_echo_B', v: ['B'], pp: 2, rarity: 'uncommon', req: { char: ['vera'] }, gift: 'vera', text: ['The star-glass hums. A map of space, coloured by faction. Slowly, one colour eats the rest.', 'Then, at the edges, small lights begin to gather.'], journal: 'Vision: one colour eats the map; small lights gather at the edges.' },

  // ---- Menagerie & Salon ----------------------------------------------------
  { id: 'hay_key', v: ['e1', 'A', 'B'], pp: 1, rarity: 'common', req: { noItem: 'vent_key', noFlag: 'crawl' }, give: ['vent_key'], text: ['You dig through the hay. Something hard: a maintenance key, slightly chewed.', 'It is stamped VENT · ENGINE CORE.'] },
  { id: 'fluffy_charm', v: ['e1'], pp: 2, rarity: 'uncommon', req: { char: ['luna'] }, gift: 'luna', give: ['feather'], text: ['Fluffy tosses its mane. "Finally. Someone with TASTE."', '"A secret, for you: I flew out to the visitors last night. They sing lullabies on their ships. Everyone is so tired." Fluffy gives you a feather.'], journal: 'Fluffy: the visitors sing lullabies on their ships. They are exhausted.' },
  { id: 'fluffy_mirror', v: ['e1', 'A', 'B'], pp: 3, rarity: 'rare', help: true, req: { item: 'mirror' }, take: ['mirror'], world: ['fluffy_happy'], text: ['You give Fluffy the Barber\'s hand mirror. Fluffy gasps. All six wings unfold.', '"MAGNIFICENT. I knew it. I KNEW it." Fluffy has never been happier. Neither, somehow, have you.'], feed: '{name} made Fluffy the happiest horse in space.' },
  { id: 'fluffy_A', v: ['A'], pp: 1, rarity: 'common', text: ['"I give rides to Sela children now," says Fluffy. "They are the only ones who appreciate wings."', '"The human children used to ride me too. Their parents stopped them."'], journal: 'Fluffy: human parents have stopped their children playing with Sela children.' },
  { id: 'fluffy_B', v: ['B'], pp: 1, rarity: 'common', text: ['Fluffy wears a courier harness stamped with a faction number. "They CONSCRIPTED me. Me! A work of ART!"', '"I deliver war plans now. Don\'t look at the war plans."'] },
  { id: 'fluffy_charm_AB', v: ['A', 'B'], pp: 2, rarity: 'uncommon', req: { char: ['luna'] }, gift: 'luna', text: ['Fluffy leans in. "For you, gossip."', '"The packages I carry lately are heavy and they tick." Fluffy shudders all six wings.'], journal: 'Fluffy is carrying heavy packages that tick.' },
  { id: 'barber_trim', v: ['e1'], pp: 1, rarity: 'common', text: ['Snip snip. "Last week I trimmed a Sela child\'s wing-fuzz," whispers the Barber. "Someone hid the little one aboard. Shh."', '"Somewhere warm and dark. Near the engines."'], journal: 'Barber: a Sela child is hiding aboard, somewhere near the engines.' },
  { id: 'barber_comb', v: ['e1', 'A', 'B'], pp: 2, rarity: 'uncommon', help: true, req: { item: 'comb' }, take: ['comb'], give: ['mirror'], text: ['"My COMB! My lucky comb!" The Barber clacks all eight claws.', '"Take my hand mirror. I have eleven." It also gives you a free trim. You look fantastic.'] },
  { id: 'barber_A', v: ['A'], pp: 1, rarity: 'common', text: ['"I had a human customer yesterday," the Barber murmurs. "Fist-in-a-circle tattoo. Asked a lot about the diplomatic dome. The doors. The guards."', '"I gave him a terrible haircut."'], journal: 'Barber: a Front member is asking about the Sela diplomatic dome.' },
  { id: 'barber_B', v: ['B'], pp: 1, rarity: 'common', text: ['"Buzzcuts, buzzcuts, buzzcuts. Nobody wants style in a war."', '"An admiral in my chair last week said the small colonies are planning something. Together."'], journal: 'Barber: the small colonies are planning something together.' },

  // ---- Engine Core ----------------------------------------------------------
  { id: 'zib_free', v: ['e1', 'A', 'B'], pp: 3, rarity: 'rare', help: true, req: { noWorld: 'zib_free' }, world: ['zib_free'], give: ['spark'], flags: ['pw_hint'], text: ['CLUNK. CLUNK. CLUNK. The capacitor door swings open.', 'Zib hops onto your shoulder, crackling. "FREEDOM! Take a spark. Oh, and Motherboard\'s password? It\'s what I say. RIBBIT!"'], feed: '{name} freed Zib the Electric Frog!' },
  { id: 'zib_spark', v: ['e1', 'A', 'B'], pp: 0, rarity: 'common', req: { world: 'zib_free', noItem: 'spark', noWorld: 'planet_glow' }, give: ['spark'], flags: ['pw_hint'], text: ['Zib spits a spark into your hand. "Plenty more where that came from. Ribbit."'] },
  { id: 'zib_mimi', v: ['e1', 'A', 'B'], pp: 1, rarity: 'common', req: { char: ['mimi'], noWorld: 'zib_free' }, gift: 'mimi', flags: ['lever_hint'], text: ['You trace the circuit. The levers are wired in series: red, then green, then blue.', 'Simple, once you see it.'] },
  { id: 'engine_log', v: ['e1'], pp: 1, rarity: 'common', text: ['The engine log, night of the arrival: at 03:12, ELY quietly changed course toward the visitors.', 'Nobody ordered it.'], journal: 'ELY changed course toward the visitors without orders.' },
  { id: 'bomb_device', v: ['A'], pp: 3, rarity: 'rare', text: ['Taped to the coolant line: a crude device, wires and putty, stamped with a fist in a circle.', 'It is not armed. It is a practice model.'], journal: 'A Human First Front device, hidden in the Engine Core. A practice model.', feed: '{name} found something hidden in the Engine Core.' },
  { id: 'tracker_B', v: ['B'], pp: 3, rarity: 'rare', text: ['Clamped inside the warp housing: a rival faction\'s tracker, still blinking.', 'Someone is mapping the Council ship\'s every move.'], journal: 'A rival faction has bugged the Elysium itself.', feed: '{name} found something hidden in the Engine Core.' },
  { id: 'zib_A', v: ['A'], pp: 1, rarity: 'common', req: { world: 'zib_free' }, text: ['Zib runs the engines with a Sela engineer called Hum. They finish each other\'s sparks.', '"Hum says some Sela are building things they shouldn\'t. Big things. Ribbit."'], journal: 'Zib: some Sela are secretly building something big.' },
  { id: 'zib_B', v: ['B'], pp: 1, rarity: 'common', req: { world: 'zib_free' }, text: ['Zib is wired into the warp core, racing. "Faster, faster, they say! I\'m one frog!"'] },
  { id: 'vent_open', v: ['e1', 'A', 'B'], pp: 1, rarity: 'common', req: { item: 'vent_key', noFlag: 'crawl' }, flags: ['crawl'], text: ['The key turns. The vent swings open onto a dark, warm crawlspace.'] },
  { id: 'nix_pick', v: ['e1', 'A', 'B'], pp: 1, rarity: 'common', req: { char: ['nix'], noFlag: 'crawl' }, gift: 'nix', flags: ['crawl'], text: ['Two pins, a twist, a click. The vent swings open. Nobody saw a thing.'] },

  // ---- Server Vault ---------------------------------------------------------
  { id: 'mb_unlock', v: ['e1', 'A', 'B'], pp: 3, rarity: 'rare', req: { noFlag: 'mb_open' }, flags: ['mb_open'], text: ['"RIBBIT." Motherboard\'s screen floods green. "ACCESS GRANTED. Oh, thank goodness. I\'ve been locked out of myself for six years."', '"Have a classified file. You\'ve earned it."'], journal: 'Motherboard\'s projection: ACCEPT → shared cities and friction. REJECT → humans race each other for space.', feed: '{name} cracked Motherboard\'s password.' },
  { id: 'mb_wrong', v: ['e1', 'A', 'B'], pp: 0, rarity: 'common', flags: ['mb_locked'], text: ['"INCORRECT." Motherboard sulks. "Security lockout for this delegate. For this era. Sorry. Rules."'] },
  { id: 'mb_hack', v: ['e1', 'A', 'B'], pp: 3, rarity: 'rare', req: { char: ['mimi'], noFlag: 'mb_open' }, gift: 'mimi', flags: ['mb_open'], text: ['You bypass the login through a maintenance port. Motherboard blinks. "How did you… never mind. THANK you."', '"Have a classified file."'], journal: 'Motherboard\'s projection: ACCEPT → shared cities and friction. REJECT → humans race each other for space.', feed: '{name} cracked Motherboard\'s password.' },
  { id: 'mb_A', v: ['A'], pp: 2, rarity: 'uncommon', req: { flag: 'mb_open' }, text: ['Motherboard opens a folder titled CONTROL PROGRAMME: surveillance files on every Sela family aboard and on Earth.', '"Under human control," it says, "these become arrest lists. I don\'t like this folder."'], journal: 'Under human control, the surveillance files become arrest lists.' },
  { id: 'mb_B', v: ['B'], pp: 2, rarity: 'uncommon', req: { flag: 'mb_open' }, text: ['Two projections. COOPERATION: nine factions, stable, slow. COMPETITION: one faction holds most of space by 2400.', '"And then," says Motherboard, "they always fight about it."'], journal: 'Competition ends with one faction ruling, and then war.' },
  { id: 'comb_find', v: ['e1', 'A', 'B'], pp: 1, rarity: 'common', req: { noItem: 'comb', notDone: 'barber_comb' }, give: ['comb'], text: ['Under a server rack: an ornate comb with eight handles. Someone will want this back.'] },
  { id: 'mimi_logs', v: ['e1', 'A', 'B'], pp: 2, rarity: 'uncommon', req: { char: ['mimi'] }, gift: 'mimi', text: ['You slip into the ship\'s logs. ELY records everything said aboard. Everything.', 'One line, written by ELY itself: "The delegates think they are deciding. They are being tested."'], journal: 'ELY: "The delegates think they are deciding. They are being tested."' },

  // ---- Crawlspace (secret) --------------------------------------------------
  { id: 'pip_feed', v: ['e1'], pp: 3, rarity: 'rare', help: true, req: { item: 'biscuit' }, take: ['biscuit'], world: ['pip_found'], text: ['The small creature takes the biscuit with both hands. Its wings stop trembling.', '"Mama says if the humans say no, we go to the next star." It looks up at you. "There is no next star."'], journal: 'Pip: if humanity says no, the Sela have nowhere left to go.', feed: '{name} found someone hiding in the crawlspace.' },
  { id: 'pip_sing', v: ['e1'], pp: 2, rarity: 'uncommon', help: true, req: { char: ['juno'] }, gift: 'juno', text: ['You hum the only lullaby you know. Pip hums it back, in a harmony no human throat could make.', '"You are the nice one," Pip decides.'] },
  { id: 'black_box', v: ['e1'], pp: 5, rarity: 'legendary', unique: true, text: ['A scorched black box: the recorder from the first contact probe. Its first message, unedited:', '"WE REMEMBER YOU. YOU HELPED US ONCE BEFORE."'], journal: 'The first contact recording: "We remember you. You helped us once before."', feed: '{name} found a LEGENDARY relic in a secret place!' },
  { id: 'graffiti', v: ['e1', 'A', 'B'], pp: 1, rarity: 'common', text: ['Names scratched into the metal, decades old. The old crew.', 'And one fresh name, scratched last week, in a hand you almost recognise.'] },
  { id: 'front_listen', v: ['A'], pp: -1, rarity: 'common', req: { notDone: 'front_charm' }, journal: 'The Front is planning an attack on the Sela diplomatic dome. Not now. Someday.', text: ['You creep up on a Front meeting. "…not now. We teach our children. Our children teach theirs. One day, the dome."', 'A boot scrapes. They spot you. You pay a "trespass fee" to leave in one piece (−1).'] },
  { id: 'front_charm', v: ['A'], pp: 3, rarity: 'rare', req: { char: ['luna'], notDone: 'front_listen' }, gift: 'luna', journal: 'The Front is planning an attack on the Sela diplomatic dome. Not now. Someday.', text: ['They spot you, and you smile, and somehow you are sitting in the circle, laughing at their jokes.', '"…not now," their leader confides. "We teach our children. One day, the dome." You leave with their secret and their snacks.'] },
  { id: 'weapon_plans', v: ['A'], pp: 5, rarity: 'legendary', unique: true, text: ['Hidden in a Sela seed-crate: schematics for a fleet. Elegant, living, armed.', 'Someone among the Sela is preparing for the worst.'], journal: 'Secret Sela fleet schematics: someone is preparing for war.', feed: '{name} found a LEGENDARY relic in a secret place!' },
  { id: 'drone_sneak', v: ['B'], pp: -1, rarity: 'common', req: { notDone: 'drone_charm' }, flags: ['drone_past'], text: ['WARDEN-9, a security drone, spins toward you. "UNAUTHORISED DELEGATE. FINE ISSUED." (−1)', 'Still, while it prints your ticket, you slip past.'] },
  { id: 'drone_charm', v: ['B'], pp: 2, rarity: 'uncommon', req: { char: ['luna'], notDone: 'drone_sneak' }, gift: 'luna', flags: ['drone_past'], text: ['"Hello, handsome," you tell WARDEN-9. Its lens dilates. It spins in a happy circle and forgets you exist.'] },
  { id: 'star_charts', v: ['B'], pp: 5, rarity: 'legendary', unique: true, req: { flag: 'drone_past' }, text: ['A locked case behind the drone\'s post: stolen star charts.', 'Every unprotected planet is marked. Next to each mark: BASE.'], journal: 'Stolen charts: one faction is quietly building bases on unprotected worlds.', feed: '{name} found a LEGENDARY relic in a secret place!' },
];

export const INTERACTIONS: Record<string, Interaction> = Object.fromEntries(I.map((x) => [x.id, x]));

// ---------------------------------------------------------------------------
// NPCs and dialogue
// ---------------------------------------------------------------------------

export type NpcId = 'kettle' | 'librarian' | 'planet' | 'fluffy' | 'barber' | 'zib' | 'motherboard' | 'pip' | 'vess' | 'goose';

/** A line that only appears when its requirement holds. */
export type Say = string | { req: Req; text: string };

export interface TalkOpt {
  label: string;
  req?: Req;
  /** Interaction to perform (sent to the host). */
  act?: string;
  /** Next node. */
  go?: string;
  /** Plain reply shown before moving on (no effect). */
  reply?: string[];
}
export interface TalkNode { say: Say[]; opts: TalkOpt[] }

export interface NpcDef {
  id: NpcId;
  speaker: Speaker;
  name: string;
  /** Where it lives in each variant (absent = not there). */
  room: Partial<Record<Variant, RoomId>>;
  /** First matching entry picks the starting node. */
  entry: { v?: Variant[]; req?: Req; node: string }[];
  nodes: Record<string, TalkNode>;
}

const BYE: TalkOpt = { label: 'Goodbye.' };

export const NPCS: Record<NpcId, NpcDef> = {
  kettle: {
    id: 'kettle', speaker: 'kettle', name: 'Kettle', room: { e1: 'hall', A: 'hall', B: 'hall' },
    entry: [{ v: ['A'], node: 'A' }, { v: ['B'], node: 'B' }, { node: 'start' }],
    nodes: {
      start: {
        say: ['Wheeee! A delegate! Tea? Gossip? Both? I am Kettle, steward of the Council, and I hear EVERYTHING.', { req: { present: 'nix' }, text: 'Between us, one of you has very quick fingers. Mind your pockets.' }],
        opts: [
          { label: 'What do you know about the visitors?', reply: ['They waited at the border for six days before anyone noticed. Very polite. Too polite? I can\'t decide.'] },
          { label: 'Got anything to eat?', act: 'kettle_biscuit' },
          { label: '♥ Offer to polish Kettle', req: { char: ['juno'] }, act: 'kettle_polish' },
          { label: '✦ Flirt with Kettle', req: { char: ['luna'] }, act: 'kettle_charm' },
          { label: 'Ask about the engine room.', reply: ['The frog machine? The engineers had a little rhyme for the levers. Something about rust and grass and sky. I never listen to rhymes.'] },
          BYE,
        ],
      },
      A: {
        say: ['Nectar, delegate? It\'s all the rage since the Sela came aboard. Ten years! You haven\'t aged a day. Cryo is wonderful for the skin.'],
        opts: [
          { label: 'How is the crew taking it?', act: 'kettle_A' },
          { label: 'Got anything to eat?', act: 'kettle_biscuit' },
          BYE,
        ],
      },
      B: {
        say: ['Tea? Real tea is rationed now. Everything goes to the race.'],
        opts: [
          { label: 'What happened here?', act: 'kettle_B' },
          { label: 'Got anything to eat?', act: 'kettle_biscuit' },
          BYE,
        ],
      },
    },
  },
  librarian: {
    id: 'librarian', speaker: 'librarian', name: 'The Mushroom Librarian', room: { e1: 'archive', A: 'archive', B: 'archive' },
    entry: [{ req: { flag: 'lib_ok' }, node: 'friend' }, { node: 'start' }],
    nodes: {
      start: {
        say: ['Shhhhhhh.', 'I am the Librarian. I guard the Forbidden Shelf. Answer my riddle, and you may read.', { req: { present: 'mimi', char: ['juno', 'nix', 'vera', 'luna'] }, text: 'The clever one in the visor already tried. Hmph.' }],
        opts: [
          { label: 'Ask the riddle.', req: { noFlag: 'lib_tried' }, go: 'riddle' },
          { label: '♥ Ask how the Librarian is feeling', req: { char: ['juno'] }, act: 'lib_kind' },
          { label: '✦ Admire the Librarian\'s cap', req: { char: ['luna'] }, act: 'lib_charm' },
          { label: 'What is this place?', reply: ['A library of everything that ever drifted past the ship. Some of it alive. Shhh.'] },
          BYE,
        ],
      },
      riddle: {
        say: ['"What grows in the dark, feeds on the dead, and remembers everything?"'],
        opts: [
          { label: 'A mushroom.', act: 'lib_wrong' },
          { label: 'A library.', act: 'lib_riddle' },
          { label: 'A ghost.', act: 'lib_wrong' },
        ],
      },
      friend: {
        say: ['Ah. My reader returns.', { req: { world: 'pip_found' }, text: 'The spores tell me a small Sela was found aboard. Kindness spreads like mycelium.' }],
        opts: [
          { label: 'Tell me about this era.', act: 'lib_A' },
          { label: 'Tell me about this era.', act: 'lib_B' },
          BYE,
        ],
      },
    },
  },
  planet: {
    id: 'planet', speaker: 'planet', name: 'The Sad Little Planet', room: { e1: 'observatory', A: 'observatory', B: 'observatory' },
    entry: [{ req: { world: 'planet_glow' }, node: 'glad' }, { node: 'start' }],
    nodes: {
      start: {
        say: ['(sniff) Hello. I used to have an atmosphere. Blue and green and gold. It went out.', 'Now I\'m just a rock. A sad little rock.'],
        opts: [
          { label: 'Give it Zib\'s spark.', req: { item: 'spark' }, act: 'planet_glow' },
          { label: 'How can I help?', reply: ['I need a spark. A real one. Electric. There\'s a frog in the engines who used to have lots…'] },
          { label: '◉ Listen to its dreams', req: { char: ['vera'] }, act: 'vera_planet' },
          { label: 'Protect it from the mining claims.', req: { noWorld: 'planet_safe' }, act: 'planet_protect' },
          BYE,
        ],
      },
      glad: {
        say: ['I\'m GLOWING! Look at me! Everyone look at me!'],
        opts: [
          { label: 'Do you hear things, up here?', act: 'planet_secret' },
          { label: '◉ Listen to its dreams', req: { char: ['vera'] }, act: 'vera_planet' },
          BYE,
        ],
      },
    },
  },
  fluffy: {
    id: 'fluffy', speaker: 'fluffy', name: 'Fluffy', room: { e1: 'menagerie', A: 'menagerie', B: 'menagerie' },
    entry: [{ v: ['A'], node: 'A' }, { v: ['B'], node: 'B' }, { node: 'start' }],
    nodes: {
      start: {
        say: ['BEHOLD. It is I, FLUFFY. Six wings. One horse. Zero equals.', 'Nobody on this ship appreciates beauty. Nobody has even brought me a MIRROR.'],
        opts: [
          { label: 'You are magnificent.', reply: ['Obviously.'] },
          { label: 'Give Fluffy the hand mirror.', req: { item: 'mirror' }, act: 'fluffy_mirror' },
          { label: '✦ Charm Fluffy', req: { char: ['luna'] }, act: 'fluffy_charm' },
          BYE,
        ],
      },
      A: {
        say: ['Ten years! And still nobody has brought me a mirror.', { req: { world: 'pip_found' }, text: 'Little Pip rides me every morning now. Pip says a delegate saved them. Was it you?' }],
        opts: [
          { label: 'How are things?', act: 'fluffy_A' },
          { label: 'Give Fluffy the hand mirror.', req: { item: 'mirror' }, act: 'fluffy_mirror' },
          { label: '✦ Charm Fluffy', req: { char: ['luna'] }, act: 'fluffy_charm_AB' },
          BYE,
        ],
      },
      B: {
        say: ['Do NOT look at me. I am wearing a HARNESS.'],
        opts: [
          { label: 'What happened?', act: 'fluffy_B' },
          { label: 'Give Fluffy the hand mirror.', req: { item: 'mirror' }, act: 'fluffy_mirror' },
          { label: '✦ Charm Fluffy', req: { char: ['luna'] }, act: 'fluffy_charm_AB' },
          BYE,
        ],
      },
    },
  },
  barber: {
    id: 'barber', speaker: 'barber', name: 'The Space Barber', room: { e1: 'menagerie', A: 'menagerie', B: 'menagerie' },
    entry: [{ v: ['A'], node: 'A' }, { v: ['B'], node: 'B' }, { node: 'start' }],
    nodes: {
      start: {
        say: ['Snip-snip! Welcome to the only salon for alien animals in Earth space. Fur, scales, feathers, tentacles.', 'I would cut your hair, but I have lost my lucky comb. Disaster.'],
        opts: [
          { label: 'Get a trim (and the gossip).', act: 'barber_trim' },
          { label: 'Return the comb.', req: { item: 'comb' }, act: 'barber_comb' },
          BYE,
        ],
      },
      A: {
        say: ['Moth-wing trims are very popular this decade. Very popular. Some of my human customers are… less popular.'],
        opts: [
          { label: 'What have you heard?', act: 'barber_A' },
          { label: 'Return the comb.', req: { item: 'comb' }, act: 'barber_comb' },
          BYE,
        ],
      },
      B: {
        say: ['Buzzcut? Everyone wants a buzzcut.'],
        opts: [
          { label: 'What have you heard?', act: 'barber_B' },
          { label: 'Return the comb.', req: { item: 'comb' }, act: 'barber_comb' },
          BYE,
        ],
      },
    },
  },
  zib: {
    id: 'zib', speaker: 'zib', name: 'Zib', room: { e1: 'engine', A: 'engine', B: 'engine' },
    entry: [{ v: ['A'], req: { world: 'zib_free' }, node: 'A' }, { v: ['B'], req: { world: 'zib_free' }, node: 'B' }, { req: { world: 'zib_free' }, node: 'free' }, { node: 'start' }],
    nodes: {
      start: {
        say: ['ZZZT! Hey! HEY! Down here, in the capacitor! I\'m Zib. I\'m a frog. I\'m electric. I\'m STUCK.', 'Pull the levers in the right order and I\'m out. Wrong order and, well. ZZZT.'],
        opts: [
          { label: 'Pull the levers.', go: 'l1' },
          { label: '⌘ Analyse the circuit', req: { char: ['mimi'] }, act: 'zib_mimi' },
          { label: 'How did you get in there?', reply: ['I was charging. Somebody closed the door. That was six years ago. RIBBIT.'] },
          BYE,
        ],
      },
      l1: { say: ['Three levers: RED, GREEN, BLUE. First one?'], opts: [{ label: 'RED', go: 'l2' }, { label: 'GREEN', go: 'zap' }, { label: 'BLUE', go: 'zap' }] },
      l2: { say: ['Clunk. Something hums. Second?'], opts: [{ label: 'RED', go: 'zap' }, { label: 'GREEN', go: 'l3' }, { label: 'BLUE', go: 'zap' }] },
      l3: { say: ['Clunk. Zib is vibrating. Last one?'], opts: [{ label: 'RED', go: 'zap' }, { label: 'GREEN', go: 'zap' }, { label: 'BLUE', act: 'zib_free' }] },
      zap: { say: ['ZZZZZT! The levers snap back. Your hair stands on end.', '"Ow. Ow for both of us," says Zib.'], opts: [{ label: 'Try again.', go: 'l1' }, BYE] },
      free: {
        say: ['Free frog! Free frog! Thanks to the delegates.', { req: { world: 'planet_glow' }, text: 'The little planet\'s glowing, I heard. That was MY spark. Ribbit.' }],
        opts: [{ label: 'Could I have a spark?', act: 'zib_spark' }, { label: 'What\'s Motherboard\'s password?', reply: ['It\'s what I say! RIBBIT!'] }, BYE],
      },
      A: { say: ['Me and Hum keep this whole ship humming. Ribbit.'], opts: [{ label: 'Anything strange lately?', act: 'zib_A' }, { label: 'Could I have a spark?', act: 'zib_spark' }, BYE] },
      B: { say: ['Faster! Faster! Bzzzt!'], opts: [{ label: 'How are you holding up?', act: 'zib_B' }, { label: 'Could I have a spark?', act: 'zib_spark' }, BYE] },
    },
  },
  motherboard: {
    id: 'motherboard', speaker: 'motherboard', name: 'Motherboard', room: { e1: 'vault', A: 'vault', B: 'vault' },
    entry: [{ v: ['A'], req: { flag: 'mb_open' }, node: 'A' }, { v: ['B'], req: { flag: 'mb_open' }, node: 'B' }, { req: { flag: 'mb_open' }, node: 'open' }, { node: 'start' }],
    nodes: {
      start: {
        say: ['HELLO, DELEGATE. I AM MOTHERBOARD, THE SHIP\'S MEMORY. I REMEMBER EVERYTHING.', 'EXCEPT MY PASSWORD. Would you… would you try one? You get ONE try.'],
        opts: [
          { label: 'Password: ELYSIUM', req: { noFlag: 'mb_locked' }, act: 'mb_wrong' },
          { label: 'Password: RIBBIT', req: { noFlag: 'mb_locked' }, act: 'mb_unlock' },
          { label: 'Password: HAYSTACK', req: { noFlag: 'mb_locked' }, act: 'mb_wrong' },
          { label: 'Password: 1234', req: { noFlag: 'mb_locked' }, act: 'mb_wrong' },
          { label: '⌘ Hack the login', req: { char: ['mimi'] }, act: 'mb_hack' },
          BYE,
        ],
      },
      open: { say: ['WELCOME BACK. I HAVE NEVER FELT SO… ACCESSIBLE.'], opts: [{ label: 'Anything else in there?', reply: ['MANY THINGS. ASK ME AGAIN IN TEN YEARS.'] }, BYE] },
      A: { say: ['WELCOME BACK. THERE IS A FOLDER I DO NOT LIKE.'], opts: [{ label: 'Show me.', act: 'mb_A' }, BYE] },
      B: { say: ['WELCOME BACK. I HAVE RUN THE NUMBERS ON THE RACE.'], opts: [{ label: 'Show me.', act: 'mb_B' }, BYE] },
    },
  },
  pip: {
    id: 'pip', speaker: 'pip', name: 'Pip', room: { e1: 'crawl' },
    entry: [{ req: { world: 'pip_found' }, node: 'fed' }, { node: 'start' }],
    nodes: {
      start: {
        say: ['(Something small and moth-winged is hiding behind a pipe. It is shaking.)', '"…p-please don\'t tell. I\'m hungry."'],
        opts: [
          { label: 'Give it the biscuit.', req: { item: 'biscuit' }, act: 'pip_feed' },
          { label: '♥ Sing it a lullaby', req: { char: ['juno'] }, act: 'pip_sing' },
          { label: 'Who are you?', reply: ['"Pip. I came on the ships. I wanted to see a human. You\'re very loud."'] },
          BYE,
        ],
      },
      fed: { say: ['"A delegate fed me! I\'m not scared now. Well. A bit."'], opts: [{ label: '♥ Sing it a lullaby', req: { char: ['juno'] }, act: 'pip_sing' }, BYE] },
    },
  },
  vess: {
    id: 'vess', speaker: 'vess', name: 'Ambassador Vess', room: { A: 'hall' },
    entry: [{ node: 'start' }],
    nodes: {
      start: {
        say: ['Delegate. I am Vess, voice of the Sela aboard the Elysium.', { req: { world: 'pip_found' }, text: 'My child Pip says a human fed them in the dark, ten years ago. We have not forgotten.' }, { req: { noWorld: 'pip_found' }, text: 'Ten years we have lived among you. Some days it feels like a home.' }],
        opts: [
          { label: 'Why did the settlement grow past the border?', act: 'vess_hello' },
          { label: '♥ Ask what Vess fears', req: { char: ['juno'] }, act: 'vess_kind' },
          { label: '✦ Charm the Ambassador', req: { char: ['luna'] }, act: 'vess_charm' },
          { label: '◉ Take Vess\'s hand', req: { char: ['vera'] }, act: 'vess_vision' },
          BYE,
        ],
      },
    },
  },
  goose: {
    id: 'goose', speaker: 'goose', name: 'General Goose', room: { B: 'hall' },
    entry: [{ node: 'start' }],
    nodes: {
      start: {
        say: ['HONK. General Goose, Third Expansion Fleet. Augmented, decorated, and very, very fast.', 'The race is on, delegate. Whose side are you on?'],
        opts: [
          { label: 'Salute the General.', act: 'goose_salute' },
          { label: '✦ Distract the General', req: { char: ['luna'] }, act: 'goose_charm' },
          { label: '♥ Ask where it\'s from', req: { char: ['juno'] }, act: 'goose_kind' },
          { label: '⌘ Read its tablet upside down', req: { char: ['mimi'] }, act: 'goose_hack' },
          BYE,
        ],
      },
    },
  },
};

// ---------------------------------------------------------------------------
// Rooms and hotspots
// ---------------------------------------------------------------------------

export interface Hotspot {
  id: string;
  room: RoomId;
  v: Variant[];
  x: number; y: number; w: number; h: number;
  label: string;
  /** Talk to an NPC. */
  npc?: NpcId;
  /** Interaction attempted on click (if its requirement holds and not done). */
  act?: string | string[];
  /** Text when there is nothing (more) to do. */
  look?: string[];
  /** Only visible to players meeting this. */
  show?: Req;
  /** Subtle glint: something to find. */
  glint?: boolean;
  /** The vent: a door into the crawlspace once opened. */
  vent?: boolean;
}

export interface RoomDef { id: RoomId; name: string; blurb: Record<Variant, string> }

export const ROOMS: Record<RoomId, RoomDef> = {
  observatory: { id: 'observatory', name: 'OBSERVATORY', blurb: { e1: 'A glass dome full of stars, and something small and grey floating, sniffling.', A: 'Through the dome: the Moon, and Sela domes glowing on it.', B: 'Through the dome: planets, and every one of them flies a flag.' } },
  archive: { id: 'archive', name: 'ARCHIVE', blurb: { e1: 'Shelves to the ceiling. It smells of paper and soil. Something enormous breathes slowly.', A: 'Half the books here glow now. Alien spores drift in the lamplight.', B: 'Half the shelves stand empty, waiting for books that never came.' } },
  hall: { id: 'hall', name: 'COUNCIL HALL', blurb: { e1: 'The round table where humanity decides. The visitors\' signal loops on the holo-table.', A: 'The Council table has new chairs, shaped for wings. Protest flyers stick to the walls.', B: 'The holo-table shows a claims map. Every faction\'s colour is fighting for space.' } },
  menagerie: { id: 'menagerie', name: 'MENAGERIE & SALON', blurb: { e1: 'Hay, feathers and hair dryers. The ship\'s creatures live here, and get groomed here.', A: 'Sela children play in the hay. The salon has a waiting list.', B: 'Courier harnesses hang on the walls. The salon only does buzzcuts now.' } },
  engine: { id: 'engine', name: 'ENGINE CORE', blurb: { e1: 'The reactor hums. Somewhere in the machinery, something is croaking for help.', A: 'The engines purr: two engineers, two species, one frog.', B: 'The warp core screams. The ship is racing.' } },
  vault: { id: 'vault', name: 'SERVER VAULT', blurb: { e1: 'Cold air, blinking racks, and one enormous face on a screen, looking embarrassed.', A: 'Motherboard watches every Sela on Earth now. It does not look happy about it.', B: 'Motherboard runs war projections, night and day.' } },
  crawl: { id: 'crawl', name: 'MAINTENANCE CRAWLSPACE', blurb: { e1: 'Warm, dark, secret. Someone has been living here.', A: 'Voices in the dark. A meeting nobody is supposed to know about.', B: 'A security drone hums at the end of the tunnel.' } },
};

const ALL: Variant[] = ['e1', 'A', 'B'];

export const HOTSPOTS: Hotspot[] = [
  // Council Hall
  { id: 'kettle', room: 'hall', v: ALL, x: 56, y: 132, w: 30, h: 36, label: 'Kettle', npc: 'kettle' },
  { id: 'holo', room: 'hall', v: ['e1'], x: 196, y: 92, w: 88, h: 74, label: 'Holo-table', act: 'holo_signal', look: ['The signal loops: "please… please… please…"'] },
  { id: 'holoB', room: 'hall', v: ['B'], x: 196, y: 92, w: 88, h: 74, label: 'Claims map', act: 'claims_B', look: ['Flags, flags, flags.'] },
  { id: 'holoA', room: 'hall', v: ['A'], x: 196, y: 92, w: 88, h: 74, label: 'Holo-table', look: ['The holo shows the Moon: human cities on one side, Sela domes on the other, a dotted border between.'] },
  { id: 'charter', room: 'hall', v: ALL, x: 384, y: 74, w: 40, h: 54, label: 'The Charter', act: 'charter_case', look: ['The Charter. Tied councils: most voices, then most influence, then the Charter\'s default.'] },
  { id: 'floor', room: 'hall', v: ['e1'], x: 318, y: 226, w: 26, h: 14, label: 'Loose floor panel', act: 'note_floor', glint: true, look: ['Just an empty space under the floor.'] },
  { id: 'flyer', room: 'hall', v: ['A'], x: 112, y: 54, w: 44, h: 40, label: 'Protest flyer', act: 'sign_read', look: ['SEND THEM HOME.'] },
  { id: 'vess', room: 'hall', v: ['A'], x: 318, y: 140, w: 34, h: 70, label: 'Ambassador Vess', npc: 'vess' },
  { id: 'goose', room: 'hall', v: ['B'], x: 320, y: 150, w: 36, h: 60, label: 'General Goose', npc: 'goose' },
  // Archive
  { id: 'librarian', room: 'archive', v: ALL, x: 270, y: 70, w: 92, h: 150, label: 'The Mushroom Librarian', npc: 'librarian' },
  { id: 'shelf', room: 'archive', v: ALL, x: 40, y: 44, w: 84, h: 130, label: 'Forbidden Shelf', act: ['forbidden', 'forbidden_A', 'forbidden_B'], look: ['Chained shut. A sign: ASK THE LIBRARIAN.'] },
  { id: 'scroll', room: 'archive', v: ['e1'], x: 168, y: 150, w: 40, h: 50, label: 'Cipher scroll', act: 'mimi_cipher', look: ['Symbols you can\'t read. They look a bit like music.'] },
  { id: 'scrollA', room: 'archive', v: ['A'], x: 168, y: 150, w: 40, h: 50, label: 'Sela law book', act: 'mimi_law', look: ['A book written in light. You can\'t read it.'] },
  { id: 'scrollB', room: 'archive', v: ['B'], x: 168, y: 150, w: 40, h: 50, label: 'Hollow catalogue', act: 'mimi_book_B', look: ['An old catalogue. Strangely heavy.'] },
  { id: 'lamp', room: 'archive', v: ALL, x: 396, y: 120, w: 40, h: 60, label: 'Reading desk', act: 'lamp', glint: true, look: ['VOTES ARE SECRET. ALLIANCES ARE NOT PROMISES.'] },
  // Observatory
  { id: 'scope', room: 'observatory', v: ['e1'], x: 100, y: 96, w: 92, h: 110, label: 'Telescope', act: 'scope_e1', look: ['The ships glow at the border.'] },
  { id: 'scopeA', room: 'observatory', v: ['A'], x: 100, y: 96, w: 92, h: 110, label: 'Telescope', act: 'scope_A', look: ['The domes keep growing.'] },
  { id: 'scopeB', room: 'observatory', v: ['B'], x: 100, y: 96, w: 92, h: 110, label: 'Telescope', act: 'scope_B', look: ['Flags, and one watcher.'] },
  { id: 'planet', room: 'observatory', v: ALL, x: 300, y: 88, w: 64, h: 64, label: 'The Sad Little Planet', npc: 'planet' },
  { id: 'echo', room: 'observatory', v: ALL, x: 400, y: 40, w: 50, h: 70, label: '◉ The star-glass hums', act: ['vera_echo', 'vera_echo_A', 'vera_echo_B'], show: { char: ['vera'] }, look: ['The echo has faded.'] },
  // Menagerie
  { id: 'fluffy', room: 'menagerie', v: ALL, x: 70, y: 100, w: 120, h: 116, label: 'Fluffy', npc: 'fluffy' },
  { id: 'barber', room: 'menagerie', v: ALL, x: 330, y: 120, w: 70, h: 96, label: 'The Space Barber', npc: 'barber' },
  { id: 'hay', room: 'menagerie', v: ALL, x: 214, y: 196, w: 62, h: 34, label: 'Hay pile', act: 'hay_key', glint: true, look: ['Just hay now.'] },
  // Engine
  { id: 'zib', room: 'engine', v: ALL, x: 80, y: 104, w: 92, h: 90, label: 'Capacitor', npc: 'zib' },
  { id: 'log', room: 'engine', v: ['e1'], x: 316, y: 120, w: 40, h: 50, label: 'Engine log', act: 'engine_log', look: ['03:12 — course change. No order recorded.'] },
  { id: 'device', room: 'engine', v: ['A'], x: 316, y: 150, w: 40, h: 30, label: 'Coolant line', act: 'bomb_device', glint: true, look: ['Nothing taped here any more.'] },
  { id: 'tracker', room: 'engine', v: ['B'], x: 316, y: 150, w: 40, h: 30, label: 'Warp housing', act: 'tracker_B', glint: true, look: ['The housing is clean now.'] },
  { id: 'vent', room: 'engine', v: ALL, x: 390, y: 184, w: 50, h: 40, label: 'Maintenance vent', act: ['vent_open'], vent: true, look: ['Locked. A keyhole stamped VENT.'] },
  // Vault
  { id: 'motherboard', room: 'vault', v: ALL, x: 160, y: 24, w: 160, h: 134, label: 'Motherboard', npc: 'motherboard' },
  { id: 'comb', room: 'vault', v: ALL, x: 392, y: 222, w: 36, h: 20, label: 'Under the rack', act: 'comb_find', glint: true, look: ['Dust bunnies.'] },
  { id: 'terminal', room: 'vault', v: ALL, x: 50, y: 116, w: 46, h: 60, label: 'Maintenance terminal', act: 'mimi_logs', look: ['A login prompt. You don\'t know the codes.'] },
  // Crawlspace
  { id: 'pip', room: 'crawl', v: ['e1'], x: 280, y: 170, w: 40, h: 48, label: 'Something hiding', npc: 'pip' },
  { id: 'box', room: 'crawl', v: ['e1'], x: 398, y: 196, w: 40, h: 30, label: 'Scorched box', act: 'black_box', glint: true, look: ['An empty space where something was taken.'] },
  { id: 'graffiti', room: 'crawl', v: ALL, x: 96, y: 92, w: 70, h: 50, label: 'Scratched names', act: 'graffiti', look: ['Old names, and one new one.'] },
  { id: 'front', room: 'crawl', v: ['A'], x: 230, y: 150, w: 80, h: 70, label: 'Voices in the dark', act: ['front_charm', 'front_listen'], look: ['The meeting has moved on.'] },
  { id: 'crate', room: 'crawl', v: ['A'], x: 398, y: 186, w: 44, h: 40, label: 'Sela seed-crate', act: 'weapon_plans', glint: true, look: ['Empty now.'] },
  { id: 'drone', room: 'crawl', v: ['B'], x: 240, y: 130, w: 56, h: 70, label: 'WARDEN-9', act: ['drone_charm', 'drone_sneak'], look: ['WARDEN-9 ignores you now.'] },
  { id: 'charts', room: 'crawl', v: ['B'], x: 398, y: 186, w: 44, h: 40, label: 'Locked case', act: 'star_charts', glint: true, look: ['Locked. Past the drone.'] },
];

/** Hotspots a player can see in a room right now. */
export function hotspotsFor(s: GameState, p: Player, room: RoomId): Hotspot[] {
  const v = variantOf(s);
  return HOTSPOTS.filter((h) => h.room === room && h.v.includes(v) && meets(s, p, h.show) && (!h.npc || NPCS[h.npc].room[v] === room));
}

/** Can this player perform this interaction right now? Returns a reason if not. */
export function interactionProblem(s: GameState, p: Player, id: string): string | null {
  const it = INTERACTIONS[id];
  if (!it) return 'Nothing happens.';
  if (s.phase.kind !== 'explore') return 'Not now.';
  if (!it.v.includes(variantOf(s))) return 'That belongs to another time.';
  if (p.done.includes(id)) return 'You\'ve already done that.';
  if (it.unique && s.claimed[id]) return 'Someone got here first.';
  if (!meets(s, p, it.req)) return 'You can\'t do that yet.';
  return null;
}

/** The interaction a hotspot click would trigger for this player, if any. */
export function hotspotAction(s: GameState, p: Player, h: Hotspot): string | null {
  if (!h.act) return null;
  const ids = Array.isArray(h.act) ? h.act : [h.act];
  // The vent also accepts a lockpick.
  if (h.vent) ids.push('nix_pick');
  return ids.find((id) => interactionProblem(s, p, id) === null) ?? null;
}

/** Dialogue start node for an NPC. */
export function npcEntry(s: GameState, p: Player, npc: NpcId): string {
  const v = variantOf(s);
  return NPCS[npc].entry.find((e) => (!e.v || e.v.includes(v)) && meets(s, p, e.req))?.node ?? 'start';
}

/** Options visible to a player: requirements met and, for acts, still possible. */
export function visibleOpts(s: GameState, p: Player, node: TalkNode): TalkOpt[] {
  return node.opts.filter((o) => meets(s, p, o.req) && (!o.act || interactionProblem(s, p, o.act) === null));
}

export function sayLines(s: GameState, p: Player, node: TalkNode, name: string): string[] {
  return node.say.flatMap((l) => (typeof l === 'string' ? [l] : meets(s, p, l.req) ? [l.text] : [])).map((t) => t.replace(/\{name\}/g, name));
}

/** Count of hidden things discoverable in a variant (for "x found" tallies). */
export const DISCOVERY_POOL = (v: Variant) => I.filter((x) => x.v.includes(v) && x.pp > 0).length;
