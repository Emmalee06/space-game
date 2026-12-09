import { ellipse, line, mix, px, ramp, rect, sprite, type Ctx } from '../engine/paint';
import type { CharId } from '../game/types';
import type { Face } from './characters';
import { C, R } from './palette';
import { SKIN_BROWN, SKIN_LIGHT, SKIN_PALE, SKIN_TAN, ball, shadedPoly } from './portraitKit';

/**
 * The new cast: the five delegates and the crew of the Elysium.
 * Same rules as the original portraits: 62x62 figure, light from the upper
 * left, a rim light in the character's accent colour added by portrait().
 */

export const CAST_ACCENT = {
  juno: C.amber, mimi: C.cyan, nix: '#a8f0a0', vera: '#b896d8', luna: C.pink,
  ely: C.cyan, kettle: C.amber, zib: '#c8fcff', fluffy: '#ffb8e2', motherboard: '#5ec87a', librarian: '#c86a40',
  planet: '#9a94a0', planetglad: '#7ac8e8', barber: '#ff8a3a', goose: C.red, pip: '#e0ccf2', vess: '#b896d8',
};

type P = (g: Ctx, f: Face) => void;

// ---- shared bits --------------------------------------------------------------

function eye(g: Ctx, x: number, y: number, f: Face, iris: string, opts: { lash?: boolean; big?: boolean; glow?: boolean } = {}) {
  if (f.blink) { line(g, x - 3, y + 1, x + 3, y + 1, '#2a1018'); if (opts.lash) { px(g, x - 4, y, '#2a1018'); px(g, x + 4, y, '#2a1018'); } return; }
  const r = opts.big ? 3.6 : 3;
  ellipse(g, x, y, r + 0.6, r, '#f4eeff');
  ellipse(g, x + 0.5, y + 0.3, r - 1, r - 0.6, (_nx, ny, px_, py_) => ramp([mix(iris, '#05080f', 0.6), iris, mix(iris, '#ffffff', 0.4)], 0.6 - ny * 0.5, px_, py_));
  px(g, x + 1, y, '#05080f'); px(g, x + 1, y + 1, '#05080f');
  px(g, x - 1, y - 1, '#ffffff');
  line(g, x - r, y - r + 0.5, x + r, y - r + 0.5, '#2a1018');
  if (opts.lash) { px(g, x + r + 1, y - r, '#2a1018'); px(g, x + r + 2, y - r - 1, '#2a1018'); px(g, x - r - 1, y - r, '#2a1018'); }
  if (opts.glow) { px(g, x - 2, y - 2, C.white); }
}

function mouth(g: Ctx, x: number, y: number, f: Face, kind: 'smile' | 'grin' | 'flat' | 'smirk', lip = '#a8326e') {
  if (f.talk) { ellipse(g, x, y + 1, 3, 2, '#3a1020'); rect(g, x - 2, y + 2, 4, 1, lip); return; }
  if (kind === 'smile') { line(g, x - 3, y, x - 1, y + 1, '#5a2028'); line(g, x - 1, y + 1, x + 1, y + 1, '#5a2028'); line(g, x + 1, y + 1, x + 3, y, '#5a2028'); px(g, x, y + 2, lip); }
  else if (kind === 'grin') { rect(g, x - 3, y, 7, 2, '#3a1020'); rect(g, x - 2, y, 5, 1, '#f4eeff'); px(g, x + 3, y - 1, '#5a2028'); }
  else if (kind === 'smirk') { line(g, x - 2, y + 1, x + 3, y - 1, '#5a2028'); px(g, x + 3, y, '#f4eeff'); }
  else line(g, x - 2, y, x + 2, y, '#5a2028');
}

function shoulders(g: Ctx, pal: readonly string[], neck: readonly string[]) {
  ball(g, 31, 41, 5, 5, neck, -0.2);
  shadedPoly(g, [[3, 61], [8, 47], [18, 42], [44, 42], [54, 47], [59, 61]], pal);
}

// ---- the delegates -----------------------------------------------------------------

