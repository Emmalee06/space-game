import type { BlocId, CharacterRole, FactionId } from '../types';

/** Name pools per faction. Later: AI-generated characters with backstories. */
export const NAME_POOLS: Record<FactionId, { first: string[]; last: string[] }> = {
  terran: {
    first: ['Amara', 'Desmond', 'Ingrid', 'Rahul', 'Mei', 'Tobias', 'Lucia', 'Kwame', 'Elena', 'Hiro'],
    last: ['Okafor', 'Varga', 'Lindqvist', 'Mehta', 'Castellanos', 'Brandt', 'Nakamura', 'Adeyemi', 'Rossi'],
  },
  martian: {
    first: ['Sol', 'Kira', 'Dmitri', 'Ares', 'Noor', 'Vex', 'Tamsin', 'Oren', 'Yara', 'Corin'],
    last: ['Halloran', 'Petrova', 'Dusk', 'Ibarra', 'Kade', 'Volkov', 'Rhee', 'Tharsis', 'Marlow'],
  },
  jovian: {
    first: ['Callisto', 'Bram', 'Ione', 'Leander', 'Sabine', 'Quill', 'Odessa', 'Rafe', 'Mina', 'Juno'],
    last: ['Aurelius', 'Fenwick', 'Sato', 'Vance', 'Delacroix', 'Mbeki', 'Hale', 'Orsini', 'Kestrel'],
  },
  belt: {
    first: ['Rook', 'Tess', 'Ondine', 'Jax', 'Pell', 'Zuri', 'Mako', 'Wren', 'Sable', 'Ivo'],
    last: ['Drift', 'Okonkwo', 'Ceresi', 'Marsh', 'Quarry', 'Lowe', 'Rask', 'Tanaka', 'Voss'],
  },
};

export const ROLE_INFO: Record<CharacterRole, { title: string; bloc: BlocId | null }> = {
  leader: { title: 'Head of State', bloc: null },
  commander: { title: 'Supreme Commander', bloc: 'military' },
  tribune: { title: 'Tribune of the People', bloc: 'citizens' },
  executive: { title: 'Chair, Industrial Council', bloc: 'corporations' },
  scientist: { title: 'Chief Scientist', bloc: 'scientists' },
  spymaster: { title: 'Director of Intelligence', bloc: null },
  governor: { title: 'Colonial Governor', bloc: null },
};

export const ROLES: CharacterRole[] = ['leader', 'commander', 'tribune', 'executive', 'scientist', 'spymaster', 'governor'];
