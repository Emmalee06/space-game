import { FACTIONS } from './factions';
import type { DecisionId, FactionId, GameState, Line, OptionId, Path, Speaker, Step } from './types';

/**
 * FIRST CONTACT: the decision tree, and every word of it.
 *
 * The tree is the source of truth. Each decision node is its own entry, even
 * where two nodes share options (the final crises of Outcome 1 and Outcome 3),
 * so branches are never merged. Outcomes 2 and 4 have no final decision: the
 * tree leaves them unwritten, and so does the game.
 *
 * Writing rules: characters talk like people, and an option never says what
 * it will cause. Consequences are only shown after the vote.
 */

export type SceneId = 'galaxy' | 'exterior' | 'arrival' | 'city' | 'frontier';

/** One shot of a cinematic: a scene (and its mode), then a caption or a line. */
export interface Beat { scene: SceneId; mode?: string; text?: string; who?: Speaker; title?: string }

export interface OptionDef {
  id: OptionId;
  label: string;
  /** What the choice is, without its consequences. */
  desc: string;
  /** Words that, said in chat, mean you back this option. */
  words: RegExp;
}

export interface DecisionDef {
  id: DecisionId;
  step: Step;
  year: number;
  title: string;
  /** The question on the voting screen. */
  question: string;
  options: [OptionDef, OptionDef];
}

const W = (s: string) => new RegExp(`\\b(?:${s})`, 'gi');

const FINAL_OPTIONS: [OptionDef, OptionDef] = [
  { id: 'punish', label: 'PUNISH THE ATTACKERS', desc: 'Hold the extremists accountable.', words: W('punish|justice|accountab|arrest|prosecut|trial|jail|prison|charge them|make them pay') },
  { id: 'peace', label: 'PROTECT THE FRAGILE PEACE', desc: 'Avoid any further conflict.', words: W('peace|calm|de-?escalat|forgive|let it go|stand down|no more (?:blood|fighting|conflict)|protect the peace|keep the peace|avoid') },
];

export const DECISIONS: Record<DecisionId, DecisionDef> = {
  contact: {
    id: 'contact', step: 1, year: 2240, title: 'THE ARRIVAL',
    question: 'How should humanity respond?',
    options: [
      { id: 'accept', label: 'ACCEPT THE ALIENS', desc: 'Allow them to enter human territory and begin establishing relations with humanity.', words: W('accept|welcome|let (?:them|em|\'em) in|allow|open (?:the )?(?:door|border)|invite|relations') },
      { id: 'reject', label: 'REJECT THE ALIENS', desc: 'Refuse their arrival and deny them access to human territory.', words: W('reject|refuse|deny|keep (?:them|em|\'em)? ?out|turn (?:them|em|\'em)? ?away|send (?:them|em|\'em)? ?(?:away|back|home)|close (?:the )?(?:door|border)|shut (?:the )?(?:door|border)') },
    ],
  },
  rights: {
    id: 'rights', step: 2, year: 2250, title: 'LIVING TOGETHER',
    question: 'How should humans and aliens live together?',
    options: [
      { id: 'equal', label: 'GIVE ALIENS EQUAL RIGHTS', desc: 'Recognise aliens as equal members of society, with the same rights and opportunities as humans.', words: W('equal|equality|same rights|rights|citizen|free them|freedom') },
      { id: 'control', label: 'KEEP ALIENS UNDER HUMAN CONTROL', desc: 'Maintain human authority over alien communities and restrict their independence and political influence.', words: W('control|restrict|contain|oversight|authority|in line|on a leash|limit them|keep them under') },
    ],
  },
  space: {
    id: 'space', step: 2, year: 2250, title: 'THE RACE FOR SPACE',
    question: 'How should factions gain control of space?',
    options: [
      { id: 'cooperate', label: 'COOPERATE AND DIVIDE TERRITORY', desc: 'Establish agreements between factions, divide the planets between them, and allow trade and travel across every border.', words: W('cooperat|co-operat|divide|share|split|treaty|treaties|agreement|trade|together|partition|deal') },
      { id: 'compete', label: 'COMPETE FOR DOMINANCE', desc: 'Put your own faction\'s power first and compete with the others for control of space.', words: W('compet|dominat|dominance|take (?:it|them|everything)|conquer|race them|win it|strongest|grab') },
    ],
  },
  final1: { id: 'final1', step: 3, year: 2550, title: 'THE ATTACK', question: 'The alien government demands justice. What does the council do?', options: FINAL_OPTIONS },
  final3: { id: 'final3', step: 3, year: 2550, title: 'THE ATTACK', question: 'The alien government demands justice. What does the council do?', options: FINAL_OPTIONS },
};

