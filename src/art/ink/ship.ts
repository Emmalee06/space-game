import { HH, canvas, ctx2d, mix, type Ctx } from '../../engine/paint';
import { AREAS, FLOOR, type AreaDef, type AreaId, type DoorDef } from '../../explore/layout';
import { brush, cel, fill, glow, line, oval, pixelate, poly, rand, shaft, smooth, vgrad, within, type Pt } from './ink';
import { arch, crystals, leaves, spores, vignette, vines } from './interior';
import { INK as K, MASTER } from './pal';
import { halo, paintSky, planetSprite, spiralGalaxy } from './space';

/**
 * The ark's interiors as side-on, scrolling rooms. Each area is baked once
 * into three pixelated layers — the space seen through its windows (slow
 * parallax), the room itself, and a dark foreground (fast parallax) — and
 * animated on top: lamps breathe, screens scroll, doors slide, holograms turn.
 * Characters are drawn between the room and the foreground by the explore loop.
 */

const gauss = (r: () => number) => (r() + r() + r() - 1.5) / 1.5;
const BACK_PX = 0.3, FRONT_PX = 1.22;

function bake(w: number, draw: (g: Ctx) => void, dither = 0.25, steps = 0) {
  const cv = canvas(Math.ceil(w), HH);
  draw(ctx2d(cv));
  return pixelate(cv, steps ? { pal: MASTER, cut: 0.03, alphaSteps: steps } : { pal: MASTER, dither });
}

// ---------------------------------------------------------------------------
// the view outside (shared by every window on the ship)

let SKY: HTMLCanvasElement | null = null;
function sky() {
  if (SKY) return SKY;
  SKY = paintSky(1900, HH, {
    seed: 77, width: 120, stars: 1800,
    flow: [[-40, 420], [300, 300], [700, 230], [1100, 160], [1500, 120], [1950, 40]],
    cols: [K.vb2, K.vb3, K.periwinkle, K.peri3, K.phlox, K.mist], core: K.phlox2,
    flow2: [[200, -40], [500, 60], [900, 90]], cols2: [K.ph3, K.at2, K.vb2],
    extra: (g) => { spiralGalaxy(g, 1240, 150, 90, 3); glow(g, 520, 380, 300, K.at2, 0.3); },
  });
  const g = ctx2d(SKY);
  const giant = planetSprite('giant', 120, 8, { light: -2.6 });
  g.drawImage(giant, 380 - giant.width / 2, 330 - giant.height / 2);
  const ringed = planetSprite('amber', 34, 4, { ring: true, light: -0.8 });
  g.drawImage(ringed, 1560, 300);
  const moon = planetSprite('moon', 22, 3, { light: -2.3 });
  g.drawImage(moon, 900, 90);
  return SKY;
}

// ---------------------------------------------------------------------------
// building blocks

interface Tone { wall: string; wallSh: string; wallLt: string; trim: string; lamp: string; floor: string; floorLt: string; strip: string }
const TONES: Record<string, Tone> = {
  grand: { wall: K.sl2, wallSh: K.sl0, wallLt: K.sl4, trim: K.vb3, lamp: K.amber, floor: K.vb0, floorLt: K.vb2, strip: K.tq6 },
  cool: { wall: K.sl1, wallSh: K.night, wallLt: K.sl3, trim: K.at2, lamp: K.tq6, floor: K.deep, floorLt: K.ph3, strip: K.turq },
  warm: { wall: K.sl2, wallSh: K.sl0, wallLt: K.sl4, trim: K.rust, lamp: K.amber, floor: K.sl1, floorLt: K.sl3, strip: K.amber },
  war: { wall: K.sl1, wallSh: K.void, wallLt: K.sl3, trim: K.pk2, lamp: K.pink, floor: K.night, floorLt: K.vb1, strip: K.pink },
  green: { wall: K.sl1, wallSh: K.gr0, wallLt: K.sl3, trim: K.gr4, lamp: K.tq6, floor: K.gr1, floorLt: K.gr3, strip: K.turq },
};

/** The hull wall: stone-and-plate panels, rows offset, worn and lit from the lamps. */
function wall(g: Ctx, w: number, top: number, t: Tone, seed: number) {
  vgrad(g, 0, 0, w, FLOOR, [[0, K.night], [0.25, t.wallSh], [1, t.wall]]);
  const r = rand(seed);
  const rowH = 44;
  for (let y = top; y < FLOOR - 10; y += rowH) {
    const off = ((y / rowH) % 2) * 60;
    for (let x = -off; x < w; x += 120) {
      const pw = 116, ph = rowH - 4;
      const c = mix(t.wall, r() > 0.5 ? t.wallSh : t.wallLt, r() * 0.35);
      fill(g, poly([[x + 2, y + 2], [x + pw, y + 2], [x + pw, y + ph], [x + 2, y + ph]]), c);
      line(g, [[x + 3, y + 3], [x + pw - 1, y + 3]], 1, mix(t.wallLt, c, 0.4));
      line(g, [[x + 3, y + ph], [x + pw - 1, y + ph]], 1, t.wallSh);
      if (r() > 0.7) { g.globalAlpha = 0.4; brush(g, [[x + 10 + r() * 60, y + 6], [x + 20 + r() * 80, y + ph - 4]], 1.2, 0.4, t.wallSh); g.globalAlpha = 1; }
      if (r() > 0.85) for (const [bx, by] of [[x + 8, y + 8], [x + pw - 8, y + 8], [x + 8, y + ph - 6], [x + pw - 8, y + ph - 6]]) fill(g, oval(bx, by, 1.4, 1.4), t.wallLt);
    }
  }
  // the ceiling: a dark vault band
  vgrad(g, 0, 0, w, top + 30, [[0, K.void], [1, 'rgba(4,6,28,0)']]);
}

/** A column with capital and plinth. */
function pilaster(g: Ctx, x: number, top: number, t: Tone, wpx = 44) {
  const col = poly([[x - wpx / 2, top], [x + wpx / 2, top], [x + wpx / 2, FLOOR], [x - wpx / 2, FLOOR]]);
  cel(g, col, { base: t.wall, shade: t.wallSh, light: t.wallLt }, [8, 0], [-3, 0]);
  for (const [y, h] of [[top, 16], [FLOOR - 22, 22]] as const) cel(g, poly([[x - wpx / 2 - 8, y], [x + wpx / 2 + 8, y], [x + wpx / 2 + 8, y + h], [x - wpx / 2 - 8, y + h]]), { base: t.wallLt, shade: t.wallSh, light: K.peri2 }, [4, 3], [-2, -2]);
  line(g, [[x - wpx / 2 + 6, top + 20], [x - wpx / 2 + 6, FLOOR - 26]], 1.5, mix(t.wallLt, K.peri2, 0.4));
  line(g, [[x + 4, top + 26], [x + 4, FLOOR - 30]], 1, t.trim);
}

/** Ribs of the vault between columns. */
function ribs(g: Ctx, cols: number[], top: number, t: Tone) {
  for (let i = 0; i < cols.length - 1; i++) {
    const a = cols[i], b = cols[i + 1], m = (a + b) / 2;
    g.lineWidth = 10; g.strokeStyle = t.wallSh;
    g.beginPath(); g.moveTo(a, top + 20); g.quadraticCurveTo(m, top - 60, b, top + 20); g.stroke();
    g.lineWidth = 2; g.strokeStyle = t.wallLt;
    g.beginPath(); g.moveTo(a, top + 16); g.quadraticCurveTo(m, top - 64, b, top + 16); g.stroke();
  }
}

/** A wall lamp with its pool of light (the flicker is animated). */
function lamp(g: Ctx, x: number, y: number, c: string) {
  glow(g, x, y + 30, 120, c, 0.22);
  cel(g, poly([[x - 7, y - 10], [x + 7, y - 10], [x + 5, y + 8], [x - 5, y + 8]]), { base: K.sl3, shade: K.sl0, light: K.sl4 }, [2, 2]);
  fill(g, oval(x, y, 4, 6), c);
  fill(g, oval(x - 1, y - 2, 1.5, 2.5), K.white);
}