const juno: P = (g, f) => {
  // Hair puffs behind
  for (const [x, y, r] of [[13, 22, 10], [49, 22, 10], [31, 9, 13], [19, 10, 8], [43, 10, 8]] as const) ball(g, x, y, r, r * 0.9, R.warm, 0.05, 0.9);
  // Sunflower-yellow jacket, collar, flower pin
  shoulders(g, ['#6a2a1a', '#b0502a', '#d08848', '#ffc46a', '#fff0c0'], SKIN_BROWN);
  shadedPoly(g, [[22, 42], [31, 52], [40, 42], [36, 41], [31, 46], [26, 41]], ['#f4eeff', '#ffffff']);
  ellipse(g, 46, 50, 3, 3, C.pink); px(g, 46, 50, C.amber);
  // Face: round, warm
  ball(g, 31, 27, 12, 13, SKIN_BROWN, 0.12);
  // Curly fringe
  for (let i = 0; i < 9; i++) ball(g, 21 + i * 2.6, 15 + Math.sin(i) * 1.5, 3, 3, R.warm, 0.1);
  // Freckles + cheeks
  for (const [x, y] of [[23, 31], [25, 32], [37, 31], [39, 32], [24, 30], [38, 30]] as const) px(g, x, y, '#94573a');
  ellipse(g, 23, 33, 2, 1, '#e0479e'); ellipse(g, 39, 33, 2, 1, '#e0479e');
  eye(g, 26, 27, f, '#6a2a1a', { big: true }); eye(g, 36, 27, f, '#6a2a1a', { big: true });
  line(g, 23, 22, 28, 22, '#3a1e14'); line(g, 34, 22, 39, 22, '#3a1e14');
  mouth(g, 31, 35, f, 'smile');
};

const mimi: P = (g, f) => {
  shoulders(g, ['#0e2033', '#163a5a', '#1f6a8a', '#36a8c8', '#5ee8f0'], SKIN_LIGHT);
  // High collar with circuit trim
  shadedPoly(g, [[19, 44], [21, 36], [41, 36], [43, 44]], ['#0e2033', '#163a5a', '#1f6a8a']);
  line(g, 21, 40, 41, 40, C.cyan); for (let x = 22; x < 41; x += 4) px(g, x, 41, C.cyanHi);
  // Bob: blunt, glossy black
  shadedPoly(g, [[15, 38], [15, 16], [21, 8], [31, 5], [41, 8], [47, 16], [47, 38], [41, 38], [41, 22], [21, 22], [21, 38]], ['#05080f', '#0d0b1e', '#1f1a4a', '#3d3a8a']);
  ball(g, 31, 27, 10, 12, SKIN_LIGHT, 0.15);
  // Blunt bangs
  shadedPoly(g, [[20, 22], [21, 12], [31, 9], [41, 12], [42, 22]], ['#05080f', '#0d0b1e', '#1f1a4a', '#2c2766']);
  line(g, 24, 11, 36, 10, '#6c7cc0');
  eye(g, 26, 27, f, '#1f6a8a'); eye(g, 36, 27, f, '#1f6a8a');
  // Visor monocle over the right eye
  ellipse(g, 36, 27, 5, 4, (nx, ny) => (Math.hypot(nx, ny) > 0.78 ? '#36a8c8' : null));
  if (!f.blink) { px(g, 34, 25, C.cyanHi); px(g, 38, 29, C.cyan); }
  line(g, 41, 27, 46, 25, '#36a8c8'); rect(g, 45, 23, 3, 5, '#163a5a'); px(g, 46, 24, f.talk ? C.white : C.cyan);
  mouth(g, 31, 35, f, 'flat');
};

