import { CHARACTERS } from '../content/characters';
import { CHAPTERS, INTRO_LINES } from '../content/scenario';
import { audio } from '../engine/audio';
import { ellipse, glow, line, mix, px, rect, type Ctx } from '../engine/paint';
import type { View } from '../engine/screen';
import { R, C } from '../art/palette';
import { drawPlanet } from '../art/planets';
import { drawBigStation, drawShip } from '../art/ships';
import { bakeGalaxy, bakeNebula, drawMeteors, Starfield } from '../art/sky';
import type { GameState } from '../sim/types';
import { SECTORS } from '../world/map';
import { el, typewrite } from '../ui/dom';

/**
 * Cinematics. Each is a canvas View plus a caption layer. They're short and
 * skippable: pressing E marks you ready, and the host moves on when everyone
 * is (or when the timer runs out).
 */

const nebulaCache = new Map<string, HTMLCanvasElement>();
function nebula(key: string, seed: number, ramp: readonly string[], w = 900, h = 520) {
  let c = nebulaCache.get(key);
  if (!c) { c = bakeNebula({ seed, w, h, ramp, base: R.space, scale: 0.006, coverage: 0.45 }); nebulaCache.set(key, c); }
  return c;
}

export class Captions {
  readonly root = el('div', 'cine');
  private text = el('div', 'cine-text');
  private title = el('div', 'cine-title');
  private foot = el('div', 'cine-foot');
  constructor(parent: HTMLElement) { this.root.append(this.title, this.text, this.foot); parent.append(this.root); }
  async say(t: string, ms = 26) { this.text.classList.remove('out'); await typewrite(this.text, t, ms, 0.8).done; }
  clear() { this.text.classList.add('out'); }
  heading(t: string, sub = '') { this.title.innerHTML = t ? `<div>${t}</div>${sub ? `<small>${sub}</small>` : ''}` : ''; }
  footer(html: string) { this.foot.innerHTML = html; }
  destroy() { this.root.remove(); }
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

// ---------------------------------------------------------------------------
// Intro
// ---------------------------------------------------------------------------

export class IntroView implements View {
  shot = 0;
  private galaxy = bakeGalaxy(3, 90, 40);
  private stars = new Starfield(4, 220, 900, 520);
  draw(g: Ctx, w: number, h: number, t: number) {
    const neb = nebula('intro', 21, R.nebula);
    g.drawImage(neb, Math.round((w - neb.width) / 2 - t * 2), Math.round((h - neb.height) / 2));
    this.stars.draw(g, t, t * 6, 0);
    drawMeteors(g, t, 5, 3);
    if (this.shot === 0) {
      const z = 1 + t * 0.02;
      const gw = this.galaxy.width * z, gh = this.galaxy.height * z;
      g.drawImage(this.galaxy, Math.round(w / 2 - gw / 2), Math.round(h * 0.42 - gh / 2), Math.round(gw), Math.round(gh));
    } else if (this.shot === 1) {
      drawPlanet(g, w * 0.2, h * 0.95, { kind: 'terra', r: 90, spin: t * 0.004 });
      drawBigStation(g, Math.round(w * 0.5 - 50 + Math.sin(t * 0.3) * 3), Math.round(h * 0.38), t);
    } else {
      drawPlanet(g, w * 0.82, h * 0.25, { kind: 'luna', r: 26, spin: t * 0.01 });
      drawBigStation(g, Math.round(w * 0.22), Math.round(h * 0.48), t, false);
      const k = Math.min(1, t / 8);
      drawShip(g, 'vanta', Math.round(w * 0.95 - k * w * 0.25), Math.round(h * 0.4), t, -1);
      if (Math.sin(t * 4) > 0) px(g, Math.round(w * 0.95 - k * w * 0.25) - 2, Math.round(h * 0.4) + 3, C.red);
    }
  }
}

export async function playIntro(view: IntroView, cap: Captions, alive: () => boolean) {
  audio.setMood('space');
  cap.heading('');
  const beats: [number, string][] = [[0, INTRO_LINES[0]], [0, INTRO_LINES[1]], [1, INTRO_LINES[2]], [2, INTRO_LINES[3]]];
  for (const [shot, line] of beats) {
    if (!alive()) return;
    view.shot = shot;
    await cap.say(line);
    await sleep(1900);
    cap.clear();
    await sleep(350);
  }
  if (!alive()) return;
  cap.heading('ELYSIUM', 'A council in the dark');
  audio.sfx('reveal');
  await sleep(2600);
}

// ---------------------------------------------------------------------------
// Chapter result
// ---------------------------------------------------------------------------

export class ResultView implements View {
  constructor(private s: GameState) {}
  draw(g: Ctx, w: number, h: number, t: number) {
    const s = this.s;
    const res = s.council[s.council.length - 1];
    const neb = nebula('res' + s.chapter, 30 + s.chapter, s.chapter === 0 ? R.deep : R.violet);
    g.drawImage(neb, Math.round((w - neb.width) / 2), Math.round((h - neb.height) / 2));
    const win = res?.winner;
    if (s.chapter === 0) {
      // The grid: an arc of satellites; the Elysium; the ship from Ceres.
      const cx = w / 2, cy = h * 0.55;
      drawBigStation(g, Math.round(cx - 140), Math.round(cy - 20), t, win === 'aim' || !win);
      const aimed = win === 'aim';
      for (let i = 0; i < 26; i++) {
        const a = -1.2 + i * 0.1;
        const x = cx + Math.cos(a) * w * 0.34, y = cy + Math.sin(a) * h * 0.42;
        rect(g, x - 1, y, 3, 1, '#8a98cc'); px(g, x, y - 1, aimed && Math.sin(t * 5 + i) > 0 ? C.red : '#5ee8f0');
        if (aimed && t > 1) line(g, x, y, cx + w * 0.3, cy - 10, i % 4 ? mix('#ff4a5a', '#0b0f22', 0.6) : '#ff4a5a', 3, Math.floor(t * 10));
      }
      const shipX = win === 'berth' ? cx + w * 0.3 - Math.min(1, t / 6) * (w * 0.3 - 40) : win === 'aim' ? cx + w * 0.3 + t * 8 : !win ? cx + w * 0.3 - t * 6 : cx + w * 0.3;
      drawShip(g, 'vanta', Math.round(shipX), Math.round(cy - 12), t, -1);
      if (win === 'hail') for (let r = 0; r < 3; r++) { const rr = ((t * 30 + r * 20) % 60); ellipse(g, cx + w * 0.3, cy - 9, rr, rr * 0.6, (nx, ny) => (nx * nx + ny * ny > 0.9 ? '#5ee8f0' : null)); }
      if (win === 'board') { const k = Math.min(1, t / 6); drawShip(g, 'concord', Math.round(cx - 80 + k * (w * 0.3 + 60)), Math.round(cy - 4), t, 1); }
    } else {
      // The relay network: colonies around a star, links lit (or not).
      const cx = w / 2, cy = h * 0.5;
      glow(g, cx, cy, 2, 26, '#ffc46a', 0.7);
      ellipse(g, cx, cy, 6, 6, '#fff0c0');
      const cols = s.players.map((p) => CHARACTERS[p.char].color);
      for (let i = 0; i < 7; i++) {
        const a = i * 0.9 + t * 0.03, r = 60 + (i % 3) * 34;
        const x = cx + Math.cos(a) * r * 1.6, y = cy + Math.sin(a) * r * 0.8;
        drawPlanet(g, x, y, { kind: i % 2 ? 'europa' : 'mire', r: 5 + (i % 3) * 2, spin: t * 0.02 + i });
        const lit = win === 'shared' ? cols[i % cols.length] : win === 'custody' ? cols[0] : win === 'colonies' ? '#a8f0a0' : null;
        if (lit && Math.sin(t * 3 + i) > -0.5) line(g, cx, cy, x, y, lit, 2, Math.floor(t * 8));
        if (win === 'colonies' && Math.sin(t * 5 + i) > 0) { px(g, x + 8, y - 6, '#a8f0a0'); px(g, x + 9, y - 6, '#a8f0a0'); }
        if (!win || win === 'dark') { if (Math.sin(t * 2 + i * 3) > 0.9) px(g, x, y - 9, C.red); }
      }
    }
    void SECTORS;
  }
}

export async function playResult(s: GameState, cap: Captions, alive: () => boolean) {
  const res = s.council[s.council.length - 1];
  const ch = CHAPTERS[res?.chapter ?? s.chapter];
  audio.setMood(res?.winner ? 'future' : 'tension');
  const win = res?.winner ? ch.ballot.find((b) => b.id === res.winner) : null;
  const tally = res ? Object.entries(res.tally).map(([k, v]) => `${ch.ballot.find((b) => b.id === k)?.label ?? k}: ${v}`).join('  ·  ') : '';
  cap.heading(win ? `The council chose: ${win.label}` : 'The council could not agree', tally);
  audio.sfx('reveal');
  const lines = [...(res?.outcome ?? [])];
  if (res?.accused) {
    const p = s.players.find((x) => x.id === res.accused!.id);
    lines.push(res.accused.guilty ? `${p?.name} was accused, and the evidence held. They walked out of the chamber with less than they walked in with.` : `${p?.name} was accused. Nothing stuck. The accusers lost face.`);
  }
  for (const l of lines) {
    if (!alive()) return;
    await cap.say(l, 22);
    await sleep(1700);
  }
}

// ---------------------------------------------------------------------------
// Ending
// ---------------------------------------------------------------------------

export class EndingView implements View {
  private stars = new Starfield(8, 240, 900, 520);
  constructor(private s: GameState) {}
  draw(g: Ctx, w: number, h: number, t: number) {
    const s = this.s;
    const neb = nebula('end', s.ending?.id === 'breach' ? 66 : 44, s.ending?.id === 'breach' ? R.ash : s.ending?.id === 'armed' ? R.violet : R.nebulaPink);
    g.drawImage(neb, Math.round((w - neb.width) / 2), Math.round((h - neb.height) / 2));
    this.stars.draw(g, t, t * 3, 0);
    // The sky divided: one arc per sector, coloured by who holds it.
    const cx = w * 0.3, cy = h * 0.5, R0 = Math.min(w, h) * 0.3;
    drawPlanet(g, cx, cy, { kind: 'terra', r: Math.round(R0 * 0.35), spin: t * 0.01 });
    SECTORS.forEach((sec, i) => {
      const owner = s.sectors[sec.id].owner;
      const p = s.players.find((x) => x.id === owner);
      const col = p ? CHARACTERS[p.char].color : '#3a4068';
      const a0 = (i / SECTORS.length) * Math.PI * 2 + t * 0.05, a1 = a0 + (Math.PI * 2) / SECTORS.length - 0.12;
      for (let a = a0; a < a1; a += 0.01) {
        for (let r = R0 * 0.62; r < R0 * 0.62 + 4; r++) px(g, cx + Math.cos(a) * r, cy + Math.sin(a) * r * 0.9, Math.sin(a * 40 + t * 3) > -0.6 ? col : mix(col, '#000000', 0.5));
      }
      if (s.ending?.id === 'breach' && Math.sin(t * 6 + i) > 0.8) glow(g, cx + Math.cos(a0) * R0 * 0.62, cy + Math.sin(a0) * R0 * 0.56, 0, 8, '#ff8a3a', 0.8);
    });
  }
}

export async function playEnding(s: GameState, cap: Captions, alive: () => boolean) {
  const e = s.ending!;
  audio.setMood(e.id === 'breach' ? 'crisis' : 'future');
  cap.heading(e.title);
  audio.sfx('chord');
  for (const l of e.lines) {
    if (!alive()) return;
    await cap.say(l, 24);
    await sleep(1600);
  }
}
