import { CHARACTERS } from '../content/characters';
import { NPC, type NpcId } from '../content/npcs';
import { CHAPTERS, INTRO_LINES, YEARS, dominant, type Axis } from '../content/scenario';
import { audio } from '../engine/audio';
import { ellipse, glow, line, mix, px, rect, type Ctx } from '../engine/paint';
import type { View } from '../engine/screen';
import { R, C } from '../art/palette';
import { drawPlanet } from '../art/planets';
import { drawBigStation, drawShip } from '../art/ships';
import { bakeGalaxy, bakeNebula, drawMeteors, Starfield } from '../art/sky';
import { drawFigure, portrait } from '../art/chars';
import { npcSprite } from '../art/sprites';
import { AXIS_COLOR } from '../art/chamber';
import type { GameState } from '../sim/types';
import { el, typewrite } from '../ui/dom';

/**
 * Cinematics. Each is a canvas View plus a caption layer. Nothing advances on
 * its own: the reader clicks the text box (or presses E / Space / Enter) for
 * the next line, and a Skip button jumps to the end. When you're done you're
 * marked ready, and the host moves on once everyone is.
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
  private more = el('div', 'cine-more hidden', '▼');
  private poke: (() => void) | null = null;
  /** Set by Skip: every remaining wait resolves at once. */
  skipped = false;
  private onKey = (e: KeyboardEvent) => {
    if (!this.root.isConnected) { window.removeEventListener('keydown', this.onKey); return; }
    if (e.repeat || e.target instanceof HTMLInputElement) return;
    if (['e', ' ', 'enter'].includes(e.key.toLowerCase())) { e.preventDefault(); this.poke?.(); }
  };
  constructor(parent: HTMLElement) {
    this.root.append(this.title, this.text, this.more, this.foot);
    this.root.addEventListener('pointerdown', (e) => { if (!(e.target as HTMLElement).closest('button')) this.poke?.(); });
    window.addEventListener('keydown', this.onKey);
    parent.append(this.root);
  }
  /** Type a line. A click finishes it early. */
  async say(t: string, ms = 26) {
    if (this.skipped) return;
    this.text.classList.remove('out', 'empty');
    this.more.classList.add('hidden');
    const tw = typewrite(this.text, t, ms, 0.8);
    this.poke = () => tw.skip();
    await tw.done;
    this.poke = null;
  }
  /** Wait for a click (or a key) before going on. */
  next() {
    if (this.skipped) return Promise.resolve();
    this.more.classList.remove('hidden');
    this.root.classList.add('waiting');
    return new Promise<void>((res) => {
      this.poke = () => { this.poke = null; this.more.classList.add('hidden'); this.root.classList.remove('waiting'); audio.sfx('blip'); res(); };
    });
  }
  /** A line, then wait for the reader. */
  async line(t: string, ms = 26) { await this.say(t, ms); await this.next(); }
  skip() { this.skipped = true; this.poke?.(); }
  clear() { this.text.classList.add('out'); }
  heading(t: string, sub = '') { this.title.innerHTML = t ? `<div>${esc(t)}</div>${sub ? `<small>${esc(sub)}</small>` : ''}` : ''; }
  footer(html: string) { this.foot.innerHTML = html; }
  destroy() { this.poke = null; window.removeEventListener('keydown', this.onKey); this.root.remove(); }
}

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
      drawPlanet(g, w * 0.78, h * 0.32, { kind: 'luna', r: 30, spin: t * 0.01 });
      drawBigStation(g, Math.round(w * 0.22), Math.round(h * 0.48), t, false);
      // Ice glinting on Luma.
      if (Math.sin(t * 3) > 0) { px(g, Math.round(w * 0.78) - 8, Math.round(h * 0.32) - 4, C.cyanHi); px(g, Math.round(w * 0.78) - 6, Math.round(h * 0.32) - 2, C.cyan); }
    }
  }
}

