import { EMBLEMS } from '../art/characters';
import { warmPlanet, type PlanetState } from '../art/planets';
import { bridgeScene, councilScene } from '../art/scenes/interiors';
import { mireScene, type MireState } from '../art/scenes/mire';
import { europaScene, futureScene, galaxyScene, orbitScene, timeJumpScene, worldScene, type LatticeState } from '../art/scenes/space';
import type { ShipKind } from '../art/ships';
import { audio } from '../engine/audio';
import { sleep, type Scene, type Stage, type Transition } from '../engine/stage';
import { tween, ease } from '../engine/tween';
import { CIVS } from '../story/civs';
import { ENDINGS, computeFuture, type Future } from '../story/endings';
import { decide, newStory } from '../story/engine';
import { narrator } from '../story/narrator';
import { INTRO, OUTRO, SCENARIOS, visibleChoices } from '../story/script';
import type { Act, Beat, Civ, SceneId, StoryState } from '../story/types';
import { UI, el, typewrite } from './ui';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyScene = Scene & { p?: any; cam?: { x: number; y: number; z: number } };

/**
 * The Director runs the show: it plays Beats from the script, owns the scene
 * instances, and asks the story engine to resolve decisions. Story logic
 * lives in src/story; this file is only about presentation and pacing.
 */
export class Director {
  private story: StoryState = newStory();
  private scenes = new Map<string, AnyScene>();
  private current: AnyScene | null = null;
  private currentId = '';
  private lattice: LatticeState = 'normal';
  private lunaGone = false;
  private future: Future | null = null;
  private skipping = false;

  constructor(private stage: Stage, private ui: UI, private onExit: () => void) {}

  // ---- scenes --------------------------------------------------------------

  private make(id: SceneId): AnyScene {
    const fu = this.future;
    const foundryState: PlanetState = fu?.foundry === 'scar' ? 'scar' : 'normal';
    const mireState: MireState = !fu ? 'normal' : fu.mire === 'drained' ? 'drained' : fu.mire === 'thriving' ? 'thriving' : fu.mire === 'empty' ? 'empty' : 'normal';
    switch (id) {
      case 'galaxy': return galaxyScene();
      case 'orbit': return orbitScene({ lattice: this.lattice, lunaGone: this.lunaGone });
      case 'bridge': return bridgeScene();
      case 'europa': return europaScene();
      case 'council': return councilScene();
      case 'mire': return mireScene(mireState);
      case 'world:mire': return worldScene('mire', { state: fu ? (mireState === 'drained' ? 'drained' : mireState === 'thriving' ? 'thriving' : 'normal') : 'normal' });
      case 'world:vanta': return worldScene('vanta', { ships: 'vanta' });
      case 'world:foundry': return worldScene('foundry', { state: foundryState, ships: fu ? null : 'halcyon' });
      case 'timejump': return timeJumpScene();
      case 'future': {
        const f = fu!;
        const traffic: Record<string, ShipKind[]> = {
          web: ['concord', 'mirrow', 'halcyon', 'vanta', 'mirrow'], cage: ['concord', 'concord'], vanta: ['vanta', 'vanta', 'vanta'], dark: [],
        };
        return futureScene({
          lattice: f.lattice === 'web' ? 'web' : f.lattice,
          mire: mireState === 'drained' ? 'drained' : mireState === 'thriving' ? 'thriving' : 'normal',
          vanta: f.lattice === 'dark' ? 'dark' : 'normal',
          foundry: foundryState,
          traffic: f.mire === 'thriving' ? [...traffic[f.lattice], 'mirrow', 'mirrow'] : f.foundry === 'empire' ? [...traffic[f.lattice], 'halcyon', 'halcyon'] : traffic[f.lattice],
          lunaGone: f.lunaGone,
        });
      }
    }
  }

  private async show(id: SceneId, trans: Transition = 'dissolve') {
    const key = this.future && ['mire', 'world:mire', 'world:foundry', 'future'].includes(id) ? `future:${id}` : id;
    let sc = this.scenes.get(key);
    if (!sc) { sc = this.make(id); this.scenes.set(key, sc); }
    if (id === 'orbit') { (sc.p as { lattice: LatticeState }).lattice = this.lattice; (sc.p as { lunaGone: boolean }).lunaGone = this.lunaGone; }
    this.current = sc;
    this.currentId = id;
    await this.stage.show(sc, trans, trans === 'black' ? 1.4 : trans === 'glitch' ? 0.5 : 0.9);
  }

  // ---- beats ---------------------------------------------------------------

  private async run(beats: Beat[]) {
    for (const b of beats) {
      if (this.skipping && b.k !== 'music') continue;
      await this.beat(b);
    }
  }

