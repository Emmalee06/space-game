import { createNewGame, deleteSave, loadGame, saveGame, type FactionId, type GameState } from '../core';
import { closeModal } from './modal';
import { factionSelectScreen } from './screens/factionSelect';
import { gameScreen } from './screens/game';
import { gameOverScreen } from './screens/gameOver';
import { titleScreen } from './screens/title';

export interface Screen {
  el: HTMLElement;
  destroy?: () => void;
}

/**
 * Top-level app: owns the current GameState and which screen is showing.
 * Screens are plain functions (app) => Screen, so adding one (settings,
 * multiplayer lobby, codex...) is just a new file + a method here.
 */
export class App {
  state: GameState | null = null;
  private screen: Screen | null = null;

  constructor(private root: HTMLElement) {}

  private show(screen: Screen) {
    closeModal();
    this.screen?.destroy?.();
    this.root.replaceChildren(screen.el);
    this.screen = screen;
  }

  toTitle() { this.show(titleScreen(this)); }
  toFactionSelect() { this.show(factionSelectScreen(this)); }

  startNewGame(faction: FactionId) {
    this.state = createNewGame(faction);
    this.save();
    this.show(gameScreen(this));
  }

  continueGame() {
    const s = loadGame();
    if (!s) return this.toTitle();
    this.state = s;
    this.show(s.gameOver ? gameOverScreen(this) : gameScreen(this));
  }

  toGameOver() {
    deleteSave();
    this.show(gameOverScreen(this));
  }

  save() {
    if (this.state && !this.state.gameOver) saveGame(this.state);
  }
}