export async function playIntro(view: IntroView, cap: Captions, alive: () => boolean) {
  audio.setMood('space');
  cap.heading('');
  const beats: [number, string][] = [[0, INTRO_LINES[0]], [0, INTRO_LINES[1]], [1, INTRO_LINES[2]], [2, INTRO_LINES[3]]];
  for (const [shot, ln] of beats) {
    if (!alive()) return;
    view.shot = shot;
    await cap.line(ln);
  }
  if (!alive()) return;
  cap.clear();
  cap.heading('ELYSIUM', 'How can we keep space peaceful when countries depend on it for military and national security?');
  audio.sfx('reveal');
  await cap.next();
}

// ---------------------------------------------------------------------------
// Outside: what the decision did to Luma
// ---------------------------------------------------------------------------

/** The axis a council result pushed hardest (null = deadlock). */
function resultAxis(s: GameState): Axis | null {
  const res = s.council[s.council.length - 1];
  if (!res) return null;
  const ch = CHAPTERS[res.chapter];
  const win = res.winner ? ch.ballot.find((b) => b.id === res.winner) : null;
  if (!win) return null;
  return (Object.entries(win.axis).sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))[0]?.[0] as Axis) ?? null;
}

/** Luma, dressed by a world axis. Used after councils and in the ending. */
function drawLumaScene(g: Ctx, w: number, h: number, t: number, axis: Axis | null, chapter: number, k: number) {
  const lx = Math.round(w * 0.64), ly = Math.round(h * 0.5), lr = Math.round(Math.min(w, h) * 0.22);
  drawPlanet(g, lx, ly, { kind: 'luna', r: lr, spin: t * 0.004 });
  drawBigStation(g, Math.round(w * 0.1), Math.round(h * 0.2), t, axis === 'military');
  // Colonies the water goes to.
  const cols: [number, number][] = [[w * 0.12, h * 0.78], [w * 0.3, h * 0.88], [w * 0.92, h * 0.85], [w * 0.95, h * 0.15]];
  cols.forEach(([x, y], i) => drawPlanet(g, x, y, { kind: i % 2 ? 'europa' : 'mire', r: 7 + (i % 2) * 3, spin: t * 0.02 + i }));
  if (chapter >= 1) {
    // Water routes.
    cols.forEach(([x, y], i) => {
      const closed = axis === 'divided' ? i % 2 === 0 : axis === null ? i < 2 : false;
      const col = closed ? '#ff4a5a' : axis === 'corporate' ? '#ffc84a' : '#9ad8ff';
      line(g, lx, ly, x, y, col, 3, Math.floor(t * 8));
      if (!closed) { const q = (t * 0.15 + i * 0.25) % 1; rect(g, lx + (x - lx) * q, ly + (y - ly) * q, 2, 2, '#ffffff'); }
    });
  }
  const show = Math.min(1, k);
  switch (axis) {
    case 'military':
      // A ring of patrol boats around the moon.
      for (let i = 0; i < 6; i++) {
        const a = t * 0.15 + i * 1.05, x = lx + Math.cos(a) * (lr + 26), y = ly + Math.sin(a) * (lr + 10) * 0.5;
        if (i / 6 < show) { drawShip(g, 'vanta', Math.round(x - 8), Math.round(y - 3), t, Math.cos(a + 1.57) > 0 ? 1 : -1); if (Math.sin(t * 6 + i) > 0) px(g, x, y - 4, C.red); }
      }
      break;
    case 'shared':
      // A station on the surface; small ships come and go freely.
      rect(g, lx - 10, ly - lr + 2, 20, 6, '#c8d8f0'); rect(g, lx - 2, ly - lr - 6, 4, 8, '#e0ecff');
      glow(g, lx, ly - lr, 2, 10, '#7ae89a', 0.4);
      for (let i = 0; i < 7; i++) {
        const q = ((t * 0.08 + i / 7) % 1);
        if (i / 7 < show) drawShip(g, i % 2 ? 'mirrow' : 'drift', Math.round(w * 0.15 + (lx - w * 0.15) * q), Math.round(h * 0.25 + Math.sin(i * 2 + q * 3) * 30 + i * 8), t, 1);
      }
      break;
    case 'corporate':
      // Mining rigs with gold lights, and a billboard in orbit.
      for (let i = 0; i < 5; i++) {
        const a = -2.4 + i * 0.35, x = lx + Math.cos(a) * lr * 0.9, y = ly + Math.sin(a) * lr * 0.9;
        if (i / 5 < show) { rect(g, x - 2, y - 6, 4, 6, '#6a5a3a'); px(g, x, y - 7, Math.sin(t * 4 + i) > 0 ? '#ffc84a' : '#8a6a2a'); }
      }
      rect(g, lx + lr + 10, ly - lr - 10, 40, 16, '#2a1e08');
      rect(g, lx + lr + 11, ly - lr - 9, 38, 14, Math.sin(t * 2) > 0 ? '#ffc84a' : '#ff8ac8');
      for (let i = 0; i < 6; i++) rect(g, lx + lr + 15 + i * 5, ly - lr - 4, 3, 3, '#2a1e08');
      break;
    case 'divided':
      // Four claims, four fences.
      ['#ff5a5a', '#7ae89a', '#ffc84a', '#5ee8f0'].forEach((c, i) => {
        const a0 = i * Math.PI / 2;
        for (let r = 0; r < lr * show; r += 2) px(g, lx + Math.cos(a0) * r, ly + Math.sin(a0) * r, c);
        for (let a = a0; a < a0 + Math.PI / 2; a += 0.08) px(g, lx + Math.cos(a) * (lr + 6), ly + Math.sin(a) * (lr + 6), c);
      });
      break;
    default:
      // Deadlock: several crews land at once, from every direction.
      for (let i = 0; i < 4; i++) {
        const q = Math.min(1, t / 8);
        const sx = i % 2 ? w + 20 : -40, sy = h * (0.2 + i * 0.2);
        drawShip(g, (['vanta', 'halcyon', 'concord', 'drift'] as const)[i], Math.round(sx + (lx - sx) * q * 0.85), Math.round(sy + (ly - sy) * q * 0.85), t, i % 2 ? -1 : 1);
      }
  }
}