export const optionOf = (d: DecisionId, o: OptionId) => DECISIONS[d].options.find((x) => x.id === o)!;

/** Which outcome of Scenario 3 a path leads to (1-4), once Decision 2 is made. */
export function outcomeNo(p: Path): 1 | 2 | 3 | 4 | null {
  if (p.second === 'equal') return 1;
  if (p.second === 'control') return 2;
  if (p.second === 'cooperate') return 3;
  if (p.second === 'compete') return 4;
  return null;
}

/** The decision put to the council at a step, given the path so far. null = the tree has no decision here. */
export function decisionAt(s: { path: Path }, step: Step): DecisionId | null {
  if (step === 1) return 'contact';
  if (step === 2) return s.path.contact === 'accept' ? 'rights' : 'space';
  const o = outcomeNo(s.path);
  return o === 1 ? 'final1' : o === 3 ? 'final3' : null;
}

/** The second decision's branch letter, for the record. */
export const branchOf = (p: Path) => (p.contact === 'accept' ? 'A' : p.contact === 'reject' ? 'B' : null);

// --------------------------------------------------------------------------- chat → stance

const NEGATION = /\b(?:not|don'?t|do not|never|no|against|stop|won'?t|shouldn'?t|can'?t|cannot)\b[^.!?]{0,14}$/i;

/**
 * What a line of chat argues for in this decision, if anything. Plain words
 * count ("let them in", "equal rights", "keep the peace"); a negation just
 * before a phrase flips it ("don't let them in" argues to reject).
 */
export function stanceOf(text: string, d: DecisionId): OptionId | null {
  const [a, b] = DECISIONS[d].options;
  const score: Record<string, number> = { [a.id]: 0, [b.id]: 0 };
  for (const [o, other] of [[a, b], [b, a]] as const) {
    for (const m of text.matchAll(o.words)) {
      const before = text.slice(Math.max(0, (m.index ?? 0) - 24), m.index);
      if (NEGATION.test(before)) score[other.id] += 1; else score[o.id] += 1;
    }
  }
  if (score[a.id] === score[b.id]) return null;
  return score[a.id] > score[b.id] ? a.id : b.id;
}

// --------------------------------------------------------------------------- cinematics

/** 2240. The arrival, before the first council. */
export function introBeats(f: FactionId): Beat[] {
  const d = FACTIONS[f];
  return [
    { scene: 'galaxy', title: '2240', text: 'In 2240, humanity has spread from the Moon to the edge of the Kuiper belt. In all that distance, it has never met anyone.' },
    { scene: 'arrival', mode: 'approach', text: 'Three days ago, thirty-one vessels crossed the outer markers and stopped just short of human territory. They look grown rather than built, and they carry several kinds of life nobody can name.' },
    { scene: 'arrival', who: 'lumen', text: '...we are many kinds, travelling together. we have come a very long way. we would like to come closer...' },
    { scene: 'arrival', text: 'That is the whole of their message. Their intentions are unknown, and Earth wants an answer.' },
    { scene: 'exterior', text: `Humanity's five factions keep envoys aboard the ark Elysium, at the border. You are ${d.envoyName}, envoy of ${d.name}, and the council is waiting for you.` },
  ];
}