  private async beat(b: Beat) {
    switch (b.k) {
      case 'scene': await this.show(b.id, b.trans ?? 'dissolve'); break;
      case 'say': await this.ui.say(b.who, b.text); break;
      case 'cap': await this.ui.caption(b.text, b.hold); break;
      case 'wait': await sleep(b.ms); break;
      case 'music': audio.setMood(b.mood); break;
      case 'sfx': audio.sfx(b.sfx); break;
      case 'stamp': this.ui.stamp(b.text); break;
      case 'act': this.act(b.act); break;
      case 'fx':
        if (b.fx === 'glitch') this.stage.glitch = 1;
        if (b.fx === 'shake') this.stage.shake = 1.4;
        if (b.fx === 'flash') this.stage.flash = 1;
        if (b.fx === 'tint-red') this.stage.tint = '#5a0f26';
        if (b.fx === 'tint-off') this.stage.tint = null;
        break;
    }
  }

  private act(a: Act) {
    const p = (this.current?.p ?? {}) as Record<string, unknown>;
    const now = this.stage.time;
    const [kind, arg] = a.split(':');
    switch (kind) {
      case 'europa':
        if (this.currentId !== 'europa') return;
        if (arg === 'fleet') { void tween(p as { fleet: number }, { fleet: 0.45 }, 5000, ease.out); return; }
        p.mode = arg === 'welcome' ? 'welcome' : arg === 'intercept' ? 'intercept' : arg === 'hold' ? 'hold' : 'vanta';
        p.eventAt = now;
        return;
      case 'lattice':
        this.lattice = arg as LatticeState;
        if (this.currentId === 'orbit') p.lattice = this.lattice;
        return;
      case 'bridge':
        if (this.currentId !== 'bridge') return;
        if (arg === 'alert') { p.alert = true; p.screen = 'launch'; p.dark = false; }
        if (arg === 'calm') { p.alert = false; p.screen = 'calm'; p.dark = false; p.missile = null; this.stage.tint = null; }
        if (arg === 'dark') { p.alert = false; p.dark = true; p.screen = 'calm'; p.missile = null; this.stage.tint = null; }
        if (arg === 'missile') p.missile = now;
        if (arg === 'fleet') p.screen = 'fleet';
        return;
      case 'foundry':
        if (this.currentId === 'world:foundry') p.strikeAt = now + 0.6;
        return;
      case 'luna':
        this.stage.tint = null;
        void this.show('orbit', 'cut').then(() => {
          const o = this.current!.p as Record<string, unknown>;
          o.strikeAt = this.stage.time + 0.4;
          setTimeout(() => { this.lunaGone = true; o.lunaGone = true; }, 900);
        });
        return;
      case 'council':
        if (this.currentId === 'council') p.holo = arg;
        return;
      case 'cam':
        if (!this.current?.cam) return;
        if (arg === 'push') void tween(this.current.cam, { z: 1.3 }, 16000, ease.inOut);
        if (arg === 'pan') void tween(this.current.cam, { x: 24 }, 9000, ease.inOut);
        return;
    }
  }

  // ---- the game -------------------------------------------------------------

  async play(skipIntro: boolean) {
    this.story = newStory();
    this.scenes.clear();
    this.lattice = 'normal';
    this.lunaGone = false;
    this.future = null;
    // Pre-bake planet rotations used early on so the intro is smooth.
    setTimeout(() => warmPlanet({ kind: 'terra', r: 46 }), 50);

    this.ui.stamp(null);
    if (!skipIntro) {
      this.ui.showSkip(true);
      const watcher = setInterval(() => { if (this.ui.skipRequested) this.skipping = true; }, 100);
      await this.run(INTRO);
      clearInterval(watcher);
      if (this.skipping) { this.ui.clear(); audio.setMood('bridge'); await this.show('bridge', 'black'); }
      this.skipping = false;
      this.ui.showSkip(false);
    } else {
      audio.setMood('bridge');
      await this.show('bridge', 'black');
    }

    for (const sc of SCENARIOS) {
      this.ui.stamp(sc.stamp);
      await this.run(sc.intro(this.story));
      const all = sc.choices(this.story);
      const picked = await this.ui.choose(sc.prompt, visibleChoices(all).map((c) => ({ id: c.id, label: c.label })), sc.timer);
      const choice = all.find((c) => c.id === (picked ?? sc.timeout))!;
      const res = decide(this.story, sc, choice);
      await this.run(res.beats);
      this.stage.tint = null;
      res.reactions.forEach((r, i) => setTimeout(() => this.ui.remember(r.civ, r.delta), i * 900));
      await sleep(400);
      await this.ui.news(res.news);
    }

    this.ui.stamp('2300 · LATTICE STATION');
    await this.run(OUTRO);
    await this.thousandYears();
    await this.ending();
  }