export class ResultView implements View {
  /** 'outside' (the decision) or 'jump' (ten years later). */
  mode: 'outside' | 'jump' = 'outside';
  private stars = new Starfield(9, 200, 900, 520);
  private t0 = 0;
  constructor(private s: GameState) {}
  draw(g: Ctx, w: number, h: number, t: number) {
    const s = this.s;
    if (this.mode === 'outside') {
      const axis = resultAxis(s);
      const neb = nebula('res' + (axis ?? 'none'), 30 + s.chapter, axis === 'military' ? R.alert : axis === 'corporate' ? R.haze : axis === 'shared' ? R.deep : R.violet);
      g.drawImage(neb, Math.round((w - neb.width) / 2), Math.round((h - neb.height) / 2));
      this.stars.draw(g, t, t * 3, 0);
      drawLumaScene(g, w, h, t, axis, s.chapter, t / 3);
      this.t0 = t;
      return;
    }
    // Ten years later: the people who stayed, as they are now.
    const tt = t - this.t0;
    const neb = nebula('jump', 51, R.deep);
    g.drawImage(neb, Math.round((w - neb.width) / 2), Math.round((h - neb.height) / 2));
    this.stars.draw(g, t, t * 12, 0);
    const vs = s.vignettes;
    const n = vs.length || 1;
    vs.forEach((v, i) => {
      const cx = Math.round(w * (i + 0.5) / n), cy = Math.round(h * 0.52);
      const appear = Math.min(1, Math.max(0, (tt - i * 0.5) / 0.6));
      if (appear <= 0) return;
      glow(g, cx, cy - 10, 4, 34, '#8e74c0', 0.35 * appear, 0.7);
      ellipse(g, cx, cy + 2, 18, 4, '#141a38');
      const img = npcSprite(v.npc as NpcId, Math.floor(t * 2) % 2, v.variant);
      const sc = 2;
      g.drawImage(img, Math.round(cx - img.width * sc / 2), Math.round(cy - img.height * sc + 2 + (1 - appear) * 10), img.width * sc, img.height * sc);
    });
  }
}

