import type { ActionContext, FactionId, GameState } from '../../core';

export type Tab = 'world' | 'factions' | 'domestic' | 'treaties';

/** What panels can ask the game screen to do. Keeps panels dumb and swappable. */
export interface GameCtl {
  readonly s: GameState;
  ui: { tab: Tab; locationId: string | null; factionId: FactionId | null };
  act(actionId: string, ctx: ActionContext): void;
  setTab(tab: Tab): void;
  selectLocation(id: string | null): void;
  selectFaction(id: FactionId): void;
  openTreatyBuilder(factionId: FactionId): void;
  openCouncil(): void;
  openCharacter(characterId: string): void;
}