const nix: P = (g, f) => {
  // Hood (violet) with lime lining
  shadedPoly(g, [[6, 61], [9, 30], [16, 12], [31, 4], [46, 12], [53, 30], [56, 61]], ['#1a1030', '#2e1a52', '#4a2f7e', '#6a3fa0']);
  shadedPoly(g, [[13, 40], [16, 18], [31, 10], [46, 18], [49, 40]], ['#12322e', '#1e5a4a', '#2f8a5e']);
  ball(g, 31, 41, 5, 5, SKIN_PALE, -0.3);
  shadedPoly(g, [[16, 61], [20, 46], [42, 46], [46, 61]], ['#1a1030', '#2e1a52', '#4a2f7e']);
  line(g, 20, 46, 31, 54, '#a8f0a0'); line(g, 42, 46, 31, 54, '#5ec87a');
  ball(g, 31, 28, 10, 12, SKIN_PALE, 0.05);
  // Spiky lime hair, sweeping over one eye
  shadedPoly(g, [[19, 26], [18, 16], [24, 12], [34, 11], [44, 16], [43, 22], [36, 18], [33, 30], [28, 22], [22, 20]], R.frog.slice(2));
  for (const [x0, y0, x1, y1] of [[20, 14, 16, 9], [27, 12, 26, 6], [35, 12, 39, 6], [42, 16, 47, 12]] as const) line(g, x0, y0, x1, y1, '#a8f0a0');
  eye(g, 37, 28, f, '#5ec87a');
  px(g, 26, 29, '#12322e'); px(g, 27, 29, '#12322e'); // the hidden eye glints
  if (!f.blink) px(g, 26, 28, '#a8f0a0');
  mouth(g, 31, 35, f, 'smirk');
  // Earring
  px(g, 41, 34, C.amber); px(g, 41, 36, C.amber); px(g, 41, 35, '#fff0c0');
};

const vera: P = (g, f) => {
  // Long white hair down past the shoulders
  shadedPoly(g, [[11, 61], [12, 20], [20, 8], [31, 5], [42, 8], [50, 20], [51, 61]], R.salt.slice(1));
  // Star-veil hood
  shadedPoly(g, [[9, 40], [12, 14], [22, 4], [31, 2], [40, 4], [50, 14], [53, 40], [47, 40], [45, 16], [31, 9], [17, 16], [15, 40]], ['#151233', '#251d55', '#3a2a78', '#5a3f9e']);
  for (const [x, y] of [[14, 20], [20, 9], [40, 8], [48, 22], [12, 32], [50, 34]] as const) px(g, x, y, C.white);
  shoulders(g, ['#151233', '#251d55', '#3a2a78', '#5a3f9e', '#8a6cc8'], SKIN_PALE);
  ball(g, 31, 27, 10, 13, SKIN_PALE, 0.15);
  // Third eye gem
  ellipse(g, 31, 18, 2, 3, (nx, ny) => (Math.hypot(nx, ny) < 0.5 ? C.white : f.talk ? C.cyanHi : '#b896d8'));
  // Eyes closed in trance (or a pale glow)
  if (f.talk) { eye(g, 26, 27, {}, '#e0ccf2', { glow: true }); eye(g, 36, 27, {}, '#e0ccf2', { glow: true }); }
  else { for (const ex of [26, 36]) { line(g, ex - 3, 27, ex - 1, 28, '#6a5a80'); line(g, ex - 1, 28, ex + 1, 28, '#6a5a80'); line(g, ex + 1, 28, ex + 3, 27, '#6a5a80'); } }
  mouth(g, 31, 35, f, 'flat', '#8e74c0');
  // Tiny moons on a chain
  for (let i = 0; i < 7; i++) px(g, 22 + i * 3, 46 + Math.round(Math.sin((i / 6) * Math.PI) * 4), i === 3 ? C.white : '#b896d8');
};