export async function playResult(s: GameState, view: ResultView, cap: Captions, labels: HTMLElement, alive: () => boolean) {
  const res = s.council[s.council.length - 1];
  const ch = CHAPTERS[res?.chapter ?? s.chapter];
  audio.setMood(res?.winner ? 'future' : 'tension');
  const win = res?.winner ? ch.ballot.find((b) => b.id === res.winner) : null;
  const tally = res ? Object.entries(res.tally).map(([k, v]) => `${ch.ballot.find((b) => b.id === k)?.label ?? k}: ${v}`).join('  ·  ') : '';
  cap.heading(win ? win.label : 'No decision', tally);
  audio.sfx('reveal');
  const lines = [...(res?.outcome ?? []), ...(res?.news ?? []).slice(0, 2)];
  for (const l of lines.slice(0, 3)) {
    if (!alive()) return;
    await cap.line(l, 18);
  }
  if (!alive() || !s.vignettes.length || s.chapter >= CHAPTERS.length - 1) return;
  cap.clear();
  view.mode = 'jump';
  audio.sfx('riser');
  const next = YEARS[Math.min(YEARS.length - 1, (res?.chapter ?? s.chapter) + 1)];
  cap.heading('Ten years later', String(next));
  // Captions under each figure.
  labels.className = 'vignettes';
  labels.replaceChildren(...s.vignettes.map((v, i) => {
    const d = el('div', 'vig');
    d.style.animationDelay = `${i * 0.5}s`;
    d.innerHTML = `<b>${esc(NPC[v.npc as NpcId]?.name ?? v.npc)}</b><span>${esc(v.line)}</span>`;
    return d;
  }));
  await cap.next();
}

// ---------------------------------------------------------------------------
// Ending: four parts, then the reveal
// ---------------------------------------------------------------------------

export class EndingView implements View {
  part: 'moments' | 'winner' | 'future' | 'object' | 'title' = 'moments';
  /** Which player's moment is showing. */
  who = 0;
  private stars = new Starfield(8, 240, 900, 520);
  private partAt = 0;
  private lastPart = '';
  constructor(private s: GameState) {}
  draw(g: Ctx, w: number, h: number, t: number) {
    const s = this.s, e = s.ending!;
    if (this.lastPart !== this.part + this.who) { this.lastPart = this.part + this.who; this.partAt = t; }
    const pt = t - this.partAt;
    switch (this.part) {
      case 'moments': {
        // The ship, emptying out. One player at a time, in their colour.
        const p = s.players[this.who % s.players.length];
        const c = CHARACTERS[p.char];
        g.drawImage(nebula('moments', 14, R.deep), Math.round((w - 900) / 2), Math.round((h - 520) / 2));
        this.stars.draw(g, t, t * 2, 0);
        rect(g, 0, Math.round(h * 0.72), w, h, '#141a38');
        for (let x = 0; x < w; x += 16) rect(g, x, Math.round(h * 0.72), 1, h, '#1f2650');
        glow(g, w / 2, h * 0.62, 8, 70, c.color, 0.25, 0.8);
        const walk = Math.min(1, pt / 1.6);
        drawFigure(g, p.char, Math.round(w / 2 - 40 + walk * 40), Math.round(h * 0.74), t, 3, { frame: walk < 1 ? 1 + (Math.floor(t * 8) % 4) : 0, dir: walk < 1 ? 2 : 0, mood: s.ending!.winner === p.id ? 'happy' : 'neutral' });
        break;
      }
      case 'winner': {
        g.drawImage(nebula('win', 61, R.nebulaPink), Math.round((w - 900) / 2), Math.round((h - 520) / 2));
        this.stars.draw(g, t, t * 4, 0);
        const win = s.players.find((p) => p.id === e.winner) ?? s.players[0];
        const others = s.players.filter((p) => p !== win);
        others.forEach((p, i) => drawFigure(g, p.char, Math.round(w * [0.15, 0.85, 0.3, 0.7][i]), Math.round(h * 0.88), t, 2, { mood: 'neutral', dir: 0 }));
        glow(g, w / 2, h * 0.5, 10, 80, CHARACTERS[win.char].color, 0.35, 0.9);
        drawFigure(g, win.char, Math.round(w / 2), Math.round(h * 0.78), t, 4, { mood: 'happy', ability: pt < 2.5 ? { id: CHARACTERS[win.char].abilities[0], age: pt } : null });
        // Confetti in the winner's colours.
        for (let i = 0; i < 70; i++) {
          const x = (i * 97.3 + Math.sin(t + i) * 10) % w, y = ((t * (30 + (i % 5) * 9) + i * 41) % (h + 20)) - 10;
          rect(g, x, y, 2, 1, i % 3 ? CHARACTERS[win.char].colorHi : i % 2 ? C.amber : C.white);
        }
        break;
      }
      case 'future': drawFuture(g, w, h, t, e.id, this.stars); break;
      case 'object': drawObject(g, w, h, t, e.object, s); break;
      case 'title': {
        g.drawImage(nebula('title-end', 12, R.deep), Math.round((w - 900) / 2), Math.round((h - 520) / 2));
        this.stars.draw(g, t, t * 2, 0);
        drawPlanet(g, w * 0.82, h * 0.3, { kind: 'luna', r: 20, spin: t * 0.01 });
        break;
      }
    }
  }
}

