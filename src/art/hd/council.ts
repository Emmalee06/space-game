import { HH, HW, W, H, canvas, ctx2d, mix, type Ctx } from '../../engine/paint';
import { ditherPattern, type Scene } from '../../engine/stage';
import { FACTIONS } from '../../game/factions';
import type { FactionId, Speaker } from '../../game/types';
import { EMBLEMS } from '../characters';
import { brush, cel, fill, glow, line, oval, poly, rand, shaft, smooth, sparkle, vgrad, within, type Pt } from '../ink/ink';
import { arch, crystals, leaves, paintOverlay, paintSolid, spores, vignette, vines } from '../ink/interior';
import { INK as K } from '../ink/pal';
import { DESIGNS, person, projection, type Mood } from '../ink/people';
import { halo } from '../ink/space';

/**
 * THE COUNCIL CHAMBER — the heart of the ark and of the game.
 *
 * A vaulted hall at the top of the nave. The great tracery window shows the
 * crisis live; banners of the five powers hang between the pillars; lanterns
 * on chains; growth creeping down the ribs; a round table of dark stone with a
 * glowing inlay and a holo-well where KITE projects the system. The five
 * envoys stand at their tall chairs. When someone speaks they step forward,
 * large, while the room dims (visual-novel style). `age` runs the thousand
 * years: the room empties, overgrows and goes quiet.
 */

export interface Seat { who: Speaker; faction: FactionId; x: number; base: number; k: number; side: -1 | 0 | 1 }

const TCX = 480, TCY = 432, TRX = 318, TRY = 64;

export const SEATS: Seat[] = [
  { who: 'halloran', faction: 'vanta', x: 196, base: 470, k: 0.8, side: -1 },
  { who: 'varga', faction: 'concord', x: 336, base: 446, k: 0.74, side: -1 },
  { who: 'lumen', faction: 'drift', x: 480, base: 420, k: 0.62, side: 0 },
  { who: 'quill', faction: 'halcyon', x: 624, base: 446, k: 0.74, side: 1 },
  { who: 'oru', faction: 'mirrow', x: 764, base: 470, k: 0.8, side: 1 },
];
const top = (s: Seat) => s.base - 222 * s.k;

/** Where a seat's head is, in canvas pixels (for DOM tags). */
export function seatHead(f: FactionId): [number, number] {
  const s = SEATS.find((q) => q.faction === f)!;
  return [s.x, top(s) + 20 * s.k];
}

const WIN = { cx: 480, base: 330, w: 420, h: 316 };
const KITE = { x: 560, y: 236, k: 0.36 };

export interface CouncilP {
  /** The live view through the great window (any scene). */
  view: Scene | null;
  focus: { who: Speaker; mood: Mood; talking: boolean; since: number } | null;
  /** Seat lights (reveal): faction → time lit. */
  lit: Partial<Record<FactionId, number>>;
  me: FactionId | null;
  alert: boolean;
  /** 0..1, the thousand years. */
  age: number;
  after: 'ruin' | 'kept' | null;
  holo: number;
}

const ruleColor = (f: FactionId) => mix(FACTIONS[f].color, K.vb2, 0.25);

let BAKED: { room: HTMLCanvasElement; chairs: HTMLCanvasElement; table: HTMLCanvasElement; fg: HTMLCanvasElement; rays: HTMLCanvasElement; dimmer: HTMLCanvasElement; growth: HTMLCanvasElement[] } | null = null;