/** The time jump and situation that opens Scenario 2 or 3 (shown before walking the ship). */
export function jumpBeats(s: GameState, step: Step): Beat[] {
  if (step === 2 && s.path.contact === 'accept') return [
    { scene: 'city', mode: 'mixed', title: 'TEN YEARS LATER · 2250', text: 'Ten years on, the aliens live among us: in our cities, on our stations, in the flat across the hall.' },
    { scene: 'city', mode: 'mixed', text: 'Some of them have made real friends among us. Others are struggling: our air is too dry for some of them, and our cities are far too loud for most.' },
    { scene: 'city', mode: 'overflow', text: 'Outside one city, an alien settlement has spread well beyond the land it was permitted, and it is still growing.' },
    { scene: 'city', mode: 'protest', text: 'In more cities every month, people are marching against the growing alien presence. How should humans and aliens live together?' },
  ];
  if (step === 2) return [
    { scene: 'frontier', mode: 'race', title: 'TEN YEARS LATER · 2250', text: 'Ten years on, the visitors are a story people tell their children. Humanity has gone back to spreading out.' },
    { scene: 'frontier', mode: 'race', text: 'Every faction is racing for the same places: the ice moons, the metal-rich asteroids, the few rocks worth building a city on.' },
    { scene: 'frontier', mode: 'race', text: 'Claims overlap. Patrols shadow each other through the belt. Each faction intends to become the most powerful civilization in space.' },
    { scene: 'frontier', mode: 'race', text: 'Nobody has fired a shot yet, but every faction has quietly counted its ships. So the question is how space will be won.' },
  ];
  const o = outcomeNo(s.path);
  const title = 'THREE HUNDRED YEARS LATER · 2550';
  if (o === 1) return [
    { scene: 'city', mode: 'flourish', title, text: 'Three hundred years after first contact, humans and aliens share one society.' },
    { scene: 'city', mode: 'flourish', text: 'Both have the same rights and the same opportunities. Mixed communities have flourished, and nobody alive remembers it any other way.' },
    { scene: 'city', mode: 'protest', text: 'But some humans fear they are losing their cultural identity, and every year they say so a little louder.' },
  ];
  if (o === 2) return [
    { scene: 'city', mode: 'control', title, text: 'For generations, the aliens have lived under human control. They have been denied their independence the whole time.' },
    { scene: 'city', mode: 'control', text: 'In secret, they have been building their own military power.' },
    { scene: 'city', mode: 'rebellion', text: 'Now an alien rebellion has begun.' },
  ];
  if (o === 3) return [
    { scene: 'frontier', mode: 'divided', title, text: 'Three hundred years on, humanity\'s factions each govern their own planetary territory.' },
    { scene: 'frontier', mode: 'divided', text: 'Trade and travel between the territories continue, and for a long time that was enough.' },
    { scene: 'frontier', mode: 'fraying', text: 'But the old agreements are breaking down, one clause at a time, and the trust between factions is slowly disappearing.' },
  ];
  // Outcome 4. The tree gives this branch the same consequence text as Outcome 2.
  return [
    { scene: 'city', mode: 'control', title, text: 'Aliens have lived under human control for generations.' },
    { scene: 'city', mode: 'control', text: 'In secret, they have built their own military power.' },
    { scene: 'city', mode: 'rebellion', text: 'An alien rebellion has begun.' },
  ];
}