/** One thousand years later. */
function drawFuture(g: Ctx, w: number, h: number, t: number, id: string, stars: Starfield) {
  const ramp = id === 'military' ? R.alert : id === 'corporate' ? R.haze : id === 'rebuild' ? R.ash : id === 'divided' ? R.violet : R.deep;
  g.drawImage(nebula('future' + id, 88, ramp), Math.round((w - 900) / 2), Math.round((h - 520) / 2));
  stars.draw(g, t, t * 3, 0);
  const axis: Axis | null = id === 'rebuild' ? null : (id as Axis);
  if (id === 'rebuild') {
    // Pieces of something big, drifting. A small crew welding.
    drawPlanet(g, w * 0.7, h * 0.45, { kind: 'luna', r: 40, spin: t * 0.003 });
    for (let i = 0; i < 14; i++) {
      const x = (w * 0.1 + i * 37 + Math.sin(t * 0.2 + i) * 8) % w, y = h * 0.3 + Math.sin(i * 1.7) * 60;
      rect(g, x, y, 4 + (i % 3) * 3, 2 + (i % 2) * 2, i % 2 ? '#5a4a52' : '#3a2a30');
    }
    drawShip(g, 'drift', Math.round(w * 0.32), Math.round(h * 0.55), t, 1);
    if (Math.sin(t * 20) > 0.3) { glow(g, w * 0.32 + 20, h * 0.55 + 4, 0, 5, '#fff0c0', 0.9); px(g, w * 0.32 + 22, h * 0.55 + 2, '#ffffff'); }
    return;
  }
  drawLumaScene(g, w, h, t, axis, 2, 2);
  if (id === 'military') {
    // A checkpoint gate and a queue.
    const gx = Math.round(w * 0.36), gy = Math.round(h * 0.5);
    rect(g, gx, gy - 40, 6, 80, '#3a0a14'); rect(g, gx + 1, gy - 40, 1, 80, '#ff6a7a');
    for (let i = 0; i < 5; i++) drawShip(g, 'concord', gx - 40 - i * 34, gy - 4 + (i % 2) * 6, t, 1);
    if (Math.sin(t * 4) > 0) glow(g, gx + 3, gy - 42, 0, 8, '#ff4a5a', 0.6);
  } else if (id === 'divided') {
    ['#ff5a5a', '#7ae89a', '#ffc84a', '#5ee8f0'].forEach((c, i) => { for (let y = 0; y < h; y += 3) px(g, w * (0.2 + i * 0.2), y, mix(c, '#000000', 0.4)); });
  } else if (id === 'corporate') {
    for (let i = 0; i < 3; i++) {
      const x = Math.round(w * (0.1 + i * 0.13)), y = Math.round(h * (0.55 + (i % 2) * 0.15));
      rect(g, x, y, 34, 14, '#2a1e08'); rect(g, x + 1, y + 1, 32, 12, Math.sin(t * 3 + i) > 0 ? '#ff8ac8' : '#ffc84a');
      rect(g, x + 4, y + 5, 20, 2, '#2a1e08');
    }
  }
}

