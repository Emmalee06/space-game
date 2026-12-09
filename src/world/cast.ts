import { aiChoice } from '../game/ai';
import { ENVOY_OF, FACTIONS, FACTION_OF } from '../game/factions';
import { currentDecision, stepOf } from '../game/game';
import { OBJECTIVES } from '../game/objectives';
import { DECISIONS, TASKS, jumpBeats, optionOf, outcomeNo, powerName } from '../game/story';
import type { FactionId, GameState, OptionId, PrivateView, Speaker } from '../game/types';
import { FACTION_IDS } from '../game/types';
import type { WalkerId } from './assets';

export { ENVOY_OF, FACTION_OF };

/**
 * Who is aboard the Elysium between councils, where they are, and what they
 * say. The ship changes with the story: in the accepted branch the visitors
 * live and work aboard; in the rejected branch the halls fill with faction
 * staff; three hundred years on, the crew talk about what that choice became.
 * Everything reads the shared state, so the ship talks about what the
 * council actually did.
 */

export type CastKey = Speaker;

/** Where we are in the tree, as far as the crew are concerned. */
export type Ctx = '2A' | '2B' | 'O1' | 'O2' | 'O3' | 'O4' | '';
export function ctxOf(s: GameState): Ctx {
  const k = s.phase.kind;
  if (k === 'lobby' || k === 'intro') return '';
  const step = stepOf(s);
  if (step === 1) return '';
  if (step === 2) return s.path.contact === 'accept' ? '2A' : s.path.contact === 'reject' ? '2B' : '';
  const o = outcomeNo(s.path);
  return o ? (`O${o}` as Ctx) : '';
}
/** The visitors live aboard in the accepted branch. */
const aliensAboard = (c: Ctx) => c === '2A' || c === 'O1' || c === 'O2';

export const INFO: Record<WalkerId, { name: string; role: string; accent: string }> = {
  varga: { name: 'Director Varga', role: 'The Concord', accent: '#5ee8f0' },
  halloran: { name: 'Admiral Halloran', role: 'Vanta Command', accent: '#ff5fb4' },
  quill: { name: 'Chairman Quill', role: 'Halcyon', accent: '#ffc46a' },
  ilse: { name: 'Captain Marr', role: 'The Freehold', accent: '#a8f0a0' },
  tamsin: { name: 'Archivist Reyes', role: 'The Archive', accent: '#b48ae6' },
  oru: { name: 'Oru', role: 'One of the visitors', accent: '#a8f0a0' },
  lumen: { name: 'Lumen-of-Many', role: 'The visitors\' envoy', accent: '#caa9f3' },
  nim: { name: 'Nim', role: 'One of the visitors', accent: '#7ac66c' },
  kite: { name: 'KITE', role: 'Ship\'s mind', accent: '#3fe0d0' },
  bram: { name: 'Bram Okonkwo', role: 'Chief engineer', accent: '#f6b468' },
  dov: { name: 'Dov', role: 'Quartermaster', accent: '#e4d2fa' },
  pell: { name: 'Pell', role: 'Deck security', accent: '#ff7cc8' },
};

export interface CastMember { key: CastKey; who: WalkerId; faction: FactionId | null; area: string; range: [number, number]; speed: number }

