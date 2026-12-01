import { bayer, canvas, ctx2d, ellipse, line, mix, outline, poly, px, ramp, rect, sprite, type Ctx } from '../engine/paint';
import { C, R, type Ramp } from './palette';

/**
 * Character portraits (44x44) for the dialogue box. Painted from shaded
 * primitives with a consistent top-left key light and a 1px ink outline, so
 * everyone shares one art language while having very different silhouettes.
 */
export type Who = 'kite' | 'oru' | 'halloran' | 'quill';

export interface Face { blink?: boolean; talk?: boolean }

const S = 44;
const cache = new Map<string, HTMLCanvasElement>();

/** Shaded ellipse lit from the top-left. */
function ball(g: Ctx, cx: number, cy: number, rx: number, ry: number, pal: Ramp, bias = 0) {
  ellipse(g, cx, cy, rx, ry, (nx, ny, x, y) => ramp(pal, 0.62 - nx * 0.28 - ny * 0.3 + bias, x, y, 0.9));
}

export function portrait(who: Who, face: Face = {}): HTMLCanvasElement {
  const key = `${who}|${face.blink ? 1 : 0}|${face.talk ? 1 : 0}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const fig = canvas(S - 2, S - 2);
  const g = ctx2d(fig);
  PAINTERS[who](g, face);
  const out = canvas(S, S);
  const og = ctx2d(out);
  // Background: deep panel with a dithered glow in the character's colour.
  const tintc = { kite: C.cyan, oru: '#5ec87a', halloran: C.pink, quill: C.amber }[who];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const d = Math.hypot(x - S * 0.42, y - S * 0.4) / S;
    og.fillStyle = (0.55 - d) * 0.9 > bayer(x, y) ? mix(tintc, '#151233', 0.78) : '#0d0b1e';
    og.fillRect(x, y, 1, 1);
  }
  og.drawImage(outline(fig, C.void), 0, 0);
  cache.set(key, out);
  return out;
}

const PAINTERS: Record<Who, (g: Ctx, f: Face) => void> = {
  /** KITE: your adjutant, an old navigation drone. Slightly too honest. */
  kite(g, f) {
    // Side fins
    poly(g, [[6, 20], [11, 17], [11, 27], [6, 25]], '#45528f');
    poly(g, [[36, 20], [31, 17], [31, 27], [36, 25]], '#2a3566');
    ball(g, 21, 22, 12, 12, R.slate);
    // Panel seam + scuffs
    for (let a = 0.6; a < 2.6; a += 0.08) px(g, 21 + Math.cos(a) * 9, 22 - Math.sin(a) * 9, '#2a3566');
    px(g, 14, 28, '#9aa8e0'); px(g, 15, 29, '#9aa8e0'); px(g, 28, 14, '#2a3566');
    // Antenna
    line(g, 15, 11, 11, 3, '#45528f');
    px(g, 11, 2, C.pink); px(g, 10, 2, C.pinkHi);
    // Lens
    ellipse(g, 23, 23, 7, 7, '#0d0b1e');
    if (f.blink) rect(g, 18, 23, 10, 1, C.cyan);
    else {
      ellipse(g, 23, 23, 5, 5, (nx, ny, x, y) => ramp(R.cyan, 0.85 - Math.hypot(nx, ny) * 0.6 + (f.talk ? 0.15 : 0), x, y));
      ellipse(g, 23, 23, 2, 2, f.talk ? C.white : '#163a5a');
      px(g, 20, 20, C.white); px(g, 21, 20, C.cyanHi);
    }
  },

  /** Oru: elder of the Mirrow. Frog. Patient. Remembers every tide. */
  oru(g, f) {
    // Robe + hood draped behind
    poly(g, [[4, 41], [9, 30], [33, 30], [38, 41]], '#4a2f7e');
    poly(g, [[9, 30], [21, 33], [33, 30], [31, 41], [11, 41]], '#6a3fa0');
    for (let i = 0; i < 9; i++) ball(g, 11 + i * 2.5, 32 + Math.sin(i * 0.7) * 1.5, 1, 1, R.warm, 0.25);
    // Head
    ball(g, 21, 24, 15, 10, R.frog);
    // Throat
    ellipse(g, 21, 30, 9, 3, (_nx, ny, x, y) => ramp(['#5ec87a', '#a8f0a0', '#e4ffd0'], 0.5 - ny * 0.3, x, y));
    // Spots
    for (const [x, y] of [[9, 22], [11, 25], [32, 21], [30, 26], [17, 18]] as const) px(g, x, y, '#1e5a4a');
    // Eyes (on top of the head)
    for (const ex of [11, 31]) {
      ball(g, ex, 15, 6, 6, R.frog, 0.1);
      if (f.blink) { ellipse(g, ex, 16, 4, 1.5, '#1e5a4a'); continue; }
      ellipse(g, ex, 15, 4, 4, (nx, ny, x, y) => ramp(R.warm, 0.85 - ny * 0.3 - Math.hypot(nx, ny) * 0.2, x, y));
      rect(g, ex - 3, 15, 6, 1, C.ink); // horizontal pupil
      px(g, ex - 2, 13, C.white);
    }
    // Mouth: a long, kind line
    for (let x = 8; x <= 34; x++) px(g, x, 27 + Math.round(Math.sin(((x - 8) / 26) * Math.PI) * 1.2), '#12322e');
    if (f.talk) { rect(g, 15, 29, 12, 2, '#6e1e52'); rect(g, 17, 29, 8, 1, '#a8326e'); }
    // Cheeks
    px(g, 8, 24, '#ff7ac8'); px(g, 34, 24, '#ff7ac8');
  },

  /** Admiral Halloran of Vanta. Nobody has seen the face under the helm. */
  halloran(g, f) {
    // Shoulders + collar
    poly(g, [[1, 41], [6, 31], [36, 31], [41, 41]], '#2e1a52');
    poly(g, [[6, 31], [14, 29], [28, 29], [36, 31], [34, 34], [8, 34]], '#4a2f7e');
    rect(g, 6, 34, 30, 1, C.pink);
    for (const ex of [5, 31]) { rect(g, ex, 32, 6, 2, '#a8326e'); rect(g, ex, 32, 6, 1, C.pinkHi); }
    rect(g, 18, 36, 6, 1, C.amber); rect(g, 19, 38, 4, 1, C.amber);
    // Helm: tall bucket with ridges
    poly(g, [[12, 30], [11, 10], [14, 4], [28, 4], [31, 10], [30, 30]], '#2c2766');
    ellipse(g, 21, 17, 10, 14, (nx, ny, x, y) => (y > 4 && y < 30 ? ramp(R.violet, 0.6 - nx * 0.35 - ny * 0.15, x, y, 0.9) : null));
    for (const rx of [15, 19, 23, 27]) line(g, rx, 6, rx, 14, '#1a1030');
    rect(g, 12, 26, 18, 2, '#1a1030');
    // Visor slit
    const v = f.blink ? '#163a5a' : f.talk ? C.cyanHi : C.cyan;
    rect(g, 13, 18, 16, 2, '#0d0b1e');
    rect(g, 14, 18, 14, 1, v);
    if (!f.blink) { px(g, 15, 19, '#36a8c8'); px(g, 26, 19, '#36a8c8'); }
  },

  /** Quill, Chair of Halcyon Extraction. Gold is a brand. */
  quill(g, f) {
    // Gold armour collar
    poly(g, [[2, 41], [8, 31], [34, 31], [40, 41]], '#6a2a1a');
    for (let i = 0; i < 5; i++) poly(g, [[8 + i * 6, 31], [14 + i * 6, 31], [13 + i * 6, 41], [9 + i * 6, 41]], i % 2 ? '#b0502a' : '#ff8a3a');
    rect(g, 8, 31, 26, 1, '#fff0c0');
    // Neck
    rect(g, 17, 28, 8, 4, '#4a2f7e');
    // Face (violet skin)
    ball(g, 21, 21, 8, 10, R.violet, 0.15);
    // Crest fins
    const gold = R.warm;
    for (const [tx, ty] of [[8, 2], [14, 0], [21, -1], [28, 0], [34, 2]] as const)
      poly(g, [[17, 13], [25, 13], [tx + 2, ty], [tx, ty]], ramp(gold, tx < 21 ? 0.85 : 0.6, tx, ty, 0));
    rect(g, 13, 11, 16, 3, '#ffc46a'); rect(g, 13, 11, 16, 1, '#fff0c0');
    // Eyes: pale glow, half-lidded
    for (const ex of [17, 25]) {
      if (f.blink) { rect(g, ex - 2, 20, 4, 1, '#2e1a52'); continue; }
      rect(g, ex - 2, 19, 4, 1, '#2e1a52');
      rect(g, ex - 2, 20, 4, 1, C.cyanHi);
    }
    // Mouth: a smile that costs extra
    if (f.talk) { rect(g, 18, 26, 6, 2, '#2e1a52'); rect(g, 19, 27, 4, 1, '#a8326e'); }
    else { rect(g, 18, 26, 6, 1, '#2e1a52'); px(g, 24, 25, '#2e1a52'); }
    // Gold cheek line
    px(g, 13, 22, C.amber); px(g, 29, 22, C.amber);
  },
};

// ---------------------------------------------------------------------------
// Civilisation emblems (used in news + the ending chronicle)
// ---------------------------------------------------------------------------

export type Civ = 'concord' | 'mirrow' | 'vanta' | 'halcyon';

export const EMBLEMS: Record<Civ, HTMLCanvasElement> = {
  concord: sprite([
    '...cccc...',
    '..c....c..',
    '.c..ww..c.',
    'c..wCCw..c',
    'c..wCCw..c',
    '.c..ww..c.',
    '..c....c..',
    '...cccc...',
  ], { c: C.cyan, w: C.white, C: '#36a8c8' }),
  mirrow: sprite([
    '....gg....',
    '...gGGg...',
    '.g.gGGg.g.',
    'gGg.gg.gGg',
    '.gGGggGGg.',
    '..gGGGGg..',
    '...gggg...',
    '....ll....',
  ], { g: '#2f8a5e', G: '#a8f0a0', l: '#5ec87a' }),
  vanta: sprite([
    '....pp....',
    '...pPPp...',
    '..pP..Pp..',
    '.pP.cc.Pp.',
    'pP..cc..Pp',
    'pPPPPPPPPp',
    '..........',
    '..pppppp..',
  ], { p: '#a8326e', P: C.pink, c: C.cyanHi }),
  halcyon: sprite([
    '...aaaa...',
    '..aAAAAa..',
    '.aAa..aAa.',
    '.aA.yy.Aa.',
    '.aA.yy.Aa.',
    '.aAa..aAa.',
    '..aAAAAa..',
    '...aaaa...',
  ], { a: '#b0502a', A: C.amber, y: '#fff0c0' }),
};

export const CIV_NAME: Record<Civ, string> = {
  concord: 'The Concord',
  mirrow: 'The Mirrow',
  vanta: 'Vanta',
  halcyon: 'Halcyon Extraction',
};