const luna: P = (g, f) => {
  // Big magenta waves
  shadedPoly(g, [[7, 58], [9, 24], [16, 9], [31, 3], [46, 9], [53, 24], [55, 58], [47, 52], [44, 30], [18, 30], [15, 52]], R.pink);
  for (let i = 0; i < 6; i++) line(g, 10 + i, 30 + i * 4, 14 + i, 34 + i * 4, '#ff7ac8');
  // Off-shoulder sparkle top
  ball(g, 31, 41, 5, 5, SKIN_TAN, -0.2);
  shadedPoly(g, [[6, 61], [12, 49], [50, 49], [56, 61]], ['#3a1030', '#6e1e52', '#a8326e', '#e0479e']);
  for (const [x, y] of [[16, 54], [26, 57], [38, 53], [46, 57], [31, 52]] as const) px(g, x, y, C.white);
  ball(g, 31, 27, 11, 13, SKIN_TAN, 0.12);
  // Swept fringe
  shadedPoly(g, [[19, 24], [20, 12], [31, 8], [44, 13], [44, 18], [34, 14], [26, 20]], R.pink.slice(1));
  // Star clip
  for (const [dx, dy] of [[0, -2], [0, 2], [-2, 0], [2, 0], [0, 0]] as const) px(g, 42 + dx, 14 + dy, dx || dy ? C.amber : C.white);
  // One eye winks when she talks
  eye(g, 26, 27, f, '#a8326e', { lash: true });
  if (f.talk) { line(g, 33, 28, 39, 27, '#2a1018'); px(g, 39, 26, '#2a1018'); } else eye(g, 36, 27, f, '#a8326e', { lash: true });
  ellipse(g, 23, 32, 2, 1, '#ff7ac8'); ellipse(g, 39, 32, 2, 1, '#ff7ac8');
  if (!f.talk) { line(g, 28, 35, 34, 35, '#e0479e'); line(g, 29, 36, 33, 36, '#a8326e'); } else mouth(g, 31, 35, f, 'smile', '#e0479e');
};

// ---- the crew -------------------------------------------------------------------------

const BRASS = ['#2a1810', '#5a3418', '#9a6028', '#d0943a', '#f0c070', '#fff0c8'];

const kettle: P = (g, f) => {
  // Steam
  for (let i = 0; i < 4; i++) ball(g, 50 + i * 2, 14 - i * 4, 3 + i, 2.5 + i, ['#4a4a60', '#a8a8c0', '#d4d4e6', '#f4f4ff'], 0.2);
  // Spout
  shadedPoly(g, [[42, 38], [55, 22], [59, 22], [48, 44]], BRASS);
  // Handle
  for (let a = 0; a < Math.PI; a += 0.05) { px(g, 31 + Math.cos(a) * 18, 22 - Math.sin(a) * 12, '#5a3418'); px(g, 31 + Math.cos(a) * 17, 22 - Math.sin(a) * 11, '#9a6028'); }
  // Body
  ball(g, 31, 40, 22, 19, BRASS, 0.05, 0.6);
  shadedPoly(g, [[16, 26], [46, 26], [44, 22], [18, 22]], BRASS);
  ball(g, 31, 19, 4, 3, BRASS, 0.2);
  // Shine
  line(g, 15, 34, 17, 28, '#fff0c8'); px(g, 18, 26, '#fff0c8');
  // Face
  for (const ex of [24, 38]) {
    if (f.blink) { line(g, ex - 3, 38, ex + 3, 38, '#2a1810'); continue; }
    ellipse(g, ex, 37, 3.5, 4, '#fff0c8'); ellipse(g, ex + 1, 38, 1.6, 2, '#2a1810'); px(g, ex, 36, C.white);
  }
  if (f.talk) ellipse(g, 31, 47, 4, 3, '#2a1810'); else { line(g, 26, 46, 31, 48, '#5a3418'); line(g, 31, 48, 36, 46, '#5a3418'); }
  ellipse(g, 19, 44, 2, 1, '#ff8a3a'); ellipse(g, 43, 44, 2, 1, '#ff8a3a');
};