function bake() {
  if (BAKED) return BAKED;
  const winPath = arch(WIN.cx, WIN.base, WIN.w, WIN.h);
  const room = paintSolid((g) => {
    // everything except the window glass
    const wall = new Path2D(); wall.rect(0, 0, HW, HH); wall.addPath(winPath);
    g.save(); g.clip(wall, 'evenodd');
    vgrad(g, 0, 0, HW, HH, [[0, K.abyss], [0.5, K.sl0], [1, K.night]]);
    // back wall stones, lighter toward the window light
    const r = rand(3);
    for (let y = 0; y < 340; y += 26) for (let x = ((y / 26) % 2) * 34 - 34; x < HW; x += 68) {
      const d = Math.hypot(x + 34 - WIN.cx, y - 170) / 520;
      const c = mix(K.sl2, K.sl0, Math.min(1, d * 1.2 + r() * 0.15));
      fill(g, poly([[x + 1, y + 1], [x + 67, y + 1], [x + 67, y + 25], [x + 1, y + 25]]), c);
      line(g, [[x + 2, y + 2], [x + 66, y + 2]], 1, mix(c, K.peri0, 0.3));
    }
    glow(g, WIN.cx, 170, 380, K.vb3, 0.4);
    // vault ribs sweeping overhead to the vanishing point
    for (const [x0, c] of [[0, K.sl0], [60, K.sl1], [150, K.sl1], [810, K.sl1], [900, K.sl1], [960, K.sl0]] as const) {
      g.strokeStyle = c; g.lineWidth = 18; g.beginPath(); g.moveTo(x0, 330); g.quadraticCurveTo(x0 + (WIN.cx - x0) * 0.2, -60, WIN.cx, -10); g.stroke();
      g.strokeStyle = K.vb2; g.lineWidth = 2; g.beginPath(); g.moveTo(x0 + 8, 330); g.quadraticCurveTo(x0 + 8 + (WIN.cx - x0) * 0.2, -54, WIN.cx, -4); g.stroke();
    }
    // side walls in perspective
    for (const f of [-1, 1]) {
      const x0 = f < 0 ? 0 : HW, x1 = WIN.cx + f * 250;
      fill(g, poly([[x0, -10], [x1, 40], [x1, 340], [x0, 420]]), K.sl0);
      for (let k = 0; k < 4; k++) { const u = k / 4, x = x0 + (x1 - x0) * u; line(g, [[x, 40 * u - 10], [x, 420 - 80 * u]], 1, K.vb0); }
    }
    // pillars with capitals
    for (const [x, w] of [[118, 54], [842, 54], [262, 30], [698, 30]] as const) {
      cel(g, poly([[x - w / 2, 0], [x + w / 2, 0], [x + w / 2, 420], [x - w / 2, 420]]), { base: K.sl2, shade: K.sl0, deep: K.void, light: K.sl4 }, [-w * 0.35, 0], [w * 0.08, 0]);
      for (let k = 1; k < 4; k++) line(g, [[x - w / 2 + (w / 4) * k, 0], [x - w / 2 + (w / 4) * k, 420]], 1, K.sl1);
      cel(g, poly([[x - w * 0.75, 300], [x + w * 0.75, 300], [x + w * 0.6, 318], [x - w * 0.6, 318]]), { base: K.sl3, shade: K.sl1, light: K.peri0 }, [-4, -3]);
      // light strip
      for (let y = 20; y < 290; y += 8) { g.fillStyle = y % 24 ? K.tq3 : K.tq6; g.fillRect(x + w / 2 - 6, y, 2, 4); }
    }
    // banners of the powers
    const banner = (bx: number, bt: number, w: number, h: number, f: FactionId) => {
      const col = ruleColor(f), dk = mix(FACTIONS[f].dark, K.void, 0.35);
      const cloth = smooth([[bx, bt], [bx + w, bt], [bx + w + 2, bt + h * 0.5], [bx + w, bt + h], [bx + w / 2, bt + h + 16], [bx, bt + h], [bx - 2, bt + h * 0.5]], true, 0.2);
      cel(g, cloth, { base: col, shade: dk, deep: mix(dk, K.void, 0.5), light: mix(col, K.white, 0.25) }, [-w * 0.3, -6], [2, 0]);
      within(g, cloth, () => { for (let k = 1; k < 4; k++) line(g, [[bx + (w / 4) * k, bt], [bx + (w / 4) * k + 2, bt + h + 16]], 1.4, dk); });
      line(g, [[bx - 6, bt - 2], [bx + w + 6, bt - 2]], 3, K.sl4);
      fill(g, poly([[bx + 2, bt + 8], [bx + w - 2, bt + 8], [bx + w - 2, bt + 11], [bx + 2, bt + 11]]), mix(col, K.white, 0.45));
      const em = EMBLEMS[f];
      g.imageSmoothingEnabled = false;
      g.drawImage(em, Math.round(bx + w / 2 - em.width), Math.round(bt + h * 0.42), em.width * 2, em.height * 2);
    };
    banner(28, 40, 44, 190, 'vanta');
    banner(172, 70, 40, 170, 'concord');
    banner(748, 70, 40, 170, 'halcyon');
    banner(888, 40, 44, 190, 'mirrow');
    banner(WIN.cx - 18, -4, 36, 0, 'drift');
    // the window frame: deep reveal, tracery, mullions, the rose
    g.restore();
    g.lineWidth = 26; g.strokeStyle = K.sl1; g.stroke(arch(WIN.cx, WIN.base + 6, WIN.w + 24, WIN.h + 16));
    g.lineWidth = 3; g.strokeStyle = K.peri0; g.stroke(arch(WIN.cx - 2, WIN.base + 6, WIN.w + 40, WIN.h + 26));
    g.lineWidth = 2; g.strokeStyle = K.phlox; g.stroke(arch(WIN.cx, WIN.base, WIN.w - 2, WIN.h - 2));
    g.save(); g.clip(winPath);
    const bar = (pts: Pt[], w: number) => { line(g, pts, w, K.sl1); line(g, pts.map(([x, y]) => [x - w * 0.3, y] as Pt), w * 0.25, K.peri0); };
    for (const x of [WIN.cx - 70, WIN.cx + 70]) bar([[x, WIN.base], [x, 168]], 7);
    bar([[WIN.cx - 210, 196], [WIN.cx + 210, 196]], 5);
    for (const f of [-1, 1]) bar([[WIN.cx + f * 70, 168], [WIN.cx + f * 52, 120], [WIN.cx + f * 20, 108]], 5);
    g.lineWidth = 7; g.strokeStyle = K.sl1; g.beginPath(); g.arc(WIN.cx, 104, 44, 0, 7); g.stroke();
    g.lineWidth = 4; g.beginPath(); g.arc(WIN.cx, 104, 16, 0, 7); g.stroke();
    for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; line(g, [[WIN.cx + Math.cos(a) * 16, 104 + Math.sin(a) * 16], [WIN.cx + Math.cos(a) * 44, 104 + Math.sin(a) * 44]], 3, K.sl1); }
    g.lineWidth = 1.4; g.strokeStyle = K.peri0; g.beginPath(); g.arc(WIN.cx, 104, 46, Math.PI, Math.PI * 1.6); g.stroke();
    g.restore();
    // sill with crystals
    cel(g, poly([[WIN.cx - WIN.w / 2 - 18, WIN.base], [WIN.cx + WIN.w / 2 + 18, WIN.base], [WIN.cx + WIN.w / 2 + 26, WIN.base + 14], [WIN.cx - WIN.w / 2 - 26, WIN.base + 14]]), { base: K.sl2, shade: K.sl0, light: K.peri0 }, [0, -6], [0, 2]);
    for (const x of [WIN.cx - 190, WIN.cx - 120, WIN.cx + 140, WIN.cx + 196]) crystals(g, x, WIN.base + 2, 30, x);
    // lanterns on chains
    for (const [x, y, c] of [[240, 150, K.turq], [720, 150, K.turq], [60, 260, K.pk5], [900, 260, K.pk5]] as const) {
      line(g, [[x, -10], [x, y - 14]], 1.2, K.sl3);
      glow(g, x, y, 60, c, 0.35);
      cel(g, poly([[x - 7, y - 12], [x + 7, y - 12], [x + 9, y + 6], [x, y + 14], [x - 9, y + 6]]), { base: K.sl3, shade: K.sl1, light: K.peri2 }, [-3, -2]);
      fill(g, poly([[x - 4, y - 8], [x + 4, y - 8], [x + 5, y + 4], [x, y + 9], [x - 5, y + 4]]), c);
      g.fillStyle = K.white; g.fillRect(x - 1, y - 4, 2, 4);
    }
    // creeping growth down the ribs and walls
    vines(g, 20, 300, -10, [40, 200], 12, 11, { stem: K.gr1, leaf: K.gr2, pod: K.tq6 });
    vines(g, 660, 940, -10, [40, 200], 12, 12, { stem: K.gr1, leaf: K.gr2, pod: K.pk5 });
    // the floor: polished, inlaid rings, perspective seams
    vgrad(g, 0, 330, HW, 210, [[0, K.vb0], [0.3, K.night], [1, K.abyss]]);
    for (let i = -10; i <= 10; i++) line(g, [[WIN.cx + i * 30, 330], [WIN.cx + i * 150, HH + 10]], 1, K.vb0);
    for (let k = 1; k < 7; k++) { const y = 330 + Math.pow(k / 6, 1.8) * 210; line(g, [[0, y], [HW, y]], 1, K.vb0); }
    g.lineWidth = 2; g.strokeStyle = K.tq2; g.beginPath(); g.ellipse(TCX, TCY + 10, TRX + 70, TRY + 30, 0, 0, 7); g.stroke();
    g.strokeStyle = K.tq3; g.lineWidth = 1; g.beginPath(); g.ellipse(TCX, TCY + 10, TRX + 110, TRY + 46, 0, 0, 7); g.stroke();
  }, 0.25);

  const chairs = paintSolid((g) => {
    for (const s of SEATS) {
      if (s.who === 'lumen') { // a cradle ring of light instead of a chair
        g.lineWidth = 4; g.strokeStyle = K.sl3; g.beginPath(); g.ellipse(s.x, top(s) + 40, 74, 16, 0, Math.PI, Math.PI * 2); g.stroke();
        g.lineWidth = 1.4; g.strokeStyle = K.phlox; g.beginPath(); g.ellipse(s.x, top(s) + 38, 74, 16, 0, Math.PI * 1.1, Math.PI * 1.6); g.stroke();
        continue;
      }
      const w = 150 * s.k, h = 300 * s.k, t0 = s.base - h;
      const back = poly([[s.x - w / 2, s.base], [s.x - w / 2, t0 + h * 0.22], [s.x - w * 0.3, t0 + h * 0.08], [s.x, t0], [s.x + w * 0.3, t0 + h * 0.08], [s.x + w / 2, t0 + h * 0.22], [s.x + w / 2, s.base]]);
      cel(g, back, { base: K.sl2, shade: K.sl0, deep: K.void, light: K.sl4 }, [-w * 0.2, -4], [3, 2]);
      within(g, back, () => {
        fill(g, poly([[s.x - w * 0.36, s.base], [s.x - w * 0.36, t0 + h * 0.26], [s.x, t0 + h * 0.12], [s.x + w * 0.36, t0 + h * 0.26], [s.x + w * 0.36, s.base]]), mix(FACTIONS[s.faction].dark, K.void, 0.55));
        line(g, [[s.x - w * 0.36, s.base], [s.x - w * 0.36, t0 + h * 0.26], [s.x, t0 + h * 0.12]], 1.2, ruleColor(s.faction));
      });
      fill(g, poly([[s.x, t0 + 8], [s.x + 5, t0 + 15], [s.x, t0 + 22], [s.x - 5, t0 + 15]]), ruleColor(s.faction));
      g.fillStyle = K.white; g.fillRect(s.x - 1, t0 + 12, 2, 2);
    }
  }, 0);

  const table = paintSolid((g) => {
    // the front face of the ring
    const face = new Path2D();
    face.ellipse(TCX, TCY + 26, TRX, TRY, 0, 0, Math.PI); face.lineTo(TCX - TRX, TCY); face.ellipse(TCX, TCY, TRX, TRY, 0, Math.PI, 0, true); face.closePath();
    cel(g, face, { base: K.sl2, shade: K.sl0, light: K.sl3 }, [-40, 0], [8, 0]);
    within(g, face, () => { g.strokeStyle = K.pink; g.lineWidth = 2; g.beginPath(); g.ellipse(TCX, TCY + 14, TRX, TRY, 0, 0, Math.PI); g.stroke(); for (let a = 0.1; a < Math.PI; a += 0.14) line(g, [[TCX + Math.cos(a) * TRX, TCY + 4 + Math.sin(a) * TRY], [TCX + Math.cos(a) * TRX, TCY + 26 + Math.sin(a) * TRY]], 1, K.sl1); });
    // the top: dark stone, radial grain, inlay rings, the holo-well
    const topP = oval(TCX, TCY, TRX, TRY);
    cel(g, topP, { base: K.sl1, shade: K.sl0, light: K.sl3 }, [30, 14], [-6, -4]);
    within(g, topP, () => {
      const r = rand(8);
      for (let i = 0; i < 70; i++) { const a = r() * 6.28; line(g, [[TCX + Math.cos(a) * TRX * 0.55, TCY + Math.sin(a) * TRY * 0.55], [TCX + Math.cos(a) * TRX, TCY + Math.sin(a) * TRY]], 0.8, r() > 0.5 ? K.sl2 : K.sl0); }
      g.lineWidth = 2; g.strokeStyle = K.tq3; g.beginPath(); g.ellipse(TCX, TCY, TRX * 0.84, TRY * 0.84, 0, 0, 7); g.stroke();
      g.lineWidth = 1; g.strokeStyle = K.tq4; g.setLineDash([6, 4]); g.beginPath(); g.ellipse(TCX, TCY, TRX * 0.78, TRY * 0.78, 0, 0, 7); g.stroke(); g.setLineDash([]);
      fill(g, oval(TCX, TCY, TRX * 0.45, TRY * 0.45), K.tq1);
      glow(g, TCX, TCY, TRX * 0.45, K.turq, 0.6);
      g.lineWidth = 3; g.strokeStyle = K.tq6; g.beginPath(); g.ellipse(TCX, TCY, TRX * 0.45, TRY * 0.45, 0, 0, 7); g.stroke();
    });
    g.lineWidth = 2; g.strokeStyle = K.peri0; g.beginPath(); g.ellipse(TCX, TCY, TRX, TRY, 0, Math.PI * 1.05, Math.PI * 1.7); g.stroke();
  }, 0);

  const fg = paintSolid((g) => {
    for (const [x0, x1] of [[-10, 52], [908, 970]] as const) {
      fill(g, poly([[x0, -10], [x1, -10], [x1 - 4, HH + 10], [x0, HH + 10]]), K.void);
      line(g, [[x0 < 0 ? x1 - 2 : x0 + 2, -10], [x0 < 0 ? x1 - 6 : x0 + 6, HH + 10]], 2, x0 < 0 ? K.tq2 : K.pk1);
    }
    vines(g, -10, 110, -10, [80, 300], 6, 4, { stem: K.void, leaf: K.gr0, pod: K.tq4 });
    vines(g, 850, 970, -10, [80, 300], 6, 5, { stem: K.void, leaf: K.gr0, pod: K.pk3 });
    leaves(g, 10, HH + 20, 110, 7, 6, K.void, K.gr1);
    leaves(g, 950, HH + 20, 110, 7, 7, K.void, K.gr1);
    crystals(g, 120, HH + 6, 70, 9, [K.void, K.pk0, K.pk2, K.pink]);
    crystals(g, 850, HH + 6, 54, 10, [K.void, K.pk0, K.pk2, K.pink]);
  }, 0);

  const rays = paintOverlay((g) => {
    for (let i = 0; i < 6; i++) shaft(g, WIN.cx - 150 + i * 60, 60, WIN.cx - 340 + i * 136, 560, 6 + i, 40 + i * 4, K.phlox, 0.07);
  }, 10);

  const dimmer = canvas(HW, HH);
  { const g = ctx2d(dimmer); g.globalAlpha = 0.42; g.fillStyle = K.abyss; g.fillRect(0, 0, HW, HH); }

  // the thousand years: overgrowth in eight stages
  const growth: HTMLCanvasElement[] = [];
  const gr = rand(1000);
  const tendrils = Array.from({ length: 60 }, () => {
    const fromTop = gr() > 0.3, x = gr() * HW, y = fromTop ? -4 : 330 + gr() * 200;
    const pts: Pt[] = [[x, y]];
    let a = fromTop ? Math.PI / 2 : -Math.PI / 2 + (gr() - 0.5);
    for (let i = 0; i < 40; i++) { a += (gr() - 0.5) * 0.5; pts.push([pts[i][0] + Math.cos(a) * 6, pts[i][1] + Math.sin(a) * 6]); }
    return { pts, glow: gr() > 0.55 ? (gr() > 0.5 ? K.pk5 : K.tq6) : null, w: 1.6 + gr() * 2.4 };
  });
  for (let st = 1; st <= 8; st++) {
    growth.push(paintSolid((g) => {
      for (const td of tendrils) {
        const n = Math.max(2, Math.floor((td.pts.length * st) / 8));
        const pts = td.pts.slice(0, n);
        brush(g, pts, td.w, 0.6, K.gr1);
        for (let i = 2; i < n; i += 3) { const [x, y] = pts[i]; fill(g, smooth([[x, y], [x + 5, y - 3], [x + 8, y + 1], [x + 3, y + 3]], true, 0.5), i % 2 ? K.gr3 : K.gr2); }
        if (td.glow) for (let i = 6; i < n; i += 9) { const [x, y] = pts[i]; fill(g, oval(x, y, 2, 2.4), td.glow); glow(g, x, y, 8, td.glow, 0.4); }
      }
      // moss pooling on the floor and table
      if (st > 3) { const r = rand(st); for (let i = 0; i < st * 30; i++) { const x = r() * HW, y = 340 + r() * 200; fill(g, oval(x, y, 3 + r() * 8, 1.5 + r() * 3), r() > 0.7 ? K.gr3 : K.gr2); } }
    }, 0));
  }
  BAKED = { room, chairs, table, fg, rays, dimmer, growth };
  return BAKED;
}