/** The object from the start of the game, a thousand years on. */
function drawObject(g: Ctx, w: number, h: number, t: number, obj: string, s: GameState) {
  g.fillStyle = '#0c0a16'; g.fillRect(0, 0, w, h);
  // Museum spot light and plinth.
  const cx = Math.round(w / 2);
  const bh = Math.round(h * 0.72);
  g.save(); g.globalAlpha = 0.13; for (let y = 0; y < bh; y++) { const hw = 10 + (y / bh) * 46; rect(g, Math.round(cx - hw), y, Math.round(hw * 2), 1, '#fff0d8'); } g.restore();
  rect(g, cx - 50, Math.round(h * 0.72), 100, 8, '#3a3048'); rect(g, cx - 44, Math.round(h * 0.72) + 8, 88, h, '#2a2236');
  const base = Math.round(h * 0.72);
  switch (obj) {
    case 'photo': {
      // The council photo: the four of them, as they were.
      rect(g, cx - 48, base - 64, 96, 62, '#6a4a2a'); rect(g, cx - 44, base - 60, 88, 54, '#e8dcc0');
      s.players.forEach((p, i) => {
        const img = portrait(p.char, s.ending?.winner === p.id ? 'happy' : 'neutral', 24, false);
        g.save(); g.filter = 'sepia(0.7)'; g.drawImage(img, cx - 42 + i * 21, base - 50, 20, 20); g.restore();
      });
      rect(g, cx - 40, base - 24, 80, 10, '#a89878');
      break;
    }
    case 'table': {
      rect(g, cx - 60, base - 22, 120, 10, '#4a3060'); rect(g, cx - 60, base - 22, 120, 2, '#8a6aa8');
      rect(g, cx - 56, base - 12, 4, 12, '#2a1e3a'); rect(g, cx + 52, base - 12, 4, 12, '#2a1e3a');
      for (let i = 0; i < 4; i++) rect(g, cx - 30 + i * 14, base - 28, 10, 6, '#f0e8d0');
      rect(g, cx + 20, base - 34, 8, 12, '#a01832'); // the permit stamp
      break;
    }
    case 'lantern': {
      rect(g, cx - 1, base - 70, 2, 10, '#5a4a2a');
      rect(g, cx - 10, base - 60, 20, 26, '#3a2a10'); rect(g, cx - 8, base - 58, 16, 22, '#ffd27a');
      glow(g, cx, base - 46, 4, 30, '#ffd27a', 0.5 + 0.1 * Math.sin(t * 3));
      rect(g, cx - 20, base - 8, 40, 6, '#1a1408'); rect(g, cx - 18, base - 7, 36, 1, '#ffc84a');
      break;
    }
    case 'treaty': {
      for (let i = 0; i < 4; i++) {
        const x = cx - 70 + i * 36;
        rect(g, x, base - 50, 30, 40, '#3a2a40'); rect(g, x + 3, base - 47, 24, 34, '#efe6d0');
        for (let k = 0; k < 6; k++) rect(g, x + 6, base - 42 + k * 5, 14 + ((k + i) % 3) * 2, 1, '#8a7a60');
        rect(g, x, base - 52, 30, 2, ['#ff5a5a', '#7ae89a', '#ffc84a', '#5ee8f0'][i]);
      }
      break;
    }
    default: {
      // The Elysium emblem, scratched.
      ellipse(g, cx, base - 34, 22, 22, (nx, ny) => (Math.hypot(nx, ny) > 0.85 ? '#b896d8' : Math.abs(nx) < 0.12 || Math.abs(ny + 0.2) < 0.1 ? '#e0ccf2' : '#2e3470'));
      line(g, cx - 18, base - 50, cx + 6, base - 20, '#0c0a16');
    }
  }
}

