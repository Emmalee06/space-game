import { canvas, ctx2d, ellipse, mix, outline, poly, px, rect, type Ctx } from '../engine/paint';
import type { CharId } from '../content/characters';
import type { NpcId } from '../content/npcs';

/**
 * Character and NPC sprites, painted in code.
 *
 * Playable characters are 28×36 with feet at (14, 33), four directions
 * (0 down, 1 left, 2 right, 3 up) and a four-frame walk. Floating parts
 * (Milo's hands, Sol's halo and robots, Nix's masks and shadow) are drawn
 * live so they can drift independently of the walk cycle.
 */

export const CW = 28, CH = 36, FOOT_X = 14, FOOT_Y = 33;
const INK = '#0a0816';

interface Pal {
  skin: [string, string];
  hair: [string, string, string];
  top: [string, string, string]; // dark, mid, light
  low: [string, string];
  boot: [string, string];
  accent: string;
}

const PALS: Record<CharId | 'crew', Pal> = {
  vera: { skin: ['#f0c09a', '#c8906a'], hair: ['#f4eeff', '#c8c0e0', '#8a84a8'], top: ['#8a2028', '#d8423a', '#ff8a6a'], low: ['#7a5040', '#523428'], boot: ['#3a2a2a', '#20161a'], accent: '#ff8a3a' },
  milo: { skin: ['#f0c8a0', '#c8946e'], hair: ['#ffb04a', '#e07a2a', '#a04a1a'], top: ['#4a4030', '#6e6040', '#968460'], low: ['#3a4a6a', '#24304a'], boot: ['#5a3a2a', '#3a2418'], accent: '#ffc46a' },
  sol: { skin: ['#e8b48a', '#b88060'], hair: ['#5a3a3a', '#3a2228', '#24141a'], top: ['#a8326e', '#ff7ac8', '#ffc0e8'], low: ['#3a2a5a', '#241a3a'], boot: ['#4a3060', '#2a1a3a'], accent: '#5ee8f0' },
  nix: { skin: ['#dcd8ec', '#a8a0c0'], hair: ['#1a1628', '#0e0c18', '#2e2848'], top: ['#14121e', '#24203a', '#3a3a6a'], low: ['#14121e', '#0c0a14'], boot: ['#0e0c16', '#06050a'], accent: '#5ec8ff' },
  crew: { skin: ['#c8c4d8', '#9a94b0'], hair: ['#5a6080', '#3a4060', '#262a44'], top: ['#3a4060', '#5a6488', '#7a86aa'], low: ['#2e3450', '#1e2238'], boot: ['#1a1c2a', '#101018'], accent: '#9aa8e0' },
};

/** Alternate palettes for a second copy of a character (5th player). */
const ALT: Partial<Record<CharId, Partial<Pal>>> = {
  vera: { top: ['#203a8a', '#3a62d8', '#8ab0ff'], hair: ['#2a2a3a', '#1a1a28', '#0e0e18'] },
  milo: { hair: ['#c8f0a0', '#80c060', '#406030'], top: ['#40304a', '#604870', '#8a70a0'] },
  sol: { top: ['#1e6a5a', '#3ac8a0', '#a0ffe0'] },
  nix: { top: ['#3a1014', '#5a1a20', '#8a3040'], accent: '#ff5a6a' },
};

const cache = new Map<string, HTMLCanvasElement>();

export type Look = CharId | 'crew';

/** Body sprite for a character, direction and walk frame (0-3). */
export function charSprite(look: Look, dir: number, frame: number, alt = false): HTMLCanvasElement {
  const key = `${look}|${dir}|${frame}|${alt ? 1 : 0}`;
  let c = cache.get(key);
  if (c) return c;
  const base = canvas(CW - 2, CH - 2);
  const g = ctx2d(base);
  const pal: Pal = { ...PALS[look], ...(alt && look !== 'crew' ? ALT[look] : {}) };
  const d = dir === 2 ? 1 : dir;
  g.save();
  g.translate(-1, -1);
  paintBody(g, look, pal, d, frame);
  g.restore();
  let out = outline(base, INK);
  if (dir === 2) {
    const m = canvas(out.width, out.height);
    const mg = ctx2d(m);
    mg.translate(out.width, 0); mg.scale(-1, 1); mg.drawImage(out, 0, 0);
    out = m;
  }
  cache.set(key, (c = out));
  return c;
}