/** What the council hears when the session opens. For step 3, this is the final crisis. */
export function councilOpening(s: GameState, step: Step): { lines: Line[]; view: SceneId; mode: string } {
  if (step === 1) return {
    view: 'arrival', mode: 'approach',
    lines: [
      { who: 'kite', text: 'Thank you for coming so quickly. The visitors are holding just outside our territory. Their hulls read as something like coral. If they carry weapons, they aren\'t any kind we recognise, which isn\'t the same as carrying none.' },
      { who: 'kite', text: 'They have asked to come in. Nobody in this room has ever had to answer a question like that, and I\'m afraid it falls to you.' },
    ],
  };
  if (step === 2 && s.path.contact === 'accept') return {
    view: 'city', mode: 'protest',
    lines: [
      { who: 'kite', text: 'Welcome back. The settlement outside the city grew again overnight, and there were marches in nine cities this morning.' },
      { who: 'oru', text: 'Hrrm. You are going to decide what we are. We would rather have been asked, but we understand that is not how it works here. Not yet.' },
    ],
  };
  if (step === 2) return {
    view: 'frontier', mode: 'race',
    lines: [
      { who: 'kite', text: 'Welcome back. Since the last session there have been four new overlapping claims, and one very close call near Callisto.' },
      { who: 'kite', text: 'Every faction at this table wants to lead humanity into space. What you have to decide is how you go about it.' },
    ],
  };
  const o = outcomeNo(s.path);
  if (o === 1 || o === 3) return {
    view: 'city', mode: 'attack',
    lines: [
      { who: 'kite', text: 'I\'m sorry to open the session with this. There\'s been an attack.' },
      { who: 'kite', text: 'A human extremist group has attacked an alien diplomatic centre. We don\'t have casualty figures yet. I\'m not sure I want them.' },
      { who: 'lumen', text: o === 1 ? '...we have lived beside you for three hundred years. we demand justice. we will be watching what this council does next...' : '...our people were in that building. our government demands justice. we will be watching what this council does next...' },
      { who: 'kite', text: 'The alien government demands justice. The council has to answer them.' },
    ],
  };
  return {
    view: 'city', mode: 'occupied',
    lines: [
      { who: 'kite', text: 'I don\'t know how to say this gently, so I won\'t try. Humanity has lost control.' },
      { who: 'kite', text: 'Some humans have lost their rights and their freedom. Some have been forced into labour. Others were killed during the occupation.' },
    ],
  };
}

/** The tree's unwritten final decision (Outcomes 2 and 4). */
export const UNRESOLVED = {
  kicker: 'UNRESOLVED STORY DECISION',
  title: 'THIS ENDING HAS NOT BEEN WRITTEN',
  body: 'The decision tree has no final choice or outcome for this branch yet. The story stops here until its ending is decided.',
};

/** What the council's choice did, played after the votes are revealed. */
export function consequenceBeats(d: DecisionId, result: OptionId): Beat[] {
  switch (`${d}:${result}`) {
    case 'contact:accept': return [
      { scene: 'arrival', mode: 'accept', who: 'kite', text: 'Earth is sending the docking corridors now. They\'re moving. Slowly, like they\'re trying not to startle anyone.' },
      { scene: 'arrival', mode: 'accept', who: 'lumen', text: '...thank you. we will try to be good neighbours. we do not yet know what that means here, but we will learn...' },
      { scene: 'arrival', mode: 'accept', text: 'Humanity has accepted the aliens. They will enter human territory, and relations between the two begin.' },
    ];
    case 'contact:reject': return [
      { scene: 'arrival', mode: 'reject', who: 'kite', text: 'The refusal has been sent. They\'re holding position. No, wait. They\'re turning.' },
      { scene: 'arrival', mode: 'reject', who: 'lumen', text: '...we understand. we will remember that you answered us...' },
      { scene: 'arrival', mode: 'reject', text: 'Humanity has rejected the aliens. They are refused, and denied access to human territory.' },
    ];
    case 'rights:equal': return [
      { scene: 'city', mode: 'equal', text: 'Aliens are recognised as equal members of society, with the same rights and opportunities as humans.' },
      { scene: 'city', mode: 'equal', who: 'oru', text: 'Equal. Hrrm. It is a very small word for such a large thing. Thank you. I will try to deserve it, and so will my grandchildren.' },
    ];
    case 'rights:control': return [
      { scene: 'city', mode: 'control', text: 'Human authority over alien communities is maintained. Their independence and political influence are restricted.' },
      { scene: 'city', mode: 'control', who: 'oru', text: 'So. We live here, and you decide for us. I will not argue. I will only remember who voted for it.' },
    ];
    case 'space:cooperate': return [
      { scene: 'frontier', mode: 'cooperate', text: 'The factions sign agreements and divide the planets between them. Trade and travel stay open across every border.' },
      { scene: 'frontier', mode: 'cooperate', who: 'kite', text: 'Seven treaties signed in one afternoon. I\'m fairly sure that\'s a record. I\'m making it one.' },
    ];
    case 'space:compete': return [
      { scene: 'frontier', mode: 'compete', text: 'The agreements are abandoned. Each faction puts its own power first and competes with the others for control of space.' },
      { scene: 'frontier', mode: 'compete', who: 'kite', text: 'I\'ve stopped counting the warships. It wasn\'t helping me sleep, and I don\'t sleep.' },
    ];
    case 'final1:punish': return [
      { scene: 'city', mode: 'punish', text: 'The extremists are held accountable for the attack.' },
      { scene: 'city', mode: 'punish', text: 'Tensions escalate with the human population that supported them.' },
    ];
    case 'final1:peace': return [
      { scene: 'city', mode: 'peace', text: 'The council avoids any further conflict.' },
      { scene: 'city', mode: 'peace', text: 'Alien communities feel that justice has been denied.' },
    ];
    case 'final3:punish': return [
      { scene: 'city', mode: 'punish', text: 'The extremists are held accountable for the attack.' },
      { scene: 'city', mode: 'punish', text: 'Tensions escalate with those who oppose the decision.' },
    ];
    case 'final3:peace': return [
      { scene: 'city', mode: 'peace', text: 'The council avoids any further conflict.' },
      { scene: 'city', mode: 'peace', text: 'Alien communities feel that justice has been denied.' },
    ];
  }
  return [];
}

