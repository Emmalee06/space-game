import type { CharId, Scenario } from './characters';
import type { SectorId } from '../world/map';

/**
 * PLACEHOLDER STORY. The official script wasn't in the provided files, so the
 * two chapters below are kept deliberately small, built only from the overall
 * idea and the character/NPC sheet. Replace the text here when the script
 * arrives; the systems read everything from this file.
 */

export const SHIP_NAME = 'the Elysium';

/** Phase lengths in seconds. Total ≈ 5 minutes. */
export const TIMING = {
  intro: 26,
  explore: [90, 70] as const,
  council: 30,
  result: 13,
  ending: 40,
};

export type IntelId = 'evac' | 'article9' | 'range' | 'history' | 'ceres_letter' | 'colonies' | 'backdoor' | 'archive_code' | 'scope' | 'who_cut' | 'agenda';

/** Journal entries. Shown in your notes when you learn them. */
export const INTEL: Record<Exclude<IntelId, 'agenda' | 'who_cut'>, { title: string; text: string }> = {
  evac: { title: 'The warship', text: "It's an evacuation transport from Ceres carrying three thousand people. Its guns are live because it was fired on during the escape." },
  article9: { title: 'Article 9', text: 'Under the Ceres Accord, any ship inside grid range may be boarded "for inspection". Nobody has ever used it.' },
  range: { title: 'Range', text: 'If the grid fires, the ship fires back, and the Elysium is the closest target.' },
  history: { title: 'Last time', text: 'A ship sat outside the grid twice before. The first time ended in a treaty. The second ended in debris over Titan.' },
  ceres_letter: { title: 'Ceres', text: "Ceres's domes are failing. They've been asking for parts for two years. A letter says they're \"no longer in a position to wait\"." },
  colonies: { title: 'The colonies', text: 'Three outer colonies are building their own relays from spare parts. They don\'t want the council holding the switch.' },
  backdoor: { title: 'The relay console', text: 'Whoever holds the Relay Network can read every message that passes through it. It has been this way since launch.' },
  archive_code: { title: 'Old code', text: "The archive used to be a second security room. Its door still answers to the security console's old code." },
  scope: { title: 'Through the telescope', text: "The ship's engines keep turning toward the Elysium, then away. As if someone aboard can't decide." },
};

export interface BallotOption {
  id: string;
  label: string;
  /** Short consequence hint shown on the ballot. Keep it honest but incomplete. */
  hint: string;
  /** Only these characters see it (e.g. Negotiate). */
  chars?: CharId[];
  /** Only players who learned this intel see it. */
  needIntel?: IntelId;
  /** Effects if this option wins. */
  tension: number;
  /** Control for whoever holds this sector. */
  sectorBonus?: [SectorId, number];
  /** Control for every player who voted for it. */
  voterBonus?: number;
  /** Control for every player. */
  allBonus?: number;
  /** Control for players of these characters. */
  charBonus?: [CharId, number];
  /** Kind for agendas and the ending: was this force, talk, or something else? */
  kind: 'force' | 'talk' | 'law' | 'deal' | 'open' | 'hold';
  /** Cutscene lines after the vote. */
  outcome: string[];
  /** World flags set when this wins. */
  flags?: string[];
}

export interface ChapterDef {
  title: string;
  scenario: Scenario;
  /** Bell's announcement at the start of the chapter. */
  alarm: string;
  /** The question on the council table. */
  question: string;
  /** What to do, in a few words (HUD objective). */
  objective: string;
  ballot: BallotOption[];
  /** If nobody agrees. */
  deadlock: { tension: number; outcome: string[] };
}