/** Runs the ending: the last moments, one thousand years later, the object,
 *  and only then the winner. Resolves when it reaches the final rankings. */
export async function playEnding(s: GameState, view: EndingView, cap: Captions, alive: () => boolean) {
  const e = s.ending!;
  const name = (id: string) => s.players.find((p) => p.id === id)?.name ?? '';
  audio.setMood('future');
  // 1. Personal moments.
  cap.heading('Leaving the Elysium', String(YEARS[YEARS.length - 1]));
  for (let i = 0; i < s.players.length; i++) {
    if (!alive()) return;
    view.part = 'moments'; view.who = i;
    const m = e.moments.find((x) => x.id === s.players[i].id);
    await cap.line(m?.line ?? '', 20);
  }
  // 2. One thousand years later: what the decisions made.
  if (!alive()) return;
  view.part = 'future';
  cap.clear();
  audio.setMood(e.id === 'rebuild' ? 'crisis' : e.id === 'military' ? 'tension' : 'space');
  audio.sfx('riser');
  cap.heading('One thousand years later', e.title);
  for (const [who, text] of e.scene) {
    if (!alive()) return;
    await cap.line(who ? `${who}: ${text}` : text, 26);
  }
  // 3. The object from the start of the game.
  if (!alive()) return;
  view.part = 'object';
  cap.heading('');
  audio.sfx('chord');
  const [who, text] = e.objectLine;
  await cap.line(who ? `${who}: ${text}` : text, 26);
  // 4. And now: the winner.
  if (!alive()) return;
  view.part = 'winner';
  const top = e.scores[0];
  cap.clear();
  audio.setMood('future');
  cap.heading(`${name(e.winner)} wins`, top ? `${top.total} points${top.objectiveMet ? ' · secret objective complete' : ''}` : '');
  audio.sfx('reveal');
  await cap.next();
  if (!alive()) return;
  cap.clear();
  view.part = 'title';
}

/** The final screen: rankings first, then the secrets and the legacies on
 *  their own tabs, and the buttons to play again. */