/** Everyone aboard who is not a player, and where they are right now. */
export function castFor(s: GameState): CastMember[] {
  const c = ctxOf(s), k = s.phase.kind;
  const at = (key: CastKey, area: string, a: number, b: number, speed = 38): CastMember => ({ key, who: key as WalkerId, faction: FACTION_OF[key] ?? null, area, range: [a, b], speed });
  const out: CastMember[] = [
    at('kite', k === 'explore' ? 'concourse' : 'council', k === 'explore' ? 420 : 260, k === 'explore' ? 640 : 420, 50),
    at('bram', 'engineering', 90, 480),
    at('dov', 'quarters', 320, 460),
    at('pell', 'concourse', 700, 980, 46),
  ];
  if (aliensAboard(c)) {
    // The visitors aboard: in the garden, the crew ring, the observatory.
    out.push(at('oru', 'garden', 200, 460, 24));
    out.push(at('nim', c === 'O2' ? 'lower' : 'garden', c === 'O2' ? 520 : 80, c === 'O2' ? 760 : 300, 30));
  }
  // The visitors' envoy, come to demand justice after the attack.
  if (c === 'O1') out.push(at('lumen', 'observatory', 120, 420, 26));
  // AI envoys: out and about between councils (go and find them), at the table otherwise.
  const spots: Record<FactionId, [string, number, number][]> = {
    concord: [['concourse', 600, 760], ['observatory', 160, 300]],
    vanta: [['bridge', 380, 560], ['engineering', 380, 640]],
    halcyon: [['observatory', 300, 560], ['concourse', 120, 300]],
    freehold: [['bridge', 160, 360], ['lower', 300, 520]],
    archive: [['concourse', 220, 400], ['garden', 300, 520]],
  };
  const step = stepOf(s);
  for (const seat of s.seats) {
    if (seat.playerId) continue;
    const sp = ENVOY_OF[seat.faction];
    const i = FACTION_IDS.indexOf(seat.faction);
    if (k === 'explore') { const [a, x0, x1] = spots[seat.faction][(step + i) % 2]; out.push(at(sp, a, x0, x1, 34)); }
    else out.push(at(sp, 'council', 140 + i * 70, 160 + i * 70, 20));
  }
  return out;
}

// ---------------------------------------------------------------------------- talk

export interface Memory { talks: Partial<Record<string, number>> }

/** A guess at what an AI envoy will vote, from what it lets slip (its real intention stays secret). */
export function guessLean(s: GameState, f: FactionId): OptionId | null {
  const d = currentDecision(s);
  if (!d) return null;
  const copy = JSON.parse(JSON.stringify(s)) as GameState;
  copy.rng = (s.seed ^ (stepOf(s) * 7919) ^ (f.length * 104729)) | 0;
  return aiChoice(copy, f, d);
}

const short = (f: FactionId) => FACTIONS[f].short;
const pick = <T,>(xs: T[], n: number) => xs[n % xs.length];

