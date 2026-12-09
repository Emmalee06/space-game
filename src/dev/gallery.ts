import { portrait } from '../art/characters';
import { SIGILS } from '../art/cast';
import { paintFrame } from '../art/frame';
import { mireScene, type MireState } from '../art/scenes/mire';
import { europaScene, futureScene, galaxyScene, launchScene, orbitScene, timeJumpScene } from '../art/scenes/space';
import { cityScene, raceScene, shipExterior } from '../art/scenes/timeline';
import { shipScene } from '../art/ship';
import type { Stage } from '../engine/stage';
import type { CharId, RoomId, Speaker, Variant } from '../game/types';
import { CHAR_IDS } from '../game/types';

/** Dev tools: ?gallery shows every portrait; ?scene=<id>[:arg] previews a scene. */
export function gallery(stage: Stage) {
  paintFrame(stage.frame);
  previewScene(stage, 'room:hall');
  const row = document.createElement('div');
  row.style.cssText = 'position:absolute;inset:0;display:flex;flex-wrap:wrap;gap:calc(var(--u)*3);padding:calc(var(--u)*5);align-content:flex-start;background:#07060fee;overflow:auto';
  const who: Speaker[] = ['juno', 'mimi', 'nix', 'vera', 'luna', 'ely', 'kettle', 'zib', 'fluffy', 'motherboard', 'librarian', 'planet', 'planetglad', 'barber', 'goose', 'pip', 'vess', 'halloran', 'sela'];
  for (const w of who) {
    for (const f of [{}, { talk: true }]) {
      const c = portrait(w, f);
      c.style.cssText = 'width:calc(var(--u)*48);image-rendering:pixelated';
      row.appendChild(c);
    }
  }
  for (const c of CHAR_IDS) { const e = SIGILS[c as CharId]; const k = e.cloneNode() as HTMLCanvasElement; k.getContext('2d')!.drawImage(e, 0, 0); k.style.cssText = 'width:calc(var(--u)*20);image-rendering:pixelated'; row.appendChild(k); }
  stage.overlay.appendChild(row);
}

export function previewScene(stage: Stage, name: string) {
  paintFrame(stage.frame);
  const [id, arg, arg2] = name.split(':');
  const scenes: Record<string, () => Parameters<Stage['show']>[0]> = {
    galaxy: galaxyScene,
    ship: shipExterior,
    europa: () => { const s = europaScene(); s.p.fleet = 0.5; return s; },
    orbit: () => { const s = orbitScene(); if (arg) s.p.lattice = arg; return s; },
    launch: () => { const s = launchScene(); if (arg) { s.p.mode = arg; s.p.eventAt = 0; } return s; },
    mire: () => mireScene((arg as MireState) ?? 'normal'),
    jump: () => { const s = timeJumpScene(); s.p.speed = 1; return s; },
    future: () => futureScene({ sky: 'web', skyColor: '#c8fcff', mire: 'thriving', foundry: 'normal', vanta: 'normal', lunaGone: false, traffic: ['mirrow', 'concord', 'drift', 'halcyon', 'vanta'], sela: true }),
    city: () => { const s = cityScene(); s.p.mode = arg ?? 'protest'; return s; },
    race: () => { const s = raceScene(); s.p.mode = arg ?? 'race'; return s; },
    room: () => {
      const s = shipScene();
      s.p.room = (arg ?? 'hall') as RoomId;
      s.p.look = { v: (arg2 ?? 'e1') as Variant, world: [] };
      s.p.actors = CHAR_IDS.map((c, i) => ({ id: c, char: c, x: 140 + i * 50, y: 220 + (i % 2) * 18, face: i % 2 ? -1 : 1, moving: i % 2 === 0, me: i === 0 }));
      return s;
    },
  };
  stage.show(scenes[id](), 'cut');
}
