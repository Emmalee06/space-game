import type { CharId, Speaker } from './types';

/**
 * The five delegates. Character select shows only name, portrait and title.
 * Abilities (`gift`) stay hidden until the first exploration, when each
 * player privately sees their own gift awaken.
 */
export interface CharDef {
  name: string;
  title: string;
  personality: string;
  color: string;
  gift: { name: string; text: string };
}

export const CHARACTERS: Record<CharId, CharDef> = {
  juno: {
    name: 'JUNO', title: 'The Friendly One', color: '#ffc46a',
    personality: 'Kind, curious and easy to talk to. Strangers tell Juno things.',
    gift: { name: 'OPEN HEART', text: 'Creatures trust you. Options marked ♥ are yours alone: extra hints and secret dialogue, and you earn +1 more whenever you help someone.' },
  },
  mimi: {
    name: 'MIMI', title: 'The Smart One', color: '#5ee8f0',
    personality: 'Analytical and quick. Sees the pattern before anyone else.',
    gift: { name: 'PATTERN SIGHT', text: 'Options marked ⌘ let you analyse clues and hack machines. At the Council you see the running point totals for each option before you vote.' },
  },
  nix: {
    name: 'NIX', title: 'The Trickster', color: '#a8f0a0',
    personality: 'Sneaky, charming in a crooked way, always three moves ahead.',
    gift: { name: 'LIGHT FINGERS', text: 'Once per era, pick the pocket of a delegate in the same room for 2 Influence Points. One time in three you get caught, lose 1 point, and they learn it was you. You can also pick locks (✂).' },
  },
  vera: {
    name: 'VERA', title: 'The Oracle', color: '#b896d8',
    personality: 'Quiet, watchful, a little unsettling. Dreams of things that have not happened yet.',
    gift: { name: 'FRACTURED SIGHT', text: 'You sense echoes (◉) other delegates walk past, and at each Council you receive incomplete visions of what every option may lead to.' },
  },
  luna: {
    name: 'LUNA', title: 'The Charmer', color: '#ff5fb4',
    personality: 'Confident, warm, persuasive. Every room turns to look.',
    gift: { name: 'SILVER TONGUE', text: 'Options marked ✦ let you charm or distract certain creatures, unlock special dialogue and talk your way out of danger that costs others Influence Points.' },
  },
};

/** Ability markers shown on dialogue options. */
export const GIFT_MARK: Record<CharId, string> = { juno: '♥', mimi: '⌘', nix: '✂', vera: '◉', luna: '✦' };

export const SPEAKER_NAMES: Record<Speaker, string> = {
  juno: 'JUNO', mimi: 'MIMI', nix: 'NIX', vera: 'VERA', luna: 'LUNA',
  ely: 'ELY · THE SHIP', kettle: 'KETTLE · THE STEWARD', zib: 'ZIB · ELECTRIC FROG', fluffy: 'FLUFFY · SIX-WINGED HORSE',
  motherboard: 'MOTHERBOARD', librarian: 'THE MUSHROOM LIBRARIAN', planet: 'THE SAD LITTLE PLANET', planetglad: 'THE LITTLE PLANET', barber: 'THE SPACE BARBER',
  goose: 'GENERAL GOOSE', pip: 'PIP · A SMALL VISITOR', vess: 'AMBASSADOR VESS',
  kite: 'ELY · THE SHIP', oru: 'ORU', halloran: 'HALLORAN', quill: 'QUILL', lumen: 'LUMEN-OF-MANY', varga: 'VARGA', sela: 'THE VISITORS',
};
