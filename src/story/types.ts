/**
 * Story data model. Pure data + pure functions: no DOM, no canvas. The
 * Director (src/ui/director.ts) turns Beats into scenes, sound and text.
 * This keeps every path through the story testable headlessly.
 */

export type Civ = 'mirrow' | 'vanta' | 'halcyon';
export type Speaker = 'kite' | 'oru' | 'halloran' | 'quill' | 'radio';

/** What a choice *is*, morally/politically. Civilisations react to tags, not to scripts. */
export type Tag = 'open' | 'force' | 'control' | 'care' | 'profit' | 'wait' | 'share';

export type SceneId = 'galaxy' | 'orbit' | 'bridge' | 'europa' | 'council' | 'mire' | 'world:mire' | 'world:vanta' | 'world:foundry' | 'timejump' | 'future';

export type Mood = 'space' | 'bridge' | 'tension' | 'mire' | 'council' | 'crisis' | 'future' | 'silence' | 'dark';

/** Named scene actions the Director knows how to perform. */
export type Act =
  | 'europa:fleet' | 'europa:welcome' | 'europa:intercept' | 'europa:hold' | 'europa:vanta'
  | 'lattice:normal' | 'lattice:web' | 'lattice:cage' | 'lattice:vanta' | 'lattice:dark'
  | 'bridge:alert' | 'bridge:calm' | 'bridge:dark' | 'bridge:missile' | 'bridge:fleet'
  | 'foundry:strike' | 'luna:strike'
  | 'council:mire' | 'council:lattice'
  | 'cam:push' | 'cam:pan';

export type Beat =
  | { k: 'scene'; id: SceneId; trans?: 'cut' | 'dissolve' | 'black' | 'glitch' | 'white' }
  | { k: 'say'; who: Speaker; text: string }
  | { k: 'cap'; text: string; hold?: number }
  | { k: 'act'; act: Act }
  | { k: 'fx'; fx: 'glitch' | 'shake' | 'flash' | 'tint-red' | 'tint-off' }
  | { k: 'sfx'; sfx: Sfx }
  | { k: 'music'; mood: Mood }
  | { k: 'wait'; ms: number }
  | { k: 'stamp'; text: string };

export type Sfx = 'boom' | 'laser' | 'dock' | 'chord' | 'radio' | 'alarm' | 'glitch' | 'powerdown' | 'whoosh';

export interface Choice {
  id: string;
  label: string;
  tags: Tag[];
  /** Extra, choice-specific trust changes on top of tag reactions. */
  trust?: Partial<Record<Civ, number>>;
  /** Consequence beats. Evaluated BEFORE apply(), against the pre-choice state. */
  beats: (s: StoryState) => Beat[];
  /** State changes (flags, harm...). Runs after beats are built. */
  apply?: (s: StoryState) => void;
  /** How each civilisation's media reports it. */
  news: (s: StoryState) => Partial<Record<Civ, string>>;
}

export interface Scenario {
  id: string;
  stamp: string; // "2291 · EUROPA"
  intro: (s: StoryState) => Beat[];
  prompt: string;
  choices: (s: StoryState) => Choice[];
  /** Seconds before the choice is made for you. */
  timer?: number;
  /** Choice id used if the timer runs out. */
  timeout?: string;
}

export interface StoryState {
  trust: Record<Civ, number>;
  harm: number;
  flags: Record<string, boolean>;
  picks: Record<string, string>;
}

export interface Reaction {
  civ: Civ;
  delta: number;
}