/** An ending's id (for "futures found") and its title on the end card. */
export function endingOf(p: Path): { id: string; title: string; line: string } {
  const o = outcomeNo(p);
  if (o === 2 || o === 4) return { id: `o${o}`, title: UNRESOLVED.title, line: UNRESOLVED.body };
  const f = p.final === 'punish' ? 'punish' : 'peace';
  const head = o === 1 ? 'Humans and aliens share one society.' : 'Humanity is divided into separate territories.';
  return {
    id: `o${o}-${f}`,
    title: f === 'punish' ? 'PUNISH THE ATTACKERS' : 'PROTECT THE FRAGILE PEACE',
    line: `${head} ${f === 'punish' ? 'The attackers were held accountable.' : 'The council chose to avoid further conflict.'}`,
  };
}
export const ENDING_IDS = ['o1-punish', 'o1-peace', 'o2', 'o3-punish', 'o3-peace', 'o4'];

// --------------------------------------------------------------------------- voices

/** What an AI envoy says in the chamber (or aboard) when it backs an option. */
export function aiStatement(f: FactionId, o: OptionId): string {
  const V: Record<FactionId, Record<OptionId, string>> = {
    concord: {
      accept: 'Earth didn\'t spend three centuries looking up at the sky so we could slam the door the first time somebody knocked. The Concord says let them in.',
      reject: 'I want to say yes. I do. But I answer to eleven billion people, and I can\'t tell them who these visitors are. Until I can, the Concord says no.',
      equal: 'Either they are people under our laws or they aren\'t, and I\'ve met too many of them to pretend they aren\'t. Equal rights. Write it down.',
      control: 'There are marches in nine cities. If we move faster than our own people, we lose them. Human authority, for now. For now.',
      cooperate: 'Draw the lines on a map and sign them. It\'s boring, it\'s slow, and it\'s how nobody gets shot. The Concord says divide it fairly.',
      compete: 'I hate this, but the others are already racing. If the Concord sits out, we\'re choosing to come last.',
      punish: 'If we let this slide, the next group will think it\'s allowed. They go to trial, in public, under our law.',
      peace: 'A trial right now lights a fuse I don\'t think we can put out. We hold the peace first and argue about justice after.',
    },
    vanta: {
      accept: 'Fine. Let them in where my fleet can see them. That\'s the only kind of welcome I\'ll sign.',
      reject: 'Thirty-one ships we can\'t read, and you want to wave them through? My answer is no, and I\'ll be giving it from the bridge of a carrier.',
      equal: 'Equal rights means equal responsibilities, including the uniform. If they\'ll stand a watch, they can have a vote.',
      control: 'A settlement that won\'t stay inside its own fence doesn\'t need more rights. It needs supervision. Keep them under human control.',
      cooperate: 'A treaty is a ceasefire with better stationery. Still, a ceasefire is cheaper than a war, and I\'ve priced both.',
      compete: 'Space goes to whoever holds it. Vanta intends to hold it. Anyone who disagrees is welcome to come and say so in person.',
      punish: 'Somebody bombed an embassy on our watch. You find them and you put them where they can\'t do it twice.',
      peace: 'If we put those people on trial now, half the colonies riot and my ships are the ones that get sent in. Hold the line. Keep it quiet.',
    },
    halcyon: {
      accept: 'A whole new civilization, with new markets, new materials and an entirely new customer base. I\'m sorry, was there a question? Accept.',
      reject: 'Contracts with strangers are expensive. Contracts with strangers who travel in coral are expensive and unreadable. I\'d pass.',
      equal: 'Equal citizens pay equal taxes and sign equal contracts. My lawyers already have the paperwork. Equal rights.',
      control: 'Stability is good for business, and so is a workforce that doesn\'t vote. I\'m only saying out loud what the board is thinking.',
      cooperate: 'Divide it up, open the borders and let the freighters run. Peace is the best trading partner I\'ve ever had.',
      compete: 'Halcyon already owns half the belt. Honestly, competing is just the easiest way to own the other half.',
      punish: 'Investors hate uncertainty. A public trial tells them the law still works. Punish them, loudly.',
      peace: 'A war is very bad for quarterly results. Keep it quiet, keep it calm and keep the trade lanes open.',
    },
    freehold: {
      accept: 'Out past Mars we take in anybody who can carry their own air. Let them in. They\'ll learn the rest the way we did.',
      reject: 'My people live out on the edge, where anything that comes in reaches us first. I won\'t open that door just to be polite. No.',
      equal: 'Half my crews are aliens now, and they pull the same shifts as everyone else. They get the same say. Equal.',
      control: 'That settlement is sitting on land the colonies were promised. Somebody has to draw the line, and it should be us.',
      cooperate: 'Give the colonies a real share, in writing, and the Freehold will sign. We\'re tired of being everybody\'s border.',
      compete: 'Nobody ever handed the colonies anything. We took it, and we\'ll keep taking it. The Freehold competes.',
      punish: 'Out where I come from, you blow up somebody\'s house and you answer for it. Same rule here.',
      peace: 'Make an example of them and you\'ll make a hundred more just like them. Leave it, and let it cool.',
    },
    archive: {
      accept: 'This is the most important thing that has ever happened to our species, and you\'re asking if we should look at it. Yes. Accept them.',
      reject: 'I want to study them more than anyone in this room does. That\'s exactly why I think we need to understand them before we let them in.',
      equal: 'Every record we have says the same thing: second-class citizens never stay quiet. Give them equal rights now, while it\'s still a gift.',
      control: 'We know so little about how their societies govern themselves. A period of human oversight would let us learn before we commit.',
      cooperate: 'Shared borders mean shared data, and that\'s how a species learns. The Archive supports dividing space by agreement.',
      compete: 'Competition does drive discovery, as much as I hate to admit it. The Archive will compete, and we will publish everything.',
      punish: 'History is very clear on this point. An atrocity left unanswered becomes a precedent. They have to stand trial.',
      peace: 'Every account of the last three centuries says this peace is fragile. A trial now could break it. Protect it first.',
    },
  };
  return V[f][o];
}