  private async thousandYears() {
    this.ui.stamp(null);
    audio.setMood('silence', 1);
    await this.show('timejump', 'black');
    const tj = this.current as AnyScene & { p: { speed: number; states: PlanetState[] } };
    this.future = computeFuture(this.story);
    const fu = this.future;
    tj.p.states = ['normal', fu.mire === 'drained' ? 'drained' : 'thriving', fu.lattice === 'dark' ? 'dark' : 'normal', fu.foundry === 'scar' ? 'scar' : 'normal'];
    const year = el('div', 'year-counter', '2300');
    this.ui.root.appendChild(year);
    audio.sfx('riser');
    const counter = { y: 2300 };
    const ticker = setInterval(() => { year.textContent = String(Math.floor(counter.y)); }, 30);
    void tween(tj.p, { speed: 1 }, 6000, ease.in);
    await tween(counter, { y: 3300 }, 6500, ease.in);
    clearInterval(ticker);
    year.textContent = '3300';
    this.stage.flash = 1;
    audio.sfx('reveal');
    await sleep(900);
    year.classList.add('out');
    setTimeout(() => year.remove(), 800);
  }

  private async ending() {
    const h = await narrator.history(this.story);
    audio.setMood('future');
    this.ui.stamp('3300');
    for (const v of h.vignettes) {
      await this.show(v.scene, v.scene === 'future' ? 'white' : 'dissolve');
      if (v.scene === 'future' && this.current?.cam) void tween(this.current.cam, { z: 1.15 }, 14000);
      if (v.scene === 'future') await this.ui.caption('A thousand years later.', 900);
      for (const line of v.lines) await this.ui.caption(line, 2400);
    }
    await this.show('future', 'dissolve');
    this.ui.stamp(null);
    const seen = recordEnding(h.endingId);

    // Ending title card
    await this.ui.panel((p) => {
      p.append(el('div', 'end-kicker', 'YEAR 3300'), el('div', 'end-title', h.title.toUpperCase()));
      const ep = el('div', 'end-epigraph');
      p.appendChild(ep);
      return typewrite(ep, h.epigraph, 38, 0.6);
    }, 'end-card');

    // How they remember you
    await this.ui.panel((p) => {
      p.appendChild(el('div', 'banner', 'HOW THEY REMEMBER YOU'));
      for (const civ of ['mirrow', 'vanta', 'halcyon'] as Civ[]) {
        const row = el('div', `news-row civ-${civ}`);
        const em = EMBLEMS[civ].cloneNode() as HTMLCanvasElement;
        em.getContext('2d')!.drawImage(EMBLEMS[civ], 0, 0);
        const txt = el('div', 'news-text');
        txt.append(el('div', 'news-src', `${CIVS[civ].name.toUpperCase()} HISTORIANS`), el('div', 'news-line quote', `"${h.chronicle[civ]}"`));
        row.append(em, txt);
        p.appendChild(row);
      }
    }, 'news chronicle');

    // What you never knew
    await this.ui.panel((p) => {
      p.appendChild(el('div', 'banner pink', 'WHAT YOU NEVER KNEW'));
      for (const t of h.truths) p.appendChild(el('p', 'truth', t));
    }, 'news truths');

    // Replay
    const total = Object.keys(ENDINGS).length;
    const box = el('div', 'panel end-menu no-advance');
    box.append(
      el('div', 'end-kicker', `FUTURES DISCOVERED · ${seen.length} / ${total}`),
      el('div', 'end-dots', Object.keys(ENDINGS).map((id) => `<span class="${seen.includes(id) ? 'on' : ''}" title="${seen.includes(id) ? ENDINGS[id].title : '???'}"></span>`).join('')),
      el('p', 'end-hint', 'Every choice could have gone another way.'),
    );
    const again = el('button', 'btn primary', '◆ LIVE ANOTHER FUTURE');
    const title = el('button', 'btn', 'TITLE');
    box.append(again, title);
    this.ui.root.querySelector('.ui-layer')!.appendChild(box);
    await new Promise<void>((resolve) => {
      again.addEventListener('click', () => { audio.sfx('confirm'); box.remove(); resolve(); void this.play(true); });
      title.addEventListener('click', () => { audio.sfx('confirm'); box.remove(); resolve(); this.onExit(); });
    });
  }
}

export function seenEndings(): string[] {
  try { return JSON.parse(localStorage.getItem('elysium.endings') ?? '[]'); } catch { return []; }
}

function recordEnding(id: string): string[] {
  const seen = seenEndings();
  if (!seen.includes(id)) seen.push(id);
  try { localStorage.setItem('elysium.endings', JSON.stringify(seen)); } catch { /* ignore */ }
  return seen;
}