function paintBody(g: Ctx, look: Look, P: Pal, d: number, f: number) {
  const bob = f === 1 || f === 3 ? -1 : 0;
  const cx = 14;
  // ---- legs ---------------------------------------------------------------
  const legTop = 26 + bob;
  if (d === 1) {
    const stride = f === 1 ? 2 : f === 3 ? -2 : 0;
    rect(g, cx - 1 + stride, legTop, 3, 33 - legTop, P.low[1]); // back leg
    rect(g, cx - 2 - stride, legTop, 3, 33 - legTop, P.low[0]);
    rect(g, cx - 2 + stride, 31, 4, 2, P.boot[1]);
    rect(g, cx - 3 - stride, 31, 4, 2, P.boot[0]);
  } else {
    const l = f === 1 ? -1 : 0, r = f === 3 ? -1 : 0;
    rect(g, cx - 4, legTop, 3, 33 - legTop + l, P.low[0]);
    rect(g, cx + 1, legTop, 3, 33 - legTop + r, P.low[0]);
    rect(g, cx - 3, legTop, 1, 33 - legTop + l, P.low[1]);
    rect(g, cx + 3, legTop, 1, 33 - legTop + r, P.low[1]);
    rect(g, cx - 5, 31 + l, 4, 2, P.boot[0]); rect(g, cx - 5, 32 + l, 4, 1, P.boot[1]);
    rect(g, cx + 1, 31 + r, 4, 2, P.boot[0]); rect(g, cx + 1, 32 + r, 4, 1, P.boot[1]);
  }
  // ---- coat / torso ---------------------------------------------------------
  const ty = 17 + bob;
  const longCoat = look === 'nix' || look === 'sol';
  const tw = d === 1 ? 9 : 11;
  const tx = cx - Math.floor(tw / 2);
  const th = longCoat ? 13 : 10;
  rect(g, tx, ty, tw, th, P.top[1]);
  rect(g, tx, ty, tw, 1, P.top[2]);
  rect(g, tx + tw - 2, ty + 1, 2, th - 1, P.top[0]);
  if (longCoat) poly(g, [[tx - 1, ty + th], [tx + tw + 1, ty + th], [tx + tw, ty + 6], [tx, ty + 6]], P.top[1]);
  if (longCoat) rect(g, tx - 1, ty + th - 1, tw + 2, 1, P.top[0]);
  // Sol: patchwork colours on the oversized coat
  if (look === 'sol' && d !== 3) {
    rect(g, tx + 1, ty + 3, 3, 3, '#5ee8f0');
    rect(g, tx + tw - 4, ty + 6, 3, 3, '#ffc46a');
    rect(g, tx + 2, ty + 8, 2, 3, '#b48ae6');
    rect(g, tx + 5, ty + 1, 2, 2, '#a8f0a0');
  } else if (look === 'sol') {
    rect(g, tx + 2, ty + 4, 3, 3, '#b48ae6'); rect(g, tx + 6, ty + 8, 3, 3, '#5ee8f0');
  }
  // Collars, belts, details
  if (d === 0) {
    if (look === 'vera') { rect(g, cx - 1, ty + 1, 2, 6, P.skin[1]); rect(g, tx, ty + 7, tw, 1, '#3a2a2a'); px(g, cx, ty + 7, P.accent); }
    if (look === 'milo') { rect(g, cx - 2, ty + 1, 4, 3, '#e8e0c0'); rect(g, tx, ty + 8, tw, 1, '#3a2a1a'); rect(g, tx + 2, ty + 4, 2, 3, P.accent); }
    if (look === 'nix') { rect(g, cx - 1, ty, 2, th, P.top[0]); rect(g, cx - 2, ty, 4, 2, '#e8e4f8'); }
    if (look === 'crew') { rect(g, tx + 2, ty + 3, 2, 2, P.accent); }
  }
  // ---- arms -----------------------------------------------------------------
  const swing = f === 1 ? 1 : f === 3 ? -1 : 0;
  if (d === 0 || d === 3) {
    rect(g, tx - 2, ty + 1 + swing, 2, 7, P.top[1]); px(g, tx - 2, ty + 8 + swing, P.skin[0]); px(g, tx - 1, ty + 8 + swing, P.skin[1]);
    if (look !== 'vera') { rect(g, tx + tw, ty + 1 - swing, 2, 7, P.top[0]); px(g, tx + tw, ty + 8 - swing, P.skin[1]); px(g, tx + tw + 1, ty + 8 - swing, P.skin[1]); }
  } else {
    rect(g, cx - 1 + swing, ty + 1, 3, 7, P.top[0]); rect(g, cx - 1 + swing, ty + 8, 3, 1, P.skin[1]);
  }
  // Vera's oversized mechanical weapon, on her right arm
  if (look === 'vera') veraWeapon(g, d, tx, tw, ty, swing);
  // ---- head -----------------------------------------------------------------
  const hy = 5 + bob;
  const hx = cx - 6;
  // Head shape (skin)
  rect(g, hx + 1, hy + 2, 10, 10, P.skin[0]);
  rect(g, hx + 2, hy + 1, 8, 1, P.skin[0]);
  rect(g, hx + 2, hy + 12, 8, 1, P.skin[1]);
  rect(g, hx + 9, hy + 4, 2, 8, P.skin[1]);
  paintHair(g, look, P, d, hx, hy);
  // Face
  if (d === 0) {
    if (look === 'milo') {
      // Oversized goggles
      rect(g, hx, hy + 6, 12, 4, P.accent);
      rect(g, hx + 1, hy + 7, 4, 2, '#5ef0c0'); rect(g, hx + 7, hy + 7, 4, 2, '#5ef0c0');
      px(g, hx + 1, hy + 7, '#e0fff4'); px(g, hx + 7, hy + 7, '#e0fff4');
      rect(g, hx + 5, hy + 7, 2, 1, '#8a6a30');
    } else if (look === 'nix') {
      rect(g, hx + 3, hy + 8, 2, 2, INK);
      rect(g, hx + 7, hy + 7, 3, 3, '#24304a'); px(g, hx + 8, hy + 8, P.accent); px(g, hx + 9, hy + 7, '#c8f0ff');
    } else {
      rect(g, hx + 3, hy + 8, 2, 2, INK); rect(g, hx + 7, hy + 8, 2, 2, INK);
      px(g, hx + 3, hy + 8, '#ffffff'); px(g, hx + 7, hy + 8, '#ffffff');
      if (look === 'sol') { px(g, hx + 2, hy + 10, '#ff9ab8'); px(g, hx + 9, hy + 10, '#ff9ab8'); }
    }
    px(g, hx + 5, hy + 11, P.skin[1]); px(g, hx + 6, hy + 11, P.skin[1]);
  } else if (d === 1) {
    if (look === 'milo') { rect(g, hx, hy + 6, 6, 4, P.accent); rect(g, hx + 1, hy + 7, 3, 2, '#5ef0c0'); px(g, hx + 1, hy + 7, '#e0fff4'); rect(g, hx + 6, hy + 7, 5, 1, '#8a6a30'); }
    else if (look === 'nix') { rect(g, hx + 1, hy + 7, 3, 3, '#24304a'); px(g, hx + 2, hy + 8, P.accent); }
    else { rect(g, hx + 2, hy + 8, 2, 2, INK); px(g, hx + 2, hy + 8, '#ffffff'); }
  }
}