/** Council statements by a player, in their envoy's voice. */
export function playerStatement(f: FactionId, kind: 'back' | 'vouch' | 'distrust', d: DecisionId, option?: OptionId, target?: FactionId): string {
  const t = target ? FACTIONS[target].short : '';
  if (kind === 'back') return aiStatement(f, option!);
  const V: Record<FactionId, { vouch: string; distrust: string }> = {
    concord: { vouch: `${t} has been straight with me, which I can\'t say for everyone here. Listen to them.`, distrust: `I\'d read ${t}\'s fine print very carefully before I believed a word of it.` },
    vanta: { vouch: `${t} has a spine, which is rare in this room. I\'d stand behind them.`, distrust: `${t} is playing a longer game than they\'re admitting to. I can smell it from here.` },
    halcyon: { vouch: `${t} pays its debts on time. In my world, that\'s practically a love letter.`, distrust: `I\'ve seen ${t}\'s accounts. I wouldn\'t lend them a pen.` },
    freehold: { vouch: `${t} kept their word to the colonies once, back when it cost them something. That counts.`, distrust: `${t} talks like a friend and votes like a stranger. Watch their hands, not their mouth.` },
    archive: { vouch: `I\'ve checked ${t}\'s record, and it\'s consistent. That\'s the highest praise I know how to give.`, distrust: `${t}\'s public statements and their actual record don\'t match. I have the documents if anyone wants them.` },
  };
  void d;
  return V[f][kind];
}

