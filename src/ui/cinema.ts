import { cityScene, raceScene, shipExterior } from '../art/scenes/timeline';
import { europaScene, futureScene, galaxyScene, timeJumpScene, type FutureLook } from '../art/scenes/space';
import { audio } from '../engine/audio';
import type { Scene, Stage, Transition } from '../engine/stage';
import { ease, tween } from '../engine/tween';
import type { Beat } from '../game/story';
import type { GameState, Second } from '../game/types';
import { Token, el, sleep } from './dom';
import type { Hud } from './hud';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyScene = Scene & { p?: any; cam?: { x: number; y: number; z: number } };

/** What the galaxy looks like in 2550, per branch and collective outcome. */
export function futureLook(second: Second | null, outcome: string | null): FutureLook {
  const base: FutureLook = { sky: 'web', skyColor: '#c8fcff', mire: 'thriving', foundry: 'normal', vanta: 'normal', lunaGone: false, traffic: ['mirrow', 'concord', 'drift', 'halcyon', 'mirrow'], sela: true };
  switch (second) {
    case 'A1': return outcome === 'peace' ? { ...base, skyColor: '#e0ccf2', traffic: ['mirrow', 'concord', 'drift'] } : base;
    case 'A2': return outcome === 'rising'
      ? { ...base, sky: 'held', skyColor: '#ffc46a', foundry: 'scar', traffic: ['drift', 'vanta', 'mirrow'] }
      : { ...base, sky: 'held', skyColor: '#b896d8', mire: 'normal', foundry: 'scar', traffic: ['mirrow', 'mirrow', 'mirrow', 'mirrow'] };
    case 'B1': return outcome === 'empire'
      ? { ...base, sky: 'held', skyColor: '#ffc46a', mire: 'drained', sela: false, traffic: ['vanta', 'vanta', 'concord', 'drift'] }
      : { ...base, sela: false, traffic: ['concord', 'halcyon', 'drift', 'halcyon'] };
    case 'B2': return outcome === 'treaty'
      ? { ...base, skyColor: '#5ee8f0', foundry: 'scar', mire: 'normal', sela: false, traffic: ['concord', 'drift', 'vanta'] }
      : { ...base, sky: 'dark', skyColor: '#ff4a5a', foundry: 'scar', mire: 'drained', vanta: 'dark', lunaGone: true, sela: false, traffic: ['vanta', 'vanta', 'vanta', 'drift'] };
    default: return base;
  }
}

/**
 * Plays story beats: every beat names a scene and optionally an "act" that
 * changes what the scene is doing. Scenes persist across consecutive beats.
 */
export class Cinema {
  private cache = new Map<string, AnyScene>();
  current = '';

  constructor(private stage: Stage, private hud: Hud, private getState: () => GameState | null) {}

  reset() { this.cache.clear(); this.current = ''; }

  scene(id: string): AnyScene {
    let sc = this.cache.get(id);
    if (sc) return sc;
    const s = this.getState();
    if (id === 'galaxy') sc = galaxyScene();
    else if (id === 'europa') { const e = europaScene(); sc = e; void tween(e.p, { fleet: 1 }, 14000, ease.out); }
    else if (id === 'ship') sc = shipExterior();
    else if (id.startsWith('cityA')) {
      const c = cityScene();
      c.p.mode = id === 'cityA:occupied' ? 'occupied' : s?.second === 'A2' ? 'control' : s?.second === 'A1' ? 'equal' : 'protest';
      sc = c;
    } else if (id.startsWith('raceB')) {
      const r = raceScene();
      r.p.mode = id === 'raceB:alliance' ? 'alliance' : id === 'raceB:dominion' ? 'dominion' : 'race';
      sc = r;
    } else if (id.startsWith('future')) {
      const sec = (id.split(':')[1] as Second | undefined) ?? s?.second ?? null;
      sc = futureScene(futureLook(sec, id.split(':')[2] ?? null));
    } else if (id === 'jump') sc = timeJumpScene();
    else sc = galaxyScene();
    this.cache.set(id, sc);
    return sc;
  }

  async show(id: string, trans: Transition = 'dissolve') {
    if (this.current === id) return this.scene(id);
    const sc = this.scene(id);
    this.current = id;
    await this.stage.show(sc, trans, trans === 'black' ? 1.2 : 0.8);
    return sc;
  }

  /** Apply a beat's act ("europa:welcome", "city:attack"…). */
  act(act: string) {
    const [kind, mode] = act.split(':');
    const sc = this.cache.get(this.current);
    if (!sc?.p) return;
    if (kind === 'europa') { sc.p.mode = mode; sc.p.eventAt = this.stage.time; if (mode === 'arrive') { sc.p.fleet = 0; void tween(sc.p, { fleet: 1 }, 14000, ease.out); } }
    else { sc.p.mode = mode; sc.p.at = this.stage.time; }
    if (mode === 'attack' || mode === 'coalition') { audio.sfx('boom'); this.stage.shake = 6; this.stage.flash = 0.6; }
    if (mode === 'occupied' || mode === 'bases') audio.sfx('alarm');
    if (mode === 'welcome' || mode === 'equal' || mode === 'cooperate' || mode === 'alliance') audio.sfx('chord');
  }

  async beats(beats: Beat[], tok: Token) {
    for (const b of beats) {
      if (tok.dead) return;
      const first = this.current === '';
      await this.show(b.scene, first ? 'black' : 'dissolve');
      if (b.act) this.act(b.act);
      await this.hud.caption(b.text, tok, 5200);
    }
  }

  /** Warp through time with a year counter. */
  async jump(from: number, to: number, caption: string, tok: Token) {
    if (tok.dead) return;
    const sc = await this.show('jump', 'white');
    audio.setMood('future');
    audio.sfx('riser');
    const counter = el('div', 'year-counter', String(from));
    this.stage.overlay.appendChild(counter);
    const st = { y: from };
    sc.p.speed = 0;
    void tween(sc.p, { speed: 1 }, 2200, ease.in);
    const done = tween(st, { y: to }, to - from > 50 ? 4200 : 2600, ease.inOut);
    const iv = window.setInterval(() => { counter.textContent = String(Math.round(st.y)); }, 40);
    void this.hud.caption(caption, tok, 99999);
    await done;
    clearInterval(iv);
    counter.textContent = String(to);
    audio.sfx('reveal');
    await tween(sc.p, { speed: 0 }, 900, ease.out);
    await sleep(600);
    counter.classList.add('out');
    setTimeout(() => counter.remove(), 700);
  }

  /** A big title card over the current scene. */
  title(text: string, sub = '', ms = 3200) {
    const t = el('div', 'era-title', `${text}${sub ? `<div class="era-sub">${sub}</div>` : ''}`);
    this.stage.overlay.appendChild(t);
    setTimeout(() => t.classList.add('out'), ms);
    setTimeout(() => t.remove(), ms + 700);
  }
}