export function revealPanel(s: GameState, me: string, host: boolean, on: { replay: () => void; lobby: () => void }): HTMLElement {
  const e = s.ending!;
  const P = (id: string | null) => s.players.find((p) => p.id === id);
  const nm = (id: string | null) => esc(P(id)?.name ?? 'Someone');
  const box = el('div', 'reveal panel');
  const verbs: Record<string, string> = { leak: 'leaked secrets', jam: 'jammed comms', mail: 'redirected deliveries', rumor: 'spread a rumour', loophole: 'slipped in a loophole', interfere: 'changed lab numbers', steal: 'copied research', sabotage: 'sabotaged a console', frame: 'edited the camera log', forge: 'used a forged pass', renege: 'kept a whole team-up pot' };
  const world = e.world;
  const win = P(e.winner);
  const pages = [
    `<div class="rv-list">${e.scores.map((sc) => { const p = P(sc.id)!; const c = CHARACTERS[p.char]; return `<div class="rv-score ${sc.id === me ? 'me' : ''} ${sc.rank === 1 ? 'first' : ''}" style="--c:${c.color}"><span class="sb-rank">${sc.rank}</span><span class="rv-pic" data-id="${p.id}"></span><span class="rv-name">${esc(p.name)}${p.bot ? ' <i>AI</i>' : ''}${sc.id === me ? ' <i>YOU</i>' : ''}<small>${c.name}, ${c.title}</small></span><b>${sc.total}</b><span class="rv-obj ${sc.objectiveMet ? 'met' : ''}">${sc.objectiveMet ? '✓ Objective complete:' : '✗ Objective missed:'} ${esc(sc.objective)}</span></div>`; }).join('')}</div>
      <div class="rv-world">The future you made: <b style="color:${AXIS_COLOR[dominant(world)] ?? '#fff'}">${esc(e.title)}</b><span class="dim"> · Military ${world.military} · Shared ${world.shared} · Corporate ${world.corporate} · Divided ${world.divided}</span></div>`,
    `<div class="rv-cols"><div>
        <div class="j-h">Every scheme</div>
        ${e.schemes.length ? e.schemes.map((x) => `<div>${nm(x.actor)} ${verbs[x.kind] ?? x.kind}${x.target ? ` against ${nm(x.target)}` : ''} ${x.caught ? '<span class="red">· caught</span>' : '<span class="dim">· never caught</span>'}</div>`).join('') : '<div class="dim">Nobody schemed. Really.</div>'}
      </div><div>
        <div class="j-h">Betrayals</div>
        ${e.betrayals.length ? e.betrayals.map((b) => `<div>${nm(b.by)} ${esc(b.what)} (${nm(b.against)})</div>`).join('') : '<div class="dim">None.</div>'}
        <div class="j-h">Alliances</div>
        ${e.teams.length ? e.teams.map((t) => `<div>${nm(t.a)} + ${nm(t.b)}${t.combo ? ` · ${esc(t.combo)}` : ''}</div>`).join('') : '<div class="dim">Nobody trusted anybody.</div>'}
      </div></div>`,
    `${e.legacies.map((l) => `<div class="rv-legacy"><b style="color:${CHARACTERS[P(l.id)!.char].colorHi}">${nm(l.id)}</b> ${esc(l.line)}</div>`).join('')}`,
  ];
  const tabs = ['Rankings', 'Secrets', 'Legacies'];
  box.innerHTML = `
    <div class="rv-title">${win ? `${esc(win.name)} wins` : 'ELYSIUM'}</div>
    <div class="rv-q">How can we keep space peaceful when countries depend on it for military and national security?</div>
    <div class="tabs">${tabs.map((t, i) => `<button class="tab ${i ? '' : 'on'}" data-t="${i}">${t}</button>`).join('')}</div>
    ${pages.map((pg, i) => `<div class="rv-page ${i ? 'hidden' : ''}" data-p="${i}">${pg}</div>`).join('')}
    <div class="rv-buttons">${host ? '<button class="btn big replay">Play again</button><button class="btn ghost lobby">Back to lobby</button>' : '<span class="small dim">The host can start a new game.</span><button class="btn ghost leave">Leave</button>'}</div>`;
  box.querySelectorAll<HTMLElement>('[data-t]').forEach((b) => (b.onclick = () => {
    box.querySelectorAll('[data-t]').forEach((x) => x.classList.toggle('on', x === b));
    box.querySelectorAll<HTMLElement>('[data-p]').forEach((x) => x.classList.toggle('hidden', x.dataset.p !== b.dataset.t));
    audio.sfx('blip');
  }));
  box.querySelectorAll<HTMLElement>('.rv-pic').forEach((slot) => {
    const p = P(slot.dataset.id!)!;
    const img = portrait(p.char, p.id === e.winner ? 'happy' : 'neutral', 32);
    const cv = el('canvas') as HTMLCanvasElement; cv.width = img.width; cv.height = img.height; cv.getContext('2d')!.drawImage(img, 0, 0);
    slot.append(cv);
  });
  box.querySelector('.replay')?.addEventListener('click', on.replay);
  box.querySelector('.lobby')?.addEventListener('click', on.lobby);
  box.querySelector('.leave')?.addEventListener('click', () => { location.href = location.pathname + (location.search.includes('net=local') ? '?net=local' : ''); });
  return box;
}

function esc(s: string) { return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!)); }