/** The deck: polished, seams, a light strip along the wall, reflections of the lamps. */
function floor(g: Ctx, w: number, t: Tone, lamps: number[]) {
  vgrad(g, 0, FLOOR - 4, w, HH - FLOOR + 4, [[0, t.floorLt], [0.12, t.floor], [1, K.void]]);
  for (let k = 0; k < 7; k++) { const y = FLOOR + 6 + Math.pow(k / 7, 1.6) * (HH - FLOOR); line(g, [[0, y], [w, y]], 1, mix(t.floor, K.void, 0.4)); }
  for (let x = 0; x < w; x += 90) line(g, [[x, FLOOR], [x - 30, HH]], 1, mix(t.floor, K.void, 0.35));
  // the skirting light strip
  line(g, [[0, FLOOR - 3], [w, FLOOR - 3]], 2, t.strip);
  glow(g, w / 2, FLOOR - 3, 1, t.strip, 0);
  g.globalAlpha = 0.18; line(g, [[0, FLOOR + 2], [w, FLOOR + 2]], 6, t.strip); g.globalAlpha = 1;
  // reflections
  for (const x of lamps) { g.globalAlpha = 0.25; brush(g, [[x, FLOOR + 4], [x + 2, FLOOR + 60], [x, FLOOR + 110]], 10, 2, t.lamp); g.globalAlpha = 1; glow(g, x, FLOOR + 30, 50, t.lamp, 0.12); }
}

/** Punch a window through the wall so the sky layer shows. */
function punch(g: Ctx, path: Path2D) {
  g.save(); g.globalCompositeOperation = 'destination-out'; g.fillStyle = '#000'; g.fill(path); g.restore();
}

/** A window frame around a punched hole: thick bezel, lit lip, mullions. */
function frame(g: Ctx, path: Path2D, t: Tone, lw = 14) {
  g.lineWidth = lw; g.strokeStyle = K.sl1; g.stroke(path);
  g.lineWidth = 3; g.strokeStyle = t.wallLt; g.save(); g.translate(-2, -2); g.stroke(path); g.restore();
  g.lineWidth = 2; g.strokeStyle = K.phlox; g.save(); g.translate(1, 1); g.globalAlpha = 0.6; g.stroke(path); g.restore();
}

/** A door frame in the back wall (panels are animated). */
function doorFrame(g: Ctx, d: DoorDef, t: Tone) {
  const x = d.x;
  if (d.kind === 'edge') {
    // the hall opens into the next room: a deep archway with light spilling out
    const left = x < 200;
    const cx = left ? 30 : x;
    const a = arch(cx, FLOOR, 180, 300);
    vgrad(g, cx - 90, FLOOR - 300, 180, 300, [[0, K.night], [1, t.wallSh]]);
    within(g, a, () => { glow(g, cx, FLOOR - 120, 160, t.lamp, 0.35); glow(g, cx, FLOOR - 40, 90, K.mist, 0.25); });
    g.lineWidth = 16; g.strokeStyle = t.wallSh; g.stroke(a);
    g.lineWidth = 3; g.strokeStyle = t.wallLt; g.stroke(arch(cx - 3, FLOOR, 172, 296));
    return;
  }
  const W = d.kind === 'grand' ? 190 : d.kind === 'lift' ? 120 : 112;
  const H = d.kind === 'grand' ? 270 : 196;
  const a = d.kind === 'lift' ? poly([[x - W / 2, FLOOR], [x - W / 2, FLOOR - H], [x + W / 2, FLOOR - H], [x + W / 2, FLOOR]]) : arch(x, FLOOR, W, H);
  // recess
  fill(g, d.kind === 'lift' ? poly([[x - W / 2 - 14, FLOOR], [x - W / 2 - 14, FLOOR - H - 14], [x + W / 2 + 14, FLOOR - H - 14], [x + W / 2 + 14, FLOOR]]) : arch(x, FLOOR, W + 30, H + 22), t.wallSh);
  fill(g, a, K.void);
  g.lineWidth = 6; g.strokeStyle = d.kind === 'grand' ? K.vb3 : t.wallLt; g.stroke(a);
  g.lineWidth = 2; g.strokeStyle = t.strip; g.globalAlpha = 0.8; g.stroke(d.kind === 'lift' ? a : arch(x, FLOOR, W - 10, H - 8)); g.globalAlpha = 1;
  // the room beyond, glimpsed when the door opens
  within(g, a, () => { vgrad(g, x - W / 2, FLOOR - H, W, H, [[0, K.night], [1, t.wall]]); glow(g, x, FLOOR - H * 0.4, W, t.lamp, 0.4); });
  // plaque above
  cel(g, poly([[x - 60, FLOOR - H - 46], [x + 60, FLOOR - H - 46], [x + 60, FLOOR - H - 24], [x - 60, FLOOR - H - 24]]), { base: K.sl1, shade: K.void, light: t.wallLt }, [2, 2], [-1, -1]);
  if (d.kind === 'grand') {
    for (const s of [-1, 1]) crystals(g, x + s * (W / 2 + 26), FLOOR - 4, 46, 30 + s, [K.vb0, K.vb2, K.verbena, K.phlox]);
    glow(g, x, FLOOR - H - 60, 80, K.phlox, 0.3);
  }
  if (d.kind === 'lift') {
    // the lift shaft's glass tube and its call panel
    fill(g, poly([[x + W / 2 + 20, FLOOR - 120], [x + W / 2 + 34, FLOOR - 120], [x + W / 2 + 34, FLOOR - 90], [x + W / 2 + 20, FLOOR - 90]]), K.sl3);
    fill(g, oval(x + W / 2 + 27, FLOOR - 112, 3, 3), K.tq6); fill(g, oval(x + W / 2 + 27, FLOOR - 98, 3, 3), K.amber);
  }
}

/** Faction banners hanging from a rail. */
const BANNER_COLS: [string, string][] = [[K.at2, K.tq6], [K.gr4, K.gr6], [K.pk3, K.pk5], [K.ember, K.amber], [K.vb3, K.phlox]];
function banner(g: Ctx, x: number, top: number, i: number, len = 170) {
  const [c, hi] = BANNER_COLS[i % 5];
  const b = poly([[x - 22, top], [x + 22, top], [x + 22, top + len], [x, top + len - 16], [x - 22, top + len]]);
  cel(g, b, { base: c, shade: mix(c, K.void, 0.5), light: hi }, [6, 0], [-2, 0]);
  line(g, [[x - 28, top], [x + 28, top]], 4, K.sl3);
  fill(g, oval(x, top + 50, 10, 10), mix(c, K.void, 0.45));
  fill(g, oval(x, top + 50, 5, 5), hi);
  line(g, [[x - 16, top + 80], [x + 16, top + 80]], 1.2, hi);
}

function planter(g: Ctx, x: number, seed: number, w = 90, glowCol = K.tq6) {
  cel(g, poly([[x - w / 2, FLOOR - 46], [x + w / 2, FLOOR - 46], [x + w / 2 - 8, FLOOR], [x - w / 2 + 8, FLOOR]]), { base: K.sl3, shade: K.sl0, light: K.sl4 }, [6, 4], [-2, -2]);
  leaves(g, x, FLOOR - 44, w * 0.9, 9, seed, K.gr3, K.gr5);
  const r = rand(seed);
  for (let i = 0; i < 4; i++) { const mx = x - w / 3 + r() * w * 0.66; brush(g, [[mx, FLOOR - 44], [mx + 1, FLOOR - 60 - r() * 14]], 2, 1.4, K.mist); fill(g, oval(mx, FLOOR - 64 - r() * 10, 4, 3), i % 2 ? K.tq4 : K.pk3); glow(g, mx, FLOOR - 62, 16, i % 2 ? glowCol : K.pink, 0.3); }
}