function paintHair(g: Ctx, look: Look, P: Pal, d: number, hx: number, hy: number) {
  const [h0, h1, h2] = P.hair;
  switch (look) {
    case 'vera': // short white hair, choppy fringe
      rect(g, hx, hy, 12, 5, h0); rect(g, hx, hy + 5, 2, 5, h1); rect(g, hx + 10, hy + 4, 2, 6, h2);
      if (d === 0) { px(g, hx + 3, hy + 5, h0); px(g, hx + 4, hy + 6, h0); px(g, hx + 7, hy + 5, h0); px(g, hx + 8, hy + 6, h1); }
      if (d === 1) { rect(g, hx + 6, hy + 4, 6, 6, h1); rect(g, hx + 8, hy + 10, 3, 2, h2); }
      if (d === 3) rect(g, hx, hy, 12, 12, h1), rect(g, hx + 1, hy, 10, 3, h0);
      px(g, hx + 2, hy - 1, h0); px(g, hx + 6, hy - 1, h0); px(g, hx + 9, hy - 1, h1);
      break;
    case 'milo': // messy orange hair spikes
      rect(g, hx, hy, 12, 5, h1); rect(g, hx + 1, hy, 9, 2, h0);
      for (const [x, y] of [[0, -2], [3, -3], [6, -2], [9, -3], [11, -1], [-1, 1]] as const) { px(g, hx + x, hy + y, h0); px(g, hx + x, hy + y + 1, h1); }
      if (d === 1) rect(g, hx + 6, hy + 3, 6, 6, h1);
      if (d === 3) rect(g, hx, hy, 12, 11, h1), rect(g, hx + 2, hy + 1, 7, 3, h0);
      if (d !== 3) { rect(g, hx - 1, hy + 4, 2, 4, h2); rect(g, hx + 11, hy + 4, 2, 4, h2); }
      break;
    case 'sol': // soft bob
      rect(g, hx, hy, 12, 5, h1); rect(g, hx + 2, hy, 7, 1, h0);
      rect(g, hx - 1, hy + 3, 2, 9, h1); rect(g, hx + 11, hy + 3, 2, 9, h2);
      if (d === 1) rect(g, hx + 5, hy + 3, 7, 9, h1);
      if (d === 3) rect(g, hx - 1, hy, 14, 13, h1), rect(g, hx + 2, hy + 1, 6, 2, h0);
      break;
    case 'nix': // long dark hair over one side
      rect(g, hx - 1, hy, 13, 5, h0); rect(g, hx - 1, hy + 4, 3, 10, h0); rect(g, hx + 10, hy + 4, 2, 9, h1);
      rect(g, hx + 1, hy + 1, 5, 1, h2);
      if (d === 1) rect(g, hx + 4, hy + 3, 8, 11, h0);
      if (d === 3) rect(g, hx - 1, hy, 14, 14, h0);
      break;
    case 'crew': // cap
      rect(g, hx, hy + 1, 12, 4, h1); rect(g, hx - 1, hy + 4, 14, 1, h2); rect(g, hx + 2, hy + 1, 4, 1, h0);
      if (d === 3) rect(g, hx, hy + 1, 12, 10, h1);
      break;
  }
}

function veraWeapon(g: Ctx, d: number, tx: number, tw: number, ty: number, swing: number) {
  const steel = ['#3a4058', '#6a7490', '#a8b4cc', '#e0e8f4'];
  const orange = '#ff8a3a', blade = '#8adcff';
  if (d === 0) {
    // Gauntlet on her right (screen left), blade down to the floor.
    const x = tx - 5, y = ty + swing;
    rect(g, x, y, 6, 8, steel[1]); rect(g, x, y, 6, 1, steel[3]); rect(g, x + 4, y + 1, 2, 7, steel[0]);
    rect(g, x + 1, y + 2, 2, 2, orange); px(g, x + 1, y + 2, '#ffd0a0');
    poly(g, [[x + 1, y + 8], [x + 5, y + 8], [x + 4, y + 18], [x + 2, y + 20]], steel[2]);
    rect(g, x + 1, y + 9, 1, 9, blade); rect(g, x + 4, y + 9, 1, 7, steel[0]);
  } else if (d === 3) {
    const x = tx + tw, y = ty - swing;
    rect(g, x, y, 6, 8, steel[1]); rect(g, x, y, 6, 1, steel[3]); rect(g, x, y + 1, 2, 7, steel[0]);
    poly(g, [[x + 1, y + 8], [x + 5, y + 8], [x + 4, y + 18], [x + 2, y + 20]], steel[2]);
    rect(g, x + 4, y + 9, 1, 8, blade);
  } else {
    // Side: blade held forward-down
    const x = 9 + swing, y = ty + 2;
    rect(g, x, y, 7, 6, steel[1]); rect(g, x, y, 7, 1, steel[3]); rect(g, x, y + 5, 7, 1, steel[0]);
    rect(g, x + 2, y + 2, 2, 2, orange);
    poly(g, [[x - 1, y + 3], [x - 9, y + 10], [x - 9, y + 12], [x, y + 6]], steel[2]);
    for (let i = 0; i < 8; i++) px(g, x - 2 - i, y + 5 + Math.round(i * 0.8), blade);
  }
}