const zib: P = (g, f) => {
  // Glass tube
  shadedPoly(g, [[12, 6], [50, 6], [50, 58], [12, 58]], ['#0e2033', '#163a5a', '#1f6a8a']);
  rect(g, 10, 4, 42, 4, '#45528f'); rect(g, 10, 56, 42, 5, '#45528f'); rect(g, 10, 4, 42, 1, '#9aa8e0');
  line(g, 15, 10, 15, 52, '#5ee8f0'); line(g, 16, 10, 16, 30, '#c8fcff');
  // Frog
  ball(g, 31, 44, 13, 9, R.frog, 0.05);
  ball(g, 31, 34, 11, 8, R.frog, 0.12);
  for (const ex of [24, 38]) {
    ball(g, ex, 27, 5, 5, R.frog, 0.2);
    if (f.blink) { line(g, ex - 3, 27, ex + 3, 27, '#0a1c1e'); continue; }
    ellipse(g, ex, 27, 3.5, 3.5, C.amber); rect(g, ex - 2, 27, 5, 1, '#0a1c1e'); px(g, ex - 1, 25, C.white);
  }
  if (f.talk) ellipse(g, 31, 38, 4, 2, '#3a1030'); else line(g, 24, 37, 38, 37, '#0a1c1e');
  // Electric crackle
  const arcs: [number, number][][] = [[[14, 20], [20, 24], [17, 30], [24, 33]], [[48, 16], [42, 22], [46, 28], [40, 31]], [[20, 52], [26, 49], [30, 54], [36, 50]]];
  for (const a of arcs) for (let i = 0; i < a.length - 1; i++) line(g, a[i][0], a[i][1], a[i + 1][0], a[i + 1][1], i % 2 ? C.cyanHi : C.amber);
};

const fluffy: P = (g, f) => {
  // Six wings fanned behind
  for (const side of [-1, 1]) for (let k = 0; k < 3; k++) {
    const a = -0.9 + k * 0.6;
    for (let i = 0; i < 9; i++) {
      const len = 26 - k * 3;
      const x0 = 31 + side * 6, y0 = 30;
      const x1 = x0 + side * Math.cos(a + i * 0.04) * len, y1 = y0 + Math.sin(a + i * 0.04) * len - 6;
      line(g, x0, y0 + i * 0.3, x1, y1 + i, i % 3 === 0 ? '#ffffff' : k === 1 ? '#ffd0ec' : '#e4d8ff');
    }
  }
  // Neck and head (white horse, 3/4 view)
  shadedPoly(g, [[18, 61], [22, 40], [30, 30], [42, 32], [44, 61]], R.salt.slice(2));
  shadedPoly(g, [[22, 34], [24, 18], [32, 10], [42, 14], [48, 26], [50, 36], [44, 42], [34, 40]], R.salt.slice(2));
  ellipse(g, 46, 36, 5, 4, (_nx, ny, x, y) => ramp(['#c8c0c8', '#ece6ea', '#ffd0ec'], 0.5 - ny * 0.3, x, y));
  px(g, 47, 35, '#6a6470'); px(g, 49, 36, '#6a6470');
  // Ears
  shadedPoly(g, [[27, 14], [26, 5], [31, 12]], R.salt.slice(1)); shadedPoly(g, [[33, 11], [35, 3], [37, 12]], R.salt.slice(1));
  // Dramatic mane
  for (let i = 0; i < 12; i++) line(g, 26 - i * 0.4, 12 + i * 3, 16 - i * 0.6, 16 + i * 3.4, i % 2 ? '#c85aa8' : '#f08ccc');
  // Eye with heavy lashes
  if (f.blink) line(g, 34, 22, 40, 22, '#3a1030');
  else { ellipse(g, 37, 22, 3, 3, '#0d0b1e'); px(g, 36, 21, C.white); for (let i = 0; i < 4; i++) line(g, 34 + i * 2, 19, 33 + i * 2.4, 16, '#0d0b1e'); }
  if (f.talk) line(g, 44, 40, 50, 39, '#62286e');
};