/** Draw a sprite partly dissolved (dither mask), keep 0..1. */
const dtmp = canvas(512, 600), dtg = ctx2d(dtmp);
function dissolved(g: Ctx, img: HTMLCanvasElement, x: number, y: number, keep: number) {
  if (keep >= 0.999) { g.drawImage(img, x, y); return; }
  if (keep <= 0.01) return;
  const w = Math.min(512, img.width), h = Math.min(600, img.height);
  dtg.globalCompositeOperation = 'source-over';
  dtg.clearRect(0, 0, w, h);
  dtg.drawImage(img, 0, 0);
  dtg.globalCompositeOperation = 'destination-in';
  dtg.fillStyle = ditherPattern(dtg, Math.round(keep * 16), '#ffffff');
  dtg.fillRect(0, 0, w, h);
  dtg.globalCompositeOperation = 'source-over';
  g.drawImage(dtmp, 0, 0, w, h, x, y, w, h);
}

/** The holo-projection: the system as a turning wireframe globe and the Lattice ring. */
function holoGlobe(g: Ctx, t: number, k: number, color: string) {
  if (k <= 0.02) return;
  const cx = TCX, cy = 352, r = 34;
  g.globalAlpha = 0.18 * k; g.fillStyle = K.turq;
  g.beginPath(); g.moveTo(cx - TRX * 0.4, TCY); g.lineTo(cx - 20, cy + 10); g.lineTo(cx + 20, cy + 10); g.lineTo(cx + TRX * 0.4, TCY); g.fill();
  g.globalAlpha = 1;
  for (let la = -1.2; la <= 1.2; la += 0.4) for (let lo = 0; lo < 6.28; lo += 0.07) {
    const x = Math.cos(la) * Math.cos(lo + t * 0.4), z = Math.cos(la) * Math.sin(lo + t * 0.4), y = Math.sin(la);
    g.fillStyle = z > 0 ? color : K.tq3; g.globalAlpha = (z > 0 ? 1 : 0.6) * k;
    g.fillRect(Math.round(cx + x * r), Math.round(cy + y * r), 1, 1);
  }
  for (let lo = 0; lo < 6.28; lo += 0.52) for (let la = -1.4; la <= 1.4; la += 0.06) {
    const x = Math.cos(la) * Math.cos(lo + t * 0.4), z = Math.cos(la) * Math.sin(lo + t * 0.4), y = Math.sin(la);
    if (z < 0) continue;
    g.fillStyle = K.tq4; g.fillRect(Math.round(cx + x * r), Math.round(cy + y * r), 1, 1);
  }
  for (let a = 0; a < 6.28; a += 0.02) {
    if (((a * 40) | 0) % 3 === 0) continue;
    const x = cx + Math.cos(a + t * 0.2) * 58, y = cy + Math.sin(a + t * 0.2) * 11;
    g.fillStyle = Math.sin(a + t * 0.2) > 0 ? K.pk5 : K.pk2;
    g.fillRect(Math.round(x), Math.round(y), 1, 1);
  }
  g.globalAlpha = 1;
  sparkle(g, cx, cy, 2 + Math.round(Math.sin(t * 3) + 1), K.white);
}