// ---------------------------------------------------------------------------
// Live accessories
// ---------------------------------------------------------------------------

/** Parts drawn behind the body sprite (sx, sy = sprite top-left on screen). */
export function drawBehind(g: Ctx, look: Look, dir: number, sx: number, sy: number, t: number, seed: number, alt = false) {
  if (look === 'milo' && dir !== 3) miloHands(g, sx, sy, t, dir, alt);
  if (look === 'sol') solHalo(g, sx, sy, t, 'back');
  if (look === 'sol') solBots(g, sx, sy, t, seed, 'back');
  if (look === 'nix') nixMasks(g, sx, sy, t, seed, 'back');
}

/** Parts drawn in front of the body sprite. */
export function drawFront(g: Ctx, look: Look, dir: number, sx: number, sy: number, t: number, seed: number, alt = false) {
  if (look === 'milo' && dir === 3) miloHands(g, sx, sy, t, dir, alt);
  if (look === 'sol') solHalo(g, sx, sy, t, 'front');
  if (look === 'sol') solBots(g, sx, sy, t, seed, 'front');
  if (look === 'nix') nixMasks(g, sx, sy, t, seed, 'front');
}

/** Ground shadow. Nix's shadow sometimes moves on its own. */
export function drawShadow(g: Ctx, look: Look, x: number, y: number, t: number, seed: number) {
  let ox = 0, oy = 0;
  if (look === 'nix') {
    const k = Math.sin(t * 0.7 + seed) * Math.sin(t * 0.31 + seed * 2);
    if (k > 0.55) { ox = Math.round((k - 0.55) * 22); oy = Math.round((k - 0.55) * 6); }
  }
  ellipse(g, x + ox, y + oy, look === 'nix' ? 8 : 7, 2.5, look === 'nix' ? '#05040c' : '#0a0a1a');
  if (look === 'nix' && ox > 2) { // the shadow stretches a hand
    rect(g, x + ox + 6, y + oy - 1, 4, 1, '#05040c'); px(g, x + ox + 10, y + oy - 2, '#05040c');
  }
}

function miloHands(g: Ctx, sx: number, sy: number, t: number, dir: number, alt: boolean) {
  const gold = alt ? ['#406030', '#80c060', '#c8f0a0'] : ['#8a6a20', '#c8a040', '#f0d880'];
  const hand = (x: number, y: number, flip: boolean) => {
    x = Math.round(x); y = Math.round(y);
    // A big three-finger mitt
    rect(g, x - 1, y - 1, 9, 8, INK);
    rect(g, x, y, 7, 6, gold[1]); rect(g, x, y, 7, 1, gold[2]); rect(g, x, y + 5, 7, 1, gold[0]);
    for (let i = 0; i < 3; i++) { rect(g, x + i * 2 + (flip ? 1 : 0), y - 3, 2, 3, gold[1]); px(g, x + i * 2 + (flip ? 1 : 0), y - 3, gold[2]); px(g, x + i * 2 + (flip ? 1 : 0) - 1, y - 3, INK); }
    rect(g, flip ? x + 7 : x - 2, y + 2, 2, 2, gold[1]);
    px(g, x + 3, y + 3, '#5ef0c0');
  };
  const b1 = Math.sin(t * 2.1) * 2, b2 = Math.sin(t * 2.1 + 1.7) * 2;
  if (dir === 1) { hand(sx + 18, sy + 10 + b1, false); hand(sx + 21, sy + 15 + b2, true); }
  else if (dir === 2) { hand(sx + 3, sy + 10 + b1, true); hand(sx, sy + 15 + b2, false); }
  else { hand(sx - 5, sy + 8 + b1, false); hand(sx + 26, sy + 8 + b2, true); }
}

function solHalo(g: Ctx, sx: number, sy: number, t: number, layer: 'back' | 'front') {
  const cx = sx + 14, cy = sy + 3 + Math.sin(t * 1.6) * 1;
  for (let a = 0; a < Math.PI * 2; a += 0.12) {
    const front = Math.sin(a) > 0;
    if ((layer === 'front') !== front) continue;
    const x = cx + Math.cos(a) * 7, y = cy + Math.sin(a) * 2;
    const lit = Math.cos(a - t * 2) > 0.6;
    px(g, x, y, lit ? '#f8ffd0' : (Math.floor(a * 3) % 2 ? '#ffc46a' : '#5ee8f0'));
  }
}

const BOT_FACES = [
  ['.#.#.', '.....', '#...#', '.###.'], // happy
  ['.#.#.', '.....', '.###.', '#...#'], // sad
  ['.#.#.', '.....', '..#..', '..#..'], // surprised
];