function bench(g: Ctx, x: number, w = 160) {
  cel(g, poly([[x - w / 2, FLOOR - 40], [x + w / 2, FLOOR - 40], [x + w / 2, FLOOR - 30], [x - w / 2, FLOOR - 30]]), { base: K.sl3, shade: K.sl1, light: K.sl4 }, [0, 3], [0, -1]);
  for (const s of [-1, 1]) fill(g, poly([[x + s * (w / 2 - 14) - 4, FLOOR - 30], [x + s * (w / 2 - 14) + 4, FLOOR - 30], [x + s * (w / 2 - 14) + 4, FLOOR], [x + s * (w / 2 - 14) - 4, FLOOR]]), K.sl1);
}

/** A console desk with angled screens (screen content animates). */
function desk(g: Ctx, x: number, w: number, t: Tone, screens = 2) {
  cel(g, poly([[x - w / 2, FLOOR - 70], [x + w / 2, FLOOR - 70], [x + w / 2 + 8, FLOOR - 56], [x + w / 2, FLOOR], [x - w / 2, FLOOR], [x - w / 2 - 8, FLOOR - 56]]), { base: K.sl3, shade: K.sl0, deep: K.void, light: K.sl4 }, [6, 6], [-2, -2]);
  line(g, [[x - w / 2, FLOOR - 56], [x + w / 2, FLOOR - 56]], 2, t.strip);
  for (let i = 0; i < screens; i++) {
    const sx = x - w / 2 + (i + 0.5) * (w / screens);
    fill(g, poly([[sx - 26, FLOOR - 74], [sx + 26, FLOOR - 74], [sx + 22, FLOOR - 118], [sx - 22, FLOOR - 118]]), K.void);
    fill(g, poly([[sx - 22, FLOOR - 78], [sx + 22, FLOOR - 78], [sx + 19, FLOOR - 114], [sx - 19, FLOOR - 114]]), K.ph2);
    glow(g, sx, FLOOR - 96, 40, t.lamp, 0.25);
  }
}

function pipes(g: Ctx, x0: number, x1: number, y: number, n: number, c = K.sl2) {
  for (let i = 0; i < n; i++) {
    const yy = y + i * 12;
    g.lineWidth = 8; g.strokeStyle = mix(c, K.void, 0.3); g.beginPath(); g.moveTo(x0, yy); g.lineTo(x1, yy); g.stroke();
    g.lineWidth = 2; g.strokeStyle = mix(c, K.peri2, 0.4); g.beginPath(); g.moveTo(x0, yy - 2); g.lineTo(x1, yy - 2); g.stroke();
    for (let x = x0 + 40; x < x1; x += 160) fill(g, poly([[x - 4, yy - 6], [x + 4, yy - 6], [x + 4, yy + 6], [x - 4, yy + 6]]), K.sl3);
  }
}

function crate(g: Ctx, x: number, s = 46, c = K.sl3) {
  cel(g, poly([[x - s / 2, FLOOR - s], [x + s / 2, FLOOR - s], [x + s / 2, FLOOR], [x - s / 2, FLOOR]]), { base: c, shade: K.sl0, light: K.sl4 }, [5, 4], [-2, -2]);
  line(g, [[x - s / 2 + 4, FLOOR - s + 4], [x + s / 2 - 4, FLOOR - 4]], 1, K.sl1);
  line(g, [[x + s / 2 - 4, FLOOR - s + 4], [x - s / 2 + 4, FLOOR - 4]], 1, K.sl1);
  fill(g, poly([[x - 8, FLOOR - s + 8], [x + 8, FLOOR - s + 8], [x + 8, FLOOR - s + 14], [x - 8, FLOOR - s + 14]]), K.amber);
}

/** The dark foreground: rails, pipes, leaves and the occasional column passing close. */
function foreground(w: number, seed: number, o: { leaves?: boolean; pipes?: boolean; columns?: number; crystals?: boolean }) {
  return bake(w * FRONT_PX + 40, (g) => {
    const W = w * FRONT_PX + 40, r = rand(seed);
    if (o.pipes) { g.lineWidth = 20; g.strokeStyle = K.void; g.beginPath(); g.moveTo(0, HH - 10); g.lineTo(W, HH - 14); g.stroke(); g.lineWidth = 3; g.strokeStyle = K.sl0; g.beginPath(); g.moveTo(0, HH - 22); g.lineTo(W, HH - 26); g.stroke(); }
    const cols = o.columns ?? 0;
    for (let i = 0; i < cols; i++) {
      const x = (i + 0.5) * (W / cols) + gauss(r) * 80;
      fill(g, poly([[x - 15, 0], [x + 15, 0], [x + 18, HH], [x - 18, HH]]), K.void);
      line(g, [[x - 12, 0], [x - 15, HH]], 2, K.sl1);
      line(g, [[x + 13, 0], [x + 16, HH]], 1, K.vb1);
    }
    if (o.leaves) for (let i = 0; i < W / 340; i++) leaves(g, r() * W, HH + 24, 50 + r() * 50, 6, seed + i, K.void, K.gr0);
    if (o.crystals) for (let i = 0; i < W / 500; i++) crystals(g, r() * W, HH + 4, 26 + r() * 20, seed + i * 7, [K.void, K.pk0, K.pk2, K.pink]);
  }, 0);
}

function rays(w: number, xs: number[], c = K.phlox) {
  return bake(w, (g) => { for (const x of xs) shaft(g, x, 0, x - 140, FLOOR + 60, 14, 70, c, 0.05); }, 0, 8);
}

// ---------------------------------------------------------------------------
// the rooms

export interface AreaArt {
  def: AreaDef;
  mid: HTMLCanvasElement;
  front: HTMLCanvasElement;
  rays: HTMLCanvasElement | null;
  /** Animated layer over the room (screens, lamps, holograms), in area coordinates. */
  anim: (g: Ctx, t: number, s: AnimState) => void;
  tone: Tone;
  windows: boolean;
}

export interface AnimState {
  /** How far each door is open (0..1). */
  doors: Record<string, number>;
  alert: number;
  /** Strings the room shows on its screens, if any. */
  data: Record<string, string>;
}

function lampsEvery(w: number, step: number, off = 0) { const xs: number[] = []; for (let x = off; x < w; x += step) xs.push(x); return xs; }

