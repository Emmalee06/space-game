import { galaxyScene } from '../art/scenes/space';
import { audio } from '../engine/audio';
import type { Stage } from '../engine/stage';
import { tween } from '../engine/tween';
import { ENDINGS } from '../story/endings';
import { seenEndings } from './director';
import { el, type UI } from './ui';

/** Title screen over the galaxy. Resolves when the player begins. */
export function titleScreen(stage: Stage, ui: UI): Promise<{ skipIntro: boolean }> {
  const sc = galaxyScene();
  void stage.show(sc, 'black', 1.2);
  void tween(sc.cam, { y: -6 }, 20000);
  ui.stamp(null);
  ui.clear();
  const seen = seenEndings();
  const box = el('div', 'title no-advance');
  box.append(
    el('div', 'logo', 'ELYSIUM'),
    el('div', 'logo-sub', 'A SHORT STORY ABOUT A SHARED SKY'),
  );
  const begin = el('button', 'btn primary', '◆ BEGIN');
  const menu = el('div', 'title-menu');
  menu.appendChild(begin);
  let skipBtn: HTMLButtonElement | null = null;
  if (seen.length) { skipBtn = el('button', 'btn', 'BEGIN · SKIP INTRO'); menu.appendChild(skipBtn); }
  box.append(menu, el('div', 'title-foot', `ABOUT 5 MINUTES · HEADPHONES RECOMMENDED${seen.length ? ` · FUTURES FOUND ${seen.length}/${Object.keys(ENDINGS).length}` : ''}`));
  ui.root.querySelector('.ui-layer')!.appendChild(box);
  return new Promise((resolve) => {
    const go = (skipIntro: boolean) => {
      audio.unlock();
      audio.sfx('confirm');
      ui.syncMute();
      box.classList.add('out');
      setTimeout(() => { box.remove(); resolve({ skipIntro }); }, 500);
    };
    begin.addEventListener('click', () => go(false));
    skipBtn?.addEventListener('click', () => go(true));
    const key = (e: KeyboardEvent) => { if (e.code === 'Enter' || e.code === 'Space') { window.removeEventListener('keydown', key); go(false); } };
    window.addEventListener('keydown', key);
  });
}