function solBots(g: Ctx, sx: number, sy: number, t: number, seed: number, layer: 'back' | 'front') {
  const cols = ['#ff7ac8', '#5ee8f0', '#ffc46a'];
  for (let i = 0; i < 3; i++) {
    const a = t * 0.9 + i * (Math.PI * 2 / 3) + seed;
    const front = Math.sin(a) > 0;
    if ((layer === 'front') !== front) continue;
    const x = Math.round(sx + 14 + Math.cos(a) * 15 - 3), y = Math.round(sy + 12 + Math.sin(a) * 5 + Math.sin(t * 3 + i) * 1.5);
    rect(g, x - 1, y - 1, 8, 8, INK);
    rect(g, x, y, 6, 6, cols[i]); rect(g, x, y, 6, 1, '#ffffff');
    BOT_FACES[i].forEach((row, ry) => [...row].forEach((ch, rx) => { if (ch === '#') px(g, x + rx, y + 1 + ry, INK); }));
    px(g, x + 3, y - 2, '#c8c0e0'); px(g, x + 3, y - 3, cols[i]);
  }
}

const MASKS = [
  ['.###.', '#####', '#.#.#', '#####', '#...#', '.###.'], // smile
  ['.###.', '#####', '#.#.#', '#####', '#.#.#', '.###.'], // grimace
  ['.###.', '#####', '##.##', '#####', '##.##', '.###.'], // blank
];
const MASK_FACE = [
  ['.....', '.....', '.o.o.', '.....', '.ooo.', '.....'],
  ['.....', '.....', '.o.o.', '.....', '.ooo.', '.....'],
  ['.....', '.....', '..o..', '.....', '.....', '.....'],
];

function nixMasks(g: Ctx, sx: number, sy: number, t: number, seed: number, layer: 'back' | 'front') {
  for (let i = 0; i < 3; i++) {
    const a = t * 0.55 + i * (Math.PI * 2 / 3) + seed;
    const front = Math.sin(a) > 0.2;
    if ((layer === 'front') !== front) continue;
    const x = Math.round(sx + 14 + Math.cos(a) * 14 - 3), y = Math.round(sy + 6 + Math.sin(a) * 4 + Math.sin(t * 1.7 + i * 2) * 2);
    // Expressions swap every few seconds
    const e = (((i + Math.floor(t / 2.7)) % 3) + 3) % 3;
    const shape = MASKS[e], face = MASK_FACE[e];
    shape.forEach((row, ry) => [...row].forEach((ch, rx) => { if (ch === '#') px(g, x + rx, y + ry, ry < 2 ? '#f4f0ff' : '#c8c0e0'); }));
    face.forEach((row, ry) => [...row].forEach((ch, rx) => { if (ch === 'o') px(g, x + rx, y + ry, e === 1 ? '#5ec8ff' : '#1a1628'); }));
  }
}

// ---------------------------------------------------------------------------
// NPCs: one static sprite each (outlined), bobbed and lit at draw time.
// ---------------------------------------------------------------------------

const npcCache = new Map<string, HTMLCanvasElement>();

/** NPC sprite. Feet are at the bottom-centre of the canvas. */
export function npcSprite(id: NpcId, frame = 0): HTMLCanvasElement {
  const key = `${id}|${frame}`;
  let c = npcCache.get(key);
  if (c) return c;
  const [w, h] = NPC_SIZE[id];
  const base = canvas(w, h);
  const g = ctx2d(base);
  NPC_PAINT[id](g, w, h, frame);
  c = outline(base, INK);
  npcCache.set(key, c);
  return c;
}

const NPC_SIZE: Record<NpcId, [number, number]> = {
  mochi: [18, 22], miso: [22, 26], fin: [18, 24], grub: [22, 34], moth: [30, 30], grandma: [20, 22], spoon: [18, 22], egg: [14, 18],
  sock: [16, 30], bread: [20, 18], bub: [18, 20], bell: [18, 28], pot: [14, 22], pebble: [14, 12], box: [16, 22], tub: [26, 18], bean: [22, 22],
  tank: [26, 22], dust: [18, 12], mop: [12, 28], e404: [16, 24], whale: [26, 20],
};

const legs = (g: Ctx, x: number, y: number, h: number, c: string, gap = 3, f = 0) => {
  rect(g, x, y + (f ? -1 : 0), 2, h, c); rect(g, x + gap, y, 2, h + (f ? -1 : 0), c);
};