function concourse(def: AreaDef): AreaArt {
  const t = TONES.grand, w = def.w, cols = lampsEvery(w, 300, 150), lampX = cols.map((x) => x + 150).filter((x) => x < w - 40);
  const mid = bake(w, (g) => {
    wall(g, w, 70, t, 1);
    // three portholes onto the stars
    for (const x of [760, 860, 960]) { const p = oval(x, 220, 38, 38); punch(g, p); frame(g, p, t, 12); g.lineWidth = 2; g.strokeStyle = K.sl1; g.beginPath(); g.moveTo(x - 38, 220); g.lineTo(x + 38, 220); g.stroke(); }
    ribs(g, cols, 70, t);
    for (const x of cols) pilaster(g, x, 70, t);
    for (const x of lampX) lamp(g, x, 170, t.lamp);
    // banners of the five powers either side of the council doors
    [1000, 1060, 1340, 1400, 1460].forEach((x, i) => banner(g, x, 90, i, 150));
    for (const d of def.doors) doorFrame(g, d, t);
    // the dedication plaque, the notice board
    cel(g, poly([[200, 210], [320, 210], [320, 290], [200, 290]]), { base: K.amber, shade: K.rust, light: K.cream }, [4, 4], [-2, -2]);
    for (let i = 0; i < 5; i++) line(g, [[214, 226 + i * 12], [306 - (i % 2) * 20, 226 + i * 12]], 1.4, K.rust2);
    cel(g, poly([[1470, 200], [1610, 200], [1610, 310], [1470, 310]]), { base: K.sl1, shade: K.void, light: K.sl3 }, [3, 3]);
    const r = rand(4);
    for (let i = 0; i < 9; i++) { const nx = 1480 + r() * 100, ny = 210 + r() * 80; fill(g, poly([[nx, ny], [nx + 26, ny + 2], [nx + 24, ny + 30], [nx - 2, ny + 28]]), [K.cream, K.mist, K.pk6, K.tq7][i % 4]); fill(g, oval(nx + 12, ny + 3, 2, 2), K.pink); }
    for (const x of [420, 1660, 2120]) planter(g, x, x);
    bench(g, 680); bench(g, 2000);
    vines(g, 0, w, 60, [20, 120], 26, 3, { stem: K.gr1, leaf: K.gr2, pod: K.tq6 });
    floor(g, w, t, lampX);
    // a long runner carpet down the hall
    g.globalAlpha = 0.7; fill(g, poly([[0, FLOOR + 30], [w, FLOOR + 30], [w, FLOOR + 74], [0, FLOOR + 74]]), K.vb1); g.globalAlpha = 1;
    line(g, [[0, FLOOR + 34], [w, FLOOR + 34]], 2, K.vb3); line(g, [[0, FLOOR + 70], [w, FLOOR + 70]], 2, K.vb3);
  });
  return {
    def, mid, tone: t, windows: true, front: foreground(w, 11, { columns: 3, leaves: true }), rays: rays(w, [800, 900, 1000], K.phlox),
    anim(g, tm) { for (const x of lampX) halo(g, x, 170, 16 + Math.sin(tm * 1.3 + x) * 2, t.lamp, 0.08, 3); },
  };
}

function bridge(def: AreaDef): AreaArt {
  const t = TONES.cool, w = def.w;
  const win = poly([[0, 40], [640, 60], [660, 300], [0, 330]]);
  const mid = bake(w, (g) => {
    wall(g, w, 50, t, 2);
    punch(g, win);
    frame(g, win, t, 18);
    for (const x of [160, 320, 480]) { g.lineWidth = 8; g.strokeStyle = K.sl1; g.beginPath(); g.moveTo(x, 40 + x * 0.03); g.lineTo(x + 4, 330 - x * 0.05); g.stroke(); }
    // the ceiling slopes down to the bow, ribbed
    fill(g, poly([[0, 0], [w, 0], [w, 50], [660, 60], [0, 40]]), K.sl0);
    for (let x = 700; x < w; x += 160) pilaster(g, x, 60, t, 34);
    for (const x of [780, 1100, 1300]) lamp(g, x, 150, t.lamp);
    // consoles under the window, the helm and the captain's chair
    desk(g, 330, 260, t, 3);
    desk(g, 1060, 200, t, 2);
    cel(g, smooth([[1150, FLOOR], [1160, FLOOR - 90], [1180, FLOOR - 110], [1200, FLOOR - 90], [1206, FLOOR]], true, 0.4), { base: K.vb2, shade: K.vb0, light: K.verbena }, [6, 2], [-2, -2]);
    // the chart table: a round pedestal with an emitter (the hologram animates)
    cel(g, poly([[650, FLOOR], [660, FLOOR - 60], [780, FLOOR - 60], [790, FLOOR]]), { base: K.sl3, shade: K.sl0, light: K.sl4 }, [6, 4], [-2, -2]);
    cel(g, oval(720, FLOOR - 64, 90, 12), { base: K.sl4, shade: K.sl1, light: K.peri2 }, [0, 4], [0, -2]);
    fill(g, oval(720, FLOOR - 66, 60, 7), K.tq2);
    glow(g, 720, FLOOR - 120, 120, K.turq, 0.25);
    for (const d of def.doors) doorFrame(g, d, t);
    pipes(g, 700, w, 64, 2, K.sl2);
    floor(g, w, t, [780, 1100, 1300]);
  });
  return {
    def, mid, tone: t, windows: true, front: foreground(w, 12, { pipes: true }), rays: rays(w, [200, 360, 520], K.peri3),
    anim(g, tm) {
      // star chart: the system turning above the table
      g.save(); g.globalAlpha = 0.75;
      for (let i = 0; i < 4; i++) { g.strokeStyle = i % 2 ? K.tq6 : K.turq; g.lineWidth = 1; g.beginPath(); g.ellipse(720, FLOOR - 140, 20 + i * 20, 6 + i * 6, 0, 0, Math.PI * 2); g.stroke(); const a = tm * (0.6 - i * 0.12) + i; fill(g, oval(720 + Math.cos(a) * (20 + i * 20), FLOOR - 140 + Math.sin(a) * (6 + i * 6), 3, 3), [K.tq7, K.amber, K.pk5, K.mist][i]); }
      fill(g, oval(720, FLOOR - 140, 6, 6), K.amber); g.restore();
      g.globalAlpha = 0.12; fill(g, poly([[690, FLOOR - 66], [750, FLOOR - 66], [810, FLOOR - 190], [630, FLOOR - 190]]), K.turq); g.globalAlpha = 1;
      screens(g, tm, [[250, 3], [1060, 2]], [260, 200], t);
    },
  };
}

/** Scrolling readouts on desk screens. */
function screens(g: Ctx, tm: number, desks: [number, number][], widths: number[], t: Tone) {
  desks.forEach(([x, n], di) => {
    const w = widths[di];
    for (let i = 0; i < n; i++) {
      const sx = x - w / 2 + (i + 0.5) * (w / n) + (n === 3 ? 80 : 0);
      for (let k = 0; k < 5; k++) { const len = 8 + ((k * 7 + Math.floor(tm * 3) + i * 3) % 6) * 4; g.fillStyle = k === 2 ? t.lamp : K.tq4; g.fillRect(Math.round(sx - 16), Math.round(FLOOR - 108 + k * 6), len, 2); }
    }
  });
}