/** How a faction's envoy takes the result, by whether they voted for it. */
export function reaction(f: FactionId, d: DecisionId, result: OptionId, agreed: boolean): string {
  const k = d === 'final1' || d === 'final3' ? 'final' : d;
  const R: Record<FactionId, Record<string, [string, string]>> = {
    concord: {
      contact: ['Good. Now comes the hard part, which is everything after this.', 'Then we\'ll do it your way. I hope history is generous about it.'],
      rights: ['It\'s the right call. It won\'t be the popular one for a while.', 'I\'ll carry it home. I won\'t pretend I\'m happy about it.'],
      space: ['Fine. The Concord will play by the result, and so will everyone else, I hope.', 'Noted. I\'m going to need a stronger drink and a larger fleet.'],
      final: ['It was the only answer I could have lived with.', 'I hope you\'re right. I truly do.'],
    },
    vanta: {
      contact: ['Sensible. For once.', 'On your heads, then. I\'ll be the one cleaning it up.'],
      rights: ['There. Was that so hard?', 'Fine. Vanta will remember who voted for this.'],
      space: ['Good. Now we find out who was serious.', 'The fleet will respect the vote. The fleet will also be watching.'],
      final: ['Right answer. Now let\'s see it carried out.', 'Then I hope you\'re all ready for what comes next.'],
    },
    halcyon: {
      contact: ['Splendid. I\'ll have the paperwork drafted by lunch.', 'Disappointing. But I\'ve priced in worse.'],
      rights: ['A sound decision. My shareholders thank you.', 'Hm. I\'ll have to restructure. Again.'],
      space: ['Excellent. That opens several very promising markets.', 'Well. I suppose losses are also a kind of learning.'],
      final: ['The markets will like that. I like that.', 'That\'s going to be expensive. For everyone. Mostly you.'],
    },
    freehold: {
      contact: ['Good. The colonies can live with that.', 'You lot never have to live on the edge. We do.'],
      rights: ['About time somebody said it out loud.', 'Easy to vote that way from a nice chair in the middle of the sky.'],
      space: ['That works for the Freehold.', 'The colonies won\'t forget this vote.'],
      final: ['Right. Now we see if it holds.', 'You\'ll be the ones explaining this to my people, not me.'],
    },
    archive: {
      contact: ['I\'ve been taking notes the whole time. This is going to be the first page.', 'I\'ll record it accurately. That\'s all I can promise.'],
      rights: ['History will be kind about this one. I\'d bet my archive on it.', 'I\'ll write it down. Someone will need to read it later.'],
      space: ['That\'s the answer the record supports. Thank you.', 'It\'s in the minutes now. Nothing can change that part.'],
      final: ['It was the honest answer. It might also be the hard one.', 'Then the record will show that I disagreed.'],
    },
  };
  void result;
  return R[f][k][agreed ? 0 : 1];
}