export const CHAPTERS: ChapterDef[] = [
  {
    title: 'Chapter One — The Ship at the Grid',
    scenario: 'military',
    alarm: 'An armed ship is holding position just outside the Defence Grid. It has not answered a hail. The council meets in ninety seconds.',
    question: 'An armed ship is waiting outside the grid. What does the council do?',
    objective: 'Find out what that ship is. Claim sectors. Council when the bell rings.',
    ballot: [
      { id: 'aim', label: 'Aim the grid at it', hint: 'Show strength. Everyone will see the satellites turn.', tension: 15, sectorBonus: ['grid', 15], kind: 'force', flags: ['aimed'],
        outcome: ['Six hundred satellites turned outward, slowly, so that everyone could watch.', 'The ship backed off without a word. Three days later, the people of Ceres landed on Mars instead.', 'Nobody on Mars has forgotten who pointed the grid at them.'] },
      { id: 'hail', label: 'Open a channel', hint: 'Talk first. Whoever holds the relays will run the conversation.', tension: -10, sectorBonus: ['relay', 10], kind: 'talk', flags: ['hailed'],
        outcome: ['The channel opened on the fourth try.', "A tired voice from Ceres said, \"Finally,\" and asked where to send the children first."] },
      { id: 'board', label: 'Board it under Article 9', hint: "Legal and a little rude. You'll see exactly what's on board.", needIntel: 'article9', tension: 4, voterBonus: 8, kind: 'law', flags: ['boarded'],
        outcome: ['Tank led the boarding party and apologised to everyone on board, one by one.', 'They found three thousand evacuees and a hull full of bullet holes. The paperwork took longer than the rescue.'] },
      { id: 'berth', label: 'Offer a berth for its guns', hint: 'Negotiate: they dock if they disarm.', chars: ['sol'], tension: -18, sectorBonus: ['shipyards', 8], charBonus: ['sol', 12], kind: 'deal', flags: ['berthed'],
        outcome: ['The guns came off one by one in the Elysium\'s shipyards.', 'Three thousand people from Ceres slept on the cargo deck. Somebody started a choir. It was not good, and it went on all night.'] },
    ],
    deadlock: { tension: 10, outcome: ['The council could not agree.', 'The ship drifted closer while the council argued. By the time anyone looked up, its guns were facing the Elysium.'] },
  },
  {
    title: 'Chapter Two — Dark Relays',
    scenario: 'technology',
    alarm: "The relay network has gone dark. Half the colonies can't hear the council, and none of them know why. Council in seventy seconds.",
    question: 'The relays are down. Who should control them when they come back?',
    objective: 'Repair the relay core in Comms. Find out who cut it. Council when the bell rings.',
    ballot: [
      { id: 'custody', label: 'Whoever holds the relays keeps them', hint: 'Simple. Rewards whoever sits at the console.', tension: 10, sectorBonus: ['relay', 20], kind: 'hold',
        outcome: ['The relays came back under a single key.', 'Every message in the system now passes one console on the way through. The colonies started encrypting their mail the same afternoon.'] },
      { id: 'shared', label: 'Shared keys for every seat', hint: 'Everyone gets access. Nobody gets it alone.', tension: -10, allBonus: 6, kind: 'open', flags: ['shared_keys'],
        outcome: ['Five keys, five seats. Every message is now read by everyone or no one.', 'It slowed everything down, and it was the first thing the council had ever shared.'] },
      { id: 'dark', label: 'Keep them dark until the saboteur is found', hint: 'Security first. Accusations count double.', tension: 6, kind: 'force', flags: ['kept_dark'],
        outcome: ['The relays stayed dark for nine more days.', 'Two colonies ran out of patience and switched on their own networks. The council has never been able to switch them off.'] },
      { id: 'colonies', label: 'Let the colonies run their own relays', hint: 'Negotiate: give the network away and keep their goodwill.', chars: ['sol'], tension: -15, charBonus: ['sol', 10], kind: 'deal', flags: ['colony_relays'],
        outcome: ['The council handed the network to the people who used it.', 'The colonies sent a thank-you note through their brand new relay, and the council read it like everybody else.'] },
    ],
    deadlock: { tension: 8, outcome: ['The council could not agree.', 'The colonies stopped waiting. By morning there were four networks, and none of them answered to the Elysium.'] },
  },
];

// ---------------------------------------------------------------------------
// Secret agendas: everyone gets one. Met at the end = +20 Control.
// ---------------------------------------------------------------------------

export type AgendaId = 'calm' | 'grid' | 'two' | 'pact' | 'shadow' | 'rival' | 'majority';

export interface AgendaDef { id: AgendaId; text: string }
export const AGENDA_BONUS = 20;

export const AGENDAS: Record<AgendaId, AgendaDef> = {
  calm: { id: 'calm', text: 'Keep it calm. End the game with tension below 40.' },
  grid: { id: 'grid', text: 'Hold the Defence Grid when the game ends.' },
  two: { id: 'two', text: 'Hold at least two sectors when the game ends.' },
  pact: { id: 'pact', text: 'Be in an alliance when the game ends.' },
  shadow: { id: 'shadow', text: 'Sabotage or take over consoles at least twice, and never get exposed.' },
  rival: { id: 'rival', text: "Make sure {rival} doesn't finish first." },
  majority: { id: 'majority', text: 'Vote with the winning side at both councils.' },
};

// ---------------------------------------------------------------------------
// Intro and endings
// ---------------------------------------------------------------------------

export const INTRO_LINES = [
  'Everyone agreed that space belonged to everyone.',
  'Then everyone needed it: for water, for routes, for the satellites that keep them safe.',
  'The Elysium is where the delegates meet to keep that from turning into a war.',
  'Tonight, there are five seats at the table.',
];

export interface EndingDef { id: string; title: string; lines: string[] }

export function pickEnding(tension: number, breached: boolean): EndingDef {
  if (breached || tension >= 80) return {
    id: 'breach', title: 'The Sky Divided',
    lines: ['Nobody ever agreed on who fired first.', 'The grid, the lanes and the yards ended up in different hands, and every hand was nervous.', 'Space still belongs to everyone. Most of it is just aimed at someone.'],
  };
  if (tension >= 40) return {
    id: 'armed', title: 'An Armed Peace',
    lines: ['Nothing broke. Nothing healed either.', 'The Elysium kept its seats, and everyone kept a hand on their console.', 'The colonies learned to read the council the way sailors read weather.'],
  };
  return {
    id: 'open', title: 'An Open Sky',
    lines: ['It wasn\'t trust, exactly. It was everyone getting tired of guarding the same door.', 'The lanes stayed open. The grid stayed pointed outward.', 'Somebody still controls more of the sky than everyone else. For now, they\'re being polite about it.'],
  };
}