function command(def: AreaDef): AreaArt {
  const t = TONES.war, w = def.w;
  const mid = bake(w, (g) => {
    wall(g, w, 60, t, 3);
    for (const x of [120, 460, 820, 1180]) pilaster(g, x, 60, t, 36);
    // the great wall screens behind the war table
    for (const [x, wd] of [[640, 360], [260, 150], [1000, 150]] as const) {
      fill(g, poly([[x - wd / 2 - 10, 90], [x + wd / 2 + 10, 90], [x + wd / 2 + 10, 280], [x - wd / 2 - 10, 280]]), K.void);
      vgrad(g, x - wd / 2, 100, wd, 170, [[0, K.ph2], [1, K.deep]]);
      glow(g, x, 180, wd * 0.6, K.pk3, 0.2);
    }
    // the war table
    cel(g, poly([[500, FLOOR - 70], [780, FLOOR - 70], [800, FLOOR - 56], [760, FLOOR], [520, FLOOR], [480, FLOOR - 56]]), { base: K.sl2, shade: K.void, light: K.sl4 }, [6, 6], [-2, -2]);
    line(g, [[490, FLOOR - 58], [790, FLOOR - 58]], 2, K.pink);
    glow(g, 640, FLOOR - 110, 160, K.pink, 0.2);
    // intel bank and archive shelves of data crystals
    desk(g, 260, 180, t, 2);
    for (let row = 0; row < 4; row++) for (let i = 0; i < 6; i++) { const cx = 850 + i * 20, cy = 300 + row * 24; fill(g, poly([[cx - 6, cy], [cx + 6, cy], [cx + 4, cy + 18], [cx - 4, cy + 18]]), K.sl0); fill(g, poly([[cx - 3, cy + 2], [cx + 3, cy + 2], [cx + 2, cy + 14], [cx - 2, cy + 14]]), [K.vb3, K.tq4, K.pk3, K.amber][(row + i) % 4]); }
    cel(g, poly([[836, 290], [974, 290], [974, FLOOR], [836, FLOOR]]), { base: 'rgba(0,0,0,0)', shade: K.sl1 }, [4, 0]);
    for (const d of def.doors) doorFrame(g, d, t);
    for (const x of [380, 900]) lamp(g, x, 140, t.lamp);
    floor(g, w, t, [380, 900]);
  });
  return {
    def, mid, tone: t, windows: false, front: foreground(w, 13, { pipes: true, columns: 1 }), rays: null,
    anim(g, tm, s) {
      // the system on the big screen, and a turning hologram over the table
      g.save(); g.beginPath(); g.rect(460, 100, 360, 170); g.clip();
      for (let i = 0; i < 6; i++) { const y = 110 + ((i * 30 + tm * 20) % 170); g.fillStyle = K.pk1; g.fillRect(460, Math.round(y), 360, 1); }
      for (let i = 0; i < 5; i++) { const a = tm * 0.3 + i * 1.3, R = 30 + i * 14; g.strokeStyle = K.pk3; g.lineWidth = 1; g.beginPath(); g.ellipse(640, 185, R * 1.8, R * 0.6, 0, 0, Math.PI * 2); g.stroke(); fill(g, oval(640 + Math.cos(a) * R * 1.8, 185 + Math.sin(a) * R * 0.6, 3, 3), [K.tq6, K.gr6, K.pink, K.amber, K.phlox][i]); }
      g.restore();
      g.globalAlpha = 0.14; fill(g, poly([[600, FLOOR - 72], [680, FLOOR - 72], [760, FLOOR - 200], [520, FLOOR - 200]]), K.pink); g.globalAlpha = 1;
      for (let i = 0; i < 3; i++) { const a = tm * 0.8 + i * 2.1; fill(g, oval(640 + Math.cos(a) * 60, FLOOR - 140 + Math.sin(a) * 14, 4, 4), [K.amber, K.tq6, K.pk5][i]); }
      fill(g, oval(640, FLOOR - 140, 8, 8), K.mist);
      screens(g, tm, [[260, 2]], [180], t);
      if (s.alert) { g.globalAlpha = 0.15 * s.alert * (0.5 + 0.5 * Math.sin(tm * 6)); g.fillStyle = K.pink; g.fillRect(0, 0, w, HH); g.globalAlpha = 1; }
    },
  };
}

function council(def: AreaDef): AreaArt {
  const t = TONES.grand, w = def.w;
  const rose = oval(750, 170, 120, 120);
  const mid = bake(w, (g) => {
    wall(g, w, 40, t, 4);
    punch(g, rose);
    // rose tracery
    for (let k = 0; k < 12; k++) { const a = (k / 12) * Math.PI * 2; g.lineWidth = 5; g.strokeStyle = K.sl1; g.beginPath(); g.moveTo(750, 170); g.lineTo(750 + Math.cos(a) * 120, 170 + Math.sin(a) * 120); g.stroke(); }
    g.lineWidth = 5; g.strokeStyle = K.sl1; g.beginPath(); g.arc(750, 170, 50, 0, 7); g.stroke();
    fill(g, oval(750, 170, 18, 18), K.sl2); fill(g, oval(750, 170, 10, 10), K.phlox);
    frame(g, rose, t, 20);
    for (const x of [160, 420, 1080, 1260]) pilaster(g, x, 50, t, 46);
    ribs(g, [160, 420, 1080, 1260], 50, t);
    [260, 330, 1150, 1180, 560].forEach((x, i) => banner(g, x === 560 ? 950 : x, 70, i, 200));
    // the round table (side-on): a long lens of dark wood with a pink inlay and the holo-well
    for (const [x, c] of [[530, 0], [640, 1], [750, 2], [860, 3], [970, 4]] as const) {
      // tall chair backs behind the table, each with its power's gem
      const back = smooth([[x - 30, FLOOR - 60], [x - 34, FLOOR - 190], [x, FLOOR - 230], [x + 34, FLOOR - 190], [x + 30, FLOOR - 60]], true, 0.4);
      cel(g, back, { base: K.sl1, shade: K.void, light: K.sl3 }, [6, 2], [-2, -2]);
      fill(g, poly([[x - 6, FLOOR - 206], [x, FLOOR - 216], [x + 6, FLOOR - 206], [x, FLOOR - 196]]), BANNER_COLS[c][1]);
      glow(g, x, FLOOR - 206, 18, BANNER_COLS[c][1], 0.4);
    }
    cel(g, oval(750, FLOOR - 78, 330, 26), { base: K.vb1, shade: K.vb0, deep: K.void, light: K.vb3 }, [0, 8], [0, -3]);
    line(g, [[430, FLOOR - 72], [750, FLOOR - 58], [1070, FLOOR - 72]], 2, K.pink);
    fill(g, poly([[700, FLOOR - 60], [800, FLOOR - 60], [780, FLOOR], [720, FLOOR]]), K.sl0);
    fill(g, oval(750, FLOOR - 84, 60, 8), K.tq2);
    for (const d of def.doors) doorFrame(g, d, t);
    for (const x of [290, 1190]) lamp(g, x, 190, t.lamp);
    vines(g, 0, w, 40, [30, 160], 20, 9, { stem: K.gr1, leaf: K.gr2, pod: K.tq6 });
    crystals(g, 90, FLOOR, 60, 5); crystals(g, 1450, FLOOR, 50, 6);
    floor(g, w, t, [290, 1190, 750]);
    // floor rings around the table
    g.lineWidth = 2; g.strokeStyle = K.vb2; for (const r of [360, 420]) { g.beginPath(); g.ellipse(750, FLOOR + 50, r, 30, 0, 0, Math.PI * 2); g.stroke(); }
  });
  return {
    def, mid, tone: t, windows: true, front: foreground(w, 14, { leaves: true, crystals: true }), rays: rays(w, [700, 760, 820], K.phlox),
    anim(g, tm, s) {
      g.globalAlpha = 0.16; fill(g, poly([[710, FLOOR - 86], [790, FLOOR - 86], [830, FLOOR - 230], [670, FLOOR - 230]]), K.turq); g.globalAlpha = 1;
      halo(g, 750, FLOOR - 160, 20 + Math.sin(tm) * 3, K.tq6, 0.1, 3);
      for (const x of [290, 1190]) halo(g, x, 190, 16 + Math.sin(tm * 1.2 + x) * 2, t.lamp, 0.08, 3);
      if (s.alert) { g.globalAlpha = 0.12 * s.alert * (0.5 + 0.5 * Math.sin(tm * 5)); g.fillStyle = K.pink; g.fillRect(0, 0, w, HH); g.globalAlpha = 1; }
    },
  };
}

function observatory(def: AreaDef): AreaArt {
  const t = TONES.cool, w = def.w;
  const win = smooth([[200, 380], [190, 160], [300, 50], [850, 20], [1400, 50], [1600, 160], [1600, 380]], true, 0.3);
  const mid = bake(w, (g) => {
    wall(g, w, 20, t, 5);
    punch(g, win);
    frame(g, win, t, 22);
    for (let x = 300; x < 1600; x += 150) { g.lineWidth = 6; g.strokeStyle = K.sl1; g.beginPath(); g.moveTo(x, 30); g.quadraticCurveTo(x + 10, 200, x, 384); g.stroke(); g.lineWidth = 1.5; g.strokeStyle = K.peri0; g.beginPath(); g.moveTo(x - 3, 34); g.quadraticCurveTo(x + 7, 200, x - 3, 380); g.stroke(); }
    // the sill and the benches facing out
    cel(g, poly([[180, 380], [1620, 380], [1620, 396], [180, 396]]), { base: K.sl3, shade: K.sl0, light: K.peri0 }, [0, 4], [0, -2]);
    bench(g, 560); bench(g, 840);
    // the telescope on its stand
    cel(g, poly([[1240, FLOOR], [1252, FLOOR - 80], [1268, FLOOR - 80], [1280, FLOOR]]), { base: K.sl3, shade: K.sl0, light: K.sl4 }, [4, 0]);
    g.save(); g.translate(1260, FLOOR - 96); g.rotate(-0.5);
    cel(g, poly([[-70, -14], [80, -20], [80, 20], [-70, 14]]), { base: K.amber, shade: K.rust, deep: K.rust2, light: K.cream }, [0, 6], [0, -3]);
    cel(g, poly([[80, -24], [96, -24], [96, 24], [80, 24]]), { base: K.rust, shade: K.rust2, light: K.amber }, [0, 4]);
    g.restore();
    fill(g, oval(1260, FLOOR - 96, 10, 10), K.sl1);
    for (const d of def.doors) doorFrame(g, d, t);
    planter(g, 1520, 3); planter(g, 120, 8);
    vines(g, 180, 1620, 20, [20, 100], 18, 5, { stem: K.gr1, leaf: K.gr2, pod: K.tq6 });
    floor(g, w, t, [500, 900, 1300]);
  });
  return {
    def, mid, tone: t, windows: true, front: foreground(w, 15, { leaves: true }), rays: rays(w, [600, 900, 1200, 1500], K.peri3),
    anim() { /* the view does the work here */ },
  };
}