const motherboard: P = (g, f) => {
  // Cables
  for (let i = 0; i < 6; i++) { const x = 8 + i * 9; line(g, x, 61, x + 2, 50, i % 2 ? '#2a3566' : '#45528f'); }
  // CRT casing
  shadedPoly(g, [[4, 50], [4, 8], [58, 8], [58, 50]], ['#2a2a3a', '#4a4a60', '#7a7a94', '#a8a8c0']);
  rect(g, 4, 8, 54, 1, '#d4d4e6');
  // Screen
  shadedPoly(g, [[9, 45], [9, 13], [53, 13], [53, 45]], ['#05140a', '#0a2814', '#123a1e']);
  for (let y = 14; y < 45; y += 2) line(g, 10, y, 52, y, '#0a2014');
  const G = '#5ec87a', GH = '#a8f0a0';
  // Pixel face
  if (f.blink) { rect(g, 17, 26, 8, 2, G); rect(g, 37, 26, 8, 2, G); }
  else { rect(g, 17, 22, 8, 7, G); rect(g, 37, 22, 8, 7, G); rect(g, 19, 24, 3, 3, '#05140a'); rect(g, 39, 24, 3, 3, '#05140a'); }
  // Worried brows
  line(g, 16, 19, 25, 17, GH); line(g, 37, 17, 46, 19, GH);
  if (f.talk) rect(g, 24, 34, 14, 5, G); else { for (let x = 22; x < 40; x++) px(g, x, 36 + (Math.floor(x / 3) % 2), G); }
  // Sweat drop + question mark
  ellipse(g, 50, 20, 1.5, 2, '#7ac8e8');
  rect(g, 4, 52, 54, 2, '#4a4a60'); for (let i = 0; i < 5; i++) px(g, 10 + i * 4, 52, i === 0 ? C.red : '#5ec87a');
};

const librarian: P = (g, f) => {
  // Cap
  ellipse(g, 31, 20, 29, 17, (nx, ny, x, y) => (ny > 0.55 ? null : ramp([...R.ash.slice(1), '#e0884a'], 0.7 - ny * 0.35 - nx * 0.25, x, y)));
  for (const [x, y, r] of [[18, 12, 3], [31, 7, 4], [44, 12, 3], [24, 20, 2], [40, 20, 2], [10, 20, 2], [52, 20, 2]] as const) ellipse(g, x, y, r, r * 0.8, '#ece6ea');
  // Gills
  for (let x = 6; x < 57; x += 2) line(g, x, 27, 31 + (x - 31) * 0.6, 31, '#8a4038');
  // Stalk face
  shadedPoly(g, [[18, 61], [20, 30], [42, 30], [44, 61]], ['#6a6470', '#9a94a0', '#c8c0c8', '#ece6ea']);
  // Spectacles
  for (const ex of [26, 36]) {
    ellipse(g, ex, 38, 4.5, 4.5, (nx, ny) => (Math.hypot(nx, ny) > 0.75 ? C.amber : null));
    if (f.blink) line(g, ex - 2, 38, ex + 2, 38, '#3a2228'); else { rect(g, ex - 1, 37, 2, 3, '#1e1418'); px(g, ex - 2, 36, C.white); }
  }
  line(g, 30, 38, 32, 38, C.amber);
  // Slow mouth
  if (f.talk) ellipse(g, 31, 49, 3, 2, '#3a2228'); else line(g, 28, 49, 34, 49, '#6a6470');
  // Spores
  for (const [x, y] of [[8, 40], [54, 44], [12, 52], [50, 30]] as const) px(g, x, y, '#ffc46a');
};

const planetFace = (glad: boolean): P => (g, f) => {
  const pal = glad ? R.terra : R.salt.slice(0, 5);
  if (glad) ellipse(g, 31, 31, 29, 29, (nx, ny, x, y) => (Math.hypot(nx, ny) > 0.86 && (x + y) % 2 === 0 ? '#7ac8e8' : null));
  ball(g, 31, 31, 24, 24, pal, glad ? 0.1 : -0.05);
  if (glad) for (const [x, y, rx, ry] of [[22, 24, 7, 4], [40, 36, 8, 5], [28, 44, 5, 3]] as const) ellipse(g, x, y, rx, ry, (_nx, ny, px_, py_) => ramp(R.land, 0.6 - ny * 0.3, px_, py_));
  else for (const [x, y, r] of [[20, 20, 3], [42, 40, 4], [36, 18, 2]] as const) ellipse(g, x, y, r, r, '#6a6470');
  for (const ex of [23, 39]) {
    if (f.blink) { line(g, ex - 3, 30, ex + 3, 30, '#1e1418'); continue; }
    ellipse(g, ex, 29, 4, 4.5, '#f4eeff'); ellipse(g, ex + 1, 30, 2, 2.6, '#1e1418'); px(g, ex, 28, C.white);
    if (!glad) line(g, ex - 4, 23 + (ex < 31 ? 2 : 0), ex + 4, 23 + (ex < 31 ? 0 : 2), '#3a3640');
  }
  if (glad) { if (f.talk) ellipse(g, 31, 40, 4, 3, '#3a1030'); else { line(g, 25, 38, 31, 42, '#1e1418'); line(g, 31, 42, 37, 38, '#1e1418'); } }
  else { if (f.talk) ellipse(g, 31, 41, 3, 2, '#3a3640'); else { line(g, 26, 42, 31, 39, '#3a3640'); line(g, 31, 39, 36, 42, '#3a3640'); } ellipse(g, 21, 35, 1.2, 2, '#7ac8e8'); }
};