/** What the crew (and the visitors aboard) say. Each sees the situation from somewhere different. */
export function crewTalk(key: CastKey, s: GameState, _me: FactionId, mem: Memory): string[] {
  const n = mem.talks[key] ?? 0;
  mem.talks[key] = n + 1;
  const c = ctxOf(s);
  const hello: Partial<Record<CastKey, string>> = {
    kite: 'Oh, hello! I\'m KITE. I run the ship, mostly, and I keep the council\'s minutes. Please don\'t ask me how I feel about the minutes.',
    bram: 'Bram Okonkwo, chief engineer. Mind the conduit on your left. It bites.',
    dov: 'I\'m Dov, the quartermaster. If you\'re hungry there\'s soup, and if you\'re not hungry there\'s still soup.',
    pell: 'Pell, deck security. Keep your hands where I can see them and we\'ll get along fine.',
    oru: 'Hrrm. You walk loudly, young one. Sit, if you want. We are never in a hurry.',
    nim: 'Oh! Hello. I\'m Nim. I keep the garden. I think the garden also keeps me.',
    lumen: '...we have been watching your light for a long time, envoy...',
  };
  const L: Partial<Record<CastKey, Partial<Record<Ctx, string[][]>>>> = {
    kite: {
      '2A': [['Ten years since we let them in. The question in front of the council now is how we all live together. You can take your seat whenever you\'re ready. Nobody\'s rushing you.'],
        ['Talk to the crew, and to Oru in the garden. If you want to change an envoy\'s mind, find them before the session starts.'],
        ['I hear everything said in the halls, by the way. So does everyone else. Say it out loud if you mean it.']],
      '2B': [['Ten years since we sent them away. Now every faction wants the same handful of worlds. Take your seat when you\'re ready.'],
        ['Find the other envoys before the session. A pledge made in a corridor counts just as much as one made at the table. It\'s only checked when the votes come out.'],
        ['The telescope in the observatory shows the claims as they stand. It\'s rather a lot of colours.']],
      O1: [['Three hundred years. I\'ve kept every set of minutes. The attack was this morning. The council meets as soon as you\'re all seated.'], ['Lumen is aboard, in the observatory. I\'d listen to them, if I were you. I\'m not you, so I\'ll listen for both of us.']],
      O2: [['I have kept this ship running for three hundred years, and I have never been afraid aboard it until today.'], ['The council meets in the chamber. I don\'t know what it can decide any more, but it\'s meeting.']],
      O3: [[`Three hundred years of separate territories, and shared everything else. ${powerName(s)} has been busy, though. The council meets as soon as you\'re all seated.`], ['Before you sit: there\'s territory to be earned aboard. The helm, the reactor and the seed trays all have work your faction can claim. Each job is worth influence.']],
      O4: [['Space is armed to the teeth, and this ship is one of the last neutral places left in it. The council meets as soon as you\'re all seated.'], [`${powerName(s)} holds the largest empire there is. Everyone else holds what they can. I would hold on to your influence, if I were you. It may decide who lives.`]],
    },
    bram: {
      '2A': [['Two of my best fitters are visitors now. They can hear a bearing going bad from three decks away.', 'Mind you, half the crew still won\'t share a lift with them.'],
        ['That relay cabinet carries every vote from the chamber. If you ever see the panel open, come and find me.']],
      '2B': [['Every faction wants this ship\'s reactor specs now. Very flattering. I\'ve said no to all of them.', 'If you ever see the relay panel open, come and find me. That cabinet carries every vote from the chamber.'],
        ['Vanta asked me how fast the Elysium could leave the border if it had to. I said I\'d have to check. I didn\'t check.']],
      O1: [['My grandmother fitted this reactor. Her apprentice was one of the visitors. Mine is too.', 'After this morning, though, I\'ve had to put a lock on the relay for the first time in a hundred years.']],
      O2: [['They\'ve taken the engine decks on half the stations in the system. Not this one. Not yet.', 'If they come for this one, I\'m not going to fight them. I\'m going to make tea and hope.']],
      O3: [['Parts from every territory, plans from every territory. Sharing technology was the best idea anyone ever had.', 'One of the colonies needs its reactor balanced, if you\'re after territory. The panel\'s right there.']],
      O4: [['Every faction\'s shipyard is working three shifts. Mine is the only engine room in the system that isn\'t building a warship.', 'If the fighting reaches this ship, I\'ll keep the lights on for whoever\'s left.']],
    },
    dov: {
      '2A': [['I had to learn eleven new recipes. Some of them want their soup cold. Some of them want it alive. I drew the line at alive.'],
        ['The mess is quieter than it used to be. People sit with their own sort. I keep moving the tables around, and they keep moving them back.']],
      '2B': [['Every faction sends its own cook now. I\'m not offended. I am, actually, a little bit offended.'],
        ['There are rumours in the mess that Halcyon already owns half the asteroids it\'s claiming. Rumours in the mess are right about half the time.']],
      O1: [['My family has fed this council for nine generations. My great-great-something started the soup.', 'The mixed tables were always the loudest in here. Tonight nobody\'s talking.']],
      O2: [['Half the ration lines on Earth are run by them now. The other half are run by people who used to run this ship.', 'I\'m still making soup. Somebody has to.']],
      O3: [['The soup has spices from every territory in it. Seven of them. Possibly too many.', 'The little civilizations out past the belt send the best ones. They run themselves out there, and their cooking shows it.']],
      O4: [['Rations are tight. Every ship in the system is feeding soldiers first.', 'I\'m still making soup. Somebody has to.']],
    },
    pell: {
      '2A': [['There was a fight in the concourse last week. A human threw the first punch. I wrote it up, and I got letters about that.'],
        ['I\'ve doubled the watch on Engineering. That relay carries every vote in the chamber.']],
      '2B': [['Four factions\' security teams on one ship, and none of them talk to each other. I spend my days walking between them.'],
        ['Somebody has been walking the Engineering deck at odd hours. I\'d like to know who.']],
      O1: [['They tell me the attackers trained in the outer colonies. People already think I\'m going to start searching every human who walks past.', 'I\'m not going to do that. Probably not.']],
      O2: [['The ship\'s neutral. That\'s the only reason we\'re still flying our own flag.', 'If the council can\'t hold this room, I\'ll hold the doors myself. That\'s all I\'ve got left.']],
      O3: [[`${powerName(s)} has new bases on three planets nobody was guarding. They\'re calling them weather stations. Weather stations don\'t have gun ports.`]],
      O4: [['Two of the weaker factions\' security teams stopped talking to me last week. Then they started talking to each other.', 'Something is about to happen. I\'d like to be standing somewhere else when it does.']],
    },
    oru: {
      '2A': [['We were told this land, and then we needed a little more. In our language, those are the same sentence. I am learning that in yours they are not.'],
        ['Some of your people have been very kind to us. Some of them throw things. We are trying to remember the kind ones.']],
      O1: [['My grandmother sat in this garden when your council made us equal. I have her chair.', 'Some of yours are afraid they are disappearing into us. We are not trying to swallow anyone. I don\'t know how to make them believe that.']],
      O2: [['Hrrm. You want to know if I knew. I knew. All of us knew, for a very long time.', 'You held us for generations. You can\'t be surprised that we learned to hold things too.']],
    },
    nim: {
      '2A': [['Your air is very dry. I mist myself every hour. People stare at me, but I\'d rather be stared at than crack.'],
        ['There\'s a march on Earth today. Someone sent me a picture of a sign. It had a drawing of me on it, and it wasn\'t a kind drawing.']],
      O1: [['I\'m a quarter human, on my mother\'s side. Nobody believes me until I sneeze.']],
      O2: [['They told us to stay below decks until the council decides something. Who told you? I can\'t say.']],
    },
    lumen: {
      O1: [['...we have lived three hundred years among you. we asked once for very little. we ask now for justice...'], ['...what you decide will tell us what kind of people we live among...']],
    },
  };
  const out: string[] = [];
  if (n === 0 && hello[key]) out.push(hello[key]!);
  const pool = L[key]?.[c];
  if (pool) out.push(...pick(pool, n));
  else out.push('...');
  return out;
}

