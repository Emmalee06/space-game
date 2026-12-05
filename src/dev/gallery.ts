import { corridorHD, gardenHD } from '../art/ink/interior';
import { mireHD } from '../art/ink/mire';
import { europaHD, exteriorHD, futureHD, galaxyHD, launchHD, orbitHD } from '../art/ink/space';
import { councilScene } from '../art/hd/council';
import { EMBLEMS, portrait } from '../art/characters';
import { paintFrame } from '../art/frame';
import { mapScene } from '../art/scenes/map';
import { mireScene, type MireState } from '../art/scenes/mire';
import { europaScene, futureScene, galaxyScene, launchScene, orbitScene, timeJumpScene } from '../art/scenes/space';
import type { Stage } from '../engine/stage';
import { createGame } from '../game/game';
import type { FactionId, Speaker } from '../game/types';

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
  if (name.startsWith('council') || name.startsWith('x-')) stage.setMode('cinema');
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
    'x-galaxy': () => galaxyHD(),
    'x-corridor': () => corridorHD(),
    'x-garden': () => gardenHD(),
    'x-mire': () => { const s = mireHD(); if (arg) s.p.state = arg as never; return s; },
    'x-exterior': () => exteriorHD(),
    'x-europa': () => { const s = europaHD(); s.p.fleet = 0.45; if (arg) { s.p.mode = arg; s.p.eventAt = -1; } return s; },
    'x-orbit': () => { const s = orbitHD(); if (arg) s.p.lattice = arg; return s; },
    'x-launch': () => { const s = launchHD(); if (arg) { s.p.mode = arg; s.p.eventAt = -2; } return s; },
    'x-future': () => futureHD({ sky: arg || 'web', skyColor: '#d8fff6', mire: 'thriving', foundry: 'normal', vanta: 'normal', lunaGone: false, traffic: ['mirrow', 'concord', 'drift', 'halcyon', 'vanta'], sela: true }),
    council: () => {
      const s = councilScene(europaHD());
      const q = new URLSearchParams(location.search);
      if (q.get('who')) s.p.focus = { who: q.get('who') as Speaker, mood: (q.get('mood') as never) ?? 'neutral', talking: true, since: 0 };
      if (q.get('age')) s.p.age = Number(q.get('age'));
      if (q.get('after')) s.p.after = q.get('after') as 'ruin' | 'kept';
      if (q.get('alert')) s.p.alert = true;
      if (q.get('lit')) for (const f of q.get('lit')!.split(',')) s.p.lit[f as FactionId] = 0;
      return s;
    },
    future: () => futureScene({ sky: 'web', skyColor: '#c8fcff', mire: 'thriving', foundry: 'normal', vanta: 'normal', lunaGone: false, traffic: ['mirrow', 'concord', 'drift', 'halcyon', 'vanta'], sela: true }),
  };
  stage.show(scenes[id](), 'cut');
}

/** ?cast: every character at council scale and dialogue scale, every mood. */
export async function peopleSheet() {
  const { person, portraitOf } = await import('../art/ink/people');
  const q = new URLSearchParams(location.search);
  document.body.style.cssText = 'background:#0e155e;overflow:auto;margin:0;padding:12px;display:flex;flex-wrap:wrap;gap:10px;align-items:flex-end';
  document.getElementById('app')?.remove();
  const who = (q.get('people') || 'varga,halloran,quill,oru,lumen,kite,sela').split(',') as Speaker[];
  const big = Number(q.get('k') || 2);
  const add = (c: HTMLCanvasElement, s = 1) => { c.style.cssText = `width:${c.width * s}px;image-rendering:pixelated`; document.body.appendChild(c); };
  for (const w of who) {
    add(person(w, big).cv, 1);
    add(person(w, 0.7).cv, 2);
    if (q.has('moods')) for (const mood of ['neutral', 'stern', 'warm', 'grave', 'alarm'] as const) add(portraitOf(w, { mood }, 96), 2);
    if (q.has('moods')) { add(portraitOf(w, { talk: true }, 96), 2); add(portraitOf(w, { blink: true }, 96), 2); }
  }
}