function lower(def: AreaDef): AreaArt {
  const t = TONES.warm, w = def.w, lampX = lampsEvery(w, 260, 130);
  const mid = bake(w, (g) => {
    wall(g, w, 110, t, 6);
    fill(g, poly([[0, 0], [w, 0], [w, 110], [0, 110]]), K.sl0);
    pipes(g, 0, w, 84, 3, K.sl2);
    for (let x = 0; x < w; x += 260) pilaster(g, x, 110, t, 30);
    for (const x of lampX) lamp(g, x, 180, t.lamp);
    // the mural of the five peoples
    cel(g, poly([[1300, 160], [1540, 160], [1540, 320], [1300, 320]]), { base: K.vb1, shade: K.vb0, light: K.vb2 }, [3, 3]);
    const fig = (x: number, c: string, hh: number) => { fill(g, oval(x, 230, 12, 14), c); fill(g, smooth([[x - 18, 314], [x - 14, 250], [x, 244], [x + 14, 250], [x + 18, 314]], true, 0.4), c); fill(g, oval(x, 300 - hh, 2, 2), K.white); };
    [[1336, K.tq4], [1380, K.gr5], [1420, K.pink], [1462, K.amber], [1504, K.phlox]].forEach(([x, c], i) => fig(x as number, c as string, i * 3));
    g.lineWidth = 2; g.strokeStyle = K.mist; g.beginPath(); g.arc(1420, 196, 60, Math.PI * 1.1, Math.PI * 1.9); g.stroke();
    // crates and lockers, a laundry line, the sealed shuttle hatch
    crate(g, 300); crate(g, 346, 36); crate(g, 2060); crate(g, 2110, 52, K.rust);
    for (let i = 0; i < 4; i++) cel(g, poly([[860 + i * 34, FLOOR - 150], [890 + i * 34, FLOOR - 150], [890 + i * 34, FLOOR], [860 + i * 34, FLOOR]]), { base: K.sl3, shade: K.sl1, light: K.sl4 }, [4, 0], [-1, 0]);
    line(g, [[1840, 140], [2020, 150]], 1, K.sl4);
    for (let i = 0; i < 5; i++) fill(g, poly([[1860 + i * 32, 144 + i], [1880 + i * 32, 145 + i], [1878 + i * 32, 180 + i * 2], [1862 + i * 32, 178 + i * 2]]), [K.mist, K.pk5, K.peri3, K.cream, K.tq6][i]);
    const hx = 2300;
    fill(g, oval(hx, FLOOR - 110, 104, 104), K.sl0);
    cel(g, oval(hx, FLOOR - 110, 92, 92), { base: K.sl3, shade: K.sl1, light: K.sl4 }, [8, 8], [-3, -3]);
    for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; line(g, [[hx + Math.cos(a) * 30, FLOOR - 110 + Math.sin(a) * 30], [hx + Math.cos(a) * 84, FLOOR - 110 + Math.sin(a) * 84]], 6, k % 2 ? K.amber : K.sl0); }
    fill(g, oval(hx, FLOOR - 110, 28, 28), K.sl2); fill(g, oval(hx, FLOOR - 110, 8, 8), K.pink);
    for (const d of def.doors) doorFrame(g, d, t);
    planter(g, 1240, 4, 70); planter(g, 2200, 5, 60);
    floor(g, w, t, lampX);
  });
  return {
    def, mid, tone: t, windows: false, front: foreground(w, 16, { pipes: true, columns: 4 }), rays: null,
    anim(g, tm) {
      for (const x of lampX) halo(g, x, 180, 14 + Math.sin(tm * 2 + x) * (x % 3 === 0 ? 4 : 1), t.lamp, 0.08, 3);
      halo(g, 2300, FLOOR - 110, 10 + Math.sin(tm * 3) * 3, K.pink, 0.12, 2);
    },
  };
}

function quarters(def: AreaDef): AreaArt {
  const t = TONES.warm, w = def.w;
  const mid = bake(w, (g) => {
    wall(g, w, 90, t, 7);
    fill(g, poly([[0, 0], [w, 0], [w, 90], [0, 90]]), K.sl0);
    pipes(g, 0, w, 70, 2, K.sl2);
    // two-tier bunks with curtains and little lights
    for (let i = 0; i < 4; i++) {
      const x = 360 + i * 110;
      for (const y of [FLOOR - 70, FLOOR - 170]) {
        cel(g, poly([[x - 50, y - 10], [x + 50, y - 10], [x + 50, y + 16], [x - 50, y + 16]]), { base: K.sl3, shade: K.sl1, light: K.sl4 }, [0, 4], [0, -2]);
        fill(g, poly([[x - 46, y - 10], [x + 46, y - 10], [x + 46, y - 2], [x - 46, y - 2]]), [K.vb2, K.at2, K.gr3, K.pk2][i]);
        fill(g, oval(x - 34, y - 14, 10, 5), K.mist);
        g.globalAlpha = 0.85; fill(g, poly([[x + 10, y - 86], [x + 50, y - 86], [x + 46, y - 10], [x + 16, y - 10]]), [K.vb3, K.peri0, K.gr4, K.pk3][(i + 1) % 4]); g.globalAlpha = 1;
        fill(g, oval(x - 40, y - 70, 3, 3), K.amber); glow(g, x - 40, y - 70, 20, K.amber, 0.3);
      }
      line(g, [[x - 52, FLOOR - 190], [x - 52, FLOOR]], 3, K.sl1);
    }
    // the mess: a long table and benches, a galley with pots
    cel(g, poly([[880, FLOOR - 64], [1080, FLOOR - 64], [1080, FLOOR - 54], [880, FLOOR - 54]]), { base: K.rust, shade: K.rust2, light: K.amber }, [0, 3], [0, -1]);
    for (const x of [890, 1070]) fill(g, poly([[x - 4, FLOOR - 54], [x + 4, FLOOR - 54], [x + 4, FLOOR], [x - 4, FLOOR]]), K.rust2);
    for (const x of [910, 980, 1040]) { fill(g, poly([[x - 8, FLOOR - 78], [x + 8, FLOOR - 78], [x + 6, FLOOR - 64], [x - 6, FLOOR - 64]]), K.mist); }
    bench(g, 980, 220);
    cel(g, poly([[1120, FLOOR - 90], [1280, FLOOR - 90], [1280, FLOOR], [1120, FLOOR]]), { base: K.sl3, shade: K.sl1, light: K.sl4 }, [6, 4], [-2, -2]);
    for (const [x, s] of [[1150, 18], [1200, 24], [1250, 14]] as const) { cel(g, poly([[x - s, FLOOR - 90 - s], [x + s, FLOOR - 90 - s], [x + s - 3, FLOOR - 90], [x - s + 3, FLOOR - 90]]), { base: K.sl4, shade: K.sl1, light: K.mist }, [3, 2]); }
    // posters, a guitar on the wall, the message terminal
    for (const [x, c] of [[770, K.pk3], [820, K.at2]] as const) { cel(g, poly([[x - 20, 160], [x + 20, 160], [x + 20, 220], [x - 20, 220]]), { base: c, shade: mix(c, K.void, 0.4), light: K.mist }, [2, 2]); }
    cel(g, smooth([[700, 200], [720, 190], [730, 210], [722, 260], [704, 266], [696, 240]], true, 0.4), { base: K.amber, shade: K.rust, light: K.cream }, [3, 2]);
    brush(g, [[714, 196], [740, 130]], 3, 3, K.rust2);
    desk(g, 1380, 140, t, 1);
    for (const d of def.doors) doorFrame(g, d, t);
    for (const x of [600, 980, 1380]) lamp(g, x, 140, t.lamp);
    planter(g, 1530, 9, 60);
    floor(g, w, t, [600, 980, 1380]);
    // a worn rug under the mess table
    g.globalAlpha = 0.7; fill(g, oval(980, FLOOR + 40, 200, 26), K.rust2); g.globalAlpha = 1;
    g.lineWidth = 2; g.strokeStyle = K.amber; g.beginPath(); g.ellipse(980, FLOOR + 40, 180, 20, 0, 0, Math.PI * 2); g.stroke();
  });
  return {
    def, mid, tone: t, windows: false, front: foreground(w, 17, { columns: 1, pipes: true }), rays: null,
    anim(g, tm) {
      // steam from the galley pots
      for (let i = 0; i < 6; i++) { const k = (tm * 0.4 + i / 6) % 1; g.globalAlpha = 0.25 * (1 - k); fill(g, oval(1200 + Math.sin(tm + i) * 10, FLOOR - 120 - k * 90, 8 + k * 14, 6 + k * 10), K.mist); }
      g.globalAlpha = 1;
      screens(g, tm, [[1380, 1]], [140], t);
    },
  };
}