export function councilScene(view: Scene | null = null) {
  const B = bake();
  const lo = canvas(W, H), lg = ctx2d(lo);
  const hi = canvas(HW, HH), hg = ctx2d(hi);
  const p: CouncilP = { view, focus: null, lit: {}, me: null, alert: false, age: 0, after: null, holo: 1 };
  const winPath = arch(WIN.cx, WIN.base, WIN.w, WIN.h);
  const scene: Scene & { p: CouncilP } = {
    hd: true, p,
    draw(g, t) {
      const age = p.age, kept = p.after === 'kept';
      const life = kept ? 1 : Math.max(0, 1 - age * 1.4);
      // 1. the live window
      g.fillStyle = K.abyss; g.fillRect(0, 0, HW, HH);
      if (p.view) {
        let src: HTMLCanvasElement;
        if (p.view.hd) { hg.fillStyle = K.abyss; hg.fillRect(0, 0, HW, HH); p.view.draw(hg, t); src = hi; }
        else { lg.fillStyle = K.abyss; lg.fillRect(0, 0, W, H); p.view.draw(lg, t); src = lo; }
        g.save(); g.clip(winPath);
        g.imageSmoothingEnabled = false;
        g.drawImage(src, 0, 0, src.width, src.height, WIN.cx - 300, WIN.base - WIN.h - 10, 600, 338);
        g.restore();
      }
      // 2. the room; growth; lanterns flicker; screen glow; reflection of the window on the floor
      g.drawImage(B.room, 0, 0);
      g.save(); g.globalAlpha = 0.14; g.translate(0, WIN.base * 2 + 40); g.scale(1, -0.6); g.beginPath(); g.rect(WIN.cx - WIN.w / 2, WIN.base - WIN.h, WIN.w, WIN.h); g.clip(); g.drawImage(g.canvas, 0, 0); g.restore();
      for (const [x, y, c] of [[240, 150, K.turq], [720, 150, K.turq], [60, 260, K.pk5], [900, 260, K.pk5]] as const) if (life > 0.2) halo(g, x, y, 22 + Math.sin(t * 3 + x) * 2, c, 0.08 * life, 3);
      // 3. chairs, envoys, seat light
      g.drawImage(B.chairs, 0, 0);
      const keep = kept ? 0 : Math.max(0, 1 - age / 0.2);
      for (const s of SEATS) {
        const litAt = p.lit[s.faction];
        if (litAt !== undefined) halo(g, s.x, top(s) + 60, 90, FACTIONS[s.faction].color, 0.08 * Math.min(1, (t - litAt) * 3), 4);
        const speaking = p.focus?.who === s.who;
        const blink = (t + s.x * 0.013) % 4.4 < 0.13;
        const talk = speaking && p.focus!.talking && Math.floor(t * 8) % 2 === 0;
        const sp = person(s.who, s.k, { mood: speaking ? p.focus!.mood : undefined, blink, talk });
        const bob = s.who === 'lumen' ? Math.round(Math.sin(t * 0.9) * 4) : Math.round(Math.sin(t * 0.8 + s.x) * 0.7);
        const x = Math.round(s.x - sp.w / 2), y = Math.round(top(s) - 8 * s.k) + bob;
        dissolved(g, sp.cv, x, y, keep);
        if (kept && age >= 1 && Math.sin(t * 13 + s.x) > -0.85) dissolved(g, projection(sp.cv), x, y, 0.7);
      }
      // 4. KITE above the table
      if (keep > 0) {
        const ks = person('kite', KITE.k, { blink: t % 5.3 < 0.12, mood: p.focus?.who === 'kite' ? p.focus.mood : undefined, talk: p.focus?.who === 'kite' && p.focus.talking && Math.floor(t * 8) % 2 === 0 });
        const ky = KITE.y + Math.round(Math.sin(t * 1.6) * 4);
        halo(g, KITE.x, ky + 30, 16, K.turq, 0.1, 3);
        dissolved(g, ks.cv, Math.round(KITE.x - ks.w / 2), Math.round(ky - ks.h / 2), keep);
      }
      // 5. the table, its seat panels and the holo globe
      g.drawImage(B.table, 0, 0);
      for (const s of SEATS) {
        const a = Math.PI + 0.25 + ((s.x - 196) / 568) * (Math.PI - 0.5);
        const tx = TCX + Math.cos(a) * TRX * 0.92, ty = TCY + Math.sin(a) * TRY * 0.92;
        const on = p.lit[s.faction] !== undefined || (p.me === s.faction && Math.sin(t * 3) > 0);
        if (life < 0.2 && !kept) continue;
        g.fillStyle = on ? FACTIONS[s.faction].color : mix(FACTIONS[s.faction].color, K.void, 0.6);
        g.fillRect(Math.round(tx) - 9, Math.round(ty) + 2, 18, 3);
        if (on) halo(g, tx, ty + 3, 14, FACTIONS[s.faction].color, 0.12, 2);
      }
      holoGlobe(g, t, p.holo * life, p.alert ? K.pk5 : K.tq6);
      // 6. light, spores, the years
      if (life > 0.1) { g.globalAlpha = life; g.drawImage(B.rays, Math.round(Math.sin(t * 0.2) * 4), 0); g.globalAlpha = 1; }
      if (age > 0) {
        const st = Math.min(8, Math.ceil(age * 8));
        g.drawImage(B.growth[st - 1], 0, 0);
        if (!kept) for (let i = 0; i < Math.round(age * 2); i++) g.drawImage(B.dimmer, 0, 0);
      }
      spores(g, t, 5, 60 + Math.round(age * 60), [60, 0, 840, 520], [K.phlox, K.mist, K.tq6, K.pk5]);
      g.drawImage(B.fg, 0, 0);
      vignette(g, 0.6);
      if (p.alert && Math.sin(t * 5) > 0) halo(g, HW / 2, HH / 2, 700, K.pk2, 0.06, 2);
      // 7. the speaker steps forward
      const f = p.focus;
      if (f) {
        const since = t - f.since;
        const k = Math.min(1, since / 0.25);
        g.globalAlpha = k; g.drawImage(B.dimmer, 0, 0); g.globalAlpha = 1;
        const s = SEATS.find((q) => q.who === f.who);
        const side = s ? s.side : 0;
        const bk = f.who === 'kite' ? 1.3 : f.who === 'lumen' ? 1.55 : 1.85;
        const talk = f.talking && Math.floor(t * 8) % 2 === 0;
        const blink = since % 3.9 > 3.75;
        let big = person(f.who, bk, { mood: f.mood, talk, blink });
        if (f.who === 'sela') big = { ...big, cv: projection(big.cv) };
        const cx = side < 0 ? 270 : side > 0 ? 690 : 480;
        const slide = (1 - k) * 40 * (side || 1);
        const x = Math.round(cx - big.w / 2 - slide);
        const y = f.who === 'kite' ? 70 + Math.round(Math.sin(t * 1.6) * 5) : HH - Math.round(big.h * 0.86);
        halo(g, cx, y + big.face[1], 220, DESIGNS[f.who].accent, 0.05 * k, 3);
        dissolved(g, big.cv, x, y, k);
      }
    },
  };
  return scene;
}

/** Warm the sprite cache during idle time so the first lines don't hitch. */
export function warmCast() {
  const jobs: (() => void)[] = [];
  for (const s of SEATS) for (const blink of [false, true]) jobs.push(() => person(s.who, s.k, { blink }));
  jobs.push(() => person('kite', KITE.k), () => bake());
  for (const who of ['kite', 'halloran', 'quill', 'lumen', 'varga', 'oru'] as Speaker[]) jobs.push(() => person(who, who === 'kite' ? 1.3 : who === 'lumen' ? 1.55 : 1.85, {}));
  const run = () => { const j = jobs.shift(); if (!j) return; j(); setTimeout(run, 40); };
  setTimeout(run, 60);
}