/** What an AI envoy says when you find them, and which way they are leaning. */
export function envoyTalk(sp: Speaker, f: FactionId, s: GameState, me: FactionId, mem: Memory): { lines: string[]; lean: OptionId | null } {
  const n = mem.talks[sp] ?? 0;
  mem.talks[sp] = n + 1;
  const t = s.trust[f][me];
  const greet: Partial<Record<Speaker, string>> = {
    varga: `${short(me)}. Good, I was hoping to catch you before the session. I've read your file. It's thinner than I'd like.`,
    halloran: 'You\'re standing in my light, envoy. Say what you came to say.',
    quill: 'Chairman Quill. Delighted, probably. Everything has a price, including this conversation, but I\'ll put it on your tab.',
    ilse: 'Captain Marr, the Freehold. Make it quick. I\'ve got a shuttle full of angry miners waiting for me to call them back.',
    tamsin: 'Archivist Reyes. Don\'t mind the notebook. I write everything down. It\'s nothing personal.',
  };
  const lines: string[] = [];
  if (n === 0 && greet[sp]) lines.push(greet[sp]!);
  const mood = t >= 2 ? `You've been straight with ${short(f) === 'ARCHIVE' ? 'the Archive' : 'us'}. I've noticed.` : t <= -2 ? 'I haven\'t forgotten what you did. Don\'t expect me to.' : null;
  const lean = s.phase.kind === 'explore' ? guessLean(s, f) : null;
  const d = currentDecision(s);
  if (!lean || !d) {
    lines.push(mood ?? (outcomeNo(s.path) === 2 ? 'I don\'t know what the council can do any more. I\'m going to the chamber anyway.' : 'The council will sit soon. Everyone\'s circling.'));
    return { lines, lean: null };
  }
  const label = optionOf(d, lean).label.toLowerCase();
  const view: Record<FactionId, Partial<Record<string, string>>> = {
    concord: { rights: 'Nine cities had marches this week. And every one of those marchers votes.', space: 'Everybody wants to lead humanity into space. Nobody wants to be the first one to say how.', final1: 'Three hundred years of living together, and a handful of people tried to undo it in a single morning.', final3: 'We shared everything for three hundred years. Now somebody is building bases on planets nobody was guarding.', final4: 'There is a coalition and there is an empire, and the Concord has friends in both. I hate this.' },
    vanta: { rights: 'That settlement crossed a line. A real one, on a real map. Lines are how my job works.', space: 'My fleet can hold any rock you point at. What I want to know is who\'s pointing.', final1: 'Somebody planned this, and somebody paid for it. I want names.', final3: 'Bases on unprotected planets. I know exactly what that is, because it\'s what I would do.', final4: 'An uprising is a war that hasn\'t admitted it yet. I want to know which side of the line I\'m standing on.' },
    halcyon: { rights: 'The visitors make up eleven percent of my workforce. I\'d rather keep them, and I\'d rather keep them calm.', space: 'Every asteroid in the belt is somebody\'s quarterly target. Mine, mostly.', final1: 'The markets fell eight percent this morning. People always think I\'m joking when I say that.', final3: 'One owner of every market. My accountants are delighted. My strategists are terrified.', final4: 'Wars are bad for business, except the ones you win quickly. This one won\'t be quick.' },
    freehold: { rights: 'That settlement is right next to ours. My people see it every day, and the people deciding this never will.', space: 'The colonies were out here before anyone thought space was worth fighting over.', final1: 'They\'re saying the attackers came from the colonies. Some of them did. That doesn\'t mean all of us did.', final3: 'The planets they\'re taking are the ones next to ours. Unprotected, they call them. We call them neighbours.', final4: 'Half the coalition is colonies that lost their land. I don\'t blame them for wanting it back.' },
    archive: { rights: 'Every civilization in the record has faced this question. Most of them got it wrong.', space: 'The records are clear about what races like this tend to become.', final1: 'Three hundred years of shared history. I have all of it. I never thought I\'d be reading it as evidence.', final3: 'The record shows how every dominant power in history began. Quietly, with a few bases nobody was watching.', final4: 'Every empire in the record faced a night like this one. Very few of them survived it unchanged.' },
  };
  const k = d;
  const v = view[f][k];
  if (v) lines.push(v);
  const voice: Record<FactionId, string> = {
    concord: `Between us? I'm leaning towards "${label}". Unless someone gives me a good reason not to.`,
    vanta: `I'll vote "${label}". Anyone who disagrees can explain it to my fleet.`,
    halcyon: `My board would like me to vote "${label}". My board is very persuasive.`,
    freehold: `The colonies want "${label}". I haven't heard anything yet that changes my mind.`,
    archive: `My notes point towards "${label}". I could be wrong. I'd like to be told how.`,
  };
  lines.push(voice[f]);
  if (mood) lines.push(mood);
  return { lines, lean };
}