function engineering(def: AreaDef): AreaArt {
  const t = TONES.cool, w = def.w;
  const mid = bake(w, (g) => {
    wall(g, w, 40, t, 8);
    pipes(g, 0, w, 60, 4, K.sl2);
    for (let x = 0; x < w; x += 220) { g.lineWidth = 10; g.strokeStyle = K.sl1; g.beginPath(); g.moveTo(x, 100); g.lineTo(x + 40, FLOOR); g.stroke(); }
    // the reactor: a glass cylinder with rings, the core inside animates
    cel(g, poly([[700, 40], [940, 40], [940, 90], [700, 90]]), { base: K.sl3, shade: K.sl0, light: K.sl4 }, [0, 6], [0, -2]);
    cel(g, poly([[690, FLOOR - 60], [950, FLOOR - 60], [970, FLOOR], [670, FLOOR]]), { base: K.sl3, shade: K.sl0, light: K.sl4 }, [6, 6], [-2, -2]);
    fill(g, poly([[730, 90], [910, 90], [910, FLOOR - 60], [730, FLOOR - 60]]), K.deep);
    for (const y of [130, 200, 270]) { cel(g, poly([[716, y], [924, y], [924, y + 16], [716, y + 16]]), { base: K.sl4, shade: K.sl1, light: K.peri2 }, [0, 4], [0, -2]); }
    // catwalk above, with railings
    fill(g, poly([[0, 120], [640, 120], [640, 132], [0, 132]]), K.sl1);
    for (let x = 10; x < 640; x += 30) line(g, [[x, 120], [x, 96]], 2, K.sl2);
    line(g, [[0, 96], [640, 96]], 2, K.sl3);
    fill(g, poly([[1000, 120], [w, 120], [w, 132], [1000, 132]]), K.sl1);
    for (let x = 1010; x < w; x += 30) line(g, [[x, 120], [x, 96]], 2, K.sl2);
    line(g, [[1000, 96], [w, 96]], 2, K.sl3);
    // the Lattice relay: a rack of antenna crystals
    cel(g, poly([[1270, FLOOR - 200], [1410, FLOOR - 200], [1410, FLOOR], [1270, FLOOR]]), { base: K.sl2, shade: K.void, light: K.sl3 }, [6, 4], [-2, -2]);
    for (let i = 0; i < 5; i++) crystals(g, 1290 + i * 26, FLOOR - 120 + (i % 2) * 40, 36, 40 + i, [K.tq1, K.tq3, K.turq, K.tq7]);
    // the workbench
    cel(g, poly([[290, FLOOR - 64], [470, FLOOR - 64], [470, FLOOR - 52], [290, FLOOR - 52]]), { base: K.rust, shade: K.rust2, light: K.amber }, [0, 3], [0, -1]);
    for (const x of [300, 460]) fill(g, poly([[x - 4, FLOOR - 52], [x + 4, FLOOR - 52], [x + 4, FLOOR], [x - 4, FLOOR]]), K.sl1);
    for (let i = 0; i < 6; i++) fill(g, poly([[310 + i * 26, FLOOR - 74], [326 + i * 26, FLOOR - 74], [324 + i * 26, FLOOR - 64], [312 + i * 26, FLOOR - 64]]), [K.sl4, K.amber, K.tq4, K.sl3, K.pk3, K.sl4][i]);
    lamp(g, 380, 200, K.amber);
    for (let i = 0; i < 8; i++) line(g, [[300 + i * 20, 160], [300 + i * 20, 180]], 2, K.sl4);
    crate(g, 560); crate(g, 1560, 50); crate(g, 1610, 40, K.rust); crate(g, 1700);
    for (const d of def.doors) doorFrame(g, d, t);
    floor(g, w, t, [820, 380, 1340]);
    // grating
    for (let x = 0; x < w; x += 14) line(g, [[x, FLOOR + 2], [x - 6, FLOOR + 30]], 1, K.void);
  });
  return {
    def, mid, tone: t, windows: false, front: foreground(w, 18, { pipes: true, columns: 3 }), rays: null,
    anim(g, tm, s) {
      // the core: a column of light breathing in the glass
      const pulse = 0.5 + 0.5 * Math.sin(tm * 1.6);
      g.save(); g.beginPath(); g.rect(730, 90, 180, FLOOR - 150); g.clip();
      glow(g, 820, 220, 130 + pulse * 20, K.turq, 0.35 + pulse * 0.15);
      glow(g, 820, 220, 50, K.tq7, 0.6);
      for (let i = 0; i < 8; i++) { const y = 90 + ((i * 40 + tm * 60) % (FLOOR - 150)); g.globalAlpha = 0.5; fill(g, oval(820 + Math.sin(tm + i) * 30, y, 3, 6), i % 2 ? K.pk5 : K.tq7); }
      g.restore(); g.globalAlpha = 1;
      halo(g, 820, 220, 140 + pulse * 10, K.turq, 0.05, 3);
      // relay pulses
      for (let i = 0; i < 5; i++) if (Math.sin(tm * 3 + i * 1.7) > 0.4) halo(g, 1290 + i * 26, FLOOR - 140 + (i % 2) * 40, 10, s.data.lattice === 'dark' ? K.sl3 : K.tq6, 0.15, 2);
      // steam vents
      for (const vx of [600, 1500]) for (let i = 0; i < 5; i++) { const k = (tm * 0.5 + i / 5) % 1; g.globalAlpha = 0.22 * (1 - k); fill(g, oval(vx + Math.sin(tm * 2 + i) * 8, FLOOR - 10 - k * 160, 10 + k * 20, 8 + k * 12), K.mist); }
      g.globalAlpha = 1;
    },
  };
}