const barber: P = (g, f) => {
  // Barber pole behind
  for (let y = 4; y < 60; y++) { px(g, 56, y, Math.floor((y + 0) / 3) % 2 ? C.red : C.white); px(g, 57, y, Math.floor((y + 1) / 3) % 2 ? C.red : C.white); }
  // Shell
  ball(g, 30, 42, 24, 16, R.warm, -0.05, 0.7);
  for (let x = 10; x < 52; x += 6) line(g, x, 34, x + 2, 52, '#b0502a');
  // Eye stalks
  for (const ex of [22, 38]) {
    line(g, ex, 30, ex - 2, 14, '#b0502a'); line(g, ex + 1, 30, ex - 1, 14, '#ff8a3a');
    if (f.blink) { line(g, ex - 5, 12, ex + 1, 12, '#2a1010'); continue; }
    ellipse(g, ex - 2, 12, 4, 4, '#f4eeff'); ellipse(g, ex - 1, 12, 1.8, 2, '#2a1010'); px(g, ex - 3, 11, C.white);
  }
  // Handlebar mustache
  for (const s of [-1, 1]) { line(g, 30, 40, 30 + s * 10, 42, '#2a1010'); line(g, 30 + s * 10, 42, 30 + s * 13, 38, '#2a1010'); px(g, 30 + s * 13, 37, '#2a1010'); }
  if (f.talk) ellipse(g, 30, 45, 3, 2, '#2a1010');
  // Scissor claws
  for (const [x, y, s] of [[4, 30, 1], [52, 26, -1]] as const) {
    line(g, x, y, x + s * 8, y + 12, '#d4d4e6'); line(g, x + s * 4, y - 2, x + s * 8, y + 12, '#a8a8c0');
    ellipse(g, x + s * 8, y + 12, 2, 2, '#ff8a3a');
  }
};

const goose: P = (g, f) => {
  // Military coat with medals
  shadedPoly(g, [[6, 61], [12, 46], [50, 46], [56, 61]], ['#12302e', '#1e5040', '#3a7a50']);
  for (let i = 0; i < 4; i++) { rect(g, 16 + i * 5, 50, 3, 4, [C.amber, C.red, C.cyan, C.amber][i]); px(g, 17 + i * 5, 49, '#d4d4e6'); }
  // Long neck
  shadedPoly(g, [[24, 48], [26, 26], [34, 24], [36, 48]], R.salt.slice(2));
  // Head
  ball(g, 31, 20, 11, 9, R.salt.slice(1), 0.1);
  // Beak
  shadedPoly(g, [[38, 20], [54, 22], [52, 25], [38, 25]], R.warm.slice(2));
  if (f.talk) shadedPoly(g, [[38, 25], [52, 26], [50, 29], [38, 27]], R.warm.slice(2));
  line(g, 38, 23, 52, 24, '#b0502a');
  // Cyber eye
  ellipse(g, 33, 17, 4, 4, '#2a2a3a'); ellipse(g, 33, 17, 2, 2, f.blink ? '#5a0f26' : C.red); px(g, 32, 16, f.blink ? '#3a0a1a' : '#ffb8b8');
  line(g, 29, 17, 22, 19, '#7a7a94');
  // Cap
  shadedPoly(g, [[19, 13], [22, 6], [40, 6], [43, 13]], ['#12302e', '#1e5040', '#3a7a50']);
  rect(g, 18, 12, 27, 2, '#0a1c1e'); px(g, 31, 8, C.amber); px(g, 30, 8, C.amber);
};