const NPC_PAINT: Record<NpcId, (g: Ctx, w: number, h: number, f: number) => void> = {
  mochi(g, w, h) {
    ellipse(g, w / 2, h - 7, 7, 6, (nx, ny) => (ny < -0.4 && nx < 0 ? '#ffffff' : ny > 0.5 ? '#d8cce8' : '#f4eef8'));
    px(g, 6, h - 8, '#1a1628'); px(g, 11, h - 8, '#1a1628'); px(g, 5, h - 6, '#ffb0d0'); px(g, 12, h - 6, '#ffb0d0');
    rect(g, 8, h - 15, 2, 4, '#8a90a8');
    ellipse(g, w / 2, h - 17, 6, 3, (nx, ny) => (ny < 0 ? '#c8d0e8' : '#7a84a8'));
    rect(g, 8, h - 21, 1, 4, '#9aa8c0'); px(g, 8, h - 22, '#5ee8f0');
  },
  miso(g, w, h) {
    // leaf umbrella
    ellipse(g, 11, 6, 10, 5, (nx, ny) => (ny < -0.2 ? '#7ac860' : Math.abs(nx) < 0.08 ? '#3a7a30' : '#4aa040'));
    rect(g, 11, 8, 1, 8, '#5a4a2a');
    ellipse(g, 10, h - 6, 7, 5.5, (nx, ny) => (ny < -0.3 ? '#8ae07a' : ny > 0.4 ? '#3a8a4a' : '#5ec06a'));
    px(g, 6, h - 10, '#ffffff'); px(g, 13, h - 10, '#ffffff'); px(g, 6, h - 9, '#1a1628'); px(g, 13, h - 9, '#1a1628');
    rect(g, 8, h - 6, 4, 1, '#2a6a3a');
    rect(g, 17, h - 9, 3, 4, '#ffc46a'); px(g, 18, h - 8, '#fff0c0'); rect(g, 18, h - 11, 1, 2, '#5a4a2a');
  },
  fin(g, w, h, f) {
    legs(g, 5, h - 6, 6, '#7a84a0', 6, f);
    ellipse(g, w / 2, h - 13, 8, 8, (nx, ny) => (nx < -0.4 && ny < -0.3 ? '#e8f8ff' : ny > 0.3 ? '#4a8ac8' : '#a8d8f0'));
    ellipse(g, w / 2 + 1, h - 12, 3.5, 2.5, '#ff8a3a'); px(g, w / 2 + 3, h - 13, '#1a1628');
    px(g, w / 2 - 3, h - 12, '#ffb070'); px(g, w / 2 - 4, h - 13, '#ff8a3a'); px(g, w / 2 - 4, h - 11, '#ff8a3a');
    rect(g, 3, h - 22, 12, 1, '#c8e8f8');
  },
  grub(g, w, h, f) {
    legs(g, 5, h - 9, 9, '#4a5a4a', 8, f);
    rect(g, 3, h - 26, 16, 18, '#6a7a64'); rect(g, 3, h - 26, 16, 2, '#98a490'); rect(g, 16, h - 24, 3, 16, '#464e46');
    rect(g, 0, h - 24, 3, 10, '#5e685c'); rect(g, 19, h - 24, 3, 10, '#5e685c');
    rect(g, 6, h - 32, 10, 7, '#464e46'); rect(g, 7, h - 31, 8, 5, '#2a3a4a');
    ellipse(g, 11, h - 28, 2, 1.5, '#ff9ab8'); px(g, 12, h - 29, '#1a1628');
    rect(g, 7, h - 20, 2, 2, '#ff4a5a'); rect(g, 10, h - 20, 5, 1, '#c8c4a0');
  },
  moth(g, w, h) {
    ellipse(g, 7, 12, 7, 9, (nx, ny) => (ny < 0 ? '#c8b8e8' : '#9a8ac0'));
    ellipse(g, 23, 12, 7, 9, (nx, ny) => (ny < 0 ? '#c8b8e8' : '#9a8ac0'));
    ellipse(g, 7, 10, 2.5, 2.5, '#5a4a7a'); ellipse(g, 23, 10, 2.5, 2.5, '#5a4a7a');
    poly(g, [[9, h], [21, h], [18, 10], [12, 10]], '#2a1e40');
    rect(g, 13, 11, 4, 18, '#3a2a58');
    ellipse(g, 15, 8, 4, 4, '#f4ecd8'); px(g, 13, 8, '#1a1628'); px(g, 17, 8, '#1a1628');
    px(g, 12, 3, '#d8c8a0'); px(g, 11, 2, '#d8c8a0'); px(g, 18, 3, '#d8c8a0'); px(g, 19, 2, '#d8c8a0');
    rect(g, 22, h - 9, 3, 4, '#ffc46a'); px(g, 23, h - 8, '#fff0c0');
  },
  grandma(g, w, h, f) {
    rect(g, 7, 2, 12, 16, '#8a5a3a'); rect(g, 7, 2, 12, 2, '#b07a50'); rect(g, 9, 6, 8, 3, '#6a4228'); rect(g, 17, 4, 2, 13, '#5a3a24');
    legs(g, 6, h - 4, 4, '#4a3a5a', 3, f);
    rect(g, 4, h - 11, 8, 7, '#7a5aa0');
    ellipse(g, 8, h - 14, 4, 3.5, '#b8e0c0'); rect(g, 6, h - 19, 4, 2, '#f4f0ff');
    px(g, 6, h - 14, '#1a1628'); px(g, 9, h - 14, '#1a1628');
  },
  spoon(g, w, h, f) {
    legs(g, 5, h - 5, 5, '#5a6680', 5, f);
    rect(g, 4, h - 14, 10, 9, '#a8b4cc'); rect(g, 4, h - 14, 10, 1, '#e0e8f4'); rect(g, 12, h - 13, 2, 8, '#6a7490');
    rect(g, 5, h - 20, 8, 6, '#c8d0e0'); rect(g, 6, h - 18, 2, 2, '#5ee8f0'); rect(g, 10, h - 18, 2, 2, '#5ee8f0');
    rect(g, 14, h - 15, 1, 6, '#c8d0e0'); ellipse(g, 15.5, h - 17, 2, 3, '#e8eef8');
    rect(g, 2, h - 12, 2, 4, '#a8b4cc');
  },
  egg(g, w, h) {
    ellipse(g, w / 2, h - 7, 5.5, 7, (nx, ny) => (nx < -0.3 && ny < 0 ? '#ffffff' : nx > 0.4 ? '#d8d0c0' : '#f4eee0'));
    ellipse(g, w / 2, h - 12, 6, 3, (nx, ny) => (ny < 0 ? '#ffd040' : '#d8a020')); rect(g, 1, h - 11, 12, 1, '#c89020');
    px(g, 5, h - 7, '#1a1628'); px(g, 8, h - 7, '#1a1628');
  },
  sock(g, w, h, f) {
    legs(g, 4, h - 8, 8, '#5a6680', 5, f);
    rect(g, 3, h - 16, 10, 8, '#7a84a0'); rect(g, 3, h - 16, 10, 1, '#a8b4cc');
    for (let y = 0; y < 13; y++) rect(g, 5, h - 29 + y, 6, 1, y % 4 < 2 ? '#e8e0f0' : '#d8423a');
    rect(g, 4, h - 29, 8, 3, '#e8e0f0');
    rect(g, 6, h - 25, 2, 2, '#1a1628'); px(g, 6, h - 25, '#ffffff');
    rect(g, 1, h - 15, 2, 6, '#7a84a0'); rect(g, 13, h - 15, 2, 6, '#7a84a0');
  },
  bread(g, w, h, f) {
    legs(g, 6, h - 3, 3, '#5a3a24', 5, f);
    ellipse(g, 9, h - 9, 8, 6, (nx, ny) => (ny < -0.3 ? '#e8a858' : ny > 0.5 ? '#a8682a' : '#d08840'));
    for (let i = 0; i < 3; i++) rect(g, 4 + i * 4, h - 13, 2, 1, '#f8d090');
    px(g, 6, h - 9, '#1a1628'); px(g, 11, h - 9, '#1a1628');
    rect(g, 15, h - 8, 5, 4, '#5a3a24'); rect(g, 16, h - 9, 3, 1, '#3a2418'); px(g, 17, h - 6, '#ffc46a');
  },
  bub(g, w, h) {
    ellipse(g, w / 2, h - 10, 8, 9, (nx, ny) => { const d = nx * nx + ny * ny; return d > 0.72 ? '#8ad8f0' : nx < -0.3 && ny < -0.3 ? '#e8fcff' : null; });
    ellipse(g, w / 2 + 1, h - 8, 4, 4, (nx, ny) => { const d = nx * nx + ny * ny; return d > 0.5 ? '#c8a8f0' : nx < -0.2 && ny < -0.2 ? '#ffffff' : null; });
    px(g, w / 2, h - 9, '#1a1628'); px(g, w / 2 + 2, h - 9, '#1a1628');
  },
  bell(g, w, h) {
    poly(g, [[3, h], [15, h], [13, h - 12], [5, h - 12]], '#2a2440');
    ellipse(g, 9, h - 19, 7, 8, (nx, ny) => (nx < -0.3 && ny < 0 ? '#fff0a0' : nx > 0.4 ? '#a07020' : '#e0b040'));
    rect(g, 2, h - 13, 14, 2, '#c89030'); ellipse(g, 9, h - 11, 1.5, 1.5, '#8a6020');
  },
  pot(g, w, h, f) {
    legs(g, 4, h - 3, 3, '#8a4a2a', 4, f);
    poly(g, [[2, h - 12], [12, h - 12], [11, h - 3], [3, h - 3]], '#c86a3a'); rect(g, 1, h - 13, 12, 2, '#e08a50');
    rect(g, 6, h - 21, 1, 9, '#3a8a40'); ellipse(g, 9, h - 17, 3, 1.5, '#5ec06a'); ellipse(g, 6.5, h - 21, 2.5, 2.5, '#ff9ab8'); px(g, 6, h - 21, '#ffe0f0');
    px(g, 5, h - 8, '#1a1628'); px(g, 9, h - 8, '#1a1628');
  },
  pebble(g, w, h) {
    ellipse(g, 7, h - 6, 6, 5, (nx, ny) => (nx < -0.3 && ny < 0 ? '#b8b4c4' : ny > 0.4 ? '#6a6478' : '#908a9e'));
    px(g, 5, h - 7, '#1a1628'); px(g, 9, h - 7, '#1a1628'); px(g, 3, h - 5, '#6a6478');
    rect(g, 4, h - 1, 2, 1, '#e8c8a0'); rect(g, 8, h - 1, 2, 1, '#e8c8a0');
  },
  box(g, w, h, f) {
    legs(g, 4, h - 7, 7, '#e0b090', 5, f);
    rect(g, 3, h - 2, 4, 2, '#2a2a3a'); rect(g, 9, h - 2, 4, 2, '#2a2a3a');
    rect(g, 1, h - 21, 14, 14, '#c8965a'); rect(g, 1, h - 21, 14, 2, '#e0b070'); rect(g, 13, h - 19, 2, 12, '#9a6a3a');
    rect(g, 7, h - 21, 2, 3, '#a87a44');
    px(g, 5, h - 15, '#2a1a10'); px(g, 10, h - 15, '#2a1a10');
    rect(g, 5, h - 11, 6, 1, '#2a1a10'); px(g, 4, h - 12, '#2a1a10'); px(g, 11, h - 12, '#2a1a10');
  },
  tub(g, w, h) {
    ellipse(g, 6, h - 2, 2, 2, '#3a3a4a'); ellipse(g, 20, h - 2, 2, 2, '#3a3a4a');
    rect(g, 1, h - 11, 24, 8, '#e8eef8'); rect(g, 1, h - 11, 24, 2, '#ffffff'); rect(g, 1, h - 5, 24, 2, '#a8b4cc');
    ellipse(g, 13, h - 12, 6, 3.5, '#e8503a'); px(g, 11, h - 14, '#ffffff'); px(g, 15, h - 14, '#ffffff'); px(g, 11, h - 13, '#1a1628'); px(g, 15, h - 13, '#1a1628');
    rect(g, 5, h - 15, 3, 2, '#e8503a'); rect(g, 19, h - 15, 3, 2, '#e8503a'); px(g, 5, h - 16, '#e8503a'); px(g, 21, h - 16, '#e8503a');
    rect(g, 22, h - 16, 1, 5, '#a8b4cc');
  },
  bean(g, w, h, f) {
    legs(g, 6, h - 3, 3, '#3a7a40', 3, f);
    ellipse(g, 7, h - 8, 4, 5.5, (nx, ny) => (nx < -0.3 && ny < 0 ? '#a8f0a0' : '#5ec06a'));
    px(g, 6, h - 9, '#1a1628'); px(g, 8, h - 9, '#1a1628');
    // the enormous sword
    poly(g, [[11, h - 6], [21, h - 20], [22, h - 19], [12, h - 5]], '#c8d0e0');
    rect(g, 9, h - 7, 4, 2, '#ffc46a'); rect(g, 10, h - 5, 2, 3, '#8a5a3a');
    for (let i = 0; i < 9; i++) px(g, 13 + i, h - 8 - Math.round(i * 1.4), '#ffffff');
  },
  tank(g, w, h) {
    rect(g, 1, h - 6, 24, 6, '#3a4030'); for (let i = 0; i < 6; i++) ellipse(g, 3.5 + i * 4, h - 3, 1.5, 1.5, '#1a1c14');
    rect(g, 3, h - 13, 20, 7, '#6a7a4a'); rect(g, 3, h - 13, 20, 1, '#98a870');
    rect(g, 15, h - 12, 11, 2, '#4a5a3a');
    ellipse(g, 10, h - 16, 4, 3.5, '#ffd040'); px(g, 11, h - 17, '#1a1628'); rect(g, 13, h - 16, 3, 1, '#ff8a3a');
    rect(g, 18, h - 11, 2, 2, '#ff4a5a');
  },
  dust(g, w, h) {
    ellipse(g, w / 2, h - 3, 8, 4, (nx, ny, x, y) => ((x * 7 + y * 3) % 5 === 0 ? '#8a8494' : ny < -0.2 ? '#7a7484' : '#5a5464'));
    ellipse(g, 6, h - 6, 2.5, 2, '#c8f0ff'); ellipse(g, 12, h - 6, 2.5, 2, '#c8f0ff'); rect(g, 8, h - 6, 2, 1, '#2a2a3a');
    px(g, 6, h - 6, '#1a1628'); px(g, 12, h - 6, '#1a1628');
  },
  mop(g, w, h, f) {
    rect(g, 2, h - 2, 3, 2, '#e0e0f0'); rect(g, 7, h - 2 + (f ? -1 : 0), 3, 2, '#e0e0f0');
    for (let i = 0; i < 9; i++) rect(g, 1 + i, h - 10, 1, 8, i % 2 ? '#c8c4d0' : '#a8a4b4');
    rect(g, 5, 1, 2, h - 10, '#8a5a3a');
    rect(g, 6, h - 16, 4, 3, '#ffc46a'); px(g, 7, h - 15, '#2a2a3a');
  },
  e404(g, w, h, f) {
    legs(g, 4, h - 5, 5, '#4a5068', 5, f);
    rect(g, 2, h - 14, 12, 9, '#6a7490'); rect(g, 2, h - 14, 12, 1, '#a8b4cc');
    rect(g, 1, h - 23, 14, 9, '#3a4058'); rect(g, 2, h - 22, 12, 7, '#0a1a14');
    for (const [x, y] of [[3, 2], [4, 2], [3, 3], [3, 4], [4, 4], [6, 2], [7, 2], [6, 3], [7, 3], [6, 4], [7, 4], [9, 2], [10, 2], [9, 3], [9, 4], [10, 4]] as const) px(g, 1 + x, h - 23 + y + 1, '#5ef08a');
    px(g, 15, h - 25, '#ffc46a'); rect(g, 7, h - 26, 1, 3, '#a8b4cc');
  },
  whale(g, w, h) {
    ellipse(g, 12, h - 7, 11, 6, (nx, ny) => (ny > 0.35 ? '#c8d8f0' : ny < -0.4 ? '#7aa8e0' : '#4a7ac0'));
    poly(g, [[22, h - 8], [26, h - 12], [26, h - 4]], '#4a7ac0');
    px(g, 5, h - 8, '#1a1628'); rect(g, 3, h - 5, 5, 1, '#2a4a80');
    rect(g, 9, h - 18, 7, 6, '#d8423a'); rect(g, 9, h - 18, 7, 1, '#ff8a6a'); rect(g, 11, h - 16, 3, 1, '#2a1018'); rect(g, 16, h - 18, 1, 4, '#5a6680');
  },
};

/** A portrait-sized copy of a sprite with a soft backdrop, for dialogue boxes. */
export function portraitOf(src: HTMLCanvasElement, accent: string, size = 40): HTMLCanvasElement {
  const c = canvas(size, size);
  const g = ctx2d(c);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const d = Math.hypot(x - size / 2, y - size * 0.55) / size;
    g.fillStyle = d < 0.42 ? mix(accent, '#0e1230', 0.78 + d * 0.4) : '#0b0e24';
    g.fillRect(x, y, 1, 1);
  }
  const s = Math.min(1, (size - 4) / Math.max(src.width, src.height));
  const w = Math.round(src.width * s), h = Math.round(src.height * s);
  g.drawImage(src, Math.round((size - w) / 2), size - h - 2, w, h);
  return c;
}
