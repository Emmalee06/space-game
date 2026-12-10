import type { Stage } from '../engine/stage';
import { ALL_WALKERS } from '../world/assets';
import { cityScene } from '../world/city';
import { frontierScene } from '../world/frontier';
import { CouncilShot } from '../world/councilShot';
import { orbitScene } from '../world/orbit';
import { exteriorScene, galaxyScene } from '../world/space';
import { ShipScene } from '../world/ship';
import { TitleScene } from '../world/title';

/**
 * Developer previews (not part of the game):
 *   ?scene=arrival|city|frontier[:mode]|galaxy|exterior|closeup|title|shot   one scene
 *   ?ship=<area>[&x=<px>]                                                 walk a room with the whole cast standing in it
 */
export function previewScene(stage: Stage, name: string) {
  const [id, arg] = name.split(':');
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const scenes: Record<string, () => any> = {
    galaxy: galaxyScene, exterior: exteriorScene, title: () => new TitleScene(),
    arrival: () => { const s = orbitScene(); if (arg) { s.p.mode = arg; s.p.eventAt = 0; } return s; },
    city: () => { const s = cityScene(); if (arg) { s.p.mode = arg; s.p.eventAt = 0; } return s; },
    frontier: () => { const s = frontierScene(); if (arg) { s.p.mode = arg; s.p.eventAt = 0; } return s; },
    closeup: () => { const s = new CouncilShot(true); s.view = cityScene(); if (arg) s.p.focus = { who: arg as never, mood: 'neutral', talking: false, since: 0 }; return s; },
    shot: () => {
      const s = new CouncilShot(); s.me = 'a';
      s.seats = (['quill', 'varga', 'ilse', 'tamsin', 'halloran'] as const).map((who, i) => ({ id: 'abcde'[i], who, color: ['#ff7cc8', '#f6b468', '#55dcc6', '#b37ad4', '#7997e6'][i] }));
      s.lit = { a: 0, c: 0 }; s.speaker = 'b';
      if (arg === 'absent') s.absent = ['d']; else if (arg === 'alert') s.alert = true; else if (arg) s.shot = arg as CouncilShot['shot'];
      return s;
    },
  };
  void stage.show((scenes[id] ?? scenes.galaxy)(), 'cut');
}

export function previewShip(stage: Stage, area: string, x: number) {
  const ship = new ShipScene({ key: 'me', who: 'varga', name: 'You', color: '#5ee8f0' });
  ship.place(area, x);
  ship.actors = ALL_WALKERS.filter((w) => w !== 'varga').map((w, i) => ({ key: w, who: w, area, x: x - 200 + i * 38, y: 206 + (i % 4) * 11, face: (['d', 'l', 'r', 'u'] as const)[i % 4], moving: i % 3 === 0, name: w, color: '#caa9f3', seed: i }));
  void stage.show(ship, 'cut');
}