const pip: P = (g, f) => {
  for (const side of [-1, 1]) ellipse(g, 31 + side * 13, 40, 10, 14, (nx, ny, x, y) => {
    const d = Math.hypot(nx, ny + 0.2);
    return d < 0.3 ? C.cyanHi : ramp(['#6a5ab8', '#8e74c0', '#b896d8', '#e0ccf2'], 0.7 - ny * 0.3, x, y);
  });
  ellipse(g, 31, 50, 11, 8, (_nx, ny, x, y) => ((x + y) % 3 === 0 ? '#ffffff' : ramp(['#b896d8', '#e0ccf2', '#f4eeff'], 0.7 - ny * 0.3, x, y)));
  ball(g, 31, 33, 14, 13, ['#4a2f7e', '#8e74c0', '#b896d8', '#e0ccf2', '#f4eeff'], 0.15);
  for (const ex of [24, 38]) {
    ellipse(g, ex, 33, 6, 7, (_nx, _ny, x, y) => (f.blink ? '#8e74c0' : (x + y) % 2 ? '#0d0b1e' : '#1a1030'));
    if (!f.blink) { rect(g, ex - 3, 29, 3, 3, C.white); px(g, ex + 2, 36, '#36a8c8'); }
  }
  for (const side of [-1, 1]) for (let i = 0; i < 9; i++) px(g, 31 + side * (3 + i * 0.8), 21 - i, i % 2 ? '#e0ccf2' : '#b896d8');
  if (f.talk) ellipse(g, 31, 42, 1.5, 1, '#2e1a52');
};

/** A small diadem drawn over the Sela portrait for Ambassador Vess. */
const vessCrown: P = (g) => {
  for (let i = 0; i < 9; i++) px(g, 23 + i * 2, 17 - Math.round(Math.sin((i / 8) * Math.PI) * 3), i % 2 ? C.amber : '#fff0c0');
  ellipse(g, 31, 13, 2, 2, C.cyanHi);
};

export const CAST: Record<string, P> = { juno, mimi, nix, vera, luna, kettle, zib, fluffy, motherboard, librarian, planet: planetFace(false), planetglad: planetFace(true), barber, goose, pip, vessCrown };

// ---- sigils (10x8): one per delegate, for the HUD ----------------------------------------

export const SIGILS: Record<CharId, HTMLCanvasElement> = {
  juno: sprite(['...aa.....', '..aAAa.aa.', '..aAAaaAAa', '...aaAAAAa', '..aAAAAAa.', '.aAAAAAa..', '..aAAAa...', '...aaa....'], { a: '#b0502a', A: C.amber }),
  mimi: sprite(['..cccccc..', '.c......c.', 'c..cccc..c', 'c..cCCc..c', 'c..cCCc..c', 'c..cccc..c', '.c......c.', '..cccccc..'], { c: C.cyan, C: C.cyanHi }),
  nix: sprite(['g........g', '.g......g.', '..g....g..', '...gGGg...', '...gGGg...', '..g.gg.g..', '.gg....gg.', 'gg......gg'], { g: '#5ec87a', G: '#a8f0a0' }),
  vera: sprite(['...vvvv...', '.vv....vv.', 'v..vvvv..v', 'v.vWWWWv.v', 'v.vWWWWv.v', 'v..vvvv..v', '.vv....vv.', '...vvvv...'], { v: '#8e74c0', W: '#f4eeff' }),
  luna: sprite(['....p.....', '....P.....', '..pPPPp...', 'pPPPWPPPp.', '..pPPPp...', '...P.P....', '..p...p...', '..........'], { p: '#a8326e', P: C.pink, W: C.white }),
};
