import { EMBLEMS, portrait } from '../art/characters';
import { paintFrame } from '../art/frame';
import { mapScene } from '../art/scenes/map';
import { mireScene, type MireState } from '../art/scenes/mire';
import { europaScene, futureScene, galaxyScene, launchScene, orbitScene, timeJumpScene } from '../art/scenes/space';
import type { Stage } from '../engine/stage';
import { createGame } from '../game/game';
import type { Speaker } from '../game/types';

/** Dev tools: ?gallery shows every portrait; ?scene=<id> previews a scene. */
export function gallery(stage: Stage) {
  paintFrame(stage.frame);
  previewScene(stage, 'map');
  const row = document.createElement('div');
  row.style.cssText = 'position:absolute;inset:0;display:flex;flex-wrap:wrap;gap:calc(var(--u)*4);padding:calc(var(--u)*8);align-content:flex-start;background:#07060fcc';
  (['varga', 'oru', 'halloran', 'quill', 'lumen', 'kite', 'sela'] as Speaker[]).forEach((w) => {
    for (const f of [{}, { talk: true }, { blink: true }]) {
      const c = portrait(w, f);
      c.style.cssText = 'width:calc(var(--u)*64);image-rendering:pixelated';
      row.appendChild(c);
    }
  });
  Object.values(EMBLEMS).forEach((e) => { const c = e.cloneNode() as HTMLCanvasElement; c.getContext('2d')!.drawImage(e, 0, 0); c.style.cssText = 'width:calc(var(--u)*20);image-rendering:pixelated'; row.appendChild(c); });
  stage.overlay.appendChild(row);
}

export function previewScene(stage: Stage, name: string) {
  paintFrame(stage.frame);
  const [id, arg] = name.split(':');
  const game = createGame([], 3, false);
  const scenes: Record<string, () => Parameters<Stage['show']>[0]> = {
    galaxy: galaxyScene,
    map: () => mapScene(() => game),
    europa: () => { const s = europaScene(); s.p.fleet = 0.5; return s; },
    orbit: () => { const s = orbitScene(); if (arg) s.p.lattice = arg; return s; },
    launch: () => { const s = launchScene(); if (arg) { s.p.mode = arg; s.p.eventAt = 0; } return s; },
    mire: () => mireScene((arg as MireState) ?? 'normal'),
    jump: () => { const s = timeJumpScene(); s.p.speed = 1; return s; },
    future: () => futureScene({ sky: 'web', skyColor: '#c8fcff', mire: 'thriving', foundry: 'normal', vanta: 'normal', lunaGone: false, traffic: ['mirrow', 'concord', 'drift', 'halcyon', 'vanta'], sela: true }),
  };
  stage.show(scenes[id](), 'cut');
}
