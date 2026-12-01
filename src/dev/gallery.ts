import { drawPlanet, type PlanetKind, type PlanetState } from '../art/planets';
import { EMBLEMS, portrait, type Who } from '../art/characters';
import { Starfield, bakeGalaxy, bakeNebula } from '../art/sky';
import { SHIPS, drawShip, drawStation, type ShipKind } from '../art/ships';
import type { Stage } from '../engine/stage';
import { R } from '../art/palette';

/** Dev-only art gallery: open the game with ?gallery to inspect every asset. */
export function gallery(stage: Stage) {
  const neb = bakeNebula({ seed: 4, ramp: R.nebula, coverage: 0.55 });
  const gal = bakeGalaxy(7, 40, 18);
  const stars = new Starfield(2);
  const planets: [PlanetKind, PlanetState][] = [['terra', 'normal'], ['mire', 'normal'], ['vanta', 'normal'], ['foundry', 'normal'], ['europa', 'normal'], ['gas', 'normal'], ['luna', 'normal'], ['mire', 'drained'], ['foundry', 'scar'], ['vanta', 'dark'], ['mire', 'thriving']];
  stage.show({
    draw(g, t) {
      g.drawImage(neb, -20, -10);
      stars.draw(g, t);
      g.drawImage(gal, 230, 4);
      planets.forEach(([k, s], i) => drawPlanet(g, 22 + (i % 6) * 40, 70 + Math.floor(i / 6) * 50, { kind: k, state: s, r: 15, spin: t * 0.05 }));
      (Object.keys(SHIPS) as ShipKind[]).forEach((k, i) => drawShip(g, k, 20 + i * 30, 160, t));
      drawStation(g, 250, 120, t);
    },
  }, 'cut');
  const row = document.createElement('div');
  row.style.cssText = 'position:absolute;right:0;top:0;display:flex;flex-direction:column;gap:4px;';
  (['kite', 'oru', 'halloran', 'quill'] as Who[]).forEach((w) => {
    const r = document.createElement('div');
    r.style.cssText = 'display:flex;gap:2px';
    for (const f of [{}, { blink: true }, { talk: true }]) {
      const c = portrait(w, f);
      c.style.cssText = 'width:calc(var(--u)*22);image-rendering:pixelated';
      r.appendChild(c);
    }
    row.appendChild(r);
  });
  const em = document.createElement('div');
  Object.values(EMBLEMS).forEach((e) => { const c = e as HTMLCanvasElement; c.style.cssText = 'width:calc(var(--u)*10);image-rendering:pixelated;margin:2px'; em.appendChild(c); });
  row.appendChild(em);
  stage.overlay.appendChild(row);
}

import { bridgeScene, councilScene } from '../art/scenes/interiors';
import { mireScene, type MireState } from '../art/scenes/mire';
import { europaScene, futureScene, galaxyScene, orbitScene, timeJumpScene, worldScene } from '../art/scenes/space';

/** ?scene=<name> previews one scene (dev tool). */
export function previewScene(stage: Stage, name: string) {
  const [id, arg] = name.split(':');
  const scenes: Record<string, () => Parameters<Stage['show']>[0]> = {
    galaxy: galaxyScene,
    orbit: () => orbitScene({ lattice: (arg as never) ?? 'normal' }),
    world: () => worldScene((arg as never) ?? 'mire'),
    europa: () => { const s = europaScene(); s.p.fleet = 0.5; return s; },
    bridge: () => bridgeScene({ alert: arg === 'alert', screen: arg === 'alert' ? 'launch' : 'calm', missile: arg === 'alert' ? 0 : null }),
    council: councilScene,
    mire: () => mireScene((arg as MireState) ?? 'normal'),
    jump: () => { const s = timeJumpScene(); s.p.speed = 1; return s; },
    future: () => futureScene({ lattice: 'web', mire: 'thriving', vanta: 'normal', foundry: 'normal', traffic: ['mirrow', 'concord', 'mirrow', 'halcyon'], lunaGone: false }),
  };
  stage.show(scenes[id](), 'cut');
}