function garden(def: AreaDef): AreaArt {
  const t = TONES.green, w = def.w;
  const win = oval(640, 190, 150, 150);
  const mid = bake(w, (g) => {
    wall(g, w, 30, t, 9);
    punch(g, win);
    frame(g, win, t, 24);
    g.lineWidth = 6; g.strokeStyle = K.sl1; g.beginPath(); g.moveTo(490, 190); g.lineTo(790, 190); g.moveTo(640, 40); g.lineTo(640, 340); g.stroke();
    for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2; line(g, [[640 + Math.cos(a) * 176, 190 + Math.sin(a) * 176], [640 + Math.cos(a) * 600, 190 + Math.sin(a) * 600]], 4, k % 2 ? K.sl2 : K.gr1); }
    frame(g, win, t, 24);
    // trees in great pots, their canopies glowing like the blue forest
    for (const [x, f] of [[140, 1], [1120, -1]] as const) {
      cel(g, poly([[x - 60, FLOOR - 60], [x + 60, FLOOR - 60], [x + 50, FLOOR], [x - 50, FLOOR]]), { base: K.sl3, shade: K.sl0, light: K.sl4 }, [6, 4], [-2, -2]);
      brush(g, [[x, FLOOR - 60], [x + f * 10, FLOOR - 200], [x - f * 6, FLOOR - 290], [x + f * 30, FLOOR - 340]], 20, 8, K.sl1);
      const r = rand(x);
      for (let i = 0; i < 46; i++) { const cx = x + f * 30 + gauss(r) * 90, cy = 80 + gauss(r) * 60, s2 = 10 + r() * 18; fill(g, oval(cx + 3, cy + 4, s2, s2 * 0.8), K.tq0); }
      for (let i = 0; i < 46; i++) { const cx = x + f * 30 + gauss(r) * 86, cy = 74 + gauss(r) * 56, s2 = 8 + r() * 16; fill(g, oval(cx, cy, s2, s2 * 0.8), K.tq1); fill(g, oval(cx - s2 * 0.3, cy - s2 * 0.35, s2 * 0.55, s2 * 0.4), cy < 60 ? K.tq3 : K.tq2); }
      glow(g, x + f * 30, 80, 120, K.turq, 0.18);
    }
    // seed trays on trestles
    for (let i = 0; i < 3; i++) { const x = 250 + i * 50; cel(g, poly([[x - 22, FLOOR - 80], [x + 22, FLOOR - 80], [x + 20, FLOOR - 70], [x - 20, FLOOR - 70]]), { base: K.rust, shade: K.rust2, light: K.amber }, [0, 2]); for (let k = 0; k < 4; k++) brush(g, [[x - 15 + k * 10, FLOOR - 80], [x - 14 + k * 10, FLOOR - 90]], 2, 1, K.gr5); line(g, [[x - 18, FLOOR - 70], [x - 18, FLOOR]], 2, K.rust2); line(g, [[x + 18, FLOOR - 70], [x + 18, FLOOR]], 2, K.rust2); }
    // the still pool
    cel(g, oval(960, FLOOR + 20, 130, 20), { base: K.tq1, shade: K.tq0, light: K.tq3 }, [0, 4], [0, -2]);
    g.lineWidth = 6; g.strokeStyle = K.sl3; g.beginPath(); g.ellipse(960, FLOOR + 20, 134, 22, 0, Math.PI, Math.PI * 2); g.stroke();
    for (const [x, y] of [[900, FLOOR + 18], [1010, FLOOR + 24]] as const) { fill(g, oval(x, y, 12, 4), K.gr4); fill(g, oval(x + 4, y - 2, 4, 3), K.pk5); }
    planter(g, 420, 11, 80); planter(g, 820, 12, 80, K.turq); planter(g, 1430, 13, 70);
    for (const d of def.doors) doorFrame(g, d, t);
    vines(g, 0, w, 30, [40, 200], 30, 21, { stem: K.gr1, leaf: K.gr3, pod: K.tq6 });
    floor(g, w, t, [640, 960]);
    // moss on the deck
    const r2 = rand(3);
    for (let i = 0; i < 60; i++) fill(g, oval(r2() * w, FLOOR + 6 + r2() * 30, 10 + r2() * 30, 3 + r2() * 4), r2() > 0.5 ? K.gr2 : K.gr3);
  });
  return {
    def, mid, tone: t, windows: true, front: foreground(w, 19, { leaves: true, crystals: true }), rays: rays(w, [560, 640, 720], K.tq6),
    anim(g, tm) {
      spores(g, tm, 8, 70, [100, 60, w - 200, 320], [K.tq6, K.pk5, K.mist]);
      for (let i = 0; i < 3; i++) { const k = (tm * 0.3 + i / 3) % 1; g.globalAlpha = 0.4 * (1 - k); g.strokeStyle = K.tq6; g.lineWidth = 1; g.beginPath(); g.ellipse(960, FLOOR + 20, 20 + k * 100, 4 + k * 14, 0, 0, Math.PI * 2); g.stroke(); }
      g.globalAlpha = 1;
    },
  };
}

const BUILD: Record<AreaId, (d: AreaDef) => AreaArt> = { concourse, bridge, command, council, observatory, lower, quarters, engineering, garden };
const ART = new Map<AreaId, AreaArt>();

export function areaArt(id: AreaId): AreaArt {
  let a = ART.get(id);
  if (!a) { a = BUILD[id](AREAS[id]); ART.set(id, a); }
  return a;
}

// ---------------------------------------------------------------------------
// drawing an area each frame

export interface AreaView {
  id: AreaId;
  camX: number;
  anim: AnimState;
  /** Called between the room and the foreground: characters, prompts. */
  actors: (g: Ctx, t: number, camX: number) => void;
}

const PANEL_FONT = '9px Silkscreen, monospace';

/** Draw one frame of an area: sky through the windows, room, animation, actors, foreground. */
export function drawArea(g: Ctx, t: number, v: AreaView) {
  const a = areaArt(v.id), cx = Math.round(v.camX);
  if (a.windows) { const s = sky(); g.drawImage(s, -Math.round(cx * BACK_PX) - 120, 0); }
  else { g.fillStyle = K.void; g.fillRect(0, 0, 960, HH); }
  g.drawImage(a.mid, -cx, 0);
  g.save(); g.translate(-cx, 0);
  a.anim(g, t, v.anim);
  // doors: sliding panels and name plates
  for (const d of a.def.doors) {
    if (d.kind === 'edge') continue;
    const open = v.anim.doors[d.id] ?? 0;
    const W = d.kind === 'grand' ? 190 : d.kind === 'lift' ? 120 : 112, H = d.kind === 'grand' ? 270 : 196;
    const half = W / 2, slide = half * open;
    g.save();
    g.clip(d.kind === 'lift' ? poly([[d.x - half, FLOOR], [d.x - half, FLOOR - H], [d.x + half, FLOOR - H], [d.x + half, FLOOR]]) : arch(d.x, FLOOR, W, H));
    for (const s of [-1, 1]) {
      const x0 = s < 0 ? d.x - half - slide : d.x + slide;
      g.fillStyle = d.kind === 'grand' ? K.vb1 : K.sl2; g.fillRect(x0, FLOOR - H, half, H);
      g.fillStyle = d.kind === 'grand' ? K.vb2 : K.sl3; g.fillRect(x0 + 6, FLOOR - H + 10, half - 12, H - 20);
      g.fillStyle = a.tone.strip; g.fillRect(s < 0 ? x0 + half - 3 : x0, FLOOR - H, 3, H);
      if (d.kind === 'grand') { g.fillStyle = K.phlox; g.fillRect(x0 + half / 2 - 2, FLOOR - H * 0.6, 4, 40); }
    }
    g.restore();
    g.font = PANEL_FONT; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = K.mist; g.fillText(d.label.toUpperCase(), d.x, FLOOR - H - 35);
  }
  v.actors(g, t, cx);
  g.restore();
  g.drawImage(a.front, -Math.round(cx * FRONT_PX), 0);
  if (a.rays) g.drawImage(a.rays, -cx + Math.round(Math.sin(t * 0.2) * 6), 0);
  vignette(g, 0.5);
}

export type { Pt };