/** Who stands where in the chamber, by seat. */
export const WALKER_OF = (f: FactionId) => ENVOY_OF[f] as WalkerId;

// ---------------------------------------------------------------------------- things aboard

export type SpotUse =
  | { kind: 'text'; title: string; lines: string[] }
  | { kind: 'seat' } | { kind: 'tamper' } | { kind: 'intercept' } | { kind: 'telescope' }
  /** Outcome 3: a job aboard that earns your faction territory. */
  | { kind: 'task'; id: string; title: string; ask: string; done: string };

export function useSpot(area: string, id: string, s: GameState, me: FactionId, priv: PrivateView | null): SpotUse {
  const T = (title: string, ...lines: string[]): SpotUse => ({ kind: 'text', title, lines: lines.filter(Boolean) });
  const k = s.phase.kind, c = ctxOf(s), d = currentDecision(s);
  const scheming = k === 'explore' && !!d;
  const year = stepOf(s) === 3 ? 2550 : stepOf(s) === 2 ? 2250 : 2240;
  const record = s.outcomes.map((o) => `${DECISIONS[o.decision].year} · ${DECISIONS[o.decision].title}: the council voted to ${optionOf(o.decision, o.result).label.toLowerCase()}.`);
  const job = TASKS[`${area}.${id}`];
  if (job && c === 'O3' && k === 'explore' && !s.tasks[me]?.includes(`${area}.${id}`)) return { kind: 'task', id: `${area}.${id}`, ...job };
  switch (`${area}.${id}`) {
    case 'council.seat': return k === 'explore' ? { kind: 'seat' } : T('YOUR SEAT', `${FACTIONS[me].name}, carved into the armrest.`);
    case 'engineering.relay': return scheming && !priv?.used.includes('tamper') ? { kind: 'tamper' } : T('COUNCIL RELAY', 'Every vote cast in the chamber runs through this cabinet.', priv?.used.includes('tamper') ? 'The panel you opened has been screwed shut again.' : 'The access panel is sealed.');
    case 'bridge.comms': return scheming && !priv?.used.includes('intercept') ? { kind: 'intercept' } : T('COMMS ARRAY', 'Every faction\'s traffic home passes through here, encrypted. Mostly.', priv?.used.includes('intercept') ? 'Someone has changed the keys since you were last here.' : '');
    case 'observatory.telescope': return stepOf(s) > 1 ? { kind: 'telescope' } : T('TELESCOPE', 'Grown hulls carrying 2,240 lifeforms, holding just outside the markers.');
    case 'concourse.plaque': return T('DEDICATION', 'THE ARK ELYSIUM. Neutral ground at the edge of human space.', c === 'O2' || c === 'O4' ? 'Someone has scratched underneath it: "still?"' : 'Someone has scratched underneath it: "for now".');
    case 'concourse.notices': return T(`NOTICE BOARD · ${year}`, ...({
      '2A': ['WELCOME, NEW CREW. Translation lenses are available from the quartermaster. (Dov)', 'Handwritten, half torn off: "SEND THEM BA—"'],
      '2B': ['FACTION TEAMS: please keep to your assigned decks. (Pell)', 'A Halcyon advert: "THE BELT IS OPEN FOR BUSINESS. YOURS, IF YOU\'RE QUICK."'],
      O1: ['MIXED-CREW SOCIAL, THURSDAY. (Cancelled.)', 'A printed flyer: "WHO ARE WE NOW? ASK YOURSELF." There\'s a boot print on it.'],
      O2: ['ALL CREW: REMAIN ABOARD UNTIL FURTHER NOTICE. (KITE)', 'Someone has pinned up a list of names. You don\'t read it all the way to the end.'],
      O3: ['TERRITORY OFFICE: jobs at the helm, the reactor and the seed trays earn your faction new land. One claim per job, per faction.', 'Underneath, in pencil: "who\'s building on the unguarded ones?"'],
      O4: ['ALL CREW: REMAIN ABOARD UNTIL FURTHER NOTICE. (KITE)', 'A conscription notice from every faction, pinned one on top of the other.'],
      '': ['The council convenes in the main chamber. Soup in the crew mess. (Dov)'],
    } as Record<Ctx, string[]>)[c]);
    case 'concourse.archive': return T('COUNCIL ARCHIVE', ...(record.length ? record : ['No decisions recorded yet.']));
    case 'bridge.helm': return T('HELM', c === '2B' || c === 'O3' ? 'Holding station on the border. Four faction patrols on the plot, all keeping their distance.' : c === 'O4' ? 'Holding station. Two fleets on the plot, gathering on opposite sides of the system.' : c === 'O2' ? 'Holding station. Alien warships on the plot. They haven\'t hailed us.' : 'Holding station on the border. Traffic in and out of human space is heavy and normal.');
    case 'bridge.log': return T('CAPTAIN\'S LOG', 'Day 1, 2240. The envoys arrived. Varga brought paperwork, Halloran brought a bodyguard and Quill brought a lawyer.', ...record);
    case 'council.rose': return T('THE ROSE WINDOW', 'Five petals for five factions.', aliensAboard(c) ? 'Somebody has added a sixth petal in paint. It\'s been there long enough that nobody remembers who did it.' : 'One petal is a slightly different colour. Nobody agrees which one.');
    case 'observatory.bench': return T('THE BENCH', 'You sit. Space goes on doing what it does. For a moment nothing needs deciding.');
    case 'lower.hatch': return T('SHUTTLE BAY', aliensAboard(c) ? 'A visitor shuttle is docked inside, humming softly. Its hull is warm to the touch.' : 'Four faction shuttles are docked inside, parked as far from each other as the bay allows.');
    case 'lower.mural': return T('THE MURAL', ...({
      '2A': ['A painting of human and visitor hands, reaching for each other. It\'s been finished recently. Somebody has already scrawled over one corner of it.'],
      '2B': ['A painted map of human space, with five colours fighting over the edges.'],
      O1: ['Three hundred years of hands, painted over and over each other. You can\'t tell any more which ones are human.'],
      O2: ['The mural has been painted over in grey. Through the grey, you can still see the outline of a hand.'],
      O3: ['A map of the territories, every one a different colour. Somebody has painted one colour creeping into the others.'],
      O4: ['A map of space, painted over in one empire\'s colour. Small hands have scratched their own colours back in at the edges.'],
      '': ['Blank. The paint is fresh.'],
    } as Record<Ctx, string[]>)[c]);
    case 'quarters.bunk': return T('YOUR BUNK', 'It\'s narrow and clean, and the pillow has the ship\'s crest on it.');
    case 'quarters.mess': return T('MESS TABLE', 'A pot of soup that never seems to get any emptier.', c === 'O2' || c === 'O4' ? 'Half the bowls are untouched.' : 'Someone has carved five initials into the table. Somebody else has added a sixth.');
    case 'quarters.letters': {
      const ob = priv ? OBJECTIVES[priv.objective] : null;
      return T(`MESSAGES · FROM ${FACTIONS[me].home.toUpperCase()}`, ob ? `SEALED ORDERS: "${ob.title}." ${ob.brief}` : '', ...(priv?.intel ?? []).map((i) => `NOTE: ${i}`));
    }
    case 'engineering.reactor': return T('REACTOR', 'It hums at a pitch you can feel in your teeth.');
    case 'engineering.desk': return T('WORKBENCH', 'Bram\'s bench. A half-built music box, three spanners and a cup of tea that went cold a long time ago.');
    case 'garden.window': return T('THE ROUND WINDOW', c === '2B' || c === 'O3' || c === 'O4' ? 'Out there are the worlds everyone is claiming. Up close they just look like rocks.' : 'Earth, small and blue. Somewhere down there, people are deciding what to think of all this.');
    case 'garden.seedlings': return T('SEED TRAYS', aliensAboard(c) ? 'Human seedlings and visitor seedlings, sharing one tray. The visitor ones lean towards the human ones.' : 'Seed trays, labelled in five factions\' handwriting.');
    case 'garden.pond': return T('THE STILL POOL', 'If you look into it for long enough, your reflection looks back.');
  }
  return T('...', 'Nothing more to see here.');
}

/** The situation, as the telescope shows it (replays the time-jump beats). */
export const telescopeBeats = (s: GameState) => jumpBeats(s, stepOf(s)).map((b) => ({ ...b, title: undefined }));
